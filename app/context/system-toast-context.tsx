import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { SystemToastHost } from "@/components/system/SystemToastHost";
import {
  createEmptyToastQueue,
  dismissActiveToast,
  enqueueToast,
  type SystemToastItem,
  type SystemToastQueueState,
  type SystemToastTone,
} from "@/lib/toast-queue";

type SystemToastContextValue = {
  showToast: (message: string, tone?: SystemToastTone) => void;
  dismissToast: () => void;
  activeToast: SystemToastItem | null;
  queuedCount: number;
};

const SystemToastContext = createContext<SystemToastContextValue | null>(null);

export function SystemToastProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<SystemToastQueueState>(() =>
    createEmptyToastQueue(),
  );
  const seqRef = useRef(0);

  const showToast = useCallback((message: string, tone: SystemToastTone = "cyan") => {
    seqRef.current += 1;
    const item: SystemToastItem = {
      id: `toast_${Date.now()}_${seqRef.current}`,
      message,
      tone,
      createdAt: Date.now(),
    };
    setQueue((prev) => enqueueToast(prev, item));
  }, []);

  const dismissToast = useCallback(() => {
    setQueue((prev) => dismissActiveToast(prev));
  }, []);

  const value = useMemo<SystemToastContextValue>(
    () => ({
      showToast,
      dismissToast,
      activeToast: queue.active,
      queuedCount: queue.pending.length,
    }),
    [dismissToast, queue.active, queue.pending.length, showToast],
  );

  return (
    <SystemToastContext.Provider value={value}>
      {children}
      <SystemToastHost
        activeToast={queue.active}
        queuedCount={queue.pending.length}
        onDismissComplete={dismissToast}
      />
    </SystemToastContext.Provider>
  );
}

export function useSystemToast(): SystemToastContextValue {
  const ctx = useContext(SystemToastContext);
  if (!ctx) {
    throw new Error("useSystemToast must be used within SystemToastProvider");
  }
  return ctx;
}
