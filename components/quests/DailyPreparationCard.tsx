import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { useGateModal } from "@/app/context/gate-modal-context";
import { useSystemQuests } from "@/app/context/system-quests-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  StatBar,
  SystemButton,
  SystemText,
  SystemWindow,
} from "@/components/system";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import { GOLD_REWARDS, SKILL_POINTS, XP_REWARDS } from "@/lib/balance";

type DailyPreparationCardProps = {
  onClaimSet: () => Promise<void>;
  onJumpToHabits: () => void;
};

export function DailyPreparationCard({
  onClaimSet,
  onJumpToHabits,
}: DailyPreparationCardProps) {
  const { dailyPrep, setDailyStudyTarget } = useSystemQuests();
  const { openGateSetup } = useGateModal();
  const { triggerFeedback } = useSystemSettings();
  const [editingTarget, setEditingTarget] = useState(false);
  const [claiming, setClaiming] = useState(false);

  if (!dailyPrep) {
    return null;
  }

  const handleClaim = async () => {
    if (!dailyPrep.canClaim || claiming) return;
    setClaiming(true);
    try {
      await onClaimSet();
    } finally {
      setClaiming(false);
    }
  };

  return (
    <SystemWindow
      tone={dailyPrep.alreadyClaimedToday ? "emerald" : "cyan"}
      showSystemTag
      title="Daily Preparation"
      headerRight={
        dailyPrep.alreadyClaimedToday ? (
          <View style={styles.doneBadge}>
            <MaterialCommunityIcons
              name="check-circle"
              size={14}
              color={SYSTEM_COLORS.emerald}
            />
            <SystemText
              variant="caption"
              role="display"
              weight="bold"
              color={SYSTEM_COLORS.emerald}
            >
              DONE
            </SystemText>
          </View>
        ) : (
          <SystemText
            variant="caption"
            role="display"
            weight="bold"
            color={SYSTEM_COLORS.cyan}
            tabular
          >
            {`+${XP_REWARDS.dailyQuestSetBonus} XP`}
          </SystemText>
        )
      }
    >
      <View style={styles.body}>
        {/* 1. Study Target */}
        <View style={styles.itemBlock}>
          <View style={styles.itemHead}>
            <View style={styles.statusTitle}>
              <MaterialCommunityIcons
                name={
                  dailyPrep.studyTargetDone ? "check-circle" : "circle-outline"
                }
                size={18}
                color={
                  dailyPrep.studyTargetDone
                    ? SYSTEM_COLORS.emerald
                    : SYSTEM_COLORS.text2
                }
              />
              <SystemText variant="body" weight="semibold">
                Study target
              </SystemText>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit daily study target"
              onPress={() => {
                triggerFeedback("tap");
                setEditingTarget((prev) => !prev);
              }}
              style={styles.editTargetBtn}
            >
              <SystemText
                variant="caption"
                role="display"
                weight="bold"
                color={SYSTEM_COLORS.cyan}
              >
                {editingTarget ? "Done" : "Edit"}
              </SystemText>
            </Pressable>
          </View>

          <StatBar
            label="TODAY"
            current={dailyPrep.todayStudyMinutes}
            max={dailyPrep.studyTargetMinutes}
            unit="min"
            tone={dailyPrep.studyTargetDone ? "emerald" : "cyan"}
          />

          {editingTarget ? (
            <View style={styles.targetStepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Decrease target by 15 minutes"
                onPress={() => {
                  triggerFeedback("tap");
                  setDailyStudyTarget(dailyPrep.studyTargetMinutes - 15);
                }}
                style={styles.stepBtn}
              >
                <MaterialCommunityIcons name="minus" size={18} color={SYSTEM_COLORS.text1} />
              </Pressable>
              <SystemText variant="heading" weight="bold" tabular style={styles.stepVal}>
                {`${dailyPrep.studyTargetMinutes} min`}
              </SystemText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Increase target by 15 minutes"
                onPress={() => {
                  triggerFeedback("tap");
                  setDailyStudyTarget(dailyPrep.studyTargetMinutes + 15);
                }}
                style={styles.stepBtn}
              >
                <MaterialCommunityIcons name="plus" size={18} color={SYSTEM_COLORS.cyan} />
              </Pressable>
            </View>
          ) : null}
        </View>

        <View style={styles.divider} />

        {/* 2. Today's Habits */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open today's habits"
          onPress={() => {
            triggerFeedback("tap");
            onJumpToHabits();
          }}
          style={styles.rowTap}
        >
          <View style={styles.statusTitle}>
            <MaterialCommunityIcons
              name={dailyPrep.habitsDone ? "check-circle" : "circle-outline"}
              size={18}
              color={
                dailyPrep.habitsDone ? SYSTEM_COLORS.emerald : SYSTEM_COLORS.text2
              }
            />
            <View style={styles.copyFlex}>
              <SystemText variant="body" weight="semibold">
                Today&apos;s habits
              </SystemText>
              <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
                {dailyPrep.activeHabitCount === 0
                  ? "No active habits yet — add habits in HABITS tab"
                  : `${dailyPrep.completedHabitCount} / ${dailyPrep.activeHabitCount} completed`}
              </SystemText>
            </View>
          </View>
          <MaterialCommunityIcons
            name="chevron-right"
            size={20}
            color={SYSTEM_COLORS.text2}
          />
        </Pressable>

        <View style={styles.divider} />

        {/* 3. Pinned Weakest Module 15-min review */}
        <View style={styles.itemBlock}>
          <View style={styles.itemHead}>
            <View style={styles.statusTitle}>
              <MaterialCommunityIcons
                name={
                  dailyPrep.weakestModuleDone ? "check-circle" : "circle-outline"
                }
                size={18}
                color={
                  dailyPrep.weakestModuleDone
                    ? SYSTEM_COLORS.emerald
                    : SYSTEM_COLORS.text2
                }
              />
              <View style={styles.copyFlex}>
                <SystemText variant="body" weight="semibold">
                  {dailyPrep.weakestModule
                    ? `15m review: ${dailyPrep.weakestModule.moduleName}`
                    : "Weakest module review"}
                </SystemText>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
                  {dailyPrep.weakestModule
                    ? `${dailyPrep.weakestModuleTodayMinutes} / ${dailyPrep.weakestModuleTargetMinutes} min today`
                    : "No S1 modules configured"}
                </SystemText>
              </View>
            </View>

            {dailyPrep.weakestModule && !dailyPrep.weakestModuleDone ? (
              <SystemButton
                label="15m Gate"
                variant="secondary"
                onPress={() =>
                  openGateSetup({
                    moduleId: dailyPrep.weakestModule!.moduleId,
                    subject: dailyPrep.weakestModule!.moduleName,
                    sessionType: "revision",
                    durationMinutes: dailyPrep.weakestModuleTargetMinutes,
                  })
                }
              />
            ) : null}
          </View>
        </View>

        <View style={styles.rewardLine}>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
            {`Full set reward: +${XP_REWARDS.dailyQuestSetBonus} XP · +${GOLD_REWARDS.dailyQuestSet} gold · +${SKILL_POINTS.daily} SP (once/day)`}
          </SystemText>
        </View>

        {dailyPrep.alreadyClaimedToday ? (
          <View style={styles.claimedBox}>
            <MaterialCommunityIcons
              name="check-decagram"
              size={18}
              color={SYSTEM_COLORS.emerald}
            />
            <SystemText variant="body" weight="semibold" color={SYSTEM_COLORS.emerald}>
              Completed today
            </SystemText>
          </View>
        ) : (
          <SystemButton
            label={
              dailyPrep.canClaim
                ? `Claim Daily Set (+${XP_REWARDS.dailyQuestSetBonus} XP)`
                : "Complete all 3 targets to claim"
            }
            icon={dailyPrep.canClaim ? "check-all" : "lock-outline"}
            variant="primary"
            disabled={!dailyPrep.canClaim}
            loading={claiming}
            fullWidth
            onPress={() => void handleClaim()}
          />
        )}
      </View>
    </SystemWindow>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: SYSTEM_SPACING.sm + 4,
  },
  doneBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  itemBlock: {
    gap: SYSTEM_SPACING.sm,
  },
  itemHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  statusTitle: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
  copyFlex: {
    flex: 1,
    gap: 2,
  },
  editTargetBtn: {
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    justifyContent: "center",
    alignItems: "flex-end",
  },
  targetStepper: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SYSTEM_SPACING.md,
  },
  stepBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    alignItems: "center",
    justifyContent: "center",
  },
  stepVal: {
    minWidth: 76,
    textAlign: "center",
  },
  rowTap: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  divider: {
    height: 1,
    backgroundColor: SYSTEM_COLORS.divider,
  },
  rewardLine: {
    paddingTop: 2,
  },
  claimedBox: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SYSTEM_SPACING.sm,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.emerald,
    backgroundColor: SYSTEM_COLORS.emeraldDim,
  },
});
