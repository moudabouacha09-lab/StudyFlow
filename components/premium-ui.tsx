import React from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";

import {
  getSubjectAccentColor,
  premiumColors,
  radii,
  spacing,
  typography,
  uiStyles,
} from "@/constants/premium-ui";

type AppCardProps = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accentColor?: string;
};

export function AppCard({ children, style, accentColor }: AppCardProps) {
  return (
    <View
      style={[
        uiStyles.card,
        accentColor
          ? {
              borderLeftWidth: 5,
              borderLeftColor: accentColor,
              paddingLeft: spacing.md - 5,
            }
          : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

type AppButtonProps = PressableProps & {
  label: string;
  variant?: "primary" | "secondary" | "danger";
  icon?: React.ReactNode;
  textStyle?: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
};

export function AppButton({
  label,
  variant = "primary",
  icon,
  disabled,
  style,
  textStyle,
  ...props
}: AppButtonProps) {
  const variantStyle =
    variant === "secondary"
      ? uiStyles.secondaryButton
      : variant === "danger"
        ? uiStyles.dangerButton
        : uiStyles.primaryButton;
  const buttonTextStyle =
    variant === "secondary" ? typography.buttonTextDark : typography.buttonText;

  return (
    <Pressable
      disabled={disabled}
      {...props}
      style={({ pressed }) => [
        variantStyle,
        disabled ? styles.buttonDisabled : null,
        pressed ? styles.buttonPressed : null,
        style,
      ]}
    >
      <View style={styles.buttonContent}>
        {icon}
        <Text style={[buttonTextStyle, textStyle]}>{label}</Text>
      </View>
    </Pressable>
  );
}

type ChoiceChipProps = PressableProps & {
  label: string;
  active?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
};

export function ChoiceChip({
  label,
  active = false,
  style,
  textStyle,
  ...props
}: ChoiceChipProps) {
  return (
    <Pressable
      {...props}
      style={({ pressed }) => [
        uiStyles.chip,
        active ? uiStyles.chipActive : null,
        pressed ? styles.chipPressed : null,
        style,
      ]}
    >
      <Text style={[active ? styles.chipTextActive : typography.pillText, textStyle]}>{label}</Text>
    </Pressable>
  );
}

type StatTileProps = {
  label: string;
  value: React.ReactNode;
  helper?: string;
  style?: StyleProp<ViewStyle>;
};

export function StatTile({ label, value, helper, style }: StatTileProps) {
  return (
    <View style={[uiStyles.statTile, style]}>
      <Text style={typography.statLabel}>{label}</Text>
      {typeof value === "string" || typeof value === "number" ? (
        <Text style={styles.statValue}>{value}</Text>
      ) : (
        value
      )}
      {helper ? <Text style={typography.caption}>{helper}</Text> : null}
    </View>
  );
}

type SubjectBadgeProps = {
  subjectName: string;
  label?: string;
};

export function SubjectBadge({ subjectName, label }: SubjectBadgeProps) {
  return (
    <View style={[styles.subjectBadge, { backgroundColor: getSubjectAccentColor(subjectName) }]}>
      <Text style={styles.subjectBadgeText}>{label ?? subjectName}</Text>
    </View>
  );
}

export function AppSectionHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <View style={styles.headerBlock}>
      <Text style={typography.sectionHeader}>{title}</Text>
      {subtitle ? <Text style={typography.body}>{subtitle}</Text> : null}
    </View>
  );
}

export function getSubjectCardAccent(subjectName: string) {
  return getSubjectAccentColor(subjectName);
}

const styles = StyleSheet.create({
  buttonPressed: {
    opacity: 0.96,
    transform: [{ translateY: 1 }],
  },
  buttonDisabled: {
    opacity: 0.55,
    borderBottomWidth: 2,
  },
  buttonContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  chipPressed: {
    opacity: 0.92,
  },
  chipTextActive: {
    color: "#FFFFFF",
    fontFamily: "sans-serif",
    fontSize: 13,
    fontWeight: "800",
  },
  statValue: {
    color: premiumColors.text,
    fontSize: 24,
    fontWeight: "800",
    fontFamily: "sans-serif-medium",
  },
  headerBlock: {
    gap: spacing.sm,
  },
  subjectBadge: {
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignSelf: "flex-start",
  },
  subjectBadgeText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
    fontFamily: "sans-serif-medium",
    letterSpacing: 0.5,
  },
});
