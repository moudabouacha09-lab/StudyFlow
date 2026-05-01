import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
  useWindowDimensions,
} from "react-native";

import { useHunter } from "@/app/context/hunter-context";
import { AppButton, AppSectionHeader } from "@/components/premium-ui";
import { spacing } from "@/constants/premium-ui";
import {
  HUNTER_ACHIEVEMENTS,
  HUNTER_COLORS,
  HUNTER_EQUIPMENT,
  formatBossTimer,
  formatCountdownToDate,
  getRankState,
  getSystemMessage,
  isBossWindowOpen,
  isMainSubject,
  nextMondayResetDate,
  type EquipmentDefinition,
  type HunterMission,
  type HunterWeeklyMission,
} from "@/lib/hunter-system";

function formatXP(value: number) {
  return Math.round(value).toLocaleString();
}

function usePulse() {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 780, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 780, useNativeDriver: true }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [pulse]);

  return {
    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] }),
    transform: [
      {
        scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1.02] }),
      },
    ],
  };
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
  color = HUNTER_COLORS.accent,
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
      <Animated.View style={[styles.xpFill, { width: animatedWidth, backgroundColor: color }]}>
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

  return (
    <SystemPanel style={compact ? styles.compactPanel : undefined}>
      <View style={styles.systemHeaderRow}>
        <View>
          <Text style={styles.systemEyebrow}>STATUS WINDOW</Text>
          <Text style={styles.systemTitle}>Shadow Monarch Protocol</Text>
        </View>
        <MaterialCommunityIcons name="sword-cross" size={24} color={HUNTER_COLORS.primaryText} />
      </View>

      <View style={[styles.rankBody, compact && styles.rankBodyCompact]}>
        <View
          style={[
            styles.rankBadge,
            {
              borderColor: definition.borderColor,
              shadowColor: definition.borderColor,
            },
          ]}
        >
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
            <Text style={styles.rankFooterText}>Daily cap {formatXP(summary.dailyXPCap)} XP</Text>
            <Text style={styles.rankFooterText}>{summary.equipmentMultiplierLabel}</Text>
          </View>
        </View>
      </View>
    </SystemPanel>
  );
}

function MissionCard({
  mission,
  onComplete,
  onEdit,
  onDelete,
  canDelete,
}: {
  mission: HunterMission;
  onComplete: (missionId: string) => void;
  onEdit?: (mission: HunterMission) => void;
  onDelete?: (missionId: string) => void;
  canDelete?: boolean;
}) {
  const completed = Boolean(mission.completedAt);

  return (
    <View
      style={[
        styles.missionCard,
        { borderLeftColor: mission.accentColor },
        completed && styles.missionCardDone,
      ]}
    >
      <View style={styles.missionTopRow}>
        <View style={styles.missionTitleBlock}>
          <Text style={styles.missionSubject}>
            {isMainSubject(mission.subject) ? `⭐ ${mission.subject}` : mission.subject}
          </Text>
          <Text style={styles.missionTitle}>
            {completed ? "✅ " : `${mission.icon} `}
            {mission.title}
          </Text>
        </View>
        <View style={styles.missionActionIcons}>
          <Text style={styles.missionReward}>+{mission.xp} XP</Text>
          {onEdit ? (
            <Pressable onPress={() => onEdit(mission)} style={styles.iconButton}>
              <MaterialCommunityIcons name="pencil-outline" size={16} color={HUNTER_COLORS.primaryText} />
            </Pressable>
          ) : null}
          {onDelete && canDelete ? (
            <Pressable onPress={() => onDelete(mission.id)} style={styles.iconButton}>
              <MaterialCommunityIcons name="trash-can-outline" size={16} color={HUNTER_COLORS.danger} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.missionTrack}>
        <View
          style={[
            styles.missionFill,
            {
              width: completed ? "100%" : "0%",
              backgroundColor: completed ? HUNTER_COLORS.success : mission.accentColor,
            },
          ]}
        />
      </View>

      <Pressable
        disabled={completed}
        onPress={() => onComplete(mission.id)}
        style={({ pressed }) => [
          styles.systemButton,
          completed && styles.systemButtonDone,
          pressed && styles.systemButtonPressed,
        ]}
      >
        <Text style={styles.systemButtonText}>{completed ? "تمت المهمة" : "Mark Complete"}</Text>
      </Pressable>
    </View>
  );
}

function WeeklyMissionCard({
  mission,
  onComplete,
  onAdvance,
}: {
  mission: HunterWeeklyMission;
  onComplete: (missionId: string) => void;
  onAdvance: (missionId: string) => void;
}) {
  const completed = Boolean(mission.completedAt);
  const progressPercent = mission.target > 0 ? (mission.progress / mission.target) * 100 : 0;

  return (
    <View
      style={[
        styles.missionCard,
        { borderLeftColor: mission.accentColor },
        completed && styles.missionCardDone,
      ]}
    >
      <View style={styles.missionTopRow}>
        <View style={styles.missionTitleBlock}>
          <Text style={styles.missionSubject}>Dungeon Raid</Text>
          <Text style={styles.missionTitle}>
            {completed ? "✅ " : `${mission.icon} `}
            {mission.title}
          </Text>
        </View>
        <Text style={styles.missionReward}>+{mission.xp} XP</Text>
      </View>

      <View style={styles.weeklyProgressRow}>
        <Text style={styles.weeklyProgressText}>
          {Math.round(mission.progress)}/{mission.target}
        </Text>
        <View style={styles.missionTrack}>
          <View
            style={[
              styles.missionFill,
              {
                width: `${Math.max(0, Math.min(progressPercent, 100))}%`,
                backgroundColor: completed ? HUNTER_COLORS.success : mission.accentColor,
              },
            ]}
          />
        </View>
      </View>

      <View style={styles.buttonRow}>
        <Pressable
          disabled={completed}
          onPress={() => onAdvance(mission.id)}
          style={({ pressed }) => [styles.systemButton, pressed && styles.systemButtonPressed]}
        >
          <Text style={styles.systemButtonText}>+1</Text>
        </Pressable>
        <Pressable
          disabled={completed}
          onPress={() => onComplete(mission.id)}
          style={({ pressed }) => [
            styles.systemButton,
            styles.systemButtonPrimary,
            completed && styles.systemButtonDone,
            pressed && styles.systemButtonPressed,
          ]}
        >
          <Text style={styles.systemButtonText}>{completed ? "Claimed" : "Complete"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function XPSelector({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const [trackWidth, setTrackWidth] = useState(1);
  const percentage = ((value - 40) / 40) * 100;
  const handleLayout = (event: LayoutChangeEvent) => {
    setTrackWidth(Math.max(1, event.nativeEvent.layout.width));
  };

  return (
    <View style={styles.sliderBlock}>
      <View style={styles.sliderHeader}>
        <Text style={styles.modalLabel}>XP Reward</Text>
        <Text style={styles.modalValue}>{value} XP</Text>
      </View>
      <Pressable
        onLayout={handleLayout}
        onPress={(event) => {
          const ratio = Math.max(0, Math.min(event.nativeEvent.locationX / trackWidth, 1));
          const snapped = Math.round((40 + ratio * 40) / 5) * 5;
          onChange(Math.max(40, Math.min(80, snapped)));
        }}
        style={styles.sliderTrack}
      >
        <View style={[styles.sliderFill, { width: `${percentage}%` }]} />
        <View style={[styles.sliderThumb, { left: `${percentage}%` }]} />
      </Pressable>
      <View style={styles.sliderTicks}>
        {[40, 50, 60, 70, 80].map((tick) => (
          <Pressable key={tick} onPress={() => onChange(tick)} style={styles.tickButton}>
            <Text style={styles.tickText}>{tick}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function MissionEditorModal({
  mission,
  visible,
  onClose,
  onSave,
}: {
  mission: HunterMission | null;
  visible: boolean;
  onClose: () => void;
  onSave: (updates: { title: string; xp: number }) => void;
}) {
  const [title, setTitle] = useState("");
  const [xp, setXP] = useState(60);

  useEffect(() => {
    if (!mission) {
      return;
    }
    setTitle(mission.title);
    setXP(Math.max(40, Math.min(80, mission.xp)));
  }, [mission]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Edit Mission</Text>
            <Pressable onPress={onClose} style={styles.iconButton}>
              <MaterialCommunityIcons name="close" size={18} color={HUNTER_COLORS.primaryText} />
            </Pressable>
          </View>

          <Text style={styles.modalLabel}>Title</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            multiline
            style={styles.modalInput}
            placeholder="Mission title"
            placeholderTextColor={HUNTER_COLORS.secondaryText}
          />

          <XPSelector value={xp} onChange={setXP} />

          <View style={styles.buttonRow}>
            <AppButton label="Cancel" variant="secondary" style={styles.modalAction} onPress={onClose} />
            <AppButton
              label="Save"
              style={styles.modalAction}
              onPress={() => onSave({ title, xp })}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function DailyMissionsPanel() {
  const {
    profile,
    summary,
    completeDailyMission,
    updateDailyMission,
    addDailyMission,
    deleteDailyMission,
  } = useHunter();
  const [editingMission, setEditingMission] = useState<HunterMission | null>(null);
  const completedCount = profile.dailyMissions.filter((mission) => mission.completedAt).length;
  const canAdd = profile.dailyMissions.length < 10;
  const canDelete = profile.dailyMissions.length > 5;

  return (
    <SystemPanel>
      <View style={styles.systemHeaderRow}>
        <View>
          <Text style={styles.systemEyebrow}>DAILY QUESTS V4</Text>
          <Text style={styles.systemTitle}>System Missions</Text>
        </View>
        <View style={styles.counterBlock}>
          <Text style={styles.clearanceCounter}>{completedCount}/{profile.dailyMissions.length}</Text>
          <Text style={styles.capText}>
            {formatXP(profile.dailyXPEarned)}/{formatXP(summary.dailyXPCap)} XP
          </Text>
        </View>
      </View>

      <View style={styles.missionList}>
        {profile.dailyMissions.map((mission) => (
          <MissionCard
            key={mission.id}
            mission={mission}
            onComplete={(missionId) => void completeDailyMission(missionId)}
            onEdit={setEditingMission}
            onDelete={(missionId) => void deleteDailyMission(missionId)}
            canDelete={canDelete}
          />
        ))}
      </View>

      <View style={styles.buttonRow}>
        <Pressable
          disabled={!canAdd}
          onPress={() => void addDailyMission()}
          style={({ pressed }) => [
            styles.systemButton,
            styles.systemButtonPrimary,
            !canAdd && styles.systemButtonDone,
            pressed && styles.systemButtonPressed,
          ]}
        >
          <Text style={styles.systemButtonText}>Add Mission</Text>
        </Pressable>
      </View>

      <View style={styles.penaltyWarning}>
        <MaterialCommunityIcons name="alert-octagram-outline" size={18} color={HUNTER_COLORS.danger} />
        <Text style={styles.penaltyText}>
          Failure to complete daily quests will result in a Penalty!
        </Text>
      </View>

      <MissionEditorModal
        visible={Boolean(editingMission)}
        mission={editingMission}
        onClose={() => setEditingMission(null)}
        onSave={(updates) => {
          if (editingMission) {
            void updateDailyMission(editingMission.id, updates);
          }
          setEditingMission(null);
        }}
      />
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
          <Text style={styles.systemEyebrow}>THE BRUTAL FOUR</Text>
          <Text style={styles.systemTitle}>Weekly Challenges</Text>
        </View>
        <Animated.View style={[styles.countdownBadge, pulseStyle]}>
          <MaterialCommunityIcons name="timer-sand" size={16} color="#d69e2e" />
          <Text style={styles.countdownText}>{countdown}</Text>
        </Animated.View>
      </View>

      <View style={styles.missionList}>
        {profile.weeklyMissions.map((mission) => (
          <WeeklyMissionCard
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
  const { profile, startBossBattle, defeatBoss } = useHunter();
  const [now, setNow] = useState(() => new Date());
  const pulseStyle = usePulse();
  const boss = profile.bossBattle;
  const gateOpen = isBossWindowOpen(profile, now);
  const started = Boolean(boss.startedAt && boss.endsAt);
  const remainingSeconds = boss.endsAt
    ? Math.max(0, Math.round((new Date(boss.endsAt).getTime() - now.getTime()) / 1000))
    : boss.durationSeconds;
  const gateCountdown = gateOpen
    ? formatCountdownToDate(new Date(boss.availableUntil), now)
    : `Next gate: ${boss.availableFrom}`;

  useEffect(() => {
    const intervalId = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (started && remainingSeconds <= 0 && !boss.defeated && gateOpen) {
      void defeatBoss();
    }
  }, [boss.defeated, defeatBoss, gateOpen, remainingSeconds, started]);

  return (
    <SystemPanel style={styles.bossPanel}>
      <Animated.View style={[styles.redGateAura, pulseStyle]} />
      <View style={styles.systemHeaderRow}>
        <View>
          <Text style={[styles.systemEyebrow, styles.redGateEyebrow]}>RED GATE</Text>
          <Text style={styles.systemTitle}>Weekly Boss Battle</Text>
        </View>
        <MaterialCommunityIcons name="skull-outline" size={26} color={HUNTER_COLORS.danger} />
      </View>

      <View style={styles.bossBody}>
        <Text style={styles.bossName}>{boss.name}</Text>
        <Text style={styles.bossDescription}>
          {boss.subject} Real Exam Simulation · +{boss.rewardXP} XP × equipment multiplier
        </Text>
        <View style={styles.bossMetaRow}>
          <Text style={styles.bossMeta}>{gateOpen ? "Gate open" : "Gate sealed"}</Text>
          <Text style={styles.bossMeta}>{gateCountdown}</Text>
        </View>
        {started ? (
          <Text style={styles.bossTimer}>{formatBossTimer(remainingSeconds)}</Text>
        ) : (
          <Text style={styles.bossTimer}>{formatBossTimer(boss.durationSeconds)}</Text>
        )}
      </View>

      <View style={styles.buttonRow}>
        <Pressable
          disabled={!gateOpen || boss.defeated || started}
          onPress={() => void startBossBattle()}
          style={({ pressed }) => [
            styles.bossButton,
            (!gateOpen || boss.defeated || started) && styles.systemButtonDone,
            pressed && styles.systemButtonPressed,
          ]}
        >
          <Text style={styles.bossButtonText}>Enter Red Gate</Text>
        </Pressable>
        <Pressable
          disabled={!gateOpen || boss.defeated || !started}
          onPress={() => void defeatBoss()}
          style={({ pressed }) => [
            styles.bossButton,
            styles.bossButtonDanger,
            (!gateOpen || boss.defeated || !started) && styles.systemButtonDone,
            pressed && styles.systemButtonPressed,
          ]}
        >
          <Text style={styles.bossButtonText}>{boss.defeated ? "Boss Slain" : "Defeat Boss"}</Text>
        </Pressable>
      </View>
    </SystemPanel>
  );
}

export function HunterStatsPanel() {
  const { profile, summary } = useHunter();
  const rankState = getRankState(profile.totalXP);
  const stats = [
    { label: "Current rank", value: `${rankState.rank} Rank` },
    { label: "Total XP", value: formatXP(profile.totalXP) },
    { label: "Daily XP", value: `${formatXP(profile.dailyXPEarned)}/${formatXP(summary.dailyXPCap)}` },
    { label: "Missions", value: profile.stats.totalMissions.toString() },
    { label: "Best streak", value: `${profile.stats.bestStreak}d` },
    { label: "Bosses defeated", value: profile.stats.totalBossesDefeated.toString() },
    { label: "Penalties", value: profile.stats.totalPenalties.toString() },
    { label: "Achievements", value: `${summary.achievementsEarned}/${summary.achievementTotal}` },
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

function EquipmentModal({
  equipment,
  unlocked,
  onClose,
}: {
  equipment: EquipmentDefinition | null;
  unlocked: boolean;
  onClose: () => void;
}) {
  return (
    <Modal visible={Boolean(equipment)} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{equipment?.name}</Text>
            <Pressable onPress={onClose} style={styles.iconButton}>
              <MaterialCommunityIcons name="close" size={18} color={HUNTER_COLORS.primaryText} />
            </Pressable>
          </View>
          <Text style={styles.modalLabel}>{equipment?.type.toUpperCase()}</Text>
          <Text style={styles.equipmentBonus}>{equipment?.bonus}</Text>
          <Text style={styles.equipmentDescription}>
            {unlocked ? equipment?.description : `يفتح عند ${formatXP(equipment?.unlockedAt ?? 0)} XP`}
          </Text>
        </View>
      </View>
    </Modal>
  );
}

export function RunesGalleryPanel() {
  const { profile, summary } = useHunter();
  const { width } = useWindowDimensions();
  const twoColumns = width >= 520;
  const [selectedEquipment, setSelectedEquipment] = useState<EquipmentDefinition | null>(null);
  const selectedUnlocked = selectedEquipment
    ? profile.unlockedEquipment.includes(selectedEquipment.id)
    : false;

  return (
    <View style={styles.galleryPage}>
      <AppSectionHeader
        title="Gallery / Runes"
        subtitle="الإنجازات، الترسانة، وغنائم المعارك محفوظة في مخزون الصياد."
      />

      <SystemPanel>
        <View style={styles.systemHeaderRow}>
          <View>
            <Text style={styles.systemEyebrow}>ACHIEVEMENTS</Text>
            <Text style={styles.systemTitle}>الإنجازات</Text>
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
            <Text style={styles.systemEyebrow}>ARSENAL</Text>
            <Text style={styles.systemTitle}>الترسانة</Text>
          </View>
          <Text style={styles.clearanceCounter}>
            {profile.unlockedEquipment.length}/{HUNTER_EQUIPMENT.length}
          </Text>
        </View>

        <View style={[styles.runeGrid, twoColumns && styles.runeGridTwoColumns]}>
          {HUNTER_EQUIPMENT.map((equipment) => {
            const unlocked = profile.unlockedEquipment.includes(equipment.id);
            return (
              <Pressable
                key={equipment.id}
                onPress={() => setSelectedEquipment(equipment)}
                style={[
                  styles.equipmentCard,
                  twoColumns && styles.runeCardTwoColumns,
                  unlocked ? styles.equipmentUnlocked : styles.runeCardLocked,
                ]}
              >
                <Text style={[styles.runeIcon, !unlocked && styles.runeIconLocked]}>
                  {unlocked ? equipment.name.split(" ")[0] : "◆"}
                </Text>
                <View style={styles.runeTextBlock}>
                  <Text style={[styles.runeTitle, !unlocked && styles.runeTextLocked]}>
                    {equipment.name}
                  </Text>
                  <Text style={[styles.runeDescription, !unlocked && styles.runeTextLocked]}>
                    {unlocked ? equipment.bonus : `يفتح عند ${formatXP(equipment.unlockedAt)} XP`}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </SystemPanel>

      <SystemPanel>
        <View style={styles.systemHeaderRow}>
          <View>
            <Text style={styles.systemEyebrow}>BOSS TROPHIES</Text>
            <Text style={styles.systemTitle}>غنائم المعارك</Text>
          </View>
          <MaterialCommunityIcons name="shield-star-outline" size={22} color="#d69e2e" />
        </View>

        {profile.bossTrophies.length > 0 ? (
          <View style={styles.bossBadgeList}>
            {profile.bossTrophies.map((trophy) => (
              <View key={trophy.id} style={styles.bossBadge}>
                <MaterialCommunityIcons name="seal-variant" size={20} color="#d69e2e" />
                <View style={styles.runeTextBlock}>
                  <Text style={styles.bossBadgeText}>{trophy.bossName}</Text>
                  <Text style={styles.runeDescription}>
                    {new Date(trophy.defeatedAt).toLocaleDateString()} · {formatBossTimer(trophy.timeTakenSeconds)}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <View style={[styles.bossBadge, styles.runeCardLocked]}>
            <MaterialCommunityIcons name="lock-outline" size={20} color={HUNTER_COLORS.secondaryText} />
            <Text style={styles.emptyRunesText}>No boss trophies yet.</Text>
          </View>
        )}
      </SystemPanel>

      <EquipmentModal
        equipment={selectedEquipment}
        unlocked={selectedUnlocked}
        onClose={() => setSelectedEquipment(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  systemPanel: {
    position: "relative",
    overflow: "hidden",
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "#00e5ff",
    backgroundColor: HUNTER_COLORS.card,
    padding: spacing.md,
    gap: spacing.md,
    shadowColor: "#00e5ff",
    shadowOpacity: Platform.OS === "ios" ? 0.9 : 0,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 15,
  },
  compactPanel: {
    gap: spacing.sm,
  },
  systemHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  systemEyebrow: {
    color: HUNTER_COLORS.accent,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 2,
    textTransform: "uppercase",
    fontFamily: Platform.select({ ios: "Courier New", default: "monospace" }),
  },
  systemTitle: {
    color: "#c8d4ff",
    fontSize: 19,
    fontWeight: "900",
    letterSpacing: 2,
    textTransform: "uppercase",
    fontFamily: Platform.select({ ios: "Courier New", default: "monospace" }),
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
    borderRadius: 18,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: HUNTER_COLORS.background,
    overflow: "hidden",
    shadowOpacity: Platform.OS === "ios" ? 0.52 : 0,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
  },
  rankLetter: {
    fontSize: 36,
    fontWeight: "900",
    lineHeight: 42,
    fontFamily: Platform.select({ ios: "Courier New", default: "monospace" }),
  },
  rankBadgeSub: {
    color: HUNTER_COLORS.secondaryText,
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
    color: HUNTER_COLORS.primaryText,
    fontSize: 22,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
  },
  rankXP: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 13,
    fontWeight: "800",
  },
  xpTrack: {
    width: "100%",
    height: 14,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: HUNTER_COLORS.background,
    borderWidth: 1,
    borderColor: "rgba(74, 108, 247, 0.4)",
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
    backgroundColor: HUNTER_COLORS.glow,
    opacity: 0.8,
  },
  rankFooterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  rankFooterText: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 12,
    fontWeight: "700",
  },
  counterBlock: {
    alignItems: "flex-end",
    gap: 3,
  },
  clearanceCounter: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 18,
    fontWeight: "900",
  },
  capText: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 11,
    fontWeight: "800",
  },
  missionList: {
    gap: spacing.sm,
  },
  missionCard: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "#00e5ff",
    borderLeftWidth: 5,
    backgroundColor: HUNTER_COLORS.background,
    padding: spacing.md,
    gap: spacing.sm,
    shadowColor: "#00e5ff",
    shadowOpacity: Platform.OS === "ios" ? 0.9 : 0,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 15,
  },
  missionCardDone: {
    borderColor: "rgba(48, 209, 88, 0.72)",
    backgroundColor: "rgba(16, 54, 37, 0.8)",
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
  missionSubject: {
    color: HUNTER_COLORS.accent,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.2,
    textTransform: "uppercase",
    fontFamily: Platform.select({ ios: "Courier New", default: "monospace" }),
  },
  missionTitle: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 15,
    fontWeight: "800",
    lineHeight: 22,
    textAlign: "right",
    writingDirection: "rtl",
    fontFamily: Platform.select({ ios: "Courier New", default: "monospace" }),
  },
  missionActionIcons: {
    alignItems: "flex-end",
    gap: 6,
  },
  missionReward: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 12,
    fontWeight: "900",
  },
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(74, 108, 247, 0.15)",
    borderWidth: 1,
    borderColor: "rgba(74, 108, 247, 0.3)",
  },
  missionTrack: {
    flex: 1,
    height: 9,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "rgba(107, 125, 179, 0.2)",
  },
  missionFill: {
    height: "100%",
    borderRadius: 999,
  },
  weeklyProgressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  weeklyProgressText: {
    width: 48,
    color: HUNTER_COLORS.primaryText,
    fontSize: 12,
    fontWeight: "900",
  },
  buttonRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  systemButton: {
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(74, 108, 247, 0.4)",
    backgroundColor: "rgba(74, 108, 247, 0.18)",
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    flexGrow: 1,
  },
  systemButtonPrimary: {
    backgroundColor: HUNTER_COLORS.accent,
    borderColor: HUNTER_COLORS.accent,
  },
  systemButtonDone: {
    opacity: 0.52,
  },
  systemButtonPressed: {
    opacity: 0.9,
    transform: [{ translateY: 1 }],
  },
  systemButtonText: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 13,
    fontWeight: "900",
    fontFamily: Platform.select({ ios: "Courier New", default: "monospace" }),
  },
  penaltyWarning: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255, 59, 48, 0.45)",
    backgroundColor: "rgba(127, 29, 29, 0.28)",
    padding: spacing.sm,
  },
  penaltyText: {
    flex: 1,
    color: "#ff3b30",
    fontSize: 12,
    fontWeight: "bold",
    fontFamily: Platform.select({ ios: "Courier New", default: "monospace" }),
  },
  countdownBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(214, 158, 46, 0.46)",
    backgroundColor: "rgba(113, 63, 18, 0.25)",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  countdownText: {
    color: "#fed7aa",
    fontSize: 11,
    fontWeight: "900",
  },
  bossPanel: {
    borderColor: "#00e5ff",
    shadowColor: "#00e5ff",
    shadowOpacity: Platform.OS === "ios" ? 0.9 : 0,
    shadowRadius: 12,
    elevation: 15,
  },
  redGateAura: {
    position: "absolute",
    top: -40,
    right: -28,
    width: 128,
    height: 128,
    borderRadius: 64,
    backgroundColor: "rgba(255, 59, 48, 0.2)",
  },
  redGateEyebrow: {
    color: HUNTER_COLORS.danger,
  },
  bossBody: {
    gap: spacing.sm,
  },
  bossName: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 24,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
  },
  bossDescription: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20,
  },
  bossMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  bossMeta: {
    color: "#fecaca",
    fontSize: 12,
    fontWeight: "900",
  },
  bossTimer: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 34,
    fontWeight: "900",
    letterSpacing: 1,
    textAlign: "center",
    fontFamily: Platform.select({ ios: "Courier New", default: "monospace" }),
  },
  bossButton: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: HUNTER_COLORS.accent,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    flexGrow: 1,
  },
  bossButtonDanger: {
    backgroundColor: HUNTER_COLORS.danger,
  },
  bossButtonText: {
    color: "#ffffff",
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
    borderColor: HUNTER_COLORS.border,
    backgroundColor: HUNTER_COLORS.background,
    padding: spacing.md,
    gap: spacing.xs,
  },
  statLabel: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  statValue: {
    color: HUNTER_COLORS.primaryText,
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
    backgroundColor: HUNTER_COLORS.background,
  },
  statsRankText: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "900",
  },
  systemMessageBox: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(108, 99, 255, 0.5)",
    backgroundColor: "rgba(74, 108, 247, 0.16)",
    padding: spacing.md,
    gap: spacing.xs,
  },
  systemMessageLabel: {
    color: HUNTER_COLORS.accent,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
  systemMessageText: {
    color: HUNTER_COLORS.primaryText,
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
    borderColor: HUNTER_COLORS.border,
    backgroundColor: HUNTER_COLORS.background,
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
    borderColor: "rgba(107, 125, 179, 0.35)",
    backgroundColor: "rgba(5, 9, 22, 0.95)",
    opacity: 0.72,
  },
  runeIcon: {
    width: 48,
    color: HUNTER_COLORS.primaryText,
    fontSize: 30,
    textAlign: "center",
  },
  runeIconLocked: {
    color: HUNTER_COLORS.secondaryText,
  },
  runeTextBlock: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  runeTitle: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 16,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
  },
  runeDescription: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 19,
    textAlign: "right",
    writingDirection: "rtl",
  },
  runeTextLocked: {
    color: HUNTER_COLORS.secondaryText,
  },
  equipmentCard: {
    minHeight: 106,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: HUNTER_COLORS.border,
    backgroundColor: HUNTER_COLORS.background,
    padding: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  equipmentUnlocked: {
    borderColor: "rgba(108, 99, 255, 0.8)",
    shadowColor: HUNTER_COLORS.glow,
    shadowOpacity: Platform.OS === "ios" ? 0.28 : 0,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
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
    borderColor: "rgba(214, 158, 46, 0.42)",
    backgroundColor: "rgba(113, 63, 18, 0.24)",
    padding: spacing.md,
  },
  bossBadgeText: {
    color: "#fed7aa",
    fontSize: 14,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
  },
  emptyRunesText: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 14,
    fontWeight: "700",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.62)",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  modalCard: {
    width: "100%",
    maxWidth: 460,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: HUNTER_COLORS.border,
    backgroundColor: HUNTER_COLORS.card,
    padding: spacing.md,
    gap: spacing.md,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  modalTitle: {
    flex: 1,
    color: HUNTER_COLORS.primaryText,
    fontSize: 20,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
  },
  modalLabel: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  modalValue: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 13,
    fontWeight: "900",
  },
  modalInput: {
    minHeight: 96,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: HUNTER_COLORS.border,
    color: HUNTER_COLORS.primaryText,
    backgroundColor: HUNTER_COLORS.background,
    padding: spacing.md,
    textAlign: "right",
    textAlignVertical: "top",
  },
  modalAction: {
    flex: 1,
  },
  sliderBlock: {
    gap: spacing.sm,
  },
  sliderHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  sliderTrack: {
    height: 22,
    borderRadius: 999,
    backgroundColor: HUNTER_COLORS.background,
    borderWidth: 1,
    borderColor: HUNTER_COLORS.border,
    justifyContent: "center",
    overflow: "hidden",
  },
  sliderFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: HUNTER_COLORS.accent,
  },
  sliderThumb: {
    position: "absolute",
    width: 18,
    height: 18,
    marginLeft: -9,
    borderRadius: 9,
    backgroundColor: "#ffffff",
  },
  sliderTicks: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  tickButton: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  tickText: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 11,
    fontWeight: "800",
  },
  equipmentBonus: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 16,
    fontWeight: "900",
  },
  equipmentDescription: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20,
    textAlign: "right",
    writingDirection: "rtl",
  },
});
