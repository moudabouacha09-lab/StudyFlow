import React, { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { ScreenContainer } from "@/components/screen-container";
import { useSetup } from "@/app/context/setup-context";
import { useColors } from "@/hooks/use-colors";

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

const parseStoredCurriculum = (value: string) => {
  if (!value.trim()) {
    return {
      chapters: [] as ChapterDraft[],
      notes: "",
    };
  }

  const lines = value.split(/\r?\n/);
  const chapters: ChapterDraft[] = [];
  const noteLines: string[] = [];
  let currentChapter: ChapterDraft | null = null;
  let inNotesSection = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      if (inNotesSection) {
        noteLines.push("");
      }
      continue;
    }

    if (/^subject\s*:/i.test(line) || /^chapters\s*:$/i.test(line)) {
      continue;
    }

    if (/^additional\s+notes\s*:$/i.test(line)) {
      inNotesSection = true;
      currentChapter = null;
      continue;
    }

    const chapterMatch = line.match(/^chapter\s*:\s*(.+)$/i);
    if (chapterMatch) {
      inNotesSection = false;
      currentChapter = createChapterDraft(chapterMatch[1].trim(), []);
      chapters.push(currentChapter);
      continue;
    }

    const lessonMatch =
      line.match(/^[-*]\s*lesson\s*:\s*(.+)$/i) ??
      line.match(/^lesson\s*:\s*(.+)$/i) ??
      line.match(/^[-*]\s*(.+)$/);

    if (lessonMatch && currentChapter) {
      currentChapter.lessons.push(createLessonDraft(lessonMatch[1].trim()));
      continue;
    }

    noteLines.push(rawLine);
  }

  if (chapters.length === 0) {
    return {
      chapters: [] as ChapterDraft[],
      notes: value.trim(),
    };
  }

  return {
    chapters,
    notes: noteLines.join("\n").trim(),
  };
};

const buildCurriculumText = (subjectName: string, chapters: ChapterDraft[], notes: string) => {
  const normalizedChapters = chapters
    .map((chapter) => ({
      name: chapter.name.trim(),
      lessons: chapter.lessons.map((lesson) => lesson.name.trim()).filter(Boolean),
    }))
    .filter((chapter) => chapter.name || chapter.lessons.length > 0);

  if (normalizedChapters.length === 0) {
    return notes.trim();
  }

  const lines = [`Subject: ${subjectName}`, "", "Chapters:"];

  normalizedChapters.forEach((chapter) => {
    lines.push(`Chapter: ${chapter.name || "Untitled Chapter"}`);

    if (chapter.lessons.length > 0) {
      chapter.lessons.forEach((lesson) => {
        lines.push(`- Lesson: ${lesson}`);
      });
    } else {
      lines.push("- Lesson: General lesson");
    }

    lines.push("");
  });

  if (notes.trim()) {
    lines.push("Additional Notes:");
    lines.push(notes.trim());
  }

  return lines.join("\n").trim();
};

export default function Step2Curriculum() {
  const colors = useColors();
  const router = useRouter();
  const { setup, updateSubject, setCurrentSubjectIndex, goToStep } = useSetup();
  const currentSubject = setup.subjects[setup.currentSubjectIndex];
  const parsedCurriculum = useMemo(
    () => parseStoredCurriculum(currentSubject?.curriculum ?? ""),
    [currentSubject?.curriculum],
  );

  const [subjectName, setSubjectName] = useState(currentSubject?.name ?? "");
  const [coefficient, setCoefficient] = useState(String(currentSubject?.coefficient ?? 1));
  const [examDate, setExamDate] = useState(currentSubject?.examDate ?? "");
  const [chapters, setChapters] = useState<ChapterDraft[]>(parsedCurriculum.chapters);
  const [notes, setNotes] = useState(parsedCurriculum.notes || currentSubject?.notes || "");

  useEffect(() => {
    setSubjectName(currentSubject?.name ?? "");
    setCoefficient(String(currentSubject?.coefficient ?? 1));
    setExamDate(currentSubject?.examDate ?? "");
    setChapters(parsedCurriculum.chapters);
    setNotes(parsedCurriculum.notes || currentSubject?.notes || "");
  }, [currentSubject?.coefficient, currentSubject?.examDate, currentSubject?.id, currentSubject?.name, currentSubject?.notes, parsedCurriculum.chapters, parsedCurriculum.notes]);

  const isLastSubject = setup.currentSubjectIndex === setup.subjects.length - 1;
  const normalizedSubjectName = subjectName.trim() || currentSubject?.name || "Subject";
  const curriculum = buildCurriculumText(normalizedSubjectName, chapters, notes);
  const hasStructuredLessons = chapters.some(
    (chapter) => chapter.name.trim() && chapter.lessons.some((lesson) => lesson.name.trim()),
  );
  const canContinue = hasStructuredLessons && normalizedSubjectName.length > 0;

  const persistCurrentSubject = () => {
    if (!currentSubject) {
      return;
    }

    updateSubject(currentSubject.id, {
      name: normalizedSubjectName,
      coefficient: Math.max(1, Number(coefficient) || 1),
      examDate,
      notes,
      curriculum,
      curriculumSource: currentSubject.templateId ? "edited-template" : currentSubject.curriculumSource,
    });
  };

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

  const handleContinue = () => {
    if (!canContinue) {
      return;
    }

    persistCurrentSubject();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (!isLastSubject) {
      setCurrentSubjectIndex(setup.currentSubjectIndex + 1);
      return;
    }

    goToStep(3);
    router.push("/setup/step3-analysis");
  };

  const handleGoBack = () => {
    persistCurrentSubject();

    if (setup.currentSubjectIndex > 0) {
      setCurrentSubjectIndex(setup.currentSubjectIndex - 1);
      return;
    }

    goToStep(1);
    router.replace("/setup/step1-subjects");
  };

  if (!currentSubject) {
    return (
      <ScreenContainer className="p-6">
        <View className="flex-1 justify-center gap-4">
          <Text className="text-2xl font-bold text-foreground">No subject selected</Text>
          <Text className="text-base text-muted">
            Go back and add at least one subject before editing curriculum.
          </Text>
          <Pressable
            onPress={() => {
              goToStep(1);
              router.replace("/setup/step1-subjects");
            }}
            style={({ pressed }) => ({
              backgroundColor: colors.primary,
              opacity: pressed ? 0.92 : 1,
            })}
            className="rounded-2xl p-4 items-center"
          >
            <Text className="font-semibold text-background">Back to subjects</Text>
          </Pressable>
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer className="p-6">
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <View className="gap-6">
          <View className="gap-2">
            <Text className="text-3xl font-bold text-foreground">Build Subject Structure</Text>
            <Text className="text-base text-muted">
              Type the chapters and lessons exactly how you study them so progress can move with simple logic.
            </Text>
            <Text className="text-sm text-muted">
              Subject {setup.currentSubjectIndex + 1} of {setup.subjects.length}
            </Text>
          </View>

          <View
            className="rounded-3xl border p-5 gap-4"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <Text className="text-lg font-semibold text-foreground">Subject settings</Text>

            <TextInput
              placeholder="Subject name"
              value={subjectName}
              onChangeText={setSubjectName}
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

            <View
              className="rounded-2xl p-4"
              style={{ backgroundColor: colors.background }}
            >
              <Text className="text-sm font-semibold text-foreground">Manual subject setup</Text>
              <Text className="mt-1 text-sm text-muted">
                These chapters and lessons drive your progress bar, subject balance, and coach priorities.
              </Text>
            </View>
          </View>

          <View
            className="rounded-3xl border p-5 gap-4"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <View className="flex-row items-center justify-between">
              <View className="gap-1 flex-1 pr-4">
                <Text className="text-lg font-semibold text-foreground">Chapters and lessons</Text>
                <Text className="text-sm text-muted">
                  Each subject is structured as chapters, and each chapter contains lessons.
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

            {chapters.length === 0 && (
              <View
                className="rounded-2xl p-4"
                style={{ backgroundColor: colors.background }}
              >
                <Text className="text-sm text-muted">
                  No chapters yet. Add a chapter and at least one lesson to continue.
                </Text>
              </View>
            )}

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
                        <Text className="text-xs font-semibold text-muted">
                          Lesson {lessonIndex + 1}
                        </Text>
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
          </View>

          <View
            className="rounded-3xl border p-5 gap-4"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <Text className="text-lg font-semibold text-foreground">Additional notes</Text>
            <TextInput
              placeholder="Add syllabus notes, exam goals, or reminders for this subject"
              value={notes}
              onChangeText={setNotes}
              placeholderTextColor={colors.muted}
              multiline
              numberOfLines={6}
              style={{ textAlignVertical: "top" }}
              className="rounded-2xl border border-border bg-background p-4 text-foreground"
            />
          </View>

          <View className="gap-3 pb-6">
            <Pressable
              onPress={handleContinue}
              disabled={!canContinue}
              style={({ pressed }) => ({
                backgroundColor: canContinue ? colors.primary : colors.border,
                opacity: pressed ? 0.92 : 1,
              })}
              className="rounded-2xl p-4 items-center"
            >
              <Text className="font-semibold text-background text-base">
                {isLastSubject ? "Continue to Final Setup" : "Save and continue"}
              </Text>
            </Pressable>

            <Pressable
              onPress={handleGoBack}
              style={({ pressed }) => ({
                borderColor: colors.border,
                opacity: pressed ? 0.92 : 1,
              })}
              className="rounded-2xl border p-4 items-center"
            >
              <Text className="font-semibold text-foreground">Back</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}
