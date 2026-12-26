import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Animated, {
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
  SYSTEM_TIMINGS,
} from "@/constants/system-tokens";
import type { IconName } from "./SystemButton";
import { SystemText } from "./SystemText";

const VISIBLE_TABS: Record<string, { label: string; icon: IconName }> = {
  index: { label: "STATUS", icon: "shield-account-outline" },
  quests: { label: "QUESTS", icon: "sword-cross" },
  space: { label: "SPACE", icon: "folder-outline" },
  architect: { label: "ARCHITECT", icon: "creation" },
  arsenal: { label: "ARSENAL", icon: "treasure-chest-outline" },
};

export function SystemTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { effectiveReduceMotion, triggerFeedback } = useSystemSettings();
  const [barWidth, setBarWidth] = useState(0);
  const wipeProgress = useSharedValue(1);
  const activeRouteName = state.routes[state.index]?.name ?? "index";

  useEffect(() => {
    if (effectiveReduceMotion) {
      wipeProgress.value = 1;
      return;
    }
    wipeProgress.value = 0;
    wipeProgress.value = withTiming(1, {
      duration: SYSTEM_TIMINGS.tabScanWipeMs,
      easing: Easing.out(Easing.cubic),
    });
  }, [activeRouteName, effectiveReduceMotion, wipeProgress]);

  const wipeStyle = useAnimatedStyle(() => {
    if (wipeProgress.value >= 1 || barWidth <= 0) {
      return { opacity: 0, transform: [{ translateX: -barWidth }] };
    }
    return {
      opacity: 0.9,
      transform: [{ translateX: wipeProgress.value * barWidth - 64 }],
    };
  });

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (Math.abs(nextWidth - barWidth) > 0.5) {
      setBarWidth(nextWidth);
    }
  };

  const visibleRoutes = state.routes.filter((route) => route.name in VISIBLE_TABS);

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.bar,
        { paddingBottom: Math.max(insets.bottom, 8) },
      ]}
    >
      {/* Top 1px hairline */}
      <View pointerEvents="none" style={styles.hairline} />

      {/* Horizontal scan wipe on tab change */}
      <Animated.View pointerEvents="none" style={[styles.scanWipe, wipeStyle]} />

      <View style={styles.row}>
        {visibleRoutes.map((route) => {
          const meta = VISIBLE_TABS[route.name];
          const routeIndex = state.routes.findIndex((r) => r.key === route.key);
          const isFocused = state.index === routeIndex;

          const onPress = () => {
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              triggerFeedback("tab_change");
              navigation.navigate(route.name, route.params);
            }
          };

          const color = isFocused ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2;

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={meta.label}
              onPress={onPress}
              style={styles.tabItem}
            >
              {isFocused ? <View style={styles.activeMarker} /> : null}
              <MaterialCommunityIcons name={meta.icon} size={22} color={color} />
              <SystemText
                variant="caption"
                role="display"
                weight={isFocused ? "bold" : "medium"}
                color={color}
                numberOfLines={1}
                maxFontSizeMultiplier={1.15}
                style={styles.label}
              >
                {meta.label}
              </SystemText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: SYSTEM_COLORS.void,
    position: "relative",
    overflow: "hidden",
    paddingTop: 6,
  },
  hairline: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: "rgba(0,229,255,0.28)",
  },
  scanWipe: {
    position: "absolute",
    top: 0,
    width: 64,
    height: 2,
    backgroundColor: SYSTEM_COLORS.cyan,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
  },
  tabItem: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: 4,
    position: "relative",
  },
  activeMarker: {
    position: "absolute",
    top: -6,
    width: 28,
    height: 2,
    backgroundColor: SYSTEM_COLORS.cyan,
  },
  label: {
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: 0.4,
  },
});
