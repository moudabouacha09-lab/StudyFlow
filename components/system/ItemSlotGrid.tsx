import React from "react";
import { StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";

import { chunkGridItems, computeItemGridLayout } from "@/lib/item-slot-layout";

export type ItemSlotGridProps = {
  children: React.ReactNode;
  /** Total horizontal padding around the grid container (left + right). */
  horizontalPadding?: number;
  style?: StyleProp<ViewStyle>;
};

export function ItemSlotGrid({
  children,
  horizontalPadding,
  style,
}: ItemSlotGridProps) {
  const { width } = useWindowDimensions();
  const layout = computeItemGridLayout(width, horizontalPadding);
  const items = React.Children.toArray(children);
  const rows = chunkGridItems(items, layout.columns);

  return (
    <View style={[styles.grid, { gap: layout.gap }, style]}>
      {rows.map((row, rowIdx) => (
        <View key={rowIdx} style={[styles.row, { gap: layout.gap }]}>
          {row.map((child, colIdx) => (
            <View key={colIdx} style={styles.cell}>
              {child}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    width: "100%",
  },
  row: {
    flexDirection: "row",
    alignItems: "stretch",
    width: "100%",
  },
  cell: {
    flex: 1,
    minWidth: 0,
  },
});
