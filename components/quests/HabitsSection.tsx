import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemQuests } from "@/app/context/system-quests-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  ConfirmSheet,
  Sprite,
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
import { CONSUMABLE_BALANCE, GOLD_REWARDS, XP_REWARDS } from "@/lib/balance";
import { computeHabitStreak, type HabitItem } from "@/lib/quests-model";
import { getLocalDateParts } from "@/lib/rules-engine";
import { CORE_STAT_KEYS, type CoreStatKey } from "@/lib/save-schema";

type HabitsSectionProps = {
  onCompleteHabit: (habitId: string) => Promise<void>;
};

const LEVEL_COLORS = [
  SYSTEM_COLORS.abyss,
  "rgba(0,229,255,0.28)",
  "rgba(0,229,255,0.62)",
  SYSTEM_COLORS.emerald,
] as const;

const DAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"] as const;

export function HabitsSection({ onCompleteHabit }: HabitsSectionProps) {
  const { save } = useSystemHunter();
  const {
    activeHabits,
    habitHeatmap,
    addHabit,
    updateHabit,
    archiveHabit,
    loadStarterHabits,
  } = useSystemQuests();
  const { triggerFeedback } = useSystemSettings();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<HabitItem | null>(null);
  const [titleInput, setTitleInput] = useState("");
  const [statInput, setStatInput] = useState<CoreStatKey>("VIT");
  const [formError, setFormError] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<HabitItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!save) return null;

  const todayKey = getLocalDateParts(Date.now(), {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || undefined,
  }).dateKey;

  const openCreate = () => {
    setEditingHabit(null);
    setTitleInput("");
    setStatInput("VIT");
    setFormError(null);
    setSheetOpen(true);
  };

  const openEdit = (habit: HabitItem) => {
    setEditingHabit(habit);
    setTitleInput(habit.title);
    setStatInput(habit.stat);
    setFormError(null);
    setSheetOpen(true);
  };

  const handleSaveHabit = () => {
    setFormError(null);
    if (!titleInput.trim()) {
      setFormError("Habit name is required.");
      return;
    }
    if (editingHabit) {
      updateHabit(editingHabit.id, { title: titleInput, stat: statInput });
      triggerFeedback("confirm");
      setSheetOpen(false);
      return;
    }
    const res = addHabit({ title: titleInput, stat: statInput });
    if (!res.ok) {
      setFormError(res.error ?? "Unable to save habit.");
      return;
    }
    triggerFeedback("confirm");
    setSheetOpen(false);
  };

  const handleCheck = async (habitId: string) => {
    if (busyId) return;
    setBusyId(habitId);
    try {
      await onCompleteHabit(habitId);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={styles.container}>
      {/* Streak + Shield summary */}
      <View style={styles.metricsRow}>
        <View style={styles.metricCard}>
          <MaterialCommunityIcons name="fire" size={20} color={SYSTEM_COLORS.cyan} />
          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            STREAK
          </SystemText>
          <SystemText variant="heading" weight="bold" color={SYSTEM_COLORS.cyan} tabular>
            {`${save.player.streak}d`}
          </SystemText>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
            {`Best ${save.player.bestStreak}d`}
          </SystemText>
        </View>

        <View style={styles.metricCard}>
          <Sprite spriteKey="item_streak_shield" size={22} accessibilityLabel="Streak Shields" />
          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            SHIELDS
          </SystemText>
          <SystemText variant="heading" weight="bold" color={SYSTEM_COLORS.text1} tabular>
            {`${save.player.streakShields} / ${CONSUMABLE_BALANCE.streak_shield.maxHeld}`}
          </SystemText>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            Auto-used on miss
          </SystemText>
        </View>
      </View>

      {/* 12-week heatmap */}
      <SystemWindow tone="azure" title="12-Week Habit Heatmap">
        <View style={styles.heatmapBody}>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
            {`${habitHeatmap.totalCheckIns} check-ins across ${habitHeatmap.activeDays} / ${habitHeatmap.totalDays} days`}
          </SystemText>

          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.gridRow}>
              <View style={styles.dayLabelsCol}>
                {DAY_LABELS.map((lbl, idx) => (
                  <View key={`${lbl}-${idx}`} style={styles.dayLabelCell}>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text3}>
                      {lbl}
                    </SystemText>
                  </View>
                ))}
              </View>

              {habitHeatmap.weeks.map((week) => (
                <View key={week.weekKey} style={styles.weekCol}>
                  {week.cells.map((cell) => (
                    <View
                      key={cell.dateKey}
                      accessibilityLabel={`${cell.dateKey}: ${cell.completedCount} of ${cell.totalActive} habits`}
                      style={[
                        styles.heatCell,
                        {
                          backgroundColor: cell.isFuture
                            ? "transparent"
                            : LEVEL_COLORS[cell.level],
                          borderColor: cell.isToday
                            ? SYSTEM_COLORS.cyan
                            : SYSTEM_COLORS.divider,
                        },
                      ]}
                    />
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>

          <View style={styles.legendRow}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              0%
            </SystemText>
            {LEVEL_COLORS.map((color, idx) => (
              <View
                key={idx}
                style={[styles.legendSwatch, { backgroundColor: color }]}
              />
            ))}
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              100%
            </SystemText>
          </View>
        </View>
      </SystemWindow>

      {/* Header + Add */}
      <View style={styles.listHeader}>
        <SystemText variant="heading" weight="bold">
          {`HABITS (${activeHabits.length})`}
        </SystemText>
        <SystemButton
          label="Add habit"
          icon="plus"
          variant="primary"
          onPress={openCreate}
        />
      </View>

      {activeHabits.length === 0 ? (
        <StateView
          mode="empty"
          title="No habits added yet"
          message="Load the 5 default habits (Sport, Sleep, Reading, Planning, Coding) or create your own. Each pays +10 XP, +5 gold, and +10 stat XP once per day."
          actionLabel="Load starter habits"
          onAction={() => {
            triggerFeedback("confirm");
            loadStarterHabits();
          }}
        />
      ) : (
        <View style={styles.flatCard}>
          {activeHabits.map((habit, idx) => {
            const dates = save.progress.claimedHabitDates?.[habit.id] ?? [];
            const doneToday = dates.includes(todayKey);
            const hStreak = computeHabitStreak(dates, Date.now());
            return (
              <View
                key={habit.id}
                style={[styles.habitRow, idx > 0 ? styles.rowDivider : null]}
              >
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: doneToday, disabled: doneToday }}
                  accessibilityLabel={`Complete ${habit.title}`}
                  disabled={doneToday || busyId === habit.id}
                  onPress={() => void handleCheck(habit.id)}
                  style={[styles.checkBtn, doneToday ? styles.checkBtnDone : null]}
                >
                  <MaterialCommunityIcons
                    name={doneToday ? "check-bold" : "checkbox-blank-outline"}
                    size={22}
                    color={doneToday ? SYSTEM_COLORS.emerald : SYSTEM_COLORS.cyan}
                  />
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${habit.title}`}
                  onPress={() => openEdit(habit)}
                  style={styles.habitCopy}
                >
                  <SystemText
                    variant="body"
                    weight="semibold"
                    color={doneToday ? SYSTEM_COLORS.text2 : SYSTEM_COLORS.text1}
                  >
                    {habit.title}
                  </SystemText>
                  <View style={styles.habitMeta}>
                    <View style={styles.statTag}>
                      <SystemText
                        variant="caption"
                        role="display"
                        weight="bold"
                        color={SYSTEM_COLORS.cyan}
                      >
                        {habit.stat}
                      </SystemText>
                    </View>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
                      {`${hStreak}d streak · +${XP_REWARDS.habit} XP · +${GOLD_REWARDS.habit}g`}
                    </SystemText>
                  </View>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Archive ${habit.title}`}
                  onPress={() => setArchiveTarget(habit)}
                  style={styles.iconBtn}
                >
                  <MaterialCommunityIcons
                    name="archive-outline"
                    size={20}
                    color={SYSTEM_COLORS.text2}
                  />
                </Pressable>
              </View>
            );
          })}
        </View>
      )}

      {/* Add / Edit Modal */}
      <Modal
        visible={sheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSheetOpen(false)}
      >
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setSheetOpen(false)}
          />
          <View style={styles.sheetWrap}>
            <SystemWindow
              tone="cyan"
              showSystemTag
              title={editingHabit ? "Edit Habit" : "New Habit"}
              animateOnMount
            >
              <View style={styles.form}>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  HABIT NAME
                </SystemText>
                <TextInput
                  value={titleInput}
                  onChangeText={setTitleInput}
                  placeholder="e.g. Morning run"
                  placeholderTextColor={SYSTEM_COLORS.text3}
                  style={styles.input}
                  maxFontSizeMultiplier={1.3}
                />

                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  STAT (+10 STAT XP / DAY)
                </SystemText>
                <View style={styles.statPicker}>
                  {CORE_STAT_KEYS.map((stat) => {
                    const selected = statInput === stat;
                    return (
                      <Pressable
                        key={stat}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => setStatInput(stat)}
                        style={[
                          styles.statOption,
                          selected ? styles.statOptionActive : null,
                        ]}
                      >
                        <SystemText
                          variant="caption"
                          role="display"
                          weight="bold"
                          color={selected ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text1}
                        >
                          {stat}
                        </SystemText>
                      </Pressable>
                    );
                  })}
                </View>

                {formError ? (
                  <SystemText variant="caption" color={SYSTEM_COLORS.crimson}>
                    {formError}
                  </SystemText>
                ) : null}

                <View style={styles.formBtns}>
                  <SystemButton
                    label="Cancel"
                    variant="secondary"
                    style={styles.flexBtn}
                    onPress={() => setSheetOpen(false)}
                  />
                  <SystemButton
                    label={editingHabit ? "Save" : "Create habit"}
                    variant="primary"
                    style={styles.flexBtn}
                    onPress={handleSaveHabit}
                  />
                </View>
              </View>
            </SystemWindow>
          </View>
        </View>
      </Modal>

      <ConfirmSheet
        visible={archiveTarget !== null}
        title="Archive habit?"
        message={
          archiveTarget
            ? `"${archiveTarget.title}" will be removed from today's list. Past check-ins stay in your history.`
            : ""
        }
        destructive
        confirmLabel="Archive"
        onConfirm={() => {
          if (archiveTarget) {
            archiveHabit(archiveTarget.id);
          }
          setArchiveTarget(null);
        }}
        onCancel={() => setArchiveTarget(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SYSTEM_SPACING.md,
  },
  metricsRow: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
  },
  metricCard: {
    flex: 1,
    alignItems: "center",
    gap: 2,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    padding: SYSTEM_SPACING.sm + 4,
  },
  heatmapBody: {
    gap: SYSTEM_SPACING.sm,
  },
  gridRow: {
    flexDirection: "row",
    gap: 4,
    paddingVertical: 4,
  },
  dayLabelsCol: {
    gap: 4,
    marginRight: 2,
  },
  dayLabelCell: {
    height: 16,
    width: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  weekCol: {
    gap: 4,
  },
  heatCell: {
    width: 16,
    height: 16,
    borderWidth: 1,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
  },
  legendSwatch: {
    width: 12,
    height: 12,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
  },
  listHeader: {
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
  habitRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: SYSTEM_SPACING.sm,
    paddingVertical: SYSTEM_SPACING.xs + 2,
    gap: SYSTEM_SPACING.xs,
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
  habitCopy: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: "center",
    paddingHorizontal: 6,
    gap: 2,
  },
  habitMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  statTag: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.cyan,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  iconBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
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
  statPicker: {
    flexDirection: "row",
    gap: 6,
  },
  statOption: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    alignItems: "center",
    justifyContent: "center",
  },
  statOptionActive: {
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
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
