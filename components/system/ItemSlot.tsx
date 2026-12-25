import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import type { SpriteKey } from "@/lib/catalog";
import { Sprite } from "./Sprite";
import { SystemText } from "./SystemText";

export type ItemSlotState = "owned" | "equipped" | "locked" | "empty";

export type ItemSlotProps = {
  state: ItemSlotState;
  slotLabel?: string;
  name?: string;
  spriteKey?: SpriteKey;
  subtitle?: string;
  price?: number;
  shortfall?: number;
  requirementText?: string;
  badgeTextOverride?: string;
  isShadow?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function ItemSlot({
  state,
  slotLabel,
  name,
  spriteKey,
  subtitle,
  price,
  shortfall,
  requirementText,
  badgeTextOverride,
  isShadow = false,
  onPress,
  style,
  testID,
}: ItemSlotProps) {
  const { triggerFeedback } = useSystemSettings();

  const borderColor =
    state === "equipped"
      ? isShadow
        ? SYSTEM_COLORS.violet
        : SYSTEM_COLORS.cyan
      : state === "owned"
        ? SYSTEM_COLORS.azure
        : state === "locked"
          ? "rgba(82,100,130,0.55)"
          : "rgba(37,99,235,0.28)";

  const backgroundColor =
    state === "equipped"
      ? isShadow
        ? SYSTEM_COLORS.violetDim
        : SYSTEM_COLORS.cyanDim
      : SYSTEM_COLORS.abyss;

  const badgeIcon =
    state === "equipped"
      ? "check-circle"
      : state === "locked"
        ? "lock"
        : state === "owned"
          ? "circle-outline"
          : "plus";

  const badgeText =
    badgeTextOverride ??
    (state === "equipped"
      ? "EQUIPPED"
      : state === "locked"
        ? "LOCKED"
        : state === "owned"
          ? "OWNED"
          : "EMPTY");

  const badgeColor =
    state === "equipped"
      ? SYSTEM_COLORS.cyan
      : state === "locked"
        ? SYSTEM_COLORS.text2
        : SYSTEM_COLORS.text2;

  const content = (
    <View
      style={[
        styles.slot,
        {
          borderColor,
          backgroundColor,
          borderStyle: state === "empty" ? "dashed" : "solid",
        },
        style,
      ]}
    >
      <View style={styles.topRow}>
        <SystemText variant="caption" role="display" weight="semibold" color={SYSTEM_COLORS.text2}>
          {slotLabel ?? "SLOT"}
        </SystemText>
        <View style={styles.badge}>
          <MaterialCommunityIcons
            name={badgeIcon}
            size={12}
            color={badgeColor}
          />
          <SystemText
            variant="caption"
            role="display"
            weight="bold"
            color={badgeColor}
            style={styles.badgeText}
          >
            {badgeText}
          </SystemText>
        </View>
      </View>

      <View style={styles.spriteStage}>
        {state === "empty" || !spriteKey ? (
          <MaterialCommunityIcons
            name="shield-off-outline"
            size={28}
            color={SYSTEM_COLORS.text3}
          />
        ) : (
          <Sprite
            spriteKey={spriteKey}
            size={64}
            silhouette={state === "locked"}
            accessibilityLabel={name ?? spriteKey}
          />
        )}
      </View>

      <SystemText
        variant="body"
        role="display"
        weight="bold"
        color={state === "empty" ? SYSTEM_COLORS.text2 : SYSTEM_COLORS.text1}
        numberOfLines={2}
        style={styles.name}
      >
        {state === "empty" ? "None equipped" : (name ?? "Unknown")}
      </SystemText>

      {subtitle ? (
        <SystemText variant="caption" color={SYSTEM_COLORS.text2} numberOfLines={2}>
          {subtitle}
        </SystemText>
      ) : null}

      {state === "locked" && (typeof price === "number" || requirementText) ? (
        <View style={styles.priceBlock}>
          {requirementText ? (
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              {requirementText}
            </SystemText>
          ) : null}
          {typeof price === "number" ? (
            <View style={styles.priceRow}>
              <Sprite spriteKey="coin" size={16} accessibilityLabel="Gold" />
              <SystemText variant="caption" role="display" weight="bold" color={SYSTEM_COLORS.gold} tabular>
                {`${price.toLocaleString()} gold`}
              </SystemText>
            </View>
          ) : null}
          {typeof shortfall === "number" && shortfall > 0 ? (
            <SystemText variant="caption" color={SYSTEM_COLORS.crimson} tabular>
              {`You need ${shortfall.toLocaleString()} more gold`}
            </SystemText>
          ) : null}
        </View>
      ) : null}
    </View>
  );

  if (!onPress) {
    return <View testID={testID}>{content}</View>;
  }

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${slotLabel ?? "Item"}: ${state === "empty" ? "empty" : (name ?? "")}, ${badgeText}`}
      onPress={() => {
        triggerFeedback("tap");
        onPress();
      }}
      style={styles.pressable}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: {
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
  },
  slot: {
    minHeight: 152,
    borderWidth: 1,
    padding: SYSTEM_SPACING.sm + 2,
    gap: 6,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  badgeText: {
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.4,
  },
  spriteStage: {
    height: 70,
    alignItems: "center",
    justifyContent: "center",
  },
  name: {
    textAlign: "left",
  },
  priceBlock: {
    marginTop: 2,
    gap: 2,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
});
