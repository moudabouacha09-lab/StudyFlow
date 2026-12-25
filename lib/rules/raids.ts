/**
 * Pure Boss Raid rules from SPEC-v2 §3.3:
 * - A raid represents an exam (module, date, target study minutes).
 * - Gate minutes on that module deal damage.
 * - Clearing before the exam date grants 300 gold and a trophy (once per raid).
 * - Missing the exam date costs nothing (no XP, gold, level, or rank loss).
 */

import { BOSS_RAID_BALANCE } from "../balance";
import { appendLedgerEntry, createLedgerEntry } from "../ledger";
import type { BossRaid, BossTrophyV2, SystemSaveV2 } from "../save-schema";
import { assertValidTimestamp } from "./time";

function normalizeModuleName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function createBossRaid(
  save: SystemSaveV2,
  input: {
    id: string;
    moduleId: string;
    moduleName: string;
    title?: string;
    examDateMs: number;
    targetMinutes: number;
  },
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2; raid: BossRaid }
  | {
      ok: false;
      reason:
        | "INVALID_ID"
        | "INVALID_MODULE"
        | "INVALID_TARGET_MINUTES"
        | "INVALID_EXAM_DATE"
        | "DUPLICATE_RAID_ID";
    } {
  const safeNow = assertValidTimestamp(nowMs);
  const id = input.id.trim();
  const moduleId = input.moduleId.trim();
  const moduleName = input.moduleName.trim();
  if (!id) {
    return { ok: false, reason: "INVALID_ID" };
  }
  if (!moduleId || !moduleName) {
    return { ok: false, reason: "INVALID_MODULE" };
  }
  if (
    typeof input.targetMinutes !== "number" ||
    !Number.isInteger(input.targetMinutes) ||
    input.targetMinutes <= 0
  ) {
    return { ok: false, reason: "INVALID_TARGET_MINUTES" };
  }
  if (
    typeof input.examDateMs !== "number" ||
    !Number.isFinite(input.examDateMs) ||
    input.examDateMs <= safeNow
  ) {
    return { ok: false, reason: "INVALID_EXAM_DATE" };
  }

  const existingRaids = save.progress.bossRaids ?? [];
  if (existingRaids.some((raid) => raid.id === id)) {
    return { ok: false, reason: "DUPLICATE_RAID_ID" };
  }

  const raid: BossRaid = {
    id,
    moduleId,
    moduleName,
    title: input.title?.trim() || `${moduleName} Exam Raid`,
    examDateMs: Math.floor(input.examDateMs),
    targetMinutes: input.targetMinutes,
    damageMinutes: 0,
    status: "active",
    createdAt: safeNow,
    clearedAt: null,
    rewardSourceId: `boss_raid_clear:${id}`,
  };

  return {
    ok: true,
    save: {
      ...save,
      updatedAt: safeNow,
      progress: {
        ...save.progress,
        bossRaids: [...existingRaids, raid],
      },
    },
    raid,
  };
}

export type RaidDamageResult = {
  save: SystemSaveV2;
  damagedRaidIds: string[];
  clearedRaids: BossRaid[];
  goldAwarded: number;
  trophiesAdded: BossTrophyV2[];
};

export function applyGateDamageToRaids(
  save: SystemSaveV2,
  input: {
    moduleId?: string;
    moduleName?: string;
    gateMinutes: number;
  },
  nowMs: number,
): RaidDamageResult {
  const safeNow = assertValidTimestamp(nowMs);
  const damage =
    typeof input.gateMinutes === "number" && Number.isFinite(input.gateMinutes)
      ? Math.max(0, Math.floor(input.gateMinutes))
      : 0;
  const existingRaids = save.progress.bossRaids ?? [];
  if (damage === 0 || existingRaids.length === 0) {
    return {
      save,
      damagedRaidIds: [],
      clearedRaids: [],
      goldAwarded: 0,
      trophiesAdded: [],
    };
  }

  const moduleId = input.moduleId?.trim() || null;
  const normalizedName = input.moduleName ? normalizeModuleName(input.moduleName) : null;
  if (!moduleId && !normalizedName) {
    return {
      save,
      damagedRaidIds: [],
      clearedRaids: [],
      goldAwarded: 0,
      trophiesAdded: [],
    };
  }

  const damagedRaidIds: string[] = [];
  const clearedRaids: BossRaid[] = [];
  const trophiesAdded: BossTrophyV2[] = [];
  let goldAwarded = 0;
  let ledger = save.ledger;
  const claimedSourceIds = [...(save.progress.claimedSourceIds ?? [])];
  const claimedSet = new Set(claimedSourceIds);

  const nextRaids = existingRaids.map((raid) => {
    if (raid.archived || raid.status !== "active" || safeNow >= raid.examDateMs) {
      return raid;
    }

    const matchesModule = moduleId
      ? raid.moduleId === moduleId
      : normalizedName !== null && normalizeModuleName(raid.moduleName) === normalizedName;
    if (!matchesModule) {
      return raid;
    }

    damagedRaidIds.push(raid.id);
    const nextDamage = raid.damageMinutes + damage;
    if (nextDamage < raid.targetMinutes) {
      return { ...raid, damageMinutes: nextDamage };
    }

    const clearedRaid: BossRaid = {
      ...raid,
      damageMinutes: nextDamage,
      status: "cleared",
      clearedAt: safeNow,
    };
    clearedRaids.push(clearedRaid);

    if (!claimedSet.has(raid.rewardSourceId)) {
      claimedSet.add(raid.rewardSourceId);
      claimedSourceIds.push(raid.rewardSourceId);

      const entryId = `ldg_gold_boss_raid_clear_${safeNow}_${ledger.length + 1}`;
      const goldEntry = createLedgerEntry({
        id: entryId,
        currency: "gold",
        source: "boss_raid_clear",
        amount: BOSS_RAID_BALANCE.clearGoldReward,
        time: safeNow,
        sourceId: raid.rewardSourceId,
        refId: raid.id,
        note: `Boss Raid cleared: ${raid.title}`,
      });
      ledger = appendLedgerEntry(ledger, goldEntry);
      goldAwarded += BOSS_RAID_BALANCE.clearGoldReward;

      trophiesAdded.push({
        id: `raid_trophy_${raid.id}`,
        bossName: raid.title,
        subject: raid.moduleName,
        defeatedAt: safeNow,
        timeTakenSeconds: nextDamage * 60,
      });
    }

    return clearedRaid;
  });

  if (damagedRaidIds.length === 0) {
    return {
      save,
      damagedRaidIds,
      clearedRaids,
      goldAwarded,
      trophiesAdded,
    };
  }

  return {
    save: {
      ...save,
      updatedAt: safeNow,
      player: {
        ...save.player,
        gold: save.player.gold + goldAwarded,
      },
      progress: {
        ...save.progress,
        bossRaids: nextRaids,
        claimedSourceIds,
        totalBossesDefeated: save.progress.totalBossesDefeated + trophiesAdded.length,
        bossTrophies:
          trophiesAdded.length > 0
            ? [...save.progress.bossTrophies, ...trophiesAdded]
            : save.progress.bossTrophies,
      },
      ledger,
    },
    damagedRaidIds,
    clearedRaids,
    goldAwarded,
    trophiesAdded,
  };
}

/**
 * Transitions overdue active raids to "missed" with zero penalty.
 */
export function evaluateExpiredRaids(
  save: SystemSaveV2,
  nowMs: number,
): { save: SystemSaveV2; missedRaidIds: string[] } {
  const safeNow = assertValidTimestamp(nowMs);
  const existingRaids = save.progress.bossRaids ?? [];
  if (existingRaids.length === 0) {
    return { save, missedRaidIds: [] };
  }

  const missedRaidIds: string[] = [];
  const nextRaids = existingRaids.map((raid) => {
    if (
      !raid.archived &&
      raid.status === "active" &&
      safeNow >= raid.examDateMs &&
      raid.damageMinutes < raid.targetMinutes
    ) {
      missedRaidIds.push(raid.id);
      return { ...raid, status: "missed" as const };
    }
    return raid;
  });

  if (missedRaidIds.length === 0) {
    return { save, missedRaidIds };
  }

  return {
    save: {
      ...save,
      updatedAt: safeNow,
      progress: {
        ...save.progress,
        bossRaids: nextRaids,
      },
    },
    missedRaidIds,
  };
}

export function updateBossRaid(
  save: SystemSaveV2,
  raidId: string,
  patch: { title?: string; examDateMs?: number; targetMinutes?: number },
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2; raid: BossRaid }
  | {
      ok: false;
      reason:
        | "NOT_FOUND"
        | "RAID_NOT_ACTIVE"
        | "INVALID_TITLE"
        | "INVALID_TARGET_MINUTES"
        | "INVALID_EXAM_DATE";
    } {
  const safeNow = assertValidTimestamp(nowMs);
  const existingRaids = save.progress.bossRaids ?? [];
  const idx = existingRaids.findIndex((r) => r.id === raidId);
  if (idx < 0) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  const current = existingRaids[idx];
  if (current.status !== "active") {
    return { ok: false, reason: "RAID_NOT_ACTIVE" };
  }

  let nextTitle = current.title;
  if (patch.title !== undefined) {
    const trimmed = patch.title.trim();
    if (!trimmed) {
      return { ok: false, reason: "INVALID_TITLE" };
    }
    nextTitle = trimmed;
  }

  let nextTarget = current.targetMinutes;
  if (patch.targetMinutes !== undefined) {
    if (
      typeof patch.targetMinutes !== "number" ||
      !Number.isInteger(patch.targetMinutes) ||
      patch.targetMinutes <= 0
    ) {
      return { ok: false, reason: "INVALID_TARGET_MINUTES" };
    }
    nextTarget = patch.targetMinutes;
  }

  let nextExamDate = current.examDateMs;
  if (patch.examDateMs !== undefined) {
    if (
      typeof patch.examDateMs !== "number" ||
      !Number.isFinite(patch.examDateMs) ||
      patch.examDateMs <= safeNow
    ) {
      return { ok: false, reason: "INVALID_EXAM_DATE" };
    }
    nextExamDate = Math.floor(patch.examDateMs);
  }

  const updated: BossRaid = {
    ...current,
    title: nextTitle,
    targetMinutes: nextTarget,
    examDateMs: nextExamDate,
  };
  const nextRaids = [...existingRaids];
  nextRaids[idx] = updated;

  return {
    ok: true,
    raid: updated,
    save: {
      ...save,
      updatedAt: safeNow,
      progress: {
        ...save.progress,
        bossRaids: nextRaids,
      },
    },
  };
}

export function setBossRaidArchived(
  save: SystemSaveV2,
  raidId: string,
  archived: boolean,
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2; raid: BossRaid }
  | { ok: false; reason: "NOT_FOUND" } {
  const safeNow = assertValidTimestamp(nowMs);
  const existingRaids = save.progress.bossRaids ?? [];
  const idx = existingRaids.findIndex((r) => r.id === raidId);
  if (idx < 0) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  const updated: BossRaid = { ...existingRaids[idx], archived };
  const nextRaids = [...existingRaids];
  nextRaids[idx] = updated;
  return {
    ok: true,
    raid: updated,
    save: {
      ...save,
      updatedAt: safeNow,
      progress: {
        ...save.progress,
        bossRaids: nextRaids,
      },
    },
  };
}

export function removeBossRaid(
  save: SystemSaveV2,
  raidId: string,
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2 }
  | { ok: false; reason: "NOT_FOUND" | "CANNOT_REMOVE_DAMAGED_OR_SETTLED" } {
  const safeNow = assertValidTimestamp(nowMs);
  const existingRaids = save.progress.bossRaids ?? [];
  const target = existingRaids.find((r) => r.id === raidId);
  if (!target) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  if (target.status !== "active" || target.damageMinutes > 0) {
    return { ok: false, reason: "CANNOT_REMOVE_DAMAGED_OR_SETTLED" };
  }
  return {
    ok: true,
    save: {
      ...save,
      updatedAt: safeNow,
      progress: {
        ...save.progress,
        bossRaids: existingRaids.filter((r) => r.id !== raidId),
      },
    },
  };
}
