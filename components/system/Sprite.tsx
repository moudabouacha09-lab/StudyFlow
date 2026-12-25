import React, { useEffect, useState } from "react";
import {
  AppState,
  Image,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { useSystemSettings } from "@/app/context/system-settings-context";
import { SYSTEM_COLORS, SYSTEM_TIMINGS } from "@/constants/system-tokens";
import { SPRITE_MANIFEST, type SpriteKey } from "@/lib/catalog";
import { SPRITE_SOURCES } from "@/lib/sprite-assets";

export type SpriteProps = {
  spriteKey: SpriteKey;
  /** Requested square box size. Strictly clamped to source PNG dimensions (never upscaled). */
  size: number;
  silhouette?: boolean;
  /**
   * "focus_float": runs a single 3-second gentle vertical float on focus, then stops.
   * Zero infinite idle loops on STATUS or other screens.
   */
  animate?: "none" | "focus_float";
  active?: boolean;
  /** Incremented by callers (e.g. gallery replay) to re-trigger the 3s float once. */
  triggerKey?: number;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

export function Sprite({
  spriteKey,
  size,
  silhouette = false,
  animate = "none",
  active = false,
  triggerKey = 0,
  accessibilityLabel,
  style,
}: SpriteProps) {
  const { effectiveReduceMotion } = useSystemSettings();
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const translateY = useSharedValue(0);

  const meta = SPRITE_MANIFEST[spriteKey];
  const clampedSize = Math.max(
    1,
    Math.min(Math.floor(size), meta.width, meta.height),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      setAppActive(next === "active");
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (animate !== "focus_float" || !active || !appActive || effectiveReduceMotion) {
      cancelAnimation(translateY);
      translateY.value = 0;
      return;
    }

    // Two smooth 1.5s half-waves = exactly 3.0s, then stops at 0.
    const halfWaveMs = Math.floor(SYSTEM_TIMINGS.heroFocusFloatMs / 4);
    translateY.value = 0;
    translateY.value = withSequence(
      withTiming(-6, { duration: halfWaveMs, easing: Easing.inOut(Easing.sin) }),
      withTiming(2, { duration: halfWaveMs, easing: Easing.inOut(Easing.sin) }),
      withTiming(-4, { duration: halfWaveMs, easing: Easing.inOut(Easing.sin) }),
      withTiming(0, { duration: halfWaveMs, easing: Easing.inOut(Easing.sin) }),
    );

    return () => {
      cancelAnimation(translateY);
      translateY.value = 0;
    };
  }, [animate, active, appActive, effectiveReduceMotion, triggerKey, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <View
      style={[
        styles.box,
        { width: clampedSize, height: clampedSize },
        style,
      ]}
      accessibilityLabel={accessibilityLabel ?? meta.key}
      accessibilityRole="image"
    >
      <Animated.View style={[styles.inner, animStyle]}>
        <Image
          source={SPRITE_SOURCES[spriteKey]}
          resizeMode="contain"
          style={[
            { width: clampedSize, height: clampedSize },
            silhouette ? styles.silhouette : null,
          ]}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
  },
  inner: {
    alignItems: "center",
    justifyContent: "center",
  },
  silhouette: {
    tintColor: SYSTEM_COLORS.text3,
    opacity: 0.72,
  },
});
