/**
 * Design system tokens for THE SYSTEM (StudyFlow v2), matching SPEC-v2 §4.1–§4.5.
 */

export const SYSTEM_COLORS = {
  /** Screen background (AMOLED true dark) */
  void: "#03060E",
  /** Cards, sheets, recessed surfaces */
  abyss: "#070E1F",
  /** System Window fill — no BlurView */
  glass: "rgba(8,22,48,0.86)",
  /** Dimmed modal backdrop (no blur) */
  scrim: "rgba(3,6,14,0.82)",
  /** System voice and primary action */
  cyan: "#00E5FF",
  cyanDim: "rgba(0,229,255,0.16)",
  /** Fills and borders only — never small text (~3.9:1 on void) */
  azure: "#2563EB",
  azureDim: "rgba(37,99,235,0.18)",
  /** Shadows; large text only on glass */
  violet: "#8B5CF6",
  violetDim: "rgba(139,92,246,0.18)",
  /** Danger, Red Gate, penalty */
  crimson: "#FF2A55",
  crimsonDim: "rgba(255,42,85,0.16)",
  /** Currency only */
  gold: "#F5B731",
  goldDim: "rgba(245,183,49,0.16)",
  /** Done, success */
  emerald: "#10B981",
  emeraldDim: "rgba(16,185,129,0.16)",
  /** Reading hierarchy */
  text1: "#F0F6FF",
  text2: "#94A8C8",
  /** Disabled and decoration only (~3.4:1 on void) */
  text3: "#526482",
  /** Subtle flat row divider */
  divider: "rgba(148,168,200,0.14)",
  /** Track background for bars */
  track: "rgba(37,99,235,0.20)",
} as const;

export const SYSTEM_FONTS = {
  displayRegular: "ChakraPetch-Regular",
  displayMedium: "ChakraPetch-Medium",
  displaySemiBold: "ChakraPetch-SemiBold",
  displayBold: "ChakraPetch-Bold",
  bodyRegular: "IBMPlexSans-Regular",
  bodyMedium: "IBMPlexSans-Medium",
  bodySemiBold: "IBMPlexSans-SemiBold",
  bodyBold: "IBMPlexSans-Bold",
  arabicRegular: "Cairo-Regular",
  arabicSemiBold: "Cairo-SemiBold",
  arabicBold: "Cairo-Bold",
} as const;

export const SYSTEM_TYPE_SCALE = {
  caption: 13,
  body: 15,
  heading: 18,
  title: 24,
  hero: 40,
} as const;

export const SYSTEM_SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const CHAMFER_PX = 12;
export const MIN_TOUCH_TARGET = 48;
export const MAX_FONT_SCALE = 1.3;

export const SYSTEM_TIMINGS = {
  buttonPressMs: 120,
  windowOpenMs: 220,
  tabScanWipeMs: 180,
  questDoneMs: 600,
  gateClearMs: 1200,
  levelUpMs: 1600,
  penaltyVignetteMs: 900,
  ariseMs: 1750,
  heroFocusFloatMs: 3000,
  saveDebounceMs: 500,
} as const;

const ARABIC_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function containsArabic(text: string): boolean {
  return ARABIC_SCRIPT_RE.test(text);
}

export type SystemTone = "cyan" | "azure" | "violet" | "crimson" | "gold" | "emerald";

export function getToneColor(tone: SystemTone): string {
  switch (tone) {
    case "cyan":
      return SYSTEM_COLORS.cyan;
    case "azure":
      return SYSTEM_COLORS.azure;
    case "violet":
      return SYSTEM_COLORS.violet;
    case "crimson":
      return SYSTEM_COLORS.crimson;
    case "gold":
      return SYSTEM_COLORS.gold;
    case "emerald":
      return SYSTEM_COLORS.emerald;
  }
}

export function getToneDimColor(tone: SystemTone): string {
  switch (tone) {
    case "cyan":
      return SYSTEM_COLORS.cyanDim;
    case "azure":
      return SYSTEM_COLORS.azureDim;
    case "violet":
      return SYSTEM_COLORS.violetDim;
    case "crimson":
      return SYSTEM_COLORS.crimsonDim;
    case "gold":
      return SYSTEM_COLORS.goldDim;
    case "emerald":
      return SYSTEM_COLORS.emeraldDim;
  }
}
