import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useEffect, useState, type ReactNode } from "react";
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path, Polygon } from "react-native-svg";

import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  CHAMFER_PX,
  getToneColor,
  SYSTEM_COLORS,
  SYSTEM_SPACING,
  SYSTEM_TIMINGS,
  type SystemTone,
} from "@/constants/system-tokens";
import { SystemText } from "./SystemText";

export type SystemWindowProps = {
  children: ReactNode;
  tone?: SystemTone;
  /** Show the [SYSTEM] header tag — reserve strictly for System messages. */
  showSystemTag?: boolean;
  systemTagLabel?: string;
  title?: string;
  headerRight?: ReactNode;
  animateOnMount?: boolean;
  playOpenSound?: boolean;
  contentPadding?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

const BRACKET_LEN = 12;

export function SystemWindow({
  children,
  tone = "cyan",
  showSystemTag = false,
  systemTagLabel = "[SYSTEM]",
  title,
  headerRight,
  animateOnMount = false,
  playOpenSound = false,
  contentPadding = SYSTEM_SPACING.md,
  style,
  testID,
}: SystemWindowProps) {
  const { effectiveReduceMotion, triggerFeedback } = useSystemSettings();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const accentColor = getToneColor(tone);
  const scaleY = useSharedValue(animateOnMount && !effectiveReduceMotion ? 0.88 : 1);
  const opacity = useSharedValue(animateOnMount && !effectiveReduceMotion ? 0 : 1);

  useEffect(() => {
    if (animateOnMount && playOpenSound) {
      triggerFeedback("window_open");
    }
  }, [animateOnMount, playOpenSound, triggerFeedback]);

  useEffect(() => {
    if (!animateOnMount || effectiveReduceMotion) {
      scaleY.value = 1;
      opacity.value = 1;
      return;
    }
    scaleY.value = 0.88;
    opacity.value = 0;
    scaleY.value = withTiming(1, {
      duration: SYSTEM_TIMINGS.windowOpenMs,
      easing: Easing.out(Easing.cubic),
    });
    opacity.value = withTiming(1, {
      duration: Math.round(SYSTEM_TIMINGS.windowOpenMs * 0.85),
      easing: Easing.out(Easing.quad),
    });
  }, [animateOnMount, effectiveReduceMotion, opacity, scaleY]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scaleY: scaleY.value }],
  }));

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (Math.abs(width - size.width) > 0.5 || Math.abs(height - size.height) > 0.5) {
      setSize({ width, height });
    }
  };

  const w = size.width;
  const h = size.height;
  const inset = 0.5;
  const c = Math.min(CHAMFER_PX, w / 4 || CHAMFER_PX, h / 4 || CHAMFER_PX);

  // Opposite 12px chamfers: top-left and bottom-right
  const polygonPoints =
    w > 4 && h > 4
      ? `${c},${inset} ${w - inset},${inset} ${w - inset},${h - c} ${w - c},${h - inset} ${inset},${h - inset} ${inset},${c}`
      : "";

  const bracketPath =
    w > 24 && h > 24
      ? [
          // Top-left chamfer bracket
          `M ${inset} ${c + BRACKET_LEN} L ${inset} ${c} L ${c} ${inset} L ${c + BRACKET_LEN} ${inset}`,
          // Top-right L-bracket
          `M ${w - inset - BRACKET_LEN} ${inset} L ${w - inset} ${inset} L ${w - inset} ${inset + BRACKET_LEN}`,
          // Bottom-right chamfer bracket
          `M ${w - inset} ${h - c - BRACKET_LEN} L ${w - inset} ${h - c} L ${w - c} ${h - inset} L ${w - c - BRACKET_LEN} ${h - inset}`,
          // Bottom-left L-bracket
          `M ${inset + BRACKET_LEN} ${h - inset} L ${inset} ${h - inset} L ${inset} ${h - inset - BRACKET_LEN}`,
        ].join(" ")
      : "";

  const hasHeader = showSystemTag || Boolean(title) || Boolean(headerRight);

  return (
    <Animated.View
      testID={testID}
      onLayout={handleLayout}
      style={[styles.container, animatedStyle, style]}
    >
      {w > 4 && h > 4 ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width={w} height={h}>
            <Polygon
              points={polygonPoints}
              fill={SYSTEM_COLORS.glass}
              stroke={accentColor}
              strokeWidth={1}
              strokeOpacity={0.62}
            />
            <Path
              d={bracketPath}
              fill="none"
              stroke={accentColor}
              strokeWidth={2}
              strokeLinecap="square"
            />
          </Svg>
        </View>
      ) : null}

      <View style={{ padding: contentPadding }}>
        {hasHeader ? (
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              {showSystemTag ? (
                <View style={[styles.tagPill, { borderColor: accentColor }]}>
                  <MaterialCommunityIcons
                    name="diamond-outline"
                    size={12}
                    color={accentColor === SYSTEM_COLORS.azure ? SYSTEM_COLORS.text1 : accentColor}
                  />
                  <SystemText
                    variant="caption"
                    role="display"
                    weight="bold"
                    color={
                      accentColor === SYSTEM_COLORS.azure
                        ? SYSTEM_COLORS.text1
                        : accentColor === SYSTEM_COLORS.violet
                          ? SYSTEM_COLORS.text1
                          : accentColor
                    }
                    style={styles.tagText}
                  >
                    {systemTagLabel}
                  </SystemText>
                </View>
              ) : null}
              {title ? (
                <SystemText variant="heading" weight="bold" style={styles.title}>
                  {title}
                </SystemText>
              ) : null}
            </View>
            {headerRight ? <View style={styles.headerRight}>{headerRight}</View> : null}
          </View>
        ) : null}
        {children}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "relative",
    backgroundColor: "transparent",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
    marginBottom: SYSTEM_SPACING.sm,
  },
  headerLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: SYSTEM_SPACING.sm,
  },
  headerRight: {
    flexShrink: 0,
  },
  tagPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: SYSTEM_COLORS.abyss,
  },
  tagText: {
    letterSpacing: 1,
  },
  title: {
    flexShrink: 1,
  },
});
