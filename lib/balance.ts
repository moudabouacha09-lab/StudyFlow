/**
 * Single source of truth for all balance numbers in THE SYSTEM (StudyFlow v2).
 * Includes v2 rules numbers from THE-SYSTEM-PROMPTS.md and exact v1 numbers
 * extracted from lib/hunter-system.ts.
 */

// ── Level Curve & Ranks ──────────────────────────────────────────────────

export type SystemRank =
  | "E"
  | "D"
  | "C"
  | "B"
  | "A"
  | "S"
  | "SS"
  | "SSS"
  | "SHADOW MONARCH";

export const LEVEL_CURVE = {
  baseXp: 100,
  stepXp: 50,
} as const;

export type RankThreshold = {
  rank: SystemRank;
  minLevel: number;
  maxLevel: number | null;
};

export const RANK_THRESHOLDS: readonly RankThreshold[] = [
  { rank: "E", minLevel: 1, maxLevel: 9 },
  { rank: "D", minLevel: 10, maxLevel: 19 },
  { rank: "C", minLevel: 20, maxLevel: 29 },
  { rank: "B", minLevel: 30, maxLevel: 44 },
  { rank: "A", minLevel: 45, maxLevel: 59 },
  { rank: "S", minLevel: 60, maxLevel: 79 },
  { rank: "SS", minLevel: 80, maxLevel: 99 },
  { rank: "SSS", minLevel: 100, maxLevel: 119 },
  { rank: "SHADOW MONARCH", minLevel: 120, maxLevel: null },
] as const;

/**
 * XP required to advance from `level` to `level + 1`:
 * 100 + 50 * (level - 1)
 */
export function xpToNextLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  return LEVEL_CURVE.baseXp + LEVEL_CURVE.stepXp * (safeLevel - 1);
}

/**
 * Cumulative total XP required to reach `level`:
 * sum_{i=1}^{level-1} (100 + 50 * (i - 1)) = 25 * (level - 1) * (level + 2)
 */
export function totalXpForLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  return 25 * (safeLevel - 1) * (safeLevel + 2);
}

export function computeRankFromLevel(level: number): SystemRank {
  const safeLevel = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  for (let i = RANK_THRESHOLDS.length - 1; i >= 0; i -= 1) {
    if (safeLevel >= RANK_THRESHOLDS[i].minLevel) {
      return RANK_THRESHOLDS[i].rank;
    }
  }
  return "E";
}

export type LevelState = {
  level: number;
  rank: SystemRank;
  totalXP: number;
  xpForCurrentLevel: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
};

/**
 * Deterministically computes level and rank from totalXP without floating-point
 * boundary drift.
 */
export function computeLevelState(totalXP: number): LevelState {
  const safeXP =
    typeof totalXP === "number" && Number.isFinite(totalXP)
      ? Math.max(0, Math.floor(totalXP))
      : 0;

  const k = Math.max(0, Math.floor((-3 + Math.sqrt(9 + (4 * safeXP) / 25)) / 2));
  let level = k + 1;

  while (totalXpForLevel(level + 1) <= safeXP) {
    level += 1;
  }
  while (level > 1 && totalXpForLevel(level) > safeXP) {
    level -= 1;
  }

  const xpForCurrentLevel = totalXpForLevel(level);
  const xpForNextLevel = xpToNextLevel(level);
  const xpIntoLevel = safeXP - xpForCurrentLevel;

  return {
    level,
    rank: computeRankFromLevel(level),
    totalXP: safeXP,
    xpForCurrentLevel,
    xpIntoLevel,
    xpForNextLevel,
  };
}

// ── V2 Progression, Economy, Penalty & Gate Balance ──────────────────────

export const LEVEL_UP_REWARDS = {
  freeStatPoints: 3,
  gold: 50,
  statXpPerAutoPoint: 100,
} as const;

export const SESSION_XP_RATES = {
  cours: 1.0,
  td: 1.0,
  tp: 1.0,
  revision: 1.2,
} as const;

export const XP_REWARDS = {
  completedGateMultiplier: 1.5,
  dailyQuestSetBonus: 50,
  weeklyGoal: 100,
  habit: 10,
  redGateFlatBonus: 400,
  redGateDurationMinutes: 180,
} as const;

export const GOLD_REWARDS = {
  quest: 15,
  dailyQuestSet: 15,
  weeklyGoal: 50,
  habit: 5,
  gatePerMinute: 1,
  redGate: 150,
  levelUp: 50,
  streakDayBase: 10,
  streakTierStepDays: 7,
  streakTierMax: 5,
} as const;

export const GATE_TIMER_BALANCE = {
  coldOpenMs: 600,
  slashIntervalMs: 10_000,
  finisherMs: 1_200,
  idleDimAfterMs: 120_000,
  strictModeMaxAwayMs: 60_000,
  redGateBreakDurationMs: 5 * 60_000,
  phaseHpPercents: [75, 50, 25] as const,
  defaultDailyStudyTargetMinutes: 60,
  weakestModuleReviewMinutes: 15,
  habitHeatmapWeeks: 12,
} as const;

export const PENALTY_BALANCE = {
  questDurationMinutes: 30,
  ignoreGoldCost: 100,
  ironCostMultiplier: 0.5,
  tankSkipsPerWeek: 1,
  maxWeeklySkipsCombined: 1,
} as const;

export const SKILL_POINTS = {
  daily: 4,
  weekly: 8,
  upgradeCostStep: 1,
} as const;

export const TIME_CONSTANTS = {
  msPerMinute: 60_000,
  msPerHour: 3_600_000,
  msPerDay: 86_400_000,
  floatEpsilon: 1e-9,
} as const;

export const STAT_XP_BALANCE = {
  primarySplitPercent: 70,
  secondarySplitPercent: 30,
  unmappedPrimarySplitPercent: 100,
  habitStatXp: 10,
} as const;

export const BOSS_RAID_BALANCE = {
  clearGoldReward: 300,
  nearExamThresholdDays: 7,
} as const;

export const STEM_SUBJECT_KEYWORDS = ["math", "maths", "physics", "science"] as const;

type BalanceStatKey = "INT" | "WIS" | "VIT" | "AGI" | "PER";

export type SubjectStatRule = {
  id: string;
  label: string;
  keywords: readonly string[];
  primary: BalanceStatKey;
  secondary?: BalanceStatKey;
  stem: boolean;
};

/**
 * Default subject-to-stat mapping from SPEC-v2 §3.1.
 * Ordering matters: "programming" is evaluated before "ai_algorithms".
 */
export const SUBJECT_STAT_TABLE: readonly SubjectStatRule[] = [
  {
    id: "analysis_1",
    label: "Analysis 1",
    keywords: ["analysis"],
    primary: "INT",
    secondary: "WIS",
    stem: true,
  },
  {
    id: "algebra_1",
    label: "Algebra 1",
    keywords: ["algebra"],
    primary: "INT",
    secondary: "WIS",
    stem: true,
  },
  {
    id: "physics_1",
    label: "Physics 1",
    keywords: ["physics"],
    primary: "INT",
    secondary: "PER",
    stem: true,
  },
  {
    id: "chemistry_1",
    label: "Chemistry 1",
    keywords: ["chemistry"],
    primary: "WIS",
    secondary: "PER",
    stem: true,
  },
  {
    id: "intro_programming",
    label: "Introduction to Programming",
    keywords: ["programming"],
    primary: "AGI",
    secondary: "INT",
    stem: true,
  },
  {
    id: "statistics_probability",
    label: "Statistics and Probability",
    keywords: ["statistic", "probabilit"],
    primary: "PER",
    secondary: "INT",
    stem: true,
  },
  {
    id: "electronics_control_robotics",
    label: "Electronics, control, embedded, robotics",
    keywords: ["electronics", "control", "embedded", "robotics"],
    primary: "INT",
    secondary: "AGI",
    stem: true,
  },
  {
    id: "ai_algorithms",
    label: "AI and algorithms",
    keywords: ["artificial intelligence", "algorithm", "ai"],
    primary: "INT",
    secondary: "PER",
    stem: true,
  },
  {
    id: "languages_humanities",
    label: "Languages, writing, humanities",
    keywords: [
      "language",
      "writing",
      "humanities",
      "history",
      "english",
      "french",
      "arabic",
      "philosophy",
      "islamic",
    ],
    primary: "WIS",
    secondary: "PER",
    stem: false,
  },
  {
    id: "legacy_maths",
    label: "Maths",
    keywords: ["maths", "math"],
    primary: "INT",
    secondary: "WIS",
    stem: true,
  },
  {
    id: "legacy_science",
    label: "Science",
    keywords: ["science"],
    primary: "WIS",
    secondary: "PER",
    stem: true,
  },
] as const;

export const UNMAPPED_SUBJECT_STAT_DEFAULT = {
  primary: "INT" as BalanceStatKey,
  secondary: undefined as BalanceStatKey | undefined,
  stem: null as boolean | null,
} as const;

export const HABIT_STAT_DEFAULTS = {
  sport: "VIT",
  sleep: "VIT",
  reading: "WIS",
  planning: "PER",
  reflection: "PER",
  typing: "AGI",
  coding_drills: "AGI",
} as const satisfies Record<string, BalanceStatKey>;

export function skillUpgradeCost(currentLevel: number): number {
  const safeLevel = Math.max(0, Math.floor(Number.isFinite(currentLevel) ? currentLevel : 0));
  return (safeLevel + 1) * SKILL_POINTS.upgradeCostStep;
}

export const GATE_ENEMY_THRESHOLDS_MINUTES = {
  blue_wolf_maxExclusive: 30,
  goblin_knight_maxExclusive: 60,
  stone_golem_maxExclusive: 120,
  red_drake_maxExclusive: 180,
  red_gate_boss_min: 180,
} as const;

// ── V1 Equipment Balance (exact values from lib/hunter-system.ts) ────────

export const EQUIPMENT_BALANCE = {
  wooden_sword: {
    cost: 300,
    legacyUnlockedAtXP: 500,
    xpMultiplier: 1.05,
  },
  iron_blade: {
    cost: 1000,
    legacyUnlockedAtXP: 2000,
    xpMultiplier: 1.1,
  },
  shadow_dagger: {
    cost: 1500,
    legacyUnlockedAtXP: 5000,
    xpMultiplier: 1.15,
  },
  ruler_sword: {
    cost: 2500,
    legacyUnlockedAtXP: 10000,
    xpMultiplier: 1.25,
  },
  shadow_monarch_blade: {
    cost: 3500,
    legacyUnlockedAtXP: 14000,
    xpMultiplier: 1.4,
  },
  hunter_coat: {
    cost: 800,
    legacyUnlockedAtXP: 1000,
    penaltyXpReductionRatio: 0.2,
    penaltyGoldReductionRatio: 0.2,
  },
  shadow_armor: {
    cost: 2000,
    legacyUnlockedAtXP: 6000,
    penaltySkipsPerWeek: 1,
  },
  monarch_robe: {
    cost: 3000,
    legacyUnlockedAtXP: 12000,
    fullClearanceBonusXP: 50,
  },
  system_watch: {
    cost: 1000,
    legacyUnlockedAtXP: 1500,
    earlyStudyBonusXP: 10,
    earlyStudyBeforeHour: 6,
  },
  elixir_of_focus: {
    cost: 500,
    legacyUnlockedAtXP: 8000,
    bossXpMultiplier: 2,
  },
} as const;

// ── V1 Legendary Weapon Balance (exact values from lib/hunter-system.ts) ─

export const LEGENDARY_WEAPON_BALANCE = {
  knight_killer: {
    cost: 500,
    multiplier: 1.1,
  },
  demon_king_longsword: {
    cost: 1200,
    multiplier: 1.2,
  },
  kamish_wrath: {
    cost: 2000,
    multiplier: 1.25,
  },
  ashborn_sword: {
    cost: 3500,
    multiplier: 1.3,
  },
  shadow_sovereign_blade: {
    cost: 5000,
    multiplier: 1.5,
  },
} as const;

// ── V2 Consumables Balance (from THE-SYSTEM-PROMPTS.md) ──────────────────

export const CONSUMABLE_BALANCE = {
  streak_shield: {
    cost: 200,
    maxHeld: 2,
  },
  xp_boost_1h: {
    cost: 150,
    multiplier: 2,
    durationMs: 3_600_000,
  },
} as const;

// ── V1 Shadow Army Balance (exact values from lib/hunter-system.ts) ──────

export const SHADOW_BALANCE = {
  kasaka: {
    requiredBossKills: 1,
    cost: 200,
    xpStemBonus: 0.25,
    coinsMissionBonus: 20,
  },
  iron: {
    requiredBossKills: 2,
    cost: 350,
    penaltyReduction: 0.5,
    xpBonus: 0.1,
  },
  tank: {
    requiredBossKills: 3,
    cost: 400,
    penaltySkipWeekly: 1,
    penaltyReduction: 0.2,
  },
  igris: {
    requiredBossKills: 4,
    cost: 600,
    xpGlobalBonus: 0.3,
    bossXpBonus: 0.3,
  },
  greed: {
    requiredBossKills: 5,
    cost: 500,
    coinsGlobalBonus: 0.4,
    bossCoinsDouble: 1,
  },
  kaisel: {
    requiredBossKills: 6,
    cost: 1000,
    bossXpBonus: 0.5,
    gateXpBonus: 0.3,
    xpGlobalBonus: 0.1,
  },
  beru: {
    requiredBossKills: 8,
    cost: 1500,
    xpGlobalBonus: 0.4,
    coinsGlobalBonus: 0.4,
    streakBonusXP: 15,
  },
  bellion: {
    requiredBossKills: 10,
    cost: 2500,
    fullClearanceMultiplier: 3.0,
    xpGlobalBonus: 0.3,
    coinsGlobalBonus: 0.3,
    penaltyImmunityWeekly: 1,
  },
} as const;

// ── V1 Skill Tree Balance (exact values from lib/hunter-system.ts) ───────

export const SKILL_BALANCE = {
  focus: {
    maxLevel: 10,
    dailyXpPerLevelRatio: 0.02,
  },
  memory: {
    maxLevel: 10,
    weeklyXpPerLevelRatio: 0.02,
  },
  speed_reading: {
    maxLevel: 10,
    coinsPerLevel: 5,
  },
  discipline: {
    maxLevel: 10,
    penaltyReductionPerLevelRatio: 0.03,
  },
  consistency: {
    maxLevel: 10,
    levelsPerStreakProtection: 5,
  },
  endurance: {
    maxLevel: 10,
    dailyXpCapPerLevel: 50,
  },
} as const;

// ── V1 Legacy Economy Reference (for audit / comparison only) ────────────

export const V1_LEGACY_COIN_REWARDS = {
  dailyMission: 30,
  fullClearance: 90,
  weeklyChallenge: 300,
  bossDefeat: 300,
  gateCleared: 60,
  achievement: 120,
} as const;

export const V1_SKILL_POINTS = {
  daily: 4,
  weekly: 8,
} as const;

export const V1_LEGACY_ECONOMY = {
  baseDailyXpCap: 500,
  achievementXpReward: 50,
  dailyMissionCount: 5,
  sellRefundRatio: 0.8,
} as const;

export const VAULT_BALANCE = {
  trashRetentionDays: 30,
  backupReminderDays: 7,
  hashChunkBytes: 256 * 1024,
  zipChunkBytes: 256 * 1024,
  maxInAppTextPreviewBytes: 512 * 1024,
} as const;

export const ARCHITECT_CONFIG = {
  defaultModelId: "gemini-3.5-flash-lite",
  maxToolSteps: 5,
  maxLocalRequestsPerMinute: 12,
  maxLocalRequestsPerDay: 200,
  backoffBaseMs: 2_000,
  backoffMaxMs: 60_000,
  maxAttachedFileBytes: 4 * 1024 * 1024,
  maxAttachedTextChars: 60_000,
  maxAuditEntries: 500,
  maxChatMessages: 60,
} as const;

export const NOTIFICATION_BALANCE = {
  horizonHours: 48,
  defaultDailyReminderHour: 19,
  defaultDailyReminderMinute: 0,
  defaultPenaltyReminderHour: 10,
  defaultExamReminderHour: 9,
  examReminderDaysBefore: [7, 3, 1] as const,
  defaultQuietStartHour: 23,
  defaultQuietEndHour: 7,
} as const;

export const GATEKEEPER_BALANCE = {
  diminishingPassMinutes: [10, 5, 3] as const,
  cooldownMinutesByGrantIndex: [15, 30, 60] as const,
  maxPassesPerPackagePerDay: 3,
  maxPassMinutesPerPackagePerDay: 18,
  maxTotalPassesPerDay: 6,
  maxTotalPassMinutesPerDay: 36,
  defaultBlocklistDailyLimitMinutes: 15,
  defaultCostMode: "gold" as const,
  passGoldCostByGrantIndex: [40, 80, 150] as const,
  passXpCostByGrantIndex: [60, 120, 200] as const,
  passMicroQuestMinutes: 15,
  passMicroQuestLookbackMs: 45 * 60_000,
  emergencyOverrideWaitMs: 60_000,
  emergencyOverrideUnlockMinutes: 5,
  emergencyOverridePhrase: "I CHOOSE TO BREAK FOCUS",
  enforcementDebounceMs: 1_500,
  usageCacheTtlMs: 30_000,
  maxRecentDays: 14,
  maxManualLockMinutes: 1440,
} as const;
