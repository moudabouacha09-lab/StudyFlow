import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { SetupSubjectDraft } from "@/app/context/setup-context";

const STORAGE_KEY = "studyflow-offline-store-v1";
const WEEKLY_LOG_TARGET = 21;

export type LessonProgressStatus = "started" | "reviewed" | "finished";
export type ResourceType = "pdf" | "image" | "document" | "link" | "other";

export type LocalLesson = {
  id: string;
  name: string;
  completionPercentage: number;
  isCompleted: boolean;
  updatedAt: string;
};

export type LocalChapter = {
  id: string;
  name: string;
  lessons: LocalLesson[];
};

export type LocalResource = {
  id: string;
  title: string;
  fileUrl: string;
  fileType: ResourceType;
  notes: string;
  createdAt: string;
};

export type LocalSubject = {
  id: string;
  name: string;
  coefficient: number;
  notes: string;
  examDate: string;
  chapters: LocalChapter[];
  resources: LocalResource[];
  createdAt: string;
  updatedAt: string;
};

export type LocalStudyLog = {
  id: string;
  subjectId: string;
  lessonId: string | null;
  subjectName: string;
  lessonName: string | null;
  entry: string;
  status: LessonProgressStatus;
  progressUpdate: number;
  createdAt: string;
};

export type LocalWeeklyReport = {
  id: string;
  weekStartDate: string;
  weekEndDate: string;
  lessonsCompleted: number;
  progressGained: number;
  consistencyScore: number;
  motivationalFeedback: string;
  studyDays: number;
};

type StudySettings = {
  weeklyLogTarget: number;
};

type StudyStore = {
  subjects: LocalSubject[];
  logs: LocalStudyLog[];
  weeklyReports: LocalWeeklyReport[];
  settings: StudySettings;
};

export type SubjectOverview = LocalSubject & {
  totalLessons: number;
  completedLessons: number;
  remainingLessons: number;
  averageLessonProgress: number;
  chapterCount: number;
  resourceCount: number;
  lastStudiedAt: string | null;
  studyLogCount: number;
};

export type SubjectDetail = SubjectOverview & {
  studyHistory: LocalStudyLog[];
};

export type AnalyticsSummary = {
  overallProgress: number;
  totalLessonsCompleted: number;
  totalLessonsRemaining: number;
  lessonsPerWeek: number;
  weeklyLogTarget: number;
  weeklyLogsRemaining: number;
  currentStreak: number;
  lastStudyDate: string | null;
  subjectCount: number;
  projection: {
    predictedCompletionDate: string | null;
    recommendedLessonsPerWeek: number;
    onTrack: boolean;
    summary: string;
  } | null;
};

export type CoachSummary = {
  focusSubject: string;
  focusReason: string;
  balanceAdvice: string;
  nextLesson: string;
  dailyGoal: string;
  recommendedStudyTime: string;
  motivation: string;
  weeklyLogTarget: number;
  weeklyLogsCompleted: number;
  weeklyLogsRemaining: number;
  todayLogsCompleted: number;
  suggestedDailyLogs: number;
  subjectBreakdown: Array<{
    id: string;
    name: string;
    coefficient: number;
    progress: number;
    completedLessons: number;
    totalLessons: number;
    remainingLessons: number;
    resourceCount: number;
    recentLogCount: number;
    todayLogCount: number;
    priorityScore: number;
    recommendedAction: string;
  }>;
  weeklyPlan: Record<
    "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday",
    {
      subject: string;
      lesson: string;
      durationMinutes: number;
      focus: string;
    }
  > | null;
  examProjection: AnalyticsSummary["projection"];
  tips: string[];
};

export type ResourceLibraryItem = LocalResource & {
  subjectId: string;
  subjectName: string;
};

export type StudyLogPreview = {
  detectedSubjectId: string | null;
  detectedSubjectName: string | null;
  detectedLessonId: string | null;
  detectedLessonName: string | null;
  progressPercentage: number;
  progressBefore: number;
  progressAfter: number;
  summary: string;
};

type SubjectDraftInput = {
  name: string;
  coefficient: number;
  notes?: string;
  examDate?: string;
  chapters: Array<{
    name: string;
    lessons: string[];
  }>;
};

type StudyDataContextType = {
  isReady: boolean;
  subjectsOverview: SubjectOverview[];
  analytics: AnalyticsSummary;
  coach: CoachSummary;
  resourceLibrary: ResourceLibraryItem[];
  studyLogs: LocalStudyLog[];
  weeklyReports: LocalWeeklyReport[];
  saveSetupSubjects: (drafts: SetupSubjectDraft[]) => Promise<void>;
  addSubjectDraft: (draft: SubjectDraftInput) => Promise<void>;
  getSubjectDetail: (subjectId: string) => SubjectDetail | null;
  updateSubjectInfo: (
    subjectId: string,
    updates: { name: string; coefficient: number; notes: string; examDate: string },
  ) => Promise<void>;
  replaceSubjectStructure: (
    subjectId: string,
    chapters: Array<{ name: string; lessons: string[] }>,
  ) => Promise<void>;
  toggleLessonCompletion: (subjectId: string, lessonId: string) => Promise<void>;
  resetSubjectProgress: (subjectId: string) => Promise<void>;
  addResource: (
    subjectId: string,
    resource: { title: string; fileUrl: string; fileType: ResourceType; notes?: string },
  ) => Promise<void>;
  deleteResource: (subjectId: string, resourceId: string) => Promise<void>;
  previewStudyLog: (input: {
    entry: string;
    subjectId?: string | null;
    lessonId?: string | null;
    status: LessonProgressStatus;
  }) => StudyLogPreview;
  saveStudyLog: (input: {
    entry: string;
    subjectId?: string | null;
    lessonId?: string | null;
    status: LessonProgressStatus;
  }) => Promise<LocalStudyLog>;
  generateWeeklyReport: () => Promise<LocalWeeklyReport | null>;
};

const defaultStore: StudyStore = {
  subjects: [],
  logs: [],
  weeklyReports: [],
  settings: {
    weeklyLogTarget: WEEKLY_LOG_TARGET,
  },
};

const StudyDataContext = createContext<StudyDataContextType | undefined>(undefined);

const createId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
const normalizeText = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function startOfToday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function startOfRollingWeek() {
  const date = startOfToday();
  date.setDate(date.getDate() - 6);
  return date;
}

function getSuggestedDailyLogTarget(weeklyLogsRemaining: number) {
  if (weeklyLogsRemaining <= 0) {
    return 0;
  }

  const now = new Date();
  const dayOfWeek = (now.getDay() + 6) % 7;
  const remainingDaysIncludingToday = Math.max(1, 7 - dayOfWeek);
  return Math.max(1, Math.ceil(weeklyLogsRemaining / remainingDaysIncludingToday));
}

function calculateCurrentStreak(logDates: string[]) {
  if (logDates.length === 0) {
    return 0;
  }

  const uniqueDays = Array.from(
    new Set(
      logDates.map((date) => {
        const normalizedDate = new Date(date);
        normalizedDate.setHours(0, 0, 0, 0);
        return normalizedDate.getTime();
      }),
    ),
  ).sort((left, right) => right - left);

  let streak = 0;
  let currentDay = startOfToday();

  for (const day of uniqueDays) {
    if (day === currentDay.getTime()) {
      streak += 1;
      currentDay.setDate(currentDay.getDate() - 1);
      continue;
    }

    if (day === currentDay.getTime() - 86400000) {
      streak += 1;
      currentDay = new Date(day);
      currentDay.setDate(currentDay.getDate() - 1);
      continue;
    }

    break;
  }

  return streak;
}

function buildCurriculumText(subjectName: string, chapters: LocalChapter[], notes: string) {
  const lines = [`Subject: ${subjectName}`, "", "Chapters:"];

  chapters.forEach((chapter) => {
    lines.push(`Chapter: ${chapter.name}`);
    chapter.lessons.forEach((lesson) => {
      lines.push(`- Lesson: ${lesson.name}`);
    });
    lines.push("");
  });

  if (notes.trim()) {
    lines.push("Additional Notes:");
    lines.push(notes.trim());
  }

  return lines.join("\n").trim();
}

function parseCurriculumText(value: string) {
  if (!value.trim()) {
    return { chapters: [] as Array<{ name: string; lessons: string[] }>, notes: "" };
  }

  const lines = value.split(/\r?\n/);
  const chapters: Array<{ name: string; lessons: string[] }> = [];
  const noteLines: string[] = [];
  let currentChapter: { name: string; lessons: string[] } | null = null;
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
      currentChapter = { name: chapterMatch[1].trim(), lessons: [] };
      chapters.push(currentChapter);
      continue;
    }

    const lessonMatch =
      line.match(/^[-*]\s*lesson\s*:\s*(.+)$/i) ??
      line.match(/^lesson\s*:\s*(.+)$/i) ??
      line.match(/^[-*]\s*(.+)$/);

    if (lessonMatch && currentChapter) {
      currentChapter.lessons.push(lessonMatch[1].trim());
      continue;
    }

    noteLines.push(rawLine);
  }

  return {
    chapters,
    notes: noteLines.join("\n").trim(),
  };
}

function createChapters(
  chapters: Array<{ name: string; lessons: string[] }>,
  existingChapters: LocalChapter[] = [],
): LocalChapter[] {
  const exactLessonMap = new Map<string, LocalLesson>();
  const fallbackLessonMap = new Map<string, LocalLesson>();
  const chapterMap = new Map(existingChapters.map((chapter) => [normalizeText(chapter.name), chapter]));

  existingChapters.forEach((chapter) => {
    chapter.lessons.forEach((lesson) => {
      exactLessonMap.set(normalizeText(`${chapter.name}::${lesson.name}`), lesson);

      const fallbackKey = normalizeText(lesson.name);
      if (!fallbackLessonMap.has(fallbackKey)) {
        fallbackLessonMap.set(fallbackKey, lesson);
      }
    });
  });

  return chapters
    .map((chapter) => {
      const chapterName = chapter.name.trim() || "Untitled Chapter";
      const existingChapter = chapterMap.get(normalizeText(chapterName));

      return {
        id: existingChapter?.id ?? createId("chapter"),
        name: chapterName,
        lessons: chapter.lessons
          .map((lessonName) => lessonName.trim())
          .filter(Boolean)
          .map((lessonName) => {
            const exactMatch = exactLessonMap.get(normalizeText(`${chapterName}::${lessonName}`));
            const fallbackMatch = fallbackLessonMap.get(normalizeText(lessonName));
            const existingLesson = exactMatch ?? fallbackMatch;

            return existingLesson
              ? {
                  ...existingLesson,
                  name: lessonName,
                }
              : {
                  id: createId("lesson"),
                  name: lessonName,
                  completionPercentage: 0,
                  isCompleted: false,
                  updatedAt: new Date().toISOString(),
                };
          }),
      };
    })
    .filter((chapter) => chapter.name || chapter.lessons.length > 0);
}

function getSubjectOverview(subject: LocalSubject, logs: LocalStudyLog[]): SubjectOverview {
  const lessons = subject.chapters.flatMap((chapter) => chapter.lessons);
  const completedLessons = lessons.filter((lesson) => lesson.isCompleted).length;
  const totalLessons = lessons.length;
  const averageLessonProgress =
    totalLessons === 0
      ? 0
      : lessons.reduce((sum, lesson) => sum + lesson.completionPercentage, 0) / totalLessons;
  const subjectLogs = logs.filter((log) => log.subjectId === subject.id);

  return {
    ...subject,
    totalLessons,
    completedLessons,
    remainingLessons: Math.max(totalLessons - completedLessons, 0),
    averageLessonProgress,
    chapterCount: subject.chapters.length,
    resourceCount: subject.resources.length,
    lastStudiedAt: subjectLogs[0]?.createdAt ?? null,
    studyLogCount: subjectLogs.length,
  };
}

function buildPrediction(subjectsOverview: SubjectOverview[], logs: LocalStudyLog[]) {
  const remainingLessons = subjectsOverview.reduce((sum, subject) => sum + subject.remainingLessons, 0);
  const lessonsPerWeek = logs.filter((log) => new Date(log.createdAt) >= startOfRollingWeek()).length;
  const examDateValue =
    subjectsOverview
      .filter((subject) => subject.examDate)
      .sort((left, right) => new Date(left.examDate).getTime() - new Date(right.examDate).getTime())[0]
      ?.examDate ?? "";
  const examDate = examDateValue ? new Date(examDateValue) : null;

  if (remainingLessons <= 0) {
    return {
      predictedCompletionDate: new Date().toISOString(),
      recommendedLessonsPerWeek: Math.max(lessonsPerWeek, 1),
      onTrack: true,
      summary: "You have already completed all planned lessons.",
    };
  }

  if (lessonsPerWeek <= 0) {
    return {
      predictedCompletionDate: null,
      recommendedLessonsPerWeek: examDate
        ? Math.max(1, Math.ceil((remainingLessons / Math.max(1, Math.ceil((examDate.getTime() - Date.now()) / 86400000))) * 7))
        : 4,
      onTrack: false,
      summary: examDate
        ? "No recent study pace detected yet. Start logging lessons so StudyFlow can project your finish date."
        : "No recent study pace detected yet. Start logging lessons to unlock your finish prediction.",
    };
  }

  const weeksNeeded = remainingLessons / lessonsPerWeek;
  const predictedCompletionDate = new Date();
  predictedCompletionDate.setDate(predictedCompletionDate.getDate() + Math.ceil(weeksNeeded * 7));

  const recommendedLessonsPerWeek =
    examDate && examDate.getTime() > Date.now()
      ? Math.max(1, Math.ceil((remainingLessons / ((examDate.getTime() - Date.now()) / 86400000)) * 7))
      : Math.max(lessonsPerWeek, 4);
  const onTrack = examDate ? predictedCompletionDate <= examDate : true;

  return {
    predictedCompletionDate: predictedCompletionDate.toISOString(),
    recommendedLessonsPerWeek,
    onTrack,
    summary: onTrack
      ? "At your current pace, you should finish before the exam."
      : `At your current pace, you may finish late. Try to reach about ${recommendedLessonsPerWeek} lessons per week.`,
  };
}

function computeProgressIncrement(status: LessonProgressStatus, currentProgress: number) {
  const remaining = Math.max(0, 100 - currentProgress);
  if (remaining <= 0) {
    return 0;
  }

  if (status === "finished") {
    return remaining;
  }

  if (status === "reviewed") {
    return Math.min(50, remaining);
  }

  return Math.min(25, remaining);
}

function findSubjectAndLesson(
  store: StudyStore,
  input: { entry: string; subjectId?: string | null; lessonId?: string | null; status: LessonProgressStatus },
) {
  const normalizedEntry = normalizeText(input.entry);
  const selectedSubject = input.subjectId
    ? store.subjects.find((subject) => subject.id === input.subjectId) ?? null
    : null;
  const selectedLesson = input.lessonId
    ? store.subjects
        .flatMap((subject) =>
          subject.chapters.flatMap((chapter) =>
            chapter.lessons.map((lesson) => ({ subject, lesson })),
          ),
        )
        .find((entry) => entry.lesson.id === input.lessonId) ?? null
    : null;

  let subject = selectedSubject ?? selectedLesson?.subject ?? null;
  let lesson = selectedLesson?.lesson ?? null;

  if (!subject) {
    subject =
      store.subjects.find((entry) => normalizedEntry.includes(normalizeText(entry.name))) ?? null;
  }

  if (!lesson) {
    const candidateSubjects = subject ? [subject] : store.subjects;
    const matches = candidateSubjects.flatMap((candidateSubject) =>
      candidateSubject.chapters.flatMap((chapter) =>
        chapter.lessons
          .filter((candidateLesson) => normalizedEntry.includes(normalizeText(candidateLesson.name)))
          .map((candidateLesson) => ({ subject: candidateSubject, lesson: candidateLesson })),
      ),
    );

    if (matches.length > 0) {
      matches.sort((left, right) => right.lesson.name.length - left.lesson.name.length);
      subject = matches[0].subject;
      lesson = matches[0].lesson;
    }
  }

  return {
    subject,
    lesson,
  };
}

function buildStudyLogPreview(
  store: StudyStore,
  input: { entry: string; subjectId?: string | null; lessonId?: string | null; status: LessonProgressStatus },
): StudyLogPreview {
  const { subject, lesson } = findSubjectAndLesson(store, input);
  const progressBefore = lesson?.completionPercentage ?? 0;
  const progressPercentage = lesson ? computeProgressIncrement(input.status, progressBefore) : 0;
  const progressAfter = clamp(progressBefore + progressPercentage, 0, 100);

  return {
    detectedSubjectId: subject?.id ?? null,
    detectedSubjectName: subject?.name ?? null,
    detectedLessonId: lesson?.id ?? null,
    detectedLessonName: lesson?.name ?? null,
    progressPercentage,
    progressBefore,
    progressAfter,
    summary: lesson && subject
      ? `${subject.name} -> ${lesson.name} will move from ${Math.round(progressBefore)}% to ${Math.round(progressAfter)}%.`
      : subject
        ? `${subject.name} is selected, but no lesson was matched yet. Save as a note or choose a lesson.`
        : "Choose a subject and lesson, or mention the exact lesson name in your note.",
  };
}

function buildAnalytics(store: StudyStore): AnalyticsSummary {
  const subjectsOverview = store.subjects.map((subject) => getSubjectOverview(subject, store.logs));
  const totalCoefficient = subjectsOverview.reduce((sum, subject) => sum + Math.max(1, subject.coefficient), 0);
  const overallProgress =
    totalCoefficient > 0
      ? subjectsOverview.reduce(
          (sum, subject) => sum + subject.averageLessonProgress * Math.max(1, subject.coefficient),
          0,
        ) / totalCoefficient
      : 0;
  const lessonsPerWeek = store.logs.filter((log) => new Date(log.createdAt) >= startOfRollingWeek()).length;
  const lastStudyDate = store.logs[0]?.createdAt ?? null;

  return {
    overallProgress,
    totalLessonsCompleted: subjectsOverview.reduce((sum, subject) => sum + subject.completedLessons, 0),
    totalLessonsRemaining: subjectsOverview.reduce((sum, subject) => sum + subject.remainingLessons, 0),
    lessonsPerWeek,
    weeklyLogTarget: store.settings.weeklyLogTarget,
    weeklyLogsRemaining: Math.max(store.settings.weeklyLogTarget - lessonsPerWeek, 0),
    currentStreak: calculateCurrentStreak(store.logs.map((log) => log.createdAt)),
    lastStudyDate,
    subjectCount: subjectsOverview.length,
    projection: buildPrediction(subjectsOverview, store.logs),
  };
}

function buildCoach(store: StudyStore): CoachSummary {
  const subjectsOverview = store.subjects.map((subject) => getSubjectOverview(subject, store.logs));
  const analytics = buildAnalytics(store);

  if (subjectsOverview.length === 0) {
    return {
      focusSubject: "No subject yet",
      focusReason: "Add at least one subject to start balancing your study time.",
      balanceAdvice: "Once your subjects and lessons are added, the coach will rank them automatically.",
      nextLesson: "Add subjects to get started",
      dailyGoal: "Start by adding your subjects and typing their chapters and lessons.",
      recommendedStudyTime: "30 minutes",
      motivation: "A clear system makes steady grades much easier.",
      weeklyLogTarget: store.settings.weeklyLogTarget,
      weeklyLogsCompleted: 0,
      weeklyLogsRemaining: store.settings.weeklyLogTarget,
      todayLogsCompleted: 0,
      suggestedDailyLogs: 3,
      subjectBreakdown: [],
      weeklyPlan: null,
      examProjection: analytics.projection,
      tips: [],
    };
  }

  const rollingWeekStart = startOfRollingWeek();
  const todayStart = startOfToday();
  const rankedSubjects = subjectsOverview
    .map((subject) => {
      const subjectLogs = store.logs.filter((log) => log.subjectId === subject.id);
      const recentLogCount = subjectLogs.filter((log) => new Date(log.createdAt) >= rollingWeekStart).length;
      const todayLogCount = subjectLogs.filter((log) => new Date(log.createdAt) >= todayStart).length;
      const daysSinceLastStudy = subject.lastStudiedAt
        ? Math.max(0, Math.round((Date.now() - new Date(subject.lastStudiedAt).getTime()) / 86400000))
        : 7;
      const priorityScore =
        Math.max(1, subject.coefficient) * 2 +
        subject.remainingLessons +
        Math.max(0, 4 - recentLogCount) * 2 +
        Math.ceil((100 - subject.averageLessonProgress) / 10) +
        Math.min(daysSinceLastStudy, 7);
      const nextLessonName =
        store.subjects
          .find((entry) => entry.id === subject.id)
          ?.chapters.flatMap((chapter) => chapter.lessons)
          .find((lesson) => !lesson.isCompleted)?.name ?? "Review completed lessons";

      return {
        ...subject,
        recentLogCount,
        todayLogCount,
        daysSinceLastStudy,
        priorityScore,
        nextLessonName,
      };
    })
    .sort((left, right) => right.priorityScore - left.priorityScore);

  const focusSubject = rankedSubjects[0];
  const weeklyLogsCompleted = analytics.lessonsPerWeek;
  const weeklyLogsRemaining = analytics.weeklyLogsRemaining;
  const suggestedDailyLogs = getSuggestedDailyLogTarget(weeklyLogsRemaining);
  const todayLogsCompleted = store.logs.filter((log) => new Date(log.createdAt) >= todayStart).length;

  const weeklyPlanDays: Array<keyof NonNullable<CoachSummary["weeklyPlan"]>> = [
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
  ];

  const weeklyPlan = weeklyPlanDays.reduce((accumulator, day, index) => {
    const subject = rankedSubjects[index % rankedSubjects.length];
    accumulator[day] = {
      subject: subject.name,
      lesson: subject.nextLessonName,
      durationMinutes: subject.coefficient >= 6 ? 70 : subject.coefficient >= 4 ? 55 : 40,
      focus:
        subject.averageLessonProgress < 50
          ? "Build momentum on the weakest area first."
          : "Keep steady progress and protect your balance.",
    };
    return accumulator;
  }, {} as NonNullable<CoachSummary["weeklyPlan"]>);

  const tips = [
    `Start with ${focusSubject.name} because it carries coefficient ${focusSubject.coefficient}.`,
    weeklyLogsRemaining > 0
      ? `Try to save ${suggestedDailyLogs} study log${suggestedDailyLogs === 1 ? "" : "s"} today to stay on target.`
      : "You already reached this week's target. Use extra time for review.",
    rankedSubjects.length > 1
      ? `After ${focusSubject.name}, give a shorter review block to ${rankedSubjects[1].name}.`
      : "Keep a short daily habit even when you only have one subject.",
  ];

  return {
    focusSubject: focusSubject.name,
    focusReason: `${focusSubject.name} has the strongest mix of high coefficient, remaining lessons, and low recent attention.`,
    balanceAdvice:
      rankedSubjects.length > 1
        ? `After ${focusSubject.name}, rotate into ${rankedSubjects[1].name} so one subject does not get ignored.`
        : `Keep pushing ${focusSubject.name} steadily to build consistent progress.`,
    nextLesson: focusSubject.nextLessonName,
    dailyGoal: `Finish or review ${focusSubject.nextLessonName} in ${focusSubject.name}, then log the session.`,
    recommendedStudyTime:
      focusSubject.coefficient >= 6 ? "70 minutes" : focusSubject.coefficient >= 4 ? "55 minutes" : "40 minutes",
    motivation:
      analytics.projection?.onTrack === false
        ? "Your system is working, but a little more pace will protect your deadline."
        : "You are building progress with structure. Keep the rhythm.",
    weeklyLogTarget: store.settings.weeklyLogTarget,
    weeklyLogsCompleted,
    weeklyLogsRemaining,
    todayLogsCompleted,
    suggestedDailyLogs,
    subjectBreakdown: rankedSubjects.map((subject) => ({
      id: subject.id,
      name: subject.name,
      coefficient: subject.coefficient,
      progress: subject.averageLessonProgress,
      completedLessons: subject.completedLessons,
      totalLessons: subject.totalLessons,
      remainingLessons: subject.remainingLessons,
      resourceCount: subject.resourceCount,
      recentLogCount: subject.recentLogCount,
      todayLogCount: subject.todayLogCount,
      priorityScore: subject.priorityScore,
      recommendedAction:
        subject.id === focusSubject.id
          ? `Study ${subject.nextLessonName} first.`
          : subject.recentLogCount === 0
            ? "Schedule a catch-up session."
            : "Keep this subject warm with a shorter review.",
    })),
    weeklyPlan,
    examProjection: analytics.projection,
    tips,
  };
}

function buildMotivationalWeeklyReport(store: StudyStore) {
  const weekStart = startOfRollingWeek();
  const weekEnd = new Date();
  const weeklyLogs = store.logs.filter((log) => new Date(log.createdAt) >= weekStart);
  const studyDays = new Set(
    weeklyLogs.map((log) => new Date(log.createdAt).toDateString()),
  ).size;
  const progressGained = weeklyLogs.reduce((sum, log) => sum + log.progressUpdate, 0);
  const lessonsCompleted = store.subjects
    .flatMap((subject) => subject.chapters.flatMap((chapter) => chapter.lessons))
    .filter((lesson) => lesson.isCompleted).length;
  const consistencyScore = clamp((studyDays / 7) * 100, 0, 100);

  const motivationalFeedback =
    progressGained > 0
      ? `You added ${Math.round(progressGained)}% of lesson progress this week across ${studyDays} study day${studyDays === 1 ? "" : "s"}. Keep the same structure next week.`
      : "You logged study time this week, but no lesson was marked forward yet. Next week, connect each session to a lesson so the bars move.";

  return {
    id: `report-${weekStart.toISOString().slice(0, 10)}`,
    weekStartDate: weekStart.toISOString(),
    weekEndDate: weekEnd.toISOString(),
    lessonsCompleted,
    progressGained,
    consistencyScore,
    motivationalFeedback,
    studyDays,
  };
}

function flattenResourceLibrary(subjects: LocalSubject[]): ResourceLibraryItem[] {
  return subjects
    .flatMap((subject) =>
      subject.resources.map((resource) => ({
        ...resource,
        subjectId: subject.id,
        subjectName: subject.name,
      })),
    )
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
}

export function StudyDataProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<StudyStore>(defaultStore);
  const [isReady, setIsReady] = useState(false);
  const storeRef = useRef(store);

  useEffect(() => {
    storeRef.current = store;
  }, [store]);

  useEffect(() => {
    let isMounted = true;

    const loadStore = async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw && isMounted) {
          setStore({
            ...defaultStore,
            ...JSON.parse(raw),
          } as StudyStore);
        }
      } catch {
        if (isMounted) {
          setStore(defaultStore);
        }
      } finally {
        if (isMounted) {
          setIsReady(true);
        }
      }
    };

    void loadStore();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  }, [isReady, store]);

  const updateStore = useCallback(async (updater: (currentStore: StudyStore) => StudyStore) => {
    setStore((currentStore) => updater(currentStore));
  }, []);

  const saveSetupSubjects = useCallback(async (drafts: SetupSubjectDraft[]) => {
    await updateStore((currentStore) => {
      const existingSubjects = [...currentStore.subjects];
      const nextSubjects = drafts.map((draft) => {
        const parsed = parseCurriculumText(draft.curriculum);
        const existing = existingSubjects.find(
          (subject) => normalizeText(subject.name) === normalizeText(draft.name),
        );

        return {
          id: existing?.id ?? createId("subject"),
          name: draft.name.trim(),
          coefficient: Math.max(1, draft.coefficient || 1),
          notes: draft.notes ?? parsed.notes ?? "",
          examDate: draft.examDate ?? "",
          chapters: createChapters(parsed.chapters, existing?.chapters ?? []),
          resources: existing?.resources ?? [],
          createdAt: existing?.createdAt ?? new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      });

      return {
        ...currentStore,
        subjects: [
          ...currentStore.subjects.filter(
            (subject) =>
              !nextSubjects.some(
                (candidate) => normalizeText(candidate.name) === normalizeText(subject.name),
              ),
          ),
          ...nextSubjects,
        ].sort((left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()),
      };
    });
  }, [updateStore]);

  const addSubjectDraft = useCallback(async (draft: SubjectDraftInput) => {
    await updateStore((currentStore) => ({
      ...currentStore,
      subjects: [
        ...currentStore.subjects,
        {
          id: createId("subject"),
          name: draft.name.trim(),
          coefficient: Math.max(1, draft.coefficient || 1),
          notes: draft.notes ?? "",
          examDate: draft.examDate ?? "",
          chapters: createChapters(draft.chapters),
          resources: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    }));
  }, [updateStore]);

  const updateSubjectInfo = useCallback(
    async (
      subjectId: string,
      updates: { name: string; coefficient: number; notes: string; examDate: string },
    ) => {
      await updateStore((currentStore) => ({
        ...currentStore,
        subjects: currentStore.subjects.map((subject) =>
          subject.id === subjectId
            ? {
                ...subject,
                name: updates.name.trim() || subject.name,
                coefficient: Math.max(1, updates.coefficient || 1),
                notes: updates.notes,
                examDate: updates.examDate,
                updatedAt: new Date().toISOString(),
              }
            : subject,
        ),
      }));
    },
    [updateStore],
  );

  const replaceSubjectStructure = useCallback(
    async (subjectId: string, chapters: Array<{ name: string; lessons: string[] }>) => {
      await updateStore((currentStore) => ({
        ...currentStore,
        subjects: currentStore.subjects.map((subject) =>
          subject.id === subjectId
            ? {
                ...subject,
                chapters: createChapters(chapters, subject.chapters),
                updatedAt: new Date().toISOString(),
              }
            : subject,
        ),
      }));
    },
    [updateStore],
  );

  const toggleLessonCompletion = useCallback(
    async (subjectId: string, lessonId: string) => {
      await updateStore((currentStore) => ({
        ...currentStore,
        subjects: currentStore.subjects.map((subject) =>
          subject.id === subjectId
            ? {
                ...subject,
                chapters: subject.chapters.map((chapter) => ({
                  ...chapter,
                  lessons: chapter.lessons.map((lesson) =>
                    lesson.id === lessonId
                      ? {
                          ...lesson,
                          completionPercentage: lesson.isCompleted ? 0 : 100,
                          isCompleted: !lesson.isCompleted,
                          updatedAt: new Date().toISOString(),
                        }
                      : lesson,
                  ),
                })),
                updatedAt: new Date().toISOString(),
              }
            : subject,
        ),
      }));
    },
    [updateStore],
  );

  const resetSubjectProgress = useCallback(async (subjectId: string) => {
    await updateStore((currentStore) => ({
      ...currentStore,
      subjects: currentStore.subjects.map((subject) =>
        subject.id === subjectId
          ? {
              ...subject,
              chapters: subject.chapters.map((chapter) => ({
                ...chapter,
                lessons: chapter.lessons.map((lesson) => ({
                  ...lesson,
                  completionPercentage: 0,
                  isCompleted: false,
                  updatedAt: new Date().toISOString(),
                })),
              })),
              updatedAt: new Date().toISOString(),
            }
          : subject,
      ),
    }));
  }, [updateStore]);

  const addResource = useCallback(
    async (
      subjectId: string,
      resource: { title: string; fileUrl: string; fileType: ResourceType; notes?: string },
    ) => {
      await updateStore((currentStore) => ({
        ...currentStore,
        subjects: currentStore.subjects.map((subject) =>
          subject.id === subjectId
            ? {
                ...subject,
                resources: [
                  {
                    id: createId("resource"),
                    title: resource.title.trim(),
                    fileUrl: resource.fileUrl.trim(),
                    fileType: resource.fileType,
                    notes: resource.notes ?? "",
                    createdAt: new Date().toISOString(),
                  },
                  ...subject.resources,
                ],
                updatedAt: new Date().toISOString(),
              }
            : subject,
        ),
      }));
    },
    [updateStore],
  );

  const deleteResource = useCallback(async (subjectId: string, resourceId: string) => {
    await updateStore((currentStore) => ({
      ...currentStore,
      subjects: currentStore.subjects.map((subject) =>
        subject.id === subjectId
          ? {
              ...subject,
              resources: subject.resources.filter((resource) => resource.id !== resourceId),
              updatedAt: new Date().toISOString(),
            }
          : subject,
      ),
    }));
  }, [updateStore]);

  const previewStudyLog = useCallback(
    (input: { entry: string; subjectId?: string | null; lessonId?: string | null; status: LessonProgressStatus }) =>
      buildStudyLogPreview(storeRef.current, input),
    [],
  );

  const saveStudyLog = useCallback(
    async (input: { entry: string; subjectId?: string | null; lessonId?: string | null; status: LessonProgressStatus }) => {
      const preview = buildStudyLogPreview(storeRef.current, input);
      const createdAt = new Date().toISOString();
      const studyLog: LocalStudyLog = {
        id: createId("log"),
        subjectId: preview.detectedSubjectId ?? input.subjectId ?? "",
        lessonId: preview.detectedLessonId,
        subjectName: preview.detectedSubjectName ?? "Unknown subject",
        lessonName: preview.detectedLessonName,
        entry: input.entry.trim(),
        status: input.status,
        progressUpdate: preview.progressPercentage,
        createdAt,
      };

      await updateStore((currentStore) => ({
        ...currentStore,
        subjects: currentStore.subjects.map((subject) =>
          subject.id === studyLog.subjectId
            ? {
                ...subject,
                chapters: subject.chapters.map((chapter) => ({
                  ...chapter,
                  lessons: chapter.lessons.map((lesson) =>
                    lesson.id === studyLog.lessonId
                      ? {
                          ...lesson,
                          completionPercentage: clamp(
                            lesson.completionPercentage + studyLog.progressUpdate,
                            0,
                            100,
                          ),
                          isCompleted:
                            clamp(lesson.completionPercentage + studyLog.progressUpdate, 0, 100) >= 100,
                          updatedAt: createdAt,
                        }
                      : lesson,
                  ),
                })),
                updatedAt: createdAt,
              }
            : subject,
        ),
        logs: [studyLog, ...currentStore.logs],
      }));

      return studyLog;
    },
    [updateStore],
  );

  const generateWeeklyReport = useCallback(async () => {
    if (storeRef.current.subjects.length === 0) {
      return null;
    }

    const report = buildMotivationalWeeklyReport(storeRef.current);
    await updateStore((currentStore) => ({
      ...currentStore,
      weeklyReports: [
        report,
        ...currentStore.weeklyReports.filter((entry) => entry.id !== report.id),
      ],
    }));
    return report;
  }, [updateStore]);

  const subjectsOverview = useMemo(
    () => store.subjects.map((subject) => getSubjectOverview(subject, store.logs)),
    [store.logs, store.subjects],
  );

  const analytics = useMemo(() => buildAnalytics(store), [store]);
  const coach = useMemo(() => buildCoach(store), [store]);
  const resourceLibrary = useMemo(() => flattenResourceLibrary(store.subjects), [store.subjects]);

  const getSubjectDetail = useCallback(
    (subjectId: string) => {
      const subject = store.subjects.find((entry) => entry.id === subjectId);
      if (!subject) {
        return null;
      }

      return {
        ...getSubjectOverview(subject, store.logs),
        studyHistory: store.logs.filter((log) => log.subjectId === subjectId),
      };
    },
    [store.logs, store.subjects],
  );

  return (
    <StudyDataContext.Provider
      value={{
        isReady,
        subjectsOverview,
        analytics,
        coach,
        resourceLibrary,
        studyLogs: store.logs,
        weeklyReports: store.weeklyReports,
        saveSetupSubjects,
        addSubjectDraft,
        getSubjectDetail,
        updateSubjectInfo,
        replaceSubjectStructure,
        toggleLessonCompletion,
        resetSubjectProgress,
        addResource,
        deleteResource,
        previewStudyLog,
        saveStudyLog,
        generateWeeklyReport,
      }}
    >
      {children}
    </StudyDataContext.Provider>
  );
}

export function useStudyData() {
  const context = useContext(StudyDataContext);
  if (!context) {
    throw new Error("useStudyData must be used within StudyDataProvider");
  }

  return context;
}

export function subjectToCurriculumText(subject: LocalSubject) {
  return buildCurriculumText(subject.name, subject.chapters, subject.notes);
}
