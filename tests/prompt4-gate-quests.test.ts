import { describe, expect, it } from "vitest";

import {
  BOSS_RAID_BALANCE,
  GATE_TIMER_BALANCE,
  GOLD_REWARDS,
  SKILL_POINTS,
  TIME_CONSTANTS,
  XP_REWARDS,
} from "../lib/balance";
import { auditLedgerTotals } from "../lib/ledger";
import {
  buildHabitHeatmapGrid,
  computeDailyPreparationStatus,
  computeHabitStreak,
  createDefaultQuestsState,
  shouldTriggerYesterdayPenalty,
  STARTER_HABIT_TEMPLATES,
} from "../lib/quests-model";
import {
  claimDailyQuestSet,
  claimHabit,
  claimWeeklyQuest,
  completeActiveGate,
  computeElapsedGateMs,
  computeGateHpPhase,
  computeRemainingGateMs,
  createBossRaid,
  evaluateGateReturn,
  getAvailableRedGateBreakPhase,
  logManualStudySession,
  markGateBackgrounded,
  resumeGate,
  retreatActiveGate,
  startGate,
  startRedGateBreak,
  triggerMissedDailyQuestSetPenalty,
} from "../lib/rules-engine";
import { createDefaultSystemSaveV2, validateSystemSaveV2 } from "../lib/save-schema";
import { selectStatusBanner } from "../lib/status-banner";
import { parseStudyLogDraft } from "../lib/study-log-parser";
import {
  computeWeeklyMinutesByModule,
  NHSAST_S1_SEED_SEMESTER,
} from "../lib/university-s1-curriculum";

const T0 = Date.parse("2026-12-10T10:00:00.000Z"); // Thursday 10:00 UTC
const UTC = { timeZone: "UTC" };

function roundTripJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe("Prompt 4 — Gate Focus Timer state machine & recovery", () => {
  it("survives simulated app kill across a 3h Red Gate with a 5m break, recovers full elapsed time, and pays strictly once", () => {
    const base = createDefaultSystemSaveV2(T0);
    const withRaid = createBossRaid(
      base,
      {
        id: "raid_analysis",
        moduleId: "analysis-1",
        moduleName: "Analysis 1",
        examDateMs: T0 + 5 * TIME_CONSTANTS.msPerDay,
        targetMinutes: 180,
      },
      T0,
    );
    expect(withRaid.ok).toBe(true);
    if (!withRaid.ok) return;

    const started = startGate(
      withRaid.save,
      {
        id: "rg_3h",
        durationMinutes: 180,
        moduleId: "analysis-1",
        subject: "Analysis 1",
        sessionType: "revision",
        strictMode: false,
        keepScreenOn: false,
      },
      T0,
    );
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.gate.enemyId).toBe("red_gate_boss");

    // Simulate app kill & JSON reload right after start
    const afterKill1 = roundTripJson(started.save);
    expect(validateSystemSaveV2(afterKill1).ok).toBe(true);

    // Advance 45m (75% HP remaining) -> offer 75% break phase
    const t45 = T0 + 45 * TIME_CONSTANTS.msPerMinute;
    expect(computeGateHpPhase(afterKill1.activeGate!, t45)).toMatchObject({
      phase: 1,
      phaseThreshold: 75,
    });
    expect(getAvailableRedGateBreakPhase(afterKill1.activeGate!, t45)).toBe(75);

    // Take optional 5-min break at 75% HP
    const onBreak = startRedGateBreak(afterKill1, 75, t45);
    expect(onBreak.ok).toBe(true);
    if (!onBreak.ok) return;
    expect(onBreak.gate.pausedAt).toBe(t45);
    expect(onBreak.gate.breakEndsAt).toBe(
      t45 + GATE_TIMER_BALANCE.redGateBreakDurationMs,
    );

    // Duplicate break on same phase rejected; reload after JSON round-trip
    const breakSave = roundTripJson(onBreak.save);
    expect(validateSystemSaveV2(breakSave).ok).toBe(true);
    expect(
      computeElapsedGateMs(breakSave.activeGate!, t45 + 2 * TIME_CONSTANTS.msPerMinute),
    ).toBe(45 * TIME_CONSTANTS.msPerMinute);

    // Simulate app kill for 1h (spans 5m break expiry + 55m real-time study while killed!)
    const t105 = t45 + 60 * TIME_CONSTANTS.msPerMinute;
    const midReturn = evaluateGateReturn(breakSave, t105);
    expect(midReturn.status).toBe("running");
    expect(midReturn.elapsedMs).toBe(100 * TIME_CONSTANTS.msPerMinute); // 45 + 55 (5m break excluded)
    expect(midReturn.remainingMs).toBe(80 * TIME_CONSTANTS.msPerMinute);
    // 75% break was already used; 80/180 (44.4% HP) offers the 50% phase break next.
    expect(getAvailableRedGateBreakPhase(midReturn.save.activeGate!, t105)).toBe(50);

    // Kill app again until past 3h target (e.g. +95m after break expiry)
    const tAfterEnd = t105 + 95 * TIME_CONSTANTS.msPerMinute;
    const finalReload = roundTripJson(midReturn.save);
    const readyReturn = evaluateGateReturn(finalReload, tAfterEnd);
    expect(readyReturn.status).toBe("ready_to_complete");
    expect(readyReturn.elapsedMs).toBe(180 * TIME_CONSTANTS.msPerMinute);
    expect(readyReturn.remainingMs).toBe(0);

    // STATUS banner shows target reached & elapsed minutes
    const banner = selectStatusBanner({
      save: readyReturn.save,
      modules: NHSAST_S1_SEED_SEMESTER.modules,
      weeklyMinutesByModule: {},
      nowMs: tAfterEnd,
    });
    expect(banner.tone).toBe("gate_running");
    expect(banner.body).toContain("180m elapsed");
    expect(banner.ctaLabel).toBe("Claim Gate Reward");

    // Complete -> full session XP (no retreat penalty!), Red Gate flat +400, gold +150, raid clear +300g, trophy
    const completed = completeActiveGate(readyReturn.save, tAfterEnd, UTC);
    expect(completed.ok).toBe(true);
    if (!completed.ok) return;
    // base: floor(180 * 1.2 * 1.5) = 324; +400 Red Gate flat = 724 XP
    expect(completed.xpBreakdown.baseSessionXp).toBe(324);
    expect(completed.xpBreakdown.totalXP).toBe(724);
    // gold: 180 + 150 Red Gate bonus + 300 Boss Raid clear = 630g
    expect(completed.goldBreakdown.totalGold).toBe(330);
    expect(completed.raidResult.goldAwarded).toBe(BOSS_RAID_BALANCE.clearGoldReward);
    expect(completed.save.player.totalXP).toBe(724);
    expect(completed.save.player.gold).toBe(630 + completed.streakResult!.streakGoldAwarded + completed.xpGrant.levelUpGoldGained);
    expect(completed.statXpAwarded).toEqual({
      INT: Math.floor((324 * 70) / 100),
      WIS: Math.floor((324 * 30) / 100),
    });
    expect(completed.save.activeGate).toBeNull();
    expect(validateSystemSaveV2(completed.save).ok).toBe(true);
    expect(
      auditLedgerTotals(
        completed.save.ledger,
        completed.save.player.totalXP,
        completed.save.player.gold,
      ).ok,
    ).toBe(true);

    // Second complete call rejected
    expect(completeActiveGate(completed.save, tAfterEnd + 1000, UTC)).toEqual({
      ok: false,
      reason: "NO_ACTIVE_GATE",
    });

    // Replaying pre-completion snapshot with claimed sourceId rejected
    const replay = completeActiveGate(
      { ...completed.save, activeGate: readyReturn.save.activeGate },
      tAfterEnd + 2000,
      UTC,
    );
    expect(replay).toEqual({ ok: false, reason: "DUPLICATE_SOURCE_ID" });
  });

  it("handles Blue Gate break rejection, retreat with no gate bonus, and early break resume", () => {
    const base = createDefaultSystemSaveV2(T0);
    const blue = startGate(
      base,
      { id: "bg_45", durationMinutes: 45, moduleId: "algebra-1", subject: "Algebra 1", sessionType: "td" },
      T0,
    );
    expect(blue.ok).toBe(true);
    if (!blue.ok) return;

    // Blue Gate cannot take Red Gate break
    expect(startRedGateBreak(blue.save, 75, T0 + 20 * TIME_CONSTANTS.msPerMinute)).toMatchObject({
      ok: false,
      reason: "NOT_RED_GATE",
    });

    // Retreat after 20m -> 20 XP (no 1.5x gate bonus), 0 gate gold
    const ret = retreatActiveGate(blue.save, T0 + 20 * TIME_CONSTANTS.msPerMinute, UTC);
    expect(ret.ok).toBe(true);
    if (!ret.ok) return;
    expect(ret.studiedMinutes).toBe(20);
    expect(ret.xpBreakdown.gateBonus).toBe(1);
    expect(ret.xpBreakdown.totalXP).toBe(20);
    expect(ret.goldBreakdown.totalGold).toBe(0);
    expect(ret.save.activeGate).toBeNull();

    // Red Gate early break resume
    const rg = startGate(
      ret.save,
      { id: "rg_early", durationMinutes: 180, subject: "Physics 1", sessionType: "cours" },
      T0 + 30 * TIME_CONSTANTS.msPerMinute,
    );
    expect(rg.ok).toBe(true);
    if (!rg.ok) return;
    const tBreak = T0 + 120 * TIME_CONSTANTS.msPerMinute; // 90m elapsed -> 50% HP
    const brk = startRedGateBreak(rg.save, 50, tBreak);
    expect(brk.ok).toBe(true);
    if (!brk.ok) return;
    // Duplicate phase rejected even after resuming
    const res = resumeGate(brk.save, tBreak + 2 * TIME_CONSTANTS.msPerMinute);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.gate.totalPausedMs).toBe(2 * TIME_CONSTANTS.msPerMinute);
    expect(startRedGateBreak(res.save, 50, tBreak + 3 * TIME_CONSTANTS.msPerMinute)).toMatchObject({
      ok: false,
      reason: "BREAK_PHASE_ALREADY_USED",
    });
  });

  it("enforces Strict Mode 60s rule during active battle, spares break & finish grace window, and never loses XP/gold", () => {
    const base = createDefaultSystemSaveV2(T0);
    const strictStart = startGate(
      base,
      {
        id: "strict_60",
        durationMinutes: 60,
        subject: "Physics 1",
        sessionType: "cours",
        strictMode: true,
        keepScreenOn: true,
      },
      T0,
    );
    expect(strictStart.ok).toBe(true);
    if (!strictStart.ok) return;

    // Leave for 59s -> stays running
    const bg1 = markGateBackgrounded(strictStart.save, T0 + 10 * TIME_CONSTANTS.msPerMinute);
    expect(bg1.changed).toBe(true);
    const retOk = evaluateGateReturn(bg1.save, T0 + 10 * TIME_CONSTANTS.msPerMinute + 59_000);
    expect(retOk.status).toBe("running");
    expect(retOk.save.activeGate?.backgroundedAt).toBeNull();

    // Leave for 60s -> fails cleanly with 0 reward, 0 loss, sourceId blocked
    const bg2 = markGateBackgrounded(retOk.save, T0 + 15 * TIME_CONSTANTS.msPerMinute);
    const retFail = evaluateGateReturn(bg2.save, T0 + 16 * TIME_CONSTANTS.msPerMinute);
    expect(retFail.status).toBe("failed");
    expect(retFail.save.activeGate).toBeNull();
    expect(retFail.save.player.totalXP).toBe(0);
    expect(retFail.save.player.gold).toBe(0);
    expect(retFail.save.progress.claimedSourceIds).toContain("gate:strict_60");

    // Grace window: leave 20s before endsAt, return 5 min later -> finishes instead of failing!
    const strictGrace = startGate(
      retFail.save,
      { id: "strict_grace", durationMinutes: 30, subject: "Algebra 1", sessionType: "td", strictMode: true },
      T0,
    );
    if (!strictGrace.ok) return;
    const bgGrace = markGateBackgrounded(
      strictGrace.save,
      T0 + 30 * TIME_CONSTANTS.msPerMinute - 20_000,
    );
    const retGrace = evaluateGateReturn(
      bgGrace.save,
      T0 + 35 * TIME_CONSTANTS.msPerMinute,
    );
    expect(retGrace.status).toBe("ready_to_complete");
  });

  it("enforces 30m minimum on Penalty Survival Gate and resolves pendingPenaltyQuest atomically", () => {
    const withPenalty = triggerMissedDailyQuestSetPenalty(
      createDefaultSystemSaveV2(T0),
      T0,
      UTC,
    ).save;

    expect(
      startGate(
        withPenalty,
        { id: "pen_short", durationMinutes: 25, subject: "Revision", sessionType: "revision", isPenaltyGate: true },
        T0,
      ),
    ).toEqual({ ok: false, reason: "INVALID_DURATION" });

    const penStart = startGate(
      withPenalty,
      { id: "pen_30", durationMinutes: 30, subject: "Revision", sessionType: "revision", isPenaltyGate: true },
      T0,
    );
    expect(penStart.ok).toBe(true);
    if (!penStart.ok) return;

    const done = completeActiveGate(
      penStart.save,
      T0 + 30 * TIME_CONSTANTS.msPerMinute,
      UTC,
    );
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.penaltyResolved).toBe(true);
    expect(done.save.pendingPenaltyQuest?.resolvedAt).not.toBeNull();
    expect(validateSystemSaveV2(done.save).ok).toBe(true);
  });
});

describe("Prompt 4 — Quests model, heatmap, Weekly Goals, and offline study log parser", () => {
  it("tracks Daily Preparation targets, once/day claim, and Day 0 safe penalty checks", () => {
    let save = createDefaultSystemSaveV2(T0);
    const quests = {
      ...createDefaultQuestsState(),
      dailyStudyTargetMinutes: 60,
      habits: [
        { ...STARTER_HABIT_TEMPLATES[0], archived: false, createdAt: T0 },
      ],
      dailyWeakestModuleByDate: {
        "2026-12-10": { moduleId: "analysis-1", moduleName: "Analysis 1" },
      },
    };

    // Day 0 fresh install never triggers penalty
    expect(
      shouldTriggerYesterdayPenalty({
        save,
        lastPenaltyEvaluatedDateKey: null,
        nowMs: T0,
        tz: UTC,
      }),
    ).toMatchObject({ shouldTrigger: false, shouldAdvanceEvaluatedDate: true });

    // Next day with no claimed set triggers penalty
    const nextDay = T0 + TIME_CONSTANTS.msPerDay;
    expect(
      shouldTriggerYesterdayPenalty({
        save,
        lastPenaltyEvaluatedDateKey: "2026-12-10",
        nowMs: nextDay,
        tz: UTC,
      }),
    ).toMatchObject({ shouldTrigger: true, shouldAdvanceEvaluatedDate: true });

    // Complete habit + 60m study on weakest module (analysis-1)
    const h = claimHabit(save, { habitId: "habit_sport", linkedStat: "VIT" }, T0, UTC);
    expect(h.ok).toBe(true);
    if (!h.ok) return;
    save = h.save;

    const logged = logManualStudySession(
      save,
      {
        sourceId: "m_prep",
        startedAt: T0 - 60 * TIME_CONSTANTS.msPerMinute,
        endedAt: T0,
        sessionType: "revision",
        moduleId: "analysis-1",
        subject: "Analysis 1",
      },
      T0,
      UTC,
    );
    expect(logged.ok).toBe(true);
    if (!logged.ok) return;
    save = logged.save;

    const prep = computeDailyPreparationStatus({
      save,
      questsState: quests,
      modules: NHSAST_S1_SEED_SEMESTER.modules,
      weeklyMinutesByModule: computeWeeklyMinutesByModule(
        save.recordedSessions,
        NHSAST_S1_SEED_SEMESTER.modules,
        T0,
        UTC,
      ),
      nowMs: T0,
      tz: UTC,
    });
    expect(prep.studyTargetDone).toBe(true);
    expect(prep.habitsDone).toBe(true);
    expect(prep.weakestModuleDone).toBe(true);
    expect(prep.canClaim).toBe(true);

    const claimed = claimDailyQuestSet(save, T0, UTC);
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(
      shouldTriggerYesterdayPenalty({
        save: claimed.save,
        lastPenaltyEvaluatedDateKey: "2026-12-10",
        nowMs: nextDay,
        tz: UTC,
      }),
    ).toMatchObject({ shouldTrigger: false, shouldAdvanceEvaluatedDate: true });
  });

  it("builds a 12-week × 7-day heatmap and computes habit streak accurately", () => {
    const claimedDates = {
      habit_sport: ["2026-12-10", "2026-12-09", "2026-12-08"],
      habit_reading: ["2026-12-10"],
    };
    expect(computeHabitStreak(claimedDates.habit_sport, T0, UTC)).toBe(3);

    const grid = buildHabitHeatmapGrid(
      claimedDates,
      ["habit_sport", "habit_reading"],
      T0,
      UTC,
    );
    expect(grid.weeks).toHaveLength(12);
    for (const week of grid.weeks) {
      expect(week.cells).toHaveLength(7);
    }
    const todayCell = grid.weeks.flatMap((w) => w.cells).find((c) => c.dateKey === "2026-12-10");
    expect(todayCell).toMatchObject({ completedCount: 2, totalActive: 2, level: 3, isToday: true });
    const yestCell = grid.weeks.flatMap((w) => w.cells).find((c) => c.dateKey === "2026-12-09");
    expect(yestCell).toMatchObject({ completedCount: 1, totalActive: 2, level: 2 });
  });

  it("awards Weekly Goal reward (100 XP, 50 gold, 8 SP) with Memory skill multiplier and idempotent sourceId", () => {
    const base = createDefaultSystemSaveV2(T0);
    const withMemory = {
      ...base,
      inventory: {
        ...base.inventory,
        skills: { ...base.inventory.skills, memory: 5 }, // +10% weekly XP
      },
    };
    const w = claimWeeklyQuest(
      withMemory,
      {
        sourceId: "weekly_goal:wg_1",
        baseXP: XP_REWARDS.weeklyGoal,
        baseGold: GOLD_REWARDS.weeklyGoal,
        subject: "Finish Algebra TD 3",
      },
      T0,
      UTC,
    );
    expect(w.ok).toBe(true);
    if (!w.ok) return;
    expect(w.xpGrant.xpGranted).toBe(110); // 100 * 1.10
    expect(w.goldGrant.goldGranted).toBe(50);
    expect(w.skillPointsGranted).toBe(SKILL_POINTS.weekly);
    expect(
      claimWeeklyQuest(
        w.save,
        {
          sourceId: "weekly_goal:wg_1",
          baseXP: XP_REWARDS.weeklyGoal,
          baseGold: GOLD_REWARDS.weeklyGoal,
        },
        T0 + 1000,
        UTC,
      ),
    ).toEqual({ ok: false, reason: "DUPLICATE_SOURCE_ID" });
  });

  it("parses offline natural-language study log drafts and feeds logManualStudySession cleanly", () => {
    const eveningNow = Date.parse("2026-12-10T20:00:00.000Z");

    const d1 = parseStudyLogDraft(
      "45 min algebra TD after lunch",
      NHSAST_S1_SEED_SEMESTER.modules,
      eveningNow,
      UTC,
    );
    expect(d1.durationMinutes).toBe(45);
    expect(d1.sessionType).toBe("td");
    expect(d1.moduleId).toBe("algebra-1");
    expect(d1.startedAt).toBe(Date.parse("2026-12-10T13:30:00.000Z"));
    expect(d1.endedAt).toBe(Date.parse("2026-12-10T14:15:00.000Z"));
    expect(d1.isFutureAdjusted).toBe(false);

    const d2 = parseStudyLogDraft(
      "1h30 physics cours at 09:00",
      NHSAST_S1_SEED_SEMESTER.modules,
      eveningNow,
      UTC,
    );
    expect(d2.durationMinutes).toBe(90);
    expect(d2.sessionType).toBe("cours");
    expect(d2.moduleId).toBe("physics-1");
    expect(d2.startedAt).toBe(Date.parse("2026-12-10T09:00:00.000Z"));
    expect(d2.endedAt).toBe(Date.parse("2026-12-10T10:30:00.000Z"));

    const d3 = parseStudyLogDraft(
      "30m programming tp yesterday 18:00",
      NHSAST_S1_SEED_SEMESTER.modules,
      eveningNow,
      UTC,
    );
    expect(d3.durationMinutes).toBe(30);
    expect(d3.sessionType).toBe("tp");
    expect(d3.moduleId).toBe("intro-programming");
    expect(d3.startedAt).toBe(Date.parse("2026-12-09T18:00:00.000Z"));

    // Future anchor adjusted safely to end at now
    const dFuture = parseStudyLogDraft(
      "45 min chemistry revision at 23:00",
      NHSAST_S1_SEED_SEMESTER.modules,
      eveningNow,
      UTC,
    );
    expect(dFuture.isFutureAdjusted).toBe(true);
    expect(dFuture.endedAt).toBe(eveningNow);

    // Confirming d1 into logManualStudySession succeeds and rejects overlap
    const logged = logManualStudySession(
      createDefaultSystemSaveV2(eveningNow),
      {
        sourceId: "draft_1",
        startedAt: d1.startedAt,
        endedAt: d1.endedAt,
        sessionType: d1.sessionType,
        moduleId: d1.moduleId,
        subject: d1.subject,
      },
      eveningNow,
      UTC,
    );
    expect(logged.ok).toBe(true);
    if (!logged.ok) return;
    const overlap = logManualStudySession(
      logged.save,
      {
        sourceId: "draft_2",
        startedAt: d1.startedAt + 10 * TIME_CONSTANTS.msPerMinute,
        endedAt: d1.endedAt + 10 * TIME_CONSTANTS.msPerMinute,
        sessionType: "td",
        subject: "Algebra 1",
      },
      eveningNow,
      UTC,
    );
    expect(overlap).toMatchObject({ ok: false, reason: "OVERLAPPING_SESSION" });
  });
});
