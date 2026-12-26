import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useIsFocused } from "@react-navigation/native";
import { useRouter, type Href } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useGateModal } from "@/app/context/gate-modal-context";
import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  Banner,
  ConfirmSheet,
  Sprite,
  StatBar,
  StateView,
  SystemButton,
  SystemText,
  SystemWindow,
  type ConfirmDiffRow,
} from "@/components/system";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import { LEVEL_UP_REWARDS } from "@/lib/balance";
import {
  CORE_STAT_KEYS,
  type CoreStatKey,
} from "@/lib/save-schema";
import { selectStatusBanner } from "@/lib/status-banner";
import { computeModuleCurrentAverage } from "@/lib/university-s1-curriculum";

const STAT_META: Record<CoreStatKey, { label: string; hint: string }> = {
  INT: { label: "INT", hint: "Math, physics, systems" },
  WIS: { label: "WIS", hint: "Chemistry, languages" },
  VIT: { label: "VIT", hint: "Sport, sleep" },
  AGI: { label: "AGI", hint: "Code, drills" },
  PER: { label: "PER", hint: "Stats, planning" },
};

function createEmptyPending(): Record<CoreStatKey, number> {
  return { INT: 0, WIS: 0, VIT: 0, AGI: 0, PER: 0 };
}

export default function StatusScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const { width, fontScale } = useWindowDimensions();
  const { isOffline, triggerFeedback } = useSystemSettings();
  const { openGateSetup, openActiveGate } = useGateModal();
  const {
    status,
    errorMessage,
    save,
    levelState,
    equippedWeapon,
    equippedShadow,
    semester,
    weeklyMinutesByModule,
    allocateStats,
    reloadSave,
  } = useSystemHunter();

  const [focusTrigger, setFocusTrigger] = useState(0);
  const [bannerNowMs, setBannerNowMs] = useState(() => Date.now());
  const [pendingStats, setPendingStats] = useState<Record<CoreStatKey, number>>(
    createEmptyPending,
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [allocError, setAllocError] = useState<string | null>(null);

  // Trigger the single 3-second hero float once whenever STATUS regains focus.
  useEffect(() => {
    if (isFocused) {
      setFocusTrigger((count) => count + 1);
      setBannerNowMs(Date.now());
    }
  }, [isFocused]);

  const singleColumnModules = width < 350 || fontScale > 1.18;

  const totalPending = CORE_STAT_KEYS.reduce((sum, key) => sum + pendingStats[key], 0);
  const unspentAvailable = save ? save.player.unspentStatPoints : 0;
  const remainingPoints = Math.max(0, unspentAvailable - totalPending);

  const banner = useMemo(() => {
    if (!save) return null;
    return selectStatusBanner({
      save,
      modules: semester.modules,
      weeklyMinutesByModule,
      nowMs: bannerNowMs,
    });
  }, [bannerNowMs, save, semester.modules, weeklyMinutesByModule]);

  const diffRows: ConfirmDiffRow[] = useMemo(() => {
    if (!save) return [];
    return CORE_STAT_KEYS.filter((key) => pendingStats[key] > 0).map((key) => ({
      label: key,
      before: String(save.player.stats[key]),
      after: String(save.player.stats[key] + pendingStats[key]),
    }));
  }, [save, pendingStats]);

  const adjustPending = (stat: CoreStatKey, delta: 1 | -1) => {
    setAllocError(null);
    if (delta === 1 && remainingPoints <= 0) {
      return;
    }
    if (delta === -1 && pendingStats[stat] <= 0) {
      return;
    }
    triggerFeedback("tap");
    setPendingStats((prev) => ({
      ...prev,
      [stat]: Math.max(0, prev[stat] + delta),
    }));
  };

  const handleConfirmAllocation = () => {
    const res = allocateStats(pendingStats);
    setConfirmOpen(false);
    if (!res.ok) {
      setAllocError(res.error ?? "Unable to allocate stat points.");
      return;
    }
    triggerFeedback("confirm");
    setPendingStats(createEmptyPending());
    setAllocError(null);
  };

  if (status === "loading") {
    return (
      <SafeAreaView style={styles.screen} edges={["top"]}>
        <View style={styles.centeredPad}>
          <StateView
            mode="loading"
            title="Initializing THE SYSTEM"
            message="Verifying save schema and checking backup status."
          />
        </View>
      </SafeAreaView>
    );
  }

  if (status === "error" || !save || !levelState || !banner) {
    return (
      <SafeAreaView style={styles.screen} edges={["top"]}>
        <View style={styles.centeredPad}>
          <StateView
            mode="error"
            title="Save data unavailable"
            message={
              errorMessage ?? "Unable to read your local hunter save."
            }
            actionLabel="Retry load"
            onAction={() => void reloadSave()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const rankDisplay =
    levelState.rank === "SHADOW MONARCH" ? "MONARCH" : `RANK ${levelState.rank}`;

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. HEADER: Rank, Level, XP bar, Gold */}
        <SystemWindow tone="cyan" contentPadding={SYSTEM_SPACING.md}>
          <View style={styles.headerTopRow}>
            <View style={styles.rankBlock}>
              <View style={styles.rankBadge}>
                <SystemText
                  variant="caption"
                  role="display"
                  weight="bold"
                  color={SYSTEM_COLORS.cyan}
                  tabular
                >
                  {rankDisplay}
                </SystemText>
              </View>
              <SystemText variant="title" weight="bold" tabular>
                {`LV ${levelState.level}`}
              </SystemText>
              {save.player.hunterName ? (
                <SystemText
                  variant="caption"
                  role="display"
                  weight="semibold"
                  color={SYSTEM_COLORS.text2}
                  numberOfLines={1}
                >
                  {save.player.hunterName}
                </SystemText>
              ) : null}
            </View>

            <View style={styles.headerRightCol}>
              {isOffline ? (
                <View style={styles.offlineChip}>
                  <MaterialCommunityIcons
                    name="wifi-off"
                    size={12}
                    color={SYSTEM_COLORS.text2}
                  />
                  <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                    Offline
                  </SystemText>
                </View>
              ) : null}
              <View style={styles.goldPill}>
                <Sprite spriteKey="coin" size={18} accessibilityLabel="Gold" />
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

          <StatBar
            label="EXPERIENCE"
            current={levelState.xpIntoLevel}
            max={levelState.xpForNextLevel}
            unit="XP"
            tone="cyan"
            height={10}
            style={styles.xpBar}
          />
        </SystemWindow>

        {/* 3. ONE PRIORITY BANNER */}
        <Banner
          tone={banner.tone}
          badge={banner.badge}
          title={banner.title}
          body={banner.body}
          ctaLabel={banner.ctaLabel}
          onPress={() => {
            if (banner.tone === "gate_running") {
              openActiveGate();
              return;
            }
            if (banner.tone === "penalty") {
              openGateSetup({
                isPenaltyGate: true,
                durationMinutes: banner.suggestedMinutes ?? 30,
                sessionType: "revision",
              });
              return;
            }
            const targetMod = banner.moduleId
              ? semester.modules.find((m) => m.id === banner.moduleId)
              : undefined;
            openGateSetup({
              moduleId: banner.moduleId,
              subject: targetMod?.name,
              durationMinutes: banner.suggestedMinutes ?? 45,
              sessionType: banner.tone === "red_gate" ? "revision" : "td",
            });
          }}
        />

        {/* 2. HERO: static sprite + equipped weapon + equipped shadow */}
        <View style={styles.heroStage}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              equippedWeapon ? `Weapon: ${equippedWeapon.name}` : "Weapon slot empty"
            }
            onPress={() => {
              triggerFeedback("tap");
              router.push("/(tabs)/arsenal" as Href);
            }}
            style={[styles.equipBox, equippedWeapon ? null : styles.equipEmpty]}
          >
            <SystemText
              variant="caption"
              role="display"
              weight="semibold"
              color={SYSTEM_COLORS.text2}
            >
              WEAPON
            </SystemText>
            {equippedWeapon ? (
              <>
                <Sprite spriteKey={equippedWeapon.spriteKey} size={48} />
                <SystemText
                  variant="caption"
                  weight="medium"
                  color={SYSTEM_COLORS.text1}
                  numberOfLines={1}
                  style={styles.equipLabel}
                >
                  {equippedWeapon.name}
                </SystemText>
              </>
            ) : (
              <>
                <MaterialCommunityIcons
                  name="sword"
                  size={24}
                  color={SYSTEM_COLORS.text3}
                />
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  None
                </SystemText>
              </>
            )}
          </Pressable>

          <View style={styles.heroCenter}>
            <Sprite
              spriteKey="hero"
              size={128}
              animate="focus_float"
              active={isFocused}
              triggerKey={focusTrigger}
              accessibilityLabel="Hunter hero"
            />
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              equippedShadow ? `Shadow: ${equippedShadow.title}` : "Shadow slot empty"
            }
            onPress={() => {
              triggerFeedback("tap");
              router.push("/(tabs)/arsenal" as Href);
            }}
            style={[
              styles.equipBox,
              equippedShadow ? styles.shadowEquipBorder : styles.equipEmpty,
            ]}
          >
            <SystemText
              variant="caption"
              role="display"
              weight="semibold"
              color={SYSTEM_COLORS.text2}
            >
              SHADOW
            </SystemText>
            {equippedShadow ? (
              <>
                <Sprite spriteKey={equippedShadow.spriteKey} size={48} />
                <SystemText
                  variant="caption"
                  weight="medium"
                  color={SYSTEM_COLORS.text1}
                  numberOfLines={1}
                  style={styles.equipLabel}
                >
                  {equippedShadow.title}
                </SystemText>
              </>
            ) : (
              <>
                <MaterialCommunityIcons
                  name="ghost-outline"
                  size={24}
                  color={SYSTEM_COLORS.text3}
                />
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  None
                </SystemText>
              </>
            )}
          </Pressable>
        </View>

        {/* 4. CORE STATS + allocation preview & confirm */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <SystemText variant="heading" weight="bold">
              STATS
            </SystemText>
            <View style={styles.pointsBadge}>
              <SystemText
                variant="caption"
                role="display"
                weight="bold"
                color={
                  remainingPoints > 0 ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2
                }
                tabular
              >
                {`${remainingPoints} UNSPENT`}
              </SystemText>
            </View>
          </View>

          <View style={styles.flatCard}>
            {CORE_STAT_KEYS.map((stat, idx) => {
              const value = save.player.stats[stat];
              const statXpMod =
                save.player.statXP[stat] % LEVEL_UP_REWARDS.statXpPerAutoPoint;
              const staged = pendingStats[stat];

              return (
                <View
                  key={stat}
                  style={[
                    styles.statRow,
                    idx > 0 ? styles.rowDivider : null,
                  ]}
                >
                  <View style={styles.statLeft}>
                    <View style={styles.statTitleLine}>
                      <SystemText
                        variant="body"
                        role="display"
                        weight="bold"
                        style={styles.statKey}
                      >
                        {STAT_META[stat].label}
                      </SystemText>
                      <SystemText
                        variant="heading"
                        weight="bold"
                        color={SYSTEM_COLORS.text1}
                        tabular
                      >
                        {String(value)}
                      </SystemText>
                      {staged > 0 ? (
                        <SystemText
                          variant="body"
                          role="display"
                          weight="bold"
                          color={SYSTEM_COLORS.emerald}
                          tabular
                        >
                          {`→ ${value + staged}`}
                        </SystemText>
                      ) : null}
                    </View>
                    <StatBar
                      label={STAT_META[stat].hint}
                      current={statXpMod}
                      max={LEVEL_UP_REWARDS.statXpPerAutoPoint}
                      tone={staged > 0 ? "emerald" : "azure"}
                      height={5}
                    />
                  </View>

                  {unspentAvailable > 0 ? (
                    <View style={styles.stepper}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove point from ${stat}`}
                        disabled={staged <= 0}
                        onPress={() => adjustPending(stat, -1)}
                        style={[
                          styles.stepBtn,
                          staged <= 0 ? styles.stepBtnDisabled : null,
                        ]}
                      >
                        <MaterialCommunityIcons
                          name="minus"
                          size={18}
                          color={staged > 0 ? SYSTEM_COLORS.text1 : SYSTEM_COLORS.text3}
                        />
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Add point to ${stat}`}
                        disabled={remainingPoints <= 0}
                        onPress={() => adjustPending(stat, 1)}
                        style={[
                          styles.stepBtn,
                          remainingPoints > 0 ? styles.stepBtnActive : styles.stepBtnDisabled,
                        ]}
                      >
                        <MaterialCommunityIcons
                          name="plus"
                          size={18}
                          color={
                            remainingPoints > 0 ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text3
                          }
                        />
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              );
            })}

            {allocError ? (
              <View style={styles.errorLine}>
                <SystemText variant="caption" color={SYSTEM_COLORS.crimson}>
                  {allocError}
                </SystemText>
              </View>
            ) : null}

            {totalPending > 0 ? (
              <View style={styles.allocActions}>
                <SystemButton
                  label="Reset"
                  variant="secondary"
                  onPress={() => {
                    setPendingStats(createEmptyPending());
                    setAllocError(null);
                  }}
                  style={styles.flexBtn}
                />
                <SystemButton
                  label={`Confirm (+${totalPending})`}
                  variant="primary"
                  onPress={() => setConfirmOpen(true)}
                  style={styles.flexBtn}
                />
              </View>
            ) : null}
          </View>
        </View>

        {/* 5. S1 MODULES GRID */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <SystemText variant="heading" weight="bold">
              S1 MODULES
            </SystemText>
            {!semester.verified ? (
              <View style={styles.seedFlag}>
                <MaterialCommunityIcons
                  name="alert-outline"
                  size={12}
                  color={SYSTEM_COLORS.text2}
                />
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  Unverified seed
                </SystemText>
              </View>
            ) : null}
          </View>

          {semester.modules.length === 0 ? (
            <StateView
              mode="empty"
              title="No S1 modules configured"
              message="Add your semester modules in SPACE or confirm them with the Architect."
              actionLabel="Open SPACE"
              onAction={() => router.push("/(tabs)/space" as Href)}
            />
          ) : (
            <View style={styles.moduleGrid}>
              {semester.modules.map((mod) => {
                const mins = weeklyMinutesByModule[mod.id] ?? 0;
                const avg = computeModuleCurrentAverage(mod);
                return (
                  <View
                    key={mod.id}
                    style={[
                      styles.moduleCell,
                      singleColumnModules ? styles.moduleCellFull : styles.moduleCellHalf,
                    ]}
                  >
                    <View style={styles.moduleTop}>
                      <SystemText
                        variant="caption"
                        role="display"
                        weight="bold"
                        color={SYSTEM_COLORS.cyan}
                      >
                        {mod.secondary ? `${mod.primary}/${mod.secondary}` : mod.primary}
                      </SystemText>
                      <SystemText
                        variant="caption"
                        role="display"
                        weight="semibold"
                        color={SYSTEM_COLORS.text2}
                        tabular
                      >
                        {`${mins}m wk`}
                      </SystemText>
                    </View>
                    <SystemText
                      variant="body"
                      role="display"
                      weight="bold"
                      numberOfLines={2}
                    >
                      {mod.name}
                    </SystemText>
                    <SystemText
                      variant="caption"
                      color={SYSTEM_COLORS.text2}
                      tabular
                    >
                      {avg !== null ? `Avg ${avg}/20` : "no grades"}
                    </SystemText>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* 6. QUICK LAUNCH */}
        <View style={styles.section}>
          <SystemText variant="heading" weight="bold">
            QUICK LAUNCH
          </SystemText>
          <View style={styles.quickGrid}>
            <SystemButton
              label="Enter gate"
              icon="door-open"
              variant="primary"
              onPress={() => (save.activeGate ? openActiveGate() : openGateSetup())}
              style={styles.quickBtn}
            />
            <SystemButton
              label="Log study"
              icon="notebook-edit-outline"
              variant="secondary"
              onPress={() => router.push("/(tabs)/quests?section=log" as Href)}
              style={styles.quickBtn}
            />
            <SystemButton
              label="Add file"
              icon="file-plus-outline"
              variant="secondary"
              onPress={() => router.push("/(tabs)/space" as Href)}
              style={styles.quickBtn}
            />
            <SystemButton
              label="Ask Architect"
              icon="creation"
              variant="secondary"
              onPress={() => router.push("/(tabs)/architect" as Href)}
              style={styles.quickBtn}
            />
          </View>
        </View>
      </ScrollView>

      <ConfirmSheet
        visible={confirmOpen}
        title="Allocate stat points"
        message="Confirm permanent allocation of unspent stat points."
        diffRows={diffRows}
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        onConfirm={handleConfirmAllocation}
        onCancel={() => setConfirmOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.void,
  },
  centeredPad: {
    flex: 1,
    justifyContent: "center",
    padding: SYSTEM_SPACING.md,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: SYSTEM_SPACING.md,
    gap: SYSTEM_SPACING.md,
    paddingBottom: SYSTEM_SPACING.xl,
  },
  headerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  rankBlock: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    flexWrap: "wrap",
  },
  rankBadge: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.abyss,
    paddingHorizontal: SYSTEM_SPACING.sm,
    paddingVertical: 2,
  },
  headerRightCol: {
    alignItems: "flex-end",
    gap: 4,
  },
  offlineChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  goldPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  xpBar: {
    marginTop: SYSTEM_SPACING.sm + 4,
  },
  heroStage: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
    paddingVertical: SYSTEM_SPACING.sm,
  },
  heroCenter: {
    alignItems: "center",
    justifyContent: "center",
  },
  equipBox: {
    flex: 1,
    minHeight: 112,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.azure,
    backgroundColor: SYSTEM_COLORS.abyss,
    padding: SYSTEM_SPACING.sm,
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
  },
  shadowEquipBorder: {
    borderColor: SYSTEM_COLORS.violet,
    backgroundColor: SYSTEM_COLORS.violetDim,
  },
  equipEmpty: {
    borderStyle: "dashed",
    borderColor: SYSTEM_COLORS.divider,
  },
  equipLabel: {
    textAlign: "center",
  },
  section: {
    gap: SYSTEM_SPACING.sm,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  pointsBadge: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    paddingHorizontal: SYSTEM_SPACING.sm,
    paddingVertical: 2,
  },
  seedFlag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    paddingHorizontal: SYSTEM_SPACING.sm,
    paddingVertical: 2,
  },
  flatCard: {
    backgroundColor: SYSTEM_COLORS.abyss,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
  },
  statRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    paddingVertical: SYSTEM_SPACING.sm + 2,
    gap: SYSTEM_SPACING.sm,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: SYSTEM_COLORS.divider,
  },
  statLeft: {
    flex: 1,
    gap: 4,
  },
  statTitleLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
  statKey: {
    width: 36,
    color: SYSTEM_COLORS.cyan,
  },
  stepper: {
    flexDirection: "row",
    gap: 6,
  },
  stepBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    alignItems: "center",
    justifyContent: "center",
  },
  stepBtnActive: {
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  stepBtnDisabled: {
    opacity: 0.45,
  },
  errorLine: {
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    paddingBottom: SYSTEM_SPACING.sm,
  },
  allocActions: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
    padding: SYSTEM_SPACING.sm + 4,
    borderTopWidth: 1,
    borderTopColor: SYSTEM_COLORS.divider,
  },
  flexBtn: {
    flex: 1,
  },
  moduleGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SYSTEM_SPACING.sm,
  },
  moduleCell: {
    backgroundColor: SYSTEM_COLORS.abyss,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    padding: SYSTEM_SPACING.sm + 4,
    gap: 6,
  },
  moduleCellHalf: {
    flexBasis: "47%",
    flexGrow: 1,
  },
  moduleCellFull: {
    width: "100%",
  },
  moduleTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
  },
  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SYSTEM_SPACING.sm,
  },
  quickBtn: {
    flexGrow: 1,
    minWidth: "46%",
  },
});
