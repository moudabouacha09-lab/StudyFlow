import AsyncStorage from "@react-native-async-storage/async-storage";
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
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";

import {
  HUNTER_ACHIEVEMENTS,
  HUNTER_PROFILE_STORAGE_KEY,
  addHunterXP,
  addSubjectStudyStats,
  advanceMissionsByEvent,
  compareRanks,
  completeMissionListItem,
  createDefaultHunterProfile,
  evaluateFullClearance,
  evaluateHunterAchievements,
  getRankState,
  getMostProductiveSubject,
  isBossAvailableToday,
  normalizeHunterProfileForDate,
  sanitizeHunterProfile,
  toHunterDateKey,
  updateHunterStreak,
  type HunterMission,
  type HunterMissionEvent,
  type HunterProfile,
  type HunterRank,
  type RankState,
} from "@/lib/hunter-system";

type XPBurst = {
  id: string;
  amount: number;
  label: string;
};

type RankUpBurst = {
  id: string;
  rank: HunterRank;
};

type HunterXPSource =
  | "lesson"
  | "study_log"
  | "planning_task"
  | "daily_mission"
  | "weekly_mission"
  | "boss"
  | "full_clearance";

type HunterProfileSummary = {
  rankState: RankState;
  achievementsEarned: number;
  achievementTotal: number;
  mostProductiveSubject: string;
};

type HunterContextType = {
  isReady: boolean;
  profile: HunterProfile;
  summary: HunterProfileSummary;
  completeDailyMission: (missionId: string) => Promise<void>;
  advanceDailyMission: (missionId: string, amount?: number) => Promise<void>;
  completeWeeklyMission: (missionId: string) => Promise<void>;
  advanceWeeklyMission: (missionId: string, amount?: number) => Promise<void>;
  defeatBoss: () => Promise<void>;
  recordLessonCompleted: (input: { subjectName: string }) => Promise<void>;
  recordStudySession: (input: {
    subjectName: string;
    status: "started" | "reviewed" | "finished";
    progressUpdate: number;
  }) => Promise<void>;
  recordPlanningTaskCompleted: (input: {
    subjectName?: string | null;
    title: string;
    hours: number;
  }) => Promise<void>;
  syncSubjectProgressAchievement: (allSubjectsReady: boolean) => Promise<void>;
};

const HunterContext = createContext<HunterContextType | undefined>(undefined);

function createEventId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getHoursForStudyStatus(status: "started" | "reviewed" | "finished") {
  if (status === "finished") {
    return 1.25;
  }

  if (status === "reviewed") {
    return 0.75;
  }

  return 0.5;
}

function getXPForStudyStatus(status: "started" | "reviewed" | "finished") {
  if (status === "finished") {
    return 120;
  }

  if (status === "reviewed") {
    return 80;
  }

  return 50;
}

function getMissionManualStep(mission: HunterMission) {
  if (mission.unit === "hours") {
    return 1;
  }

  return 1;
}

function maybeCountBacTopic(title: string) {
  return title.includes("باك") || title.toLowerCase().includes("bac");
}

function applyCompletedMissionStats(profile: HunterProfile, mission: HunterMission) {
  return {
    ...profile,
    stats: {
      ...profile.stats,
      totalMissions: profile.stats.totalMissions + 1,
      dailyMissionsCompleted:
        mission.kind === "daily"
          ? profile.stats.dailyMissionsCompleted + 1
          : profile.stats.dailyMissionsCompleted,
      weeklyMissionsCompleted:
        mission.kind === "weekly"
          ? profile.stats.weeklyMissionsCompleted + 1
          : profile.stats.weeklyMissionsCompleted,
      bacTopicsCompleted:
        mission.event === "bac_exam" || maybeCountBacTopic(mission.title)
          ? profile.stats.bacTopicsCompleted + 1
          : profile.stats.bacTopicsCompleted,
    },
  };
}

function applyMissionEvent(
  profile: HunterProfile,
  missionGroup: "daily" | "weekly",
  event: HunterMissionEvent,
  amount: number,
  now: Date,
) {
  const completedAt = now.toISOString();
  const missionKey = missionGroup === "daily" ? "dailyMissions" : "weeklyMissions";
  const result = advanceMissionsByEvent(profile[missionKey], event, amount, completedAt);
  let nextProfile = {
    ...profile,
    [missionKey]: result.missions,
  };

  result.missions.forEach((mission, index) => {
    const previousMission = profile[missionKey][index];
    if (!previousMission.completed && mission.completed) {
      nextProfile = applyCompletedMissionStats(nextProfile, mission);
    }
  });

  if (result.xpReward > 0) {
    nextProfile = addHunterXP(nextProfile, result.xpReward);
  }

  return {
    profile: nextProfile,
    xpReward: result.xpReward,
    completedCount: result.completedCount,
  };
}

function syncWeeklyStreakMission(profile: HunterProfile, now: Date) {
  let xpReward = 0;
  let nextProfile = {
    ...profile,
    weeklyMissions: profile.weeklyMissions.map((mission) => {
      if (mission.event !== "streak" || mission.completed) {
        return mission;
      }

      const progress = Math.min(profile.streak, mission.target);
      const completed = progress >= mission.target;
      const nextMission = {
        ...mission,
        progress,
        completed,
        completedAt: completed ? now.toISOString() : null,
      };

      if (completed) {
        xpReward += mission.rewardXP;
      }

      return nextMission;
    }),
  };

  nextProfile.weeklyMissions.forEach((mission, index) => {
    const previousMission = profile.weeklyMissions[index];
    if (!previousMission.completed && mission.completed) {
      nextProfile = applyCompletedMissionStats(nextProfile, mission);
    }
  });

  if (xpReward > 0) {
    nextProfile = addHunterXP(nextProfile, xpReward);
  }

  return {
    profile: nextProfile,
    xpReward,
  };
}

function finalizeProfile(profile: HunterProfile, now: Date) {
  const fullClearance = evaluateFullClearance(profile, now);
  return {
    profile: evaluateHunterAchievements(normalizeHunterProfileForDate(fullClearance.profile, now)),
    fullClearanceXP: fullClearance.bonusXP,
  };
}

function playRankUpSoundPlaceholder() {
  return undefined;
}

export function HunterProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<HunterProfile>(() => createDefaultHunterProfile());
  const [isReady, setIsReady] = useState(false);
  const [xpBursts, setXpBursts] = useState<XPBurst[]>([]);
  const [rankUpBurst, setRankUpBurst] = useState<RankUpBurst | null>(null);
  const profileRef = useRef(profile);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const pushXPBurst = useCallback((amount: number, source: HunterXPSource) => {
    if (amount <= 0) {
      return;
    }

    const sourceLabel =
      source === "boss"
        ? "BOSS"
        : source === "full_clearance"
          ? "FULL CLEARANCE"
          : "SYSTEM";
    setXpBursts((current) => [
      ...current,
      {
        id: createEventId("xp"),
        amount,
        label: sourceLabel,
      },
    ]);
  }, []);

  const commitProfile = useCallback(
    async (
      updater: (currentProfile: HunterProfile, now: Date) => {
        profile: HunterProfile;
        xpAwarded?: number;
        xpSource?: HunterXPSource;
      },
    ) => {
      const now = new Date();
      const before = normalizeHunterProfileForDate(profileRef.current, now);
      const beforeRank = before.rank;
      const result = updater(before, now);
      const finalized = finalizeProfile(result.profile, now);
      const nextProfile = finalized.profile;
      const totalBurstXP = (result.xpAwarded ?? 0) + finalized.fullClearanceXP;

      profileRef.current = nextProfile;
      setProfile(nextProfile);

      if (result.xpAwarded) {
        pushXPBurst(result.xpAwarded, result.xpSource ?? "study_log");
      }

      if (finalized.fullClearanceXP > 0) {
        pushXPBurst(finalized.fullClearanceXP, "full_clearance");
      }

      if (totalBurstXP > 0 && compareRanks(nextProfile.rank, beforeRank) > 0) {
        playRankUpSoundPlaceholder();
        setRankUpBurst({
          id: createEventId("rank"),
          rank: nextProfile.rank,
        });
      }
    },
    [pushXPBurst],
  );

  useEffect(() => {
    let isMounted = true;

    const loadProfile = async () => {
      try {
        const rawProfile = await AsyncStorage.getItem(HUNTER_PROFILE_STORAGE_KEY);
        const parsed = rawProfile ? JSON.parse(rawProfile) : null;
        const sanitized = sanitizeHunterProfile(parsed);

        if (isMounted) {
          profileRef.current = sanitized;
          setProfile(sanitized);
        }
      } catch {
        const fallback = createDefaultHunterProfile();
        if (isMounted) {
          profileRef.current = fallback;
          setProfile(fallback);
        }
      } finally {
        if (isMounted) {
          setIsReady(true);
        }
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

    void AsyncStorage.setItem(HUNTER_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  }, [isReady, profile]);

  useEffect(() => {
    if (!isReady) {
      return undefined;
    }

    const intervalId = setInterval(() => {
      const normalized = normalizeHunterProfileForDate(profileRef.current);
      if (
        normalized.missionsLastReset !== profileRef.current.missionsLastReset ||
        normalized.weeklyLastReset !== profileRef.current.weeklyLastReset ||
        normalized.bossBattle.id !== profileRef.current.bossBattle.id
      ) {
        profileRef.current = normalized;
        setProfile(normalized);
      }
    }, 60000);

    return () => clearInterval(intervalId);
  }, [isReady]);

  const completeDailyMission = useCallback(
    async (missionId: string) => {
      await commitProfile((currentProfile, now) => {
        const result = completeMissionListItem(currentProfile.dailyMissions, missionId, now.toISOString());
        let nextProfile = {
          ...currentProfile,
          dailyMissions: result.missions,
        };
        let xpAwarded = 0;

        if (result.completedMission) {
          nextProfile = applyCompletedMissionStats(nextProfile, result.completedMission);
          nextProfile = addHunterXP(nextProfile, result.completedMission.rewardXP);
          xpAwarded = result.completedMission.rewardXP;
        }

        return {
          profile: nextProfile,
          xpAwarded,
          xpSource: "daily_mission",
        };
      });
    },
    [commitProfile],
  );

  const advanceDailyMission = useCallback(
    async (missionId: string, amount?: number) => {
      const mission = profileRef.current.dailyMissions.find((entry) => entry.id === missionId);
      if (!mission || mission.completed) {
        return;
      }

      await commitProfile((currentProfile, now) => {
        const completedAt = now.toISOString();
        const nextMissions = currentProfile.dailyMissions.map((entry) => {
          if (entry.id !== missionId || entry.completed) {
            return entry;
          }

          const nextProgress = Math.min(entry.target, entry.progress + (amount ?? getMissionManualStep(entry)));
          return {
            ...entry,
            progress: nextProgress,
            completed: nextProgress >= entry.target,
            completedAt: nextProgress >= entry.target ? completedAt : null,
          };
        });
        const nextMission = nextMissions.find((entry) => entry.id === missionId);
        const wasCompleted = currentProfile.dailyMissions.find((entry) => entry.id === missionId)?.completed ?? true;
        let nextProfile = {
          ...currentProfile,
          dailyMissions: nextMissions,
        };
        let xpAwarded = 0;

        if (nextMission && !wasCompleted && nextMission.completed) {
          nextProfile = applyCompletedMissionStats(nextProfile, nextMission);
          nextProfile = addHunterXP(nextProfile, nextMission.rewardXP);
          xpAwarded = nextMission.rewardXP;
        }

        return {
          profile: nextProfile,
          xpAwarded,
          xpSource: "daily_mission",
        };
      });
    },
    [commitProfile],
  );

  const completeWeeklyMission = useCallback(
    async (missionId: string) => {
      await commitProfile((currentProfile, now) => {
        const result = completeMissionListItem(currentProfile.weeklyMissions, missionId, now.toISOString());
        let nextProfile = {
          ...currentProfile,
          weeklyMissions: result.missions,
        };
        let xpAwarded = 0;

        if (result.completedMission) {
          nextProfile = applyCompletedMissionStats(nextProfile, result.completedMission);
          nextProfile = addHunterXP(nextProfile, result.completedMission.rewardXP);
          xpAwarded = result.completedMission.rewardXP;
        }

        return {
          profile: nextProfile,
          xpAwarded,
          xpSource: "weekly_mission",
        };
      });
    },
    [commitProfile],
  );

  const advanceWeeklyMission = useCallback(
    async (missionId: string, amount?: number) => {
      const mission = profileRef.current.weeklyMissions.find((entry) => entry.id === missionId);
      if (!mission || mission.completed) {
        return;
      }

      await commitProfile((currentProfile, now) => {
        const completedAt = now.toISOString();
        const nextMissions = currentProfile.weeklyMissions.map((entry) => {
          if (entry.id !== missionId || entry.completed) {
            return entry;
          }

          const nextProgress = Math.min(entry.target, entry.progress + (amount ?? getMissionManualStep(entry)));
          return {
            ...entry,
            progress: nextProgress,
            completed: nextProgress >= entry.target,
            completedAt: nextProgress >= entry.target ? completedAt : null,
          };
        });
        const nextMission = nextMissions.find((entry) => entry.id === missionId);
        const wasCompleted = currentProfile.weeklyMissions.find((entry) => entry.id === missionId)?.completed ?? true;
        let nextProfile = {
          ...currentProfile,
          weeklyMissions: nextMissions,
        };
        let xpAwarded = 0;

        if (nextMission && !wasCompleted && nextMission.completed) {
          nextProfile = applyCompletedMissionStats(nextProfile, nextMission);
          nextProfile = addHunterXP(nextProfile, nextMission.rewardXP);
          xpAwarded = nextMission.rewardXP;
        }

        return {
          profile: nextProfile,
          xpAwarded,
          xpSource: "weekly_mission",
        };
      });
    },
    [commitProfile],
  );

  const defeatBoss = useCallback(async () => {
    await commitProfile((currentProfile, now) => {
      if (!isBossAvailableToday(currentProfile, now) || currentProfile.bossBattle.defeated) {
        return {
          profile: currentProfile,
          xpAwarded: 0,
          xpSource: "boss",
        };
      }

      const nextProfile = addHunterXP(
        {
          ...currentProfile,
          bossBattle: {
            ...currentProfile.bossBattle,
            defeated: true,
            defeatedAt: now.toISOString(),
          },
          bossBadges: Array.from(new Set([...currentProfile.bossBadges, currentProfile.bossBattle.badgeName])),
          stats: {
            ...currentProfile.stats,
            bossBattlesWon: currentProfile.stats.bossBattlesWon + 1,
            bacTopicsCompleted: currentProfile.stats.bacTopicsCompleted + 1,
          },
        },
        currentProfile.bossBattle.rewardXP,
      );

      return {
        profile: nextProfile,
        xpAwarded: currentProfile.bossBattle.rewardXP,
        xpSource: "boss",
      };
    });
  }, [commitProfile]);

  const recordLessonCompleted = useCallback(
    async ({ subjectName }: { subjectName: string }) => {
      await commitProfile((currentProfile, now) => {
        let nextProfile = addSubjectStudyStats(updateHunterStreak(currentProfile, now), subjectName, 0.5);
        nextProfile = addHunterXP(nextProfile, 100);

        const dailyExercise = applyMissionEvent(nextProfile, "daily", "exercise", 1, now);
        nextProfile = dailyExercise.profile;
        const dailyReview = applyMissionEvent(nextProfile, "daily", "review", 1, now);
        nextProfile = dailyReview.profile;
        const weeklyStreak = syncWeeklyStreakMission(nextProfile, now);
        nextProfile = weeklyStreak.profile;

        return {
          profile: nextProfile,
          xpAwarded: 100 + dailyExercise.xpReward + dailyReview.xpReward + weeklyStreak.xpReward,
          xpSource: "lesson",
        };
      });
    },
    [commitProfile],
  );

  const recordStudySession = useCallback(
    async (input: {
      subjectName: string;
      status: "started" | "reviewed" | "finished";
      progressUpdate: number;
    }) => {
      await commitProfile((currentProfile, now) => {
        const hours = getHoursForStudyStatus(input.status);
        const baseXP = getXPForStudyStatus(input.status);
        let nextProfile = addSubjectStudyStats(updateHunterStreak(currentProfile, now), input.subjectName, hours);

        if (now.getHours() < 6) {
          nextProfile = {
            ...nextProfile,
            stats: {
              ...nextProfile.stats,
              dawnStudies: nextProfile.stats.dawnStudies + 1,
            },
          };
        }

        nextProfile = addHunterXP(nextProfile, baseXP);
        const dailyHours = applyMissionEvent(nextProfile, "daily", "hours", hours, now);
        nextProfile = dailyHours.profile;
        const dailyReview = applyMissionEvent(nextProfile, "daily", "review", input.status === "started" ? 0 : 1, now);
        nextProfile = dailyReview.profile;
        const weeklyStreak = syncWeeklyStreakMission(nextProfile, now);
        nextProfile = weeklyStreak.profile;

        return {
          profile: nextProfile,
          xpAwarded: baseXP + dailyHours.xpReward + dailyReview.xpReward + weeklyStreak.xpReward,
          xpSource: "study_log",
        };
      });
    },
    [commitProfile],
  );

  const recordPlanningTaskCompleted = useCallback(
    async (input: { subjectName?: string | null; title: string; hours: number }) => {
      await commitProfile((currentProfile, now) => {
        let nextProfile = addSubjectStudyStats(updateHunterStreak(currentProfile, now), input.subjectName, input.hours);
        nextProfile = addHunterXP(nextProfile, 60);

        const dailyHours = applyMissionEvent(nextProfile, "daily", "hours", input.hours, now);
        nextProfile = dailyHours.profile;
        const isBac = maybeCountBacTopic(input.title);
        const dailyBac = applyMissionEvent(nextProfile, "daily", "bac_exam", isBac ? 1 : 0, now);
        nextProfile = dailyBac.profile;
        const weeklyBac = applyMissionEvent(nextProfile, "weekly", "bac_exam", isBac ? 1 : 0, now);
        nextProfile = weeklyBac.profile;
        const weeklyStreak = syncWeeklyStreakMission(nextProfile, now);
        nextProfile = weeklyStreak.profile;

        if (isBac) {
          nextProfile = {
            ...nextProfile,
            stats: {
              ...nextProfile.stats,
              bacTopicsCompleted: nextProfile.stats.bacTopicsCompleted + 1,
            },
          };
        }

        return {
          profile: nextProfile,
          xpAwarded:
            60 + dailyHours.xpReward + dailyBac.xpReward + weeklyBac.xpReward + weeklyStreak.xpReward,
          xpSource: "planning_task",
        };
      });
    },
    [commitProfile],
  );

  const syncSubjectProgressAchievement = useCallback(
    async (allSubjectsReady: boolean) => {
      await commitProfile((currentProfile) => {
        if (currentProfile.stats.allSubjectProgressReady === allSubjectsReady) {
          return {
            profile: currentProfile,
            xpAwarded: 0,
            xpSource: "study_log",
          };
        }

        return {
          profile: evaluateHunterAchievements({
            ...currentProfile,
            stats: {
              ...currentProfile.stats,
              allSubjectProgressReady: allSubjectsReady,
            },
          }),
          xpAwarded: 0,
          xpSource: "study_log",
        };
      });
    },
    [commitProfile],
  );

  const summary = useMemo<HunterProfileSummary>(() => {
    const rankState = getRankState(profile.totalXP);
    return {
      rankState,
      achievementsEarned: profile.achievements.length,
      achievementTotal: HUNTER_ACHIEVEMENTS.length,
      mostProductiveSubject: getMostProductiveSubject(profile),
    };
  }, [profile]);

  const value = useMemo<HunterContextType>(
    () => ({
      isReady,
      profile,
      summary,
      completeDailyMission,
      advanceDailyMission,
      completeWeeklyMission,
      advanceWeeklyMission,
      defeatBoss,
      recordLessonCompleted,
      recordStudySession,
      recordPlanningTaskCompleted,
      syncSubjectProgressAchievement,
    }),
    [
      advanceDailyMission,
      advanceWeeklyMission,
      completeDailyMission,
      completeWeeklyMission,
      defeatBoss,
      isReady,
      profile,
      recordLessonCompleted,
      recordPlanningTaskCompleted,
      recordStudySession,
      summary,
      syncSubjectProgressAchievement,
    ],
  );

  return (
    <HunterContext.Provider value={value}>
      {children}
      <HunterSystemOverlay
        xpBursts={xpBursts}
        rankUpBurst={rankUpBurst}
        onXPBurstDone={(burstId) =>
          setXpBursts((current) => current.filter((burst) => burst.id !== burstId))
        }
        onRankUpDone={() => setRankUpBurst(null)}
      />
    </HunterContext.Provider>
  );
}

function HunterSystemOverlay({
  xpBursts,
  rankUpBurst,
  onXPBurstDone,
  onRankUpDone,
}: {
  xpBursts: XPBurst[];
  rankUpBurst: RankUpBurst | null;
  onXPBurstDone: (burstId: string) => void;
  onRankUpDone: () => void;
}) {
  return (
    <View pointerEvents="none" style={styles.overlayRoot}>
      {xpBursts.map((burst, index) => (
        <FloatingXPBurst
          key={burst.id}
          burst={burst}
          index={index}
          onDone={() => onXPBurstDone(burst.id)}
        />
      ))}
      {rankUpBurst ? (
        <RankUpOverlay key={rankUpBurst.id} rank={rankUpBurst.rank} onDone={onRankUpDone} />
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
        Animated.timing(opacity, {
          toValue: 1,
          duration: 130,
          useNativeDriver: true,
        }),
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

function RankUpOverlay({
  rank,
  onDone,
}: {
  rank: HunterRank;
  onDone: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const flashOpacity = useRef(new Animated.Value(0)).current;
  const contentOpacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.75)).current;
  const rankState = getRankState(getRankMinimumXP(rank));
  const confetti = useMemo(
    () =>
      Array.from({ length: 28 }, (_, index) => ({
        id: `confetti-${rank}-${index}`,
        left: ((index * 37) % Math.max(width, 1)) - 8,
        size: 7 + (index % 4) * 3,
        color: ["#A855F7", "#38BDF8", "#FACC15", "#F8FAFC", "#EF4444"][index % 5],
        delay: (index % 9) * 55,
        progress: new Animated.Value(0),
      })),
    [rank, width],
  );

  useEffect(() => {
    Animated.sequence([
      Animated.timing(flashOpacity, {
        toValue: 0.88,
        duration: 90,
        useNativeDriver: true,
      }),
      Animated.timing(flashOpacity, {
        toValue: 0,
        duration: 520,
        useNativeDriver: true,
      }),
    ]).start();

    Animated.parallel([
      Animated.timing(contentOpacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        friction: 6,
        tension: 75,
        useNativeDriver: true,
      }),
      ...confetti.map((piece) =>
        Animated.timing(piece.progress, {
          toValue: 1,
          duration: 1550,
          delay: piece.delay,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ),
    ]).start();

    const timeoutId = setTimeout(onDone, 1850);
    return () => clearTimeout(timeoutId);
  }, [confetti, contentOpacity, flashOpacity, onDone, scale]);

  return (
    <View style={styles.rankOverlay}>
      <Animated.View style={[styles.rankFlash, { opacity: flashOpacity }]} />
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
      <Animated.View
        style={[
          styles.rankUpCard,
          {
            opacity: contentOpacity,
            transform: [{ scale }],
          },
        ]}
      >
        <Text style={styles.rankUpEyebrow}>THE AWAKENING</Text>
        <Text style={styles.rankUpText}>RANK UP! 🗡️</Text>
        <Text style={styles.rankUpArabic}>أنت الآن {rankState.rank} Rank</Text>
      </Animated.View>
    </View>
  );
}

function getRankMinimumXP(rank: HunterRank) {
  let total = 0;
  const ranks: HunterRank[] = ["E", "D", "C", "B", "A", "S", "SS", "SSS"];
  const thresholds = [500, 1500, 3000, 6000, 10000, 15000, 25000];
  const targetIndex = ranks.indexOf(rank);

  for (let index = 0; index < targetIndex; index += 1) {
    total += thresholds[index] ?? 0;
  }

  return total;
}

export function useHunter() {
  const context = useContext(HunterContext);
  if (!context) {
    throw new Error("useHunter must be used within HunterProvider");
  }

  return context;
}

export { toHunterDateKey };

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
    borderColor: "rgba(129, 140, 248, 0.8)",
    backgroundColor: "rgba(10, 15, 30, 0.92)",
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: "#A855F7",
    shadowOpacity: Platform.OS === "ios" ? 0.35 : 0,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  xpBurstLabel: {
    color: "#93C5FD",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
  },
  xpBurstText: {
    color: "#F8FAFC",
    fontSize: 18,
    fontWeight: "900",
  },
  rankOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(4, 6, 16, 0.72)",
    overflow: "hidden",
  },
  rankFlash: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#F8FAFC",
  },
  confettiPiece: {
    position: "absolute",
    top: -20,
    borderRadius: 2,
    shadowColor: "#FFFFFF",
    shadowOpacity: Platform.OS === "ios" ? 0.55 : 0,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  rankUpCard: {
    width: "86%",
    maxWidth: 420,
    borderWidth: 1,
    borderColor: "rgba(216, 180, 254, 0.92)",
    borderRadius: 18,
    backgroundColor: "rgba(10, 15, 30, 0.96)",
    padding: 26,
    alignItems: "center",
    gap: 10,
    shadowColor: "#A855F7",
    shadowOpacity: Platform.OS === "ios" ? 0.55 : 0,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 0 },
  },
  rankUpEyebrow: {
    color: "#93C5FD",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 2,
  },
  rankUpText: {
    color: "#F8FAFC",
    fontSize: 34,
    fontWeight: "900",
    textAlign: "center",
  },
  rankUpArabic: {
    color: "#D8B4FE",
    fontSize: 22,
    fontWeight: "900",
    textAlign: "center",
    writingDirection: "rtl",
  },
});
