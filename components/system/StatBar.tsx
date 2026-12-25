import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import {
  getToneColor,
  SYSTEM_COLORS,
  SYSTEM_SPACING,
  type SystemTone,
} from "@/constants/system-tokens";
import { SystemText } from "./SystemText";

export type StatBarProps = {
  label: string;
  current: number;
  max: number;
  tone?: SystemTone;
  unit?: string;
  /** Optional preview delta shown as a lighter segment + "+N" badge. */
  previewDelta?: number;
  height?: number;
  style?: StyleProp<ViewStyle>;
};

export function StatBar({
  label,
  current,
  max,
  tone = "cyan",
  unit = "",
  previewDelta = 0,
  height = 8,
  style,
}: StatBarProps) {
  const safeMax = max > 0 ? max : 1;
  const safeCurrent = Math.max(0, current);
  const fillRatio = Math.min(1, safeCurrent / safeMax);
  const previewRatio =
    previewDelta > 0 ? Math.min(1, (safeCurrent + previewDelta) / safeMax) : fillRatio;
  const fillColor = getToneColor(tone);
  const valueTextColor =
    tone === "gold"
      ? SYSTEM_COLORS.gold
      : tone === "crimson"
        ? SYSTEM_COLORS.crimson
        : tone === "emerald"
          ? SYSTEM_COLORS.emerald
          : SYSTEM_COLORS.text1;

  const formattedCurrent = Math.floor(safeCurrent).toLocaleString();
  const formattedMax = Math.floor(safeMax).toLocaleString();
  const suffix = unit ? ` ${unit}` : "";

  return (
    <View
      style={[styles.container, style]}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: Math.floor(safeMax), now: Math.floor(safeCurrent) }}
    >
      <View style={styles.labelRow}>
        <SystemText variant="caption" role="display" weight="semibold" color={SYSTEM_COLORS.text2}>
          {label}
        </SystemText>
        <View style={styles.valueGroup}>
          <SystemText
            variant="caption"
            role="display"
            weight="bold"
            color={valueTextColor}
            tabular
          >
            {`${formattedCurrent} / ${formattedMax}${suffix}`}
          </SystemText>
          {previewDelta > 0 ? (
            <SystemText
              variant="caption"
              role="display"
              weight="bold"
              color={SYSTEM_COLORS.emerald}
              tabular
            >
              {`+${previewDelta}`}
            </SystemText>
          ) : null}
        </View>
      </View>

      <View style={[styles.track, { height }]}>
        {previewRatio > fillRatio ? (
          <View
            style={[
              styles.fill,
              {
                width: `${previewRatio * 100}%`,
                backgroundColor: SYSTEM_COLORS.emerald,
                opacity: 0.45,
              },
            ]}
          />
        ) : null}
        <View
          style={[
            styles.fill,
            {
              width: `${fillRatio * 100}%`,
              backgroundColor: fillColor,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  valueGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  track: {
    width: "100%",
    backgroundColor: SYSTEM_COLORS.track,
    borderWidth: 1,
    borderColor: "rgba(37,99,235,0.35)",
    overflow: "hidden",
    position: "relative",
  },
  fill: {
    position: "absolute",
    top: 0,
    left: 0,
    bottom: 0,
  },
});
