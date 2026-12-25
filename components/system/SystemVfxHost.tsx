import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useEffect } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Polygon, Rect, Stop } from "react-native-svg";

import { useSystemSettings } from "@/app/context/system-settings-context";
import { SystemAriseOverlay } from "@/components/arsenal/SystemAriseOverlay";
import {
  SYSTEM_COLORS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import { SHADOW_CATALOG_BY_ID } from "@/lib/catalog";
import { VFX_DURATION_MS, type BigVfxEvent } from "@/lib/vfx-queue";
import { SystemText } from "./SystemText";
import { SystemWindow } from "./SystemWindow";

const SPARK_COUNT = 16;
const SPARKS = Array.from({ length: SPARK_COUNT }, (_, idx) => {
  const angle = (idx / SPARK_COUNT) * Math.PI * 2;
  return {
    id: idx,
    dx: Math.cos(angle) * 140,
    dy: Math.sin(angle) * 140,
    color: idx % 2 === 0 ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.gold,
    size: idx % 4 === 0 ? 7 : 5,
  };
});

function SparkParticle({
  dx,
  dy,
  color,
  size,
  progress,
}: {
  dx: number;
  dy: number;
  color: string;
  size: number;
  progress: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => ({
    opacity: progress.value <= 0 || progress.value >= 1 ? 0 : 1 - progress.value,
    transform: [
      { translateX: progress.value * dx },
      { translateY: progress.value * dy },
      { scale: 1 - progress.value * 0.45 },
      { rotate: "45deg" },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.spark,
        {
          width: size,
          height: size,
          backgroundColor: color,
          marginLeft: -size / 2,
          marginTop: -size / 2,
        },
        style,
      ]}
    />
  );
}

function LevelUpOverlay({
  event,
  onSkip,
}: {
  event: Extract<BigVfxEvent, { kind: "level_up" }>;
  onSkip: () => void;
}) {
  const { effectiveReduceMotion, settings, triggerFeedback } = useSystemSettings();
  const disableMotion = effectiveReduceMotion || settings.ultraBatterySaver;

  const shakeX = useSharedValue(0);
  const burstProgress = useSharedValue(0);
  const cardOpacity = useSharedValue(disableMotion ? 1 : 0);

  useEffect(() => {
    triggerFeedback("level_up");
    const timer = setTimeout(onSkip, VFX_DURATION_MS.levelUp);

    if (!disableMotion) {
      shakeX.value = withSequence(
        withTiming(-8, { duration: 48 }),
        withTiming(8, { duration: 48 }),
        withTiming(-5, { duration: 48 }),
        withTiming(5, { duration: 48 }),
        withTiming(0, { duration: 72 }),
      );
      burstProgress.value = 0;
      burstProgress.value = withTiming(1, {
        duration: 920,
        easing: Easing.out(Easing.cubic),
      });
      cardOpacity.value = withSequence(
        withTiming(1, { duration: 180, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: VFX_DURATION_MS.levelUp - 400 }),
        withTiming(0, { duration: 220 }),
      );
    } else {
      cardOpacity.value = 1;
    }

    return () => {
      clearTimeout(timer);
      cancelAnimation(shakeX);
      cancelAnimation(burstProgress);
      cancelAnimation(cardOpacity);
    };
  }, [burstProgress, cardOpacity, disableMotion, event.id, onSkip, shakeX, triggerFeedback]);

  const shakeStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.value,
    transform: [{ translateX: shakeX.value }],
  }));

  const accentTone = event.rankChanged ? "gold" : "cyan";
  const headline = event.rankChanged ? "RANK UP" : "LEVEL UP";

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onSkip}
    >
      <Pressable
        style={styles.centerBackdrop}
        accessibilityRole="button"
        accessibilityLabel={`Skip ${headline} overlay`}
        onPress={onSkip}
      >
        {!disableMotion ? (
          <View pointerEvents="none" style={styles.sparkOrigin}>
            <Svg width={220} height={220} viewBox="0 0 220 220" style={styles.burstSvg}>
              <Polygon
                points="110,12 208,110 110,208 12,110"
                fill="none"
                stroke={event.rankChanged ? SYSTEM_COLORS.gold : SYSTEM_COLORS.cyan}
                strokeWidth={1}
                strokeOpacity={0.28}
              />
            </Svg>
            {SPARKS.map((spark) => (
              <SparkParticle
                key={spark.id}
                dx={spark.dx}
                dy={spark.dy}
                color={spark.color}
                size={spark.size}
                progress={burstProgress}
              />
            ))}
          </View>
        ) : null}

        <Animated.View style={[styles.levelCardWrap, shakeStyle]}>
          <SystemWindow
            tone={accentTone}
            showSystemTag
            systemTagLabel="[SYSTEM]"
            animateOnMount={!disableMotion}
          >
            <View style={styles.levelContent}>
              <SystemText
                variant="caption"
                role="display"
                weight="bold"
                color={event.rankChanged ? SYSTEM_COLORS.gold : SYSTEM_COLORS.cyan}
                style={styles.tracked}
              >
                {headline}
              </SystemText>
              <SystemText
                variant="hero"
                role="display"
                weight="bold"
                color={SYSTEM_COLORS.text1}
                tabular
              >
                {`LV ${event.newLevel}`}
              </SystemText>
              <SystemText
                variant="heading"
                role="display"
                weight="bold"
                color={event.rankChanged ? SYSTEM_COLORS.gold : SYSTEM_COLORS.cyan}
              >
                {event.rankChanged
                  ? `${event.previousRank} → ${event.newRank}`
                  : `RANK ${event.newRank}`}
              </SystemText>
              <View style={styles.rewardLine}>
                <SystemText variant="caption" color={SYSTEM_COLORS.cyan} tabular>
                  {`+${event.freeStatPointsGained} STAT PTS`}
                </SystemText>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  ·
                </SystemText>
                <SystemText variant="caption" color={SYSTEM_COLORS.gold} tabular>
                  {`+${event.goldGained} GOLD`}
                </SystemText>
              </View>
              <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                Tap anywhere to skip
              </SystemText>
            </View>
          </SystemWindow>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

function CrimsonAlertOverlay({
  event,
  onSkip,
}: {
  event: Extract<BigVfxEvent, { kind: "red_gate_warning" | "penalty_warning" }>;
  onSkip: () => void;
}) {
  const { effectiveReduceMotion, triggerFeedback } = useSystemSettings();
  const opacity = useSharedValue(effectiveReduceMotion ? 0.9 : 0);

  useEffect(() => {
    triggerFeedback("alarm");
    const timer = setTimeout(onSkip, VFX_DURATION_MS.warningVignette);

    if (!effectiveReduceMotion) {
      opacity.value = withSequence(
        withTiming(1, { duration: 150, easing: Easing.out(Easing.quad) }),
        withTiming(0.85, { duration: VFX_DURATION_MS.warningVignette - 400 }),
        withTiming(0, { duration: 250, easing: Easing.in(Easing.quad) }),
      );
    }

    return () => {
      clearTimeout(timer);
      cancelAnimation(opacity);
    };
  }, [effectiveReduceMotion, event.id, onSkip, opacity, triggerFeedback]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onSkip}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityRole="button"
        accessibilityLabel="Skip warning overlay"
        onPress={onSkip}
      >
        <Animated.View style={[StyleSheet.absoluteFill, animStyle]}>
          <Svg
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            viewBox="0 0 100 100"
            style={StyleSheet.absoluteFill}
          >
            <Defs>
              <LinearGradient id="alertTop" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0.72" />
                <Stop offset="1" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0" />
              </LinearGradient>
              <LinearGradient id="alertBottom" x1="0" y1="1" x2="0" y2="0">
                <Stop offset="0" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0.72" />
                <Stop offset="1" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0" />
              </LinearGradient>
              <LinearGradient id="alertLeft" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0.62" />
                <Stop offset="1" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0" />
              </LinearGradient>
              <LinearGradient id="alertRight" x1="1" y1="0" x2="0" y2="0">
                <Stop offset="0" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0.62" />
                <Stop offset="1" stopColor={SYSTEM_COLORS.crimson} stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100" height="18" fill="url(#alertTop)" />
            <Rect x="0" y="82" width="100" height="18" fill="url(#alertBottom)" />
            <Rect x="0" y="0" width="16" height="100" fill="url(#alertLeft)" />
            <Rect x="84" y="0" width="16" height="100" fill="url(#alertRight)" />
          </Svg>

          <View style={styles.alertPillWrap}>
            <View style={styles.alertPill}>
              <MaterialCommunityIcons
                name={
                  event.kind === "penalty_warning"
                    ? "alert-octagon-outline"
                    : "fire"
                }
                size={20}
                color={SYSTEM_COLORS.crimson}
              />
              <View style={styles.alertCopy}>
                <SystemText
                  variant="caption"
                  role="display"
                  weight="bold"
                  color={SYSTEM_COLORS.crimson}
                >
                  {`[SYSTEM] ${event.title}`}
                </SystemText>
                {event.subtitle ? (
                  <SystemText variant="caption" color={SYSTEM_COLORS.text1}>
                    {event.subtitle}
                  </SystemText>
                ) : null}
              </View>
            </View>
          </View>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

export function SystemVfxHost({
  activeEvent,
  onDone,
}: {
  activeEvent: BigVfxEvent | null;
  onDone: () => void;
}) {
  if (!activeEvent) {
    return null;
  }

  if (activeEvent.kind === "level_up") {
    return <LevelUpOverlay key={activeEvent.id} event={activeEvent} onSkip={onDone} />;
  }

  if (activeEvent.kind === "arise") {
    const shadow = SHADOW_CATALOG_BY_ID[activeEvent.shadowId];
    return (
      <SystemAriseOverlay
        key={activeEvent.id}
        visible
        shadow={shadow}
        onDismiss={onDone}
      />
    );
  }

  return (
    <CrimsonAlertOverlay
      key={activeEvent.id}
      event={activeEvent}
      onSkip={onDone}
    />
  );
}

const styles = StyleSheet.create({
  centerBackdrop: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.scrim,
    alignItems: "center",
    justifyContent: "center",
    padding: SYSTEM_SPACING.md,
  },
  sparkOrigin: {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: 0,
    height: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  burstSvg: {
    position: "absolute",
  },
  spark: {
    position: "absolute",
    left: 0,
    top: 0,
  },
  levelCardWrap: {
    width: "100%",
    maxWidth: 340,
  },
  levelContent: {
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    paddingVertical: SYSTEM_SPACING.sm,
  },
  tracked: {
    letterSpacing: 3,
  },
  rewardLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
  alertPillWrap: {
    paddingTop: 64,
    paddingHorizontal: SYSTEM_SPACING.md,
    alignItems: "center",
  },
  alertPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.crimson,
    backgroundColor: SYSTEM_COLORS.glass,
    paddingHorizontal: SYSTEM_SPACING.md,
    paddingVertical: SYSTEM_SPACING.sm + 2,
    maxWidth: 380,
  },
  alertCopy: {
    flexShrink: 1,
    gap: 2,
  },
});
