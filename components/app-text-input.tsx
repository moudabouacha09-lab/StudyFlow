import React, { forwardRef } from "react";
import { Platform, StyleSheet, TextInput, type TextInputProps } from "react-native";

import { useColors } from "@/hooks/use-colors";
import { Fonts } from "@/constants/theme";
import { premiumColors } from "@/constants/premium-ui";
import { cn } from "@/lib/utils";

export interface AppTextInputProps extends TextInputProps {
  className?: string;
}

export const AppTextInput = forwardRef<TextInput, AppTextInputProps>(function AppTextInput(
  { className, multiline, placeholderTextColor, style, ...props },
  ref,
) {
  const colors = useColors();

  return (
    <TextInput
      ref={ref}
      multiline={multiline}
      placeholderTextColor={placeholderTextColor ?? colors.muted}
      style={[
        styles.base,
        multiline ? styles.multiline : styles.singleLine,
        {
          borderColor: colors.border,
          backgroundColor: premiumColors.input,
          color: colors.foreground,
        },
        style,
      ]}
      className={cn("text-foreground", className)}
      {...props}
    />
  );
});

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    borderRadius: 16,
    fontFamily: Fonts.sans,
    fontSize: Platform.OS === "web" ? 15 : 17,
    lineHeight: Platform.OS === "web" ? 22 : 24,
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === "web" ? 14 : 16,
  },
  singleLine: {
    minHeight: 56,
    textAlignVertical: "center",
  },
  multiline: {
    minHeight: 140,
    textAlignVertical: "top",
    backgroundColor: premiumColors.surface,
  },
});
