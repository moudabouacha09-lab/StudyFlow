import { StyleSheet, View, type ViewProps } from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";

import { cn } from "@/lib/utils";
import { NetworkIndicator } from "@/components/network-indicator";
import { premiumColors } from "@/constants/premium-ui";

export interface ScreenContainerProps extends ViewProps {
  /**
   * SafeArea edges to apply. Defaults to ["top", "left", "right"].
   * Bottom is typically handled by Tab Bar.
   */
  edges?: Edge[];
  /**
   * Tailwind className for the content area.
   */
  className?: string;
  /**
   * Additional className for the outer container (background layer).
   */
  containerClassName?: string;
  /**
   * Additional className for the SafeAreaView (content layer).
   */
  safeAreaClassName?: string;
  /**
   * Show connectivity pill (StudyFlow offline-first builds).
   */
  showNetworkIndicator?: boolean;
}

/**
 * A container component that properly handles SafeArea and background colors.
 *
 * The outer View extends to full screen (including status bar area) with the background color,
 * while the inner SafeAreaView ensures content is within safe bounds.
 *
 * Usage:
 * ```tsx
 * <ScreenContainer className="p-4">
 *   <Text className="text-2xl font-bold text-foreground">
 *     Welcome
 *   </Text>
 * </ScreenContainer>
 * ```
 */
export function ScreenContainer({
  children,
  edges = ["top", "left", "right"],
  className,
  containerClassName,
  safeAreaClassName,
  style,
  showNetworkIndicator = true,
  ...props
}: ScreenContainerProps) {
  return (
    <View
      className={cn("flex-1", containerClassName)}
      style={styles.container}
      {...props}
    >
      <SafeAreaView
        edges={edges}
        className={cn("relative flex-1", safeAreaClassName)}
        style={[styles.safeArea, style]}
      >
        {showNetworkIndicator ? (
          <View style={styles.networkIndicator} pointerEvents="box-none">
            <NetworkIndicator />
          </View>
        ) : null}
        <View className={cn("flex-1", className)}>{children}</View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: premiumColors.background,
  },
  safeArea: {
    flex: 1,
    backgroundColor: premiumColors.background,
  },
  networkIndicator: {
    position: "absolute",
    right: 16,
    top: 12,
    zIndex: 10,
  },
});
