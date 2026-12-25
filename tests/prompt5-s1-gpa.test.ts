import { describe, expect, it } from "vitest";

import {
  cloneSeedSemester,
  computeModuleAverage,
  computeModuleCurrentAverage,
  computeNeededOnExam,
  computeSemesterAverage,
  createEmptySpecialtySemester,
  NHSAST_S1_SEED_SEMESTER,
  sanitizeCurriculumSemester,
  slugifyModuleId,
  validateEvaluationWeights,
  type CurriculumModule,
  type CurriculumSemester,
} from "../lib/university-s1-curriculum";

function makeModule(overrides: Partial<CurriculumModule> = {}): CurriculumModule {
  return {
    id: "analysis-1",
    name: "Analysis 1",
    unitType: "UEF",
    coefficient: 4,
    credits: 6,
    evaluation: [
      { key: "exam", weight: 0.6 },
      { key: "td", weight: 0.4 },
    ],
    chapters: [],
    primary: "INT",
    secondary: "WIS",
    stem: true,
    ...overrides,
  };
}

describe("Prompt 5 — S1 curriculum seed & GPA simulator", () => {
  it("keeps NHSAST S1 seed unverified with null coefficients, null credits, and empty evaluations", () => {
    expect(NHSAST_S1_SEED_SEMESTER.verified).toBe(false);
    expect(NHSAST_S1_SEED_SEMESTER.passMark).toBe(10);
    expect(NHSAST_S1_SEED_SEMESTER.eliminatoryMark).toBeNull();
    expect(NHSAST_S1_SEED_SEMESTER.modules.map((m) => m.name)).toEqual([
      "Analysis 1",
      "Algebra 1",
      "Physics 1",
      "Chemistry 1",
      "Introduction to Programming",
      "Statistics and Probability",
    ]);
    for (const mod of NHSAST_S1_SEED_SEMESTER.modules) {
      expect(mod.coefficient).toBeNull();
      expect(mod.credits).toBeNull();
      expect(mod.unitType).toBeNull();
      expect(mod.evaluation).toEqual([]);
    }

    const seedResult = computeSemesterAverage(cloneSeedSemester());
    expect(seedResult.status).toBe("incomplete");
    if (seedResult.status !== "incomplete") return;
    expect(seedResult.average).toBeNull();
    expect(seedResult.missingModuleIds).toHaveLength(6);
  });

  it("handles empty and custom specialty-year semesters cleanly", () => {
    const empty = createEmptySpecialtySemester("specialty-s3");
    expect(empty.modules).toEqual([]);
    expect(computeSemesterAverage(empty)).toMatchObject({
      status: "incomplete",
      average: null,
      totalCoefficient: 0,
    });

    const id1 = slugifyModuleId("Signals & Systems", []);
    const id2 = slugifyModuleId("Signals & Systems", [id1]);
    expect(id1).toBe("signals-systems");
    expect(id2).toBe("signals-systems-2");

    const sanitized = sanitizeCurriculumSemester({
      id: "specialty-s3",
      verified: true,
      passMark: 11,
      eliminatoryMark: 5,
      modules: [
        makeModule({
          id: "signals-systems",
          name: "Signals & Systems",
          grades: { exam: 14, td: 16 },
        }),
      ],
    });
    expect(sanitized.verified).toBe(true);
    expect(sanitized.passMark).toBe(11);
    expect(sanitized.eliminatoryMark).toBe(5);
    expect(computeSemesterAverage(sanitized)).toMatchObject({
      status: "complete",
      average: 14.8,
      isPassing: true,
    });
  });

  it("computes exact module & semester weighted averages and enforces incomplete guards", () => {
    const m1 = makeModule({
      id: "analysis-1",
      coefficient: 4,
      evaluation: [
        { key: "exam", weight: 0.6 },
        { key: "td", weight: 0.4 },
      ],
      grades: { exam: 12, td: 15 }, // 12*0.6 + 15*0.4 = 7.2 + 6 = 13.2
    });
    const m2 = makeModule({
      id: "physics-1",
      name: "Physics 1",
      coefficient: 2,
      evaluation: [
        { key: "exam", weight: 0.5 },
        { key: "test", weight: 0.25 },
        { key: "tp", weight: 0.25 },
      ],
      grades: { exam: 9, test: 10, tp: 11 }, // 4.5 + 2.5 + 2.75 = 9.75
    });

    expect(computeModuleAverage(m1)).toMatchObject({
      status: "complete",
      average: 13.2,
      isPassing: true,
      isEliminated: false,
    });
    expect(computeModuleCurrentAverage(m1)).toBe(13.2);

    const sem: CurriculumSemester = {
      id: "test-s1",
      verified: true,
      passMark: 10,
      eliminatoryMark: null,
      modules: [m1, m2],
    };

    // (13.2 * 4 + 9.75 * 2) / 6 = (52.8 + 19.5) / 6 = 72.3 / 6 = 12.05
    expect(computeSemesterAverage(sem)).toMatchObject({
      status: "complete",
      average: 12.05,
      totalCoefficient: 6,
      isPassing: true,
      eliminatedModuleIds: [],
    });

    // Partial grades return incomplete (and computeModuleCurrentAverage returns null)
    const partial = makeModule({ grades: { td: 15 } });
    expect(computeModuleAverage(partial)).toMatchObject({
      status: "incomplete",
      average: null,
      partialAverage: 15,
    });
    expect(computeModuleCurrentAverage(partial)).toBeNull();

    // Eliminatory mark blocks passing even when semester avg >= passMark
    const withElim: CurriculumSemester = {
      ...sem,
      eliminatoryMark: 10,
    };
    expect(computeSemesterAverage(withElim)).toMatchObject({
      status: "complete",
      average: 12.05,
      isPassing: false,
      eliminatedModuleIds: ["physics-1"],
    });
  });

  it("computes exact Needed on Exam, validates weight sum = 1, and handles secured/impossible targets", () => {
    const mod = makeModule({
      evaluation: [
        { key: "exam", weight: 0.6 },
        { key: "td", weight: 0.4 },
      ],
      grades: { td: 10 },
    });

    // (10 - 10*0.4) / 0.6 = 6 / 0.6 = 10.0
    expect(computeNeededOnExam(mod, 10)).toMatchObject({
      status: "complete",
      needed: 10,
      outcome: "achievable",
    });

    // Already secured: td=18 -> continuous 7.2, target 7 -> (7 - 7.2) / 0.6 = -0.33
    expect(computeNeededOnExam({ ...mod, grades: { td: 18 } }, 7)).toMatchObject({
      status: "complete",
      outcome: "already_secured",
      clampedNeeded: 0,
    });

    // Impossible: td=0 -> continuous 0, target 14 -> 14 / 0.6 = 23.33 > 20
    expect(computeNeededOnExam({ ...mod, grades: { td: 0 } }, 14)).toMatchObject({
      status: "complete",
      needed: 23.33,
      outcome: "impossible",
      clampedNeeded: 20,
    });

    // Weights not summing to 1 -> incomplete
    const badWeights = makeModule({
      evaluation: [
        { key: "exam", weight: 0.5 },
        { key: "td", weight: 0.3 },
      ],
      grades: { td: 12 },
    });
    expect(validateEvaluationWeights(badWeights.evaluation).sumsToOne).toBe(false);
    expect(computeNeededOnExam(badWeights, 10).status).toBe("incomplete");

    // Missing continuous mark -> incomplete
    expect(computeNeededOnExam({ ...mod, grades: {} }, 10)).toMatchObject({
      status: "incomplete",
      missingKeys: ["td"],
    });
  });

  it("keeps what-if grades completely isolated from real grades", () => {
    const sem: CurriculumSemester = {
      id: "iso",
      verified: true,
      passMark: 10,
      eliminatoryMark: null,
      modules: [
        makeModule({
          grades: { exam: 8, td: 10 }, // real avg: 8.8
        }),
      ],
    };

    const whatIf = { "analysis-1": { exam: 18 } };
    const simResult = computeSemesterAverage(sem, whatIf);
    expect(simResult).toMatchObject({
      status: "complete",
      average: 14.8,
      isPassing: true,
    });

    // Real grades unchanged
    expect(sem.modules[0].grades).toEqual({ exam: 8, td: 10 });
    expect(computeSemesterAverage(sem)).toMatchObject({
      status: "complete",
      average: 8.8,
      isPassing: false,
    });

    // Explicit null in what-if clears a grade for simulation only
    expect(
      computeSemesterAverage(sem, { "analysis-1": { exam: null } }),
    ).toMatchObject({
      status: "incomplete",
      average: null,
    });
    expect(sem.modules[0].grades?.exam).toBe(8);
  });

  it("supports full curriculum editability lifecycle (rename, coef/credits/weights, eliminatory mark, switch & reset)", () => {
    // 1. Start from unverified 6-module NHSAST S1 seed
    const seed = cloneSeedSemester();
    expect(seed.verified).toBe(false);
    expect(seed.modules).toHaveLength(6);

    // 2. Edit first module in place: rename, coef, credits, unitType, secondary stat, eval weights, grades
    const edited = sanitizeCurriculumSemester({
      ...seed,
      id: "nhsa-s1-official-draft",
      passMark: 10,
      eliminatoryMark: 6,
      modules: seed.modules.map((m, idx) =>
        idx === 0
          ? {
              ...m,
              name: "Analysis I (Updated)",
              unitType: "UEF",
              coefficient: 4,
              credits: 6,
              secondary: "PER",
              evaluation: [
                { key: "exam", weight: 0.6 },
                { key: "td", weight: 0.25 },
                { key: "tp", weight: 0.15 },
              ],
              grades: { exam: 5, td: 14, tp: 15 },
            }
          : m,
      ),
    });

    expect(edited.id).toBe("nhsa-s1-official-draft");
    expect(edited.eliminatoryMark).toBe(6);
    expect(edited.modules[0]).toMatchObject({
      name: "Analysis I (Updated)",
      unitType: "UEF",
      coefficient: 4,
      credits: 6,
      secondary: "PER",
    });
    expect(validateEvaluationWeights(edited.modules[0].evaluation).sumsToOne).toBe(true);

    // 3. Clearing eliminatoryMark and coefficient back to null works cleanly
    const clearedFields = sanitizeCurriculumSemester({
      ...edited,
      eliminatoryMark: null,
      modules: edited.modules.map((m, idx) =>
        idx === 0 ? { ...m, coefficient: null, secondary: undefined } : m,
      ),
    });
    expect(clearedFields.eliminatoryMark).toBeNull();
    expect(clearedFields.modules[0].coefficient).toBeNull();
    expect(clearedFields.modules[0].secondary).toBeUndefined();
    expect(computeSemesterAverage(clearedFields).status).toBe("incomplete");

    // 4. Switching module list to a new year / specialty and resetting back to NHSAST seed
    const switched = sanitizeCurriculumSemester({
      ...createEmptySpecialtySemester("robotics-s5"),
      modules: [
        makeModule({
          id: "control-theory",
          name: "Control Theory",
          coefficient: 3,
          grades: { exam: 13, td: 15 },
        }),
      ],
    });
    expect(switched.id).toBe("robotics-s5");
    expect(switched.modules).toHaveLength(1);
    expect(computeSemesterAverage(switched)).toMatchObject({
      status: "complete",
      average: 13.8,
      isPassing: true,
    });

    const resetSeed = cloneSeedSemester();
    expect(resetSeed.id).toBe("nhsa-s1-seed");
    expect(resetSeed.verified).toBe(false);
    expect(resetSeed.modules).toHaveLength(6);
    expect(resetSeed.modules.every((m) => m.coefficient === null && m.credits === null)).toBe(true);
  });
});
