/**
 * Append-only timestamped audit & undo ledger for every XP and gold change.
 * Undo is non-destructive: it appends a reversal entry linked via `reversesEntryId`.
 */

export type LedgerCurrency = "xp" | "gold";

export const LEDGER_SOURCES = [
  "v1_migration_opening",
  "study_session",
  "gate_clear",
  "gate_retreat",
  "red_gate_clear",
  "boss_raid_clear",
  "daily_quest_set",
  "weekly_quest",
  "quest",
  "habit",
  "level_up",
  "streak_bonus",
  "shop_purchase",
  "shadow_arise",
  "custom_reward_purchase",
  "penalty_ignored",
  "gatekeeper_pass",
  "manual_adjustment",
  "undo",
] as const;

export type LedgerSource = (typeof LEDGER_SOURCES)[number];

export type LedgerEntry = {
  id: string;
  currency: LedgerCurrency;
  source: LedgerSource;
  amount: number;
  time: number;
  sourceId?: string;
  refId?: string;
  note?: string;
  reversesEntryId?: string;
};

export type LedgerAuditResult = {
  ok: boolean;
  computedXP: number;
  computedGold: number;
  xpDrift: number;
  goldDrift: number;
  entryCount: number;
};

export type UndoLedgerResult =
  | {
      ok: true;
      ledger: LedgerEntry[];
      reversalEntry: LedgerEntry;
      nextCurrencyTotal: number;
    }
  | {
      ok: false;
      reason:
        | "NOT_FOUND"
        | "ALREADY_UNDONE"
        | "CANNOT_UNDO_REVERSAL"
        | "NEGATIVE_BALANCE"
        | "INVALID_TIME";
    };

const LEDGER_SOURCE_SET = new Set<string>(LEDGER_SOURCES);

let ledgerIdCounter = 0;

function generateLedgerId(currency: LedgerCurrency, source: LedgerSource, time: number): string {
  ledgerIdCounter += 1;
  return `ldg_${currency}_${source}_${time}_${ledgerIdCounter}`;
}

export function validateLedgerEntry(
  raw: unknown,
): { ok: true; entry: LedgerEntry } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Ledger entry must be a plain object." };
  }
  const obj = raw as Record<string, unknown>;

  if (typeof obj.id !== "string" || obj.id.trim().length === 0) {
    return { ok: false, error: "Ledger entry id must be a non-empty string." };
  }
  if (obj.currency !== "xp" && obj.currency !== "gold") {
    return { ok: false, error: `Invalid ledger currency: ${String(obj.currency)}` };
  }
  if (typeof obj.source !== "string" || !LEDGER_SOURCE_SET.has(obj.source)) {
    return { ok: false, error: `Invalid ledger source: ${String(obj.source)}` };
  }
  if (typeof obj.amount !== "number" || !Number.isFinite(obj.amount) || !Number.isInteger(obj.amount)) {
    return { ok: false, error: "Ledger entry amount must be a finite integer." };
  }
  if (
    typeof obj.time !== "number" ||
    !Number.isFinite(obj.time) ||
    !Number.isInteger(obj.time) ||
    obj.time < 0
  ) {
    return { ok: false, error: "Ledger entry time must be a non-negative integer epoch ms." };
  }
  if (obj.sourceId !== undefined && (typeof obj.sourceId !== "string" || obj.sourceId.trim().length === 0)) {
    return { ok: false, error: "Ledger entry sourceId must be a non-empty string when present." };
  }
  if (obj.refId !== undefined && typeof obj.refId !== "string") {
    return { ok: false, error: "Ledger entry refId must be a string when present." };
  }
  if (obj.note !== undefined && typeof obj.note !== "string") {
    return { ok: false, error: "Ledger entry note must be a string when present." };
  }
  if (obj.reversesEntryId !== undefined) {
    if (typeof obj.reversesEntryId !== "string" || obj.reversesEntryId.trim().length === 0) {
      return { ok: false, error: "Ledger entry reversesEntryId must be a non-empty string." };
    }
    if (obj.source !== "undo") {
      return { ok: false, error: "Only undo entries may set reversesEntryId." };
    }
  }
  if (obj.source === "undo" && !obj.reversesEntryId) {
    return { ok: false, error: "Undo entries must specify reversesEntryId." };
  }

  const entry: LedgerEntry = {
    id: obj.id,
    currency: obj.currency,
    source: obj.source as LedgerSource,
    amount: obj.amount,
    time: obj.time,
  };
  if (obj.sourceId !== undefined) entry.sourceId = obj.sourceId;
  if (obj.refId !== undefined) entry.refId = obj.refId;
  if (obj.note !== undefined) entry.note = obj.note;
  if (obj.reversesEntryId !== undefined) entry.reversesEntryId = obj.reversesEntryId;

  return { ok: true, entry };
}

export function createLedgerEntry(
  input: Omit<LedgerEntry, "id"> & { id?: string },
): LedgerEntry {
  const id = input.id ?? generateLedgerId(input.currency, input.source, input.time);
  const result = validateLedgerEntry({ ...input, id });
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.entry;
}

export function appendLedgerEntry(
  ledger: readonly LedgerEntry[],
  entry: LedgerEntry,
): LedgerEntry[] {
  const validation = validateLedgerEntry(entry);
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  if (ledger.some((existing) => existing.id === validation.entry.id)) {
    throw new Error(`Duplicate ledger entry id: ${validation.entry.id}`);
  }
  return [...ledger, validation.entry];
}

export function sumLedger(
  ledger: readonly LedgerEntry[],
  currency: LedgerCurrency,
): number {
  let total = 0;
  for (const entry of ledger) {
    if (entry.currency === currency) {
      total += entry.amount;
    }
  }
  return total;
}

export function auditLedgerTotals(
  ledger: readonly LedgerEntry[],
  expectedTotalXP: number,
  expectedGold: number,
): LedgerAuditResult {
  const computedXP = sumLedger(ledger, "xp");
  const computedGold = sumLedger(ledger, "gold");
  const xpDrift = expectedTotalXP - computedXP;
  const goldDrift = expectedGold - computedGold;

  return {
    ok: xpDrift === 0 && goldDrift === 0,
    computedXP,
    computedGold,
    xpDrift,
    goldDrift,
    entryCount: ledger.length,
  };
}

export function isEntryUndone(
  ledger: readonly LedgerEntry[],
  entryId: string,
): boolean {
  return ledger.some(
    (entry) => entry.source === "undo" && entry.reversesEntryId === entryId,
  );
}

export function undoLedgerEntry(
  ledger: readonly LedgerEntry[],
  targetEntryId: string,
  nowMs: number,
  options?: {
    undoEntryId?: string;
    allowNegativeBalance?: boolean;
    note?: string;
  },
): UndoLedgerResult {
  if (!Number.isFinite(nowMs) || !Number.isInteger(nowMs) || nowMs < 0) {
    return { ok: false, reason: "INVALID_TIME" };
  }

  const target = ledger.find((entry) => entry.id === targetEntryId);
  if (!target) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  if (target.source === "undo") {
    return { ok: false, reason: "CANNOT_UNDO_REVERSAL" };
  }
  if (isEntryUndone(ledger, targetEntryId)) {
    return { ok: false, reason: "ALREADY_UNDONE" };
  }

  const currentTotal = sumLedger(ledger, target.currency);
  const nextCurrencyTotal = currentTotal - target.amount;
  const allowNegative = options?.allowNegativeBalance ?? false;
  if (!allowNegative && nextCurrencyTotal < 0) {
    return { ok: false, reason: "NEGATIVE_BALANCE" };
  }

  const reversalEntry = createLedgerEntry({
    id: options?.undoEntryId ?? `undo_${target.id}_${nowMs}`,
    currency: target.currency,
    source: "undo",
    amount: -target.amount,
    time: nowMs,
    refId: target.refId,
    note: options?.note ?? `Reversal of ${target.id}`,
    reversesEntryId: target.id,
  });

  const nextLedger = appendLedgerEntry(ledger, reversalEntry);
  return {
    ok: true,
    ledger: nextLedger,
    reversalEntry,
    nextCurrencyTotal,
  };
}
