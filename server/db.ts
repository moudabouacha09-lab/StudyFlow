import { and, desc, eq, gte, lte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  aiSettings,
  analytics,
  curriculumTemplates,
  lessons,
  studyFiles,
  studyLogs,
  subjectResources,
  subjects,
  users,
  weeklyReports,
  type AiSettings,
  type Analytics,
  type CurriculumTemplate,
  type InsertAiSettings,
  type InsertAnalytics,
  type InsertCurriculumTemplate,
  type InsertLesson,
  type InsertStudyFile,
  type InsertStudyLog,
  type InsertSubject,
  type InsertSubjectResource,
  type InsertUser,
  type InsertWeeklyReport,
  type Lesson,
  type StudyFile,
  type StudyLog,
  type Subject,
  type SubjectResource,
  type User,
  type WeeklyReport,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

const LOCAL_DEV_USER_OPEN_ID = "local-dev-user";

const localDevUser: User = {
  id: 1,
  openId: LOCAL_DEV_USER_OPEN_ID,
  name: "Local Developer",
  email: null,
  loginMethod: "local-dev",
  role: "admin",
  createdAt: new Date(),
  updatedAt: new Date(),
  lastSignedIn: new Date(),
};

const BUILT_IN_TEMPLATES: Array<Omit<CurriculumTemplate, "id" | "createdAt" | "updatedAt">> = [
  {
    educationSystem: "Algeria",
    gradeLevel: "Terminale",
    subjectName: "History",
    coefficient: 3,
    curriculum: `Subject: History

Chapter: The Cold War World
- Lesson: Origins of the Cold War
- Lesson: The Berlin Crisis
- Lesson: The Cuban Missile Crisis
- Lesson: The End of the Cold War

Chapter: Algeria in the 20th Century
- Lesson: The National Movement
- Lesson: The Algerian War of Independence
- Lesson: Building the Independent Algerian State

Chapter: Global Political Transformations
- Lesson: Decolonization Movements
- Lesson: The Non-Aligned Movement
- Lesson: International Institutions after 1945`,
  },
  {
    educationSystem: "Algeria",
    gradeLevel: "Terminale",
    subjectName: "Geography",
    coefficient: 2,
    curriculum: `Subject: Geography

Chapter: Globalization
- Lesson: The Actors of Globalization
- Lesson: Trade and Financial Flows
- Lesson: The Uneven Effects of Globalization

Chapter: Population and Development
- Lesson: World Population Dynamics
- Lesson: Urban Growth and Challenges
- Lesson: Development Indicators

Chapter: Algeria and Its Territory
- Lesson: Population Distribution in Algeria
- Lesson: Agriculture and Natural Resources
- Lesson: Regional Planning in Algeria`,
  },
  {
    educationSystem: "Algeria",
    gradeLevel: "Terminale",
    subjectName: "Mathematics",
    coefficient: 6,
    curriculum: `Subject: Mathematics

Chapter: Analysis
- Lesson: Limits and Continuity
- Lesson: Derivatives and Variations
- Lesson: Integral Calculus

Chapter: Algebra
- Lesson: Sequences and Series
- Lesson: Complex Numbers
- Lesson: Exponential and Logarithmic Functions

Chapter: Probability and Statistics
- Lesson: Conditional Probability
- Lesson: Random Variables
- Lesson: Statistical Interpretation`,
  },
  {
    educationSystem: "Algeria",
    gradeLevel: "Terminale",
    subjectName: "Physics",
    coefficient: 6,
    curriculum: `Subject: Physics

Chapter: Mechanics
- Lesson: Newton's Laws
- Lesson: Energy and Work
- Lesson: Circular Motion

Chapter: Electricity
- Lesson: Electric Fields
- Lesson: Capacitors and Circuits
- Lesson: Electromagnetic Induction

Chapter: Modern Physics
- Lesson: Nuclear Reactions
- Lesson: Radioactivity
- Lesson: Wave-Particle Duality`,
  },
  {
    educationSystem: "Algeria",
    gradeLevel: "Terminale",
    subjectName: "Natural Sciences",
    coefficient: 7,
    curriculum: `Subject: Natural Sciences

Chapter: Genetics
- Lesson: DNA Structure and Replication
- Lesson: Gene Expression
- Lesson: Genetic Diversity

Chapter: Immunology
- Lesson: The Immune Response
- Lesson: Vaccination
- Lesson: Immune Disorders

Chapter: Ecology and Evolution
- Lesson: Ecosystems and Balance
- Lesson: Natural Selection
- Lesson: Human Impact on the Environment`,
  },
  {
    educationSystem: "Algeria",
    gradeLevel: "Terminale",
    subjectName: "Philosophy",
    coefficient: 2,
    curriculum: `Subject: Philosophy

Chapter: Knowledge
- Lesson: Opinion and Truth
- Lesson: Scientific Reasoning
- Lesson: Objectivity

Chapter: Ethics
- Lesson: Freedom and Responsibility
- Lesson: Justice
- Lesson: Duty and Happiness

Chapter: Society and State
- Lesson: Authority and Law
- Lesson: Work and Value
- Lesson: Culture and Identity`,
  },
];

type SubjectResourceWithFile = SubjectResource & {
  file: StudyFile;
  subject?: Subject | null;
};

const memoryState = {
  users: [localDevUser] as User[],
  curriculumTemplates: BUILT_IN_TEMPLATES.map((template, index) => ({
    ...template,
    id: index + 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  })) as CurriculumTemplate[],
  subjects: [] as Subject[],
  lessons: [] as Lesson[],
  studyLogs: [] as StudyLog[],
  weeklyReports: [] as WeeklyReport[],
  analytics: [] as Analytics[],
  aiSettings: [] as AiSettings[],
  studyFiles: [] as StudyFile[],
  subjectResources: [] as SubjectResource[],
  nextUserId: 2,
  nextTemplateId: BUILT_IN_TEMPLATES.length + 1,
  nextSubjectId: 1,
  nextLessonId: 1,
  nextStudyLogId: 1,
  nextWeeklyReportId: 1,
  nextAnalyticsId: 1,
  nextAiSettingsId: 1,
  nextStudyFileId: 1,
  nextSubjectResourceId: 1,
};

function isUsingMemoryDb() {
  return !process.env.DATABASE_URL;
}

function ensureLocalDevUser(): User {
  const existingUser = memoryState.users.find((user) => user.openId === LOCAL_DEV_USER_OPEN_ID);
  if (existingUser) {
    return existingUser;
  }

  memoryState.users.unshift(localDevUser);
  return localDevUser;
}

function toNumber(value: unknown, fallback = 0) {
  const numericValue = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numericValue) ? numericValue : fallback;
}

function sortByCreatedAtDesc<T extends { createdAt: Date }>(items: T[]) {
  return [...items].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

function sortByWeekStartDesc(items: WeeklyReport[]) {
  return [...items].sort((a, b) => b.weekStartDate.getTime() - a.weekStartDate.getTime());
}

export function getLocalDevUser(): User {
  return ensureLocalDevUser();
}

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  if (isUsingMemoryDb()) {
    const existingUserIndex = memoryState.users.findIndex((entry) => entry.openId === user.openId);
    const now = new Date();
    const nextUser: User = {
      id: existingUserIndex >= 0 ? memoryState.users[existingUserIndex].id : memoryState.nextUserId++,
      openId: user.openId,
      name: user.name ?? null,
      email: user.email ?? null,
      loginMethod: user.loginMethod ?? null,
      role: user.role ?? (user.openId === ENV.ownerOpenId ? "admin" : "user"),
      createdAt: existingUserIndex >= 0 ? memoryState.users[existingUserIndex].createdAt : now,
      updatedAt: now,
      lastSignedIn: user.lastSignedIn ?? now,
    };

    if (existingUserIndex >= 0) {
      memoryState.users[existingUserIndex] = nextUser;
    } else {
      memoryState.users.push(nextUser);
    }
    return;
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};
  const textFields = ["name", "email", "loginMethod"] as const;

  for (const field of textFields) {
    const value = user[field];
    if (value !== undefined) {
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    }
  }

  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }

  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    updateSet.role = "admin";
  }

  if (!values.lastSignedIn) {
    values.lastSignedIn = new Date();
  }

  if (Object.keys(updateSet).length === 0) {
    updateSet.lastSignedIn = new Date();
  }

  await db.insert(users).values(values).onDuplicateKeyUpdate({
    set: updateSet,
  });
}

export async function getUserByOpenId(openId: string) {
  if (isUsingMemoryDb()) {
    return memoryState.users.find((user) => user.openId === openId);
  }

  const db = await getDb();
  if (!db) {
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

export async function getCurriculumTemplates(filters?: {
  educationSystem?: string;
  gradeLevel?: string;
  subjectName?: string;
}): Promise<CurriculumTemplate[]> {
  const applyFilters = (list: CurriculumTemplate[]) =>
    list.filter((template) => {
      if (
        filters?.educationSystem &&
        template.educationSystem.toLowerCase() !== filters.educationSystem.toLowerCase()
      ) {
        return false;
      }

      if (filters?.gradeLevel && template.gradeLevel.toLowerCase() !== filters.gradeLevel.toLowerCase()) {
        return false;
      }

      if (filters?.subjectName && template.subjectName.toLowerCase() !== filters.subjectName.toLowerCase()) {
        return false;
      }

      return true;
    });

  if (isUsingMemoryDb()) {
    return applyFilters(memoryState.curriculumTemplates);
  }

  const db = await getDb();
  if (!db) {
    return applyFilters(memoryState.curriculumTemplates);
  }

  try {
    const templates = await db.select().from(curriculumTemplates);
    return applyFilters(templates.length > 0 ? templates : memoryState.curriculumTemplates);
  } catch (error) {
    console.warn("[Database] Failed to read curriculum templates, using built-in templates.", error);
    return applyFilters(memoryState.curriculumTemplates);
  }
}

export async function getCurriculumTemplateById(id: number): Promise<CurriculumTemplate | undefined> {
  if (isUsingMemoryDb()) {
    return memoryState.curriculumTemplates.find((template) => template.id === id);
  }

  const db = await getDb();
  if (!db) {
    return memoryState.curriculumTemplates.find((template) => template.id === id);
  }

  try {
    const result = await db.select().from(curriculumTemplates).where(eq(curriculumTemplates.id, id)).limit(1);
    return result[0];
  } catch (error) {
    return memoryState.curriculumTemplates.find((template) => template.id === id);
  }
}

export async function createCurriculumTemplate(data: InsertCurriculumTemplate): Promise<CurriculumTemplate> {
  if (isUsingMemoryDb()) {
    const template: CurriculumTemplate = {
      id: memoryState.nextTemplateId++,
      educationSystem: data.educationSystem,
      gradeLevel: data.gradeLevel,
      subjectName: data.subjectName,
      coefficient: data.coefficient ?? 1,
      curriculum: data.curriculum,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    memoryState.curriculumTemplates.push(template);
    return template;
  }

  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  await db.insert(curriculumTemplates).values(data);
  const created = await db
    .select()
    .from(curriculumTemplates)
    .where(
      and(
        eq(curriculumTemplates.educationSystem, data.educationSystem),
        eq(curriculumTemplates.gradeLevel, data.gradeLevel),
        eq(curriculumTemplates.subjectName, data.subjectName),
      )
    )
    .orderBy(desc(curriculumTemplates.createdAt))
    .limit(1);

  if (!created.length) {
    throw new Error("Failed to create curriculum template");
  }

  return created[0];
}

export async function createSubject(data: InsertSubject): Promise<Subject> {
  if (isUsingMemoryDb()) {
    const now = new Date();
    const subject: Subject = {
      id: memoryState.nextSubjectId++,
      userId: data.userId,
      name: data.name,
      educationSystem: data.educationSystem ?? null,
      gradeLevel: data.gradeLevel ?? null,
      curriculumSource: data.curriculumSource ?? "custom",
      coefficient: data.coefficient ?? 1,
      templateId: data.templateId ?? null,
      curriculum: data.curriculum,
      notes: data.notes ?? null,
      examDate: data.examDate ?? null,
      completionPercentage: toNumber(data.completionPercentage, 0),
      createdAt: now,
      updatedAt: now,
    };
    memoryState.subjects.push(subject);
    return subject;
  }

  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.insert(subjects).values(data);
  const created = await db
    .select()
    .from(subjects)
    .where(and(eq(subjects.userId, data.userId), eq(subjects.name, data.name)))
    .orderBy(desc(subjects.createdAt))
    .limit(1);

  if (!created.length) throw new Error("Failed to create subject");
  return created[0];
}

export async function getUserSubjects(userId: number): Promise<Subject[]> {
  if (isUsingMemoryDb()) {
    ensureLocalDevUser();
    return memoryState.subjects.filter((subject) => subject.userId === userId);
  }

  const db = await getDb();
  if (!db) return [];
  return db.select().from(subjects).where(eq(subjects.userId, userId));
}

export async function getSubjectById(id: number): Promise<Subject | undefined> {
  if (isUsingMemoryDb()) {
    return memoryState.subjects.find((subject) => subject.id === id);
  }

  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(subjects).where(eq(subjects.id, id)).limit(1);
  return result[0];
}

export async function updateSubject(id: number, data: Partial<InsertSubject>): Promise<void> {
  if (isUsingMemoryDb()) {
    const subject = memoryState.subjects.find((entry) => entry.id === id);
    if (!subject) throw new Error("Subject not found");

    if (data.userId !== undefined) subject.userId = data.userId;
    if (data.name !== undefined) subject.name = data.name;
    if (data.educationSystem !== undefined) subject.educationSystem = data.educationSystem ?? null;
    if (data.gradeLevel !== undefined) subject.gradeLevel = data.gradeLevel ?? null;
    if (data.curriculumSource !== undefined) subject.curriculumSource = data.curriculumSource ?? "custom";
    if (data.coefficient !== undefined) subject.coefficient = data.coefficient ?? 1;
    if (data.templateId !== undefined) subject.templateId = data.templateId ?? null;
    if (data.curriculum !== undefined) subject.curriculum = data.curriculum;
    if (data.notes !== undefined) subject.notes = data.notes ?? null;
    if (data.examDate !== undefined) subject.examDate = data.examDate ?? null;
    if (data.completionPercentage !== undefined) {
      subject.completionPercentage = toNumber(data.completionPercentage, subject.completionPercentage);
    }
    subject.updatedAt = new Date();
    return;
  }

  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(subjects).set(data).where(eq(subjects.id, id));
}

export async function deleteSubject(id: number): Promise<void> {
  if (isUsingMemoryDb()) {
    const lessonIds = memoryState.lessons.filter((lesson) => lesson.subjectId === id).map((lesson) => lesson.id);
    const resourceIds = memoryState.subjectResources
      .filter((resource) => resource.subjectId === id)
      .map((resource) => resource.id);

    memoryState.subjects = memoryState.subjects.filter((subject) => subject.id !== id);
    memoryState.lessons = memoryState.lessons.filter((lesson) => lesson.subjectId !== id);
    memoryState.studyLogs = memoryState.studyLogs.filter(
      (log) => log.subjectId !== id && (!log.lessonId || !lessonIds.includes(log.lessonId))
    );
    memoryState.subjectResources = memoryState.subjectResources.filter(
      (resource) => !resourceIds.includes(resource.id)
    );
    return;
  }

  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.delete(subjects).where(eq(subjects.id, id));
}

export async function clearSubjectLessons(subjectId: number): Promise<void> {
  if (isUsingMemoryDb()) {
    const lessonIds = memoryState.lessons
      .filter((lesson) => lesson.subjectId === subjectId)
      .map((lesson) => lesson.id);
    memoryState.lessons = memoryState.lessons.filter((lesson) => lesson.subjectId !== subjectId);
    memoryState.studyLogs = memoryState.studyLogs.map((log) =>
      log.subjectId === subjectId && log.lessonId && lessonIds.includes(log.lessonId)
        ? { ...log, lessonId: null }
        : log
    );
    return;
  }

  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(studyLogs).set({ lessonId: null }).where(eq(studyLogs.subjectId, subjectId));
  await db.delete(lessons).where(eq(lessons.subjectId, subjectId));
}

export async function createLesson(data: InsertLesson): Promise<Lesson> {
  if (isUsingMemoryDb()) {
    const now = new Date();
    const lesson: Lesson = {
      id: memoryState.nextLessonId++,
      subjectId: data.subjectId,
      name: data.name,
      description: data.description ?? null,
      complexity: data.complexity ?? "medium",
      isCompleted: data.isCompleted ?? false,
      completionPercentage: toNumber(data.completionPercentage, 0),
      weight: toNumber(data.weight, 1),
      createdAt: now,
      updatedAt: now,
    };
    memoryState.lessons.push(lesson);
    return lesson;
  }

  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.insert(lessons).values(data);
  const created = await db
    .select()
    .from(lessons)
    .where(and(eq(lessons.subjectId, data.subjectId), eq(lessons.name, data.name)))
    .orderBy(desc(lessons.createdAt))
    .limit(1);
  if (!created.length) throw new Error("Failed to create lesson");
  return created[0];
}

export async function createLessons(data: InsertLesson[]): Promise<void> {
  if (isUsingMemoryDb()) {
    for (const lesson of data) {
      await createLesson(lesson);
    }
    return;
  }

  const db = await getDb();
  if (!db) throw new Error("Database not available");
  if (data.length > 0) {
    await db.insert(lessons).values(data);
  }
}

export async function getSubjectLessons(subjectId: number): Promise<Lesson[]> {
  if (isUsingMemoryDb()) {
    return memoryState.lessons.filter((lesson) => lesson.subjectId === subjectId);
  }

  const db = await getDb();
  if (!db) return [];
  return db.select().from(lessons).where(eq(lessons.subjectId, subjectId));
}

export async function getLessonById(id: number): Promise<Lesson | undefined> {
  if (isUsingMemoryDb()) {
    return memoryState.lessons.find((lesson) => lesson.id === id);
  }

  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(lessons).where(eq(lessons.id, id)).limit(1);
  return result[0];
}

export async function updateLesson(id: number, data: Partial<InsertLesson>): Promise<void> {
  if (isUsingMemoryDb()) {
    const lesson = memoryState.lessons.find((entry) => entry.id === id);
    if (!lesson) throw new Error("Lesson not found");

    if (data.subjectId !== undefined) lesson.subjectId = data.subjectId;
    if (data.name !== undefined) lesson.name = data.name;
    if (data.description !== undefined) lesson.description = data.description ?? null;
    if (data.complexity !== undefined) lesson.complexity = data.complexity ?? "medium";
    if (data.isCompleted !== undefined) lesson.isCompleted = data.isCompleted;
    if (data.completionPercentage !== undefined) {
      lesson.completionPercentage = toNumber(data.completionPercentage, lesson.completionPercentage);
    }
    if (data.weight !== undefined) {
      lesson.weight = toNumber(data.weight, lesson.weight ?? 1);
    }
    lesson.updatedAt = new Date();
    return;
  }

  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.update(lessons).set(data).where(eq(lessons.id, id));
}

export async function createStudyLog(data: InsertStudyLog): Promise<StudyLog> {
  if (isUsingMemoryDb()) {
    const studyLog: StudyLog = {
      id: memoryState.nextStudyLogId++,
      userId: data.userId,
      lessonId: data.lessonId ?? null,
      subjectId: data.subjectId,
      entry: data.entry,
      detectedLesson: data.detectedLesson ?? null,
      progressUpdate: toNumber(data.progressUpdate, 0),
      aiAnalysis: data.aiAnalysis ?? null,
      createdAt: new Date(),
    };
    memoryState.studyLogs.push(studyLog);
    return studyLog;
  }

  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.insert(studyLogs).values(data);
  const created = await db
    .select()
    .from(studyLogs)
    .where(and(eq(studyLogs.userId, data.userId), eq(studyLogs.subjectId, data.subjectId)))
    .orderBy(desc(studyLogs.createdAt))
    .limit(1);
  if (!created.length) throw new Error("Failed to create study log");
  return created[0];
}

export async function getUserStudyLogs(userId: number, limit = 50): Promise<StudyLog[]> {
  if (isUsingMemoryDb()) {
    return sortByCreatedAtDesc(memoryState.studyLogs.filter((studyLog) => studyLog.userId === userId)).slice(
      0,
      limit
    );
  }

  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(studyLogs)
    .where(eq(studyLogs.userId, userId))
    .orderBy(desc(studyLogs.createdAt))
    .limit(limit);
}

export async function getStudyLogsInDateRange(
  userId: number,
  startDate: Date,
  endDate: Date,
): Promise<StudyLog[]> {
  if (isUsingMemoryDb()) {
    return sortByCreatedAtDesc(
      memoryState.studyLogs.filter(
        (studyLog) =>
          studyLog.userId === userId &&
          studyLog.createdAt >= startDate &&
          studyLog.createdAt <= endDate
      )
    );
  }

  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(studyLogs)
    .where(
      and(
        eq(studyLogs.userId, userId),
        gte(studyLogs.createdAt, startDate),
        lte(studyLogs.createdAt, endDate),
      )
    )
    .orderBy(desc(studyLogs.createdAt));
}

export async function createWeeklyReport(data: InsertWeeklyReport): Promise<WeeklyReport> {
  if (isUsingMemoryDb()) {
    const report: WeeklyReport = {
      id: memoryState.nextWeeklyReportId++,
      userId: data.userId,
      weekStartDate: data.weekStartDate,
      weekEndDate: data.weekEndDate,
      lessonsCompleted: data.lessonsCompleted ?? 0,
      progressGained: toNumber(data.progressGained, 0),
      consistencyScore:
        data.consistencyScore === undefined || data.consistencyScore === null
          ? null
          : toNumber(data.consistencyScore, 0),
      motivationalFeedback: data.motivationalFeedback ?? null,
      studyDays: data.studyDays ?? 0,
      createdAt: new Date(),
    };
    memoryState.weeklyReports.push(report);
    return report;
  }

  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.insert(weeklyReports).values(data);
  const created = await db
    .select()
    .from(weeklyReports)
    .where(and(eq(weeklyReports.userId, data.userId), eq(weeklyReports.weekStartDate, data.weekStartDate)))
    .orderBy(desc(weeklyReports.createdAt))
    .limit(1);
  if (!created.length) throw new Error("Failed to create weekly report");
  return created[0];
}

export async function getUserWeeklyReports(userId: number): Promise<WeeklyReport[]> {
  if (isUsingMemoryDb()) {
    return sortByWeekStartDesc(memoryState.weeklyReports.filter((report) => report.userId === userId));
  }

  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(weeklyReports)
    .where(eq(weeklyReports.userId, userId))
    .orderBy(desc(weeklyReports.weekStartDate));
}

export async function getLatestWeeklyReport(userId: number): Promise<WeeklyReport | undefined> {
  if (isUsingMemoryDb()) {
    return sortByWeekStartDesc(memoryState.weeklyReports.filter((report) => report.userId === userId))[0];
  }

  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select()
    .from(weeklyReports)
    .where(eq(weeklyReports.userId, userId))
    .orderBy(desc(weeklyReports.weekStartDate))
    .limit(1);
  return result[0];
}

export async function createOrUpdateAnalytics(data: InsertAnalytics): Promise<Analytics> {
  if (isUsingMemoryDb()) {
    const existingAnalytics = memoryState.analytics.find((entry) => entry.userId === data.userId);
    const nextAnalytics: Analytics = {
      id: existingAnalytics?.id ?? memoryState.nextAnalyticsId++,
      userId: data.userId,
      totalLessonsCompleted: data.totalLessonsCompleted ?? 0,
      totalLessonsRemaining: data.totalLessonsRemaining ?? 0,
      overallProgress: toNumber(data.overallProgress, 0),
      lessonsPerWeek:
        data.lessonsPerWeek === undefined || data.lessonsPerWeek === null
          ? null
          : toNumber(data.lessonsPerWeek, 0),
      estimatedCompletionDate: data.estimatedCompletionDate ?? null,
      currentStreak: data.currentStreak ?? 0,
      lastStudyDate: data.lastStudyDate ?? null,
      updatedAt: new Date(),
    };

    if (existingAnalytics) {
      const index = memoryState.analytics.findIndex((entry) => entry.userId === data.userId);
      memoryState.analytics[index] = nextAnalytics;
    } else {
      memoryState.analytics.push(nextAnalytics);
    }

    return nextAnalytics;
  }

  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const existing = await db.select().from(analytics).where(eq(analytics.userId, data.userId)).limit(1);

  if (existing.length > 0) {
    await db.update(analytics).set(data).where(eq(analytics.userId, data.userId));
    const updated = await db.select().from(analytics).where(eq(analytics.userId, data.userId)).limit(1);
    if (!updated.length) throw new Error("Failed to update analytics");
    return updated[0];
  }

  await db.insert(analytics).values(data);
  const created = await db.select().from(analytics).where(eq(analytics.userId, data.userId)).limit(1);
  if (!created.length) throw new Error("Failed to create analytics");
  return created[0];
}

export async function getUserAnalytics(userId: number): Promise<Analytics | undefined> {
  if (isUsingMemoryDb()) {
    return memoryState.analytics.find((entry) => entry.userId === userId);
  }

  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(analytics).where(eq(analytics.userId, userId)).limit(1);
  return result[0];
}

export async function getUserAiSettings(userId: number): Promise<AiSettings | undefined> {
  if (isUsingMemoryDb()) {
    return memoryState.aiSettings.find((entry) => entry.userId === userId);
  }

  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(aiSettings).where(eq(aiSettings.userId, userId)).limit(1);
  return result[0];
}

export async function createOrUpdateAiSettings(data: InsertAiSettings): Promise<AiSettings> {
  if (isUsingMemoryDb()) {
    const existing = memoryState.aiSettings.find((entry) => entry.userId === data.userId);
    const nextSettings: AiSettings = {
      id: existing?.id ?? memoryState.nextAiSettingsId++,
      userId: data.userId,
      provider: data.provider ?? "zai",
      apiKey: data.apiKey ?? null,
      modelName: data.modelName ?? null,
      customEndpoint: data.customEndpoint ?? null,
      createdAt: existing?.createdAt ?? new Date(),
      updatedAt: new Date(),
    };

    if (existing) {
      const index = memoryState.aiSettings.findIndex((entry) => entry.userId === data.userId);
      memoryState.aiSettings[index] = nextSettings;
    } else {
      memoryState.aiSettings.push(nextSettings);
    }

    return nextSettings;
  }

  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const existing = await db.select().from(aiSettings).where(eq(aiSettings.userId, data.userId)).limit(1);

  if (existing.length > 0) {
    await db.update(aiSettings).set(data).where(eq(aiSettings.userId, data.userId));
    const updated = await db.select().from(aiSettings).where(eq(aiSettings.userId, data.userId)).limit(1);
    if (!updated.length) throw new Error("Failed to update AI settings");
    return updated[0];
  }

  await db.insert(aiSettings).values(data);
  const created = await db.select().from(aiSettings).where(eq(aiSettings.userId, data.userId)).limit(1);
  if (!created.length) throw new Error("Failed to create AI settings");
  return created[0];
}

export async function createStudyFile(data: InsertStudyFile): Promise<StudyFile> {
  if (isUsingMemoryDb()) {
    const studyFile: StudyFile = {
      id: memoryState.nextStudyFileId++,
      userId: data.userId,
      fileName: data.fileName,
      fileUrl: data.fileUrl,
      fileType: data.fileType,
      mimeType: data.mimeType ?? null,
      fileSize: data.fileSize ?? null,
      storageProvider: data.storageProvider ?? "local",
      createdAt: new Date(),
    };
    memoryState.studyFiles.push(studyFile);
    return studyFile;
  }

  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.insert(studyFiles).values(data);
  const created = await db
    .select()
    .from(studyFiles)
    .where(and(eq(studyFiles.userId, data.userId), eq(studyFiles.fileUrl, data.fileUrl)))
    .orderBy(desc(studyFiles.createdAt))
    .limit(1);
  if (!created.length) throw new Error("Failed to create study file");
  return created[0];
}

export async function getStudyFileById(id: number): Promise<StudyFile | undefined> {
  if (isUsingMemoryDb()) {
    return memoryState.studyFiles.find((file) => file.id === id);
  }

  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(studyFiles).where(eq(studyFiles.id, id)).limit(1);
  return result[0];
}

export async function createSubjectResource(data: InsertSubjectResource): Promise<SubjectResource> {
  if (isUsingMemoryDb()) {
    const resource: SubjectResource = {
      id: memoryState.nextSubjectResourceId++,
      subjectId: data.subjectId,
      studyFileId: data.studyFileId,
      title: data.title,
      notes: data.notes ?? null,
      createdAt: new Date(),
    };
    memoryState.subjectResources.push(resource);
    return resource;
  }

  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.insert(subjectResources).values(data);
  const created = await db
    .select()
    .from(subjectResources)
    .where(and(eq(subjectResources.subjectId, data.subjectId), eq(subjectResources.studyFileId, data.studyFileId)))
    .orderBy(desc(subjectResources.createdAt))
    .limit(1);
  if (!created.length) throw new Error("Failed to create subject resource");
  return created[0];
}

export async function deleteSubjectResource(id: number): Promise<void> {
  if (isUsingMemoryDb()) {
    memoryState.subjectResources = memoryState.subjectResources.filter((resource) => resource.id !== id);
    return;
  }

  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db.delete(subjectResources).where(eq(subjectResources.id, id));
}

export async function getSubjectResources(subjectId: number): Promise<SubjectResourceWithFile[]> {
  if (isUsingMemoryDb()) {
    const subject = memoryState.subjects.find((entry) => entry.id === subjectId) ?? null;
    const resources: SubjectResourceWithFile[] = [];

    memoryState.subjectResources
      .filter((resource) => resource.subjectId === subjectId)
      .forEach((resource) => {
        const file = memoryState.studyFiles.find((entry) => entry.id === resource.studyFileId);
        if (!file) {
          return;
        }

        resources.push({
          ...resource,
          file,
          subject,
        });
      });

    return sortByCreatedAtDesc(resources);
  }

  const db = await getDb();
  if (!db) return [];
  const resources = await db.select().from(subjectResources).where(eq(subjectResources.subjectId, subjectId));
  const files = await Promise.all(resources.map((resource) => getStudyFileById(resource.studyFileId)));
  const subject = await getSubjectById(subjectId);
  return resources.reduce<SubjectResourceWithFile[]>((accumulator, resource, index) => {
    const file = files[index];
    if (!file) {
      return accumulator;
    }

    accumulator.push({
      ...resource,
      file,
      subject,
    });
    return accumulator;
  }, []);
}

export async function getUserResourceLibrary(userId: number): Promise<SubjectResourceWithFile[]> {
  const subjectsForUser = await getUserSubjects(userId);
  const resources = await Promise.all(subjectsForUser.map((subject) => getSubjectResources(subject.id)));
  return resources.flat().sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
}
