import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useGateModal } from "@/app/context/gate-modal-context";
import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemQuests } from "@/app/context/system-quests-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import { useSystemVfx } from "@/app/context/system-vfx-context";
import { DailyPreparationCard } from "@/components/quests/DailyPreparationCard";
import { HabitsSection } from "@/components/quests/HabitsSection";
import { QuestRadialPulse } from "@/components/quests/QuestRadialPulse";
import { StudyLogSection } from "@/components/quests/StudyLogSection";
import { WeeklyAndRaidsSection } from "@/components/quests/WeeklyAndRaidsSection";
import {
  Banner,
  ConfirmSheet,
  RewardCard,
  StateView,
  SystemButton,
  SystemText,
  SystemWindow,
} from "@/components/system";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import {
  computeLevelState,
  LEVEL_UP_REWARDS,
  TIME_CONSTANTS,
  type SystemRank,
} from "@/lib/balance";
import {
  calculatePenaltyIgnoreCost,
  computeElapsedGateMs,
  computeRemainingGateMs,
  hasActivePenaltyQuest,
} from "@/lib/rules-engine";
import type { CoreStatKey } from "@/lib/save-schema";

type QuestsSubTab = "today" | "habits" | "raids" | "log";

type QuestRewardModalData = {
  title: string;
  subtitle?: string;
  xpEarned: number;
  goldEarned: number;
  statXpEarned?: Partial<Record<CoreStatKey, number>>;
  leveledUp?: boolean;
  level?: number;
  rank?: string;
  xpIntoLevel?: number;
  xpForNextLevel?: number;
  errorMessage?: string;
};

const SUB_TABS: Array<{ id: QuestsSubTab; label: string }> = [
  { id: "today", label: "TODAY" },
  { id: "habits", label: "HABITS" },
  { id: "raids", label: "RAIDS" },
  { id: "log", label: "LOG" },
];

export default function QuestsScreen() {
  const params = useLocalSearchParams<{ section?: string }>();
  const {
    status,
    save,
    reloadSave,
    resolvePenaltyByIgnoring,
  } = useSystemHunter();
  const {
    penaltySkipNotice,
    dismissPenaltySkipNotice,
    completeHabitToday,
    claimDailyPreparation,
    completeWeeklyGoal,
  } = useSystemQuests();
  const { openGateSetup, openActiveGate } = useGateModal();
  const { triggerFeedback } = useSystemSettings();
  const { enqueueVfx } = useSystemVfx();

  const [subTab, setSubTab] = useState<QuestsSubTab>("today");
  const [ignoreConfirmOpen, setIgnoreConfirmOpen] = useState(false);
  const [ignoringPenalty, setIgnoringPenalty] = useState(false);
  const [pulseKey, setPulseKey] = useState(0);
  const [pulseLabel, setPulseLabel] = useState("+50 XP");
  const [rewardModal, setRewardModal] = useState<QuestRewardModalData | null>(null);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);

  useEffect(() => {
    if (
      params.section === "log" ||
      params.section === "habits" ||
      params.section === "raids" ||
      params.section === "today"
    ) {
      setSubTab(params.section);
    }
  }, [params.section]);

  const nowMs = Date.now();
  const penaltyBreakdown = useMemo(() => {
    if (!save || !hasActivePenaltyQuest(save)) {
      return null;
    }
    return calculatePenaltyIgnoreCost(save, nowMs, {
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || undefined,
    });
  }, [nowMs, save]);

  const triggerPulse = (label: string) => {
    setPulseLabel(label);
    setPulseKey((k) => k + 1);
  };

  const handleCompleteHabit = async (habitId: string) => {
    const res = await completeHabitToday(habitId);
    if (!res.ok) {
      setRewardModal({
        title: "Habit Not Recorded",
        xpEarned: 0,
        goldEarned: 0,
        errorMessage: res.error,
      });
      return;
    }
    if (res.leveledUp && save) {
      const prevRank = computeLevelState(save.player.totalXP).rank;
      const levelsGained = Math.max(1, res.newLevel - save.player.level);
      enqueueVfx({
        id: `lvl_habit_${habitId}_${Date.now()}`,
        kind: "level_up",
        newLevel: res.newLevel,
        previousRank: prevRank,
        newRank: res.newRank as SystemRank,
        rankChanged: prevRank !== res.newRank,
        freeStatPointsGained: levelsGained * LEVEL_UP_REWARDS.freeStatPoints,
        goldGained: levelsGained * LEVEL_UP_REWARDS.gold,
      });
    } else {
      triggerFeedback("quest_done");
    }
    triggerPulse(`+${res.xpGranted} XP`);
    setNoticeBanner(`Habit complete · +${res.xpGranted} XP · +${res.goldGranted}g · ${res.stat} +10`);
  };

  const handleClaimDailySet = async () => {
    const res = await claimDailyPreparation();
    if (!res.ok) {
      setRewardModal({
        title: "Daily Set Not Claimed",
        xpEarned: 0,
        goldEarned: 0,
        errorMessage: res.error,
      });
      return;
    }
    if (res.leveledUp && save) {
      const prevRank = computeLevelState(save.player.totalXP).rank;
      const levelsGained = Math.max(1, res.newLevel - save.player.level);
      enqueueVfx({
        id: `lvl_daily_${Date.now()}`,
        kind: "level_up",
        newLevel: res.newLevel,
        previousRank: prevRank,
        newRank: res.newRank as SystemRank,
        rankChanged: prevRank !== res.newRank,
        freeStatPointsGained: levelsGained * LEVEL_UP_REWARDS.freeStatPoints,
        goldGained: levelsGained * LEVEL_UP_REWARDS.gold,
      });
    } else {
      triggerFeedback("quest_done");
    }
    triggerPulse(`+${res.xpGranted} XP`);
    const nextLevelState = save
      ? computeLevelState(save.player.totalXP + res.xpGranted)
      : null;
    setRewardModal({
      title: "Daily Preparation Complete",
      subtitle: `+${res.skillPointsGranted} SP awarded · Daily set claimed for today.`,
      xpEarned: res.xpGranted,
      goldEarned: res.goldGranted,
      leveledUp: res.leveledUp,
      level: res.newLevel,
      rank: res.newRank,
      xpIntoLevel: nextLevelState?.xpIntoLevel,
      xpForNextLevel: nextLevelState?.xpForNextLevel,
    });
  };

  const handleCompleteWeeklyGoal = async (goalId: string) => {
    const res = await completeWeeklyGoal(goalId);
    if (!res.ok) {
      setRewardModal({
        title: "Goal Not Claimed",
        xpEarned: 0,
        goldEarned: 0,
        errorMessage: res.error,
      });
      return;
    }
    if (res.leveledUp && save) {
      const prevRank = computeLevelState(save.player.totalXP).rank;
      const levelsGained = Math.max(1, res.newLevel - save.player.level);
      enqueueVfx({
        id: `lvl_weekly_${goalId}_${Date.now()}`,
        kind: "level_up",
        newLevel: res.newLevel,
        previousRank: prevRank,
        newRank: res.newRank as SystemRank,
        rankChanged: prevRank !== res.newRank,
        freeStatPointsGained: levelsGained * LEVEL_UP_REWARDS.freeStatPoints,
        goldGained: levelsGained * LEVEL_UP_REWARDS.gold,
      });
    } else {
      triggerFeedback("quest_done");
    }
    triggerPulse(`+${res.xpGranted} XP`);
    const nextLevelState = save
      ? computeLevelState(save.player.totalXP + res.xpGranted)
      : null;
    setRewardModal({
      title: "Weekly Goal Complete",
      subtitle: `+${res.skillPointsGranted} SP awarded.`,
      xpEarned: res.xpGranted,
      goldEarned: res.goldGranted,
      leveledUp: res.leveledUp,
      level: res.newLevel,
      rank: res.newRank,
      xpIntoLevel: nextLevelState?.xpIntoLevel,
      xpForNextLevel: nextLevelState?.xpForNextLevel,
    });
  };

  const handleConfirmIgnorePenalty = async () => {
    setIgnoringPenalty(true);
    try {
      const res = await resolvePenaltyByIgnoring();
      setIgnoreConfirmOpen(false);
      if (!res.ok) {
        setNoticeBanner(res.error);
        return;
      }
      if (res.skipped) {
        setNoticeBanner("Weekly penalty skip applied. 0 gold charged.");
        triggerFeedback("confirm");
      } else {
        setNoticeBanner(
          `Penalty ignored. ${res.goldCharged} gold deducted. XP and levels unchanged.`,
        );
        enqueueVfx({
          id: `penalty_ignore_${Date.now()}`,
          kind: "penalty_warning",
          title: "PENALTY IGNORED",
          subtitle: `${res.goldCharged} gold deducted. XP untouched.`,
        });
      }
    } finally {
      setIgnoringPenalty(false);
    }
  };

  if (status === "loading") {
    return (
      <SafeAreaView style={styles.screen} edges={["top"]}>
        <View style={styles.pad}>
          <StateView
            mode="loading"
            title="Loading QUESTS"
            message="Reading active gate, penalties, habits, and boss raids."
          />
        </View>
      </SafeAreaView>
    );
  }

  if (status === "error" || !save) {
    return (
      <SafeAreaView style={styles.screen} edges={["top"]}>
        <View style={styles.pad}>
          <StateView
            mode="error"
            title="QUESTS unavailable"
            message="Save data could not be loaded."
            actionLabel="Retry"
            onAction={() => void reloadSave()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const penaltyActive = hasActivePenaltyQuest(save) && save.pendingPenaltyQuest !== null;
  const activeGate = save.activeGate;
  const gateElapsedMins = activeGate
    ? Math.floor(computeElapsedGateMs(activeGate, nowMs) / TIME_CONSTANTS.msPerMinute)
    : 0;
  const gateRemainingMs = activeGate
    ? computeRemainingGateMs(activeGate, nowMs)
    : 0;
  const gateRemainingMins = Math.ceil(gateRemainingMs / TIME_CONSTANTS.msPerMinute);
  const effectiveIgnoreCharge = penaltyBreakdown
    ? penaltyBreakdown.willSkip
      ? 0
      : Math.min(save.player.gold, penaltyBreakdown.finalCost)
    : 0;

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.headerRow}>
          <SystemText variant="title" weight="bold">
            QUESTS
          </SystemText>
          <SystemButton
            label={activeGate ? "Open Gate" : "Enter Gate"}
            icon="door-open"
            variant={activeGate ? "primary" : "secondary"}
            onPress={() => (activeGate ? openActiveGate() : openGateSetup())}
          />
        </View>

        {/* Dismissible notice banner */}
        {noticeBanner ? (
          <View style={styles.inlineNotice}>
            <MaterialCommunityIcons
              name="information-outline"
              size={18}
              color={SYSTEM_COLORS.cyan}
            />
            <SystemText variant="caption" color={SYSTEM_COLORS.text1} style={styles.flexText}>
              {noticeBanner}
            </SystemText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss notice"
              onPress={() => setNoticeBanner(null)}
              style={styles.dismissBtn}
            >
              <MaterialCommunityIcons name="close" size={18} color={SYSTEM_COLORS.text2} />
            </Pressable>
          </View>
        ) : null}

        {penaltySkipNotice ? (
          <SystemWindow tone="violet" showSystemTag title="Penalty Blocked">
            <View style={styles.skipNoticeRow}>
              <SystemText variant="body" color={SYSTEM_COLORS.text2} style={styles.flexText}>
                {penaltySkipNotice}
              </SystemText>
              <SystemButton label="OK" variant="ghost" onPress={dismissPenaltySkipNotice} />
            </View>
          </SystemWindow>
        ) : null}

        {/* Priority 1: Penalty Survival Quest */}
        {penaltyActive ? (
          <View style={styles.penaltyWrap}>
            <Banner
              tone="penalty"
              badge="PENALTY"
              title="Penalty Survival Quest (30 min)"
              body="Complete a 30-minute survival gate to clear this penalty. Ignoring costs gold only (never XP or levels)."
              ctaLabel="Enter Penalty Gate"
              onPress={() =>
                openGateSetup({
                  isPenaltyGate: true,
                  durationMinutes: 30,
                  sessionType: "revision",
                })
              }
            />
            <SystemButton
              label={
                penaltyBreakdown?.willSkip
                  ? `Use weekly skip (${penaltyBreakdown.skipSource === "tank" ? "Tank" : penaltyBreakdown.skipSource === "bellion" ? "Bellion" : "Shadow Armor"})`
                  : `Ignore penalty (${effectiveIgnoreCharge} gold)`
              }
              variant="secondary"
              fullWidth
              onPress={() => setIgnoreConfirmOpen(true)}
            />
          </View>
        ) : null}

        {/* Priority 2: Active Gate */}
        {activeGate ? (
          <Banner
            tone="gate_running"
            badge="GATE ACTIVE"
            title={`${activeGate.subject}${activeGate.pausedAt !== null ? " (break)" : ""}`}
            body={
              gateRemainingMs > 0
                ? `${gateElapsedMins}m elapsed · ${gateRemainingMins} min remaining in current gate.`
                : `Target reached (${gateElapsedMins}m elapsed). Open to claim full reward.`
            }
            ctaLabel={gateRemainingMs > 0 ? "Resume Gate" : "Claim Gate Reward"}
            onPress={openActiveGate}
          />
        ) : null}

        {/* Sub-tab bar */}
        <View style={styles.tabsRow}>
          {SUB_TABS.map((tab) => {
            const active = subTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  triggerFeedback("tab_change");
                  setSubTab(tab.id);
                }}
                style={[styles.tabBtn, active ? styles.tabBtnActive : null]}
              >
                <SystemText
                  variant="caption"
                  role="display"
                  weight="bold"
                  color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                >
                  {tab.label}
                </SystemText>
              </Pressable>
            );
          })}
        </View>

        {subTab === "today" ? (
          <DailyPreparationCard
            onClaimSet={handleClaimDailySet}
            onJumpToHabits={() => setSubTab("habits")}
          />
        ) : null}

        {subTab === "habits" ? (
          <HabitsSection onCompleteHabit={handleCompleteHabit} />
        ) : null}

        {subTab === "raids" ? (
          <WeeklyAndRaidsSection onCompleteWeeklyGoal={handleCompleteWeeklyGoal} />
        ) : null}

        {subTab === "log" ? (
          <StudyLogSection
            onLogged={({ xpGranted, subject, minutes, xpGrant }) => {
              if (xpGrant.levelsGained > 0) {
                enqueueVfx({
                  id: `lvl_log_${Date.now()}`,
                  kind: "level_up",
                  newLevel: xpGrant.newLevel,
                  previousRank: xpGrant.previousRank,
                  newRank: xpGrant.newRank,
                  rankChanged: xpGrant.previousRank !== xpGrant.newRank,
                  freeStatPointsGained: xpGrant.freeStatPointsGained,
                  goldGained: xpGrant.levelUpGoldGained,
                });
              } else {
                triggerFeedback("quest_done");
              }
              triggerPulse(`+${xpGranted} XP`);
              setNoticeBanner(`Logged ${minutes}m ${subject} · +${xpGranted} XP (0 gate bonus).`);
            }}
          />
        ) : null}
      </ScrollView>

      {/* Single radial completion pulse (§4.3) */}
      <QuestRadialPulse triggerKey={pulseKey} label={pulseLabel} />

      {/* RewardCard modal for Daily Set / Weekly Goal / Rejected claims */}
      <Modal
        visible={rewardModal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setRewardModal(null)}
      >
        <View style={styles.backdrop}>
          <View style={styles.modalWrap}>
            {rewardModal ? (
              <RewardCard
                title={rewardModal.title}
                subtitle={rewardModal.subtitle}
                xpEarned={rewardModal.xpEarned}
                goldEarned={rewardModal.goldEarned}
                statXpEarned={rewardModal.statXpEarned}
                errorMessage={rewardModal.errorMessage}
                levelProgress={
                  rewardModal.level &&
                  rewardModal.rank &&
                  rewardModal.xpIntoLevel !== undefined &&
                  rewardModal.xpForNextLevel !== undefined
                    ? {
                        level: rewardModal.level,
                        rank: rewardModal.rank,
                        xpIntoLevel: rewardModal.xpIntoLevel,
                        xpForNextLevel: rewardModal.xpForNextLevel,
                        leveledUp: rewardModal.leveledUp,
                      }
                    : undefined
                }
                actionLabel="Continue"
                onAction={() => setRewardModal(null)}
                animateOnMount
              />
            ) : null}
          </View>
        </View>
      </Modal>

      {/* Ignore Penalty Confirmation Sheet */}
      <ConfirmSheet
        visible={ignoreConfirmOpen}
        title={
          penaltyBreakdown?.willSkip
            ? "Use weekly penalty skip?"
            : "Ignore Penalty Quest?"
        }
        message={
          penaltyBreakdown?.willSkip
            ? "Your active weekly skip blocks this penalty with zero gold deducted."
            : "Ignoring deducts gold only (clamped to 0, no debt). XP and levels are never removed."
        }
        diffRows={
          penaltyBreakdown
            ? [
                {
                  label: "Base cost",
                  before: `${penaltyBreakdown.baseCost} gold`,
                  after: `${penaltyBreakdown.finalCost} gold (after modifiers)`,
                },
                {
                  label: "Gold balance",
                  before: `${save.player.gold} gold`,
                  after: `${Math.max(0, save.player.gold - effectiveIgnoreCharge)} gold`,
                },
              ]
            : undefined
        }
        destructive={!penaltyBreakdown?.willSkip}
        loading={ignoringPenalty}
        confirmLabel={
          penaltyBreakdown?.willSkip
            ? "Use skip"
            : `Pay ${effectiveIgnoreCharge} gold`
        }
        onConfirm={() => void handleConfirmIgnorePenalty()}
        onCancel={() => setIgnoreConfirmOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.void,
  },
  pad: {
    flex: 1,
    justifyContent: "center",
    padding: SYSTEM_SPACING.md,
  },
  content: {
    padding: SYSTEM_SPACING.md,
    gap: SYSTEM_SPACING.md,
    paddingBottom: SYSTEM_SPACING.xl,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  inlineNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
    paddingLeft: SYSTEM_SPACING.sm + 4,
    minHeight: MIN_TOUCH_TARGET,
  },
  skipNoticeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
  dismissBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  flexText: {
    flex: 1,
  },
  penaltyWrap: {
    gap: SYSTEM_SPACING.sm,
  },
  tabsRow: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
  },
  tabBtn: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  tabBtnActive: {
    borderBottomWidth: 2,
    borderBottomColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  backdrop: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.scrim,
    justifyContent: "center",
    padding: SYSTEM_SPACING.md,
  },
  modalWrap: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
  },
});
