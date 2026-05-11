import React from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { useHunter } from "@/app/context/hunter-context";
import { RunesGalleryPanel } from "@/components/hunter/hunter-system-ui";
import AriseOverlay from "@/components/hunter/arise-overlay";
import { AppScreen } from "@/components/app-screen";
import { premiumColors, spacing } from "@/constants/premium-ui";

export default function RunesScreen() {
  const { isReady, ariseOverlay, setAriseOverlay } = useHunter();

  if (!isReady) {
    return (
      <AppScreen scroll={false} tabBarPadding contentClassName="items-center justify-center">
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color={premiumColors.indigo} />
        </View>
      </AppScreen>
    );
  }

  return (
    <AppScreen tabBarPadding>
      <View style={styles.page}>
        <RunesGalleryPanel />
      </View>
      <AriseOverlay
        visible={ariseOverlay.visible}
        shadow={ariseOverlay.shadow}
        onDismiss={() => setAriseOverlay({ visible: false, shadow: null })}
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: spacing.lg,
  },
  loadingState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
