import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useState, type ComponentProps } from "react";
import {
  ActivityIndicator,
  Pressable,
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
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_SPACING,
  SYSTEM_TIMINGS,
} from "@/constants/system-tokens";
import { SystemText } from "./SystemText";

export type SystemButtonVariant = "primary" | "secondary" | "danger" | "ghost";
export type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

export type SystemButtonProps = {
  label: string;
  onPress: () => void;
  variant?: SystemButtonVariant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  feedbackCue?: "tap" | "none";
};

type VariantPalette = {
  bg: string;
  border: string;
  text: string;
  flash: string;
};

const VARIANT_PALETTE: Record<SystemButtonVariant, VariantPalette> = {
  primary: {
    bg: SYSTEM_COLORS.cyanDim,
    border: SYSTEM_COLORS.cyan,
    text: SYSTEM_COLORS.text1,
    flash: SYSTEM_COLORS.cyan,
  },
  secondary: {
    bg: SYSTEM_COLORS.abyss,
    border: SYSTEM_COLORS.azure,
    text: SYSTEM_COLORS.text1,
    flash: SYSTEM_COLORS.cyan,
  },
  danger: {
    bg: SYSTEM_COLORS.crimsonDim,
    border: SYSTEM_COLORS.crimson,
    text: SYSTEM_COLORS.text1,
    flash: SYSTEM_COLORS.crimson,
  },
  ghost: {
    bg: "transparent",
    border: "transparent",
    text: SYSTEM_COLORS.cyan,
    flash: SYSTEM_COLORS.cyan,
  },
};

export function SystemButton({
  label,
  onPress,
  variant = "primary",
  icon,
  loading = false,
  disabled = false,
  fullWidth = false,
  accessibilityHint,
  style,
  testID,
  feedbackCue = "tap",
}: SystemButtonProps) {
  const { effectiveReduceMotion, triggerFeedback } = useSystemSettings();
  const [width, setWidth] = useState(0);
  const scanProgress = useSharedValue(-1);
  const flashOpacity = useSharedValue(0);
  const bracketInset = useSharedValue(0);

  const isDisabled = disabled || loading;
  const palette = VARIANT_PALETTE[variant];

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (Math.abs(nextWidth - width) > 0.5) {
      setWidth(nextWidth);
    }
  };

  const triggerPressEffect = () => {
    if (effectiveReduceMotion) {
      return;
    }
    const dur = SYSTEM_TIMINGS.buttonPressMs;
    flashOpacity.value = withSequence(
      withTiming(0.38, { duration: dur * 0.35 }),
      withTiming(0, { duration: dur * 0.65, easing: Easing.out(Easing.quad) }),
    );
    bracketInset.value = withSequence(
      withTiming(2, { duration: dur * 0.4 }),
      withTiming(0, { duration: dur * 0.6 }),
    );
    scanProgress.value = 0;
    scanProgress.value = withTiming(1, {
      duration: dur,
      easing: Easing.out(Easing.cubic),
    });
  };

  const flashStyle = useAnimatedStyle(() => ({
    opacity: flashOpacity.value,
  }));

  const scanStyle = useAnimatedStyle(() => {
    if (scanProgress.value < 0 || scanProgress.value >= 1) {
      return { opacity: 0, transform: [{ translateX: -24 }] };
    }
    return {
      opacity: 0.7,
      transform: [{ translateX: scanProgress.value * Math.max(width, 120) - 24 }],
    };
  });

  const leftBracketStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: bracketInset.value }],
  }));

  const rightBracketStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -bracketInset.value }],
  }));

  const borderColor = isDisabled ? SYSTEM_COLORS.text3 : palette.border;
  const textColor = isDisabled ? SYSTEM_COLORS.text2 : palette.text;
  const iconColor =
    isDisabled
      ? SYSTEM_COLORS.text3
      : variant === "primary"
        ? SYSTEM_COLORS.cyan
        : variant === "danger"
          ? SYSTEM_COLORS.crimson
          : variant === "ghost"
            ? SYSTEM_COLORS.cyan
            : SYSTEM_COLORS.text1;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onLayout={handleLayout}
      onPressIn={() => {
        if (!isDisabled) {
          triggerPressEffect();
        }
      }}
      onPress={() => {
        if (isDisabled) return;
        if (feedbackCue !== "none") triggerFeedback(feedbackCue);
        onPress();
      }}
      style={[
        styles.button,
        {
          backgroundColor: isDisabled ? SYSTEM_COLORS.abyss : palette.bg,
          borderColor,
          alignSelf: fullWidth ? "stretch" : "flex-start",
          opacity: isDisabled ? 0.78 : 1,
        },
        style,
      ]}
    >
      {/* Border flash overlay */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: palette.flash },
          flashStyle,
        ]}
      />

      {/* Horizontal scanline */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.scanline,
          { backgroundColor: palette.flash },
          scanStyle,
        ]}
      />

      {/* Corner snap brackets */}
      {variant !== "ghost" ? (
        <>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.cornerTL,
              { borderColor },
              leftBracketStyle,
            ]}
          />
          <Animated.View
            pointerEvents="none"
            style={[
              styles.cornerBR,
              { borderColor },
              rightBracketStyle,
            ]}
          />
        </>
      ) : null}

      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator size="small" color={iconColor} />
        ) : icon ? (
          <MaterialCommunityIcons name={icon} size={18} color={iconColor} />
        ) : null}
        <SystemText
          variant="body"
          role="display"
          weight="bold"
          color={textColor}
          style={styles.label}
          numberOfLines={1}
        >
          {label}
        </SystemText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SYSTEM_SPACING.md,
    paddingVertical: 10,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
    position: "relative",
  },
  content: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SYSTEM_SPACING.sm,
  },
  label: {
    letterSpacing: 0.5,
  },
  scanline: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 24,
  },
  cornerTL: {
    position: "absolute",
    top: 2,
    left: 2,
    width: 7,
    height: 7,
    borderTopWidth: 2,
    borderLeftWidth: 2,
  },
  cornerBR: {
    position: "absolute",
    bottom: 2,
    right: 2,
    width: 7,
    height: 7,
    borderBottomWidth: 2,
    borderRightWidth: 2,
  },
});
