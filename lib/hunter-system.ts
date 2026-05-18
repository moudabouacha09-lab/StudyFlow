import type { PlanningTask } from "@/lib/planning";

export type HunterRank = "E" | "D" | "C" | "B" | "A" | "S" | "SS" | "SSS";
export type HunterMissionKind = "daily" | "weekly";
export type HunterMissionSource = "auto" | "planning" | "custom";
export type HunterMissionEvent =
  | "maths"
  | "physics"
  | "science"
  | "humanities"
  | "languages"
  | "hours"
  | "early"
  | "weekly_bac"
  | "weekly_streak"
  | "weekly_subjects"
  | "weekly_memo"
  | "weekly_logic"
  | "weekly_bac_conqueror"
  | "weekly_persistence";

export type HunterEquipmentType = "weapon" | "armor" | "artifact";
export type HunterEquipmentId =
  | "wooden_sword"
  | "iron_blade"
  | "shadow_dagger"
  | "ruler_sword"
  | "shadow_monarch_blade"
  | "hunter_coat"
  | "shadow_armor"
  | "monarch_robe"
  | "system_watch"
  | "elixir_of_focus";

export type HunterAchievementId =
  | "first_spark"
  | "unstoppable_week"
  | "diamond_streak"
  | "hunter_b_rank"
  | "bac_king_ss"
  | "genius_50_daily"
  | "warrior_10_bac"
  | "dawn_child"
  | "impossible_three_clearance"
  | "bac_ready";

export type HunterMission = {
  id: string;
  kind: HunterMissionKind;
  title: string;
  subject: string;
  xp: number;
  coins: number;
  completedAt: string | null;
  xpAwarded: boolean;
  editable: boolean;
  icon: string;
  accentColor: string;
  event: HunterMissionEvent;
  source: HunterMissionSource;
  sourceTaskId?: string | null;
  userEdited?: boolean;
};

export type HunterWeeklyMission = HunterMission & {
  progress: number;
  target: number;
};

export type HunterBossBattle = {
  id: string;
  weekKey: string;
  cycleIndex: number;
  name: string;
  subject: string;
  rewardXP: number;
  durationSeconds: number;
  availableFrom: string;
  availableUntil: string;
  startedAt: string | null;
  endsAt: string | null;
  defeated: boolean;
  defeatedAt: string | null;
  timeTakenSeconds: number | null;
  missedPenaltyApplied: boolean;
};

export type HunterBossTrophy = {
  id: string;
  bossName: string;
  subject: string;
  defeatedAt: string;
  timeTakenSeconds: number;
  weekKey: string;
};

export type HunterPenaltyRecord = {
  id: string;
  date: string;
  xpDeducted: number;
  reason: "daily" | "boss";
  rankBefore: HunterRank;
  rankAfter: HunterRank;
  skippedByArmor: boolean;
};

export type HunterStats = {
  totalMissions: number;
  totalBossesDefeated: number;
  bestStreak: number;
  totalPenalties: number;
  earlyMorningCount: number;
  dailyMissionsCompleted: number;
  weeklyMissionsCompleted: number;
  bacTopicsCompleted: number;
  fullClearanceStreak: number;
  lastFullClearanceDate: string | null;
  allSubjectProgressReady: boolean;
};

export type HunterProfile = {
  rank: HunterRank;
  totalXP: number;
  coins: number;
  currentLevelXP: number;
  streak: number;
  lastStudyDate: string | null;
  dailyXPEarned: number;
  dailyXPResetDate: string | null;
  penalties: number;
  weeklyBossDefeated: boolean;
  bossWeekResetDate: string | null;
  unlockedEquipment: HunterEquipmentId[];
  equippedWeapon: HunterEquipmentId | null;
  equippedArmor: HunterEquipmentId | null;
  equippedArtifact: HunterEquipmentId | null;
  bossTrophies: HunterBossTrophy[];
  dailyMissions: HunterMission[];
  weeklyMissions: HunterWeeklyMission[];
  achievements: HunterAchievementId[];
  suppressedAchievements: HunterAchievementId[];
  stats: HunterStats;
  missionsLastReset: string | null;
  weeklyLastReset: string | null;
  bossBattle: HunterBossBattle;
  claimedBonuses: string[];
  claimedAchievementRewards: HunterAchievementId[];
  penaltyHistory: HunterPenaltyRecord[];
  shadowArmorSkipWeek: string | null;
  tankSkipWeek: string | null;
  shadowArmy: ShadowSoldier[];
  skills: HunterSkill[];
  skillPoints: number;
  legendaryWeapons: LegendaryWeaponId[];
  equippedLegendary: LegendaryWeaponId | null;
  extraGates: ExtraGate[];
  dailyGateRollDate: string | null;
  lastPenaltyShownDate: string | null;
};

export type RankDefinition = {
  rank: HunterRank;
  title: string;
  minimumXP: number;
  nextRankXP: number | null;
  borderColor: string;
  glowColor: string;
  badgeTextColor: string;
};

export type RankState = {
  rank: HunterRank;
  title: string;
  currentLevelXP: number;
  nextLevelXP: number | null;
  progressPercent: number;
  totalXPForRankStart: number;
  totalXPForNextRank: number | null;
  definition: RankDefinition;
};

export type EquipmentDefinition = {
  id: HunterEquipmentId;
  name: string;
  type: HunterEquipmentType;
  unlockedAt: number;
  cost: number;
  bonus: string;
  multiplier?: number;
  description: string;
};

export type AchievementDefinition = {
  id: HunterAchievementId;
  icon: string;
  title: string;
  description: string;
};

export const HUNTER_PROFILE_STORAGE_KEY = "hunterProfile";
export const BASE_DAILY_XP_CAP = 500;
export const ACHIEVEMENT_XP_REWARD = 50;
export const DAILY_MISSION_COUNT = 5;

const DAY_IN_MS = 86400000;

export const HUNTER_COLORS = {
  background: "#080d1f",
  card: "#0d1433",
  border: "#1e2d6e",
  primaryText: "#c8d4ff",
  secondaryText: "#6b7db3",
  accent: "#4a6cf7",
  glow: "#6c63ff",
  danger: "#ff3b30",
  success: "#30d158",
} as const;

export const MAIN_SUBJECTS = ["Maths", "Physics", "Science"] as const;

export function isMainSubject(subject: string): boolean {
  return MAIN_SUBJECTS.some((s) => subject.toLowerCase().includes(s.toLowerCase()));
}

export function validateDailyMissions(
  missions: HunterMission[],
): { valid: boolean; error: string | null } {
  if (missions.length < DAILY_MISSION_COUNT) {
    return { valid: false, error: "يجب أن يكون لديك 5 مهام على الأقل | At least 5 tasks required" };
  }
  return { valid: true, error: null };
}

export function canDeleteMission(
  missions: HunterMission[],
  missionId: string,
): { allowed: boolean; error: string | null } {
  const afterDeletion = missions.filter((m) => m.id !== missionId);
  const result = validateDailyMissions(afterDeletion);
  return { allowed: result.valid, error: result.error };
}

export const RANK_XP_REQUIREMENTS = {
  E: 0,
  D: 1000,
  C: 3500,
  B: 7000,
  A: 15000,
  S: 25000,
  SS: 40000,
  SSS: 60000,
};

export const HUNTER_RANKS: RankDefinition[] = [
  {
    rank: "E",
    title: "المبتدئ",
    minimumXP: RANK_XP_REQUIREMENTS.E,
    nextRankXP: RANK_XP_REQUIREMENTS.D,
    borderColor: "#4a5568",
    glowColor: "rgba(74, 85, 104, 0.62)",
    badgeTextColor: "#f7fafc",
  },
  {
    rank: "D",
    title: "المجتهد",
    minimumXP: RANK_XP_REQUIREMENTS.D,
    nextRankXP: RANK_XP_REQUIREMENTS.C,
    borderColor: "#38a169",
    glowColor: "rgba(56, 161, 105, 0.62)",
    badgeTextColor: "#f0fff4",
  },
  {
    rank: "C",
    title: "الصاعد",
    minimumXP: RANK_XP_REQUIREMENTS.C,
    nextRankXP: RANK_XP_REQUIREMENTS.B,
    borderColor: "#3182ce",
    glowColor: "rgba(49, 130, 206, 0.64)",
    badgeTextColor: "#ebf8ff",
  },
  {
    rank: "B",
    title: "الصياد",
    minimumXP: RANK_XP_REQUIREMENTS.B,
    nextRankXP: RANK_XP_REQUIREMENTS.A,
    borderColor: "#805ad5",
    glowColor: "rgba(128, 90, 213, 0.68)",
    badgeTextColor: "#faf5ff",
  },
  {
    rank: "A",
    title: "النخبة",
    minimumXP: RANK_XP_REQUIREMENTS.A,
    nextRankXP: RANK_XP_REQUIREMENTS.S,
    borderColor: "#d69e2e",
    glowColor: "rgba(214, 158, 46, 0.7)",
    badgeTextColor: "#fffaf0",
  },
  {
    rank: "S",
    title: "ظل النخبة",
    minimumXP: RANK_XP_REQUIREMENTS.S,
    nextRankXP: RANK_XP_REQUIREMENTS.SS,
    borderColor: "#ff4500",
    glowColor: "rgba(255, 69, 0, 0.72)",
    badgeTextColor: "#fff5f5",
  },
  {
    rank: "SS",
    title: "ملك الباك",
    minimumXP: RANK_XP_REQUIREMENTS.SS,
    nextRankXP: RANK_XP_REQUIREMENTS.SSS,
    borderColor: "#ff6b35",
    glowColor: "rgba(255, 107, 53, 0.75)",
    badgeTextColor: "#fff7ed",
  },
  {
    rank: "SSS",
    title: "بطل الباكالوريا 👑",
    minimumXP: RANK_XP_REQUIREMENTS.SSS,
    nextRankXP: null,
    borderColor: "#ffffff",
    glowColor: "rgba(255, 255, 255, 0.82)",
    badgeTextColor: "#ffffff",
  },
];

export const HUNTER_EQUIPMENT: EquipmentDefinition[] = [
  {
    id: "wooden_sword",
    name: "🗡️ السيف الخشبي",
    type: "weapon",
    unlockedAt: 500,
    cost: 300,
    bonus: "+5% XP on all missions",
    multiplier: 1.05,
    description: "سلاح المبتدئ — بداية كل أسطورة",
  },
  {
    id: "iron_blade",
    name: "⚔️ نصل الحديد",
    type: "weapon",
    unlockedAt: 2000,
    cost: 1000,
    bonus: "+10% XP on all missions",
    multiplier: 1.1,
    description: "سلاح الصياد المتمرس",
  },
  {
    id: "shadow_dagger",
    name: "🌑 خنجر الظل",
    type: "weapon",
    unlockedAt: 5000,
    cost: 1500,
    bonus: "+15% XP on missions + boss fights",
    multiplier: 1.15,
    description: "سلاح من عالم الظلام",
  },
  {
    id: "ruler_sword",
    name: "👑 سيف الحاكم",
    type: "weapon",
    unlockedAt: 10000,
    cost: 2500,
    bonus: "+25% XP on everything",
    multiplier: 1.25,
    description: "سلاح يستحقه فقط من وصل للقمة",
  },
  {
    id: "shadow_monarch_blade",
    name: "🗡️ سيف ملك الظلال",
    type: "weapon",
    unlockedAt: 14000,
    cost: 3500,
    bonus: "+40% XP on everything",
    multiplier: 1.4,
    description: "لا يملكه إلا Shadow Monarch واحد",
  },
  {
    id: "hunter_coat",
    name: "🧥 معطف الصياد",
    type: "armor",
    unlockedAt: 1000,
    cost: 800,
    bonus: "Penalty XP reduced by 20%",
    description: "يقلل من ألم العقوبة",
  },
  {
    id: "shadow_armor",
    name: "🛡️ درع الظل",
    type: "armor",
    unlockedAt: 6000,
    cost: 2000,
    bonus: "One free penalty skip per week",
    description: "يحميك من عقوبة واحدة أسبوعياً",
  },
  {
    id: "monarch_robe",
    name: "👘 رداء الملك",
    type: "armor",
    unlockedAt: 12000,
    cost: 3000,
    bonus: "+50 XP bonus on full clearance days",
    description: "رداء لا يُرى إلا على الملوك",
  },
  {
    id: "system_watch",
    name: "⌚ ساعة النظام",
    type: "artifact",
    unlockedAt: 1500,
    cost: 1000,
    bonus: "+10 XP for every study session before 6 AM",
    description: "يكافئ أبناء الفجر",
  },
  {
    id: "elixir_of_focus",
    name: "🧪 إكسير التركيز",
    type: "artifact",
    unlockedAt: 8000,
    cost: 500,
    bonus: "Double XP on boss fights",
    description: "يضاعف قوتك في المعارك الكبرى",
  },
];

// ── V5 Coin Reward Constants ──────────────────────────────────────────────
export const COIN_REWARDS = {
  dailyMission: 30,       // 20 × 1.5
  fullClearance: 90,      // 60 × 1.5
  weeklyChallenge: 300,   // 200 × 1.5
  bossDefeat: 300,        // 200 × 1.5
  gateCleared: 60,        // 40 × 1.5
  achievement: 120,       // 80 × 1.5
} as const;

// ── V5 Shadow Army Definitions ───────────────────────────────────────────
export type ShadowSoldierId =
  | "kasaka"
  | "iron"
  | "tank"
  | "igris"
  | "greed"
  | "kaisel"
  | "beru"
  | "bellion";

export type ShadowAbilityType =
  | "xp_stem_bonus"
  | "coins_mission_bonus"
  | "penalty_reduction"
  | "xp_bonus"
  | "penalty_skip_weekly"
  | "xp_global_bonus"
  | "boss_xp_bonus"
  | "coins_global_bonus"
  | "boss_coins_double"
  | "gate_xp_bonus"
  | "streak_bonus"
  | "full_clearance_multiplier"
  | "penalty_immunity_weekly";

export type ShadowAbility = {
  type: ShadowAbilityType;
  value: number;
};

export type ShadowRarity = "rare" | "epic" | "legendary" | "mythic";

export type ShadowSoldier = {
  id: ShadowSoldierId;
  name: string;
  title: string;
  icon: string;
  requiredBossKills: number;
  requiredCoins: number;
  passive: string;
  rarity: ShadowRarity;
  auraColor: string;
  abilities: ShadowAbility[];
  lore: string;
  arisen: boolean;
  arisenAt: string | null;
};

export const SHADOW_ARMY_DEFINITIONS: Omit<ShadowSoldier, "arisen" | "arisenAt">[] = [
  {
    id: "kasaka", name: "كاساكا", title: "Kasaka", icon: "🐛",
    requiredBossKills: 1, requiredCoins: 200, rarity: "rare", auraColor: "#00ff88",
    abilities: [
      { type: "xp_stem_bonus", value: 0.25 },
      { type: "coins_mission_bonus", value: 20 },
    ],
    passive: "+25% XP on Maths/Physics/Science + 20 bonus coins/mission",
    lore: "أول ظل يُستدعى — ولاؤه لا حدود له",
  },
  {
    id: "iron", name: "أيرون", title: "Iron", icon: "🐺",
    requiredBossKills: 2, requiredCoins: 350, rarity: "rare", auraColor: "#8888ff",
    abilities: [
      { type: "penalty_reduction", value: 0.50 },
      { type: "xp_bonus", value: 0.10 },
    ],
    passive: "-50% penalty XP loss + 10% all XP",
    lore: "درعك في أحلك اللحظات",
  },
  {
    id: "tank", name: "تانك", title: "Tank", icon: "🛡️",
    requiredBossKills: 3, requiredCoins: 400, rarity: "epic", auraColor: "#44aaff",
    abilities: [
      { type: "penalty_skip_weekly", value: 1 },
      { type: "penalty_reduction", value: 0.20 },
    ],
    passive: "1 FREE penalty skip/WEEK + -20% penalty damage",
    lore: "الحارس الذي لا ينام — يُسقط عقوبة كاملة أسبوعياً",
  },
  {
    id: "igris", name: "إغريس", title: "Igris", icon: "⚔️",
    requiredBossKills: 4, requiredCoins: 600, rarity: "epic", auraColor: "#ff4444",
    abilities: [
      { type: "xp_global_bonus", value: 0.30 },
      { type: "boss_xp_bonus", value: 0.30 },
    ],
    passive: "+30% ALL XP globally + +30% Boss XP",
    lore: "الفارس الأحمر — الأكثر ولاءً في جيش الظلال",
  },
  {
    id: "greed", name: "غريد", title: "Greed", icon: "💀",
    requiredBossKills: 5, requiredCoins: 500, rarity: "epic", auraColor: "#ffaa00",
    abilities: [
      { type: "coins_global_bonus", value: 0.40 },
      { type: "boss_coins_double", value: 1 },
    ],
    passive: "+40% ALL coins + x2 coins from Boss fights",
    lore: "الجشع — يحوّل كل انتصار إلى ثروة",
  },
  {
    id: "kaisel", name: "كايسل", title: "Kaisel", icon: "🐉",
    requiredBossKills: 6, requiredCoins: 1000, rarity: "legendary", auraColor: "#ff6600",
    abilities: [
      { type: "boss_xp_bonus", value: 0.50 },
      { type: "gate_xp_bonus", value: 0.30 },
      { type: "xp_global_bonus", value: 0.10 },
    ],
    passive: "+50% Boss XP + 30% Gate XP + 10% global XP",
    lore: "تنين الظلام — يحرق كل بوابة يدخلها",
  },
  {
    id: "beru", name: "بيرو", title: "Beru", icon: "🐝",
    requiredBossKills: 8, requiredCoins: 1500, rarity: "legendary", auraColor: "#00ffff",
    abilities: [
      { type: "xp_global_bonus", value: 0.40 },
      { type: "coins_global_bonus", value: 0.40 },
      { type: "streak_bonus", value: 15 },
    ],
    passive: "+40% ALL XP + 40% coins + 15 bonus XP per streak day",
    lore: "ملك النمل — قوته تتضاعف مع كل يوم انتصار",
  },
  {
    id: "bellion", name: "بيليون", title: "Bellion", icon: "🌑",
    requiredBossKills: 10, requiredCoins: 2500, rarity: "mythic", auraColor: "#ffffff",
    abilities: [
      { type: "full_clearance_multiplier", value: 3.0 },
      { type: "xp_global_bonus", value: 0.30 },
      { type: "coins_global_bonus", value: 0.30 },
      { type: "penalty_immunity_weekly", value: 1 },
    ],
    passive: "x3 Full Clearance + 30% XP + 30% coins + 1 penalty immunity/weekly",
    lore: "الجنرال الأعظم — يقف بجانب Shadow Monarch وحده",
  },
];

// ── V5 Skill Tree Definitions ────────────────────────────────────────────
export type SkillId =
  | "focus"
  | "memory"
  | "speed_reading"
  | "discipline"
  | "consistency"
  | "endurance";

export type HunterSkill = {
  id: SkillId;
  name: string;
  nameAr: string;
  icon: string;
  level: number;
  maxLevel: number;
  description: string;
};

export const SKILL_DEFINITIONS: Omit<HunterSkill, "level">[] = [
  { id: "focus", name: "Focus", nameAr: "التركيز", icon: "🎯", maxLevel: 10, description: "+2% XP per level on daily missions" },
  { id: "memory", name: "Memory", nameAr: "الذاكرة", icon: "🧠", maxLevel: 10, description: "+2% XP per level on weekly missions" },
  { id: "speed_reading", name: "Speed Reading", nameAr: "القراءة السريعة", icon: "📖", maxLevel: 10, description: "+5 Coins per level on mission completion" },
  { id: "discipline", name: "Discipline", nameAr: "الانضباط", icon: "⚡", maxLevel: 10, description: "-3% penalty per level" },
  { id: "consistency", name: "Consistency", nameAr: "الاستمرارية", icon: "🔥", maxLevel: 10, description: "+1 streak protection per 5 levels" },
  { id: "endurance", name: "Endurance", nameAr: "التحمل", icon: "💪", maxLevel: 10, description: "+50 daily XP cap per level" },
];

export const SKILL_POINTS_DAILY = 4;
export const SKILL_POINTS_WEEKLY = 8;

// ── V5 Extra Gate Definitions ────────────────────────────────────────────
export type ExtraGateRank = "E" | "D" | "C" | "B";

export type ExtraGate = {
  id: string;
  rank: ExtraGateRank;
  name: string;
  timeLimitMinutes: number;
  rewardXP: number;
  rewardCoins: number;
  subject: string;
  active: boolean;
  completedAt: string | null;
  expiresAt: string | null;
  availableAt: string | null;
  cleared?: boolean;
  clearedAt?: string | null;
};

export const EXTRA_GATE_TEMPLATES: { rank: ExtraGateRank; name: string; timeLimitMinutes: number; rewardXP: number; rewardCoins: number }[] = [
  { rank: "E", name: "بوابة E: تمرين سريع", timeLimitMinutes: 30, rewardXP: 50, rewardCoins: 25 },
  { rank: "D", name: "بوابة D: مراجعة درس", timeLimitMinutes: 45, rewardXP: 80, rewardCoins: 40 },
  { rank: "C", name: "بوابة C: حل موضوع", timeLimitMinutes: 60, rewardXP: 120, rewardCoins: 60 },
  { rank: "B", name: "بوابة B: تحدي الزمن", timeLimitMinutes: 90, rewardXP: 200, rewardCoins: 100 },
];

// ── V5 Legendary Weapons (Coin-Purchased Arsenal) ────────────────────────
export type LegendaryWeaponId =
  | "knight_killer"
  | "demon_king_longsword"
  | "kamish_wrath"
  | "ashborn_sword"
  | "shadow_sovereign_blade";

export type LegendaryWeapon = {
  id: LegendaryWeaponId;
  name: string;
  nameAr: string;
  icon: string;
  cost: number;
  bonus: string;
  multiplier: number;
  description: string;
};

export const LEGENDARY_WEAPONS: LegendaryWeapon[] = [
  { id: "knight_killer", name: "Knight Killer", nameAr: "قاتل الفرسان", icon: "🗡️", cost: 500, bonus: "+10% XP on daily missions", multiplier: 1.10, description: "سيف صُنع لاصطياد الفرسان الأقوياء" },
  { id: "demon_king_longsword", name: "Demon King's Longsword", nameAr: "سيف ملك الشياطين", icon: "⚔️", cost: 1200, bonus: "+20% XP on boss fights", multiplier: 1.20, description: "سلاح ملك الشياطين بالا" },
  { id: "kamish_wrath", name: "Kamish's Wrath", nameAr: "غضب كاميش", icon: "🐉", cost: 2000, bonus: "+25% Coin rewards", multiplier: 1.25, description: "مصنوع من ناب أقوى تنين" },
  { id: "ashborn_sword", name: "Ashborn's Sword", nameAr: "سيف آشبورن", icon: "🌑", cost: 3500, bonus: "+30% XP on everything", multiplier: 1.30, description: "سلاح ملك الظلال الأصلي" },
  { id: "shadow_sovereign_blade", name: "Shadow Sovereign Blade", nameAr: "نصل ملك الظلال", icon: "👑", cost: 5000, bonus: "+50% XP on everything", multiplier: 1.50, description: "لا يحمله إلا من أيقظ جميع الظلال" },
];

// ── V5 Extra Gate Factory ────────────────────────────────────────────────
export function createExtraGate(rank: ExtraGateRank, now = new Date()): ExtraGate {
  const template = EXTRA_GATE_TEMPLATES.find((t) => t.rank === rank) ?? EXTRA_GATE_TEMPLATES[0];
  const expiresAt = new Date(now.getTime() + 24 * 3600000);
  return {
    id: `gate-${rank}-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
    rank: template.rank,
    name: template.name,
    timeLimitMinutes: template.timeLimitMinutes,
    rewardXP: template.rewardXP,
    rewardCoins: template.rewardCoins,
    subject: "General",
    active: false,
    completedAt: null,
    availableAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };
}

export const HUNTER_ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: "first_spark",
    icon: "🔥",
    title: "الشرارة الأولى",
    description: "أكمل أول مهمة يومية",
  },
  {
    id: "unstoppable_week",
    icon: "⚡",
    title: "أسبوع بلا توقف",
    description: "streak 7 أيام",
  },
  {
    id: "diamond_streak",
    icon: "💎",
    title: "الماسة",
    description: "streak 12 يوم (امتحانك)",
  },
  {
    id: "hunter_b_rank",
    icon: "🗡️",
    title: "الصياد",
    description: "ارتقِ لرتبة B",
  },
  {
    id: "bac_king_ss",
    icon: "👑",
    title: "ملك الباك",
    description: "ارتقِ لرتبة SS",
  },
  {
    id: "genius_50_daily",
    icon: "🧠",
    title: "العبقري",
    description: "أكمل 50 مهمة يومية",
  },
  {
    id: "warrior_10_bac",
    icon: "⚔️",
    title: "المحارب",
    description: "أكمل 10 مواضيع باك",
  },
  {
    id: "dawn_child",
    icon: "🌙",
    title: "ابن الفجر",
    description: "سجل دراسة قبل 6 صباحاً 5 مرات",
  },
  {
    id: "impossible_three_clearance",
    icon: "💪",
    title: "لا مستحيل",
    description: "أكمل كل المهام اليومية 3 أيام متواصلة",
  },
  {
    id: "bac_ready",
    icon: "🎓",
    title: "جاهز للباك",
    description: "وصل 80% تقدم في كل المواد",
  },
];

const HUMANITIES_ROTATION = ["Islamic", "HisGeo", "Philo", "Islamic", "HisGeo", "Philo", "Islamic"] as const;
const LANGUAGE_ROTATION = ["Arabic", "French", "English", "Arabic", "French", "English", "Arabic"] as const;

const AUTO_SCHEDULE: Record<number, string[]> = {
  1: ["Maths", "Physics", "Science", "Islamic", "Arabic"],
  2: ["Physics", "Maths", "Science", "HisGeo", "French"],
  3: ["Science", "Maths", "Physics", "Philo", "English"],
  4: ["Maths", "Physics", "Science", "Islamic", "Arabic"],
  5: ["Physics", "Science", "Maths", "HisGeo", "French"],
  6: ["Science", "Physics", "Maths", "Philo", "English"],
  0: ["Maths", "Science", "Physics", "Islamic", "Arabic"],
};

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function asNumber(value: unknown, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asBoolean(value: unknown, fallback = false) {
  return typeof value === "boolean" ? value : fallback;
}

function asArray<T = unknown>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function createId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function isHunterRank(value: string): value is HunterRank {
  return HUNTER_RANKS.some((definition) => definition.rank === value);
}

function isAchievementId(value: string): value is HunterAchievementId {
  return HUNTER_ACHIEVEMENTS.some((achievement) => achievement.id === value);
}

function isEquipmentId(value: string): value is HunterEquipmentId {
  return HUNTER_EQUIPMENT.some((equipment) => equipment.id === value);
}

function isMissionEvent(value: string): value is HunterMissionEvent {
  return [
    "maths",
    "physics",
    "science",
    "humanities",
    "languages",
    "hours",
    "early",
    "weekly_bac",
    "weekly_streak",
    "weekly_subjects",
    "weekly_memo",
    "weekly_logic",
    "weekly_bac_conqueror",
    "weekly_persistence",
  ].includes(value);
}

function isMissionSource(value: string): value is HunterMissionSource {
  return ["auto", "planning", "custom"].includes(value);
}

export function toHunterDateKey(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : new Date(value);
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function startOfHunterWeekKey(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : new Date(value);
  date.setHours(0, 0, 0, 0);
  const dayOfWeek = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - dayOfWeek);
  return toHunterDateKey(date);
}

export function nextMondayResetDate(now = new Date()) {
  const reset = new Date(now);
  reset.setHours(0, 0, 0, 0);
  const daysUntilMonday = (8 - reset.getDay()) % 7 || 7;
  reset.setDate(reset.getDate() + daysUntilMonday);
  return reset;
}

export function formatCountdownToDate(target: Date, now = new Date()) {
  const remaining = Math.max(target.getTime() - now.getTime(), 0);
  const days = Math.floor(remaining / DAY_IN_MS);
  const hours = Math.floor((remaining % DAY_IN_MS) / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  return days > 0
    ? `${days}d ${hours}h ${minutes}m ${seconds}s`
    : `${hours}h ${minutes}m ${seconds}s`;
}

export function formatBossTimer(seconds: number) {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${hours.toString().padStart(2, "0")}:${minutes
    .toString()
    .padStart(2, "0")}:${remainingSeconds.toString().padStart(2, "0")}`;
}

export function getRankState(totalXP: number): RankState {
  const safeTotal = Math.max(0, Math.floor(totalXP));
  const definition =
    [...HUNTER_RANKS].reverse().find((rank) => safeTotal >= rank.minimumXP) ?? HUNTER_RANKS[0];
  const nextRankXP = definition.nextRankXP;
  const currentLevelXP = safeTotal - definition.minimumXP;
  const nextLevelXP = nextRankXP == null ? null : nextRankXP - definition.minimumXP;
  const progressPercent =
    nextLevelXP == null ? 100 : clamp((currentLevelXP / nextLevelXP) * 100, 0, 100);

  return {
    rank: definition.rank,
    title: definition.title,
    currentLevelXP,
    nextLevelXP,
    progressPercent,
    totalXPForRankStart: definition.minimumXP,
    totalXPForNextRank: nextRankXP,
    definition,
  };
}

export function compareRanks(left: HunterRank, right: HunterRank) {
  const leftIndex = HUNTER_RANKS.findIndex((definition) => definition.rank === left);
  const rightIndex = HUNTER_RANKS.findIndex((definition) => definition.rank === right);
  return leftIndex - rightIndex;
}

export function getSystemMessage(rank: HunterRank) {
  if (rank === "E" || rank === "D") {
    return "رحلتك بدأت للتو، استمر ⚔️";
  }

  if (rank === "C" || rank === "B") {
    return "أنت في المسار الصحيح، لا تتوقف 🔥";
  }

  if (rank === "A" || rank === "S") {
    return "أنت من النخبة، الباك ينتظر 💎";
  }

  return "أنت أسطورة 👑";
}

function getDayOfWeek(dateKey: string) {
  return new Date(`${dateKey}T00:00:00`).getDay();
}

function getMissionEventForSubject(subject: string): HunterMissionEvent {
  const normalized = subject.toLowerCase();
  if (normalized.includes("math")) {
    return "maths";
  }
  if (normalized.includes("physics")) {
    return "physics";
  }
  if (normalized.includes("science")) {
    return "science";
  }
  if (["islamic", "hisgeo", "philo"].some((entry) => normalized.includes(entry))) {
    return "humanities";
  }
  if (["arabic", "french", "english"].some((entry) => normalized.includes(entry))) {
    return "languages";
  }
  return "hours";
}

function getMissionIcon(subject: string, event: HunterMissionEvent) {
  if (event === "maths") {
    return "📐";
  }
  if (event === "physics") {
    return "⚡";
  }
  if (event === "science") {
    return "🔬";
  }
  if (event === "humanities") {
    return subject === "Islamic" ? "🕌" : subject === "HisGeo" ? "🌍" : "🧠";
  }
  if (event === "languages") {
    return "📖";
  }
  if (event === "early") {
    return "🌙";
  }
  return "⏱️";
}

function getMissionAccent(event: HunterMissionEvent) {
  if (event === "maths") {
    return "#d69e2e";
  }
  if (event === "physics") {
    return "#4a6cf7";
  }
  if (event === "science") {
    return "#30d158";
  }
  if (event === "humanities") {
    return "#805ad5";
  }
  if (event === "languages") {
    return "#3182ce";
  }
  if (event === "early") {
    return "#ffffff";
  }
  return "#6c63ff";
}

export function getMissionMetaForSubject(subject: string) {
  const event = getMissionEventForSubject(subject);
  return {
    event,
    icon: getMissionIcon(subject, event),
    accentColor: getMissionAccent(event),
  };
}

function getDefaultMissionTitle(subject: string, event: HunterMissionEvent) {
  if (event === "maths") {
    return "حل موضوع رياضيات باك كامل أو 5 تمارين";
  }
  if (event === "physics") {
    return "حل موضوع فيزياء باك كامل (ميكانيك أو كهرباء)";
  }
  if (event === "science") {
    return "حل موضوع علوم باك كامل (محجوب عمار)";
  }
  if (event === "humanities") {
    return "مراجعة درس كامل + كتابة ملخص";
  }
  if (event === "languages") {
    return "تحليل نص أو كتابة تقويم نقدي";
  }
  if (event === "early") {
    return "ابدأ الدراسة قبل 06:00 صباحاً";
  }
  return "ادرس 4 ساعات متواصلة اليوم";
}

function createDailyMission(
  dateKey: string,
  index: number,
  subject: string,
  xp: number,
  source: HunterMissionSource,
  sourceTaskId?: string,
  title?: string,
): HunterMission {
  const event = getMissionEventForSubject(subject);

  return {
    id: `${source}-${dateKey}-${sourceTaskId ?? index + 1}`,
    kind: "daily",
    title: title?.trim() || getDefaultMissionTitle(subject, event),
    subject,
    xp: clamp(Math.round(xp), 40, 300),
    coins: COIN_REWARDS.dailyMission,
    completedAt: null,
    xpAwarded: false,
    editable: true,
    icon: getMissionIcon(subject, event),
    accentColor: getMissionAccent(event),
    event,
    source,
    sourceTaskId: sourceTaskId ?? null,
    userEdited: false,
  };
}

export function createDefaultDailyMissions(dateKey: string, rankXP: number = 0): HunterMission[] {
  const rank = getRankState(rankXP).rank;
  const isHighRank = ["A", "S", "SS", "SSS"].includes(rank);
  const xpScale = isHighRank ? 120 : 70;

  const day = new Date(`${dateKey}T00:00:00`).getDay();
  const subjects = AUTO_SCHEDULE[day] ?? AUTO_SCHEDULE[1];

  return [
    {
      ...createDailyMission(dateKey, 0, subjects[0], xpScale, "auto", undefined, `حل موضوع ${subjects[0]} باك أو 5 تمارين`),
      coins: COIN_REWARDS.dailyMission,
      event: getMissionEventForSubject(subjects[0]),
      icon: getMissionIcon(subjects[0], getMissionEventForSubject(subjects[0])),
      accentColor: getMissionAccent(getMissionEventForSubject(subjects[0])),
    },
    {
      ...createDailyMission(dateKey, 1, subjects[1], xpScale, "auto", undefined, `مراجعة درس ${subjects[1]} كامل`),
      coins: COIN_REWARDS.dailyMission,
      event: getMissionEventForSubject(subjects[1]),
      icon: getMissionIcon(subjects[1], getMissionEventForSubject(subjects[1])),
      accentColor: getMissionAccent(getMissionEventForSubject(subjects[1])),
    },
    {
      ...createDailyMission(dateKey, 2, subjects[2], xpScale, "auto", undefined, `حل تمارين ${subjects[2]} متنوعة`),
      coins: COIN_REWARDS.dailyMission,
      event: getMissionEventForSubject(subjects[2]),
      icon: getMissionIcon(subjects[2], getMissionEventForSubject(subjects[2])),
      accentColor: getMissionAccent(getMissionEventForSubject(subjects[2])),
    },
    {
      ...createDailyMission(dateKey, 3, "Any", xpScale + 20, "auto", undefined, "التحمل: ادرس ساعتين متواصلتين | Endurance: Study 2 Hours"),
      coins: COIN_REWARDS.dailyMission,
      event: "hours",
      icon: "⏱️",
      accentColor: getMissionAccent("hours"),
    },
    {
      ...createDailyMission(dateKey, 4, "Bonus", xpScale - 10, "auto", undefined, "الانضباط: ابدأ قبل 8 صباحاً | Discipline: Start Before 8 AM"),
      coins: COIN_REWARDS.dailyMission,
      event: "early",
      icon: "🌙",
      accentColor: getMissionAccent("early"),
    },
  ];
}

export function createDailyMissions(dateKey: string) {
  return createDefaultDailyMissions(dateKey);
}

function normalizePlanningSubject(task: PlanningTask, fallbackSubject: string) {
  const subject = task.subject.trim();
  if (!subject || subject === "—" || subject === "â€”") {
    return fallbackSubject;
  }
  return subject.split(/[+/]/)[0]?.trim() || fallbackSubject;
}

export function createPlanningDailyMissions(dateKey: string, tasks: PlanningTask[]) {
  const day = getDayOfWeek(dateKey);
  const fallbackSubjects = AUTO_SCHEDULE[day] ?? AUTO_SCHEDULE[1];
  const sortedTasks = [...tasks]
    .filter((task) => task.date === dateKey)
    .sort((left, right) => left.startTime.localeCompare(right.startTime))
    .slice(0, DAILY_MISSION_COUNT);

  if (sortedTasks.length === 0) {
    return createDefaultDailyMissions(dateKey);
  }

  const planningMissions = sortedTasks.map((task, index) => {
    const subject = normalizePlanningSubject(task, fallbackSubjects[index % fallbackSubjects.length]);
    return createDailyMission(
      dateKey,
      index,
      subject,
      index < DAILY_MISSION_COUNT ? 70 : 50,
      "planning",
      task.id,
      task.title,
    );
  });

  while (planningMissions.length < DAILY_MISSION_COUNT) {
    const index = planningMissions.length;
    planningMissions.push(
      createDailyMission(
        dateKey,
        index,
        fallbackSubjects[index % fallbackSubjects.length],
        index < DAILY_MISSION_COUNT ? 80 : 60,
        "auto",
      ),
    );
  }

  return planningMissions;
}

export function createWeeklyMissions(weekKey: string): HunterWeeklyMission[] {
  return [
    {
      ...createDailyMission(weekKey, 0, "Any", 80, "auto", undefined, "ختم مواد الحفظ 📚: إسلامية + تاريخ/جغرافيا + فلسفة + عربية"),
      id: `weekly-${weekKey}-memo`,
      kind: "weekly",
      event: "weekly_memo",
      icon: "📚",
      xp: 600,
      progress: 0,
      target: 4,
    },
    {
      ...createDailyMission(weekKey, 1, "Any", 80, "auto", undefined, "ختم مواد الفهم 🧠: رياضيات + فيزياء + علوم"),
      id: `weekly-${weekKey}-logic`,
      kind: "weekly",
      event: "weekly_logic",
      icon: "🧠",
      xp: 700,
      progress: 0,
      target: 3,
    },
    {
      ...createDailyMission(weekKey, 2, "Any", 80, "auto", undefined, "فاتح البكالوريات ⚔️: باكالوريا واحدة لكل مادة من الـ9"),
      id: `weekly-${weekKey}-bac-conqueror`,
      kind: "weekly",
      event: "weekly_bac_conqueror",
      icon: "⚔️",
      xp: 1000,
      progress: 0,
      target: 9,
    },
    {
      ...createDailyMission(weekKey, 3, "Any", 80, "auto", undefined, "الصمود الكامل 💎: لا تفوت يوماً + 5 مهام يومياً"),
      id: `weekly-${weekKey}-persistence`,
      kind: "weekly",
      event: "weekly_persistence",
      icon: "💎",
      xp: 500,
      progress: 0,
      target: 7,
    },
  ];
}

const BOSS_RESPAWN_DAYS = 2;

export function getBossCycleKey(now: Date | string): string {
  const date = typeof now === "string" ? new Date(now) : new Date(now);
  date.setHours(0, 0, 0, 0);
  const anchor = new Date("2026-04-27T00:00:00").getTime();
  const daysSinceAnchor = Math.floor((date.getTime() - anchor) / DAY_IN_MS);
  const cycleStartDay = Math.floor(daysSinceAnchor / BOSS_RESPAWN_DAYS) * BOSS_RESPAWN_DAYS;
  const cycleStart = new Date(anchor + cycleStartDay * DAY_IN_MS);
  return toHunterDateKey(cycleStart);
}

function getBossCycleIndex(cycleKey: string) {
  const anchor = new Date("2026-04-27T00:00:00").getTime();
  const current = new Date(`${cycleKey}T00:00:00`).getTime();
  const daysSinceAnchor = Math.round((current - anchor) / DAY_IN_MS);
  return Math.max(0, Math.floor(daysSinceAnchor / BOSS_RESPAWN_DAYS)) % 4;
}

export function createBossBattle(cycleKey: string): HunterBossBattle {
  const cycleIndex = getBossCycleIndex(cycleKey);
  const startDate = new Date(`${cycleKey}T00:00:00`);
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + (BOSS_RESPAWN_DAYS - 1));
  endDate.setHours(23, 59, 59, 999);
  const bosses = [
    { name: "وحش الرياضيات 📐", subject: "Maths", durationSeconds: 3 * 3600, rewardXP: 400 },
    { name: "تنين الفيزياء ⚡", subject: "Physics", durationSeconds: 3 * 3600, rewardXP: 400 },
    { name: "عملاق العلوم 🔬", subject: "Science", durationSeconds: 4.5 * 3600, rewardXP: 500 },
    { name: "ملك الظلام 👑", subject: "Mixed BAC", durationSeconds: 5 * 3600, rewardXP: 700 },
  ] as const;
  const boss = bosses[cycleIndex];

  return {
    id: `red-gate-${cycleKey}`,
    weekKey: cycleKey,
    cycleIndex,
    name: boss.name,
    subject: boss.subject,
    rewardXP: boss.rewardXP,
    durationSeconds: boss.durationSeconds,
    availableFrom: cycleKey,
    availableUntil: endDate.toISOString(),
    startedAt: null,
    endsAt: null,
    defeated: false,
    defeatedAt: null,
    timeTakenSeconds: null,
    missedPenaltyApplied: false,
  };
}

export function createDefaultHunterProfile(now = new Date()): HunterProfile {
  const dateKey = toHunterDateKey(now);
  const weekKey = startOfHunterWeekKey(now);
  const rankState = getRankState(0);

  return {
    rank: rankState.rank,
    totalXP: 0,
    coins: 0,
    currentLevelXP: rankState.currentLevelXP,
    streak: 0,
    lastStudyDate: null,
    dailyXPEarned: 0,
    dailyXPResetDate: dateKey,
    penalties: 0,
    weeklyBossDefeated: false,
    bossWeekResetDate: getBossCycleKey(now),
    unlockedEquipment: [],
    equippedWeapon: null,
    equippedArmor: null,
    equippedArtifact: null,
    bossTrophies: [],
    dailyMissions: createDefaultDailyMissions(dateKey),
    weeklyMissions: createWeeklyMissions(weekKey),
    achievements: [],
    suppressedAchievements: [],
    stats: {
      totalMissions: 0,
      totalBossesDefeated: 0,
      bestStreak: 0,
      totalPenalties: 0,
      earlyMorningCount: 0,
      dailyMissionsCompleted: 0,
      weeklyMissionsCompleted: 0,
      bacTopicsCompleted: 0,
      fullClearanceStreak: 0,
      lastFullClearanceDate: null,
      allSubjectProgressReady: false,
    },
    missionsLastReset: dateKey,
    weeklyLastReset: weekKey,
    bossBattle: createBossBattle(getBossCycleKey(now)),
    claimedBonuses: [],
    claimedAchievementRewards: [],
    penaltyHistory: [],
    shadowArmorSkipWeek: null,
    tankSkipWeek: null,
    shadowArmy: SHADOW_ARMY_DEFINITIONS.map((def) => ({ ...def, arisen: false, arisenAt: null })),
    skills: SKILL_DEFINITIONS.map((def) => ({ ...def, level: 0 })),
    skillPoints: 0,
    legendaryWeapons: [],
    equippedLegendary: null,
    extraGates: [],
    dailyGateRollDate: null,
    lastPenaltyShownDate: null,
  };
}

function sanitizeMission(rawMission: unknown, fallback: HunterMission): HunterMission {
  const mission = asObject(rawMission);
  if (!mission) {
    return fallback;
  }
  const rawEvent = asString(mission.event, fallback.event);
  const rawSource = asString(mission.source, fallback.source);
  const xp = asNumber(mission.xp, asNumber(mission.rewardXP, fallback.xp));
  const subject = asString(mission.subject, fallback.subject);
  const event = isMissionEvent(rawEvent) ? rawEvent : getMissionEventForSubject(subject);

  return {
    id: asString(mission.id, fallback.id),
    kind: asString(mission.kind, fallback.kind) === "weekly" ? "weekly" : "daily",
    title: asString(mission.title, fallback.title),
    subject,
    xp: clamp(Math.round(xp), 40, 1500),
    coins: Math.max(0, asNumber(mission.coins, 20)),
    completedAt: asString(mission.completedAt) || null,
    xpAwarded: asBoolean(mission.xpAwarded, asBoolean(mission.completed, false)),
    editable: asBoolean(mission.editable, fallback.editable),
    icon: asString(mission.icon, getMissionIcon(subject, event)),
    accentColor: asString(mission.accentColor, getMissionAccent(event)),
    event,
    source: isMissionSource(rawSource) ? rawSource : fallback.source,
    sourceTaskId: asString(mission.sourceTaskId) || null,
    userEdited: asBoolean(mission.userEdited, false),
  };
}

function normalizeDailyMissionSet(
  missions: HunterMission[],
  fallbackMissions: HunterMission[],
): HunterMission[] {
  const nextMissions = missions.slice(0, DAILY_MISSION_COUNT);

  while (nextMissions.length < DAILY_MISSION_COUNT) {
    nextMissions.push(fallbackMissions[nextMissions.length]);
  }

  return nextMissions;
}

function sanitizeWeeklyMission(rawMission: unknown, fallback: HunterWeeklyMission): HunterWeeklyMission {
  const mission = asObject(rawMission);
  const base = sanitizeMission(rawMission, fallback);
  const target = Math.max(1, asNumber(mission?.target, fallback.target));

  return {
    ...base,
    kind: "weekly",
    progress: clamp(asNumber(mission?.progress, fallback.progress), 0, target),
    target,
  };
}

function sanitizeStats(rawStats: unknown): HunterStats {
  const stats = asObject(rawStats);
  return {
    totalMissions: Math.max(0, asNumber(stats?.totalMissions, 0)),
    totalBossesDefeated: Math.max(
      0,
      asNumber(stats?.totalBossesDefeated, asNumber(stats?.bossBattlesWon, 0)),
    ),
    bestStreak: Math.max(0, asNumber(stats?.bestStreak, 0)),
    totalPenalties: Math.max(0, asNumber(stats?.totalPenalties, 0)),
    earlyMorningCount: Math.max(
      0,
      asNumber(stats?.earlyMorningCount, asNumber(stats?.dawnStudies, 0)),
    ),
    dailyMissionsCompleted: Math.max(0, asNumber(stats?.dailyMissionsCompleted, 0)),
    weeklyMissionsCompleted: Math.max(0, asNumber(stats?.weeklyMissionsCompleted, 0)),
    bacTopicsCompleted: Math.max(0, asNumber(stats?.bacTopicsCompleted, 0)),
    fullClearanceStreak: Math.max(0, asNumber(stats?.fullClearanceStreak, 0)),
    lastFullClearanceDate: asString(stats?.lastFullClearanceDate) || null,
    allSubjectProgressReady: asBoolean(stats?.allSubjectProgressReady, false),
  };
}

function sanitizeBossBattle(rawBoss: unknown, fallbackBoss: HunterBossBattle): HunterBossBattle {
  const boss = asObject(rawBoss);
  if (!boss) {
    return fallbackBoss;
  }

  return {
    id: asString(boss.id, fallbackBoss.id),
    weekKey: asString(boss.weekKey, fallbackBoss.weekKey),
    cycleIndex: Math.max(0, asNumber(boss.cycleIndex, fallbackBoss.cycleIndex)),
    name: asString(boss.name, fallbackBoss.name),
    subject: asString(boss.subject, fallbackBoss.subject),
    rewardXP: Math.max(0, asNumber(boss.rewardXP, fallbackBoss.rewardXP)),
    durationSeconds: Math.max(60, asNumber(boss.durationSeconds, fallbackBoss.durationSeconds)),
    availableFrom: asString(boss.availableFrom, asString(boss.availableDate, fallbackBoss.availableFrom)),
    availableUntil: asString(boss.availableUntil, fallbackBoss.availableUntil),
    startedAt: asString(boss.startedAt) || null,
    endsAt: asString(boss.endsAt) || null,
    defeated: asBoolean(boss.defeated, fallbackBoss.defeated),
    defeatedAt: asString(boss.defeatedAt) || null,
    timeTakenSeconds:
      typeof boss.timeTakenSeconds === "number" && Number.isFinite(boss.timeTakenSeconds)
        ? Math.max(0, boss.timeTakenSeconds)
        : null,
    missedPenaltyApplied: asBoolean(boss.missedPenaltyApplied, false),
  };
}

function sanitizeTrophy(rawTrophy: unknown): HunterBossTrophy | null {
  const trophy = asObject(rawTrophy);
  if (!trophy) {
    return null;
  }
  const id = asString(trophy.id).trim();
  const bossName = asString(trophy.bossName).trim();
  const defeatedAt = asString(trophy.defeatedAt).trim();
  if (!id || !bossName || !defeatedAt) {
    return null;
  }
  return {
    id,
    bossName,
    defeatedAt,
    subject: asString(trophy.subject, "BAC"),
    timeTakenSeconds: Math.max(0, asNumber(trophy.timeTakenSeconds, 0)),
    weekKey: asString(trophy.weekKey, startOfHunterWeekKey(defeatedAt)),
  };
}

function sanitizePenalty(rawPenalty: unknown): HunterPenaltyRecord | null {
  const penalty = asObject(rawPenalty);
  if (!penalty) {
    return null;
  }
  const id = asString(penalty.id).trim();
  const date = asString(penalty.date).trim();
  const rankBefore = asString(penalty.rankBefore, "E");
  const rankAfter = asString(penalty.rankAfter, "E");
  if (!id || !date || !isHunterRank(rankBefore) || !isHunterRank(rankAfter)) {
    return null;
  }
  return {
    id,
    date,
    xpDeducted: Math.max(0, asNumber(penalty.xpDeducted, 0)),
    reason: asString(penalty.reason) === "boss" ? "boss" : "daily",
    rankBefore,
    rankAfter,
    skippedByArmor: asBoolean(penalty.skippedByArmor, false),
  };
}

export function sanitizeHunterProfile(rawProfile: unknown, now = new Date()): HunterProfile {
  const fallback = createDefaultHunterProfile(now);
  const profile = asObject(rawProfile);
  if (!profile) {
    return fallback;
  }

  const dateKey = toHunterDateKey(now);
  const weekKey = startOfHunterWeekKey(now);
  const totalXP = Math.max(0, Math.floor(asNumber(profile.totalXP, fallback.totalXP)));
  const rankState = getRankState(totalXP);
  const dailyFallback = createDefaultDailyMissions(asString(profile.missionsLastReset, dateKey));
  const weeklyFallback = createWeeklyMissions(asString(profile.weeklyLastReset, weekKey));
  const unlockedEquipment = Array.from(
    new Set(asArray(profile.unlockedEquipment).map((value) => asString(value)).filter(isEquipmentId)),
  );
  const equippedWeapon = asString(profile.equippedWeapon);
  const equippedArmor = asString(profile.equippedArmor);
  const equippedArtifact = asString(profile.equippedArtifact);

  return normalizeHunterProfileForDate({
    rank: rankState.rank,
    totalXP,
    coins: Math.max(0, asNumber(profile.coins, fallback.coins)),
    currentLevelXP: rankState.currentLevelXP,
    streak: Math.max(0, asNumber(profile.streak, fallback.streak)),
    lastStudyDate: asString(profile.lastStudyDate) || null,
    dailyXPEarned: Math.max(0, asNumber(profile.dailyXPEarned, 0)),
    dailyXPResetDate: asString(profile.dailyXPResetDate) || asString(profile.missionsLastReset) || dateKey,
    penalties: Math.max(0, asNumber(profile.penalties, 0)),
    weeklyBossDefeated: asBoolean(profile.weeklyBossDefeated, asBoolean(asObject(profile.bossBattle)?.defeated, false)),
    bossWeekResetDate: asString(profile.bossWeekResetDate) || asString(profile.weeklyLastReset) || weekKey,
    unlockedEquipment,
    equippedWeapon: isEquipmentId(equippedWeapon) ? equippedWeapon : null,
    equippedArmor: isEquipmentId(equippedArmor) ? equippedArmor : null,
    equippedArtifact: isEquipmentId(equippedArtifact) ? equippedArtifact : null,
    bossTrophies: asArray(profile.bossTrophies).map(sanitizeTrophy).filter(Boolean) as HunterBossTrophy[],
    dailyMissions: normalizeDailyMissionSet(
      asArray(profile.dailyMissions).length
        ? asArray(profile.dailyMissions).map((mission, index) =>
            sanitizeMission(mission, dailyFallback[index] ?? dailyFallback[dailyFallback.length - 1]),
          )
        : dailyFallback,
      dailyFallback,
    ),
    weeklyMissions: weeklyFallback.map((fallbackMission, index) =>
      sanitizeWeeklyMission(asArray(profile.weeklyMissions)[index], fallbackMission),
    ),
    achievements: Array.from(
      new Set(asArray(profile.achievements).map((value) => asString(value)).filter(isAchievementId)),
    ),
    suppressedAchievements: Array.from(
      new Set(asArray(profile.suppressedAchievements).map((value) => asString(value)).filter(isAchievementId)),
    ),
    stats: sanitizeStats(profile.stats),
    missionsLastReset: asString(profile.missionsLastReset) || asString(profile.dailyXPResetDate) || dateKey,
    weeklyLastReset: asString(profile.weeklyLastReset) || asString(profile.bossWeekResetDate) || weekKey,
    bossBattle: sanitizeBossBattle(profile.bossBattle, createBossBattle(getBossCycleKey(now))),
    claimedBonuses: Array.from(new Set(asArray(profile.claimedBonuses).map((value) => asString(value)).filter(Boolean))),
    claimedAchievementRewards: Array.from(
      new Set(
        asArray(profile.claimedAchievementRewards)
          .map((value) => asString(value))
          .filter(isAchievementId),
      ),
    ),
    penaltyHistory: asArray(profile.penaltyHistory).map(sanitizePenalty).filter(Boolean) as HunterPenaltyRecord[],
    shadowArmorSkipWeek: asString(profile.shadowArmorSkipWeek) || null,
    tankSkipWeek: asString(profile.tankSkipWeek) || asString(profile.tankSkipMonth) || null,
    shadowArmy: SHADOW_ARMY_DEFINITIONS.map((def) => {
      const existing = asArray(profile.shadowArmy).find((s: unknown) => asObject(s)?.id === def.id);
      const obj = asObject(existing);
      return {
        ...def,
        arisen: obj ? asBoolean(obj.arisen, false) : false,
        arisenAt: obj ? asString(obj.arisenAt) || null : null,
      };
    }),
    skills: SKILL_DEFINITIONS.map((def) => {
      const existing = asArray(profile.skills).find((s: unknown) => asObject(s)?.id === def.id);
      const obj = asObject(existing);
      return {
        ...def,
        level: obj ? clamp(asNumber(obj.level, 0), 0, def.maxLevel) : 0,
      };
    }),
    skillPoints: Math.max(0, asNumber(profile.skillPoints, 0)),
    legendaryWeapons: asArray(profile.legendaryWeapons).map((v: unknown) => asString(v)).filter((id: string) =>
      LEGENDARY_WEAPONS.some((w) => w.id === id),
    ) as LegendaryWeaponId[],
    equippedLegendary: (() => {
      const val = asString(profile.equippedLegendary);
      return LEGENDARY_WEAPONS.some((w) => w.id === val) ? val as LegendaryWeaponId : null;
    })(),
    extraGates: asArray(profile.extraGates).map((g: unknown) => {
      const obj = asObject(g);
      if (!obj) return null;
      return {
        id: asString(obj.id),
        rank: asString(obj.rank, "E") as ExtraGateRank,
        name: asString(obj.name),
        timeLimitMinutes: asNumber(obj.timeLimitMinutes, 30),
        rewardXP: asNumber(obj.rewardXP, 50),
        rewardCoins: asNumber(obj.rewardCoins, 25),
        subject: asString(obj.subject, "General"),
        active: asBoolean(obj.active, false),
        completedAt: asString(obj.completedAt) || null,
        expiresAt: asString(obj.expiresAt) || null,
        availableAt: asString(obj.availableAt) || null,
      };
    }).filter(Boolean) as ExtraGate[],
    dailyGateRollDate: asString(profile.dailyGateRollDate) || null,
    lastPenaltyShownDate: asString(profile.lastPenaltyShownDate) || null,
  }, now);
}

export function getUnlockedEquipmentIds(totalXP: number) {
  return HUNTER_EQUIPMENT.filter((equipment) => totalXP >= equipment.unlockedAt).map((equipment) => equipment.id);
}

function getActiveEquipmentIds(profile: HunterProfile): HunterEquipmentId[] {
  return [profile.equippedWeapon, profile.equippedArmor, profile.equippedArtifact].filter(
    (equipmentId): equipmentId is HunterEquipmentId => Boolean(equipmentId),
  );
}

export function hasEquipment(profile: HunterProfile, equipmentId: HunterEquipmentId) {
  return getActiveEquipmentIds(profile).includes(equipmentId);
}

export function getXPMultiplier(profile: HunterProfile, source: "daily" | "weekly" | "boss" | "achievement", event?: string) {
  let multiplier = 1;
  const isSTEM = ["science", "maths", "physics"].includes(event ?? "");
  const isBoss = source === "boss";
  const isGate = event === "gate";

  getActiveEquipmentIds(profile).forEach((equipmentId) => {
    const equipment = HUNTER_EQUIPMENT.find((item) => item.id === equipmentId);
    if (!equipment?.multiplier) {
      return;
    }

    if (equipment.id === "shadow_dagger" && !["daily", "weekly", "boss"].includes(source)) {
      return;
    }

    multiplier *= equipment.multiplier;
  });

  if (isBoss && hasEquipment(profile, "elixir_of_focus")) {
    multiplier *= 2;
  }

  if (profile.equippedLegendary) {
    const legendary = LEGENDARY_WEAPONS.find((w) => w.id === profile.equippedLegendary);
    if (legendary) {
      if (legendary.id === "knight_killer" && source === "daily") multiplier *= legendary.multiplier;
      else if (legendary.id === "demon_king_longsword" && isBoss) multiplier *= legendary.multiplier;
      else if (["ashborn_sword", "shadow_sovereign_blade"].includes(legendary.id)) multiplier *= legendary.multiplier;
    }
  }

  // Shadow Army abilities — multiplicative stacking
  profile.shadowArmy.filter(s => s.arisen).forEach(s => {
    for (const ability of s.abilities) {
      if (ability.type === "xp_global_bonus") multiplier *= (1 + ability.value);
      if (ability.type === "xp_bonus") multiplier *= (1 + ability.value);
      if (ability.type === "xp_stem_bonus" && isSTEM) multiplier *= (1 + ability.value);
      if (ability.type === "boss_xp_bonus" && isBoss) multiplier *= (1 + ability.value);
      if (ability.type === "gate_xp_bonus" && isGate) multiplier *= (1 + ability.value);
    }
  });

  return multiplier;
}

export function getDailyXPCap(profile: HunterProfile) {
  return Math.round(BASE_DAILY_XP_CAP * getXPMultiplier(profile, "daily"));
}

export function calculateAwardedXP(
  profile: HunterProfile,
  baseXP: number,
  source: "daily" | "weekly" | "boss" | "achievement",
  event?: string
) {
  const multiplied = Math.round(baseXP * getXPMultiplier(profile, source, event));
  if (source !== "daily") {
    return multiplied;
  }
  const cap = getDailyXPCap(profile);
  return Math.max(0, Math.min(multiplied, cap - profile.dailyXPEarned));
}

export function addHunterXP(profile: HunterProfile, amount: number) {
  const safeAmount = Math.max(0, Math.floor(amount));
  const rankState = getRankState(profile.totalXP + safeAmount);
  return {
    ...profile,
    totalXP: profile.totalXP + safeAmount,
    rank: rankState.rank,
    currentLevelXP: rankState.currentLevelXP,
  };
}

export function deductHunterXP(profile: HunterProfile, amount: number) {
  const safeAmount = Math.max(0, Math.floor(amount));
  const rankState = getRankState(Math.max(0, profile.totalXP - safeAmount));
  return {
    ...profile,
    totalXP: Math.max(0, profile.totalXP - safeAmount),
    rank: rankState.rank,
    currentLevelXP: rankState.currentLevelXP,
  };
}

export function addHunterCoins(profile: HunterProfile, amount: number, isBossReward = false): HunterProfile {
  let multiplier = 1;

  // Shadow Army coin abilities — multiplicative stacking
  profile.shadowArmy.filter(s => s.arisen).forEach(s => {
    for (const ability of s.abilities) {
      if (ability.type === "coins_global_bonus") multiplier *= (1 + ability.value);
      if (ability.type === "boss_coins_double" && isBossReward) multiplier *= 2;
    }
  });

  if (profile.equippedLegendary === "kamish_wrath") {
    multiplier *= 1.25;
  }
  const finalAmount = amount * multiplier;
  const safeAmount = Math.max(0, Math.floor(finalAmount));
  return {
    ...profile,
    coins: profile.coins + safeAmount,
  };
}

export function deductHunterCoins(profile: HunterProfile, amount: number): HunterProfile {
  const safeAmount = Math.max(0, Math.floor(amount));
  return {
    ...profile,
    coins: Math.max(0, profile.coins - safeAmount),
  };
}

export function updateHunterStreak(profile: HunterProfile, activityDate = new Date()) {
  const dateKey = toHunterDateKey(activityDate);
  const previousKey = profile.lastStudyDate;
  const previousDate = previousKey ? new Date(`${previousKey}T00:00:00`) : null;
  const activityDay = new Date(`${dateKey}T00:00:00`);
  let streak = profile.streak;

  if (!previousDate) {
    streak = 1;
  } else {
    const daysBetween = Math.round((activityDay.getTime() - previousDate.getTime()) / DAY_IN_MS);
    if (daysBetween === 1) {
      streak += 1;
    } else if (daysBetween > 1) {
      streak = 1;
    }
  }

  return {
    ...profile,
    streak,
    lastStudyDate: dateKey,
    stats: {
      ...profile.stats,
      bestStreak: Math.max(profile.stats.bestStreak, streak),
    },
  };
}

function applyEquipmentUnlocks(profile: HunterProfile): HunterProfile {
  const unlocked = Array.from(
    new Set([...profile.unlockedEquipment, ...getUnlockedEquipmentIds(profile.totalXP)]),
  );
  const latestByType = (type: HunterEquipmentType): HunterEquipmentId | null =>
    [...HUNTER_EQUIPMENT]
      .filter((equipment) => equipment.type === type && unlocked.includes(equipment.id))
      .sort((left, right) => right.unlockedAt - left.unlockedAt)[0]?.id ?? null;

  return {
    ...profile,
    unlockedEquipment: unlocked,
    equippedWeapon: latestByType("weapon"),
    equippedArmor: latestByType("armor"),
    equippedArtifact: latestByType("artifact"),
  };
}

export function evaluateHunterAchievements(profile: HunterProfile): HunterProfile {
  const earned = new Set(profile.achievements);
  const suppressed = new Set(profile.suppressedAchievements);
  const rank = getRankState(profile.totalXP).rank;

  if (profile.stats.dailyMissionsCompleted >= 1) {
    earned.add("first_spark");
  }
  if (profile.streak >= 7 || profile.stats.bestStreak >= 7) {
    earned.add("unstoppable_week");
  }
  if (profile.streak >= 12 || profile.stats.bestStreak >= 12) {
    earned.add("diamond_streak");
  }
  if (compareRanks(rank, "B") >= 0) {
    earned.add("hunter_b_rank");
  }
  if (compareRanks(rank, "SS") >= 0) {
    earned.add("bac_king_ss");
  }
  if (profile.stats.dailyMissionsCompleted >= 50) {
    earned.add("genius_50_daily");
  }
  if (profile.stats.bacTopicsCompleted >= 10) {
    earned.add("warrior_10_bac");
  }
  if (profile.stats.earlyMorningCount >= 5) {
    earned.add("dawn_child");
  }
  if (profile.stats.fullClearanceStreak >= 3) {
    earned.add("impossible_three_clearance");
  }
  if (profile.stats.allSubjectProgressReady) {
    earned.add("bac_ready");
  }

  return {
    ...profile,
    achievements: Array.from(earned).filter((achievementId) => !suppressed.has(achievementId)),
  };
}

function applyPenalty(profile: HunterProfile, dateKey: string, reason: "daily" | "boss", baseAmount: number) {
  const weekKey = startOfHunterWeekKey(dateKey);
  const rankBefore = getRankState(profile.totalXP).rank;

  if (hasEquipment(profile, "shadow_armor") && profile.shadowArmorSkipWeek !== weekKey) {
    return {
      ...profile,
      penalties: profile.penalties + 1,
      shadowArmorSkipWeek: weekKey,
      streak: reason === "daily" ? 0 : profile.streak,
      stats: {
        ...profile.stats,
        totalPenalties: profile.stats.totalPenalties + 1,
      },
      penaltyHistory: [
        ...profile.penaltyHistory,
        {
          id: `penalty-${dateKey}-${reason}`,
          date: dateKey,
          xpDeducted: 0,
          reason,
          rankBefore,
          rankAfter: rankBefore,
          skippedByArmor: true,
        },
      ],
    };
  }

  // Tank skip — per WEEK (not month)
  const tankWeekKey = startOfHunterWeekKey(dateKey);
  if (reason === "daily" && profile.shadowArmy.find(s => s.id === "tank")?.arisen && profile.tankSkipWeek !== tankWeekKey) {
    return {
      ...profile,
      penalties: profile.penalties + 1,
      tankSkipWeek: tankWeekKey,
      streak: 0,
      stats: {
        ...profile.stats,
        totalPenalties: profile.stats.totalPenalties + 1,
      },
      penaltyHistory: [
        ...profile.penaltyHistory,
        {
          id: `penalty-${dateKey}-${reason}`,
          date: dateKey,
          xpDeducted: 0,
          reason,
          rankBefore,
          rankAfter: rankBefore,
          skippedByArmor: false,
        },
      ],
    };
  }

  let mitigatedAmount =
    reason === "daily" && hasEquipment(profile, "hunter_coat")
      ? Math.round(baseAmount * 0.8)
      : baseAmount;

  // Iron + other shadow penalty_reduction abilities — multiplicative stacking
  profile.shadowArmy.filter(s => s.arisen).forEach(s => {
    for (const ability of s.abilities) {
      if (ability.type === "penalty_reduction" && reason === "daily") {
        mitigatedAmount = Math.round(mitigatedAmount * (1 - ability.value));
      }
    }
  });
  const deducted = deductHunterXP(profile, mitigatedAmount);
  const rankAfter = getRankState(deducted.totalXP).rank;

  return {
    ...deducted,
    penalties: deducted.penalties + 1,
    streak: reason === "daily" ? 0 : deducted.streak,
    stats: {
      ...deducted.stats,
      totalPenalties: deducted.stats.totalPenalties + 1,
    },
    penaltyHistory: [
      ...deducted.penaltyHistory,
      {
        id: `penalty-${dateKey}-${reason}`,
        date: dateKey,
        xpDeducted: mitigatedAmount,
        reason,
        rankBefore,
        rankAfter,
        skippedByArmor: false,
      },
    ],
  };
}

function resetFullClearanceStreakIfNeeded(profile: HunterProfile, previousDateKey: string) {
  const allDone = profile.dailyMissions.length > 0 && profile.dailyMissions.every((mission) => mission.completedAt);
  if (allDone) {
    const previousClearanceDate = profile.stats.lastFullClearanceDate
      ? new Date(`${profile.stats.lastFullClearanceDate}T00:00:00`)
      : null;
    const currentDate = new Date(`${previousDateKey}T00:00:00`);
    const fullClearanceStreak =
      previousClearanceDate && Math.round((currentDate.getTime() - previousClearanceDate.getTime()) / DAY_IN_MS) === 1
        ? profile.stats.fullClearanceStreak + 1
        : 1;
    return {
      ...profile,
      stats: {
        ...profile.stats,
        fullClearanceStreak,
        lastFullClearanceDate: previousDateKey,
      },
    };
  }

  return {
    ...profile,
    stats: {
      ...profile.stats,
      fullClearanceStreak: 0,
    },
  };
}

export function normalizeHunterProfileForDate(profile: HunterProfile, now = new Date()) {
  const dateKey = toHunterDateKey(now);
  const weekKey = startOfHunterWeekKey(now);
  let nextProfile = applyEquipmentUnlocks(profile);

  if (nextProfile.dailyXPResetDate !== dateKey || nextProfile.missionsLastReset !== dateKey) {
    const previousDateKey = nextProfile.missionsLastReset ?? nextProfile.dailyXPResetDate;
    const allDone = nextProfile.dailyMissions.length > 0 && nextProfile.dailyMissions.every((mission) => mission.completedAt);
    const penaltyAlreadyApplied = previousDateKey
      ? nextProfile.penaltyHistory.some((penalty) => penalty.id === `penalty-${previousDateKey}-daily`)
      : true;

    if (previousDateKey && !allDone && !penaltyAlreadyApplied) {
      nextProfile = applyPenalty(nextProfile, previousDateKey, "daily", 200);
    } else if (previousDateKey && !nextProfile.claimedBonuses.includes(`full-clearance-${previousDateKey}`)) {
      nextProfile = resetFullClearanceStreakIfNeeded(nextProfile, previousDateKey);
    }

    nextProfile = {
      ...nextProfile,
      dailyMissions: createDefaultDailyMissions(dateKey),
      dailyXPEarned: 0,
      dailyXPResetDate: dateKey,
      missionsLastReset: dateKey,
    };
  }

  if (nextProfile.weeklyLastReset !== weekKey) {
    nextProfile = {
      ...nextProfile,
      weeklyMissions: createWeeklyMissions(weekKey),
      weeklyLastReset: weekKey,
    };
  }

  const bossCycleKey = getBossCycleKey(now);
  if (nextProfile.bossWeekResetDate !== bossCycleKey) {
    const previousCycleKey = nextProfile.bossBattle.weekKey;
    const missedBoss =
      !nextProfile.bossBattle.defeated &&
      !nextProfile.bossBattle.missedPenaltyApplied &&
      new Date(nextProfile.bossBattle.availableUntil).getTime() < now.getTime();

    if (missedBoss) {
      nextProfile = applyPenalty(nextProfile, previousCycleKey, "boss", 150);
    }

    nextProfile = {
      ...nextProfile,
      bossBattle: createBossBattle(bossCycleKey),
      weeklyBossDefeated: false,
      bossWeekResetDate: bossCycleKey,
    };
  }

  const rankState = getRankState(nextProfile.totalXP);
  nextProfile = evaluateHunterAchievements(applyEquipmentUnlocks({
    ...nextProfile,
    rank: rankState.rank,
    currentLevelXP: rankState.currentLevelXP,
    stats: {
      ...nextProfile.stats,
      bestStreak: Math.max(nextProfile.stats.bestStreak, nextProfile.streak),
    },
  }));

  return nextProfile;
}

export function syncDailyMissionsWithPlanning(profile: HunterProfile, planningTasks: PlanningTask[], now = new Date()) {
  const dateKey = toHunterDateKey(now);
  const todayTasks = planningTasks.filter((task) => task.date === dateKey);
  const hasProtectedMission = profile.dailyMissions.some(
    (mission) => mission.source === "custom" || mission.userEdited || mission.completedAt,
  );

  if (todayTasks.length === 0 || hasProtectedMission) {
    return profile;
  }

  return {
    ...profile,
    dailyMissions: createPlanningDailyMissions(dateKey, todayTasks),
  };
}

export function getMostProductiveSubject() {
  return "Daily Missions";
}

export function isBossWindowOpen(profile: HunterProfile, now = new Date()) {
  const today = toHunterDateKey(now);
  const start = profile.bossBattle.availableFrom;
  const end = new Date(profile.bossBattle.availableUntil).getTime();
  return today >= start && now.getTime() <= end;
}

export function isBossAvailableToday(profile: HunterProfile, now = new Date()) {
  return isBossWindowOpen(profile, now);
}
