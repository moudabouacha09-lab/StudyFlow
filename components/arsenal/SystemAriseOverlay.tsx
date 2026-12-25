import React, { useEffect } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

import { useSystemSettings } from "@/app/context/system-settings-context";
import { Sprite, SystemText } from "@/components/system";
import {
  SYSTEM_COLORS,
  SYSTEM_SPACING,
  SYSTEM_TIMINGS,
} from "@/constants/system-tokens";
import type { ShadowCatalogEntry } from "@/lib/catalog";

type SystemAriseOverlayProps = {
  visible: boolean;
  shadow: ShadowCatalogEntry | null;
  onDismiss: () => void;
};

/**
 * One-shot Shadow unlock moment (< 2 s, tap anywhere to skip).
 * Uses static sprite from assets/sprites/ + react-native-svg violet smoke gradients.
 * Zero infinite loops. Respects reduceMotion & Ultra Battery Saver.
 */
export function SystemAriseOverlay({
  visible,
  shadow,
  onDismiss,
}: SystemAriseOverlayProps) {
  const { effectiveReduceMotion, triggerFeedback } = useSystemSettings();
  const bgOpacity = useSharedValue(0);
  const spriteTranslateY = useSharedValue(48);
  const spriteOpacity = useSharedValue(0);
  const textOpacity = useSharedValue(0);

  useEffect(() => {
    if (!visible || !shadow) {
      cancelAnimation(bgOpacity);
      cancelAnimation(spriteTranslateY);
      cancelAnimation(spriteOpacity);
      cancelAnimation(textOpacity);
      return;
    }

    // Two heartbeats + ARISE audio/haptic cue (§4.3).
    triggerFeedback("heartbeat");
    const beat2Timer = setTimeout(() => {
      triggerFeedback("heartbeat");
    }, 320);
    const ariseTimer = setTimeout(() => {
      triggerFeedback("arise");
    }, 640);

    const dismissTimer = setTimeout(() => {
      onDismiss();
    }, SYSTEM_TIMINGS.ariseMs);

    if (effectiveReduceMotion) {
      bgOpacity.value = 1;
      spriteTranslateY.value = 0;
      spriteOpacity.value = 1;
      textOpacity.value = 1;
    } else {
      bgOpacity.value = 0;
      spriteTranslateY.value = 54;
      spriteOpacity.value = 0;
      textOpacity.value = 0;

      bgOpacity.value = withTiming(1, { duration: 240 });
      spriteOpacity.value = withDelay(180, withTiming(1, { duration: 420 }));
      spriteTranslateY.value = withDelay(
        180,
        withTiming(0, { duration: 760, easing: Easing.out(Easing.cubic) }),
      );
      textOpacity.value = withDelay(
        520,
        withTiming(1, { duration: 420, easing: Easing.out(Easing.quad) }),
      );
    }

    return () => {
      clearTimeout(beat2Timer);
      clearTimeout(ariseTimer);
      clearTimeout(dismissTimer);
      cancelAnimation(bgOpacity);
      cancelAnimation(spriteTranslateY);
      cancelAnimation(spriteOpacity);
      cancelAnimation(textOpacity);
    };
  }, [
    bgOpacity,
    effectiveReduceMotion,
    onDismiss,
    shadow,
    spriteOpacity,
    spriteTranslateY,
    textOpacity,
    triggerFeedback,
    visible,
  ]);

  const bgStyle = useAnimatedStyle(() => ({
    opacity: bgOpacity.value,
  }));

  const spriteStyle = useAnimatedStyle(() => ({
    opacity: spriteOpacity.value,
    transform: [{ translateY: spriteTranslateY.value }],
  }));

  const textStyle = useAnimatedStyle(() => ({
    opacity: textOpacity.value,
  }));

  if (!visible || !shadow) {
    return null;
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onDismiss}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityRole="button"
        accessibilityLabel="Skip ARISE animation"
        onPress={onDismiss}
      >
        <Animated.View style={[styles.backdrop, bgStyle]}>
          {/* Violet smoke gradient via react-native-svg (no new art assets) */}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
              <Defs>
                <RadialGradient id="ariseSmokeCenter" cx="50%" cy="54%" r="52%">
                  <Stop offset="0%" stopColor={SYSTEM_COLORS.violet} stopOpacity="0.48" />
                  <Stop offset="48%" stopColor={SYSTEM_COLORS.violet} stopOpacity="0.16" />
                  <Stop offset="100%" stopColor={SYSTEM_COLORS.void} stopOpacity="0" />
                </RadialGradient>
                <RadialGradient id="ariseSmokeLow" cx="50%" cy="88%" r="48%">
                  <Stop offset="0%" stopColor={SYSTEM_COLORS.cyan} stopOpacity="0.18" />
                  <Stop offset="100%" stopColor={SYSTEM_COLORS.void} stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="100" height="100" fill="url(#ariseSmokeCenter)" />
              <Rect x="0" y="0" width="100" height="100" fill="url(#ariseSmokeLow)" />
            </Svg>
          </View>

          <View style={styles.content}>
            <Animated.View style={[styles.spriteStage, spriteStyle]}>
              <Sprite
                spriteKey={shadow.spriteKey}
                size={180}
                accessibilityLabel={shadow.title}
              />
            </Animated.View>

            <Animated.View style={[styles.textBlock, textStyle]}>
              <SystemText
                variant="hero"
                role="display"
                weight="bold"
                color={SYSTEM_COLORS.violet}
                style={styles.ariseWord}
              >
                ARISE
              </SystemText>
              <SystemText variant="title" weight="bold" color={SYSTEM_COLORS.text1}>
                {shadow.title}
              </SystemText>
              <SystemText
                variant="body"
                color={SYSTEM_COLORS.text2}
                style={styles.passive}
              >
                {shadow.v1PassiveText}
              </SystemText>
              <SystemText
                variant="caption"
                color={SYSTEM_COLORS.text2}
                style={styles.skipHint}
              >
                Tap anywhere to skip
              </SystemText>
            </Animated.View>
          </View>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.void,
    alignItems: "center",
    justifyContent: "center",
    padding: SYSTEM_SPACING.lg,
  },
  content: {
    alignItems: "center",
    gap: SYSTEM_SPACING.md,
    maxWidth: 360,
  },
  spriteStage: {
    width: 196,
    height: 196,
    alignItems: "center",
    justifyContent: "center",
  },
  textBlock: {
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
  ariseWord: {
    letterSpacing: 6,
  },
  passive: {
    textAlign: "center",
  },
  skipHint: {
    marginTop: SYSTEM_SPACING.md,
  },
});
