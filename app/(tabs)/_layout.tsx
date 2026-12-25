import { Tabs } from "expo-router";
import React from "react";

import { SystemTabBar } from "@/components/system";
import { SYSTEM_COLORS } from "@/constants/system-tokens";

export default function TabLayout() {
  return (
    <Tabs
      tabBar={(props) => <SystemTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        lazy: true,
        sceneStyle: { backgroundColor: SYSTEM_COLORS.void },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "STATUS" }} />
      <Tabs.Screen name="quests" options={{ title: "QUESTS" }} />
      <Tabs.Screen name="space" options={{ title: "SPACE" }} />
      <Tabs.Screen name="architect" options={{ title: "ARCHITECT" }} />
      <Tabs.Screen name="arsenal" options={{ title: "ARSENAL" }} />

      {/* Legacy v1 tab files retained on disk until Prompts 4–6 migrate/retire them. */}
      <Tabs.Screen name="study-log" options={{ href: null }} />
      <Tabs.Screen name="planning" options={{ href: null }} />
      <Tabs.Screen name="study-space" options={{ href: null }} />
      <Tabs.Screen name="analytics" options={{ href: null }} />
      <Tabs.Screen name="runes" options={{ href: null }} />
      <Tabs.Screen name="coach" options={{ href: null }} />
      <Tabs.Screen name="settings" options={{ href: null }} />
    </Tabs>
  );
}
