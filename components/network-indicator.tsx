import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { StyleSheet, Text, View } from "react-native";
import { useOffline } from "@/hooks/use-offline";
import { useColors } from "@/hooks/use-colors";
import { premiumColors, typography } from "@/constants/premium-ui";

/**
 * Small online/offline pill for the top of screens (green = online, red = offline).
 */
export function NetworkIndicator() {
  const colors = useColors();
  const { isOnline } = useOffline();

  return (
    <View
      style={{
        ...styles.container,
        backgroundColor: colors.surface,
        borderColor: colors.border,
      }}
    >
      <MaterialIcons
        name={isOnline ? "wifi" : "wifi-off"}
        size={15}
        color={isOnline ? colors.success : colors.error}
      />
      <Text style={[typography.caption, styles.label, { color: isOnline ? colors.success : colors.error }]}>
        {isOnline ? "Online" : "Offline"}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-end",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    shadowColor: premiumColors.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 1,
  },
  label: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
});
