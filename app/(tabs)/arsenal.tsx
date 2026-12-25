import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import { useSystemVfx } from "@/app/context/system-vfx-context";
import { ArmorySection } from "@/components/arsenal/ArmorySection";
import { ArsenalSettingsSection } from "@/components/arsenal/ArsenalSettingsSection";
import { GpaSimulatorSection } from "@/components/arsenal/GpaSimulatorSection";
import { ShadowArmySection } from "@/components/arsenal/ShadowArmySection";
import { ShopSection } from "@/components/arsenal/ShopSection";
import { Sprite, StateView, SystemText } from "@/components/system";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import type { ShadowCatalogEntry } from "@/lib/catalog";

type ArsenalSubTab = "shadows" | "armory" | "shop" | "gpa" | "settings";

const SUB_TABS: Array<{ id: ArsenalSubTab; label: string }> = [
  { id: "shadows", label: "SHADOWS" },
  { id: "armory", label: "ARMORY" },
  { id: "shop", label: "SHOP" },
  { id: "gpa", label: "GPA" },
  { id: "settings", label: "SETTINGS" },
];

export default function ArsenalScreen() {
  const params = useLocalSearchParams<{ section?: string }>();
  const { status, save, reloadSave } = useSystemHunter();
  const { triggerFeedback } = useSystemSettings();
  const { enqueueVfx } = useSystemVfx();

  const [subTab, setSubTab] = useState<ArsenalSubTab>("armory");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (
      params.section === "shadows" ||
      params.section === "armory" ||
      params.section === "shop" ||
      params.section === "gpa" ||
      params.section === "settings"
    ) {
      setSubTab(params.section);
    }
  }, [params.section]);

  if (status === "loading") {
    return (
      <SafeAreaView style={styles.screen} edges={["top"]}>
        <View style={styles.pad}>
          <StateView
            mode="loading"
            title="Loading ARSENAL"
            message="Reading Shadow Army, armory, shop, and GPA data."
          />
        </View>
      </SafeAreaView>
    );
  }

  if (status === "error" || !save) {
    return (
      <SafeAreaView style={styles.screen} edges={["top"]}>
        <View style={styles.pad}>
          <StateView
            mode="error"
            title="ARSENAL unavailable"
            message="Save data could not be loaded."
            actionLabel="Retry"
            onAction={() => void reloadSave()}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.headerRow}>
          <SystemText variant="title" weight="bold">
            ARSENAL
          </SystemText>
          <View style={styles.balancesRow}>
            <SystemText
              variant="caption"
              role="display"
              weight="bold"
              color={SYSTEM_COLORS.cyan}
              tabular
            >
              {`${save.inventory.skillPoints} SP`}
            </SystemText>
            <View style={styles.goldRow}>
              <Sprite spriteKey="coin" size={20} accessibilityLabel="Gold" />
              <SystemText
                variant="heading"
                weight="bold"
                color={SYSTEM_COLORS.gold}
                tabular
              >
                {save.player.gold.toLocaleString()}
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

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsRow}
        >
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
        </ScrollView>

        {subTab === "shadows" ? (
          <ShadowArmySection
            onShadowArisen={(shadow: ShadowCatalogEntry) =>
              enqueueVfx({
                id: `arise_${shadow.id}_${Date.now()}`,
                kind: "arise",
                shadowId: shadow.id,
              })
            }
            onNotice={setNotice}
          />
        ) : null}

        {subTab === "armory" ? (
          <ArmorySection
            onGoToShop={() => setSubTab("shop")}
            onNotice={setNotice}
          />
        ) : null}

        {subTab === "shop" ? <ShopSection onNotice={setNotice} /> : null}

        {subTab === "gpa" ? <GpaSimulatorSection /> : null}

        {subTab === "settings" ? (
          <ArsenalSettingsSection onNotice={setNotice} />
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
  pad: {
    flex: 1,
    justifyContent: "center",
    padding: SYSTEM_SPACING.md,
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
  balancesRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.md,
  },
  goldRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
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
    minWidth: "100%",
  },
  tabBtn: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SYSTEM_SPACING.md,
    alignItems: "center",
    justifyContent: "center",
  },
  tabBtnActive: {
    borderBottomWidth: 2,
    borderBottomColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
});
