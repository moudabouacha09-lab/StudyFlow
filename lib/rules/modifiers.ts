/**
 * Pure modifier resolution and reward calculators for THE SYSTEM (StudyFlow v2).
 *
 * Enforces:
 * - Single equipped shadow rule (bonuses across different shadows never stack).
 * - Single equipped weapon, armor, and artifact slots (ownership-checked).
 * - Exact v1 catalog numbers for items, legendary weapons, shadows, and skills.
 * - Red Gate +400 flat bonus added strictly AFTER multipliers and flooring.
 * - No daily XP cap (500 cap retired).
 * - Max 1 weekly penalty skip combined across shadow_armor, tank, and bellion.
 */

import {
  CONSUMABLE_BALANCE,
  EQUIPMENT_BALANCE,
  GOLD_REWARDS,
  PENALTY_BALANCE,
  SESSION_XP_RATES,
  SKILL_BALANCE,
  SKILL_POINTS,
  TIME_CONSTANTS,
  XP_REWARDS,
} from "../balance";
import { resolveSubjectStatMapping } from "./subjects";
import {
  ENEMY_CATALOG,
  SHADOW_CATALOG_BY_ID,
  SHOP_CATALOG_BY_ID,
  type EnemyCatalogEntry,
  type EquipmentCategory,
  type EquipmentId,
  type LegendaryWeaponId,
  type ShadowCatalogEntry,
  type ShopItemEntry,
} from "../catalog";
import type { StudySessionType, SystemSaveV2 } from "../save-schema";
import { getLocalDateParts, isBeforeLocalHour, type TimeContext } from "./time";

export type SessionMode = "session" | "gate_clear" | "gate_retreat" | "red_gate_clear";
export type WeaponScopeKind = "session" | "gate" | "boss" | "daily" | "weekly" | "habit";
export type PenaltySkipSource = "tank" | "bellion" | "shadow_armor";

export type SessionXpInput = {
  minutes: number;
  sessionType: StudySessionType;
  mode: SessionMode;
  subject?: string;
  isStem?: boolean;
};

export type SessionXpBreakdown = {
  minutes: number;
  typeRate: number;
  gateBonus: number;
  baseSessionXp: number;
  shadowMultiplier: number;
  weaponMultiplier: number;
  artifactMultiplier: number;
  timedBoostMultiplier: number;
  combinedMultiplier: number;
  multipliedXP: number;
  redGateFlatBonus: number;
  earlyStudyBonus: number;
  totalXP: number;
};

export type GateGoldBreakdown = {
  minutes: number;
  globalCoinMultiplier: number;
  bossCoinMultiplier: number;
  gateGold: number;
  redGateBonusGold: number;
  totalGold: number;
};

export type DailyQuestSetRewardBreakdown = {
  baseXP: number;
  focusSkillMultiplier: number;
  weaponMultiplier: number;
  shadowMultiplier: number;
  multipliedXP: number;
  monarchRobeBonusXP: number;
  totalXP: number;
  baseGold: number;
  fullClearanceMultiplier: number;
  coinMultiplier: number;
  totalGold: number;
  baseSkillPoints: number;
  skillPoints: number;
};

export type QuestRewardBreakdown = {
  kind: "daily" | "weekly";
  baseXP: number;
  skillMultiplier: number;
  weaponMultiplier: number;
  shadowMultiplier: number;
  totalXP: number;
  baseGold: number;
  globalCoinMultiplier: number;
  multipliedGold: number;
  kasakaBonusCoins: number;
  speedReadingBonusCoins: number;
  totalGold: number;
};

export type HabitRewardBreakdown = {
  baseXP: number;
  weaponMultiplier: number;
  shadowMultiplier: number;
  totalXP: number;
  baseGold: number;
  globalCoinMultiplier: number;
  totalGold: number;
};

export type PenaltyIgnoreCostBreakdown = {
  baseCost: number;
  willSkip: boolean;
  skipSource: PenaltySkipSource | null;
  hunterCoatMultiplier: number;
  shadowReductionMultiplier: number;
  disciplineMultiplier: number;
  finalCost: number;
};

export type MissionFlatCoinBonuses = {
  kasakaBonus: number;
  speedReadingBonus: number;
  total: number;
};

export type SkillEffectsSummary = {
  focusDailyXpBonusRatio: number;
  memoryWeeklyXpBonusRatio: number;
  speedReadingMissionCoins: number;
  disciplinePenaltyReductionRatio: number;
  consistencyWeeklyStreakProtections: number;
  enduranceDailyXpCapBonus: number;
  dailyXpCapEnforced: false;
};

/**
 * Floors non-negative numbers while absorbing IEEE-754 binary noise
 * (e.g., 100 * 1.15 = 114.99999999999999 -> 115), without rounding genuine
 * fractional results (e.g., 445.5 -> 445).
 */
export function safeFloor(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.max(0, Math.floor(value + TIME_CONSTANTS.floatEpsilon));
}

export function isStemSubject(subject?: string | null): boolean {
  return resolveSubjectStatMapping(subject).stem === true;
}

export function getEnemyForDuration(minutes: number): EnemyCatalogEntry {
  const safeMinutes = Number.isFinite(minutes) ? Math.max(0, minutes) : 0;
  for (const enemy of ENEMY_CATALOG) {
    if (enemy.maxMinutesExclusive === null || safeMinutes < enemy.maxMinutesExclusive) {
      return enemy;
    }
  }
  return ENEMY_CATALOG[ENEMY_CATALOG.length - 1];
}

export function isRedGateDuration(minutes: number): boolean {
  return Number.isFinite(minutes) && minutes >= XP_REWARDS.redGateDurationMinutes;
}

export function getStreakGoldTier(streak: number): number {
  const safeStreak = Math.max(0, Math.floor(Number.isFinite(streak) ? streak : 0));
  if (safeStreak <= 0) {
    return 1;
  }
  return Math.min(
    1 + Math.floor(safeStreak / GOLD_REWARDS.streakTierStepDays),
    GOLD_REWARDS.streakTierMax,
  );
}

export function getStreakDayGoldBase(streak: number): number {
  const safeStreak = Math.max(0, Math.floor(Number.isFinite(streak) ? streak : 0));
  if (safeStreak <= 0) {
    return 0;
  }
  return GOLD_REWARDS.streakDayBase * getStreakGoldTier(safeStreak);
}

export function isXpBoostActive(save: SystemSaveV2, nowMs: number): boolean {
  return save.player.xpBoostExpiresAt !== null && nowMs < save.player.xpBoostExpiresAt;
}

// ── Strict Single-Slot Ownership-Checked Getters ─────────────────────────

export function getEquippedShadow(save: SystemSaveV2): ShadowCatalogEntry | null {
  const id = save.inventory.equippedShadowId;
  if (id === null || !save.inventory.arisenShadowIds.includes(id)) {
    return null;
  }
  return SHADOW_CATALOG_BY_ID[id] ?? null;
}

export function getEquippedWeapon(
  save: SystemSaveV2,
): ShopItemEntry<EquipmentId | LegendaryWeaponId, EquipmentCategory> | null {
  const id = save.inventory.equippedWeaponId;
  if (id === null) {
    return null;
  }
  const owned =
    save.inventory.ownedEquipmentIds.includes(id as EquipmentId) ||
    save.inventory.ownedLegendaryIds.includes(id as LegendaryWeaponId);
  if (!owned) {
    return null;
  }
  return SHOP_CATALOG_BY_ID[id] ?? null;
}

export function getEquippedArmor(
  save: SystemSaveV2,
): ShopItemEntry<EquipmentId | LegendaryWeaponId, EquipmentCategory> | null {
  const id = save.inventory.equippedArmorId;
  if (id === null || !save.inventory.ownedEquipmentIds.includes(id)) {
    return null;
  }
  return SHOP_CATALOG_BY_ID[id] ?? null;
}

export function getEquippedArtifact(
  save: SystemSaveV2,
): ShopItemEntry<EquipmentId | LegendaryWeaponId, EquipmentCategory> | null {
  const id = save.inventory.equippedArtifactId;
  if (id === null || !save.inventory.ownedEquipmentIds.includes(id)) {
    return null;
  }
  return SHOP_CATALOG_BY_ID[id] ?? null;
}

// ── Multiplier Resolvers ─────────────────────────────────────────────────

export function getShadowXpMultiplier(
  save: SystemSaveV2,
  context: { isStem: boolean; isGate: boolean; isBoss: boolean },
): number {
  const shadow = getEquippedShadow(save);
  if (!shadow) {
    return 1;
  }

  let multiplier = 1;
  for (const ability of shadow.abilities) {
    if (ability.type === "xp_global_bonus") {
      multiplier *= 1 + ability.value;
    } else if (ability.type === "xp_bonus") {
      multiplier *= 1 + ability.value;
    } else if (ability.type === "xp_stem_bonus" && context.isStem) {
      multiplier *= 1 + ability.value;
    } else if (ability.type === "boss_xp_bonus" && context.isBoss) {
      multiplier *= 1 + ability.value;
    } else if (ability.type === "gate_xp_bonus" && context.isGate && !context.isBoss) {
      multiplier *= 1 + ability.value;
    }
  }
  return multiplier;
}

export function getWeaponXpMultiplier(
  save: SystemSaveV2,
  scopeKind: WeaponScopeKind,
): number {
  const weapon = getEquippedWeapon(save);
  if (!weapon) {
    return 1;
  }

  let multiplier = 1;
  for (const effect of weapon.effects) {
    if (effect.type !== "xp_multiplier") {
      continue;
    }
    if (effect.scope === "all") {
      multiplier *= effect.multiplier;
    } else if (effect.scope === "daily" && scopeKind === "daily") {
      multiplier *= effect.multiplier;
    } else if (effect.scope === "boss" && scopeKind === "boss") {
      multiplier *= effect.multiplier;
    } else if (
      effect.scope === "missions_and_boss" &&
      (scopeKind === "session" ||
        scopeKind === "gate" ||
        scopeKind === "boss" ||
        scopeKind === "daily" ||
        scopeKind === "weekly")
    ) {
      multiplier *= effect.multiplier;
    }
  }
  return multiplier;
}

export function getArtifactXpMultiplier(save: SystemSaveV2, isBoss: boolean): number {
  const artifact = getEquippedArtifact(save);
  if (!artifact || !isBoss) {
    return 1;
  }
  let multiplier = 1;
  for (const effect of artifact.effects) {
    if (effect.type === "xp_multiplier" && effect.scope === "boss") {
      multiplier *= effect.multiplier;
    }
  }
  return multiplier;
}

export function getWeaponCoinMultiplier(save: SystemSaveV2): number {
  const weapon = getEquippedWeapon(save);
  if (!weapon) {
    return 1;
  }
  let multiplier = 1;
  for (const effect of weapon.effects) {
    if (effect.type === "coin_multiplier" && effect.scope === "all") {
      multiplier *= effect.multiplier;
    }
  }
  return multiplier;
}

export function getGlobalCoinMultiplier(save: SystemSaveV2): number {
  let multiplier = 1;
  const shadow = getEquippedShadow(save);
  if (shadow) {
    for (const ability of shadow.abilities) {
      if (ability.type === "coins_global_bonus") {
        multiplier *= 1 + ability.value;
      }
    }
  }
  multiplier *= getWeaponCoinMultiplier(save);
  return multiplier;
}

export function getBossCoinMultiplier(save: SystemSaveV2): number {
  const shadow = getEquippedShadow(save);
  if (!shadow) {
    return 1;
  }
  const hasDouble = shadow.abilities.some((a) => a.type === "boss_coins_double");
  return hasDouble ? 2 : 1;
}

export function getMissionFlatCoinBonuses(save: SystemSaveV2): MissionFlatCoinBonuses {
  const shadow = getEquippedShadow(save);
  const kasakaBonus = shadow
    ? shadow.abilities
        .filter((a) => a.type === "coins_mission_bonus")
        .reduce((sum, a) => sum + a.value, 0)
    : 0;
  const speedReadingBonus =
    save.inventory.skills.speed_reading * SKILL_BALANCE.speed_reading.coinsPerLevel;
  return {
    kasakaBonus,
    speedReadingBonus,
    total: kasakaBonus + speedReadingBonus,
  };
}

// ── Reward Calculators ───────────────────────────────────────────────────

export function calculateSessionXp(
  save: SystemSaveV2,
  input: SessionXpInput,
  nowMs: number,
  tz?: TimeContext,
): SessionXpBreakdown {
  const safeMinutes =
    typeof input.minutes === "number" && Number.isFinite(input.minutes)
      ? Math.max(0, input.minutes)
      : 0;
  const typeRate = SESSION_XP_RATES[input.sessionType];

  if (safeMinutes === 0) {
    return {
      minutes: 0,
      typeRate,
      gateBonus: 1,
      baseSessionXp: 0,
      shadowMultiplier: 1,
      weaponMultiplier: 1,
      artifactMultiplier: 1,
      timedBoostMultiplier: 1,
      combinedMultiplier: 0,
      multipliedXP: 0,
      redGateFlatBonus: 0,
      earlyStudyBonus: 0,
      totalXP: 0,
    };
  }

  const isCompletedGate =
    input.mode === "gate_clear" || input.mode === "red_gate_clear";
  const isRedGate = input.mode === "red_gate_clear";
  const gateBonus = isCompletedGate ? XP_REWARDS.completedGateMultiplier : 1;
  const isStem = input.isStem ?? isStemSubject(input.subject);

  const shadowMultiplier = getShadowXpMultiplier(save, {
    isStem,
    isGate: input.mode === "gate_clear",
    isBoss: isRedGate,
  });
  const weaponScope: WeaponScopeKind = isRedGate
    ? "boss"
    : isCompletedGate
      ? "gate"
      : "session";
  const weaponMultiplier = getWeaponXpMultiplier(save, weaponScope);
  const artifactMultiplier = getArtifactXpMultiplier(save, isRedGate);
  const timedBoostMultiplier = isXpBoostActive(save, nowMs)
    ? CONSUMABLE_BALANCE.xp_boost_1h.multiplier
    : 1;

  const combinedMultiplier =
    typeRate *
    gateBonus *
    shadowMultiplier *
    weaponMultiplier *
    artifactMultiplier *
    timedBoostMultiplier;

  const baseSessionXp = safeFloor(safeMinutes * typeRate * gateBonus);
  const multipliedXP = safeFloor(safeMinutes * combinedMultiplier);
  const redGateFlatBonus = isRedGate ? XP_REWARDS.redGateFlatBonus : 0;
  const earlyStudyBonus =
    getEquippedArtifact(save)?.id === "system_watch" &&
    isBeforeLocalHour(nowMs, EQUIPMENT_BALANCE.system_watch.earlyStudyBeforeHour, tz)
      ? EQUIPMENT_BALANCE.system_watch.earlyStudyBonusXP
      : 0;

  return {
    minutes: safeMinutes,
    typeRate,
    gateBonus,
    baseSessionXp,
    shadowMultiplier,
    weaponMultiplier,
    artifactMultiplier,
    timedBoostMultiplier,
    combinedMultiplier,
    multipliedXP,
    redGateFlatBonus,
    earlyStudyBonus,
    totalXP: multipliedXP + redGateFlatBonus + earlyStudyBonus,
  };
}

export function calculateGateGold(
  save: SystemSaveV2,
  minutes: number,
  isRedGate: boolean,
): GateGoldBreakdown {
  const safeMinutes =
    typeof minutes === "number" && Number.isFinite(minutes)
      ? Math.max(0, Math.floor(minutes))
      : 0;
  const globalCoinMultiplier = getGlobalCoinMultiplier(save);
  const bossCoinMultiplier = isRedGate ? getBossCoinMultiplier(save) : 1;

  const gateGold = safeFloor(
    safeMinutes * GOLD_REWARDS.gatePerMinute * globalCoinMultiplier,
  );
  const redGateBonusGold = isRedGate
    ? safeFloor(GOLD_REWARDS.redGate * globalCoinMultiplier * bossCoinMultiplier)
    : 0;

  return {
    minutes: safeMinutes,
    globalCoinMultiplier,
    bossCoinMultiplier,
    gateGold,
    redGateBonusGold,
    totalGold: gateGold + redGateBonusGold,
  };
}

export function calculateDailyQuestSetRewards(
  save: SystemSaveV2,
): DailyQuestSetRewardBreakdown {
  const baseXP = XP_REWARDS.dailyQuestSetBonus;
  const focusSkillMultiplier =
    1 + save.inventory.skills.focus * SKILL_BALANCE.focus.dailyXpPerLevelRatio;
  const weaponMultiplier = getWeaponXpMultiplier(save, "daily");
  const shadowMultiplier = getShadowXpMultiplier(save, {
    isStem: false,
    isGate: false,
    isBoss: false,
  });

  const multipliedXP = safeFloor(
    baseXP * focusSkillMultiplier * weaponMultiplier * shadowMultiplier,
  );
  const monarchRobeBonusXP =
    getEquippedArmor(save)?.id === "monarch_robe"
      ? EQUIPMENT_BALANCE.monarch_robe.fullClearanceBonusXP
      : 0;

  const equippedShadow = getEquippedShadow(save);
  const fullClearanceMultiplier =
    equippedShadow?.abilities.find((a) => a.type === "full_clearance_multiplier")
      ?.value ?? 1;

  const baseGold = GOLD_REWARDS.dailyQuestSet;
  const coinMultiplier =
    fullClearanceMultiplier > 1
      ? getWeaponCoinMultiplier(save)
      : getGlobalCoinMultiplier(save);
  const totalGold =
    fullClearanceMultiplier > 1
      ? safeFloor(baseGold * fullClearanceMultiplier * coinMultiplier)
      : safeFloor(baseGold * coinMultiplier);

  const baseSkillPoints = SKILL_POINTS.daily;
  const skillPoints = Math.round(baseSkillPoints * fullClearanceMultiplier);

  return {
    baseXP,
    focusSkillMultiplier,
    weaponMultiplier,
    shadowMultiplier,
    multipliedXP,
    monarchRobeBonusXP,
    totalXP: multipliedXP + monarchRobeBonusXP,
    baseGold,
    fullClearanceMultiplier,
    coinMultiplier,
    totalGold,
    baseSkillPoints,
    skillPoints,
  };
}

export function calculateQuestRewards(
  save: SystemSaveV2,
  options?: {
    baseGold?: number;
    baseXP?: number;
    isStem?: boolean;
    kind?: "daily" | "weekly";
  },
): QuestRewardBreakdown {
  const kind = options?.kind ?? "daily";
  const baseGold = Math.max(
    0,
    Math.floor(options?.baseGold ?? (kind === "daily" ? GOLD_REWARDS.quest : 0)),
  );
  const baseXP = Math.max(0, Math.floor(options?.baseXP ?? 0));
  const isStem = options?.isStem ?? false;

  const skillMultiplier =
    kind === "daily"
      ? 1 + save.inventory.skills.focus * SKILL_BALANCE.focus.dailyXpPerLevelRatio
      : 1 + save.inventory.skills.memory * SKILL_BALANCE.memory.weeklyXpPerLevelRatio;
  const weaponMultiplier = getWeaponXpMultiplier(save, kind);
  const shadowMultiplier = getShadowXpMultiplier(save, {
    isStem,
    isGate: false,
    isBoss: false,
  });

  const totalXP =
    baseXP > 0
      ? safeFloor(baseXP * skillMultiplier * weaponMultiplier * shadowMultiplier)
      : 0;

  const globalCoinMultiplier = getGlobalCoinMultiplier(save);
  const multipliedGold = safeFloor(baseGold * globalCoinMultiplier);
  const flatCoinBonuses = getMissionFlatCoinBonuses(save);

  return {
    kind,
    baseXP,
    skillMultiplier,
    weaponMultiplier,
    shadowMultiplier,
    totalXP,
    baseGold,
    globalCoinMultiplier,
    multipliedGold,
    kasakaBonusCoins: flatCoinBonuses.kasakaBonus,
    speedReadingBonusCoins: flatCoinBonuses.speedReadingBonus,
    totalGold: multipliedGold + flatCoinBonuses.total,
  };
}

export function calculateHabitRewards(save: SystemSaveV2): HabitRewardBreakdown {
  const baseXP = XP_REWARDS.habit;
  const weaponMultiplier = getWeaponXpMultiplier(save, "habit");
  const shadowMultiplier = getShadowXpMultiplier(save, {
    isStem: false,
    isGate: false,
    isBoss: false,
  });
  const totalXP = safeFloor(baseXP * weaponMultiplier * shadowMultiplier);

  const baseGold = GOLD_REWARDS.habit;
  const globalCoinMultiplier = getGlobalCoinMultiplier(save);
  const totalGold = safeFloor(baseGold * globalCoinMultiplier);

  return {
    baseXP,
    weaponMultiplier,
    shadowMultiplier,
    totalXP,
    baseGold,
    globalCoinMultiplier,
    totalGold,
  };
}

// ── Penalty Skip & Cost Calculators ──────────────────────────────────────

/**
 * Unified weekly penalty skip check: at most `maxWeeklySkipsCombined` (1) skip
 * per local calendar week across shadow_armor, tank, and bellion combined.
 */
export function getAvailableWeeklyPenaltySkip(
  save: SystemSaveV2,
  nowMs: number,
  tz?: TimeContext,
): PenaltySkipSource | null {
  const weekKey = getLocalDateParts(nowMs, tz).weekKey;
  const tankUsedThisWeek =
    save.progress.tankPenaltySkipUsedAt !== null &&
    getLocalDateParts(save.progress.tankPenaltySkipUsedAt, tz).weekKey === weekKey;
  const armorUsedThisWeek =
    save.progress.shadowArmorSkipUsedAt !== null &&
    getLocalDateParts(save.progress.shadowArmorSkipUsedAt, tz).weekKey === weekKey;

  const usedCount = (tankUsedThisWeek ? 1 : 0) + (armorUsedThisWeek ? 1 : 0);
  if (usedCount >= PENALTY_BALANCE.maxWeeklySkipsCombined) {
    return null;
  }

  const equippedShadow = getEquippedShadow(save);
  if (equippedShadow) {
    if (
      equippedShadow.id === "tank" &&
      equippedShadow.abilities.some((a) => a.type === "penalty_skip_weekly")
    ) {
      return "tank";
    }
    if (
      equippedShadow.id === "bellion" &&
      equippedShadow.abilities.some((a) => a.type === "penalty_immunity_weekly")
    ) {
      return "bellion";
    }
  }

  if (getEquippedArmor(save)?.id === "shadow_armor") {
    return "shadow_armor";
  }

  return null;
}

export function calculatePenaltyIgnoreCost(
  save: SystemSaveV2,
  nowMs: number,
  tz?: TimeContext,
): PenaltyIgnoreCostBreakdown {
  const baseCost = PENALTY_BALANCE.ignoreGoldCost;
  const skipSource = getAvailableWeeklyPenaltySkip(save, nowMs, tz);
  if (skipSource !== null) {
    return {
      baseCost,
      willSkip: true,
      skipSource,
      hunterCoatMultiplier: 1,
      shadowReductionMultiplier: 1,
      disciplineMultiplier: 1,
      finalCost: 0,
    };
  }

  const hunterCoatMultiplier =
    getEquippedArmor(save)?.id === "hunter_coat"
      ? 1 - EQUIPMENT_BALANCE.hunter_coat.penaltyGoldReductionRatio
      : 1;

  const shadow = getEquippedShadow(save);
  let shadowReductionMultiplier = 1;
  if (shadow) {
    for (const ability of shadow.abilities) {
      if (ability.type === "penalty_reduction") {
        shadowReductionMultiplier *= 1 - ability.value;
      }
    }
  }

  const disciplineMultiplier =
    1 -
    save.inventory.skills.discipline *
      SKILL_BALANCE.discipline.penaltyReductionPerLevelRatio;

  const finalCost = Math.max(
    0,
    Math.round(
      baseCost *
        hunterCoatMultiplier *
        shadowReductionMultiplier *
        disciplineMultiplier,
    ),
  );

  return {
    baseCost,
    willSkip: false,
    skipSource: null,
    hunterCoatMultiplier,
    shadowReductionMultiplier,
    disciplineMultiplier,
    finalCost,
  };
}

export function getSkillEffectsSummary(save: SystemSaveV2): SkillEffectsSummary {
  const { skills } = save.inventory;
  return {
    focusDailyXpBonusRatio: skills.focus * SKILL_BALANCE.focus.dailyXpPerLevelRatio,
    memoryWeeklyXpBonusRatio:
      skills.memory * SKILL_BALANCE.memory.weeklyXpPerLevelRatio,
    speedReadingMissionCoins:
      skills.speed_reading * SKILL_BALANCE.speed_reading.coinsPerLevel,
    disciplinePenaltyReductionRatio:
      skills.discipline * SKILL_BALANCE.discipline.penaltyReductionPerLevelRatio,
    consistencyWeeklyStreakProtections: Math.floor(
      skills.consistency / SKILL_BALANCE.consistency.levelsPerStreakProtection,
    ),
    enduranceDailyXpCapBonus:
      skills.endurance * SKILL_BALANCE.endurance.dailyXpCapPerLevel,
    dailyXpCapEnforced: false,
  };
}
