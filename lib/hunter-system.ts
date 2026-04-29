export type HunterRank = "E" | "D" | "C" | "B" | "A" | "S" | "SS" | "SSS";

export type HunterMissionKind = "daily" | "weekly";

export type HunterMissionEvent =
  | "bac_exam"
  | "exercise"
  | "review"
  | "hours"
  | "summary"
  | "streak"
  | "subject_rotation";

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
  icon: string;
  title: string;
  rewardXP: number;
  target: number;
  progress: number;
  completed: boolean;
  completedAt: string | null;
  accentColor: string;
  event: HunterMissionEvent;
  unit: "count" | "hours" | "days";
};

export type HunterBossBattle = {
  id: string;
  weekKey: string;
  name: string;
  rewardXP: number;
  defeated: boolean;
  defeatedAt: string | null;
  availableDate: string;
  badgeName: string;
};

export type HunterStats = {
  totalMissions: number;
  totalHours: number;
  bestStreak: number;
  dailyMissionsCompleted: number;
  weeklyMissionsCompleted: number;
  bossBattlesWon: number;
  bacTopicsCompleted: number;
  dawnStudies: number;
  fullClearanceStreak: number;
  lastFullClearanceDate: string | null;
  allSubjectProgressReady: boolean;
  subjectStudyCounts: Record<string, number>;
  subjectStudyHours: Record<string, number>;
};

export type HunterProfile = {
  rank: HunterRank;
  totalXP: number;
  currentLevelXP: number;
  streak: number;
  lastStudyDate: string | null;
  dailyMissions: HunterMission[];
  missionsLastReset: string | null;
  weeklyMissions: HunterMission[];
  weeklyLastReset: string | null;
  achievements: HunterAchievementId[];
  stats: HunterStats;
  claimedBonuses: string[];
  bossBattle: HunterBossBattle;
  bossBadges: string[];
};

export type RankDefinition = {
  rank: HunterRank;
  title: string;
  thresholdToNext: number | null;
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

export type AchievementDefinition = {
  id: HunterAchievementId;
  icon: string;
  title: string;
  description: string;
};

export const HUNTER_PROFILE_STORAGE_KEY = "hunterProfile";

export const HUNTER_RANKS: RankDefinition[] = [
  {
    rank: "E",
    title: "المبتدئ",
    thresholdToNext: 500,
    borderColor: "#9CA3AF",
    glowColor: "rgba(156, 163, 175, 0.45)",
    badgeTextColor: "#F9FAFB",
  },
  {
    rank: "D",
    title: "المجتهد",
    thresholdToNext: 1500,
    borderColor: "#22C55E",
    glowColor: "rgba(34, 197, 94, 0.55)",
    badgeTextColor: "#ECFDF5",
  },
  {
    rank: "C",
    title: "المقاتل",
    thresholdToNext: 3000,
    borderColor: "#38BDF8",
    glowColor: "rgba(56, 189, 248, 0.55)",
    badgeTextColor: "#EFF6FF",
  },
  {
    rank: "B",
    title: "الصياد",
    thresholdToNext: 6000,
    borderColor: "#A855F7",
    glowColor: "rgba(168, 85, 247, 0.6)",
    badgeTextColor: "#FAF5FF",
  },
  {
    rank: "A",
    title: "النخبة",
    thresholdToNext: 10000,
    borderColor: "#FACC15",
    glowColor: "rgba(250, 204, 21, 0.62)",
    badgeTextColor: "#FEFCE8",
  },
  {
    rank: "S",
    title: "الظل الصاعد",
    thresholdToNext: 15000,
    borderColor: "#EF4444",
    glowColor: "rgba(239, 68, 68, 0.58)",
    badgeTextColor: "#FEF2F2",
  },
  {
    rank: "SS",
    title: "ملك الظلال",
    thresholdToNext: 25000,
    borderColor: "#67E8F9",
    glowColor: "rgba(192, 132, 252, 0.7)",
    badgeTextColor: "#F8FAFC",
  },
  {
    rank: "SSS",
    title: "بطل الباكالوريا 👑",
    thresholdToNext: null,
    borderColor: "#F8FAFC",
    glowColor: "rgba(255, 255, 255, 0.75)",
    badgeTextColor: "#FFFFFF",
  },
];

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

const DAILY_MISSION_TEMPLATES: Array<Omit<HunterMission, "id" | "kind" | "progress" | "completed" | "completedAt">> = [
  {
    icon: "⚔️",
    title: "أكمل موضوع باك كامل في الفيزياء",
    rewardXP: 150,
    target: 1,
    accentColor: "#6366F1",
    event: "bac_exam",
    unit: "count",
  },
  {
    icon: "📐",
    title: "حل 3 تمارين في الرياضيات",
    rewardXP: 100,
    target: 3,
    accentColor: "#F59E0B",
    event: "exercise",
    unit: "count",
  },
  {
    icon: "🔬",
    title: "راجع وحدة كاملة في العلوم",
    rewardXP: 120,
    target: 1,
    accentColor: "#14B8A6",
    event: "review",
    unit: "count",
  },
  {
    icon: "⏱️",
    title: "ادرس 4 ساعات متواصلة اليوم",
    rewardXP: 200,
    target: 4,
    accentColor: "#A855F7",
    event: "hours",
    unit: "hours",
  },
  {
    icon: "📝",
    title: "اكتب ملخصاً لدرس قبل النوم",
    rewardXP: 80,
    target: 1,
    accentColor: "#38BDF8",
    event: "summary",
    unit: "count",
  },
];

const WEEKLY_MISSION_TEMPLATES: Array<Omit<HunterMission, "id" | "kind" | "progress" | "completed" | "completedAt">> = [
  {
    icon: "🏆",
    title: "أكمل 10 مواضيع باك هذا الأسبوع",
    rewardXP: 500,
    target: 10,
    accentColor: "#FACC15",
    event: "bac_exam",
    unit: "count",
  },
  {
    icon: "💪",
    title: "لا تقطع الـ streak هذا الأسبوع",
    rewardXP: 300,
    target: 7,
    accentColor: "#EF4444",
    event: "streak",
    unit: "days",
  },
  {
    icon: "🧠",
    title: "راجع كل المواد مرة واحدة",
    rewardXP: 400,
    target: 1,
    accentColor: "#22C55E",
    event: "subject_rotation",
    unit: "count",
  },
];

const BOSS_NAMES = [
  "وحش الميكانيك ⚙️",
  "تنين الرياضيات 🐉",
  "عملاق العلوم 🔬",
] as const;

const DAY_IN_MS = 86400000;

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

function isHunterRank(value: string): value is HunterRank {
  return HUNTER_RANKS.some((definition) => definition.rank === value);
}

function isAchievementId(value: string): value is HunterAchievementId {
  return HUNTER_ACHIEVEMENTS.some((achievement) => achievement.id === value);
}

function isMissionEvent(value: string): value is HunterMissionEvent {
  return [
    "bac_exam",
    "exercise",
    "review",
    "hours",
    "summary",
    "streak",
    "subject_rotation",
  ].includes(value);
}

function isMissionUnit(value: string): value is HunterMission["unit"] {
  return ["count", "hours", "days"].includes(value);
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
  return `${days}d ${hours}h ${minutes}m ${seconds}s`;
}

export function getRankState(totalXP: number): RankState {
  const safeTotal = Math.max(0, Math.floor(totalXP));
  let rankStartXP = 0;

  for (let index = 0; index < HUNTER_RANKS.length; index += 1) {
    const definition = HUNTER_RANKS[index];
    const threshold = definition.thresholdToNext;
    const isFinalRank = threshold == null;

    if (isFinalRank || safeTotal < rankStartXP + threshold) {
      const currentLevelXP = safeTotal - rankStartXP;
      const progressPercent = threshold == null ? 100 : clamp((currentLevelXP / threshold) * 100, 0, 100);

      return {
        rank: definition.rank,
        title: definition.title,
        currentLevelXP,
        nextLevelXP: threshold,
        progressPercent,
        totalXPForRankStart: rankStartXP,
        totalXPForNextRank: threshold == null ? null : rankStartXP + threshold,
        definition,
      };
    }

    rankStartXP += threshold;
  }

  const finalDefinition = HUNTER_RANKS[HUNTER_RANKS.length - 1];
  return {
    rank: finalDefinition.rank,
    title: finalDefinition.title,
    currentLevelXP: 0,
    nextLevelXP: null,
    progressPercent: 100,
    totalXPForRankStart: rankStartXP,
    totalXPForNextRank: null,
    definition: finalDefinition,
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

export function createDailyMissions(dateKey: string): HunterMission[] {
  return DAILY_MISSION_TEMPLATES.map((template, index) => ({
    ...template,
    id: `daily-${dateKey}-${index + 1}`,
    kind: "daily",
    progress: 0,
    completed: false,
    completedAt: null,
  }));
}

export function createWeeklyMissions(weekKey: string): HunterMission[] {
  return WEEKLY_MISSION_TEMPLATES.map((template, index) => ({
    ...template,
    id: `weekly-${weekKey}-${index + 1}`,
    kind: "weekly",
    progress: 0,
    completed: false,
    completedAt: null,
  }));
}

export function createBossBattle(weekKey: string): HunterBossBattle {
  const hash = weekKey.split("").reduce((total, character) => total + character.charCodeAt(0), 0);
  const bossName = BOSS_NAMES[hash % BOSS_NAMES.length];
  const monday = new Date(`${weekKey}T00:00:00`);
  const friday = new Date(monday);
  friday.setDate(friday.getDate() + 4);

  return {
    id: `red-gate-${weekKey}`,
    weekKey,
    name: bossName,
    rewardXP: 300,
    defeated: false,
    defeatedAt: null,
    availableDate: toHunterDateKey(friday),
    badgeName: `Red Gate: ${bossName}`,
  };
}

export function createDefaultHunterProfile(now = new Date()): HunterProfile {
  const dateKey = toHunterDateKey(now);
  const weekKey = startOfHunterWeekKey(now);
  const rankState = getRankState(0);

  return {
    rank: rankState.rank,
    totalXP: 0,
    currentLevelXP: rankState.currentLevelXP,
    streak: 0,
    lastStudyDate: null,
    dailyMissions: createDailyMissions(dateKey),
    missionsLastReset: dateKey,
    weeklyMissions: createWeeklyMissions(weekKey),
    weeklyLastReset: weekKey,
    achievements: [],
    stats: {
      totalMissions: 0,
      totalHours: 0,
      bestStreak: 0,
      dailyMissionsCompleted: 0,
      weeklyMissionsCompleted: 0,
      bossBattlesWon: 0,
      bacTopicsCompleted: 0,
      dawnStudies: 0,
      fullClearanceStreak: 0,
      lastFullClearanceDate: null,
      allSubjectProgressReady: false,
      subjectStudyCounts: {},
      subjectStudyHours: {},
    },
    claimedBonuses: [],
    bossBattle: createBossBattle(weekKey),
    bossBadges: [],
  };
}

function sanitizeMission(rawMission: unknown, fallback: HunterMission): HunterMission {
  const mission = asObject(rawMission);
  if (!mission) {
    return fallback;
  }

  const event = asString(mission.event, fallback.event);
  const unit = asString(mission.unit, fallback.unit);
  const target = Math.max(1, asNumber(mission.target, fallback.target));
  const progress = clamp(asNumber(mission.progress, fallback.progress), 0, target);

  return {
    id: asString(mission.id, fallback.id),
    kind: asString(mission.kind, fallback.kind) === "weekly" ? "weekly" : "daily",
    icon: asString(mission.icon, fallback.icon),
    title: asString(mission.title, fallback.title),
    rewardXP: Math.max(0, asNumber(mission.rewardXP, fallback.rewardXP)),
    target,
    progress,
    completed: asBoolean(mission.completed, progress >= target),
    completedAt: asString(mission.completedAt) || null,
    accentColor: asString(mission.accentColor, fallback.accentColor),
    event: isMissionEvent(event) ? event : fallback.event,
    unit: isMissionUnit(unit) ? unit : fallback.unit,
  };
}

function sanitizeMissionList(
  rawMissions: unknown,
  fallbackMissions: HunterMission[],
  kind: HunterMissionKind,
) {
  const rawList = asArray(rawMissions);
  return fallbackMissions.map((fallback, index) => {
    const sanitized = sanitizeMission(rawList[index], fallback);
    return {
      ...sanitized,
      kind,
    };
  });
}

function sanitizeStats(rawStats: unknown): HunterStats {
  const stats = asObject(rawStats);
  const subjectStudyCounts = asObject(stats?.subjectStudyCounts) ?? {};
  const subjectStudyHours = asObject(stats?.subjectStudyHours) ?? {};

  return {
    totalMissions: Math.max(0, asNumber(stats?.totalMissions, 0)),
    totalHours: Math.max(0, asNumber(stats?.totalHours, 0)),
    bestStreak: Math.max(0, asNumber(stats?.bestStreak, 0)),
    dailyMissionsCompleted: Math.max(0, asNumber(stats?.dailyMissionsCompleted, 0)),
    weeklyMissionsCompleted: Math.max(0, asNumber(stats?.weeklyMissionsCompleted, 0)),
    bossBattlesWon: Math.max(0, asNumber(stats?.bossBattlesWon, 0)),
    bacTopicsCompleted: Math.max(0, asNumber(stats?.bacTopicsCompleted, 0)),
    dawnStudies: Math.max(0, asNumber(stats?.dawnStudies, 0)),
    fullClearanceStreak: Math.max(0, asNumber(stats?.fullClearanceStreak, 0)),
    lastFullClearanceDate: asString(stats?.lastFullClearanceDate) || null,
    allSubjectProgressReady: asBoolean(stats?.allSubjectProgressReady, false),
    subjectStudyCounts: Object.fromEntries(
      Object.entries(subjectStudyCounts)
        .filter(([key]) => key.trim().length > 0)
        .map(([key, value]) => [key, Math.max(0, asNumber(value, 0))]),
    ),
    subjectStudyHours: Object.fromEntries(
      Object.entries(subjectStudyHours)
        .filter(([key]) => key.trim().length > 0)
        .map(([key, value]) => [key, Math.max(0, asNumber(value, 0))]),
    ),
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
    name: asString(boss.name, fallbackBoss.name),
    rewardXP: Math.max(0, asNumber(boss.rewardXP, fallbackBoss.rewardXP)),
    defeated: asBoolean(boss.defeated, fallbackBoss.defeated),
    defeatedAt: asString(boss.defeatedAt) || null,
    availableDate: asString(boss.availableDate, fallbackBoss.availableDate),
    badgeName: asString(boss.badgeName, fallbackBoss.badgeName),
  };
}

export function sanitizeHunterProfile(rawProfile: unknown, now = new Date()): HunterProfile {
  const fallback = createDefaultHunterProfile(now);
  const profile = asObject(rawProfile);

  if (!profile) {
    return fallback;
  }

  const totalXP = Math.max(0, Math.floor(asNumber(profile.totalXP, fallback.totalXP)));
  const rankState = getRankState(totalXP);
  const rawRank = asString(profile.rank, rankState.rank);
  const achievements = Array.from(
    new Set(
      asArray(profile.achievements)
        .map((value) => asString(value))
        .filter(isAchievementId),
    ),
  );

  return normalizeHunterProfileForDate(
    {
      rank: isHunterRank(rawRank) ? rankState.rank : fallback.rank,
      totalXP,
      currentLevelXP: rankState.currentLevelXP,
      streak: Math.max(0, asNumber(profile.streak, fallback.streak)),
      lastStudyDate: asString(profile.lastStudyDate) || null,
      dailyMissions: sanitizeMissionList(
        profile.dailyMissions,
        fallback.dailyMissions,
        "daily",
      ),
      missionsLastReset: asString(profile.missionsLastReset) || fallback.missionsLastReset,
      weeklyMissions: sanitizeMissionList(
        profile.weeklyMissions,
        fallback.weeklyMissions,
        "weekly",
      ),
      weeklyLastReset: asString(profile.weeklyLastReset) || fallback.weeklyLastReset,
      achievements,
      stats: sanitizeStats(profile.stats),
      claimedBonuses: Array.from(
        new Set(asArray(profile.claimedBonuses).map((value) => asString(value)).filter(Boolean)),
      ),
      bossBattle: sanitizeBossBattle(profile.bossBattle, fallback.bossBattle),
      bossBadges: Array.from(
        new Set(asArray(profile.bossBadges).map((value) => asString(value)).filter(Boolean)),
      ),
    },
    now,
  );
}

export function normalizeHunterProfileForDate(profile: HunterProfile, now = new Date()) {
  const dateKey = toHunterDateKey(now);
  const weekKey = startOfHunterWeekKey(now);
  const rankState = getRankState(profile.totalXP);
  const nextProfile: HunterProfile = {
    ...profile,
    rank: rankState.rank,
    currentLevelXP: rankState.currentLevelXP,
    stats: {
      ...profile.stats,
      bestStreak: Math.max(profile.stats.bestStreak, profile.streak),
    },
  };

  if (nextProfile.missionsLastReset !== dateKey) {
    nextProfile.dailyMissions = createDailyMissions(dateKey);
    nextProfile.missionsLastReset = dateKey;
  }

  if (nextProfile.weeklyLastReset !== weekKey) {
    nextProfile.weeklyMissions = createWeeklyMissions(weekKey);
    nextProfile.weeklyLastReset = weekKey;
  }

  if (nextProfile.bossBattle.weekKey !== weekKey) {
    nextProfile.bossBattle = createBossBattle(weekKey);
  }

  return evaluateHunterAchievements(nextProfile);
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

export function addSubjectStudyStats(
  profile: HunterProfile,
  subjectName: string | null | undefined,
  hours: number,
) {
  const normalizedSubject = subjectName?.trim();
  const safeHours = Math.max(0, hours);

  if (!normalizedSubject) {
    return {
      ...profile,
      stats: {
        ...profile.stats,
        totalHours: Number((profile.stats.totalHours + safeHours).toFixed(2)),
      },
    };
  }

  return {
    ...profile,
    stats: {
      ...profile.stats,
      totalHours: Number((profile.stats.totalHours + safeHours).toFixed(2)),
      subjectStudyCounts: {
        ...profile.stats.subjectStudyCounts,
        [normalizedSubject]: (profile.stats.subjectStudyCounts[normalizedSubject] ?? 0) + 1,
      },
      subjectStudyHours: {
        ...profile.stats.subjectStudyHours,
        [normalizedSubject]: Number(
          ((profile.stats.subjectStudyHours[normalizedSubject] ?? 0) + safeHours).toFixed(2),
        ),
      },
    },
  };
}

export function advanceMissionsByEvent(
  missions: HunterMission[],
  event: HunterMissionEvent,
  amount: number,
  completedAt: string,
) {
  let completedCount = 0;
  const nextMissions = missions.map((mission) => {
    if (mission.completed || mission.event !== event) {
      return mission;
    }

    const nextProgress = clamp(mission.progress + amount, 0, mission.target);
    const completed = nextProgress >= mission.target;

    if (completed) {
      completedCount += 1;
    }

    return {
      ...mission,
      progress: nextProgress,
      completed,
      completedAt: completed ? completedAt : null,
    };
  });

  return {
    missions: nextMissions,
    completedCount,
    xpReward: nextMissions.reduce((total, mission, index) => {
      const previous = missions[index];
      return total + (!previous.completed && mission.completed ? mission.rewardXP : 0);
    }, 0),
  };
}

export function completeMissionListItem(
  missions: HunterMission[],
  missionId: string,
  completedAt: string,
): { missions: HunterMission[]; completedMission: HunterMission | null } {
  let completedMission: HunterMission | null = null;
  const nextMissions = missions.map((mission) => {
    if (mission.id !== missionId || mission.completed) {
      return mission;
    }

    completedMission = {
      ...mission,
      progress: mission.target,
      completed: true,
      completedAt,
    };

    return completedMission;
  });

  return {
    missions: nextMissions,
    completedMission,
  };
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

export function evaluateFullClearance(profile: HunterProfile, now = new Date()) {
  const dateKey = toHunterDateKey(now);
  const bonusKey = `daily-full-clearance-${dateKey}`;
  const allDailyDone =
    profile.dailyMissions.length === 5 && profile.dailyMissions.every((mission) => mission.completed);

  if (!allDailyDone || profile.claimedBonuses.includes(bonusKey)) {
    return {
      profile,
      bonusAwarded: false,
      bonusXP: 0,
    };
  }

  const previousDate = profile.stats.lastFullClearanceDate
    ? new Date(`${profile.stats.lastFullClearanceDate}T00:00:00`)
    : null;
  const today = new Date(`${dateKey}T00:00:00`);
  const fullClearanceStreak =
    previousDate && Math.round((today.getTime() - previousDate.getTime()) / DAY_IN_MS) === 1
      ? profile.stats.fullClearanceStreak + 1
      : 1;

  return {
    profile: addHunterXP(
      {
        ...profile,
        claimedBonuses: [...profile.claimedBonuses, bonusKey],
        stats: {
          ...profile.stats,
          fullClearanceStreak,
          lastFullClearanceDate: dateKey,
        },
      },
      100,
    ),
    bonusAwarded: true,
    bonusXP: 100,
  };
}

export function evaluateHunterAchievements(profile: HunterProfile): HunterProfile {
  const earned = new Set(profile.achievements);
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
  if (profile.stats.dawnStudies >= 5) {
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
    achievements: Array.from(earned),
  };
}

export function getMostProductiveSubject(profile: HunterProfile) {
  const entries = Object.entries(profile.stats.subjectStudyHours);
  if (entries.length === 0) {
    return "غير محدد";
  }

  return entries.sort((left, right) => right[1] - left[1])[0][0];
}

export function isBossAvailableToday(profile: HunterProfile, now = new Date()) {
  return toHunterDateKey(now) === profile.bossBattle.availableDate;
}
