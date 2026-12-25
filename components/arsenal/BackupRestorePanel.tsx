import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useState } from "react";
import { StyleSheet, View } from "react-native";

import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import { useSystemVault } from "@/app/context/system-vault-context";
import {
  ConfirmSheet,
  SystemButton,
  SystemText,
  SystemWindow,
} from "@/components/system";
import { SYSTEM_COLORS, SYSTEM_SPACING } from "@/constants/system-tokens";
import { auditLedgerTotals } from "@/lib/ledger";
import { formatFileSize } from "@/lib/study-resources";
import { isBackupReminderDue } from "@/lib/vault-model";

type BackupRestorePanelProps = {
  onNotice?: (message: string) => void;
};

export function BackupRestorePanel({ onNotice }: BackupRestorePanelProps) {
  const { save } = useSystemHunter();
  const { settings, triggerFeedback } = useSystemSettings();
  const {
    files,
    busyMessage,
    pendingRestore,
    cancelPendingRestore,
    createAndExportBackupZip,
    pickAndPreviewRestoreZip,
    confirmRestoreFromPreview,
    exportLedgerFile,
  } = useSystemVault();

  const [working, setWorking] = useState(false);

  const hasContent =
    files.length > 0 || (save ? save.ledger.length > 0 || save.player.totalXP > 0 : false);
  const reminderDue = isBackupReminderDue(settings.lastBackupAt, Date.now(), hasContent);
  const ledgerAudit = save
    ? auditLedgerTotals(save.ledger, save.player.totalXP, save.player.gold)
    : null;

  const notify = (msg: string) => {
    onNotice?.(msg);
  };

  const handleBackup = async () => {
    setWorking(true);
    try {
      const res = await createAndExportBackupZip();
      if (res.ok) {
        triggerFeedback("confirm");
        notify(res.message);
      } else if (!res.cancelled && res.error) {
        notify(res.error);
      }
    } finally {
      setWorking(false);
    }
  };

  const handlePickRestore = async () => {
    setWorking(true);
    try {
      const res = await pickAndPreviewRestoreZip();
      if (!res.ok && !res.cancelled && res.error) {
        notify(res.error);
      }
    } finally {
      setWorking(false);
    }
  };

  const handleConfirmRestore = async () => {
    setWorking(true);
    try {
      const res = await confirmRestoreFromPreview();
      if (res.ok) {
        triggerFeedback("confirm");
        notify(res.message);
      } else if (res.error) {
        notify(res.error);
      }
    } finally {
      setWorking(false);
    }
  };

  const handleExportLedger = async (format: "json" | "csv") => {
    setWorking(true);
    try {
      const res = await exportLedgerFile(format);
      if (res.ok) {
        triggerFeedback("confirm");
        notify(res.message);
      } else if (!res.cancelled && res.error) {
        notify(res.error);
      }
    } finally {
      setWorking(false);
    }
  };

  return (
    <View style={styles.container}>
      {reminderDue ? (
        <View style={styles.reminderBanner}>
          <MaterialCommunityIcons
            name="shield-alert-outline"
            size={18}
            color={SYSTEM_COLORS.gold}
          />
          <SystemText variant="caption" color={SYSTEM_COLORS.text1} style={styles.flexText}>
            Weekly backup due: uninstalling the app deletes local data and vault files. Back up to a folder via Android SAF.
          </SystemText>
        </View>
      ) : null}

      <SystemWindow tone="azure" title="Backup, Restore & Ledger">
        <View style={styles.body}>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            {settings.lastBackupAt
              ? `Last backup: ${new Date(settings.lastBackupAt).toLocaleString()}`
              : "No backup recorded yet."}
          </SystemText>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            {`Vault: ${files.length} indexed file(s) · API keys are always excluded from backup ZIPs.`}
          </SystemText>
          {ledgerAudit ? (
            <SystemText
              variant="caption"
              color={ledgerAudit.ok ? SYSTEM_COLORS.emerald : SYSTEM_COLORS.crimson}
              tabular
            >
              {ledgerAudit.ok
                ? `Ledger audit OK · ${ledgerAudit.entryCount} entries · 0 drift`
                : `Ledger drift: XP ${ledgerAudit.xpDrift}, Gold ${ledgerAudit.goldDrift}`}
            </SystemText>
          ) : null}

          {busyMessage ? (
            <SystemText variant="caption" color={SYSTEM_COLORS.cyan}>
              {busyMessage}
            </SystemText>
          ) : null}

          <View style={styles.btnStack}>
            <SystemButton
              label="Backup ZIP (SAF)"
              icon="folder-zip-outline"
              variant="primary"
              fullWidth
              loading={working}
              onPress={() => void handleBackup()}
            />
            <SystemButton
              label="Restore from Backup ZIP"
              icon="restore"
              variant="secondary"
              fullWidth
              disabled={working}
              onPress={() => void handlePickRestore()}
            />
            <View style={styles.rowBtns}>
              <SystemButton
                label="Export Ledger JSON"
                variant="secondary"
                disabled={working}
                onPress={() => void handleExportLedger("json")}
                style={styles.flexBtn}
              />
              <SystemButton
                label="Export Ledger CSV"
                variant="secondary"
                disabled={working}
                onPress={() => void handleExportLedger("csv")}
                style={styles.flexBtn}
              />
            </View>
          </View>
        </View>
      </SystemWindow>

      <ConfirmSheet
        visible={pendingRestore !== null}
        title="Restore Backup Preview"
        message={
          pendingRestore
            ? `Archive: ${pendingRestore.fileName}\nCreated: ${new Date(pendingRestore.preview.createdAt).toLocaleString()}\n\nAll vault file SHA-256 hashes are verified BEFORE replacing local data.${
                pendingRestore.preview.warnings.length > 0
                  ? `\n\nNotes: ${pendingRestore.preview.warnings.join(" ")}`
                  : ""
              }`
            : ""
        }
        diffRows={
          pendingRestore
            ? [
                {
                  label: "Hunter",
                  before: save ? `LV ${save.player.level} (${save.player.rank})` : "—",
                  after: `LV ${pendingRestore.preview.level} (${pendingRestore.preview.rank})`,
                },
                {
                  label: "XP / Gold",
                  before: save
                    ? `${save.player.totalXP} XP / ${save.player.gold} g`
                    : "—",
                  after: `${pendingRestore.preview.totalXP} XP / ${pendingRestore.preview.gold} g`,
                },
                {
                  label: "Vault files",
                  before: String(files.length),
                  after: `${pendingRestore.preview.vaultFileCount} (${formatFileSize(pendingRestore.preview.vaultTotalBytes) ?? "0 B"})`,
                },
                {
                  label: "Modules / Ledger",
                  before: save ? `${save.ledger.length} entries` : "—",
                  after: `${pendingRestore.preview.moduleCount} mods / ${pendingRestore.preview.ledgerCount} entries`,
                },
              ]
            : undefined
        }
        destructive
        loading={working}
        confirmLabel="Verify & Restore"
        cancelLabel="Cancel"
        onConfirm={() => void handleConfirmRestore()}
        onCancel={() => void cancelPendingRestore()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SYSTEM_SPACING.sm,
  },
  reminderBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SYSTEM_SPACING.sm,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.gold,
    backgroundColor: SYSTEM_COLORS.goldDim,
    padding: SYSTEM_SPACING.sm + 4,
  },
  flexText: {
    flex: 1,
  },
  body: {
    gap: SYSTEM_SPACING.sm,
  },
  btnStack: {
    gap: SYSTEM_SPACING.sm,
    marginTop: SYSTEM_SPACING.xs,
  },
  rowBtns: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
  },
  flexBtn: {
    flex: 1,
  },
});
