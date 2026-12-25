import { describe, expect, it } from "vitest";

import { computeLevelState } from "../lib/balance";
import { createDefaultHunterProfile, SHADOW_ARMY_DEFINITIONS } from "../lib/hunter-system";
import { auditLedgerTotals } from "../lib/ledger";
import {
  migrateStorageFromV1,
  migrateV1ProfileToV2,
  restoreV1Backup,
  type KeyValueStorage,
} from "../lib/migration";
import {
  V1_HUNTER_STORAGE_KEY,
  V1_LATEST_BACKUP_META_KEY,
  V2_SYSTEM_SAVE_STORAGE_KEY,
  validateSystemSaveV2,
} from "../lib/save-schema";

class MemoryStorage implements KeyValueStorage {
  public readonly store = new Map<string, string>();
  public readonly writeLog: string[] = [];
  public readonly readLog: string[] = [];
  public failOnKeyPrefix: string | null = null;

  async getItem(key: string): Promise<string | null> {
    this.readLog.push(key);
    return this.store.get(key) ?? null;
  }

  async setItem(key: string, value: string): Promise<void> {
    if (this.failOnKeyPrefix && key.startsWith(this.failOnKeyPrefix)) {
      throw new Error(`Simulated storage write failure for ${key}`);
    }
    this.writeLog.push(key);
    this.store.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    this.store.delete(key);
  }
}

function createRealisticV1Profile() {
  return {
    rank: "B",
    totalXP: 14500,
    coins: 2450,
    currentLevelXP: 7500,
    streak: 9,
    lastStudyDate: "2026-05-17",
    dailyXPEarned: 210,
    dailyXPResetDate: "2026-05-18",
    penalties: 2,
    weeklyBossDefeated: true,
    bossWeekResetDate: "2026-05-18",
    unlockedEquipment: [
      "wooden_sword",
      "hunter_coat",
      "system_watch",
      "iron_blade",
      "shadow_dagger",
      "shadow_armor",
      "elixir_of_focus",
      "ruler_sword",
      "monarch_robe",
      "shadow_monarch_blade",
    ],
    equippedWeapon: "shadow_monarch_blade",
    equippedArmor: "monarch_robe",
    equippedArtifact: "elixir_of_focus",
    bossTrophies: [
      {
        id: "red-gate-2026-05-10-trophy",
        bossName: "وحش الرياضيات 📐",
        subject: "Maths",
        defeatedAt: "2026-05-10T18:30:00.000Z",
        timeTakenSeconds: 9800,
        weekKey: "2026-05-10",
      },
    ],
    dailyMissions: [
      {
        id: "bac-plan-2026-05-18-0",
        kind: "daily",
        title: "الرياضيات: دوال (صباح)",
        subject: "Maths",
        xp: 70,
        coins: 30,
        completedAt: "2026-05-18T07:15:00.000Z",
        xpAwarded: true,
        editable: true,
        icon: "📐",
        accentColor: "#d69e2e",
        event: "maths",
        source: "auto",
        sourceTaskId: null,
        userEdited: false,
      },
    ],
    weeklyMissions: [],
    achievements: ["first_spark", "unstoppable_week", "hunter_b_rank"],
    suppressedAchievements: [],
    stats: {
      totalMissions: 42,
      totalBossesDefeated: 5,
      bestStreak: 14,
      totalPenalties: 2,
      earlyMorningCount: 6,
      dailyMissionsCompleted: 37,
      weeklyMissionsCompleted: 5,
      bacTopicsCompleted: 11,
      fullClearanceStreak: 4,
      lastFullClearanceDate: "2026-05-17",
      allSubjectProgressReady: false,
    },
    missionsLastReset: "2026-05-18",
    weeklyLastReset: "2026-05-18",
    bossBattle: {
      id: "red-gate-2026-05-18",
      weekKey: "2026-05-18",
      cycleIndex: 1,
      name: "تنين الفيزياء ⚡",
      subject: "Physics",
      rewardXP: 400,
      durationSeconds: 10800,
      availableFrom: "2026-05-18",
      availableUntil: "2026-05-19T23:59:59.999Z",
      startedAt: null,
      endsAt: null,
      defeated: false,
      defeatedAt: null,
      timeTakenSeconds: null,
      missedPenaltyApplied: false,
    },
    claimedBonuses: ["full-clearance-2026-05-17"],
    claimedAchievementRewards: ["first_spark", "unstoppable_week"],
    penaltyHistory: [
      {
        id: "penalty-2026-05-01-daily",
        date: "2026-05-01",
        xpDeducted: 200,
        reason: "daily",
        rankBefore: "C",
        rankAfter: "C",
        skippedByArmor: false,
      },
    ],
    shadowArmorSkipWeek: "2026-05-11",
    tankSkipWeek: "2026-05-04",
    shadowArmy: SHADOW_ARMY_DEFINITIONS.map((def) => {
      const arisen = ["kasaka", "iron", "greed"].includes(def.id);
      return {
        ...def,
        arisen,
        arisenAt: arisen ? "2026-05-12T20:00:00.000Z" : null,
      };
    }),
    skills: [
      { id: "focus", level: 4, maxLevel: 10 },
      { id: "memory", level: 2, maxLevel: 10 },
      { id: "speed_reading", level: 3, maxLevel: 10 },
      { id: "discipline", level: 1, maxLevel: 10 },
      { id: "consistency", level: 5, maxLevel: 10 },
      { id: "endurance", level: 2, maxLevel: 10 },
    ],
    skillPoints: 6,
    legendaryWeapons: ["knight_killer", "kamish_wrath"],
    equippedLegendary: "kamish_wrath",
    extraGates: [],
    dailyGateRollDate: "Mon May 18 2026",
    lastPenaltyShownDate: "Mon May 18 2026",
    // Fields added in commits 9eee674 / 3d7035e
    lastFullyCompletedDate: "2026-05-17",
    shadowMonarchAwakeningShown: false,
  };
}

describe("backup-first v1 to v2 migration", () => {
  const NOW = Date.parse("2026-12-25T10:00:00.000Z");

  it("backs up raw v1 strictly before writing v2 and preserves XP, coins, and owned items", async () => {
    const storage = new MemoryStorage();
    const rawV1Json = JSON.stringify(createRealisticV1Profile());
    storage.store.set(V1_HUNTER_STORAGE_KEY, rawV1Json);

    const result = await migrateStorageFromV1(storage, { nowMs: NOW });

    expect(result.status).toBe("migrated");
    if (result.status !== "migrated") return;

    // Backup must happen strictly before v2 write
    const backupWriteIndex = storage.writeLog.indexOf(result.backupKey);
    const v2WriteIndex = storage.writeLog.indexOf(V2_SYSTEM_SAVE_STORAGE_KEY);
    expect(backupWriteIndex).toBeGreaterThanOrEqual(0);
    expect(v2WriteIndex).toBeGreaterThan(backupWriteIndex);

    // Raw v1 backup is byte-for-byte verbatim, original key untouched
    expect(storage.store.get(result.backupKey)).toBe(rawV1Json);
    expect(storage.store.get(V1_HUNTER_STORAGE_KEY)).toBe(rawV1Json);
    expect(storage.store.get(V1_LATEST_BACKUP_META_KEY)).toBeTruthy();

    // Preserved economy and recomputed level/rank
    const expectedLevel = computeLevelState(14500);
    expect(result.save.player.totalXP).toBe(14500);
    expect(result.save.player.gold).toBe(2450);
    expect(result.save.player.level).toBe(expectedLevel.level);
    expect(result.save.player.level).toBe(23);
    expect(result.save.player.rank).toBe("C");
    expect(result.save.player.streak).toBe(9);
    expect(result.save.player.bestStreak).toBe(14);
    expect(result.save.player.lastStudyAt).toBe(Date.parse("2026-05-17T00:00:00.000Z"));

    // Owned items, shadows, skills survive
    expect(result.save.inventory.ownedEquipmentIds).toHaveLength(10);
    expect(result.save.inventory.ownedLegendaryIds).toEqual(["knight_killer", "kamish_wrath"]);
    expect(result.save.inventory.arisenShadowIds).toEqual(["kasaka", "iron", "greed"]);
    expect(result.save.inventory.equippedWeaponId).toBe("kamish_wrath");
    expect(result.save.inventory.equippedArmorId).toBe("monarch_robe");
    expect(result.save.inventory.equippedArtifactId).toBe("elixir_of_focus");
    expect(result.save.inventory.equippedShadowId).toBe("greed");
    expect(result.save.inventory.skills).toEqual({
      focus: 4,
      memory: 2,
      speed_reading: 3,
      discipline: 1,
      consistency: 5,
      endurance: 2,
    });
    expect(result.save.inventory.skillPoints).toBe(6);

    // Progress & trophies
    expect(result.save.progress.totalBossesDefeated).toBe(5);
    expect(result.save.progress.totalMissionsCompleted).toBe(42);
    expect(result.save.progress.bossTrophies).toHaveLength(1);
    expect(result.save.progress.bossTrophies[0].defeatedAt).toBe(
      Date.parse("2026-05-10T18:30:00.000Z"),
    );
    expect(result.save.progress.achievements).toEqual([
      "first_spark",
      "unstoppable_week",
      "hunter_b_rank",
    ]);

    // Ledger audit = zero drift
    expect(auditLedgerTotals(result.save.ledger, 14500, 2450)).toEqual({
      ok: true,
      computedXP: 14500,
      computedGold: 2450,
      xpDrift: 0,
      goldDrift: 0,
      entryCount: 2,
    });

    // Warnings surface multi-shadow and dual-weapon conflicts
    expect(result.warnings.some((w) => w.includes("equippedWeapon"))).toBe(true);
    expect(result.warnings.some((w) => w.includes("arisen shadows"))).toBe(true);

    // Full schema validation passes on persisted JSON
    const persisted = JSON.parse(storage.store.get(V2_SYSTEM_SAVE_STORAGE_KEY) ?? "null");
    expect(validateSystemSaveV2(persisted).ok).toBe(true);
  });

  it("migrates a fresh default v1 profile produced by createDefaultHunterProfile()", () => {
    const v1Default = createDefaultHunterProfile(new Date(NOW));
    const { save, warnings } = migrateV1ProfileToV2(v1Default, { nowMs: NOW });

    expect(save.player.totalXP).toBe(0);
    expect(save.player.gold).toBe(0);
    expect(save.player.level).toBe(1);
    expect(save.player.rank).toBe("E");
    expect(save.ledger).toEqual([]);
    expect(warnings).toEqual([]);
    expect(validateSystemSaveV2(save).ok).toBe(true);
  });

  it("recomputes Shadow Monarch and SSS boundary levels accurately", () => {
    const sss = migrateV1ProfileToV2({ totalXP: 362949, coins: 0 }, { nowMs: NOW }).save;
    expect(sss.player.level).toBe(119);
    expect(sss.player.rank).toBe("SSS");

    const monarch = migrateV1ProfileToV2({ totalXP: 362950, coins: 500 }, { nowMs: NOW }).save;
    expect(monarch.player.level).toBe(120);
    expect(monarch.player.rank).toBe("SHADOW MONARCH");
    expect(auditLedgerTotals(monarch.ledger, 362950, 500).ok).toBe(true);
  });

  it("is idempotent on subsequent launches", async () => {
    const storage = new MemoryStorage();
    storage.store.set(V1_HUNTER_STORAGE_KEY, JSON.stringify(createRealisticV1Profile()));

    const first = await migrateStorageFromV1(storage, { nowMs: NOW });
    expect(first.status).toBe("migrated");
    const writesAfterFirst = storage.writeLog.length;

    const second = await migrateStorageFromV1(storage, { nowMs: NOW + 60_000 });
    expect(second.status).toBe("already_v2");
    expect(storage.writeLog.length).toBe(writesAfterFirst);
    if (second.status === "already_v2") {
      expect(second.save.ledger.length).toBe(2);
    }
  });

  it("aborts without writing v2 when backup write fails", async () => {
    const storage = new MemoryStorage();
    storage.store.set(V1_HUNTER_STORAGE_KEY, JSON.stringify(createRealisticV1Profile()));
    storage.failOnKeyPrefix = "hunterProfile_backup_v1_";

    await expect(migrateStorageFromV1(storage, { nowMs: NOW })).rejects.toThrow(
      /Simulated storage write failure/,
    );
    expect(storage.store.has(V2_SYSTEM_SAVE_STORAGE_KEY)).toBe(false);
  });

  it("backs up corrupt v1 JSON verbatim and refuses to write v2", async () => {
    const storage = new MemoryStorage();
    const corrupt = "{broken json";
    storage.store.set(V1_HUNTER_STORAGE_KEY, corrupt);

    const result = await migrateStorageFromV1(storage, { nowMs: NOW });
    expect(result.status).toBe("corrupt_v1_backed_up");
    if (result.status !== "corrupt_v1_backed_up") return;

    expect(storage.store.get(result.backupKey)).toBe(corrupt);
    expect(storage.store.get(V1_HUNTER_STORAGE_KEY)).toBe(corrupt);
    expect(storage.store.has(V2_SYSTEM_SAVE_STORAGE_KEY)).toBe(false);
  });

  it("restores raw v1 from backup metadata", async () => {
    const storage = new MemoryStorage();
    const original = JSON.stringify(createRealisticV1Profile());
    storage.store.set(V1_HUNTER_STORAGE_KEY, original);

    const migrated = await migrateStorageFromV1(storage, { nowMs: NOW });
    expect(migrated.status).toBe("migrated");

    // Simulate overwritten/lost v1
    storage.store.set(V1_HUNTER_STORAGE_KEY, "{}");

    const restored = await restoreV1Backup(storage);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(storage.store.get(V1_HUNTER_STORAGE_KEY)).toBe(original);
  });
});
