/**
 * Pure TypeScript 48-hour rolling local notification planner (SPEC-v2 §8.3).
 *
 * Rules:
 * - Schedules only the next 48 h; rebuilds on app open and after state changes.
 * - Covers daily quest reminder (default 19:00), penalty survival quest reminder,
 *   exam boss raid reminders at 7, 3, and 1 days before exam, and custom reminders.
 * - Respects quiet hours (default 23:00–07:00) for all non-gate reminders.
 * - The LAST notification explicitly states reminders pause until you open the app.
 * - Active Gate end notifications are owned by lib/gate-notifications.ts and are
 *   never suppressed by quiet hours.
 */

import { NOTIFICATION_BALANCE, TIME_CONSTANTS } from "./balance";
import { hasActivePenaltyQuest } from "./rules/penalties";
import { getLocalDateParts, type TimeContext } from "./rules/time";
import type { SystemSaveV2 } from "./save-schema";
import type { SystemSettings } from "./settings-model";
import type { SystemQuestsState } from "./quests-model";
import type { CurriculumSemester } from "./university-s1-curriculum";

export const SYSTEM_REMINDERS_STORAGE_KEY = "the_system_reminders_v2";

export type CustomSystemReminder = {
  id: string;
  title: string;
  body: string;
  triggerAtMs: number;
  createdAt: number;
  cancelled: boolean;
};

export type PlannedNotificationKind =
  | "daily_quest"
  | "penalty"
  | "exam_raid"
  | "custom"
  | "horizon_pause";

export type PlannedLocalNotification = {
  id: string;
  kind: PlannedNotificationKind;
  title: string;
  body: string;
  triggerAtMs: number;
  shiftedFromQuietHours: boolean;
  refId?: string;
};

export type NotificationPlanResult = {
  notifications: PlannedLocalNotification[];
  horizonEndMs: number;
  skippedQuietCount: number;
};

export function sanitizeCustomReminders(raw: unknown): CustomSystemReminder[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: CustomSystemReminder[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === "string" ? obj.id.trim() : "";
    const title = typeof obj.title === "string" ? obj.title.trim() : "";
    if (!id || !title || seen.has(id)) continue;
    if (
      typeof obj.triggerAtMs !== "number" ||
      !Number.isFinite(obj.triggerAtMs) ||
      obj.triggerAtMs < 0
    ) {
      continue;
    }
    seen.add(id);
    out.push({
      id,
      title: title.slice(0, 100),
      body: typeof obj.body === "string" ? obj.body.trim().slice(0, 240) : "",
      triggerAtMs: Math.floor(obj.triggerAtMs),
      createdAt:
        typeof obj.createdAt === "number" && Number.isFinite(obj.createdAt) && obj.createdAt >= 0
          ? Math.floor(obj.createdAt)
          : 0,
      cancelled: Boolean(obj.cancelled),
    });
  }
  return out;
}

function localTimeToEpochMs(
  targetDayIndex: number,
  targetHour: number,
  targetMinute: number,
  tz?: TimeContext,
): number {
  let guess =
    targetDayIndex * TIME_CONSTANTS.msPerDay +
    targetHour * TIME_CONSTANTS.msPerHour +
    targetMinute * TIME_CONSTANTS.msPerMinute;
  for (let i = 0; i < 4; i += 1) {
    const parts = getLocalDateParts(Math.max(0, guess), tz);
    const diffMin =
      (targetDayIndex - parts.dayIndex) * 1440 +
      (targetHour * 60 + targetMinute) -
      (parts.hour * 60 + parts.minute);
    if (diffMin === 0) {
      return Math.max(0, Math.floor(guess));
    }
    guess += diffMin * TIME_CONSTANTS.msPerMinute;
  }
  return Math.max(0, Math.floor(guess));
}

export function isInQuietHours(
  timestampMs: number,
  startHour: number,
  endHour: number,
  tz?: TimeContext,
): boolean {
  const s = ((Math.floor(startHour) % 24) + 24) % 24;
  const e = ((Math.floor(endHour) % 24) + 24) % 24;
  if (s === e) {
    return false;
  }
  const { hour } = getLocalDateParts(timestampMs, tz);
  if (s > e) {
    // Overnight window, e.g. 23:00 -> 07:00
    return hour >= s || hour < e;
  }
  // Daytime window, e.g. 13:00 -> 15:00
  return hour >= s && hour < e;
}

export function adjustForQuietHours(
  timestampMs: number,
  startHour: number,
  endHour: number,
  quietHoursEnabled: boolean,
  tz?: TimeContext,
): { triggerAtMs: number; shifted: boolean } {
  if (!quietHoursEnabled || !isInQuietHours(timestampMs, startHour, endHour, tz)) {
    return { triggerAtMs: Math.floor(timestampMs), shifted: false };
  }
  const s = ((Math.floor(startHour) % 24) + 24) % 24;
  const e = ((Math.floor(endHour) % 24) + 24) % 24;
  const parts = getLocalDateParts(timestampMs, tz);

  let targetDay = parts.dayIndex;
  if (s > e && parts.hour >= s) {
    // e.g. 23:30 shifts to tomorrow 07:00
    targetDay += 1;
  }
  // e.g. 02:15 (overnight) or 14:00 (daytime) shifts to same day endHour:00
  const shiftedMs = localTimeToEpochMs(targetDay, e, 0, tz);
  return {
    triggerAtMs: Math.max(Math.floor(timestampMs), shiftedMs),
    shifted: true,
  };
}

export function buildRolling48hNotificationPlan(input: {
  nowMs: number;
  tz?: TimeContext;
  save: SystemSaveV2;
  questsState: SystemQuestsState;
  semester: CurriculumSemester;
  settings: SystemSettings;
  customReminders: readonly CustomSystemReminder[];
}): NotificationPlanResult {
  const { nowMs, tz, save, questsState, settings, customReminders } = input;
  const safeNow = Math.floor(nowMs);
  const horizonEndMs =
    safeNow + NOTIFICATION_BALANCE.horizonHours * TIME_CONSTANTS.msPerHour;

  if (!settings.notificationsEnabled) {
    return {
      notifications: [],
      horizonEndMs,
      skippedQuietCount: 0,
    };
  }

  const nowParts = getLocalDateParts(safeNow, tz);
  const candidates: Array<{
    id: string;
    kind: PlannedNotificationKind;
    title: string;
    body: string;
    rawMs: number;
    refId?: string;
  }> = [];

  // 1. Daily quest reminders (today + next 2 days clipped to 48h horizon)
  const dailyHour = settings.dailyReminderHour;
  const dailyMinute = settings.dailyReminderMinute;
  for (let offset = 0; offset <= 2; offset += 1) {
    const dayIdx = nowParts.dayIndex + offset;
    const rawMs = localTimeToEpochMs(dayIdx, dailyHour, dailyMinute, tz);
    if (rawMs <= safeNow || rawMs > horizonEndMs) continue;

    const dayKey = getLocalDateParts(rawMs, tz).dateKey;
    if (offset === 0 && save.progress.claimedDailyQuestSetDates?.[dayKey]) {
      continue;
    }

    candidates.push({
      id: `daily_${dayKey}`,
      kind: "daily_quest",
      title: "[SYSTEM] Daily Preparation",
      body: `Target: ${questsState.dailyStudyTargetMinutes} min study, today's habits, and 15 min weakest-module review.`,
      rawMs,
    });
  }

  // 2. Penalty Survival Quest reminder (calm, factual, zero guilt)
  if (hasActivePenaltyQuest(save) && save.pendingPenaltyQuest) {
    for (let offset = 0; offset <= 2; offset += 1) {
      const dayIdx = nowParts.dayIndex + offset;
      const rawMs = localTimeToEpochMs(
        dayIdx,
        NOTIFICATION_BALANCE.defaultPenaltyReminderHour,
        0,
        tz,
      );
      if (rawMs <= safeNow || rawMs > horizonEndMs) continue;
      const dayKey = getLocalDateParts(rawMs, tz).dateKey;
      candidates.push({
        id: `penalty_${save.pendingPenaltyQuest.id}_${dayKey}`,
        kind: "penalty",
        title: "[SYSTEM] Penalty Quest pending",
        body: `A ${save.pendingPenaltyQuest.durationMinutes}-minute survival gate is open. Complete it to clear the penalty without gold loss.`,
        rawMs,
        refId: save.pendingPenaltyQuest.id,
      });
    }
  }

  // 3. Exam Boss Raid reminders at 7, 3, and 1 days before exam date
  const raids = save.progress.bossRaids ?? [];
  for (const raid of raids) {
    if (raid.archived || raid.status !== "active") continue;
    const examParts = getLocalDateParts(raid.examDateMs, tz);
    const remainingMin = Math.max(0, raid.targetMinutes - raid.damageMinutes);
    for (const daysBefore of NOTIFICATION_BALANCE.examReminderDaysBefore) {
      const rawMs = localTimeToEpochMs(
        examParts.dayIndex - daysBefore,
        NOTIFICATION_BALANCE.defaultExamReminderHour,
        0,
        tz,
      );
      if (rawMs <= safeNow || rawMs > horizonEndMs) continue;
      candidates.push({
        id: `raid_${raid.id}_${daysBefore}d`,
        kind: "exam_raid",
        title: `[SYSTEM] Exam in ${daysBefore} day${daysBefore === 1 ? "" : "s"}`,
        body: `${raid.moduleName}: ${remainingMin} gate minutes remaining to clear "${raid.title}".`,
        rawMs,
        refId: raid.id,
      });
    }
  }

  // 4. Custom Architect / offline reminders
  for (const rem of customReminders) {
    if (rem.cancelled || rem.triggerAtMs <= safeNow || rem.triggerAtMs > horizonEndMs) {
      continue;
    }
    candidates.push({
      id: `custom_${rem.id}`,
      kind: "custom",
      title: `[SYSTEM] ${rem.title}`,
      body: rem.body || "Scheduled reminder.",
      rawMs: rem.triggerAtMs,
      refId: rem.id,
    });
  }

  // Apply quiet hours shifting
  const scheduled: PlannedLocalNotification[] = [];
  let skippedQuietCount = 0;

  for (const item of candidates) {
    const adjusted = adjustForQuietHours(
      item.rawMs,
      settings.quietHoursStartHour,
      settings.quietHoursEndHour,
      settings.quietHoursEnabled,
      tz,
    );
    if (adjusted.triggerAtMs > horizonEndMs) {
      skippedQuietCount += 1;
      continue;
    }
    scheduled.push({
      id: item.id,
      kind: item.kind,
      title: item.title,
      body: item.body,
      triggerAtMs: adjusted.triggerAtMs,
      shiftedFromQuietHours: adjusted.shifted,
      ...(item.refId ? { refId: item.refId } : {}),
    });
  }

  scheduled.sort((a, b) => a.triggerAtMs - b.triggerAtMs || a.id.localeCompare(b.id));

  // 5. Final mandatory sentinel notification (SPEC-v2 §8.3)
  const lastOtherMs = scheduled.length > 0 ? scheduled[scheduled.length - 1].triggerAtMs : horizonEndMs;
  const rawPauseMs = Math.max(horizonEndMs, lastOtherMs + TIME_CONSTANTS.msPerMinute);
  const pauseAdjusted = adjustForQuietHours(
    rawPauseMs,
    settings.quietHoursStartHour,
    settings.quietHoursEndHour,
    settings.quietHoursEnabled,
    tz,
  );

  scheduled.push({
    id: `horizon_pause_${pauseAdjusted.triggerAtMs}`,
    kind: "horizon_pause",
    title: "[SYSTEM] Reminders paused",
    body: "Reminders pause until you open THE SYSTEM to refresh the next 48 h schedule.",
    triggerAtMs: pauseAdjusted.triggerAtMs,
    shiftedFromQuietHours: pauseAdjusted.shifted,
  });

  return {
    notifications: scheduled,
    horizonEndMs,
    skippedQuietCount,
  };
}
