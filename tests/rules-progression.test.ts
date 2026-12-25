import { describe, expect, it } from "vitest";

import {
  computeLevelState,
  computeRankFromLevel,
  SKILL_POINTS,
  skillUpgradeCost,
  totalXpForLevel,
  xpToNextLevel,
} from "../lib/balance";
import { auditLedgerTotals } from "../lib/ledger";
import {
  allocateStatPoints,
  applyXpGrant,
  awardStatXP,
  completeDailyQuestSet,
  completeWeeklyQuest,
  getSkillEffectsSummary,
  upgradeSkill,
} from "../lib/rules-engine";
import { createDefaultSystemSaveV2, validateSystemSaveV2 } from "../lib/save-schema";

const T0 = Date.parse("2026-12-25T12:00:00.000Z");

describe("rules engine: progression, levels, stats, and skills", () => {
  it("computes exact v2 level curve and rank boundaries", () => {
    expect(xpToNextLevel(1)).toBe(100);
    expect(xpToNextLevel(2)).toBe(150);
    expect(xpToNextLevel(119)).toBe(6000);
    expect(totalXpForLevel(1)).toBe(0);
    expect(totalXpForLevel(2)).toBe(100);
    expect(totalXpForLevel(10)).toBe(2700);
    expect(totalXpForLevel(20)).toBe(10450);
    expect(totalXpForLevel(30)).toBe(23200);
    expect(totalXpForLevel(45)).toBe(51700);
    expect(totalXpForLevel(60)).toBe(91450);
    expect(totalXpForLevel(80)).toBe(161950);
    expect(totalXpForLevel(100)).toBe(252450);
    expect(totalXpForLevel(120)).toBe(362950);

    const boundaries: Array<[number, number, string]> = [
      [0, 1, "E"],
      [99, 1, "E"],
      [100, 2, "E"],
      [2699, 9, "E"],
      [2700, 10, "D"],
      [10449, 19, "D"],
      [10450, 20, "C"],
      [23199, 29, "C"],
      [23200, 30, "B"],
      [51699, 44, "B"],
      [51700, 45, "A"],
      [91449, 59, "A"],
      [91450, 60, "S"],
      [161949, 79, "S"],
      [161950, 80, "SS"],
      [252449, 99, "SS"],
      [252450, 100, "SSS"],
      [362949, 119, "SSS"],
      [362950, 120, "SHADOW MONARCH"],
      [400000, 126, "SHADOW MONARCH"],
    ];

    for (const [xp, expectedLevel, expectedRank] of boundaries) {
      const state = computeLevelState(xp);
      expect(state.level, `xp=${xp}`).toBe(expectedLevel);
      expect(state.rank, `xp=${xp}`).toBe(expectedRank);
      expect(computeRankFromLevel(expectedLevel)).toBe(expectedRank);
    }
  });

  it("grants 3 free stat points and 50 gold per level across single and multi-level jumps", () => {
    const start = createDefaultSystemSaveV2(T0);

    // 99 XP -> still level 1
    const r1 = applyXpGrant(start, 99, "study_session", T0);
    expect(r1.levelsGained).toBe(0);
    expect(r1.newLevel).toBe(1);
    expect(r1.freeStatPointsGained).toBe(0);
    expect(r1.levelUpGoldGained).toBe(0);
    expect(r1.save.player.gold).toBe(0);
    expect(validateSystemSaveV2(r1.save).ok).toBe(true);

    // +1 XP -> level 2 (+3 free stat pts, +50 gold)
    const r2 = applyXpGrant(r1.save, 1, "study_session", T0 + 1000);
    expect(r2.previousLevel).toBe(1);
    expect(r2.newLevel).toBe(2);
    expect(r2.levelsGained).toBe(1);
    expect(r2.freeStatPointsGained).toBe(3);
    expect(r2.levelUpGoldGained).toBe(50);
    expect(r2.save.player.unspentStatPoints).toBe(3);
    expect(r2.save.player.gold).toBe(50);
    expect(auditLedgerTotals(r2.save.ledger, 100, 50).ok).toBe(true);
    expect(validateSystemSaveV2(r2.save).ok).toBe(true);

    // +2600 XP -> total 2700 = level 10, rank D (8 levels gained: 2 -> 10)
    const r3 = applyXpGrant(r2.save, 2600, "red_gate_clear", T0 + 2000);
    expect(r3.previousLevel).toBe(2);
    expect(r3.newLevel).toBe(10);
    expect(r3.previousRank).toBe("E");
    expect(r3.newRank).toBe("D");
    expect(r3.levelsGained).toBe(8);
    expect(r3.freeStatPointsGained).toBe(24);
    expect(r3.levelUpGoldGained).toBe(400);
    expect(r3.save.player.unspentStatPoints).toBe(27);
    expect(r3.save.player.gold).toBe(450);
    expect(auditLedgerTotals(r3.save.ledger, 2700, 450).ok).toBe(true);
    expect(validateSystemSaveV2(r3.save).ok).toBe(true);
  });

  it("grants 1 auto stat point per 100 stat XP separately from manual allocation", () => {
    const start = createDefaultSystemSaveV2(T0);
    const s1 = awardStatXP(start, "INT", 99, T0);
    expect(s1.autoStatPointsGained).toBe(0);
    expect(s1.save.player.stats.INT).toBe(0);
    expect(s1.save.player.statXP.INT).toBe(99);

    const s2 = awardStatXP(s1.save, "INT", 1, T0 + 1000);
    expect(s2.autoStatPointsGained).toBe(1);
    expect(s2.save.player.stats.INT).toBe(1);

    const s3 = awardStatXP(s2.save, "INT", 250, T0 + 2000);
    expect(s3.autoStatPointsGained).toBe(2);
    expect(s3.save.player.stats.INT).toBe(3);
    expect(s3.save.player.statXP.INT).toBe(350);

    // Linked stat XP inside applyXpGrant
    const s4 = applyXpGrant(s3.save, 150, "study_session", T0 + 3000, {
      linkedStat: "WIS",
    });
    expect(s4.autoStatPointsGained).toBe(1);
    expect(s4.save.player.stats.WIS).toBe(1);
    expect(s4.save.player.statXP.WIS).toBe(150);
    expect(s4.save.player.unspentStatPoints).toBe(3); // from reaching Lv 2

    // Manual allocation
    expect(allocateStatPoints(s4.save, "AGI", 0, T0 + 4000)).toEqual({
      ok: false,
      reason: "INVALID_AMOUNT",
    });
    expect(allocateStatPoints(s4.save, "AGI", 4, T0 + 4000)).toEqual({
      ok: false,
      reason: "INSUFFICIENT_STAT_POINTS",
    });
    const alloc = allocateStatPoints(s4.save, "AGI", 2, T0 + 4000);
    expect(alloc.ok).toBe(true);
    if (!alloc.ok) return;
    expect(alloc.save.player.stats.AGI).toBe(2);
    expect(alloc.save.player.unspentStatPoints).toBe(1);
    expect(validateSystemSaveV2(alloc.save).ok).toBe(true);
  });

  it("drops the v1 500 daily XP cap completely", () => {
    const start = createDefaultSystemSaveV2(T0);
    const res = applyXpGrant(start, 2500, "study_session", T0);
    expect(res.xpGranted).toBe(2500);
    expect(res.save.player.totalXP).toBe(2500);
    const skills = getSkillEffectsSummary(res.save);
    expect(skills.dailyXpCapEnforced).toBe(false);
    expect(validateSystemSaveV2(res.save).ok).toBe(true);
  });

  it("awards daily (4), weekly (8), and Bellion 3x (12) skill points and enforces upgrade costs", () => {
    const start = createDefaultSystemSaveV2(T0);

    // Daily quest set -> 4 SP
    const daily = completeDailyQuestSet(start, T0);
    expect(daily.rewards.skillPoints).toBe(SKILL_POINTS.daily);
    expect(daily.save.inventory.skillPoints).toBe(4);

    // Weekly quest -> +8 SP = 12 SP
    const weekly = completeWeeklyQuest(daily.save, { baseXP: 100, baseGold: 20 }, T0 + 1000);
    expect(weekly.skillPointsGranted).toBe(SKILL_POINTS.weekly);
    expect(weekly.save.inventory.skillPoints).toBe(12);

    // Bellion equipped -> daily quest set gives 12 SP
    const withBellion = {
      ...weekly.save,
      inventory: {
        ...weekly.save.inventory,
        arisenShadowIds: ["bellion"] as const,
        shadowArisenAt: { bellion: T0 },
        equippedShadowId: "bellion" as const,
      },
    };
    const bellionDaily = completeDailyQuestSet(
      { ...withBellion, inventory: { ...withBellion.inventory, arisenShadowIds: [...withBellion.inventory.arisenShadowIds] } },
      T0 + 2000,
    );
    expect(bellionDaily.rewards.skillPoints).toBe(12);
    expect(bellionDaily.save.inventory.skillPoints).toBe(24);

    // Upgrade focus: level 0->1 (1), 1->2 (2), 2->3 (3)
    expect(skillUpgradeCost(0)).toBe(1);
    expect(skillUpgradeCost(9)).toBe(10);

    let save = bellionDaily.save;
    for (let target = 1; target <= 6; target += 1) {
      const up = upgradeSkill(save, "focus", T0 + 3000 + target);
      expect(up.ok).toBe(true);
      if (!up.ok) return;
      expect(up.newLevel).toBe(target);
      expect(up.spSpent).toBe(target);
      save = up.save;
    }
    // 1+2+3+4+5+6 = 21 spent -> 3 SP remaining; level 6->7 requires 7
    expect(save.inventory.skillPoints).toBe(3);
    expect(upgradeSkill(save, "focus", T0 + 4000)).toEqual({
      ok: false,
      reason: "INSUFFICIENT_SKILL_POINTS",
      required: 7,
      available: 3,
      shortfall: 4,
    });

    // Max level 10 guard
    const maxedSave = {
      ...save,
      inventory: {
        ...save.inventory,
        skillPoints: 50,
        skills: { ...save.inventory.skills, focus: 10 },
      },
    };
    expect(upgradeSkill(maxedSave, "focus", T0 + 5000)).toEqual({
      ok: false,
      reason: "MAX_LEVEL_REACHED",
    });
    expect(validateSystemSaveV2(save).ok).toBe(true);
  });
});
