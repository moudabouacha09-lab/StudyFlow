import { Platform } from "react-native";

/** 
 * 🎨 V4 VISUAL IDENTITY 
 */
export const SYSTEM_FONT = Platform.select({
  ios: "Courier New",
  android: "monospace",
  default: "monospace",
});

export const V4_COLORS = {
  systemCyan: "#00e5ff",
  systemBlue: "#4a6cf7",
  xpBlue: "#4a6cf7",
  alertRed: "#ff3b30",
  textLight: "#c8d4ff",
  goalGreen: "#30d158",
  panelBg: "#0d1433",
  darkRed: "#1a0000",
};

export const GLOW_STYLE = {
  borderWidth: 1.5,
  shadowOffset: { width: 0, height: 0 },
  shadowOpacity: 0.9,
  shadowRadius: 12,
  elevation: 15,
};

/** 
 * 🐉 V4 BOSS ROTATION (3-Day Cycle)
 */
export const BOSS_ROTATION = [
  {
    id: "math_monster",
    name: "وحش الرياضيات 📐",
    mission: "حل 3 مواضيع رياضيات باك كاملة في أقل من 3 ساعات",
    durationSeconds: 3 * 3600,
    rewardXP: 400,
    penaltyXP: -150,
  },
  {
    id: "phys_dragon",
    name: "تنين الفيزياء ⚡",
    mission: "حل 3 مواضيع فيزياء باك كاملة في أقل من 3 ساعات",
    durationSeconds: 3 * 3600,
    rewardXP: 400,
    penaltyXP: -150,
  },
  {
    id: "sci_giant",
    name: "عملاق العلوم 🔬",
    mission: "حل موضوع علوم باك كامل (صعب) في أقل من 4.5 ساعة",
    durationSeconds: 4.5 * 3600,
    rewardXP: 500,
    penaltyXP: -150,
  },
  {
    id: "monarch_shadow",
    name: "ملك الظلام 👑",
    mission: "تحدي الحاكم: حل موضوعين من مادتين أساسيتين مختلفتين في 5 ساعات",
    durationSeconds: 5 * 3600,
    rewardXP: 700,
    penaltyXP: -150,
  },
];

export const V4_WEEKLY_CHALLENGES = [
  { id: "ch1", title: "ختم مواد الحفظ 📚", xp: 600, target: 4, desc: "إسلامية + اجتماعيات + فلسفة + عربية" },
  { id: "ch2", title: "ختم مواد الفهم 🧠", xp: 700, target: 3, desc: "رياضيات + فيزياء + علوم" },
  { id: "ch3", title: "فاتح البكالوريات ⚔️", xp: 1000, target: 9, desc: "باكالوريا واحدة لكل مادة من الـ9" },
  { id: "ch4", title: "الصمود الكامل 💎", xp: 500, target: 7, desc: "أنجز 5 مهام يومياً لمدة أسبوع" },
];

/**
 * 🛠️ CORE TYPES
 */
export type HunterRank = "E" | "D" | "C" | "B" | "A" | "S" | "SS" | "SSS";

export type RankState = {
  rank: HunterRank;
  title: string;
  progressPercent: number;
  nextRankXP: number | null;
  definition: {
    borderColor: string;
    badgeTextColor: string;
  };
};

export type HunterMission = {
  id: string;
  title: string;
  subject: string;
  xp: number;
  completedAt: string | null;
  xpAwarded: boolean;
};

export interface HunterProfile {
  rank: HunterRank;
  totalXP: number;
  streak: number;
  lastStudyDate: string | null;
  dailyXPEarned: number;
  dailyXPResetDate: string | null;
  unlockedEquipment: string[];
  bossRotationIndex: number;
  lastBossDate: string | null;
  currentBossDefeated: boolean;
  bossTrophies: any[];
  dailyMissions: HunterMission[];
  weeklyMissions: any[];
  achievements: any[];
  stats: {
    totalMissions: number;
    totalBossesDefeated: number;
    bestStreak: number;
    totalPenalties: number;
    dailyMissionsCompleted: number;
  };
  missionsLastReset: string | null;
  weeklyLastReset: string | null;
}

export const HUNTER_PROFILE_STORAGE_KEY = "hunterProfile";

export const HUNTER_RANKS: Record<HunterRank, { title: string, minXP: number, color: string }> = {
  E: { title: "المبتدئ", minXP: 0, color: "#4a5568" },
  D: { title: "المجتهد", minXP: 800, color: "#38a169" },
  C: { title: "الصاعد", minXP: 2000, color: "#3182ce" },
  B: { title: "الصياد", minXP: 4000, color: "#805ad5" },
  A: { title: "النخبة", minXP: 7000, color: "#d69e2e" },
  S: { title: "ظل النخبة", minXP: 10000, color: "#ff4500" },
  SS: { title: "ملك الباك", minXP: 12500, color: "#ff6b35" },
  SSS: { title: "بطل الباكالوريا 👑", minXP: 15000, color: "#ffffff" },
};

/**
 * 🛠️ EXPORTED LOGIC FUNCTIONS
 */
export function toHunterDateKey(date: Date) {
  return date.toISOString().split('T')[0];
}

export function getRankState(totalXP: number): RankState {
  const ranks = (Object.keys(HUNTER_RANKS) as HunterRank[]);
  const currentRank = [...ranks].reverse().find(r => totalXP >= HUNTER_RANKS[r].minXP) || "E";
  const nextRank = ranks[ranks.indexOf(currentRank) + 1] || null;
  
  const minXP = HUNTER_RANKS[currentRank].minXP;
  const maxXP = nextRank ? HUNTER_RANKS[nextRank].minXP : totalXP + 1000;
  const progress = nextRank ? ((totalXP - minXP) / (maxXP - minXP)) * 100 : 100;

  return {
    rank: currentRank,
    title: HUNTER_RANKS[currentRank].title,
    progressPercent: Math.min(100, Math.max(0, progress)),
    nextRankXP: nextRank ? HUNTER_RANKS[nextRank].minXP : null,
    definition: {
      borderColor: HUNTER_RANKS[currentRank].color,
      badgeTextColor: HUNTER_RANKS[currentRank].color
    }
  };
}

export function calculateAwardedXP(profile: HunterProfile, baseXP: number, source: string): number {
  return baseXP; // Simplified for this fix, can add multipliers later
}

export function addHunterXP(profile: HunterProfile, amount: number): HunterProfile {
  const nextXP = profile.totalXP + amount;
  return { ...profile, totalXP: nextXP, rank: getRankState(nextXP).rank };
}

export function deductHunterXP(profile: HunterProfile, amount: number): HunterProfile {
  const nextXP = Math.max(0, profile.totalXP - amount);
  return { ...profile, totalXP: nextXP, rank: getRankState(nextXP).rank };
}

export function evaluateHunterAchievements(profile: HunterProfile): HunterProfile {
  return profile;
}

export function sanitizeHunterProfile(data: any): HunterProfile {
  const fallback = createDefaultHunterProfile();
  return { ...fallback, ...data };
}

export function startOfHunterWeekKey(date: Date) {
    const d = new Date(date);
    const day = d.getDay(), diff = d.getDate() - day + (day === 0 ? -6:1);
    return new Date(d.setDate(diff)).toISOString().split('T')[0];
}

export function createDefaultHunterProfile(): HunterProfile {
  const now = new Date();
  const dateKey = toHunterDateKey(now);
  return {
    rank: 'E',
    totalXP: 0,
    streak: 0,
    lastStudyDate: null,
    dailyXPEarned: 0,
    dailyXPResetDate: dateKey,
    unlockedEquipment: [],
    bossRotationIndex: 0,
    lastBossDate: dateKey,
    currentBossDefeated: false,
    bossTrophies: [],
    dailyMissions: [],
    weeklyMissions: [],
    achievements: [],
    stats: { totalMissions: 0, totalBossesDefeated: 0, bestStreak: 0, totalPenalties: 0, dailyMissionsCompleted: 0 },
    missionsLastReset: dateKey,
    weeklyLastReset: startOfHunterWeekKey(now),
  };
}