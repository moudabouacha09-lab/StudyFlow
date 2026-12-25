import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useSystemSettings } from "@/app/context/system-settings-context";
import { BackupRestorePanel } from "@/components/arsenal/BackupRestorePanel";
import { ConsoleSyncPanel } from "@/components/arsenal/ConsoleSyncPanel";
import { S1CurriculumSection } from "@/components/space/S1CurriculumSection";
import { VaultBrowserSection } from "@/components/space/VaultBrowserSection";
import { SystemText } from "@/components/system";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";

type SpaceSubTab = "vault" | "curriculum" | "backup";

const SUB_TABS: Array<{ id: SpaceSubTab; label: string }> = [
  { id: "vault", label: "VAULT" },
  { id: "curriculum", label: "S1 CURRICULUM" },
  { id: "backup", label: "BACKUP" },
];

export default function SpaceScreen() {
  const params = useLocalSearchParams<{ section?: string }>();
  const { isOffline, triggerFeedback } = useSystemSettings();
  const [subTab, setSubTab] = useState<SpaceSubTab>("vault");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (
      params.section === "vault" ||
      params.section === "curriculum" ||
      params.section === "backup"
    ) {
      setSubTab(params.section);
    }
  }, [params.section]);

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.headerRow}>
          <SystemText variant="title" weight="bold">
            SPACE
          </SystemText>
          <View style={styles.offlineBadge}>
            <MaterialCommunityIcons
              name={isOffline ? "wifi-off" : "harddisk"}
              size={14}
              color={SYSTEM_COLORS.text2}
            />
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              {isOffline ? "Offline ready" : "Local vault"}
            </SystemText>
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
          {SUB_TABS.map((tab) => {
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

        {subTab === "vault" ? <VaultBrowserSection onNotice={setNotice} /> : null}
        {subTab === "curriculum" ? <S1CurriculumSection onNotice={setNotice} /> : null}
        {subTab === "backup" ? (
          <>
            <BackupRestorePanel onNotice={setNotice} />
            <ConsoleSyncPanel onNotice={setNotice} />
          </>
        ) : null}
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
  },
  offlineBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    paddingHorizontal: SYSTEM_SPACING.sm,
    paddingVertical: 4,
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
    paddingHorizontal: 4,
  },
  tabBtnActive: {
    borderBottomWidth: 2,
    borderBottomColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
});
