import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import { useSetup } from "@/app/context/setup-context";
import { AppScreen } from "@/components/app-screen";
import { AppTextInput } from "@/components/app-text-input";
import { AppButton, AppCard, AppSectionHeader } from "@/components/premium-ui";
import { premiumColors, spacing, typography } from "@/constants/premium-ui";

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
  const router = useRouter();
  const { width } = useWindowDimensions();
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
  }, [
    currentSubject?.coefficient,
    currentSubject?.examDate,
    currentSubject?.id,
    currentSubject?.name,
    currentSubject?.notes,
    parsedCurriculum.chapters,
    parsedCurriculum.notes,
  ]);

  const isLastSubject = setup.currentSubjectIndex === setup.subjects.length - 1;
  const stackActions = width < 390;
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
      <AppScreen scroll={false} showNetworkIndicator={false} contentClassName="justify-center">
        <View style={styles.emptyState}>
          <Text style={typography.appTitle}>No subject selected</Text>
          <Text style={typography.body}>
            Go back and add at least one subject before editing your curriculum.
          </Text>
          <AppButton
            label="Back to Subjects"
            onPress={() => {
              goToStep(1);
              router.replace("/setup/step1-subjects");
            }}
          />
        </View>
      </AppScreen>
    );
  }

  return (
    <AppScreen showNetworkIndicator={false}>
      <View style={styles.page}>
        <View style={styles.heroBlock}>
          <Text style={styles.eyebrow}>SUBJECT BUILDER</Text>
          <Text style={typography.appTitle}>Build subject structure</Text>
          <Text style={typography.body}>
            Type the chapters and lessons exactly how you study them so progress can move with simple offline logic.
          </Text>
          <Text style={typography.caption}>
            Subject {setup.currentSubjectIndex + 1} of {setup.subjects.length}
          </Text>
        </View>

        <AppCard>
          <AppSectionHeader title="Subject settings" subtitle="Set the name, weight, and exam date for this subject." />

          <View style={styles.formBlock}>
            <Text style={styles.label}>Subject name</Text>
            <AppTextInput placeholder="French" value={subjectName} onChangeText={setSubjectName} />
          </View>

          <View style={styles.formBlock}>
            <Text style={styles.label}>Coefficient</Text>
            <AppTextInput
              placeholder="1"
              value={coefficient}
              onChangeText={setCoefficient}
              keyboardType="numeric"
            />
          </View>

          <View style={styles.formBlock}>
            <Text style={styles.label}>Exam date</Text>
            <AppTextInput
              placeholder="YYYY-MM-DD"
              value={examDate}
              onChangeText={setExamDate}
            />
          </View>
        </AppCard>

        <AppCard>
          <View style={[styles.rowBetween, stackActions && styles.columnStack]}>
            <AppSectionHeader
              title="Chapters and lessons"
              subtitle="Each chapter contains the lessons you want the progress bar to follow."
            />
            <AppButton label="Add Chapter" variant="secondary" onPress={addChapter} />
          </View>

          {chapters.length === 0 ? (
            <View style={styles.helperPanel}>
              <Text style={typography.body}>
                No chapters yet. Add a chapter and at least one lesson to continue.
              </Text>
            </View>
          ) : null}

          {chapters.map((chapter, chapterIndex) => (
            <View key={chapter.id} style={styles.chapterCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>Chapter {chapterIndex + 1}</Text>
                <Text style={styles.deleteLink} onPress={() => removeChapter(chapter.id)}>
                  Delete chapter
                </Text>
              </View>

              <AppTextInput
                placeholder="Chapter title"
                value={chapter.name}
                onChangeText={(value) => updateChapterName(chapter.id, value)}
              />

              <View style={styles.lessonBlock}>
                {chapter.lessons.map((lesson, lessonIndex) => (
                  <View key={lesson.id} style={styles.lessonCard}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.label}>Lesson {lessonIndex + 1}</Text>
                      <Text style={styles.deleteLink} onPress={() => removeLesson(chapter.id, lesson.id)}>
                        Delete lesson
                      </Text>
                    </View>

                    <AppTextInput
                      placeholder="Lesson title"
                      value={lesson.name}
                      onChangeText={(value) => updateLessonName(chapter.id, lesson.id, value)}
                    />
                  </View>
                ))}

                <AppButton label="Add Lesson" variant="secondary" onPress={() => addLessonToChapter(chapter.id)} />
              </View>
            </View>
          ))}
        </AppCard>

        <AppCard>
          <AppSectionHeader title="Additional notes" subtitle="Add syllabus reminders, exam goals, or study notes for this subject." />
          <AppTextInput
            placeholder="Add syllabus notes, exam goals, or reminders for this subject"
            value={notes}
            onChangeText={setNotes}
            multiline
            numberOfLines={6}
          />
        </AppCard>

        <View style={[styles.footerActions, stackActions && styles.columnStack]}>
          <AppButton
            label={isLastSubject ? "Continue to Final Setup" : "Save and Continue"}
            disabled={!canContinue}
            style={styles.footerButton}
            onPress={handleContinue}
          />
          <AppButton
            label="Back"
            variant="secondary"
            style={styles.footerButton}
            onPress={handleGoBack}
          />
        </View>
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: spacing.lg,
  },
  heroBlock: {
    gap: spacing.sm,
  },
  eyebrow: {
    color: premiumColors.indigo,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1,
  },
  emptyState: {
    flex: 1,
    gap: spacing.md,
    justifyContent: "center",
  },
  formBlock: {
    gap: spacing.sm,
  },
  label: {
    ...typography.statLabel,
  },
  helperPanel: {
    backgroundColor: premiumColors.surfaceMuted,
    borderRadius: 16,
    padding: spacing.md,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  columnStack: {
    flexDirection: "column",
  },
  chapterCard: {
    borderRadius: 16,
    backgroundColor: premiumColors.surfaceMuted,
    padding: spacing.md,
    gap: spacing.md,
  },
  lessonBlock: {
    gap: spacing.sm,
  },
  lessonCard: {
    gap: spacing.sm,
  },
  deleteLink: {
    color: "#E45555",
    fontSize: 13,
    fontWeight: "700",
  },
  footerActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  footerButton: {
    flex: 1,
  },
});
