import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Tabs } from "expo-router";
import { Platform, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HapticTab } from "@/components/haptic-tab";
import { premiumColors } from "@/constants/premium-ui";

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const bottomPadding = Platform.OS === "web" ? 10 : Math.max(insets.bottom, 8);
  const tabBarHeight = 70 + bottomPadding;
  const runtimeTabOptions = { unmountOnBlur: true } as Record<string, unknown>;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        lazy: true,
        ...runtimeTabOptions,
        tabBarButton: HapticTab,
        tabBarActiveTintColor: premiumColors.tabActive,
        tabBarInactiveTintColor: premiumColors.tabInactive,
        tabBarHideOnKeyboard: true,
        tabBarLabelStyle: styles.label,
        tabBarStyle: {
          ...styles.tabBar,
          paddingTop: 8,
          paddingBottom: bottomPadding,
          height: tabBarHeight,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ color }) => <MaterialCommunityIcons size={24} name="home-variant" color={color} />,
        }}
      />
      <Tabs.Screen
        name="study-log"
        options={{
          title: "Log",
          tabBarIcon: ({ color }) => <MaterialCommunityIcons size={24} name="notebook-edit" color={color} />,
        }}
      />
      <Tabs.Screen
        name="planning"
        options={{
          title: "Planning",
          tabBarIcon: ({ color }) => <MaterialCommunityIcons size={24} name="calendar-check-outline" color={color} />,
        }}
      />
      <Tabs.Screen
        name="study-space"
        options={{
          title: "Space",
          tabBarIcon: ({ color }) => <MaterialCommunityIcons size={24} name="folder-multiple-image" color={color} />,
        }}
      />
      <Tabs.Screen
        name="analytics"
        options={{
          title: "Analytics",
          tabBarIcon: ({ color }) => <MaterialCommunityIcons size={24} name="chart-donut" color={color} />,
        }}
      />
      <Tabs.Screen
        name="runes"
        options={{
          title: "Runes",
          tabBarIcon: ({ color }) => <MaterialCommunityIcons size={24} name="shield-star-outline" color={color} />,
        }}
      />
      <Tabs.Screen
        name="coach"
        options={{
          title: "Coach",
          tabBarIcon: ({ color }) => <MaterialCommunityIcons size={24} name="target-account" color={color} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: "Settings",
          tabBarIcon: ({ color }) => <MaterialCommunityIcons size={24} name="cog-outline" color={color} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: premiumColors.tabBackground,
    borderTopWidth: 1,
    borderTopColor: premiumColors.border,
  },
  label: {
    fontSize: 11,
    fontWeight: "700",
    marginTop: 2,
  },
});
