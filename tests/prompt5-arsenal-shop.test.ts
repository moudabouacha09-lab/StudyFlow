import { describe, expect, it } from "vitest";

import { CONSUMABLE_BALANCE, TIME_CONSTANTS } from "../lib/balance";
import { auditLedgerTotals } from "../lib/ledger";
import {
  addCustomReward,
  applyGoldGrant,
  ariseShadow,
  equipArmor,
  equipArtifact,
  equipShadow,
  equipWeapon,
  purchaseCustomReward,
  purchaseShopItem,
  upgradeSkill,
} from "../lib/rules-engine";
import { createDefaultSystemSaveV2, validateSystemSaveV2 } from "../lib/save-schema";
import {
  DEFAULT_SYSTEM_SETTINGS,
  sanitizeSystemSettings,
  stripSensitiveFieldsFromSettings,
} from "../lib/settings-model";
import {
  formatLedgerAsCsv,
  formatLedgerExportJson,
  isBackupReminderDue,
} from "../lib/vault-model";

const T0 = Date.parse("2026-12-25T12:00:00.000Z");

describe("Prompt 5 — ARSENAL atomic double-tap protection, skills, settings & exports", () => {
  it("prevents double-charging on repeated idempotencyKey for equipment, consumables, shadows, and custom rewards", () => {
    let save = applyGoldGrant(createDefaultSystemSaveV2(T0), 10_000, "quest", T0).save;
    save = {
      ...save,
      progress: { ...save.progress, totalBossesDefeated: 1 },
    };

    // 1. Standard weapon double-tap
    const w1 = purchaseShopItem(save, "wooden_sword", T0, {
      idempotencyKey: "tap_wooden",
    });
    expect(w1.ok).toBe(true);
    if (!w1.ok) return;
    expect(purchaseShopItem(w1.save, "wooden_sword", T0, { idempotencyKey: "tap_wooden" }))
      .toEqual({ ok: false, reason: "DUPLICATE_TRANSACTION" });
    save = w1.save;

    // 2. Legendary weapon double-tap
    const leg1 = purchaseShopItem(save, "knight_killer", T0 + 1, {
      idempotencyKey: "tap_knight_killer",
    });
    expect(leg1.ok).toBe(true);
    if (!leg1.ok) return;
    expect(
      purchaseShopItem(leg1.save, "knight_killer", T0 + 1, {
        idempotencyKey: "tap_knight_killer",
      }),
    ).toEqual({ ok: false, reason: "DUPLICATE_TRANSACTION" });
    save = leg1.save;

    // 3. Repeatable consumable (xp_boost_1h) double-tap blocked by idempotencyKey
    const goldBeforeBoost = save.player.gold;
    const b1 = purchaseShopItem(save, "xp_boost_1h", T0 + 2, {
      idempotencyKey: "tap_boost_1",
    });
    expect(b1.ok).toBe(true);
    if (!b1.ok) return;
    expect(
      purchaseShopItem(b1.save, "xp_boost_1h", T0 + 2, {
        idempotencyKey: "tap_boost_1",
      }),
    ).toEqual({ ok: false, reason: "DUPLICATE_TRANSACTION" });
    expect(b1.save.player.gold).toBe(goldBeforeBoost - 150);
    save = b1.save;

    // 4. Streak Shield max 2 held cap
    const s1 = purchaseShopItem(save, "streak_shield", T0 + 3, { idempotencyKey: "sh1" });
    expect(s1.ok).toBe(true);
    if (!s1.ok) return;
    const s2 = purchaseShopItem(s1.save, "streak_shield", T0 + 4, { idempotencyKey: "sh2" });
    expect(s2.ok).toBe(true);
    if (!s2.ok) return;
    expect(purchaseShopItem(s2.save, "streak_shield", T0 + 5, { idempotencyKey: "sh3" }))
      .toEqual({
        ok: false,
        reason: "MAX_STREAK_SHIELDS_HELD",
        maxHeld: CONSUMABLE_BALANCE.streak_shield.maxHeld,
        currentHeld: 2,
      });
    save = s2.save;

    // 5. Shadow ARISE double-tap
    const sh = ariseShadow(save, "kasaka", T0 + 6, {
      idempotencyKey: "tap_arise_kasaka",
      autoEquip: true,
    });
    expect(sh.ok).toBe(true);
    if (!sh.ok) return;
    expect(
      ariseShadow(sh.save, "kasaka", T0 + 6, {
        idempotencyKey: "tap_arise_kasaka",
      }),
    ).toEqual({ ok: false, reason: "DUPLICATE_TRANSACTION" });
    expect(sh.save.inventory.equippedShadowId).toBe("kasaka");
    save = sh.save;

    // 6. Repeatable custom reward double-tap
    const added = addCustomReward(save, { id: "rew_1", name: "Coffee", cost: 100 }, T0 + 7);
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const goldBeforeRew = added.save.player.gold;
    const red1 = purchaseCustomReward(added.save, "rew_1", T0 + 8, {
      idempotencyKey: "tap_rew_1",
    });
    expect(red1.ok).toBe(true);
    if (!red1.ok) return;
    expect(
      purchaseCustomReward(red1.save, "rew_1", T0 + 8, {
        idempotencyKey: "tap_rew_1",
      }),
    ).toMatchObject({ ok: false, reason: "DUPLICATE_TRANSACTION" });
    expect(red1.save.player.gold).toBe(goldBeforeRew - 100);

    expect(validateSystemSaveV2(red1.save).ok).toBe(true);
    expect(
      auditLedgerTotals(
        red1.save.ledger,
        red1.save.player.totalXP,
        red1.save.player.gold,
      ).ok,
    ).toBe(true);
  });

  it("handles skill upgrades, single-slot equip/unequip, and exact shortfall messaging", () => {
    let save = applyGoldGrant(createDefaultSystemSaveV2(T0), 160, "quest", T0).save;
    save = {
      ...save,
      inventory: {
        ...save.inventory,
        skillPoints: 3,
      },
    };

    // Shortfall check: 500 - 160 = 340
    expect(purchaseShopItem(save, "knight_killer", T0)).toEqual({
      ok: false,
      reason: "INSUFFICIENT_GOLD",
      cost: 500,
      availableGold: 160,
      shortfall: 340,
    });

    // Upgrade focus lv 0 -> 1 (1 SP), then 1 -> 2 (2 SP)
    const up1 = upgradeSkill(save, "focus", T0);
    expect(up1.ok && up1.newLevel === 1 && up1.spSpent === 1).toBe(true);
    if (!up1.ok) return;
    const up2 = upgradeSkill(up1.save, "focus", T0 + 1);
    expect(up2.ok && up2.newLevel === 2 && up2.spSpent === 2).toBe(true);
    if (!up2.ok) return;
    expect(upgradeSkill(up2.save, "focus", T0 + 2)).toMatchObject({
      ok: false,
      reason: "INSUFFICIENT_SKILL_POINTS",
      required: 3,
      available: 0,
    });

    // Single-slot equip & unequip across armor / artifact / weapon / shadow
    const rich = applyGoldGrant(up2.save, 5000, "quest", T0).save;
    const bought = purchaseShopItem(rich, "hunter_coat", T0).ok
      ? purchaseShopItem(rich, "hunter_coat", T0)
      : null;
    if (!bought || !bought.ok) return;
    const equippedArmor = equipArmor(bought.save, "hunter_coat", T0);
    expect(equippedArmor.ok).toBe(true);
    if (!equippedArmor.ok) return;
    expect(equipArmor(equippedArmor.save, null, T0).ok).toBe(true);
    expect(equipArtifact(equippedArmor.save, "system_watch", T0)).toEqual({
      ok: false,
      reason: "NOT_OWNED",
    });
    expect(equipWeapon(equippedArmor.save, "iron_blade", T0)).toEqual({
      ok: false,
      reason: "NOT_OWNED",
    });
    expect(equipShadow(equippedArmor.save, "igris", T0)).toEqual({
      ok: false,
      reason: "NOT_ARISEN",
    });
  });

  it("checks weekly backup reminder boundary, sanitizes settings without keys, and formats CSV/JSON ledger exports", () => {
    expect(isBackupReminderDue(null, T0, false)).toBe(false);
    expect(isBackupReminderDue(null, T0, true)).toBe(true);
    expect(isBackupReminderDue(T0, T0 + 6 * TIME_CONSTANTS.msPerDay, true)).toBe(false);
    expect(isBackupReminderDue(T0, T0 + 7 * TIME_CONSTANTS.msPerDay, true)).toBe(true);

    const sanitized = sanitizeSystemSettings({
      ...DEFAULT_SYSTEM_SETTINGS,
      quietHoursStartHour: 25,
      quietHoursEndHour: -2,
      architectMode: "invalid",
    });
    expect(sanitized.quietHoursStartHour).toBe(1);
    expect(sanitized.quietHoursEndHour).toBe(22);
    expect(sanitized.architectMode).toBe("confirm");

    const stripped = stripSensitiveFieldsFromSettings({
      ...DEFAULT_SYSTEM_SETTINGS,
      apiKey: "LEAK_TEST",
    } as typeof DEFAULT_SYSTEM_SETTINGS);
    expect(JSON.stringify(stripped)).not.toContain("LEAK_TEST");

    const save = applyGoldGrant(createDefaultSystemSaveV2(T0), 250, "quest", T0, {
      note: 'Quest, "Alpha"',
    }).save;
    const csv = formatLedgerAsCsv(save.ledger);
    expect(csv.split("\n")).toHaveLength(2);
    expect(csv).toContain('"Quest, ""Alpha"""');

    const json = JSON.parse(formatLedgerExportJson(save, T0)) as {
      audit: { ok: boolean; xpDrift: number; goldDrift: number };
      ledger: unknown[];
    };
    expect(json.audit.ok).toBe(true);
    expect(json.ledger).toHaveLength(1);
  });
});
