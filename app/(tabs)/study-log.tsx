import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import {
  type LessonProgressStatus,
  useStudyData,
} from "@/app/context/study-data-context";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";

const statusOptions: Array<{ value: LessonProgressStatus; label: string; helper: string }> = [
  { value: "started", label: "Started", helper: "Adds a small step of progress." },
  { value: "reviewed", label: "Reviewed", helper: "Adds a medium step of progress." },
  { value: "finished", label: "Finished", helper: "Completes the lesson." },
];

export default function StudyLogScreen() {
  const colors = useColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ subjectId?: string | string[] }>();
  const { isReady, subjectsOverview, studyLogs, previewStudyLog, saveStudyLog } = useStudyData();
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
      if (
        requestedSubjectId &&
        subjectsOverview.some((subject) => subject.id === requestedSubjectId)
      ) {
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

  const selectedSubject =
    subjectsOverview.find((subject) => subject.id === selectedSubjectId) ?? null;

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
    selectedSubject?.chapters
      .flatMap((chapter) => chapter.lessons)
      .find((lesson) => lesson.id === selectedLessonId) ?? null;

  const canSave = Boolean(selectedSubject && (selectedLessonId || entry.trim()));
  const recentLogs = studyLogs.filter((log) =>
    selectedSubject ? log.subjectId === selectedSubject.id : true,
  );

  const handleSave = async () => {
    if (!selectedSubject || !canSave) {
      return;
    }

    try {
      setIsSaving(true);
      setSubmissionError(null);

      const fallbackEntry =
        entry.trim() || `${status === "finished" ? "Finished" : status === "reviewed" ? "Reviewed" : "Started"} ${selectedLesson?.name ?? selectedSubject.name}`;

      const savedLog = await saveStudyLog({
        entry: fallbackEntry,
        subjectId: selectedSubject.id,
        lessonId: selectedLessonId,
        status,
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
      <ScreenContainer className="p-6">
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </ScreenContainer>
    );
  }

  if (!subjectsOverview.length) {
    return (
      <ScreenContainer className="p-6">
        <View className="flex-1 justify-center gap-6">
          <Text className="text-3xl font-bold text-foreground">No subjects yet</Text>
          <Text className="text-base text-muted">
            Add subjects and type their chapters and lessons first, then you can log studied lessons here.
          </Text>

          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              router.push("/setup/step1-subjects");
            }}
            style={({ pressed }) => ({
              backgroundColor: colors.primary,
              opacity: pressed ? 0.92 : 1,
            })}
            className="rounded-2xl p-4 items-center"
          >
            <Text className="font-semibold text-background">Add subjects</Text>
          </Pressable>
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer className="p-6">
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <View className="gap-6 pb-6">
          <View className="gap-2">
            <Text className="text-3xl font-bold text-foreground">Study Log</Text>
            <Text className="text-base text-muted">
              Choose the subject and lesson you studied, then StudyFlow updates progress instantly with simple offline logic.
            </Text>
          </View>

          <View
            className="rounded-3xl border p-5 gap-4"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <Text className="text-sm font-semibold text-muted">Subject</Text>
            <View className="flex-row flex-wrap gap-2">
              {subjectsOverview.map((subject) => {
                const isSelected = selectedSubject?.id === subject.id;

                return (
                  <Pressable
                    key={subject.id}
                    onPress={() => {
                      setSelectedSubjectId(subject.id);
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    }}
                    style={({ pressed }) => ({
                      backgroundColor: isSelected ? colors.primary : colors.background,
                      borderColor: isSelected ? colors.primary : colors.border,
                      opacity: pressed ? 0.92 : 1,
                    })}
                    className="rounded-full border px-4 py-2"
                  >
                    <Text className={isSelected ? "text-background font-semibold" : "text-foreground"}>
                      {subject.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {selectedSubject ? (
              <Text className="text-xs text-muted">
                {selectedSubject.completedLessons}/{selectedSubject.totalLessons} lessons complete, coefficient {selectedSubject.coefficient}
              </Text>
            ) : null}
          </View>

          <View
            className="rounded-3xl border p-5 gap-4"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <Text className="text-sm font-semibold text-muted">What happened?</Text>
            <View className="gap-3">
              {statusOptions.map((option) => {
                const isSelected = status === option.value;

                return (
                  <Pressable
                    key={option.value}
                    onPress={() => setStatus(option.value)}
                    style={({ pressed }) => ({
                      backgroundColor: isSelected ? colors.primary : colors.background,
                      borderColor: isSelected ? colors.primary : colors.border,
                      opacity: pressed ? 0.92 : 1,
                    })}
                    className="rounded-2xl border p-4"
                  >
                    <Text className={isSelected ? "font-semibold text-background" : "font-semibold text-foreground"}>
                      {option.label}
                    </Text>
                    <Text className={isSelected ? "mt-1 text-xs text-background" : "mt-1 text-xs text-muted"}>
                      {option.helper}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View
            className="rounded-3xl border p-5 gap-4"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <Text className="text-sm font-semibold text-muted">Lesson selector</Text>
            {selectedSubject?.chapters.length ? (
              <View className="gap-4">
                <Pressable
                  onPress={() => setSelectedLessonId(null)}
                  style={({ pressed }) => ({
                    backgroundColor: selectedLessonId === null ? colors.primary : colors.background,
                    borderColor: selectedLessonId === null ? colors.primary : colors.border,
                    opacity: pressed ? 0.92 : 1,
                  })}
                  className="rounded-full border px-4 py-2 self-start"
                >
                  <Text className={selectedLessonId === null ? "text-background font-semibold" : "text-foreground"}>
                    No lesson selected yet
                  </Text>
                </Pressable>

                {selectedSubject.chapters.map((chapter) => (
                  <View key={chapter.id} className="gap-2">
                    <Text className="text-xs font-semibold text-muted">{chapter.name}</Text>
                    <View className="flex-row flex-wrap gap-2">
                      {chapter.lessons.map((lesson) => {
                        const isSelected = selectedLessonId === lesson.id;

                        return (
                          <Pressable
                            key={lesson.id}
                            onPress={() => {
                              setSelectedLessonId(lesson.id);
                              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                            }}
                            style={({ pressed }) => ({
                              backgroundColor: isSelected ? colors.primary : colors.background,
                              borderColor: isSelected ? colors.primary : colors.border,
                              opacity: pressed ? 0.92 : 1,
                            })}
                            className="rounded-full border px-4 py-2"
                          >
                            <Text className={isSelected ? "text-background font-semibold" : "text-foreground"}>
                              {lesson.name}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <Text className="text-sm text-muted">
                This subject has no lessons yet. Edit the subject first and add chapters and lessons.
              </Text>
            )}
          </View>

          <View
            className="rounded-3xl border p-5 gap-4"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <Text className="text-sm font-semibold text-muted">Study note</Text>
            <TextInput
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
              style={{ textAlignVertical: "top" }}
              placeholderTextColor={colors.muted}
              className="rounded-2xl border border-border bg-background p-4 text-foreground"
            />

            <Text className="text-xs text-muted">
              Tip: selecting the lesson gives the most reliable progress update. The note is optional.
            </Text>
          </View>

          {preview ? (
            <View
              className="rounded-3xl border p-5 gap-3"
              style={{ backgroundColor: colors.surface, borderColor: colors.border }}
            >
              <Text className="text-lg font-semibold text-foreground">Progress preview</Text>
              <Text className="text-sm text-muted">{preview.summary}</Text>
              <View className="flex-row flex-wrap gap-3">
                <Text className="text-sm text-foreground">
                  Subject: {preview.detectedSubjectName ?? "Not matched"}
                </Text>
                <Text className="text-sm text-foreground">
                  Lesson: {preview.detectedLessonName ?? "Not matched"}
                </Text>
              </View>
              <Text className="text-sm text-foreground">
                Progress update: +{Math.round(preview.progressPercentage)}%
              </Text>
              <Text className="text-sm text-foreground">
                Lesson progress: {Math.round(preview.progressBefore)}% to {Math.round(preview.progressAfter)}%
              </Text>
            </View>
          ) : null}

          <Pressable
            onPress={() => void handleSave()}
            disabled={!canSave || isSaving}
            style={({ pressed }) => ({
              backgroundColor: canSave && !isSaving ? colors.success : colors.border,
              opacity: pressed ? 0.92 : 1,
            })}
            className="rounded-2xl p-4 items-center"
          >
            <Text className="font-semibold text-background">
              {isSaving ? "Saving..." : "Save study log"}
            </Text>
          </Pressable>

          {lastSavedInsight ? (
            <View
              className="rounded-3xl border p-5 gap-2"
              style={{ backgroundColor: colors.surface, borderColor: colors.border }}
            >
              <Text className="text-lg font-semibold text-foreground">Last saved</Text>
              <Text className="text-sm text-muted">
                {lastSavedInsight.subjectName}
                {lastSavedInsight.lessonName ? ` -> ${lastSavedInsight.lessonName}` : ""}
              </Text>
              <Text className="text-sm text-foreground">
                Progress added: +{Math.round(lastSavedInsight.progressUpdate)}%
              </Text>
            </View>
          ) : null}

          {submissionError ? (
            <View
              className="rounded-3xl border p-4"
              style={{ backgroundColor: colors.surface, borderColor: colors.error }}
            >
              <Text className="text-sm text-error">{submissionError}</Text>
            </View>
          ) : null}

          <View className="gap-3">
            <Text className="text-lg font-semibold text-foreground">Recent logs</Text>
            {recentLogs.slice(0, 8).map((log) => (
              <View
                key={log.id}
                className="rounded-2xl border p-4 gap-2"
                style={{ backgroundColor: colors.surface, borderColor: colors.border }}
              >
                <Text className="text-sm font-semibold text-foreground">
                  {log.subjectName}
                  {log.lessonName ? ` -> ${log.lessonName}` : ""}
                </Text>
                <Text className="text-sm text-muted">{log.entry}</Text>
                <Text className="text-xs text-muted">
                  {log.status} • +{Math.round(log.progressUpdate)}% • {new Date(log.createdAt).toLocaleDateString()}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}
