import { z } from "zod";
import { COOKIE_NAME } from "../shared/const.js";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import {
  analyzeCurriculum,
  analyzeStudyLog,
  generateStudyRecommendations,
  generateWeeklyReport,
  generateWeeklyStudyPlan,
  predictCompletionDate,
} from "./aiService";
import * as db from "./db";

const WEEKLY_STUDY_LOG_TARGET = 21;

const normalizeName = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

const subjectBaseSchema = z.object({
  name: z.string().min(1).max(255),
  curriculum: z.string().min(1),
  educationSystem: z.string().max(100).nullable().optional(),
  gradeLevel: z.string().max(100).nullable().optional(),
  curriculumSource: z.enum(["template", "custom", "edited-template"]).optional(),
  coefficient: z.number().int().min(1).max(20).optional(),
  templateId: z.number().nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  examDate: z.date().nullable().optional(),
});

const subjectUpdateSchema = z.object({
  id: z.number(),
  name: z.string().min(1).max(255).optional(),
  educationSystem: z.string().max(100).nullable().optional(),
  gradeLevel: z.string().max(100).nullable().optional(),
  curriculumSource: z.enum(["template", "custom", "edited-template"]).optional(),
  coefficient: z.number().int().min(1).max(20).optional(),
  templateId: z.number().nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  examDate: z.date().nullable().optional(),
});

const resourceCreateSchema = z.object({
  subjectId: z.number(),
  title: z.string().min(1).max(255),
  fileName: z.string().min(1).max(255).optional(),
  fileUrl: z.string().min(1),
  fileType: z.enum(["pdf", "image", "document", "link", "other"]),
  mimeType: z.string().max(120).nullable().optional(),
  fileSize: z.number().int().min(0).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

function getSubjectCoefficient(subject: { coefficient?: number | string | null }) {
  const coefficient = Number(subject.coefficient);
  return Number.isFinite(coefficient) && coefficient > 0 ? coefficient : 1;
}

function getLessonWeight(lesson: { weight?: number | string | null }) {
  const weight = Number(lesson.weight);
  return Number.isFinite(weight) && weight > 0 ? weight : 1;
}

function calculateAverageLessonProgress(
  lessons: Array<{ completionPercentage?: number | string | null; weight?: number | string | null }>,
) {
  if (lessons.length === 0) {
    return 0;
  }

  const totalWeight = lessons.reduce((sum, lesson) => sum + getLessonWeight(lesson), 0);
  if (totalWeight <= 0) {
    return 0;
  }

  return (
    lessons.reduce(
      (sum, lesson) =>
        sum + (Number(lesson.completionPercentage) || 0) * getLessonWeight(lesson),
      0,
    ) / totalWeight
  );
}

function calculateWeightedSubjectProgress(
  subjects: Array<{ averageLessonProgress?: number | string | null; coefficient?: number | string | null }>,
) {
  if (subjects.length === 0) {
    return 0;
  }

  const totalCoefficient = subjects.reduce(
    (sum, subject) => sum + getSubjectCoefficient(subject),
    0,
  );

  if (totalCoefficient <= 0) {
    return 0;
  }

  return (
    subjects.reduce(
      (sum, subject) =>
        sum +
        (Number(subject.averageLessonProgress) || 0) * getSubjectCoefficient(subject),
      0,
    ) / totalCoefficient
  );
}

function extractChapterName(description?: string | null) {
  if (!description) {
    return "General";
  }

  const chapterMatch = description.match(/^Chapter:\s*(.+)$/im);
  return chapterMatch?.[1]?.trim() || "General";
}

function calculateDaysSince(date: Date | null | undefined) {
  if (!date) {
    return 999;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(date);
  target.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((today.getTime() - target.getTime()) / 86400000));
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

function calculateCurrentStreak(logDates: Date[]) {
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
  let currentDay = new Date();
  currentDay.setHours(0, 0, 0, 0);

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

async function getOwnedSubject(userId: number, subjectId: number) {
  const subject = await db.getSubjectById(subjectId);
  if (!subject || subject.userId !== userId) {
    throw new Error("Subject not found");
  }
  return subject;
}

async function getAiRuntimeConfig(userId: number) {
  const settings = await db.getUserAiSettings(userId);
  return settings
    ? {
        provider: settings.provider,
        apiKey: settings.apiKey,
        modelName: settings.modelName,
        customEndpoint: settings.customEndpoint,
      }
    : undefined;
}

async function buildSubjectOverview(userId: number) {
  const subjects = await db.getUserSubjects(userId);

  return Promise.all(
    subjects.map(async (subject) => {
      const [lessons, resources, studyLogs] = await Promise.all([
        db.getSubjectLessons(subject.id),
        db.getSubjectResources(subject.id),
        db.getUserStudyLogs(userId, 200),
      ]);

      const subjectLogs = studyLogs.filter((log) => log.subjectId === subject.id);
      const completedLessons = lessons.filter((lesson) => lesson.isCompleted).length;
      const averageLessonProgress =
        lessons.length > 0
          ? calculateAverageLessonProgress(lessons)
          : Number(subject.completionPercentage) || 0;
      const chapterCount = new Set(
        lessons
          .map((lesson) => extractChapterName(lesson.description))
          .filter(Boolean),
      ).size;

      return {
        ...subject,
        coefficient: getSubjectCoefficient(subject),
        totalLessons: lessons.length,
        completedLessons,
        remainingLessons: Math.max(lessons.length - completedLessons, 0),
        averageLessonProgress,
        chapterCount,
        resourceCount: resources.length,
        lastStudiedAt: subjectLogs[0]?.createdAt ?? null,
        studyLogCount: subjectLogs.length,
      };
    }),
  );
}

async function recalculateSubjectProgress(subjectId: number) {
  const lessons = await db.getSubjectLessons(subjectId);
  const averageLessonProgress = calculateAverageLessonProgress(lessons);
  await db.updateSubject(subjectId, {
    completionPercentage: averageLessonProgress,
  });
  return averageLessonProgress;
}

async function buildSubjectDetail(userId: number, subjectId: number) {
  const subject = await getOwnedSubject(userId, subjectId);
  const [lessons, resources, studyLogs, template] = await Promise.all([
    db.getSubjectLessons(subjectId),
    db.getSubjectResources(subjectId),
    db.getUserStudyLogs(userId, 200),
    subject.templateId ? db.getCurriculumTemplateById(subject.templateId) : Promise.resolve(undefined),
  ]);

  const chaptersMap = new Map<string, typeof lessons>();
  lessons.forEach((lesson) => {
    const chapterName = extractChapterName(lesson.description);
    const chapterLessons = chaptersMap.get(chapterName) ?? [];
    chapterLessons.push(lesson);
    chaptersMap.set(chapterName, chapterLessons);
  });

  const averageLessonProgress =
    lessons.length > 0
      ? calculateAverageLessonProgress(lessons)
      : Number(subject.completionPercentage) || 0;
  const completedLessons = lessons.filter((lesson) => lesson.isCompleted).length;
  const subjectHistory = studyLogs
    .filter((log) => log.subjectId === subjectId)
    .map((log) => ({
      ...log,
      lessonName:
        lessons.find((lesson) => lesson.id === log.lessonId)?.name ?? log.detectedLesson ?? null,
    }));

  return {
    ...subject,
    coefficient: getSubjectCoefficient(subject),
    lessons,
    chapters: Array.from(chaptersMap.entries()).map(([name, chapterLessons]) => ({
      name,
      lessons: chapterLessons,
    })),
    resources,
    studyHistory: subjectHistory,
    template: template ?? null,
    completedLessons,
    totalLessons: lessons.length,
    remainingLessons: Math.max(lessons.length - completedLessons, 0),
    averageLessonProgress,
  };
}

async function buildExamProjection(userId: number) {
  const subjectOverview = await buildSubjectOverview(userId);
  const analytics = await db.getUserAnalytics(userId);
  const remainingLessons = subjectOverview.reduce((sum, subject) => sum + subject.remainingLessons, 0);
  const examDate = subjectOverview
    .filter((subject) => subject.examDate)
    .sort(
      (left, right) =>
        new Date(left.examDate as Date).getTime() - new Date(right.examDate as Date).getTime(),
    )[0]?.examDate;

  return predictCompletionDate(
    remainingLessons,
    Number(analytics?.lessonsPerWeek || 0),
    examDate ? new Date(examDate) : null,
    await getAiRuntimeConfig(userId),
  );
}

async function refreshAnalyticsForUser(userId: number) {
  const subjectOverview = await buildSubjectOverview(userId);
  const logs = await db.getUserStudyLogs(userId, 200);
  const rollingWeekStart = startOfRollingWeek();
  const recentLogs = logs.filter((log) => new Date(log.createdAt) >= rollingWeekStart);

  const totalLessonsCompleted = subjectOverview.reduce(
    (sum, subject) => sum + subject.completedLessons,
    0,
  );
  const totalLessonsRemaining = subjectOverview.reduce(
    (sum, subject) => sum + subject.remainingLessons,
    0,
  );
  const overallProgress = calculateWeightedSubjectProgress(subjectOverview);
  const currentStreak = calculateCurrentStreak(logs.map((log) => new Date(log.createdAt)));
  const lastStudyDate = logs.length > 0 ? new Date(logs[0].createdAt) : null;

  let estimatedCompletionDate: Date | null = null;
  if (totalLessonsRemaining === 0 && subjectOverview.length > 0) {
    estimatedCompletionDate = new Date();
  } else if (recentLogs.length > 0 && totalLessonsRemaining > 0) {
    estimatedCompletionDate = new Date();
    estimatedCompletionDate.setDate(
      estimatedCompletionDate.getDate() + Math.ceil((totalLessonsRemaining / recentLogs.length) * 7),
    );
  }

  return db.createOrUpdateAnalytics({
    userId,
    totalLessonsCompleted,
    totalLessonsRemaining,
    overallProgress,
    lessonsPerWeek: recentLogs.length,
    estimatedCompletionDate,
    currentStreak,
    lastStudyDate,
  });
}

async function createOrRefreshLessonsForSubject(
  subjectId: number,
  subjectName: string,
  curriculum: string,
  userId: number,
) {
  const aiConfig = await getAiRuntimeConfig(userId);
  const extractedLessons = await analyzeCurriculum(subjectName, curriculum, aiConfig);

  await db.clearSubjectLessons(subjectId);
  await db.createLessons(
    extractedLessons.map((lesson) => ({
      subjectId,
      name: lesson.name,
      description: lesson.description,
      complexity: lesson.complexity,
      weight: lesson.weight,
      isCompleted: false,
      completionPercentage: 0,
    })),
  );

  await db.updateSubject(subjectId, { completionPercentage: 0 });
}

async function resolveStudyLogPreview(
  userId: number,
  input: { entry: string; subjectId?: number; lessonId?: number | null },
) {
  const subjects = await db.getUserSubjects(userId);
  if (subjects.length === 0) {
    throw new Error("Add at least one subject first.");
  }

  const selectedSubject =
    input.subjectId !== undefined
      ? subjects.find((subject) => subject.id === input.subjectId) ?? null
      : null;

  if (input.subjectId !== undefined && !selectedSubject) {
    throw new Error("Selected subject not found");
  }

  const allLessons = (await Promise.all(subjects.map((subject) => db.getSubjectLessons(subject.id)))).flat();
  const selectedLesson =
    input.lessonId !== undefined && input.lessonId !== null
      ? allLessons.find((lesson) => lesson.id === input.lessonId) ?? null
      : null;

  if (input.lessonId !== undefined && input.lessonId !== null && !selectedLesson) {
    throw new Error("Selected lesson not found");
  }

  const candidateLessons = selectedSubject
    ? allLessons.filter((lesson) => lesson.subjectId === selectedSubject.id)
    : allLessons;
  const aiConfig = await getAiRuntimeConfig(userId);
  const analysis = await analyzeStudyLog(
    input.entry,
    selectedSubject ? [selectedSubject] : subjects,
    candidateLessons,
    {
      subjectHint: selectedSubject
        ? { id: selectedSubject.id, name: selectedSubject.name }
        : null,
      lessonHint: selectedLesson
        ? {
            id: selectedLesson.id,
            name: selectedLesson.name,
            subjectId: selectedLesson.subjectId,
          }
        : null,
    },
    aiConfig,
  );

  const resolvedSubject =
    selectedSubject ??
    subjects.find((subject) => subject.id === analysis.detectedSubjectId) ??
    subjects[0] ??
    null;

  const candidateSubjectLessons = resolvedSubject
    ? allLessons.filter((lesson) => lesson.subjectId === resolvedSubject.id)
    : allLessons;
  const resolvedLesson =
    selectedLesson ??
    candidateSubjectLessons.find((lesson) => lesson.id === analysis.detectedLessonId) ??
    candidateSubjectLessons.find(
      (lesson) =>
        analysis.detectedLessonName &&
        normalizeName(lesson.name) === normalizeName(analysis.detectedLessonName),
    ) ??
    [...candidateSubjectLessons].sort((left, right) => {
      if (left.isCompleted !== right.isCompleted) {
        return Number(left.isCompleted) - Number(right.isCompleted);
      }

      return (Number(left.completionPercentage) || 0) - (Number(right.completionPercentage) || 0);
    })[0] ??
    null;

  const progressBefore = resolvedLesson ? Number(resolvedLesson.completionPercentage) || 0 : 0;
  const progressAfter = Math.min(100, progressBefore + (analysis.progressPercentage || 0));

  return {
    analysis,
    resolvedSubject,
    resolvedLesson,
    progressBefore,
    progressAfter,
  };
}

async function buildCoachRecommendations(userId: number) {
  const subjects = await db.getUserSubjects(userId);
  if (subjects.length === 0) {
    return {
      focusSubject: "No subject yet",
      focusReason: "Add at least one subject to unlock coaching.",
      balanceAdvice: "Your coach will balance subjects once lessons are loaded.",
      nextLesson: "Add subjects to get started",
      dailyGoal: "Start by adding your school subjects.",
      recommendedStudyTime: "30 minutes",
      motivation: "A strong study system starts with one clear subject plan.",
      weeklyLogTarget: WEEKLY_STUDY_LOG_TARGET,
      weeklyLogsCompleted: 0,
      weeklyLogsRemaining: WEEKLY_STUDY_LOG_TARGET,
      todayLogsCompleted: 0,
      suggestedDailyLogs: 3,
      subjectBreakdown: [],
      prioritySubjects: [],
      weeklyPlan: null,
      examProjection: null,
      tips: [],
    };
  }

  const [subjectOverview, logs, aiConfig] = await Promise.all([
    buildSubjectOverview(userId),
    db.getUserStudyLogs(userId, 200),
    getAiRuntimeConfig(userId),
  ]);

  const rollingWeekStart = startOfRollingWeek();
  const todayStart = startOfToday();
  const weeklyLogs = logs.filter((log) => new Date(log.createdAt) >= rollingWeekStart);
  const todayLogs = logs.filter((log) => new Date(log.createdAt) >= todayStart);
  const weeklyLogsCompleted = weeklyLogs.length;
  const weeklyLogsRemaining = Math.max(WEEKLY_STUDY_LOG_TARGET - weeklyLogsCompleted, 0);
  const suggestedDailyLogs = getSuggestedDailyLogTarget(weeklyLogsRemaining);

  const prioritySubjects = await Promise.all(
    subjectOverview.map(async (subject) => {
      const subjectLessons = await db.getSubjectLessons(subject.id);
      const subjectLogs = logs.filter((log) => log.subjectId === subject.id);
      const recentSubjectLogs = subjectLogs.filter(
        (log) => new Date(log.createdAt) >= rollingWeekStart,
      );
      const todaySubjectLogs = subjectLogs.filter(
        (log) => new Date(log.createdAt) >= todayStart,
      );
      const lastStudiedAt = subjectLogs[0]?.createdAt ?? null;
      const daysSinceLastStudy = calculateDaysSince(lastStudiedAt);
      const completedLessonNames = subjectLessons
        .filter((lesson) => lesson.isCompleted)
        .map((lesson) => lesson.name);
      const remainingLessonNames = subjectLessons
        .filter((lesson) => !lesson.isCompleted)
        .sort(
          (left, right) =>
            (Number(left.completionPercentage) || 0) -
            (Number(right.completionPercentage) || 0),
        )
        .map((lesson) => lesson.name);
      const lowStudyFrequency = Math.max(0, 4 - recentSubjectLogs.length);
      const lowCompletionPressure = Math.ceil((100 - (Number(subject.averageLessonProgress) || 0)) / 10);
      const priorityScore =
        getSubjectCoefficient(subject) * 2 +
        subject.remainingLessons +
        lowStudyFrequency * 2 +
        lowCompletionPressure +
        Math.min(daysSinceLastStudy, 7);

      return {
        ...subject,
        completedLessonNames,
        remainingLessonNames,
        recentLogCount: recentSubjectLogs.length,
        todayLogCount: todaySubjectLogs.length,
        daysSinceLastStudy,
        priorityScore,
      };
    }),
  );

  const rankedSubjects = [...prioritySubjects].sort(
    (left, right) => right.priorityScore - left.priorityScore,
  );
  const focusSubject = rankedSubjects[0];
  const focusStudyHistory = logs
    .filter((log) => log.subjectId === focusSubject.id)
    .slice(0, 12)
    .map((log) => log.entry);
  const focusPlan = await generateStudyRecommendations(
    focusSubject.name,
    focusSubject.completedLessonNames,
    focusSubject.remainingLessonNames,
    focusStudyHistory,
    aiConfig,
  );

  const weeklyPlan = await generateWeeklyStudyPlan(
    rankedSubjects.map((subject) => ({
      name: subject.name,
      coefficient: getSubjectCoefficient(subject),
      remainingLessons: subject.remainingLessonNames,
      progress: Number(subject.averageLessonProgress) || 0,
      recentStudyCount: subject.recentLogCount,
    })),
    logs.slice(0, 20).map((log) => log.entry),
    rankedSubjects
      .filter((subject) => subject.examDate)
      .sort(
        (left, right) =>
          new Date(left.examDate as Date).getTime() -
          new Date(right.examDate as Date).getTime(),
      )[0]?.examDate ?? null,
    aiConfig,
  );

  const examProjection = await buildExamProjection(userId);
  const focusReasonParts = [
    `coefficient ${getSubjectCoefficient(focusSubject)}`,
    `${focusSubject.remainingLessons} lesson${focusSubject.remainingLessons === 1 ? "" : "s"} left`,
    `${Math.round(Number(focusSubject.averageLessonProgress) || 0)}% complete`,
    focusSubject.recentLogCount > 0
      ? `${focusSubject.recentLogCount} weekly log${focusSubject.recentLogCount === 1 ? "" : "s"}`
      : "no logs this week",
  ];

  return {
    focusSubject: focusSubject.name,
    focusReason: `Focus on ${focusSubject.name} next because it has ${focusReasonParts.join(", ")}.`,
    balanceAdvice:
      rankedSubjects.length > 1
        ? `After ${focusSubject.name}, give a lighter review block to ${rankedSubjects[1].name} so your higher-priority subjects stay balanced.`
        : `Stay with ${focusSubject.name} and keep the momentum going.`,
    nextLesson: focusPlan.nextLesson,
    dailyGoal:
      weeklyLogsRemaining > 0
        ? `Aim for ${suggestedDailyLogs} log${suggestedDailyLogs === 1 ? "" : "s"} today. Start with ${focusSubject.name}.`
        : `You already hit this week's target. Use the time to deepen ${focusSubject.name}.`,
    recommendedStudyTime: focusPlan.recommendedStudyTime,
    motivation: focusPlan.motivation,
    weeklyLogTarget: WEEKLY_STUDY_LOG_TARGET,
    weeklyLogsCompleted,
    weeklyLogsRemaining,
    todayLogsCompleted: todayLogs.length,
    suggestedDailyLogs,
    subjectBreakdown: rankedSubjects.map((subject) => ({
      id: subject.id,
      name: subject.name,
      coefficient: getSubjectCoefficient(subject),
      progress: Number(subject.averageLessonProgress) || 0,
      completedLessons: subject.completedLessons,
      totalLessons: subject.totalLessons,
      remainingLessons: subject.remainingLessons,
      resourceCount: subject.resourceCount,
      recentLogCount: subject.recentLogCount,
      todayLogCount: subject.todayLogCount,
      priorityScore: subject.priorityScore,
      recommendedAction:
        subject.id === focusSubject.id
          ? `Prioritize ${focusPlan.nextLesson} next.`
          : subject.recentLogCount === 0
            ? "Schedule a catch-up session this week."
            : "Keep this subject warm with a shorter review block.",
    })),
    prioritySubjects: rankedSubjects.map((subject) => ({
      id: subject.id,
      name: subject.name,
      coefficient: getSubjectCoefficient(subject),
      priorityScore: subject.priorityScore,
      remainingLessons: subject.remainingLessonNames,
      progress: Number(subject.averageLessonProgress) || 0,
    })),
    weeklyPlan,
    examProjection,
    tips: focusPlan.tips,
  };
}

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  curriculumTemplates: router({
    catalog: protectedProcedure.query(async () => {
      const templates = await db.getCurriculumTemplates();
      const systemsMap = new Map<string, Set<string>>();

      templates.forEach((template) => {
        const grades = systemsMap.get(template.educationSystem) ?? new Set<string>();
        grades.add(template.gradeLevel);
        systemsMap.set(template.educationSystem, grades);
      });

      return {
        templates,
        systems: Array.from(systemsMap.entries())
          .map(([name, gradeLevels]) => ({
            name,
            gradeLevels: Array.from(gradeLevels).sort(),
            subjectCount: templates.filter((template) => template.educationSystem === name).length,
          }))
          .sort((left, right) => left.name.localeCompare(right.name)),
      };
    }),

    list: protectedProcedure
      .input(
        z
          .object({
            educationSystem: z.string().optional(),
            gradeLevel: z.string().optional(),
            subjectName: z.string().optional(),
          })
          .optional(),
      )
      .query(({ input }) => db.getCurriculumTemplates(input)),

    byId: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => db.getCurriculumTemplateById(input.id)),
  }),

  subjects: router({
    list: protectedProcedure.query(({ ctx }) => db.getUserSubjects(ctx.user.id)),

    overview: protectedProcedure.query(({ ctx }) => buildSubjectOverview(ctx.user.id)),

    detail: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(({ ctx, input }) => buildSubjectDetail(ctx.user.id, input.id)),

    create: protectedProcedure
      .input(subjectBaseSchema)
      .mutation(async ({ ctx, input }) => {
        const existingSubject = (await db.getUserSubjects(ctx.user.id)).find(
          (subject) => normalizeName(subject.name) === normalizeName(input.name),
        );
        const template = input.templateId ? await db.getCurriculumTemplateById(input.templateId) : undefined;
        const coefficient = input.coefficient ?? template?.coefficient ?? 1;
        const curriculumSource =
          input.curriculumSource ?? (input.templateId ? "template" : "custom");

        const subject = existingSubject
          ? await (async () => {
              await db.updateSubject(existingSubject.id, {
                name: input.name,
                educationSystem: input.educationSystem ?? template?.educationSystem ?? null,
                gradeLevel: input.gradeLevel ?? template?.gradeLevel ?? null,
                curriculumSource,
                coefficient,
                templateId: input.templateId ?? null,
                curriculum: input.curriculum,
                notes: input.notes ?? null,
                examDate: input.examDate ?? null,
                completionPercentage: 0,
              });
              return (await db.getSubjectById(existingSubject.id))!;
            })()
          : await db.createSubject({
              userId: ctx.user.id,
              name: input.name,
              educationSystem: input.educationSystem ?? template?.educationSystem ?? null,
              gradeLevel: input.gradeLevel ?? template?.gradeLevel ?? null,
              curriculumSource,
              coefficient,
              templateId: input.templateId ?? null,
              curriculum: input.curriculum,
              notes: input.notes ?? null,
              examDate: input.examDate ?? null,
              completionPercentage: 0,
            });

        await createOrRefreshLessonsForSubject(subject.id, input.name, input.curriculum, ctx.user.id);
        await refreshAnalyticsForUser(ctx.user.id);

        return buildSubjectDetail(ctx.user.id, subject.id);
      }),

    update: protectedProcedure
      .input(subjectUpdateSchema)
      .mutation(async ({ ctx, input }) => {
        const subject = await getOwnedSubject(ctx.user.id, input.id);
        await db.updateSubject(subject.id, {
          name: input.name ?? subject.name,
          educationSystem: input.educationSystem ?? subject.educationSystem,
          gradeLevel: input.gradeLevel ?? subject.gradeLevel,
          curriculumSource: input.curriculumSource ?? subject.curriculumSource,
          coefficient: input.coefficient ?? getSubjectCoefficient(subject),
          templateId: input.templateId ?? subject.templateId,
          notes: input.notes ?? subject.notes,
          examDate:
            input.examDate !== undefined
              ? input.examDate
              : subject.examDate,
        });

        await refreshAnalyticsForUser(ctx.user.id);
        return buildSubjectDetail(ctx.user.id, subject.id);
      }),

    reanalyzeCurriculum: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          name: z.string().min(1).max(255).optional(),
          curriculum: z.string().min(1),
          coefficient: z.number().int().min(1).max(20).optional(),
          notes: z.string().max(4000).nullable().optional(),
          examDate: z.date().nullable().optional(),
          curriculumSource: z.enum(["template", "custom", "edited-template"]).optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const subject = await getOwnedSubject(ctx.user.id, input.id);
        const nextName = input.name ?? subject.name;

        await db.updateSubject(subject.id, {
          name: nextName,
          curriculum: input.curriculum,
          coefficient: input.coefficient ?? getSubjectCoefficient(subject),
          notes: input.notes ?? subject.notes,
          examDate: input.examDate !== undefined ? input.examDate : subject.examDate,
          curriculumSource:
            input.curriculumSource ?? (subject.templateId ? "edited-template" : subject.curriculumSource),
          completionPercentage: 0,
        });

        await createOrRefreshLessonsForSubject(subject.id, nextName, input.curriculum, ctx.user.id);
        await refreshAnalyticsForUser(ctx.user.id);
        return buildSubjectDetail(ctx.user.id, subject.id);
      }),

    resetProgress: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await getOwnedSubject(ctx.user.id, input.id);
        const lessons = await db.getSubjectLessons(input.id);

        await Promise.all(
          lessons.map((lesson) =>
            db.updateLesson(lesson.id, {
              completionPercentage: 0,
              isCompleted: false,
            }),
          ),
        );

        await db.updateSubject(input.id, { completionPercentage: 0 });
        await refreshAnalyticsForUser(ctx.user.id);
        return buildSubjectDetail(ctx.user.id, input.id);
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await getOwnedSubject(ctx.user.id, input.id);
        await db.deleteSubject(input.id);
        await refreshAnalyticsForUser(ctx.user.id);
        return { success: true };
      }),
  }),

  lessons: router({
    bySubject: protectedProcedure
      .input(z.object({ subjectId: z.number() }))
      .query(async ({ ctx, input }) => {
        await getOwnedSubject(ctx.user.id, input.subjectId);
        return db.getSubjectLessons(input.subjectId);
      }),

    update: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          name: z.string().min(1).max(255).optional(),
          description: z.string().nullable().optional(),
          weight: z.number().min(0).max(5).optional(),
          isCompleted: z.boolean().optional(),
          completionPercentage: z.number().min(0).max(100).optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const lesson = await db.getLessonById(input.id);
        if (!lesson) {
          throw new Error("Lesson not found");
        }

        await getOwnedSubject(ctx.user.id, lesson.subjectId);
        await db.updateLesson(input.id, {
          name: input.name,
          description: input.description,
          weight: input.weight,
          isCompleted: input.isCompleted,
          completionPercentage: input.completionPercentage,
        });

        await recalculateSubjectProgress(lesson.subjectId);
        await refreshAnalyticsForUser(ctx.user.id);
        return db.getLessonById(input.id);
      }),
  }),

  resources: router({
    library: protectedProcedure.query(({ ctx }) => db.getUserResourceLibrary(ctx.user.id)),

    bySubject: protectedProcedure
      .input(z.object({ subjectId: z.number() }))
      .query(async ({ ctx, input }) => {
        await getOwnedSubject(ctx.user.id, input.subjectId);
        return db.getSubjectResources(input.subjectId);
      }),

    create: protectedProcedure
      .input(resourceCreateSchema)
      .mutation(async ({ ctx, input }) => {
        await getOwnedSubject(ctx.user.id, input.subjectId);
        const file = await db.createStudyFile({
          userId: ctx.user.id,
          fileName: input.fileName ?? input.title,
          fileUrl: input.fileUrl,
          fileType: input.fileType,
          mimeType: input.mimeType ?? null,
          fileSize: input.fileSize ?? null,
          storageProvider:
            input.fileUrl.startsWith("http://") || input.fileUrl.startsWith("https://")
              ? "remote"
              : "local",
        });

        await db.createSubjectResource({
          subjectId: input.subjectId,
          studyFileId: file.id,
          title: input.title,
          notes: input.notes ?? null,
        });

        return db.getSubjectResources(input.subjectId);
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const resource = (await db.getUserResourceLibrary(ctx.user.id)).find(
          (entry) => entry.id === input.id,
        );

        if (!resource) {
          throw new Error("Resource not found");
        }

        await db.deleteSubjectResource(input.id);
        return { success: true, subjectId: resource.subjectId };
      }),
  }),

  settings: router({
    get: protectedProcedure.query(async ({ ctx }) => {
      const ai = await db.getUserAiSettings(ctx.user.id);

      return {
        ai: {
          provider: ai?.provider ?? "zai",
          apiKey: ai?.apiKey ?? "",
          modelName: ai?.modelName ?? "",
          customEndpoint: ai?.customEndpoint ?? "",
        },
        providers: [
          { value: "zai", label: "Z.AI" },
          { value: "openai", label: "OpenAI" },
          { value: "anthropic", label: "Anthropic" },
          { value: "custom", label: "Custom endpoint" },
        ],
      };
    }),

    updateAiConfig: protectedProcedure
      .input(
        z.object({
          provider: z.enum(["zai", "openai", "anthropic", "custom"]),
          apiKey: z.string().nullable().optional(),
          modelName: z.string().nullable().optional(),
          customEndpoint: z.string().nullable().optional(),
        }),
      )
      .mutation(({ ctx, input }) =>
        db.createOrUpdateAiSettings({
          userId: ctx.user.id,
          provider: input.provider,
          apiKey: input.apiKey ?? null,
          modelName: input.modelName ?? null,
          customEndpoint: input.customEndpoint ?? null,
        }),
      ),
  }),

  studyLogs: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      const [logs, subjects, subjectLessons] = await Promise.all([
        db.getUserStudyLogs(ctx.user.id, 80),
        db.getUserSubjects(ctx.user.id),
        db.getUserSubjects(ctx.user.id).then((ownedSubjects) =>
          Promise.all(ownedSubjects.map((subject) => db.getSubjectLessons(subject.id))),
        ),
      ]);

      const subjectNameById = new Map(subjects.map((subject) => [subject.id, subject.name]));
      const lessons = subjectLessons.flat();
      const lessonNameById = new Map(lessons.map((lesson) => [lesson.id, lesson.name]));

      return logs.map((log) => ({
        ...log,
        subjectName: subjectNameById.get(log.subjectId) ?? "Unknown subject",
        lessonName: log.lessonId ? lessonNameById.get(log.lessonId) ?? log.detectedLesson : log.detectedLesson,
      }));
    }),

    preview: protectedProcedure
      .input(
        z.object({
          entry: z.string().min(1),
          subjectId: z.number().optional(),
          lessonId: z.number().nullable().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const preview = await resolveStudyLogPreview(ctx.user.id, input);

        return {
          detectedSubjectId: preview.resolvedSubject?.id ?? null,
          detectedSubjectName: preview.resolvedSubject?.name ?? null,
          detectedLessonId: preview.resolvedLesson?.id ?? null,
          detectedLessonName:
            preview.resolvedLesson?.name ?? preview.analysis.detectedLessonName ?? null,
          progressPercentage: preview.analysis.progressPercentage,
          progressBefore: preview.progressBefore,
          progressAfter: preview.progressAfter,
          confidence: preview.analysis.confidence,
          summary: preview.resolvedSubject
            ? `AI will update ${preview.resolvedSubject.name}${preview.resolvedLesson ? ` -> ${preview.resolvedLesson.name}` : ""}.`
            : "AI could not confidently detect the subject yet.",
        };
      }),

    create: protectedProcedure
      .input(
        z.object({
          entry: z.string().min(1),
          subjectId: z.number().optional(),
          lessonId: z.number().nullable().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const preview = await resolveStudyLogPreview(ctx.user.id, input);
        const resolvedSubject = preview.resolvedSubject;

        if (!resolvedSubject) {
          throw new Error("Could not resolve a subject for this study log.");
        }

        let resolvedLesson = preview.resolvedLesson;
        if (!resolvedLesson && preview.analysis.detectedLessonName) {
          resolvedLesson = await db.createLesson({
            subjectId: resolvedSubject.id,
            name: preview.analysis.detectedLessonName,
            description: "Created from study log analysis.",
            complexity: "medium",
            isCompleted: false,
            completionPercentage: 0,
            weight: 1,
          });
        }

        const studyLog = await db.createStudyLog({
          userId: ctx.user.id,
          subjectId: resolvedSubject.id,
          lessonId: resolvedLesson?.id ?? null,
          entry: input.entry,
          detectedLesson:
            resolvedLesson?.name ?? preview.analysis.detectedLessonName ?? null,
          progressUpdate: preview.analysis.progressPercentage,
          aiAnalysis: preview.analysis,
        });

        if (resolvedLesson) {
          await db.updateLesson(resolvedLesson.id, {
            completionPercentage: Math.min(
              100,
              (Number(resolvedLesson.completionPercentage) || 0) + preview.analysis.progressPercentage,
            ),
            isCompleted:
              Math.min(
                100,
                (Number(resolvedLesson.completionPercentage) || 0) + preview.analysis.progressPercentage,
              ) >= 100,
          });
        }

        await recalculateSubjectProgress(resolvedSubject.id);
        await refreshAnalyticsForUser(ctx.user.id);

        return {
          ...studyLog,
          subjectName: resolvedSubject.name,
          detectedSubjectId: resolvedSubject.id,
          detectedLessonName:
            resolvedLesson?.name ?? preview.analysis.detectedLessonName ?? null,
        };
      }),
  }),

  analytics: router({
    get: protectedProcedure.query(async ({ ctx }) => {
      let analytics = await db.getUserAnalytics(ctx.user.id);
      if (!analytics) {
        analytics = await refreshAnalyticsForUser(ctx.user.id);
      }

      const projection = await buildExamProjection(ctx.user.id);
      const subjectOverview = await buildSubjectOverview(ctx.user.id);
      const weeklyLogsRemaining = Math.max(
        WEEKLY_STUDY_LOG_TARGET - Number(analytics.lessonsPerWeek || 0),
        0,
      );

      return {
        ...analytics,
        weeklyLogTarget: WEEKLY_STUDY_LOG_TARGET,
        weeklyLogsRemaining,
        subjectCount: subjectOverview.length,
        subjectsWeightedProgress: calculateWeightedSubjectProgress(subjectOverview),
        projection,
      };
    }),

    update: protectedProcedure
      .input(
        z.object({
          totalLessonsCompleted: z.number().optional(),
          totalLessonsRemaining: z.number().optional(),
          overallProgress: z.number().optional(),
          lessonsPerWeek: z.number().optional(),
          estimatedCompletionDate: z.date().nullable().optional(),
          currentStreak: z.number().optional(),
          lastStudyDate: z.date().nullable().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const existing = await db.getUserAnalytics(ctx.user.id);
        if (!existing) {
          throw new Error("Analytics not found");
        }

        return db.createOrUpdateAnalytics({
          userId: ctx.user.id,
          totalLessonsCompleted: input.totalLessonsCompleted ?? Number(existing.totalLessonsCompleted),
          totalLessonsRemaining: input.totalLessonsRemaining ?? Number(existing.totalLessonsRemaining),
          overallProgress: input.overallProgress ?? Number(existing.overallProgress),
          lessonsPerWeek: input.lessonsPerWeek ?? Number(existing.lessonsPerWeek || 0),
          estimatedCompletionDate:
            input.estimatedCompletionDate !== undefined
              ? input.estimatedCompletionDate
              : existing.estimatedCompletionDate,
          currentStreak: input.currentStreak ?? Number(existing.currentStreak || 0),
          lastStudyDate:
            input.lastStudyDate !== undefined ? input.lastStudyDate : existing.lastStudyDate,
        });
      }),
  }),

  coach: router({
    getRecommendations: protectedProcedure.query(({ ctx }) => buildCoachRecommendations(ctx.user.id)),

    regenerateWeeklyPlan: protectedProcedure.mutation(async ({ ctx }) => {
      const recommendations = await buildCoachRecommendations(ctx.user.id);
      return recommendations.weeklyPlan;
    }),
  }),

  weeklyReports: router({
    list: protectedProcedure.query(({ ctx }) => db.getUserWeeklyReports(ctx.user.id)),

    generate: protectedProcedure.mutation(async ({ ctx }) => {
      const now = new Date();
      const weekStart = new Date(now);
      weekStart.setDate(weekStart.getDate() - weekStart.getDay());
      weekStart.setHours(0, 0, 0, 0);

      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 6);
      weekEnd.setHours(23, 59, 59, 999);

      const [logs, subjects, aiConfig] = await Promise.all([
        db.getStudyLogsInDateRange(ctx.user.id, weekStart, weekEnd),
        db.getUserSubjects(ctx.user.id),
        getAiRuntimeConfig(ctx.user.id),
      ]);

      const lessons = (await Promise.all(subjects.map((subject) => db.getSubjectLessons(subject.id)))).flat();
      const studyDays = new Set(logs.map((log) => new Date(log.createdAt).toDateString())).size;
      const lessonsCompleted = lessons.filter((lesson) => lesson.isCompleted).length;
      const progressGained = logs.reduce((sum, log) => sum + (Number(log.progressUpdate) || 0), 0);
      const consistencyScore = lessons.length > 0 ? (studyDays / 7) * 100 : 0;

      return db.createWeeklyReport({
        userId: ctx.user.id,
        weekStartDate: weekStart,
        weekEndDate: weekEnd,
        lessonsCompleted,
        progressGained,
        consistencyScore,
        motivationalFeedback: await generateWeeklyReport(
          subjects.map((subject) => subject.name),
          lessonsCompleted,
          progressGained,
          consistencyScore,
          studyDays,
          aiConfig,
        ),
        studyDays,
      });
    }),

    latest: protectedProcedure.query(({ ctx }) => db.getLatestWeeklyReport(ctx.user.id)),
  }),
});

export type AppRouter = typeof appRouter;
