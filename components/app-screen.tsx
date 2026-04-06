import React from "react";
import {
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets, type Edge } from "react-native-safe-area-context";

import { ScreenContainer } from "@/components/screen-container";
import { premiumColors } from "@/constants/premium-ui";
import { cn } from "@/lib/utils";

export interface AppScreenProps {
  children: React.ReactNode;
  edges?: Edge[];
  scroll?: boolean;
  showNetworkIndicator?: boolean;
  containerClassName?: string;
  contentClassName?: string;
  contentStyle?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  horizontalPadding?: number;
  topPadding?: number;
  tabBarPadding?: boolean;
  keyboardShouldPersistTaps?: ScrollViewProps["keyboardShouldPersistTaps"];
  scrollProps?: Omit<ScrollViewProps, "contentContainerStyle" | "children">;
}

export function AppScreen({
  children,
  edges = ["top", "left", "right"],
  scroll = true,
  showNetworkIndicator = true,
  containerClassName,
  contentClassName,
  contentStyle,
  contentContainerStyle,
  horizontalPadding = 24,
  topPadding = 24,
  tabBarPadding = false,
  keyboardShouldPersistTaps = "handled",
  scrollProps,
}: AppScreenProps) {
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const resolvedHorizontalPadding = width < 380 ? 18 : horizontalPadding;
  const baseBottomPadding = tabBarPadding
    ? Math.max(120, insets.bottom + 96)
    : Math.max(32, insets.bottom + 24);
  const extraScrollSpace = scroll ? Math.max(96, Math.round(height * 0.25)) : 0;
  const bottomPadding = baseBottomPadding + extraScrollSpace;

  const baseContentContainerStyle: StyleProp<ViewStyle> = {
    flexGrow: 1,
    paddingTop: topPadding,
    paddingBottom: bottomPadding,
    paddingHorizontal: resolvedHorizontalPadding,
    backgroundColor: premiumColors.background,
  };

  return (
    <ScreenContainer
      edges={edges}
      className="flex-1"
      containerClassName={containerClassName}
      showNetworkIndicator={showNetworkIndicator}
    >
      {scroll ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps={keyboardShouldPersistTaps}
          contentContainerStyle={[baseContentContainerStyle, contentContainerStyle]}
          {...scrollProps}
        >
          <View
            className={cn("flex-1 w-full", contentClassName)}
            style={[styles.content, contentStyle]}
          >
            {children}
          </View>
        </ScrollView>
      ) : (
        <View
          className={cn("flex-1 w-full", contentClassName)}
          style={[
            {
              paddingTop: topPadding,
              paddingBottom: bottomPadding,
              paddingHorizontal: resolvedHorizontalPadding,
              backgroundColor: premiumColors.background,
            },
            styles.content,
            contentStyle,
          ]}
        >
          {children}
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    width: "100%",
    backgroundColor: premiumColors.background,
  },
});
