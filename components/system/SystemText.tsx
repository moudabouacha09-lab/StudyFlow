import React, { useMemo } from "react";
import { Text, type StyleProp, type TextProps, type TextStyle } from "react-native";

import {
  containsArabic,
  MAX_FONT_SCALE,
  SYSTEM_COLORS,
  SYSTEM_FONTS,
  SYSTEM_TYPE_SCALE,
} from "@/constants/system-tokens";

export type SystemTextVariant = "hero" | "title" | "heading" | "body" | "caption";
export type SystemTextRole = "display" | "body";
export type SystemTextWeight = "regular" | "medium" | "semibold" | "bold";

export type SystemTextProps = Omit<TextProps, "role"> & {
  variant?: SystemTextVariant;
  role?: SystemTextRole;
  weight?: SystemTextWeight;
  color?: string;
  tabular?: boolean;
  style?: StyleProp<TextStyle>;
};

function flattenText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(flattenText).join("");
  }
  return "";
}

function resolveFontFamily(
  role: SystemTextRole,
  weight: SystemTextWeight,
  arabic: boolean,
): string {
  if (arabic) {
    if (weight === "bold") return SYSTEM_FONTS.arabicBold;
    if (weight === "semibold" || weight === "medium") return SYSTEM_FONTS.arabicSemiBold;
    return SYSTEM_FONTS.arabicRegular;
  }
  if (role === "display") {
    switch (weight) {
      case "bold":
        return SYSTEM_FONTS.displayBold;
      case "semibold":
        return SYSTEM_FONTS.displaySemiBold;
      case "medium":
        return SYSTEM_FONTS.displayMedium;
      case "regular":
        return SYSTEM_FONTS.displayRegular;
    }
  }
  switch (weight) {
    case "bold":
      return SYSTEM_FONTS.bodyBold;
    case "semibold":
      return SYSTEM_FONTS.bodySemiBold;
    case "medium":
      return SYSTEM_FONTS.bodyMedium;
    case "regular":
      return SYSTEM_FONTS.bodyRegular;
  }
}

const DEFAULT_ROLE_BY_VARIANT: Record<SystemTextVariant, SystemTextRole> = {
  hero: "display",
  title: "display",
  heading: "display",
  body: "body",
  caption: "body",
};

const DEFAULT_WEIGHT_BY_VARIANT: Record<SystemTextVariant, SystemTextWeight> = {
  hero: "bold",
  title: "bold",
  heading: "semibold",
  body: "regular",
  caption: "medium",
};

const LINE_HEIGHT_BY_VARIANT: Record<SystemTextVariant, number> = {
  hero: 44,
  title: 30,
  heading: 24,
  body: 21,
  caption: 18,
};

export function SystemText({
  variant = "body",
  role,
  weight,
  color = SYSTEM_COLORS.text1,
  tabular = false,
  maxFontSizeMultiplier = MAX_FONT_SCALE,
  style,
  children,
  ...rest
}: SystemTextProps) {
  const isArabic = useMemo(() => containsArabic(flattenText(children)), [children]);
  const resolvedRole = role ?? DEFAULT_ROLE_BY_VARIANT[variant];
  const resolvedWeight = weight ?? DEFAULT_WEIGHT_BY_VARIANT[variant];
  const fontFamily = resolveFontFamily(resolvedRole, resolvedWeight, isArabic);

  return (
    <Text
      {...rest}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[
        {
          color,
          fontFamily,
          fontSize: SYSTEM_TYPE_SCALE[variant],
          lineHeight: LINE_HEIGHT_BY_VARIANT[variant],
          fontVariant: tabular ? ["tabular-nums"] : undefined,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
