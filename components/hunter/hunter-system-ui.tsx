import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
  useWindowDimensions,
} from "react-native";

import { useHunter } from "@/app/context/hunter-context";
import { AppSectionHeader } from "@/components/premium-ui";
import { spacing } from "@/constants/premium-ui";
import {
  formatCountdownToDate,
  getRankState,
  getSystemMessage,
  HUNTER_ACHIEVEMENTS,
  isBossAvailableToday,
  nextMondayResetDate,
  toHunterDateKey,
  type HunterMission,
} from "@/lib/hunter-system";

function formatXP(value: number) {
  return Math.round(value).toLocaleString();
}

function formatMissionProgress(mission: HunterMission) {
  const progress = Math.min(mission.progress, mission.target);

  if (mission.unit === "hours") {
    return `${Number(progress.toFixed(1))}/${mission.target}h`;
  }

  return `${Math.round(progress)}/${mission.target}`;
}

function usePulse() {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 780,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 780,
          useNativeDriver: true,
        }),
      ]),
    );

    animation.start();
    return () => animation.stop();
  }, [pulse]);

  return {
    opacity: pulse.interpolate({
      inputRange: [0, 1],
      outputRange: [0.72, 1],
    }),
    transform: [
      {
        scale: pulse.interpolate({
          inputRange: [0, 1],
          outputRange: [0.98, 1.02],
        }),
      },
    ],
  };
}

function nextFridayDate(now = new Date()) {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  const daysUntilFriday = (5 - date.getDay() + 7) % 7 || 7;
  date.setDate(date.getDate() + daysUntilFriday);
  return date;
}

function SystemPanel({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.systemPanel, style]}>{children}</View>;
}

export function HunterXPBar({
  progressPercent,
  color = "#7C3AED",
}: {
  progressPercent: number;
  color?: string;
}) {
  const animatedProgress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(animatedProgress, {
      toValue: Math.max(0, Math.min(progressPercent, 100)),
      duration: 650,
      useNativeDriver: false,
    }).start();
  }, [animatedProgress, progressPercent]);

  const animatedWidth = animatedProgress.interpolate({
    inputRange: [0, 100],
    outputRange: ["0%", "100%"],
  });

  return (
    <View style={styles.xpTrack}>
      <Animated.View
        style={[
          styles.xpFill,
          {
            width: animatedWidth,
            backgroundColor: color,
          },
        ]}
      >
        <View style={styles.xpFillGlow} />
      </Animated.View>
    </View>
  );
}

export function HunterRankCard({ compact = false }: { compact?: boolean }) {
  const { profile, summary } = useHunter();
  const rankState = summary.rankState;
  const definition = rankState.definition;
  const xpLabel =
    rankState.nextLevelXP == null
      ? `${formatXP(profile.totalXP)} XP / MAX`
      : `${formatXP(rankState.currentLevelXP)} / ${formatXP(rankState.nextLevelXP)} XP`;
  const prismatic = rankState.rank === "SS";

  return (
    <SystemPanel style={compact ? styles.compactRankPanel : undefined}>
      <View style={styles.systemHeaderRow}>
        <View>
          <Text style={styles.systemEyebrow}>STATUS WINDOW</Text>
          <Text style={styles.systemTitle}>Hunter Rank System</Text>
        </View>
        <MaterialCommunityIcons name="sword-cross" size={24} color="#C4B5FD" />
      </View>

      <View style={[styles.rankBody, compact && styles.rankBodyCompact]}>
        <View
          style={[
            styles.rankBadge,
            {
              borderColor: definition.borderColor,
              shadowColor: definition.borderColor,
            },
            rankState.rank === "SSS" && styles.rankBadgeSSS,
          ]}
        >
          {prismatic ? <View style={styles.prismaticBand} /> : null}
          <Text style={[styles.rankLetter, { color: definition.badgeTextColor }]}>
            {rankState.rank}
          </Text>
          <Text style={styles.rankBadgeSub}>Rank</Text>
        </View>

        <View style={styles.rankInfo}>
          <Text style={styles.rankTitle}>{rankState.title}</Text>
          <Text style={styles.rankXP}>{xpLabel}</Text>
          <HunterXPBar progressPercent={rankState.progressPercent} color={definition.borderColor} />
          <View style={styles.rankFooterRow}>
            <Text style={styles.rankFooterText}>Total XP {formatXP(profile.totalXP)}</Text>
            <Text style={styles.rankFooterText}>{Math.round(rankState.progressPercent)}%</Text>
          </View>
        </View>
      </View>
    </SystemPanel>
  );
}

function MissionCard({
  mission,
  onAdvance,
  onComplete,
}: {
  mission: HunterMission;
  onAdvance: (missionId: string) => void;
  onComplete: (missionId: string) => void;
}) {
  const progressPercent = mission.target > 0 ? (mission.progress / mission.target) * 100 : 0;

  return (
    <View
      style={[
        styles.missionCard,
        { borderLeftColor: mission.accentColor },
        mission.completed && styles.missionCardDone,
      ]}
    >
      <View style={styles.missionTopRow}>
        <View style={styles.missionTitleBlock}>
          <Text style={styles.missionTitle}>
            {mission.completed ? "✅ " : `${mission.icon} `}
            {mission.title}
          </Text>
          <Text style={styles.missionReward}>+{mission.rewardXP} XP</Text>
        </View>
        <Text style={styles.missionProgressText}>{formatMissionProgress(mission)}</Text>
      </View>

      <View style={styles.missionTrack}>
        <View
          style={[
            styles.missionFill,
            {
              width: `${Math.max(0, Math.min(progressPercent, 100))}%`,
              backgroundColor: mission.completed ? "#22C55E" : mission.accentColor,
            },
          ]}
        />
      </View>

      <View style={styles.missionActionRow}>
        <Pressable
          disabled={mission.completed}
          onPress={() => onAdvance(mission.id)}
          style={({ pressed }) => [
            styles.systemMiniButton,
            mission.completed && styles.systemMiniButtonDone,
            pressed && styles.systemButtonPressed,
          ]}
        >
          <Text style={styles.systemMiniButtonText}>{mission.completed ? "تمت" : "تقدم"}</Text>
        </Pressable>
        <Pressable
          disabled={mission.completed}
          onPress={() => onComplete(mission.id)}
          style={({ pressed }) => [
            styles.systemMiniButton,
            styles.systemMiniButtonPrimary,
            mission.completed && styles.systemMiniButtonDone,
            pressed && styles.systemButtonPressed,
          ]}
        >
          <Text style={styles.systemMiniButtonText}>{mission.completed ? "Claimed" : "Complete"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function DailyMissionsPanel() {
  const { profile, advanceDailyMission, completeDailyMission } = useHunter();
  const completedCount = profile.dailyMissions.filter((mission) => mission.completed).length;

  return (
    <SystemPanel>
      <View style={styles.systemHeaderRow}>
        <View>
          <Text style={styles.systemEyebrow}>DAILY QUESTS</Text>
          <Text style={styles.systemTitle}>System Missions</Text>
        </View>
        <Text style={styles.clearanceCounter}>{completedCount}/5</Text>
      </View>

      <View style={styles.missionList}>
        {profile.dailyMissions.map((mission) => (
          <MissionCard
            key={mission.id}
            mission={mission}
            onAdvance={(missionId) => void advanceDailyMission(missionId)}
            onComplete={(missionId) => void completeDailyMission(missionId)}
          />
        ))}
      </View>

      <View style={styles.penaltyWarning}>
        <MaterialCommunityIcons name="alert-octagram-outline" size={18} color="#F87171" />
        <Text style={styles.penaltyText}>
          Failure to complete daily quests will result in a Penalty!
        </Text>
      </View>
      {completedCount === 5 ? (
        <Text style={styles.fullClearanceText}>إنجاز اليوم الكامل +100 XP</Text>
      ) : null}
    </SystemPanel>
  );
}

export function WeeklyChallengesPanel() {
  const { profile, advanceWeeklyMission, completeWeeklyMission } = useHunter();
  const [now, setNow] = useState(() => new Date());
  const pulseStyle = usePulse();
  const resetDate = useMemo(() => nextMondayResetDate(now), [now]);
  const countdown = formatCountdownToDate(resetDate, now);

  useEffect(() => {
    const intervalId = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(intervalId);
  }, []);

  return (
    <SystemPanel>
      <View style={styles.systemHeaderRow}>
        <View>
          <Text style={styles.systemEyebrow}>DUNGEON RAIDS</Text>
          <Text style={styles.systemTitle}>Weekly Challenges</Text>
        </View>
        <Animated.View style={[styles.countdownBadge, pulseStyle]}>
          <MaterialCommunityIcons name="timer-sand" size={16} color="#FACC15" />
          <Text style={styles.countdownText}>{countdown}</Text>
        </Animated.View>
      </View>

      <View style={styles.missionList}>
        {profile.weeklyMissions.map((mission) => (
          <MissionCard
            key={mission.id}
            mission={mission}
            onAdvance={(missionId) => void advanceWeeklyMission(missionId)}
            onComplete={(missionId) => void completeWeeklyMission(missionId)}
          />
        ))}
      </View>
    </SystemPanel>
  );
}

export function BossBattlePanel() {
  const { profile, defeatBoss } = useHunter();
  const [now, setNow] = useState(() => new Date());
  const pulseStyle = usePulse();
  const availableToday = isBossAvailableToday(profile, now);
  const nextGate = availableToday ? new Date(`${toHunterDateKey(now)}T23:59:59`) : nextFridayDate(now);
  const countdown = formatCountdownToDate(nextGate, now);

  useEffect(() => {
    const intervalId = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(intervalId);
  }, []);

  return (
    <SystemPanel style={styles.bossPanel}>
      <Animated.View style={[styles.redGateAura, pulseStyle]} />
      <View style={styles.systemHeaderRow}>
        <View>
          <Text style={[styles.systemEyebrow, styles.redGateEyebrow]}>RED GATE</Text>
          <Text style={styles.systemTitle}>Boss Battle Mode</Text>
        </View>
        <MaterialCommunityIcons name="skull-outline" size={26} color="#FCA5A5" />
      </View>

      <View style={styles.bossBody}>
        <Text style={styles.bossName}>{profile.bossBattle.name}</Text>
        <Text style={styles.bossDescription}>
          موضوع باك كامل بالوقت الحقيقي. Defeat the gate for +300 XP.
        </Text>
        <View style={styles.bossMetaRow}>
          <Text style={styles.bossMeta}>{availableToday ? "Gate open now" : "Next Friday gate"}</Text>
          <Text style={styles.bossMeta}>{countdown}</Text>
        </View>
      </View>

      <Pressable
        disabled={!availableToday || profile.bossBattle.defeated}
        onPress={() => void defeatBoss()}
        style={({ pressed }) => [
          styles.bossButton,
          (!availableToday || profile.bossBattle.defeated) && styles.bossButtonDisabled,
          pressed && styles.systemButtonPressed,
        ]}
      >
        <MaterialCommunityIcons
          name={profile.bossBattle.defeated ? "shield-check" : "sword"}
          size={18}
          color="#FFFFFF"
        />
        <Text style={styles.bossButtonText}>
          {profile.bossBattle.defeated ? "Boss Slain" : availableToday ? "Mark Boss Defeated" : "Gate Sealed"}
        </Text>
      </Pressable>
    </SystemPanel>
  );
}

export function HunterStatsPanel() {
  const { profile, summary } = useHunter();
  const rankState = getRankState(profile.totalXP);
  const stats = [
    { label: "Current rank", value: `${rankState.rank} Rank` },
    { label: "Total XP", value: formatXP(profile.totalXP) },
    { label: "Missions completed", value: profile.stats.totalMissions.toString() },
    { label: "Best streak ever", value: `${profile.stats.bestStreak}d` },
    { label: "Most productive subject", value: summary.mostProductiveSubject },
    { label: "Study hours", value: Number(profile.stats.totalHours.toFixed(1)).toString() },
    {
      label: "Achievements",
      value: `${summary.achievementsEarned}/${summary.achievementTotal}`,
    },
  ];

  return (
    <SystemPanel>
      <View style={styles.systemHeaderRow}>
        <View>
          <Text style={styles.systemEyebrow}>SYSTEM DASHBOARD</Text>
          <Text style={styles.systemTitle}>Hunter Stats</Text>
        </View>
        <View style={[styles.statsRankBadge, { borderColor: rankState.definition.borderColor }]}>
          <Text style={styles.statsRankText}>{rankState.rank}</Text>
        </View>
      </View>

      <View style={styles.statsGrid}>
        {stats.map((stat) => (
          <View key={stat.label} style={styles.statCell}>
            <Text style={styles.statLabel}>{stat.label}</Text>
            <Text numberOfLines={2} style={styles.statValue}>{stat.value}</Text>
          </View>
        ))}
      </View>

      <View style={styles.systemMessageBox}>
        <Text style={styles.systemMessageLabel}>SYSTEM MESSAGE</Text>
        <Text style={styles.systemMessageText}>{getSystemMessage(rankState.rank)}</Text>
      </View>
    </SystemPanel>
  );
}

export function RunesGalleryPanel() {
  const { profile, summary } = useHunter();
  const { width } = useWindowDimensions();
  const twoColumns = width >= 520;

  return (
    <View style={styles.galleryPage}>
      <AppSectionHeader
        title="Gallery / Runes"
        subtitle="Permanent titles unlocked by the Hunter. Locked runes stay sealed until their condition is met."
      />
      <SystemPanel>
        <View style={styles.systemHeaderRow}>
          <View>
            <Text style={styles.systemEyebrow}>INVENTORY</Text>
            <Text style={styles.systemTitle}>Titles & Runes</Text>
          </View>
          <Text style={styles.clearanceCounter}>
            {summary.achievementsEarned}/{summary.achievementTotal}
          </Text>
        </View>

        <View style={[styles.runeGrid, twoColumns && styles.runeGridTwoColumns]}>
          {HUNTER_ACHIEVEMENTS.map((achievement) => {
            const unlocked = profile.achievements.includes(achievement.id);

            return (
              <View
                key={achievement.id}
                style={[
                  styles.runeCard,
                  twoColumns && styles.runeCardTwoColumns,
                  !unlocked && styles.runeCardLocked,
                ]}
              >
                <Text style={[styles.runeIcon, !unlocked && styles.runeIconLocked]}>
                  {unlocked ? achievement.icon : "🔒"}
                </Text>
                <View style={styles.runeTextBlock}>
                  <Text style={[styles.runeTitle, !unlocked && styles.runeTextLocked]}>
                    {achievement.title}
                  </Text>
                  <Text style={[styles.runeDescription, !unlocked && styles.runeTextLocked]}>
                    {achievement.description}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      </SystemPanel>

      <SystemPanel>
        <View style={styles.systemHeaderRow}>
          <View>
            <Text style={styles.systemEyebrow}>BOSS SPOILS</Text>
            <Text style={styles.systemTitle}>Red Gate Badges</Text>
          </View>
          <MaterialCommunityIcons name="shield-star-outline" size={22} color="#FACC15" />
        </View>

        {profile.bossBadges.length > 0 ? (
          <View style={styles.bossBadgeList}>
            {profile.bossBadges.map((badge) => (
              <View key={badge} style={styles.bossBadge}>
                <MaterialCommunityIcons name="seal-variant" size={20} color="#FACC15" />
                <Text style={styles.bossBadgeText}>{badge}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.emptyRunesText}>No Red Gate badges yet.</Text>
        )}
      </SystemPanel>
    </View>
  );
}

const styles = StyleSheet.create({
  systemPanel: {
    position: "relative",
    overflow: "hidden",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(129, 140, 248, 0.34)",
    backgroundColor: "#0A0F1E",
    padding: spacing.md,
    gap: spacing.md,
    shadowColor: "#7C3AED",
    shadowOpacity: Platform.OS === "ios" ? 0.22 : 0,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  compactRankPanel: {
    gap: spacing.sm,
  },
  systemHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  systemEyebrow: {
    color: "#93C5FD",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.5,
  },
  systemTitle: {
    color: "#F8FAFC",
    fontSize: 19,
    fontWeight: "900",
  },
  rankBody: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  rankBodyCompact: {
    alignItems: "flex-start",
  },
  rankBadge: {
    width: 96,
    height: 96,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#111827",
    overflow: "hidden",
    shadowOpacity: Platform.OS === "ios" ? 0.52 : 0,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
  },
  rankBadgeSSS: {
    backgroundColor: "#020617",
    borderWidth: 3,
  },
  prismaticBand: {
    position: "absolute",
    left: -10,
    right: -10,
    top: 0,
    height: 18,
    backgroundColor: "#67E8F9",
    borderBottomColor: "#F0ABFC",
    borderBottomWidth: 10,
  },
  rankLetter: {
    fontSize: 36,
    fontWeight: "900",
    lineHeight: 42,
  },
  rankBadgeSub: {
    color: "#CBD5E1",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  rankInfo: {
    flex: 1,
    minWidth: 0,
    gap: spacing.sm,
  },
  rankTitle: {
    color: "#F8FAFC",
    fontSize: 22,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
  },
  rankXP: {
    color: "#CBD5E1",
    fontSize: 13,
    fontWeight: "800",
  },
  xpTrack: {
    width: "100%",
    height: 14,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "rgba(15, 23, 42, 0.98)",
    borderWidth: 1,
    borderColor: "rgba(147, 197, 253, 0.28)",
  },
  xpFill: {
    height: "100%",
    borderRadius: 999,
    overflow: "hidden",
  },
  xpFillGlow: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    height: 5,
    backgroundColor: "rgba(255, 255, 255, 0.52)",
  },
  rankFooterRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  rankFooterText: {
    color: "#94A3B8",
    fontSize: 12,
    fontWeight: "700",
  },
  clearanceCounter: {
    color: "#F8FAFC",
    fontSize: 18,
    fontWeight: "900",
  },
  missionList: {
    gap: spacing.sm,
  },
  missionCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(71, 85, 105, 0.78)",
    borderLeftWidth: 5,
    backgroundColor: "rgba(15, 23, 42, 0.96)",
    padding: spacing.md,
    gap: spacing.sm,
  },
  missionCardDone: {
    borderColor: "rgba(34, 197, 94, 0.7)",
    backgroundColor: "rgba(20, 83, 45, 0.34)",
  },
  missionTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  missionTitleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  missionTitle: {
    color: "#F8FAFC",
    fontSize: 15,
    fontWeight: "800",
    lineHeight: 22,
    textAlign: "right",
    writingDirection: "rtl",
  },
  missionReward: {
    color: "#C4B5FD",
    fontSize: 12,
    fontWeight: "900",
  },
  missionProgressText: {
    color: "#E0F2FE",
    fontSize: 13,
    fontWeight: "900",
  },
  missionTrack: {
    height: 9,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "rgba(30, 41, 59, 0.95)",
  },
  missionFill: {
    height: "100%",
    borderRadius: 999,
  },
  missionActionRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: spacing.sm,
  },
  systemMiniButton: {
    minHeight: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(148, 163, 184, 0.35)",
    backgroundColor: "rgba(30, 41, 59, 0.92)",
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  systemMiniButtonPrimary: {
    borderColor: "rgba(129, 140, 248, 0.72)",
    backgroundColor: "#4F46E5",
  },
  systemMiniButtonDone: {
    backgroundColor: "rgba(22, 101, 52, 0.8)",
    borderColor: "rgba(34, 197, 94, 0.62)",
  },
  systemMiniButtonText: {
    color: "#F8FAFC",
    fontSize: 12,
    fontWeight: "900",
  },
  systemButtonPressed: {
    opacity: 0.9,
    transform: [{ translateY: 1 }],
  },
  penaltyWarning: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(248, 113, 113, 0.42)",
    backgroundColor: "rgba(127, 29, 29, 0.26)",
    padding: spacing.sm,
  },
  penaltyText: {
    flex: 1,
    color: "#FECACA",
    fontSize: 12,
    fontWeight: "800",
  },
  fullClearanceText: {
    color: "#BBF7D0",
    fontSize: 14,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
  },
  countdownBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.42)",
    backgroundColor: "rgba(113, 63, 18, 0.32)",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  countdownText: {
    color: "#FEF3C7",
    fontSize: 11,
    fontWeight: "900",
  },
  bossPanel: {
    borderColor: "rgba(248, 113, 113, 0.42)",
  },
  redGateAura: {
    position: "absolute",
    top: -40,
    right: -28,
    width: 128,
    height: 128,
    borderRadius: 64,
    backgroundColor: "rgba(220, 38, 38, 0.22)",
  },
  redGateEyebrow: {
    color: "#FCA5A5",
  },
  bossBody: {
    gap: spacing.sm,
  },
  bossName: {
    color: "#F8FAFC",
    fontSize: 24,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
  },
  bossDescription: {
    color: "#CBD5E1",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20,
    textAlign: "right",
    writingDirection: "rtl",
  },
  bossMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  bossMeta: {
    color: "#FECACA",
    fontSize: 12,
    fontWeight: "900",
  },
  bossButton: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: "#DC2626",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  bossButtonDisabled: {
    backgroundColor: "rgba(71, 85, 105, 0.9)",
  },
  bossButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "900",
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  statCell: {
    flexGrow: 1,
    flexBasis: "45%",
    minWidth: 132,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(71, 85, 105, 0.75)",
    backgroundColor: "rgba(15, 23, 42, 0.96)",
    padding: spacing.md,
    gap: spacing.xs,
  },
  statLabel: {
    color: "#94A3B8",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  statValue: {
    color: "#F8FAFC",
    fontSize: 18,
    fontWeight: "900",
  },
  statsRankBadge: {
    minWidth: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#020617",
  },
  statsRankText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "900",
  },
  systemMessageBox: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(167, 139, 250, 0.38)",
    backgroundColor: "rgba(76, 29, 149, 0.28)",
    padding: spacing.md,
    gap: spacing.xs,
  },
  systemMessageLabel: {
    color: "#C4B5FD",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
  systemMessageText: {
    color: "#F8FAFC",
    fontSize: 16,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
  },
  galleryPage: {
    gap: spacing.lg,
  },
  runeGrid: {
    gap: spacing.sm,
  },
  runeGridTwoColumns: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  runeCard: {
    minHeight: 96,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(129, 140, 248, 0.34)",
    backgroundColor: "rgba(15, 23, 42, 0.96)",
    padding: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  runeCardTwoColumns: {
    width: "48%",
    minWidth: 220,
    flexGrow: 1,
  },
  runeCardLocked: {
    borderColor: "rgba(71, 85, 105, 0.7)",
    backgroundColor: "rgba(2, 6, 23, 0.92)",
    opacity: 0.72,
  },
  runeIcon: {
    width: 48,
    color: "#F8FAFC",
    fontSize: 30,
    textAlign: "center",
  },
  runeIconLocked: {
    color: "#64748B",
  },
  runeTextBlock: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  runeTitle: {
    color: "#F8FAFC",
    fontSize: 16,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
  },
  runeDescription: {
    color: "#CBD5E1",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 19,
    textAlign: "right",
    writingDirection: "rtl",
  },
  runeTextLocked: {
    color: "#64748B",
  },
  bossBadgeList: {
    gap: spacing.sm,
  },
  bossBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.42)",
    backgroundColor: "rgba(113, 63, 18, 0.32)",
    padding: spacing.md,
  },
  bossBadgeText: {
    flex: 1,
    color: "#FEF3C7",
    fontSize: 14,
    fontWeight: "900",
  },
  emptyRunesText: {
    color: "#94A3B8",
    fontSize: 14,
    fontWeight: "700",
  },
});
