/**
 * Local notification scheduler for Gate end and Red Gate 5-minute break end.
 * Uses `expo-notifications` (~0.32.15). Safe no-op on web or when permissions denied.
 * Never schedules remote push notifications.
 */

import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

const GATE_CHANNEL_ID = "system-gates";

let handlerConfigured = false;
let channelConfigured = false;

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

async function ensureChannel(): Promise<void> {
  if (Platform.OS !== "android" || channelConfigured) {
    return;
  }
  try {
    await Notifications.setNotificationChannelAsync(GATE_CHANNEL_ID, {
      name: "Gate Timers",
      importance: Notifications.AndroidImportance.HIGH,
      sound: "default",
      vibrationPattern: [0, 200, 120, 200],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
    channelConfigured = true;
  } catch {
    // Ignore channel setup errors so timer never fails.
  }
}

async function ensurePermissionOnDemand(): Promise<boolean> {
  if (Platform.OS === "web") {
    return false;
  }
  ensureHandler();
  await ensureChannel();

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

export async function scheduleGateEndNotification(params: {
  gateId: string;
  subject: string;
  enemyName: string;
  endsAtMs: number;
  isRedGate: boolean;
}): Promise<string | null> {
  if (Platform.OS === "web" || params.endsAtMs <= Date.now()) {
    return null;
  }

  const granted = await ensurePermissionOnDemand();
  if (!granted) {
    return null;
  }

  try {
    const title = params.isRedGate
      ? "[SYSTEM] Red Gate complete"
      : "[SYSTEM] Gate complete";
    const body = `${params.enemyName} cleared (${params.subject}). Open THE SYSTEM to claim your reward.`;

    return await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
        data: { kind: "gate_end", gateId: params.gateId },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(params.endsAtMs),
        channelId: Platform.OS === "android" ? GATE_CHANNEL_ID : undefined,
      },
    });
  } catch {
    return null;
  }
}

export async function scheduleRedGateBreakEndNotification(params: {
  gateId: string;
  subject: string;
  breakEndsAtMs: number;
}): Promise<string | null> {
  if (Platform.OS === "web" || params.breakEndsAtMs <= Date.now()) {
    return null;
  }

  const granted = await ensurePermissionOnDemand();
  if (!granted) {
    return null;
  }

  try {
    return await Notifications.scheduleNotificationAsync({
      content: {
        title: "[SYSTEM] Red Gate break ended",
        body: `Return to ${params.subject}. Battle resumes automatically.`,
        sound: true,
        data: { kind: "gate_break_end", gateId: params.gateId },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(params.breakEndsAtMs),
        channelId: Platform.OS === "android" ? GATE_CHANNEL_ID : undefined,
      },
    });
  } catch {
    return null;
  }
}

export async function cancelGateNotification(
  notificationId?: string | null,
): Promise<void> {
  if (Platform.OS === "web" || !notificationId) {
    return;
  }
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // Ignore missing or already-fired notification errors.
  }
}
