/**
 * V2 Penalty Quest rules for THE SYSTEM (StudyFlow v2):
 * - Missing a daily quest set creates one 30-min Penalty Quest for the next day.
 * - Ignoring it costs 100 gold base (modified by hunter_coat -20%, Iron -50%,
 *   Tank -20%, Discipline -3%/level).
 * - Unified weekly skip: max 1 skip per local calendar week combined across
 *   shadow_armor, tank, and bellion.
 * - Penalties NEVER remove XP, level, or rank.
 */

import { PENALTY_BALANCE } from "../balance";
import type { PendingPenaltyQuest, SystemSaveV2 } from "../save-schema";
import {
  calculatePenaltyIgnoreCost,
  getAvailableWeeklyPenaltySkip,
  type PenaltyIgnoreCostBreakdown,
  type PenaltySkipSource,
} from "./modifiers";
import { applyGoldSpend } from "./progression";
import { assertValidTimestamp, getLocalDateParts, type TimeContext } from "./time";

export function hasActivePenaltyQuest(save: SystemSaveV2): boolean {
  return (
    save.pendingPenaltyQuest !== null &&
    save.pendingPenaltyQuest.resolvedAt === null &&
    save.pendingPenaltyQuest.ignoredAt === null
  );
}

function recordSkipTimestamp(
  save: SystemSaveV2,
  skipSource: PenaltySkipSource,
  nowMs: number,
): SystemSaveV2 {
  return {
    ...save,
    updatedAt: nowMs,
    progress: {
      ...save.progress,
      shadowArmorSkipUsedAt:
        skipSource === "shadow_armor" ? nowMs : save.progress.shadowArmorSkipUsedAt,
      tankPenaltySkipUsedAt:
        skipSource === "tank" || skipSource === "bellion"
          ? nowMs
          : save.progress.tankPenaltySkipUsedAt,
    },
  };
}

export type TriggerPenaltyResult =
  | {
      outcome: "already_pending";
      save: SystemSaveV2;
      penaltyQuest: PendingPenaltyQuest;
    }
  | {
      outcome: "skipped";
      skipSource: PenaltySkipSource;
      save: SystemSaveV2;
      penaltyQuest: null;
    }
  | {
      outcome: "created";
      skipSource: null;
      save: SystemSaveV2;
      penaltyQuest: PendingPenaltyQuest;
    };

export function triggerMissedDailyQuestSetPenalty(
  save: SystemSaveV2,
  nowMs: number,
  tz?: TimeContext,
): TriggerPenaltyResult {
  const safeNow = assertValidTimestamp(nowMs);
  if (hasActivePenaltyQuest(save)) {
    return {
      outcome: "already_pending",
      save,
      penaltyQuest: save.pendingPenaltyQuest!,
    };
  }

  const skipSource = getAvailableWeeklyPenaltySkip(save, safeNow, tz);
  if (skipSource !== null) {
    return {
      outcome: "skipped",
      skipSource,
      save: recordSkipTimestamp(save, skipSource, safeNow),
      penaltyQuest: null,
    };
  }

  const { dateKey } = getLocalDateParts(safeNow, tz);
  const penaltyQuest: PendingPenaltyQuest = {
    id: `penalty_${dateKey}_${safeNow}`,
    createdAt: safeNow,
    durationMinutes: PENALTY_BALANCE.questDurationMinutes,
    resolvedAt: null,
    ignoredAt: null,
  };

  return {
    outcome: "created",
    skipSource: null,
    save: {
      ...save,
      updatedAt: safeNow,
      pendingPenaltyQuest: penaltyQuest,
    },
    penaltyQuest,
  };
}

export function completePenaltyQuest(
  save: SystemSaveV2,
  studiedMinutes: number,
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2 }
  | {
      ok: false;
      reason: "NO_ACTIVE_PENALTY" | "INSUFFICIENT_DURATION";
      requiredMinutes?: number;
      studiedMinutes?: number;
    } {
  const safeNow = assertValidTimestamp(nowMs);
  if (!hasActivePenaltyQuest(save)) {
    return { ok: false, reason: "NO_ACTIVE_PENALTY" };
  }

  const quest = save.pendingPenaltyQuest!;
  const safeStudied =
    typeof studiedMinutes === "number" && Number.isFinite(studiedMinutes)
      ? Math.max(0, Math.floor(studiedMinutes))
      : 0;

  if (safeStudied < quest.durationMinutes) {
    return {
      ok: false,
      reason: "INSUFFICIENT_DURATION",
      requiredMinutes: quest.durationMinutes,
      studiedMinutes: safeStudied,
    };
  }

  return {
    ok: true,
    save: {
      ...save,
      updatedAt: safeNow,
      pendingPenaltyQuest: {
        ...quest,
        resolvedAt: safeNow,
      },
    },
  };
}

export function ignorePenaltyQuest(
  save: SystemSaveV2,
  nowMs: number,
  tz?: TimeContext,
):
  | {
      ok: true;
      save: SystemSaveV2;
      skipped: boolean;
      skipSource: PenaltySkipSource | null;
      goldCharged: number;
      breakdown: PenaltyIgnoreCostBreakdown;
    }
  | { ok: false; reason: "NO_ACTIVE_PENALTY" } {
  const safeNow = assertValidTimestamp(nowMs);
  if (!hasActivePenaltyQuest(save)) {
    return { ok: false, reason: "NO_ACTIVE_PENALTY" };
  }

  const quest = save.pendingPenaltyQuest!;
  const breakdown = calculatePenaltyIgnoreCost(save, safeNow, tz);

  if (breakdown.willSkip && breakdown.skipSource !== null) {
    const skippedSave = recordSkipTimestamp(save, breakdown.skipSource, safeNow);
    return {
      ok: true,
      save: {
        ...skippedSave,
        pendingPenaltyQuest: {
          ...quest,
          resolvedAt: safeNow,
        },
      },
      skipped: true,
      skipSource: breakdown.skipSource,
      goldCharged: 0,
      breakdown,
    };
  }

  const goldCharged = Math.min(save.player.gold, breakdown.finalCost);
  let nextSave = save;
  if (goldCharged > 0) {
    const spendResult = applyGoldSpend(
      save,
      goldCharged,
      "penalty_ignored",
      safeNow,
      {
        refId: quest.id,
        note: `Ignored penalty quest (computed cost ${breakdown.finalCost}g, charged ${goldCharged}g)`,
      },
    );
    if (spendResult.ok) {
      nextSave = spendResult.save;
    }
  }

  return {
    ok: true,
    save: {
      ...nextSave,
      updatedAt: safeNow,
      pendingPenaltyQuest: {
        ...quest,
        ignoredAt: safeNow,
      },
    },
    skipped: false,
    skipSource: null,
    goldCharged,
    breakdown,
  };
}
