/**
 * Expo local notification service for the rolling 48-hour reminder schedule
 * (SPEC-v2 §8.3). Uses a dedicated Android channel ("system-reminders") and
 * tags managed notifications with `data.managedBy = "system_48h_scheduler"` so
 * Gate timer notifications in lib/gate-notifications.ts are never touched.
 *
 * Zero server push in Prompt 6 (optional server push lives in Prompt 7 relay).
 */

import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import type { NotificationPlanResult } from "./notification-planner";

const REMINDER_CHANNEL_ID = "system-reminders";
const MANAGED_BY_KEY = "system_48h_scheduler";

let handlerConfigured = false;
let channelConfigured = false;

export type NotificationPermissionState = "granted" | "denied" | "undetermined" | "web";

function ensureHandler(): void {
  if (Platform.OS === "web" || handlerConfigured) {
    return;
  }
  handlerConfigured = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // Ignore on unsupported runtimes.
  }
}

async function ensureReminderChannel(): Promise<void> {
  if (Platform.OS !== "android" || channelConfigured) {
    return;
  }
  try {
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name: "System Reminders",
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: "default",
      vibrationPattern: [0, 150, 100, 150],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
    channelConfigured = true;
  } catch {
    // Ignore channel setup failure so app remains offline-safe.
  }
}

export async function getNotificationPermissionStatus(): Promise<NotificationPermissionState> {
  if (Platform.OS === "web") {
    return "web";
  }
  try {
    const res = await Notifications.getPermissionsAsync();
    if (res.granted) return "granted";
    if (res.canAskAgain === false || res.status === "denied") return "denied";
    return "undetermined";
  } catch {
    return "undetermined";
  }
}

export async function requestNotificationPermissionOnDemand(): Promise<boolean> {
  if (Platform.OS === "web") {
    return false;
  }
  ensureHandler();
  await ensureReminderChannel();
  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) {
      return true;
    }
    const requested = await Notifications.requestPermissionsAsync();
    return requested.granted;
  } catch {
    return false;
  }
}

export async function cancelAllManagedReminders(): Promise<number> {
  if (Platform.OS === "web") {
    return 0;
  }
  let cancelled = 0;
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    for (const req of all) {
      const data = req.content.data as Record<string, unknown> | undefined;
      if (data?.managedBy === MANAGED_BY_KEY) {
        await Notifications.cancelScheduledNotificationAsync(req.identifier);
        cancelled += 1;
      }
    }
  } catch {
    // Safe no-op on error.
  }
  return cancelled;
}

export async function syncRolling48hNotifications(
  plan: NotificationPlanResult,
  options?: { requestPermission?: boolean },
): Promise<{
  ok: boolean;
  permission: NotificationPermissionState;
  scheduledCount: number;
  error?: string;
}> {
  if (Platform.OS === "web") {
    return { ok: true, permission: "web", scheduledCount: 0 };
  }

  ensureHandler();
  await ensureReminderChannel();

  let permission = await getNotificationPermissionStatus();
  if (permission !== "granted" && options?.requestPermission && plan.notifications.length > 0) {
    const granted = await requestNotificationPermissionOnDemand();
    permission = granted ? "granted" : "denied";
  }

  if (permission !== "granted") {
    return { ok: false, permission, scheduledCount: 0 };
  }

  try {
    await cancelAllManagedReminders();

    const nowMs = Date.now();
    let scheduledCount = 0;
    for (const item of plan.notifications) {
      if (item.triggerAtMs <= nowMs + 1000) {
        continue;
      }
      await Notifications.scheduleNotificationAsync({
        content: {
          title: item.title,
          body: item.body,
          sound: true,
          data: {
            managedBy: MANAGED_BY_KEY,
            kind: item.kind,
            planId: item.id,
            ...(item.refId ? { refId: item.refId } : {}),
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(item.triggerAtMs),
          channelId: Platform.OS === "android" ? REMINDER_CHANNEL_ID : undefined,
        },
      });
      scheduledCount += 1;
    }

    return { ok: true, permission: "granted", scheduledCount };
  } catch (error) {
    return {
      ok: false,
      permission,
      scheduledCount: 0,
      error: error instanceof Error ? error.message : "Failed to schedule local reminders.",
    };
  }
}

export async function scheduleTestLocalNotification(): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (Platform.OS === "web") {
    return { ok: false, error: "Local notifications require Android or iOS." };
  }
  const granted = await requestNotificationPermissionOnDemand();
  if (!granted) {
    return { ok: false, error: "Notification permission denied on device." };
  }
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "[SYSTEM] Timing test",
        body: "Local reminder delivered. Android may delay exact alarms under battery saving.",
        sound: true,
        data: { managedBy: "system_test" },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(Date.now() + 5_000),
        channelId: Platform.OS === "android" ? REMINDER_CHANNEL_ID : undefined,
      },
    });
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not schedule test notification.",
    };
  }
}
