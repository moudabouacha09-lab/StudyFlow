import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { SYSTEM_COLORS, SYSTEM_SPACING, type SystemTone } from "@/constants/system-tokens";
import type { StatusBannerTone } from "@/lib/status-banner";
import { SystemButton, type IconName } from "./SystemButton";
import { SystemText } from "./SystemText";
import { SystemWindow } from "./SystemWindow";

export type BannerTone = StatusBannerTone | "offline";

export type BannerProps = {
  tone: BannerTone;
  badge: string;
  title: string;
  body: string;
  ctaLabel?: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

const BANNER_META: Record<
  BannerTone,
  { windowTone: SystemTone; icon: IconName; labelColor: string }
> = {
  penalty: {
    windowTone: "crimson",
    icon: "alert-octagon-outline",
    labelColor: SYSTEM_COLORS.crimson,
  },
  gate_running: {
    windowTone: "emerald",
    icon: "timer-sand",
    labelColor: SYSTEM_COLORS.emerald,
  },
  red_gate: {
    windowTone: "crimson",
    icon: "fire",
    labelColor: SYSTEM_COLORS.crimson,
  },
  blue_gate: {
    windowTone: "cyan",
    icon: "door-open",
    labelColor: SYSTEM_COLORS.cyan,
  },
  offline: {
    windowTone: "azure",
    icon: "wifi-off",
    labelColor: SYSTEM_COLORS.text2,
  },
};

export function Banner({
  tone,
  badge,
  title,
  body,
  ctaLabel,
  onPress,
  style,
  testID,
}: BannerProps) {
  const meta = BANNER_META[tone];
  const buttonVariant =
    tone === "penalty" || tone === "red_gate"
      ? "danger"
      : tone === "offline"
        ? "secondary"
        : "primary";

  return (
    <SystemWindow
      testID={testID}
      tone={meta.windowTone}
      showSystemTag
      systemTagLabel="[SYSTEM]"
      headerRight={
        <View style={styles.badge}>
          <MaterialCommunityIcons name={meta.icon} size={14} color={meta.labelColor} />
          <SystemText
            variant="caption"
            role="display"
            weight="bold"
            color={meta.labelColor}
            style={styles.badgeText}
          >
            {badge}
          </SystemText>
        </View>
      }
      style={style}
    >
      <View style={styles.body}>
        <SystemText variant="heading" weight="bold">
          {title}
        </SystemText>
        <SystemText variant="body" color={SYSTEM_COLORS.text2}>
          {body}
        </SystemText>
        {ctaLabel && onPress ? (
          <View style={styles.ctaWrap}>
            <SystemButton
              label={ctaLabel}
              onPress={onPress}
              variant={buttonVariant}
              icon={meta.icon}
              fullWidth
            />
          </View>
        ) : null}
      </View>
    </SystemWindow>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  badgeText: {
    letterSpacing: 0.7,
  },
  body: {
    gap: SYSTEM_SPACING.sm,
  },
  ctaWrap: {
    marginTop: SYSTEM_SPACING.xs,
  },
});
