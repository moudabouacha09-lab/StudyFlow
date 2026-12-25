import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useCallback, useEffect, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import {
  TOAST_ANIM_MS,
  TOAST_AUTO_DISMISS_MS,
  type SystemToastItem,
  type SystemToastTone,
} from "@/lib/toast-queue";
import { SystemText } from "./SystemText";

function resolveToastToneColor(tone: SystemToastTone): string {
  switch (tone) {
    case "cyan":
      return SYSTEM_COLORS.cyan;
    case "emerald":
      return SYSTEM_COLORS.emerald;
    case "gold":
      return SYSTEM_COLORS.gold;
    case "crimson":
      return SYSTEM_COLORS.crimson;
    case "violet":
      return SYSTEM_COLORS.violet;
  }
}

function resolveToastIcon(
  tone: SystemToastTone,
): "information-outline" | "check-circle-outline" | "alert-outline" | "star-four-points-outline" {
  switch (tone) {
    case "emerald":
      return "check-circle-outline";
    case "crimson":
      return "alert-outline";
    case "gold":
    case "violet":
      return "star-four-points-outline";
    case "cyan":
    default:
      return "information-outline";
  }
}

function ToastBubble({
  toast,
  queuedCount,
  onDismissComplete,
}: {
  toast: SystemToastItem;
  queuedCount: number;
  onDismissComplete: () => void;
}) {
  const { effectiveReduceMotion } = useSystemSettings();
  const opacity = useSharedValue(effectiveReduceMotion ? 1 : 0);
  const translateY = useSharedValue(effectiveReduceMotion ? 0 : -16);
  const exitingRef = useRef(false);
  const autoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onDismissRef = useRef(onDismissComplete);

  useEffect(() => {
    onDismissRef.current = onDismissComplete;
  }, [onDismissComplete]);

  const startExit = useCallback(() => {
    if (exitingRef.current) {
      return;
    }
    exitingRef.current = true;
    if (autoTimerRef.current) {
      clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    if (effectiveReduceMotion) {
      onDismissRef.current();
      return;
    }
    opacity.value = withTiming(0, {
      duration: TOAST_ANIM_MS,
      easing: Easing.in(Easing.cubic),
    });
    translateY.value = withTiming(-16, {
      duration: TOAST_ANIM_MS,
      easing: Easing.in(Easing.cubic),
    });
    exitTimerRef.current = setTimeout(() => {
      exitTimerRef.current = null;
      onDismissRef.current();
    }, TOAST_ANIM_MS);
  }, [effectiveReduceMotion, opacity, translateY]);

  useEffect(() => {
    exitingRef.current = false;
    if (!effectiveReduceMotion) {
      opacity.value = 0;
      translateY.value = -16;
      opacity.value = withTiming(1, {
        duration: TOAST_ANIM_MS,
        easing: Easing.out(Easing.cubic),
      });
      translateY.value = withTiming(0, {
        duration: TOAST_ANIM_MS,
        easing: Easing.out(Easing.cubic),
      });
    } else {
      opacity.value = 1;
      translateY.value = 0;
    }

    autoTimerRef.current = setTimeout(() => {
      autoTimerRef.current = null;
      startExit();
    }, TOAST_AUTO_DISMISS_MS);

    return () => {
      if (autoTimerRef.current) {
        clearTimeout(autoTimerRef.current);
        autoTimerRef.current = null;
      }
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      cancelAnimation(opacity);
      cancelAnimation(translateY);
    };
  }, [effectiveReduceMotion, opacity, startExit, toast.id, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  const accentColor = resolveToastToneColor(toast.tone);
  const iconName = resolveToastIcon(toast.tone);

  return (
    <Animated.View style={[styles.bubbleWrap, animStyle]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Dismiss notification: ${toast.message}`}
        onPress={startExit}
        style={[styles.bubble, { borderColor: accentColor }]}
      >
        <View style={[styles.accentBar, { backgroundColor: accentColor }]} />
        <MaterialCommunityIcons name={iconName} size={18} color={accentColor} />
        <SystemText
          variant="caption"
          color={SYSTEM_COLORS.text1}
          numberOfLines={3}
          style={styles.message}
        >
          {toast.message}
        </SystemText>
        {queuedCount > 0 ? (
          <View style={[styles.queueBadge, { borderColor: accentColor }]}>
            <SystemText
              variant="caption"
              role="display"
              weight="bold"
              color={SYSTEM_COLORS.text1}
              tabular
              style={styles.queueText}
            >
              {`+${queuedCount}`}
            </SystemText>
          </View>
        ) : null}
        <MaterialCommunityIcons
          name="close"
          size={16}
          color={SYSTEM_COLORS.text2}
        />
      </Pressable>
    </Animated.View>
  );
}

export type SystemToastHostProps = {
  activeToast: SystemToastItem | null;
  queuedCount: number;
  onDismissComplete: () => void;
};

export function SystemToastHost({
  activeToast,
  queuedCount,
  onDismissComplete,
}: SystemToastHostProps) {
  const insets = useSafeAreaInsets();
  if (!activeToast) {
    return null;
  }

  return (
    <View
      pointerEvents="box-none"
      style={[styles.host, { top: Math.max(insets.top, 8) + 8 }]}
    >
      <ToastBubble
        key={activeToast.id}
        toast={activeToast}
        queuedCount={queuedCount}
        onDismissComplete={onDismissComplete}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: "absolute",
    left: 12,
    right: 12,
    zIndex: 999,
    alignItems: "center",
  },
  bubbleWrap: {
    width: "100%",
    maxWidth: 460,
  },
  bubble: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    borderWidth: 1,
    backgroundColor: SYSTEM_COLORS.glass,
    paddingRight: SYSTEM_SPACING.sm + 4,
    paddingVertical: SYSTEM_SPACING.sm,
    overflow: "hidden",
    elevation: 12,
  },
  accentBar: {
    width: 3,
    alignSelf: "stretch",
    marginRight: 2,
  },
  message: {
    flex: 1,
  },
  queueBadge: {
    borderWidth: 1,
    backgroundColor: SYSTEM_COLORS.abyss,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  queueText: {
    fontSize: 10,
    lineHeight: 13,
  },
});
