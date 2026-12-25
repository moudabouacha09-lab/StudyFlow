/**
 * Pure TypeScript responsive grid math for ItemSlot cards.
 * Kept free of React Native imports so small Android widths can be unit-tested.
 */

export type ItemGridLayout = {
  columns: 1 | 2 | 3;
  gap: number;
  horizontalPadding: number;
  cardPaddingHorizontal: number;
  cardWidth: number;
  innerContentWidth: number;
  compact: boolean;
};

export function computeItemGridLayout(
  windowWidth: number,
  overrideHorizontalPadding?: number,
): ItemGridLayout {
  const safeWidth = Math.max(0, Number.isFinite(windowWidth) ? windowWidth : 360);
  const compact = safeWidth < 380;
  const horizontalPadding = overrideHorizontalPadding ?? (compact ? 24 : 32);
  const columns: 1 | 2 | 3 = safeWidth < 300 ? 1 : safeWidth >= 720 ? 3 : 2;
  const gap =
    columns === 1 ? 10 : safeWidth < 360 ? 8 : columns === 3 ? 12 : 10;
  const cardPaddingHorizontal = safeWidth < 360 ? 8 : 10;
  const usableWidth = Math.max(0, safeWidth - horizontalPadding);
  const cardWidth =
    columns === 1
      ? usableWidth
      : Math.floor((usableWidth - gap * (columns - 1)) / columns);
  const innerContentWidth = Math.max(0, cardWidth - 2 - cardPaddingHorizontal * 2);

  return {
    columns,
    gap,
    horizontalPadding,
    cardPaddingHorizontal,
    cardWidth,
    innerContentWidth,
    compact,
  };
}

export function chunkGridItems<T>(
  items: readonly T[],
  columns: number,
): (T | null)[][] {
  const safeCols = Math.max(1, Math.floor(columns));
  const rows: (T | null)[][] = [];
  for (let i = 0; i < items.length; i += safeCols) {
    const row: (T | null)[] = items.slice(i, i + safeCols);
    while (row.length < safeCols) {
      row.push(null);
    }
    rows.push(row);
  }
  return rows;
}
