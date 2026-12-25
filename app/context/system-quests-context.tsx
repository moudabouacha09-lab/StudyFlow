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
import { AppState } from "react-native";

import { SYSTEM_TIMINGS } from "@/constants/system-tokens";
import {
  buildHabitHeatmapGrid,
  computeDailyPreparationStatus,
  createDefaultQuestsState,
  QUESTS_STORAGE_KEY,
  sanitizeQuestsState,
  selectWeakestModule,
  shouldTriggerYesterdayPenalty,
  STARTER_HABIT_TEMPLATES,
  type DailyPreparationStatus,
  type HabitHeatmapData,
  type HabitItem,
  type SystemQuestsState,
  type WeeklyGoalItem,
} from "@/lib/quests-model";
import { getLocalDateParts } from "@/lib/rules-engine";
import type { CoreStatKey } from "@/lib/save-schema";
import {
  useSystemHunter,
  type DailyPrepClaimOutcome,
  type HabitClaimOutcome,
  type WeeklyGoalRewardOutcome,
} from "./system-hunter-context";

type SystemQuestsContextValue = {
  isReady: boolean;
  questsState: SystemQuestsState;
  activeHabits: HabitItem[];
  thisWeekGoals: WeeklyGoalItem[];
  currentWeekKey: string;
  dailyPrep: DailyPreparationStatus | null;
  habitHeatmap: HabitHeatmapData;
  penaltySkipNotice: string | null;
  dismissPenaltySkipNotice: () => void;
  setDailyStudyTarget: (minutes: number) => void;
  addHabit: (input: { id?: string; title: string; stat: CoreStatKey; category?: string; createdAt?: number }) => {
    ok: boolean;
    id?: string;
    error?: string;
  };
  updateHabit: (
    habitId: string,
    patch: { title?: string; stat?: CoreStatKey; category?: string | null },
  ) => void;
  archiveHabit: (habitId: string) => void;
  unarchiveHabit: (habitId: string) => void;
  deleteHabit: (habitId: string) => void;
  loadStarterHabits: () => void;
  completeHabitToday: (habitId: string) => Promise<HabitClaimOutcome>;
  claimDailyPreparation: () => Promise<DailyPrepClaimOutcome>;
  addWeeklyGoal: (input: {
    id?: string;
    weekKey?: string;
    title: string;
    moduleId?: string;
    targetMinutes?: number;
    createdAt?: number;
  }) => { ok: boolean; id?: string; error?: string };
  updateWeeklyGoal: (
    goalId: string,
    patch: { title?: string; moduleId?: string | null; targetMinutes?: number | null },
  ) => void;
  setWeeklyGoalArchived: (goalId: string, archived: boolean) => void;
  removeWeeklyGoal: (goalId: string) => void;
  getQuestsSnapshot: () => SystemQuestsState;
  completeWeeklyGoal: (goalId: string) => Promise<WeeklyGoalRewardOutcome>;
  getUnmappedSubjectStem: (subject: string) => boolean | null;
  setUnmappedSubjectStem: (subject: string, isStem: boolean) => void;
  replaceQuestsState: (next: SystemQuestsState) => Promise<void>;
};

const SystemQuestsContext = createContext<SystemQuestsContextValue | null>(null);

function getTzContext() {
  try {
    return { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || undefined };
  } catch {
    return { timeZone: undefined };
  }
}

function normalizeSubjectKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function SystemQuestsProvider({ children }: { children: ReactNode }) {
  const {
    status: hunterStatus,
    save,
    semester,
    weeklyMinutesByModule,
    claimDailyHabit,
    claimDailyPrepSet,
    claimWeeklyGoalReward,
    triggerPenaltyIfMissed,
  } = useSystemHunter();

  const [isReady, setIsReady] = useState(false);
  const [questsState, setQuestsState] = useState<SystemQuestsState>(
    createDefaultQuestsState,
  );
  const [penaltySkipNotice, setPenaltySkipNotice] = useState<string | null>(null);
  const [dayTick, setDayTick] = useState(() => getLocalDateParts(Date.now(), getTzContext()).dateKey);

  const stateRef = useRef(questsState);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    stateRef.current = questsState;
  }, [questsState]);

  const flushSave = useCallback(async () => {
    if (!dirtyRef.current) {
      return;
    }
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    dirtyRef.current = false;
    try {
      await AsyncStorage.setItem(
        QUESTS_STORAGE_KEY,
        JSON.stringify(stateRef.current),
      );
    } catch {
      dirtyRef.current = true;
    }
  }, []);

  const scheduleSave = useCallback(() => {
    dirtyRef.current = true;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void flushSave();
    }, SYSTEM_TIMINGS.saveDebounceMs);
  }, [flushSave]);

  const mutateQuestsState = useCallback(
    (updater: (prev: SystemQuestsState) => SystemQuestsState) => {
      setQuestsState((prev) => {
        const next = updater(prev);
        if (next === prev) {
          return prev;
        }
        stateRef.current = next;
        scheduleSave();
        return next;
      });
    },
    [scheduleSave],
  );

  // Load persisted quests state once on mount.
  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(QUESTS_STORAGE_KEY);
        if (raw && mounted) {
          const parsed = sanitizeQuestsState(JSON.parse(raw));
          stateRef.current = parsed;
          setQuestsState(parsed);
        }
      } catch {
        // Use clean defaults if unreadable.
      } finally {
        if (mounted) {
          setIsReady(true);
        }
      }
    })();

    return () => {
      mounted = false;
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  // Re-check local day rollover on foreground return; flush on background.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        const nowKey = getLocalDateParts(Date.now(), getTzContext()).dateKey;
        setDayTick((prev) => (prev === nowKey ? prev : nowKey));
      } else {
        void flushSave();
      }
    });
    return () => sub.remove();
  }, [flushSave]);

  // Pin today's weakest module and evaluate yesterday's missed daily set once per day.
  useEffect(() => {
    if (!isReady || hunterStatus !== "ready" || !save) {
      return;
    }

    const nowMs = Date.now();
    const tz = getTzContext();
    const current = stateRef.current;

    // 1. Pin today's weakest module for deterministic Daily Preparation.
    if (!current.dailyWeakestModuleByDate[dayTick] && semester.modules.length > 0) {
      const weakest = selectWeakestModule(semester.modules, weeklyMinutesByModule);
      if (weakest) {
        mutateQuestsState((prev) =>
          prev.dailyWeakestModuleByDate[dayTick]
            ? prev
            : {
                ...prev,
                dailyWeakestModuleByDate: {
                  ...prev.dailyWeakestModuleByDate,
                  [dayTick]: weakest,
                },
              },
        );
      }
    }

    // 2. Check yesterday's penalty (never punishes Day 0 fresh install).
    const check = shouldTriggerYesterdayPenalty({
      save,
      lastPenaltyEvaluatedDateKey: current.lastPenaltyEvaluatedDateKey,
      nowMs,
      tz,
    });
    if (!check.shouldAdvanceEvaluatedDate) {
      return;
    }

    mutateQuestsState((prev) =>
      prev.lastPenaltyEvaluatedDateKey === check.todayDateKey
        ? prev
        : {
            ...prev,
            lastPenaltyEvaluatedDateKey: check.todayDateKey,
          },
    );

    if (check.shouldTrigger) {
      void triggerPenaltyIfMissed(nowMs).then((res) => {
        if (res?.outcome === "skipped") {
          const sourceLabel =
            res.skipSource === "tank"
              ? "Tank"
              : res.skipSource === "bellion"
                ? "Bellion"
                : "Shadow Armor";
          setPenaltySkipNotice(
            `${sourceLabel} blocked yesterday's missed daily penalty (weekly skip used).`,
          );
        }
      });
    }
  }, [
    dayTick,
    hunterStatus,
    isReady,
    mutateQuestsState,
    save,
    semester.modules,
    triggerPenaltyIfMissed,
    weeklyMinutesByModule,
  ]);

  const dismissPenaltySkipNotice = useCallback(() => {
    setPenaltySkipNotice(null);
  }, []);

  const setDailyStudyTarget = useCallback(
    (minutes: number) => {
      const clamped = Math.max(15, Math.min(720, Math.round(minutes)));
      mutateQuestsState((prev) => ({
        ...prev,
        dailyStudyTargetMinutes: clamped,
      }));
    },
    [mutateQuestsState],
  );

  const addHabit = useCallback(
    (input: { id?: string; title: string; stat: CoreStatKey; category?: string; createdAt?: number }) => {
      const title = input.title.trim();
      if (!title) {
        return { ok: false, error: "Habit name is required." };
      }
      const nowMs = Date.now();
      const id = input.id?.trim() || `habit_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
      const item: HabitItem = {
        id,
        title,
        stat: input.stat,
        ...(input.category?.trim() ? { category: input.category.trim() } : {}),
        archived: false,
        createdAt: input.createdAt ?? nowMs,
      };
      mutateQuestsState((prev) => ({
        ...prev,
        habits: [...prev.habits.filter((h) => h.id !== id), item],
      }));
      return { ok: true, id };
    },
    [mutateQuestsState],
  );

  const updateHabit = useCallback(
    (
      habitId: string,
      patch: { title?: string; stat?: CoreStatKey; category?: string | null },
    ) => {
      mutateQuestsState((prev) => ({
        ...prev,
        habits: prev.habits.map((h) => {
          if (h.id !== habitId) return h;
          const next: HabitItem = {
            ...h,
            ...(patch.title !== undefined && patch.title.trim()
              ? { title: patch.title.trim() }
              : {}),
            ...(patch.stat !== undefined ? { stat: patch.stat } : {}),
          };
          if (patch.category === null) {
            delete next.category;
          } else if (patch.category !== undefined) {
            next.category = patch.category;
          }
          return next;
        }),
      }));
    },
    [mutateQuestsState],
  );

  const archiveHabit = useCallback(
    (habitId: string) => {
      mutateQuestsState((prev) => ({
        ...prev,
        habits: prev.habits.map((h) =>
          h.id === habitId ? { ...h, archived: true } : h,
        ),
      }));
    },
    [mutateQuestsState],
  );

  const unarchiveHabit = useCallback(
    (habitId: string) => {
      mutateQuestsState((prev) => ({
        ...prev,
        habits: prev.habits.map((h) =>
          h.id === habitId ? { ...h, archived: false } : h,
        ),
      }));
    },
    [mutateQuestsState],
  );

  const deleteHabit = useCallback(
    (habitId: string) => {
      mutateQuestsState((prev) => ({
        ...prev,
        habits: prev.habits.filter((h) => h.id !== habitId),
      }));
    },
    [mutateQuestsState],
  );

  const loadStarterHabits = useCallback(() => {
    const nowMs = Date.now();
    mutateQuestsState((prev) => {
      const existingIds = new Set(prev.habits.map((h) => h.id));
      const toAdd: HabitItem[] = STARTER_HABIT_TEMPLATES.filter(
        (t) => !existingIds.has(t.id),
      ).map((t) => ({
        id: t.id,
        title: t.title,
        category: t.category,
        stat: t.stat,
        archived: false,
        createdAt: nowMs,
      }));
      if (toAdd.length === 0) {
        // Restore any archived starter habits if user clicks again.
        const starterIdSet = new Set(STARTER_HABIT_TEMPLATES.map((t) => t.id));
        return {
          ...prev,
          habits: prev.habits.map((h) =>
            starterIdSet.has(h.id) ? { ...h, archived: false } : h,
          ),
        };
      }
      return {
        ...prev,
        habits: [...prev.habits, ...toAdd],
      };
    });
  }, [mutateQuestsState]);

  const completeHabitToday = useCallback(
    async (habitId: string): Promise<HabitClaimOutcome> => {
      const habit = stateRef.current.habits.find((h) => h.id === habitId);
      if (!habit) {
        return { ok: false, error: "Habit not found." };
      }
      return claimDailyHabit({
        habitId: habit.id,
        habitCategory: habit.category,
        linkedStat: habit.stat,
      });
    },
    [claimDailyHabit],
  );

  const claimDailyPreparation = useCallback(async (): Promise<DailyPrepClaimOutcome> => {
    return claimDailyPrepSet();
  }, [claimDailyPrepSet]);

  const currentWeekKey = useMemo(
    () => getLocalDateParts(Date.now(), getTzContext()).weekKey,
    [dayTick],
  );

  const addWeeklyGoal = useCallback(
    (input: {
      id?: string;
      weekKey?: string;
      title: string;
      moduleId?: string;
      targetMinutes?: number;
      createdAt?: number;
    }) => {
      const title = input.title.trim();
      if (!title) {
        return { ok: false, error: "Goal title is required." };
      }
      const nowMs = Date.now();
      const weekKey =
        input.weekKey?.trim() || getLocalDateParts(nowMs, getTzContext()).weekKey;
      const id = input.id?.trim() || `wgoal_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
      const goal: WeeklyGoalItem = {
        id,
        weekKey,
        title,
        ...(input.moduleId ? { moduleId: input.moduleId } : {}),
        ...(input.targetMinutes && input.targetMinutes > 0
          ? { targetMinutes: Math.round(input.targetMinutes) }
          : {}),
        completedAt: null,
        sourceId: `weekly_goal:${id}`,
        createdAt: input.createdAt ?? nowMs,
        archived: false,
      };
      mutateQuestsState((prev) => ({
        ...prev,
        weeklyGoals: [...prev.weeklyGoals.filter((g) => g.id !== id), goal],
      }));
      return { ok: true, id };
    },
    [mutateQuestsState],
  );

  const updateWeeklyGoal = useCallback(
    (
      goalId: string,
      patch: { title?: string; moduleId?: string | null; targetMinutes?: number | null },
    ) => {
      mutateQuestsState((prev) => ({
        ...prev,
        weeklyGoals: prev.weeklyGoals.map((g) => {
          if (g.id !== goalId) return g;
          const next: WeeklyGoalItem = {
            ...g,
            ...(patch.title !== undefined && patch.title.trim()
              ? { title: patch.title.trim() }
              : {}),
          };
          if (patch.moduleId === null) {
            delete next.moduleId;
          } else if (patch.moduleId !== undefined) {
            next.moduleId = patch.moduleId;
          }
          if (patch.targetMinutes === null) {
            delete next.targetMinutes;
          } else if (
            patch.targetMinutes !== undefined &&
            Number.isFinite(patch.targetMinutes) &&
            patch.targetMinutes > 0
          ) {
            next.targetMinutes = Math.round(patch.targetMinutes);
          }
          return next;
        }),
      }));
    },
    [mutateQuestsState],
  );

  const setWeeklyGoalArchived = useCallback(
    (goalId: string, archived: boolean) => {
      mutateQuestsState((prev) => ({
        ...prev,
        weeklyGoals: prev.weeklyGoals.map((g) =>
          g.id === goalId ? { ...g, archived } : g,
        ),
      }));
    },
    [mutateQuestsState],
  );

  const getQuestsSnapshot = useCallback(() => stateRef.current, []);

  const removeWeeklyGoal = useCallback(
    (goalId: string) => {
      mutateQuestsState((prev) => ({
        ...prev,
        weeklyGoals: prev.weeklyGoals.filter((g) => g.id !== goalId),
      }));
    },
    [mutateQuestsState],
  );

  const completeWeeklyGoal = useCallback(
    async (goalId: string): Promise<WeeklyGoalRewardOutcome> => {
      const goal = stateRef.current.weeklyGoals.find((g) => g.id === goalId);
      if (!goal) {
        return { ok: false, error: "Weekly goal not found." };
      }
      if (goal.completedAt !== null) {
        return { ok: false, error: "Weekly goal is already completed." };
      }
      const matchedModule = goal.moduleId
        ? semester.modules.find((m) => m.id === goal.moduleId)
        : undefined;
      const res = await claimWeeklyGoalReward({
        sourceId: goal.sourceId,
        title: goal.title,
        moduleId: goal.moduleId,
        isStem: matchedModule?.stem,
      });
      if (!res.ok) {
        return res;
      }
      const nowMs = Date.now();
      mutateQuestsState((prev) => ({
        ...prev,
        weeklyGoals: prev.weeklyGoals.map((g) =>
          g.id === goalId ? { ...g, completedAt: nowMs } : g,
        ),
      }));
      return res;
    },
    [claimWeeklyGoalReward, mutateQuestsState, semester.modules],
  );

  const getUnmappedSubjectStem = useCallback((subject: string): boolean | null => {
    const key = normalizeSubjectKey(subject);
    if (!key) return null;
    const overrides = stateRef.current.unmappedSubjectStemOverrides;
    return key in overrides ? overrides[key] : null;
  }, []);

  const setUnmappedSubjectStem = useCallback(
    (subject: string, isStem: boolean) => {
      const key = normalizeSubjectKey(subject);
      if (!key) return;
      mutateQuestsState((prev) => ({
        ...prev,
        unmappedSubjectStemOverrides: {
          ...prev.unmappedSubjectStemOverrides,
          [key]: isStem,
        },
      }));
    },
    [mutateQuestsState],
  );

  const replaceQuestsState = useCallback(async (nextRaw: SystemQuestsState) => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const clean = sanitizeQuestsState(nextRaw);
    stateRef.current = clean;
    setQuestsState(clean);
    dirtyRef.current = false;
    try {
      await AsyncStorage.setItem(QUESTS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      dirtyRef.current = true;
    }
  }, []);

  const activeHabits = useMemo(
    () => questsState.habits.filter((h) => !h.archived),
    [questsState.habits],
  );

  const thisWeekGoals = useMemo(
    () => questsState.weeklyGoals.filter((g) => !g.archived && g.weekKey === currentWeekKey),
    [currentWeekKey, questsState.weeklyGoals],
  );

  const dailyPrep = useMemo(() => {
    if (!save) return null;
    return computeDailyPreparationStatus({
      save,
      questsState,
      modules: semester.modules,
      weeklyMinutesByModule,
      nowMs: Date.now(),
      tz: getTzContext(),
    });
  }, [dayTick, questsState, save, semester.modules, weeklyMinutesByModule]);

  const habitHeatmap = useMemo(
    () =>
      buildHabitHeatmapGrid(
        save?.progress.claimedHabitDates,
        activeHabits.map((h) => h.id),
        Date.now(),
        getTzContext(),
      ),
    [activeHabits, dayTick, save?.progress.claimedHabitDates],
  );

  const value = useMemo<SystemQuestsContextValue>(
    () => ({
      isReady,
      questsState,
      activeHabits,
      thisWeekGoals,
      currentWeekKey,
      dailyPrep,
      habitHeatmap,
      penaltySkipNotice,
      dismissPenaltySkipNotice,
      setDailyStudyTarget,
      addHabit,
      updateHabit,
      archiveHabit,
      unarchiveHabit,
      deleteHabit,
      loadStarterHabits,
      completeHabitToday,
      claimDailyPreparation,
      addWeeklyGoal,
      updateWeeklyGoal,
      setWeeklyGoalArchived,
      removeWeeklyGoal,
      getQuestsSnapshot,
      completeWeeklyGoal,
      getUnmappedSubjectStem,
      setUnmappedSubjectStem,
      replaceQuestsState,
    }),
    [
      isReady,
      questsState,
      activeHabits,
      thisWeekGoals,
      currentWeekKey,
      dailyPrep,
      habitHeatmap,
      penaltySkipNotice,
      dismissPenaltySkipNotice,
      setDailyStudyTarget,
      addHabit,
      updateHabit,
      archiveHabit,
      unarchiveHabit,
      deleteHabit,
      loadStarterHabits,
      completeHabitToday,
      claimDailyPreparation,
      addWeeklyGoal,
      updateWeeklyGoal,
      setWeeklyGoalArchived,
      removeWeeklyGoal,
      getQuestsSnapshot,
      completeWeeklyGoal,
      getUnmappedSubjectStem,
      setUnmappedSubjectStem,
      replaceQuestsState,
    ],
  );

  return (
    <SystemQuestsContext.Provider value={value}>
      {children}
    </SystemQuestsContext.Provider>
  );
}

export function useSystemQuests(): SystemQuestsContextValue {
  const ctx = useContext(SystemQuestsContext);
  if (!ctx) {
    throw new Error("useSystemQuests must be used within SystemQuestsProvider");
  }
  return ctx;
}
