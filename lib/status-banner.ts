/**
 * Pure STATUS priority banner selector per SPEC-v2 §5:
 * Penalty > Gate running > Red Gate (raid near or planned free 3 h block) > Blue Gate suggestion.
 */

import { BOSS_RAID_BALANCE, TIME_CONSTANTS } from "./balance";
import { hasActivePenaltyQuest } from "./rules/penalties";
import { computeElapsedGateMs, computeRemainingGateMs } from "./rules/progression";
import type { TimeContext } from "./rules/time";
import type { SystemSaveV2 } from "./save-schema";
import type { CurriculumModule } from "./university-s1-curriculum";

export type StatusBannerTone = "penalty" | "gate_running" | "red_gate" | "blue_gate";

export type StatusBannerModel = {
  tone: StatusBannerTone;
  badge: string;
  title: string;
  body: string;
  ctaLabel: string;
  targetRoute: "/(tabs)/quests";
  moduleId?: string;
  suggestedMinutes?: number;
};

export function selectStatusBanner(input: {
  save: SystemSaveV2;
  modules: readonly CurriculumModule[];
  weeklyMinutesByModule: Record<string, number>;
  nowMs: number;
  tz?: TimeContext;
  plannedFree3hBlock?: boolean;
}): StatusBannerModel {
  const { save, modules, weeklyMinutesByModule, nowMs, plannedFree3hBlock } = input;

  // 1. Penalty always wins
  if (hasActivePenaltyQuest(save) && save.pendingPenaltyQuest) {
    const mins = save.pendingPenaltyQuest.durationMinutes;
    return {
      tone: "penalty",
      badge: "PENALTY",
      title: `Penalty Quest active (${mins} min)`,
      body: "Complete a 30-minute survival gate today. XP and levels are never lost.",
      ctaLabel: "Enter Penalty Gate",
      targetRoute: "/(tabs)/quests",
      suggestedMinutes: mins,
    };
  }

  // 2. Gate currently running
  if (save.activeGate) {
    const elapsedMs = computeElapsedGateMs(save.activeGate, nowMs);
    const remainingMs = computeRemainingGateMs(save.activeGate, nowMs);
    const elapsedMinutes = Math.floor(elapsedMs / TIME_CONSTANTS.msPerMinute);
    const remainingMinutes = Math.ceil(remainingMs / TIME_CONSTANTS.msPerMinute);
    const pausedLabel = save.activeGate.pausedAt !== null ? " (break)" : "";
    return {
      tone: "gate_running",
      badge: "GATE ACTIVE",
      title: `${save.activeGate.subject}${pausedLabel}`,
      body:
        remainingMs > 0
          ? `${elapsedMinutes}m elapsed · ${remainingMinutes} min remaining in current gate.`
          : `Target reached (${elapsedMinutes}m elapsed). Open to claim full reward.`,
      ctaLabel: remainingMs > 0 ? "Resume Gate" : "Claim Gate Reward",
      targetRoute: "/(tabs)/quests",
      moduleId: save.activeGate.moduleId,
    };
  }

  // 3. Red Gate: active exam raid within threshold OR planned 3h free block
  const nearThresholdMs = BOSS_RAID_BALANCE.nearExamThresholdDays * TIME_CONSTANTS.msPerDay;
  const nearRaid = (save.progress.bossRaids ?? [])
    .filter(
      (raid) =>
        !raid.archived &&
        raid.status === "active" &&
        raid.examDateMs > nowMs &&
        raid.examDateMs - nowMs <= nearThresholdMs,
    )
    .sort((a, b) => a.examDateMs - b.examDateMs)[0];

  if (nearRaid) {
    const daysLeft = Math.max(
      1,
      Math.ceil((nearRaid.examDateMs - nowMs) / TIME_CONSTANTS.msPerDay),
    );
    const remainingDamage = Math.max(0, nearRaid.targetMinutes - nearRaid.damageMinutes);
    return {
      tone: "red_gate",
      badge: "RED GATE",
      title: `Raid near: ${nearRaid.moduleName}`,
      body: `${daysLeft}d left. ${remainingDamage} gate min remaining for 300 gold.`,
      ctaLabel: "Enter Red Gate",
      targetRoute: "/(tabs)/quests",
      moduleId: nearRaid.moduleId,
      suggestedMinutes: 180,
    };
  }

  if (plannedFree3hBlock) {
    return {
      tone: "red_gate",
      badge: "RED GATE",
      title: "3 h block open for Red Gate",
      body: "Planned 3-hour window detected. Clear for +400 flat XP and +150 gold bonus.",
      ctaLabel: "Enter Red Gate",
      targetRoute: "/(tabs)/quests",
      suggestedMinutes: 180,
    };
  }

  // 4. Blue Gate suggestion: lowest weekly minutes module
  if (modules.length > 0) {
    const sorted = [...modules].sort(
      (a, b) => (weeklyMinutesByModule[a.id] ?? 0) - (weeklyMinutesByModule[b.id] ?? 0),
    );
    const target = sorted[0];
    const minsThisWeek = weeklyMinutesByModule[target.id] ?? 0;
    return {
      tone: "blue_gate",
      badge: "NEXT GATE",
      title: `${target.name} · 45 min`,
      body:
        minsThisWeek === 0
          ? "No study minutes logged on this module this week."
          : `${minsThisWeek} min logged this week. Lowest coverage right now.`,
      ctaLabel: "Enter Gate",
      targetRoute: "/(tabs)/quests",
      moduleId: target.id,
      suggestedMinutes: 45,
    };
  }

  return {
    tone: "blue_gate",
    badge: "NEXT GATE",
    title: "Blue Gate · 45 min",
    body: "Start a focused 45-minute study gate to earn XP and gold.",
    ctaLabel: "Enter Gate",
    targetRoute: "/(tabs)/quests",
    suggestedMinutes: 45,
  };
}
