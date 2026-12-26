/**
 * Local request counter, 429 exponential backoff + Retry-After parser, error
 * classifier, failover guard, and secret redactor for THE SYSTEM Architect.
 *
 * Conflict rule (SPEC-v2 §2, §8.2):
 * Gemini limits apply per project, NOT per key. A second key is used ONLY if
 * the first key is invalid/rejected (401/403 INVALID_KEY) or explicitly belongs
 * to a separate paid project. Never rotate keys on HTTP 429.
 */

import { ARCHITECT_CONFIG, TIME_CONSTANTS } from "./balance";
import { getLocalDateParts, type TimeContext } from "./rules/time";

export const ARCHITECT_QUOTA_STORAGE_KEY = "the_system_architect_quota_v2";

export type ArchitectQuotaState = {
  dateKey: string;
  requestsToday: number;
  recentRequestTimestamps: number[];
  backoffUntilMs: number | null;
  consecutive429s: number;
  lastErrorKind: GeminiErrorKind | null;
  lastErrorAt: number | null;
};

export type GeminiErrorKind =
  | "INVALID_KEY"
  | "RATE_LIMITED"
  | "NETWORK_ERROR"
  | "MODEL_NOT_FOUND"
  | "ABORTED"
  | "UNKNOWN";

export function createDefaultQuotaState(dateKey: string): ArchitectQuotaState {
  return {
    dateKey,
    requestsToday: 0,
    recentRequestTimestamps: [],
    backoffUntilMs: null,
    consecutive429s: 0,
    lastErrorKind: null,
    lastErrorAt: null,
  };
}

export function sanitizeQuotaState(
  raw: unknown,
  fallbackDateKey: string,
): ArchitectQuotaState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return createDefaultQuotaState(fallbackDateKey);
  }
  const obj = raw as Record<string, unknown>;
  const dateKey =
    typeof obj.dateKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(obj.dateKey)
      ? obj.dateKey
      : fallbackDateKey;
  const requestsToday =
    typeof obj.requestsToday === "number" &&
    Number.isFinite(obj.requestsToday) &&
    obj.requestsToday >= 0
      ? Math.floor(obj.requestsToday)
      : 0;
  const recentRequestTimestamps = Array.isArray(obj.recentRequestTimestamps)
    ? obj.recentRequestTimestamps
        .filter((t): t is number => typeof t === "number" && Number.isFinite(t) && t >= 0)
        .slice(-ARCHITECT_CONFIG.maxLocalRequestsPerMinute * 2)
    : [];
  const backoffUntilMs =
    typeof obj.backoffUntilMs === "number" &&
    Number.isFinite(obj.backoffUntilMs) &&
    obj.backoffUntilMs >= 0
      ? Math.floor(obj.backoffUntilMs)
      : null;
  const consecutive429s =
    typeof obj.consecutive429s === "number" &&
    Number.isFinite(obj.consecutive429s) &&
    obj.consecutive429s >= 0
      ? Math.floor(obj.consecutive429s)
      : 0;
  const validKinds = new Set<GeminiErrorKind>([
    "INVALID_KEY",
    "RATE_LIMITED",
    "NETWORK_ERROR",
    "MODEL_NOT_FOUND",
    "ABORTED",
    "UNKNOWN",
  ]);
  const lastErrorKind =
    typeof obj.lastErrorKind === "string" && validKinds.has(obj.lastErrorKind as GeminiErrorKind)
      ? (obj.lastErrorKind as GeminiErrorKind)
      : null;
  const lastErrorAt =
    typeof obj.lastErrorAt === "number" && Number.isFinite(obj.lastErrorAt) && obj.lastErrorAt >= 0
      ? Math.floor(obj.lastErrorAt)
      : null;

  return {
    dateKey,
    requestsToday,
    recentRequestTimestamps,
    backoffUntilMs,
    consecutive429s,
    lastErrorKind,
    lastErrorAt,
  };
}

function normalizeQuotaForClock(
  quota: ArchitectQuotaState,
  nowMs: number,
  tz?: TimeContext,
): ArchitectQuotaState {
  const todayKey = getLocalDateParts(nowMs, tz).dateKey;
  const cutoff = nowMs - TIME_CONSTANTS.msPerMinute;
  const pruned = quota.recentRequestTimestamps.filter((ts) => ts > cutoff && ts <= nowMs);
  const requestsToday = quota.dateKey === todayKey ? quota.requestsToday : 0;
  const backoffUntilMs =
    quota.backoffUntilMs !== null && quota.backoffUntilMs > nowMs
      ? quota.backoffUntilMs
      : null;

  return {
    ...quota,
    dateKey: todayKey,
    requestsToday,
    recentRequestTimestamps: pruned,
    backoffUntilMs,
  };
}

export function canMakeArchitectRequest(
  quota: ArchitectQuotaState,
  nowMs: number,
  tz?: TimeContext,
):
  | { allowed: true }
  | {
      allowed: false;
      reason: "RATE_LIMIT_BACKOFF" | "LOCAL_MINUTE_LIMIT" | "LOCAL_DAILY_LIMIT";
      waitMs: number;
      message: string;
    } {
  const current = normalizeQuotaForClock(quota, nowMs, tz);

  if (current.backoffUntilMs !== null && current.backoffUntilMs > nowMs) {
    const waitMs = current.backoffUntilMs - nowMs;
    const secs = Math.max(1, Math.ceil(waitMs / 1000));
    return {
      allowed: false,
      reason: "RATE_LIMIT_BACKOFF",
      waitMs,
      message: `Rate limit cooldown active. Retry in ${secs}s.`,
    };
  }

  if (current.recentRequestTimestamps.length >= ARCHITECT_CONFIG.maxLocalRequestsPerMinute) {
    const oldest = current.recentRequestTimestamps[0] ?? nowMs;
    const waitMs = Math.max(1000, oldest + TIME_CONSTANTS.msPerMinute - nowMs);
    const secs = Math.max(1, Math.ceil(waitMs / 1000));
    return {
      allowed: false,
      reason: "LOCAL_MINUTE_LIMIT",
      waitMs,
      message: `Local quota shield paused requests (${ARCHITECT_CONFIG.maxLocalRequestsPerMinute}/min). Wait ${secs}s.`,
    };
  }

  if (current.requestsToday >= ARCHITECT_CONFIG.maxLocalRequestsPerDay) {
    return {
      allowed: false,
      reason: "LOCAL_DAILY_LIMIT",
      waitMs: TIME_CONSTANTS.msPerHour,
      message: `Daily local request cap (${ARCHITECT_CONFIG.maxLocalRequestsPerDay}) reached. Use Local Tools offline.`,
    };
  }

  return { allowed: true };
}

export function recordArchitectRequestStart(
  quota: ArchitectQuotaState,
  nowMs: number,
  tz?: TimeContext,
): ArchitectQuotaState {
  const current = normalizeQuotaForClock(quota, nowMs, tz);
  return {
    ...current,
    requestsToday: current.requestsToday + 1,
    recentRequestTimestamps: [...current.recentRequestTimestamps, Math.floor(nowMs)],
  };
}

export function recordArchitectSuccess(quota: ArchitectQuotaState): ArchitectQuotaState {
  return {
    ...quota,
    backoffUntilMs: null,
    consecutive429s: 0,
    lastErrorKind: null,
  };
}

export function recordArchitectRateLimit(
  quota: ArchitectQuotaState,
  nowMs: number,
  retryDelayMs?: number | null,
): ArchitectQuotaState {
  const nextConsecutive = quota.consecutive429s + 1;
  const computedDelay =
    typeof retryDelayMs === "number" && Number.isFinite(retryDelayMs) && retryDelayMs > 0
      ? Math.min(ARCHITECT_CONFIG.backoffMaxMs, Math.ceil(retryDelayMs))
      : Math.min(
          ARCHITECT_CONFIG.backoffMaxMs,
          ARCHITECT_CONFIG.backoffBaseMs * Math.pow(2, nextConsecutive - 1),
        );

  return {
    ...quota,
    consecutive429s: nextConsecutive,
    backoffUntilMs: Math.floor(nowMs) + computedDelay,
    lastErrorKind: "RATE_LIMITED",
    lastErrorAt: Math.floor(nowMs),
  };
}

export function recordArchitectError(
  quota: ArchitectQuotaState,
  errorKind: GeminiErrorKind,
  nowMs: number,
): ArchitectQuotaState {
  return {
    ...quota,
    lastErrorKind: errorKind,
    lastErrorAt: Math.floor(nowMs),
  };
}

function readStatusCode(error: unknown): number | null {
  if (!error || typeof error !== "object") return null;
  const rec = error as Record<string, unknown>;
  if (typeof rec.statusCode === "number" && Number.isFinite(rec.statusCode)) {
    return rec.statusCode;
  }
  if (typeof rec.status === "number" && Number.isFinite(rec.status)) {
    return rec.status;
  }
  if (rec.cause && typeof rec.cause === "object") {
    return readStatusCode(rec.cause);
  }
  return null;
}

function readHeaders(error: unknown): Record<string, string> | null {
  if (!error || typeof error !== "object") return null;
  const rec = error as Record<string, unknown>;
  const raw = rec.responseHeaders;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === "string") {
        out[k.toLowerCase()] = v;
      }
    }
    return out;
  }
  if (rec.cause && typeof rec.cause === "object") {
    return readHeaders(rec.cause);
  }
  return null;
}

function readErrorText(error: unknown): string {
  if (!error) return "";
  if (typeof error === "string") return error;
  if (error instanceof Error) {
    const extra = error as unknown as Record<string, unknown>;
    const body = typeof extra.responseBody === "string" ? ` ${extra.responseBody}` : "";
    const causeText = extra.cause ? ` ${readErrorText(extra.cause)}` : "";
    return `${error.name}: ${error.message}${body}${causeText}`;
  }
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export function parseRetryDelayMs(
  error: unknown,
  consecutive429s: number,
  nowMs: number = Date.now(),
): number {
  const headers = readHeaders(error);
  const retryAfter = headers?.["retry-after"];
  if (retryAfter) {
    const trimmed = retryAfter.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const secs = Number.parseFloat(trimmed);
      if (Number.isFinite(secs) && secs >= 0) {
        return Math.min(ARCHITECT_CONFIG.backoffMaxMs, Math.max(1000, Math.ceil(secs * 1000)));
      }
    }
    const parsedDate = Date.parse(trimmed);
    if (Number.isFinite(parsedDate) && parsedDate > nowMs) {
      return Math.min(ARCHITECT_CONFIG.backoffMaxMs, parsedDate - nowMs);
    }
  }

  const text = readErrorText(error);
  const retryDelayMatch = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i.exec(text);
  if (retryDelayMatch) {
    const secs = Number.parseFloat(retryDelayMatch[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(ARCHITECT_CONFIG.backoffMaxMs, Math.ceil(secs * 1000));
    }
  }

  const exp = Math.max(0, consecutive429s);
  return Math.min(
    ARCHITECT_CONFIG.backoffMaxMs,
    ARCHITECT_CONFIG.backoffBaseMs * Math.pow(2, exp),
  );
}

export function classifyGeminiError(error: unknown): GeminiErrorKind {
  if (!error) return "UNKNOWN";
  const text = readErrorText(error).toLowerCase();
  const status = readStatusCode(error);

  if (
    (error instanceof Error && error.name === "AbortError") ||
    text.includes("aborted") ||
    text.includes("the user aborted a request")
  ) {
    return "ABORTED";
  }

  if (
    status === 429 ||
    text.includes("resource_exhausted") ||
    text.includes("rate limit") ||
    text.includes("too many requests") ||
    text.includes("quota exceeded")
  ) {
    return "RATE_LIMITED";
  }

  if (
    status === 401 ||
    status === 403 ||
    text.includes("api_key_invalid") ||
    text.includes("api key not valid") ||
    text.includes("invalid api key") ||
    text.includes("permission_denied") ||
    text.includes("unauthenticated")
  ) {
    return "INVALID_KEY";
  }

  if (
    status === 404 ||
    text.includes("model not found") ||
    text.includes("is not found for api version")
  ) {
    return "MODEL_NOT_FOUND";
  }

  if (
    text.includes("network request failed") ||
    text.includes("failed to fetch") ||
    text.includes("enotfound") ||
    text.includes("econnrefused") ||
    text.includes("offline") ||
    text.includes("timeout")
  ) {
    return "NETWORK_ERROR";
  }

  return "UNKNOWN";
}

/**
 * Per SPEC-v2 §8.2: secondary failover key is ONLY used when the primary key
 * itself is invalid/rejected — never to rotate around 429 free-tier limits.
 */
export function shouldFailoverToSecondaryKey(
  errorKind: GeminiErrorKind,
  primaryKey: string | null,
  fallbackKey: string | null,
): boolean {
  if (errorKind !== "INVALID_KEY") {
    return false;
  }
  const p = primaryKey?.trim() ?? "";
  const f = fallbackKey?.trim() ?? "";
  return Boolean(f) && f !== p;
}

export function redactSecrets(
  text: string,
  secrets: readonly (string | null | undefined)[],
): string {
  let out = text;
  for (const secret of secrets) {
    const clean = secret?.trim();
    if (clean && clean.length >= 6) {
      out = out.split(clean).join("[REDACTED]");
    }
  }
  // Redact any Google AIza... pattern accidentally echoed in error payloads.
  out = out.replace(/AIza[0-9A-Za-z_-]{16,}/g, "[REDACTED]");
  return out;
}

/** Full diagnostic: name/message, HTTP status, response body, cause chain. Redacted + capped. */
export function describeGeminiError(
  error: unknown,
  secrets: readonly (string | null | undefined)[] = [],
): string {
  const parts: string[] = [];
  let cur: unknown = error;
  for (let depth = 0; depth < 5 && cur; depth += 1) {
    if (typeof cur === "string") { parts.push(cur); break; }
    if (typeof cur !== "object") { parts.push(String(cur)); break; }
    const rec = cur as Record<string, unknown>;
    const name = cur instanceof Error ? cur.name : typeof rec.name === "string" ? rec.name : "Error";
    const message = cur instanceof Error ? cur.message : typeof rec.message === "string" ? rec.message : "";
    const status = typeof rec.statusCode === "number" ? rec.statusCode : typeof rec.status === "number" ? rec.status : null;
    let part = depth === 0 ? `${name}: ${message}` : `cause: ${name}: ${message}`;
    if (status !== null) part += ` [HTTP ${status}]`;
    if (typeof rec.responseBody === "string" && rec.responseBody.trim()) {
      part += ` body=${rec.responseBody.trim().slice(0, 600)}`;
    } else if (rec.data && typeof rec.data === "object") {
      try { part += ` data=${JSON.stringify(rec.data).slice(0, 600)}`; } catch { /* ignore */ }
    }
    parts.push(part);
    cur = rec.cause;
  }
  return redactSecrets(parts.join(" | "), secrets).slice(0, 1400);
}

export function formatFriendlyGeminiError(
  kind: GeminiErrorKind,
  rawMessage: string,
  retryWaitMs?: number,
): string {
  const detail = rawMessage.trim();
  const withDetail = (base: string) =>
    detail && !base.includes(detail) ? `${base}\nDetail: ${detail}` : base;
  switch (kind) {
    case "INVALID_KEY":
      return withDetail("Gemini rejected the API key. Check your key in ARSENAL → Settings (stored in SecureStore only).");
    case "RATE_LIMITED": {
      const secs = retryWaitMs ? Math.max(1, Math.ceil(retryWaitMs / 1000)) : 5;
      return withDetail(`Gemini quota limit hit (429). Backing off for ${secs}s. Your requests are not retried automatically or silently rotated.`);
    }
    case "MODEL_NOT_FOUND":
      return withDetail("Configured Gemini model ID was not found. Update the model ID in ARSENAL → Settings.");
    case "NETWORK_ERROR":
      return withDetail("Network unavailable. Architect requests are not queued silently — use the Local tab offline.");
    case "ABORTED":
      return "Request stopped.";
    case "UNKNOWN":
      return rawMessage.trim() || "Architect request failed. The rest of THE SYSTEM works normally offline.";
  }
}
