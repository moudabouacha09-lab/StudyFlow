import React from "react";
import { Dimensions, StyleSheet, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { useColors } from "@/hooks/use-colors";
import { premiumColors, spacing, typography } from "@/constants/premium-ui";

type ProgressRingProps = {
  progress: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  helper?: string;
};

const { width: WINDOW_WIDTH } = Dimensions.get("window");

export function ProgressRing({
  progress,
  size = 140,
  strokeWidth = 14,
  label = "Overall Progress",
  helper,
}: ProgressRingProps) {
  const colors = useColors();
  const clampedProgress = Math.max(0, Math.min(100, progress));
  const resolvedSize = Math.min(size, Math.max(124, WINDOW_WIDTH - 180));
  const radius = (resolvedSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clampedProgress / 100) * circumference;

  return (
    <View style={styles.container}>
      <View style={[styles.circleShell, { width: resolvedSize, height: resolvedSize }]}>
        <Svg width={resolvedSize} height={resolvedSize}>
          <Circle
            cx={resolvedSize / 2}
            cy={resolvedSize / 2}
            r={radius}
            stroke="#DEE7F3"
            strokeWidth={strokeWidth}
            fill="none"
          />
          <Circle
            cx={resolvedSize / 2}
            cy={resolvedSize / 2}
            r={radius}
            stroke={colors.primary}
            strokeWidth={strokeWidth}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            rotation="-90"
            origin={`${resolvedSize / 2}, ${resolvedSize / 2}`}
          />
        </Svg>

        <View pointerEvents="none" style={styles.circleCenter}>
          <Text style={styles.percentText}>{Math.round(clampedProgress)}%</Text>
          <Text style={styles.centerLabel}>{label}</Text>
        </View>
      </View>

      {helper ? <Text style={[typography.body, styles.helper]}>{helper}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
  circleShell: {
    alignSelf: "center",
    justifyContent: "center",
    alignItems: "center",
  },
  circleCenter: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: spacing.md,
  },
  percentText: {
    color: premiumColors.text,
    fontSize: 30,
    fontWeight: "800",
    fontFamily: "sans-serif-medium",
    lineHeight: 34,
  },
  centerLabel: {
    color: premiumColors.label,
    fontSize: 12,
    fontWeight: "800",
    fontFamily: "sans-serif",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    textAlign: "center",
    marginTop: 4,
  },
  helper: {
    textAlign: "center",
    marginTop: spacing.md,
    maxWidth: 260,
  },
});
