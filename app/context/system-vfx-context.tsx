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

import { SystemVfxHost } from "@/components/system/SystemVfxHost";
import {
  advanceVfxQueue,
  clearVfxQueue as clearPureQueue,
  createEmptyVfxQueue,
  enqueueVfxEvent,
  type BigVfxEvent,
  type VfxQueueState,
} from "@/lib/vfx-queue";
import { useSystemSettings } from "./system-settings-context";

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
  const ultraSaverRef = useRef(settings.ultraBatterySaver);

  useEffect(() => {
    ultraSaverRef.current = settings.ultraBatterySaver;
  }, [settings.ultraBatterySaver]);

  // Drop active overlays when app leaves foreground to keep zero idle loops.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next !== "active") {
        setQueue(clearPureQueue());
      }
    });
    return () => sub.remove();
  }, []);

  const enqueueVfx = useCallback((event: BigVfxEvent) => {
    setQueue((prev) =>
      enqueueVfxEvent(prev, event, {
        ultraBatterySaver: ultraSaverRef.current,
      }),
    );
  }, []);

  const skipCurrentVfx = useCallback(() => {
    setQueue((prev) => advanceVfxQueue(prev));
  }, []);

  const clearVfxQueue = useCallback(() => {
    setQueue(clearPureQueue());
  }, []);

  const value = useMemo<SystemVfxContextValue>(
    () => ({
      activeVfx: queue.active,
      queuedCount: queue.pending.length,
      enqueueVfx,
      skipCurrentVfx,
      clearVfxQueue,
    }),
    [clearVfxQueue, enqueueVfx, queue.active, queue.pending.length, skipCurrentVfx],
  );

  return (
    <SystemVfxContext.Provider value={value}>
      {children}
      <SystemVfxHost activeEvent={queue.active} onDone={skipCurrentVfx} />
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
