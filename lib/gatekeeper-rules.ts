/**
 * Pure deterministic Gatekeeper (Android app-lock) rules engine.
 * Zero React Native / Expo / storage imports — deterministic given `nowMs` and `TimeContext`.
 *
 * Security & fairness invariants:
 * - Emergency calls, default dialer/SMS, launchers, keyboards, and THE SYSTEM itself are never blocked.
 * - Diminishing PASS grants (10 -> 5 -> 3 min), escalating cooldowns (15 -> 30 -> 60 min),
 *   and hard daily ceilings are enforced deterministically here. AI (Architect/Gemini) CANNOT waive them.
 * - Gold and XP charges go through the append-only ledger via applyGoldSpend / applyXpSpend.
 * - Honest limit: Android cannot prevent force-stop/uninstall or Safe Mode bypass without Device Owner.
 */

import { GATEKEEPER_BALANCE, TIME_CONSTANTS } from "./balance";
import { applyGoldSpend, applyXpSpend } from "./rules/progression";
import { assertValidTimestamp, getLocalDateParts, type TimeContext } from "./rules/time";
import type {
  GatekeeperActivePass,
  GatekeeperBlockedApp,
  GatekeeperDailyPackageStats,
  GatekeeperDailySummary,
  GatekeeperHistoryDay,
  GatekeeperManualLock,
  GatekeeperMode,
  GatekeeperPassCostMode,
  GatekeeperPassGranter,
  GatekeeperSaveState,
  SystemSaveV2,
} from "./save-schema";

export const SELF_ANDROID_PACKAGE = "space.manus.study.progress.ai.app.t20260330083521";

export const DEFAULT_EMERGENCY_PACKAGES: readonly string[] = [
  SELF_ANDROID_PACKAGE,
  "com.android.systemui",
  "com.android.incallui",
  "com.google.android.dialer",
  "com.android.dialer",
  "com.android.phone",
  "com.android.server.telecom",
  "com.android.emergency",
  "com.coloros.emergency",
  "com.oplus.sos",
  "com.android.settings",
  "com.google.android.permissioncontroller",
  "com.android.permissioncontroller",
] as const;

export const DEFAULT_ALLOWLIST_FALLBACK_PACKAGES: readonly string[] = [
  ...DEFAULT_EMERGENCY_PACKAGES,
  "com.google.android.apps.messaging",
  "com.android.mms",
  "com.google.android.deskclock",
  "com.android.deskclock",
  "com.coloros.alarmclock",
  "com.oneplus.deskclock",
  "com.google.android.apps.maps",
  "com.android.camera",
  "com.android.camera2",
  "com.oplus.camera",
  "com.coloros.camera",
  "com.google.android.apps.authenticator2",
  "com.authy.authy",
  "com.azure.authenticator",
  "com.bitwarden.authenticator",
  "com.x8bit.bitwarden",
  "com.keepassdroid",
  "keepass2android.keepass2android",
] as const;

export type GatekeeperNativeEvent = {
  id: string;
  kind: "checkin" | "hold" | "emergency_override";
  packageName: string;
  time: number;
  durationMinutes?: number;
};

export type AccessEvaluationResult = {
  blocked: boolean;
  reason:
    | "safety_exempt"
    | "mode_off"
    | "active_pass"
    | "manual_lock"
    | "blocklist_gate"
    | "blocklist_limit"
    | "blocklist_always"
    | "allowlist_blocked"
    | "allowed";
  limitMinutes: number;
  passExpiresAt: number | null;
  manualLockUntil: number | null;
};

export type PassIneligibleReason =
  | "INVALID_PACKAGE"
  | "ALREADY_ACTIVE"
  | "PACKAGE_DAILY_LIMIT_REACHED"
  | "PACKAGE_DAILY_MINUTES_REACHED"
  | "GLOBAL_DAILY_LIMIT_REACHED"
  | "GLOBAL_DAILY_MINUTES_REACHED"
  | "COOLDOWN_ACTIVE"
  | "INSUFFICIENT_GOLD"
  | "INSUFFICIENT_XP"
  | "MICRO_QUEST_REQUIRED";

export type PassEligibilityResult =
  | {
      eligible: true;
      grantedMinutes: number;
      maxAllowedMinutes: number;
      clamped: boolean;
      grantIndex: number;
      costMode: GatekeeperPassCostMode | "none";
      costAmount: number;
      microQuestSourceId?: string;
      expiresAt: number;
    }
  | {
      eligible: false;
      reason: PassIneligibleReason;
      message: string;
      cooldownUntil?: number;
      remainingMs?: number;
      costAmount?: number;
      available?: number;
    };

export type GrantPassResult =
  | {
      ok: true;
      save: SystemSaveV2;
      gatekeeper: GatekeeperSaveState;
      pass: GatekeeperActivePass;
      clamped: boolean;
      costMode: GatekeeperPassCostMode | "none";
      costAmount: number;
    }
  | {
      ok: false;
      reason: PassIneligibleReason | "DUPLICATE_TRANSACTION";
      message: string;
      cooldownUntil?: number;
      remainingMs?: number;
      costAmount?: number;
      available?: number;
    };

export type ManualLockResult =
  | {
      ok: true;
      save: SystemSaveV2;
      gatekeeper: GatekeeperSaveState;
      lock: GatekeeperManualLock;
    }
  | {
      ok: false;
      error: string;
    };

function emptyDailySummary(dateKey: string): GatekeeperDailySummary {
  return {
    dateKey,
    checkIns: 0,
    passesGranted: 0,
    passMinutesGranted: 0,
    holds: 0,
    emergencyOverrides: 0,
    perPackage: {},
  };
}

function emptyPackageStats(): GatekeeperDailyPackageStats {
  return {
    passesUsed: 0,
    passMinutesUsed: 0,
    lastPassEndedAt: null,
    holdsCount: 0,
  };
}

function cleanPkg(raw: string): string {
  return raw.trim().toLowerCase();
}

function normalizePkgKeepCase(raw: string): string {
  return raw.trim();
}

function isProtectedPackage(
  packageName: string,
  selfPackageName: string = SELF_ANDROID_PACKAGE,
  alwaysAllowedPackages: readonly string[] = DEFAULT_EMERGENCY_PACKAGES,
): boolean {
  const pkg = cleanPkg(packageName);
  if (!pkg) return false;
  if (pkg === cleanPkg(selfPackageName)) return true;
  return alwaysAllowedPackages.some((entry) => cleanPkg(entry) === pkg);
}

export function createDefaultGatekeeperState(
  nowMs: number = Date.now(),
  tz?: TimeContext,
): GatekeeperSaveState {
  const safeNow =
    Number.isFinite(nowMs) && nowMs >= 0 ? Math.floor(nowMs) : Date.now();
  const dateKey = getLocalDateParts(safeNow, tz).dateKey;
  return {
    mode: "off",
    allowlistOnlyDuringGate: false,
    costMode: GATEKEEPER_BALANCE.defaultCostMode,
    blocklist: [],
    allowlist: [],
    activePasses: {},
    manualLocks: {},
    redeemedMicroQuestSourceIds: [],
    today: emptyDailySummary(dateKey),
    recentDays: [],
    disciplineStreak: 0,
    lastEmergencyOverrideAt: null,
    deviceAdminOptIn: false,
    updatedAt: safeNow,
  };
}

export function getGatekeeperState(
  save: SystemSaveV2,
  nowMs: number = Date.now(),
  tz?: TimeContext,
): GatekeeperSaveState {
  if (!save.gatekeeper) {
    return createDefaultGatekeeperState(nowMs, tz);
  }
  return rolloverGatekeeperDay(save.gatekeeper, nowMs, tz);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function toNonNegInt(value: unknown, fallback = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

export function sanitizeGatekeeperState(
  raw: unknown,
  nowMs: number = Date.now(),
  tz?: TimeContext,
): GatekeeperSaveState {
  const base = createDefaultGatekeeperState(nowMs, tz);
  if (!isPlainObject(raw)) {
    return base;
  }

  const mode: GatekeeperMode =
    raw.mode === "blocklist" || raw.mode === "allowlist" || raw.mode === "off"
      ? raw.mode
      : base.mode;
  const costMode: GatekeeperPassCostMode =
    raw.costMode === "gold" || raw.costMode === "xp" || raw.costMode === "micro_quest"
      ? raw.costMode
      : base.costMode;

  const seenBlock = new Set<string>();
  const blocklist: GatekeeperBlockedApp[] = [];
  if (Array.isArray(raw.blocklist)) {
    for (const item of raw.blocklist) {
      if (!isPlainObject(item)) continue;
      const pkg = typeof item.packageName === "string" ? normalizePkgKeepCase(item.packageName) : "";
      if (!pkg || seenBlock.has(pkg) || isProtectedPackage(pkg)) continue;
      seenBlock.add(pkg);
      blocklist.push({
        packageName: pkg,
        label: typeof item.label === "string" && item.label.trim() ? item.label.trim() : pkg,
        dailyLimitMinutes: toNonNegInt(
          item.dailyLimitMinutes,
          GATEKEEPER_BALANCE.defaultBlocklistDailyLimitMinutes,
        ),
        lockDuringGate: typeof item.lockDuringGate === "boolean" ? item.lockDuringGate : true,
      });
    }
  }

  const seenAllow = new Set<string>();
  const allowlist: string[] = [];
  if (Array.isArray(raw.allowlist)) {
    for (const item of raw.allowlist) {
      if (typeof item !== "string") continue;
      const pkg = normalizePkgKeepCase(item);
      if (!pkg || seenAllow.has(pkg)) continue;
      seenAllow.add(pkg);
      allowlist.push(pkg);
    }
  }

  const activePasses: Record<string, GatekeeperActivePass> = {};
  if (isPlainObject(raw.activePasses)) {
    for (const [key, item] of Object.entries(raw.activePasses)) {
      if (!isPlainObject(item)) continue;
      const pkg =
        typeof item.packageName === "string" && item.packageName.trim()
          ? normalizePkgKeepCase(item.packageName)
          : normalizePkgKeepCase(key);
      if (!pkg) continue;
      const grantedBy =
        item.grantedBy === "architect" ||
        item.grantedBy === "nezu" ||
        item.grantedBy === "self_paid" ||
        item.grantedBy === "emergency"
          ? item.grantedBy
          : "self_paid";
      const passCostMode =
        item.costMode === "gold" ||
        item.costMode === "xp" ||
        item.costMode === "micro_quest" ||
        item.costMode === "none"
          ? item.costMode
          : "none";
      activePasses[pkg] = {
        packageName: pkg,
        grantedAt: toNonNegInt(item.grantedAt),
        expiresAt: toNonNegInt(item.expiresAt),
        durationMinutes: toNonNegInt(item.durationMinutes),
        grantIndex: toNonNegInt(item.grantIndex),
        grantedBy,
        costMode: passCostMode,
        costAmount: toNonNegInt(item.costAmount),
        ...(typeof item.reason === "string" ? { reason: item.reason } : {}),
      };
    }
  }

  const manualLocks: Record<string, GatekeeperManualLock> = {};
  if (isPlainObject(raw.manualLocks)) {
    for (const [key, item] of Object.entries(raw.manualLocks)) {
      if (!isPlainObject(item)) continue;
      const pkg =
        typeof item.packageName === "string" && item.packageName.trim()
          ? normalizePkgKeepCase(item.packageName)
          : normalizePkgKeepCase(key);
      if (!pkg || isProtectedPackage(pkg)) continue;
      manualLocks[pkg] = {
        packageName: pkg,
        lockedUntil: toNonNegInt(item.lockedUntil),
        ...(typeof item.reason === "string" ? { reason: item.reason } : {}),
      };
    }
  }

  const redeemedMicroQuestSourceIds = Array.isArray(raw.redeemedMicroQuestSourceIds)
    ? raw.redeemedMicroQuestSourceIds
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .slice(-20)
    : [];

  let today = base.today;
  if (isPlainObject(raw.today)) {
    const perPackage: Record<string, GatekeeperDailyPackageStats> = {};
    if (isPlainObject(raw.today.perPackage)) {
      for (const [pkg, st] of Object.entries(raw.today.perPackage)) {
        if (!isPlainObject(st)) continue;
        perPackage[pkg] = {
          passesUsed: toNonNegInt(st.passesUsed),
          passMinutesUsed: toNonNegInt(st.passMinutesUsed),
          lastPassEndedAt:
            st.lastPassEndedAt === null || st.lastPassEndedAt === undefined
              ? null
              : toNonNegInt(st.lastPassEndedAt),
          holdsCount: toNonNegInt(st.holdsCount),
        };
      }
    }
    today = {
      dateKey:
        typeof raw.today.dateKey === "string" && raw.today.dateKey.trim()
          ? raw.today.dateKey.trim()
          : base.today.dateKey,
      checkIns: toNonNegInt(raw.today.checkIns),
      passesGranted: toNonNegInt(raw.today.passesGranted),
      passMinutesGranted: toNonNegInt(raw.today.passMinutesGranted),
      holds: toNonNegInt(raw.today.holds),
      emergencyOverrides: toNonNegInt(raw.today.emergencyOverrides),
      perPackage,
    };
  }

  const recentDays: GatekeeperHistoryDay[] = [];
  if (Array.isArray(raw.recentDays)) {
    for (const day of raw.recentDays) {
      if (!isPlainObject(day)) continue;
      if (typeof day.dateKey !== "string" || !day.dateKey.trim()) continue;
      recentDays.push({
        dateKey: day.dateKey.trim(),
        checkIns: toNonNegInt(day.checkIns),
        passesGranted: toNonNegInt(day.passesGranted),
        holds: toNonNegInt(day.holds),
        emergencyOverrides: toNonNegInt(day.emergencyOverrides),
      });
    }
  }

  return rolloverGatekeeperDay(
    {
      mode,
      allowlistOnlyDuringGate: Boolean(raw.allowlistOnlyDuringGate),
      costMode,
      blocklist,
      allowlist,
      activePasses,
      manualLocks,
      redeemedMicroQuestSourceIds,
      today,
      recentDays: recentDays.slice(-GATEKEEPER_BALANCE.maxRecentDays),
      disciplineStreak: toNonNegInt(raw.disciplineStreak),
      lastEmergencyOverrideAt:
        raw.lastEmergencyOverrideAt === null || raw.lastEmergencyOverrideAt === undefined
          ? null
          : toNonNegInt(raw.lastEmergencyOverrideAt),
      deviceAdminOptIn: Boolean(raw.deviceAdminOptIn),
      updatedAt: toNonNegInt(raw.updatedAt, base.updatedAt),
    },
    nowMs,
    tz,
  );
}

/**
 * Prunes expired manual locks & active passes (preserving `lastPassEndedAt` so
 * escalating cooldowns are computed from the actual end of the pass), and rolls
 * daily counters & discipline streak when the local date changes.
 */
export function rolloverGatekeeperDay(
  state: GatekeeperSaveState,
  nowMs: number,
  tz?: TimeContext,
): GatekeeperSaveState {
  const safeNow = assertValidTimestamp(nowMs);
  const todayKey = getLocalDateParts(safeNow, tz).dateKey;

  let changed = false;
  const nextManualLocks: Record<string, GatekeeperManualLock> = {};
  for (const [pkg, lock] of Object.entries(state.manualLocks)) {
    if (lock.lockedUntil > safeNow) {
      nextManualLocks[pkg] = lock;
    } else {
      changed = true;
    }
  }

  const nextPerPackage: Record<string, GatekeeperDailyPackageStats> = {};
  for (const [pkg, st] of Object.entries(state.today.perPackage)) {
    nextPerPackage[pkg] = { ...st };
  }

  const nextActivePasses: Record<string, GatekeeperActivePass> = {};
  for (const [pkg, pass] of Object.entries(state.activePasses)) {
    if (pass.expiresAt > safeNow) {
      nextActivePasses[pkg] = pass;
    } else {
      changed = true;
      // Preserve lastPassEndedAt so cooldown runs from actual expiry timestamp.
      const prevStats = nextPerPackage[pkg] ?? emptyPackageStats();
      const prevEnded = prevStats.lastPassEndedAt ?? 0;
      if (pass.expiresAt > prevEnded) {
        nextPerPackage[pkg] = {
          ...prevStats,
          lastPassEndedAt: pass.expiresAt,
        };
      }
    }
  }

  if (state.today.dateKey === todayKey) {
    if (!changed) {
      return state;
    }
    return {
      ...state,
      activePasses: nextActivePasses,
      manualLocks: nextManualLocks,
      today: {
        ...state.today,
        perPackage: nextPerPackage,
      },
    };
  }

  // Date rolled over: record previous day into recentDays and update disciplineStreak.
  const prevDay = state.today;
  const nextRecentDays: GatekeeperHistoryDay[] = [
    ...state.recentDays.filter((d) => d.dateKey !== prevDay.dateKey),
    {
      dateKey: prevDay.dateKey,
      checkIns: prevDay.checkIns,
      passesGranted: prevDay.passesGranted,
      holds: prevDay.holds,
      emergencyOverrides: prevDay.emergencyOverrides,
    },
  ].slice(-GATEKEEPER_BALANCE.maxRecentDays);

  let nextStreak = state.disciplineStreak;
  if (prevDay.emergencyOverrides > 0) {
    nextStreak = 0;
  } else if (prevDay.holds > 0 || prevDay.checkIns > 0) {
    nextStreak = state.disciplineStreak + 1;
  }

  return {
    ...state,
    activePasses: nextActivePasses,
    manualLocks: nextManualLocks,
    redeemedMicroQuestSourceIds: state.redeemedMicroQuestSourceIds.slice(-20),
    today: emptyDailySummary(todayKey),
    recentDays: nextRecentDays,
    disciplineStreak: nextStreak,
    updatedAt: safeNow,
  };
}

/**
 * Deterministic access evaluation matching native Kotlin `GatekeeperPolicy.kt`.
 */
export function evaluatePackageAccess(params: {
  state: GatekeeperSaveState;
  packageName: string;
  nowMs: number;
  usageTodayMinutes: number;
  isGateActive: boolean;
  selfPackageName?: string;
  alwaysAllowedPackages?: readonly string[];
  defaultAllowlistPackages?: readonly string[];
}): AccessEvaluationResult {
  const pkg = normalizePkgKeepCase(params.packageName);
  const selfPkg = params.selfPackageName ?? SELF_ANDROID_PACKAGE;
  const alwaysAllowed = params.alwaysAllowedPackages ?? DEFAULT_EMERGENCY_PACKAGES;
  const defaultAllowlist = params.defaultAllowlistPackages ?? DEFAULT_ALLOWLIST_FALLBACK_PACKAGES;

  if (!pkg || isProtectedPackage(pkg, selfPkg, alwaysAllowed)) {
    return {
      blocked: false,
      reason: "safety_exempt",
      limitMinutes: 0,
      passExpiresAt: null,
      manualLockUntil: null,
    };
  }

  const activePass = params.state.activePasses[pkg];
  if (activePass && activePass.expiresAt > params.nowMs) {
    return {
      blocked: false,
      reason: "active_pass",
      limitMinutes: 0,
      passExpiresAt: activePass.expiresAt,
      manualLockUntil: null,
    };
  }

  const manualLock = params.state.manualLocks[pkg];
  if (manualLock && manualLock.lockedUntil > params.nowMs) {
    return {
      blocked: true,
      reason: "manual_lock",
      limitMinutes: 0,
      passExpiresAt: null,
      manualLockUntil: manualLock.lockedUntil,
    };
  }

  if (params.state.mode === "off") {
    return {
      blocked: false,
      reason: "mode_off",
      limitMinutes: 0,
      passExpiresAt: null,
      manualLockUntil: null,
    };
  }

  if (params.state.mode === "allowlist") {
    if (params.state.allowlistOnlyDuringGate && !params.isGateActive) {
      return {
        blocked: false,
        reason: "allowed",
        limitMinutes: 0,
        passExpiresAt: null,
        manualLockUntil: null,
      };
    }
    const cleanTarget = cleanPkg(pkg);
    const inUserList = params.state.allowlist.some((p) => cleanPkg(p) === cleanTarget);
    const inDefaultList = defaultAllowlist.some((p) => cleanPkg(p) === cleanTarget);
    if (inUserList || inDefaultList) {
      return {
        blocked: false,
        reason: "allowed",
        limitMinutes: 0,
        passExpiresAt: null,
        manualLockUntil: null,
      };
    }
    return {
      blocked: true,
      reason: "allowlist_blocked",
      limitMinutes: 0,
      passExpiresAt: null,
      manualLockUntil: null,
    };
  }

  // blocklist mode
  const cleanTarget = cleanPkg(pkg);
  const entry = params.state.blocklist.find((b) => cleanPkg(b.packageName) === cleanTarget);
  if (!entry) {
    return {
      blocked: false,
      reason: "allowed",
      limitMinutes: 0,
      passExpiresAt: null,
      manualLockUntil: null,
    };
  }

  if (params.isGateActive && entry.lockDuringGate) {
    return {
      blocked: true,
      reason: "blocklist_gate",
      limitMinutes: entry.dailyLimitMinutes,
      passExpiresAt: null,
      manualLockUntil: null,
    };
  }

  if (entry.dailyLimitMinutes <= 0) {
    return {
      blocked: true,
      reason: "blocklist_always",
      limitMinutes: 0,
      passExpiresAt: null,
      manualLockUntil: null,
    };
  }

  if (params.usageTodayMinutes >= entry.dailyLimitMinutes) {
    return {
      blocked: true,
      reason: "blocklist_limit",
      limitMinutes: entry.dailyLimitMinutes,
      passExpiresAt: null,
      manualLockUntil: null,
    };
  }

  return {
    blocked: false,
    reason: "allowed",
    limitMinutes: entry.dailyLimitMinutes,
    passExpiresAt: null,
    manualLockUntil: null,
  };
}

export function getNextPassPreview(
  state: GatekeeperSaveState,
  packageName: string,
  nowMs: number,
  tz?: TimeContext,
): {
  grantIndex: number;
  passesUsedToday: number;
  passesRemainingToday: number;
  globalPassesRemainingToday: number;
  durationMinutes: number;
  costMode: GatekeeperPassCostMode;
  costAmount: number;
  cooldownUntil: number | null;
  cooldownRemainingMs: number;
} {
  const rolled = rolloverGatekeeperDay(state, nowMs, tz);
  const pkg = normalizePkgKeepCase(packageName);
  const pkgStats = rolled.today.perPackage[pkg] ?? emptyPackageStats();
  const grantIndex = Math.min(
    pkgStats.passesUsed,
    GATEKEEPER_BALANCE.diminishingPassMinutes.length - 1,
  );
  const baseDuration =
    pkgStats.passesUsed >= GATEKEEPER_BALANCE.maxPassesPerPackagePerDay
      ? 0
      : GATEKEEPER_BALANCE.diminishingPassMinutes[grantIndex];
  const remainingPkgMins = Math.max(
    0,
    GATEKEEPER_BALANCE.maxPassMinutesPerPackagePerDay - pkgStats.passMinutesUsed,
  );
  const remainingGlobalMins = Math.max(
    0,
    GATEKEEPER_BALANCE.maxTotalPassMinutesPerDay - rolled.today.passMinutesGranted,
  );
  const durationMinutes = Math.min(baseDuration, remainingPkgMins, remainingGlobalMins);

  const costAmount =
    rolled.costMode === "gold"
      ? GATEKEEPER_BALANCE.passGoldCostByGrantIndex[grantIndex]
      : rolled.costMode === "xp"
        ? GATEKEEPER_BALANCE.passXpCostByGrantIndex[grantIndex]
        : GATEKEEPER_BALANCE.passMicroQuestMinutes;

  let cooldownUntil: number | null = null;
  let cooldownRemainingMs = 0;
  if (pkgStats.passesUsed > 0 && pkgStats.lastPassEndedAt !== null) {
    const cdIdx = Math.min(
      pkgStats.passesUsed - 1,
      GATEKEEPER_BALANCE.cooldownMinutesByGrantIndex.length - 1,
    );
    const cdMs = GATEKEEPER_BALANCE.cooldownMinutesByGrantIndex[cdIdx] * TIME_CONSTANTS.msPerMinute;
    const until = pkgStats.lastPassEndedAt + cdMs;
    if (nowMs < until) {
      cooldownUntil = until;
      cooldownRemainingMs = until - nowMs;
    }
  }

  return {
    grantIndex,
    passesUsedToday: pkgStats.passesUsed,
    passesRemainingToday: Math.max(
      0,
      GATEKEEPER_BALANCE.maxPassesPerPackagePerDay - pkgStats.passesUsed,
    ),
    globalPassesRemainingToday: Math.max(
      0,
      GATEKEEPER_BALANCE.maxTotalPassesPerDay - rolled.today.passesGranted,
    ),
    durationMinutes,
    costMode: rolled.costMode,
    costAmount,
    cooldownUntil,
    cooldownRemainingMs,
  };
}

/**
 * Deterministic PASS eligibility check.
 * Hard ceilings, diminishing grants, and escalating cooldowns CANNOT be waived by AI or Nezu.
 * Only cost can be waived when `grantedBy === "nezu" && waiveCost === true`.
 */
export function evaluatePassEligibility(
  save: SystemSaveV2,
  rawState: GatekeeperSaveState,
  input: {
    packageName: string;
    requestedMinutes?: number;
    grantedBy: Exclude<GatekeeperPassGranter, "emergency">;
    waiveCost?: boolean;
  },
  nowMs: number,
  tz?: TimeContext,
): PassEligibilityResult {
  const safeNow = assertValidTimestamp(nowMs);
  const pkg = normalizePkgKeepCase(input.packageName);
  if (!pkg || isProtectedPackage(pkg)) {
    return {
      eligible: false,
      reason: "INVALID_PACKAGE",
      message: "Invalid or protected package name.",
    };
  }

  const state = rolloverGatekeeperDay(rawState, safeNow, tz);

  if (state.activePasses[pkg] && state.activePasses[pkg].expiresAt > safeNow) {
    return {
      eligible: false,
      reason: "ALREADY_ACTIVE",
      message: `A PASS for ${pkg} is already active.`,
    };
  }

  const pkgStats = state.today.perPackage[pkg] ?? emptyPackageStats();

  if (pkgStats.passesUsed >= GATEKEEPER_BALANCE.maxPassesPerPackagePerDay) {
    return {
      eligible: false,
      reason: "PACKAGE_DAILY_LIMIT_REACHED",
      message: `Daily PASS limit reached for ${pkg} (${GATEKEEPER_BALANCE.maxPassesPerPackagePerDay}/${GATEKEEPER_BALANCE.maxPassesPerPackagePerDay}).`,
    };
  }

  if (pkgStats.passMinutesUsed >= GATEKEEPER_BALANCE.maxPassMinutesPerPackagePerDay) {
    return {
      eligible: false,
      reason: "PACKAGE_DAILY_MINUTES_REACHED",
      message: `Daily PASS minutes ceiling reached for ${pkg} (${GATEKEEPER_BALANCE.maxPassMinutesPerPackagePerDay} min).`,
    };
  }

  if (state.today.passesGranted >= GATEKEEPER_BALANCE.maxTotalPassesPerDay) {
    return {
      eligible: false,
      reason: "GLOBAL_DAILY_LIMIT_REACHED",
      message: `Global daily PASS ceiling reached (${GATEKEEPER_BALANCE.maxTotalPassesPerDay}/${GATEKEEPER_BALANCE.maxTotalPassesPerDay}).`,
    };
  }

  if (state.today.passMinutesGranted >= GATEKEEPER_BALANCE.maxTotalPassMinutesPerDay) {
    return {
      eligible: false,
      reason: "GLOBAL_DAILY_MINUTES_REACHED",
      message: `Global daily PASS minutes ceiling reached (${GATEKEEPER_BALANCE.maxTotalPassMinutesPerDay} min).`,
    };
  }

  if (pkgStats.passesUsed > 0 && pkgStats.lastPassEndedAt !== null) {
    const cdIdx = Math.min(
      pkgStats.passesUsed - 1,
      GATEKEEPER_BALANCE.cooldownMinutesByGrantIndex.length - 1,
    );
    const cooldownMs =
      GATEKEEPER_BALANCE.cooldownMinutesByGrantIndex[cdIdx] * TIME_CONSTANTS.msPerMinute;
    const cooldownUntil = pkgStats.lastPassEndedAt + cooldownMs;
    if (safeNow < cooldownUntil) {
      const remainingMs = cooldownUntil - safeNow;
      const minsLeft = Math.ceil(remainingMs / TIME_CONSTANTS.msPerMinute);
      return {
        eligible: false,
        reason: "COOLDOWN_ACTIVE",
        message: `Cooldown active for ${pkg}. Wait ${minsLeft} min before requesting another PASS.`,
        cooldownUntil,
        remainingMs,
      };
    }
  }

  const grantIndex = Math.min(
    pkgStats.passesUsed,
    GATEKEEPER_BALANCE.diminishingPassMinutes.length - 1,
  );
  const baseMax = GATEKEEPER_BALANCE.diminishingPassMinutes[grantIndex];
  const remainingPkgMins =
    GATEKEEPER_BALANCE.maxPassMinutesPerPackagePerDay - pkgStats.passMinutesUsed;
  const remainingGlobalMins =
    GATEKEEPER_BALANCE.maxTotalPassMinutesPerDay - state.today.passMinutesGranted;
  const maxAllowedMinutes = Math.min(baseMax, remainingPkgMins, remainingGlobalMins);

  if (maxAllowedMinutes <= 0) {
    return {
      eligible: false,
      reason: "GLOBAL_DAILY_MINUTES_REACHED",
      message: "No PASS minutes remaining today.",
    };
  }

  const hasReq =
    typeof input.requestedMinutes === "number" && Number.isFinite(input.requestedMinutes);
  const requestedInt = hasReq ? Math.floor(input.requestedMinutes!) : maxAllowedMinutes;
  const grantedMinutes = Math.max(1, Math.min(requestedInt, maxAllowedMinutes));
  const clamped = hasReq && requestedInt > maxAllowedMinutes;

  const waiveCost = input.grantedBy === "nezu" && input.waiveCost === true;
  let costMode: GatekeeperPassCostMode | "none" = waiveCost ? "none" : state.costMode;
  let costAmount = 0;
  let microQuestSourceId: string | undefined;

  if (!waiveCost) {
    if (state.costMode === "gold") {
      costAmount = GATEKEEPER_BALANCE.passGoldCostByGrantIndex[grantIndex];
      if (save.player.gold < costAmount) {
        return {
          eligible: false,
          reason: "INSUFFICIENT_GOLD",
          message: `Need ${costAmount} gold for this PASS (you have ${save.player.gold}).`,
          costAmount,
          available: save.player.gold,
        };
      }
    } else if (state.costMode === "xp") {
      costAmount = GATEKEEPER_BALANCE.passXpCostByGrantIndex[grantIndex];
      if (save.player.totalXP < costAmount) {
        return {
          eligible: false,
          reason: "INSUFFICIENT_XP",
          message: `Need ${costAmount} XP for this PASS (you have ${save.player.totalXP}).`,
          costAmount,
          available: save.player.totalXP,
        };
      }
    } else {
      // micro_quest: require a recent >= 15 min study session not yet redeemed
      const sessions = save.recordedSessions ?? [];
      const redeemed = new Set(state.redeemedMicroQuestSourceIds);
      const qualifying = [...sessions]
        .sort((a, b) => b.endedAt - a.endedAt)
        .find(
          (s) =>
            s.durationMinutes >= GATEKEEPER_BALANCE.passMicroQuestMinutes &&
            safeNow - s.endedAt <= GATEKEEPER_BALANCE.passMicroQuestLookbackMs &&
            safeNow >= s.endedAt - TIME_CONSTANTS.msPerMinute &&
            !redeemed.has(s.sourceId),
        );
      if (!qualifying) {
        return {
          eligible: false,
          reason: "MICRO_QUEST_REQUIRED",
          message: `Complete a ${GATEKEEPER_BALANCE.passMicroQuestMinutes}-minute focus session (within the last ${Math.round(GATEKEEPER_BALANCE.passMicroQuestLookbackMs / TIME_CONSTANTS.msPerMinute)} min) to unlock this PASS.`,
          costAmount: GATEKEEPER_BALANCE.passMicroQuestMinutes,
          available: 0,
        };
      }
      costAmount = GATEKEEPER_BALANCE.passMicroQuestMinutes;
      microQuestSourceId = qualifying.sourceId;
    }
  }

  return {
    eligible: true,
    grantedMinutes,
    maxAllowedMinutes,
    clamped,
    grantIndex,
    costMode,
    costAmount,
    ...(microQuestSourceId ? { microQuestSourceId } : {}),
    expiresAt: safeNow + grantedMinutes * TIME_CONSTANTS.msPerMinute,
  };
}

/**
 * Grants a deterministic timed PASS, charging the ledger (gold/XP) or consuming
 * a qualifying micro-quest study session. Zero ledger drift guaranteed.
 */
export function grantGatekeeperPass(
  save: SystemSaveV2,
  input: {
    packageName: string;
    requestedMinutes?: number;
    grantedBy: Exclude<GatekeeperPassGranter, "emergency">;
    waiveCost?: boolean;
    reason?: string;
    idempotencyKey?: string;
  },
  nowMs: number,
  tz?: TimeContext,
): GrantPassResult {
  const safeNow = assertValidTimestamp(nowMs);
  const currentState = getGatekeeperState(save, safeNow, tz);
  const eligibility = evaluatePassEligibility(save, currentState, input, safeNow, tz);
  if (!eligibility.eligible) {
    return {
      ok: false,
      reason: eligibility.reason,
      message: eligibility.message,
      cooldownUntil: eligibility.cooldownUntil,
      remainingMs: eligibility.remainingMs,
      costAmount: eligibility.costAmount,
      available: eligibility.available,
    };
  }

  const pkg = normalizePkgKeepCase(input.packageName);
  let workingSave = save;
  const ledgerNote = `Gatekeeper PASS: ${pkg} (${eligibility.grantedMinutes}m via ${input.grantedBy})`;

  if (eligibility.costMode === "gold" && eligibility.costAmount > 0) {
    const spend = applyGoldSpend(
      workingSave,
      eligibility.costAmount,
      "gatekeeper_pass",
      safeNow,
      {
        refId: pkg,
        note: ledgerNote,
        idempotencyKey: input.idempotencyKey,
      },
    );
    if (!spend.ok) {
      return {
        ok: false,
        reason: spend.reason,
        message:
          spend.reason === "DUPLICATE_TRANSACTION"
            ? "PASS transaction already applied."
            : `Need ${spend.cost} gold (have ${spend.availableGold}).`,
        costAmount: spend.cost,
        available: spend.availableGold,
      };
    }
    workingSave = spend.save;
  } else if (eligibility.costMode === "xp" && eligibility.costAmount > 0) {
    const spend = applyXpSpend(
      workingSave,
      eligibility.costAmount,
      "gatekeeper_pass",
      safeNow,
      {
        refId: pkg,
        note: ledgerNote,
        idempotencyKey: input.idempotencyKey,
      },
    );
    if (!spend.ok) {
      return {
        ok: false,
        reason: spend.reason,
        message:
          spend.reason === "DUPLICATE_TRANSACTION"
            ? "PASS transaction already applied."
            : `Need ${spend.cost} XP (have ${spend.availableXP}).`,
        costAmount: spend.cost,
        available: spend.availableXP,
      };
    }
    workingSave = spend.save;
  }

  const pass: GatekeeperActivePass = {
    packageName: pkg,
    grantedAt: safeNow,
    expiresAt: eligibility.expiresAt,
    durationMinutes: eligibility.grantedMinutes,
    grantIndex: eligibility.grantIndex,
    grantedBy: input.grantedBy,
    costMode: eligibility.costMode,
    costAmount: eligibility.costAmount,
    ...(input.reason?.trim() ? { reason: input.reason.trim().slice(0, 160) } : {}),
  };

  const nextManualLocks = { ...currentState.manualLocks };
  delete nextManualLocks[pkg];

  const prevPkgStats = currentState.today.perPackage[pkg] ?? emptyPackageStats();
  const nextRedeemed = eligibility.microQuestSourceId
    ? [...currentState.redeemedMicroQuestSourceIds, eligibility.microQuestSourceId].slice(-20)
    : currentState.redeemedMicroQuestSourceIds;

  const nextGatekeeper: GatekeeperSaveState = {
    ...currentState,
    activePasses: {
      ...currentState.activePasses,
      [pkg]: pass,
    },
    manualLocks: nextManualLocks,
    redeemedMicroQuestSourceIds: nextRedeemed,
    today: {
      ...currentState.today,
      passesGranted: currentState.today.passesGranted + 1,
      passMinutesGranted: currentState.today.passMinutesGranted + eligibility.grantedMinutes,
      perPackage: {
        ...currentState.today.perPackage,
        [pkg]: {
          ...prevPkgStats,
          passesUsed: prevPkgStats.passesUsed + 1,
          passMinutesUsed: prevPkgStats.passMinutesUsed + eligibility.grantedMinutes,
          lastPassEndedAt: eligibility.expiresAt,
        },
      },
    },
    updatedAt: safeNow,
  };

  const nextSave: SystemSaveV2 = {
    ...workingSave,
    gatekeeper: nextGatekeeper,
    updatedAt: safeNow,
  };

  return {
    ok: true,
    save: nextSave,
    gatekeeper: nextGatekeeper,
    pass,
    clamped: eligibility.clamped,
    costMode: eligibility.costMode,
    costAmount: eligibility.costAmount,
  };
}

/**
 * Forces a temporary lock on a package (e.g. Nezu `lock_app`).
 * Revokes any active PASS for that package immediately.
 */
export function applyManualLock(
  save: SystemSaveV2,
  input: {
    packageName: string;
    minutes?: number;
    reason?: string;
  },
  nowMs: number,
  tz?: TimeContext,
): ManualLockResult {
  const safeNow = assertValidTimestamp(nowMs);
  const pkg = normalizePkgKeepCase(input.packageName);
  if (!pkg) {
    return { ok: false, error: "packageName is required." };
  }
  if (isProtectedPackage(pkg)) {
    return { ok: false, error: `Cannot lock protected system/emergency package: ${pkg}.` };
  }

  const rawMinutes =
    typeof input.minutes === "number" && Number.isFinite(input.minutes)
      ? Math.floor(input.minutes)
      : 60;
  const minutes = Math.max(1, Math.min(GATEKEEPER_BALANCE.maxManualLockMinutes, rawMinutes));
  const lockedUntil = safeNow + minutes * TIME_CONSTANTS.msPerMinute;

  const state = getGatekeeperState(save, safeNow, tz);
  const nextPasses = { ...state.activePasses };
  const nextPerPackage = { ...state.today.perPackage };
  const existingPass = nextPasses[pkg];
  if (existingPass) {
    delete nextPasses[pkg];
    const prevStats = nextPerPackage[pkg] ?? emptyPackageStats();
    nextPerPackage[pkg] = {
      ...prevStats,
      lastPassEndedAt: Math.min(existingPass.expiresAt, safeNow),
    };
  }

  const lock: GatekeeperManualLock = {
    packageName: pkg,
    lockedUntil,
    ...(input.reason?.trim() ? { reason: input.reason.trim().slice(0, 160) } : {}),
  };

  const nextGatekeeper: GatekeeperSaveState = {
    ...state,
    activePasses: nextPasses,
    manualLocks: {
      ...state.manualLocks,
      [pkg]: lock,
    },
    today: {
      ...state.today,
      perPackage: nextPerPackage,
    },
    updatedAt: safeNow,
  };

  return {
    ok: true,
    save: {
      ...save,
      gatekeeper: nextGatekeeper,
      updatedAt: safeNow,
    },
    gatekeeper: nextGatekeeper,
    lock,
  };
}

export function recordGatekeeperHold(
  save: SystemSaveV2,
  packageName: string,
  nowMs: number,
  tz?: TimeContext,
): { save: SystemSaveV2; gatekeeper: GatekeeperSaveState } {
  const safeNow = assertValidTimestamp(nowMs);
  const pkg = normalizePkgKeepCase(packageName) || "unknown";
  const state = getGatekeeperState(save, safeNow, tz);
  const prevStats = state.today.perPackage[pkg] ?? emptyPackageStats();

  const nextGatekeeper: GatekeeperSaveState = {
    ...state,
    today: {
      ...state.today,
      holds: state.today.holds + 1,
      perPackage: {
        ...state.today.perPackage,
        [pkg]: {
          ...prevStats,
          holdsCount: prevStats.holdsCount + 1,
        },
      },
    },
    updatedAt: safeNow,
  };

  return {
    save: {
      ...save,
      gatekeeper: nextGatekeeper,
      updatedAt: safeNow,
    },
    gatekeeper: nextGatekeeper,
  };
}

/**
 * Merges events recorded natively in SharedPreferences while JS was killed or backgrounded.
 */
export function mergeNativeGatekeeperEvents(
  save: SystemSaveV2,
  events: readonly GatekeeperNativeEvent[],
  nowMs: number,
  tz?: TimeContext,
): { save: SystemSaveV2; gatekeeper: GatekeeperSaveState; mergedCount: number } {
  const safeNow = assertValidTimestamp(nowMs);
  let state = getGatekeeperState(save, safeNow, tz);
  if (events.length === 0) {
    return { save: { ...save, gatekeeper: state }, gatekeeper: state, mergedCount: 0 };
  }

  let mergedCount = 0;
  for (const event of events) {
    const pkg = normalizePkgKeepCase(event.packageName || "unknown");
    const eventTime =
      typeof event.time === "number" && Number.isFinite(event.time) && event.time >= 0
        ? Math.floor(event.time)
        : safeNow;

    if (event.kind === "checkin") {
      state = {
        ...state,
        today: {
          ...state.today,
          checkIns: state.today.checkIns + 1,
        },
        updatedAt: safeNow,
      };
      mergedCount += 1;
    } else if (event.kind === "hold") {
      const prevStats = state.today.perPackage[pkg] ?? emptyPackageStats();
      state = {
        ...state,
        today: {
          ...state.today,
          holds: state.today.holds + 1,
          perPackage: {
            ...state.today.perPackage,
            [pkg]: {
              ...prevStats,
              holdsCount: prevStats.holdsCount + 1,
            },
          },
        },
        updatedAt: safeNow,
      };
      mergedCount += 1;
    } else if (event.kind === "emergency_override") {
      const mins = Math.max(
        1,
        Math.floor(event.durationMinutes ?? GATEKEEPER_BALANCE.emergencyOverrideUnlockMinutes),
      );
      const expiresAt = eventTime + mins * TIME_CONSTANTS.msPerMinute;
      const nextPasses = { ...state.activePasses };
      if (expiresAt > safeNow) {
        nextPasses[pkg] = {
          packageName: pkg,
          grantedAt: eventTime,
          expiresAt,
          durationMinutes: mins,
          grantIndex: state.today.perPackage[pkg]?.passesUsed ?? 0,
          grantedBy: "emergency",
          costMode: "none",
          costAmount: 0,
          reason: "60s emergency override",
        };
      }
      state = {
        ...state,
        activePasses: nextPasses,
        today: {
          ...state.today,
          emergencyOverrides: state.today.emergencyOverrides + 1,
        },
        disciplineStreak: 0,
        lastEmergencyOverrideAt: eventTime,
        updatedAt: safeNow,
      };
      mergedCount += 1;
    }
  }

  return {
    save: {
      ...save,
      gatekeeper: state,
      updatedAt: safeNow,
    },
    gatekeeper: state,
    mergedCount,
  };
}

export function verifyEmergencyOverridePhrase(input: string): boolean {
  return (
    input.trim().replace(/\s+/g, " ").toUpperCase() ===
    GATEKEEPER_BALANCE.emergencyOverridePhrase
  );
}
