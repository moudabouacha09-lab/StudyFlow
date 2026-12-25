import React from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";

import { SYSTEM_COLORS, SYSTEM_SPACING, type SystemTone } from "@/constants/system-tokens";
import { SystemButton } from "./SystemButton";
import { SystemText } from "./SystemText";
import { SystemWindow } from "./SystemWindow";

export type ConfirmDiffRow = {
  label: string;
  before: string;
  after: string;
};

export type ConfirmSheetProps = {
  visible: boolean;
  title: string;
  message: string;
  diffRows?: ConfirmDiffRow[];
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: SystemTone;
  destructive?: boolean;
  loading?: boolean;
  playOpenSound?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmSheet({
  visible,
  title,
  message,
  diffRows,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone,
  destructive = false,
  loading = false,
  playOpenSound = false,
  onConfirm,
  onCancel,
}: ConfirmSheetProps) {
  if (!visible) {
    return null;
  }

  const windowTone: SystemTone = tone ?? (destructive ? "crimson" : "cyan");

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Dismiss dialog" />
        <View style={styles.sheetWrap}>
          <SystemWindow
            tone={windowTone}
            showSystemTag
            systemTagLabel="[SYSTEM]"
            title={title}
            animateOnMount
            playOpenSound={playOpenSound}
          >
            <View style={styles.body}>
              <SystemText variant="body" color={SYSTEM_COLORS.text2}>
                {message}
              </SystemText>

              {diffRows && diffRows.length > 0 ? (
                <View style={styles.diffTable}>
                  {diffRows.map((row, idx) => (
                    <View
                      key={`${row.label}-${idx}`}
                      style={[
                        styles.diffRow,
                        idx > 0 ? styles.diffBorderTop : null,
                      ]}
                    >
                      <SystemText
                        variant="caption"
                        role="display"
                        weight="semibold"
                        color={SYSTEM_COLORS.text2}
                      >
                        {row.label}
                      </SystemText>
                      <View style={styles.diffValues}>
                        <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
                          {row.before}
                        </SystemText>
                        <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                          {"→"}
                        </SystemText>
                        <SystemText
                          variant="caption"
                          role="display"
                          weight="bold"
                          color={destructive ? SYSTEM_COLORS.crimson : SYSTEM_COLORS.emerald}
                          tabular
                        >
                          {row.after}
                        </SystemText>
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}

              <View style={styles.actions}>
                <SystemButton
                  label={cancelLabel}
                  onPress={onCancel}
                  variant="secondary"
                  disabled={loading}
                  style={styles.actionBtn}
                />
                <SystemButton
                  label={confirmLabel}
                  onPress={onConfirm}
                  variant={destructive ? "danger" : "primary"}
                  loading={loading}
                  style={styles.actionBtn}
                />
              </View>
            </View>
          </SystemWindow>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.scrim,
    justifyContent: "center",
    padding: SYSTEM_SPACING.md,
  },
  sheetWrap: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
  },
  body: {
    gap: SYSTEM_SPACING.md,
  },
  diffTable: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
  },
  diffRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    paddingVertical: SYSTEM_SPACING.sm,
    gap: SYSTEM_SPACING.sm,
  },
  diffBorderTop: {
    borderTopWidth: 1,
    borderTopColor: SYSTEM_COLORS.divider,
  },
  diffValues: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  actions: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
  },
  actionBtn: {
    flex: 1,
  },
});
