import { Dimensions, Platform, StyleSheet } from "react-native";

import { Fonts } from "@/constants/theme";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

export const premiumColors = {
  background: "#F7F7F7",
  surface: "#FFFFFF",
  surfaceMuted: "#F1F4F8",
  text: "#1A1A2E",
  subjectText: "#2D2D2D",
  body: "#555555",
  label: "#888888",
  indigo: "#4C4FD4",
  green: "#58CC02",
  greenDark: "#46A302",
  border: "#E5E5E5",
  hairline: "#D8DDE6",
  danger: "#E45555",
  warning: "#E8A23A",
  success: "#58CC02",
  tabInactive: "#AFAFAF",
  shadow: "#0F172A",
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const radii = {
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  pill: 999,
} as const;

export const subjectAccentPalette = [
  "#4C4FD4",
  "#2D9CDB",
  "#F59E0B",
  "#14B8A6",
  "#E76F51",
  "#7C3AED",
  "#10B981",
  "#EF4444",
] as const;

export function getSubjectAccentColor(subjectName: string) {
  const normalized = subjectName.trim().toLowerCase();
  if (!normalized) {
    return subjectAccentPalette[0];
  }

  const hash = normalized.split("").reduce((total, character) => total + character.charCodeAt(0), 0);
  return subjectAccentPalette[hash % subjectAccentPalette.length];
}

export const cardShadow = Platform.select({
  ios: {
    shadowColor: premiumColors.shadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
  },
  android: {
    elevation: 3,
  },
  default: {},
});

export const typography = StyleSheet.create({
  appTitle: {
    color: premiumColors.text,
    fontFamily: Fonts.rounded,
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  sectionHeader: {
    color: premiumColors.indigo,
    fontFamily: Fonts.rounded,
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  subjectName: {
    color: premiumColors.subjectText,
    fontFamily: Fonts.rounded,
    fontSize: 17,
    fontWeight: "800",
  },
  statLabel: {
    color: premiumColors.label,
    fontFamily: Fonts.sans,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  body: {
    color: premiumColors.body,
    fontFamily: Fonts.sans,
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 20,
  },
  buttonText: {
    color: "#FFFFFF",
    fontFamily: Fonts.rounded,
    fontSize: 16,
    fontWeight: "800",
  },
  buttonTextDark: {
    color: premiumColors.text,
    fontFamily: Fonts.rounded,
    fontSize: 16,
    fontWeight: "800",
  },
  caption: {
    color: premiumColors.label,
    fontFamily: Fonts.sans,
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 17,
  },
  pillText: {
    color: premiumColors.body,
    fontFamily: Fonts.sans,
    fontSize: 13,
    fontWeight: "700",
  },
});

export const uiStyles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: premiumColors.background,
  },
  section: {
    gap: spacing.md,
  },
  card: {
    backgroundColor: premiumColors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: premiumColors.border,
    padding: spacing.md,
    gap: spacing.md,
    ...cardShadow,
  },
  mutedCard: {
    backgroundColor: premiumColors.surfaceMuted,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  statTile: {
    flex: SCREEN_WIDTH < 390 ? undefined : 1,
    minWidth: SCREEN_WIDTH < 390 ? "100%" : undefined,
    backgroundColor: premiumColors.surfaceMuted,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  primaryButton: {
    minHeight: 56,
    borderRadius: radii.md,
    backgroundColor: premiumColors.green,
    borderBottomWidth: 4,
    borderBottomColor: premiumColors.greenDark,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  secondaryButton: {
    minHeight: 56,
    borderRadius: radii.md,
    backgroundColor: premiumColors.surface,
    borderWidth: 1,
    borderColor: premiumColors.border,
    borderBottomWidth: 3,
    borderBottomColor: premiumColors.hairline,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  dangerButton: {
    minHeight: 56,
    borderRadius: radii.md,
    backgroundColor: premiumColors.danger,
    borderBottomWidth: 4,
    borderBottomColor: "#C53A3A",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  chip: {
    minHeight: 40,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: premiumColors.border,
    backgroundColor: premiumColors.surfaceMuted,
    paddingHorizontal: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  chipActive: {
    backgroundColor: premiumColors.indigo,
    borderColor: premiumColors.indigo,
  },
  progressTrack: {
    height: 12,
    width: "100%",
    borderRadius: radii.pill,
    backgroundColor: "#E9EEF5",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: radii.pill,
    backgroundColor: premiumColors.indigo,
  },
  fieldLabel: {
    color: premiumColors.label,
    fontFamily: Fonts.sans,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  dividerRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
});

