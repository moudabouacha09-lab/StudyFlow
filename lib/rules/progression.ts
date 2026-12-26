/**
 * Pure progression rules for THE SYSTEM (StudyFlow v2):
 * - XP grants (no daily XP cap), level-up rewards (3 free stat pts + 50 gold)
 * - Automatic stat points (1 per 100 stat XP) and manual stat allocation
 * - Skill upgrades (separate from core stats)
 * - Deterministic streak rollover with Consistency + Streak Shield protection
 * - Study sessions, gates, retreats, Red Gates, quests, daily quest set, habits
 */

import {
  computeLevelState,
  GATE_TIMER_BALANCE,
  LEVEL_UP_REWARDS,
  PENALTY_BALANCE,
  SHADOW_BALANCE,
  SKILL_BALANCE,
  SKILL_POINTS,
  skillUpgradeCost,
  STAT_XP_BALANCE,
  TIME_CONSTANTS,
  type SystemRank,
} from "../balance";
import { SKILL_CATALOG_BY_ID, type SkillId } from "../catalog";
import {
  appendLedgerEntry,
  createLedgerEntry,
  type LedgerEntry,
  type LedgerSource,
} from "../ledger";
import {
  recomputeDerivedPlayerFields,
  type ActiveGateState,
  type BossTrophyV2,
  type CoreStatKey,
  type RecordedStudySession,
  type StudySessionType,
  type SystemSaveV2,
} from "../save-schema";
import {
  calculateDailyQuestSetRewards,
  calculateGateGold,
  calculateHabitRewards,
  calculateQuestRewards,
  calculateSessionXp,
  getEnemyForDuration,
  getEquippedShadow,
  getGlobalCoinMultiplier,
  getStreakDayGoldBase,
  isRedGateDuration,
  safeFloor,
  type DailyQuestSetRewardBreakdown,
  type GateGoldBreakdown,
  type HabitRewardBreakdown,
  type QuestRewardBreakdown,
  type SessionMode,
  type SessionXpBreakdown,
} from "./modifiers";
import { completePenaltyQuest, hasActivePenaltyQuest } from "./penalties";
import { applyGateDamageToRaids, type RaidDamageResult } from "./raids";
import {
  resolveHabitStat,
  resolveSubjectStatMapping,
  splitSessionStatXp,
} from "./subjects";
import {
  anchorTimestampForLocalDay,
  assertValidTimestamp,
  calendarDayDiff,
  getLocalDateParts,
  isSameLocalWeek,
  type TimeContext,
} from "./time";

function nextDeterministicEntryId(
  ledger: readonly LedgerEntry[],
  currency: "xp" | "gold",
  source: LedgerSource,
  time: number,
  explicitId?: string,
): string {
  if (explicitId) {
    return explicitId;
  }
  const base = `ldg_${currency}_${source}_${time}_${ledger.length + 1}`;
  if (!ledger.some((entry) => entry.id === base)) {
    return base;
  }
  let suffix = 2;
  while (ledger.some((entry) => entry.id === `${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

export type XpGrantResult = {
  save: SystemSaveV2;
  xpGranted: number;
  previousLevel: number;
  newLevel: number;
  previousRank: SystemRank;
  newRank: SystemRank;
  levelsGained: number;
  freeStatPointsGained: number;
  levelUpGoldGained: number;
  autoStatPointsGained: number;
  xpLedgerEntry: LedgerEntry | null;
  levelUpGoldEntry: LedgerEntry | null;
};

export function hasClaimedSourceId(save: SystemSaveV2, sourceId: string): boolean {
  const trimmed = sourceId.trim();
  if (!trimmed) {
    return false;
  }
  if (save.progress.claimedSourceIds?.includes(trimmed)) {
    return true;
  }
  return save.ledger.some((entry) => entry.sourceId === trimmed);
}

function recordClaimedSourceId(save: SystemSaveV2, sourceId?: string): SystemSaveV2 {
  if (!sourceId || !sourceId.trim()) {
    return save;
  }
  const trimmed = sourceId.trim();
  const existing = save.progress.claimedSourceIds ?? [];
  if (existing.includes(trimmed)) {
    return save;
  }
  return {
    ...save,
    progress: {
      ...save.progress,
      claimedSourceIds: [...existing, trimmed],
    },
  };
}

export function applyXpGrant(
  save: SystemSaveV2,
  amount: number,
  source: LedgerSource,
  nowMs: number,
  options?: {
    sourceId?: string;
    refId?: string;
    note?: string;
    linkedStat?: CoreStatKey;
    statXpAmount?: number;
    ledgerEntryId?: string;
    levelUpGoldEntryId?: string;
  },
): XpGrantResult {
  const safeNow = assertValidTimestamp(nowMs);
  const safeAmount =
    typeof amount === "number" && Number.isFinite(amount)
      ? Math.max(0, Math.floor(amount))
      : 0;

  const oldState = computeLevelState(save.player.totalXP);
  const newState = computeLevelState(save.player.totalXP + safeAmount);
  const levelsGained = newState.level - oldState.level;
  const freeStatPointsGained = levelsGained * LEVEL_UP_REWARDS.freeStatPoints;
  const levelUpGoldGained = levelsGained * LEVEL_UP_REWARDS.gold;

  let ledger = save.ledger;
  let xpLedgerEntry: LedgerEntry | null = null;
  if (safeAmount > 0) {
    xpLedgerEntry = createLedgerEntry({
      id: nextDeterministicEntryId(
        ledger,
        "xp",
        source,
        safeNow,
        options?.ledgerEntryId,
      ),
      currency: "xp",
      source,
      amount: safeAmount,
      time: safeNow,
      sourceId: options?.sourceId,
      refId: options?.refId,
      note: options?.note,
    });
    ledger = appendLedgerEntry(ledger, xpLedgerEntry);
  }

  let levelUpGoldEntry: LedgerEntry | null = null;
  if (levelUpGoldGained > 0) {
    levelUpGoldEntry = createLedgerEntry({
      id: nextDeterministicEntryId(
        ledger,
        "gold",
        "level_up",
        safeNow,
        options?.levelUpGoldEntryId,
      ),
      currency: "gold",
      source: "level_up",
      amount: levelUpGoldGained,
      time: safeNow,
      sourceId: options?.sourceId,
      refId: options?.refId,
      note: `Level up ${oldState.level} -> ${newState.level}`,
    });
    ledger = appendLedgerEntry(ledger, levelUpGoldEntry);
  }

  let stats = save.player.stats;
  let statXP = save.player.statXP;
  let autoStatPointsGained = 0;

  if (options?.linkedStat) {
    const statKey = options.linkedStat;
    const rawStatDelta = options.statXpAmount ?? safeAmount;
    const safeStatDelta =
      typeof rawStatDelta === "number" && Number.isFinite(rawStatDelta)
        ? Math.max(0, Math.floor(rawStatDelta))
        : 0;
    if (safeStatDelta > 0) {
      const prevStatXP = statXP[statKey];
      const nextStatXP = prevStatXP + safeStatDelta;
      autoStatPointsGained =
        Math.floor(nextStatXP / LEVEL_UP_REWARDS.statXpPerAutoPoint) -
        Math.floor(prevStatXP / LEVEL_UP_REWARDS.statXpPerAutoPoint);
      statXP = { ...statXP, [statKey]: nextStatXP };
      if (autoStatPointsGained > 0) {
        stats = { ...stats, [statKey]: stats[statKey] + autoStatPointsGained };
      }
    }
  }

  const nextSave: SystemSaveV2 = {
    ...save,
    updatedAt: safeNow,
    player: {
      ...save.player,
      totalXP: newState.totalXP,
      level: newState.level,
      rank: newState.rank,
      gold: save.player.gold + levelUpGoldGained,
      stats,
      statXP,
      unspentStatPoints: save.player.unspentStatPoints + freeStatPointsGained,
    },
    ledger,
  };

  return {
    save: nextSave,
    xpGranted: safeAmount,
    previousLevel: oldState.level,
    newLevel: newState.level,
    previousRank: oldState.rank,
    newRank: newState.rank,
    levelsGained,
    freeStatPointsGained,
    levelUpGoldGained,
    autoStatPointsGained,
    xpLedgerEntry,
    levelUpGoldEntry,
  };
}

export type GoldGrantResult = {
  save: SystemSaveV2;
  goldGranted: number;
  ledgerEntry: LedgerEntry | null;
};

export function applyGoldGrant(
  save: SystemSaveV2,
  amount: number,
  source: LedgerSource,
  nowMs: number,
  options?: { sourceId?: string; refId?: string; note?: string; ledgerEntryId?: string },
): GoldGrantResult {
  const safeNow = assertValidTimestamp(nowMs);
  const safeAmount =
    typeof amount === "number" && Number.isFinite(amount)
      ? Math.max(0, Math.floor(amount))
      : 0;

  if (safeAmount === 0) {
    return { save, goldGranted: 0, ledgerEntry: null };
  }

  const ledgerEntry = createLedgerEntry({
    id: nextDeterministicEntryId(
      save.ledger,
      "gold",
      source,
      safeNow,
      options?.ledgerEntryId,
    ),
    currency: "gold",
    source,
    amount: safeAmount,
    time: safeNow,
    sourceId: options?.sourceId,
    refId: options?.refId,
    note: options?.note,
  });

  const nextSave: SystemSaveV2 = {
    ...save,
    updatedAt: safeNow,
    player: {
      ...save.player,
      gold: save.player.gold + safeAmount,
    },
    ledger: appendLedgerEntry(save.ledger, ledgerEntry),
  };

  return { save: nextSave, goldGranted: safeAmount, ledgerEntry };
}

export type GoldSpendResult =
  | {
      ok: true;
      save: SystemSaveV2;
      goldSpent: number;
      ledgerEntry: LedgerEntry | null;
    }
  | {
      ok: false;
      reason: "INSUFFICIENT_GOLD" | "DUPLICATE_TRANSACTION";
      cost: number;
      availableGold: number;
      shortfall: number;
    };

export function applyGoldSpend(
  save: SystemSaveV2,
  amount: number,
  source: LedgerSource,
  nowMs: number,
  options?: {
    refId?: string;
    note?: string;
    ledgerEntryId?: string;
    idempotencyKey?: string;
  },
): GoldSpendResult {
  const safeNow = assertValidTimestamp(nowMs);
  const safeAmount =
    typeof amount === "number" && Number.isFinite(amount)
      ? Math.max(0, Math.floor(amount))
      : 0;

  const entryId = options?.idempotencyKey ?? options?.ledgerEntryId;
  if (entryId && save.ledger.some((entry) => entry.id === entryId)) {
    return {
      ok: false,
      reason: "DUPLICATE_TRANSACTION",
      cost: safeAmount,
      availableGold: save.player.gold,
      shortfall: 0,
    };
  }

  if (save.player.gold < safeAmount) {
    return {
      ok: false,
      reason: "INSUFFICIENT_GOLD",
      cost: safeAmount,
      availableGold: save.player.gold,
      shortfall: safeAmount - save.player.gold,
    };
  }

  if (safeAmount === 0) {
    return { ok: true, save, goldSpent: 0, ledgerEntry: null };
  }

  const ledgerEntry = createLedgerEntry({
    id: nextDeterministicEntryId(save.ledger, "gold", source, safeNow, entryId),
    currency: "gold",
    source,
    amount: -safeAmount,
    time: safeNow,
    refId: options?.refId,
    note: options?.note,
  });

  const nextSave: SystemSaveV2 = {
    ...save,
    updatedAt: safeNow,
    player: {
      ...save.player,
      gold: save.player.gold - safeAmount,
    },
    ledger: appendLedgerEntry(save.ledger, ledgerEntry),
  };

  return { ok: true, save: nextSave, goldSpent: safeAmount, ledgerEntry };
}

export type XpSpendResult =
  | {
      ok: true;
      save: SystemSaveV2;
      xpSpent: number;
      ledgerEntry: LedgerEntry | null;
    }
  | {
      ok: false;
      reason: "INSUFFICIENT_XP" | "DUPLICATE_TRANSACTION";
      cost: number;
      availableXP: number;
      shortfall: number;
    };

export function applyXpSpend(
  save: SystemSaveV2,
  amount: number,
  source: LedgerSource,
  nowMs: number,
  options?: {
    refId?: string;
    note?: string;
    ledgerEntryId?: string;
    idempotencyKey?: string;
  },
): XpSpendResult {
  const safeNow = assertValidTimestamp(nowMs);
  const safeAmount =
    typeof amount === "number" && Number.isFinite(amount)
      ? Math.max(0, Math.floor(amount))
      : 0;

  const entryId = options?.idempotencyKey ?? options?.ledgerEntryId;
  if (entryId && save.ledger.some((entry) => entry.id === entryId)) {
    return {
      ok: false,
      reason: "DUPLICATE_TRANSACTION",
      cost: safeAmount,
      availableXP: save.player.totalXP,
      shortfall: 0,
    };
  }

  if (save.player.totalXP < safeAmount) {
    return {
      ok: false,
      reason: "INSUFFICIENT_XP",
      cost: safeAmount,
      availableXP: save.player.totalXP,
      shortfall: safeAmount - save.player.totalXP,
    };
  }

  if (safeAmount === 0) {
    return { ok: true, save, xpSpent: 0, ledgerEntry: null };
  }

  const ledgerEntry = createLedgerEntry({
    id: nextDeterministicEntryId(save.ledger, "xp", source, safeNow, entryId),
    currency: "xp",
    source,
    amount: -safeAmount,
    time: safeNow,
    refId: options?.refId,
    note: options?.note,
  });

  const nextSave = recomputeDerivedPlayerFields({
    ...save,
    updatedAt: safeNow,
    player: {
      ...save.player,
      totalXP: save.player.totalXP - safeAmount,
    },
    ledger: appendLedgerEntry(save.ledger, ledgerEntry),
  });

  return { ok: true, save: nextSave, xpSpent: safeAmount, ledgerEntry };
}

// ── Core Stats & Skills ──────────────────────────────────────────────────

export function awardStatXP(
  save: SystemSaveV2,
  stat: CoreStatKey,
  statXpAmount: number,
  nowMs: number,
): { save: SystemSaveV2; autoStatPointsGained: number; newStatXP: number } {
  const safeNow = assertValidTimestamp(nowMs);
  const safeDelta =
    typeof statXpAmount === "number" && Number.isFinite(statXpAmount)
      ? Math.max(0, Math.floor(statXpAmount))
      : 0;

  if (safeDelta === 0) {
    return {
      save,
      autoStatPointsGained: 0,
      newStatXP: save.player.statXP[stat],
    };
  }

  const prevStatXP = save.player.statXP[stat];
  const nextStatXP = prevStatXP + safeDelta;
  const autoStatPointsGained =
    Math.floor(nextStatXP / LEVEL_UP_REWARDS.statXpPerAutoPoint) -
    Math.floor(prevStatXP / LEVEL_UP_REWARDS.statXpPerAutoPoint);

  const nextSave: SystemSaveV2 = {
    ...save,
    updatedAt: safeNow,
    player: {
      ...save.player,
      statXP: { ...save.player.statXP, [stat]: nextStatXP },
      stats:
        autoStatPointsGained > 0
          ? { ...save.player.stats, [stat]: save.player.stats[stat] + autoStatPointsGained }
          : save.player.stats,
    },
  };

  return { save: nextSave, autoStatPointsGained, newStatXP: nextStatXP };
}

export function allocateStatPoints(
  save: SystemSaveV2,
  stat: CoreStatKey,
  count: number,
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2 }
  | { ok: false; reason: "INVALID_AMOUNT" | "INSUFFICIENT_STAT_POINTS" } {
  const safeNow = assertValidTimestamp(nowMs);
  if (typeof count !== "number" || !Number.isInteger(count) || count <= 0) {
    return { ok: false, reason: "INVALID_AMOUNT" };
  }
  if (save.player.unspentStatPoints < count) {
    return { ok: false, reason: "INSUFFICIENT_STAT_POINTS" };
  }

  return {
    ok: true,
    save: {
      ...save,
      updatedAt: safeNow,
      player: {
        ...save.player,
        stats: { ...save.player.stats, [stat]: save.player.stats[stat] + count },
        unspentStatPoints: save.player.unspentStatPoints - count,
      },
    },
  };
}

export function renameHunter(
  save: SystemSaveV2,
  nextName: string | null,
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2; hunterName: string | undefined }
  | { ok: false; reason: "INVALID_NAME" } {
  const safeNow = assertValidTimestamp(nowMs);
  if (nextName === null || nextName.trim().length === 0) {
    const restPlayer = { ...save.player };
    delete restPlayer.hunterName;
    return {
      ok: true,
      hunterName: undefined,
      save: {
        ...save,
        updatedAt: safeNow,
        player: restPlayer,
      },
    };
  }
  const trimmed = nextName.trim();
  if (trimmed.length > 40) {
    return { ok: false, reason: "INVALID_NAME" };
  }
  return {
    ok: true,
    hunterName: trimmed,
    save: {
      ...save,
      updatedAt: safeNow,
      player: {
        ...save.player,
        hunterName: trimmed,
      },
    },
  };
}

export function revertStatAllocation(
  save: SystemSaveV2,
  allocation: Partial<Record<CoreStatKey, number>>,
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2; pointsReturned: number }
  | { ok: false; reason: "INVALID_AMOUNT" | "INSUFFICIENT_ALLOCATED_STATS" } {
  const safeNow = assertValidTimestamp(nowMs);
  const entries = (Object.entries(allocation) as [CoreStatKey, number][]).filter(
    ([, count]) => count !== undefined && count !== 0,
  );
  if (entries.length === 0) {
    return { ok: false, reason: "INVALID_AMOUNT" };
  }

  let pointsReturned = 0;
  const nextStats = { ...save.player.stats };

  for (const [stat, count] of entries) {
    if (typeof count !== "number" || !Number.isInteger(count) || count <= 0) {
      return { ok: false, reason: "INVALID_AMOUNT" };
    }
    if (nextStats[stat] < count) {
      return { ok: false, reason: "INSUFFICIENT_ALLOCATED_STATS" };
    }
    nextStats[stat] -= count;
    pointsReturned += count;
  }

  return {
    ok: true,
    pointsReturned,
    save: {
      ...save,
      updatedAt: safeNow,
      player: {
        ...save.player,
        stats: nextStats,
        unspentStatPoints: save.player.unspentStatPoints + pointsReturned,
      },
    },
  };
}

export function upgradeSkill(
  save: SystemSaveV2,
  skillId: SkillId,
  nowMs: number,
):
  | {
      ok: true;
      save: SystemSaveV2;
      skillId: SkillId;
      newLevel: number;
      spSpent: number;
    }
  | {
      ok: false;
      reason: "MAX_LEVEL_REACHED" | "INSUFFICIENT_SKILL_POINTS";
      required?: number;
      available?: number;
      shortfall?: number;
    } {
  const safeNow = assertValidTimestamp(nowMs);
  const def = SKILL_CATALOG_BY_ID[skillId];
  const currentLevel = save.inventory.skills[skillId];

  if (currentLevel >= def.maxLevel) {
    return { ok: false, reason: "MAX_LEVEL_REACHED" };
  }

  const required = skillUpgradeCost(currentLevel);
  const available = save.inventory.skillPoints;
  if (available < required) {
    return {
      ok: false,
      reason: "INSUFFICIENT_SKILL_POINTS",
      required,
      available,
      shortfall: required - available,
    };
  }

  const newLevel = currentLevel + 1;
  return {
    ok: true,
    save: {
      ...save,
      updatedAt: safeNow,
      inventory: {
        ...save.inventory,
        skillPoints: available - required,
        skills: {
          ...save.inventory.skills,
          [skillId]: newLevel,
        },
      },
    },
    skillId,
    newLevel,
    spSpent: required,
  };
}

// ── Streak Rollover & Activity Recording ─────────────────────────────────

export function getAvailableConsistencyProtections(
  save: SystemSaveV2,
  nowMs: number,
  tz?: TimeContext,
): number {
  const maxWeekly = Math.floor(
    save.inventory.skills.consistency /
      SKILL_BALANCE.consistency.levelsPerStreakProtection,
  );
  if (maxWeekly <= 0) {
    return 0;
  }
  const history = save.progress.consistencyProtectionUsedAt ?? [];
  const usedThisWeek = history.filter((ts) => isSameLocalWeek(ts, nowMs, tz)).length;
  return Math.max(0, maxWeekly - usedThisWeek);
}

function getEffectiveLastCoveredDayIndex(
  save: SystemSaveV2,
  tz?: TimeContext,
): number | null {
  const lastStudyDay =
    save.player.lastStudyAt !== null
      ? getLocalDateParts(save.player.lastStudyAt, tz).dayIndex
      : null;
  const shieldedThroughDay =
    save.player.streakShieldedThroughAt !== undefined &&
    save.player.streakShieldedThroughAt !== null
      ? getLocalDateParts(save.player.streakShieldedThroughAt, tz).dayIndex
      : null;

  if (lastStudyDay === null && shieldedThroughDay === null) {
    return null;
  }
  if (lastStudyDay === null) {
    return shieldedThroughDay;
  }
  if (shieldedThroughDay === null) {
    return lastStudyDay;
  }
  return Math.max(lastStudyDay, shieldedThroughDay);
}

export type DailyRolloverResult = {
  save: SystemSaveV2;
  status: "idle" | "active" | "shielded" | "broken";
  missedDays: number;
  shieldsUsed: number;
  consistencyUsed: number;
  streakBroken: boolean;
  previousStreak: number;
};

export function evaluateDailyRollover(
  save: SystemSaveV2,
  nowMs: number,
  tz?: TimeContext,
): DailyRolloverResult {
  const safeNow = assertValidTimestamp(nowMs);
  const previousStreak = save.player.streak;
  const effectiveLastDay = getEffectiveLastCoveredDayIndex(save, tz);

  if (previousStreak === 0 || effectiveLastDay === null) {
    return {
      save,
      status: "idle",
      missedDays: 0,
      shieldsUsed: 0,
      consistencyUsed: 0,
      streakBroken: false,
      previousStreak,
    };
  }

  const todayDayIndex = getLocalDateParts(safeNow, tz).dayIndex;
  const dayDiff = todayDayIndex - effectiveLastDay;
  if (dayDiff <= 1) {
    return {
      save,
      status: "active",
      missedDays: 0,
      shieldsUsed: 0,
      consistencyUsed: 0,
      streakBroken: false,
      previousStreak,
    };
  }

  const missedDays = dayDiff - 1;
  const availConsistency = getAvailableConsistencyProtections(save, safeNow, tz);
  const availShields = save.player.streakShields;

  if (availConsistency + availShields >= missedDays) {
    const consistencyUsed = Math.min(availConsistency, missedDays);
    const shieldsUsed = missedDays - consistencyUsed;
    const prevConsistencyHistory = save.progress.consistencyProtectionUsedAt ?? [];
    const appendedConsistency = Array.from({ length: consistencyUsed }, () => safeNow);
    const shieldedThroughMs = anchorTimestampForLocalDay(todayDayIndex - 1, tz);

    return {
      save: {
        ...save,
        updatedAt: safeNow,
        player: {
          ...save.player,
          streakShields: availShields - shieldsUsed,
          streakShieldedThroughAt: shieldedThroughMs,
        },
        progress: {
          ...save.progress,
          consistencyProtectionUsedAt: [
            ...prevConsistencyHistory,
            ...appendedConsistency,
          ],
        },
      },
      status: "shielded",
      missedDays,
      shieldsUsed,
      consistencyUsed,
      streakBroken: false,
      previousStreak,
    };
  }

  return {
    save: {
      ...save,
      updatedAt: safeNow,
      player: {
        ...save.player,
        streak: 0,
        streakShieldedThroughAt: null,
      },
    },
    status: "broken",
    missedDays,
    shieldsUsed: 0,
    consistencyUsed: 0,
    streakBroken: true,
    previousStreak,
  };
}

export type StreakProgressResult = {
  save: SystemSaveV2;
  rollover: DailyRolloverResult;
  streakIncremented: boolean;
  newStreak: number;
  streakGoldAwarded: number;
  beruBonusXpAwarded: number;
  levelsGained: number;
  freeStatPointsGained: number;
  levelUpGoldGained: number;
};

export function recordStreakProgress(
  save: SystemSaveV2,
  nowMs: number,
  tz?: TimeContext,
): StreakProgressResult {
  const safeNow = assertValidTimestamp(nowMs);
  const rollover = evaluateDailyRollover(save, safeNow, tz);
  let nextSave = rollover.save;
  const lastStudyAt = nextSave.player.lastStudyAt;

  // Guard against backwards clock skew
  if (lastStudyAt !== null && safeNow < lastStudyAt) {
    return {
      save: nextSave,
      rollover,
      streakIncremented: false,
      newStreak: nextSave.player.streak,
      streakGoldAwarded: 0,
      beruBonusXpAwarded: 0,
      levelsGained: 0,
      freeStatPointsGained: 0,
      levelUpGoldGained: 0,
    };
  }

  // Already studied on the same local calendar day
  if (lastStudyAt !== null && calendarDayDiff(lastStudyAt, safeNow, tz) === 0) {
    nextSave = {
      ...nextSave,
      updatedAt: safeNow,
      player: {
        ...nextSave.player,
        lastStudyAt: Math.max(lastStudyAt, safeNow),
      },
    };
    return {
      save: nextSave,
      rollover,
      streakIncremented: false,
      newStreak: nextSave.player.streak,
      streakGoldAwarded: 0,
      beruBonusXpAwarded: 0,
      levelsGained: 0,
      freeStatPointsGained: 0,
      levelUpGoldGained: 0,
    };
  }

  const nextStreak =
    rollover.status === "broken" || nextSave.player.streak === 0
      ? 1
      : nextSave.player.streak + 1;
  const bestStreak = Math.max(nextSave.player.bestStreak, nextStreak);

  nextSave = {
    ...nextSave,
    updatedAt: safeNow,
    player: {
      ...nextSave.player,
      streak: nextStreak,
      bestStreak,
      lastStudyAt: safeNow,
      streakShieldedThroughAt: null,
    },
  };

  const streakGoldBase = getStreakDayGoldBase(nextStreak);
  const streakGold = safeFloor(streakGoldBase * getGlobalCoinMultiplier(nextSave));
  const goldResult = applyGoldGrant(nextSave, streakGold, "streak_bonus", safeNow, {
    note: `Streak day ${nextStreak}`,
  });
  nextSave = goldResult.save;

  let beruBonusXpAwarded = 0;
  let levelsGained = 0;
  let freeStatPointsGained = 0;
  let levelUpGoldGained = 0;

  if (getEquippedShadow(nextSave)?.id === "beru") {
    const beruResult = applyXpGrant(
      nextSave,
      SHADOW_BALANCE.beru.streakBonusXP,
      "streak_bonus",
      safeNow,
      { note: `Beru streak day ${nextStreak} bonus` },
    );
    nextSave = beruResult.save;
    beruBonusXpAwarded = beruResult.xpGranted;
    levelsGained = beruResult.levelsGained;
    freeStatPointsGained = beruResult.freeStatPointsGained;
    levelUpGoldGained = beruResult.levelUpGoldGained;
  }

  return {
    save: nextSave,
    rollover,
    streakIncremented: true,
    newStreak: nextStreak,
    streakGoldAwarded: goldResult.goldGranted,
    beruBonusXpAwarded,
    levelsGained,
    freeStatPointsGained,
    levelUpGoldGained,
  };
}

// ── Study Sessions & Gates ───────────────────────────────────────────────

export type StudySessionResult = {
  save: SystemSaveV2;
  xpBreakdown: SessionXpBreakdown;
  goldBreakdown: GateGoldBreakdown;
  xpGrant: XpGrantResult;
  statXpAwarded: Partial<Record<CoreStatKey, number>>;
  streakResult: StreakProgressResult | null;
  trophyAdded: BossTrophyV2 | null;
  recordedSession: RecordedStudySession | null;
};

export function completeStudySession(
  save: SystemSaveV2,
  input: {
    minutes: number;
    sessionType: StudySessionType;
    mode: SessionMode;
    moduleId?: string;
    subject?: string;
    isStem?: boolean;
    linkedStat?: CoreStatKey;
    primaryStat?: CoreStatKey;
    secondaryStat?: CoreStatKey;
    bossName?: string;
    timeTakenSeconds?: number;
    sourceId?: string;
    startedAt?: number;
    endedAt?: number;
    refId?: string;
  },
  nowMs: number,
  tz?: TimeContext,
): StudySessionResult {
  const safeNow = assertValidTimestamp(nowMs);
  const xpBreakdown = calculateSessionXp(save, input, safeNow, tz);
  const isCompletedGate =
    input.mode === "gate_clear" || input.mode === "red_gate_clear";
  const isRedGate = input.mode === "red_gate_clear";

  const goldBreakdown = isCompletedGate
    ? calculateGateGold(save, xpBreakdown.minutes, isRedGate)
    : {
        minutes: Math.floor(xpBreakdown.minutes),
        globalCoinMultiplier: 1,
        bossCoinMultiplier: 1,
        gateGold: 0,
        redGateBonusGold: 0,
        totalGold: 0,
      };

  const ledgerSource: LedgerSource =
    input.mode === "red_gate_clear"
      ? "red_gate_clear"
      : input.mode === "gate_clear"
        ? "gate_clear"
        : input.mode === "gate_retreat"
          ? "gate_retreat"
          : "study_session";

  // Stat XP comes strictly from baseSessionXp (before shadow, gear, boost, Red Gate bonuses).
  const xpGrant = applyXpGrant(save, xpBreakdown.totalXP, ledgerSource, safeNow, {
    sourceId: input.sourceId,
    refId: input.refId,
    note: `${input.sessionType} ${xpBreakdown.minutes}m (${input.mode})`,
  });
  let nextSave = xpGrant.save;

  let statXpAwarded: Partial<Record<CoreStatKey, number>> = {};
  if (xpBreakdown.baseSessionXp > 0) {
    let mapping: { primary: CoreStatKey; secondary?: CoreStatKey } | null = null;
    if (input.primaryStat) {
      mapping = { primary: input.primaryStat, secondary: input.secondaryStat };
    } else if (input.linkedStat) {
      mapping = { primary: input.linkedStat, secondary: undefined };
    } else if (input.subject && input.subject.trim().length > 0) {
      const resolved = resolveSubjectStatMapping(input.subject);
      mapping = { primary: resolved.primary, secondary: resolved.secondary };
    }

    if (mapping) {
      const split = splitSessionStatXp(xpBreakdown.baseSessionXp, mapping);
      statXpAwarded = split.entries;
      for (const [statKey, delta] of Object.entries(split.entries) as Array<
        [CoreStatKey, number]
      >) {
        if (delta > 0) {
          nextSave = awardStatXP(nextSave, statKey, delta, safeNow).save;
        }
      }
    }
  }

  if (goldBreakdown.totalGold > 0) {
    const goldGrant = applyGoldGrant(
      nextSave,
      goldBreakdown.totalGold,
      ledgerSource,
      safeNow,
      {
        sourceId: input.sourceId,
        refId: input.refId,
        note: `${input.mode} ${goldBreakdown.minutes}m gold`,
      },
    );
    nextSave = goldGrant.save;
  }

  if (input.sourceId) {
    nextSave = recordClaimedSourceId(nextSave, input.sourceId);
  }

  let recordedSession: RecordedStudySession | null = null;
  if (
    input.startedAt !== undefined &&
    input.endedAt !== undefined &&
    Number.isFinite(input.startedAt) &&
    Number.isFinite(input.endedAt) &&
    input.endedAt > input.startedAt
  ) {
    const sessionSourceId =
      input.sourceId?.trim() || input.refId?.trim() || `session_${safeNow}_${nextSave.ledger.length}`;
    recordedSession = {
      id: input.refId?.trim() || sessionSourceId,
      sourceId: sessionSourceId,
      startedAt: Math.floor(input.startedAt),
      endedAt: Math.floor(input.endedAt),
      durationMinutes: Math.max(0, Math.floor(xpBreakdown.minutes)),
      mode: input.mode,
      sessionType: input.sessionType,
      ...(input.moduleId ? { moduleId: input.moduleId } : {}),
      subject: input.subject ?? "General",
      xpAwarded: xpBreakdown.totalXP,
      goldAwarded: goldBreakdown.totalGold,
    };
    nextSave = {
      ...nextSave,
      updatedAt: safeNow,
      recordedSessions: [...(nextSave.recordedSessions ?? []), recordedSession],
    };
  }

  let trophyAdded: BossTrophyV2 | null = null;
  if (isRedGate && xpBreakdown.minutes > 0) {
    const trophy: BossTrophyV2 = {
      id: input.refId ?? `red_gate_${safeNow}`,
      bossName: input.bossName ?? "Red Gate Boss",
      subject: input.subject ?? "General",
      defeatedAt: safeNow,
      timeTakenSeconds: Math.max(
        0,
        Math.floor(input.timeTakenSeconds ?? xpBreakdown.minutes * 60),
      ),
    };
    trophyAdded = trophy;
    nextSave = {
      ...nextSave,
      updatedAt: safeNow,
      progress: {
        ...nextSave.progress,
        totalBossesDefeated: nextSave.progress.totalBossesDefeated + 1,
        bossTrophies: [...nextSave.progress.bossTrophies, trophy],
      },
    };
  }

  const streakResult =
    xpBreakdown.minutes > 0 ? recordStreakProgress(nextSave, safeNow, tz) : null;
  if (streakResult) {
    nextSave = streakResult.save;
  }

  return {
    save: nextSave,
    xpBreakdown,
    goldBreakdown,
    xpGrant,
    statXpAwarded,
    streakResult,
    trophyAdded,
    recordedSession,
  };
}

export type SessionIntervalValidationResult =
  | { ok: true; startedAt: number; endedAt: number; durationMinutes: number }
  | {
      ok: false;
      reason: "INVALID_TIME_RANGE" | "FUTURE_TIMESTAMP" | "OVERLAPPING_SESSION";
      conflictsWithId?: string;
    };

/**
 * Validates that a study session interval is well-ordered, not in the future,
 * and does not overlap any recorded session or currently running gate.
 */
export function validateSessionInterval(
  save: SystemSaveV2,
  interval: { startedAt: number; endedAt: number },
  nowMs: number,
  options?: { ignoreGateId?: string },
): SessionIntervalValidationResult {
  const safeNow = assertValidTimestamp(nowMs);
  if (
    !Number.isFinite(interval.startedAt) ||
    !Number.isFinite(interval.endedAt) ||
    interval.startedAt < 0 ||
    interval.endedAt <= interval.startedAt
  ) {
    return { ok: false, reason: "INVALID_TIME_RANGE" };
  }

  const startedAt = Math.floor(interval.startedAt);
  const endedAt = Math.floor(interval.endedAt);
  if (startedAt > safeNow || endedAt > safeNow) {
    return { ok: false, reason: "FUTURE_TIMESTAMP" };
  }

  const existingSessions = save.recordedSessions ?? [];
  for (const session of existingSessions) {
    if (startedAt < session.endedAt && session.startedAt < endedAt) {
      return {
        ok: false,
        reason: "OVERLAPPING_SESSION",
        conflictsWithId: session.id,
      };
    }
  }

  if (
    save.activeGate &&
    save.activeGate.id !== options?.ignoreGateId &&
    startedAt < safeNow &&
    save.activeGate.startedAt < endedAt
  ) {
    return {
      ok: false,
      reason: "OVERLAPPING_SESSION",
      conflictsWithId: save.activeGate.id,
    };
  }

  return {
    ok: true,
    startedAt,
    endedAt,
    durationMinutes: Math.floor((endedAt - startedAt) / TIME_CONSTANTS.msPerMinute),
  };
}

/**
 * Logs a manual study session with full SPEC-v2 §3.2 integrity rules:
 * - No gate bonus, no gate gold, no boss raid damage.
 * - Rejects future times, invalid/zero-minute ranges, overlaps, and duplicate sourceIds.
 */
export function logManualStudySession(
  save: SystemSaveV2,
  input: {
    sourceId: string;
    startedAt: number;
    endedAt: number;
    sessionType: StudySessionType;
    moduleId?: string;
    subject: string;
    isStem?: boolean;
    primaryStat?: CoreStatKey;
    secondaryStat?: CoreStatKey;
    linkedStat?: CoreStatKey;
  },
  nowMs: number,
  tz?: TimeContext,
):
  | ({ ok: true } & StudySessionResult)
  | {
      ok: false;
      reason:
        | "INVALID_SOURCE_ID"
        | "DUPLICATE_SOURCE_ID"
        | "INVALID_TIME_RANGE"
        | "FUTURE_TIMESTAMP"
        | "OVERLAPPING_SESSION"
        | "ZERO_DURATION";
      conflictsWithId?: string;
    } {
  const safeNow = assertValidTimestamp(nowMs);
  const sourceId = input.sourceId.trim();
  if (!sourceId) {
    return { ok: false, reason: "INVALID_SOURCE_ID" };
  }
  if (hasClaimedSourceId(save, sourceId)) {
    return { ok: false, reason: "DUPLICATE_SOURCE_ID" };
  }

  const check = validateSessionInterval(
    save,
    { startedAt: input.startedAt, endedAt: input.endedAt },
    safeNow,
  );
  if (!check.ok) {
    return check;
  }
  if (check.durationMinutes <= 0) {
    return { ok: false, reason: "ZERO_DURATION" };
  }

  const result = completeStudySession(
    save,
    {
      minutes: check.durationMinutes,
      sessionType: input.sessionType,
      mode: "session",
      moduleId: input.moduleId,
      subject: input.subject,
      isStem: input.isStem,
      primaryStat: input.primaryStat,
      secondaryStat: input.secondaryStat,
      linkedStat: input.linkedStat,
      sourceId,
      refId: sourceId,
      startedAt: check.startedAt,
      endedAt: check.endedAt,
    },
    safeNow,
    tz,
  );

  return { ok: true, ...result };
}

export type GatePhasePercent = 75 | 50 | 25;

export type GateHpPhaseInfo = {
  hpRatio: number;
  hpPercent: number;
  phase: 0 | 1 | 2 | 3;
  phaseThreshold: null | GatePhasePercent;
};

export type GateReturnEvaluation =
  | {
      status: "idle";
      save: SystemSaveV2;
      elapsedMs: 0;
      remainingMs: 0;
      awayMs: 0;
    }
  | {
      status: "running" | "break" | "ready_to_complete";
      save: SystemSaveV2;
      elapsedMs: number;
      remainingMs: number;
      awayMs: number;
    }
  | {
      status: "failed";
      save: SystemSaveV2;
      elapsedMs: number;
      remainingMs: number;
      awayMs: number;
      failedGate: ActiveGateState;
    };

export function computeElapsedGateMs(gate: ActiveGateState, nowMs: number): number {
  const safeNow = assertValidTimestamp(nowMs);
  if (gate.pausedAt !== null) {
    if (
      gate.breakEndsAt !== undefined &&
      gate.breakEndsAt !== null &&
      safeNow >= gate.breakEndsAt
    ) {
      const effectivePausedMs =
        gate.totalPausedMs + Math.max(0, gate.breakEndsAt - gate.pausedAt);
      const elapsed = safeNow - gate.startedAt - effectivePausedMs;
      return Math.max(0, Math.min(gate.durationMs, Math.floor(elapsed)));
    }
    const effectiveNow = Math.min(safeNow, gate.pausedAt);
    const elapsed = effectiveNow - gate.startedAt - gate.totalPausedMs;
    return Math.max(0, Math.min(gate.durationMs, Math.floor(elapsed)));
  }
  const elapsed = safeNow - gate.startedAt - gate.totalPausedMs;
  return Math.max(0, Math.min(gate.durationMs, Math.floor(elapsed)));
}

export function computeRemainingGateMs(gate: ActiveGateState, nowMs: number): number {
  return Math.max(0, gate.durationMs - computeElapsedGateMs(gate, nowMs));
}

export function computeGateHpPhase(
  gate: ActiveGateState,
  nowMs: number,
): GateHpPhaseInfo {
  const safeDuration = gate.durationMs > 0 ? gate.durationMs : 1;
  const remainingMs = computeRemainingGateMs(gate, nowMs);
  const hpRatio = Math.max(0, Math.min(1, remainingMs / safeDuration));
  const hpPercent = hpRatio * 100;

  if (hpPercent <= 25) {
    return { hpRatio, hpPercent, phase: 3, phaseThreshold: 25 };
  }
  if (hpPercent <= 50) {
    return { hpRatio, hpPercent, phase: 2, phaseThreshold: 50 };
  }
  if (hpPercent <= 75) {
    return { hpRatio, hpPercent, phase: 1, phaseThreshold: 75 };
  }
  return { hpRatio, hpPercent, phase: 0, phaseThreshold: null };
}

export function getAvailableRedGateBreakPhase(
  gate: ActiveGateState,
  nowMs: number,
): null | GatePhasePercent {
  const durationMinutes = gate.durationMs / TIME_CONSTANTS.msPerMinute;
  if (!isRedGateDuration(durationMinutes)) {
    return null;
  }
  if (gate.pausedAt !== null) {
    return null;
  }
  if (computeRemainingGateMs(gate, nowMs) <= 0) {
    return null;
  }
  const { hpPercent } = computeGateHpPhase(gate, nowMs);
  const taken = new Set(gate.breaksTakenPhases ?? []);
  // Offer the deepest crossed threshold that hasn't been used yet.
  const ordered: readonly GatePhasePercent[] = [25, 50, 75];
  for (const threshold of ordered) {
    if (hpPercent <= threshold && !taken.has(threshold)) {
      return threshold;
    }
  }
  return null;
}

export function startGate(
  save: SystemSaveV2,
  input: {
    id: string;
    durationMinutes: number;
    moduleId?: string;
    subject: string;
    sessionType: StudySessionType;
    strictMode?: boolean;
    keepScreenOn?: boolean;
    isPenaltyGate?: boolean;
    isStemOverride?: boolean | null;
    notificationId?: string | null;
  },
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2; gate: ActiveGateState }
  | { ok: false; reason: "GATE_ALREADY_ACTIVE" | "INVALID_DURATION" | "INVALID_ID" } {
  const safeNow = assertValidTimestamp(nowMs);
  if (save.activeGate !== null) {
    return { ok: false, reason: "GATE_ALREADY_ACTIVE" };
  }
  if (!input.id || !input.id.trim()) {
    return { ok: false, reason: "INVALID_ID" };
  }
  if (!Number.isFinite(input.durationMinutes) || input.durationMinutes <= 0) {
    return { ok: false, reason: "INVALID_DURATION" };
  }
  if (
    input.isPenaltyGate &&
    input.durationMinutes < PENALTY_BALANCE.questDurationMinutes
  ) {
    return { ok: false, reason: "INVALID_DURATION" };
  }

  const durationMs = Math.floor(input.durationMinutes * TIME_CONSTANTS.msPerMinute);
  const enemy = getEnemyForDuration(input.durationMinutes);
  const gate: ActiveGateState = {
    id: input.id.trim(),
    startedAt: safeNow,
    endsAt: safeNow + durationMs,
    durationMs,
    enemyId: enemy.id,
    ...(input.moduleId ? { moduleId: input.moduleId } : {}),
    subject: input.subject,
    sessionType: input.sessionType,
    strictMode: input.strictMode ?? false,
    pausedAt: null,
    totalPausedMs: 0,
    keepScreenOn: input.keepScreenOn ?? false,
    isPenaltyGate: input.isPenaltyGate ?? false,
    breakEndsAt: null,
    breaksTakenPhases: [],
    backgroundedAt: null,
    ...(input.isStemOverride !== undefined
      ? { isStemOverride: input.isStemOverride }
      : {}),
    ...(input.notificationId !== undefined
      ? { notificationId: input.notificationId }
      : {}),
  };

  return {
    ok: true,
    save: {
      ...save,
      updatedAt: safeNow,
      activeGate: gate,
    },
    gate,
  };
}

export function pauseGate(
  save: SystemSaveV2,
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2; gate: ActiveGateState }
  | { ok: false; reason: "NO_ACTIVE_GATE" | "ALREADY_PAUSED" } {
  const safeNow = assertValidTimestamp(nowMs);
  if (!save.activeGate) {
    return { ok: false, reason: "NO_ACTIVE_GATE" };
  }
  if (save.activeGate.pausedAt !== null) {
    return { ok: false, reason: "ALREADY_PAUSED" };
  }

  const gate: ActiveGateState = {
    ...save.activeGate,
    pausedAt: Math.max(save.activeGate.startedAt, safeNow),
  };

  return {
    ok: true,
    save: { ...save, updatedAt: safeNow, activeGate: gate },
    gate,
  };
}

export function resumeGate(
  save: SystemSaveV2,
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2; gate: ActiveGateState }
  | { ok: false; reason: "NO_ACTIVE_GATE" | "NOT_PAUSED" } {
  const safeNow = assertValidTimestamp(nowMs);
  if (!save.activeGate) {
    return { ok: false, reason: "NO_ACTIVE_GATE" };
  }
  if (save.activeGate.pausedAt === null) {
    return { ok: false, reason: "NOT_PAUSED" };
  }

  const resumeAnchor =
    save.activeGate.breakEndsAt !== undefined && save.activeGate.breakEndsAt !== null
      ? Math.min(safeNow, save.activeGate.breakEndsAt)
      : safeNow;
  const pauseDelta = Math.max(0, resumeAnchor - save.activeGate.pausedAt);
  const gate: ActiveGateState = {
    ...save.activeGate,
    pausedAt: null,
    breakEndsAt: null,
    breakNotificationId: null,
    backgroundedAt: null,
    totalPausedMs: save.activeGate.totalPausedMs + pauseDelta,
    endsAt: save.activeGate.endsAt + pauseDelta,
  };

  return {
    ok: true,
    save: { ...save, updatedAt: safeNow, activeGate: gate },
    gate,
  };
}

export function startRedGateBreak(
  save: SystemSaveV2,
  phasePercent: GatePhasePercent,
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2; gate: ActiveGateState; breakEndsAt: number }
  | {
      ok: false;
      reason:
        | "NO_ACTIVE_GATE"
        | "NOT_RED_GATE"
        | "ALREADY_PAUSED"
        | "GATE_FINISHED"
        | "BREAK_PHASE_ALREADY_USED"
        | "PHASE_NOT_REACHED";
    } {
  const safeNow = assertValidTimestamp(nowMs);
  const gate = save.activeGate;
  if (!gate) {
    return { ok: false, reason: "NO_ACTIVE_GATE" };
  }
  if (!isRedGateDuration(gate.durationMs / TIME_CONSTANTS.msPerMinute)) {
    return { ok: false, reason: "NOT_RED_GATE" };
  }
  if (gate.pausedAt !== null) {
    return { ok: false, reason: "ALREADY_PAUSED" };
  }
  if (computeRemainingGateMs(gate, safeNow) <= 0) {
    return { ok: false, reason: "GATE_FINISHED" };
  }
  const taken = gate.breaksTakenPhases ?? [];
  if (taken.includes(phasePercent)) {
    return { ok: false, reason: "BREAK_PHASE_ALREADY_USED" };
  }
  const { hpPercent } = computeGateHpPhase(gate, safeNow);
  if (hpPercent > phasePercent) {
    return { ok: false, reason: "PHASE_NOT_REACHED" };
  }

  const pausedAt = Math.max(gate.startedAt, safeNow);
  const breakEndsAt = pausedAt + GATE_TIMER_BALANCE.redGateBreakDurationMs;
  const nextGate: ActiveGateState = {
    ...gate,
    pausedAt,
    breakEndsAt,
    breaksTakenPhases: [...taken, phasePercent],
    backgroundedAt: null,
  };

  return {
    ok: true,
    save: { ...save, updatedAt: safeNow, activeGate: nextGate },
    gate: nextGate,
    breakEndsAt,
  };
}

export function resolveExpiredGateBreak(
  save: SystemSaveV2,
  nowMs: number,
): { changed: boolean; save: SystemSaveV2; gate: ActiveGateState | null } {
  const safeNow = assertValidTimestamp(nowMs);
  const gate = save.activeGate;
  if (!gate) {
    return { changed: false, save, gate: null };
  }
  if (
    gate.pausedAt === null ||
    gate.breakEndsAt === undefined ||
    gate.breakEndsAt === null ||
    safeNow < gate.breakEndsAt
  ) {
    return { changed: false, save, gate };
  }

  const pauseDelta = Math.max(0, gate.breakEndsAt - gate.pausedAt);
  const nextGate: ActiveGateState = {
    ...gate,
    pausedAt: null,
    breakEndsAt: null,
    breakNotificationId: null,
    backgroundedAt: null,
    totalPausedMs: gate.totalPausedMs + pauseDelta,
    endsAt: gate.endsAt + pauseDelta,
  };

  return {
    changed: true,
    save: { ...save, updatedAt: safeNow, activeGate: nextGate },
    gate: nextGate,
  };
}

export function markGateBackgrounded(
  save: SystemSaveV2,
  nowMs: number,
): { changed: boolean; save: SystemSaveV2 } {
  const safeNow = assertValidTimestamp(nowMs);
  const gate = save.activeGate;
  if (!gate || !gate.strictMode || gate.pausedAt !== null) {
    return { changed: false, save };
  }
  if (computeRemainingGateMs(gate, safeNow) <= 0) {
    return { changed: false, save };
  }
  if (gate.backgroundedAt !== undefined && gate.backgroundedAt !== null) {
    return { changed: false, save };
  }

  return {
    changed: true,
    save: {
      ...save,
      updatedAt: safeNow,
      activeGate: {
        ...gate,
        backgroundedAt: safeNow,
      },
    },
  };
}

export function failActiveGate(
  save: SystemSaveV2,
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2; failedGate: ActiveGateState }
  | { ok: false; reason: "NO_ACTIVE_GATE" } {
  const safeNow = assertValidTimestamp(nowMs);
  const gate = save.activeGate;
  if (!gate) {
    return { ok: false, reason: "NO_ACTIVE_GATE" };
  }

  const cleared = recordClaimedSourceId(
    {
      ...save,
      updatedAt: safeNow,
      activeGate: null,
    },
    `gate:${gate.id}`,
  );

  return { ok: true, save: cleared, failedGate: gate };
}

export function evaluateGateReturn(
  save: SystemSaveV2,
  nowMs: number,
): GateReturnEvaluation {
  const safeNow = assertValidTimestamp(nowMs);
  const breakResolved = resolveExpiredGateBreak(save, safeNow);
  let working = breakResolved.save;
  const gate = working.activeGate;

  if (!gate) {
    return {
      status: "idle",
      save: working,
      elapsedMs: 0,
      remainingMs: 0,
      awayMs: 0,
    };
  }

  let awayMs = 0;
  if (
    gate.strictMode &&
    gate.backgroundedAt !== undefined &&
    gate.backgroundedAt !== null
  ) {
    awayMs = Math.max(0, safeNow - gate.backgroundedAt);
    const effectiveAwayDuringBattleMs = Math.max(
      0,
      Math.min(safeNow, gate.endsAt) - gate.backgroundedAt,
    );
    if (effectiveAwayDuringBattleMs >= GATE_TIMER_BALANCE.strictModeMaxAwayMs) {
      const failed = failActiveGate(working, safeNow);
      if (failed.ok) {
        return {
          status: "failed",
          save: failed.save,
          elapsedMs: computeElapsedGateMs(gate, safeNow),
          remainingMs: computeRemainingGateMs(gate, safeNow),
          awayMs,
          failedGate: failed.failedGate,
        };
      }
    }
    working = {
      ...working,
      updatedAt: safeNow,
      activeGate: {
        ...gate,
        backgroundedAt: null,
      },
    };
  }

  const activeGate = working.activeGate!;
  const elapsedMs = computeElapsedGateMs(activeGate, safeNow);
  const remainingMs = computeRemainingGateMs(activeGate, safeNow);

  if (remainingMs === 0) {
    return {
      status: "ready_to_complete",
      save: working,
      elapsedMs,
      remainingMs: 0,
      awayMs,
    };
  }

  if (activeGate.pausedAt !== null) {
    return {
      status: "break",
      save: working,
      elapsedMs,
      remainingMs,
      awayMs,
    };
  }

  return {
    status: "running",
    save: working,
    elapsedMs,
    remainingMs,
    awayMs,
  };
}

export function updateActiveGateNotificationIds(
  save: SystemSaveV2,
  patch: { notificationId?: string | null; breakNotificationId?: string | null },
  nowMs: number,
): SystemSaveV2 {
  if (!save.activeGate) {
    return save;
  }
  const safeNow = assertValidTimestamp(nowMs);
  return {
    ...save,
    updatedAt: safeNow,
    activeGate: {
      ...save.activeGate,
      ...(patch.notificationId !== undefined
        ? { notificationId: patch.notificationId }
        : {}),
      ...(patch.breakNotificationId !== undefined
        ? { breakNotificationId: patch.breakNotificationId }
        : {}),
    },
  };
}

export function completeActiveGate(
  save: SystemSaveV2,
  nowMs: number,
  tz?: TimeContext,
  options?: {
    sourceId?: string;
    linkedStat?: CoreStatKey;
    primaryStat?: CoreStatKey;
    secondaryStat?: CoreStatKey;
    isStem?: boolean;
    forceAllowEarly?: boolean;
  },
):
  | ({
      ok: true;
      raidResult: RaidDamageResult;
      penaltyResolved: boolean;
    } & StudySessionResult)
  | {
      ok: false;
      reason: "NO_ACTIVE_GATE" | "GATE_NOT_FINISHED" | "DUPLICATE_SOURCE_ID";
      remainingMs?: number;
    } {
  const safeNow = assertValidTimestamp(nowMs);
  const gate = save.activeGate;
  if (!gate) {
    return { ok: false, reason: "NO_ACTIVE_GATE" };
  }

  const sourceId = options?.sourceId?.trim() || `gate:${gate.id}`;
  if (hasClaimedSourceId(save, sourceId)) {
    return { ok: false, reason: "DUPLICATE_SOURCE_ID" };
  }

  const remainingMs = computeRemainingGateMs(gate, safeNow);
  if (!options?.forceAllowEarly && remainingMs > 0) {
    return { ok: false, reason: "GATE_NOT_FINISHED", remainingMs };
  }

  const durationMinutes = gate.durationMs / TIME_CONSTANTS.msPerMinute;
  const elapsedSeconds = Math.floor((gate.durationMs - remainingMs) / 1000);
  const isRedGate = isRedGateDuration(durationMinutes);
  const resolvedIsStem =
    options?.isStem ?? (gate.isStemOverride ?? undefined);
  const clearedSave: SystemSaveV2 = {
    ...save,
    updatedAt: safeNow,
    activeGate: null,
  };

  const result = completeStudySession(
    clearedSave,
    {
      minutes: durationMinutes,
      sessionType: gate.sessionType,
      mode: isRedGate ? "red_gate_clear" : "gate_clear",
      moduleId: gate.moduleId,
      subject: gate.subject,
      isStem: resolvedIsStem,
      linkedStat: options?.linkedStat,
      primaryStat: options?.primaryStat,
      secondaryStat: options?.secondaryStat,
      bossName: isRedGate ? "Red Gate Boss" : undefined,
      timeTakenSeconds: elapsedSeconds,
      sourceId,
      startedAt: gate.startedAt,
      endedAt: safeNow > gate.startedAt ? safeNow : gate.startedAt + gate.durationMs,
      refId: gate.id,
    },
    safeNow,
    tz,
  );

  const raidResult = applyGateDamageToRaids(
    result.save,
    {
      moduleId: gate.moduleId,
      moduleName: gate.subject,
      gateMinutes: durationMinutes,
    },
    safeNow,
  );

  let finalSave = raidResult.save;
  let penaltyResolved = false;
  if (
    hasActivePenaltyQuest(finalSave) &&
    durationMinutes >= finalSave.pendingPenaltyQuest!.durationMinutes
  ) {
    const resolved = completePenaltyQuest(finalSave, durationMinutes, safeNow);
    if (resolved.ok) {
      finalSave = resolved.save;
      penaltyResolved = true;
    }
  }

  return {
    ok: true,
    ...result,
    save: finalSave,
    raidResult,
    penaltyResolved,
  };
}

export function retreatActiveGate(
  save: SystemSaveV2,
  nowMs: number,
  tz?: TimeContext,
  options?: {
    sourceId?: string;
    linkedStat?: CoreStatKey;
    primaryStat?: CoreStatKey;
    secondaryStat?: CoreStatKey;
    isStem?: boolean;
  },
):
  | ({ ok: true; studiedMinutes: number; raidResult: RaidDamageResult } & StudySessionResult)
  | { ok: false; reason: "NO_ACTIVE_GATE" | "DUPLICATE_SOURCE_ID" } {
  const safeNow = assertValidTimestamp(nowMs);
  const gate = save.activeGate;
  if (!gate) {
    return { ok: false, reason: "NO_ACTIVE_GATE" };
  }

  const sourceId = options?.sourceId?.trim() || `gate:${gate.id}`;
  if (hasClaimedSourceId(save, sourceId)) {
    return { ok: false, reason: "DUPLICATE_SOURCE_ID" };
  }

  const elapsedMs = computeElapsedGateMs(gate, safeNow);
  const studiedMinutes = Math.floor(elapsedMs / TIME_CONSTANTS.msPerMinute);
  const resolvedIsStem =
    options?.isStem ?? (gate.isStemOverride ?? undefined);
  const clearedSave: SystemSaveV2 = {
    ...save,
    updatedAt: safeNow,
    activeGate: null,
  };

  const result = completeStudySession(
    clearedSave,
    {
      minutes: studiedMinutes,
      sessionType: gate.sessionType,
      mode: "gate_retreat",
      moduleId: gate.moduleId,
      subject: gate.subject,
      isStem: resolvedIsStem,
      linkedStat: options?.linkedStat,
      primaryStat: options?.primaryStat,
      secondaryStat: options?.secondaryStat,
      sourceId,
      startedAt: studiedMinutes > 0 ? gate.startedAt : undefined,
      endedAt:
        studiedMinutes > 0
          ? safeNow > gate.startedAt
            ? safeNow
            : gate.startedAt + studiedMinutes * TIME_CONSTANTS.msPerMinute
          : undefined,
      refId: gate.id,
    },
    safeNow,
    tz,
  );

  const raidResult = applyGateDamageToRaids(
    result.save,
    {
      moduleId: gate.moduleId,
      moduleName: gate.subject,
      gateMinutes: studiedMinutes,
    },
    safeNow,
  );

  return { ok: true, studiedMinutes, ...result, save: raidResult.save, raidResult };
}

// ── Quests, Daily Quest Set, Weekly Quests & Habits ──────────────────────

export function completeQuest(
  save: SystemSaveV2,
  input: {
    refId?: string;
    baseGold?: number;
    baseXP?: number;
    subject?: string;
    isStem?: boolean;
    linkedStat?: CoreStatKey;
  } = {},
  nowMs: number,
  _tz?: TimeContext,
): {
  save: SystemSaveV2;
  rewards: QuestRewardBreakdown;
  xpGrant: XpGrantResult;
  goldGrant: GoldGrantResult;
} {
  const safeNow = assertValidTimestamp(nowMs);
  const rewards = calculateQuestRewards(save, {
    baseGold: input.baseGold,
    baseXP: input.baseXP,
    isStem: input.isStem ?? (input.subject ? undefined : false),
    kind: "daily",
  });

  let nextSave: SystemSaveV2 = {
    ...save,
    updatedAt: safeNow,
    progress: {
      ...save.progress,
      totalMissionsCompleted: save.progress.totalMissionsCompleted + 1,
    },
  };

  const xpGrant = applyXpGrant(nextSave, rewards.totalXP, "quest", safeNow, {
    refId: input.refId,
    note: input.subject ? `Quest: ${input.subject}` : "Quest completed",
    linkedStat: input.linkedStat,
  });
  nextSave = xpGrant.save;

  const goldGrant = applyGoldGrant(nextSave, rewards.totalGold, "quest", safeNow, {
    refId: input.refId,
    note: input.subject ? `Quest gold: ${input.subject}` : "Quest gold",
  });
  nextSave = goldGrant.save;

  return { save: nextSave, rewards, xpGrant, goldGrant };
}

export function completeDailyQuestSet(
  save: SystemSaveV2,
  nowMs: number,
  tz?: TimeContext,
  options?: { refId?: string; linkedStat?: CoreStatKey },
): {
  save: SystemSaveV2;
  rewards: DailyQuestSetRewardBreakdown;
  xpGrant: XpGrantResult;
  goldGrant: GoldGrantResult;
  streakResult: StreakProgressResult;
} {
  const safeNow = assertValidTimestamp(nowMs);
  const rewards = calculateDailyQuestSetRewards(save);

  const xpGrant = applyXpGrant(save, rewards.totalXP, "daily_quest_set", safeNow, {
    refId: options?.refId,
    note: "Daily quest set completed",
    linkedStat: options?.linkedStat,
  });
  let nextSave = xpGrant.save;

  const goldGrant = applyGoldGrant(
    nextSave,
    rewards.totalGold,
    "daily_quest_set",
    safeNow,
    {
      refId: options?.refId,
      note:
        rewards.fullClearanceMultiplier > 1
          ? `Daily quest set full clearance (${rewards.fullClearanceMultiplier}x)`
          : "Daily quest set full clearance",
    },
  );
  nextSave = goldGrant.save;

  nextSave = {
    ...nextSave,
    updatedAt: safeNow,
    inventory: {
      ...nextSave.inventory,
      skillPoints: nextSave.inventory.skillPoints + rewards.skillPoints,
    },
  };

  const streakResult = recordStreakProgress(nextSave, safeNow, tz);
  nextSave = streakResult.save;

  return { save: nextSave, rewards, xpGrant, goldGrant, streakResult };
}

export function completeWeeklyQuest(
  save: SystemSaveV2,
  input: {
    refId?: string;
    baseGold?: number;
    baseXP?: number;
    subject?: string;
    isStem?: boolean;
    linkedStat?: CoreStatKey;
  } = {},
  nowMs: number,
  _tz?: TimeContext,
): {
  save: SystemSaveV2;
  rewards: QuestRewardBreakdown;
  skillPointsGranted: number;
  xpGrant: XpGrantResult;
  goldGrant: GoldGrantResult;
} {
  const safeNow = assertValidTimestamp(nowMs);
  const rewards = calculateQuestRewards(save, {
    baseGold: input.baseGold,
    baseXP: input.baseXP,
    isStem: input.isStem,
    kind: "weekly",
  });
  const skillPointsGranted = SKILL_POINTS.weekly;

  let nextSave: SystemSaveV2 = {
    ...save,
    updatedAt: safeNow,
    inventory: {
      ...save.inventory,
      skillPoints: save.inventory.skillPoints + skillPointsGranted,
    },
    progress: {
      ...save.progress,
      totalMissionsCompleted: save.progress.totalMissionsCompleted + 1,
    },
  };

  const xpGrant = applyXpGrant(nextSave, rewards.totalXP, "weekly_quest", safeNow, {
    refId: input.refId,
    note: input.subject ? `Weekly quest: ${input.subject}` : "Weekly quest completed",
    linkedStat: input.linkedStat,
  });
  nextSave = xpGrant.save;

  const goldGrant = applyGoldGrant(
    nextSave,
    rewards.totalGold,
    "weekly_quest",
    safeNow,
    {
      refId: input.refId,
      note: input.subject ? `Weekly quest gold: ${input.subject}` : "Weekly quest gold",
    },
  );
  nextSave = goldGrant.save;

  return { save: nextSave, rewards, skillPointsGranted, xpGrant, goldGrant };
}

export function completeHabit(
  save: SystemSaveV2,
  input: {
    refId?: string;
    sourceId?: string;
    linkedStat?: CoreStatKey;
    habitCategory?: string;
  } = {},
  nowMs: number,
  _tz?: TimeContext,
): {
  save: SystemSaveV2;
  rewards: HabitRewardBreakdown;
  xpGrant: XpGrantResult;
  goldGrant: GoldGrantResult;
} {
  const safeNow = assertValidTimestamp(nowMs);
  const rewards = calculateHabitRewards(save);
  const stat = input.linkedStat ?? (input.habitCategory ? resolveHabitStat(input.habitCategory) : undefined);

  const xpGrant = applyXpGrant(save, rewards.totalXP, "habit", safeNow, {
    sourceId: input.sourceId,
    refId: input.refId,
    note: "Habit completed",
    linkedStat: stat,
    statXpAmount: stat ? STAT_XP_BALANCE.habitStatXp : undefined,
  });
  const goldGrant = applyGoldGrant(xpGrant.save, rewards.totalGold, "habit", safeNow, {
    sourceId: input.sourceId,
    refId: input.refId,
    note: "Habit gold",
  });

  return {
    save: input.sourceId ? recordClaimedSourceId(goldGrant.save, input.sourceId) : goldGrant.save,
    rewards,
    xpGrant,
    goldGrant,
  };
}

// ── Guarded SPEC-v2 §3.2 Claim Functions ─────────────────────────────────

export function claimQuest(
  save: SystemSaveV2,
  input: {
    sourceId: string;
    refId?: string;
    baseGold?: number;
    baseXP?: number;
    subject?: string;
    isStem?: boolean;
    linkedStat?: CoreStatKey;
  },
  nowMs: number,
  tz?: TimeContext,
):
  | ({
      ok: true;
      save: SystemSaveV2;
      rewards: QuestRewardBreakdown;
      xpGrant: XpGrantResult;
      goldGrant: GoldGrantResult;
    })
  | { ok: false; reason: "INVALID_SOURCE_ID" | "DUPLICATE_SOURCE_ID" } {
  const safeNow = assertValidTimestamp(nowMs);
  const sourceId = input.sourceId.trim();
  if (!sourceId) return { ok: false, reason: "INVALID_SOURCE_ID" };
  if (hasClaimedSourceId(save, sourceId)) {
    return { ok: false, reason: "DUPLICATE_SOURCE_ID" };
  }

  const rewards = calculateQuestRewards(save, {
    baseGold: input.baseGold,
    baseXP: input.baseXP,
    isStem: input.isStem ?? (input.subject ? undefined : false),
    kind: "daily",
  });

  let nextSave: SystemSaveV2 = {
    ...save,
    updatedAt: safeNow,
    progress: {
      ...save.progress,
      totalMissionsCompleted: save.progress.totalMissionsCompleted + 1,
    },
  };
  const xpGrant = applyXpGrant(nextSave, rewards.totalXP, "quest", safeNow, {
    sourceId,
    refId: input.refId ?? sourceId,
    note: input.subject ? `Quest: ${input.subject}` : "Quest completed",
    linkedStat: input.linkedStat,
  });
  nextSave = xpGrant.save;
  const goldGrant = applyGoldGrant(nextSave, rewards.totalGold, "quest", safeNow, {
    sourceId,
    refId: input.refId ?? sourceId,
    note: input.subject ? `Quest gold: ${input.subject}` : "Quest gold",
  });
  nextSave = recordClaimedSourceId(goldGrant.save, sourceId);
  void tz;
  return { ok: true, save: nextSave, rewards, xpGrant, goldGrant };
}

export function claimWeeklyQuest(
  save: SystemSaveV2,
  input: {
    sourceId: string;
    refId?: string;
    baseGold?: number;
    baseXP?: number;
    subject?: string;
    isStem?: boolean;
    linkedStat?: CoreStatKey;
  },
  nowMs: number,
  tz?: TimeContext,
):
  | ({
      ok: true;
      save: SystemSaveV2;
      rewards: QuestRewardBreakdown;
      skillPointsGranted: number;
      xpGrant: XpGrantResult;
      goldGrant: GoldGrantResult;
    })
  | { ok: false; reason: "INVALID_SOURCE_ID" | "DUPLICATE_SOURCE_ID" } {
  const safeNow = assertValidTimestamp(nowMs);
  const sourceId = input.sourceId.trim();
  if (!sourceId) return { ok: false, reason: "INVALID_SOURCE_ID" };
  if (hasClaimedSourceId(save, sourceId)) {
    return { ok: false, reason: "DUPLICATE_SOURCE_ID" };
  }

  const rewards = calculateQuestRewards(save, {
    baseGold: input.baseGold,
    baseXP: input.baseXP,
    isStem: input.isStem,
    kind: "weekly",
  });
  const skillPointsGranted = SKILL_POINTS.weekly;

  let nextSave: SystemSaveV2 = {
    ...save,
    updatedAt: safeNow,
    inventory: {
      ...save.inventory,
      skillPoints: save.inventory.skillPoints + skillPointsGranted,
    },
    progress: {
      ...save.progress,
      totalMissionsCompleted: save.progress.totalMissionsCompleted + 1,
    },
  };
  const xpGrant = applyXpGrant(nextSave, rewards.totalXP, "weekly_quest", safeNow, {
    sourceId,
    refId: input.refId ?? sourceId,
    note: input.subject ? `Weekly quest: ${input.subject}` : "Weekly quest completed",
    linkedStat: input.linkedStat,
  });
  nextSave = xpGrant.save;
  const goldGrant = applyGoldGrant(nextSave, rewards.totalGold, "weekly_quest", safeNow, {
    sourceId,
    refId: input.refId ?? sourceId,
    note: input.subject ? `Weekly quest gold: ${input.subject}` : "Weekly quest gold",
  });
  nextSave = recordClaimedSourceId(goldGrant.save, sourceId);
  void tz;
  return { ok: true, save: nextSave, rewards, skillPointsGranted, xpGrant, goldGrant };
}

export function claimDailyQuestSet(
  save: SystemSaveV2,
  nowMs: number,
  tz?: TimeContext,
  options?: { sourceId?: string; linkedStat?: CoreStatKey },
):
  | ({
      ok: true;
      dateKey: string;
      sourceId: string;
      save: SystemSaveV2;
      rewards: DailyQuestSetRewardBreakdown;
      xpGrant: XpGrantResult;
      goldGrant: GoldGrantResult;
      streakResult: StreakProgressResult;
    })
  | {
      ok: false;
      reason: "ALREADY_CLAIMED_TODAY" | "DUPLICATE_SOURCE_ID";
      dateKey: string;
    } {
  const safeNow = assertValidTimestamp(nowMs);
  const { dateKey } = getLocalDateParts(safeNow, tz);
  const sourceId = options?.sourceId?.trim() || `daily_quest_set:${dateKey}`;

  if (save.progress.claimedDailyQuestSetDates?.[dateKey]) {
    return { ok: false, reason: "ALREADY_CLAIMED_TODAY", dateKey };
  }
  if (hasClaimedSourceId(save, sourceId)) {
    return { ok: false, reason: "DUPLICATE_SOURCE_ID", dateKey };
  }

  const rewards = calculateDailyQuestSetRewards(save);
  const xpGrant = applyXpGrant(save, rewards.totalXP, "daily_quest_set", safeNow, {
    sourceId,
    refId: dateKey,
    note: "Daily quest set completed",
    linkedStat: options?.linkedStat,
  });
  let nextSave = xpGrant.save;

  const goldGrant = applyGoldGrant(
    nextSave,
    rewards.totalGold,
    "daily_quest_set",
    safeNow,
    {
      sourceId,
      refId: dateKey,
      note:
        rewards.fullClearanceMultiplier > 1
          ? `Daily quest set full clearance (${rewards.fullClearanceMultiplier}x)`
          : "Daily quest set full clearance",
    },
  );
  nextSave = goldGrant.save;

  nextSave = recordClaimedSourceId(
    {
      ...nextSave,
      updatedAt: safeNow,
      inventory: {
        ...nextSave.inventory,
        skillPoints: nextSave.inventory.skillPoints + rewards.skillPoints,
      },
      progress: {
        ...nextSave.progress,
        claimedDailyQuestSetDates: {
          ...(nextSave.progress.claimedDailyQuestSetDates ?? {}),
          [dateKey]: sourceId,
        },
      },
    },
    sourceId,
  );

  const streakResult = recordStreakProgress(nextSave, safeNow, tz);
  nextSave = streakResult.save;

  return {
    ok: true,
    dateKey,
    sourceId,
    save: nextSave,
    rewards,
    xpGrant,
    goldGrant,
    streakResult,
  };
}

export function claimHabit(
  save: SystemSaveV2,
  input: {
    habitId: string;
    habitCategory?: string;
    linkedStat?: CoreStatKey;
    sourceId?: string;
  },
  nowMs: number,
  tz?: TimeContext,
):
  | ({
      ok: true;
      dateKey: string;
      sourceId: string;
      stat: CoreStatKey;
      save: SystemSaveV2;
      rewards: HabitRewardBreakdown;
      xpGrant: XpGrantResult;
      goldGrant: GoldGrantResult;
    })
  | {
      ok: false;
      reason: "INVALID_HABIT_ID" | "ALREADY_CLAIMED_TODAY" | "DUPLICATE_SOURCE_ID";
      dateKey: string;
    } {
  const safeNow = assertValidTimestamp(nowMs);
  const { dateKey } = getLocalDateParts(safeNow, tz);
  const habitId = input.habitId.trim();
  if (!habitId) {
    return { ok: false, reason: "INVALID_HABIT_ID", dateKey };
  }

  const existingDates = save.progress.claimedHabitDates?.[habitId] ?? [];
  if (existingDates.includes(dateKey)) {
    return { ok: false, reason: "ALREADY_CLAIMED_TODAY", dateKey };
  }

  const sourceId = input.sourceId?.trim() || `habit:${habitId}:${dateKey}`;
  if (hasClaimedSourceId(save, sourceId)) {
    return { ok: false, reason: "DUPLICATE_SOURCE_ID", dateKey };
  }

  const stat = resolveHabitStat(input.habitCategory ?? habitId, input.linkedStat);
  const result = completeHabit(
    save,
    { refId: habitId, sourceId, linkedStat: stat },
    safeNow,
    tz,
  );

  const nextSave: SystemSaveV2 = {
    ...result.save,
    progress: {
      ...result.save.progress,
      claimedHabitDates: {
        ...(result.save.progress.claimedHabitDates ?? {}),
        [habitId]: [...existingDates, dateKey],
      },
    },
  };

  return {
    ok: true,
    dateKey,
    sourceId,
    stat,
    save: nextSave,
    rewards: result.rewards,
    xpGrant: result.xpGrant,
    goldGrant: result.goldGrant,
  };
}
