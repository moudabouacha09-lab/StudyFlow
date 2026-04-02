import React from "react";
import { Stack } from "expo-router";
import { SetupProvider } from "@/app/context/setup-context";

export default function SetupLayout() {
  return (
    <SetupProvider>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="step1-subjects" />
        <Stack.Screen name="step2-curriculum" />
        <Stack.Screen name="step3-analysis" />
        <Stack.Screen name="step4-complete" />
      </Stack>
    </SetupProvider>
  );
}
