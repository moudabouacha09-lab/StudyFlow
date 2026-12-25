/** Day 1 loadout — weapons Mouda already earned (weapons log, Dec 2026). */
export interface Day1Weapon { id: string; module: string; name: string; trigger: string; coldRetestPending?: boolean }
export const DAY1_LOADOUT: readonly Day1Weapon[] = [
  { id: "supremum-perturbation", module: "Analysis", name: "Supremum perturbation", trigger: "budget 2sd + d² < target − s², force d<1", coldRetestPending: true },
  { id: "absolute-value-sign-cases", module: "Analysis", name: "Absolute-value sign cases", trigger: "symmetry first, breakpoints as backup" },
  { id: "nested-roots", module: "Analysis", name: "Nested roots", trigger: "conjugate once, divide by √n → 1/2" },
  { id: "mixed-roots-split", module: "Analysis", name: "Mixed roots split", trigger: "both ≈ n, so (A−n) − (B−n) → −1/6" },
  { id: "sqrt-integer-irrationality", module: "Analysis", name: "√integer irrationality", trigger: "trap between consecutive squares" },
  { id: "max-identity", module: "Analysis", name: "Max identity", trigger: "|x+y| + |x−y| = 2 max(|x|,|y|)" },
  { id: "exp-log-equivalents", module: "Analysis", name: "Exp/log equivalents", trigger: "(eˣ−1)/x, ln(1+x)/x, sin x/x → derivative at 0" },
  { id: "max-by-squeeze", module: "Analysis", name: "Max by squeeze", trigger: "M ≤ (Σaᵢⁿ)^(1/n) ≤ p^(1/n)·M" },
  { id: "dominant-power", module: "Analysis", name: "Dominant power", trigger: "cases by magnitude, never by sign" },
  { id: "integer-part-squeeze", module: "Analysis", name: "Integer-part squeeze", trigger: "t−1 < E(t) ≤ t, error dies divided by n³" },
  { id: "floor-sqrt-quadratic", module: "Analysis", name: "Floor of √quadratic", trigger: "complete the square, compare b vs m²", coldRetestPending: true },
  { id: "quotient-set-invariant", module: "Algebra", name: "Quotient set by invariant", trigger: "inside S erased, outside part labels the class" },
  { id: "hybridization", module: "Chemistry", name: "Hybridization", trigger: "steric number: 2 sp, 3 sp², 4 sp³; lone pairs squeeze" },
];
export const DAY1_ACHIEVEMENT_IDS: string[] = DAY1_LOADOUT.map((w) => `weapon:${w.id}`);
