/**
 * Pure TypeScript non-stacking queue for big VFX moments (SPEC-v2 §4.3, §4.4).
 * Zero React Native imports so both mobile UI and Vitest share the exact rules.
 *
 * Durations match SPEC-v2 §4.3:
 * - level_up / rank_up: 1600 ms
 * - red_gate_warning / penalty_warning: 900 ms
 * - arise: 1750 ms (< 2 s)
 */

import type { SystemRank } from "./balance";
import type { ShadowId } from "./catalog";

export const VFX_DURATION_MS = {
  levelUp: 1600,
  warningVignette: 900,
  arise: 1750,
} as const;

export type BigVfxEvent =
  | {
      id: string;
      kind: "level_up";
      newLevel: number;
      previousRank: SystemRank;
      newRank: SystemRank;
      rankChanged: boolean;
      freeStatPointsGained: number;
      goldGained: number;
    }
  | {
      id: string;
      kind: "red_gate_warning" | "penalty_warning";
      title: string;
      subtitle?: string;
    }
  | {
      id: string;
      kind: "arise";
      shadowId: ShadowId;
    };

export type VfxQueueState = {
  active: BigVfxEvent | null;
  pending: BigVfxEvent[];
};

export function createEmptyVfxQueue(): VfxQueueState {
  return {
    active: null,
    pending: [],
  };
}

export function getVfxDurationMs(event: BigVfxEvent): number {
  switch (event.kind) {
    case "level_up":
      return VFX_DURATION_MS.levelUp;
    case "red_gate_warning":
    case "penalty_warning":
      return VFX_DURATION_MS.warningVignette;
    case "arise":
      return VFX_DURATION_MS.arise;
  }
}

export function shouldSkipBigVfx(
  event: BigVfxEvent,
  options: { ultraBatterySaver: boolean },
): boolean {
  if (!options.ultraBatterySaver) {
    return false;
  }
  // SPEC-v2 §4.4: Ultra Battery Saver disables vignette overlays entirely.
  return event.kind === "red_gate_warning" || event.kind === "penalty_warning";
}

export function enqueueVfxEvent(
  state: VfxQueueState,
  event: BigVfxEvent,
  options?: { ultraBatterySaver?: boolean },
): VfxQueueState {
  if (
    shouldSkipBigVfx(event, {
      ultraBatterySaver: Boolean(options?.ultraBatterySaver),
    })
  ) {
    return state;
  }

  if (state.active?.id === event.id) {
    return state;
  }
  if (state.pending.some((item) => item.id === event.id)) {
    return state;
  }

  if (!state.active) {
    return {
      active: event,
      pending: state.pending,
    };
  }

  return {
    active: state.active,
    pending: [...state.pending, event],
  };
}

export function advanceVfxQueue(state: VfxQueueState): VfxQueueState {
  if (state.pending.length === 0) {
    if (state.active === null) {
      return state;
    }
    return {
      active: null,
      pending: [],
    };
  }

  const [next, ...rest] = state.pending;
  return {
    active: next,
    pending: rest,
  };
}

export function clearVfxQueue(): VfxQueueState {
  return createEmptyVfxQueue();
}

/** Move active event back to front of pending so it replays on next foreground. */
export function requeueActiveVfx(state: VfxQueueState): VfxQueueState {
  if (!state.active) return state;
  return { active: null, pending: [state.active, ...state.pending.filter((e) => e.id !== state.active!.id)] };
}

/** Promote first pending to active (call only while app is foregrounded). */
export function promotePendingVfx(state: VfxQueueState): VfxQueueState {
  if (state.active || state.pending.length === 0) return state;
  const [next, ...rest] = state.pending;
  return { active: next, pending: rest };
}

export function serializeVfxQueue(state: VfxQueueState): string {
  const events = [...(state.active ? [state.active] : []), ...state.pending];
  return JSON.stringify(events);
}

const RANKS = new Set(["E","D","C","B","A","S","SS","SSS","SHADOW MONARCH"]);
function isBigVfxEvent(v: unknown): v is BigVfxEvent {
  if (!v || typeof v !== "object") return false;
  const e = v as Record<string, unknown>;
  if (typeof e.id !== "string" || !e.id) return false;
  if (e.kind === "level_up") {
    return typeof e.newLevel === "number" && RANKS.has(String(e.previousRank)) && RANKS.has(String(e.newRank));
  }
  if (e.kind === "red_gate_warning" || e.kind === "penalty_warning") return typeof e.title === "string";
  if (e.kind === "arise") return typeof e.shadowId === "string";
  return false;
}

export function parsePersistedVfxQueue(raw: string | null): VfxQueueState {
  if (!raw) return createEmptyVfxQueue();
  try {
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return createEmptyVfxQueue();
    const seen = new Set<string>();
    const pending = arr.filter(isBigVfxEvent).filter((e) => !seen.has(e.id) && seen.add(e.id));
    // All restored events stay pending until foreground promotion.
    return { active: null, pending };
  } catch {
    return createEmptyVfxQueue();
  }
}
