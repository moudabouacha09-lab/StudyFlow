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
import { loadJsonStorage, saveJsonStorage } from "@/lib/offline/async-storage";
import {
  GENERAL_RESOURCE_FOLDER,
  RESOURCE_TYPE_OPTIONS,
  getNormalizedChapterName,
  getResourceImageUris,
  type ResourceType,
} from "@/lib/study-resources";

const STORAGE_KEY = "studyflow-offline-store-v1";
const WEEKLY_LOG_TARGET = 21;

export type LessonProgressStatus = "started" | "reviewed" | "finished";
export type { ResourceType } from "@/lib/study-resources";

export type LocalLesson = {
  id: string;
  name: string;
  completionPercentage: number;
  isCompleted: boolean;
  completedAt: string | null;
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
  chapterId: string | null;
  chapterName: string;
  images: string[];
  fileSize: number | null;
  mimeType: string | null;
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

export type LocalDailyProgressSnapshot = {
  date: string;
  progressPoints: number;
};

type StudyStreak = {
  currentStreak: number;
  lastStudyDate: string | null;
};

type StudySettings = {
  weeklyLogTarget: number;
  currentWeekStartDate: string;
  logsCounterResetAt: string | null;
};

type StudyStore = {
  subjects: LocalSubject[];
  logs: LocalStudyLog[];
  weeklyReports: LocalWeeklyReport[];
  dailyProgressSnapshots: LocalDailyProgressSnapshot[];
  streak: StudyStreak;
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
  weeklyLogsCompleted: number;
  weeklyLogTarget: number;
  weeklyLogsRemaining: number;
  todayLogsCompleted: number;
  currentStreak: number;
  streakMilestoneLabel: string | null;
  lastStudyDate: string | null;
  subjectCount: number;
  studyHeatmap: {
    date: string;
    lessonsCount: number;
    intensity: 0 | 1 | 2 | 3;
  }[];
  topStudyDay: {
    date: string | null;
    lessonsCount: number;
  };
  projection: {
    predictedCompletionDate: string | null;
    recommendedLessonsPerWeek: number;
    onTrack: boolean;
    examDate: string | null;
    status: "on_track" | "at_risk" | "behind" | "not_enough_data";
    statusLabel: string;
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
  subjectBreakdown: {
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
  }[];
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
  chapters: {
    name: string;
    lessons: string[];
  }[];
};

type ChapterInput = {
  id?: string;
  name: string;
  lessons: (string | { id?: string; name: string })[];
};

type ResourceInput = {
  title: string;
  fileUrl: string;
  fileType: ResourceType;
  notes?: string;
  chapterId?: string | null;
  chapterName?: string;
  images?: string[];
  fileSize?: number | null;
  mimeType?: string | null;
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
    chapters: ChapterInput[],
  ) => Promise<void>;
  toggleLessonCompletion: (subjectId: string, lessonId: string) => Promise<void>;
  resetSubjectProgress: (subjectId: string) => Promise<void>;
  addResource: (subjectId: string, resource: ResourceInput) => Promise<void>;
  updateResourceChapter: (
    subjectId: string,
    resourceId: string,
    chapter: { id?: string | null; name: string },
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
  resetStudyLogs: () => Promise<void>;
  generateWeeklyReport: () => Promise<LocalWeeklyReport | null>;
};

const defaultStore: StudyStore = {
  subjects: [],
  logs: [],
  weeklyReports: [],
  dailyProgressSnapshots: [],
  streak: {
    currentStreak: 0,
    lastStudyDate: null,
  },
  settings: {
    weeklyLogTarget: WEEKLY_LOG_TARGET,
    currentWeekStartDate: startOfCurrentWeek().toISOString(),
    logsCounterResetAt: null,
  },
};

const StudyDataContext = createContext<StudyDataContextType | undefined>(undefined);

const createId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
const normalizeText = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function parseStoredDate(value: string | null | undefined): Date | null {
  const rawValue = typeof value === "string" ? value.trim() : "";
  if (!rawValue) {
    return null;
  }

  const normalizedValue = rawValue.replace(/\//g, "-");
  const candidate =
    /^\d{4}-\d{2}-\d{2}$/.test(normalizedValue)
      ? new Date(`${normalizedValue}T00:00:00`)
      : new Date(normalizedValue);

  return Number.isNaN(candidate.getTime()) ? null : candidate;
}

function safeDateIso(value: Date | null) {
  return value ? value.toISOString() : null;
}

function toDateKey(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : new Date(value);
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asArray<T = unknown>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function sanitizeLesson(rawLesson: unknown): LocalLesson | null {
  const lesson = asObject(rawLesson);
  if (!lesson) {
    return null;
  }

  const name = asString(lesson.name).trim();
  if (!name) {
    return null;
  }

  const completionPercentage = clamp(asNumber(lesson.completionPercentage, 0), 0, 100);
  const isCompleted = asBoolean(lesson.isCompleted, completionPercentage >= 100);
  const completedAt =
    asString(lesson.completedAt).trim() || (isCompleted ? asString(lesson.updatedAt, new Date().toISOString()) : "");

  return {
    id: asString(lesson.id, createId("lesson")),
    name,
    completionPercentage,
    isCompleted,
    completedAt: completedAt || null,
    updatedAt: asString(lesson.updatedAt, new Date().toISOString()),
  };
}

function sanitizeChapter(rawChapter: unknown): LocalChapter | null {
  const chapter = asObject(rawChapter);
  if (!chapter) {
    return null;
  }

  const name = asString(chapter.name).trim();
  const lessons = asArray(chapter.lessons).map(sanitizeLesson).filter(Boolean) as LocalLesson[];

  if (!name && lessons.length === 0) {
    return null;
  }

  return {
    id: asString(chapter.id, createId("chapter")),
    name: name || "Untitled Chapter",
    lessons,
  };
}

function sanitizeResource(rawResource: unknown): LocalResource | null {
  const resource = asObject(rawResource);
  if (!resource) {
    return null;
  }

  const title = asString(resource.title).trim();
  const fileUrl = asString(resource.fileUrl).trim();
  if (!title || !fileUrl) {
    return null;
  }

  const rawType = asString(resource.fileType, "other");
  const fileType: ResourceType = RESOURCE_TYPE_OPTIONS.includes(rawType as ResourceType)
    ? (rawType as ResourceType)
    : "other";
  const rawImages = asArray(resource.images)
    .map((value) => asString(value).trim())
    .filter(Boolean);
  const images = Array.from(
    new Set(
      getResourceImageUris({
        fileType,
        fileUrl,
        images: rawImages,
      }),
    ),
  );
  const chapterId = asString(resource.chapterId).trim() || null;
  const mimeType = asString(resource.mimeType).trim() || null;
  const rawFileSize = resource.fileSize;
  const fileSize =
    typeof rawFileSize === "number" && Number.isFinite(rawFileSize) && rawFileSize >= 0
      ? rawFileSize
      : null;

  return {
    id: asString(resource.id, createId("resource")),
    title,
    fileUrl,
    fileType,
    chapterId,
    chapterName: getNormalizedChapterName(asString(resource.chapterName)),
    images,
    fileSize,
    mimeType,
    notes: asString(resource.notes),
    createdAt: asString(resource.createdAt, new Date().toISOString()),
  };
}

function sanitizeSubject(rawSubject: unknown): LocalSubject | null {
  const subject = asObject(rawSubject);
  if (!subject) {
    return null;
  }

  const name = asString(subject.name).trim();
  if (!name) {
    return null;
  }

  const chapters = asArray(subject.chapters).map(sanitizeChapter).filter(Boolean) as LocalChapter[];
  const chapterNameById = new Map(chapters.map((chapter) => [chapter.id, chapter.name]));
  const resources = asArray(subject.resources)
    .map(sanitizeResource)
    .filter(Boolean)
    .map((resource) => {
      if (!resource) {
        return null;
      }

      const matchingChapterName = resource.chapterId ? chapterNameById.get(resource.chapterId) : null;
      return matchingChapterName
        ? {
            ...resource,
            chapterName: matchingChapterName,
          }
        : resource;
    })
    .filter(Boolean) as LocalResource[];

  return {
    id: asString(subject.id, createId("subject")),
    name,
    coefficient: Math.max(1, asNumber(subject.coefficient, 1)),
    notes: asString(subject.notes),
    examDate: asString(subject.examDate),
    chapters,
    resources,
    createdAt: asString(subject.createdAt, new Date().toISOString()),
    updatedAt: asString(subject.updatedAt, new Date().toISOString()),
  };
}

function sanitizeLog(rawLog: unknown): LocalStudyLog | null {
  const log = asObject(rawLog);
  if (!log) {
    return null;
  }

  const subjectId = asString(log.subjectId).trim();
  const subjectName = asString(log.subjectName).trim();
  if (!subjectId || !subjectName) {
    return null;
  }

  const rawStatus = asString(log.status, "finished");
  const status: LessonProgressStatus = ["started", "reviewed", "finished"].includes(rawStatus)
    ? (rawStatus as LessonProgressStatus)
    : "finished";

  return {
    id: asString(log.id, createId("log")),
    subjectId,
    lessonId: asString(log.lessonId) || null,
    subjectName,
    lessonName: asString(log.lessonName) || null,
    entry: asString(log.entry),
    status,
    progressUpdate: clamp(asNumber(log.progressUpdate, 0), 0, 100),
    createdAt: asString(log.createdAt, new Date().toISOString()),
  };
}

function sanitizeWeeklyReport(rawReport: unknown): LocalWeeklyReport | null {
  const report = asObject(rawReport);
  if (!report) {
    return null;
  }

  return {
    id: asString(report.id, createId("report")),
    weekStartDate: asString(report.weekStartDate, new Date().toISOString()),
    weekEndDate: asString(report.weekEndDate, new Date().toISOString()),
    lessonsCompleted: Math.max(0, asNumber(report.lessonsCompleted, 0)),
    progressGained: Math.max(0, asNumber(report.progressGained, 0)),
    consistencyScore: clamp(asNumber(report.consistencyScore, 0), 0, 100),
    motivationalFeedback: asString(report.motivationalFeedback),
    studyDays: clamp(asNumber(report.studyDays, 0), 0, 7),
  };
}

function sanitizeDailyProgressSnapshot(rawSnapshot: unknown): LocalDailyProgressSnapshot | null {
  const snapshot = asObject(rawSnapshot);
  if (!snapshot) {
    return null;
  }

  const date = asString(snapshot.date).trim();
  if (!date || parseStoredDate(date) == null) {
    return null;
  }

  return {
    date: toDateKey(date),
    progressPoints: Math.max(0, asNumber(snapshot.progressPoints, 0)),
  };
}

function mergeDailyProgressSnapshots(
  snapshots: LocalDailyProgressSnapshot[],
  date: string,
  progressPoints: number,
) {
  const normalizedPoints = Math.max(0, progressPoints);
  if (normalizedPoints <= 0) {
    return snapshots;
  }

  const dateKey = toDateKey(date);
  const existingIndex = snapshots.findIndex((snapshot) => snapshot.date === dateKey);

  if (existingIndex < 0) {
    return [...snapshots, { date: dateKey, progressPoints: normalizedPoints }].sort((left, right) =>
      left.date.localeCompare(right.date),
    );
  }

  return snapshots
    .map((snapshot, index) =>
      index === existingIndex
        ? {
            ...snapshot,
            progressPoints: snapshot.progressPoints + normalizedPoints,
          }
        : snapshot,
    )
    .sort((left, right) => left.date.localeCompare(right.date));
}

function buildDailyProgressSnapshotsFromLogs(logs: LocalStudyLog[]) {
  return logs.reduce<LocalDailyProgressSnapshot[]>(
    (snapshots, log) => mergeDailyProgressSnapshots(snapshots, log.createdAt, log.progressUpdate),
    [],
  );
}

function sanitizeStore(rawStore: unknown): StudyStore {
  const store = asObject(rawStore);
  if (!store) {
    return defaultStore;
  }

  const settings = asObject(store.settings);
  const streak = asObject(store.streak);
  const sanitizedLogs = asArray(store.logs).map(sanitizeLog).filter(Boolean) as LocalStudyLog[];
  const fallbackLastStudyDate = sanitizedLogs[0]?.createdAt ?? null;
  const fallbackStreakCount =
    sanitizedLogs.length > 0 ? calculateCurrentStreak(sanitizedLogs.map((log) => log.createdAt)) : 0;

  return {
    subjects: asArray(store.subjects).map(sanitizeSubject).filter(Boolean) as LocalSubject[],
    logs: sanitizedLogs,
    weeklyReports: asArray(store.weeklyReports)
      .map(sanitizeWeeklyReport)
      .filter(Boolean) as LocalWeeklyReport[],
    dailyProgressSnapshots: (() => {
      const sanitizedSnapshots = asArray(store.dailyProgressSnapshots)
        .map(sanitizeDailyProgressSnapshot)
        .filter(Boolean) as LocalDailyProgressSnapshot[];

      return sanitizedSnapshots.length > 0
        ? sanitizedSnapshots.sort((left, right) => left.date.localeCompare(right.date))
        : buildDailyProgressSnapshotsFromLogs(sanitizedLogs);
    })(),
    streak: normalizeStreakState({
      currentStreak: Math.max(
        0,
        asNumber(streak?.currentStreak, fallbackStreakCount),
      ),
      lastStudyDate: asString(streak?.lastStudyDate, fallbackLastStudyDate ?? "") || null,
    }),
    settings: normalizeStudySettings({
      weeklyLogTarget: Math.max(
        1,
        asNumber(settings?.weeklyLogTarget, defaultStore.settings.weeklyLogTarget),
      ),
      currentWeekStartDate: asString(
        settings?.currentWeekStartDate,
        defaultStore.settings.currentWeekStartDate,
      ),
      logsCounterResetAt: asString(settings?.logsCounterResetAt) || null,
    }),
  };
}

function startOfToday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function startOfWeek(input: Date | string) {
  const date = typeof input === "string" ? new Date(input) : new Date(input);
  date.setHours(0, 0, 0, 0);
  const dayOfWeek = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - dayOfWeek);
  return date;
}

function startOfCurrentWeek() {
  return startOfWeek(new Date());
}

function getCurrentWeekStartIso() {
  return startOfCurrentWeek().toISOString();
}

function getDayDifference(from: Date, to: Date) {
  const fromDate = new Date(from);
  const toDate = new Date(to);
  fromDate.setHours(0, 0, 0, 0);
  toDate.setHours(0, 0, 0, 0);
  return Math.round((toDate.getTime() - fromDate.getTime()) / 86400000);
}

function normalizeStreakState(streak: StudyStreak) {
  const lastStudyDate = parseStoredDate(streak.lastStudyDate);
  if (!lastStudyDate) {
    return {
      currentStreak: 0,
      lastStudyDate: null,
    };
  }

  const daysSinceLastStudy = getDayDifference(lastStudyDate, startOfToday());
  return {
    currentStreak: daysSinceLastStudy <= 1 ? Math.max(0, streak.currentStreak) : 0,
    lastStudyDate: lastStudyDate.toISOString(),
  };
}

function updateStreakForActivity(streak: StudyStreak, activityDate: string) {
  const activityDay = parseStoredDate(activityDate);
  if (!activityDay) {
    return normalizeStreakState(streak);
  }

  const currentStreak = normalizeStreakState(streak);
  const lastStudyDate = parseStoredDate(currentStreak.lastStudyDate);
  if (!lastStudyDate) {
    return {
      currentStreak: 1,
      lastStudyDate: activityDay.toISOString(),
    };
  }

  const daysBetween = getDayDifference(lastStudyDate, activityDay);
  if (daysBetween <= 0) {
    return {
      currentStreak: currentStreak.currentStreak,
      lastStudyDate: lastStudyDate.toISOString(),
    };
  }

  return {
    currentStreak: daysBetween === 1 ? currentStreak.currentStreak + 1 : 1,
    lastStudyDate: activityDay.toISOString(),
  };
}

function getStreakMilestoneLabel(currentStreak: number) {
  if (currentStreak >= 12) {
    return "🥇 أسطورة الباك";
  }

  if (currentStreak >= 7) {
    return "🥈 أسبوع كامل";
  }

  if (currentStreak >= 3) {
    return "🥉 بداية جيدة";
  }

  return null;
}

function normalizeStudySettings(settings: StudySettings): StudySettings {
  const currentWeekStart = startOfCurrentWeek();
  const currentWeekStartIso = currentWeekStart.toISOString();
  const manualResetAt = parseStoredDate(settings.logsCounterResetAt);

  return {
    weeklyLogTarget: Math.max(1, settings.weeklyLogTarget || WEEKLY_LOG_TARGET),
    currentWeekStartDate: currentWeekStartIso,
    logsCounterResetAt:
      manualResetAt && manualResetAt.getTime() >= currentWeekStart.getTime()
        ? manualResetAt.toISOString()
        : null,
  };
}

function normalizeStoreForCurrentWeek(store: StudyStore): StudyStore {
  return {
    ...store,
    settings: normalizeStudySettings(store.settings),
    streak: normalizeStreakState(store.streak),
  };
}

function getWeeklyLogCounterStart(settings: StudySettings) {
  const weekStart =
    parseStoredDate(settings.currentWeekStartDate) ??
    parseStoredDate(getCurrentWeekStartIso()) ??
    startOfCurrentWeek();
  const manualResetAt = parseStoredDate(settings.logsCounterResetAt);

  if (!manualResetAt || manualResetAt.getTime() <= weekStart.getTime()) {
    return weekStart;
  }

  return manualResetAt;
}

function getTodayLogCounterStart(settings: StudySettings) {
  const todayStart = startOfToday();
  const manualResetAt = parseStoredDate(settings.logsCounterResetAt);

  if (!manualResetAt || manualResetAt.getTime() <= todayStart.getTime()) {
    return todayStart;
  }

  return manualResetAt;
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

function getHeatmapIntensity(lessonsCount: number): 0 | 1 | 2 | 3 {
  if (lessonsCount >= 5) {
    return 3;
  }

  if (lessonsCount >= 3) {
    return 2;
  }

  if (lessonsCount >= 1) {
    return 1;
  }

  return 0;
}

function buildStudyHeatmap(logs: LocalStudyLog[]) {
  const today = startOfToday();
  const lessonCountsByDate = logs.reduce((map, log) => {
    if (!log.lessonId && log.progressUpdate <= 0) {
      return map;
    }

    const dateKey = toDateKey(log.createdAt);
    map.set(dateKey, (map.get(dateKey) ?? 0) + 1);
    return map;
  }, new Map<string, number>());

  const heatmapDays = Array.from({ length: 30 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (29 - index));
    const dateKey = toDateKey(date);
    const lessonsCount = lessonCountsByDate.get(dateKey) ?? 0;
    return {
      date: dateKey,
      lessonsCount,
      intensity: getHeatmapIntensity(lessonsCount),
    };
  });

  const topStudyDay = heatmapDays.reduce(
    (best, day) => (day.lessonsCount > best.lessonsCount ? day : best),
    { date: null as string | null, lessonsCount: 0, intensity: 0 as 0 | 1 | 2 | 3 },
  );

  return {
    heatmapDays,
    topStudyDay: {
      date: topStudyDay.date,
      lessonsCount: topStudyDay.lessonsCount,
    },
  };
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
    return { chapters: [] as { name: string; lessons: string[] }[], notes: "" };
  }

  const lines = value.split(/\r?\n/);
  const chapters: { name: string; lessons: string[] }[] = [];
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

function createChapters(chapters: ChapterInput[], existingChapters: LocalChapter[] = []): LocalChapter[] {
  const exactLessonMap = new Map<string, LocalLesson>();
  const fallbackLessonMap = new Map<string, LocalLesson>();
  const chapterMap = new Map(existingChapters.map((chapter) => [normalizeText(chapter.name), chapter]));
  const chapterIdMap = new Map(existingChapters.map((chapter) => [chapter.id, chapter]));
  const lessonIdMap = new Map(
    existingChapters.flatMap((chapter) => chapter.lessons.map((lesson) => [lesson.id, lesson] as const)),
  );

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
      const existingChapter =
        (chapter.id ? chapterIdMap.get(chapter.id) : undefined) ??
        chapterMap.get(normalizeText(chapterName));

      return {
        id: existingChapter?.id ?? chapter.id?.trim() ?? createId("chapter"),
        name: chapterName,
        lessons: chapter.lessons
          .map((lesson) =>
            typeof lesson === "string" ? { id: undefined, name: lesson } : lesson,
          )
          .map((lesson) => ({
            id: lesson.id?.trim(),
            name: lesson.name.trim(),
          }))
          .filter((lesson) => lesson.name)
          .filter(Boolean)
          .map((lesson) => {
            const lessonName = lesson.name;
            const idMatch = lesson.id ? lessonIdMap.get(lesson.id) : undefined;
            const exactMatch = exactLessonMap.get(normalizeText(`${chapterName}::${lessonName}`));
            const fallbackMatch = fallbackLessonMap.get(normalizeText(lessonName));
            const existingLesson = idMatch ?? exactMatch ?? fallbackMatch;

            return existingLesson
              ? {
                  ...existingLesson,
                  name: lessonName,
                }
              : {
                  id: lesson.id ?? createId("lesson"),
                  name: lessonName,
                  completionPercentage: 0,
                  isCompleted: false,
                  completedAt: null,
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

function getProgressPointsInWindow(
  snapshots: LocalDailyProgressSnapshot[],
  startDate: Date,
  endDate: Date,
) {
  const startTime = startDate.getTime();
  const endTime = endDate.getTime();

  return snapshots.reduce((sum, snapshot) => {
    const snapshotDate = parseStoredDate(snapshot.date);
    if (!snapshotDate) {
      return sum;
    }

    const snapshotTime = snapshotDate.getTime();
    return snapshotTime >= startTime && snapshotTime <= endTime
      ? sum + snapshot.progressPoints
      : sum;
  }, 0);
}

function getProgressPace(snapshots: LocalDailyProgressSnapshot[]) {
  const today = startOfToday();
  const last7DaysStart = new Date(today);
  last7DaysStart.setDate(last7DaysStart.getDate() - 6);
  const last14DaysStart = new Date(today);
  last14DaysStart.setDate(last14DaysStart.getDate() - 13);

  const last7DaysProgressPoints = getProgressPointsInWindow(snapshots, last7DaysStart, today);
  const last14DaysProgressPoints = getProgressPointsInWindow(snapshots, last14DaysStart, today);
  const weeklyProgressFromLast7Days = last7DaysProgressPoints / 100;
  const weeklyProgressFromLast14DaysAverage = last14DaysProgressPoints > 0
    ? (last14DaysProgressPoints / 100) / 2
    : 0;
  const effectiveLessonsPerWeek =
    weeklyProgressFromLast7Days > 0
      ? weeklyProgressFromLast7Days
      : weeklyProgressFromLast14DaysAverage;

  return {
    last7DaysProgressPoints,
    last14DaysProgressPoints,
    effectiveLessonsPerWeek,
    hasRecentProgress:
      weeklyProgressFromLast7Days > 0 || weeklyProgressFromLast14DaysAverage > 0,
  };
}

function buildPrediction(subjectsOverview: SubjectOverview[], snapshots: LocalDailyProgressSnapshot[]) {
  const remainingLessons = subjectsOverview.reduce((sum, subject) => sum + subject.remainingLessons, 0);
  const progressPace = getProgressPace(snapshots);
  const lessonsPerWeek = progressPace.effectiveLessonsPerWeek;
  const examDate =
    subjectsOverview
      .map((subject) => parseStoredDate(subject.examDate))
      .filter((value): value is Date => value != null)
      .sort((left, right) => left.getTime() - right.getTime())[0] ?? null;

  if (remainingLessons <= 0) {
    return {
      predictedCompletionDate: new Date().toISOString(),
      recommendedLessonsPerWeek: Math.max(Math.ceil(lessonsPerWeek), 1),
      onTrack: true,
      examDate: safeDateIso(examDate),
      status: "on_track" as const,
      statusLabel: "You're on track!",
      summary: "You have already completed all planned lessons.",
    };
  }

  if (!progressPace.hasRecentProgress) {
    return {
      predictedCompletionDate: null,
      recommendedLessonsPerWeek: examDate
        ? Math.max(1, Math.ceil((remainingLessons / Math.max(1, Math.ceil((examDate.getTime() - Date.now()) / 86400000))) * 7))
        : 4,
      onTrack: false,
      examDate: safeDateIso(examDate),
      status: "not_enough_data" as const,
      statusLabel: "Not enough data yet",
      summary: examDate
        ? "Not enough data yet. Add lesson progress in the last 7 to 14 days so StudyFlow can project a realistic finish date before your exam."
        : "Not enough data yet. Add lesson progress in the last 7 to 14 days so StudyFlow can learn your pace and unlock a finish prediction.",
    };
  }

  const weeksNeeded = remainingLessons / lessonsPerWeek;
  const predictedCompletionDate = new Date();
  predictedCompletionDate.setDate(predictedCompletionDate.getDate() + Math.ceil(weeksNeeded * 7));

  const recommendedLessonsPerWeek =
    examDate && examDate.getTime() > Date.now()
      ? Math.max(1, Math.ceil((remainingLessons / ((examDate.getTime() - Date.now()) / 86400000)) * 7))
      : Math.max(lessonsPerWeek, 4);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  predictedCompletionDate.setHours(0, 0, 0, 0);
  const predictedTimestamp = predictedCompletionDate.getTime();
  const examTimestamp = examDate?.getTime() ?? null;
  const daysUntilFinish = (predictedTimestamp - today.getTime()) / 86400000;
  const daysUntilExam = examTimestamp != null ? (examTimestamp - today.getTime()) / 86400000 : null;
  const buffer = daysUntilExam != null ? daysUntilExam - daysUntilFinish : null;
  const onTrack = buffer == null ? true : buffer >= 0;

  let status: "on_track" | "at_risk" | "behind" = "on_track";
  let statusLabel = "You're on track!";

  if (buffer != null) {
    if (buffer >= 14) {
      status = "on_track";
      statusLabel = "You're on track!";
    } else if (buffer >= 0) {
      status = "at_risk";
      statusLabel = "Getting close, keep pushing";
    } else {
      status = "behind";
      statusLabel = "You need a faster pace";
    }
  }

  return {
    predictedCompletionDate: predictedCompletionDate.toISOString(),
    recommendedLessonsPerWeek,
    onTrack,
    examDate: safeDateIso(examDate),
    status,
    statusLabel,
    summary:
      status === "behind"
        ? `At your current pace, you may finish after the exam. Try to reach about ${recommendedLessonsPerWeek} lessons per week.`
        : status === "at_risk"
          ? `At your current pace, you should finish close to the exam. Try to reach about ${recommendedLessonsPerWeek} lessons per week for a safer margin.`
          : "At your current pace, you should finish before the exam.",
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
  const weeklyLogsCompleted = store.logs.filter(
    (log) => new Date(log.createdAt) >= getWeeklyLogCounterStart(store.settings),
  ).length;
  const todayLogsCompleted = store.logs.filter(
    (log) => new Date(log.createdAt) >= getTodayLogCounterStart(store.settings),
  ).length;
  const lastStudyDate = store.streak.lastStudyDate ?? store.logs[0]?.createdAt ?? null;
  const { heatmapDays, topStudyDay } = buildStudyHeatmap(store.logs);

  return {
    overallProgress,
    totalLessonsCompleted: subjectsOverview.reduce((sum, subject) => sum + subject.completedLessons, 0),
    totalLessonsRemaining: subjectsOverview.reduce((sum, subject) => sum + subject.remainingLessons, 0),
    weeklyLogsCompleted,
    weeklyLogTarget: store.settings.weeklyLogTarget,
    weeklyLogsRemaining: Math.max(store.settings.weeklyLogTarget - weeklyLogsCompleted, 0),
    todayLogsCompleted,
    currentStreak: store.streak.currentStreak,
    streakMilestoneLabel: getStreakMilestoneLabel(store.streak.currentStreak),
    lastStudyDate,
    subjectCount: subjectsOverview.length,
    studyHeatmap: heatmapDays,
    topStudyDay,
    projection: buildPrediction(subjectsOverview, store.dailyProgressSnapshots),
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

  const currentWeekStart = startOfCurrentWeek();
  const todayStart = startOfToday();
  const logsBySubject = store.logs.reduce(
    (map, log) => {
      const currentLogs = map.get(log.subjectId) ?? [];
      currentLogs.push(log);
      map.set(log.subjectId, currentLogs);
      return map;
    },
    new Map<string, LocalStudyLog[]>(),
  );
  const subjectMap = new Map(store.subjects.map((subject) => [subject.id, subject]));
  const rankedSubjects = subjectsOverview
    .map((subject) => {
      const subjectLogs = logsBySubject.get(subject.id) ?? [];
      const recentLogCount = subjectLogs.filter((log) => new Date(log.createdAt) >= currentWeekStart).length;
      const todayLogCount = subjectLogs.filter((log) => new Date(log.createdAt) >= todayStart).length;
      const daysSinceLastStudy = subject.lastStudiedAt
        ? Math.max(0, Math.round((Date.now() - new Date(subject.lastStudiedAt).getTime()) / 86400000))
        : 7;
      const priorityScore =
        Math.max(1, subject.coefficient) * 3 +
        subject.remainingLessons * 2 +
        Math.max(0, 3 - recentLogCount) * 3 +
        Math.ceil((100 - subject.averageLessonProgress) / 20) +
        Math.min(daysSinceLastStudy, 5);
      const nextLessonName =
        subjectMap
          .get(subject.id)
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
  const weeklyLogsCompleted = analytics.weeklyLogsCompleted;
  const weeklyLogsRemaining = analytics.weeklyLogsRemaining;
  const suggestedDailyLogs = getSuggestedDailyLogTarget(weeklyLogsRemaining);
  const todayLogsCompleted = analytics.todayLogsCompleted;

  const tips = [
    `Start with ${focusSubject.name} because it carries coefficient ${focusSubject.coefficient}.`,
    weeklyLogsRemaining > 0
      ? `Try to save ${suggestedDailyLogs} study log${suggestedDailyLogs === 1 ? "" : "s"} today to stay on target.`
      : "You already reached this week's target. Use extra time for review.",
    rankedSubjects.length > 1
      ? `Then give ${rankedSubjects[1].name} a shorter catch-up session so it does not fall behind.`
      : "Keep one short review block each day to protect your rhythm.",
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
      analytics.projection?.status === "behind" || analytics.projection?.status === "at_risk"
        ? "You are close, so a steadier pace now will protect the exam deadline."
        : "Your balance is working. Keep the same steady rhythm.",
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
    weeklyPlan: null,
    examProjection: analytics.projection,
    tips,
  };
}

function buildMotivationalWeeklyReport(store: StudyStore) {
  const weekStart = startOfCurrentWeek();
  const weekEnd = new Date();
  const weeklyLogs = store.logs.filter((log) => new Date(log.createdAt) >= weekStart);
  const studyDays = new Set(
    weeklyLogs.map((log) => new Date(log.createdAt).toDateString()),
  ).size;
  const progressGained = getProgressPointsInWindow(store.dailyProgressSnapshots, weekStart, weekEnd);
  const lessonsCompleted = Number((progressGained / 100).toFixed(1));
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
      let loadedStore = normalizeStoreForCurrentWeek(defaultStore);

      try {
        loadedStore = await loadJsonStorage<StudyStore>(STORAGE_KEY, {
          fallback: normalizeStoreForCurrentWeek(defaultStore),
          sanitize: (value) => normalizeStoreForCurrentWeek(sanitizeStore(value)),
        });
      } catch {
        loadedStore = normalizeStoreForCurrentWeek(defaultStore);
      }

      if (isMounted) {
        setStore(loadedStore);
        setIsReady(true);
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

    void saveJsonStorage(STORAGE_KEY, store);
  }, [isReady, store]);

  const updateStore = useCallback(async (updater: (currentStore: StudyStore) => StudyStore) => {
    setStore((currentStore) => normalizeStoreForCurrentWeek(updater(currentStore)));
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
    async (subjectId: string, chapters: ChapterInput[]) => {
      await updateStore((currentStore) => ({
        ...currentStore,
        subjects: currentStore.subjects.map((subject) =>
          subject.id === subjectId
            ? (() => {
                const nextChapters = createChapters(chapters, subject.chapters);
                const chapterNameById = new Map(nextChapters.map((chapter) => [chapter.id, chapter.name]));
                const validChapterNames = new Set(
                  nextChapters.map((chapter) => normalizeText(chapter.name)),
                );

                return {
                  ...subject,
                  chapters: nextChapters,
                  resources: subject.resources.map((resource) => {
                    const matchingChapterName = resource.chapterId
                      ? chapterNameById.get(resource.chapterId)
                      : null;

                    if (matchingChapterName) {
                      return {
                        ...resource,
                        chapterName: matchingChapterName,
                      };
                    }

                    if (
                      resource.chapterName === GENERAL_RESOURCE_FOLDER ||
                      validChapterNames.has(normalizeText(resource.chapterName))
                    ) {
                      return resource;
                    }

                    return {
                      ...resource,
                      chapterId: null,
                      chapterName: GENERAL_RESOURCE_FOLDER,
                    };
                  }),
                  updatedAt: new Date().toISOString(),
                };
              })()
            : subject,
        ),
      }));
    },
    [updateStore],
  );

  const toggleLessonCompletion = useCallback(
    async (subjectId: string, lessonId: string) => {
      await updateStore((currentStore) => {
        const updatedAt = new Date().toISOString();
        let progressPointsAdded = 0;

        return {
          ...currentStore,
          subjects: currentStore.subjects.map((subject) =>
            subject.id === subjectId
              ? {
                  ...subject,
                  chapters: subject.chapters.map((chapter) => ({
                    ...chapter,
                    lessons: chapter.lessons.map((lesson) =>
                      lesson.id === lessonId
                        ? (() => {
                            progressPointsAdded = lesson.isCompleted
                              ? 0
                              : Math.max(100 - lesson.completionPercentage, 0);

                            return {
                              ...lesson,
                              completionPercentage: lesson.isCompleted ? 0 : 100,
                              isCompleted: !lesson.isCompleted,
                              completedAt: lesson.isCompleted ? null : updatedAt,
                              updatedAt,
                            };
                          })()
                        : lesson,
                    ),
                  })),
                  updatedAt,
                }
              : subject,
          ),
          dailyProgressSnapshots: mergeDailyProgressSnapshots(
            currentStore.dailyProgressSnapshots,
            updatedAt,
            progressPointsAdded,
          ),
          streak:
            progressPointsAdded > 0
              ? updateStreakForActivity(currentStore.streak, updatedAt)
              : currentStore.streak,
        };
      });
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
                  completedAt: null,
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
    async (subjectId: string, resource: ResourceInput) => {
      await updateStore((currentStore) => ({
        ...currentStore,
        subjects: currentStore.subjects.map((subject) =>
          subject.id === subjectId
            ? (() => {
                const matchingChapter = subject.chapters.find((chapter) =>
                  resource.chapterId
                    ? chapter.id === resource.chapterId
                    : normalizeText(chapter.name) === normalizeText(resource.chapterName ?? ""),
                );
                const images = Array.from(
                  new Set(
                    getResourceImageUris({
                      fileType: resource.fileType,
                      fileUrl: resource.fileUrl.trim(),
                      images: resource.images ?? [],
                    }),
                  ),
                );

                return {
                  ...subject,
                  resources: [
                    {
                      id: createId("resource"),
                      title: resource.title.trim(),
                      fileUrl: resource.fileUrl.trim(),
                      fileType: resource.fileType,
                      chapterId: matchingChapter?.id ?? null,
                      chapterName: matchingChapter?.name ?? getNormalizedChapterName(resource.chapterName),
                      images,
                      fileSize:
                        typeof resource.fileSize === "number" && Number.isFinite(resource.fileSize) && resource.fileSize >= 0
                          ? resource.fileSize
                          : null,
                      mimeType: resource.mimeType?.trim() || null,
                      notes: resource.notes ?? "",
                      createdAt: new Date().toISOString(),
                    },
                    ...subject.resources,
                  ],
                  updatedAt: new Date().toISOString(),
                };
              })()
            : subject,
        ),
      }));
    },
    [updateStore],
  );

  const updateResourceChapter = useCallback(
    async (
      subjectId: string,
      resourceId: string,
      chapter: { id?: string | null; name: string },
    ) => {
      await updateStore((currentStore) => ({
        ...currentStore,
        subjects: currentStore.subjects.map((subject) =>
          subject.id === subjectId
            ? {
                ...subject,
                resources: subject.resources.map((resource) =>
                  resource.id === resourceId
                    ? {
                        ...resource,
                        chapterId: chapter.id ?? null,
                        chapterName: getNormalizedChapterName(chapter.name),
                      }
                    : resource,
                ),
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
                      ? (() => {
                          const completionPercentage = clamp(
                            lesson.completionPercentage + studyLog.progressUpdate,
                            0,
                            100,
                          );
                          const isCompleted = completionPercentage >= 100;

                          return {
                            ...lesson,
                            completionPercentage,
                            isCompleted,
                            completedAt: isCompleted ? lesson.completedAt ?? createdAt : null,
                            updatedAt: createdAt,
                          };
                        })()
                      : lesson,
                  ),
                })),
                updatedAt: createdAt,
              }
            : subject,
        ),
        logs: [studyLog, ...currentStore.logs],
        dailyProgressSnapshots: mergeDailyProgressSnapshots(
          currentStore.dailyProgressSnapshots,
          createdAt,
          studyLog.progressUpdate,
        ),
        streak: updateStreakForActivity(currentStore.streak, createdAt),
      }));

      return studyLog;
    },
    [updateStore],
  );

  const resetStudyLogs = useCallback(async () => {
    await updateStore((currentStore) => ({
      ...currentStore,
      settings: {
        ...currentStore.settings,
        logsCounterResetAt: new Date().toISOString(),
      },
    }));
  }, [updateStore]);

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
        updateResourceChapter,
        deleteResource,
        previewStudyLog,
        saveStudyLog,
        resetStudyLogs,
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

