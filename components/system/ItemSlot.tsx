import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React from "react";
import {
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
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

type BadgeStyleMeta = {
  icon: "check-circle" | "cart-outline" | "check" | "lock" | "plus";
  borderColor: string;
  backgroundColor: string;
  textColor: string;
};

function resolveBadgeMeta(
  badgeText: string,
  state: ItemSlotState,
  isShadow: boolean,
): BadgeStyleMeta {
  const upper = badgeText.toUpperCase();
  if (upper === "EQUIPPED" || state === "equipped") {
    return {
      icon: "check-circle",
      borderColor: isShadow ? SYSTEM_COLORS.violet : SYSTEM_COLORS.cyan,
      backgroundColor: isShadow ? SYSTEM_COLORS.violetDim : SYSTEM_COLORS.cyanDim,
      textColor: isShadow ? SYSTEM_COLORS.text1 : SYSTEM_COLORS.cyan,
    };
  }
  if (upper === "BUY") {
    return {
      icon: "cart-outline",
      borderColor: SYSTEM_COLORS.cyan,
      backgroundColor: SYSTEM_COLORS.cyanDim,
      textColor: SYSTEM_COLORS.cyan,
    };
  }
  if (upper === "OWNED" || state === "owned") {
    return {
      icon: "check",
      borderColor: SYSTEM_COLORS.azure,
      backgroundColor: SYSTEM_COLORS.azureDim,
      textColor: SYSTEM_COLORS.text1,
    };
  }
  if (upper === "EMPTY" || state === "empty") {
    return {
      icon: "plus",
      borderColor: SYSTEM_COLORS.divider,
      backgroundColor: SYSTEM_COLORS.void,
      textColor: SYSTEM_COLORS.text2,
    };
  }
  return {
    icon: "lock",
    borderColor: "rgba(82,100,130,0.55)",
    backgroundColor: SYSTEM_COLORS.void,
    textColor: SYSTEM_COLORS.text2,
  };
}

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
  const { width } = useWindowDimensions();
  const compact = width < 360;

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

  const badgeText =
    badgeTextOverride ??
    (state === "equipped"
      ? "EQUIPPED"
      : state === "locked"
        ? "LOCKED"
        : state === "owned"
          ? "OWNED"
          : "EMPTY");

  const badgeMeta = resolveBadgeMeta(badgeText, state, isShadow);

  const content = (
    <View
      style={[
        styles.slot,
        {
          borderColor,
          backgroundColor,
          borderStyle: state === "empty" ? "dashed" : "solid",
          paddingHorizontal: compact ? 8 : 10,
        },
      ]}
    >
      <View style={styles.topRow}>
        <SystemText
          variant="caption"
          role="display"
          weight="semibold"
          color={SYSTEM_COLORS.text2}
          numberOfLines={1}
          ellipsizeMode="tail"
          maxFontSizeMultiplier={1.15}
          style={styles.slotLabel}
        >
          {slotLabel ?? "SLOT"}
        </SystemText>
        <View
          style={[
            styles.badge,
            {
              borderColor: badgeMeta.borderColor,
              backgroundColor: badgeMeta.backgroundColor,
            },
          ]}
        >
          <MaterialCommunityIcons
            name={badgeMeta.icon}
            size={10}
            color={badgeMeta.textColor}
          />
          <SystemText
            variant="caption"
            role="display"
            weight="bold"
            color={badgeMeta.textColor}
            numberOfLines={1}
            maxFontSizeMultiplier={1.15}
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
            size={56}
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
        ellipsizeMode="tail"
        android_hyphenationFrequency="none"
        textBreakStrategy="simple"
        style={styles.name}
      >
        {state === "empty" ? "None equipped" : (name ?? "Unknown")}
      </SystemText>

      {subtitle ? (
        <SystemText
          variant="caption"
          color={SYSTEM_COLORS.text2}
          numberOfLines={2}
          ellipsizeMode="tail"
          style={styles.subtitle}
        >
          {subtitle}
        </SystemText>
      ) : null}

      {state === "locked" && (typeof price === "number" || requirementText) ? (
        <View style={styles.priceBlock}>
          {requirementText ? (
            <SystemText
              variant="caption"
              color={SYSTEM_COLORS.text2}
              numberOfLines={2}
              ellipsizeMode="tail"
              style={styles.requirementText}
            >
              {requirementText}
            </SystemText>
          ) : null}
          {typeof price === "number" ? (
            <View style={styles.priceRow}>
              <Sprite spriteKey="coin" size={14} accessibilityLabel="Gold" />
              <SystemText
                variant="caption"
                role="display"
                weight="bold"
                color={SYSTEM_COLORS.gold}
                tabular
                numberOfLines={1}
                ellipsizeMode="tail"
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                maxFontSizeMultiplier={1.15}
                style={styles.priceText}
              >
                {`${price.toLocaleString()} gold`}
              </SystemText>
            </View>
          ) : null}
          {typeof shortfall === "number" && shortfall > 0 ? (
            <SystemText
              variant="caption"
              color={SYSTEM_COLORS.crimson}
              tabular
              numberOfLines={1}
              ellipsizeMode="tail"
              style={styles.shortfallText}
            >
              {`Need ${shortfall.toLocaleString()} more`}
            </SystemText>
          ) : null}
        </View>
      ) : null}
    </View>
  );

  if (!onPress) {
    return (
      <View testID={testID} style={[styles.wrapper, style]}>
        {content}
      </View>
    );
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
      style={[styles.pressable, style]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    width: "100%",
    minWidth: 0,
  },
  pressable: {
    flex: 1,
    width: "100%",
    minWidth: 0,
    minHeight: MIN_TOUCH_TARGET,
  },
  slot: {
    flex: 1,
    width: "100%",
    minHeight: 184,
    borderWidth: 1,
    paddingVertical: 10,
    gap: 6,
    overflow: "hidden",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
    width: "100%",
  },
  slotLabel: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 0.35,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderWidth: 1,
    flexShrink: 0,
    maxWidth: "64%",
  },
  badgeText: {
    fontSize: 9.5,
    lineHeight: 12,
    letterSpacing: 0.3,
  },
  spriteStage: {
    height: 62,
    alignItems: "center",
    justifyContent: "center",
  },
  name: {
    fontSize: 14,
    lineHeight: 18,
    textAlign: "left",
    flexShrink: 1,
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 16,
    flexShrink: 1,
  },
  priceBlock: {
    marginTop: "auto",
    paddingTop: 4,
    gap: 2,
  },
  requirementText: {
    fontSize: 11,
    lineHeight: 14,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexWrap: "nowrap",
  },
  priceText: {
    fontSize: 12,
    lineHeight: 16,
    flexShrink: 1,
  },
  shortfallText: {
    fontSize: 11,
    lineHeight: 14,
  },
});
