/**
 * Barrel entrypoint for THE SYSTEM (StudyFlow v2) pure TypeScript rules engine.
 * Zero UI imports, zero storage I/O, deterministic given `nowMs` and `TimeContext`.
 */

export {
  computeLevelState,
  computeRankFromLevel,
  skillUpgradeCost,
  totalXpForLevel,
  xpToNextLevel,
  type LevelState,
  type SystemRank,
} from "./balance";

export * from "./rules/time";
export * from "./rules/subjects";
export * from "./rules/modifiers";
export * from "./rules/progression";
export * from "./rules/raids";
export * from "./rules/penalties";
export * from "./rules/shop";
