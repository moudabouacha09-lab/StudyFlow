import { describe, expect, it } from "vitest";

import {
  executePlannedToolMutation,
  planToolMutation,
  resolveToolExecutionPolicy,
  type ArchitectLiveStore,
} from "../lib/architect-audit";
import { GATEKEEPER_BALANCE, TIME_CONSTANTS } from "../lib/balance";
import {
  applyManualLock,
  createDefaultGatekeeperState,
  evaluatePackageAccess,
  evaluatePassEligibility,
  getGatekeeperState,
  grantGatekeeperPass,
  mergeNativeGatekeeperEvents,
  recordGatekeeperHold,
  rolloverGatekeeperDay,
  SELF_ANDROID_PACKAGE,
  verifyEmergencyOverridePhrase,
} from "../lib/gatekeeper-rules";
import { createDefaultQuestsState } from "../lib/quests-model";
import { applyGoldGrant } from "../lib/rules-engine";
import {
  createDefaultSystemSaveV2,
  validateSystemSaveV2,
  type SystemSaveV2,
} from "../lib/save-schema";
import { cloneSeedSemester } from "../lib/university-s1-curriculum";

const UTC = { timeZone: "UTC" };
const T0 = Date.parse("2026-12-26T10:00:00.000Z");
const INSTA = "com.instagram.android";
const TIKTOK = "com.zhiliaoapp.musically";
const YOUTUBE = "com.google.android.youtube";

function makeSaveWithGoldAndXp(gold = 1000): SystemSaveV2 {
  const base = createDefaultSystemSaveV2(T0);
  const shortfall = Math.max(0, gold - base.player.gold);
  return shortfall > 0 ? applyGoldGrant(base, shortfall, "quest", T0).save : base;
}

describe("Gatekeeper deterministic rules engine", () => {
  it("enforces diminishing PASS durations (10 -> 5 -> 3 min) and clamps AI requests", () => {
    let save = makeSaveWithGoldAndXp(1000);
    save = {
      ...save,
      gatekeeper: {
        ...createDefaultGatekeeperState(T0, UTC),
        mode: "blocklist",
        costMode: "gold",
        blocklist: [
          {
            packageName: INSTA,
            label: "Instagram",
            dailyLimitMinutes: 15,
            lockDuringGate: true,
          },
        ],
      },
    };

    // 1st PASS: AI asks for 30m -> clamped to 10m, charges 40 gold
    const p1 = grantGatekeeperPass(
      save,
      { packageName: INSTA, requestedMinutes: 30, grantedBy: "architect" },
      T0,
      UTC,
    );
    expect(p1.ok).toBe(true);
    if (!p1.ok) return;
    expect(p1.pass.durationMinutes).toBe(10);
    expect(p1.clamped).toBe(true);
    expect(p1.costAmount).toBe(GATEKEEPER_BALANCE.passGoldCostByGrantIndex[0]);
    expect(p1.save.player.gold).toBe(save.player.gold - 40);
    expect(validateSystemSaveV2(p1.save).ok).toBe(true);

    // 2nd PASS after expiry + 15m cooldown -> max 5m, charges 80 gold
    const tAfterP1Cooldown = p1.pass.expiresAt + 15 * TIME_CONSTANTS.msPerMinute;
    const p2 = grantGatekeeperPass(
      p1.save,
      { packageName: INSTA, requestedMinutes: 20, grantedBy: "architect" },
      tAfterP1Cooldown,
      UTC,
    );
    expect(p2.ok).toBe(true);
    if (!p2.ok) return;
    expect(p2.pass.durationMinutes).toBe(5);
    expect(p2.clamped).toBe(true);
    expect(p2.costAmount).toBe(GATEKEEPER_BALANCE.passGoldCostByGrantIndex[1]);
    expect(validateSystemSaveV2(p2.save).ok).toBe(true);

    // 3rd PASS after expiry + 30m cooldown -> max 3m, charges 150 gold
    const tAfterP2Cooldown = p2.pass.expiresAt + 30 * TIME_CONSTANTS.msPerMinute;
    const p3 = grantGatekeeperPass(
      p2.save,
      { packageName: INSTA, requestedMinutes: 10, grantedBy: "architect" },
      tAfterP2Cooldown,
      UTC,
    );
    expect(p3.ok).toBe(true);
    if (!p3.ok) return;
    expect(p3.pass.durationMinutes).toBe(3);
    expect(p3.clamped).toBe(true);
    expect(p3.costAmount).toBe(GATEKEEPER_BALANCE.passGoldCostByGrantIndex[2]);
    expect(validateSystemSaveV2(p3.save).ok).toBe(true);

    // 4th attempt even after 60m cooldown AND even from Nezu with waiveCost=true -> hard ceiling!
    const tAfterP3Cooldown = p3.pass.expiresAt + 60 * TIME_CONSTANTS.msPerMinute;
    const p4 = grantGatekeeperPass(
      p3.save,
      { packageName: INSTA, requestedMinutes: 1, grantedBy: "nezu", waiveCost: true },
      tAfterP3Cooldown,
      UTC,
    );
    expect(p4.ok).toBe(false);
    if (!p4.ok) {
      expect(p4.reason).toBe("PACKAGE_DAILY_LIMIT_REACHED");
    }
  });

  it("enforces escalating cooldowns accurately down to the millisecond boundary", () => {
    const save = makeSaveWithGoldAndXp(1000);
    const p1 = grantGatekeeperPass(
      save,
      { packageName: INSTA, grantedBy: "self_paid" },
      T0,
      UTC,
    );
    expect(p1.ok).toBe(true);
    if (!p1.ok) return;

    // While active -> ALREADY_ACTIVE
    const duringActive = evaluatePassEligibility(
      p1.save,
      p1.gatekeeper,
      { packageName: INSTA, grantedBy: "architect" },
      T0 + 5 * TIME_CONSTANTS.msPerMinute,
      UTC,
    );
    expect(duringActive.eligible).toBe(false);
    if (!duringActive.eligible) expect(duringActive.reason).toBe("ALREADY_ACTIVE");

    // 1 ms before 15m cooldown ends -> COOLDOWN_ACTIVE
    const cooldownEnd = p1.pass.expiresAt + 15 * TIME_CONSTANTS.msPerMinute;
    const tooEarly = evaluatePassEligibility(
      p1.save,
      p1.gatekeeper,
      { packageName: INSTA, grantedBy: "architect" },
      cooldownEnd - 1,
      UTC,
    );
    expect(tooEarly.eligible).toBe(false);
    if (!tooEarly.eligible) {
      expect(tooEarly.reason).toBe("COOLDOWN_ACTIVE");
      expect(tooEarly.remainingMs).toBe(1);
    }

    // Exact boundary -> eligible!
    const exact = evaluatePassEligibility(
      p1.save,
      p1.gatekeeper,
      { packageName: INSTA, grantedBy: "architect" },
      cooldownEnd,
      UTC,
    );
    expect(exact.eligible).toBe(true);
  });

  it("enforces global daily ceiling (6 passes / 36 min) across multiple apps", () => {
    // Part A: 6 passes x 5 min = 30 min -> 7th hits GLOBAL_DAILY_LIMIT_REACHED
    let save = makeSaveWithGoldAndXp(2000);
    const pkgs = [
      INSTA,
      TIKTOK,
      YOUTUBE,
      "com.twitter.android",
      "com.reddit.frontpage",
      "com.facebook.katana",
    ];
    let cursor = T0;
    for (const pkg of pkgs) {
      const res = grantGatekeeperPass(
        save,
        { packageName: pkg, requestedMinutes: 5, grantedBy: "self_paid" },
        cursor,
        UTC,
      );
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      save = res.save;
      cursor += 1000;
    }

    const blockedCount = grantGatekeeperPass(
      save,
      { packageName: "com.snapchat.android", grantedBy: "nezu", waiveCost: true },
      cursor,
      UTC,
    );
    expect(blockedCount.ok).toBe(false);
    if (!blockedCount.ok) {
      expect(blockedCount.reason).toBe("GLOBAL_DAILY_LIMIT_REACHED");
    }

    // Part B: 4 full passes -> 10 + 10 + 10 + 6 (clamped) = 36 min -> 5th hits GLOBAL_DAILY_MINUTES_REACHED
    let saveMins = makeSaveWithGoldAndXp(2000);
    cursor = T0;
    for (const pkg of pkgs.slice(0, 4)) {
      const res = grantGatekeeperPass(
        saveMins,
        { packageName: pkg, grantedBy: "self_paid" },
        cursor,
        UTC,
      );
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      saveMins = res.save;
      cursor += 1000;
    }
    expect(saveMins.gatekeeper?.today.passMinutesGranted).toBe(36);
    const blockedMins = grantGatekeeperPass(
      saveMins,
      { packageName: "com.snapchat.android", grantedBy: "nezu", waiveCost: true },
      cursor,
      UTC,
    );
    expect(blockedMins.ok).toBe(false);
    if (!blockedMins.ok) {
      expect(blockedMins.reason).toBe("GLOBAL_DAILY_MINUTES_REACHED");
    }
  });

  it("charges gold, XP, and micro-quest costs with zero ledger drift", () => {
    // 1. Gold insufficient check
    const lowGoldBase = createDefaultSystemSaveV2(T0);
    const lowGold: SystemSaveV2 = {
      ...lowGoldBase,
      player: { ...lowGoldBase.player, gold: 0 },
      ledger: lowGoldBase.ledger.filter((e) => e.currency !== "gold"),
    };
    const noGoldRes = grantGatekeeperPass(
      lowGold,
      { packageName: INSTA, grantedBy: "self_paid" },
      T0,
      UTC,
    );
    expect(noGoldRes.ok).toBe(false);
    if (!noGoldRes.ok) expect(noGoldRes.reason).toBe("INSUFFICIENT_GOLD");

    // 2. XP cost mode (charges XP and recomputes level/rank cleanly)
    const xpSave: SystemSaveV2 = {
      ...makeSaveWithGoldAndXp(500),
      gatekeeper: {
        ...createDefaultGatekeeperState(T0, UTC),
        costMode: "xp",
      },
    };
    const xpBefore = xpSave.player.totalXP;
    const xpPass = grantGatekeeperPass(
      xpSave,
      { packageName: INSTA, grantedBy: "self_paid" },
      T0,
      UTC,
    );
    expect(xpPass.ok).toBe(true);
    if (!xpPass.ok) return;
    expect(xpPass.save.player.totalXP).toBe(xpBefore - GATEKEEPER_BALANCE.passXpCostByGrantIndex[0]);
    expect(validateSystemSaveV2(xpPass.save).ok).toBe(true);

    // 3. Micro-quest cost mode (requires recent >= 15m session, no double redeem)
    const mqBase: SystemSaveV2 = {
      ...makeSaveWithGoldAndXp(500),
      gatekeeper: {
        ...createDefaultGatekeeperState(T0, UTC),
        costMode: "micro_quest",
      },
    };
    const noSession = grantGatekeeperPass(
      mqBase,
      { packageName: INSTA, grantedBy: "self_paid" },
      T0,
      UTC,
    );
    expect(noSession.ok).toBe(false);
    if (!noSession.ok) expect(noSession.reason).toBe("MICRO_QUEST_REQUIRED");

    const withSession: SystemSaveV2 = {
      ...mqBase,
      recordedSessions: [
        {
          id: "sess_1",
          sourceId: "src_mq_1",
          startedAt: T0 - 25 * TIME_CONSTANTS.msPerMinute,
          endedAt: T0 - 5 * TIME_CONSTANTS.msPerMinute,
          durationMinutes: 20,
          mode: "gate_clear",
          sessionType: "revision",
          subject: "Analysis 1",
          xpAwarded: 30,
          goldAwarded: 20,
        },
      ],
    };
    const firstMq = grantGatekeeperPass(
      withSession,
      { packageName: INSTA, grantedBy: "self_paid" },
      T0,
      UTC,
    );
    expect(firstMq.ok).toBe(true);
    if (!firstMq.ok) return;
    expect(firstMq.costMode).toBe("micro_quest");
    expect(firstMq.gatekeeper.redeemedMicroQuestSourceIds).toContain("src_mq_1");

    // Same session cannot be redeemed again for another app
    const doubleRedeem = grantGatekeeperPass(
      firstMq.save,
      { packageName: TIKTOK, grantedBy: "self_paid" },
      T0 + 1000,
      UTC,
    );
    expect(doubleRedeem.ok).toBe(false);
    if (!doubleRedeem.ok) expect(doubleRedeem.reason).toBe("MICRO_QUEST_REQUIRED");
  });

  it("evaluates blocklist, allowlist, safety exemptions, and manual locks properly", () => {
    let state: ReturnType<typeof createDefaultGatekeeperState> = {
      ...createDefaultGatekeeperState(T0, UTC),
      mode: "blocklist",
      blocklist: [
        { packageName: INSTA, label: "Instagram", dailyLimitMinutes: 15, lockDuringGate: true },
        { packageName: TIKTOK, label: "TikTok", dailyLimitMinutes: 0, lockDuringGate: true },
      ],
    };

    // Self & emergency calls always allowed
    expect(
      evaluatePackageAccess({
        state,
        packageName: SELF_ANDROID_PACKAGE,
        nowMs: T0,
        usageTodayMinutes: 999,
        isGateActive: true,
      }).blocked,
    ).toBe(false);
    expect(
      evaluatePackageAccess({
        state,
        packageName: "com.google.android.dialer",
        nowMs: T0,
        usageTodayMinutes: 999,
        isGateActive: true,
      }).blocked,
    ).toBe(false);

    // Blocklist under limit outside Gate -> allowed; at limit -> blocked
    expect(
      evaluatePackageAccess({
        state,
        packageName: INSTA,
        nowMs: T0,
        usageTodayMinutes: 14,
        isGateActive: false,
      }).blocked,
    ).toBe(false);
    expect(
      evaluatePackageAccess({
        state,
        packageName: INSTA,
        nowMs: T0,
        usageTodayMinutes: 15,
        isGateActive: false,
      }).reason,
    ).toBe("blocklist_limit");

    // During active Gate, blocked even under daily limit
    expect(
      evaluatePackageAccess({
        state,
        packageName: INSTA,
        nowMs: T0,
        usageTodayMinutes: 2,
        isGateActive: true,
      }).reason,
    ).toBe("blocklist_gate");

    // 0-min daily limit always blocked
    expect(
      evaluatePackageAccess({
        state,
        packageName: TIKTOK,
        nowMs: T0,
        usageTodayMinutes: 0,
        isGateActive: false,
      }).reason,
    ).toBe("blocklist_always");

    // Allowlist mode
    state = {
      ...state,
      mode: "allowlist" as const,
      allowlistOnlyDuringGate: true,
      allowlist: ["com.my.bank"],
    };
    expect(
      evaluatePackageAccess({
        state,
        packageName: YOUTUBE,
        nowMs: T0,
        usageTodayMinutes: 0,
        isGateActive: false,
      }).blocked,
    ).toBe(false);
    expect(
      evaluatePackageAccess({
        state,
        packageName: YOUTUBE,
        nowMs: T0,
        usageTodayMinutes: 0,
        isGateActive: true,
      }).reason,
    ).toBe("allowlist_blocked");
    expect(
      evaluatePackageAccess({
        state,
        packageName: "com.my.bank",
        nowMs: T0,
        usageTodayMinutes: 0,
        isGateActive: true,
      }).blocked,
    ).toBe(false);
    expect(
      evaluatePackageAccess({
        state,
        packageName: "com.google.android.apps.maps",
        nowMs: T0,
        usageTodayMinutes: 0,
        isGateActive: true,
      }).blocked,
    ).toBe(false);

    // Manual lock revokes an active pass immediately
    let save = makeSaveWithGoldAndXp(500);
    const passRes = grantGatekeeperPass(
      save,
      { packageName: INSTA, grantedBy: "self_paid" },
      T0,
      UTC,
    );
    expect(passRes.ok).toBe(true);
    if (!passRes.ok) return;
    save = passRes.save;
    const lockRes = applyManualLock(
      save,
      { packageName: INSTA, minutes: 30, reason: "Focus block" },
      T0 + 1000,
      UTC,
    );
    expect(lockRes.ok).toBe(true);
    if (!lockRes.ok) return;
    expect(lockRes.gatekeeper.activePasses[INSTA]).toBeUndefined();
    expect(
      evaluatePackageAccess({
        state: lockRes.gatekeeper,
        packageName: INSTA,
        nowMs: T0 + 2000,
        usageTodayMinutes: 0,
        isGateActive: false,
      }).reason,
    ).toBe("manual_lock");

    // Cannot manually lock protected self / emergency apps
    expect(applyManualLock(save, { packageName: SELF_ANDROID_PACKAGE, minutes: 30 }, T0, UTC).ok).toBe(false);
  });

  it("handles daily rollover, discipline streak, emergency override, and phrase check", () => {
    expect(verifyEmergencyOverridePhrase("  i choose   to break focus ")).toBe(true);
    expect(verifyEmergencyOverridePhrase("let me in")).toBe(false);

    let save = makeSaveWithGoldAndXp(500);
    save = recordGatekeeperHold(save, INSTA, T0, UTC).save;
    expect(getGatekeeperState(save, T0, UTC).today.holds).toBe(1);

    // Next day rollover increments disciplineStreak
    const nextDay = T0 + TIME_CONSTANTS.msPerDay;
    const rolled = rolloverGatekeeperDay(save.gatekeeper!, nextDay, UTC);
    expect(rolled.disciplineStreak).toBe(1);
    expect(rolled.today.holds).toBe(0);
    expect(rolled.recentDays).toHaveLength(1);

    // Native emergency override resets streak to 0 and records active pass
    const afterOverride = mergeNativeGatekeeperEvents(
      { ...save, gatekeeper: rolled },
      [
        {
          id: "nat_ov_1",
          kind: "emergency_override",
          packageName: INSTA,
          time: nextDay + 1000,
          durationMinutes: 5,
        },
        { id: "nat_chk_1", kind: "checkin", packageName: INSTA, time: nextDay + 2000 },
      ],
      nextDay + 3000,
      UTC,
    );
    expect(afterOverride.mergedCount).toBe(2);
    expect(afterOverride.gatekeeper.disciplineStreak).toBe(0);
    expect(afterOverride.gatekeeper.today.emergencyOverrides).toBe(1);
    expect(afterOverride.gatekeeper.today.checkIns).toBe(1);
    expect(afterOverride.gatekeeper.activePasses[INSTA]?.grantedBy).toBe("emergency");
    expect(validateSystemSaveV2(afterOverride.save).ok).toBe(true);
  });

  it("keeps save schema backwards compatible and enforces ceilings in Architect tool", async () => {
    // Existing save without gatekeeper field validates cleanly
    const legacy = createDefaultSystemSaveV2(T0);
    expect(legacy.gatekeeper).toBeUndefined();
    expect(validateSystemSaveV2(legacy).ok).toBe(true);

    let save = makeSaveWithGoldAndXp(500);
    const noop = async () => ({ ok: true });
    const store: ArchitectLiveStore = {
      getSave: () => save,
      getQuestsState: () => createDefaultQuestsState(),
      getSemester: () => cloneSeedSemester(),
      getWeeklyMinutesByModule: () => ({}),
      getVaultFiles: () => [],
      getTrashedVaultFiles: () => [],
      getCustomReminders: () => [],
      getNowMs: () => T0,
      getTz: () => UTC,
      createWeeklyGoal: noop,
      updateWeeklyGoal: noop,
      setWeeklyGoalArchived: noop,
      deleteWeeklyGoal: noop,
      setDailyStudyTarget: noop,
      createBossRaid: noop,
      updateBossRaid: noop,
      setBossRaidArchived: noop,
      deleteBossRaid: noop,
      createHabit: noop,
      updateHabit: noop,
      setHabitArchived: noop,
      deleteHabit: noop,
      replaceModule: noop,
      equipSlot: noop,
      renameHunter: noop,
      allocateStats: noop,
      revertStatAllocation: noop,
      updateVaultFile: noop,
      trashVaultFile: noop,
      restoreVaultFile: noop,
      createCustomReminder: noop,
      cancelCustomReminder: noop,
      restoreCustomReminder: noop,
      getGatekeeperState: () => getGatekeeperState(save, T0, UTC),
      evaluateGatekeeperPass: ({ packageName, requestedMinutes }) =>
        evaluatePassEligibility(
          save,
          getGatekeeperState(save, T0, UTC),
          { packageName, requestedMinutes, grantedBy: "architect" },
          T0,
          UTC,
        ),
      grantGatekeeperPass: async ({ packageName, requestedMinutes, reason }) => {
        const res = grantGatekeeperPass(
          save,
          { packageName, requestedMinutes, grantedBy: "architect", reason },
          T0,
          UTC,
        );
        if (!res.ok) return { ok: false, error: res.message };
        save = res.save;
        return { ok: true, summary: "granted" };
      },
      recordGatekeeperHold: async (packageName) => {
        save = recordGatekeeperHold(save, packageName, T0, UTC).save;
        return { ok: true };
      },
    };

    // PASS always requires confirmation even in autonomy mode
    expect(
      resolveToolExecutionPolicy({
        tool: "resolveGatekeeperPass",
        args: { decision: "pass", packageName: INSTA },
        mode: "autonomy",
        hasAttachedFile: false,
      }).requiresConfirmation,
    ).toBe(true);

    // HOLD is free
    expect(
      resolveToolExecutionPolicy({
        tool: "resolveGatekeeperPass",
        args: { decision: "hold", packageName: INSTA },
        mode: "confirm",
        hasAttachedFile: false,
      }).requiresConfirmation,
    ).toBe(false);

    // Planning 45m PASS clamps to 10m
    const plan = planToolMutation(store, "resolveGatekeeperPass", {
      decision: "pass",
      packageName: INSTA,
      requestedMinutes: 45,
      reason: "Check study group DM",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.normalizedArgs.requestedMinutes).toBe(10);

    const exec = await executePlannedToolMutation(
      store,
      "resolveGatekeeperPass",
      plan.normalizedArgs,
    );
    expect(exec.ok).toBe(true);
    expect(save.gatekeeper?.activePasses[INSTA]?.durationMinutes).toBe(10);
    expect(validateSystemSaveV2(save).ok).toBe(true);
  });
});
