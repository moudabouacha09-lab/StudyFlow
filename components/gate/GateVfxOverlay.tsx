import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { SYSTEM_COLORS } from "@/constants/system-tokens";

type CrimsonVignetteProps = {
  /** 0 = off, 1 = 75% HP, 2 = 50% HP, 3 = 25% HP / Red Gate / Penalty */
  intensity: 0 | 1 | 2 | 3;
  disabled?: boolean;
};

export function GateCrimsonVignette({
  intensity,
  disabled = false,
}: CrimsonVignetteProps) {
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (disabled || intensity === 0) {
      cancelAnimation(opacity);
      opacity.value = withTiming(0, { duration: 180 });
      return;
    }
    const target = intensity === 1 ? 0.24 : intensity === 2 ? 0.42 : 0.62;
    opacity.value = withTiming(target, {
      duration: 420,
      easing: Easing.out(Easing.quad),
    });
  }, [disabled, intensity, opacity]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  if (disabled) {
    return null;
  }

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, animStyle]}
    >
      <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="gvTop" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0.85" />
            <Stop offset="1" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0" />
          </LinearGradient>
          <LinearGradient id="gvBottom" x1="0" y1="1" x2="0" y2="0">
            <Stop offset="0" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0.85" />
            <Stop offset="1" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0" />
          </LinearGradient>
          <LinearGradient id="gvLeft" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0.72" />
            <Stop offset="1" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0" />
          </LinearGradient>
          <LinearGradient id="gvRight" x1="1" y1="0" x2="0" y2="0">
            <Stop offset="0" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0.72" />
            <Stop offset="1" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="16" fill="url(#gvTop)" />
        <Rect x="0" y="84" width="100" height="16" fill="url(#gvBottom)" />
        <Rect x="0" y="0" width="14" height="100" fill="url(#gvLeft)" />
        <Rect x="86" y="0" width="14" height="100" fill="url(#gvRight)" />
      </Svg>
    </Animated.View>
  );
}

type SlashArcProps = {
  triggerKey: number;
  finisher?: boolean;
  isRedGate?: boolean;
  disabled?: boolean;
};

export function GateSlashArc({
  triggerKey,
  finisher = false,
  isRedGate = false,
  disabled = false,
}: SlashArcProps) {
  const progress = useSharedValue(0);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (disabled || triggerKey === 0) {
      cancelAnimation(progress);
      cancelAnimation(opacity);
      opacity.value = 0;
      progress.value = 0;
      return;
    }

    const totalMs = finisher ? 520 : 280;
    progress.value = 0;
    progress.value = withTiming(1, {
      duration: totalMs,
      easing: Easing.out(Easing.cubic),
    });
    opacity.value = withSequence(
      withTiming(1, { duration: Math.round(totalMs * 0.25) }),
      withTiming(0, {
        duration: Math.round(totalMs * 0.75),
        easing: Easing.in(Easing.quad),
      }),
    );

    return () => {
      cancelAnimation(progress);
      cancelAnimation(opacity);
    };
  }, [disabled, finisher, opacity, progress, triggerKey]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateX: (progress.value - 0.5) * (finisher ? 44 : 26) },
      { scale: finisher ? 1.15 + progress.value * 0.25 : 0.92 + progress.value * 0.16 },
    ],
  }));

  if (disabled) {
    return null;
  }

  const outerColor = isRedGate || finisher ? SYSTEM_COLORS.crimson : SYSTEM_COLORS.cyan;

  return (
    <View pointerEvents="none" style={styles.slashWrap}>
      <Animated.View style={[styles.slashInner, animStyle]}>
        <Svg
          width={finisher ? 180 : 128}
          height={finisher ? 180 : 128}
          viewBox="0 0 120 120"
        >
          <Path
            d="M 16 102 Q 62 52 106 16 Q 72 64 26 108 Z"
            fill={outerColor}
            fillOpacity={0.78}
          />
          <Path
            d="M 22 98 Q 62 56 100 22"
            fill="none"
            stroke={SYSTEM_COLORS.text1}
            strokeWidth={finisher ? 4 : 2.5}
            strokeLinecap="round"
          />
          {finisher ? (
            <Path
              d="M 102 104 Q 58 60 18 20"
              fill="none"
              stroke={SYSTEM_COLORS.cyan}
              strokeWidth={3}
              strokeLinecap="round"
              strokeOpacity={0.9}
            />
          ) : null}
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  slashWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  slashInner: {
    alignItems: "center",
    justifyContent: "center",
  },
});
