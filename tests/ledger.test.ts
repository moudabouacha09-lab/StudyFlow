import { describe, expect, it } from "vitest";

import {
  appendLedgerEntry,
  auditLedgerTotals,
  createLedgerEntry,
  isEntryUndone,
  sumLedger,
  undoLedgerEntry,
  validateLedgerEntry,
  type LedgerEntry,
} from "../lib/ledger";

describe("timestamped ledger and undo", () => {
  it("appends XP and gold entries and audits zero drift", () => {
    let ledger: LedgerEntry[] = [];
    ledger = appendLedgerEntry(
      ledger,
      createLedgerEntry({
        id: "e1",
        currency: "xp",
        source: "study_session",
        amount: 120,
        time: 1_700_000_000_000,
        note: "TD Control 120m",
      }),
    );
    ledger = appendLedgerEntry(
      ledger,
      createLedgerEntry({
        id: "e2",
        currency: "gold",
        source: "gate_clear",
        amount: 120,
        time: 1_700_000_000_000,
      }),
    );
    ledger = appendLedgerEntry(
      ledger,
      createLedgerEntry({
        id: "e3",
        currency: "gold",
        source: "shop_purchase",
        amount: -80,
        time: 1_700_000_010_000,
        refId: "custom_1",
      }),
    );

    expect(sumLedger(ledger, "xp")).toBe(120);
    expect(sumLedger(ledger, "gold")).toBe(40);
    expect(auditLedgerTotals(ledger, 120, 40)).toEqual({
      ok: true,
      computedXP: 120,
      computedGold: 40,
      xpDrift: 0,
      goldDrift: 0,
      entryCount: 3,
    });

    const drifted = auditLedgerTotals(ledger, 125, 30);
    expect(drifted.ok).toBe(false);
    expect(drifted.xpDrift).toBe(5);
    expect(drifted.goldDrift).toBe(-10);
  });

  it("reverses positive and negative entries non-destructively", () => {
    let ledger: LedgerEntry[] = [];
    ledger = appendLedgerEntry(
      ledger,
      createLedgerEntry({ id: "earn", currency: "gold", source: "quest", amount: 100, time: 1000 }),
    );
    ledger = appendLedgerEntry(
      ledger,
      createLedgerEntry({ id: "spend", currency: "gold", source: "shop_purchase", amount: -40, time: 2000 }),
    );

    // Undo spend -> balance goes 60 -> 100
    const undoSpend = undoLedgerEntry(ledger, "spend", 3000, { undoEntryId: "undo_spend" });
    expect(undoSpend.ok).toBe(true);
    if (!undoSpend.ok) return;
    expect(undoSpend.nextCurrencyTotal).toBe(100);
    expect(undoSpend.reversalEntry.amount).toBe(40);
    expect(undoSpend.reversalEntry.source).toBe("undo");
    expect(undoSpend.reversalEntry.reversesEntryId).toBe("spend");
    expect(isEntryUndone(undoSpend.ledger, "spend")).toBe(true);
    expect(undoSpend.ledger.length).toBe(3);

    // Undo earn -> balance goes 100 -> 0
    const undoEarn = undoLedgerEntry(undoSpend.ledger, "earn", 4000, { undoEntryId: "undo_earn" });
    expect(undoEarn.ok).toBe(true);
    if (!undoEarn.ok) return;
    expect(undoEarn.nextCurrencyTotal).toBe(0);
    expect(sumLedger(undoEarn.ledger, "gold")).toBe(0);
    expect(undoEarn.ledger.length).toBe(4);
  });

  it("enforces undo and validation guards", () => {
    let ledger: LedgerEntry[] = [];
    ledger = appendLedgerEntry(
      ledger,
      createLedgerEntry({ id: "earn", currency: "gold", source: "quest", amount: 100, time: 1000 }),
    );
    ledger = appendLedgerEntry(
      ledger,
      createLedgerEntry({ id: "spend", currency: "gold", source: "shop_purchase", amount: -80, time: 2000 }),
    );

    // Cannot undo earn while spend leaves only 20 gold
    const negative = undoLedgerEntry(ledger, "earn", 3000);
    expect(negative).toEqual({ ok: false, reason: "NEGATIVE_BALANCE" });

    // Unknown ID
    expect(undoLedgerEntry(ledger, "missing", 3000)).toEqual({
      ok: false,
      reason: "NOT_FOUND",
    });

    // Invalid time
    expect(undoLedgerEntry(ledger, "spend", -1)).toEqual({
      ok: false,
      reason: "INVALID_TIME",
    });

    // Undo spend once, then reject double-undo and undo-of-undo
    const first = undoLedgerEntry(ledger, "spend", 3000, { undoEntryId: "rev1" });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    expect(undoLedgerEntry(first.ledger, "spend", 4000)).toEqual({
      ok: false,
      reason: "ALREADY_UNDONE",
    });
    expect(undoLedgerEntry(first.ledger, "rev1", 4000)).toEqual({
      ok: false,
      reason: "CANNOT_UNDO_REVERSAL",
    });

    // Duplicate ID guard
    expect(() =>
      appendLedgerEntry(
        first.ledger,
        createLedgerEntry({ id: "earn", currency: "gold", source: "quest", amount: 5, time: 5000 }),
      ),
    ).toThrow(/Duplicate ledger entry id/);

    // Invalid entry checks
    expect(
      validateLedgerEntry({ id: "bad", currency: "xp", source: "quest", amount: 1.5, time: 1000 }).ok,
    ).toBe(false);
    expect(
      validateLedgerEntry({ id: "bad2", currency: "xp", source: "undo", amount: -10, time: 1000 }).ok,
    ).toBe(false);
    expect(
      validateLedgerEntry({ id: "bad3", currency: "xp", source: "quest", amount: 10, time: -5 }).ok,
    ).toBe(false);
  });
});
