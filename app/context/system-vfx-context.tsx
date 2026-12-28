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
import AsyncStorage from "@react-native-async-storage/async-storage";

import { SystemVfxHost } from "@/components/system/SystemVfxHost";
import {
  advanceVfxQueue,
  clearVfxQueue as clearPureQueue,
  createEmptyVfxQueue,
  enqueueVfxEvent,
  parsePersistedVfxQueue,
  promotePendingVfx,
  requeueActiveVfx,
  serializeVfxQueue,
  type BigVfxEvent,
  type VfxQueueState,
} from "@/lib/vfx-queue";
import { useSystemSettings } from "./system-settings-context";

const PENDING_VFX_KEY = "the-system:pending-vfx:v1";

type SystemVfxContextValue = {
  activeVfx: BigVfxEvent | null;
  queuedCount: number;
  enqueueVfx: (event: BigVfxEvent) => void;
  skipCurrentVfx: () => void;
  clearVfxQueue: () => void;
};

const SystemVfxContext = createContext<SystemVfxContextValue | null>(null);

export function SystemVfxProvider({ children }: { children: ReactNode }) {
  const { settings } = useSystemSettings();
  const [queue, setQueue] = useState<VfxQueueState>(createEmptyVfxQueue);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const [hydrated, setHydrated] = useState(false);
  const ultraSaverRef = useRef(settings.ultraBatterySaver);
  const queueRef = useRef(queue);
  queueRef.current = queue;

  useEffect(() => {
    ultraSaverRef.current = settings.ultraBatterySaver;
  }, [settings.ultraBatterySaver]);

  // Restore cutscenes that were pending when app was killed / phone was off.
  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(PENDING_VFX_KEY)
      .then((raw) => {
        if (cancelled) return;
        const restored = parsePersistedVfxQueue(raw);
        if (restored.pending.length > 0) {
          setQueue((prev) => {
            let next = prev;
            for (const event of restored.pending) {
              next = enqueueVfxEvent(
                { active: null, pending: [...(next.active ? [next.active] : []), ...next.pending] },
                event,
                { ultraBatterySaver: false },
              );
              // enqueue puts first into active; normalize back to pending-only
              next = requeueActiveVfx(next);
            }
            return AppState.currentState === "active" ? promotePendingVfx(next) : next;
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist every queue change (after hydration) so nothing is lost.
  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(PENDING_VFX_KEY, serializeVfxQueue(queue)).catch(() => {});
  }, [hydrated, queue]);

  // Never consume a cutscene while backgrounded/screen off: requeue active,
  // promote pending only on foreground.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      const active = next === "active";
      setAppActive(active);
      setQueue((prev) => (active ? promotePendingVfx(prev) : requeueActiveVfx(prev)));
    });
    return () => sub.remove();
  }, []);

  const enqueueVfx = useCallback((event: BigVfxEvent) => {
    setQueue((prev) => {
      const next = enqueueVfxEvent(prev, event, {
        ultraBatterySaver: ultraSaverRef.current,
      });
      // If not foregrounded, keep it pending for next open instead of playing unseen.
      return AppState.currentState === "active" ? next : requeueActiveVfx(next);
    });
  }, []);

  const skipCurrentVfx = useCallback(() => {
    setQueue((prev) => {
      const next = advanceVfxQueue(prev);
      return AppState.currentState === "active" ? next : requeueActiveVfx(next);
    });
  }, []);

  const clearVfxQueue = useCallback(() => {
    setQueue(clearPureQueue());
  }, []);

  const value = useMemo<SystemVfxContextValue>(
    () => ({
      activeVfx: appActive ? queue.active : null,
      queuedCount: queue.pending.length,
      enqueueVfx,
      skipCurrentVfx,
      clearVfxQueue,
    }),
    [appActive, clearVfxQueue, enqueueVfx, queue.active, queue.pending.length, skipCurrentVfx],
  );

  return (
    <SystemVfxContext.Provider value={value}>
      {children}
      {appActive ? (
        <SystemVfxHost activeEvent={queue.active} onDone={skipCurrentVfx} />
      ) : null}
    </SystemVfxContext.Provider>
  );
}

export function useSystemVfx(): SystemVfxContextValue {
  const ctx = useContext(SystemVfxContext);
  if (!ctx) {
    throw new Error("useSystemVfx must be used within SystemVfxProvider");
  }
  return ctx;
}
