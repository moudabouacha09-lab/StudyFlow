import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";

import { useSystemArchitect } from "@/app/context/system-architect-context";
import { StateView, SystemButton, SystemText } from "@/components/system";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import type { ArchitectAuditEntry } from "@/lib/architect-audit";

type ArchitectAuditSectionProps = {
  onNotice: (message: string) => void;
};

function getStatusMeta(status: ArchitectAuditEntry["status"]) {
  switch (status) {
    case "applied":
      return { color: SYSTEM_COLORS.emerald, icon: "check-circle-outline" as const, label: "APPLIED" };
    case "undone":
      return { color: SYSTEM_COLORS.cyan, icon: "undo-variant" as const, label: "UNDONE" };
    case "pending":
      return { color: SYSTEM_COLORS.gold, icon: "clock-outline" as const, label: "PENDING" };
    case "rejected":
      return { color: SYSTEM_COLORS.text2, icon: "close-circle-outline" as const, label: "REJECTED" };
    case "failed":
      return { color: SYSTEM_COLORS.crimson, icon: "alert-circle-outline" as const, label: "FAILED" };
  }
}

export function ArchitectAuditSection({ onNotice }: ArchitectAuditSectionProps) {
  const { auditLog, undoAudit } = useSystemArchitect();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [undoingId, setUndoingId] = useState<string | null>(null);

  const ordered = useMemo(() => [...auditLog].reverse(), [auditLog]);

  const handleUndo = async (id: string) => {
    setUndoingId(id);
    try {
      const res = await undoAudit(id);
      onNotice(res.message);
    } finally {
      setUndoingId(null);
    }
  };

  const renderItem = ({ item, index }: { item: ArchitectAuditEntry; index: number }) => {
    const meta = getStatusMeta(item.status);
    const expanded = expandedId === item.id;
    const canUndo = item.status === "applied";

    return (
      <View style={[styles.row, index > 0 ? styles.rowDivider : null]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setExpandedId(expanded ? null : item.id)}
          style={styles.rowHeader}
        >
          <MaterialCommunityIcons name={meta.icon} size={20} color={meta.color} />
          <View style={styles.copy}>
            <SystemText variant="body" weight="semibold" numberOfLines={2}>
              {item.summary || item.tool}
            </SystemText>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
              {`${meta.label} · ${item.tool} · ${item.source} · ${new Date(item.time).toLocaleString(
                [],
                { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" },
              )}`}
            </SystemText>
            {item.undoneAt ? (
              <SystemText variant="caption" color={SYSTEM_COLORS.cyan} tabular>
                {`Undone at ${new Date(item.undoneAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}`}
              </SystemText>
            ) : null}
          </View>
          <MaterialCommunityIcons
            name={expanded ? "chevron-up" : "chevron-down"}
            size={20}
            color={SYSTEM_COLORS.text2}
          />
        </Pressable>

        {expanded ? (
          <View style={styles.details}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              {`Args: ${JSON.stringify(item.args)}`}
            </SystemText>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              {`Before: ${JSON.stringify(item.before)}`}
            </SystemText>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              {`After: ${JSON.stringify(item.after)}`}
            </SystemText>
            {item.error ? (
              <SystemText variant="caption" color={SYSTEM_COLORS.crimson}>
                {`Error: ${item.error}`}
              </SystemText>
            ) : null}
          </View>
        ) : null}

        {canUndo ? (
          <View style={styles.undoWrap}>
            <SystemButton
              label="Undo"
              icon="undo-variant"
              variant="secondary"
              loading={undoingId === item.id}
              onPress={() => void handleUndo(item.id)}
            />
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <FlatList
      data={ordered}
      keyExtractor={(item) => item.id}
      renderItem={renderItem}
      scrollEnabled={false}
      initialNumToRender={15}
      maxToRenderPerBatch={15}
      windowSize={5}
      style={ordered.length > 0 ? styles.listCard : undefined}
      ListEmptyComponent={
        <StateView
          mode="empty"
          title="Audit log is empty"
          message="Every write from the Architect or offline commands is logged here with before/after snapshots and conflict-safe Undo."
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  listCard: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
  },
  row: {
    padding: SYSTEM_SPACING.sm + 4,
    gap: SYSTEM_SPACING.sm,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: SYSTEM_COLORS.divider,
  },
  rowHeader: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SYSTEM_SPACING.sm,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  details: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    padding: SYSTEM_SPACING.sm,
    gap: 4,
  },
  undoWrap: {
    alignItems: "flex-end",
  },
});
