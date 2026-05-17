import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
} from "expo-audio";
import * as Haptics from "expo-haptics";
import {
  Animated,
  AppState,
  Easing,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";

import { usePlanning } from "@/app/context/planning-context";
import { loadJsonStorage, saveJsonStorage } from "@/lib/offline/async-storage";
import { playSystemSoundGlobal, preloadSystemSound } from "@/lib/use-system-sound";
import {
  ACHIEVEMENT_XP_REWARD,
  COIN_REWARDS,
  DAILY_MISSION_COUNT,
  HUNTER_ACHIEVEMENTS,
  HUNTER_EQUIPMENT,
  HUNTER_PROFILE_STORAGE_KEY,
  SKILL_POINTS_DAILY,
  addHunterXP,
  addHunterCoins,
  calculateAwardedXP,
  canDeleteMission,
  compareRanks,
  createDefaultHunterProfile,
  deductHunterXP,
  evaluateHunterAchievements,
  formatBossTimer,
  getDailyXPCap,
  getMissionMetaForSubject,
  getRankState,
  hasEquipment,
  isBossWindowOpen,
  normalizeHunterProfileForDate,
  sanitizeHunterProfile,
  syncDailyMissionsWithPlanning,
  toHunterDateKey,
  updateHunterStreak,
  type HunterMission,
  type HunterPenaltyRecord,
  type HunterProfile,
  type HunterRank,
  type LegendaryWeaponId,
  type RankState,
  type ShadowSoldierId,
  type SkillId,
  EXTRA_GATE_TEMPLATES,
  type ExtraGate,
  type ExtraGateRank,
  LEGENDARY_WEAPONS,
  SHADOW_ARMY_DEFINITIONS,
  deductHunterCoins,
  createExtraGate,
} from "@/lib/hunter-system";
import { BAC_MASTER_PLAN, BAC_MASTER_PLAN_START } from "@/lib/bac-master-plan";
import { Fonts } from "@/lib/_core/theme";

type XPBurst = {
  id: string;
  amount: number;
  label: string;
};

type RankBurst = {
  id: string;
  rank: HunterRank;
  direction: "up" | "down";
};

type UnlockBurst = {
  id: string;
  title: string;
  subtitle: string;
};

type PenaltyBurst = {
  id: string;
  record: HunterPenaltyRecord;
};

type HunterProfileSummary = {
  rankState: RankState;
  achievementsEarned: number;
  achievementTotal: number;
  dailyXPCap: number;
  dailyXPRemaining: number;
  equipmentMultiplierLabel: string;
};

type AriseOverlayState = {
  visible: boolean;
  shadow: (typeof SHADOW_ARMY_DEFINITIONS)[number] | null;
};

type HunterContextType = {
  isReady: boolean;
  profile: HunterProfile;
  summary: HunterProfileSummary;
  ariseOverlay: AriseOverlayState;
  setAriseOverlay: (state: AriseOverlayState) => void;
  dismissAriseOverlay: () => void;
  completeDailyMission: (missionId: string) => Promise<void>;
  updateDailyMission: (
    missionId: string,
    updates: { title: string; xp: number; subject: string },
  ) => Promise<void>;
  addDailyMission: () => Promise<void>;
  deleteDailyMission: (missionId: string) => Promise<void>;
  completeWeeklyMission: (missionId: string) => Promise<void>;
  advanceWeeklyMission: (missionId: string, amount?: number) => Promise<void>;
  enterExtraGate: (gateId: string) => Promise<void>;
  completeExtraGate: (gateId: string) => Promise<void>;
  startBossBattle: () => Promise<void>;
  defeatBoss: () => Promise<void>;
  enterRedGate: () => void;
  redGateVideoVisible: boolean;
  onRedGateVideoFinish: () => void;
  shadowVideoVisible: ShadowSoldierId | null;
  onShadowVideoFinish: () => void;
  recordEarlyStudyLog: (createdAt?: Date) => Promise<void>;
  syncSubjectProgressAchievement: (allSubjectsReady: boolean) => Promise<void>;
  resetTodayDailyMissions: () => Promise<void>;
  resetHunterAchievementsAndTrophies: () => Promise<void>;
  resetFullHunterProfile: () => Promise<void>;
  ariseShadow: (soldierId: ShadowSoldierId) => Promise<void>;
  upgradeSkill: (skillId: SkillId) => Promise<void>;
  purchaseLegendaryWeapon: (weaponId: LegendaryWeaponId) => Promise<void>;
  sellWeapon: (weaponId: LegendaryWeaponId) => Promise<void>;
  sellShadow: (soldierId: ShadowSoldierId) => Promise<void>;
};

const HunterContext = createContext<HunterContextType | undefined>(undefined);

function createEventId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const SHADOW_VIDEOS: Partial<Record<ShadowSoldierId, true>> = {
  igris: true,
  greed: true,
  beru: true,
  bellion: true,
};

function includesBacTopic(value: string) {
  const normalized = value.toLowerCase();
  return value.includes("باك") || normalized.includes("bac");
}

function getUnlockedEquipmentDiff(before: HunterProfile, after: HunterProfile) {
  return after.unlockedEquipment.filter((equipmentId) => !before.unlockedEquipment.includes(equipmentId));
}

function getPenaltyDiff(before: HunterProfile, after: HunterProfile) {
  const beforeIds = new Set(before.penaltyHistory.map((penalty) => penalty.id));
  return after.penaltyHistory.filter((penalty) => !beforeIds.has(penalty.id));
}

function getAchievementRewardIds(profile: HunterProfile) {
  return profile.achievements.filter(
    (achievementId) => !profile.claimedAchievementRewards.includes(achievementId),
  );
}

function awardXP(
  profile: HunterProfile,
  baseXP: number,
  source: "daily" | "weekly" | "boss" | "achievement",
  event?: string
) {
  const awardedXP = calculateAwardedXP(profile, baseXP, source, event);
  let nextProfile = addHunterXP(profile, awardedXP);
  if (source === "daily") {
    nextProfile = {
      ...nextProfile,
      dailyXPEarned: nextProfile.dailyXPEarned + awardedXP,
    };
  }
  return {
    profile: nextProfile,
    awardedXP,
  };
}

function applyAchievementRewards(profile: HunterProfile) {
  let nextProfile = evaluateHunterAchievements(profile);
  let totalAwarded = 0;
  let rewardIds = getAchievementRewardIds(nextProfile);

  while (rewardIds.length > 0) {
    const rewardXP = rewardIds.length * ACHIEVEMENT_XP_REWARD;
    const result = awardXP(nextProfile, rewardXP, "achievement");
    totalAwarded += result.awardedXP;
    nextProfile = evaluateHunterAchievements({
      ...result.profile,
      claimedAchievementRewards: [
        ...result.profile.claimedAchievementRewards,
        ...rewardIds,
      ],
    });
    rewardIds = getAchievementRewardIds(nextProfile);
  }

  return {
    profile: nextProfile,
    awardedXP: totalAwarded,
  };
}

function syncUnlockedEquipment(profile: HunterProfile) {
  const unlocked = HUNTER_EQUIPMENT
    .filter((equipment) => profile.totalXP >= equipment.unlockedAt)
    .map((equipment) => equipment.id);
  const nextUnlocked = Array.from(new Set([...profile.unlockedEquipment, ...unlocked]));
  const latestByType = (type: "weapon" | "armor" | "artifact") =>
    [...HUNTER_EQUIPMENT]
      .filter((equipment) => equipment.type === type && nextUnlocked.includes(equipment.id))
      .sort((left, right) => right.unlockedAt - left.unlockedAt)[0]?.id ?? null;

  return {
    ...profile,
    unlockedEquipment: nextUnlocked,
    equippedWeapon: latestByType("weapon"),
    equippedArmor: latestByType("armor"),
    equippedArtifact: latestByType("artifact"),
  };
}

function finalizeProfile(profile: HunterProfile, now: Date) {
  const normalized = normalizeHunterProfileForDate(profile, now);
  const achievementResult = applyAchievementRewards(normalized);
  const finalProfile = syncUnlockedEquipment(
    normalizeHunterProfileForDate(achievementResult.profile, now),
  );

  return {
    profile: finalProfile,
    achievementXP: achievementResult.awardedXP,
  };
}

function advanceWeeklyProgress(profile: HunterProfile, eventId: string, amount: number, now: Date) {
  let weeklyXP = 0;
  let nextProfile = {
    ...profile,
    weeklyMissions: profile.weeklyMissions.map((mission) => {
      if (mission.id !== eventId && mission.event !== eventId) {
        return mission;
      }
      if (mission.completedAt) {
        return mission;
      }
      const progress = Math.min(mission.target, mission.progress + amount);
      const completed = progress >= mission.target;
      if (completed && !mission.xpAwarded) {
        weeklyXP += mission.xp;
      }
      return {
        ...mission,
        progress,
        completedAt: completed ? now.toISOString() : null,
        xpAwarded: completed ? true : mission.xpAwarded,
      };
    }),
  };

  if (weeklyXP > 0) {
    const result = awardXP(nextProfile, weeklyXP, "weekly");
    nextProfile = {
      ...result.profile,
      stats: {
        ...result.profile.stats,
        totalMissions: result.profile.stats.totalMissions + 1,
        weeklyMissionsCompleted: result.profile.stats.weeklyMissionsCompleted + 1,
      },
    };
    return {
      profile: nextProfile,
      awardedXP: result.awardedXP,
    };
  }

  return {
    profile: nextProfile,
    awardedXP: 0,
  };
}

function syncWeeklyStreak(profile: HunterProfile, now: Date) {
  const streakMission = profile.weeklyMissions.find((mission) => mission.event === "weekly_streak");
  if (!streakMission || streakMission.completedAt) {
    return { profile, awardedXP: 0 };
  }
  return advanceWeeklyProgress(
    {
      ...profile,
      weeklyMissions: profile.weeklyMissions.map((mission) =>
        mission.event === "weekly_streak"
          ? { ...mission, progress: Math.min(profile.streak, mission.target) }
          : mission,
      ),
    },
    "weekly_streak",
    0,
    now,
  );
}

function markDailyMissionComplete(profile: HunterProfile, missionId: string, now: Date) {
  const mission = profile.dailyMissions.find((entry) => entry.id === missionId);
  if (!mission || mission.completedAt) {
    return {
      profile,
      awardedXP: 0,
    };
  }

  const baseXP = mission.event === "early" && hasEquipment(profile, "system_watch")
    ? mission.xp + 10
    : mission.xp;
  const xpResult = awardXP(profile, baseXP, "daily", mission.event);
  let nextProfile = {
    ...addHunterCoins(xpResult.profile, mission.coins || 0),
    dailyMissions: xpResult.profile.dailyMissions.map((entry) =>
      entry.id === missionId
        ? {
            ...entry,
            completedAt: now.toISOString(),
            xpAwarded: true,
          }
        : entry,
    ),
    stats: {
      ...xpResult.profile.stats,
      totalMissions: xpResult.profile.stats.totalMissions + 1,
      dailyMissionsCompleted: xpResult.profile.stats.dailyMissionsCompleted + 1,
      bacTopicsCompleted:
        includesBacTopic(mission.title) || ["maths", "physics", "science"].includes(mission.event)
          ? xpResult.profile.stats.bacTopicsCompleted + 1
          : xpResult.profile.stats.bacTopicsCompleted,
      earlyMorningCount:
        mission.event === "early"
          ? xpResult.profile.stats.earlyMorningCount + 1
          : xpResult.profile.stats.earlyMorningCount,
    },
  };
  let totalAwarded = xpResult.awardedXP;

  if (includesBacTopic(mission.title) || ["maths", "physics", "science"].includes(mission.event)) {
    const weeklyBacConqueror = advanceWeeklyProgress(nextProfile, "weekly_bac_conqueror", 1, now);
    nextProfile = weeklyBacConqueror.profile;
    totalAwarded += weeklyBacConqueror.awardedXP;
  }

  if (["maths", "physics", "science"].includes(mission.event)) {
    const weeklyLogic = advanceWeeklyProgress(nextProfile, "weekly_logic", 1, now);
    nextProfile = weeklyLogic.profile;
    totalAwarded += weeklyLogic.awardedXP;
  }

  if (["humanities", "languages"].includes(mission.event)) {
    const weeklyMemo = advanceWeeklyProgress(nextProfile, "weekly_memo", 1, now);
    nextProfile = weeklyMemo.profile;
    totalAwarded += weeklyMemo.awardedXP;
  }

  const allDailyDone = nextProfile.dailyMissions.every((entry) => entry.completedAt);
  const clearanceKey = `full-clearance-${toHunterDateKey(now)}`;
  if (allDailyDone && !nextProfile.claimedBonuses.includes(clearanceKey)) {
    nextProfile = updateHunterStreak(nextProfile, now);
    const previousClearanceDate = nextProfile.stats.lastFullClearanceDate
      ? new Date(`${nextProfile.stats.lastFullClearanceDate}T00:00:00`)
      : null;
    const today = new Date(`${toHunterDateKey(now)}T00:00:00`);
    const fullClearanceStreak =
      previousClearanceDate &&
      Math.round((today.getTime() - previousClearanceDate.getTime()) / 86400000) === 1
        ? nextProfile.stats.fullClearanceStreak + 1
        : 1;

    // Bellion full_clearance_multiplier ability
    let clearMultiplier = 1;
    nextProfile.shadowArmy.filter(s => s.arisen).forEach(s => {
      for (const ability of s.abilities) {
        if (ability.type === "full_clearance_multiplier") clearMultiplier = ability.value;
      }
    });

    nextProfile = {
      ...nextProfile,
      claimedBonuses: [...nextProfile.claimedBonuses, clearanceKey],
      coins: nextProfile.coins + Math.round(COIN_REWARDS.fullClearance * clearMultiplier),
      skillPoints: nextProfile.skillPoints + Math.round(SKILL_POINTS_DAILY * clearMultiplier),
      stats: {
        ...nextProfile.stats,
        fullClearanceStreak,
        lastFullClearanceDate: toHunterDateKey(now),
      },
    };

    if (hasEquipment(nextProfile, "monarch_robe")) {
      const robeBonus = awardXP(nextProfile, 50, "daily");
      nextProfile = robeBonus.profile;
      totalAwarded += robeBonus.awardedXP;
    }

    const weeklyStreak = syncWeeklyStreak(nextProfile, now);
    nextProfile = weeklyStreak.profile;
    totalAwarded += weeklyStreak.awardedXP;

    const completedMissionCount = nextProfile.dailyMissions.filter((e) => e.completedAt).length;
    if (completedMissionCount >= DAILY_MISSION_COUNT) {
      const weeklyPersistence = advanceWeeklyProgress(nextProfile, "weekly_persistence", 1, now);
      nextProfile = weeklyPersistence.profile;
      totalAwarded += weeklyPersistence.awardedXP;
    }
  }

  return {
    profile: nextProfile,
    awardedXP: totalAwarded,
  };
}

type SystemCue =
  | "boss_start"
  | "boss_clear"
  | "daily_clear"
  | "rank_up"
  | "shadow_arise";

const SYSTEM_SOUND_ASSETS: Record<SystemCue, number> = {
  boss_start: require("../../assets/sounds/Hearbeat.mp3"),
  boss_clear: require("../../assets/sounds/levelup.mp3"),
  daily_clear: require("../../assets/sounds/sword-slash.mp3"),
  rank_up: require("../../assets/sounds/levelup.mp3"),
  shadow_arise: require("../../assets/sounds/arise.mp3"),
};

let sharedSystemAudioPlayer: AudioPlayer | null = null;
let sharedSystemAudioCue: SystemCue | null = null;
let dungeonAmbientPlayer: AudioPlayer | null = null;

function getSystemAudioPlayer(cue: SystemCue) {
  if (!sharedSystemAudioPlayer) {
    sharedSystemAudioPlayer = createAudioPlayer(SYSTEM_SOUND_ASSETS[cue], {
      keepAudioSessionActive: false,
      updateInterval: 250,
    });
    sharedSystemAudioCue = cue;
    return sharedSystemAudioPlayer;
  }

  if (sharedSystemAudioCue !== cue) {
    sharedSystemAudioPlayer.replace(SYSTEM_SOUND_ASSETS[cue]);
    sharedSystemAudioCue = cue;
  }

  return sharedSystemAudioPlayer;
}

async function playSystemSound(cue: SystemCue) {
  try {
    if (Platform.OS === "web") {
      return;
    }

    await setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: false,
      shouldPlayInBackground: false,
      interruptionMode: "duckOthers",
      shouldRouteThroughEarpiece: false,
    });

    const player = getSystemAudioPlayer(cue);
    await player.seekTo(0);
    player.play();
  } catch {
    return;
  }
}

async function startDungeonAmbient() {
  try {
    if (Platform.OS === "web" || dungeonAmbientPlayer) {
      return;
    }

    await setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: false,
      shouldPlayInBackground: false,
      interruptionMode: "duckOthers",
      shouldRouteThroughEarpiece: false,
    });

    dungeonAmbientPlayer = createAudioPlayer(
      require("../../assets/sounds/dungeon-ambient.mp3"),
      {
        keepAudioSessionActive: false,
        updateInterval: 500,
      },
    );
    dungeonAmbientPlayer.loop = true;
    dungeonAmbientPlayer.volume = 0.4;
    dungeonAmbientPlayer.play();
  } catch (e) {
    console.warn("[DungeonAmbient] Error:", e);
  }
}

async function stopDungeonAmbient() {
  try {
    dungeonAmbientPlayer?.pause();
    dungeonAmbientPlayer?.remove();
  } catch {
    return;
  } finally {
    dungeonAmbientPlayer = null;
  }
}

function isExtraGateExpired(gate: ExtraGate, now: Date) {
  if (gate.completedAt || !gate.expiresAt) {
    return false;
  }

  return new Date(gate.expiresAt).getTime() <= now.getTime();
}

function isExtraGateAvailable(gate: ExtraGate, now: Date) {
  if (gate.completedAt || isExtraGateExpired(gate, now)) {
    return false;
  }

  if (!gate.availableAt) {
    return true;
  }

  return new Date(gate.availableAt).getTime() <= now.getTime();
}

export function HunterProvider({ children }: { children: ReactNode }) {
  const { tasks: planningTasks, isReady: isPlanningReady } = usePlanning();
  const [profile, setProfile] = useState<HunterProfile>(() => createDefaultHunterProfile());
  const [isReady, setIsReady] = useState(false);
  const [xpBursts, setXpBursts] = useState<XPBurst[]>([]);
  const [rankBurst, setRankBurst] = useState<RankBurst | null>(null);
  const [unlockBurst, setUnlockBurst] = useState<UnlockBurst | null>(null);
  const [penaltyBurst, setPenaltyBurst] = useState<PenaltyBurst | null>(null);
  const [ariseOverlay, setAriseOverlay] = useState<AriseOverlayState>({ visible: false, shadow: null });
  const [redGateVideoVisible, setRedGateVideoVisible] = useState(false);
  const [redGateVideoWatchedDate, setRedGateVideoWatchedDate] = useState<string | null>(null);
  const [shadowVideoVisible, setShadowVideoVisible] = useState<ShadowSoldierId | null>(null);
  const [pendingAriseShadow, setPendingAriseShadow] = useState<ShadowSoldierId | null>(null);
  const [showBossEnterAnimation, setShowBossEnterAnimation] = useState(false);
  const profileRef = useRef(profile);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    void preloadSystemSound();
  }, []);

  const pushXPBurst = useCallback((amount: number, label = "SYSTEM") => {
    if (amount <= 0) {
      return;
    }
    setXpBursts((current) => [
      ...current,
      {
        id: createEventId("xp"),
        amount,
        label,
      },
    ]);
  }, []);

  const emitProfileEvents = useCallback(
    (before: HunterProfile, after: HunterProfile, awardedXP: number, label: string) => {
      if (awardedXP > 0) {
        pushXPBurst(awardedXP, label);
      }

      const unlocked = getUnlockedEquipmentDiff(before, after);
      const rankComparison = compareRanks(after.rank, before.rank);
      let cue: SystemCue | null = null;
      let shouldPlayPopup = false;

      if (rankComparison > 0) {
        shouldPlayPopup = true;
        cue = "rank_up";
        setRankBurst({ id: createEventId("rank"), rank: after.rank, direction: "up" });
      } else if (rankComparison < 0) {
        setRankBurst({ id: createEventId("rank-down"), rank: after.rank, direction: "down" });
      }

      if (unlocked.length > 0) {
        const equipment = HUNTER_EQUIPMENT.find((item) => item.id === unlocked[unlocked.length - 1]);
        if (equipment) {
          setUnlockBurst({
            id: createEventId("equipment"),
            title: equipment.name,
            subtitle: equipment.bonus,
          });
        }
      }

      const penalties = getPenaltyDiff(before, after);
      if (penalties.length > 0) {
        shouldPlayPopup = true;
        void playSystemSoundGlobal();
        setPenaltyBurst({
          id: createEventId("penalty"),
          record: penalties[penalties.length - 1],
        });
      }

      if (!cue && label === "BOSS SLAIN") {
        cue = "boss_clear";
      } else if (!cue && label === "RED GATE") {
        cue = "boss_start";
      } else if (!cue && label === "DAILY QUEST" && awardedXP > 0) {
        cue = "daily_clear";
      }

      if (label === "BOSS SLAIN" || (label === "EXTRA GATE" && awardedXP > 0)) {
        shouldPlayPopup = true;
      }

      if (shouldPlayPopup) {
        void playSystemSoundGlobal();
      }

      if (cue) {
        void playSystemSound(cue);
      }
    },
    [pushXPBurst],
  );

  const commitProfile = useCallback(
    async (
      updater: (currentProfile: HunterProfile, now: Date) => {
        profile: HunterProfile;
        awardedXP?: number;
        label?: string;
      },
    ) => {
      const now = new Date();
      const before = profileRef.current;
      const normalizedBefore = normalizeHunterProfileForDate(before, now);
      const result = updater(normalizedBefore, now);
      const finalized = finalizeProfile(result.profile, now);
      const nextProfile = finalized.profile;
      const totalAwarded = (result.awardedXP ?? 0) + finalized.achievementXP;

      profileRef.current = nextProfile;
      setProfile(nextProfile);
      emitProfileEvents(before, nextProfile, totalAwarded, result.label ?? "SYSTEM");
    },
    [emitProfileEvents],
  );

  const replaceProfileWithoutFinalize = useCallback(
    async (
      updater: (currentProfile: HunterProfile, now: Date) => HunterProfile,
      label = "SYSTEM RESET",
    ) => {
      const now = new Date();
      const before = profileRef.current;
      const normalizedBefore = normalizeHunterProfileForDate(before, now);
      const nextProfile = updater(normalizedBefore, now);

      profileRef.current = nextProfile;
      setProfile(nextProfile);
      await saveJsonStorage(HUNTER_PROFILE_STORAGE_KEY, nextProfile);
      emitProfileEvents(before, nextProfile, 0, label);
    },
    [emitProfileEvents],
  );

  useEffect(() => {
    let isMounted = true;

    const loadProfile = async () => {
      let sanitized = createDefaultHunterProfile();

      try {
        sanitized = await loadJsonStorage<HunterProfile>(HUNTER_PROFILE_STORAGE_KEY, {
          fallback: createDefaultHunterProfile(),
          sanitize: (value) => sanitizeHunterProfile(value),
        });
      } catch {
        sanitized = createDefaultHunterProfile();
      }

      if (isMounted) {
        profileRef.current = sanitized;
        setProfile(sanitized);
        setIsReady(true);
      }
    };

    void loadProfile();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isReady) {
      return;
    }
    void saveJsonStorage(HUNTER_PROFILE_STORAGE_KEY, profile);
  }, [isReady, profile]);

  useEffect(() => {
    if (!isReady) {
      return undefined;
    }

    const checkState = () => {
      try {
        const before = profileRef.current;
        const normalized = finalizeProfile(before, new Date()).profile;
        if (JSON.stringify(normalized) !== JSON.stringify(before)) {
          profileRef.current = normalized;
          setProfile(normalized);
          emitProfileEvents(before, normalized, 0, "SYSTEM");
        }
      } catch {
        return;
      }
    };

    const intervalId = setInterval(checkState, 60000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        checkState();
      }
    });

    return () => {
      clearInterval(intervalId);
      subscription.remove();
    };
  }, [emitProfileEvents, isReady]);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    const syncDungeonAmbient = () => {
      const current = profileRef.current;
      const hasStarted = Boolean(current.bossBattle.startedAt);
      const hasExpired =
        current.bossBattle.endsAt != null &&
        new Date(current.bossBattle.endsAt).getTime() <= Date.now();

      if (hasStarted && !current.bossBattle.defeated && !hasExpired) {
        void startDungeonAmbient();
      } else {
        void stopDungeonAmbient();
      }
    };

    syncDungeonAmbient();

    const intervalId = setInterval(syncDungeonAmbient, 1000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        syncDungeonAmbient();
      } else {
        void stopDungeonAmbient();
      }
    });

    return () => {
      clearInterval(intervalId);
      subscription.remove();
      void stopDungeonAmbient();
    };
  }, [isReady, profile.bossBattle.defeated, profile.bossBattle.endsAt, profile.bossBattle.startedAt]);

  // ── FIX 0: Penalty Screen — rewritten from scratch ──
  useEffect(() => {
    if (!isReady) {
      return;
    }

    const checkPenaltyOnOpen = async () => {
      try {
        const today = new Date().toDateString();
        const current = profileRef.current;

        // Already handled today → skip
        if (current.lastPenaltyShownDate === today) return;

        // Mark as handled immediately to prevent re-firing
        const markedProfile = { ...current, lastPenaltyShownDate: today };
        profileRef.current = markedProfile;
        setProfile(markedProfile);

        // If missions reset today → yesterday's data is gone → check lastPenaltyDate
        const missionsResetToday =
          new Date(current.missionsLastReset || 0).toDateString() === today;

        if (missionsResetToday) {
          // Missions just reset = yesterday incomplete
          const yesterday = new Date(Date.now() - 86400000).toDateString();
          const alreadyPenalized =
            new Date(current.penaltyHistory[current.penaltyHistory.length - 1]?.date || 0).toDateString() === yesterday;
          if (alreadyPenalized) return;

          const penalizedProfile = deductHunterXP(markedProfile, 200);
          const record: HunterPenaltyRecord = {
            id: `penalty-missed-${toHunterDateKey(new Date())}`,
            date: toHunterDateKey(new Date()),
            xpDeducted: 200,
            reason: "daily",
            rankBefore: current.rank,
            rankAfter: getRankState(penalizedProfile.totalXP).rank,
            skippedByArmor: false,
          };
          const finalProfile = {
            ...penalizedProfile,
            penaltyHistory: [...penalizedProfile.penaltyHistory, record],
            stats: { ...penalizedProfile.stats, totalPenalties: penalizedProfile.stats.totalPenalties + 1 },
          };
          profileRef.current = finalProfile;
          setProfile(finalProfile);
          await playSystemSoundGlobal();
          setPenaltyBurst({ id: `penalty-missed-${Date.now()}`, record });
          return;
        }

        // Missions not reset yet = still on today's data
        // Check if ALL missions are done
        const allDone = current.dailyMissions.length > 0 &&
          current.dailyMissions.every(m => m.xpAwarded === true);

        if (allDone) return; // ✅ All done → NO penalty

        // Not all done → penalty
        const yesterday = new Date(Date.now() - 86400000).toDateString();
        const alreadyPenalized =
          new Date(current.penaltyHistory[current.penaltyHistory.length - 1]?.date || 0).toDateString() === yesterday;
        if (alreadyPenalized) return;

        const penalizedProfile = deductHunterXP(markedProfile, 200);
        const record: HunterPenaltyRecord = {
          id: `penalty-missed-${toHunterDateKey(new Date())}`,
          date: toHunterDateKey(new Date()),
          xpDeducted: 200,
          reason: "daily",
          rankBefore: current.rank,
          rankAfter: getRankState(penalizedProfile.totalXP).rank,
          skippedByArmor: false,
        };
        const finalProfile = {
          ...penalizedProfile,
          penaltyHistory: [...penalizedProfile.penaltyHistory, record],
          stats: { ...penalizedProfile.stats, totalPenalties: penalizedProfile.stats.totalPenalties + 1 },
        };
        profileRef.current = finalProfile;
        setProfile(finalProfile);
        await playSystemSoundGlobal();
        setPenaltyBurst({ id: `penalty-missed-${Date.now()}`, record });
      } catch {
        return;
      }
    };

    void checkPenaltyOnOpen();

    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void checkPenaltyOnOpen();
      }
    });

    return () => {
      subscription.remove();
    };
  }, [isReady]);

  // ── FIX 3: Clean cleared extra gates from previous days ──────────────────
  useEffect(() => {
    if (!isReady) {
      return;
    }

    const cleanExtraGates = (gates: ExtraGate[]): ExtraGate[] => {
      const today = new Date().toDateString();
      return gates.filter(gate => {
        // Remove if: cleared/completed AND cleared date was before today
        if (gate.completedAt) {
          const clearedDate = new Date(gate.completedAt).toDateString();
          return clearedDate === today; // Keep only if cleared today
        }
        // Remove if expired
        if (gate.expiresAt && Date.now() > new Date(gate.expiresAt).getTime()) return false;
        return true;
      });
    };

    const current = profileRef.current;
    const cleaned = cleanExtraGates(current.extraGates || []);
    if (cleaned.length !== (current.extraGates?.length ?? 0)) {
      const nextProfile = {
        ...current,
        extraGates: cleaned,
      };
      profileRef.current = nextProfile;
      setProfile(nextProfile);
    }

    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        const curr = profileRef.current;
        const c = cleanExtraGates(curr.extraGates || []);
        if (c.length !== (curr.extraGates?.length ?? 0)) {
          const np = { ...curr, extraGates: c };
          profileRef.current = np;
          setProfile(np);
        }
      }
    });

    return () => {
      subscription.remove();
    };
  }, [isReady]);

  useEffect(() => {
    if (!isReady || !isPlanningReady) {
      return;
    }

    try {
      const before = profileRef.current;
      const synced = syncDailyMissionsWithPlanning(before, planningTasks);
      if (synced !== before) {
        profileRef.current = synced;
        setProfile(synced);
      }
    } catch {
      return;
    }
  }, [isPlanningReady, isReady, planningTasks]);

  // ── BAC Master Plan auto-sync (runs once per day) ──────────────────────
  useEffect(() => {
    if (!isReady) {
      return;
    }

    try {
      const now = new Date();
      const todayKey = toHunterDateKey(now);
      const current = profileRef.current;

      // Only run if missions were just reset today (avoid overriding mid-day)
      if (current.missionsLastReset !== todayKey) {
        return;
      }

      // If missions are already user-edited or completed, do not override
      const hasProtected = current.dailyMissions.some(
        (m) => m.source === "custom" || m.userEdited || m.completedAt,
      );
      if (hasProtected) {
        return;
      }

      // Calculate day index from BAC master plan start
      const startDate = new Date(`${BAC_MASTER_PLAN_START}T00:00:00`);
      const dayIndex = Math.floor(
        (new Date(`${todayKey}T00:00:00`).getTime() - startDate.getTime()) / 86400000,
      );

      // Out of bounds → keep default generated missions
      if (dayIndex < 0 || dayIndex >= BAC_MASTER_PLAN.length) {
        return;
      }

      const planEntries = [...BAC_MASTER_PLAN[dayIndex]];

      // V5 invariant: minimum 5 missions — pad with discipline fillers
      while (planEntries.length < DAILY_MISSION_COUNT) {
        planEntries.push({
          subject: "الانضباط",
          task: "مراجعة حرة",
          period: "في أي وقت",
          event: "hours",
        });
      }

      // Map to HunterMission objects using the existing schema
      const masterPlanMissions = planEntries.slice(0, DAILY_MISSION_COUNT).map(
        (entry, index): HunterMission => {
          const meta = getMissionMetaForSubject(entry.subject);
          // Prefer the master plan event; fall back to meta detection
          const event = entry.event || meta.event;
          return {
            id: `bac-plan-${todayKey}-${index}`,
            kind: "daily",
            title: `${entry.subject}: ${entry.task} (${entry.period})`,
            subject: entry.subject,
            xp: 70,
            coins: COIN_REWARDS.dailyMission,
            completedAt: null,
            xpAwarded: false,
            editable: true,
            icon: meta.icon,
            accentColor: meta.accentColor,
            event,
            source: "auto",
            sourceTaskId: null,
            userEdited: false,
          };
        },
      );

      // Only replace if missions actually differ
      const currentIds = current.dailyMissions.map((m) => m.id).join(",");
      const newIds = masterPlanMissions.map((m) => m.id).join(",");
      if (currentIds === newIds) {
        return;
      }

      const nextProfile: HunterProfile = {
        ...current,
        dailyMissions: masterPlanMissions,
      };
      profileRef.current = nextProfile;
      setProfile(nextProfile);
    } catch {
      return;
    }
  }, [isReady, profile.missionsLastReset]);

  // ── Daily Luck Roll for Extra Gates (runs once per day) ────────────────
  useEffect(() => {
    if (!isReady) {
      return;
    }

    try {
      const now = new Date();
      const todayKey = now.toDateString();
      const current = profileRef.current;

      // Already rolled today → skip
      if (current.dailyGateRollDate === todayKey) {
        return;
      }

      const rolls: { rank: ExtraGateRank; chance: number }[] = [
        { rank: "E", chance: 0.80 },
        { rank: "D", chance: 0.50 },
        { rank: "C", chance: 0.25 },
        { rank: "B", chance: 0.10 },
      ];

      const newGates: ExtraGate[] = [];
      for (const roll of rolls) {
        if (Math.random() < roll.chance) {
          newGates.push(createExtraGate(roll.rank, now));
        }
      }

      const nextProfile: HunterProfile = {
        ...current,
        dailyGateRollDate: todayKey,
        extraGates: [...current.extraGates, ...newGates],
      };

      profileRef.current = nextProfile;
      setProfile(nextProfile);
    } catch {
      return;
    }
  }, [isReady, profile.dailyGateRollDate]);

  const completeDailyMission = useCallback(
    async (missionId: string) => {
      await commitProfile((currentProfile, now) => {
        const result = markDailyMissionComplete(currentProfile, missionId, now);
        return {
          profile: result.profile,
          awardedXP: result.awardedXP,
          label: "DAILY QUEST",
        };
      });
    },
    [commitProfile],
  );

  const updateDailyMission = useCallback(
    async (missionId: string, updates: { title: string; xp: number; subject: string }) => {
      await commitProfile((currentProfile) => ({
        profile: {
          ...currentProfile,
          dailyMissions: currentProfile.dailyMissions.map((mission) =>
            mission.id === missionId
              ? (() => {
                  const nextSubject = updates.subject.trim() || mission.subject;
                  const nextMeta = getMissionMetaForSubject(nextSubject);

                  return {
                    ...mission,
                    title: updates.title.trim() || mission.title,
                    subject: nextSubject,
                    xp: Math.max(40, Math.min(80, Math.round(updates.xp))),
                    event: nextMeta.event,
                    icon: nextMeta.icon,
                    accentColor: nextMeta.accentColor,
                    userEdited: true,
                  };
                })()
              : mission,
          ),
        },
        awardedXP: 0,
      }));
    },
    [commitProfile],
  );

  const addDailyMission = useCallback(async () => {
    await commitProfile((currentProfile) => {
      if (currentProfile.dailyMissions.length >= DAILY_MISSION_COUNT) {
        return { profile: currentProfile, awardedXP: 0 };
      }
      const index = currentProfile.dailyMissions.length;
      const dateKey = currentProfile.missionsLastReset ?? toHunterDateKey(new Date());
      const mission: HunterMission = {
        id: `custom-${dateKey}-${createEventId("mission")}`,
        kind: "daily",
        title: "حل موضوع رياضيات باك كامل أو 5 تمارين",
        subject: "Maths",
        xp: 60,
        coins: COIN_REWARDS.dailyMission,
        completedAt: null,
        xpAwarded: false,
        editable: true,
        icon: "📐",
        accentColor: "#d69e2e",
        event: "maths",
        source: "custom",
        sourceTaskId: null,
        userEdited: true,
      };
      return {
        profile: {
          ...currentProfile,
          dailyMissions: [...currentProfile.dailyMissions.slice(0, index), mission],
        },
        awardedXP: 0,
      };
    });
  }, [commitProfile]);

  const deleteDailyMission = useCallback(
    async (missionId: string) => {
      await commitProfile((currentProfile) => {
        const validation = canDeleteMission(currentProfile.dailyMissions, missionId);
        if (!validation.allowed) {
          return { profile: currentProfile, awardedXP: 0, label: validation.error ?? "VALIDATION" };
        }
        return {
          profile: {
            ...currentProfile,
            dailyMissions: currentProfile.dailyMissions.filter((mission) => mission.id !== missionId),
          },
          awardedXP: 0,
        };
      });
    },
    [commitProfile],
  );

  const completeWeeklyMission = useCallback(
    async (missionId: string) => {
      await commitProfile((currentProfile, now) => {
        const mission = currentProfile.weeklyMissions.find((entry) => entry.id === missionId);
        if (!mission || mission.completedAt || mission.progress < mission.target) {
          return { profile: currentProfile, awardedXP: 0 };
        }
        const nextProfile = {
          ...currentProfile,
          weeklyMissions: currentProfile.weeklyMissions.map((entry) =>
            entry.id === missionId
              ? { ...entry, progress: entry.target, completedAt: now.toISOString(), xpAwarded: true }
              : entry,
          ),
        };
        const xp = awardXP(nextProfile, mission.xp, "weekly");
        return {
          profile: {
            ...xp.profile,
            stats: {
              ...xp.profile.stats,
              totalMissions: xp.profile.stats.totalMissions + 1,
              weeklyMissionsCompleted: xp.profile.stats.weeklyMissionsCompleted + 1,
            },
          },
          awardedXP: xp.awardedXP,
          label: "DUNGEON RAID",
        };
      });
    },
    [commitProfile],
  );

  const advanceWeeklyMission = useCallback(
    async (_missionId: string, _amount = 1) => {
      return;
    },
    [],
  );

  const enterExtraGate = useCallback(
    async (gateId: string) => {
      await commitProfile((currentProfile, now) => {
        const gate = currentProfile.extraGates.find((entry) => entry.id === gateId);
        if (!gate || gate.active || !isExtraGateAvailable(gate, now)) {
          return { profile: currentProfile, awardedXP: 0 };
        }

        return {
          profile: {
            ...currentProfile,
            extraGates: currentProfile.extraGates.map((entry) =>
              entry.id === gateId ? { ...entry, active: true } : entry,
            ),
          },
          awardedXP: 0,
          label: "EXTRA GATE",
        };
      });
    },
    [commitProfile],
  );

  const completeExtraGate = useCallback(
    async (gateId: string) => {
      const now = new Date();
      const gate = profileRef.current.extraGates.find((entry) => entry.id === gateId);
      if (!gate || !gate.active || gate.completedAt || isExtraGateExpired(gate, now)) {
        return;
      }

      void playSystemSoundGlobal();
      await commitProfile((currentProfile, now) => {
        const gate = currentProfile.extraGates.find((entry) => entry.id === gateId);
        if (!gate || !gate.active || gate.completedAt || isExtraGateExpired(gate, now)) {
          return { profile: currentProfile, awardedXP: 0 };
        }

        const claimedProfile = {
          ...currentProfile,
          extraGates: currentProfile.extraGates.map((entry) =>
            entry.id === gateId
              ? {
                  ...entry,
                  active: false,
                  completedAt: now.toISOString(),
                }
              : entry,
          ),
        };
        const xp = awardXP(claimedProfile, gate.rewardXP, "weekly");
        const rewardedProfile = addHunterCoins(xp.profile, gate.rewardCoins);

        return {
          profile: {
            ...rewardedProfile,
            stats: {
              ...rewardedProfile.stats,
              totalMissions: rewardedProfile.stats.totalMissions + 1,
            },
          },
          awardedXP: xp.awardedXP,
          label: "EXTRA GATE",
        };
      });
    },
    [commitProfile],
  );

  const startBossBattle = useCallback(async () => {
    await commitProfile((currentProfile, now) => {
      if (!isBossWindowOpen(currentProfile, now) || currentProfile.bossBattle.defeated) {
        return { profile: currentProfile, awardedXP: 0 };
      }
      const startedAt = currentProfile.bossBattle.startedAt ?? now.toISOString();
      const endsAt =
        currentProfile.bossBattle.endsAt ??
        new Date(new Date(startedAt).getTime() + currentProfile.bossBattle.durationSeconds * 1000).toISOString();
      return {
        profile: {
          ...currentProfile,
          bossBattle: {
            ...currentProfile.bossBattle,
            startedAt,
            endsAt,
          },
        },
        awardedXP: 0,
        label: "RED GATE",
      };
    });
  }, [commitProfile]);

  const defeatBoss = useCallback(async () => {
    const current = profileRef.current;
    const now = new Date();
    if (
      !isBossWindowOpen(current, now) ||
      current.bossBattle.defeated ||
      !current.bossBattle.startedAt
    ) {
      return;
    }

    void playSystemSoundGlobal();
    await commitProfile((currentProfile, now) => {
      if (
        !isBossWindowOpen(currentProfile, now) ||
        currentProfile.bossBattle.defeated ||
        !currentProfile.bossBattle.startedAt
      ) {
        return { profile: currentProfile, awardedXP: 0, label: "BOSS" };
      }

      const startedAt = new Date(currentProfile.bossBattle.startedAt).getTime();
      const rawTimeTaken = Math.max(0, Math.round((now.getTime() - startedAt) / 1000));
      const timeTakenSeconds = Math.min(rawTimeTaken, currentProfile.bossBattle.durationSeconds);
      const trophy = {
        id: `${currentProfile.bossBattle.id}-trophy`,
        bossName: currentProfile.bossBattle.name,
        subject: currentProfile.bossBattle.subject,
        defeatedAt: now.toISOString(),
        timeTakenSeconds,
        weekKey: currentProfile.bossBattle.weekKey,
      };
      const gateTemplate = EXTRA_GATE_TEMPLATES[Math.floor(Math.random() * EXTRA_GATE_TEMPLATES.length)];
      const cooldownHours = { E: 6, D: 8, C: 12, B: 16 }[gateTemplate.rank] ?? 8;
      const availableAt = new Date(now.getTime() + cooldownHours * 3600000);
      const expiresAt = new Date(availableAt.getTime() + 24 * 3600000);

      const newGate: ExtraGate = {
        id: createEventId("gate"),
        rank: gateTemplate.rank,
        name: gateTemplate.name,
        timeLimitMinutes: gateTemplate.timeLimitMinutes,
        rewardXP: gateTemplate.rewardXP,
        rewardCoins: gateTemplate.rewardCoins,
        subject: "General",
        active: false,
        completedAt: null,
        availableAt: availableAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
      };

      const preAwardProfile = {
        ...currentProfile,
        weeklyBossDefeated: true,
        bossBattle: {
          ...currentProfile.bossBattle,
          defeated: true,
          defeatedAt: now.toISOString(),
          timeTakenSeconds,
        },
        bossTrophies: [
          trophy,
          ...currentProfile.bossTrophies.filter((entry) => entry.id !== trophy.id),
        ],
        extraGates: [...currentProfile.extraGates, newGate],
        stats: {
          ...currentProfile.stats,
          totalBossesDefeated: currentProfile.stats.totalBossesDefeated + 1,
          bacTopicsCompleted: currentProfile.stats.bacTopicsCompleted + 1,
        },
      };
      const xp = awardXP(preAwardProfile, currentProfile.bossBattle.rewardXP, "boss");
      const coinReward = COIN_REWARDS.bossDefeat;
      return {
        profile: addHunterCoins(xp.profile, coinReward, true),
        awardedXP: xp.awardedXP,
        label: "BOSS SLAIN",
      };
    });
    void stopDungeonAmbient();
  }, [commitProfile]);

  const recordEarlyStudyLog = useCallback(
    async (createdAt = new Date()) => {
      if (createdAt.getHours() >= 6) {
        return;
      }
      const earlyMission = profileRef.current.dailyMissions.find((mission) => mission.event === "early");
      if (!earlyMission || earlyMission.completedAt) {
        return;
      }
      await completeDailyMission(earlyMission.id);
    },
    [completeDailyMission],
  );

  const syncSubjectProgressAchievement = useCallback(
    async (allSubjectsReady: boolean) => {
      await commitProfile((currentProfile) => ({
        profile: {
          ...currentProfile,
          stats: {
            ...currentProfile.stats,
            allSubjectProgressReady: allSubjectsReady,
          },
        },
        awardedXP: 0,
      }));
    },
    [commitProfile],
  );

  const resetTodayDailyMissions = useCallback(async () => {
    await replaceProfileWithoutFinalize((currentProfile) => {
      // Calculate XP earned from today's completed missions
      const todayXP = currentProfile.dailyMissions
        .filter((mission) => mission.xpAwarded)
        .reduce((sum, mission) => sum + (mission.xp || 0), 0);

      // Uncheck all missions — do NOT generate new ones
      const resetMissions = currentProfile.dailyMissions.map((mission) => ({
        ...mission,
        completedAt: null,
        xpAwarded: false,
      }));

      // Deduct today's earned XP from total
      const adjustedProfile = deductHunterXP(currentProfile, todayXP);

      return {
        ...adjustedProfile,
        dailyMissions: resetMissions,
        dailyXPEarned: 0,
      };
    }, "DAILY RESET");
  }, [replaceProfileWithoutFinalize]);

  const resetHunterAchievementsAndTrophies = useCallback(async () => {
    await replaceProfileWithoutFinalize((currentProfile) => {
      const currentlyQualifiedAchievements = evaluateHunterAchievements({
        ...currentProfile,
        achievements: [],
      }).achievements;
      const suppressedAchievements = Array.from(
        new Set([
          ...currentProfile.suppressedAchievements,
          ...currentProfile.achievements,
          ...currentlyQualifiedAchievements,
        ]),
      );

      return {
        ...currentProfile,
        achievements: [],
        bossTrophies: [],
        weeklyBossDefeated: false,
        suppressedAchievements,
        claimedAchievementRewards: Array.from(
          new Set([...currentProfile.claimedAchievementRewards, ...suppressedAchievements]),
        ),
      };
    }, "TROPHY RESET");
  }, [replaceProfileWithoutFinalize]);

  const resetFullHunterProfile = useCallback(async () => {
    const before = profileRef.current;
    const freshProfile = createDefaultHunterProfile(new Date());

    profileRef.current = freshProfile;
    setProfile(freshProfile);
    await saveJsonStorage(HUNTER_PROFILE_STORAGE_KEY, freshProfile);
    emitProfileEvents(before, freshProfile, 0, "FULL RESET");
    setRankBurst({ id: createEventId("rank-reset"), rank: "E", direction: "down" });
  }, [emitProfileEvents]);

  const ariseShadow = useCallback(
    async (soldierId: ShadowSoldierId) => {
      const def = SHADOW_ARMY_DEFINITIONS.find((d) => d.id === soldierId);
      await commitProfile((currentProfile, now) => {
        const soldier = currentProfile.shadowArmy.find((s) => s.id === soldierId);
        if (!soldier || soldier.arisen) return { profile: currentProfile, awardedXP: 0 };
        if (!def) return { profile: currentProfile, awardedXP: 0 };
        if (currentProfile.stats.totalBossesDefeated < def.requiredBossKills || currentProfile.coins < def.requiredCoins) {
          return { profile: currentProfile, awardedXP: 0 };
        }
        return {
          profile: deductHunterCoins({
            ...currentProfile,
            shadowArmy: currentProfile.shadowArmy.map((s) =>
              s.id === soldierId ? { ...s, arisen: true, arisenAt: now.toISOString() } : s,
            ),
          }, def.requiredCoins),
          awardedXP: 0,
          label: "SHADOW ARISE",
        };
      });

      if (def) {
        if (SHADOW_VIDEOS[soldierId]) {
          setPendingAriseShadow(soldierId);
          setTimeout(() => setShadowVideoVisible(soldierId), 50);
        } else {
          void playSystemSoundGlobal();
          void playSystemSound("shadow_arise");
          setAriseOverlay({ visible: true, shadow: def });
        }
      }
    },
    [commitProfile],
  );

  const upgradeSkill = useCallback(
    async (skillId: SkillId) => {
      await commitProfile((currentProfile) => {
        const skill = currentProfile.skills.find((s) => s.id === skillId);
        if (!skill || skill.level >= skill.maxLevel) return { profile: currentProfile, awardedXP: 0 };
        const spCost = skill.level + 1;
        if (currentProfile.skillPoints < spCost) return { profile: currentProfile, awardedXP: 0 };
        return {
          profile: {
            ...currentProfile,
            skillPoints: currentProfile.skillPoints - spCost,
            skills: currentProfile.skills.map((s) =>
              s.id === skillId ? { ...s, level: s.level + 1 } : s,
            ),
          },
          awardedXP: 0,
          label: "SKILL UP",
        };
      });
    },
    [commitProfile],
  );

  const purchaseLegendaryWeapon = useCallback(
    async (weaponId: LegendaryWeaponId) => {
      await commitProfile((currentProfile) => {
        if (currentProfile.legendaryWeapons.includes(weaponId)) return { profile: currentProfile, awardedXP: 0 };
        const weapon = LEGENDARY_WEAPONS.find((w) => w.id === weaponId);
        if (!weapon || currentProfile.coins < weapon.cost) return { profile: currentProfile, awardedXP: 0 };
        return {
          profile: deductHunterCoins({
            ...currentProfile,
            legendaryWeapons: [...currentProfile.legendaryWeapons, weaponId],
            equippedLegendary: weaponId,
          }, weapon.cost),
          awardedXP: 0,
          label: "ARSENAL",
        };
      });
    },
    [commitProfile],
  );

  const sellWeapon = useCallback(
    async (weaponId: LegendaryWeaponId) => {
      await commitProfile((currentProfile) => {
        const ownedWeapons = currentProfile.legendaryWeapons || [];
        if (!ownedWeapons.includes(weaponId)) return { profile: currentProfile, awardedXP: 0 };
        if (ownedWeapons.length <= 1) return { profile: currentProfile, awardedXP: 0 }; // Cannot sell last owned weapon

        const weapon = LEGENDARY_WEAPONS.find((w) => w.id === weaponId);
        if (!weapon) return { profile: currentProfile, awardedXP: 0 };

        const refund = Math.floor(weapon.cost * 0.5);
        const nextWeapons = ownedWeapons.filter((w) => w !== weaponId);
        
        return {
          profile: addHunterCoins({
            ...currentProfile,
            legendaryWeapons: nextWeapons,
            equippedLegendary: currentProfile.equippedLegendary === weaponId
              ? nextWeapons[0] || null
              : currentProfile.equippedLegendary,
          }, refund),
          awardedXP: 0,
          label: "SYSTEM",
        };
      });
    },
    [commitProfile],
  );

  const sellShadow = useCallback(
    async (soldierId: ShadowSoldierId) => {
      await commitProfile((currentProfile) => {
        const shadow = currentProfile.shadowArmy.find((s) => s.id === soldierId);
        if (!shadow || !shadow.arisen) return { profile: currentProfile, awardedXP: 0 };

        const def = SHADOW_ARMY_DEFINITIONS.find((d) => d.id === soldierId);
        if (!def) return { profile: currentProfile, awardedXP: 0 };

        const refund = Math.floor(def.requiredCoins * 0.5);
        
        return {
          profile: addHunterCoins({
            ...currentProfile,
            shadowArmy: currentProfile.shadowArmy.map((s) => 
              s.id === soldierId ? { ...s, arisen: false, arisenAt: null } : s
            ),
          }, refund),
          awardedXP: 0,
          label: "SYSTEM",
        };
      });
    },
    [commitProfile],
  );

  const dismissAriseOverlay = useCallback(() => {
    setAriseOverlay({ visible: false, shadow: null });
  }, []);

  // FIX 3: Red Gate video — first enter per day only
  const enterRedGate = useCallback(() => {
    const today = new Date().toDateString();
    if (redGateVideoWatchedDate !== today) {
      setRedGateVideoWatchedDate(today);
      void playSystemSoundGlobal();
      setRedGateVideoVisible(true);
      // Do NOT call startBossBattle yet — called after video finishes
    } else {
      // Already watched today → skip video, go directly
      void startBossBattle();
    }
  }, [redGateVideoWatchedDate, startBossBattle]);

  const onRedGateVideoFinish = useCallback(() => {
    setRedGateVideoVisible(false);

    // Step 1: Short delay for Modal to close
    setTimeout(() => {
      // Step 2: Show red gate enter animation
      setShowBossEnterAnimation(true);

      // Step 3: After animation completes (2 seconds) → start timer
      setTimeout(() => {
        setShowBossEnterAnimation(false);
        void startBossBattle();
      }, 2000);
    }, 200);
  }, [startBossBattle]);

  // FIX 4: Igris video → ARISE animation (sequential)
  const onShadowVideoFinish = useCallback(() => {
    setShadowVideoVisible(null);
    // Small delay before arise animation so Modal has time to close
    setTimeout(() => {
      if (pendingAriseShadow) {
        const def = SHADOW_ARMY_DEFINITIONS.find((d) => d.id === pendingAriseShadow);
        if (def) {
          void playSystemSoundGlobal();
          void playSystemSound("shadow_arise");
          setAriseOverlay({ visible: true, shadow: def });
        }
        setPendingAriseShadow(null);
      }
    }, 200);
  }, [pendingAriseShadow]);

  const summary = useMemo<HunterProfileSummary>(() => {
    const rankState = getRankState(profile.totalXP);
    const dailyXPCap = getDailyXPCap(profile);
    const multiplier = dailyXPCap / 500;
    return {
      rankState,
      achievementsEarned: profile.achievements.length,
      achievementTotal: HUNTER_ACHIEVEMENTS.length,
      dailyXPCap,
      dailyXPRemaining: Math.max(0, dailyXPCap - profile.dailyXPEarned),
      equipmentMultiplierLabel: `x${Number(multiplier.toFixed(2))}`,
    };
  }, [profile]);

  const value = useMemo<HunterContextType>(
    () => ({
      isReady,
      profile,
      summary,
      ariseOverlay,
      setAriseOverlay,
      dismissAriseOverlay,
      completeDailyMission,
      updateDailyMission,
      addDailyMission,
      deleteDailyMission,
      completeWeeklyMission,
      advanceWeeklyMission,
      enterExtraGate,
      completeExtraGate,
      startBossBattle,
      defeatBoss,
      enterRedGate,
      redGateVideoVisible,
      onRedGateVideoFinish,
      shadowVideoVisible,
      onShadowVideoFinish,
      recordEarlyStudyLog,
      syncSubjectProgressAchievement,
      resetTodayDailyMissions,
      resetHunterAchievementsAndTrophies,
      resetFullHunterProfile,
      ariseShadow,
      upgradeSkill,
      purchaseLegendaryWeapon,
      sellWeapon,
      sellShadow,
    }),
    [
      addDailyMission,
      advanceWeeklyMission,
      ariseShadow,
      ariseOverlay,
      completeDailyMission,
      completeWeeklyMission,
      defeatBoss,
      deleteDailyMission,
      dismissAriseOverlay,
      enterExtraGate,
      enterRedGate,
      completeExtraGate,
      shadowVideoVisible,
      isReady,
      onShadowVideoFinish,
      onRedGateVideoFinish,
      profile,
      purchaseLegendaryWeapon,
      recordEarlyStudyLog,
      redGateVideoVisible,
      resetFullHunterProfile,
      resetHunterAchievementsAndTrophies,
      resetTodayDailyMissions,
      startBossBattle,
      summary,
      syncSubjectProgressAchievement,
      updateDailyMission,
      upgradeSkill,
      sellWeapon,
      sellShadow,
    ],
  );

  return (
    <HunterContext.Provider value={value}>
      {children}
      <HunterSystemOverlay
        xpBursts={xpBursts}
        rankBurst={rankBurst}
        unlockBurst={unlockBurst}
        penaltyBurst={penaltyBurst}
        onXPBurstDone={(burstId) =>
          setXpBursts((current) => current.filter((burst) => burst.id !== burstId))
        }
        onRankDone={() => setRankBurst(null)}
        onUnlockDone={() => setUnlockBurst(null)}
        onPenaltyDone={() => setPenaltyBurst(null)}
      />
      <BossEnterAnimation visible={showBossEnterAnimation} />
    </HunterContext.Provider>
  );
}

function HunterSystemOverlay({
  xpBursts,
  rankBurst,
  unlockBurst,
  penaltyBurst,
  onXPBurstDone,
  onRankDone,
  onUnlockDone,
  onPenaltyDone,
}: {
  xpBursts: XPBurst[];
  rankBurst: RankBurst | null;
  unlockBurst: UnlockBurst | null;
  penaltyBurst: PenaltyBurst | null;
  onXPBurstDone: (burstId: string) => void;
  onRankDone: () => void;
  onUnlockDone: () => void;
  onPenaltyDone: () => void;
}) {
  return (
    <View pointerEvents="box-none" style={styles.overlayRoot}>
      {xpBursts.map((burst, index) => (
        <FloatingXPBurst
          key={burst.id}
          burst={burst}
          index={index}
          onDone={() => onXPBurstDone(burst.id)}
        />
      ))}
      {rankBurst ? (
        <RankOverlay key={rankBurst.id} burst={rankBurst} onDone={onRankDone} />
      ) : null}
      {unlockBurst ? (
        <UnlockOverlay key={unlockBurst.id} burst={unlockBurst} onDone={onUnlockDone} />
      ) : null}
      {penaltyBurst ? (
        <PenaltyOverlay key={penaltyBurst.id} burst={penaltyBurst} onDone={onPenaltyDone} />
      ) : null}
    </View>
  );
}

function FloatingXPBurst({
  burst,
  index,
  onDone,
}: {
  burst: XPBurst;
  index: number;
  onDone: () => void;
}) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(18)).current;
  const scale = useRef(new Animated.Value(0.92)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 130, useNativeDriver: true }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 900,
          delay: 350,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(translateY, {
        toValue: -90,
        duration: 1250,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        friction: 7,
        tension: 70,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        onDone();
      }
    });
  }, [onDone, opacity, scale, translateY]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.xpBurst,
        {
          top: 120 + index * 44,
          opacity,
          transform: [{ translateY }, { scale }],
        },
      ]}
    >
      <Text style={styles.xpBurstLabel}>{burst.label}</Text>
      <Text style={styles.xpBurstText}>+{burst.amount} XP ⚡</Text>
    </Animated.View>
  );
}

function RankOverlay({ burst, onDone }: { burst: RankBurst; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const flashOpacity = useRef(new Animated.Value(0)).current;
  const contentOpacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.65)).current;
  const glowPulse = useRef(new Animated.Value(0)).current;
  const xpBarProgress = useRef(new Animated.Value(0)).current;
  const rankState = getRankState(HUNTER_RANKS_MINIMUM[burst.rank]);
  const danger = burst.direction === "down";

  // System awakening messages per rank
  const awakeningMessages: Record<string, string> = {
    D: "لقد استيقظت... الرحلة بدأت",
    C: "أنت تصعد... لا تنظر للخلف",
    B: "قوة الصياد تتجلى فيك",
    A: "النخبة تعترف بوجودك",
    S: "ظلال القوة تحيط بك",
    SS: "ملك الباك يقترب من العرش",
    SSS: "أنت الآن... ملك الظلال 👑",
  };

  const confetti = useMemo(
    () =>
      Array.from({ length: danger ? 14 : 36 }, (_, index) => ({
        id: `${burst.id}-${index}`,
        left: ((index * 37) % Math.max(width, 1)) - 8,
        size: 7 + (index % 4) * 3,
        color: danger
          ? ["#ff3b30", "#7f1d1d", "#c8d4ff"][index % 3]
          : ["#6c63ff", "#4a6cf7", "#d69e2e", "#ffffff", "#30d158", "#ff6b35"][index % 6],
        delay: (index % 12) * 45,
        progress: new Animated.Value(0),
      })),
    [burst.id, danger, width],
  );

  useEffect(() => {
    try {
      if (!danger) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
    } catch {
      // Haptics unavailable on web
    }

    // Phase 1: White/red flash
    Animated.sequence([
      Animated.timing(flashOpacity, {
        toValue: danger ? 0.6 : 1,
        duration: 80,
        useNativeDriver: true,
      }),
      Animated.timing(flashOpacity, {
        toValue: 0,
        duration: 600,
        useNativeDriver: true,
      }),
    ]).start();

    // Phase 2: Content reveal + confetti + glow pulse
    Animated.parallel([
      Animated.timing(contentOpacity, { toValue: 1, duration: 280, useNativeDriver: true }),
      Animated.spring(scale, {
        toValue: 1,
        friction: 5,
        tension: 65,
        useNativeDriver: true,
      }),
      // XP overflow bar animation
      Animated.timing(xpBarProgress, {
        toValue: 1,
        duration: 1200,
        delay: 400,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      // Glow pulse loop
      Animated.loop(
        Animated.sequence([
          Animated.timing(glowPulse, { toValue: 1, duration: 600, useNativeDriver: true }),
          Animated.timing(glowPulse, { toValue: 0.4, duration: 600, useNativeDriver: true }),
        ]),
        { iterations: 3 },
      ),
      // Confetti rain
      ...confetti.map((piece) =>
        Animated.timing(piece.progress, {
          toValue: 1,
          duration: 2000,
          delay: piece.delay,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ),
    ]).start();

    const timeoutId = setTimeout(onDone, 3200);
    return () => clearTimeout(timeoutId);
  }, [confetti, contentOpacity, danger, flashOpacity, glowPulse, onDone, scale, xpBarProgress]);

  const xpBarWidth = xpBarProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  const glowOpacity = glowPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.3, 0.8],
  });

  return (
    <View pointerEvents="none" style={styles.rankOverlay}>
      <Animated.View
        style={[styles.rankFlash, { backgroundColor: danger ? "#ff3b30" : "#f8fafc", opacity: flashOpacity }]}
      />
      {confetti.map((piece) => {
        const translateY = piece.progress.interpolate({
          inputRange: [0, 1],
          outputRange: [-80, height + 120],
        });
        const rotate = piece.progress.interpolate({
          inputRange: [0, 1],
          outputRange: ["0deg", `${180 + piece.delay}deg`],
        });
        return (
          <Animated.View
            key={piece.id}
            style={[
              styles.confettiPiece,
              {
                left: piece.left,
                width: piece.size,
                height: piece.size,
                backgroundColor: piece.color,
                transform: [{ translateY }, { rotate }],
              },
            ]}
          />
        );
      })}

      {/* Rank-up card with glow border */}
      <Animated.View style={[styles.rankCard, { opacity: contentOpacity, transform: [{ scale }] }]}>
        {/* Animated glow border */}
        <Animated.View
          pointerEvents="none"
          style={{
            ...StyleSheet.absoluteFillObject,
            borderRadius: 18,
            borderWidth: 2,
            borderColor: danger ? "#ff3b30" : rankState.definition.borderColor,
            opacity: glowOpacity,
            shadowColor: danger ? "#ff3b30" : rankState.definition.borderColor,
            shadowOpacity: 0.9,
            shadowRadius: 24,
            shadowOffset: { width: 0, height: 0 },
          }}
        />

        <Text style={[styles.rankEyebrow, danger && styles.dangerText]}>
          {danger ? "⚠️ SYSTEM WARNING" : "⚔️ THE AWAKENING"}
        </Text>

        {/* Large Rank Letter */}
        <Text style={[styles.rankText, danger && styles.dangerText, { fontSize: 48, lineHeight: 56 }]}>
          {danger ? "RANK DOWN ⬇️" : `${rankState.rank} RANK`}
        </Text>

        {/* Arabic title */}
        <Text style={styles.rankArabic}>
          {danger
            ? `تنبيه: هبوط إلى ${rankState.rank} Rank`
            : awakeningMessages[rankState.rank] ?? `أنت الآن ${rankState.rank} Rank`}
        </Text>

        {/* XP overflow visualization bar */}
        {!danger && (
          <View style={{
            width: "100%",
            height: 6,
            borderRadius: 3,
            backgroundColor: "rgba(74, 108, 247, 0.2)",
            marginTop: 8,
            overflow: "hidden",
          }}>
            <Animated.View style={{
              height: "100%",
              borderRadius: 3,
              backgroundColor: rankState.definition.borderColor,
              width: xpBarWidth,
            }} />
          </View>
        )}

        {/* System status line */}
        <Text style={{
          color: danger ? "#fca5a5" : "#6b7db3",
          fontSize: 11,
          fontWeight: "900",
          letterSpacing: 1.5,
          textAlign: "center",
          marginTop: 4,
          fontFamily: Fonts.mono,
        }}>
          {danger ? "SYSTEM: DISCIPLINE REQUIRED" : "SYSTEM: RANK THRESHOLD EXCEEDED"}
        </Text>
      </Animated.View>
    </View>
  );
}

const HUNTER_RANKS_MINIMUM: Record<HunterRank, number> = {
  E: 0,
  D: 800,
  C: 2000,
  B: 4000,
  A: 7000,
  S: 10000,
  SS: 12500,
  SSS: 15000,
};

function UnlockOverlay({ burst, onDone }: { burst: UnlockBurst; onDone: () => void }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 500,
          delay: 1600,
          useNativeDriver: true,
        }),
      ]),
      Animated.spring(translateY, {
        toValue: 0,
        friction: 7,
        tension: 70,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        onDone();
      }
    });
  }, [onDone, opacity, translateY]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.unlockCard, { opacity, transform: [{ translateY }] }]}
    >
      <Text style={styles.unlockEyebrow}>ARSENAL UNLOCKED</Text>
      <Text style={styles.unlockTitle}>{burst.title}</Text>
      <Text style={styles.unlockSubtitle}>{burst.subtitle}</Text>
    </Animated.View>
  );
}

function TypewriterText({ text, style, delay = 0 }: { text: string; style?: any; delay?: number }) {
  const [displayedText, setDisplayedText] = useState("");

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;
    let intervalId: ReturnType<typeof setInterval>;

    timeoutId = setTimeout(() => {
      let i = 0;
      intervalId = setInterval(() => {
        setDisplayedText((prev) => text.slice(0, prev.length + 1));
        i++;
        if (i >= text.length) {
          clearInterval(intervalId);
        }
      }, 30);
    }, delay);

    return () => {
      clearTimeout(timeoutId);
      clearInterval(intervalId);
    };
  }, [text, delay]);

  return <Text style={style}>{displayedText}</Text>;
}

function PenaltyOverlay({ burst, onDone }: { burst: PenaltyBurst; onDone: () => void }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;
  const record = burst.record;
  const rankDropped = compareRanks(record.rankAfter, record.rankBefore) < 0;

  const [canDismiss, setCanDismiss] = useState(false);

  useEffect(() => {
    const minTime = setTimeout(() => {
      setCanDismiss(true);
    }, 3000);
    return () => clearTimeout(minTime);
  }, []);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }),
      Animated.sequence(
        Array.from({ length: 8 }, (_, index) =>
          Animated.timing(shake, {
            toValue: index % 2 === 0 ? 1 : -1,
            duration: 42,
            useNativeDriver: true,
          }),
        ),
      ),
    ]).start();
  }, [opacity, shake]);

  const handleDismiss = () => {
    if (!canDismiss) return;
    Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true }).start(({ finished }) => {
      if (finished) {
        onDone();
      }
    });
  };

  const translateX = shake.interpolate({
    inputRange: [-1, 1],
    outputRange: [-6, 6],
  });

  return (
    <Pressable style={StyleSheet.absoluteFillObject} onPress={handleDismiss} disabled={!canDismiss}>
      <Animated.View style={[styles.penaltyOverlay, { opacity, transform: [{ translateX }] }]}>
        <TypewriterText style={styles.penaltyEyebrow} text="⚠️ SYSTEM ALERT" delay={100} />
        <TypewriterText style={styles.penaltyTitle} text="النظام غير راضٍ عنك أيها الصياد" delay={600} />
        <TypewriterText style={styles.penaltyLine} text="لقد فشلت في إتمام مهامك اليومية" delay={1400} />
        <TypewriterText style={styles.penaltyLine} text="الضعفاء لا يستحقون الـ SSS Rank" delay={2200} />
        
        {canDismiss && (
          <Animated.View style={{ opacity: 1 }}>
            <Text style={styles.penaltyResult}>
              {record.skippedByArmor
                ? "درع الظل امتص العقوبة هذا الأسبوع"
                : `PENALTY: -${record.xpDeducted} XP | STREAK: 0`}
            </Text>
            {rankDropped ? <Text style={styles.rankDownText}>CAUTION: RANK DOWN RISK ⬇️</Text> : <Text style={styles.rankDownText}>CAUTION: RANK DOWN RISK ⬇️</Text>}
          </Animated.View>
        )}
      </Animated.View>
    </Pressable>
  );
}

export function useHunter() {
  const context = useContext(HunterContext);
  if (!context) {
    throw new Error("useHunter must be used within HunterProvider");
  }
  return context;
}

export { formatBossTimer, toHunterDateKey };

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    elevation: 9999,
  },
  xpBurst: {
    position: "absolute",
    right: 20,
    minWidth: 132,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(74, 108, 247, 0.9)",
    backgroundColor: "rgba(8, 13, 31, 0.94)",
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: "#6c63ff",
    shadowOpacity: Platform.OS === "ios" ? 0.35 : 0,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  xpBurstLabel: {
    color: "#6b7db3",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
  },
  xpBurstText: {
    color: "#c8d4ff",
    fontSize: 18,
    fontWeight: "900",
  },
  rankOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(8, 13, 31, 0.78)",
    overflow: "hidden",
  },
  rankFlash: {
    ...StyleSheet.absoluteFillObject,
  },
  confettiPiece: {
    position: "absolute",
    top: -20,
    borderRadius: 2,
    shadowColor: "#ffffff",
    shadowOpacity: Platform.OS === "ios" ? 0.55 : 0,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  rankCard: {
    width: "86%",
    maxWidth: 420,
    borderWidth: 1,
    borderColor: "rgba(108, 99, 255, 0.92)",
    borderRadius: 18,
    backgroundColor: "rgba(13, 20, 51, 0.98)",
    padding: 26,
    alignItems: "center",
    gap: 10,
  },
  rankEyebrow: {
    color: "#4a6cf7",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 2,
  },
  rankText: {
    color: "#c8d4ff",
    fontSize: 34,
    fontWeight: "900",
    textAlign: "center",
  },
  rankArabic: {
    color: "#c8d4ff",
    fontSize: 22,
    fontWeight: "900",
    textAlign: "center",
    writingDirection: "rtl",
  },
  dangerText: {
    color: "#ff3b30",
  },
  unlockCard: {
    position: "absolute",
    left: 20,
    right: 20,
    top: 96,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.55)",
    backgroundColor: "rgba(13, 20, 51, 0.98)",
    padding: 18,
    gap: 6,
  },
  unlockEyebrow: {
    color: "#4a6cf7",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.5,
  },
  unlockTitle: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
  },
  unlockSubtitle: {
    color: "#c8d4ff",
    fontSize: 13,
    fontWeight: "800",
  },
  penaltyOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1a0000",
    borderWidth: 2,
    borderColor: "#ff0000",
    padding: 28,
    gap: 12,
  },
  penaltyEyebrow: {
    color: "#ff3b30",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 3,
    textTransform: "uppercase",
    fontFamily: Fonts.mono,
  },
  penaltyTitle: {
    color: "#fecaca",
    fontSize: 23,
    fontWeight: "900",
    textAlign: "center",
    writingDirection: "rtl",
    fontFamily: Fonts.mono,
  },
  penaltyLine: {
    color: "#fca5a5",
    fontSize: 17,
    fontWeight: "800",
    textAlign: "center",
    fontFamily: Fonts.mono,
  },
  penaltyResult: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "900",
    textAlign: "center",
    fontFamily: Fonts.mono,
  },
  rankDownText: {
    color: "#ff3b30",
    fontSize: 20,
    fontWeight: "900",
    textAlign: "center",
    fontFamily: Fonts.mono,
  },
});

// ── Boss Enter Animation (shown after Red Gate video, before timer) ──────
function BossEnterAnimation({ visible }: { visible: boolean }) {
  const pulseAnim = useRef(new Animated.Value(0.6)).current;
  const textScale = useRef(new Animated.Value(0.3)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      pulseAnim.setValue(0.6);
      textScale.setValue(0.3);
      textOpacity.setValue(0);
      return;
    }

    // Red background pulse
    const bgPulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 400,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.6,
          duration: 400,
          useNativeDriver: true,
        }),
      ]),
    );
    bgPulse.start();

    // Text entrance
    Animated.parallel([
      Animated.spring(textScale, {
        toValue: 1,
        friction: 5,
        tension: 60,
        useNativeDriver: true,
      }),
      Animated.timing(textOpacity, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }),
    ]).start();

    return () => {
      bgPulse.stop();
    };
  }, [visible, pulseAnim, textScale, textOpacity]);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {}}
    >
      <Animated.View
        style={[
          bossEnterStyles.container,
          { opacity: pulseAnim },
        ]}
      >
        <Animated.View
          style={{
            transform: [{ scale: textScale }],
            opacity: textOpacity,
            alignItems: "center",
            gap: 16,
          }}
        >
          <Text style={bossEnterStyles.icon}>⚔️</Text>
          <Text style={bossEnterStyles.title}>RED GATE OPENED</Text>
          <Text style={bossEnterStyles.subtitle}>
            البوابة فُتحت — اثبت أنك صياد
          </Text>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const bossEnterStyles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#1a0000",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#ff2244",
  },
  icon: {
    fontSize: 64,
  },
  title: {
    fontFamily: Fonts.mono,
    fontSize: 28,
    color: "#ff2244",
    fontWeight: "900",
    letterSpacing: 6,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 18,
    color: "#fecaca",
    fontWeight: "700",
    textAlign: "center",
    writingDirection: "rtl",
  },
});
