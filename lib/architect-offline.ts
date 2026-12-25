/**
 * Pure offline fallback engine for THE SYSTEM Architect (SPEC-v2 §8.2).
 * Provides deterministic "What's next?" recommendations and simple local
 * commands with zero network dependency. Free-form AI prompts are never
 * silently queued.
 */

import { TIME_CONSTANTS } from "./balance";
import { computeDailyPreparationStatus, type SystemQuestsState } from "./quests-model";
import { getLocalDateParts, type TimeContext } from "./rules/time";
import { CORE_STAT_KEYS, type CoreStatKey, type SystemSaveV2 } from "./save-schema";
import { selectStatusBanner } from "./status-banner";
import { parseStudyLogDraft, type StudyLogDraft } from "./study-log-parser";
import type { CurriculumModule, CurriculumSemester } from "./university-s1-curriculum";

export type WhatsNextCta = "enter_gate" | "open_quests" | "log_study" | "open_space";

export type WhatsNextRecommendation = {
  headline: string;
  body: string;
  facts: string[];
  ctaLabel: string;
  ctaTarget: WhatsNextCta;
  moduleId?: string;
  suggestedMinutes?: number;
};

export function computeWhatsNextRecommendation(input: {
  save: SystemSaveV2;
  questsState: SystemQuestsState;
  semester: CurriculumSemester;
  weeklyMinutesByModule: Record<string, number>;
  nowMs: number;
  tz?: TimeContext;
}): WhatsNextRecommendation {
  const { save, questsState, semester, weeklyMinutesByModule, nowMs, tz } = input;
  const banner = selectStatusBanner({
    save,
    modules: semester.modules,
    weeklyMinutesByModule,
    nowMs,
    tz,
  });
  const daily = computeDailyPreparationStatus({
    save,
    questsState,
    modules: semester.modules,
    weeklyMinutesByModule,
    nowMs,
    tz,
  });

  const facts: string[] = [
    `Today: ${daily.todayStudyMinutes}/${daily.studyTargetMinutes} min studied`,
    `Habits: ${daily.completedHabitCount}/${daily.activeHabitCount} done`,
  ];
  if (daily.weakestModule) {
    facts.push(
      `Weakest module: ${daily.weakestModule.moduleName} (${daily.weakestModuleTodayMinutes}/${daily.weakestModuleTargetMinutes}m today)`,
    );
  }
  if (save.player.unspentStatPoints > 0) {
    facts.push(`Unspent stat points: ${save.player.unspentStatPoints}`);
  }

  if (banner.tone === "penalty" || banner.tone === "gate_running" || banner.tone === "red_gate") {
    return {
      headline: banner.title,
      body: banner.body,
      facts,
      ctaLabel: banner.ctaLabel,
      ctaTarget: "enter_gate",
      moduleId: banner.moduleId,
      suggestedMinutes: banner.suggestedMinutes,
    };
  }

  if (daily.canClaim) {
    return {
      headline: "Daily Preparation ready to claim",
      body: "All three daily targets are complete. Open QUESTS to claim +50 XP and +15 gold.",
      facts,
      ctaLabel: "Open QUESTS",
      ctaTarget: "open_quests",
    };
  }

  if (daily.weakestModule && !daily.weakestModuleDone) {
    return {
      headline: `Review ${daily.weakestModule.moduleName} (${daily.weakestModuleTargetMinutes} min)`,
      body: "Start a short gate on your lowest-coverage module to complete today's review target.",
      facts,
      ctaLabel: "Enter Gate",
      ctaTarget: "enter_gate",
      moduleId: daily.weakestModule.moduleId,
      suggestedMinutes: daily.weakestModuleTargetMinutes,
    };
  }

  if (!daily.habitsDone) {
    return {
      headline: `Complete remaining habit(s) (${daily.completedHabitCount}/${daily.activeHabitCount})`,
      body: "Habits pay once per day with XP, gold, and 10 stat XP.",
      facts,
      ctaLabel: "Open QUESTS",
      ctaTarget: "open_quests",
    };
  }

  return {
    headline: banner.title,
    body: banner.body,
    facts,
    ctaLabel: banner.ctaLabel,
    ctaTarget: "enter_gate",
    moduleId: banner.moduleId,
    suggestedMinutes: banner.suggestedMinutes,
  };
}

export type ParsedOfflineCommand =
  | { matched: true; kind: "whats_next" }
  | { matched: true; kind: "help" }
  | { matched: true; kind: "add_quest"; title: string }
  | { matched: true; kind: "add_habit"; title: string; stat: CoreStatKey }
  | { matched: true; kind: "set_target"; minutes: number }
  | { matched: true; kind: "log_draft"; draft: StudyLogDraft }
  | { matched: true; kind: "add_reminder"; title: string; triggerAtMs: number }
  | { matched: false };

const STAT_SET = new Set<string>(CORE_STAT_KEYS);

function nextLocalTimeMs(
  hour: number,
  minute: number,
  nowMs: number,
  tz?: TimeContext,
): number {
  const nowParts = getLocalDateParts(nowMs, tz);
  let targetDay = nowParts.dayIndex;
  if (hour * 60 + minute <= nowParts.hour * 60 + nowParts.minute) {
    targetDay += 1;
  }
  let guess =
    targetDay * TIME_CONSTANTS.msPerDay +
    hour * TIME_CONSTANTS.msPerHour +
    minute * TIME_CONSTANTS.msPerMinute;
  for (let i = 0; i < 4; i += 1) {
    const parts = getLocalDateParts(Math.max(0, guess), tz);
    const diffMin =
      (targetDay - parts.dayIndex) * 1440 +
      (hour * 60 + minute) -
      (parts.hour * 60 + parts.minute);
    if (diffMin === 0) break;
    guess += diffMin * TIME_CONSTANTS.msPerMinute;
  }
  return Math.max(nowMs + 60_000, Math.floor(guess));
}

export function parseOfflineCommand(
  input: string,
  options: {
    modules: readonly CurriculumModule[];
    nowMs: number;
    tz?: TimeContext;
  },
): ParsedOfflineCommand {
  const trimmed = input.trim();
  if (!trimmed) return { matched: false };
  const lower = trimmed.toLowerCase();

  if (
    lower === "help" ||
    lower === "/help" ||
    lower === "commands"
  ) {
    return { matched: true, kind: "help" };
  }

  if (
    lower === "next" ||
    lower === "status" ||
    lower === "what's next" ||
    lower === "whats next" ||
    lower === "what next" ||
    lower === "what should i study" ||
    lower === "what's next?" ||
    lower === "whats next?"
  ) {
    return { matched: true, kind: "whats_next" };
  }

  const questMatch = /^(?:add\s+(?:quest|goal)|quest|goal)\s+(.+)$/i.exec(trimmed);
  if (questMatch && questMatch[1].trim()) {
    return { matched: true, kind: "add_quest", title: questMatch[1].trim() };
  }

  const habitMatch = /^(?:add\s+habit|habit)\s+(.+)$/i.exec(trimmed);
  if (habitMatch && habitMatch[1].trim()) {
    const raw = habitMatch[1].trim();
    const parts = raw.split(/\s+/);
    const tail = parts[parts.length - 1]?.toUpperCase();
    let stat: CoreStatKey = "VIT";
    let title = raw;
    if (parts.length > 1 && tail && STAT_SET.has(tail)) {
      stat = tail as CoreStatKey;
      title = parts.slice(0, -1).join(" ");
    } else if (/read|book|language/i.test(raw)) {
      stat = "WIS";
    } else if (/plan|reflect|review/i.test(raw)) {
      stat = "PER";
    } else if (/code|coding|type|typing|drill/i.test(raw)) {
      stat = "AGI";
    }
    return { matched: true, kind: "add_habit", title, stat };
  }

  const targetMatch = /^(?:target|daily target)\s+(\d{2,3})\s*(?:m|min|mins|minutes)?$/i.exec(trimmed);
  if (targetMatch) {
    const minutes = Math.max(15, Math.min(720, Number.parseInt(targetMatch[1], 10)));
    return { matched: true, kind: "set_target", minutes };
  }

  const logMatch = /^log\s+(.+)$/i.exec(trimmed);
  if (logMatch && logMatch[1].trim()) {
    const draft = parseStudyLogDraft(
      logMatch[1].trim(),
      options.modules,
      options.nowMs,
      options.tz,
    );
    return { matched: true, kind: "log_draft", draft };
  }

  const remindInMatch = /^remind\s+in\s+(\d{1,3})\s*(h|hr|hrs|hour|hours|m|min|mins)\s+(.+)$/i.exec(
    trimmed,
  );
  if (remindInMatch) {
    const amount = Number.parseInt(remindInMatch[1], 10);
    const unit = remindInMatch[2].toLowerCase();
    const title = remindInMatch[3].trim();
    if (amount > 0 && title) {
      const deltaMs = unit.startsWith("h")
        ? amount * TIME_CONSTANTS.msPerHour
        : amount * TIME_CONSTANTS.msPerMinute;
      return {
        matched: true,
        kind: "add_reminder",
        title,
        triggerAtMs: Math.floor(options.nowMs + deltaMs),
      };
    }
  }

  const remindAtMatch = /^remind\s+(?:at\s+)?(\d{1,2}):(\d{2})\s+(.+)$/i.exec(trimmed);
  if (remindAtMatch) {
    const hour = Number.parseInt(remindAtMatch[1], 10);
    const minute = Number.parseInt(remindAtMatch[2], 10);
    const title = remindAtMatch[3].trim();
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59 && title) {
      return {
        matched: true,
        kind: "add_reminder",
        title,
        triggerAtMs: nextLocalTimeMs(hour, minute, options.nowMs, options.tz),
      };
    }
  }

  return { matched: false };
}

export const OFFLINE_COMMANDS_HELP_TEXT = [
  "Local commands (work offline, zero AI calls):",
  "• whats next — show next priority action",
  "• add quest <title> — add a weekly goal",
  "• add habit <title> [INT|WIS|VIT|AGI|PER]",
  "• target <minutes> — set daily study target",
  "• log 45 min algebra TD after lunch — preview manual draft",
  "• remind 18:30 Review Physics TD",
  "• remind in 2h Start Algebra Gate",
].join("\n");
