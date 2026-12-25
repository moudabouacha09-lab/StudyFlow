/**
 * Pure subject-to-stat and habit-to-stat mappings & 70/30 stat XP split rules
 * from SPEC-v2 §3.1.
 */

import {
  HABIT_STAT_DEFAULTS,
  STAT_XP_BALANCE,
  SUBJECT_STAT_TABLE,
  UNMAPPED_SUBJECT_STAT_DEFAULT,
} from "../balance";
import type { CoreStatKey } from "../save-schema";

export type SubjectStatOverride = {
  primary?: CoreStatKey;
  secondary?: CoreStatKey;
  stem?: boolean | null;
};

export type ResolvedSubjectStatMapping = {
  primary: CoreStatKey;
  secondary?: CoreStatKey;
  stem: boolean | null;
  matchedRule: string | null;
  needsStemPrompt: boolean;
};

export type SplitStatXpResult = {
  primary: CoreStatKey;
  primaryXp: number;
  secondary?: CoreStatKey;
  secondaryXp: number;
  entries: Partial<Record<CoreStatKey, number>>;
};

function matchesKeyword(normalizedSubject: string, keyword: string): boolean {
  if (keyword === "ai") {
    return /\bai\b/.test(normalizedSubject);
  }
  return normalizedSubject.includes(keyword);
}

/**
 * Resolves a subject's primary/secondary stat and STEM flag.
 * Explicit module-stored overrides take precedence over table defaults.
 */
export function resolveSubjectStatMapping(
  subject?: string | null,
  override?: SubjectStatOverride,
): ResolvedSubjectStatMapping {
  const normalized = (subject ?? "").trim().toLowerCase();
  const matched =
    normalized.length > 0
      ? SUBJECT_STAT_TABLE.find((rule) =>
          rule.keywords.some((keyword) => matchesKeyword(normalized, keyword)),
        ) ?? null
      : null;

  const hasExplicitOverride =
    override?.primary !== undefined ||
    override?.secondary !== undefined ||
    override?.stem !== undefined;

  const primary: CoreStatKey =
    override?.primary ?? matched?.primary ?? UNMAPPED_SUBJECT_STAT_DEFAULT.primary;
  const secondary: CoreStatKey | undefined =
    override?.primary !== undefined
      ? override.secondary
      : override?.secondary !== undefined
        ? override.secondary
        : matched?.secondary;
  const stem: boolean | null =
    override?.stem !== undefined
      ? override.stem
      : matched
        ? matched.stem
        : UNMAPPED_SUBJECT_STAT_DEFAULT.stem;

  return {
    primary,
    secondary: secondary && secondary !== primary ? secondary : undefined,
    stem,
    matchedRule: matched ? matched.id : null,
    needsStemPrompt: !matched && !hasExplicitOverride && stem === null,
  };
}

/**
 * Resolves a habit's stat from an explicit override or keyword/category default.
 */
export function resolveHabitStat(
  categoryOrLabel?: string | null,
  overrideStat?: CoreStatKey,
): CoreStatKey {
  if (overrideStat) {
    return overrideStat;
  }

  const normalized = (categoryOrLabel ?? "").trim().toLowerCase();
  if (!normalized) {
    return "VIT";
  }

  if (
    normalized.includes("sport") ||
    normalized.includes("workout") ||
    normalized.includes("run") ||
    normalized.includes("gym") ||
    normalized.includes("sleep") ||
    normalized.includes("walk")
  ) {
    return HABIT_STAT_DEFAULTS.sport;
  }
  if (normalized.includes("read") || normalized.includes("book")) {
    return HABIT_STAT_DEFAULTS.reading;
  }
  if (
    normalized.includes("plan") ||
    normalized.includes("reflect") ||
    normalized.includes("journal") ||
    normalized.includes("review")
  ) {
    return HABIT_STAT_DEFAULTS.planning;
  }
  if (
    normalized.includes("typing") ||
    normalized.includes("coding") ||
    normalized.includes("code") ||
    normalized.includes("drill")
  ) {
    return HABIT_STAT_DEFAULTS.typing;
  }

  return "VIT";
}

/**
 * Splits base session XP (before shadow, weapon, artifact, timed boost, early
 * study, and Red Gate bonuses) using exact integer arithmetic:
 * 70% primary / 30% secondary floored, or 100% primary when unmapped/single-stat.
 */
export function splitSessionStatXp(
  baseSessionXp: number,
  mapping: { primary: CoreStatKey; secondary?: CoreStatKey },
): SplitStatXpResult {
  const safeBase =
    typeof baseSessionXp === "number" && Number.isFinite(baseSessionXp)
      ? Math.max(0, Math.floor(baseSessionXp))
      : 0;

  if (safeBase === 0) {
    return {
      primary: mapping.primary,
      primaryXp: 0,
      secondary:
        mapping.secondary && mapping.secondary !== mapping.primary
          ? mapping.secondary
          : undefined,
      secondaryXp: 0,
      entries: {},
    };
  }

  if (mapping.secondary && mapping.secondary !== mapping.primary) {
    const primaryXp = Math.floor(
      (safeBase * STAT_XP_BALANCE.primarySplitPercent) / 100,
    );
    const secondaryXp = Math.floor(
      (safeBase * STAT_XP_BALANCE.secondarySplitPercent) / 100,
    );
    const entries: Partial<Record<CoreStatKey, number>> = {};
    if (primaryXp > 0) entries[mapping.primary] = primaryXp;
    if (secondaryXp > 0) entries[mapping.secondary] = secondaryXp;
    return {
      primary: mapping.primary,
      primaryXp,
      secondary: mapping.secondary,
      secondaryXp,
      entries,
    };
  }

  return {
    primary: mapping.primary,
    primaryXp: safeBase,
    secondary: undefined,
    secondaryXp: 0,
    entries: { [mapping.primary]: safeBase },
  };
}
