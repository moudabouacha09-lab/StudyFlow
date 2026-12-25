/**
 * Offline natural-language study log draft parser for SPEC-v2 §6.2.
 * Turns entries like "45 min algebra TD after lunch" into an editable draft
 * that the user MUST confirm before calling `logManualStudySession`.
 * Zero network calls, zero AI SDK dependencies.
 */

import { TIME_CONSTANTS } from "./balance";
import { getLocalDateParts, type TimeContext } from "./rules/time";
import type { StudySessionType } from "./save-schema";
import type { CurriculumModule } from "./university-s1-curriculum";

export type StudyLogDraft = {
  rawInput: string;
  durationMinutes: number;
  sessionType: StudySessionType;
  moduleId?: string;
  subject: string;
  startedAt: number;
  endedAt: number;
  isFutureAdjusted: boolean;
  notes: string[];
};

const MODULE_ALIASES: Array<{ keywords: string[]; matchNames: string[] }> = [
  { keywords: ["algebra", "alg"], matchNames: ["algebra"] },
  { keywords: ["analysis", "calculus", "calc", "analyse"], matchNames: ["analysis"] },
  { keywords: ["physics", "phys", "physique"], matchNames: ["physics"] },
  { keywords: ["chemistry", "chem", "chimie"], matchNames: ["chemistry"] },
  {
    keywords: ["programming", "prog", "coding", "code", "python", "c++"],
    matchNames: ["programming"],
  },
  {
    keywords: ["statistics", "statistic", "stats", "stat", "probability", "prob"],
    matchNames: ["statistics", "probability"],
  },
];

function localDateTimeToEpochMs(
  targetDayIndex: number,
  targetHour: number,
  targetMinute: number,
  tz?: TimeContext,
): number {
  let guess =
    targetDayIndex * TIME_CONSTANTS.msPerDay +
    targetHour * TIME_CONSTANTS.msPerHour +
    targetMinute * TIME_CONSTANTS.msPerMinute;

  // Iteratively converge to handle arbitrary timezone offsets & DST transitions.
  for (let i = 0; i < 4; i += 1) {
    const parts = getLocalDateParts(Math.max(0, guess), tz);
    const dayDiff = targetDayIndex - parts.dayIndex;
    const minDiff = targetHour * 60 + targetMinute - (parts.hour * 60 + parts.minute);
    const totalMinDiff = dayDiff * 1440 + minDiff;
    if (totalMinDiff === 0) {
      return Math.max(0, Math.floor(guess));
    }
    guess += totalMinDiff * TIME_CONSTANTS.msPerMinute;
  }

  return Math.max(0, Math.floor(guess));
}

function parseDurationMinutes(text: string): { minutes: number; matched: boolean } {
  const lower = text.toLowerCase();

  // e.g. "1h30", "1 h 30m", "2h15min"
  const combo = /\b(\d{1,2})\s*(?:h|hr|hrs|hour|hours)\s*(\d{1,2})\s*(?:m|min|mins|minute|minutes)?\b/.exec(
    lower,
  );
  if (combo) {
    const hours = Number.parseInt(combo[1], 10);
    const mins = Number.parseInt(combo[2], 10);
    const total = hours * 60 + mins;
    if (total > 0) {
      return { minutes: total, matched: true };
    }
  }

  // e.g. "1.5h", "2 hours", "1 hr"
  const hoursOnly = /\b(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/.exec(lower);
  if (hoursOnly) {
    const hours = Number.parseFloat(hoursOnly[1]);
    const total = Math.round(hours * 60);
    if (total > 0) {
      return { minutes: total, matched: true };
    }
  }

  // e.g. "45 min", "45m", "90 minutes"
  const minsOnly = /\b(\d{1,3})\s*(?:m|min|mins|minute|minutes)\b/.exec(lower);
  if (minsOnly) {
    const mins = Number.parseInt(minsOnly[1], 10);
    if (mins > 0) {
      return { minutes: mins, matched: true };
    }
  }

  return { minutes: 45, matched: false };
}

function parseSessionType(text: string): { type: StudySessionType; matched: boolean } {
  const lower = text.toLowerCase();
  if (/\b(?:tp|lab|labs|practical)\b/.test(lower)) {
    return { type: "tp", matched: true };
  }
  if (/\b(?:td|exercise|exercises|tutorial|tutorials|sheet)\b/.test(lower)) {
    return { type: "td", matched: true };
  }
  if (/\b(?:revision|revise|review|rev|exam prep|prep)\b/.test(lower)) {
    return { type: "revision", matched: true };
  }
  if (/\b(?:cours|course|lecture|lectures|class)\b/.test(lower)) {
    return { type: "cours", matched: true };
  }
  return { type: "cours", matched: false };
}

function matchModuleOrSubject(
  text: string,
  modules: readonly CurriculumModule[],
): { moduleId?: string; subject: string; matchedModule: boolean } {
  const lower = text.toLowerCase();

  // Direct module name match (longest name first)
  const byLength = [...modules].sort((a, b) => b.name.length - a.name.length);
  for (const mod of byLength) {
    if (lower.includes(mod.name.toLowerCase())) {
      return { moduleId: mod.id, subject: mod.name, matchedModule: true };
    }
  }

  // Alias match
  for (const alias of MODULE_ALIASES) {
    const hit = alias.keywords.some((kw) => {
      if (kw === "c++") return lower.includes("c++");
      return new RegExp(`\\b${kw}\\b`, "i").test(lower);
    });
    if (!hit) continue;

    const matched = modules.find((mod) =>
      alias.matchNames.some((mn) => mod.name.toLowerCase().includes(mn)),
    );
    if (matched) {
      return { moduleId: matched.id, subject: matched.name, matchedModule: true };
    }
  }

  // Clean fallback text for custom subject
  const stripped = text
    .replace(
      /\b\d+(?:\.\d+)?\s*(?:h|hr|hrs|hour|hours)\s*\d*\s*(?:m|min|mins|minute|minutes)?\b/gi,
      " ",
    )
    .replace(/\b\d{1,3}\s*(?:m|min|mins|minute|minutes)\b/gi, " ")
    .replace(/\b(?:from|to|at|yesterday|today|this|after|before|just|now|morning|lunch|breakfast|afternoon|evening|dinner|night|on|of|for)\b/gi, " ")
    .replace(/\b(?:cours|course|lecture|td|tp|lab|revision|review|rev|exercises?)\b/gi, " ")
    .replace(/\b\d{1,2}:\d{2}\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (stripped.length > 0) {
    const capitalized = stripped.charAt(0).toUpperCase() + stripped.slice(1);
    return { subject: capitalized.slice(0, 48), matchedModule: false };
  }

  if (modules.length > 0) {
    return { moduleId: modules[0].id, subject: modules[0].name, matchedModule: false };
  }

  return { subject: "General", matchedModule: false };
}

function parseClockTime(raw: string): { hour: number; minute: number } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!match) return null;
  const hour = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

export function parseStudyLogDraft(
  text: string,
  modules: readonly CurriculumModule[],
  nowMs: number,
  tz?: TimeContext,
): StudyLogDraft {
  const rawInput = text.trim();
  const lower = rawInput.toLowerCase();
  const notes: string[] = [];

  const durationResult = parseDurationMinutes(rawInput);
  if (!durationResult.matched) {
    notes.push("No duration found — defaulted to 45 min. Edit before confirming.");
  }

  const typeResult = parseSessionType(rawInput);
  if (!typeResult.matched) {
    notes.push("Session type defaulted to Cours.");
  }

  const subjectResult = matchModuleOrSubject(rawInput, modules);
  if (!subjectResult.matchedModule && modules.length > 0) {
    notes.push(`Subject set to "${subjectResult.subject}" — verify module.`);
  }

  const nowParts = getLocalDateParts(nowMs, tz);
  const isYesterday = /\byesterday\b/.test(lower);
  const dayIndex = isYesterday ? nowParts.dayIndex - 1 : nowParts.dayIndex;

  let durationMinutes = durationResult.minutes;
  let startedAt: number | null = null;
  let endedAt: number | null = null;

  // Explicit range: "from 14:00 to 14:45" or "14:00 - 14:45"
  const rangeMatch =
    /\b(?:from\s+)?(\d{1,2}:\d{2})\s*(?:to|-|–)\s*(\d{1,2}:\d{2})\b/.exec(lower);
  if (rangeMatch) {
    const startClock = parseClockTime(rangeMatch[1]);
    const endClock = parseClockTime(rangeMatch[2]);
    if (startClock && endClock) {
      const s = localDateTimeToEpochMs(dayIndex, startClock.hour, startClock.minute, tz);
      const e = localDateTimeToEpochMs(dayIndex, endClock.hour, endClock.minute, tz);
      if (e > s) {
        startedAt = s;
        endedAt = e;
        durationMinutes = Math.max(1, Math.floor((e - s) / TIME_CONSTANTS.msPerMinute));
      }
    }
  }

  // Explicit single start time: "at 09:00" or standalone "18:00"
  if (startedAt === null) {
    const atClock =
      /\bat\s+(\d{1,2}:\d{2})\b/.exec(lower) ??
      /\b(\d{1,2}:\d{2})\b/.exec(lower);
    if (atClock) {
      const parsed = parseClockTime(atClock[1]);
      if (parsed) {
        startedAt = localDateTimeToEpochMs(dayIndex, parsed.hour, parsed.minute, tz);
        endedAt = startedAt + durationMinutes * TIME_CONSTANTS.msPerMinute;
      }
    }
  }

  // Meal / daypart anchors
  if (startedAt === null) {
    let anchor: { hour: number; minute: number } | null = null;
    if (/\bafter breakfast\b/.test(lower)) {
      anchor = { hour: 8, minute: 30 };
    } else if (/\b(?:this morning|morning)\b/.test(lower)) {
      anchor = { hour: 9, minute: 0 };
    } else if (/\bafter lunch\b/.test(lower)) {
      anchor = { hour: 13, minute: 30 };
    } else if (/\bafternoon\b/.test(lower)) {
      anchor = { hour: 15, minute: 0 };
    } else if (/\b(?:after dinner|evening)\b/.test(lower)) {
      anchor = { hour: 20, minute: 0 };
    } else if (/\bnight\b/.test(lower)) {
      anchor = { hour: 21, minute: 30 };
    }

    if (anchor) {
      startedAt = localDateTimeToEpochMs(dayIndex, anchor.hour, anchor.minute, tz);
      endedAt = startedAt + durationMinutes * TIME_CONSTANTS.msPerMinute;
    }
  }

  // "just now" or default -> ends at nowMs (or yesterday evening if yesterday)
  if (startedAt === null || endedAt === null) {
    if (isYesterday) {
      startedAt = localDateTimeToEpochMs(dayIndex, 18, 0, tz);
      endedAt = startedAt + durationMinutes * TIME_CONSTANTS.msPerMinute;
      notes.push("Time defaulted to 18:00 yesterday.");
    } else {
      endedAt = Math.floor(nowMs);
      startedAt = Math.max(0, endedAt - durationMinutes * TIME_CONSTANTS.msPerMinute);
    }
  }

  let isFutureAdjusted = false;
  if (endedAt > nowMs) {
    isFutureAdjusted = true;
    endedAt = Math.floor(nowMs);
    startedAt = Math.max(0, endedAt - durationMinutes * TIME_CONSTANTS.msPerMinute);
    notes.push("Adjusted end time to now (future sessions are rejected).");
  }

  return {
    rawInput,
    durationMinutes,
    sessionType: typeResult.type,
    ...(subjectResult.moduleId ? { moduleId: subjectResult.moduleId } : {}),
    subject: subjectResult.subject,
    startedAt,
    endedAt,
    isFutureAdjusted,
    notes,
  };
}
