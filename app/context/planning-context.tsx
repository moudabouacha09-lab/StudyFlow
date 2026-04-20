import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  createDefaultPlanningTasks,
  getPlanningDates,
  PLANNING_INITIALIZED_STORAGE_KEY,
  PLANNING_TASKS_STORAGE_KEY,
  sortPlanningTasks,
  toPlanningDateKey,
  type PlanningTask,
  type PlanningTaskInput,
} from "@/lib/planning";

type PlanningOverview = {
  totalTasks: number;
  completedTasks: number;
  completionPercentage: number;
  todayDate: string;
  todayTotalTasks: number;
  todayCompletedTasks: number;
  todayRemainingTasks: number;
};

type PlanningContextType = {
  isReady: boolean;
  isInitialized: boolean;
  tasks: PlanningTask[];
  dates: string[];
  overview: PlanningOverview;
  ensureInitialized: () => Promise<void>;
  addTask: (input: PlanningTaskInput) => Promise<void>;
  updateTask: (taskId: string, updates: Partial<Omit<PlanningTask, "id">>) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;
  toggleTaskDone: (taskId: string) => Promise<void>;
};

const PlanningContext = createContext<PlanningContextType | undefined>(undefined);

function sanitizeTask(rawTask: unknown): PlanningTask | null {
  if (!rawTask || typeof rawTask !== "object") {
    return null;
  }

  const task = rawTask as Record<string, unknown>;
  const id = typeof task.id === "string" ? task.id.trim() : "";
  const date = typeof task.date === "string" ? task.date.trim() : "";
  const startTime = typeof task.startTime === "string" ? task.startTime.trim() : "";
  const endTime = typeof task.endTime === "string" ? task.endTime.trim() : "";
  const subject = typeof task.subject === "string" ? task.subject : "—";
  const title = typeof task.title === "string" ? task.title : "";
  const done = typeof task.done === "boolean" ? task.done : false;

  if (!id || !date || !startTime || !endTime || !title) {
    return null;
  }

  return {
    id,
    date,
    startTime,
    endTime,
    subject,
    title,
    done,
  };
}

function createPlanningId() {
  return `planning-${Math.random().toString(36).slice(2, 10)}`;
}

export function PlanningProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<PlanningTask[]>([]);
  const [isReady, setIsReady] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const loadPlanning = async () => {
      try {
        const [rawTasks, rawInitialized] = await AsyncStorage.multiGet([
          PLANNING_TASKS_STORAGE_KEY,
          PLANNING_INITIALIZED_STORAGE_KEY,
        ]);

        if (!isMounted) {
          return;
        }

        const tasksEntry = rawTasks?.[1] ?? null;
        const initializedEntry = rawInitialized?.[1] ?? null;

        if (tasksEntry) {
          const parsed = JSON.parse(tasksEntry);
          const sanitized = Array.isArray(parsed)
            ? parsed.map(sanitizeTask).filter(Boolean) as PlanningTask[]
            : [];
          setTasks(sortPlanningTasks(sanitized));
        }

        setIsInitialized(initializedEntry === "true");
      } catch {
        if (!isMounted) {
          return;
        }

        setTasks([]);
        setIsInitialized(false);
      } finally {
        if (isMounted) {
          setIsReady(true);
        }
      }
    };

    void loadPlanning();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    void AsyncStorage.setItem(
      PLANNING_TASKS_STORAGE_KEY,
      JSON.stringify(sortPlanningTasks(tasks)),
    );
  }, [isReady, tasks]);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    void AsyncStorage.setItem(
      PLANNING_INITIALIZED_STORAGE_KEY,
      isInitialized ? "true" : "false",
    );
  }, [isInitialized, isReady]);

  const ensureInitialized = useCallback(async () => {
    if (isInitialized) {
      return;
    }

    setTasks((currentTasks) =>
      currentTasks.length > 0 ? sortPlanningTasks(currentTasks) : createDefaultPlanningTasks(),
    );
    setIsInitialized(true);
  }, [isInitialized]);

  const addTask = useCallback(async (input: PlanningTaskInput) => {
    setTasks((currentTasks) =>
      sortPlanningTasks([
        ...currentTasks,
        {
          id: createPlanningId(),
          date: input.date,
          startTime: input.startTime,
          endTime: input.endTime,
          subject: input.subject,
          title: input.title,
          done: input.done ?? false,
        },
      ]),
    );
  }, []);

  const updateTask = useCallback(
    async (taskId: string, updates: Partial<Omit<PlanningTask, "id">>) => {
      setTasks((currentTasks) =>
        sortPlanningTasks(
          currentTasks.map((task) =>
            task.id === taskId
              ? {
                  ...task,
                  ...updates,
                }
              : task,
          ),
        ),
      );
    },
    [],
  );

  const deleteTask = useCallback(async (taskId: string) => {
    setTasks((currentTasks) => currentTasks.filter((task) => task.id !== taskId));
  }, []);

  const toggleTaskDone = useCallback(async (taskId: string) => {
    setTasks((currentTasks) =>
      currentTasks.map((task) =>
        task.id === taskId
          ? {
              ...task,
              done: !task.done,
            }
          : task,
      ),
    );
  }, []);

  const sortedTasks = useMemo(() => sortPlanningTasks(tasks), [tasks]);
  const dates = useMemo(() => getPlanningDates(sortedTasks), [sortedTasks]);
  const overview = useMemo<PlanningOverview>(() => {
    const totalTasks = sortedTasks.length;
    const completedTasks = sortedTasks.filter((task) => task.done).length;
    const todayDate = toPlanningDateKey(new Date());
    const todayTasks = sortedTasks.filter((task) => task.date === todayDate);
    const todayCompletedTasks = todayTasks.filter((task) => task.done).length;

    return {
      totalTasks,
      completedTasks,
      completionPercentage: totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 0,
      todayDate,
      todayTotalTasks: todayTasks.length,
      todayCompletedTasks,
      todayRemainingTasks: Math.max(todayTasks.length - todayCompletedTasks, 0),
    };
  }, [sortedTasks]);

  return (
    <PlanningContext.Provider
      value={{
        isReady,
        isInitialized,
        tasks: sortedTasks,
        dates,
        overview,
        ensureInitialized,
        addTask,
        updateTask,
        deleteTask,
        toggleTaskDone,
      }}
    >
      {children}
    </PlanningContext.Provider>
  );
}

export function usePlanning() {
  const context = useContext(PlanningContext);
  if (!context) {
    throw new Error("usePlanning must be used within PlanningProvider");
  }

  return context;
}
