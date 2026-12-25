import { describe, expect, it } from "vitest";

import { auditLedgerTotals } from "../lib/ledger";
import {
  calculateDailyQuestSetRewards,
  calculateGateGold,
  calculateHabitRewards,
  calculateQuestRewards,
  calculateSessionXp,
  completeHabit,
  completeStudySession,
  getEnemyForDuration,
} from "../lib/rules-engine";
import {
  createDefaultSystemSaveV2,
  validateSystemSaveV2,
  type SystemSaveV2,
} from "../lib/save-schema";
import type {
  ArmorId,
  ArtifactId,
  EquipmentId,
  LegendaryWeaponId,
  ShadowId,
  WeaponId,
} from "../lib/catalog";

const T0 = Date.parse("2026-12-25T12:00:00.000Z");

function makeSave(overrides?: {
  ownedEquipmentIds?: EquipmentId[];
  ownedLegendaryIds?: LegendaryWeaponId[];
  arisenShadowIds?: ShadowId[];
  equippedWeaponId?: WeaponId | null;
  equippedArmorId?: ArmorId | null;
  equippedArtifactId?: ArtifactId | null;
  equippedShadowId?: ShadowId | null;
  xpBoostExpiresAt?: number | null;
  skills?: Partial<SystemSaveV2["inventory"]["skills"]>;
}): SystemSaveV2 {
  const base = createDefaultSystemSaveV2(T0);
  return {
    ...base,
    player: {
      ...base.player,
      xpBoostExpiresAt: overrides?.xpBoostExpiresAt ?? null,
    },
    inventory: {
      ...base.inventory,
      ownedEquipmentIds: overrides?.ownedEquipmentIds ?? [],
      ownedLegendaryIds: overrides?.ownedLegendaryIds ?? [],
      arisenShadowIds: overrides?.arisenShadowIds ?? [],
      shadowArisenAt: Object.fromEntries(
        (overrides?.arisenShadowIds ?? []).map((id) => [id, T0]),
      ),
      equippedWeaponId: overrides?.equippedWeaponId ?? null,
      equippedArmorId: overrides?.equippedArmorId ?? null,
      equippedArtifactId: overrides?.equippedArtifactId ?? null,
      equippedShadowId: overrides?.equippedShadowId ?? null,
      skills: { ...base.inventory.skills, ...overrides?.skills },
    },
  };
}

describe("rules engine: multipliers, shadows, equipment, and reward order", () => {
  it("computes session XP rates, gate bonus, retreat, and floating-point-safe flooring", () => {
    const save = makeSave();

    expect(
      calculateSessionXp(
        save,
        { minutes: 60, sessionType: "cours", mode: "session" },
        T0,
      ).totalXP,
    ).toBe(60);
    expect(
      calculateSessionXp(
        save,
        { minutes: 60, sessionType: "td", mode: "session" },
        T0,
      ).totalXP,
    ).toBe(60);
    expect(
      calculateSessionXp(
        save,
        { minutes: 60, sessionType: "tp", mode: "session" },
        T0,
      ).totalXP,
    ).toBe(60);
    expect(
      calculateSessionXp(
        save,
        { minutes: 60, sessionType: "revision", mode: "session" },
        T0,
      ).totalXP,
    ).toBe(72);

    // Completed gate adds 1.5x multiplier
    expect(
      calculateSessionXp(
        save,
        { minutes: 60, sessionType: "revision", mode: "gate_clear" },
        T0,
      ).totalXP,
    ).toBe(108);

    // Retreat gives minutes * rate with NO gate bonus and NO gate gold
    const retreat = completeStudySession(
      save,
      { minutes: 45, sessionType: "revision", mode: "gate_retreat" },
      T0,
    );
    expect(retreat.xpBreakdown.gateBonus).toBe(1);
    expect(retreat.xpBreakdown.totalXP).toBe(54);
    expect(retreat.goldBreakdown.totalGold).toBe(0);

    // IEEE-754 safety: 100 * 1.15 must be 115, not 114
    const withDagger = makeSave({
      ownedEquipmentIds: ["shadow_dagger"],
      equippedWeaponId: "shadow_dagger",
    });
    expect(
      calculateSessionXp(
        withDagger,
        { minutes: 100, sessionType: "cours", mode: "session" },
        T0,
      ).totalXP,
    ).toBe(115);

    // Genuine fractional floor: 99 * 1.5 * 1.2 * 1.0 = 178.2 -> 178; 55 * 1.5 * 1.1 = 90.75 -> 90
    const withIronBlade = makeSave({
      ownedEquipmentIds: ["iron_blade"],
      equippedWeaponId: "iron_blade",
    });
    expect(
      calculateSessionXp(
        withIronBlade,
        { minutes: 55, sessionType: "cours", mode: "gate_clear" },
        T0,
      ).totalXP,
    ).toBe(90);

    // 0-minute session yields 0 XP (no flat bonus leak)
    const withWatch = makeSave({
      ownedEquipmentIds: ["system_watch"],
      equippedArtifactId: "system_watch",
    });
    expect(
      calculateSessionXp(
        withWatch,
        { minutes: 0, sessionType: "cours", mode: "red_gate_clear" },
        Date.parse("2026-12-25T05:00:00.000Z"),
      ).totalXP,
    ).toBe(0);
  });

  it("adds Red Gate +400 flat bonus strictly after multipliers and records trophy/boss kill", () => {
    const save = makeSave({
      arisenShadowIds: ["kaisel"],
      equippedShadowId: "kaisel",
      ownedEquipmentIds: ["elixir_of_focus"],
      equippedArtifactId: "elixir_of_focus",
      xpBoostExpiresAt: T0 + 3_600_000,
    });

    // 180 * 1.2 (rev) * 1.5 (gate) * 1.65 (kaisel: 1.1 global * 1.5 boss) * 2 (elixir) * 2 (boost) = 2138.4 -> 2138 + 400 = 2538
    const result = completeStudySession(
      save,
      {
        minutes: 180,
        sessionType: "revision",
        mode: "red_gate_clear",
        subject: "Control Systems",
        bossName: "Red Gate Boss",
        refId: "rg_1",
      },
      T0,
    );
    expect(result.xpBreakdown.multipliedXP).toBe(2138);
    expect(result.xpBreakdown.redGateFlatBonus).toBe(400);
    expect(result.xpBreakdown.totalXP).toBe(2538);
    expect(result.goldBreakdown.gateGold).toBe(180);
    expect(result.goldBreakdown.redGateBonusGold).toBe(150);
    expect(result.goldBreakdown.totalGold).toBe(330);
    expect(result.save.progress.totalBossesDefeated).toBe(1);
    expect(result.save.progress.bossTrophies).toHaveLength(1);
    expect(result.save.progress.bossTrophies[0].bossName).toBe("Red Gate Boss");
    expect(validateSystemSaveV2(result.save).ok).toBe(true);
    expect(
      auditLedgerTotals(
        result.save.ledger,
        result.save.player.totalXP,
        result.save.player.gold,
      ).ok,
    ).toBe(true);
  });

  it("enforces single-shadow rule even when all 8 shadows are arisen", () => {
    const allShadows: ShadowId[] = [
      "kasaka",
      "iron",
      "tank",
      "igris",
      "greed",
      "kaisel",
      "beru",
      "bellion",
    ];
    const onlyIgrisEquipped = makeSave({
      arisenShadowIds: allShadows,
      equippedShadowId: "igris",
    });

    // Only Igris (+30% global XP) applies, NOT Beru (+40%), Bellion (+30%), Kaisel (+10%), Iron (+10%), Greed (+40% coins), Kasaka (+25% STEM / +20 coins)
    const session = calculateSessionXp(
      onlyIgrisEquipped,
      { minutes: 100, sessionType: "cours", mode: "session", subject: "Maths" },
      T0,
    );
    expect(session.shadowMultiplier).toBeCloseTo(1.3, 9);
    expect(session.totalXP).toBe(130);

    const quest = calculateQuestRewards(onlyIgrisEquipped, {
      baseGold: 15,
      baseXP: 100,
      isStem: true,
    });
    expect(quest.kasakaBonusCoins).toBe(0);
    expect(quest.globalCoinMultiplier).toBe(1);
    expect(quest.totalGold).toBe(15);
    expect(quest.totalXP).toBe(130);
  });

  it("verifies every shadow's exact v1 catalog effect", () => {
    // Kasaka: +25% STEM XP, +20 mission coins
    const kasaka = makeSave({ arisenShadowIds: ["kasaka"], equippedShadowId: "kasaka" });
    expect(
      calculateSessionXp(
        kasaka,
        { minutes: 100, sessionType: "cours", mode: "session", subject: "Maths" },
        T0,
      ).totalXP,
    ).toBe(125);
    expect(
      calculateSessionXp(
        kasaka,
        { minutes: 100, sessionType: "cours", mode: "session", subject: "History" },
        T0,
      ).totalXP,
    ).toBe(100);
    expect(calculateQuestRewards(kasaka, { baseGold: 15 }).totalGold).toBe(35);

    // Iron: +10% XP
    const iron = makeSave({ arisenShadowIds: ["iron"], equippedShadowId: "iron" });
    expect(
      calculateSessionXp(iron, { minutes: 100, sessionType: "cours", mode: "session" }, T0)
        .totalXP,
    ).toBe(110);

    // Igris: +30% global XP, +30% boss XP (1.3 * 1.3 = 1.69 on boss)
    const igris = makeSave({ arisenShadowIds: ["igris"], equippedShadowId: "igris" });
    expect(
      calculateSessionXp(
        igris,
        { minutes: 100, sessionType: "cours", mode: "session" },
        T0,
      ).shadowMultiplier,
    ).toBeCloseTo(1.3, 9);
    expect(
      calculateSessionXp(
        igris,
        { minutes: 100, sessionType: "cours", mode: "red_gate_clear" },
        T0,
      ).shadowMultiplier,
    ).toBeCloseTo(1.69, 9);

    // Greed: +40% global coins, 2x boss coins
    const greed = makeSave({ arisenShadowIds: ["greed"], equippedShadowId: "greed" });
    const greedGate = calculateGateGold(greed, 100, true);
    expect(greedGate.gateGold).toBe(140);
    expect(greedGate.redGateBonusGold).toBe(420); // 150 * 1.4 * 2
    expect(greedGate.totalGold).toBe(560);

    // Kaisel: +10% global, +30% gate (1.43x), +50% boss (1.65x; no gate double-dip on boss)
    const kaisel = makeSave({ arisenShadowIds: ["kaisel"], equippedShadowId: "kaisel" });
    expect(
      calculateSessionXp(
        kaisel,
        { minutes: 100, sessionType: "cours", mode: "session" },
        T0,
      ).shadowMultiplier,
    ).toBeCloseTo(1.1, 9);
    expect(
      calculateSessionXp(
        kaisel,
        { minutes: 100, sessionType: "cours", mode: "gate_clear" },
        T0,
      ).shadowMultiplier,
    ).toBeCloseTo(1.43, 9);
    expect(
      calculateSessionXp(
        kaisel,
        { minutes: 100, sessionType: "cours", mode: "red_gate_clear" },
        T0,
      ).shadowMultiplier,
    ).toBeCloseTo(1.65, 9);

    // Beru: +40% XP, +40% coins, +15 streak bonus XP on streak day
    const beru = makeSave({ arisenShadowIds: ["beru"], equippedShadowId: "beru" });
    const beruRun = completeStudySession(
      beru,
      { minutes: 100, sessionType: "cours", mode: "session" },
      T0,
    );
    expect(beruRun.xpBreakdown.totalXP).toBe(140);
    expect(beruRun.streakResult?.beruBonusXpAwarded).toBe(15);
    expect(beruRun.streakResult?.streakGoldAwarded).toBe(14); // 10 * 1.4

    // Bellion: 3x full-clearance COINS and SP (NOT XP!), +30% global XP/coins
    const bellion = makeSave({ arisenShadowIds: ["bellion"], equippedShadowId: "bellion" });
    const dqs = calculateDailyQuestSetRewards(bellion);
    expect(dqs.multipliedXP).toBe(65); // 50 * 1.3 (NOT 3x!)
    expect(dqs.totalXP).toBe(65);
    expect(dqs.totalGold).toBe(45); // 15 * 3 (does not double-stack Bellion's +30%)
    expect(dqs.skillPoints).toBe(12); // 4 * 3
    expect(calculateHabitRewards(bellion).totalGold).toBe(6); // floor(5 * 1.3) = 6
  });

  it("verifies weapons, legendary weapons, artifacts, armor, consumables, and skills", () => {
    // Knight Killer: +10% ONLY on daily missions
    const kk = makeSave({
      ownedLegendaryIds: ["knight_killer"],
      equippedWeaponId: "knight_killer",
    });
    expect(calculateDailyQuestSetRewards(kk).totalXP).toBe(55);
    expect(
      calculateSessionXp(kk, { minutes: 100, sessionType: "cours", mode: "session" }, T0)
        .totalXP,
    ).toBe(100);

    // Demon King's Longsword: +20% ONLY on boss fights
    const dk = makeSave({
      ownedLegendaryIds: ["demon_king_longsword"],
      equippedWeaponId: "demon_king_longsword",
    });
    expect(
      calculateSessionXp(dk, { minutes: 100, sessionType: "cours", mode: "gate_clear" }, T0)
        .weaponMultiplier,
    ).toBe(1);
    expect(
      calculateSessionXp(
        dk,
        { minutes: 100, sessionType: "cours", mode: "red_gate_clear" },
        T0,
      ).weaponMultiplier,
    ).toBeCloseTo(1.2, 9);

    // Kamish's Wrath: +25% coin rewards
    const kw = makeSave({
      ownedLegendaryIds: ["kamish_wrath"],
      equippedWeaponId: "kamish_wrath",
    });
    expect(calculateGateGold(kw, 100, false).totalGold).toBe(125);
    expect(calculateQuestRewards(kw, { baseGold: 20 }).totalGold).toBe(25);

    // Ashborn's Sword (+30%) & Shadow Sovereign Blade (+50%)
    const ash = makeSave({
      ownedLegendaryIds: ["ashborn_sword"],
      equippedWeaponId: "ashborn_sword",
    });
    expect(
      calculateSessionXp(ash, { minutes: 100, sessionType: "cours", mode: "session" }, T0)
        .totalXP,
    ).toBe(130);
    const ssb = makeSave({
      ownedLegendaryIds: ["shadow_sovereign_blade"],
      equippedWeaponId: "shadow_sovereign_blade",
    });
    expect(
      calculateSessionXp(ssb, { minutes: 100, sessionType: "cours", mode: "session" }, T0)
        .totalXP,
    ).toBe(150);

    // Monarch Robe: +50 XP on full clearance
    const robe = makeSave({
      ownedEquipmentIds: ["monarch_robe"],
      equippedArmorId: "monarch_robe",
    });
    expect(calculateDailyQuestSetRewards(robe).monarchRobeBonusXP).toBe(50);
    expect(calculateDailyQuestSetRewards(robe).totalXP).toBe(100);

    // System Watch: +10 XP before 6 AM local, 0 at 6 AM
    const watch = makeSave({
      ownedEquipmentIds: ["system_watch"],
      equippedArtifactId: "system_watch",
    });
    expect(
      calculateSessionXp(
        watch,
        { minutes: 30, sessionType: "cours", mode: "session" },
        Date.parse("2026-12-25T04:59:00.000Z"),
        { timeZone: "Africa/Algiers" }, // 05:59 local
      ).earlyStudyBonus,
    ).toBe(10);
    expect(
      calculateSessionXp(
        watch,
        { minutes: 30, sessionType: "cours", mode: "session" },
        Date.parse("2026-12-25T05:00:00.000Z"),
        { timeZone: "Africa/Algiers" }, // 06:00 local
      ).earlyStudyBonus,
    ).toBe(0);

    // XP Boost x2 (active vs expired)
    const boosted = makeSave({ xpBoostExpiresAt: T0 + 60_000 });
    expect(
      calculateSessionXp(
        boosted,
        { minutes: 30, sessionType: "cours", mode: "session" },
        T0,
      ).totalXP,
    ).toBe(60);
    expect(
      calculateSessionXp(
        boosted,
        { minutes: 30, sessionType: "cours", mode: "session" },
        T0 + 60_000,
      ).totalXP,
    ).toBe(30);

    // Skills: Focus (+2%/lvl daily XP), Memory (+2%/lvl weekly XP), Speed Reading (+5 coins/lvl)
    const skilled = makeSave({
      skills: { focus: 5, memory: 10, speed_reading: 4 },
    });
    expect(
      calculateQuestRewards(skilled, { kind: "daily", baseXP: 100, baseGold: 15 }),
    ).toMatchObject({ totalXP: 110, speedReadingBonusCoins: 20, totalGold: 35 });
    expect(
      calculateQuestRewards(skilled, { kind: "weekly", baseXP: 100, baseGold: 0 }),
    ).toMatchObject({ totalXP: 120, speedReadingBonusCoins: 20, totalGold: 20 });

    // Habits (+10 XP, +5 gold)
    const habitRes = completeHabit(makeSave(), {}, T0);
    expect(habitRes.rewards.totalXP).toBe(10);
    expect(habitRes.rewards.totalGold).toBe(5);
    expect(validateSystemSaveV2(habitRes.save).ok).toBe(true);
  });

  it("maps every gate duration boundary to the right enemy", () => {
    expect(getEnemyForDuration(29).id).toBe("blue_wolf");
    expect(getEnemyForDuration(30).id).toBe("goblin_knight");
    expect(getEnemyForDuration(59).id).toBe("goblin_knight");
    expect(getEnemyForDuration(60).id).toBe("stone_golem");
    expect(getEnemyForDuration(119).id).toBe("stone_golem");
    expect(getEnemyForDuration(120).id).toBe("red_drake");
    expect(getEnemyForDuration(179).id).toBe("red_drake");
    expect(getEnemyForDuration(180).id).toBe("red_gate_boss");
    expect(getEnemyForDuration(240).id).toBe("red_gate_boss");
  });
});
