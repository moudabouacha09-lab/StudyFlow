import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";

import { useHunter } from "@/app/context/hunter-context";
import { usePlanning } from "@/app/context/planning-context";
import { useStudyData } from "@/app/context/study-data-context";
import { AppScreen } from "@/components/app-screen";
import { AppButton, AppCard, AppSectionHeader, ChoiceChip } from "@/components/premium-ui";
import { ProgressRing } from "@/components/study/progress-ring";
import { premiumColors, spacing, typography } from "@/constants/premium-ui";
import {
  createDefaultPlanningTasks,
  formatPlanningDate,
  getPlanningDateLabel,
  getPlanningDayTitle,
  sortPlanningTasks,
  toPlanningDateKey,
  type PlanningTask,
} from "@/lib/planning";

type TaskFormState = {
  date: string;
  startTime: string;
  endTime: string;
  subject: string;
  title: string;
};

function splitPlanningSubject(subject: string) {
  if (!subject || subject.trim() === "—") {
    return "—";
  }

  return subject
    .split(/[+/]/)
    .map((entry) => entry.trim())
    .filter(Boolean)[0] ?? subject;
}

function getPlanningTaskColor(subject: string) {
  if (!subject || subject.trim() === "—") {
    return premiumColors.hairline;
  }

  const normalized = splitPlanningSubject(subject).toLowerCase();

  if (normalized.includes("علوم")) {
    return "#14B8A6";
  }
  if (normalized.includes("فيزياء")) {
    return "#4C4FD4";
  }
  if (normalized.includes("رياضيات")) {
    return "#F59E0B";
  }
  if (normalized.includes("فلسفة")) {
    return "#EF4444";
  }
  if (normalized.includes("إسلامية")) {
    return "#10B981";
  }
  if (normalized.includes("اجتماعيات")) {
    return "#2D9CDB";
  }
  if (normalized.includes("عربية")) {
    return "#E76F51";
  }
  if (normalized.includes("فرنسية") || normalized.includes("إنجليزية")) {
    return "#7C3AED";
  }

  return premiumColors.indigo;
}

function isValidDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isValidTime(value: string) {
  if (!/^\d{2}:\d{2}$/.test(value)) {
    return false;
  }

  const [hours, minutes] = value.split(":").map(Number);
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}

function timeToMinutes(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function getTaskDurationHours(task: PlanningTask) {
  if (!isValidTime(task.startTime) || !isValidTime(task.endTime)) {
    return 0.5;
  }

  return Math.max((timeToMinutes(task.endTime) - timeToMinutes(task.startTime)) / 60, 0.5);
}

function createInitialFormState(date: string): TaskFormState {
  return {
    date,
    startTime: "05:00",
    endTime: "08:00",
    subject: "—",
    title: "",
  };
}

function PlanningTaskCard({
  task,
  onToggle,
  onEdit,
  onDelete,
}: {
  task: PlanningTask;
  onToggle: (task: PlanningTask) => void;
  onEdit: (task: PlanningTask) => void;
  onDelete: (task: PlanningTask) => void;
}) {
  const checkboxScale = useRef(new Animated.Value(1)).current;
  const accentColor = getPlanningTaskColor(task.subject);

  const handleToggle = () => {
    Animated.sequence([
      Animated.spring(checkboxScale, {
        toValue: 1.18,
        useNativeDriver: true,
        speed: 22,
        bounciness: 10,
      }),
      Animated.spring(checkboxScale, {
        toValue: 1,
        useNativeDriver: true,
        speed: 22,
        bounciness: 8,
      }),
    ]).start();
    onToggle(task);
  };

  return (
    <View style={styles.timelineItem}>
      <View style={styles.timelineRail}>
        <View style={[styles.timelineDot, { backgroundColor: task.done ? premiumColors.green : accentColor }]} />
        <View style={styles.timelineLine} />
      </View>

      <AppCard accentColor={accentColor} style={[styles.taskCard, task.done && styles.taskCardDone]}>
        <View style={styles.taskTopRow}>
          <View style={styles.taskMetaBlock}>
            <Text style={styles.timeText}>{task.startTime} - {task.endTime}</Text>
            <View style={styles.subjectRow}>
              <View style={[styles.subjectSwatch, { backgroundColor: accentColor }]} />
              <Text style={[styles.subjectText, task.done && styles.taskTextDone]}>{task.subject}</Text>
            </View>
          </View>

          <View style={styles.taskActionRow}>
            <Pressable onPress={() => onEdit(task)} style={styles.iconAction}>
              <MaterialCommunityIcons name="pencil-outline" size={18} color={premiumColors.indigo} />
            </Pressable>
            <Pressable onPress={() => onDelete(task)} style={styles.iconAction}>
              <MaterialCommunityIcons name="trash-can-outline" size={18} color={premiumColors.danger} />
            </Pressable>
            <Animated.View style={{ transform: [{ scale: checkboxScale }] }}>
              <Pressable
                onPress={handleToggle}
                style={[
                  styles.checkbox,
                  task.done && styles.checkboxDone,
                ]}
              >
                {task.done ? (
                  <MaterialCommunityIcons name="check" size={18} color="#FFFFFF" />
                ) : null}
              </Pressable>
            </Animated.View>
          </View>
        </View>

        <Text style={[styles.taskTitle, task.done && styles.taskTextDone]}>{task.title}</Text>
      </AppCard>
    </View>
  );
}

export default function PlanningScreen() {
  const { isReady, isInitialized, tasks, dates, ensureInitialized, addTask, updateTask, deleteTask, toggleTaskDone } = usePlanning();
  const { subjectsOverview } = useStudyData();
  const { recordPlanningTaskCompleted } = useHunter();
  const [selectedDate, setSelectedDate] = useState(toPlanningDateKey(new Date()));
  const [modalVisible, setModalVisible] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [formState, setFormState] = useState<TaskFormState>(createInitialFormState(toPlanningDateKey(new Date())));

  useEffect(() => {
    if (!isReady || isInitialized) {
      return;
    }

    void ensureInitialized();
  }, [ensureInitialized, isInitialized, isReady]);

  useEffect(() => {
    if (!dates.length) {
      return;
    }

    setSelectedDate((currentDate) => {
      if (dates.includes(currentDate)) {
        return currentDate;
      }

      const todayDate = toPlanningDateKey(new Date());
      if (dates.includes(todayDate)) {
        return todayDate;
      }

      return dates[0];
    });
  }, [dates]);

  const allKnownDates = useMemo(() => {
    const defaultDates = Array.from(new Set(createDefaultPlanningTasks().map((task) => task.date)));
    return Array.from(new Set([...defaultDates, ...dates])).sort((left, right) => left.localeCompare(right));
  }, [dates]);

  const selectedDayTasks = useMemo(
    () => sortPlanningTasks(tasks.filter((task) => task.date === selectedDate)),
    [selectedDate, tasks],
  );
  const completedTodayCount = selectedDayTasks.filter((task) => task.done).length;
  const todayProgress = selectedDayTasks.length > 0 ? (completedTodayCount / selectedDayTasks.length) * 100 : 0;
  const selectedDayTitle = getPlanningDayTitle(selectedDate);
  const selectedDayLabel = formatPlanningDate(selectedDate);
  const subjectOptions = useMemo(
    () => Array.from(new Set(["—", ...subjectsOverview.map((subject) => subject.name)])).filter(Boolean),
    [subjectsOverview],
  );

  const openCreateModal = () => {
    setEditingTaskId(null);
    setFormState(createInitialFormState(selectedDate || toPlanningDateKey(new Date())));
    setModalVisible(true);
  };

  const openEditModal = (task: PlanningTask) => {
    setEditingTaskId(task.id);
    setFormState({
      date: task.date,
      startTime: task.startTime,
      endTime: task.endTime,
      subject: task.subject,
      title: task.title,
    });
    setModalVisible(true);
  };

  const closeModal = () => {
    setModalVisible(false);
  };

  const handleSaveTask = async () => {
    if (!isValidDate(formState.date)) {
      Alert.alert("Invalid date", "Use the exact date format YYYY-MM-DD.");
      return;
    }

    if (!isValidTime(formState.startTime) || !isValidTime(formState.endTime)) {
      Alert.alert("Invalid time", "Use HH:MM for both start and end time.");
      return;
    }

    if (timeToMinutes(formState.endTime) <= timeToMinutes(formState.startTime)) {
      Alert.alert("Invalid range", "End time must be later than start time.");
      return;
    }

    if (!formState.title.trim()) {
      Alert.alert("Missing task title", "Add a short task title before saving.");
      return;
    }

    const payload = {
      date: formState.date,
      startTime: formState.startTime,
      endTime: formState.endTime,
      subject: formState.subject || "—",
      title: formState.title.trim(),
    };

    if (editingTaskId) {
      await updateTask(editingTaskId, payload);
    } else {
      await addTask(payload);
    }

    setSelectedDate(formState.date);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    closeModal();
  };

  const handleDeleteTask = (task: PlanningTask) => {
    Alert.alert(
      "Delete task",
      "This task will be removed from your planner.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void deleteTask(task.id);
          },
        },
      ],
    );
  };

  const handleToggleTask = (task: PlanningTask) => {
    void (async () => {
      await toggleTaskDone(task.id);
      if (!task.done) {
        const subjectName = splitPlanningSubject(task.subject);
        await recordPlanningTaskCompleted({
          subjectName: subjectName === "â€”" ? null : subjectName,
          title: task.title,
          hours: getTaskDurationHours(task),
        });
      }
    })();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  if (!isReady || !isInitialized) {
    return (
      <AppScreen scroll={false} tabBarPadding contentClassName="items-center justify-center">
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color={premiumColors.indigo} />
          <Text style={typography.body}>Loading your planner...</Text>
        </View>
      </AppScreen>
    );
  }

  return (
    <>
      <AppScreen tabBarPadding>
        <View style={styles.page}>
          <View style={styles.headerRow}>
            <AppSectionHeader
              title="Planning"
              subtitle="A focused exam planner with daily timelines, week progress, and a fast add-task flow."
            />
            <AppButton
              label="Add Task"
              onPress={openCreateModal}
              icon={<MaterialCommunityIcons name="plus" size={18} color="#FFFFFF" />}
              style={styles.addTaskButton}
            />
          </View>

          <AppCard style={styles.heroCard}>
            <View style={styles.heroTopRow}>
              <View style={styles.heroTextBlock}>
                <Text style={styles.eyebrow}>TODAY&apos;S PLAN</Text>
                <Text style={styles.heroDate}>{selectedDayLabel}</Text>
                <View style={styles.dayTitleBadge}>
                  <Text style={styles.dayTitleText}>{selectedDayTitle}</Text>
                </View>
              </View>

              <ProgressRing
                progress={todayProgress}
                size={132}
                strokeWidth={12}
                label="Today"
                helper={`${completedTodayCount}/${selectedDayTasks.length || 0} tasks done`}
              />
            </View>
          </AppCard>

          <AppCard>
            <AppSectionHeader
              title="Week View"
              subtitle="Tap a day to show only the tasks saved for that exact date."
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.daySelectorRow}>
              {allKnownDates.map((date) => {
                const dayTasks = tasks.filter((task) => task.date === date);
                const completedCount = dayTasks.filter((task) => task.done).length;
                const isSelected = selectedDate === date;
                const allDone = dayTasks.length > 0 && completedCount === dayTasks.length;
                const progress = dayTasks.length > 0 ? Math.round((completedCount / dayTasks.length) * 100) : 0;

                return (
                  <Pressable
                    key={date}
                    onPress={() => setSelectedDate(date)}
                    style={[
                      styles.dayChip,
                      isSelected && styles.dayChipActive,
                    ]}
                  >
                    <Text style={[styles.dayChipDate, isSelected && styles.dayChipTextActive]}>
                      {getPlanningDateLabel(date)}
                    </Text>
                    <Text style={[styles.dayChipMeta, isSelected && styles.dayChipTextActive]}>
                      {allDone ? "✅" : progress > 0 ? `${progress}%` : `${dayTasks.length} tasks`}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </AppCard>

          <View style={styles.sectionBlock}>
            <Text style={typography.sectionHeader}>Timeline</Text>
            {selectedDayTasks.length > 0 ? (
              selectedDayTasks.map((task) => (
                <PlanningTaskCard
                  key={task.id}
                  task={task}
                  onToggle={handleToggleTask}
                  onEdit={openEditModal}
                  onDelete={handleDeleteTask}
                />
              ))
            ) : (
              <AppCard>
                <Text style={typography.subjectName}>No tasks for this date yet</Text>
                <Text style={typography.body}>
                  Add a task and it will appear here as soon as its `date` matches {selectedDate}.
                </Text>
              </AppCard>
            )}
          </View>
        </View>
      </AppScreen>

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={closeModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalContent}
            >
              <View style={styles.modalHeaderRow}>
                <View style={styles.modalHeaderText}>
                  <Text style={styles.modalTitle}>{editingTaskId ? "Edit task" : "Add task"}</Text>
                  <Text style={typography.body}>
                    Pick the exact date, time range, subject, and title for this planner block.
                  </Text>
                </View>
                <Pressable onPress={closeModal} style={styles.closeAction}>
                  <MaterialCommunityIcons name="close" size={20} color={premiumColors.text} />
                </Pressable>
              </View>

              <View style={styles.formSection}>
                <Text style={typography.statLabel}>Date</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.formChipRow}>
                  {allKnownDates.map((date) => (
                    <ChoiceChip
                      key={date}
                      label={getPlanningDateLabel(date)}
                      active={formState.date === date}
                      onPress={() => setFormState((current) => ({ ...current, date }))}
                    />
                  ))}
                </ScrollView>
                <TextInput
                  value={formState.date}
                  onChangeText={(value) => setFormState((current) => ({ ...current, date: value }))}
                  placeholder="2026-04-21"
                  placeholderTextColor={premiumColors.label}
                  style={styles.textInput}
                  autoCapitalize="none"
                  keyboardType="numbers-and-punctuation"
                />
              </View>

              <View style={styles.timeRow}>
                <View style={styles.timeField}>
                  <Text style={typography.statLabel}>Start time</Text>
                  <TextInput
                    value={formState.startTime}
                  onChangeText={(value) => setFormState((current) => ({ ...current, startTime: value }))}
                  placeholder="05:00"
                  placeholderTextColor={premiumColors.label}
                  style={styles.textInput}
                  keyboardType="numbers-and-punctuation"
                />
              </View>
                <View style={styles.timeField}>
                  <Text style={typography.statLabel}>End time</Text>
                  <TextInput
                    value={formState.endTime}
                  onChangeText={(value) => setFormState((current) => ({ ...current, endTime: value }))}
                  placeholder="08:00"
                  placeholderTextColor={premiumColors.label}
                  style={styles.textInput}
                  keyboardType="numbers-and-punctuation"
                />
              </View>
              </View>

              <View style={styles.formSection}>
                <Text style={typography.statLabel}>Subject</Text>
                <View style={styles.subjectChipWrap}>
                  {subjectOptions.map((subject) => (
                    <ChoiceChip
                      key={subject}
                      label={subject}
                      active={formState.subject === subject}
                      onPress={() => setFormState((current) => ({ ...current, subject }))}
                    />
                  ))}
                </View>
              </View>

              <View style={styles.formSection}>
                <Text style={typography.statLabel}>Task title</Text>
                <TextInput
                  value={formState.title}
                  onChangeText={(value) => setFormState((current) => ({ ...current, title: value }))}
                  placeholder="قوانين نيوتن + الأقمار"
                  placeholderTextColor={premiumColors.label}
                  style={[styles.textInput, styles.titleInput]}
                  multiline
                />
              </View>

              <View style={styles.modalActionRow}>
                <AppButton label="Cancel" variant="secondary" style={styles.flexAction} onPress={closeModal} />
                <AppButton label="Save" style={styles.flexAction} onPress={() => void handleSaveTask()} />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: spacing.lg,
  },
  loadingState: {
    gap: spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  headerRow: {
    gap: spacing.md,
  },
  addTaskButton: {
    minHeight: 52,
  },
  heroCard: {
    gap: spacing.lg,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    flexWrap: "wrap",
  },
  heroTextBlock: {
    flex: 1,
    minWidth: 180,
    gap: spacing.sm,
  },
  eyebrow: {
    color: premiumColors.indigo,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1,
  },
  heroDate: {
    color: premiumColors.text,
    fontSize: 24,
    fontWeight: "800",
    fontFamily: "sans-serif-medium",
  },
  dayTitleBadge: {
    alignSelf: "flex-start",
    borderRadius: 999,
    backgroundColor: "#EEF0FF",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  dayTitleText: {
    color: premiumColors.indigo,
    fontSize: 13,
    fontWeight: "800",
    textAlign: "right",
  },
  daySelectorRow: {
    gap: spacing.sm,
  },
  dayChip: {
    minWidth: 94,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: premiumColors.border,
    backgroundColor: premiumColors.surfaceMuted,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
  },
  dayChipActive: {
    backgroundColor: premiumColors.indigo,
    borderColor: premiumColors.indigo,
  },
  dayChipDate: {
    color: premiumColors.text,
    fontSize: 13,
    fontWeight: "800",
    textAlign: "center",
  },
  dayChipMeta: {
    color: premiumColors.label,
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
  },
  dayChipTextActive: {
    color: "#FFFFFF",
  },
  sectionBlock: {
    gap: spacing.md,
  },
  timelineItem: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: spacing.md,
  },
  timelineRail: {
    width: 20,
    alignItems: "center",
  },
  timelineDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginTop: 16,
  },
  timelineLine: {
    flex: 1,
    width: 2,
    backgroundColor: "#D9DFEA",
    marginTop: 6,
    borderRadius: 999,
  },
  taskCard: {
    flex: 1,
    gap: spacing.sm,
  },
  taskCardDone: {
    backgroundColor: "#F3F6F8",
    opacity: 0.88,
  },
  taskTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  taskMetaBlock: {
    flex: 1,
    gap: spacing.xs,
  },
  timeText: {
    color: premiumColors.text,
    fontSize: 16,
    fontWeight: "800",
    fontFamily: "sans-serif-medium",
  },
  subjectRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  subjectSwatch: {
    width: 10,
    height: 10,
    borderRadius: 999,
  },
  subjectText: {
    color: premiumColors.body,
    fontSize: 13,
    fontWeight: "700",
    textAlign: "right",
  },
  taskActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  iconAction: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: premiumColors.surfaceMuted,
  },
  checkbox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: premiumColors.green,
    backgroundColor: "#FFFFFF",
  },
  checkboxDone: {
    backgroundColor: premiumColors.green,
  },
  taskTitle: {
    color: premiumColors.text,
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 22,
    textAlign: "right",
  },
  taskTextDone: {
    color: premiumColors.label,
    textDecorationLine: "line-through",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.28)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    maxHeight: "92%",
    backgroundColor: premiumColors.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: spacing.lg,
  },
  modalContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  modalHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  modalHeaderText: {
    flex: 1,
    gap: spacing.sm,
  },
  modalTitle: {
    color: premiumColors.text,
    fontSize: 22,
    fontWeight: "800",
    fontFamily: "sans-serif-medium",
  },
  closeAction: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: premiumColors.surfaceMuted,
  },
  formSection: {
    gap: spacing.sm,
  },
  formChipRow: {
    gap: spacing.sm,
  },
  timeRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  timeField: {
    flex: 1,
    gap: spacing.sm,
  },
  subjectChipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  textInput: {
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: premiumColors.border,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: premiumColors.text,
    fontSize: 15,
    fontWeight: "600",
  },
  titleInput: {
    minHeight: 96,
    textAlignVertical: "top",
    textAlign: "right",
  },
  modalActionRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  flexAction: {
    flex: 1,
  },
});
