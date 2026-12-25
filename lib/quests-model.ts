/**
 * Pure TypeScript quests model for THE SYSTEM (StudyFlow v2) Prompt 4.
 * Zero UI imports, zero storage I/O, deterministic given `nowMs` and `TimeContext`.
 */

import { GATE_TIMER_BALANCE, TIME_CONSTANTS } from "./balance";
import { hasActivePenaltyQuest } from "./rules/penalties";
import {
  dateKeyFromDayIndex,
  getLocalDateParts,
  isSameLocalWeek,
  type TimeContext,
} from "./rules/time";
import {
  CORE_STAT_KEYS,
  type CoreStatKey,
  type RecordedStudySession,
  type SystemSaveV2,
} from "./save-schema";
import {
  computeModuleCurrentAverage,
  type CurriculumModule,
} from "./university-s1-curriculum";

export const QUESTS_STORAGE_KEY = "the_system_quests_v2";

export type HabitItem = {
  id: string;
  title: string;
  category?: string;
  stat: CoreStatKey;
  archived: boolean;
  createdAt: number;
};

export type WeeklyGoalItem = {
  id: string;
  weekKey: string;
  title: string;
  moduleId?: string;
  targetMinutes?: number;
  completedAt: number | null;
  sourceId: string;
  createdAt: number;
  archived?: boolean;
};

export type SystemQuestsState = {
  schemaVersion: 1;
  dailyStudyTargetMinutes: number;
  habits: HabitItem[];
  weeklyGoals: WeeklyGoalItem[];
  dailyWeakestModuleByDate: Record<string, { moduleId: string; moduleName: string }>;
  lastPenaltyEvaluatedDateKey: string | null;
  unmappedSubjectStemOverrides: Record<string, boolean>;
};

export type DailyPreparationStatus = {
  dateKey: string;
  todayStudyMinutes: number;
  studyTargetMinutes: number;
  studyTargetDone: boolean;
  activeHabitCount: number;
  completedHabitCount: number;
  habitsDone: boolean;
  weakestModule: { moduleId: string; moduleName: string } | null;
  weakestModuleTodayMinutes: number;
  weakestModuleTargetMinutes: number;
  weakestModuleDone: boolean;
  alreadyClaimedToday: boolean;
  canClaim: boolean;
};

export type HabitHeatmapCell = {
  dateKey: string;
  dayIndex: number;
  isoWeekday: number; // 0 = Mon .. 6 = Sun
  completedCount: number;
  totalActive: number;
  level: 0 | 1 | 2 | 3;
  isToday: boolean;
  isFuture: boolean;
};

export type HabitHeatmapWeek = {
  weekKey: string;
  cells: HabitHeatmapCell[];
};

export type HabitHeatmapData = {
  weeks: HabitHeatmapWeek[];
  totalCheckIns: number;
  activeDays: number;
  totalDays: number;
};

export const STARTER_HABIT_TEMPLATES: readonly {
  id: string;
  title: string;
  category: string;
  stat: CoreStatKey;
}[] = [
  { id: "habit_sport", title: "Sport / Workout", category: "sport", stat: "VIT" },
  { id: "habit_sleep", title: "Sleep on schedule", category: "sleep", stat: "VIT" },
  { id: "habit_reading", title: "Reading", category: "reading", stat: "WIS" },
  {
    id: "habit_planning",
    title: "Planning & Reflection",
    category: "planning",
    stat: "PER",
  },
  {
    id: "habit_coding",
    title: "Coding / Typing Drills",
    category: "coding_drills",
    stat: "AGI",
  },
] as const;

const CORE_STAT_SET = new Set<string>(CORE_STAT_KEYS);

function isCoreStatKey(value: unknown): value is CoreStatKey {
  return typeof value === "string" && CORE_STAT_SET.has(value);
}

function normalizeLabel(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function createDefaultQuestsState(): SystemQuestsState {
  return {
    schemaVersion: 1,
    dailyStudyTargetMinutes: GATE_TIMER_BALANCE.defaultDailyStudyTargetMinutes,
    habits: [],
    weeklyGoals: [],
    dailyWeakestModuleByDate: {},
    lastPenaltyEvaluatedDateKey: null,
    unmappedSubjectStemOverrides: {},
  };
}

export function sanitizeQuestsState(raw: unknown): SystemQuestsState {
  const fallback = createDefaultQuestsState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return fallback;
  }

  const obj = raw as Record<string, unknown>;
  const targetRaw = obj.dailyStudyTargetMinutes;
  const dailyStudyTargetMinutes =
    typeof targetRaw === "number" && Number.isFinite(targetRaw) && targetRaw >= 15
      ? Math.min(720, Math.round(targetRaw))
      : fallback.dailyStudyTargetMinutes;

  const habits: HabitItem[] = [];
  if (Array.isArray(obj.habits)) {
    for (const entry of obj.habits) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const h = entry as Record<string, unknown>;
      if (
        typeof h.id !== "string" ||
        !h.id.trim() ||
        typeof h.title !== "string" ||
        !h.title.trim() ||
        !isCoreStatKey(h.stat)
      ) {
        continue;
      }
      habits.push({
        id: h.id.trim(),
        title: h.title.trim(),
        ...(typeof h.category === "string" && h.category.trim()
          ? { category: h.category.trim() }
          : {}),
        stat: h.stat,
        archived: Boolean(h.archived),
        createdAt:
          typeof h.createdAt === "number" && Number.isFinite(h.createdAt) && h.createdAt >= 0
            ? Math.floor(h.createdAt)
            : 0,
      });
    }
  }

  const weeklyGoals: WeeklyGoalItem[] = [];
  if (Array.isArray(obj.weeklyGoals)) {
    for (const entry of obj.weeklyGoals) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const g = entry as Record<string, unknown>;
      if (
        typeof g.id !== "string" ||
        !g.id.trim() ||
        typeof g.weekKey !== "string" ||
        !g.weekKey.trim() ||
        typeof g.title !== "string" ||
        !g.title.trim() ||
        typeof g.sourceId !== "string" ||
        !g.sourceId.trim()
      ) {
        continue;
      }
      weeklyGoals.push({
        id: g.id.trim(),
        weekKey: g.weekKey.trim(),
        title: g.title.trim(),
        ...(typeof g.moduleId === "string" && g.moduleId.trim()
          ? { moduleId: g.moduleId.trim() }
          : {}),
        ...(typeof g.targetMinutes === "number" &&
        Number.isFinite(g.targetMinutes) &&
        g.targetMinutes > 0
          ? { targetMinutes: Math.round(g.targetMinutes) }
          : {}),
        completedAt:
          typeof g.completedAt === "number" &&
          Number.isFinite(g.completedAt) &&
          g.completedAt >= 0
            ? Math.floor(g.completedAt)
            : null,
        sourceId: g.sourceId.trim(),
        createdAt:
          typeof g.createdAt === "number" && Number.isFinite(g.createdAt) && g.createdAt >= 0
            ? Math.floor(g.createdAt)
            : 0,
        ...(typeof g.archived === "boolean" ? { archived: g.archived } : {}),
      });
    }
  }

  const dailyWeakestModuleByDate: Record<
    string,
    { moduleId: string; moduleName: string }
  > = {};
  if (
    obj.dailyWeakestModuleByDate &&
    typeof obj.dailyWeakestModuleByDate === "object" &&
    !Array.isArray(obj.dailyWeakestModuleByDate)
  ) {
    for (const [dateKey, val] of Object.entries(
      obj.dailyWeakestModuleByDate as Record<string, unknown>,
    )) {
      if (!val || typeof val !== "object" || Array.isArray(val)) continue;
      const item = val as Record<string, unknown>;
      if (
        dateKey.trim() &&
        typeof item.moduleId === "string" &&
        item.moduleId.trim() &&
        typeof item.moduleName === "string" &&
        item.moduleName.trim()
      ) {
        dailyWeakestModuleByDate[dateKey.trim()] = {
          moduleId: item.moduleId.trim(),
          moduleName: item.moduleName.trim(),
        };
      }
    }
  }

  const lastPenaltyEvaluatedDateKey =
    typeof obj.lastPenaltyEvaluatedDateKey === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(obj.lastPenaltyEvaluatedDateKey.trim())
      ? obj.lastPenaltyEvaluatedDateKey.trim()
      : null;

  const unmappedSubjectStemOverrides: Record<string, boolean> = {};
  if (
    obj.unmappedSubjectStemOverrides &&
    typeof obj.unmappedSubjectStemOverrides === "object" &&
    !Array.isArray(obj.unmappedSubjectStemOverrides)
  ) {
    for (const [key, val] of Object.entries(
      obj.unmappedSubjectStemOverrides as Record<string, unknown>,
    )) {
      if (key.trim() && typeof val === "boolean") {
        unmappedSubjectStemOverrides[normalizeLabel(key)] = val;
      }
    }
  }

  return {
    schemaVersion: 1,
    dailyStudyTargetMinutes,
    habits,
    weeklyGoals,
    dailyWeakestModuleByDate,
    lastPenaltyEvaluatedDateKey,
    unmappedSubjectStemOverrides,
  };
}

/**
 * Selects the weakest S1 module:
 * - If any module has a computed current average, chooses the lowest average.
 * - Otherwise, chooses the module with the fewest study minutes this week.
 */
export function selectWeakestModule(
  modules: readonly CurriculumModule[],
  weeklyMinutesByModule: Record<string, number>,
): { moduleId: string; moduleName: string } | null {
  if (modules.length === 0) {
    return null;
  }

  const withGrades = modules
    .map((mod) => ({ mod, avg: computeModuleCurrentAverage(mod) }))
    .filter((entry): entry is { mod: CurriculumModule; avg: number } => entry.avg !== null);

  if (withGrades.length > 0) {
    withGrades.sort((a, b) => {
      if (a.avg !== b.avg) return a.avg - b.avg;
      const minsA = weeklyMinutesByModule[a.mod.id] ?? 0;
      const minsB = weeklyMinutesByModule[b.mod.id] ?? 0;
      return minsA - minsB;
    });
    return {
      moduleId: withGrades[0].mod.id,
      moduleName: withGrades[0].mod.name,
    };
  }

  const byMinutes = [...modules].sort(
    (a, b) => (weeklyMinutesByModule[a.id] ?? 0) - (weeklyMinutesByModule[b.id] ?? 0),
  );
  return {
    moduleId: byMinutes[0].id,
    moduleName: byMinutes[0].name,
  };
}

export function computeTodayStudyMinutes(
  recordedSessions: readonly RecordedStudySession[] | undefined,
  nowMs: number,
  tz?: TimeContext,
): number {
  if (!recordedSessions || recordedSessions.length === 0) {
    return 0;
  }
  const todayKey = getLocalDateParts(nowMs, tz).dateKey;
  let total = 0;
  for (const session of recordedSessions) {
    if (getLocalDateParts(session.endedAt, tz).dateKey === todayKey) {
      total += Math.max(0, Math.floor(session.durationMinutes));
    }
  }
  return total;
}

export function computeTodayModuleMinutes(
  recordedSessions: readonly RecordedStudySession[] | undefined,
  moduleId: string,
  moduleName: string,
  nowMs: number,
  tz?: TimeContext,
): number {
  if (!recordedSessions || recordedSessions.length === 0) {
    return 0;
  }
  const todayKey = getLocalDateParts(nowMs, tz).dateKey;
  const targetName = normalizeLabel(moduleName);
  let total = 0;
  for (const session of recordedSessions) {
    if (getLocalDateParts(session.endedAt, tz).dateKey !== todayKey) {
      continue;
    }
    const matches =
      session.moduleId === moduleId ||
      (!session.moduleId && normalizeLabel(session.subject) === targetName) ||
      normalizeLabel(session.subject) === targetName;
    if (matches) {
      total += Math.max(0, Math.floor(session.durationMinutes));
    }
  }
  return total;
}

export function computeDailyPreparationStatus(input: {
  save: SystemSaveV2;
  questsState: SystemQuestsState;
  modules: readonly CurriculumModule[];
  weeklyMinutesByModule: Record<string, number>;
  nowMs: number;
  tz?: TimeContext;
}): DailyPreparationStatus {
  const { save, questsState, modules, weeklyMinutesByModule, nowMs, tz } = input;
  const { dateKey } = getLocalDateParts(nowMs, tz);

  const studyTargetMinutes = Math.max(15, Math.round(questsState.dailyStudyTargetMinutes));
  const todayStudyMinutes = computeTodayStudyMinutes(save.recordedSessions, nowMs, tz);
  const studyTargetDone = todayStudyMinutes >= studyTargetMinutes;

  const activeHabits = questsState.habits.filter((h) => !h.archived);
  const completedHabitCount = activeHabits.filter((habit) =>
    (save.progress.claimedHabitDates?.[habit.id] ?? []).includes(dateKey),
  ).length;
  const habitsDone =
    activeHabits.length === 0 || completedHabitCount >= activeHabits.length;

  const pinned = questsState.dailyWeakestModuleByDate[dateKey];
  const weakestModule =
    pinned ?? selectWeakestModule(modules, weeklyMinutesByModule);
  const weakestModuleTargetMinutes = GATE_TIMER_BALANCE.weakestModuleReviewMinutes;
  const weakestModuleTodayMinutes = weakestModule
    ? computeTodayModuleMinutes(
        save.recordedSessions,
        weakestModule.moduleId,
        weakestModule.moduleName,
        nowMs,
        tz,
      )
    : 0;
  const weakestModuleDone =
    weakestModule === null || weakestModuleTodayMinutes >= weakestModuleTargetMinutes;

  const alreadyClaimedToday = Boolean(
    save.progress.claimedDailyQuestSetDates?.[dateKey],
  );
  const canClaim =
    !alreadyClaimedToday && studyTargetDone && habitsDone && weakestModuleDone;

  return {
    dateKey,
    todayStudyMinutes,
    studyTargetMinutes,
    studyTargetDone,
    activeHabitCount: activeHabits.length,
    completedHabitCount,
    habitsDone,
    weakestModule,
    weakestModuleTodayMinutes,
    weakestModuleTargetMinutes,
    weakestModuleDone,
    alreadyClaimedToday,
    canClaim,
  };
}

/**
 * Determines whether yesterday's missed daily quest set should trigger a Penalty Quest.
 * Safe on Day 0 (when `lastPenaltyEvaluatedDateKey` is null — never punishes fresh install).
 */
export function shouldTriggerYesterdayPenalty(input: {
  save: SystemSaveV2;
  lastPenaltyEvaluatedDateKey: string | null;
  nowMs: number;
  tz?: TimeContext;
}): {
  shouldTrigger: boolean;
  shouldAdvanceEvaluatedDate: boolean;
  todayDateKey: string;
  yesterdayDateKey: string;
} {
  const { save, lastPenaltyEvaluatedDateKey, nowMs, tz } = input;
  const todayParts = getLocalDateParts(nowMs, tz);
  const todayDateKey = todayParts.dateKey;
  const yesterdayDateKey = dateKeyFromDayIndex(todayParts.dayIndex - 1);

  if (lastPenaltyEvaluatedDateKey === null) {
    return {
      shouldTrigger: false,
      shouldAdvanceEvaluatedDate: true,
      todayDateKey,
      yesterdayDateKey,
    };
  }

  if (todayDateKey <= lastPenaltyEvaluatedDateKey) {
    return {
      shouldTrigger: false,
      shouldAdvanceEvaluatedDate: false,
      todayDateKey,
      yesterdayDateKey,
    };
  }

  const alreadyClaimedYesterday = Boolean(
    save.progress.claimedDailyQuestSetDates?.[yesterdayDateKey],
  );
  const penaltyAlreadyPending = hasActivePenaltyQuest(save);

  return {
    shouldTrigger: !alreadyClaimedYesterday && !penaltyAlreadyPending,
    shouldAdvanceEvaluatedDate: true,
    todayDateKey,
    yesterdayDateKey,
  };
}

function dayIndexFromDateKey(dateKey: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  return Math.floor(Date.UTC(year, month - 1, day) / TIME_CONSTANTS.msPerDay);
}

export function computeHabitStreak(
  claimedDates: readonly string[] | undefined,
  nowMs: number,
  tz?: TimeContext,
): number {
  if (!claimedDates || claimedDates.length === 0) {
    return 0;
  }
  const dayIndices = new Set<number>();
  for (const key of claimedDates) {
    const idx = dayIndexFromDateKey(key);
    if (idx !== null) {
      dayIndices.add(idx);
    }
  }
  if (dayIndices.size === 0) {
    return 0;
  }

  const todayIdx = getLocalDateParts(nowMs, tz).dayIndex;
  let cursor = dayIndices.has(todayIdx) ? todayIdx : todayIdx - 1;
  let streak = 0;
  while (dayIndices.has(cursor)) {
    streak += 1;
    cursor -= 1;
  }
  return streak;
}

export function buildHabitHeatmapGrid(
  claimedHabitDates: Record<string, string[]> | undefined,
  activeHabitIds: readonly string[],
  nowMs: number,
  tz?: TimeContext,
  weeksCount: number = GATE_TIMER_BALANCE.habitHeatmapWeeks,
): HabitHeatmapData {
  const safeWeeks = Math.max(1, Math.floor(weeksCount));
  const today = getLocalDateParts(nowMs, tz);
  const currentWeekStartIdx = today.dayIndex - today.isoWeekday;
  const firstWeekStartIdx = currentWeekStartIdx - (safeWeeks - 1) * 7;

  const totalActive = activeHabitIds.length;
  const completionByDate = new Map<string, number>();
  if (claimedHabitDates) {
    for (const habitId of activeHabitIds) {
      const uniqueDates = new Set(claimedHabitDates[habitId] ?? []);
      for (const dateKey of uniqueDates) {
        completionByDate.set(dateKey, (completionByDate.get(dateKey) ?? 0) + 1);
      }
    }
  }

  const weeks: HabitHeatmapWeek[] = [];
  let totalCheckIns = 0;
  let activeDays = 0;
  let totalDays = 0;

  for (let w = 0; w < safeWeeks; w += 1) {
    const weekStartIdx = firstWeekStartIdx + w * 7;
    const weekKey = dateKeyFromDayIndex(weekStartIdx);
    const cells: HabitHeatmapCell[] = [];

    for (let d = 0; d < 7; d += 1) {
      const dayIndex = weekStartIdx + d;
      const dateKey = dateKeyFromDayIndex(dayIndex);
      const isFuture = dayIndex > today.dayIndex;
      const isToday = dayIndex === today.dayIndex;
      const completedCount = isFuture ? 0 : (completionByDate.get(dateKey) ?? 0);

      let level: 0 | 1 | 2 | 3 = 0;
      if (!isFuture && completedCount > 0) {
        totalCheckIns += completedCount;
        activeDays += 1;
        if (totalActive <= 1) {
          level = 3;
        } else {
          const ratio = completedCount / totalActive;
          if (ratio >= 1) {
            level = 3;
          } else if (ratio >= 0.5) {
            level = 2;
          } else {
            level = 1;
          }
        }
      }
      if (!isFuture) {
        totalDays += 1;
      }

      cells.push({
        dateKey,
        dayIndex,
        isoWeekday: d,
        completedCount,
        totalActive,
        level,
        isToday,
        isFuture,
      });
    }

    weeks.push({ weekKey, cells });
  }

  return {
    weeks,
    totalCheckIns,
    activeDays,
    totalDays,
  };
}

export function computeWeeklyGoalProgressMinutes(
  goal: WeeklyGoalItem,
  recordedSessions: readonly RecordedStudySession[] | undefined,
  tz?: TimeContext,
): number {
  if (!goal.moduleId || !recordedSessions || recordedSessions.length === 0) {
    return 0;
  }
  const weekStartIdx = dayIndexFromDateKey(goal.weekKey);
  if (weekStartIdx === null) {
    return 0;
  }
  const anchorMs = weekStartIdx * TIME_CONSTANTS.msPerDay + 12 * TIME_CONSTANTS.msPerHour;
  let total = 0;
  for (const session of recordedSessions) {
    if (
      session.moduleId === goal.moduleId &&
      isSameLocalWeek(session.endedAt, anchorMs, tz)
    ) {
      total += Math.max(0, Math.floor(session.durationMinutes));
    }
  }
  return total;
}
