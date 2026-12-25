import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React from "react";
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { SYSTEM_COLORS, SYSTEM_SPACING, type SystemTone } from "@/constants/system-tokens";
import { SystemButton, type IconName } from "./SystemButton";
import { SystemText } from "./SystemText";
import { SystemWindow } from "./SystemWindow";

export type StateViewMode = "empty" | "loading" | "error" | "offline";

export type StateViewProps = {
  mode: StateViewMode;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

const MODE_META: Record<
  StateViewMode,
  { tone: SystemTone; icon: IconName; badge: string; accent: string }
> = {
  empty: {
    tone: "azure",
    icon: "inbox-outline",
    badge: "EMPTY",
    accent: SYSTEM_COLORS.text2,
  },
  loading: {
    tone: "cyan",
    icon: "progress-clock",
    badge: "LOADING",
    accent: SYSTEM_COLORS.cyan,
  },
  error: {
    tone: "crimson",
    icon: "alert-octagon-outline",
    badge: "ERROR",
    accent: SYSTEM_COLORS.crimson,
  },
  offline: {
    tone: "azure",
    icon: "wifi-off",
    badge: "OFFLINE",
    accent: SYSTEM_COLORS.text2,
  },
};

export function StateView({
  mode,
  title,
  message,
  actionLabel,
  onAction,
  style,
  testID,
}: StateViewProps) {
  const meta = MODE_META[mode];

  return (
    <SystemWindow
      testID={testID}
      tone={meta.tone}
      showSystemTag={mode === "error"}
      style={style}
    >
      <View style={styles.content}>
        <View style={styles.iconRow}>
          {mode === "loading" ? (
            <ActivityIndicator size="small" color={meta.accent} />
          ) : (
            <MaterialCommunityIcons name={meta.icon} size={24} color={meta.accent} />
          )}
          <SystemText
            variant="caption"
            role="display"
            weight="bold"
            color={meta.accent}
            style={styles.badge}
          >
            {meta.badge}
          </SystemText>
        </View>
        <SystemText variant="heading" weight="bold">
          {title}
        </SystemText>
        <SystemText variant="body" color={SYSTEM_COLORS.text2}>
          {message}
        </SystemText>
        {actionLabel && onAction ? (
          <View style={styles.actionWrap}>
            <SystemButton
              label={actionLabel}
              onPress={onAction}
              variant={mode === "error" ? "danger" : "primary"}
            />
          </View>
        ) : null}
      </View>
    </SystemWindow>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: SYSTEM_SPACING.sm,
  },
  iconRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
  badge: {
    letterSpacing: 1,
  },
  actionWrap: {
    marginTop: SYSTEM_SPACING.xs,
  },
});
