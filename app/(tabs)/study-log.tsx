import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import { useHunter } from "@/app/context/hunter-context";
import { type LessonProgressStatus, useStudyData } from "@/app/context/study-data-context";
import { AppScreen } from "@/components/app-screen";
import { AppTextInput } from "@/components/app-text-input";
import { AppButton, AppCard, AppSectionHeader, ChoiceChip, SubjectBadge, getSubjectCardAccent } from "@/components/premium-ui";
import { premiumColors, spacing, typography, uiStyles } from "@/constants/premium-ui";

const statusOptions: Array<{ value: LessonProgressStatus; label: string; helper: string }> = [
  { value: "started", label: "Started", helper: "Adds a small step of progress." },
  { value: "reviewed", label: "Reviewed", helper: "Adds a medium step of progress." },
  { value: "finished", label: "Finished", helper: "Completes the lesson." },
];

export default function StudyLogScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ subjectId?: string | string[] }>();
  const { isReady, subjectsOverview, studyLogs, previewStudyLog, saveStudyLog } = useStudyData();
  const { recordStudySession } = useHunter();
  const [entry, setEntry] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [status, setStatus] = useState<LessonProgressStatus>("finished");
  const [lastSavedInsight, setLastSavedInsight] = useState<{
    subjectName: string;
    lessonName: string | null;
    progressUpdate: number;
  } | null>(null);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const requestedSubjectId = useMemo(() => {
    const rawValue = Array.isArray(params.subjectId) ? params.subjectId[0] : params.subjectId;
    return rawValue ?? null;
  }, [params.subjectId]);

  useEffect(() => {
    if (!subjectsOverview.length) {
      setSelectedSubjectId(null);
      return;
    }

    setSelectedSubjectId((currentValue) => {
      if (requestedSubjectId && subjectsOverview.some((subject) => subject.id === requestedSubjectId)) {
        return requestedSubjectId;
      }

      if (currentValue && subjectsOverview.some((subject) => subject.id === currentValue)) {
        return currentValue;
      }

      return subjectsOverview[0].id;
    });
  }, [requestedSubjectId, subjectsOverview]);

  useEffect(() => {
    setSelectedLessonId(null);
    setSubmissionError(null);
  }, [selectedSubjectId]);

  const selectedSubject = subjectsOverview.find((subject) => subject.id === selectedSubjectId) ?? null;

  const preview = useMemo(() => {
    if (!selectedSubject) {
      return null;
    }

    return previewStudyLog({
      entry,
      subjectId: selectedSubject.id,
      lessonId: selectedLessonId,
      status,
    });
  }, [entry, previewStudyLog, selectedLessonId, selectedSubject, status]);

  const selectedLesson =
    selectedSubject?.chapters.flatMap((chapter) => chapter.lessons).find((lesson) => lesson.id === selectedLessonId) ?? null;

  const canSave = Boolean(selectedSubject && (selectedLessonId || entry.trim()));
  const recentLogs = studyLogs.filter((log) => (selectedSubject ? log.subjectId === selectedSubject.id : true));

  const handleSave = async () => {
    if (!selectedSubject || !canSave) {
      return;
    }

    try {
      setIsSaving(true);
      setSubmissionError(null);

      const fallbackEntry =
        entry.trim() ||
        `${status === "finished" ? "Finished" : status === "reviewed" ? "Reviewed" : "Started"} ${selectedLesson?.name ?? selectedSubject.name}`;

      const savedLog = await saveStudyLog({
        entry: fallbackEntry,
        subjectId: selectedSubject.id,
        lessonId: selectedLessonId,
        status,
      });
      await recordStudySession({
        subjectName: savedLog.subjectName,
        status: savedLog.status,
        progressUpdate: savedLog.progressUpdate,
      });

      setLastSavedInsight({
        subjectName: savedLog.subjectName,
        lessonName: savedLog.lessonName,
        progressUpdate: savedLog.progressUpdate,
      });
      setEntry("");
      setSelectedLessonId(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (saveError) {
      setSubmissionError(
        saveError instanceof Error ? saveError.message : "Failed to save the study log.",
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsSaving(false);
    }
  };

  if (!isReady) {
    return (
      <AppScreen scroll={false} tabBarPadding contentClassName="items-center justify-center">
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color={premiumColors.indigo} />
        </View>
      </AppScreen>
    );
  }

  if (!subjectsOverview.length) {
    return (
      <AppScreen scroll={false} tabBarPadding contentClassName="justify-center">
        <View style={styles.page}>
          <Text style={typography.appTitle}>No subjects yet</Text>
          <Text style={typography.body}>
            Add your subjects and their lesson structure first, then you can log studied lessons here.
          </Text>
          <AppButton
            label="Add Subjects"
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              router.push("/setup/step1-subjects");
            }}
          />
        </View>
      </AppScreen>
    );
  }

  return (
    <AppScreen tabBarPadding>
      <View style={styles.page}>
        <AppSectionHeader
          title="Study Log"
          subtitle="Choose the subject and lesson you studied, then StudyFlow updates progress instantly with simple offline logic."
        />

        <AppCard>
          <Text style={typography.statLabel}>Subject</Text>
          <View style={styles.chipWrap}>
            {subjectsOverview.map((subject) => (
              <ChoiceChip
                key={subject.id}
                label={subject.name}
                active={selectedSubject?.id === subject.id}
                onPress={() => {
                  setSelectedSubjectId(subject.id);
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                }}
              />
            ))}
          </View>

          {selectedSubject ? (
            <View style={styles.subjectInfoBar}>
              <SubjectBadge subjectName={selectedSubject.name} label={`Coef ${selectedSubject.coefficient}`} />
              <Text style={typography.caption}>
                {selectedSubject.completedLessons}/{selectedSubject.totalLessons} lessons complete
              </Text>
            </View>
          ) : null}
        </AppCard>

        <AppCard>
          <Text style={typography.statLabel}>What happened?</Text>
          <View style={styles.statusGrid}>
            {statusOptions.map((option) => {
              const isSelected = status === option.value;

              return (
                <View
                  key={option.value}
                  style={[
                    styles.statusCard,
                    isSelected && { borderColor: premiumColors.indigo, backgroundColor: "#EEF0FF" },
                  ]}
                >
                  <ChoiceChip
                    label={option.label}
                    active={isSelected}
                    onPress={() => setStatus(option.value)}
                    style={styles.statusChip}
                  />
                  <Text style={typography.body}>{option.helper}</Text>
                </View>
              );
            })}
          </View>
        </AppCard>

        <AppCard>
          <AppSectionHeader
            title="Lesson selector"
            subtitle="Selecting the lesson gives the most reliable progress update."
          />

          {selectedSubject?.chapters.length ? (
            <View style={styles.lessonSection}>
              <ChoiceChip
                label="No lesson selected"
                active={selectedLessonId === null}
                onPress={() => setSelectedLessonId(null)}
              />

              {selectedSubject.chapters.map((chapter) => (
                <View key={chapter.id} style={styles.chapterGroup}>
                  <Text style={typography.statLabel}>{chapter.name}</Text>
                  <View style={styles.chipWrap}>
                    {chapter.lessons.map((lesson) => (
                      <ChoiceChip
                        key={lesson.id}
                        label={lesson.name}
                        active={selectedLessonId === lesson.id}
                        onPress={() => {
                          setSelectedLessonId(lesson.id);
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        }}
                      />
                    ))}
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <Text style={typography.body}>
              This subject has no lessons yet. Edit the subject first and add chapters and lessons.
            </Text>
          )}
        </AppCard>

        <AppCard>
          <AppSectionHeader title="Study note" subtitle="The note is optional, but it helps you remember the session later." />
          <AppTextInput
            placeholder={
              selectedLesson
                ? `Optional note about ${selectedLesson.name}`
                : selectedSubject
                  ? `Optional note about what you studied in ${selectedSubject.name}`
                  : "Write what you studied"
            }
            value={entry}
            onChangeText={setEntry}
            multiline
            numberOfLines={5}
          />
        </AppCard>

        {preview ? (
          <AppCard accentColor={getSubjectCardAccent(preview.detectedSubjectName ?? selectedSubject?.name ?? "Study")}>
            <AppSectionHeader title="Progress preview" subtitle={preview.summary} />
            <View style={styles.previewRow}>
              <Text style={typography.body}>Subject: {preview.detectedSubjectName ?? "Not matched"}</Text>
              <Text style={typography.body}>Lesson: {preview.detectedLessonName ?? "Not matched"}</Text>
            </View>
            <View style={uiStyles.progressTrack}>
              <View
                style={[
                  uiStyles.progressFill,
                  { width: `${Math.max(6, Math.round(preview.progressAfter))}%` },
                ]}
              />
            </View>
            <Text style={typography.body}>
              Progress update: +{Math.round(preview.progressPercentage)}% • Lesson progress: {Math.round(preview.progressBefore)}% to {Math.round(preview.progressAfter)}%
            </Text>
          </AppCard>
        ) : null}

        <AppButton
          label={isSaving ? "Saving..." : "Save Study Log"}
          disabled={!canSave || isSaving}
          onPress={() => void handleSave()}
        />

        {lastSavedInsight ? (
          <AppCard>
            <Text style={typography.sectionHeader}>Last saved</Text>
            <Text style={typography.body}>
              {lastSavedInsight.subjectName}
              {lastSavedInsight.lessonName ? ` • ${lastSavedInsight.lessonName}` : ""}
            </Text>
            <Text style={typography.body}>Progress added: +{Math.round(lastSavedInsight.progressUpdate)}%</Text>
          </AppCard>
        ) : null}

        {submissionError ? (
          <AppCard style={styles.errorCard}>
            <Text style={styles.errorText}>{submissionError}</Text>
          </AppCard>
        ) : null}

        <View style={styles.logSection}>
          <Text style={typography.sectionHeader}>Recent logs</Text>
          {recentLogs.slice(0, 8).map((log) => (
            <AppCard key={log.id} accentColor={getSubjectCardAccent(log.subjectName)}>
              <Text style={typography.subjectName}>
                {log.subjectName}
                {log.lessonName ? ` • ${log.lessonName}` : ""}
              </Text>
              <Text style={typography.body}>{log.entry}</Text>
              <Text style={typography.caption}>
                {log.status} • +{Math.round(log.progressUpdate)}% • {new Date(log.createdAt).toLocaleDateString()}
              </Text>
            </AppCard>
          ))}
        </View>
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: spacing.lg,
  },
  loadingState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  subjectInfoBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
  },
  statusGrid: {
    gap: spacing.sm,
  },
  statusCard: {
    borderWidth: 1,
    borderColor: premiumColors.border,
    borderRadius: 16,
    backgroundColor: premiumColors.surfaceMuted,
    padding: spacing.md,
    gap: spacing.sm,
  },
  statusChip: {
    alignSelf: "flex-start",
  },
  lessonSection: {
    gap: spacing.md,
  },
  chapterGroup: {
    gap: spacing.sm,
  },
  previewRow: {
    gap: spacing.sm,
  },
  errorCard: {
    borderColor: premiumColors.danger,
  },
  errorText: {
    color: premiumColors.danger,
    fontSize: 14,
    fontWeight: "700",
  },
  logSection: {
    gap: spacing.md,
  },
});
