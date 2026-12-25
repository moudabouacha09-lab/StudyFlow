/**
 * S1 curriculum plug-in schema and seeded NHSAST first-year S1 module list
 * per SPEC-v2 §7.2.
 *
 * All coefficients, credits, and evaluation weights are intentionally `null` /
 * empty and `verified: false` — they come from a student-built NHSAST resource
 * list, not an official document. Never guess official values.
 */

import { isSameLocalWeek, type TimeContext } from "./rules/time";
import type { CoreStatKey, RecordedStudySession } from "./save-schema";

export type UnitType = "UEF" | "UEM" | "UED" | "UET";
export type EvaluationKey = "exam" | "test" | "td" | "tp";

export type EvaluationComponent = {
  key: EvaluationKey;
  weight: number;
};

export type CurriculumChapter = {
  id: string;
  title: string;
  done: boolean;
};

export type CurriculumModule = {
  id: string;
  name: string;
  unitType: UnitType | null;
  coefficient: number | null;
  credits: number | null;
  evaluation: EvaluationComponent[];
  chapters: CurriculumChapter[];
  primary: CoreStatKey;
  secondary?: CoreStatKey;
  stem: boolean;
  /** Optional local grades (out of 20) keyed by EvaluationKey. */
  grades?: Partial<Record<EvaluationKey, number>>;
};

export type CurriculumSemester = {
  id: string;
  verified: boolean;
  passMark: number;
  eliminatoryMark: number | null;
  modules: CurriculumModule[];
};

export const S1_CURRICULUM_STORAGE_KEY = "the_system_s1_curriculum_v2";

/**
 * Unverified seed list for first-year S1 (NHSAST student resource site).
 * Coefficients, credits, and evaluation weights are intentionally left null.
 */
export const NHSAST_S1_SEED_SEMESTER: CurriculumSemester = {
  id: "nhsa-s1-seed",
  verified: false,
  passMark: 10,
  eliminatoryMark: null,
  modules: [
    {
      id: "analysis-1",
      name: "Analysis 1",
      unitType: null,
      coefficient: null,
      credits: null,
      evaluation: [],
      chapters: [],
      primary: "INT",
      secondary: "WIS",
      stem: true,
    },
    {
      id: "algebra-1",
      name: "Algebra 1",
      unitType: null,
      coefficient: null,
      credits: null,
      evaluation: [],
      chapters: [],
      primary: "INT",
      secondary: "WIS",
      stem: true,
    },
    {
      id: "physics-1",
      name: "Physics 1",
      unitType: null,
      coefficient: null,
      credits: null,
      evaluation: [],
      chapters: [],
      primary: "INT",
      secondary: "PER",
      stem: true,
    },
    {
      id: "chemistry-1",
      name: "Chemistry 1",
      unitType: null,
      coefficient: null,
      credits: null,
      evaluation: [],
      chapters: [],
      primary: "WIS",
      secondary: "PER",
      stem: true,
    },
    {
      id: "intro-programming",
      name: "Introduction to Programming",
      unitType: null,
      coefficient: null,
      credits: null,
      evaluation: [],
      chapters: [],
      primary: "AGI",
      secondary: "INT",
      stem: true,
    },
    {
      id: "statistics-probability",
      name: "Statistics and Probability",
      unitType: null,
      coefficient: null,
      credits: null,
      evaluation: [],
      chapters: [],
      primary: "PER",
      secondary: "INT",
      stem: true,
    },
  ],
};

function normalizeLabel(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Computes study minutes logged during the local calendar week containing `nowMs`
 * per module ID. Safely handles empty module lists or undefined session arrays.
 */
export function computeWeeklyMinutesByModule(
  sessions: readonly RecordedStudySession[] | undefined,
  modules: readonly CurriculumModule[],
  nowMs: number,
  tz?: TimeContext,
): Record<string, number> {
  const totals: Record<string, number> = {};
  const byName = new Map<string, string>();
  for (const mod of modules) {
    totals[mod.id] = 0;
    byName.set(normalizeLabel(mod.name), mod.id);
  }
  if (!sessions || sessions.length === 0 || modules.length === 0) {
    return totals;
  }

  for (const session of sessions) {
    if (!isSameLocalWeek(session.endedAt, nowMs, tz)) {
      continue;
    }
    const matchedId =
      session.moduleId && session.moduleId in totals
        ? session.moduleId
        : byName.get(normalizeLabel(session.subject));
    if (matchedId) {
      totals[matchedId] += Math.max(0, Math.floor(session.durationMinutes));
    }
  }

  return totals;
}

/**
 * Computes a module's current average out of 20 only when evaluation weights
 * and matching grades are complete. Returns null otherwise ("no grades").
 */
export function computeModuleCurrentAverage(module: CurriculumModule): number | null {
  const result = computeModuleAverage(module);
  return result.status === "complete" ? result.average : null;
}

// ── GPA Simulator & Curriculum Helpers (SPEC-v2 §7.2) ────────────────────

export const DEFAULT_PASS_MARK = 10;
export const MAX_GRADE = 20;
export const WEIGHT_SUM_EPSILON = 1e-6;

export const UNIT_TYPES: readonly UnitType[] = ["UEF", "UEM", "UED", "UET"] as const;
export const EVALUATION_KEYS: readonly EvaluationKey[] = [
  "exam",
  "test",
  "td",
  "tp",
] as const;

export type EvaluationWeightValidation = {
  valid: boolean;
  totalWeight: number;
  sumsToOne: boolean;
  reason?: string;
};

export type ModuleAverageResult =
  | {
      status: "complete";
      average: number;
      rawAverage: number;
      totalWeight: number;
      isPassing: boolean;
      isEliminated: boolean;
    }
  | {
      status: "incomplete";
      average: null;
      totalWeight: number;
      missingReasons: string[];
      partialAverage: number | null;
    };

export type SemesterAverageResult =
  | {
      status: "complete";
      average: number;
      rawAverage: number;
      totalCoefficient: number;
      isPassing: boolean;
      eliminatedModuleIds: string[];
      moduleResults: Record<string, ModuleAverageResult>;
    }
  | {
      status: "incomplete";
      average: null;
      totalCoefficient: number;
      missingModuleIds: string[];
      missingReasons: string[];
      eliminatedModuleIds: string[];
      moduleResults: Record<string, ModuleAverageResult>;
    };

export type NeededOnExamResult =
  | {
      status: "complete";
      needed: number;
      rawNeeded: number;
      clampedNeeded: number;
      examWeight: number;
      weightedContinuous: number;
      outcome: "already_secured" | "achievable" | "impossible";
    }
  | {
      status: "incomplete";
      needed: null;
      reason: string;
      missingKeys: EvaluationKey[];
    };

function isValidGrade(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= MAX_GRADE
  );
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

export function validateEvaluationWeights(
  evaluation: readonly EvaluationComponent[],
): EvaluationWeightValidation {
  if (!Array.isArray(evaluation) || evaluation.length === 0) {
    return {
      valid: false,
      totalWeight: 0,
      sumsToOne: false,
      reason: "No evaluation weights configured.",
    };
  }

  const seen = new Set<EvaluationKey>();
  let totalWeight = 0;

  for (const comp of evaluation) {
    if (seen.has(comp.key)) {
      return {
        valid: false,
        totalWeight,
        sumsToOne: false,
        reason: `Duplicate evaluation key "${comp.key}".`,
      };
    }
    seen.add(comp.key);
    if (typeof comp.weight !== "number" || !Number.isFinite(comp.weight) || comp.weight <= 0) {
      return {
        valid: false,
        totalWeight,
        sumsToOne: false,
        reason: `Invalid weight for "${comp.key}".`,
      };
    }
    totalWeight += comp.weight;
  }

  const roundedTotal = Math.round(totalWeight * 1_000_000) / 1_000_000;
  const sumsToOne = Math.abs(totalWeight - 1) <= WEIGHT_SUM_EPSILON;
  return {
    valid: true,
    totalWeight: roundedTotal,
    sumsToOne,
    ...(sumsToOne
      ? {}
      : { reason: `Weights sum to ${roundTwo(totalWeight)}, expected 1.00.` }),
  };
}

function mergeGrades(
  base: Partial<Record<EvaluationKey, number>> | undefined,
  override: Partial<Record<EvaluationKey, number | null>> | undefined,
): Partial<Record<EvaluationKey, number | null>> {
  const merged: Partial<Record<EvaluationKey, number | null>> = {};
  if (base) {
    for (const key of EVALUATION_KEYS) {
      if (base[key] !== undefined) {
        merged[key] = base[key];
      }
    }
  }
  if (override) {
    for (const key of EVALUATION_KEYS) {
      if (key in override) {
        merged[key] = override[key];
      }
    }
  }
  return merged;
}

/**
 * Computes module average = Σ(grade × weight) / Σ(weight) out of 20.
 * Returns "incomplete" if weights or any required component grade is missing/invalid.
 */
export function computeModuleAverage(
  module: CurriculumModule,
  options?: {
    grades?: Partial<Record<EvaluationKey, number | null>>;
    passMark?: number;
    eliminatoryMark?: number | null;
  },
): ModuleAverageResult {
  const weightCheck = validateEvaluationWeights(module.evaluation);
  if (!weightCheck.valid) {
    return {
      status: "incomplete",
      average: null,
      totalWeight: weightCheck.totalWeight,
      missingReasons: [weightCheck.reason ?? "Evaluation weights incomplete."],
      partialAverage: null,
    };
  }

  const effectiveGrades = mergeGrades(module.grades, options?.grades);
  const missingReasons: string[] = [];
  let weightedSum = 0;
  let presentWeight = 0;

  for (const comp of module.evaluation) {
    const grade = effectiveGrades[comp.key];
    if (!isValidGrade(grade)) {
      missingReasons.push(`Missing grade for ${comp.key.toUpperCase()}.`);
      continue;
    }
    weightedSum += grade * comp.weight;
    presentWeight += comp.weight;
  }

  const partialAverage =
    presentWeight > 0 ? roundTwo(weightedSum / presentWeight) : null;

  if (missingReasons.length > 0) {
    return {
      status: "incomplete",
      average: null,
      totalWeight: weightCheck.totalWeight,
      missingReasons,
      partialAverage,
    };
  }

  const rawAverage = weightedSum / weightCheck.totalWeight;
  const average = roundTwo(rawAverage);
  const passMark =
    typeof options?.passMark === "number" && Number.isFinite(options.passMark)
      ? options.passMark
      : DEFAULT_PASS_MARK;
  const isEliminated =
    typeof options?.eliminatoryMark === "number" &&
    Number.isFinite(options.eliminatoryMark) &&
    average < options.eliminatoryMark;

  return {
    status: "complete",
    average,
    rawAverage,
    totalWeight: weightCheck.totalWeight,
    isPassing: average >= passMark && !isEliminated,
    isEliminated,
  };
}

/**
 * Computes semester average = Σ(module average × coefficient) / Σ(coefficient).
 * What-if grades are overlaid without mutating real grades on `semester`.
 */
export function computeSemesterAverage(
  semester: CurriculumSemester,
  whatIfGradesByModule?: Record<string, Partial<Record<EvaluationKey, number | null>>>,
): SemesterAverageResult {
  const moduleResults: Record<string, ModuleAverageResult> = {};
  const missingModuleIds: string[] = [];
  const missingReasons: string[] = [];
  const eliminatedModuleIds: string[] = [];

  if (semester.modules.length === 0) {
    return {
      status: "incomplete",
      average: null,
      totalCoefficient: 0,
      missingModuleIds: [],
      missingReasons: ["No modules configured for this semester."],
      eliminatedModuleIds: [],
      moduleResults,
    };
  }

  let totalCoefficient = 0;
  let weightedSum = 0;
  let hasIncomplete = false;

  for (const mod of semester.modules) {
    const res = computeModuleAverage(mod, {
      grades: whatIfGradesByModule?.[mod.id],
      passMark: semester.passMark,
      eliminatoryMark: semester.eliminatoryMark,
    });
    moduleResults[mod.id] = res;

    const coefValid =
      typeof mod.coefficient === "number" &&
      Number.isFinite(mod.coefficient) &&
      mod.coefficient > 0;

    if (!coefValid) {
      hasIncomplete = true;
      missingModuleIds.push(mod.id);
      missingReasons.push(`${mod.name}: coefficient is null or invalid.`);
    } else {
      totalCoefficient += mod.coefficient!;
    }

    if (res.status === "incomplete") {
      hasIncomplete = true;
      if (!missingModuleIds.includes(mod.id)) {
        missingModuleIds.push(mod.id);
      }
      missingReasons.push(`${mod.name}: ${res.missingReasons.join(" ")}`);
    } else {
      if (res.isEliminated) {
        eliminatedModuleIds.push(mod.id);
      }
      if (coefValid) {
        weightedSum += res.rawAverage * mod.coefficient!;
      }
    }
  }

  if (hasIncomplete || totalCoefficient <= 0) {
    return {
      status: "incomplete",
      average: null,
      totalCoefficient: roundTwo(totalCoefficient),
      missingModuleIds,
      missingReasons,
      eliminatedModuleIds,
      moduleResults,
    };
  }

  const rawAverage = weightedSum / totalCoefficient;
  const average = roundTwo(rawAverage);
  return {
    status: "complete",
    average,
    rawAverage,
    totalCoefficient: roundTwo(totalCoefficient),
    isPassing: average >= semester.passMark && eliminatedModuleIds.length === 0,
    eliminatedModuleIds,
    moduleResults,
  };
}

/**
 * Computes "needed on exam" = (target - weighted continuous marks) / exam weight,
 * requiring evaluation weights to sum to 1 and all continuous marks to be present.
 */
export function computeNeededOnExam(
  module: CurriculumModule,
  targetAverage: number,
  gradesOverride?: Partial<Record<EvaluationKey, number | null>>,
): NeededOnExamResult {
  if (!isValidGrade(targetAverage)) {
    return {
      status: "incomplete",
      needed: null,
      reason: `Target average must be between 0 and ${MAX_GRADE}.`,
      missingKeys: [],
    };
  }

  const weightCheck = validateEvaluationWeights(module.evaluation);
  if (!weightCheck.valid) {
    return {
      status: "incomplete",
      needed: null,
      reason: weightCheck.reason ?? "Evaluation weights are incomplete.",
      missingKeys: [],
    };
  }
  if (!weightCheck.sumsToOne) {
    return {
      status: "incomplete",
      needed: null,
      reason: weightCheck.reason ?? "Evaluation weights must sum to 1.00.",
      missingKeys: [],
    };
  }

  const examComp = module.evaluation.find((c) => c.key === "exam");
  if (!examComp || examComp.weight <= 0) {
    return {
      status: "incomplete",
      needed: null,
      reason: "Module has no exam component weight.",
      missingKeys: ["exam"],
    };
  }

  const effectiveGrades = mergeGrades(module.grades, gradesOverride);
  const missingKeys: EvaluationKey[] = [];
  let weightedContinuous = 0;

  for (const comp of module.evaluation) {
    if (comp.key === "exam") {
      continue;
    }
    const grade = effectiveGrades[comp.key];
    if (!isValidGrade(grade)) {
      missingKeys.push(comp.key);
      continue;
    }
    weightedContinuous += grade * comp.weight;
  }

  if (missingKeys.length > 0) {
    return {
      status: "incomplete",
      needed: null,
      reason: `Missing continuous mark(s): ${missingKeys.map((k) => k.toUpperCase()).join(", ")}.`,
      missingKeys,
    };
  }

  const rawNeeded = (targetAverage - weightedContinuous) / examComp.weight;
  const needed = roundTwo(rawNeeded);
  const outcome: "already_secured" | "achievable" | "impossible" =
    rawNeeded <= 0 ? "already_secured" : rawNeeded <= MAX_GRADE ? "achievable" : "impossible";

  return {
    status: "complete",
    needed,
    rawNeeded,
    clampedNeeded: Math.max(0, Math.min(MAX_GRADE, needed)),
    examWeight: examComp.weight,
    weightedContinuous: roundTwo(weightedContinuous),
    outcome,
  };
}

export function parsePositiveCurriculumNumber(raw: string): number | null {
  const trimmed = raw.trim().replace(",", ".");
  if (!trimmed) {
    return null;
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) {
    return null;
  }
  return Math.round(num * 100) / 100;
}

function resolvePositiveOrNull(rawOrNumber: string | number | null): number | null {
  if (rawOrNumber === null) {
    return null;
  }
  if (typeof rawOrNumber === "string") {
    return parsePositiveCurriculumNumber(rawOrNumber);
  }
  if (typeof rawOrNumber !== "number" || !Number.isFinite(rawOrNumber) || rawOrNumber <= 0) {
    return null;
  }
  return Math.round(rawOrNumber * 100) / 100;
}

export function updateModuleCoefficient(
  semester: CurriculumSemester,
  moduleId: string,
  rawOrNumber: string | number | null,
): CurriculumSemester {
  const nextValue = resolvePositiveOrNull(rawOrNumber);
  return sanitizeCurriculumSemester({
    ...semester,
    modules: semester.modules.map((mod) =>
      mod.id === moduleId ? { ...mod, coefficient: nextValue } : mod,
    ),
  });
}

export function updateModuleCredits(
  semester: CurriculumSemester,
  moduleId: string,
  rawOrNumber: string | number | null,
): CurriculumSemester {
  const nextValue = resolvePositiveOrNull(rawOrNumber);
  return sanitizeCurriculumSemester({
    ...semester,
    modules: semester.modules.map((mod) =>
      mod.id === moduleId ? { ...mod, credits: nextValue } : mod,
    ),
  });
}

export function cloneSeedSemester(): CurriculumSemester {
  return {
    ...NHSAST_S1_SEED_SEMESTER,
    modules: NHSAST_S1_SEED_SEMESTER.modules.map((m) => ({
      ...m,
      evaluation: m.evaluation.map((e) => ({ ...e })),
      chapters: m.chapters.map((c) => ({ ...c })),
      ...(m.grades ? { grades: { ...m.grades } } : {}),
    })),
  };
}

export function createEmptySpecialtySemester(id = "custom-semester"): CurriculumSemester {
  return {
    id: id.trim() || "custom-semester",
    verified: false,
    passMark: DEFAULT_PASS_MARK,
    eliminatoryMark: null,
    modules: [],
  };
}

export function slugifyModuleId(name: string, existingIds: readonly string[]): string {
  const base =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "module";
  const taken = new Set(existingIds);
  if (!taken.has(base)) {
    return base;
  }
  let idx = 2;
  while (taken.has(`${base}-${idx}`)) {
    idx += 1;
  }
  return `${base}-${idx}`;
}

const VALID_STATS = new Set<CoreStatKey>(["INT", "WIS", "VIT", "AGI", "PER"]);
const VALID_UNITS = new Set<UnitType>(UNIT_TYPES);
const VALID_EVAL_KEYS = new Set<EvaluationKey>(EVALUATION_KEYS);

export function sanitizeCurriculumSemester(raw: unknown): CurriculumSemester {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return cloneSeedSemester();
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== "string" || !Array.isArray(obj.modules)) {
    return cloneSeedSemester();
  }

  const modules: CurriculumModule[] = [];
  const seenIds = new Set<string>();

  for (const item of obj.modules) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const m = item as Record<string, unknown>;
    const rawName = typeof m.name === "string" ? m.name.trim() : "";
    const rawId = typeof m.id === "string" ? m.id.trim() : "";
    if (!rawName || !rawId || seenIds.has(rawId)) {
      continue;
    }
    seenIds.add(rawId);

    const unitType =
      typeof m.unitType === "string" && VALID_UNITS.has(m.unitType as UnitType)
        ? (m.unitType as UnitType)
        : null;
    const coefficient =
      typeof m.coefficient === "number" && Number.isFinite(m.coefficient) && m.coefficient > 0
        ? m.coefficient
        : null;
    const credits =
      typeof m.credits === "number" && Number.isFinite(m.credits) && m.credits > 0
        ? m.credits
        : null;

    const evaluation: EvaluationComponent[] = [];
    if (Array.isArray(m.evaluation)) {
      const seenKeys = new Set<EvaluationKey>();
      for (const comp of m.evaluation) {
        if (!comp || typeof comp !== "object") continue;
        const c = comp as Record<string, unknown>;
        if (
          typeof c.key === "string" &&
          VALID_EVAL_KEYS.has(c.key as EvaluationKey) &&
          !seenKeys.has(c.key as EvaluationKey) &&
          typeof c.weight === "number" &&
          Number.isFinite(c.weight) &&
          c.weight > 0
        ) {
          seenKeys.add(c.key as EvaluationKey);
          evaluation.push({ key: c.key as EvaluationKey, weight: c.weight });
        }
      }
    }

    const chapters: CurriculumChapter[] = [];
    if (Array.isArray(m.chapters)) {
      for (const ch of m.chapters) {
        if (!ch || typeof ch !== "object") continue;
        const c = ch as Record<string, unknown>;
        if (typeof c.id === "string" && c.id.trim() && typeof c.title === "string" && c.title.trim()) {
          chapters.push({
            id: c.id.trim(),
            title: c.title.trim(),
            done: Boolean(c.done),
          });
        }
      }
    }

    const primary: CoreStatKey =
      typeof m.primary === "string" && VALID_STATS.has(m.primary as CoreStatKey)
        ? (m.primary as CoreStatKey)
        : "INT";
    const secondary: CoreStatKey | undefined =
      typeof m.secondary === "string" &&
      VALID_STATS.has(m.secondary as CoreStatKey) &&
      m.secondary !== primary
        ? (m.secondary as CoreStatKey)
        : undefined;

    let grades: Partial<Record<EvaluationKey, number>> | undefined;
    if (m.grades && typeof m.grades === "object" && !Array.isArray(m.grades)) {
      const gObj = m.grades as Record<string, unknown>;
      const cleanGrades: Partial<Record<EvaluationKey, number>> = {};
      for (const key of EVALUATION_KEYS) {
        if (isValidGrade(gObj[key])) {
          cleanGrades[key] = gObj[key];
        }
      }
      if (Object.keys(cleanGrades).length > 0) {
        grades = cleanGrades;
      }
    }

    modules.push({
      id: rawId,
      name: rawName,
      unitType,
      coefficient,
      credits,
      evaluation,
      chapters,
      primary,
      ...(secondary ? { secondary } : {}),
      stem: Boolean(m.stem),
      ...(grades ? { grades } : {}),
    });
  }

  return {
    id: obj.id.trim() || "nhsa-s1-seed",
    verified: Boolean(obj.verified),
    passMark: isValidGrade(obj.passMark) ? obj.passMark : DEFAULT_PASS_MARK,
    eliminatoryMark: isValidGrade(obj.eliminatoryMark) ? obj.eliminatoryMark : null,
    modules,
  };
}
