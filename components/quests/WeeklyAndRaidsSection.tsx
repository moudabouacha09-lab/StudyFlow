import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import { useGateModal } from "@/app/context/gate-modal-context";
import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemQuests } from "@/app/context/system-quests-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  StatBar,
  StateView,
  SystemButton,
  SystemText,
  SystemWindow,
} from "@/components/system";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_FONTS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import {
  BOSS_RAID_BALANCE,
  GOLD_REWARDS,
  SKILL_POINTS,
  TIME_CONSTANTS,
  XP_REWARDS,
} from "@/lib/balance";
import { computeWeeklyGoalProgressMinutes } from "@/lib/quests-model";

type WeeklyAndRaidsSectionProps = {
  onCompleteWeeklyGoal: (goalId: string) => Promise<void>;
};

export function WeeklyAndRaidsSection({
  onCompleteWeeklyGoal,
}: WeeklyAndRaidsSectionProps) {
  const { save, semester, createExamBossRaid } = useSystemHunter();
  const { thisWeekGoals, addWeeklyGoal, removeWeeklyGoal } = useSystemQuests();
  const { openGateSetup } = useGateModal();
  const { triggerFeedback } = useSystemSettings();

  // Weekly goal modal state
  const [goalSheetOpen, setGoalSheetOpen] = useState(false);
  const [goalTitle, setGoalTitle] = useState("");
  const [goalModuleId, setGoalModuleId] = useState<string>("");
  const [goalTargetMin, setGoalTargetMin] = useState("");
  const [goalError, setGoalError] = useState<string | null>(null);
  const [claimingGoalId, setClaimingGoalId] = useState<string | null>(null);

  // Boss raid modal state
  const [raidSheetOpen, setRaidSheetOpen] = useState(false);
  const [raidModuleId, setRaidModuleId] = useState(semester.modules[0]?.id ?? "");
  const [raidTitle, setRaidTitle] = useState("");
  const [raidDaysAhead, setRaidDaysAhead] = useState("14");
  const [raidTargetMin, setRaidTargetMin] = useState("240");
  const [raidError, setRaidError] = useState<string | null>(null);
  const [savingRaid, setSavingRaid] = useState(false);

  if (!save) return null;

  const raids = save.progress.bossRaids ?? [];
  const activeRaids = raids
    .filter((r) => !r.archived && r.status === "active")
    .sort((a, b) => a.examDateMs - b.examDateMs);
  const pastRaids = raids.filter((r) => !r.archived && r.status !== "active");

  const nowMs = Date.now();
  const tz = { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || undefined };

  const handleSaveGoal = () => {
    setGoalError(null);
    const parsedTarget = goalTargetMin.trim() ? Number.parseInt(goalTargetMin, 10) : undefined;
    if (goalTargetMin.trim() && (!parsedTarget || parsedTarget <= 0)) {
      setGoalError("Target minutes must be a positive number.");
      return;
    }
    const res = addWeeklyGoal({
      title: goalTitle,
      moduleId: goalModuleId || undefined,
      targetMinutes: parsedTarget,
    });
    if (!res.ok) {
      setGoalError(res.error ?? "Unable to add goal.");
      return;
    }
    triggerFeedback("confirm");
    setGoalTitle("");
    setGoalModuleId("");
    setGoalTargetMin("");
    setGoalSheetOpen(false);
  };

  const handleClaimGoal = async (goalId: string) => {
    if (claimingGoalId) return;
    setClaimingGoalId(goalId);
    try {
      await onCompleteWeeklyGoal(goalId);
    } finally {
      setClaimingGoalId(null);
    }
  };

  const handleCreateRaid = async () => {
    setRaidError(null);
    const mod = semester.modules.find((m) => m.id === raidModuleId);
    if (!mod) {
      setRaidError("Select a module for the exam raid.");
      return;
    }
    const days = Number.parseInt(raidDaysAhead, 10);
    const target = Number.parseInt(raidTargetMin, 10);
    if (!Number.isFinite(days) || days < 1) {
      setRaidError("Days until exam must be at least 1.");
      return;
    }
    if (!Number.isFinite(target) || target <= 0) {
      setRaidError("Target gate minutes must be a positive whole number.");
      return;
    }
    setSavingRaid(true);
    try {
      const res = await createExamBossRaid({
        moduleId: mod.id,
        moduleName: mod.name,
        title: raidTitle.trim() || `${mod.name} Exam Raid`,
        examDateMs: Date.now() + days * TIME_CONSTANTS.msPerDay,
        targetMinutes: target,
      });
      if (!res.ok) {
        setRaidError(res.error);
        return;
      }
      triggerFeedback("confirm");
      setRaidTitle("");
      setRaidSheetOpen(false);
    } finally {
      setSavingRaid(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Weekly Goals */}
      <View style={styles.sectionHead}>
        <SystemText variant="heading" weight="bold">
          WEEKLY GOALS
        </SystemText>
        <SystemButton
          label="Add goal"
          icon="plus"
          variant="secondary"
          onPress={() => {
            setGoalError(null);
            setGoalSheetOpen(true);
          }}
        />
      </View>

      {thisWeekGoals.length === 0 ? (
        <StateView
          mode="empty"
          title="No weekly goals yet"
          message={`Each completed weekly goal awards +${XP_REWARDS.weeklyGoal} XP, +${GOLD_REWARDS.weeklyGoal} gold, and +${SKILL_POINTS.weekly} SP (boosted by Memory skill).`}
          actionLabel="Add weekly goal"
          onAction={() => setGoalSheetOpen(true)}
        />
      ) : (
        <View style={styles.flatCard}>
          {thisWeekGoals.map((goal, idx) => {
            const done = goal.completedAt !== null;
            const progMins = computeWeeklyGoalProgressMinutes(
              goal,
              save.recordedSessions,
              tz,
            );
            return (
              <View
                key={goal.id}
                style={[styles.goalRow, idx > 0 ? styles.rowDivider : null]}
              >
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: done, disabled: done }}
                  accessibilityLabel={`Complete ${goal.title}`}
                  disabled={done || claimingGoalId === goal.id}
                  onPress={() => void handleClaimGoal(goal.id)}
                  style={[styles.checkBtn, done ? styles.checkBtnDone : null]}
                >
                  <MaterialCommunityIcons
                    name={done ? "check-bold" : "checkbox-blank-outline"}
                    size={22}
                    color={done ? SYSTEM_COLORS.emerald : SYSTEM_COLORS.cyan}
                  />
                </Pressable>
                <View style={styles.goalCopy}>
                  <SystemText
                    variant="body"
                    weight="semibold"
                    color={done ? SYSTEM_COLORS.text2 : SYSTEM_COLORS.text1}
                  >
                    {goal.title}
                  </SystemText>
                  <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
                    {goal.targetMinutes
                      ? `${progMins} / ${goal.targetMinutes} min · +${XP_REWARDS.weeklyGoal} XP · +${GOLD_REWARDS.weeklyGoal}g · +${SKILL_POINTS.weekly} SP`
                      : `+${XP_REWARDS.weeklyGoal} XP · +${GOLD_REWARDS.weeklyGoal}g · +${SKILL_POINTS.weekly} SP`}
                  </SystemText>
                </View>
                {!done ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${goal.title}`}
                    onPress={() => removeWeeklyGoal(goal.id)}
                    style={styles.iconBtn}
                  >
                    <MaterialCommunityIcons
                      name="trash-can-outline"
                      size={20}
                      color={SYSTEM_COLORS.text2}
                    />
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      {/* Boss Raids (Exams) */}
      <View style={styles.sectionHead}>
        <SystemText variant="heading" weight="bold">
          BOSS RAIDS (EXAMS)
        </SystemText>
        <SystemButton
          label="New raid"
          icon="skull-outline"
          variant="danger"
          disabled={semester.modules.length === 0}
          onPress={() => {
            setRaidError(null);
            setRaidModuleId(semester.modules[0]?.id ?? "");
            setRaidSheetOpen(true);
          }}
        />
      </View>

      {activeRaids.length === 0 ? (
        <StateView
          mode="empty"
          title="No active exam raids"
          message={`Create an exam raid to turn gate study minutes into boss damage. Clearing before exam day rewards ${BOSS_RAID_BALANCE.clearGoldReward} gold and a trophy. Missing it costs nothing.`}
          actionLabel={semester.modules.length > 0 ? "Create exam raid" : undefined}
          onAction={
            semester.modules.length > 0
              ? () => {
                  setRaidModuleId(semester.modules[0].id);
                  setRaidSheetOpen(true);
                }
              : undefined
          }
        />
      ) : (
        <View style={styles.raidList}>
          {activeRaids.map((raid) => {
            const hpLeft = Math.max(0, raid.targetMinutes - raid.damageMinutes);
            const daysLeft = Math.max(
              0,
              Math.ceil((raid.examDateMs - nowMs) / TIME_CONSTANTS.msPerDay),
            );
            const near = daysLeft <= BOSS_RAID_BALANCE.nearExamThresholdDays;

            return (
              <SystemWindow
                key={raid.id}
                tone={near ? "crimson" : "cyan"}
                title={raid.title}
                headerRight={
                  <View style={styles.daysBadge}>
                    <MaterialCommunityIcons
                      name={near ? "fire" : "calendar-clock"}
                      size={13}
                      color={near ? SYSTEM_COLORS.crimson : SYSTEM_COLORS.cyan}
                    />
                    <SystemText
                      variant="caption"
                      role="display"
                      weight="bold"
                      color={near ? SYSTEM_COLORS.crimson : SYSTEM_COLORS.cyan}
                      tabular
                    >
                      {`${daysLeft}d left`}
                    </SystemText>
                  </View>
                }
              >
                <View style={styles.raidBody}>
                  <StatBar
                    label={`${raid.moduleName.toUpperCase()} HP`}
                    current={hpLeft}
                    max={raid.targetMinutes}
                    unit="min left"
                    tone="crimson"
                    height={10}
                  />
                  <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
                    {`Damage dealt: ${raid.damageMinutes} / ${raid.targetMinutes} gate min · Reward: ${BOSS_RAID_BALANCE.clearGoldReward} gold + trophy`}
                  </SystemText>
                  <SystemButton
                    label="Attack in Gate"
                    icon="sword-cross"
                    variant={near ? "danger" : "primary"}
                    fullWidth
                    onPress={() =>
                      openGateSetup({
                        moduleId: raid.moduleId,
                        subject: raid.moduleName,
                        sessionType: "revision",
                        durationMinutes: near ? 60 : 45,
                      })
                    }
                  />
                </View>
              </SystemWindow>
            );
          })}
        </View>
      )}

      {pastRaids.length > 0 ? (
        <View style={styles.flatCard}>
          {pastRaids.map((raid, idx) => {
            const cleared = raid.status === "cleared";
            return (
              <View
                key={raid.id}
                style={[styles.pastRow, idx > 0 ? styles.rowDivider : null]}
              >
                <MaterialCommunityIcons
                  name={cleared ? "trophy" : "calendar-remove"}
                  size={18}
                  color={cleared ? SYSTEM_COLORS.gold : SYSTEM_COLORS.text2}
                />
                <View style={styles.goalCopy}>
                  <SystemText variant="body" weight="semibold">
                    {raid.title}
                  </SystemText>
                  <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                    {cleared
                      ? `Cleared · +${BOSS_RAID_BALANCE.clearGoldReward} gold & trophy`
                      : "Missed exam date · 0 penalty"}
                  </SystemText>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {/* Weekly Goal Modal */}
      <Modal
        visible={goalSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setGoalSheetOpen(false)}
      >
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setGoalSheetOpen(false)}
          />
          <View style={styles.sheetWrap}>
            <SystemWindow tone="cyan" showSystemTag title="New Weekly Goal" animateOnMount>
              <View style={styles.form}>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  GOAL TITLE
                </SystemText>
                <TextInput
                  value={goalTitle}
                  onChangeText={setGoalTitle}
                  placeholder="e.g. Finish Algebra TD sheet 3"
                  placeholderTextColor={SYSTEM_COLORS.text3}
                  style={styles.input}
                  maxFontSizeMultiplier={1.3}
                />

                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  MODULE (OPTIONAL)
                </SystemText>
                <View style={styles.chipWrap}>
                  {semester.modules.map((mod) => {
                    const active = goalModuleId === mod.id;
                    return (
                      <Pressable
                        key={mod.id}
                        onPress={() =>
                          setGoalModuleId((prev) => (prev === mod.id ? "" : mod.id))
                        }
                        style={[styles.chip, active ? styles.chipActive : null]}
                      >
                        <SystemText
                          variant="caption"
                          color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text1}
                        >
                          {mod.name}
                        </SystemText>
                      </Pressable>
                    );
                  })}
                </View>

                {goalModuleId ? (
                  <>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                      TARGET MINUTES (OPTIONAL)
                    </SystemText>
                    <TextInput
                      value={goalTargetMin}
                      onChangeText={setGoalTargetMin}
                      keyboardType="number-pad"
                      placeholder="e.g. 120"
                      placeholderTextColor={SYSTEM_COLORS.text3}
                      style={styles.input}
                    />
                  </>
                ) : null}

                {goalError ? (
                  <SystemText variant="caption" color={SYSTEM_COLORS.crimson}>
                    {goalError}
                  </SystemText>
                ) : null}

                <View style={styles.formBtns}>
                  <SystemButton
                    label="Cancel"
                    variant="secondary"
                    style={styles.flexBtn}
                    onPress={() => setGoalSheetOpen(false)}
                  />
                  <SystemButton
                    label="Add goal"
                    variant="primary"
                    style={styles.flexBtn}
                    onPress={handleSaveGoal}
                  />
                </View>
              </View>
            </SystemWindow>
          </View>
        </View>
      </Modal>

      {/* Boss Raid Modal */}
      <Modal
        visible={raidSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setRaidSheetOpen(false)}
      >
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setRaidSheetOpen(false)}
          />
          <View style={styles.sheetWrap}>
            <SystemWindow tone="crimson" showSystemTag title="New Exam Boss Raid" animateOnMount>
              <View style={styles.form}>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  MODULE
                </SystemText>
                <View style={styles.chipWrap}>
                  {semester.modules.map((mod) => {
                    const active = raidModuleId === mod.id;
                    return (
                      <Pressable
                        key={mod.id}
                        onPress={() => setRaidModuleId(mod.id)}
                        style={[styles.chip, active ? styles.chipActiveCrimson : null]}
                      >
                        <SystemText
                          variant="caption"
                          color={active ? SYSTEM_COLORS.crimson : SYSTEM_COLORS.text1}
                        >
                          {mod.name}
                        </SystemText>
                      </Pressable>
                    );
                  })}
                </View>

                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  RAID TITLE (OPTIONAL)
                </SystemText>
                <TextInput
                  value={raidTitle}
                  onChangeText={setRaidTitle}
                  placeholder="e.g. Midterm Exam"
                  placeholderTextColor={SYSTEM_COLORS.text3}
                  style={styles.input}
                />

                <View style={styles.twoCol}>
                  <View style={styles.flexBtn}>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                      DAYS UNTIL EXAM
                    </SystemText>
                    <TextInput
                      value={raidDaysAhead}
                      onChangeText={setRaidDaysAhead}
                      keyboardType="number-pad"
                      style={styles.input}
                    />
                  </View>
                  <View style={styles.flexBtn}>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                      TARGET GATE MIN
                    </SystemText>
                    <TextInput
                      value={raidTargetMin}
                      onChangeText={setRaidTargetMin}
                      keyboardType="number-pad"
                      style={styles.input}
                    />
                  </View>
                </View>

                {raidError ? (
                  <SystemText variant="caption" color={SYSTEM_COLORS.crimson}>
                    {raidError}
                  </SystemText>
                ) : null}

                <View style={styles.formBtns}>
                  <SystemButton
                    label="Cancel"
                    variant="secondary"
                    style={styles.flexBtn}
                    onPress={() => setRaidSheetOpen(false)}
                  />
                  <SystemButton
                    label="Create raid"
                    variant="danger"
                    loading={savingRaid}
                    style={styles.flexBtn}
                    onPress={() => void handleCreateRaid()}
                  />
                </View>
              </View>
            </SystemWindow>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SYSTEM_SPACING.md,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  flatCard: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
  },
  goalRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: SYSTEM_SPACING.sm,
    gap: SYSTEM_SPACING.sm,
  },
  pastRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: SYSTEM_SPACING.sm + 4,
    gap: SYSTEM_SPACING.sm,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: SYSTEM_COLORS.divider,
  },
  checkBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
    alignItems: "center",
    justifyContent: "center",
  },
  checkBtnDone: {
    borderColor: SYSTEM_COLORS.emerald,
    backgroundColor: SYSTEM_COLORS.emeraldDim,
  },
  goalCopy: {
    flex: 1,
    gap: 2,
  },
  iconBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  raidList: {
    gap: SYSTEM_SPACING.md,
  },
  raidBody: {
    gap: SYSTEM_SPACING.sm,
  },
  daysBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  backdrop: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.scrim,
    justifyContent: "center",
    padding: SYSTEM_SPACING.md,
  },
  sheetWrap: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
  },
  form: {
    gap: SYSTEM_SPACING.sm,
  },
  input: {
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.azure,
    backgroundColor: SYSTEM_COLORS.abyss,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    color: SYSTEM_COLORS.text1,
    fontFamily: SYSTEM_FONTS.bodyRegular,
    fontSize: 15,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  chip: {
    minHeight: MIN_TOUCH_TARGET - 4,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    justifyContent: "center",
  },
  chipActive: {
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  chipActiveCrimson: {
    borderColor: SYSTEM_COLORS.crimson,
    backgroundColor: SYSTEM_COLORS.crimsonDim,
  },
  twoCol: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
  },
  formBtns: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
    marginTop: SYSTEM_SPACING.xs,
  },
  flexBtn: {
    flex: 1,
  },
});
