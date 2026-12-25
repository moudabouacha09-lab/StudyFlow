/**
 * Pure TypeScript settings schema and sanitizer shared by contexts and backup
 * export/restore. Intentionally contains NO API keys or tokens — Architect keys
 * live strictly in expo-secure-store (lib/architect-key-storage.ts).
 */

import { ARCHITECT_CONFIG, NOTIFICATION_BALANCE } from "./balance";

export type ArchitectMode = "confirm" | "autonomy";

export const SFX_VOLUME_PRESETS = [
  { id: "off", label: "OFF", value: 0 },
  { id: "low", label: "LOW", value: 0.3 },
  { id: "med", label: "MED", value: 0.7 },
  { id: "high", label: "HIGH", value: 1.0 },
] as const;

export type SystemSettings = {
  soundEnabled: boolean;
  sfxVolume: number;
  hapticsEnabled: boolean;
  ultraBatterySaver: boolean;
  reduceMotion: boolean;
  strictModeDefault: boolean;
  notificationsEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStartHour: number;
  quietHoursEndHour: number;
  dailyReminderHour: number;
  dailyReminderMinute: number;
  architectMode: ArchitectMode;
  architectModelId: string;
  architectPrivacyAcknowledged: boolean;
  lastBackupAt: number | null;
};

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  soundEnabled: true,
  sfxVolume: 0.7,
  hapticsEnabled: true,
  ultraBatterySaver: false,
  reduceMotion: false,
  strictModeDefault: false,
  notificationsEnabled: true,
  quietHoursEnabled: true,
  quietHoursStartHour: NOTIFICATION_BALANCE.defaultQuietStartHour,
  quietHoursEndHour: NOTIFICATION_BALANCE.defaultQuietEndHour,
  dailyReminderHour: NOTIFICATION_BALANCE.defaultDailyReminderHour,
  dailyReminderMinute: NOTIFICATION_BALANCE.defaultDailyReminderMinute,
  architectMode: "confirm",
  architectModelId: ARCHITECT_CONFIG.defaultModelId,
  architectPrivacyAcknowledged: false,
  lastBackupAt: null,
};

function clampVolume(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(0, Math.min(1, value));
  return Math.round(clamped * 100) / 100;
}

function clampHour(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  const rounded = Math.floor(value);
  if (rounded < 0 || rounded > 23) {
    return ((rounded % 24) + 24) % 24;
  }
  return rounded;
}

function clampMinute(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  const rounded = Math.floor(value);
  if (rounded < 0 || rounded > 59) {
    return ((rounded % 60) + 60) % 60;
  }
  return rounded;
}

function sanitizeModelId(value: unknown): string {
  if (typeof value !== "string") {
    return ARCHITECT_CONFIG.defaultModelId;
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 80 || /\s/.test(trimmed)) {
    return ARCHITECT_CONFIG.defaultModelId;
  }
  return trimmed;
}

export function sanitizeSystemSettings(raw: unknown): SystemSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_SYSTEM_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    soundEnabled:
      typeof obj.soundEnabled === "boolean"
        ? obj.soundEnabled
        : DEFAULT_SYSTEM_SETTINGS.soundEnabled,
    sfxVolume: clampVolume(obj.sfxVolume, DEFAULT_SYSTEM_SETTINGS.sfxVolume),
    hapticsEnabled:
      typeof obj.hapticsEnabled === "boolean"
        ? obj.hapticsEnabled
        : DEFAULT_SYSTEM_SETTINGS.hapticsEnabled,
    ultraBatterySaver:
      typeof obj.ultraBatterySaver === "boolean"
        ? obj.ultraBatterySaver
        : DEFAULT_SYSTEM_SETTINGS.ultraBatterySaver,
    reduceMotion:
      typeof obj.reduceMotion === "boolean"
        ? obj.reduceMotion
        : DEFAULT_SYSTEM_SETTINGS.reduceMotion,
    strictModeDefault:
      typeof obj.strictModeDefault === "boolean"
        ? obj.strictModeDefault
        : DEFAULT_SYSTEM_SETTINGS.strictModeDefault,
    notificationsEnabled:
      typeof obj.notificationsEnabled === "boolean"
        ? obj.notificationsEnabled
        : DEFAULT_SYSTEM_SETTINGS.notificationsEnabled,
    quietHoursEnabled:
      typeof obj.quietHoursEnabled === "boolean"
        ? obj.quietHoursEnabled
        : DEFAULT_SYSTEM_SETTINGS.quietHoursEnabled,
    quietHoursStartHour: clampHour(
      obj.quietHoursStartHour,
      DEFAULT_SYSTEM_SETTINGS.quietHoursStartHour,
    ),
    quietHoursEndHour: clampHour(
      obj.quietHoursEndHour,
      DEFAULT_SYSTEM_SETTINGS.quietHoursEndHour,
    ),
    dailyReminderHour: clampHour(
      obj.dailyReminderHour,
      DEFAULT_SYSTEM_SETTINGS.dailyReminderHour,
    ),
    dailyReminderMinute: clampMinute(
      obj.dailyReminderMinute,
      DEFAULT_SYSTEM_SETTINGS.dailyReminderMinute,
    ),
    architectMode:
      obj.architectMode === "autonomy" || obj.architectMode === "confirm"
        ? obj.architectMode
        : DEFAULT_SYSTEM_SETTINGS.architectMode,
    architectModelId: sanitizeModelId(obj.architectModelId),
    architectPrivacyAcknowledged:
      typeof obj.architectPrivacyAcknowledged === "boolean"
        ? obj.architectPrivacyAcknowledged
        : DEFAULT_SYSTEM_SETTINGS.architectPrivacyAcknowledged,
    lastBackupAt:
      obj.lastBackupAt === null ||
      (typeof obj.lastBackupAt === "number" &&
        Number.isFinite(obj.lastBackupAt) &&
        Number.isInteger(obj.lastBackupAt) &&
        obj.lastBackupAt >= 0)
        ? obj.lastBackupAt
        : DEFAULT_SYSTEM_SETTINGS.lastBackupAt,
  };
}

export function stripSensitiveFieldsFromSettings(settings: SystemSettings): SystemSettings {
  return sanitizeSystemSettings({
    soundEnabled: settings.soundEnabled,
    sfxVolume: settings.sfxVolume,
    hapticsEnabled: settings.hapticsEnabled,
    ultraBatterySaver: settings.ultraBatterySaver,
    reduceMotion: settings.reduceMotion,
    strictModeDefault: settings.strictModeDefault,
    notificationsEnabled: settings.notificationsEnabled,
    quietHoursEnabled: settings.quietHoursEnabled,
    quietHoursStartHour: settings.quietHoursStartHour,
    quietHoursEndHour: settings.quietHoursEndHour,
    dailyReminderHour: settings.dailyReminderHour,
    dailyReminderMinute: settings.dailyReminderMinute,
    architectMode: settings.architectMode,
    architectModelId: settings.architectModelId,
    architectPrivacyAcknowledged: settings.architectPrivacyAcknowledged,
    lastBackupAt: settings.lastBackupAt,
  });
}
