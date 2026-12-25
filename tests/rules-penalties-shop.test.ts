import { describe, expect, it } from "vitest";

import { auditLedgerTotals } from "../lib/ledger";
import {
  addCustomReward,
  applyGoldGrant,
  applyXpGrant,
  ariseShadow,
  completePenaltyQuest,
  equipArmor,
  equipShadow,
  equipWeapon,
  ignorePenaltyQuest,
  purchaseCustomReward,
  purchaseShopItem,
  removeCustomReward,
  triggerMissedDailyQuestSetPenalty,
  undoSaveLedgerEntry,
} from "../lib/rules-engine";
import { createDefaultSystemSaveV2, validateSystemSaveV2 } from "../lib/save-schema";

const MON = Date.parse("2026-12-07T09:00:00.000Z"); // Monday
const SUN_NIGHT = Date.parse("2026-12-13T23:59:00.000Z"); // Sunday UTC
const NEXT_MON = Date.parse("2026-12-14T00:01:00.000Z"); // Next Monday UTC

describe("rules engine: penalties, weekly skips, shop, shadows, and undo", () => {
  it("creates, rejects short completion, resolves 30-min penalty quest, and never removes XP/levels", () => {
    const start = applyXpGrant(createDefaultSystemSaveV2(MON), 2700, "study_session", MON).save;
    const triggered = triggerMissedDailyQuestSetPenalty(start, MON, { timeZone: "UTC" });
    expect(triggered.outcome).toBe("created");
    expect(triggered.penaltyQuest?.durationMinutes).toBe(30);

    // Duplicate trigger while pending is idempotent
    const dup = triggerMissedDailyQuestSetPenalty(triggered.save, MON + 1000, {
      timeZone: "UTC",
    });
    expect(dup.outcome).toBe("already_pending");

    // Reject < 30 min
    expect(completePenaltyQuest(triggered.save, 29, MON + 2000)).toEqual({
      ok: false,
      reason: "INSUFFICIENT_DURATION",
      requiredMinutes: 30,
      studiedMinutes: 29,
    });

    // Resolve at 30 min with 0 gold/XP lost
    const resolved = completePenaltyQuest(triggered.save, 30, MON + 3000);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.save.player.totalXP).toBe(2700);
    expect(resolved.save.player.level).toBe(10);
    expect(resolved.save.player.gold).toBe(start.player.gold);
    expect(validateSystemSaveV2(resolved.save).ok).toBe(true);
  });

  it("applies exact ignore gold costs (100, iron 50, hunter_coat 80, discipline, clamped to 0)", () => {
    const rich = applyGoldGrant(
      applyXpGrant(createDefaultSystemSaveV2(MON), 1000, "study_session", MON).save,
      500,
      "quest",
      MON,
    ).save;
    const goldBefore = rich.player.gold;

    // Base: 100g
    const baseP = triggerMissedDailyQuestSetPenalty(rich, MON).save;
    const baseIgnore = ignorePenaltyQuest(baseP, MON + 1000);
    expect(baseIgnore.ok && baseIgnore.goldCharged).toBe(100);
    if (!baseIgnore.ok) return;
    expect(baseIgnore.save.player.totalXP).toBe(1000);
    expect(baseIgnore.save.player.gold).toBe(goldBefore - 100);

    // Iron: 50g
    const withIron = {
      ...rich,
      inventory: {
        ...rich.inventory,
        arisenShadowIds: ["iron" as const],
        shadowArisenAt: { iron: MON },
        equippedShadowId: "iron" as const,
      },
    };
    const ironIgnore = ignorePenaltyQuest(
      triggerMissedDailyQuestSetPenalty(withIron, MON).save,
      MON + 1000,
    );
    expect(ironIgnore.ok && ironIgnore.goldCharged).toBe(50);

    // Hunter Coat: 80g
    const withCoat = {
      ...rich,
      inventory: {
        ...rich.inventory,
        ownedEquipmentIds: ["hunter_coat" as const],
        equippedArmorId: "hunter_coat" as const,
      },
    };
    const coatIgnore = ignorePenaltyQuest(
      triggerMissedDailyQuestSetPenalty(withCoat, MON).save,
      MON + 1000,
    );
    expect(coatIgnore.ok && coatIgnore.goldCharged).toBe(80);

    // Iron + Hunter Coat: 100 * 0.8 * 0.5 = 40g
    const both = {
      ...withIron,
      inventory: {
        ...withIron.inventory,
        ownedEquipmentIds: ["hunter_coat" as const],
        equippedArmorId: "hunter_coat" as const,
      },
    };
    const bothIgnore = ignorePenaltyQuest(
      triggerMissedDailyQuestSetPenalty(both, MON).save,
      MON + 1000,
    );
    expect(bothIgnore.ok && bothIgnore.goldCharged).toBe(40);

    // Discipline lv 10 alone: 70g; Iron + Hunter Coat + Discipline lv 10: 28g
    const withDisc = {
      ...rich,
      inventory: {
        ...rich.inventory,
        skills: { ...rich.inventory.skills, discipline: 10 },
      },
    };
    const discIgnore = ignorePenaltyQuest(
      triggerMissedDailyQuestSetPenalty(withDisc, MON).save,
      MON + 1000,
    );
    expect(discIgnore.ok && discIgnore.goldCharged).toBe(70);

    const allThree = {
      ...both,
      inventory: {
        ...both.inventory,
        skills: { ...both.inventory.skills, discipline: 10 },
      },
    };
    const allThreeIgnore = ignorePenaltyQuest(
      triggerMissedDailyQuestSetPenalty(allThree, MON).save,
      MON + 1000,
    );
    expect(allThreeIgnore.ok && allThreeIgnore.goldCharged).toBe(28);

    // Clamps cleanly at 0 gold when player has 30g
    const broke = applyGoldGrant(createDefaultSystemSaveV2(MON), 30, "quest", MON).save;
    const brokeIgnore = ignorePenaltyQuest(
      triggerMissedDailyQuestSetPenalty(broke, MON).save,
      MON + 1000,
    );
    expect(brokeIgnore.ok && brokeIgnore.goldCharged).toBe(30);
    if (!brokeIgnore.ok) return;
    expect(brokeIgnore.save.player.gold).toBe(0);
    expect(auditLedgerTotals(brokeIgnore.save.ledger, 0, 0).ok).toBe(true);
    expect(validateSystemSaveV2(brokeIgnore.save).ok).toBe(true);
  });

  it("caps combined weekly skips at 1 across shadow_armor + tank/bellion and resets Monday 00:00", () => {
    const start = applyGoldGrant(createDefaultSystemSaveV2(MON), 500, "quest", MON).save;
    const combined = {
      ...start,
      inventory: {
        ...start.inventory,
        ownedEquipmentIds: ["shadow_armor" as const],
        equippedArmorId: "shadow_armor" as const,
        arisenShadowIds: ["tank" as const, "bellion" as const],
        shadowArisenAt: { tank: MON, bellion: MON },
        equippedShadowId: "tank" as const,
      },
    };

    // First penalty in week skipped by Tank
    const first = triggerMissedDailyQuestSetPenalty(combined, MON, { timeZone: "UTC" });
    expect(first.outcome).toBe("skipped");
    if (first.outcome !== "skipped") return;
    expect(first.skipSource).toBe("tank");

    // Second penalty same week (Sunday 23:59) is NOT skipped by shadow_armor!
    const second = triggerMissedDailyQuestSetPenalty(first.save, SUN_NIGHT, {
      timeZone: "UTC",
    });
    expect(second.outcome).toBe("created");
    const secondIgnore = ignorePenaltyQuest(second.save, SUN_NIGHT + 1000, {
      timeZone: "UTC",
    });
    expect(secondIgnore.ok).toBe(true);
    if (!secondIgnore.ok) return;
    expect(secondIgnore.skipped).toBe(false);
    expect(secondIgnore.goldCharged).toBe(80); // Tank -20% reduction applies

    // Monday 00:01 -> weekly skip resets!
    const nextWeek = triggerMissedDailyQuestSetPenalty(secondIgnore.save, NEXT_MON, {
      timeZone: "UTC",
    });
    expect(nextWeek.outcome).toBe("skipped");
    if (nextWeek.outcome !== "skipped") return;
    expect(nextWeek.skipSource).toBe("tank");

    // Bellion skip
    const withBellion = {
      ...start,
      inventory: {
        ...start.inventory,
        arisenShadowIds: ["bellion" as const],
        shadowArisenAt: { bellion: MON },
        equippedShadowId: "bellion" as const,
      },
    };
    const bellionSkip = triggerMissedDailyQuestSetPenalty(withBellion, MON, {
      timeZone: "UTC",
    });
    expect(bellionSkip.outcome).toBe("skipped");
    if (bellionSkip.outcome !== "skipped") return;
    expect(bellionSkip.skipSource).toBe("bellion");
    expect(validateSystemSaveV2(nextWeek.save).ok).toBe(true);
  });

  it("handles gold-only shop purchases, consumables, idempotency, shadow arising, custom rewards, and undo", () => {
    const start = applyGoldGrant(createDefaultSystemSaveV2(MON), 1000, "quest", MON).save;

    // Gold-purchase only: shadow_monarch_blade costs 3500, legacyUnlockedAtXP is 14000 (ignored!)
    expect(purchaseShopItem(start, "shadow_monarch_blade", MON)).toEqual({
      ok: false,
      reason: "INSUFFICIENT_GOLD",
      cost: 3500,
      availableGold: 1000,
      shortfall: 2500,
    });
    expect(start.ledger.length).toBe(1);

    // Buy wooden_sword (300g) at 0 XP despite legacyUnlockedAtXP=500
    const buySword = purchaseShopItem(start, "wooden_sword", MON, {
      autoEquip: true,
      idempotencyKey: "tx_wooden_sword",
    });
    expect(buySword.ok).toBe(true);
    if (!buySword.ok) return;
    expect(buySword.save.player.gold).toBe(700);
    expect(buySword.save.inventory.equippedWeaponId).toBe("wooden_sword");

    // Duplicate idempotency key blocked (double-tap safe)
    expect(
      purchaseShopItem(buySword.save, "wooden_sword", MON, {
        idempotencyKey: "tx_wooden_sword",
      }),
    ).toEqual({ ok: false, reason: "DUPLICATE_TRANSACTION" });

    // Already owned blocked
    expect(purchaseShopItem(buySword.save, "wooden_sword", MON)).toEqual({
      ok: false,
      reason: "ALREADY_OWNED",
    });

    // Consumables: Streak Shield (200g) + XP Boost x2 1h (150g x2 stacks)
    const buyShield = purchaseShopItem(buySword.save, "streak_shield", MON + 1000);
    expect(buyShield.ok).toBe(true);
    if (!buyShield.ok) return;
    expect(buyShield.save.player.streakShields).toBe(1);

    const buyBoost1 = purchaseShopItem(buyShield.save, "xp_boost_1h", MON + 2000);
    expect(buyBoost1.ok).toBe(true);
    if (!buyBoost1.ok) return;
    expect(buyBoost1.save.player.xpBoostExpiresAt).toBe(MON + 2000 + 3_600_000);

    const buyBoost2 = purchaseShopItem(buyBoost1.save, "xp_boost_1h", MON + 3000);
    expect(buyBoost2.ok).toBe(true);
    if (!buyBoost2.ok) return;
    expect(buyBoost2.save.player.xpBoostExpiresAt).toBe(MON + 2000 + 7_200_000);
    expect(buyBoost2.save.player.gold).toBe(200);

    // Shadow arising guards: boss kills, gold, already arisen
    expect(ariseShadow(buyBoost2.save, "kasaka", MON + 4000)).toEqual({
      ok: false,
      reason: "INSUFFICIENT_BOSS_KILLS",
      requiredBossKills: 1,
      currentBossKills: 0,
    });
    const withBoss = {
      ...buyBoost2.save,
      progress: { ...buyBoost2.save.progress, totalBossesDefeated: 1 },
    };
    const arisen = ariseShadow(withBoss, "kasaka", MON + 4000, { autoEquip: true });
    expect(arisen.ok).toBe(true);
    if (!arisen.ok) return;
    expect(arisen.save.player.gold).toBe(0);
    expect(arisen.save.inventory.equippedShadowId).toBe("kasaka");
    expect(ariseShadow(arisen.save, "kasaka", MON + 5000)).toEqual({
      ok: false,
      reason: "ALREADY_ARISEN",
    });

    // Equip guards
    expect(equipWeapon(arisen.save, "iron_blade", MON + 5000)).toEqual({
      ok: false,
      reason: "NOT_OWNED",
    });
    expect(equipArmor(arisen.save, "hunter_coat", MON + 5000)).toEqual({
      ok: false,
      reason: "NOT_OWNED",
    });
    expect(equipShadow(arisen.save, "iron", MON + 5000)).toEqual({
      ok: false,
      reason: "NOT_ARISEN",
    });

    // Custom rewards CRUD + undo
    const added = addCustomReward(
      applyGoldGrant(arisen.save, 150, "quest", MON + 6000).save,
      { id: "rew_coffee", name: "Iced Coffee", cost: 100 },
      MON + 6000,
    );
    expect(added.ok).toBe(true);
    if (!added.ok) return;

    const redeemed = purchaseCustomReward(added.save, "rew_coffee", MON + 7000, {
      idempotencyKey: "tx_coffee",
    });
    expect(redeemed.ok).toBe(true);
    if (!redeemed.ok) return;
    expect(redeemed.save.player.gold).toBe(50);

    const undone = undoSaveLedgerEntry(redeemed.save, "tx_coffee", MON + 8000);
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(undone.save.player.gold).toBe(150);
    expect(auditLedgerTotals(undone.save.ledger, 0, 150).ok).toBe(true);

    const removed = removeCustomReward(undone.save, "rew_coffee", MON + 9000);
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(removed.save.inventory.customRewards).toHaveLength(0);
    expect(validateSystemSaveV2(removed.save).ok).toBe(true);
  });
});
