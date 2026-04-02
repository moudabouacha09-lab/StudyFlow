import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import * as DocumentPicker from "expo-document-picker";
import {
  type ResourceType,
  useStudyData,
} from "@/app/context/study-data-context";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { copyPickedFileToStudyFlow } from "@/lib/offline/file-storage";

type LessonDraft = {
  id: string;
  name: string;
};

type ChapterDraft = {
  id: string;
  name: string;
  lessons: LessonDraft[];
};

const createId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;

const createLessonDraft = (name = ""): LessonDraft => ({
  id: createId("lesson"),
  name,
});

const createChapterDraft = (name = "", lessons: LessonDraft[] = []): ChapterDraft => ({
  id: createId("chapter"),
  name,
  lessons,
});

const toDrafts = (
  chapters: Array<{ id: string; name: string; lessons: Array<{ id: string; name: string }> }>,
): ChapterDraft[] =>
  chapters.map((chapter) => ({
    id: chapter.id,
    name: chapter.name,
    lessons: chapter.lessons.map((lesson) => ({
      id: lesson.id,
      name: lesson.name,
    })),
  }));

export default function SubjectDetailScreen() {
  const colors = useColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ subjectId?: string | string[] }>();
  const {
    isReady,
    getSubjectDetail,
    updateSubjectInfo,
    replaceSubjectStructure,
    toggleLessonCompletion,
    resetSubjectProgress,
    addResource,
    deleteResource,
  } = useStudyData();

  const subjectId = useMemo(() => {
    const rawValue = Array.isArray(params.subjectId) ? params.subjectId[0] : params.subjectId;
    return rawValue ?? "";
  }, [params.subjectId]);

  const subject = getSubjectDetail(subjectId);
  const [name, setName] = useState("");
  const [coefficient, setCoefficient] = useState("1");
  const [examDate, setExamDate] = useState("");
  const [notes, setNotes] = useState("");
  const [chapters, setChapters] = useState<ChapterDraft[]>([]);
  const [resourceTitle, setResourceTitle] = useState("");
  const [resourceUrl, setResourceUrl] = useState("");
  const [resourceType, setResourceType] = useState<ResourceType>("pdf");
  const [resourceNotes, setResourceNotes] = useState("");
  const [subjectNotice, setSubjectNotice] = useState<string | null>(null);
  const [isSavingInfo, setIsSavingInfo] = useState(false);
  const [isSavingStructure, setIsSavingStructure] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [resourceActionId, setResourceActionId] = useState<string | null>(null);

  useEffect(() => {
    if (!subject) {
      return;
    }

    setName(subject.name);
    setCoefficient(String(subject.coefficient));
    setExamDate(subject.examDate ?? "");
    setNotes(subject.notes ?? "");
    setChapters(toDrafts(subject.chapters));
  }, [subject]);

  const addChapter = () => {
    setChapters((currentValue) => [...currentValue, createChapterDraft("", [])]);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const removeChapter = (chapterId: string) => {
    setChapters((currentValue) => currentValue.filter((chapter) => chapter.id !== chapterId));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const updateChapterName = (chapterId: string, value: string) => {
    setChapters((currentValue) =>
      currentValue.map((chapter) =>
        chapter.id === chapterId ? { ...chapter, name: value } : chapter,
      ),
    );
  };

  const addLessonToChapter = (chapterId: string) => {
    setChapters((currentValue) =>
      currentValue.map((chapter) =>
        chapter.id === chapterId
          ? { ...chapter, lessons: [...chapter.lessons, createLessonDraft("")] }
          : chapter,
      ),
    );
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const updateLessonName = (chapterId: string, lessonId: string, value: string) => {
    setChapters((currentValue) =>
      currentValue.map((chapter) =>
        chapter.id === chapterId
          ? {
              ...chapter,
              lessons: chapter.lessons.map((lesson) =>
                lesson.id === lessonId ? { ...lesson, name: value } : lesson,
              ),
            }
          : chapter,
      ),
    );
  };

  const removeLesson = (chapterId: string, lessonId: string) => {
    setChapters((currentValue) =>
      currentValue.map((chapter) =>
        chapter.id === chapterId
          ? {
              ...chapter,
              lessons: chapter.lessons.filter((lesson) => lesson.id !== lessonId),
            }
          : chapter,
      ),
    );
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const handleSaveSubjectInfo = async () => {
    if (!subject) {
      return;
    }

    try {
      setIsSavingInfo(true);
      setSubjectNotice(null);
      await updateSubjectInfo(subject.id, {
        name: name.trim() || subject.name,
        coefficient: Math.max(1, Number(coefficient) || 1),
        notes,
        examDate,
      });
      setSubjectNotice("Subject info saved.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (saveError) {
      setSubjectNotice(
        saveError instanceof Error ? saveError.message : "Could not save subject info.",
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsSavingInfo(false);
    }
  };

  const handleSaveStructure = async () => {
    if (!subject) {
      return;
    }

    try {
      setIsSavingStructure(true);
      setSubjectNotice(null);
      await replaceSubjectStructure(
        subject.id,
        chapters.map((chapter) => ({
          name: chapter.name,
          lessons: chapter.lessons.map((lesson) => lesson.name),
        })),
      );
      setSubjectNotice("Study structure saved. Matching lessons kept their progress.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (saveError) {
      setSubjectNotice(
        saveError instanceof Error ? saveError.message : "Could not save the study structure.",
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsSavingStructure(false);
    }
  };

  const handleResetProgress = async () => {
    if (!subject) {
      return;
    }

    try {
      setIsResetting(true);
      setSubjectNotice(null);
      await resetSubjectProgress(subject.id);
      setSubjectNotice("Progress reset. Chapters, lessons, notes, and resources were kept.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (resetError) {
      setSubjectNotice(
        resetError instanceof Error ? resetError.message : "Could not reset subject progress.",
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsResetting(false);
    }
  };

  const handleAddResource = async () => {
    if (!subject || !resourceTitle.trim() || !resourceUrl.trim()) {
      return;
    }

    try {
      setResourceActionId("create");
      setSubjectNotice(null);
      await addResource(subject.id, {
        title: resourceTitle.trim(),
        fileUrl: resourceUrl.trim(),
        fileType: resourceType,
        notes: resourceNotes.trim(),
      });
      setResourceTitle("");
      setResourceUrl("");
      setResourceNotes("");
      setSubjectNotice("Resource added successfully.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (addError) {
      setSubjectNotice(
        addError instanceof Error ? addError.message : "Could not add the resource.",
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setResourceActionId(null);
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

  if (!subject) {
    return (
      <ScreenContainer className="p-6">
        <View className="flex-1 justify-center gap-4">
          <Text className="text-2xl font-bold text-foreground">Subject not found</Text>
          <Pressable
            onPress={() => router.replace("/")}
            style={({ pressed }) => ({
              backgroundColor: colors.primary,
              opacity: pressed ? 0.92 : 1,
            })}
            className="rounded-2xl p-4 items-center"
          >
            <Text className="font-semibold text-background">Back home</Text>
          </Pressable>
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer className="p-6">
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <View className="gap-6 pb-6">
          <Pressable onPress={() => router.back()} className="self-start">
            <Text className="text-sm font-semibold text-primary">Back</Text>
          </Pressable>

          <View
            className="rounded-3xl border p-5 gap-4"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <View className="flex-row items-start justify-between gap-3">
              <View className="flex-1 gap-1">
                <Text className="text-3xl font-bold text-foreground">{subject.name}</Text>
                <Text className="text-sm text-muted">
                  {subject.chapterCount} chapters, {subject.totalLessons} lessons
                </Text>
              </View>
              <View
                className="rounded-full px-3 py-1"
                style={{ backgroundColor: colors.primary }}
              >
                <Text className="font-semibold text-background">Coef {subject.coefficient}</Text>
              </View>
            </View>

            <View
              className="h-3 rounded-full overflow-hidden"
              style={{ backgroundColor: colors.border }}
            >
              <View
                className="h-full rounded-full"
                style={{
                  backgroundColor: colors.primary,
                  width: `${Number(subject.averageLessonProgress) || 0}%`,
                  minWidth: Number(subject.averageLessonProgress) > 0 ? 10 : 0,
                }}
              />
            </View>

            <View className="flex-row flex-wrap gap-3">
              <Text className="text-sm text-muted">
                {Math.round(Number(subject.averageLessonProgress) || 0)}% complete
              </Text>
              <Text className="text-sm text-muted">
                {subject.completedLessons}/{subject.totalLessons} lessons
              </Text>
              <Text className="text-sm text-muted">{subject.resources.length} resources</Text>
            </View>

            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                router.push({
                  pathname: "/study-log",
                  params: { subjectId: subject.id },
                });
              }}
              style={({ pressed }) => ({
                backgroundColor: colors.primary,
                opacity: pressed ? 0.92 : 1,
              })}
              className="rounded-2xl p-4 items-center"
            >
              <Text className="font-semibold text-background">Log study for this subject</Text>
            </Pressable>
          </View>

          <View
            className="rounded-3xl border p-5 gap-4"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <Text className="text-lg font-semibold text-foreground">Edit subject info</Text>

            <TextInput
              placeholder="Subject name"
              value={name}
              onChangeText={setName}
              placeholderTextColor={colors.muted}
              className="rounded-2xl border border-border bg-background p-4 text-foreground"
            />

            <TextInput
              placeholder="Coefficient"
              value={coefficient}
              onChangeText={setCoefficient}
              placeholderTextColor={colors.muted}
              keyboardType="numeric"
              className="rounded-2xl border border-border bg-background p-4 text-foreground"
            />

            <TextInput
              placeholder="Exam date (YYYY-MM-DD)"
              value={examDate}
              onChangeText={setExamDate}
              placeholderTextColor={colors.muted}
              className="rounded-2xl border border-border bg-background p-4 text-foreground"
            />

            <TextInput
              placeholder="Subject notes"
              value={notes}
              onChangeText={setNotes}
              placeholderTextColor={colors.muted}
              multiline
              numberOfLines={4}
              style={{ textAlignVertical: "top" }}
              className="rounded-2xl border border-border bg-background p-4 text-foreground"
            />

            <Pressable
              onPress={() => void handleSaveSubjectInfo()}
              style={({ pressed }) => ({
                backgroundColor: isSavingInfo ? colors.border : colors.primary,
                opacity: pressed ? 0.92 : 1,
              })}
              className="rounded-2xl p-4 items-center"
            >
              <Text className="font-semibold text-background">
                {isSavingInfo ? "Saving..." : "Save subject info"}
              </Text>
            </Pressable>
          </View>

          <View
            className="rounded-3xl border p-5 gap-4"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <View className="flex-row items-center justify-between">
              <View className="gap-1 flex-1 pr-4">
                <Text className="text-lg font-semibold text-foreground">Edit study infos</Text>
                <Text className="text-sm text-muted">
                  Manage chapters and lessons here. Matching lesson names keep their saved progress.
                </Text>
              </View>

              <Pressable
                onPress={addChapter}
                style={({ pressed }) => ({
                  backgroundColor: colors.primary,
                  opacity: pressed ? 0.92 : 1,
                })}
                className="rounded-full px-4 py-2"
              >
                <Text className="font-semibold text-background">Add chapter</Text>
              </Pressable>
            </View>

            {chapters.length === 0 ? (
              <View
                className="rounded-2xl p-4"
                style={{ backgroundColor: colors.background }}
              >
                <Text className="text-sm text-muted">
                  No chapters yet. Add a chapter and start listing lessons.
                </Text>
              </View>
            ) : null}

            {chapters.map((chapter, chapterIndex) => (
              <View
                key={chapter.id}
                className="rounded-2xl border p-4 gap-4"
                style={{ backgroundColor: colors.background, borderColor: colors.border }}
              >
                <View className="flex-row items-center justify-between gap-3">
                  <Text className="text-sm font-semibold text-muted">Chapter {chapterIndex + 1}</Text>
                  <Pressable onPress={() => removeChapter(chapter.id)}>
                    <Text className="text-sm font-semibold text-error">Delete chapter</Text>
                  </Pressable>
                </View>

                <TextInput
                  placeholder="Chapter title"
                  value={chapter.name}
                  onChangeText={(value) => updateChapterName(chapter.id, value)}
                  placeholderTextColor={colors.muted}
                  className="rounded-2xl border border-border bg-surface p-4 text-foreground"
                />

                <View className="gap-3">
                  {chapter.lessons.map((lesson, lessonIndex) => (
                    <View key={lesson.id} className="gap-2">
                      <View className="flex-row items-center justify-between">
                        <Text className="text-xs font-semibold text-muted">Lesson {lessonIndex + 1}</Text>
                        <Pressable onPress={() => removeLesson(chapter.id, lesson.id)}>
                          <Text className="text-xs font-semibold text-error">Delete lesson</Text>
                        </Pressable>
                      </View>

                      <TextInput
                        placeholder="Lesson title"
                        value={lesson.name}
                        onChangeText={(value) => updateLessonName(chapter.id, lesson.id, value)}
                        placeholderTextColor={colors.muted}
                        className="rounded-2xl border border-border bg-surface p-4 text-foreground"
                      />
                    </View>
                  ))}

                  <Pressable
                    onPress={() => addLessonToChapter(chapter.id)}
                    style={({ pressed }) => ({
                      borderColor: colors.border,
                      opacity: pressed ? 0.92 : 1,
                    })}
                    className="rounded-2xl border p-4 items-center"
                  >
                    <Text className="font-semibold text-foreground">Add lesson</Text>
                  </Pressable>
                </View>
              </View>
            ))}

            <View className="flex-row gap-3">
              <Pressable
                onPress={() => void handleSaveStructure()}
                style={({ pressed }) => ({
                  backgroundColor: isSavingStructure ? colors.border : colors.primary,
                  opacity: pressed ? 0.92 : 1,
                })}
                className="flex-1 rounded-2xl p-4 items-center"
              >
                <Text className="font-semibold text-background">
                  {isSavingStructure ? "Saving..." : "Save structure"}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => void handleResetProgress()}
                style={({ pressed }) => ({
                  backgroundColor: isResetting ? colors.border : colors.error,
                  opacity: pressed ? 0.92 : 1,
                })}
                className="flex-1 rounded-2xl p-4 items-center"
              >
                <Text className="font-semibold text-background">
                  {isResetting ? "Resetting..." : "Reset progress"}
                </Text>
              </Pressable>
            </View>
          </View>

          {subjectNotice ? <Text className="text-sm text-muted">{subjectNotice}</Text> : null}

          <View className="gap-3">
            <Text className="text-lg font-semibold text-foreground">Lesson progress</Text>
            {subject.chapters.map((chapter) => (
              <View
                key={chapter.id}
                className="rounded-3xl border p-5 gap-4"
                style={{ backgroundColor: colors.surface, borderColor: colors.border }}
              >
                <Text className="text-base font-semibold text-foreground">{chapter.name}</Text>

                {chapter.lessons.map((lesson) => (
                  <View
                    key={lesson.id}
                    className="rounded-2xl border p-4 gap-3"
                    style={{ backgroundColor: colors.background, borderColor: colors.border }}
                  >
                    <View className="flex-row items-start justify-between gap-3">
                      <View className="flex-1 gap-1">
                        <Text className="text-base font-semibold text-foreground">{lesson.name}</Text>
                        <Text className="text-sm text-muted">
                          {Math.round(Number(lesson.completionPercentage) || 0)}% complete
                        </Text>
                      </View>

                      <Pressable
                        onPress={async () => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          await toggleLessonCompletion(subject.id, lesson.id);
                        }}
                      >
                        <Text className="text-sm font-semibold text-primary">
                          {lesson.isCompleted ? "Reset" : "Mark done"}
                        </Text>
                      </Pressable>
                    </View>

                    <View
                      className="h-2 rounded-full overflow-hidden"
                      style={{ backgroundColor: colors.border }}
                    >
                      <View
                        className="h-full rounded-full"
                        style={{
                          backgroundColor: lesson.isCompleted ? colors.success : colors.primary,
                          width: `${Number(lesson.completionPercentage) || 0}%`,
                        }}
                      />
                    </View>
                  </View>
                ))}
              </View>
            ))}
          </View>

          <View
            className="rounded-3xl border p-5 gap-4"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <Text className="text-lg font-semibold text-foreground">Resources</Text>

            <TextInput
              placeholder="Resource title"
              value={resourceTitle}
              onChangeText={setResourceTitle}
              placeholderTextColor={colors.muted}
              className="rounded-2xl border border-border bg-background p-4 text-foreground"
            />

            <TextInput
              placeholder="File URL or local path"
              value={resourceUrl}
              onChangeText={setResourceUrl}
              placeholderTextColor={colors.muted}
              className="rounded-2xl border border-border bg-background p-4 text-foreground"
            />

            <Pressable
              onPress={async () => {
                try {
                  const result = await DocumentPicker.getDocumentAsync({
                    copyToCacheDirectory: true,
                    multiple: false,
                  });

                  if (result.canceled || !result.assets?.[0]) {
                    return;
                  }

                  const asset = result.assets[0];
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  const { localUri, size } = await copyPickedFileToStudyFlow(
                    asset.uri,
                    asset.name ?? "document",
                  );

                  setResourceUrl(localUri);
                  if (!resourceTitle.trim() && asset.name) {
                    setResourceTitle(asset.name.replace(/\.[^/.]+$/, ""));
                  }

                  setSubjectNotice(
                    size != null
                      ? `Saved to StudyFlow folder (${Math.round(size / 1024)} KB).`
                      : "Saved to StudyFlow folder.",
                  );
                } catch {
                  setSubjectNotice("Could not import the file. Try again.");
                }
              }}
              style={({ pressed }) => ({
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity: pressed ? 0.92 : 1,
              })}
              className="rounded-2xl border border-border p-4 items-center"
            >
              <Text className="font-semibold text-foreground">Pick file (save to device)</Text>
            </Pressable>

            <View className="flex-row flex-wrap gap-2">
              {(["pdf", "image", "document", "link", "other"] as const).map((type) => {
                const isActive = resourceType === type;

                return (
                  <Pressable
                    key={type}
                    onPress={() => setResourceType(type)}
                    style={({ pressed }) => ({
                      backgroundColor: isActive ? colors.primary : colors.background,
                      borderColor: isActive ? colors.primary : colors.border,
                      opacity: pressed ? 0.92 : 1,
                    })}
                    className="rounded-full border px-4 py-2"
                  >
                    <Text className={isActive ? "text-background font-semibold" : "text-foreground"}>
                      {type}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              placeholder="Resource notes"
              value={resourceNotes}
              onChangeText={setResourceNotes}
              placeholderTextColor={colors.muted}
              multiline
              numberOfLines={3}
              style={{ textAlignVertical: "top" }}
              className="rounded-2xl border border-border bg-background p-4 text-foreground"
            />

            <Pressable
              onPress={() => void handleAddResource()}
              style={({ pressed }) => ({
                backgroundColor:
                  resourceTitle.trim() && resourceUrl.trim() && resourceActionId !== "create"
                    ? colors.primary
                    : colors.border,
                opacity: pressed ? 0.92 : 1,
              })}
              className="rounded-2xl p-4 items-center"
            >
              <Text className="font-semibold text-background">
                {resourceActionId === "create" ? "Adding resource..." : "Add resource"}
              </Text>
            </Pressable>

                {subject.resources.map((resource) => (
                  <View
                    key={resource.id}
                className="rounded-2xl border p-4 gap-2"
                style={{ backgroundColor: colors.background, borderColor: colors.border }}
              >
                <View className="flex-row items-start justify-between gap-3">
                  <View className="flex-1 gap-1">
                    <Text className="text-base font-semibold text-foreground">{resource.title}</Text>
                    <Text className="text-sm text-muted">{resource.fileType}</Text>
                  </View>
                  <Pressable
                    onPress={async () => {
                      try {
                        setResourceActionId(resource.id);
                        await deleteResource(subject.id, resource.id);
                      } catch (deleteError) {
                        setSubjectNotice(
                          deleteError instanceof Error
                            ? deleteError.message
                            : "Could not delete the resource.",
                        );
                      } finally {
                        setResourceActionId(null);
                      }
                    }}
                  >
                    <Text className="text-sm font-semibold text-error">
                      {resourceActionId === resource.id ? "Deleting..." : "Delete"}
                    </Text>
                  </Pressable>
                </View>
                {resource.notes ? <Text className="text-sm text-muted">{resource.notes}</Text> : null}
                <Text className="text-xs text-muted">{resource.fileUrl}</Text>
              </View>
            ))}
          </View>

          <View className="gap-3">
            <Text className="text-lg font-semibold text-foreground">Study history</Text>
            {subject.studyHistory.length === 0 ? (
              <View
                className="rounded-3xl border p-5"
                style={{ backgroundColor: colors.surface, borderColor: colors.border }}
              >
                <Text className="text-sm text-muted">No study logs yet for this subject.</Text>
              </View>
            ) : (
              subject.studyHistory.slice(0, 8).map((log) => (
                <View
                  key={log.id}
                  className="rounded-3xl border p-5 gap-2"
                  style={{ backgroundColor: colors.surface, borderColor: colors.border }}
                >
                  <Text className="text-sm font-semibold text-foreground">
                    {log.lessonName ?? "General study log"}
                  </Text>
                  <Text className="text-sm text-muted">{log.entry}</Text>
                  <Text className="text-xs text-muted">
                    {log.status} • +{Math.round(Number(log.progressUpdate) || 0)}% on {new Date(log.createdAt).toLocaleDateString()}
                  </Text>
                </View>
              ))
            )}
          </View>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}
