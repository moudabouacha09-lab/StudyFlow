import { describe, expect, it } from "vitest";

import { BOSS_RAID_BALANCE, CONSUMABLE_BALANCE, TIME_CONSTANTS } from "../lib/balance";
import { auditLedgerTotals } from "../lib/ledger";
import {
  applyGateDamageToRaids,
  claimDailyQuestSet,
  claimHabit,
  claimQuest,
  claimWeeklyQuest,
  completeActiveGate,
  completeStudySession,
  createBossRaid,
  evaluateExpiredRaids,
  ignorePenaltyQuest,
  isStemSubject,
  logManualStudySession,
  purchaseShopItem,
  resolveHabitStat,
  resolveSubjectStatMapping,
  retreatActiveGate,
  splitSessionStatXp,
  startGate,
  triggerMissedDailyQuestSetPenalty,
  validateSessionInterval,
} from "../lib/rules-engine";
import { createDefaultSystemSaveV2, validateSystemSaveV2 } from "../lib/save-schema";
import { selectStatusBanner } from "../lib/status-banner";
import {
  computeModuleCurrentAverage,
  computeWeeklyMinutesByModule,
  NHSAST_S1_SEED_SEMESTER,
} from "../lib/university-s1-curriculum";

const T0 = Date.parse("2026-12-10T12:00:00.000Z"); // Thursday

describe("SPEC-v2 §3.1: subject/habit to stat and 70/30 stat XP split", () => {
  it("maps every §3.1 subject row, legacy names, and unmapped fallback", () => {
    expect(resolveSubjectStatMapping("Analysis 1")).toMatchObject({
      primary: "INT",
      secondary: "WIS",
      stem: true,
      needsStemPrompt: false,
    });
    expect(resolveSubjectStatMapping("Algebra 1")).toMatchObject({
      primary: "INT",
      secondary: "WIS",
      stem: true,
    });
    expect(resolveSubjectStatMapping("Physics 1")).toMatchObject({
      primary: "INT",
      secondary: "PER",
      stem: true,
    });
    expect(resolveSubjectStatMapping("Chemistry 1")).toMatchObject({
      primary: "WIS",
      secondary: "PER",
      stem: true,
    });
    expect(resolveSubjectStatMapping("Introduction to Programming")).toMatchObject({
      primary: "AGI",
      secondary: "INT",
      stem: true,
    });
    expect(resolveSubjectStatMapping("Statistics and Probability")).toMatchObject({
      primary: "PER",
      secondary: "INT",
      stem: true,
    });
    expect(resolveSubjectStatMapping("Technical Writing")).toMatchObject({
      primary: "WIS",
      secondary: "PER",
      stem: false,
    });
    expect(resolveSubjectStatMapping("Control Systems")).toMatchObject({
      primary: "INT",
      secondary: "AGI",
      stem: true,
    });
    expect(resolveSubjectStatMapping("Embedded Robotics")).toMatchObject({
      primary: "INT",
      secondary: "AGI",
      stem: true,
    });
    expect(resolveSubjectStatMapping("AI and Algorithms")).toMatchObject({
      primary: "INT",
      secondary: "PER",
      stem: true,
    });
    // Word-boundary check: "Training" should NOT match "ai"
    expect(resolveSubjectStatMapping("Music Training")).toMatchObject({
      primary: "INT",
      secondary: undefined,
      stem: null,
      needsStemPrompt: true,
    });
    // Explicit override wins over table defaults
    expect(
      resolveSubjectStatMapping("Analysis 1", {
        primary: "PER",
        secondary: "AGI",
        stem: false,
      }),
    ).toMatchObject({
      primary: "PER",
      secondary: "AGI",
      stem: false,
      needsStemPrompt: false,
    });
    // STEM helper used by Kasaka
    expect(isStemSubject("Chemistry 1")).toBe(true);
    expect(isStemSubject("Introduction to Programming")).toBe(true);
    expect(isStemSubject("Languages")).toBe(false);
    expect(isStemSubject("History")).toBe(false);
    expect(isStemSubject("Maths")).toBe(true);
  });

  it("maps habit categories and defaults cleanly", () => {
    expect(resolveHabitStat("sport")).toBe("VIT");
    expect(resolveHabitStat("sleep")).toBe("VIT");
    expect(resolveHabitStat("reading")).toBe("WIS");
    expect(resolveHabitStat("planning")).toBe("PER");
    expect(resolveHabitStat("reflection")).toBe("PER");
    expect(resolveHabitStat("typing")).toBe("AGI");
    expect(resolveHabitStat("coding drills")).toBe("AGI");
    expect(resolveHabitStat("sport", "WIS")).toBe("WIS");
  });

  it("computes exact 70/30 floored split from baseSessionXp BEFORE shadow/gear/Red Gate bonuses", () => {
    expect(
      splitSessionStatXp(99, { primary: "INT", secondary: "WIS" }).entries,
    ).toEqual({ INT: 69, WIS: 29 }); // floor(69.3) = 69, floor(29.7) = 29
    expect(splitSessionStatXp(100, { primary: "INT" }).entries).toEqual({ INT: 100 });

    const base = createDefaultSystemSaveV2(T0);
    const boosted = {
      ...base,
      player: { ...base.player, xpBoostExpiresAt: T0 + 3_600_000 },
      inventory: {
        ...base.inventory,
        arisenShadowIds: ["kaisel" as const],
        equippedShadowId: "kaisel" as const,
        ownedEquipmentIds: ["elixir_of_focus" as const],
        equippedArtifactId: "elixir_of_focus" as const,
      },
    };
    // 180 min revision Red Gate: baseSessionXp = floor(180 * 1.2 * 1.5) = 324
    // totalXP is huge (>2500 with Kaisel/Elixir/Boost/+400), but stat XP uses 324!
    const res = completeStudySession(
      boosted,
      {
        minutes: 180,
        sessionType: "revision",
        mode: "red_gate_clear",
        subject: "Physics 1",
      },
      T0,
    );
    expect(res.xpBreakdown.baseSessionXp).toBe(324);
    expect(res.xpBreakdown.totalXP).toBeGreaterThan(2000);
    expect(res.statXpAwarded).toEqual({
      INT: Math.floor((324 * 70) / 100), // 226
      PER: Math.floor((324 * 30) / 100), // 97
    });
    expect(res.save.player.statXP.INT).toBe(226);
    expect(res.save.player.statXP.PER).toBe(97);
    expect(res.save.player.stats.INT).toBe(2); // floor(226 / 100)
    expect(res.save.player.stats.PER).toBe(0); // floor(97 / 100)
    expect(validateSystemSaveV2(res.save).ok).toBe(true);
  });
});

describe("SPEC-v2 §3.2: integrity rules", () => {
  it("enforces manual log has no gate bonus, rejects future times, overlaps, and duplicate sourceIds", () => {
    const base = createDefaultSystemSaveV2(T0);
    const start1 = T0 - 90 * TIME_CONSTANTS.msPerMinute;
    const end1 = T0 - 30 * TIME_CONSTANTS.msPerMinute;

    // Future rejected
    expect(
      validateSessionInterval(
        base,
        { startedAt: T0 - 60_000, endedAt: T0 + 60_000 },
        T0,
      ),
    ).toEqual({ ok: false, reason: "FUTURE_TIMESTAMP" });

    // Valid manual log -> 60m cours = 60 XP, 0 gold, no gate bonus
    const logged = logManualStudySession(
      base,
      {
        sourceId: "manual_1",
        startedAt: start1,
        endedAt: end1,
        sessionType: "cours",
        moduleId: "analysis-1",
        subject: "Analysis 1",
      },
      T0,
    );
    expect(logged.ok).toBe(true);
    if (!logged.ok) return;
    expect(logged.xpBreakdown.gateBonus).toBe(1);
    expect(logged.xpBreakdown.totalXP).toBe(60);
    expect(logged.goldBreakdown.totalGold).toBe(0);
    expect(logged.statXpAwarded).toEqual({ INT: 42, WIS: 18 });
    expect(logged.save.recordedSessions).toHaveLength(1);
    expect(validateSystemSaveV2(logged.save).ok).toBe(true);

    // Duplicate sourceId rejected
    expect(
      logManualStudySession(
        logged.save,
        {
          sourceId: "manual_1",
          startedAt: T0 - 200 * TIME_CONSTANTS.msPerMinute,
          endedAt: T0 - 150 * TIME_CONSTANTS.msPerMinute,
          sessionType: "td",
          subject: "Algebra 1",
        },
        T0,
      ),
    ).toEqual({ ok: false, reason: "DUPLICATE_SOURCE_ID" });

    // Overlapping session rejected
    const overlap = logManualStudySession(
      logged.save,
      {
        sourceId: "manual_2",
        startedAt: start1 + 10 * TIME_CONSTANTS.msPerMinute,
        endedAt: end1 + 10 * TIME_CONSTANTS.msPerMinute,
        sessionType: "td",
        subject: "Algebra 1",
      },
      T0,
    );
    expect(overlap.ok).toBe(false);
    if (!overlap.ok) {
      expect(overlap.reason).toBe("OVERLAPPING_SESSION");
      expect(overlap.conflictsWithId).toBe("manual_1");
    }

    // Back-to-back session (no overlap: end1 === start2) allowed
    const adjacent = logManualStudySession(
      logged.save,
      {
        sourceId: "manual_adj",
        startedAt: end1,
        endedAt: T0,
        sessionType: "td",
        subject: "Algebra 1",
      },
      T0,
    );
    expect(adjacent.ok).toBe(true);
  });

  it("pays habits and daily quest set strictly once per local day and enforces unique sourceId on quests", () => {
    const base = createDefaultSystemSaveV2(T0);
    const tz = { timeZone: "UTC" };

    // Habit claim once per day + 10 stat XP
    const h1 = claimHabit(base, { habitId: "morning_run", habitCategory: "sport" }, T0, tz);
    expect(h1.ok).toBe(true);
    if (!h1.ok) return;
    expect(h1.stat).toBe("VIT");
    expect(h1.save.player.statXP.VIT).toBe(10);
    expect(h1.save.player.totalXP).toBe(10);
    expect(h1.save.player.gold).toBe(5);

    const h2 = claimHabit(
      h1.save,
      { habitId: "morning_run", habitCategory: "sport" },
      T0 + 3600_000,
      tz,
    );
    expect(h2.ok).toBe(false);
    if (!h2.ok) expect(h2.reason).toBe("ALREADY_CLAIMED_TODAY");

    // Next day allowed
    const hNextDay = claimHabit(
      h1.save,
      { habitId: "morning_run", habitCategory: "sport" },
      T0 + TIME_CONSTANTS.msPerDay,
      tz,
    );
    expect(hNextDay.ok).toBe(true);
    if (!hNextDay.ok) return;

    // Daily quest set once per day
    const d1 = claimDailyQuestSet(hNextDay.save, T0, tz);
    expect(d1.ok).toBe(true);
    if (!d1.ok) return;
    expect(
      claimDailyQuestSet(d1.save, T0 + 1000, tz),
    ).toMatchObject({ ok: false, reason: "ALREADY_CLAIMED_TODAY" });

    // Quest & weekly quest sourceId idempotency
    const q1 = claimQuest(d1.save, { sourceId: "q_1", baseXP: 20, baseGold: 15 }, T0, tz);
    expect(q1.ok).toBe(true);
    if (!q1.ok) return;
    expect(
      claimQuest(q1.save, { sourceId: "q_1", baseXP: 20, baseGold: 15 }, T0 + 1000, tz),
    ).toEqual({ ok: false, reason: "DUPLICATE_SOURCE_ID" });

    const w1 = claimWeeklyQuest(q1.save, { sourceId: "w_1", baseXP: 50, baseGold: 30 }, T0, tz);
    expect(w1.ok).toBe(true);
    if (!w1.ok) return;
    expect(
      claimWeeklyQuest(w1.save, { sourceId: "w_1", baseXP: 50, baseGold: 30 }, T0 + 1000, tz),
    ).toEqual({ ok: false, reason: "DUPLICATE_SOURCE_ID" });

    expect(
      auditLedgerTotals(w1.save.ledger, w1.save.player.totalXP, w1.save.player.gold).ok,
    ).toBe(true);
    expect(validateSystemSaveV2(w1.save).ok).toBe(true);
  });

  it("caps Streak Shields at 2 held before charging gold and clamps penalty gold to 0", () => {
    const rich = {
      ...createDefaultSystemSaveV2(T0),
      player: {
        ...createDefaultSystemSaveV2(T0).player,
        gold: 1000,
      },
      ledger: [
        {
          id: "seed_gold",
          currency: "gold" as const,
          source: "quest" as const,
          amount: 1000,
          time: T0,
        },
      ],
    };

    const s1 = purchaseShopItem(rich, "streak_shield", T0);
    expect(s1.ok).toBe(true);
    if (!s1.ok) return;
    const s2 = purchaseShopItem(s1.save, "streak_shield", T0 + 1000);
    expect(s2.ok).toBe(true);
    if (!s2.ok) return;
    expect(s2.save.player.streakShields).toBe(CONSUMABLE_BALANCE.streak_shield.maxHeld);

    const goldBeforeCap = s2.save.player.gold;
    const s3 = purchaseShopItem(s2.save, "streak_shield", T0 + 2000);
    expect(s3).toEqual({
      ok: false,
      reason: "MAX_STREAK_SHIELDS_HELD",
      maxHeld: 2,
      currentHeld: 2,
    });
    expect(s2.save.player.gold).toBe(goldBeforeCap);

    // Penalty clamps at 0 gold (no debt)
    const broke = createDefaultSystemSaveV2(T0);
    const p = triggerMissedDailyQuestSetPenalty(broke, T0).save;
    const ignored = ignorePenaltyQuest(p, T0 + 1000);
    expect(ignored.ok).toBe(true);
    if (!ignored.ok) return;
    expect(ignored.goldCharged).toBe(0);
    expect(ignored.save.player.gold).toBe(0);
    expect(validateSystemSaveV2(ignored.save).ok).toBe(true);
  });
});

describe("SPEC-v2 §3.3: Boss Raids", () => {
  it("deals gate damage (not manual log damage), awards 300 gold + trophy once, and misses with zero penalty", () => {
    const base = createDefaultSystemSaveV2(T0);
    const examDateMs = T0 + 5 * TIME_CONSTANTS.msPerDay;
    const created = createBossRaid(
      base,
      {
        id: "raid_alg",
        moduleId: "algebra-1",
        moduleName: "Algebra 1",
        examDateMs,
        targetMinutes: 100,
      },
      T0,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // Manual study log does NOT damage raids
    const manual = logManualStudySession(
      created.save,
      {
        sourceId: "man_alg",
        startedAt: T0 - 60 * TIME_CONSTANTS.msPerMinute,
        endedAt: T0,
        sessionType: "cours",
        moduleId: "algebra-1",
        subject: "Algebra 1",
      },
      T0,
    );
    expect(manual.ok).toBe(true);
    if (!manual.ok) return;
    expect(manual.save.progress.bossRaids?.[0].damageMinutes).toBe(0);

    // Gate clear for 60 min damages raid by 60 (not yet cleared)
    const g1 = startGate(
      manual.save,
      {
        id: "gate_alg_1",
        durationMinutes: 60,
        moduleId: "algebra-1",
        subject: "Algebra 1",
        sessionType: "td",
      },
      T0 + 1000,
    );
    expect(g1.ok).toBe(true);
    if (!g1.ok) return;
    const c1 = completeActiveGate(g1.save, T0 + 1000 + 60 * TIME_CONSTANTS.msPerMinute);
    expect(c1.ok).toBe(true);
    if (!c1.ok) return;
    expect(c1.raidResult.damagedRaidIds).toEqual(["raid_alg"]);
    expect(c1.raidResult.clearedRaids).toHaveLength(0);
    expect(c1.save.progress.bossRaids?.[0].damageMinutes).toBe(60);

    // Gate retreat after 40 min clears the raid (60 + 40 = 100)
    const t2 = T0 + 1000 + 70 * TIME_CONSTANTS.msPerMinute;
    const g2 = startGate(
      c1.save,
      {
        id: "gate_alg_2",
        durationMinutes: 60,
        moduleId: "algebra-1",
        subject: "Algebra 1",
        sessionType: "revision",
      },
      t2,
    );
    expect(g2.ok).toBe(true);
    if (!g2.ok) return;
    const r2 = retreatActiveGate(g2.save, t2 + 40 * TIME_CONSTANTS.msPerMinute);
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.raidResult.goldAwarded).toBe(BOSS_RAID_BALANCE.clearGoldReward);
    expect(r2.raidResult.trophiesAdded).toHaveLength(1);
    expect(r2.save.progress.bossRaids?.[0].status).toBe("cleared");
    expect(r2.save.progress.totalBossesDefeated).toBe(1);

    // Calling damage again on cleared raid never pays twice
    const extraDmg = applyGateDamageToRaids(
      r2.save,
      { moduleId: "algebra-1", gateMinutes: 60 },
      t2 + 120 * TIME_CONSTANTS.msPerMinute,
    );
    expect(extraDmg.goldAwarded).toBe(0);
    expect(extraDmg.clearedRaids).toHaveLength(0);

    // Second raid that expires costs nothing
    const created2 = createBossRaid(
      r2.save,
      {
        id: "raid_phys",
        moduleId: "physics-1",
        moduleName: "Physics 1",
        examDateMs: T0 + 2 * TIME_CONSTANTS.msPerDay,
        targetMinutes: 120,
      },
      T0 + 1000,
    );
    expect(created2.ok).toBe(true);
    if (!created2.ok) return;
    const goldBefore = created2.save.player.gold;
    const xpBefore = created2.save.player.totalXP;
    const expired = evaluateExpiredRaids(created2.save, T0 + 3 * TIME_CONSTANTS.msPerDay);
    expect(expired.missedRaidIds).toEqual(["raid_phys"]);
    expect(expired.save.player.gold).toBe(goldBefore);
    expect(expired.save.player.totalXP).toBe(xpBefore);
    expect(
      auditLedgerTotals(
        expired.save.ledger,
        expired.save.player.totalXP,
        expired.save.player.gold,
      ).ok,
    ).toBe(true);
    expect(validateSystemSaveV2(expired.save).ok).toBe(true);
  });
});

describe("STATUS banner priority & S1 curriculum seed", () => {
  it("prioritizes Penalty > Gate running > Red Gate > Blue Gate", () => {
    const base = createDefaultSystemSaveV2(T0);
    const modules = NHSAST_S1_SEED_SEMESTER.modules;
    const weeklyMinutes = computeWeeklyMinutesByModule([], modules, T0);

    // 4. Default -> Blue Gate suggestion
    const b4 = selectStatusBanner({
      save: base,
      modules,
      weeklyMinutesByModule: weeklyMinutes,
      nowMs: T0,
    });
    expect(b4.tone).toBe("blue_gate");

    // 3a. Planned 3h block -> Red Gate
    const b3a = selectStatusBanner({
      save: base,
      modules,
      weeklyMinutesByModule: weeklyMinutes,
      nowMs: T0,
      plannedFree3hBlock: true,
    });
    expect(b3a.tone).toBe("red_gate");

    // 3b. Active raid near -> Red Gate
    const withRaid = createBossRaid(
      base,
      {
        id: "r1",
        moduleId: "analysis-1",
        moduleName: "Analysis 1",
        examDateMs: T0 + 3 * TIME_CONSTANTS.msPerDay,
        targetMinutes: 180,
      },
      T0,
    );
    expect(withRaid.ok).toBe(true);
    if (!withRaid.ok) return;
    const b3b = selectStatusBanner({
      save: withRaid.save,
      modules,
      weeklyMinutesByModule: weeklyMinutes,
      nowMs: T0,
    });
    expect(b3b.tone).toBe("red_gate");

    // 2. Active gate overrides Red Gate
    const withGate = startGate(
      withRaid.save,
      { id: "g1", durationMinutes: 45, moduleId: "algebra-1", subject: "Algebra 1", sessionType: "td" },
      T0,
    );
    expect(withGate.ok).toBe(true);
    if (!withGate.ok) return;
    const b2 = selectStatusBanner({
      save: withGate.save,
      modules,
      weeklyMinutesByModule: weeklyMinutes,
      nowMs: T0,
    });
    expect(b2.tone).toBe("gate_running");

    // 1. Penalty overrides active gate
    const withPenalty = triggerMissedDailyQuestSetPenalty(withGate.save, T0).save;
    const b1 = selectStatusBanner({
      save: withPenalty,
      modules,
      weeklyMinutesByModule: weeklyMinutes,
      nowMs: T0,
    });
    expect(b1.tone).toBe("penalty");
  });

  it("keeps seeded NHSAST S1 coefficients/weights null and unverified, and handles empty modules", () => {
    expect(NHSAST_S1_SEED_SEMESTER.verified).toBe(false);
    expect(NHSAST_S1_SEED_SEMESTER.modules).toHaveLength(6);
    for (const mod of NHSAST_S1_SEED_SEMESTER.modules) {
      expect(mod.coefficient).toBeNull();
      expect(mod.credits).toBeNull();
      expect(mod.evaluation).toEqual([]);
      expect(computeModuleCurrentAverage(mod)).toBeNull();
    }
    expect(computeWeeklyMinutesByModule([], [], T0)).toEqual({});
    const emptyBanner = selectStatusBanner({
      save: createDefaultSystemSaveV2(T0),
      modules: [],
      weeklyMinutesByModule: {},
      nowMs: T0,
    });
    expect(emptyBanner.tone).toBe("blue_gate");
  });
});
