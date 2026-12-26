/**
 * Versioned save schema (v2) for THE SYSTEM (StudyFlow v2).
 * All times are stored as finite integer epoch milliseconds.
 * Total XP and gold are audited against the append-only ledger.
 */

import {
  computeLevelState,
  CONSUMABLE_BALANCE,
  type SystemRank,
} from "./balance";
import {
  isArmorId,
  isArtifactId,
  isEnemyId,
  isEquipmentId,
  isLegendaryWeaponId,
  isShadowId,
  isSkillId,
  isWeaponId,
  SKILL_CATALOG,
  type ArmorId,
  type ArtifactId,
  type EnemyId,
  type EquipmentId,
  type LegendaryWeaponId,
  type ShadowId,
  type SkillId,
  type WeaponId,
} from "./catalog";
import {
  auditLedgerTotals,
  validateLedgerEntry,
  type LedgerEntry,
} from "./ledger";
import { DAY1_ACHIEVEMENT_IDS } from "./day1-loadout";

export const CURRENT_SAVE_SCHEMA_VERSION = 2 as const;

export const V1_HUNTER_STORAGE_KEY = "hunterProfile";
export const V2_SYSTEM_SAVE_STORAGE_KEY = "the_system_save_v2";
export const V1_BACKUP_STORAGE_KEY_PREFIX = "hunterProfile_backup_v1_";
export const V1_LATEST_BACKUP_META_KEY = "the_system_v1_backup_meta";
export const V2_CORRUPT_BACKUP_KEY_PREFIX = "the_system_corrupt_v2_";

export type CoreStatKey = "INT" | "WIS" | "VIT" | "AGI" | "PER";
export const CORE_STAT_KEYS: readonly CoreStatKey[] = [
  "INT",
  "WIS",
  "VIT",
  "AGI",
  "PER",
] as const;

export type CoreStats = Record<CoreStatKey, number>;

export type StudySessionType = "cours" | "td" | "tp" | "revision";

export type BossTrophyV2 = {
  id: string;
  bossName: string;
  subject: string;
  defeatedAt: number;
  timeTakenSeconds: number;
};

export type CustomReward = {
  id: string;
  name: string;
  cost: number;
  createdAt: number;
};

export type ActiveGateState = {
  id: string;
  startedAt: number;
  endsAt: number;
  durationMs: number;
  enemyId: EnemyId;
  moduleId?: string;
  subject: string;
  sessionType: StudySessionType;
  strictMode: boolean;
  pausedAt: number | null;
  totalPausedMs: number;
  keepScreenOn?: boolean;
  isPenaltyGate?: boolean;
  isStemOverride?: boolean | null;
  breakEndsAt?: number | null;
  breaksTakenPhases?: number[];
  backgroundedAt?: number | null;
  notificationId?: string | null;
  breakNotificationId?: string | null;
};

export type RecordedStudySessionMode =
  | "session"
  | "gate_clear"
  | "gate_retreat"
  | "red_gate_clear";

export type RecordedStudySession = {
  id: string;
  sourceId: string;
  startedAt: number;
  endedAt: number;
  durationMinutes: number;
  mode: RecordedStudySessionMode;
  sessionType: StudySessionType;
  moduleId?: string;
  subject: string;
  xpAwarded: number;
  goldAwarded: number;
};

export type BossRaidStatus = "active" | "cleared" | "missed";

export type BossRaid = {
  id: string;
  moduleId: string;
  moduleName: string;
  title: string;
  examDateMs: number;
  targetMinutes: number;
  damageMinutes: number;
  status: BossRaidStatus;
  createdAt: number;
  clearedAt: number | null;
  rewardSourceId: string;
  archived?: boolean;
};

export type PendingPenaltyQuest = {
  id: string;
  createdAt: number;
  durationMinutes: number;
  resolvedAt: number | null;
  ignoredAt: number | null;
};

export type V1BackupMetadata = {
  backupKey: string;
  sourceKey: string;
  createdAt: number;
  byteLength: number;
};

export type LegacyMigrationMeta = {
  v1Rank: string | null;
  v1BackupKey: string | null;
  v1PenaltiesCount: number;
  v1EquippedWeapon: EquipmentId | null;
  v1EquippedLegendary: LegendaryWeaponId | null;
};

export type GatekeeperMode = "off" | "blocklist" | "allowlist";

export type GatekeeperPassCostMode = "gold" | "xp" | "micro_quest";

export type GatekeeperPassGranter = "architect" | "nezu" | "self_paid" | "emergency";

export type GatekeeperBlockedApp = {
  packageName: string;
  label: string;
  dailyLimitMinutes: number;
  lockDuringGate: boolean;
};

export type GatekeeperActivePass = {
  packageName: string;
  grantedAt: number;
  expiresAt: number;
  durationMinutes: number;
  grantIndex: number;
  grantedBy: GatekeeperPassGranter;
  costMode: GatekeeperPassCostMode | "none";
  costAmount: number;
  reason?: string;
};

export type GatekeeperManualLock = {
  packageName: string;
  lockedUntil: number;
  reason?: string;
};

export type GatekeeperDailyPackageStats = {
  passesUsed: number;
  passMinutesUsed: number;
  lastPassEndedAt: number | null;
  holdsCount: number;
};

export type GatekeeperDailySummary = {
  dateKey: string;
  checkIns: number;
  passesGranted: number;
  passMinutesGranted: number;
  holds: number;
  emergencyOverrides: number;
  perPackage: Record<string, GatekeeperDailyPackageStats>;
};

export type GatekeeperHistoryDay = {
  dateKey: string;
  checkIns: number;
  passesGranted: number;
  holds: number;
  emergencyOverrides: number;
};

export type GatekeeperSaveState = {
  mode: GatekeeperMode;
  allowlistOnlyDuringGate: boolean;
  costMode: GatekeeperPassCostMode;
  blocklist: GatekeeperBlockedApp[];
  allowlist: string[];
  activePasses: Record<string, GatekeeperActivePass>;
  manualLocks: Record<string, GatekeeperManualLock>;
  redeemedMicroQuestSourceIds: string[];
  today: GatekeeperDailySummary;
  recentDays: GatekeeperHistoryDay[];
  disciplineStreak: number;
  lastEmergencyOverrideAt: number | null;
  deviceAdminOptIn: boolean;
  updatedAt: number;
};

export type SystemSaveV2 = {
  schemaVersion: typeof CURRENT_SAVE_SCHEMA_VERSION;
  createdAt: number;
  updatedAt: number;
  migratedFromV1At: number | null;
  player: {
    hunterName?: string;
    totalXP: number;
    level: number;
    rank: SystemRank;
    gold: number;
    stats: CoreStats;
    statXP: CoreStats;
    unspentStatPoints: number;
    streak: number;
    bestStreak: number;
    lastStudyAt: number | null;
    streakShields: number;
    streakShieldedThroughAt?: number | null;
    xpBoostExpiresAt: number | null;
  };
  inventory: {
    ownedEquipmentIds: EquipmentId[];
    ownedLegendaryIds: LegendaryWeaponId[];
    arisenShadowIds: ShadowId[];
    shadowArisenAt: Partial<Record<ShadowId, number>>;
    equippedWeaponId: WeaponId | null;
    equippedArmorId: ArmorId | null;
    equippedArtifactId: ArtifactId | null;
    equippedShadowId: ShadowId | null;
    skills: Record<SkillId, number>;
    skillPoints: number;
    customRewards: CustomReward[];
  };
  progress: {
    totalBossesDefeated: number;
    totalMissionsCompleted: number;
    bossTrophies: BossTrophyV2[];
    achievements: string[];
    tankPenaltySkipUsedAt: number | null;
    shadowArmorSkipUsedAt: number | null;
    consistencyProtectionUsedAt?: number[];
    claimedSourceIds?: string[];
    claimedDailyQuestSetDates?: Record<string, string>;
    claimedHabitDates?: Record<string, string[]>;
    bossRaids?: BossRaid[];
  };
  activeGate: ActiveGateState | null;
  pendingPenaltyQuest: PendingPenaltyQuest | null;
  recordedSessions?: RecordedStudySession[];
  gatekeeper?: GatekeeperSaveState;
  ledger: LedgerEntry[];
  legacyMeta: LegacyMigrationMeta | null;
};

export function createZeroCoreStats(): CoreStats {
  return { INT: 0, WIS: 0, VIT: 0, AGI: 0, PER: 0 };
}

export function createZeroSkillLevels(): Record<SkillId, number> {
  return {
    focus: 0,
    memory: 0,
    speed_reading: 0,
    discipline: 0,
    consistency: 0,
    endurance: 0,
  };
}

/**
 * Parses epoch ms, ISO strings, YYYY-MM-DD (anchored at UTC midnight), or
 * Date.toDateString() into a non-negative integer epoch millisecond timestamp.
 */
export function parseTimestampMs(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) {
      return null;
    }
    return Math.floor(value);
  }

  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T00:00:00.000Z`
    : trimmed;

  const parsed = Date.parse(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }
  return Math.floor(parsed);
}

export function createDefaultSystemSaveV2(nowMs: number = Date.now()): SystemSaveV2 {
  const safeNow =
    Number.isFinite(nowMs) && nowMs >= 0 ? Math.floor(nowMs) : Date.now();
  const levelState = computeLevelState(780); // Day 1 seed: first-week revision

  return {
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    createdAt: safeNow,
    updatedAt: safeNow,
    migratedFromV1At: null,
    player: {
      totalXP: 780,
      level: levelState.level,
      rank: levelState.rank,
      gold: 350,
      stats: { INT: 7, WIS: 3, VIT: 0, AGI: 0, PER: 2 },
      statXP: { INT: 600, WIS: 100, VIT: 0, AGI: 0, PER: 80 },
      unspentStatPoints: 0,
      streak: 0,
      bestStreak: 0,
      lastStudyAt: null,
      streakShields: 0,
      streakShieldedThroughAt: null,
      xpBoostExpiresAt: null,
    },
    inventory: {
      ownedEquipmentIds: ["wooden_sword"],
      ownedLegendaryIds: [],
      arisenShadowIds: ["kasaka"],
      shadowArisenAt: { kasaka: safeNow },
      equippedWeaponId: "wooden_sword",
      equippedArmorId: null,
      equippedArtifactId: null,
      equippedShadowId: "kasaka",
      skills: createZeroSkillLevels(),
      skillPoints: 0,
      customRewards: [],
    },
    progress: {
      totalBossesDefeated: 0,
      totalMissionsCompleted: 0,
      bossTrophies: [],
      achievements: [...DAY1_ACHIEVEMENT_IDS],
      tankPenaltySkipUsedAt: null,
      shadowArmorSkipUsedAt: null,
      consistencyProtectionUsedAt: [],
      claimedSourceIds: [],
      claimedDailyQuestSetDates: {},
      claimedHabitDates: {},
      bossRaids: [],
    },
    activeGate: null,
    pendingPenaltyQuest: null,
    recordedSessions: [],
    ledger: [
      { id: "day1_seed_xp", currency: "xp", source: "manual_adjustment", amount: 780, time: safeNow, note: "Day 1 seed: first-week revision (Dec 20-24)" },
      { id: "day1_seed_gold", currency: "gold", source: "manual_adjustment", amount: 350, time: safeNow, note: "Day 1 seed: first-week revision (Dec 20-24)" },
    ],
    legacyMeta: null,
  };
}

export function recomputeDerivedPlayerFields(save: SystemSaveV2): SystemSaveV2 {
  const levelState = computeLevelState(save.player.totalXP);
  return {
    ...save,
    player: {
      ...save.player,
      totalXP: levelState.totalXP,
      level: levelState.level,
      rank: levelState.rank,
    },
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value >= 0;
}

function isNullableTimestamp(value: unknown): boolean {
  return value === null || isNonNegativeInt(value);
}

const SESSION_TYPE_SET = new Set<string>(["cours", "td", "tp", "revision"]);

export function validateSystemSaveV2(
  raw: unknown,
): { ok: true; data: SystemSaveV2 } | { ok: false; errors: string[] } {
  const errors: string[] = [];

  if (!isPlainObject(raw)) {
    return { ok: false, errors: ["Save data must be a plain object."] };
  }

  if (raw.schemaVersion !== CURRENT_SAVE_SCHEMA_VERSION) {
    errors.push(`schemaVersion must be ${CURRENT_SAVE_SCHEMA_VERSION}.`);
  }
  if (!isNonNegativeInt(raw.createdAt)) {
    errors.push("createdAt must be a non-negative integer epoch ms.");
  }
  if (!isNonNegativeInt(raw.updatedAt)) {
    errors.push("updatedAt must be a non-negative integer epoch ms.");
  }
  if (!isNullableTimestamp(raw.migratedFromV1At)) {
    errors.push("migratedFromV1At must be null or a non-negative integer epoch ms.");
  }

  // player
  if (!isPlainObject(raw.player)) {
    errors.push("player must be an object.");
  } else {
    const p = raw.player;
    if (p.hunterName !== undefined) {
      if (
        typeof p.hunterName !== "string" ||
        p.hunterName.trim().length < 1 ||
        p.hunterName.trim().length > 40
      ) {
        errors.push("player.hunterName must be a trimmed string between 1 and 40 characters.");
      }
    }
    if (!isNonNegativeInt(p.totalXP)) {
      errors.push("player.totalXP must be a non-negative integer.");
    } else {
      const expected = computeLevelState(p.totalXP);
      if (p.level !== expected.level) {
        errors.push(`player.level (${String(p.level)}) does not match totalXP (${expected.level}).`);
      }
      if (p.rank !== expected.rank) {
        errors.push(`player.rank (${String(p.rank)}) does not match level rank (${expected.rank}).`);
      }
    }
    if (!isNonNegativeInt(p.gold)) errors.push("player.gold must be a non-negative integer.");
    if (!isNonNegativeInt(p.unspentStatPoints)) {
      errors.push("player.unspentStatPoints must be a non-negative integer.");
    }
    if (!isNonNegativeInt(p.streak)) errors.push("player.streak must be a non-negative integer.");
    if (!isNonNegativeInt(p.bestStreak)) errors.push("player.bestStreak must be a non-negative integer.");
    if (!isNullableTimestamp(p.lastStudyAt)) errors.push("player.lastStudyAt must be null or epoch ms.");
    if (!isNonNegativeInt(p.streakShields)) {
      errors.push("player.streakShields must be a non-negative integer.");
    } else if (p.streakShields > CONSUMABLE_BALANCE.streak_shield.maxHeld) {
      errors.push(
        `player.streakShields (${p.streakShields}) exceeds max held (${CONSUMABLE_BALANCE.streak_shield.maxHeld}).`,
      );
    }
    if (p.streakShieldedThroughAt !== undefined && !isNullableTimestamp(p.streakShieldedThroughAt)) {
      errors.push("player.streakShieldedThroughAt must be null or epoch ms.");
    }
    if (!isNullableTimestamp(p.xpBoostExpiresAt)) {
      errors.push("player.xpBoostExpiresAt must be null or epoch ms.");
    }

    for (const statBlockName of ["stats", "statXP"] as const) {
      const block = p[statBlockName];
      if (!isPlainObject(block)) {
        errors.push(`player.${statBlockName} must be an object.`);
      } else {
        for (const key of CORE_STAT_KEYS) {
          if (!isNonNegativeInt(block[key])) {
            errors.push(`player.${statBlockName}.${key} must be a non-negative integer.`);
          }
        }
      }
    }
  }

  // inventory
  if (!isPlainObject(raw.inventory)) {
    errors.push("inventory must be an object.");
  } else {
    const inv = raw.inventory;
    if (!Array.isArray(inv.ownedEquipmentIds) || !inv.ownedEquipmentIds.every(isEquipmentId)) {
      errors.push("inventory.ownedEquipmentIds contains invalid equipment ID(s).");
    }
    if (!Array.isArray(inv.ownedLegendaryIds) || !inv.ownedLegendaryIds.every(isLegendaryWeaponId)) {
      errors.push("inventory.ownedLegendaryIds contains invalid legendary weapon ID(s).");
    }
    if (!Array.isArray(inv.arisenShadowIds) || !inv.arisenShadowIds.every(isShadowId)) {
      errors.push("inventory.arisenShadowIds contains invalid shadow ID(s).");
    }
    if (!isPlainObject(inv.shadowArisenAt)) {
      errors.push("inventory.shadowArisenAt must be an object.");
    } else {
      for (const [key, value] of Object.entries(inv.shadowArisenAt)) {
        if (!isShadowId(key)) {
          errors.push(`inventory.shadowArisenAt contains invalid shadow ID: ${key}.`);
        } else if (!isNonNegativeInt(value)) {
          errors.push(`inventory.shadowArisenAt.${key} must be a non-negative integer epoch ms.`);
        }
      }
    }
    if (inv.equippedWeaponId !== null && !isWeaponId(inv.equippedWeaponId)) {
      errors.push(`inventory.equippedWeaponId is invalid: ${String(inv.equippedWeaponId)}.`);
    }
    if (inv.equippedArmorId !== null && !isArmorId(inv.equippedArmorId)) {
      errors.push(`inventory.equippedArmorId is invalid: ${String(inv.equippedArmorId)}.`);
    }
    if (inv.equippedArtifactId !== null && !isArtifactId(inv.equippedArtifactId)) {
      errors.push(`inventory.equippedArtifactId is invalid: ${String(inv.equippedArtifactId)}.`);
    }
    if (inv.equippedShadowId !== null && !isShadowId(inv.equippedShadowId)) {
      errors.push(`inventory.equippedShadowId is invalid: ${String(inv.equippedShadowId)}.`);
    }
    if (!isPlainObject(inv.skills)) {
      errors.push("inventory.skills must be an object.");
    } else {
      for (const skillDef of SKILL_CATALOG) {
        const lvl = inv.skills[skillDef.id];
        if (!isNonNegativeInt(lvl) || lvl > skillDef.maxLevel) {
          errors.push(
            `inventory.skills.${skillDef.id} must be an integer between 0 and ${skillDef.maxLevel}.`,
          );
        }
      }
      for (const key of Object.keys(inv.skills)) {
        if (!isSkillId(key)) {
          errors.push(`inventory.skills contains unknown skill ID: ${key}.`);
        }
      }
    }
    if (!isNonNegativeInt(inv.skillPoints)) {
      errors.push("inventory.skillPoints must be a non-negative integer.");
    }
    if (!Array.isArray(inv.customRewards)) {
      errors.push("inventory.customRewards must be an array.");
    } else {
      inv.customRewards.forEach((reward, idx) => {
        if (!isPlainObject(reward)) {
          errors.push(`inventory.customRewards[${idx}] must be an object.`);
          return;
        }
        if (typeof reward.id !== "string" || !reward.id.trim()) {
          errors.push(`inventory.customRewards[${idx}].id must be a non-empty string.`);
        }
        if (typeof reward.name !== "string" || !reward.name.trim()) {
          errors.push(`inventory.customRewards[${idx}].name must be a non-empty string.`);
        }
        if (!isNonNegativeInt(reward.cost)) {
          errors.push(`inventory.customRewards[${idx}].cost must be a non-negative integer.`);
        }
        if (!isNonNegativeInt(reward.createdAt)) {
          errors.push(`inventory.customRewards[${idx}].createdAt must be epoch ms.`);
        }
      });
    }
  }

  // progress
  if (!isPlainObject(raw.progress)) {
    errors.push("progress must be an object.");
  } else {
    const prog = raw.progress;
    if (!isNonNegativeInt(prog.totalBossesDefeated)) {
      errors.push("progress.totalBossesDefeated must be a non-negative integer.");
    }
    if (!isNonNegativeInt(prog.totalMissionsCompleted)) {
      errors.push("progress.totalMissionsCompleted must be a non-negative integer.");
    }
    if (!Array.isArray(prog.bossTrophies)) {
      errors.push("progress.bossTrophies must be an array.");
    } else {
      prog.bossTrophies.forEach((trophy, idx) => {
        if (!isPlainObject(trophy)) {
          errors.push(`progress.bossTrophies[${idx}] must be an object.`);
          return;
        }
        if (typeof trophy.id !== "string" || !trophy.id.trim()) {
          errors.push(`progress.bossTrophies[${idx}].id must be a non-empty string.`);
        }
        if (typeof trophy.bossName !== "string" || !trophy.bossName.trim()) {
          errors.push(`progress.bossTrophies[${idx}].bossName must be a non-empty string.`);
        }
        if (typeof trophy.subject !== "string") {
          errors.push(`progress.bossTrophies[${idx}].subject must be a string.`);
        }
        if (!isNonNegativeInt(trophy.defeatedAt)) {
          errors.push(`progress.bossTrophies[${idx}].defeatedAt must be epoch ms.`);
        }
        if (!isNonNegativeInt(trophy.timeTakenSeconds)) {
          errors.push(`progress.bossTrophies[${idx}].timeTakenSeconds must be a non-negative integer.`);
        }
      });
    }
    if (!Array.isArray(prog.achievements) || !prog.achievements.every((a) => typeof a === "string")) {
      errors.push("progress.achievements must be an array of strings.");
    }
    if (!isNullableTimestamp(prog.tankPenaltySkipUsedAt)) {
      errors.push("progress.tankPenaltySkipUsedAt must be null or epoch ms.");
    }
    if (!isNullableTimestamp(prog.shadowArmorSkipUsedAt)) {
      errors.push("progress.shadowArmorSkipUsedAt must be null or epoch ms.");
    }
    if (prog.consistencyProtectionUsedAt !== undefined) {
      if (
        !Array.isArray(prog.consistencyProtectionUsedAt) ||
        !prog.consistencyProtectionUsedAt.every(isNonNegativeInt)
      ) {
        errors.push("progress.consistencyProtectionUsedAt must be an array of epoch ms.");
      }
    }
    if (prog.claimedSourceIds !== undefined) {
      if (
        !Array.isArray(prog.claimedSourceIds) ||
        !prog.claimedSourceIds.every((id) => typeof id === "string" && id.trim().length > 0)
      ) {
        errors.push("progress.claimedSourceIds must be an array of non-empty strings.");
      }
    }
    if (prog.claimedDailyQuestSetDates !== undefined) {
      if (!isPlainObject(prog.claimedDailyQuestSetDates)) {
        errors.push("progress.claimedDailyQuestSetDates must be an object.");
      } else {
        for (const [dateKey, sourceId] of Object.entries(prog.claimedDailyQuestSetDates)) {
          if (!dateKey.trim() || typeof sourceId !== "string" || !sourceId.trim()) {
            errors.push(`progress.claimedDailyQuestSetDates.${dateKey} must be a non-empty string.`);
          }
        }
      }
    }
    if (prog.claimedHabitDates !== undefined) {
      if (!isPlainObject(prog.claimedHabitDates)) {
        errors.push("progress.claimedHabitDates must be an object.");
      } else {
        for (const [habitId, dates] of Object.entries(prog.claimedHabitDates)) {
          if (
            !habitId.trim() ||
            !Array.isArray(dates) ||
            !dates.every((d) => typeof d === "string" && d.trim().length > 0)
          ) {
            errors.push(`progress.claimedHabitDates.${habitId} must be an array of date strings.`);
          }
        }
      }
    }
    if (prog.bossRaids !== undefined) {
      if (!Array.isArray(prog.bossRaids)) {
        errors.push("progress.bossRaids must be an array.");
      } else {
        const validRaidStatuses = new Set(["active", "cleared", "missed"]);
        prog.bossRaids.forEach((raid, idx) => {
          if (!isPlainObject(raid)) {
            errors.push(`progress.bossRaids[${idx}] must be an object.`);
            return;
          }
          if (typeof raid.id !== "string" || !raid.id.trim()) {
            errors.push(`progress.bossRaids[${idx}].id invalid.`);
          }
          if (typeof raid.moduleId !== "string" || !raid.moduleId.trim()) {
            errors.push(`progress.bossRaids[${idx}].moduleId invalid.`);
          }
          if (typeof raid.moduleName !== "string" || !raid.moduleName.trim()) {
            errors.push(`progress.bossRaids[${idx}].moduleName invalid.`);
          }
          if (typeof raid.title !== "string" || !raid.title.trim()) {
            errors.push(`progress.bossRaids[${idx}].title invalid.`);
          }
          if (!isNonNegativeInt(raid.examDateMs)) {
            errors.push(`progress.bossRaids[${idx}].examDateMs invalid.`);
          }
          if (!isNonNegativeInt(raid.targetMinutes) || raid.targetMinutes <= 0) {
            errors.push(`progress.bossRaids[${idx}].targetMinutes must be > 0.`);
          }
          if (!isNonNegativeInt(raid.damageMinutes)) {
            errors.push(`progress.bossRaids[${idx}].damageMinutes invalid.`);
          }
          if (typeof raid.status !== "string" || !validRaidStatuses.has(raid.status)) {
            errors.push(`progress.bossRaids[${idx}].status invalid.`);
          }
          if (!isNonNegativeInt(raid.createdAt)) {
            errors.push(`progress.bossRaids[${idx}].createdAt invalid.`);
          }
          if (!isNullableTimestamp(raid.clearedAt)) {
            errors.push(`progress.bossRaids[${idx}].clearedAt invalid.`);
          }
          if (typeof raid.rewardSourceId !== "string" || !raid.rewardSourceId.trim()) {
            errors.push(`progress.bossRaids[${idx}].rewardSourceId invalid.`);
          }
          if (raid.archived !== undefined && typeof raid.archived !== "boolean") {
            errors.push(`progress.bossRaids[${idx}].archived must be boolean when present.`);
          }
        });
      }
    }
  }

  // activeGate
  if (raw.activeGate !== null) {
    if (!isPlainObject(raw.activeGate)) {
      errors.push("activeGate must be null or an object.");
    } else {
      const g = raw.activeGate;
      if (typeof g.id !== "string" || !g.id.trim()) errors.push("activeGate.id invalid.");
      if (!isNonNegativeInt(g.startedAt)) errors.push("activeGate.startedAt must be epoch ms.");
      if (!isNonNegativeInt(g.endsAt)) errors.push("activeGate.endsAt must be epoch ms.");
      if (!isNonNegativeInt(g.durationMs)) errors.push("activeGate.durationMs invalid.");
      if (!isEnemyId(g.enemyId)) errors.push(`activeGate.enemyId invalid: ${String(g.enemyId)}.`);
      if (typeof g.subject !== "string") errors.push("activeGate.subject must be a string.");
      if (g.moduleId !== undefined && typeof g.moduleId !== "string") {
        errors.push("activeGate.moduleId must be a string when present.");
      }
      if (typeof g.sessionType !== "string" || !SESSION_TYPE_SET.has(g.sessionType)) {
        errors.push(`activeGate.sessionType invalid: ${String(g.sessionType)}.`);
      }
      if (typeof g.strictMode !== "boolean") errors.push("activeGate.strictMode must be boolean.");
      if (!isNullableTimestamp(g.pausedAt)) errors.push("activeGate.pausedAt must be null or epoch ms.");
      if (!isNonNegativeInt(g.totalPausedMs)) errors.push("activeGate.totalPausedMs invalid.");
      if (g.keepScreenOn !== undefined && typeof g.keepScreenOn !== "boolean") {
        errors.push("activeGate.keepScreenOn must be boolean when present.");
      }
      if (g.isPenaltyGate !== undefined && typeof g.isPenaltyGate !== "boolean") {
        errors.push("activeGate.isPenaltyGate must be boolean when present.");
      }
      if (
        g.isStemOverride !== undefined &&
        g.isStemOverride !== null &&
        typeof g.isStemOverride !== "boolean"
      ) {
        errors.push("activeGate.isStemOverride must be boolean or null when present.");
      }
      if (g.breakEndsAt !== undefined && !isNullableTimestamp(g.breakEndsAt)) {
        errors.push("activeGate.breakEndsAt must be null or epoch ms when present.");
      }
      if (
        g.breaksTakenPhases !== undefined &&
        (!Array.isArray(g.breaksTakenPhases) ||
          !g.breaksTakenPhases.every((p) => p === 75 || p === 50 || p === 25))
      ) {
        errors.push("activeGate.breaksTakenPhases must be an array of 75, 50, or 25.");
      }
      if (g.backgroundedAt !== undefined && !isNullableTimestamp(g.backgroundedAt)) {
        errors.push("activeGate.backgroundedAt must be null or epoch ms when present.");
      }
      if (
        g.notificationId !== undefined &&
        g.notificationId !== null &&
        typeof g.notificationId !== "string"
      ) {
        errors.push("activeGate.notificationId must be null or string when present.");
      }
      if (
        g.breakNotificationId !== undefined &&
        g.breakNotificationId !== null &&
        typeof g.breakNotificationId !== "string"
      ) {
        errors.push("activeGate.breakNotificationId must be null or string when present.");
      }
    }
  }

  // pendingPenaltyQuest
  if (raw.pendingPenaltyQuest !== null) {
    if (!isPlainObject(raw.pendingPenaltyQuest)) {
      errors.push("pendingPenaltyQuest must be null or an object.");
    } else {
      const q = raw.pendingPenaltyQuest;
      if (typeof q.id !== "string" || !q.id.trim()) errors.push("pendingPenaltyQuest.id invalid.");
      if (!isNonNegativeInt(q.createdAt)) errors.push("pendingPenaltyQuest.createdAt must be epoch ms.");
      if (!isNonNegativeInt(q.durationMinutes)) errors.push("pendingPenaltyQuest.durationMinutes invalid.");
      if (!isNullableTimestamp(q.resolvedAt)) errors.push("pendingPenaltyQuest.resolvedAt invalid.");
      if (!isNullableTimestamp(q.ignoredAt)) errors.push("pendingPenaltyQuest.ignoredAt invalid.");
    }
  }

  // recordedSessions
  if (raw.recordedSessions !== undefined) {
    if (!Array.isArray(raw.recordedSessions)) {
      errors.push("recordedSessions must be an array.");
    } else {
      const validModes = new Set(["session", "gate_clear", "gate_retreat", "red_gate_clear"]);
      raw.recordedSessions.forEach((session, idx) => {
        if (!isPlainObject(session)) {
          errors.push(`recordedSessions[${idx}] must be an object.`);
          return;
        }
        if (typeof session.id !== "string" || !session.id.trim()) {
          errors.push(`recordedSessions[${idx}].id invalid.`);
        }
        if (typeof session.sourceId !== "string" || !session.sourceId.trim()) {
          errors.push(`recordedSessions[${idx}].sourceId invalid.`);
        }
        if (!isNonNegativeInt(session.startedAt)) {
          errors.push(`recordedSessions[${idx}].startedAt invalid.`);
        }
        if (!isNonNegativeInt(session.endedAt)) {
          errors.push(`recordedSessions[${idx}].endedAt invalid.`);
        }
        if (
          isNonNegativeInt(session.startedAt) &&
          isNonNegativeInt(session.endedAt) &&
          session.endedAt <= session.startedAt
        ) {
          errors.push(`recordedSessions[${idx}].endedAt must be after startedAt.`);
        }
        if (!isNonNegativeInt(session.durationMinutes)) {
          errors.push(`recordedSessions[${idx}].durationMinutes invalid.`);
        }
        if (typeof session.mode !== "string" || !validModes.has(session.mode)) {
          errors.push(`recordedSessions[${idx}].mode invalid.`);
        }
        if (typeof session.sessionType !== "string" || !SESSION_TYPE_SET.has(session.sessionType)) {
          errors.push(`recordedSessions[${idx}].sessionType invalid.`);
        }
        if (session.moduleId !== undefined && typeof session.moduleId !== "string") {
          errors.push(`recordedSessions[${idx}].moduleId invalid.`);
        }
        if (typeof session.subject !== "string") {
          errors.push(`recordedSessions[${idx}].subject invalid.`);
        }
        if (!isNonNegativeInt(session.xpAwarded)) {
          errors.push(`recordedSessions[${idx}].xpAwarded invalid.`);
        }
        if (!isNonNegativeInt(session.goldAwarded)) {
          errors.push(`recordedSessions[${idx}].goldAwarded invalid.`);
        }
      });
    }
  }

  // ledger + drift audit
  if (!Array.isArray(raw.ledger)) {
    errors.push("ledger must be an array.");
  } else {
    const seenIds = new Set<string>();
    const validatedLedger: LedgerEntry[] = [];
    raw.ledger.forEach((entry, idx) => {
      const res = validateLedgerEntry(entry);
      if (!res.ok) {
        errors.push(`ledger[${idx}]: ${res.error}`);
      } else if (seenIds.has(res.entry.id)) {
        errors.push(`ledger[${idx}]: duplicate id ${res.entry.id}.`);
      } else {
        seenIds.add(res.entry.id);
        validatedLedger.push(res.entry);
      }
    });

    if (
      errors.length === 0 &&
      isPlainObject(raw.player) &&
      isNonNegativeInt(raw.player.totalXP) &&
      isNonNegativeInt(raw.player.gold)
    ) {
      const audit = auditLedgerTotals(
        validatedLedger,
        raw.player.totalXP,
        raw.player.gold,
      );
      if (!audit.ok) {
        errors.push(
          `Ledger drift detected: xpDrift=${audit.xpDrift}, goldDrift=${audit.goldDrift}.`,
        );
      }
    }
  }

  // legacyMeta
  if (raw.legacyMeta !== null) {
    if (!isPlainObject(raw.legacyMeta)) {
      errors.push("legacyMeta must be null or an object.");
    } else {
      const meta = raw.legacyMeta;
      if (meta.v1Rank !== null && typeof meta.v1Rank !== "string") {
        errors.push("legacyMeta.v1Rank must be null or string.");
      }
      if (meta.v1BackupKey !== null && typeof meta.v1BackupKey !== "string") {
        errors.push("legacyMeta.v1BackupKey must be null or string.");
      }
      if (!isNonNegativeInt(meta.v1PenaltiesCount)) {
        errors.push("legacyMeta.v1PenaltiesCount must be a non-negative integer.");
      }
      if (meta.v1EquippedWeapon !== null && !isEquipmentId(meta.v1EquippedWeapon)) {
        errors.push("legacyMeta.v1EquippedWeapon is invalid.");
      }
      if (meta.v1EquippedLegendary !== null && !isLegendaryWeaponId(meta.v1EquippedLegendary)) {
        errors.push("legacyMeta.v1EquippedLegendary is invalid.");
      }
    }
  }

  // gatekeeper (optional for backwards compatibility with existing saves / Supabase rows)
  if (raw.gatekeeper !== undefined) {
    if (!isPlainObject(raw.gatekeeper)) {
      errors.push("gatekeeper must be an object when present.");
    } else {
      const gk = raw.gatekeeper;
      const validModes = new Set(["off", "blocklist", "allowlist"]);
      const validCostModes = new Set(["gold", "xp", "micro_quest"]);
      const validPassCostModes = new Set(["gold", "xp", "micro_quest", "none"]);
      const validGranters = new Set(["architect", "nezu", "self_paid", "emergency"]);

      if (typeof gk.mode !== "string" || !validModes.has(gk.mode)) {
        errors.push("gatekeeper.mode must be off, blocklist, or allowlist.");
      }
      if (typeof gk.allowlistOnlyDuringGate !== "boolean") {
        errors.push("gatekeeper.allowlistOnlyDuringGate must be boolean.");
      }
      if (typeof gk.costMode !== "string" || !validCostModes.has(gk.costMode)) {
        errors.push("gatekeeper.costMode must be gold, xp, or micro_quest.");
      }
      if (!Array.isArray(gk.blocklist)) {
        errors.push("gatekeeper.blocklist must be an array.");
      } else {
        gk.blocklist.forEach((entry, idx) => {
          if (!isPlainObject(entry)) {
            errors.push(`gatekeeper.blocklist[${idx}] must be an object.`);
            return;
          }
          if (typeof entry.packageName !== "string" || !entry.packageName.trim()) {
            errors.push(`gatekeeper.blocklist[${idx}].packageName invalid.`);
          }
          if (typeof entry.label !== "string") {
            errors.push(`gatekeeper.blocklist[${idx}].label must be a string.`);
          }
          if (!isNonNegativeInt(entry.dailyLimitMinutes)) {
            errors.push(`gatekeeper.blocklist[${idx}].dailyLimitMinutes must be a non-negative integer.`);
          }
          if (typeof entry.lockDuringGate !== "boolean") {
            errors.push(`gatekeeper.blocklist[${idx}].lockDuringGate must be boolean.`);
          }
        });
      }
      if (
        !Array.isArray(gk.allowlist) ||
        !gk.allowlist.every((pkg) => typeof pkg === "string" && pkg.trim().length > 0)
      ) {
        errors.push("gatekeeper.allowlist must be an array of non-empty strings.");
      }
      if (!isPlainObject(gk.activePasses)) {
        errors.push("gatekeeper.activePasses must be an object.");
      } else {
        for (const [key, pass] of Object.entries(gk.activePasses)) {
          if (!isPlainObject(pass)) {
            errors.push(`gatekeeper.activePasses.${key} must be an object.`);
            continue;
          }
          if (typeof pass.packageName !== "string" || !pass.packageName.trim()) {
            errors.push(`gatekeeper.activePasses.${key}.packageName invalid.`);
          }
          if (!isNonNegativeInt(pass.grantedAt)) {
            errors.push(`gatekeeper.activePasses.${key}.grantedAt invalid.`);
          }
          if (!isNonNegativeInt(pass.expiresAt)) {
            errors.push(`gatekeeper.activePasses.${key}.expiresAt invalid.`);
          }
          if (!isNonNegativeInt(pass.durationMinutes)) {
            errors.push(`gatekeeper.activePasses.${key}.durationMinutes invalid.`);
          }
          if (!isNonNegativeInt(pass.grantIndex)) {
            errors.push(`gatekeeper.activePasses.${key}.grantIndex invalid.`);
          }
          if (typeof pass.grantedBy !== "string" || !validGranters.has(pass.grantedBy)) {
            errors.push(`gatekeeper.activePasses.${key}.grantedBy invalid.`);
          }
          if (typeof pass.costMode !== "string" || !validPassCostModes.has(pass.costMode)) {
            errors.push(`gatekeeper.activePasses.${key}.costMode invalid.`);
          }
          if (!isNonNegativeInt(pass.costAmount)) {
            errors.push(`gatekeeper.activePasses.${key}.costAmount invalid.`);
          }
          if (pass.reason !== undefined && typeof pass.reason !== "string") {
            errors.push(`gatekeeper.activePasses.${key}.reason must be a string.`);
          }
        }
      }
      if (!isPlainObject(gk.manualLocks)) {
        errors.push("gatekeeper.manualLocks must be an object.");
      } else {
        for (const [key, lock] of Object.entries(gk.manualLocks)) {
          if (!isPlainObject(lock)) {
            errors.push(`gatekeeper.manualLocks.${key} must be an object.`);
            continue;
          }
          if (typeof lock.packageName !== "string" || !lock.packageName.trim()) {
            errors.push(`gatekeeper.manualLocks.${key}.packageName invalid.`);
          }
          if (!isNonNegativeInt(lock.lockedUntil)) {
            errors.push(`gatekeeper.manualLocks.${key}.lockedUntil invalid.`);
          }
          if (lock.reason !== undefined && typeof lock.reason !== "string") {
            errors.push(`gatekeeper.manualLocks.${key}.reason must be a string.`);
          }
        }
      }
      if (
        !Array.isArray(gk.redeemedMicroQuestSourceIds) ||
        !gk.redeemedMicroQuestSourceIds.every((id) => typeof id === "string")
      ) {
        errors.push("gatekeeper.redeemedMicroQuestSourceIds must be an array of strings.");
      }
      if (!isPlainObject(gk.today)) {
        errors.push("gatekeeper.today must be an object.");
      } else {
        const t = gk.today;
        if (typeof t.dateKey !== "string" || !t.dateKey.trim()) {
          errors.push("gatekeeper.today.dateKey invalid.");
        }
        for (const k of [
          "checkIns",
          "passesGranted",
          "passMinutesGranted",
          "holds",
          "emergencyOverrides",
        ] as const) {
          if (!isNonNegativeInt(t[k])) {
            errors.push(`gatekeeper.today.${k} must be a non-negative integer.`);
          }
        }
        if (!isPlainObject(t.perPackage)) {
          errors.push("gatekeeper.today.perPackage must be an object.");
        } else {
          for (const [pkg, st] of Object.entries(t.perPackage)) {
            if (!isPlainObject(st)) {
              errors.push(`gatekeeper.today.perPackage.${pkg} must be an object.`);
              continue;
            }
            if (!isNonNegativeInt(st.passesUsed)) {
              errors.push(`gatekeeper.today.perPackage.${pkg}.passesUsed invalid.`);
            }
            if (!isNonNegativeInt(st.passMinutesUsed)) {
              errors.push(`gatekeeper.today.perPackage.${pkg}.passMinutesUsed invalid.`);
            }
            if (!isNullableTimestamp(st.lastPassEndedAt)) {
              errors.push(`gatekeeper.today.perPackage.${pkg}.lastPassEndedAt invalid.`);
            }
            if (!isNonNegativeInt(st.holdsCount)) {
              errors.push(`gatekeeper.today.perPackage.${pkg}.holdsCount invalid.`);
            }
          }
        }
      }
      if (!Array.isArray(gk.recentDays)) {
        errors.push("gatekeeper.recentDays must be an array.");
      } else {
        gk.recentDays.forEach((day, idx) => {
          if (!isPlainObject(day)) {
            errors.push(`gatekeeper.recentDays[${idx}] must be an object.`);
            return;
          }
          if (typeof day.dateKey !== "string" || !day.dateKey.trim()) {
            errors.push(`gatekeeper.recentDays[${idx}].dateKey invalid.`);
          }
          for (const k of ["checkIns", "passesGranted", "holds", "emergencyOverrides"] as const) {
            if (!isNonNegativeInt(day[k])) {
              errors.push(`gatekeeper.recentDays[${idx}].${k} invalid.`);
            }
          }
        });
      }
      if (!isNonNegativeInt(gk.disciplineStreak)) {
        errors.push("gatekeeper.disciplineStreak must be a non-negative integer.");
      }
      if (!isNullableTimestamp(gk.lastEmergencyOverrideAt)) {
        errors.push("gatekeeper.lastEmergencyOverrideAt invalid.");
      }
      if (typeof gk.deviceAdminOptIn !== "boolean") {
        errors.push("gatekeeper.deviceAdminOptIn must be boolean.");
      }
      if (!isNonNegativeInt(gk.updatedAt)) {
        errors.push("gatekeeper.updatedAt must be a non-negative integer.");
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, data: raw as SystemSaveV2 };
}
