import {
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
  decimal,
  boolean,
  json,
} from "drizzle-orm/mysql-core";
import { relations } from "drizzle-orm";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

export const curriculumTemplates = mysqlTable("curriculumTemplates", {
  id: int("id").autoincrement().primaryKey(),
  educationSystem: varchar("educationSystem", { length: 100 }).notNull(),
  gradeLevel: varchar("gradeLevel", { length: 100 }).notNull(),
  subjectName: varchar("subjectName", { length: 255 }).notNull(),
  coefficient: int("coefficient").default(1).notNull(),
  curriculum: text("curriculum").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type CurriculumTemplate = typeof curriculumTemplates.$inferSelect;
export type InsertCurriculumTemplate = typeof curriculumTemplates.$inferInsert;

export const subjects = mysqlTable("subjects", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  educationSystem: varchar("educationSystem", { length: 100 }),
  gradeLevel: varchar("gradeLevel", { length: 100 }),
  curriculumSource: varchar("curriculumSource", { length: 32 }).default("custom").notNull(),
  coefficient: int("coefficient").default(1).notNull(),
  templateId: int("templateId"),
  curriculum: text("curriculum").notNull(),
  notes: text("notes"),
  examDate: timestamp("examDate"),
  completionPercentage: decimal("completionPercentage", {
    precision: 5,
    scale: 2,
    mode: "number",
  }).default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Subject = typeof subjects.$inferSelect;
export type InsertSubject = typeof subjects.$inferInsert;

export const lessons = mysqlTable("lessons", {
  id: int("id").autoincrement().primaryKey(),
  subjectId: int("subjectId").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  complexity: varchar("complexity", { length: 50 }).default("medium"),
  isCompleted: boolean("isCompleted").default(false).notNull(),
  completionPercentage: decimal("completionPercentage", {
    precision: 5,
    scale: 2,
    mode: "number",
  }).default(0).notNull(),
  weight: decimal("weight", { precision: 5, scale: 2, mode: "number" }).default(1),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Lesson = typeof lessons.$inferSelect;
export type InsertLesson = typeof lessons.$inferInsert;

export const studyLogs = mysqlTable("studyLogs", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  lessonId: int("lessonId"),
  subjectId: int("subjectId").notNull(),
  entry: text("entry").notNull(),
  detectedLesson: varchar("detectedLesson", { length: 255 }),
  progressUpdate: decimal("progressUpdate", {
    precision: 5,
    scale: 2,
    mode: "number",
  }).default(0),
  aiAnalysis: json("aiAnalysis"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type StudyLog = typeof studyLogs.$inferSelect;
export type InsertStudyLog = typeof studyLogs.$inferInsert;

export const weeklyReports = mysqlTable("weeklyReports", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  weekStartDate: timestamp("weekStartDate").notNull(),
  weekEndDate: timestamp("weekEndDate").notNull(),
  lessonsCompleted: int("lessonsCompleted").default(0).notNull(),
  progressGained: decimal("progressGained", {
    precision: 5,
    scale: 2,
    mode: "number",
  }).default(0).notNull(),
  consistencyScore: decimal("consistencyScore", {
    precision: 5,
    scale: 2,
    mode: "number",
  }).default(0),
  motivationalFeedback: text("motivationalFeedback"),
  studyDays: int("studyDays").default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type WeeklyReport = typeof weeklyReports.$inferSelect;
export type InsertWeeklyReport = typeof weeklyReports.$inferInsert;

export const analytics = mysqlTable("analytics", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().unique(),
  totalLessonsCompleted: int("totalLessonsCompleted").default(0).notNull(),
  totalLessonsRemaining: int("totalLessonsRemaining").default(0).notNull(),
  overallProgress: decimal("overallProgress", {
    precision: 5,
    scale: 2,
    mode: "number",
  }).default(0).notNull(),
  lessonsPerWeek: decimal("lessonsPerWeek", {
    precision: 8,
    scale: 2,
    mode: "number",
  }).default(0),
  estimatedCompletionDate: timestamp("estimatedCompletionDate"),
  currentStreak: int("currentStreak").default(0),
  lastStudyDate: timestamp("lastStudyDate"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Analytics = typeof analytics.$inferSelect;
export type InsertAnalytics = typeof analytics.$inferInsert;

export const aiSettings = mysqlTable("aiSettings", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().unique(),
  provider: varchar("provider", { length: 32 }).default("zai").notNull(),
  apiKey: text("apiKey"),
  modelName: varchar("modelName", { length: 120 }),
  customEndpoint: text("customEndpoint"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type AiSettings = typeof aiSettings.$inferSelect;
export type InsertAiSettings = typeof aiSettings.$inferInsert;

export const studyFiles = mysqlTable("studyFiles", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  fileName: varchar("fileName", { length: 255 }).notNull(),
  fileUrl: text("fileUrl").notNull(),
  fileType: varchar("fileType", { length: 50 }).notNull(),
  mimeType: varchar("mimeType", { length: 120 }),
  fileSize: int("fileSize"),
  storageProvider: varchar("storageProvider", { length: 32 }).default("local").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type StudyFile = typeof studyFiles.$inferSelect;
export type InsertStudyFile = typeof studyFiles.$inferInsert;

export const subjectResources = mysqlTable("subjectResources", {
  id: int("id").autoincrement().primaryKey(),
  subjectId: int("subjectId").notNull(),
  studyFileId: int("studyFileId").notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type SubjectResource = typeof subjectResources.$inferSelect;
export type InsertSubjectResource = typeof subjectResources.$inferInsert;

export const usersRelations = relations(users, ({ many }) => ({
  subjects: many(subjects),
  studyLogs: many(studyLogs),
  weeklyReports: many(weeklyReports),
  analytics: many(analytics),
  aiSettings: many(aiSettings),
  studyFiles: many(studyFiles),
}));

export const curriculumTemplatesRelations = relations(curriculumTemplates, ({ many }) => ({
  subjects: many(subjects),
}));

export const subjectsRelations = relations(subjects, ({ one, many }) => ({
  user: one(users, {
    fields: [subjects.userId],
    references: [users.id],
  }),
  template: one(curriculumTemplates, {
    fields: [subjects.templateId],
    references: [curriculumTemplates.id],
  }),
  lessons: many(lessons),
  studyLogs: many(studyLogs),
  resources: many(subjectResources),
}));

export const lessonsRelations = relations(lessons, ({ one, many }) => ({
  subject: one(subjects, {
    fields: [lessons.subjectId],
    references: [subjects.id],
  }),
  studyLogs: many(studyLogs),
}));

export const studyLogsRelations = relations(studyLogs, ({ one }) => ({
  user: one(users, {
    fields: [studyLogs.userId],
    references: [users.id],
  }),
  subject: one(subjects, {
    fields: [studyLogs.subjectId],
    references: [subjects.id],
  }),
  lesson: one(lessons, {
    fields: [studyLogs.lessonId],
    references: [lessons.id],
  }),
}));

export const weeklyReportsRelations = relations(weeklyReports, ({ one }) => ({
  user: one(users, {
    fields: [weeklyReports.userId],
    references: [users.id],
  }),
}));

export const analyticsRelations = relations(analytics, ({ one }) => ({
  user: one(users, {
    fields: [analytics.userId],
    references: [users.id],
  }),
}));

export const aiSettingsRelations = relations(aiSettings, ({ one }) => ({
  user: one(users, {
    fields: [aiSettings.userId],
    references: [users.id],
  }),
}));

export const studyFilesRelations = relations(studyFiles, ({ one, many }) => ({
  user: one(users, {
    fields: [studyFiles.userId],
    references: [users.id],
  }),
  subjectResources: many(subjectResources),
}));

export const subjectResourcesRelations = relations(subjectResources, ({ one }) => ({
  subject: one(subjects, {
    fields: [subjectResources.subjectId],
    references: [subjects.id],
  }),
  studyFile: one(studyFiles, {
    fields: [subjectResources.studyFileId],
    references: [studyFiles.id],
  }),
}));
