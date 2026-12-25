/**
 * Pure TypeScript FIFO queue for auto-dismissing System toast bubbles.
 * Kept free of React Native imports so queue behavior can be unit-tested.
 */

export const TOAST_AUTO_DISMISS_MS = 2000;
export const TOAST_ANIM_MS = 180;
export const TOAST_MAX_QUEUE = 10;

export type SystemToastTone = "cyan" | "emerald" | "gold" | "crimson" | "violet";

export type SystemToastItem = {
  id: string;
  message: string;
  tone: SystemToastTone;
  createdAt: number;
};

export type SystemToastQueueState = {
  active: SystemToastItem | null;
  pending: SystemToastItem[];
};

export function createEmptyToastQueue(): SystemToastQueueState {
  return { active: null, pending: [] };
}

export function enqueueToast(
  state: SystemToastQueueState,
  item: SystemToastItem,
): SystemToastQueueState {
  const trimmed = item.message.trim();
  if (!trimmed) {
    return state;
  }
  const normalized: SystemToastItem = {
    ...item,
    message: trimmed,
  };

  if (!state.active) {
    return { active: normalized, pending: [] };
  }

  const tail =
    state.pending.length > 0
      ? state.pending[state.pending.length - 1]
      : state.active;
  if (tail && tail.message === normalized.message) {
    return state;
  }

  const nextPending = [...state.pending, normalized];
  if (nextPending.length > TOAST_MAX_QUEUE) {
    nextPending.splice(0, nextPending.length - TOAST_MAX_QUEUE);
  }
  return {
    active: state.active,
    pending: nextPending,
  };
}

export function dismissActiveToast(
  state: SystemToastQueueState,
): SystemToastQueueState {
  if (state.pending.length === 0) {
    return createEmptyToastQueue();
  }
  const [nextActive, ...rest] = state.pending;
  return {
    active: nextActive,
    pending: rest,
  };
}

export function clearToastQueue(): SystemToastQueueState {
  return createEmptyToastQueue();
}
