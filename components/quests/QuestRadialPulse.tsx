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
import Svg, { Circle } from "react-native-svg";

import { useSystemSettings } from "@/app/context/system-settings-context";
import { SystemText } from "@/components/system";
import { SYSTEM_COLORS, SYSTEM_TIMINGS } from "@/constants/system-tokens";

type QuestRadialPulseProps = {
  triggerKey: number;
  label: string;
};

/**
 * Single 600 ms radial pulse + XP pop on quest/habit completion (§4.3).
 * Skipped in reduce-motion and Ultra Battery Saver.
 */
export function QuestRadialPulse({ triggerKey, label }: QuestRadialPulseProps) {
  const { effectiveReduceMotion, settings } = useSystemSettings();
  const disabled = effectiveReduceMotion || settings.ultraBatterySaver;

  const scale = useSharedValue(0.35);
  const ringOpacity = useSharedValue(0);
  const popY = useSharedValue(0);
  const popOpacity = useSharedValue(0);

  useEffect(() => {
    if (disabled || triggerKey === 0) {
      cancelAnimation(scale);
      cancelAnimation(ringOpacity);
      cancelAnimation(popY);
      cancelAnimation(popOpacity);
      ringOpacity.value = 0;
      popOpacity.value = 0;
      return;
    }

    const dur = SYSTEM_TIMINGS.questDoneMs;
    scale.value = 0.35;
    scale.value = withTiming(1.35, {
      duration: dur,
      easing: Easing.out(Easing.cubic),
    });
    ringOpacity.value = withSequence(
      withTiming(0.85, { duration: Math.round(dur * 0.2) }),
      withTiming(0, { duration: Math.round(dur * 0.8), easing: Easing.in(Easing.quad) }),
    );

    popY.value = 6;
    popY.value = withTiming(-24, {
      duration: dur,
      easing: Easing.out(Easing.cubic),
    });
    popOpacity.value = withSequence(
      withTiming(1, { duration: Math.round(dur * 0.2) }),
      withTiming(0, { duration: Math.round(dur * 0.8), easing: Easing.in(Easing.quad) }),
    );

    return () => {
      cancelAnimation(scale);
      cancelAnimation(ringOpacity);
      cancelAnimation(popY);
      cancelAnimation(popOpacity);
    };
  }, [disabled, popOpacity, popY, ringOpacity, scale, triggerKey]);

  const ringStyle = useAnimatedStyle(() => ({
    opacity: ringOpacity.value,
    transform: [{ scale: scale.value }],
  }));

  const popStyle = useAnimatedStyle(() => ({
    opacity: popOpacity.value,
    transform: [{ translateY: popY.value }],
  }));

  if (disabled || triggerKey === 0) {
    return null;
  }

  return (
    <View pointerEvents="none" style={styles.overlay}>
      <Animated.View style={[styles.ring, ringStyle]}>
        <Svg width={140} height={140} viewBox="0 0 140 140">
          <Circle
            cx={70}
            cy={70}
            r={58}
            fill="none"
            stroke={SYSTEM_COLORS.emerald}
            strokeWidth={3}
          />
          <Circle
            cx={70}
            cy={70}
            r={42}
            fill="none"
            stroke={SYSTEM_COLORS.cyan}
            strokeWidth={1.5}
          />
        </Svg>
      </Animated.View>
      <Animated.View style={popStyle}>
        <SystemText
          variant="title"
          role="display"
          weight="bold"
          color={SYSTEM_COLORS.cyan}
          tabular
        >
          {label}
        </SystemText>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 50,
  },
  ring: {
    position: "absolute",
  },
});
