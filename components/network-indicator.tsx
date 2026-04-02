import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { Text, View } from "react-native";
import { useOffline } from "@/hooks/use-offline";
import { useColors } from "@/hooks/use-colors";

/**
 * Small online/offline pill for the top of screens (green = online, red = offline).
 */
export function NetworkIndicator() {
  const colors = useColors();
  const { isOnline } = useOffline();

  return (
    <View className="flex-row items-center gap-2 self-end">
      <MaterialIcons
        name={isOnline ? "wifi" : "wifi-off"}
        size={16}
        color={isOnline ? colors.success : colors.error}
      />
      <Text
        className="text-xs font-semibold"
        style={{ color: isOnline ? colors.success : colors.error }}
      >
        {isOnline ? "Online" : "Offline"}
      </Text>
    </View>
  );
}
