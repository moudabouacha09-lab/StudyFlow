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
  TouchableOpacity,
  View,
  Alert,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
  useWindowDimensions,
} from "react-native";

import { useHunter } from "@/app/context/hunter-context";
import { AppButton, AppSectionHeader } from "@/components/premium-ui";
import { spacing } from "@/constants/premium-ui";
import { Fonts } from "@/lib/_core/theme";
import {
  DAILY_MISSION_COUNT,
  HUNTER_ACHIEVEMENTS,
  HUNTER_COLORS,
  HUNTER_EQUIPMENT,
  LEGENDARY_WEAPONS,
  SHADOW_ARMY_DEFINITIONS,
  type ExtraGate,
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

function debounce<T extends (...args: any[]) => void>(func: T, wait: number) {
  let timeout: ReturnType<typeof setTimeout>;
  return function executedFunction(...args: Parameters<T>) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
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

export const HunterRankCard = React.memo(function HunterRankCard({ compact = false }: { compact?: boolean }) {
  const { profile, summary } = useHunter();
  const rankState = summary.rankState;
  const definition = rankState.definition;
  const pulseStyle = usePulse();
  const xpLabel =
    rankState.nextLevelXP == null
      ? `${formatXP(profile.totalXP)} XP / MAX`
      : `${formatXP(rankState.currentLevelXP)} / ${formatXP(rankState.nextLevelXP)} XP`;

  return (
    <SystemPanel style={[
      compact ? styles.compactPanel : undefined,
      { borderColor: definition.borderColor, shadowColor: definition.borderColor }
    ]}>
      <View style={styles.systemHeaderRow}>
        <View>
          <Text style={styles.systemEyebrow}>STATUS WINDOW</Text>
          <Text style={styles.systemTitle}>Shadow Monarch Protocol</Text>
        </View>
        <MaterialCommunityIcons name="sword-cross" size={24} color={HUNTER_COLORS.primaryText} />
      </View>

      <View style={[styles.rankBody, compact && styles.rankBodyCompact]}>
        {/* Animated Rank Badge with Glow */}
        <Animated.View
          style={[
            styles.rankBadge,
            {
              borderColor: definition.borderColor,
              shadowColor: definition.borderColor,
            },
            pulseStyle,
          ]}
        >
          <Text style={[styles.rankLetter, { color: definition.badgeTextColor }]}>
            {rankState.rank}
          </Text>
          <Text style={styles.rankBadgeSub}>Rank</Text>
        </Animated.View>

        <View style={styles.rankInfo}>
          <Text style={styles.rankTitle}>{rankState.title}</Text>
          <Text style={styles.rankXP}>{xpLabel}</Text>
          <HunterXPBar progressPercent={rankState.progressPercent} color={definition.borderColor} />

          {/* Dual XP + Coin + Streak Stats Row */}
          <View style={profileStyles.dualStatRow}>
            <View style={profileStyles.statChip}>
              <Text style={profileStyles.statChipIcon}>⚡</Text>
              <Text style={profileStyles.statChipValue}>{formatXP(profile.totalXP)}</Text>
              <Text style={profileStyles.statChipLabel}>XP</Text>
            </View>
            <View style={profileStyles.statDivider} />
            <View style={profileStyles.statChip}>
              <Text style={profileStyles.statChipIcon}>🪙</Text>
              <Text style={[profileStyles.statChipValue, { color: '#f6c343' }]}>{formatXP(profile.coins)}</Text>
              <Text style={profileStyles.statChipLabel}>SC</Text>
            </View>
            <View style={profileStyles.statDivider} />
            <View style={profileStyles.statChip}>
              <Text style={profileStyles.statChipIcon}>🔥</Text>
              <Text style={[profileStyles.statChipValue, { color: '#ff6b35' }]}>{profile.streak}</Text>
              <Text style={profileStyles.statChipLabel}>Streak</Text>
            </View>
          </View>

          {/* Footer Row */}
          <View style={styles.rankFooterRow}>
            <Text style={styles.rankFooterText}>Daily {formatXP(profile.dailyXPEarned)}/{formatXP(summary.dailyXPCap)} XP</Text>
            <Text style={styles.rankFooterText}>{summary.equipmentMultiplierLabel}</Text>
          </View>
        </View>
      </View>
    </SystemPanel>
  );
});

function WeeklyMissionCard({
  mission,
}: {
  mission: HunterWeeklyMission;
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
  onSave: (updates: { title: string; xp: number; subject: string }) => void;
}) {
  const [title, setTitle] = useState("");
  const [xp, setXP] = useState(60);
  const [subject, setSubject] = useState("Maths");

  useEffect(() => {
    if (!mission) {
      setSubject("Maths");
      return;
    }
    setTitle(mission.title);
    setXP(Math.max(40, Math.min(80, mission.xp)));
    setSubject(mission.subject || "Maths");
  }, [mission]);

  const subjectGroups = [
    ["Maths", "Physics", "Science"],
    ["Islamic", "HisGeo", "Philo"],
    ["Arabic", "French", "English"],
    ["General"],
  ];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>📝 Mission Title</Text>
            <Pressable onPress={onClose} style={styles.iconButton}>
              <MaterialCommunityIcons name="close" size={18} color={HUNTER_COLORS.primaryText} />
            </Pressable>
          </View>

          <TextInput
            value={title}
            onChangeText={setTitle}
            multiline
            style={styles.modalInput}
            placeholder="Mission title"
            placeholderTextColor={HUNTER_COLORS.secondaryText}
          />

          <Text style={styles.modalLabel}>📚 Subject</Text>
          <View style={{ gap: spacing.xs }}>
            {subjectGroups.map((group, i) => (
              <View key={i} style={{ flexDirection: "row", gap: spacing.xs }}>
                {group.map((sub) => {
                  const isMain = ["Maths", "Physics", "Science"].includes(sub);
                  const isSelected = subject === sub;
                  return (
                    <Pressable
                      key={sub}
                      onPress={() => setSubject(sub)}
                      style={[
                        styles.subjectSelectBtn,
                        isSelected && styles.subjectSelectBtnActive
                      ]}
                    >
                      <Text style={[
                        styles.subjectSelectText,
                        isSelected && styles.subjectSelectTextActive
                      ]}>
                        {sub}{isMain ? "⭐" : ""}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          <View style={{ marginTop: spacing.md }}>
            <XPSelector value={xp} onChange={setXP} />
          </View>

          <View style={styles.buttonRow}>
            <AppButton label="Cancel" variant="secondary" style={styles.modalAction} onPress={onClose} />
            <AppButton
              label="Save"
              style={styles.modalAction}
              onPress={() => onSave({ title, xp, subject })}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export const MissionCard = React.memo(function MissionCard({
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
  const strikeAnim = useRef(new Animated.Value(completed ? 1 : 0)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (completed) {
      Animated.sequence([
        Animated.timing(glowAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.timing(glowAnim, { toValue: 0, duration: 600, useNativeDriver: true }),
      ]).start();
      Animated.timing(strikeAnim, { toValue: 1, duration: 350, useNativeDriver: false }).start();
    }
  }, [completed, glowAnim, strikeAnim]);

  const strikeWidth = strikeAnim.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });

  // Difficulty glow color based on mission event
  const glowColor =
    mission.event === "hours"
      ? "rgba(74, 108, 247, 0.35)"    // Blue — Endurance
      : mission.event === "physics"
        ? "rgba(255, 107, 53, 0.35)"   // Orange — Intensity
        : "rgba(48, 209, 88, 0.35)";   // Green — Discipline

  return (
    <Pressable
      disabled={completed}
      onPress={() => onComplete(mission.id)}
      style={({ pressed }) => [
        missionStyles.card,
        { borderLeftColor: mission.accentColor, shadowColor: mission.accentColor },
        completed && missionStyles.cardDone,
        pressed && !completed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
      ]}
    >
      {/* Difficulty glow overlay */}
      <Animated.View
        pointerEvents="none"
        style={[
          missionStyles.glowOverlay,
          {
            backgroundColor: glowColor,
            opacity: completed ? glowAnim : 0.15,
          },
        ]}
      />

      {/* Top Row: Icon + Category Badge */}
      <View style={missionStyles.topRow}>
        <View style={missionStyles.categoryRow}>
          <Text style={missionStyles.icon}>{completed ? "✅" : mission.icon}</Text>
          <View style={[missionStyles.categoryBadge, { backgroundColor: mission.accentColor }]}>
            <Text style={missionStyles.categoryText}>
              {isMainSubject(mission.subject) ? `${mission.subject} ⭐` : mission.subject}
            </Text>
          </View>
        </View>

        {/* Action buttons */}
        <View style={missionStyles.actionRow}>
          {onEdit && !completed && (
            <Pressable
              onPress={(event) => {
                event.stopPropagation();
                onEdit(mission);
              }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={missionStyles.editBtn}
            >
              <MaterialCommunityIcons name="pencil-outline" size={18} color="#00e5ff" />
            </Pressable>
          )}
          {onDelete && canDelete && !completed && (
            <Pressable
              onPress={(event) => {
                event.stopPropagation();
                onDelete(mission.id);
              }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={missionStyles.deleteBtn}
            >
              <MaterialCommunityIcons name="trash-can-outline" size={18} color="#ff3b30" />
            </Pressable>
          )}
        </View>
      </View>

      {/* Mission Title — FULL display, no truncation, supports Arabic+English */}
      <View style={missionStyles.titleBlock}>
        <Text style={[missionStyles.title, completed && missionStyles.titleDone]}>
          {mission.title}
        </Text>
        {/* Strike-through animation overlay */}
        {completed && (
          <Animated.View style={[missionStyles.strikeOverlay, { width: strikeWidth }]} />
        )}
      </View>

      {/* Bottom Row: Dual Rewards */}
      <View style={missionStyles.rewardRow}>
        {completed ? (
          <Text style={missionStyles.doneLabel}>MISSION COMPLETE</Text>
        ) : (
          <>
            <View style={missionStyles.rewardChip}>
              <Text style={missionStyles.rewardIcon}>⚡</Text>
              <Text style={missionStyles.rewardValue}>{mission.xp} XP</Text>
            </View>
            {mission.coins > 0 && (
              <View style={missionStyles.rewardChip}>
                <Text style={missionStyles.rewardIcon}>🪙</Text>
                <Text style={[missionStyles.rewardValue, { color: "#f6c343" }]}>{mission.coins} SC</Text>
              </View>
            )}
          </>
        )}
      </View>
    </Pressable>
  );
});

export function DailyMissionsPanel() {
  const {
    profile,
    completeDailyMission,
    updateDailyMission,
    addDailyMission,
    deleteDailyMission,
  } = useHunter();
  const [editingMission, setEditingMission] = useState<HunterMission | null>(null);
  const canAdd = profile.dailyMissions.length < DAILY_MISSION_COUNT;
  const canDelete = profile.dailyMissions.length > DAILY_MISSION_COUNT;
  const [now, setNow] = useState(() => new Date());
  const completedCount = profile.dailyMissions.filter((m) => m.completedAt).length;
  const totalCount = profile.dailyMissions.length;

  const debouncedComplete = useMemo(
    () => debounce((id: string) => void completeDailyMission(id), 300),
    [completeDailyMission]
  );

  useEffect(() => {
    const intervalId = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(intervalId);
  }, []);

  const endOfDay = useMemo(() => {
    const d = new Date(now);
    d.setHours(23, 59, 59, 999);
    return d;
  }, [now]);
  
  const remainingMs = Math.max(0, endOfDay.getTime() - now.getTime());
  const h = Math.floor(remainingMs / (1000 * 60 * 60));
  const m = Math.floor((remainingMs % (1000 * 60 * 60)) / (1000 * 60));
  const s = Math.floor((remainingMs % (1000 * 60)) / 1000);
  const timeString = `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;

  return (
    <SystemPanel>
      <View style={styles.questInfoHeader}>
        <MaterialCommunityIcons name="information-variant" size={20} color="#00e5ff" style={styles.questInfoIcon} />
        <Text style={styles.questInfoHeaderText}>QUEST INFO</Text>
      </View>
      
      <View style={styles.questInfoDivider} />
      
      <Text style={styles.questInfoMainTitle}>DAILY QUEST — CLEAR THE GOALS</Text>

      {/* Progress indicator */}
      <View style={missionStyles.progressRow}>
        <Text style={missionStyles.progressText}>{completedCount}/{totalCount} CLEARED</Text>
        <View style={missionStyles.progressTrack}>
          <View style={[missionStyles.progressFill, { width: `${totalCount > 0 ? (completedCount / totalCount) * 100 : 0}%` }]} />
        </View>
      </View>
      
      <Text style={styles.questInfoSectionTitle}>GOALS</Text>
      
      {/* Mission Cards — full-width, no truncation */}
      <View style={missionStyles.list}>
        {profile.dailyMissions.map((mission) => (
          <MissionCard
            key={mission.id}
            mission={mission}
            onComplete={debouncedComplete}
            onEdit={setEditingMission}
            onDelete={(missionId) => void deleteDailyMission(missionId)}
            canDelete={canDelete}
          />
        ))}
      </View>

      {canAdd && (
        <View style={styles.buttonRow}>
          <Pressable
            onPress={() => void addDailyMission()}
            style={({ pressed }) => [
              styles.systemButton,
              styles.systemButtonPrimary,
              pressed && styles.systemButtonPressed,
              { marginTop: spacing.sm }
            ]}
          >
            <Text style={styles.systemButtonText}>+ Add Mission</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.penaltyWarningBox}>
        <Text style={styles.penaltyWarningTitle}>⚠️ CAUTION! PENALTIES APPLY</Text>
        <Text style={styles.penaltyWarningDesc}>IF QUEST REMAINS INCOMPLETE.</Text>
      </View>
      
      <Text style={styles.questInfoTimer}>⏱️ {timeString}</Text>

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
  const { profile } = useHunter();
  const [now, setNow] = useState(() => new Date());
  const resetDate = useMemo(() => nextMondayResetDate(now), [now]);
  const countdown = formatCountdownToDate(resetDate, now);

  useEffect(() => {
    const intervalId = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(intervalId);
  }, []);

  return (
    <SystemPanel>
      <View style={styles.systemHeaderRow}>
        <View style={{flexDirection: "row", alignItems: "center", gap: spacing.sm}}>
          <Text style={styles.weeklyDungeonIcon}>⚔️</Text>
          <Text style={styles.systemTitle}>WEEKLY DUNGEON RAID</Text>
        </View>
      </View>
      <View style={styles.weeklyResetRow}>
        <Text style={styles.weeklyResetText}>RESETS IN: {countdown} ⏱️</Text>
      </View>
      <View style={styles.missionList}>
        {profile.weeklyMissions.map((mission) => (
          <WeeklyMissionCard key={mission.id} mission={mission} />
        ))}
      </View>
    </SystemPanel>
  );
}

export function BossBattlePanel() {
  const { profile, startBossBattle, defeatBoss, enterRedGate } = useHunter();
  const [now, setNow] = useState(() => new Date());
  const pulseStyle = usePulse();
  const boss = profile.bossBattle;
  const gateOpen = isBossWindowOpen(profile, now);
  const started = Boolean(boss.startedAt);
  const startedAt = boss.startedAt ? new Date(boss.startedAt).getTime() : 0;
  
  const remainingSeconds = started
    ? Math.max(0, boss.durationSeconds - Math.round((now.getTime() - startedAt) / 1000))
    : boss.durationSeconds;

  // Entrance animation
  const bossSlideIn = useRef(new Animated.Value(60)).current;
  const bossFadeIn = useRef(new Animated.Value(0)).current;
  const bossGlowPulse = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(bossSlideIn, {
        toValue: 0, friction: 6, tension: 50, useNativeDriver: true
      }),
      Animated.timing(bossFadeIn, {
        toValue: 1, duration: 400, useNativeDriver: true
      }),
    ]).start();

    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bossGlowPulse, {
          toValue: 1, duration: 1200, useNativeDriver: true
        }),
        Animated.timing(bossGlowPulse, {
          toValue: 0.4, duration: 1200, useNativeDriver: true
        }),
      ])
    );
    glowLoop.start();
    return () => glowLoop.stop();
  }, [bossSlideIn, bossFadeIn, bossGlowPulse]);

  useEffect(() => {
    const intervalId = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(intervalId);
  }, []);

  return (
    <Animated.View style={{
      transform: [{ translateY: bossSlideIn }],
      opacity: bossFadeIn,
    }}>
      <Animated.View style={{
        position: 'absolute', top: -1, left: -1, right: -1, bottom: -1,
        borderRadius: 17, borderWidth: 2, borderColor: '#ff2244',
        opacity: bossGlowPulse,
      }} pointerEvents="none" />
      <SystemPanel style={[styles.bossPanel, { alignItems: 'center' }]}>
        <Animated.View style={[styles.redGateAura, pulseStyle]} />
      
        <Text style={styles.redGateEyebrow}>🔴 RED GATE OPENED</Text>
        <Text style={styles.bossName}>{boss.name}</Text>
      
        <View style={styles.bossDetailsBox}>
          <Text style={styles.bossDetailText}>MISSION: {boss.subject}</Text>
          <Text style={styles.bossDetailText}>REWARD: {boss.rewardXP} ⚡</Text>
          <Text style={styles.bossPenaltyText}>PENALTY IF FAILED: -150 XP</Text>
        </View>
      
        <Text style={styles.bossTimer}>⏱️  {formatBossTimer(remainingSeconds)}</Text>

        <View style={styles.bossActionRow}>
          {!started && gateOpen && !boss.defeated && (
             <Pressable
               onPress={() => enterRedGate()}
               style={({ pressed }) => [styles.bossEnterBtn, pressed && {opacity: 0.8}]}
             >
               <Text style={styles.bossEnterBtnText}>ENTER GATE</Text>
             </Pressable>
          )}
          {(started || !gateOpen || boss.defeated) && (
             <Pressable
               disabled={!gateOpen || boss.defeated || !started || remainingSeconds <= 0}
               onPress={() => void defeatBoss()}
               style={({ pressed }) => [
                 styles.bossEnterBtn, 
                 (!gateOpen || boss.defeated || !started || remainingSeconds <= 0) && {opacity: 0.5},
                 pressed && {opacity: 0.8}
               ]}
             >
               <Text style={styles.bossEnterBtnText}>{boss.defeated ? "BOSS SLAIN" : "DEFEAT BOSS"}</Text>
             </Pressable>
          )}
        </View>
      </SystemPanel>
    </Animated.View>
  );
}

export function HunterStatsPanel() {
  const { profile, summary } = useHunter();
  const rankState = getRankState(profile.totalXP);

  const combatStats = [
    { icon: "⚡", label: "Total XP", value: formatXP(profile.totalXP) },
    { icon: "🪙", label: "Shadow Coins", value: formatXP(profile.coins), color: "#f6c343" },
    { icon: "📊", label: "Daily XP", value: `${formatXP(profile.dailyXPEarned)}/${formatXP(summary.dailyXPCap)}` },
    { icon: "🔥", label: "Streak", value: `${profile.streak}d (Best: ${profile.stats.bestStreak}d)`, color: "#ff6b35" },
  ];

  const progressStats = [
    { icon: "📋", label: "Missions", value: profile.stats.totalMissions.toString() },
    { icon: "💀", label: "Bosses", value: profile.stats.totalBossesDefeated.toString() },
    { icon: "⚠️", label: "Penalties", value: profile.stats.totalPenalties.toString(), color: "#ff3b30" },
    { icon: "🏆", label: "Achievements", value: `${summary.achievementsEarned}/${summary.achievementTotal}` },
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

      {/* Combat & Economy Section */}
      <View style={profileStyles.statSectionHeader}>
        <Text style={profileStyles.statSectionTitle}>COMBAT & ECONOMY</Text>
      </View>
      <View style={styles.statsGrid}>
        {combatStats.map((stat) => (
          <View key={stat.label} style={styles.statCell}>
            <Text style={styles.statLabel}>{stat.icon} {stat.label}</Text>
            <Text numberOfLines={2} style={[styles.statValue, stat.color ? { color: stat.color } : undefined]}>
              {stat.value}
            </Text>
          </View>
        ))}
      </View>

      {/* Progress Section */}
      <View style={profileStyles.statSectionHeader}>
        <Text style={profileStyles.statSectionTitle}>PROGRESSION</Text>
      </View>
      <View style={styles.statsGrid}>
        {progressStats.map((stat) => (
          <View key={stat.label} style={styles.statCell}>
            <Text style={styles.statLabel}>{stat.icon} {stat.label}</Text>
            <Text numberOfLines={2} style={[styles.statValue, stat.color ? { color: stat.color } : undefined]}>
              {stat.value}
            </Text>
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

// ── V5: Shadow Army Panel ─────────────────────────────────────────────────
export function ShadowArmyPanel() {
  const { profile, ariseShadow, sellShadow } = useHunter();
  const arisenCount = profile.shadowArmy.filter((s) => s.arisen).length;

  return (
    <SystemPanel>
      <View style={styles.systemHeaderRow}>
        <View>
          <Text style={styles.systemEyebrow}>SHADOW ARMY</Text>
          <Text style={styles.systemTitle}>جيش الظلال</Text>
        </View>
        <Text style={styles.clearanceCounter}>
          {arisenCount}/{SHADOW_ARMY_DEFINITIONS.length}
        </Text>
      </View>

      <View style={v5Styles.shadowGrid}>
        {profile.shadowArmy.map((soldier) => {
          const canArise = !soldier.arisen &&
            profile.stats.totalBossesDefeated >= soldier.requiredBossKills &&
            profile.coins >= soldier.requiredCoins;

          return (
            <View
              key={soldier.id}
              style={[
                v5Styles.shadowCard,
                soldier.arisen && v5Styles.shadowCardArisen,
                !soldier.arisen && !canArise && v5Styles.shadowCardLocked,
              ]}
            >
              <Text style={v5Styles.shadowIcon}>{soldier.icon}</Text>
              <View style={v5Styles.shadowInfo}>
                <Text style={[v5Styles.shadowName, !soldier.arisen && v5Styles.shadowLocked]}>
                  {soldier.name}
                </Text>
                <Text style={v5Styles.shadowTitle}>{soldier.title}</Text>
                {soldier.arisen ? (
                  <Text style={v5Styles.shadowPassive}>{soldier.passive}</Text>
                ) : (
                  <Text style={v5Styles.shadowRequirement}>
                    💀 {soldier.requiredBossKills} Bosses · 🪙 {soldier.requiredCoins} SC
                  </Text>
                )}
              </View>
              {soldier.arisen ? (
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={v5Styles.arisenBadge}>ARISEN</Text>
                  <TouchableOpacity
                    onPress={() => {
                      Alert.alert(
                        'إطلاق سراح الظل',
                        `هل تريد إطلاق سراح ${soldier.name}؟ ستحصل على ${Math.floor(soldier.requiredCoins * 0.5)} 🪙`,
                        [
                          { text: 'إلغاء', style: 'cancel' },
                          { text: 'إطلاق', style: 'destructive', onPress: () => void sellShadow(soldier.id) }
                        ]
                      );
                    }}
                    style={{
                      backgroundColor: 'rgba(255,50,50,0.15)',
                      borderColor: '#ff3333',
                      borderWidth: 1,
                      borderRadius: 6,
                      paddingVertical: 4,
                      paddingHorizontal: 8,
                      marginTop: 4,
                    }}
                  >
                    <Text style={{ color: '#ff3333', fontSize: 10, fontFamily: 'Orbitron', fontWeight: 'bold' }}>
                      إطلاق ({Math.floor(soldier.requiredCoins * 0.5)} 🪙)
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : canArise ? (
                <Pressable onPress={() => void ariseShadow(soldier.id)}>
                  <Text style={v5Styles.ariseBadge}>ARISE!</Text>
                </Pressable>
              ) : (
                <Text style={v5Styles.lockedBadge}>🔒</Text>
              )}
            </View>
          );
        })}
      </View>
    </SystemPanel>
  );
}

// ── V5: Skill Tree Panel ──────────────────────────────────────────────────
export function SkillTreePanel() {
  const { profile, upgradeSkill } = useHunter();

  return (
    <SystemPanel>
      <View style={styles.systemHeaderRow}>
        <View>
          <Text style={styles.systemEyebrow}>SKILL TREE</Text>
          <Text style={styles.systemTitle}>شجرة المهارات</Text>
        </View>
        <View style={v5Styles.skillPointsBadge}>
          <Text style={v5Styles.skillPointsText}>⭐ {profile.skillPoints} SP</Text>
        </View>
      </View>

      <View style={v5Styles.skillGrid}>
        {profile.skills.map((skill) => {
          const progressPercent = (skill.level / skill.maxLevel) * 100;
          const spCost = skill.level + 1;
          const canUpgrade = profile.skillPoints >= spCost && skill.level < skill.maxLevel;

          return (
            <View key={skill.id} style={v5Styles.skillCard}>
              <View style={v5Styles.skillHeader}>
                <Text style={v5Styles.skillIcon}>{skill.icon}</Text>
                <View style={v5Styles.skillNameBlock}>
                  <Text style={v5Styles.skillName}>{skill.name}</Text>
                  <Text style={v5Styles.skillNameAr}>{skill.nameAr}</Text>
                </View>
                <Text style={v5Styles.skillLevel}>LV.{skill.level}/{skill.maxLevel}</Text>
              </View>
              <View style={v5Styles.skillBar}>
                <View style={[v5Styles.skillBarFill, { width: `${progressPercent}%` }]} />
              </View>
              <Text style={v5Styles.skillDesc}>{skill.description}</Text>
              {canUpgrade && (
                <Pressable onPress={() => void upgradeSkill(skill.id)} style={v5Styles.upgradeHint}>
                  <Text style={v5Styles.upgradeText}>⬆️ UPGRADE AVAILABLE ({spCost} SP)</Text>
                </Pressable>
              )}
            </View>
          );
        })}
      </View>
    </SystemPanel>
  );
}

// ── V5: Legendary Arsenal Panel ───────────────────────────────────────────
export function LegendaryArsenalPanel() {
  const { profile, purchaseLegendaryWeapon, sellWeapon } = useHunter();

  return (
    <SystemPanel>
      <View style={styles.systemHeaderRow}>
        <View>
          <Text style={styles.systemEyebrow}>LEGENDARY ARSENAL</Text>
          <Text style={styles.systemTitle}>أسلحة أسطورية</Text>
        </View>
        <Text style={styles.clearanceCounter}>
          {profile.legendaryWeapons.length}/{LEGENDARY_WEAPONS.length}
        </Text>
      </View>

      <View style={v5Styles.legendaryGrid}>
        {LEGENDARY_WEAPONS.map((weapon) => {
          const owned = profile.legendaryWeapons.includes(weapon.id);
          const equipped = profile.equippedLegendary === weapon.id;
          const canBuy = !owned && profile.coins >= weapon.cost;

          return (
            <Pressable
              key={weapon.id}
              disabled={owned || !canBuy}
              onPress={() => void purchaseLegendaryWeapon(weapon.id)}
              style={[
                v5Styles.legendaryCard,
                owned && v5Styles.legendaryOwned,
                equipped && v5Styles.legendaryEquipped,
                !owned && !canBuy && v5Styles.legendaryLocked,
              ]}
            >
              <Text style={v5Styles.legendaryIcon}>{weapon.icon}</Text>
              <View style={v5Styles.legendaryInfo}>
                <Text style={v5Styles.legendaryName}>{weapon.name}</Text>
                <Text style={v5Styles.legendaryNameAr}>{weapon.nameAr}</Text>
                <Text style={v5Styles.legendaryBonus}>{weapon.bonus}</Text>
                {!owned && (
                  <Text style={[v5Styles.legendaryCost, canBuy && v5Styles.legendaryCostReady]}>
                    🪙 {weapon.cost} SC
                  </Text>
                )}
              </View>
              {equipped ? (
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={v5Styles.equippedBadge}>EQUIPPED</Text>
                  {profile.legendaryWeapons.length > 1 && (
                    <TouchableOpacity
                      onPress={(event) => {
                        event.stopPropagation();
                        Alert.alert(
                          'بيع السلاح',
                          `هل تريد بيع ${weapon.nameAr}؟ ستحصل على ${Math.floor(weapon.cost * 0.5)} 🪙`,
                          [
                            { text: 'إلغاء', style: 'cancel' },
                            { text: 'بيع', style: 'destructive', onPress: () => void sellWeapon(weapon.id) }
                          ]
                        );
                      }}
                      style={{
                        backgroundColor: 'rgba(255,50,50,0.15)',
                        borderColor: '#ff3333',
                        borderWidth: 1,
                        borderRadius: 6,
                        paddingVertical: 4,
                        paddingHorizontal: 8,
                        marginTop: 4,
                      }}
                    >
                      <Text style={{ color: '#ff3333', fontSize: 10, fontFamily: 'Orbitron', fontWeight: 'bold' }}>
                        بيع ({Math.floor(weapon.cost * 0.5)} 🪙)
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              ) : owned ? (
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={v5Styles.ownedBadge}>OWNED</Text>
                  {profile.legendaryWeapons.length > 1 && (
                    <TouchableOpacity
                      onPress={(event) => {
                        event.stopPropagation();
                        Alert.alert(
                          'بيع السلاح',
                          `هل تريد بيع ${weapon.nameAr}؟ ستحصل على ${Math.floor(weapon.cost * 0.5)} 🪙`,
                          [
                            { text: 'إلغاء', style: 'cancel' },
                            { text: 'بيع', style: 'destructive', onPress: () => void sellWeapon(weapon.id) }
                          ]
                        );
                      }}
                      style={{
                        backgroundColor: 'rgba(255,50,50,0.15)',
                        borderColor: '#ff3333',
                        borderWidth: 1,
                        borderRadius: 6,
                        paddingVertical: 4,
                        paddingHorizontal: 8,
                        marginTop: 4,
                      }}
                    >
                      <Text style={{ color: '#ff3333', fontSize: 10, fontFamily: 'Orbitron', fontWeight: 'bold' }}>
                        بيع ({Math.floor(weapon.cost * 0.5)} 🪙)
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </SystemPanel>
  );
}

// ── V5: Extra Gates Panel ─────────────────────────────────────────────────
export function ExtraGatesPanel() {
  const { profile, enterExtraGate, completeExtraGate } = useHunter();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const intervalId = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(intervalId);
  }, []);

  const gates = useMemo(
    () =>
      [...profile.extraGates].sort((left, right) => {
        const leftTime = left.availableAt ? new Date(left.availableAt).getTime() : 0;
        const rightTime = right.availableAt ? new Date(right.availableAt).getTime() : 0;
        return rightTime - leftTime;
      }),
    [profile.extraGates],
  );

  return (
    <SystemPanel>
      <View style={styles.systemHeaderRow}>
        <View>
          <Text style={styles.systemEyebrow}>EXTRA GATES</Text>
          <Text style={styles.systemTitle}>البوابات الإضافية</Text>
        </View>
        <MaterialCommunityIcons name="gate" size={22} color="#00e5ff" />
      </View>

      <View style={v5Styles.gateGrid}>
        {gates.length === 0 ? (
          <View style={v5Styles.gateCardEmpty}>
            <Text style={v5Styles.gateEmptyTitle}>No extra gates unlocked yet.</Text>
            <Text style={v5Styles.gateEmptyText}>
              Defeat the Red Gate boss to spawn an extra E, D, C, or B gate.
            </Text>
          </View>
        ) : (
          gates.map((gate) => (
            <ExtraGateCard
              key={gate.id}
              gate={gate}
              now={now}
              onEnter={() => void enterExtraGate(gate.id)}
              onComplete={() => void completeExtraGate(gate.id)}
            />
          ))
        )}
      </View>
    </SystemPanel>
  );
}

type ExtraGateStatus = "cooldown" | "available" | "active" | "expired" | "completed";

function getExtraGateStatus(gate: ExtraGate, now: Date): ExtraGateStatus {
  const nowTime = now.getTime();
  const availableAt = gate.availableAt ? new Date(gate.availableAt).getTime() : null;
  const expiresAt = gate.expiresAt ? new Date(gate.expiresAt).getTime() : null;

  if (gate.completedAt) {
    return "completed";
  }

  if (expiresAt != null && expiresAt <= nowTime) {
    return "expired";
  }

  if (gate.active) {
    return "active";
  }

  if (availableAt != null && availableAt > nowTime) {
    return "cooldown";
  }

  return "available";
}

function getExtraGateMeta(gate: ExtraGate, now: Date) {
  const status = getExtraGateStatus(gate, now);
  const availableAt = gate.availableAt ? new Date(gate.availableAt) : null;
  const expiresAt = gate.expiresAt ? new Date(gate.expiresAt) : null;

  switch (status) {
    case "cooldown":
      return {
        status,
        badge: "COOLDOWN",
        badgeStyle: v5Styles.gateBadgeCooldown,
        helper: availableAt ? "Opens in " + formatCountdownToDate(availableAt, now) : "Cooling down",
      };
    case "active":
      return {
        status,
        badge: "ACTIVE",
        badgeStyle: v5Styles.gateBadgeActive,
        helper: expiresAt ? "Clear before " + formatCountdownToDate(expiresAt, now) + " ends" : "Gate entered",
      };
    case "completed":
      return {
        status,
        badge: "CLEARED",
        badgeStyle: v5Styles.gateBadgeCompleted,
        helper: gate.completedAt
          ? "Cleared on " + new Date(gate.completedAt).toLocaleString()
          : "Gate cleared",
      };
    case "expired":
      return {
        status,
        badge: "EXPIRED",
        badgeStyle: v5Styles.gateBadgeExpired,
        helper: "The gate window has expired.",
      };
    case "available":
    default:
      return {
        status: "available" as const,
        badge: "AVAILABLE",
        badgeStyle: v5Styles.gateBadgeAvailable,
        helper: expiresAt ? "Available for " + formatCountdownToDate(expiresAt, now) : "Ready to enter",
      };
  }
}

const GATE_RANK_COLORS: Record<string, string> = {
  E: '#888888', D: '#00ff88', C: '#4488ff', B: '#aa44ff',
};

function ExtraGateCard({
  gate,
  now,
  onEnter,
  onComplete,
}: {
  gate: ExtraGate;
  now: Date;
  onEnter: () => void;
  onComplete: () => void;
}) {
  const meta = getExtraGateMeta(gate, now);
  const canEnter = meta.status === "available";
  const canComplete = meta.status === "active";

  // Entrance animation
  const slideIn = useRef(new Animated.Value(60)).current;
  const fadeIn = useRef(new Animated.Value(0)).current;
  const glowPulse = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(slideIn, {
        toValue: 0, friction: 6, tension: 50, useNativeDriver: true
      }),
      Animated.timing(fadeIn, {
        toValue: 1, duration: 400, useNativeDriver: true
      }),
    ]).start();

    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glowPulse, {
          toValue: 1, duration: 1200, useNativeDriver: true
        }),
        Animated.timing(glowPulse, {
          toValue: 0.4, duration: 1200, useNativeDriver: true
        }),
      ])
    );
    glowLoop.start();
    return () => glowLoop.stop();
  }, [slideIn, fadeIn, glowPulse]);

  const borderColor = GATE_RANK_COLORS[gate.rank] || '#00e5ff';

  return (
    <Animated.View
      style={[
        v5Styles.gateCard,
        meta.status === "active" && v5Styles.gateCardActive,
        meta.status === "completed" && v5Styles.gateCardCompleted,
        meta.status === "expired" && v5Styles.gateCardExpired,
        {
          transform: [{ translateY: slideIn }],
          opacity: fadeIn,
          borderColor,
        },
      ]}
    >
      {/* Animated glow border overlay */}
      <Animated.View
        pointerEvents="none"
        style={{
          ...StyleSheet.absoluteFillObject,
          borderRadius: 12,
          borderWidth: 2,
          borderColor,
          opacity: glowPulse,
        }}
      />

      <View style={v5Styles.gateHeaderRow}>
        <View style={v5Styles.gateRankBadge}>
          <Text style={v5Styles.gateRankText}>{gate.rank}</Text>
        </View>
        <View style={v5Styles.gateInfo}>
          <Text style={v5Styles.gateName}>{gate.name}</Text>
          <Text style={v5Styles.gateDetails}>
            {gate.timeLimitMinutes}min - {gate.rewardXP} XP - {gate.rewardCoins} SC
          </Text>
        </View>
        <View style={[v5Styles.gateStatusBadge, meta.badgeStyle]}>
          <Text style={v5Styles.gateStatusText}>{meta.badge}</Text>
        </View>
      </View>

      <Text style={v5Styles.gateHelperText}>{meta.helper}</Text>

      <View style={v5Styles.gateActionRow}>
        {canEnter ? (
          <AppButton label="Enter Gate" onPress={onEnter} style={v5Styles.gateActionButton} />
        ) : null}
        {canComplete ? (
          <AppButton label="Complete Gate" onPress={onComplete} style={v5Styles.gateActionButton} />
        ) : null}
      </View>
    </Animated.View>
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
    shadowOpacity: 0.9,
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
    fontFamily: "Orbitron",
  },
  systemTitle: {
    color: "#c8d4ff",
    fontSize: 19,
    fontWeight: "900",
    letterSpacing: 2,
    textTransform: "uppercase",
    fontFamily: "Orbitron",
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
    fontFamily: "Orbitron",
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
    fontFamily: "Orbitron",
  },
  missionTitle: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 15,
    fontWeight: "800",
    lineHeight: 22,
    textAlign: "right",
    writingDirection: "rtl",
    fontFamily: "Orbitron",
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
    fontFamily: "Orbitron",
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
    fontFamily: "Orbitron",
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
    borderColor: "#ff3b30",
    shadowColor: "#ff3b30",
    shadowOpacity: 0.9,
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
    fontFamily: "Orbitron",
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
  questInfoHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  questInfoIcon: {
    borderWidth: 1,
    borderColor: "#00e5ff",
    borderRadius: 10,
    padding: 2,
  },
  questInfoHeaderText: {
    color: "#00e5ff",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 2,
    fontFamily: Fonts.mono,
  },
  questInfoDivider: {
    height: 1,
    backgroundColor: "rgba(0, 229, 255, 0.3)",
    marginVertical: spacing.xs,
  },
  questInfoMainTitle: {
    color: "#c8d4ff",
    fontSize: 16,
    fontWeight: "900",
    fontFamily: Fonts.mono,
    textAlign: "center",
    letterSpacing: 1,
  },
  questInfoSectionTitle: {
    color: "#30d158",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 2,
    fontFamily: Fonts.mono,
    marginTop: spacing.sm,
  },
  questInfoList: {
    gap: spacing.sm,
    marginVertical: spacing.xs,
  },
  questInfoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  questInfoRowDone: {
    opacity: 0.5,
  },
  questInfoBullet: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 14,
    fontWeight: "900",
  },
  questInfoSubject: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  questInfoSubjectText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  questInfoTitle: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 14,
    fontWeight: "500",
    flex: 1,
    fontFamily: Fonts.sans,
  },
  questInfoTitleDone: {
    textDecorationLine: "line-through",
  },
  questInfoEditBtn: {
    padding: 4,
  },
  questInfoStatus: {
    fontSize: 16,
    fontWeight: "bold",
    fontFamily: Fonts.mono,
  },
  questInfoStatusDone: {
    color: "#30d158",
  },
  penaltyWarningBox: {
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  penaltyWarningTitle: {
    color: "#ff3b30",
    fontSize: 14,
    fontWeight: "bold",
    fontFamily: Fonts.mono,
    letterSpacing: 1.5,
    textAlign: "center",
  },
  penaltyWarningDesc: {
    color: "#ff3b30",
    fontSize: 13,
    fontWeight: "bold",
    fontFamily: Fonts.mono,
    letterSpacing: 1.5,
    textAlign: "center",
    marginTop: 4,
  },
  questInfoTimer: {
    color: "#c8d4ff",
    fontSize: 24,
    fontWeight: "900",
    textAlign: "center",
    marginTop: spacing.sm,
    fontFamily: Fonts.mono,
  },
  subjectSelectBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: HUNTER_COLORS.border,
    backgroundColor: HUNTER_COLORS.background,
    flex: 1,
    alignItems: "center",
  },
  subjectSelectBtnActive: {
    borderColor: HUNTER_COLORS.accent,
    backgroundColor: "rgba(74, 108, 247, 0.15)",
  },
  subjectSelectText: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 11,
    fontWeight: "900",
  },
  subjectSelectTextActive: {
    color: HUNTER_COLORS.primaryText,
  },
  weeklyDungeonIcon: {
    fontSize: 18,
  },
  weeklyResetRow: {
    paddingVertical: spacing.sm,
    alignItems: "center",
  },
  weeklyResetText: {
    color: HUNTER_COLORS.secondaryText,
    fontFamily: Fonts.mono,
    fontSize: 12,
    letterSpacing: 1,
  },
  bossDetailsBox: {
    backgroundColor: "rgba(255,59,48,0.1)",
    padding: spacing.md,
    borderRadius: 8,
    marginVertical: spacing.md,
    gap: spacing.sm,
    width: "100%",
  },
  bossDetailText: {
    color: "#c8d4ff",
    fontFamily: Fonts.sans,
    fontSize: 14,
    fontWeight: "500",
  },
  bossPenaltyText: {
    color: "#ff3b30",
    fontFamily: Fonts.mono,
    fontSize: 14,
    fontWeight: "bold",
  },
  bossActionRow: {
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.md,
    width: "100%",
  },
  bossEnterBtn: {
    flex: 1,
    backgroundColor: "#ff3b30",
    paddingVertical: 12,
    alignItems: "center",
    borderRadius: 8,
  },
  bossEnterBtnText: {
    color: "#ffffff",
    fontFamily: Fonts.mono,
    fontWeight: "bold",
    fontSize: 14,
  },
});

// ── Profile Dashboard Styles ──────────────────────────────────────────────
const profileStyles = StyleSheet.create({
  dualStatRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(0, 0, 0, 0.35)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(74, 108, 247, 0.2)",
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  statChip: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  statChipIcon: {
    fontSize: 16,
  },
  statChipValue: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 17,
    fontWeight: "900",
    fontFamily: "Orbitron",
  },
  statChipLabel: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  statDivider: {
    width: 1,
    height: 28,
    backgroundColor: "rgba(74, 108, 247, 0.25)",
  },
  missionRewardCol: {
    alignItems: "flex-end",
    gap: 1,
    minWidth: 52,
  },
  missionCoinReward: {
    color: "#f6c343",
    fontSize: 10,
    fontWeight: "800",
    fontFamily: "Orbitron",
  },
  statSectionHeader: {
    borderBottomWidth: 1,
    borderBottomColor: "rgba(74, 108, 247, 0.15)",
    paddingBottom: 4,
    marginTop: 4,
  },
  statSectionTitle: {
    color: HUNTER_COLORS.accent,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 2,
    textTransform: "uppercase",
    fontFamily: "Orbitron",
  },
});

// ── Mission Card Styles (3-Mission System) ────────────────────────────────
const missionStyles = StyleSheet.create({
  list: {
    gap: spacing.md,
    marginVertical: spacing.xs,
  },
  card: {
    position: "relative",
    overflow: "hidden",
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "rgba(74, 108, 247, 0.25)",
    borderLeftWidth: 4,
    backgroundColor: HUNTER_COLORS.card,
    padding: spacing.md,
    gap: spacing.sm,
    shadowOpacity: Platform.OS === "ios" ? 0.3 : 0,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  cardDone: {
    opacity: 0.6,
    borderColor: "rgba(48, 209, 88, 0.35)",
  },
  glowOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 14,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  categoryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  icon: {
    fontSize: 18,
  },
  categoryBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  categoryText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "900",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  actionRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  editBtn: {
    padding: 12,
    borderRadius: 8,
    backgroundColor: "rgba(0, 229, 255, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(0, 229, 255, 0.3)",
  },
  deleteBtn: {
    padding: 12,
    borderRadius: 8,
    backgroundColor: "rgba(255, 59, 48, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(255, 59, 48, 0.3)",
  },
  titleBlock: {
    position: "relative",
  },
  title: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 22,
    fontFamily: Fonts.sans,
    // No numberOfLines — full bilingual text display
  },
  titleDone: {
    color: HUNTER_COLORS.secondaryText,
  },
  strikeOverlay: {
    position: "absolute",
    left: 0,
    top: "50%",
    height: 2,
    backgroundColor: HUNTER_COLORS.success,
    borderRadius: 1,
  },
  rewardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: 2,
  },
  rewardChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: "rgba(0, 0, 0, 0.3)",
    borderWidth: 1,
    borderColor: "rgba(74, 108, 247, 0.15)",
  },
  rewardIcon: {
    fontSize: 12,
  },
  rewardValue: {
    color: "#00e5ff",
    fontSize: 12,
    fontWeight: "900",
    fontFamily: "Orbitron",
  },
  doneLabel: {
    color: HUNTER_COLORS.success,
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 2,
    fontFamily: "Orbitron",
  },
  progressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  progressText: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    fontFamily: "Orbitron",
    minWidth: 80,
  },
  progressTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(74, 108, 247, 0.15)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 3,
    backgroundColor: HUNTER_COLORS.success,
  },
});

// ── V5 System Styles ──────────────────────────────────────────────────────
const v5Styles = StyleSheet.create({
  // Shadow Army
  shadowGrid: { gap: spacing.sm },
  shadowCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "rgba(0, 229, 255, 0.3)",
    backgroundColor: "rgba(13, 20, 51, 0.85)",
    padding: spacing.md,
    shadowColor: "#00e5ff",
    shadowOpacity: Platform.OS === "ios" ? 0.25 : 0,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
  },
  shadowCardArisen: {
    borderColor: "#00e5ff",
    backgroundColor: "rgba(0, 229, 255, 0.08)",
    shadowOpacity: Platform.OS === "ios" ? 0.6 : 0,
  },
  shadowCardLocked: {
    borderColor: "rgba(107, 125, 179, 0.2)",
    opacity: 0.55,
  },
  shadowIcon: { fontSize: 32, width: 44, textAlign: "center" },
  shadowInfo: { flex: 1, gap: 2 },
  shadowName: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 16,
    fontWeight: "900",
    textAlign: "right",
    writingDirection: "rtl",
  },
  shadowTitle: {
    color: "#00e5ff",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
    textTransform: "uppercase",
    fontFamily: "Orbitron",
  },
  shadowPassive: {
    color: HUNTER_COLORS.success,
    fontSize: 11,
    fontWeight: "700",
  },
  shadowRequirement: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 11,
    fontWeight: "700",
  },
  shadowLocked: { color: HUNTER_COLORS.secondaryText },
  arisenBadge: {
    color: "#00e5ff",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.5,
    fontFamily: "Orbitron",
  },
  ariseBadge: {
    color: "#ff6b35",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 1,
    fontFamily: "Orbitron",
  },
  lockedBadge: { fontSize: 18, opacity: 0.5 },

  // Skill Tree
  skillGrid: { gap: spacing.sm },
  skillPointsBadge: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255, 214, 10, 0.5)",
    backgroundColor: "rgba(255, 214, 10, 0.08)",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  skillPointsText: {
    color: "#ffd60a",
    fontSize: 13,
    fontWeight: "900",
    fontFamily: "Orbitron",
  },
  skillCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(0, 229, 255, 0.25)",
    backgroundColor: "rgba(13, 20, 51, 0.85)",
    padding: spacing.md,
    gap: spacing.sm,
  },
  skillHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  skillIcon: { fontSize: 24 },
  skillNameBlock: { flex: 1 },
  skillName: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 1,
    textTransform: "uppercase",
    fontFamily: "Orbitron",
  },
  skillNameAr: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 12,
    fontWeight: "700",
    textAlign: "right",
    writingDirection: "rtl",
  },
  skillLevel: {
    color: "#00e5ff",
    fontSize: 13,
    fontWeight: "900",
    fontFamily: "Orbitron",
  },
  skillBar: {
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(74, 108, 247, 0.15)",
    overflow: "hidden",
  },
  skillBarFill: {
    height: "100%",
    borderRadius: 3,
    backgroundColor: "#00e5ff",
  },
  skillDesc: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 11,
    fontWeight: "700",
  },
  upgradeHint: {
    alignSelf: "flex-start",
    borderRadius: 6,
    backgroundColor: "rgba(255, 107, 53, 0.15)",
    borderWidth: 1,
    borderColor: "rgba(255, 107, 53, 0.4)",
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  upgradeText: {
    color: "#ff6b35",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    fontFamily: "Orbitron",
  },

  // Legendary Arsenal
  legendaryGrid: { gap: spacing.sm },
  legendaryCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "rgba(108, 99, 255, 0.3)",
    backgroundColor: "rgba(13, 20, 51, 0.85)",
    padding: spacing.md,
  },
  legendaryOwned: {
    borderColor: "rgba(108, 99, 255, 0.8)",
    backgroundColor: "rgba(108, 99, 255, 0.06)",
  },
  legendaryEquipped: {
    borderColor: "#00e5ff",
    backgroundColor: "rgba(0, 229, 255, 0.08)",
    shadowColor: "#00e5ff",
    shadowOpacity: Platform.OS === "ios" ? 0.5 : 0,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
  },
  legendaryLocked: {
    borderColor: "rgba(107, 125, 179, 0.15)",
    opacity: 0.5,
  },
  legendaryIcon: { fontSize: 30, width: 44, textAlign: "center" },
  legendaryInfo: { flex: 1, gap: 2 },
  legendaryName: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 15,
    fontWeight: "900",
    letterSpacing: 1,
    textTransform: "uppercase",
    fontFamily: "Orbitron",
  },
  legendaryNameAr: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 12,
    fontWeight: "700",
    textAlign: "right",
    writingDirection: "rtl",
  },
  legendaryBonus: {
    color: "#00e5ff",
    fontSize: 11,
    fontWeight: "800",
  },
  legendaryCost: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 11,
    fontWeight: "900",
  },
  legendaryCostReady: {
    color: "#f6c343",
  },
  equippedBadge: {
    color: "#00e5ff",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.5,
    fontFamily: "Orbitron",
  },
  ownedBadge: {
    color: HUNTER_COLORS.success,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.5,
    fontFamily: "Orbitron",
  },

  // Extra Gates
  gateGrid: { gap: spacing.sm },
  gateCardEmpty: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "rgba(107, 125, 179, 0.25)",
    backgroundColor: "rgba(13, 20, 51, 0.6)",
    padding: spacing.md,
    gap: spacing.xs,
  },
  gateEmptyTitle: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 14,
    fontWeight: "800",
    fontFamily: "Orbitron",
  },
  gateEmptyText: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 18,
  },
  gateCard: {
    gap: spacing.sm,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "rgba(0, 229, 255, 0.25)",
    backgroundColor: "rgba(13, 20, 51, 0.85)",
    padding: spacing.md,
  },
  gateCardActive: {
    borderColor: "rgba(0, 229, 255, 0.8)",
    backgroundColor: "rgba(0, 229, 255, 0.08)",
  },
  gateCardCompleted: {
    borderColor: "rgba(48, 209, 88, 0.55)",
    backgroundColor: "rgba(48, 209, 88, 0.08)",
  },
  gateCardExpired: {
    borderColor: "rgba(255, 59, 48, 0.35)",
    opacity: 0.72,
  },
  gateHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  gateRankBadge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#00e5ff",
    backgroundColor: "rgba(0, 229, 255, 0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  gateRankText: {
    color: "#00e5ff",
    fontSize: 18,
    fontWeight: "900",
    fontFamily: "Orbitron",
  },
  gateInfo: { flex: 1, gap: 2 },
  gateName: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 14,
    fontWeight: "800",
    textAlign: "right",
    writingDirection: "rtl",
  },
  gateDetails: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 11,
    fontWeight: "700",
  },
  gateStatusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  gateBadgeCooldown: {
    borderColor: "rgba(246, 195, 67, 0.45)",
    backgroundColor: "rgba(246, 195, 67, 0.1)",
  },
  gateBadgeAvailable: {
    borderColor: "rgba(0, 229, 255, 0.55)",
    backgroundColor: "rgba(0, 229, 255, 0.1)",
  },
  gateBadgeActive: {
    borderColor: "rgba(108, 99, 255, 0.55)",
    backgroundColor: "rgba(108, 99, 255, 0.12)",
  },
  gateBadgeCompleted: {
    borderColor: "rgba(48, 209, 88, 0.55)",
    backgroundColor: "rgba(48, 209, 88, 0.12)",
  },
  gateBadgeExpired: {
    borderColor: "rgba(255, 59, 48, 0.45)",
    backgroundColor: "rgba(255, 59, 48, 0.1)",
  },
  gateStatusText: {
    color: HUNTER_COLORS.primaryText,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    fontFamily: "Orbitron",
  },
  gateHelperText: {
    color: HUNTER_COLORS.secondaryText,
    fontSize: 12,
    fontWeight: "700",
  },
  gateActionRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  gateActionButton: {
    flex: 1,
  },
});


