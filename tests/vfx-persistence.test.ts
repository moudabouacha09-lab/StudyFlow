import { describe, expect, it } from "vitest";
import {
  enqueueVfxEvent,
  parsePersistedVfxQueue,
  promotePendingVfx,
  requeueActiveVfx,
  serializeVfxQueue,
  type BigVfxEvent,
} from "../lib/vfx-queue";

const rankUp: BigVfxEvent = {
  id: "lvl_test_1",
  kind: "level_up",
  newLevel: 10,
  previousRank: "E",
  newRank: "D",
  rankChanged: true,
  freeStatPointsGained: 3,
  goldGained: 50,
};

describe("pending VFX persistence", () => {
  it("requeues active on background and promotes on foreground", () => {
    const active = enqueueVfxEvent({ active: null, pending: [] }, rankUp);
    expect(active.active?.id).toBe(rankUp.id);
    const backgrounded = requeueActiveVfx(active);
    expect(backgrounded.active).toBeNull();
    expect(backgrounded.pending.map((e) => e.id)).toEqual([rankUp.id]);
    const foregrounded = promotePendingVfx(backgrounded);
    expect(foregrounded.active?.id).toBe(rankUp.id);
  });

  it("round-trips through storage as pending, deduped", () => {
    const raw = serializeVfxQueue({ active: rankUp, pending: [rankUp] });
    const restored = parsePersistedVfxQueue(raw);
    expect(restored.active).toBeNull();
    expect(restored.pending).toHaveLength(1);
    expect(restored.pending[0]).toMatchObject({ kind: "level_up", newRank: "D" });
  });

  it("ignores corrupt storage", () => {
    expect(parsePersistedVfxQueue("not json")).toEqual({ active: null, pending: [] });
    expect(parsePersistedVfxQueue(null)).toEqual({ active: null, pending: [] });
  });
});
