import { describe, expect, it } from "vitest";

import { TIME_CONSTANTS } from "../lib/balance";
import { auditLedgerTotals } from "../lib/ledger";
import {
  completeActiveGate,
  computeElapsedGateMs,
  computeRemainingGateMs,
  evaluateDailyRollover,
  getStreakDayGoldBase,
  getStreakGoldTier,
  pauseGate,
  recordStreakProgress,
  resumeGate,
  startGate,
} from "../lib/rules-engine";
import { createDefaultSystemSaveV2, validateSystemSaveV2 } from "../lib/save-schema";

describe("rules engine: timezones, DST, midnight crossings, streaks, and gates", () => {
  it("handles midnight crossings and prevents double-increment on same day", () => {
    const start = createDefaultSystemSaveV2(Date.parse("2026-12-25T23:59:59.000Z"));
    const d1 = recordStreakProgress(start, Date.parse("2026-12-25T23:59:59.000Z"), {
      timeZone: "UTC",
    });
    expect(d1.streakIncremented).toBe(true);
    expect(d1.newStreak).toBe(1);
    expect(d1.streakGoldAwarded).toBe(10);

    // 2 seconds later crosses midnight -> day 2
    const d2 = recordStreakProgress(d1.save, Date.parse("2026-12-26T00:00:01.000Z"), {
      timeZone: "UTC",
    });
    expect(d2.streakIncremented).toBe(true);
    expect(d2.newStreak).toBe(2);
    expect(d2.streakGoldAwarded).toBe(10);

    // Same day again -> no double increment, no double gold
    const d2Again = recordStreakProgress(
      d2.save,
      Date.parse("2026-12-26T22:00:00.000Z"),
      { timeZone: "UTC" },
    );
    expect(d2Again.streakIncremented).toBe(false);
    expect(d2Again.newStreak).toBe(2);
    expect(d2Again.streakGoldAwarded).toBe(0);

    // Clock skewed backwards -> safe no-op
    const skew = recordStreakProgress(
      d2Again.save,
      Date.parse("2026-12-26T10:00:00.000Z"),
      { timeZone: "UTC" },
    );
    expect(skew.streakIncremented).toBe(false);
    expect(skew.save.player.lastStudyAt).toBe(Date.parse("2026-12-26T22:00:00.000Z"));
    expect(validateSystemSaveV2(skew.save).ok).toBe(true);
  });

  it("computes all 5 streak gold tiers accurately", () => {
    expect(getStreakGoldTier(1)).toBe(1);
    expect(getStreakGoldTier(6)).toBe(1);
    expect(getStreakDayGoldBase(6)).toBe(10);

    expect(getStreakGoldTier(7)).toBe(2);
    expect(getStreakGoldTier(13)).toBe(2);
    expect(getStreakDayGoldBase(7)).toBe(20);

    expect(getStreakGoldTier(14)).toBe(3);
    expect(getStreakGoldTier(20)).toBe(3);
    expect(getStreakDayGoldBase(14)).toBe(30);

    expect(getStreakGoldTier(21)).toBe(4);
    expect(getStreakGoldTier(27)).toBe(4);
    expect(getStreakDayGoldBase(21)).toBe(40);

    expect(getStreakGoldTier(28)).toBe(5);
    expect(getStreakGoldTier(100)).toBe(5);
    expect(getStreakDayGoldBase(100)).toBe(50);
  });

  it("handles DST spring-forward (23h) and fall-back (25h) days in America/New_York", () => {
    const ny = { timeZone: "America/New_York" };

    // Spring-forward: 2026-03-08 (23h day in NY)
    const beforeSpring = Date.parse("2026-03-07T15:00:00.000Z"); // 10:00 EST Mar 7
    const onSpring = Date.parse("2026-03-08T14:00:00.000Z"); // 10:00 EDT Mar 8 (23h later)
    const s1 = recordStreakProgress(createDefaultSystemSaveV2(beforeSpring), beforeSpring, ny);
    const s2 = recordStreakProgress(s1.save, onSpring, ny);
    expect(s2.streakIncremented).toBe(true);
    expect(s2.newStreak).toBe(2);

    // Fall-back: 2026-11-01 (25h day in NY)
    const beforeFall = Date.parse("2026-10-31T14:00:00.000Z"); // 10:00 EDT Oct 31
    const onFall = Date.parse("2026-11-01T15:00:00.000Z"); // 10:00 EST Nov 1 (25h later)
    const f1 = recordStreakProgress(createDefaultSystemSaveV2(beforeFall), beforeFall, ny);
    const f2 = recordStreakProgress(f1.save, onFall, ny);
    expect(f2.streakIncremented).toBe(true);
    expect(f2.newStreak).toBe(2);
  });

  it("handles west and east timezone travel without breaking streaks", () => {
    // Westward: Algiers (UTC+1) -> New York (UTC-5)
    const algiersStudy = Date.parse("2026-12-25T20:00:00.000Z"); // 21:00 Dec 25 in Algiers
    const nyLaterSameLocalDay = Date.parse("2026-12-26T02:00:00.000Z"); // 21:00 Dec 25 in NY
    const w1 = recordStreakProgress(createDefaultSystemSaveV2(algiersStudy), algiersStudy, {
      timeZone: "Africa/Algiers",
    });
    const w2 = recordStreakProgress(w1.save, nyLaterSameLocalDay, {
      timeZone: "America/New_York",
    });
    expect(w2.streakIncremented).toBe(false);
    expect(w2.newStreak).toBe(1);

    // Eastward: LA (UTC-8) -> Tokyo (UTC+9), crossing Tokyo midnight without breaking
    const laStudy = Date.parse("2026-12-25T14:00:00.000Z"); // 06:00 Dec 25 in LA (23:00 Dec 25 in Tokyo)
    const tokyoNextDay = Date.parse("2026-12-25T16:00:00.000Z"); // 01:00 Dec 26 in Tokyo
    const e1 = recordStreakProgress(createDefaultSystemSaveV2(laStudy), laStudy, {
      timeZone: "America/Los_Angeles",
    });
    const e2 = recordStreakProgress(e1.save, tokyoNextDay, {
      timeZone: "Asia/Tokyo",
    });
    expect(e2.streakIncremented).toBe(true);
    expect(e2.newStreak).toBe(2);

    // Eastward shift where previous UTC timestamp already falls on destination's calendar day:
    // stays safe (never breaks or double-awards)
    const laNoon = Date.parse("2026-12-25T20:00:00.000Z"); // 12:00 Dec 25 LA / 05:00 Dec 26 Tokyo
    const tokyoMorning = Date.parse("2026-12-25T21:00:00.000Z"); // 06:00 Dec 26 Tokyo
    const e3 = recordStreakProgress(createDefaultSystemSaveV2(laNoon), laNoon, {
      timeZone: "America/Los_Angeles",
    });
    const e4 = recordStreakProgress(e3.save, tokyoMorning, {
      timeZone: "Asia/Tokyo",
    });
    expect(e4.rollover.streakBroken).toBe(false);
    expect(e4.streakIncremented).toBe(false);
    expect(e4.newStreak).toBe(1);
  });

  it("breaks unshielded streaks, preserves bestStreak, and consumes shields/Consistency accurately", () => {
    const day1 = Date.parse("2026-12-07T10:00:00.000Z"); // Monday
    const day3 = Date.parse("2026-12-09T10:00:00.000Z"); // Wednesday (missed Tuesday)
    const day4 = Date.parse("2026-12-10T10:00:00.000Z"); // Thursday (missed Tue + Wed)

    // Unshielded break
    let base = recordStreakProgress(createDefaultSystemSaveV2(day1), day1, {
      timeZone: "UTC",
    }).save;
    base = { ...base, player: { ...base.player, streak: 5, bestStreak: 5 } };
    const broken = evaluateDailyRollover(base, day3, { timeZone: "UTC" });
    expect(broken.status).toBe("broken");
    expect(broken.streakBroken).toBe(true);
    expect(broken.save.player.streak).toBe(0);
    expect(broken.save.player.bestStreak).toBe(5);

    const restarted = recordStreakProgress(broken.save, day3, { timeZone: "UTC" });
    expect(restarted.newStreak).toBe(1);
    expect(restarted.save.player.bestStreak).toBe(5);

    // 1 missed day + 1 shield -> saved, idempotent rollover, next study increments
    const withOneShield = {
      ...base,
      player: { ...base.player, streakShields: 1 },
    };
    const shielded = evaluateDailyRollover(withOneShield, day3, { timeZone: "UTC" });
    expect(shielded.status).toBe("shielded");
    expect(shielded.shieldsUsed).toBe(1);
    expect(shielded.save.player.streakShields).toBe(0);
    expect(shielded.save.player.streak).toBe(5);

    const shieldedAgain = evaluateDailyRollover(shielded.save, day3 + 3600_000, {
      timeZone: "UTC",
    });
    expect(shieldedAgain.status).toBe("active");
    expect(shieldedAgain.shieldsUsed).toBe(0);

    const continued = recordStreakProgress(shieldedAgain.save, day3 + 7200_000, {
      timeZone: "UTC",
    });
    expect(continued.newStreak).toBe(6);

    // 2 missed days + only 1 shield -> breaks WITHOUT wasting the shield
    const notEnough = evaluateDailyRollover(withOneShield, day4, { timeZone: "UTC" });
    expect(notEnough.status).toBe("broken");
    expect(notEnough.shieldsUsed).toBe(0);
    expect(notEnough.save.player.streakShields).toBe(1);

    // Consistency lv 5 used BEFORE streak shields, resets Monday
    const withConsistency = {
      ...base,
      player: { ...base.player, streakShields: 1 },
      inventory: {
        ...base.inventory,
        skills: { ...base.inventory.skills, consistency: 5 },
      },
    };
    const c1 = evaluateDailyRollover(withConsistency, day3, { timeZone: "UTC" });
    expect(c1.status).toBe("shielded");
    expect(c1.consistencyUsed).toBe(1);
    expect(c1.shieldsUsed).toBe(0);
    expect(c1.save.player.streakShields).toBe(1);

    // Study Wed, miss Thu -> Consistency already used this week, consumes shield
    const studiedWed = recordStreakProgress(c1.save, day3, { timeZone: "UTC" }).save;
    const friday = Date.parse("2026-12-11T10:00:00.000Z");
    const c2 = evaluateDailyRollover(studiedWed, friday, { timeZone: "UTC" });
    expect(c2.status).toBe("shielded");
    expect(c2.consistencyUsed).toBe(0);
    expect(c2.shieldsUsed).toBe(1);
    expect(c2.save.player.streakShields).toBe(0);

    // Study Fri, miss Sat/Sun? No, study Sunday, miss Monday -> next week resets Consistency!
    const sunday = Date.parse("2026-12-13T10:00:00.000Z");
    const studiedSun = recordStreakProgress(
      { ...c2.save, player: { ...c2.save.player, lastStudyAt: Date.parse("2026-12-12T10:00:00.000Z") } },
      sunday,
      { timeZone: "UTC" },
    ).save;
    const tuesdayNextWeek = Date.parse("2026-12-15T10:00:00.000Z");
    const c3 = evaluateDailyRollover(studiedSun, tuesdayNextWeek, { timeZone: "UTC" });
    expect(c3.status).toBe("shielded");
    expect(c3.consistencyUsed).toBe(1);
    expect(validateSystemSaveV2(c3.save).ok).toBe(true);
  });

  it("tracks gate timer across midnight/pause via timestamps and prevents double-completion", () => {
    const startMs = Date.parse("2026-12-25T23:45:00.000Z");
    const startRes = startGate(
      createDefaultSystemSaveV2(startMs),
      { id: "g_midnight", durationMinutes: 30, subject: "Maths", sessionType: "td" },
      startMs,
    );
    expect(startRes.ok).toBe(true);
    if (!startRes.ok) return;

    // Cross midnight + 10 min pause
    const pauseAt = startMs + 10 * TIME_CONSTANTS.msPerMinute;
    const paused = pauseGate(startRes.save, pauseAt);
    expect(paused.ok).toBe(true);
    if (!paused.ok) return;
    expect(computeElapsedGateMs(paused.gate, pauseAt + 5 * TIME_CONSTANTS.msPerMinute)).toBe(
      10 * TIME_CONSTANTS.msPerMinute,
    );

    const resumeAt = pauseAt + 10 * TIME_CONSTANTS.msPerMinute;
    const resumed = resumeGate(paused.save, resumeAt);
    expect(resumed.ok).toBe(true);
    if (!resumed.ok) return;
    expect(computeRemainingGateMs(resumed.gate, resumeAt)).toBe(
      20 * TIME_CONSTANTS.msPerMinute,
    );

    // Too early to complete
    const early = completeActiveGate(resumed.save, resumeAt + 19 * TIME_CONSTANTS.msPerMinute, {
      timeZone: "UTC",
    });
    expect(early.ok).toBe(false);

    // Finish on Dec 26 at 00:25
    const finishAt = resumeAt + 20 * TIME_CONSTANTS.msPerMinute;
    const done = completeActiveGate(resumed.save, finishAt, { timeZone: "UTC" });
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.xpBreakdown.totalXP).toBe(45); // 30 * 1.5
    expect(done.goldBreakdown.totalGold).toBe(30);
    expect(done.save.activeGate).toBeNull();
    expect(
      auditLedgerTotals(done.save.ledger, done.save.player.totalXP, done.save.player.gold).ok,
    ).toBe(true);

    // Double complete rejected
    expect(completeActiveGate(done.save, finishAt + 1000)).toEqual({
      ok: false,
      reason: "NO_ACTIVE_GATE",
    });
    expect(validateSystemSaveV2(done.save).ok).toBe(true);
  });
});
