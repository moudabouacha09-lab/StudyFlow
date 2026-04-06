import React from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { SafeAreaView } from "react-native-safe-area-context";

import { premiumColors, spacing } from "@/constants/premium-ui";

export default function ResourceViewerScreen() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const params = useLocalSearchParams<{ uri?: string | string[]; title?: string | string[] }>();
  const uri = Array.isArray(params.uri) ? params.uri[0] : params.uri;
  const title = Array.isArray(params.title) ? params.title[0] : params.title;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <View style={styles.page}>
        <View style={styles.overlayHeader}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <MaterialCommunityIcons name="arrow-left" size={22} color="#FFFFFF" />
            <Text style={styles.backLabel}>Back</Text>
          </Pressable>
          {title ? <Text numberOfLines={1} style={styles.title}>{title}</Text> : null}
        </View>

        <ScrollView
          style={styles.viewer}
          contentContainerStyle={styles.viewerContent}
          maximumZoomScale={4}
          minimumZoomScale={1}
          centerContent
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
        >
          {uri ? (
            <Image source={{ uri }} style={{ width, height }} resizeMode="contain" />
          ) : (
            <View style={[styles.emptyState, { width, height }]}>
              <MaterialCommunityIcons name="image-off-outline" size={40} color="#FFFFFF" />
              <Text style={styles.emptyText}>This image could not be loaded.</Text>
            </View>
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#000000",
  },
  page: {
    flex: 1,
    backgroundColor: "#000000",
  },
  overlayHeader: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    alignSelf: "flex-start",
  },
  backLabel: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },
  title: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  viewer: {
    flex: 1,
    backgroundColor: "#000000",
  },
  viewerContent: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  emptyText: {
    color: premiumColors.surface,
    fontSize: 14,
    fontWeight: "600",
  },
});
