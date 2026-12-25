/**
 * Deterministic timezone, calendar day, ISO week, and timestamp utilities for
 * THE SYSTEM (StudyFlow v2) rules engine.
 */

import { TIME_CONSTANTS } from "../balance";

export type TimeContext = {
  timeZone?: string;
  tzOffsetMinutes?: number;
};

export type LocalDateParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dayIndex: number;
  dateKey: string;
  isoWeekday: number;
  weekKey: string;
};

const dtfCache = new Map<string, Intl.DateTimeFormat>();

function getDateTimeFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = dtfCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    dtfCache.set(timeZone, formatter);
  }
  return formatter;
}

export function assertValidTimestamp(ms: number, label = "timestamp"): number {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) {
    throw new Error(`Invalid ${label}: expected finite non-negative epoch ms, got ${String(ms)}`);
  }
  return Math.floor(ms);
}

export function calendarDayIndex(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month - 1, day) / TIME_CONSTANTS.msPerDay);
}

export function dateKeyFromDayIndex(dayIndex: number): string {
  const d = new Date(dayIndex * TIME_CONSTANTS.msPerDay);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns ISO weekday index: 0 = Monday .. 6 = Sunday.
 * Verified: 1970-01-01 (dayIndex = 0) is Thursday -> (0 + 3) % 7 = 3.
 */
export function isoWeekdayFromDayIndex(dayIndex: number): number {
  return (((dayIndex + 3) % 7) + 7) % 7;
}

export function weekKeyFromDayIndex(dayIndex: number): string {
  return dateKeyFromDayIndex(dayIndex - isoWeekdayFromDayIndex(dayIndex));
}

export function getLocalDateParts(timestampMs: number, tz?: TimeContext): LocalDateParts {
  const safeMs = assertValidTimestamp(timestampMs);
  let year: number;
  let month: number;
  let day: number;
  let hour: number;
  let minute: number;

  if (tz?.tzOffsetMinutes !== undefined && Number.isFinite(tz.tzOffsetMinutes)) {
    const shifted = new Date(safeMs + tz.tzOffsetMinutes * TIME_CONSTANTS.msPerMinute);
    year = shifted.getUTCFullYear();
    month = shifted.getUTCMonth() + 1;
    day = shifted.getUTCDate();
    hour = shifted.getUTCHours();
    minute = shifted.getUTCMinutes();
  } else {
    const timeZone = tz?.timeZone ?? "UTC";
    const formatter = getDateTimeFormatter(timeZone);
    const parts = formatter.formatToParts(new Date(safeMs));
    const map: Record<string, number> = {};
    for (const part of parts) {
      if (part.type !== "literal") {
        map[part.type] = Number.parseInt(part.value, 10);
      }
    }
    year = map.year;
    month = map.month;
    day = map.day;
    hour = map.hour % 24;
    minute = map.minute;
  }

  const dayIndex = calendarDayIndex(year, month, day);
  const dateKey = dateKeyFromDayIndex(dayIndex);
  const isoWeekday = isoWeekdayFromDayIndex(dayIndex);
  const weekKey = weekKeyFromDayIndex(dayIndex);

  return {
    year,
    month,
    day,
    hour,
    minute,
    dayIndex,
    dateKey,
    isoWeekday,
    weekKey,
  };
}

export function calendarDayDiff(fromMs: number, toMs: number, tz?: TimeContext): number {
  return getLocalDateParts(toMs, tz).dayIndex - getLocalDateParts(fromMs, tz).dayIndex;
}

export function isSameLocalWeek(aMs: number, bMs: number, tz?: TimeContext): boolean {
  return getLocalDateParts(aMs, tz).weekKey === getLocalDateParts(bMs, tz).weekKey;
}

export function isBeforeLocalHour(
  timestampMs: number,
  hourExclusive: number,
  tz?: TimeContext,
): boolean {
  return getLocalDateParts(timestampMs, tz).hour < hourExclusive;
}

/**
 * Returns a deterministic timestamp that falls cleanly on `targetDayIndex`
 * inside the given timezone (works across UTC-12..UTC+14 and DST shifts).
 */
export function anchorTimestampForLocalDay(targetDayIndex: number, tz?: TimeContext): number {
  let candidate =
    targetDayIndex * TIME_CONSTANTS.msPerDay + 12 * TIME_CONSTANTS.msPerHour;
  for (let i = 0; i < 4; i += 1) {
    if (candidate < 0) {
      candidate = 0;
    }
    const actual = getLocalDateParts(candidate, tz).dayIndex;
    if (actual === targetDayIndex) {
      return candidate;
    }
    candidate += (targetDayIndex - actual) * 12 * TIME_CONSTANTS.msPerHour;
  }
  return Math.max(0, candidate);
}
