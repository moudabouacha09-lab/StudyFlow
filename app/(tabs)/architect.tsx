import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useSystemArchitect } from "@/app/context/system-architect-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import { useSystemVault } from "@/app/context/system-vault-context";
import { ArchitectAuditSection } from "@/components/architect/ArchitectAuditSection";
import { ArchitectChatSection } from "@/components/architect/ArchitectChatSection";
import { ArchitectLocalSection } from "@/components/architect/ArchitectLocalSection";
import { SystemText } from "@/components/system";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";

type ArchitectSubTab = "chat" | "local" | "audit";

export default function ArchitectScreen() {
  const params = useLocalSearchParams<{ vaultFileId?: string; section?: string }>();
  const { isOffline, settings, triggerFeedback } = useSystemSettings();
  const { setStagedArchitectFile } = useSystemVault();
  const { auditLog, pendingProposals, keyStatus } = useSystemArchitect();

  const [subTab, setSubTab] = useState<ArchitectSubTab>("chat");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (typeof params.vaultFileId === "string" && params.vaultFileId.trim()) {
      setStagedArchitectFile(params.vaultFileId.trim());
      setSubTab("chat");
    }
  }, [params.vaultFileId, setStagedArchitectFile]);

  useEffect(() => {
    if (params.section === "local" || params.section === "audit" || params.section === "chat") {
      setSubTab(params.section);
    }
  }, [params.section]);

  const statusBadge = isOffline
    ? { icon: "wifi-off" as const, label: "OFFLINE", color: SYSTEM_COLORS.text2 }
    : keyStatus.hasPrimaryKey
      ? { icon: "check-circle-outline" as const, label: "GEMINI READY", color: SYSTEM_COLORS.emerald }
      : { icon: "key-alert" as const, label: "NO KEY", color: SYSTEM_COLORS.gold };

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.headerRow}>
          <SystemText variant="title" weight="bold">
            ARCHITECT
          </SystemText>
          <View style={styles.badges}>
            <View style={styles.chip}>
              <MaterialCommunityIcons
                name={statusBadge.icon}
                size={13}
                color={statusBadge.color}
              />
              <SystemText
                variant="caption"
                role="display"
                weight="bold"
                color={statusBadge.color}
              >
                {statusBadge.label}
              </SystemText>
            </View>
            <View style={styles.chip}>
              <SystemText
                variant="caption"
                role="display"
                weight="bold"
                color={SYSTEM_COLORS.cyan}
              >
                {settings.architectMode === "autonomy" ? "AUTONOMY" : "CONFIRM"}
              </SystemText>
            </View>
          </View>
        </View>

        {notice ? (
          <View style={styles.noticeRow}>
            <MaterialCommunityIcons
              name="information-outline"
              size={18}
              color={SYSTEM_COLORS.cyan}
            />
            <SystemText variant="caption" color={SYSTEM_COLORS.text1} style={styles.flexText}>
              {notice}
            </SystemText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss notice"
              onPress={() => setNotice(null)}
              style={styles.dismissBtn}
            >
              <MaterialCommunityIcons name="close" size={18} color={SYSTEM_COLORS.text2} />
            </Pressable>
          </View>
        ) : null}

        <View style={styles.tabsRow}>
          {(
            [
              {
                id: "chat" as const,
                label:
                  pendingProposals.length > 0
                    ? `CHAT (${pendingProposals.length})`
                    : "CHAT",
              },
              { id: "local" as const, label: "LOCAL" },
              {
                id: "audit" as const,
                label: `AUDIT (${auditLog.length})`,
              },
            ] as const
          ).map((tab) => {
            const active = subTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  triggerFeedback("tab_change");
                  setSubTab(tab.id);
                }}
                style={[styles.tabBtn, active ? styles.tabBtnActive : null]}
              >
                <SystemText
                  variant="caption"
                  role="display"
                  weight="bold"
                  color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                >
                  {tab.label}
                </SystemText>
              </Pressable>
            );
          })}
        </View>

        {subTab === "chat" ? (
          <ArchitectChatSection
            onNotice={setNotice}
            onJumpLocal={() => setSubTab("local")}
          />
        ) : null}
        {subTab === "local" ? <ArchitectLocalSection onNotice={setNotice} /> : null}
        {subTab === "audit" ? <ArchitectAuditSection onNotice={setNotice} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.void,
  },
  content: {
    padding: SYSTEM_SPACING.md,
    gap: SYSTEM_SPACING.md,
    paddingBottom: SYSTEM_SPACING.xl,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
    flexWrap: "wrap",
  },
  badges: {
    flexDirection: "row",
    gap: 6,
    flexWrap: "wrap",
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    paddingHorizontal: SYSTEM_SPACING.sm,
    paddingVertical: 2,
  },
  noticeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
    paddingLeft: SYSTEM_SPACING.sm + 4,
    minHeight: MIN_TOUCH_TARGET,
  },
  flexText: {
    flex: 1,
  },
  dismissBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  tabsRow: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
  },
  tabBtn: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  tabBtnActive: {
    borderBottomWidth: 2,
    borderBottomColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
});
