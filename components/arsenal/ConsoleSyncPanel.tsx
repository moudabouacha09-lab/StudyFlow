import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { useSystemConsoleSync } from "@/app/context/system-console-sync-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  ConfirmSheet,
  SystemButton,
  SystemText,
  SystemWindow,
} from "@/components/system";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import type { ConsoleMessageReceipt } from "@/lib/console-sync";

type ConsoleSyncPanelProps = {
  onNotice?: (message: string) => void;
};

function getReceiptBadge(status: ConsoleMessageReceipt["status"]) {
  switch (status) {
    case "applied":
      return { color: SYSTEM_COLORS.emerald, label: "APPLIED" };
    case "queued_for_architect":
      return { color: SYSTEM_COLORS.cyan, label: "QUEUED AI" };
    case "duplicate_skipped":
      return { color: SYSTEM_COLORS.gold, label: "DUPLICATE" };
    case "rejected":
      return { color: SYSTEM_COLORS.crimson, label: "REJECTED" };
  }
}

export function ConsoleSyncPanel({ onNotice }: ConsoleSyncPanelProps) {
  const { triggerFeedback } = useSystemSettings();
  const {
    syncState,
    pendingCommands,
    busyMessage,
    pendingImport,
    exportConsoleSnapshotZip,
    pickAndPreviewConsoleChangeZip,
    confirmApplyConsoleChangeZip,
    cancelPendingConsoleImport,
  } = useSystemConsoleSync();

  const [working, setWorking] = useState(false);
  const [showReceipts, setShowReceipts] = useState(false);

  const recentReceipts = [...syncState.receipts].reverse().slice(0, 10);

  const handleExportSnapshot = async () => {
    setWorking(true);
    try {
      const res = await exportConsoleSnapshotZip();
      if (res.ok) {
        triggerFeedback("confirm");
        onNotice?.(res.message);
      } else if (!res.cancelled && res.error) {
        onNotice?.(res.error);
      }
    } finally {
      setWorking(false);
    }
  };

  const handlePickChangeZip = async () => {
    setWorking(true);
    try {
      const res = await pickAndPreviewConsoleChangeZip();
      if (!res.ok && !res.cancelled && res.error) {
        onNotice?.(res.error);
      }
    } finally {
      setWorking(false);
    }
  };

  const handleConfirmApply = async () => {
    setWorking(true);
    try {
      const res = await confirmApplyConsoleChangeZip();
      if (res.ok) {
        onNotice?.(res.message);
      } else if (res.error) {
        onNotice?.(res.error);
      }
    } finally {
      setWorking(false);
    }
  };

  return (
    <View style={styles.container}>
      <SystemWindow tone="cyan" title="Chrome Control Panel (ZIP Exchange)">
        <View style={styles.body}>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            Phase A · Offline, zero server. Export a lightweight Snapshot ZIP for the Chrome Control Panel web app, then import its Change ZIP to preview and apply verified vault files, curriculum updates, and Architect commands.
          </SystemText>

          <View style={styles.metaGrid}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
              {syncState.lastExportedSnapshotAt
                ? `Last snapshot: ${new Date(syncState.lastExportedSnapshotAt).toLocaleString()}`
                : "Last snapshot: none yet"}
            </SystemText>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
              {syncState.lastImportedChangeAt
                ? `Last import: ${new Date(syncState.lastImportedChangeAt).toLocaleString()}`
                : "Last import: none yet"}
            </SystemText>
            <SystemText
              variant="caption"
              color={pendingCommands.length > 0 ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
              tabular
            >
              {`Receipts: ${syncState.receipts.length} · Pending AI commands: ${pendingCommands.length}`}
            </SystemText>
          </View>

          {busyMessage ? (
            <SystemText variant="caption" color={SYSTEM_COLORS.cyan}>
              {busyMessage}
            </SystemText>
          ) : null}

          <View style={styles.btnStack}>
            <SystemButton
              label="Export Snapshot ZIP (Console)"
              icon="export-variant"
              variant="primary"
              fullWidth
              loading={working}
              onPress={() => void handleExportSnapshot()}
            />
            <SystemButton
              label="Import Console Change ZIP"
              icon="import"
              variant="secondary"
              fullWidth
              disabled={working}
              onPress={() => void handlePickChangeZip()}
            />
          </View>

          {recentReceipts.length > 0 ? (
            <View style={styles.receiptsBlock}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowReceipts((prev) => !prev)}
                style={styles.receiptsHeader}
              >
                <SystemText variant="caption" role="display" weight="bold" color={SYSTEM_COLORS.text2}>
                  {`RECENT RECEIPTS (${syncState.receipts.length})`}
                </SystemText>
                <MaterialCommunityIcons
                  name={showReceipts ? "chevron-up" : "chevron-down"}
                  size={18}
                  color={SYSTEM_COLORS.text2}
                />
              </Pressable>

              {showReceipts
                ? recentReceipts.map((r, idx) => {
                    const badge = getReceiptBadge(r.status);
                    return (
                      <View
                        key={r.id}
                        style={[styles.receiptRow, idx > 0 ? styles.rowDivider : null]}
                      >
                        <View style={styles.receiptTop}>
                          <SystemText
                            variant="caption"
                            role="display"
                            weight="bold"
                            color={badge.color}
                          >
                            {badge.label}
                          </SystemText>
                          <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
                            {`#${r.seq}`}
                          </SystemText>
                        </View>
                        <SystemText variant="caption" color={SYSTEM_COLORS.text1}>
                          {r.summary}
                        </SystemText>
                        {r.reason ? (
                          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                            {r.reason}
                          </SystemText>
                        ) : null}
                      </View>
                    );
                  })
                : null}
            </View>
          ) : null}

          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            Phase B live encrypted relay (X25519 / XChaCha20-Poly1305) is optional and currently off. Gemini API keys never enter the console or any ZIP file.
          </SystemText>
        </View>
      </SystemWindow>

      <ConfirmSheet
        visible={pendingImport !== null}
        title="Console Change ZIP Preview"
        message={
          pendingImport
            ? [
                `Archive: ${pendingImport.fileName}`,
                `Ready: ${pendingImport.preview.newCount} · Skip dup: ${pendingImport.preview.duplicateCount} · Already applied: ${pendingImport.preview.alreadyProcessedCount} · Invalid: ${pendingImport.preview.invalidCount}`,
                pendingImport.preview.warnings.length > 0
                  ? `\n${pendingImport.preview.warnings.join(" ")}`
                  : "",
              ]
                .filter(Boolean)
                .join("\n")
            : ""
        }
        diffRows={
          pendingImport
            ? pendingImport.preview.rows.slice(0, 8).map((row) => ({
                label: `#${row.seq} ${row.status.toUpperCase()}`,
                before: row.label,
                after: row.detail,
              }))
            : undefined
        }
        confirmLabel={
          pendingImport && pendingImport.preview.newCount > 0
            ? `Apply ${pendingImport.preview.newCount} change(s)`
            : "Record receipts"
        }
        cancelLabel="Cancel"
        loading={working}
        onConfirm={() => void handleConfirmApply()}
        onCancel={() => void cancelPendingConsoleImport()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SYSTEM_SPACING.sm,
  },
  body: {
    gap: SYSTEM_SPACING.sm,
  },
  metaGrid: {
    gap: 2,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    paddingVertical: SYSTEM_SPACING.sm,
  },
  btnStack: {
    gap: SYSTEM_SPACING.sm,
  },
  receiptsBlock: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
  },
  receiptsHeader: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
  },
  receiptRow: {
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    paddingVertical: SYSTEM_SPACING.sm,
    gap: 2,
    borderTopWidth: 1,
    borderTopColor: SYSTEM_COLORS.divider,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: SYSTEM_COLORS.divider,
  },
  receiptTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
});
