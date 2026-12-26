import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useMemo, useState } from "react";
import {
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useSystemGatekeeper } from "@/app/context/system-gatekeeper-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  ConfirmSheet,
  SystemButton,
  SystemText,
  SystemWindow,
} from "@/components/system";
import {
  MAX_FONT_SCALE,
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_FONTS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import { GATEKEEPER_BALANCE } from "@/lib/balance";
import {
  getInstalledLaunchableApps,
  type NativeInstalledApp,
  type NativePermissionTarget,
} from "@/lib/gatekeeper-native";
import type { GatekeeperMode, GatekeeperPassCostMode } from "@/lib/save-schema";

const MODE_OPTIONS: Array<{ id: GatekeeperMode; label: string }> = [
  { id: "off", label: "OFF" },
  { id: "blocklist", label: "BLOCKLIST" },
  { id: "allowlist", label: "ALLOWLIST" },
];

const COST_OPTIONS: Array<{ id: GatekeeperPassCostMode; label: string }> = [
  { id: "gold", label: "GOLD" },
  { id: "xp", label: "XP" },
  { id: "micro_quest", label: "15m QUEST" },
];

const LIMIT_PRESETS = [0, 5, 10, 15, 30, 60] as const;

type PermissionRow = {
  id: NativePermissionTarget;
  label: string;
  description: string;
  granted: boolean;
  showRestrictedHint?: boolean;
};

type GatekeeperPanelProps = {
  onNotice: (message: string) => void;
};

export function GatekeeperPanel({ onNotice }: GatekeeperPanelProps) {
  const { triggerFeedback } = useSystemSettings();
  const {
    state,
    permissions,
    diagnostics,
    nativeAvailable,
    refreshPermissions,
    openPermissionSetting,
    testLockScreen,
    setMode,
    setAllowlistOnlyDuringGate,
    setCostMode,
    setDeviceAdminOptIn,
    toggleBlockedApp,
    updateBlockedApp,
    toggleAllowedApp,
  } = useSystemGatekeeper();

  const [pickerVisible, setPickerVisible] = useState(false);
  const [apps, setApps] = useState<NativeInstalledApp[]>([]);
  const [loadingApps, setLoadingApps] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmDeviceAdmin, setConfirmDeviceAdmin] = useState(false);

  const isAndroid = Platform.OS === "android";

  const permissionRows: PermissionRow[] = useMemo(
    () => [
      {
        id: "accessibility",
        label: "Accessibility Service",
        description:
          "Required instant trigger for foreground app detection. Reads package names only — never screen text.",
        granted: permissions.accessibility,
        showRestrictedHint: !permissions.accessibility,
      },
      {
        id: "usageAccess",
        label: "Usage Access",
        description: "Reads today's per-app foreground minutes for daily limits.",
        granted: permissions.usageAccess,
      },
      {
        id: "overlay",
        label: "Display Over Other Apps",
        description: "Fallback lock shield if OEM ROM delays Lock Activity launch.",
        granted: permissions.overlay,
      },
      {
        id: "batteryOptimization",
        label: "Battery Optimization Exempt",
        description: "Prevents realme UI / Android from killing the Gatekeeper service.",
        granted: permissions.batteryOptimizationExempt,
      },
      {
        id: "notifications",
        label: "Notifications",
        description: "Shows Gatekeeper & Gate reminder alerts.",
        granted: permissions.notifications,
      },
    ],
    [permissions],
  );

  const readyCount = permissionRows.filter((r) => r.granted).length;
  const nextMissing = permissionRows.find((r) => !r.granted) ?? null;

  const openPicker = async () => {
    setPickerVisible(true);
    setSearchQuery("");
    if (!nativeAvailable) {
      return;
    }
    setLoadingApps(true);
    try {
      const list = await getInstalledLaunchableApps();
      setApps(list);
    } finally {
      setLoadingApps(false);
    }
  };

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) =>
        a.label.toLowerCase().includes(q) || a.packageName.toLowerCase().includes(q),
    );
  }, [apps, searchQuery]);

  const activePassList = Object.values(state.activePasses).filter(
    (p) => p.expiresAt > Date.now(),
  );
  const manualLockList = Object.values(state.manualLocks).filter(
    (l) => l.lockedUntil > Date.now(),
  );

  const blockedByPkg = useMemo(
    () => new Map(state.blocklist.map((b) => [b.packageName, b])),
    [state.blocklist],
  );
  const allowSet = useMemo(() => new Set(state.allowlist), [state.allowlist]);

  return (
    <SystemWindow tone={state.mode === "off" ? "azure" : "cyan"} title="Gatekeeper App-Lock">
      <View style={styles.body}>
        {!isAndroid ? (
          <View style={styles.noticeBox}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              Native Android enforcement runs on Android devices only. iOS requires Apple Family Controls entitlement (out of scope). You can still edit blocklist/mode rules here to sync to Android.
            </SystemText>
          </View>
        ) : !nativeAvailable ? (
          <View style={styles.noticeBox}>
            <SystemText variant="caption" color={SYSTEM_COLORS.crimson}>
              Native module SystemGatekeeper is not linked in this build. Install the rebuilt APK produced by GitHub Actions / prebuild.
            </SystemText>
          </View>
        ) : null}

        {/* Mode toggle */}
        <View style={styles.section}>
          <SystemText variant="caption" role="display" weight="bold" color={SYSTEM_COLORS.text2}>
            MODE
          </SystemText>
          <View style={styles.segmentedRow}>
            {MODE_OPTIONS.map((opt) => {
              const active = state.mode === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    triggerFeedback("tap");
                    void setMode(opt.id);
                    onNotice(`Gatekeeper mode set to ${opt.label}.`);
                  }}
                  style={[styles.segmentBtn, active ? styles.segmentBtnActive : null]}
                >
                  <SystemText
                    variant="caption"
                    role="display"
                    weight="bold"
                    color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                  >
                    {opt.label}
                  </SystemText>
                </Pressable>
              );
            })}
          </View>
          {state.mode === "allowlist" ? (
            <View style={styles.inlineToggle}>
              <View style={styles.inlineToggleCopy}>
                <SystemText variant="body" weight="semibold">
                  Allowlist during Gate only
                </SystemText>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  Off = always lock non-approved apps. On = only during active Gate focus sessions.
                </SystemText>
              </View>
              <Switch
                value={state.allowlistOnlyDuringGate}
                onValueChange={(next) => {
                  triggerFeedback("tap");
                  void setAllowlistOnlyDuringGate(next);
                }}
                trackColor={{ false: SYSTEM_COLORS.abyss, true: SYSTEM_COLORS.cyanDim }}
                thumbColor={
                  state.allowlistOnlyDuringGate ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2
                }
              />
            </View>
          ) : null}
        </View>

        {/* Telemetry strip */}
        <View style={styles.statsStrip}>
          <View style={styles.statCell}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              HOLDS
            </SystemText>
            <SystemText variant="heading" weight="bold" color={SYSTEM_COLORS.cyan} tabular>
              {String(state.today.holds)}
            </SystemText>
          </View>
          <View style={styles.statCell}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              PASSES
            </SystemText>
            <SystemText variant="heading" weight="bold" color={SYSTEM_COLORS.text1} tabular>
              {`${state.today.passesGranted}/${GATEKEEPER_BALANCE.maxTotalPassesPerDay}`}
            </SystemText>
          </View>
          <View style={styles.statCell}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              BLOCKS
            </SystemText>
            <SystemText variant="heading" weight="bold" color={SYSTEM_COLORS.text1} tabular>
              {String(state.today.checkIns)}
            </SystemText>
          </View>
          <View style={styles.statCell}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              STREAK
            </SystemText>
            <SystemText variant="heading" weight="bold" color={SYSTEM_COLORS.emerald} tabular>
              {`${state.disciplineStreak}d`}
            </SystemText>
          </View>
        </View>

        {/* Active passes / Nezu manual locks */}
        {activePassList.length > 0 || manualLockList.length > 0 ? (
          <View style={styles.chipsBox}>
            {activePassList.map((p) => (
              <SystemText
                key={`pass_${p.packageName}`}
                variant="caption"
                color={SYSTEM_COLORS.cyan}
                tabular
              >
                {`PASS: ${p.packageName} until ${new Date(p.expiresAt).toLocaleTimeString()} (${p.grantedBy})`}
              </SystemText>
            ))}
            {manualLockList.map((l) => (
              <SystemText
                key={`lock_${l.packageName}`}
                variant="caption"
                color={SYSTEM_COLORS.crimson}
                tabular
              >
                {`LOCKED: ${l.packageName} until ${new Date(l.lockedUntil).toLocaleTimeString()}`}
              </SystemText>
            ))}
          </View>
        ) : null}

        {/* PASS rules & cost selector */}
        <View style={styles.section}>
          <SystemText variant="caption" role="display" weight="bold" color={SYSTEM_COLORS.text2}>
            PASS COST (DEFAULT: GOLD)
          </SystemText>
          <View style={styles.segmentedRow}>
            {COST_OPTIONS.map((opt) => {
              const active = state.costMode === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    triggerFeedback("tap");
                    void setCostMode(opt.id);
                  }}
                  style={[styles.segmentBtn, active ? styles.segmentBtnActive : null]}
                >
                  <SystemText
                    variant="caption"
                    role="display"
                    weight="bold"
                    color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                  >
                    {opt.label}
                  </SystemText>
                </Pressable>
              );
            })}
          </View>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
            {`Diminishing PASS: ${GATEKEEPER_BALANCE.diminishingPassMinutes.join(" → ")} min · Cooldown: ${GATEKEEPER_BALANCE.cooldownMinutesByGrantIndex.join(" → ")} min · Ceiling: ${GATEKEEPER_BALANCE.maxPassesPerPackagePerDay}/app, ${GATEKEEPER_BALANCE.maxTotalPassesPerDay}/day · ${
              state.costMode === "gold"
                ? `Gold: ${GATEKEEPER_BALANCE.passGoldCostByGrantIndex.join("/")}`
                : state.costMode === "xp"
                  ? `XP: ${GATEKEEPER_BALANCE.passXpCostByGrantIndex.join("/")}`
                  : `Micro-quest: ${GATEKEEPER_BALANCE.passMicroQuestMinutes}m recent session`
            }. AI cannot waive ceilings.`}
          </SystemText>
        </View>

        {/* Permission Onboarding Checklist */}
        {isAndroid ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <SystemText variant="caption" role="display" weight="bold" color={SYSTEM_COLORS.text2}>
                {`PERMISSIONS (${readyCount}/5 READY)`}
              </SystemText>
              <Pressable
                onPress={() => {
                  triggerFeedback("tap");
                  void refreshPermissions();
                }}
              >
                <SystemText variant="caption" color={SYSTEM_COLORS.cyan} weight="bold">
                  Re-check
                </SystemText>
              </Pressable>
            </View>

            {nextMissing ? (
              <SystemButton
                label={`Fix Next: ${nextMissing.label}`}
                icon="shield-alert-outline"
                variant="primary"
                fullWidth
                onPress={() => {
                  void openPermissionSetting(nextMissing.id);
                }}
              />
            ) : (
              <View style={styles.readyBanner}>
                <MaterialCommunityIcons
                  name="shield-check"
                  size={18}
                  color={SYSTEM_COLORS.emerald}
                />
                <SystemText variant="caption" color={SYSTEM_COLORS.emerald} weight="semibold">
                  {diagnostics.serviceConnected
                    ? "All 5 permissions ready · Gatekeeper service active"
                    : "All 5 permissions ready"}
                </SystemText>
              </View>
            )}

            <View style={styles.permList}>
              {permissionRows.map((row) => (
                <View key={row.id} style={styles.permRow}>
                  <MaterialCommunityIcons
                    name={row.granted ? "check-circle" : "alert-circle-outline"}
                    size={20}
                    color={row.granted ? SYSTEM_COLORS.emerald : SYSTEM_COLORS.crimson}
                  />
                  <View style={styles.permCopy}>
                    <SystemText variant="body" weight="semibold">
                      {row.label}
                    </SystemText>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                      {row.description}
                    </SystemText>
                    {row.showRestrictedHint ? (
                      <SystemText variant="caption" color={SYSTEM_COLORS.gold}>
                        Android 13–15 sideloaded APK: if greyed out, open App Info → ⋮ → Allow restricted settings first.
                      </SystemText>
                    ) : null}
                    <View style={styles.permActions}>
                      <Pressable
                        style={styles.miniBtn}
                        onPress={() => void openPermissionSetting(row.id)}
                      >
                        <SystemText variant="caption" color={SYSTEM_COLORS.cyan} weight="bold">
                          {row.granted ? "Open" : "Enable"}
                        </SystemText>
                      </Pressable>
                      {row.showRestrictedHint ? (
                        <Pressable
                          style={styles.miniBtn}
                          onPress={() => void openPermissionSetting("appDetails")}
                        >
                          <SystemText variant="caption" color={SYSTEM_COLORS.text1}>
                            App Info
                          </SystemText>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {/* App picker & current configured apps */}
        <View style={styles.section}>
          <View style={styles.btnRow}>
            <SystemButton
              label={
                state.mode === "allowlist"
                  ? `Manage Allowlist (${state.allowlist.length})`
                  : `Manage Blocklist (${state.blocklist.length})`
              }
              icon="apps"
              variant="primary"
              style={styles.flexBtn}
              onPress={() => void openPicker()}
            />
            {isAndroid ? (
              <SystemButton
                label="Test Lock"
                icon="lock-outline"
                variant="secondary"
                disabled={!nativeAvailable}
                onPress={() => {
                  void testLockScreen("com.instagram.android", "Instagram").then((ok) => {
                    if (!ok) onNotice("Could not launch lock screen preview.");
                  });
                }}
              />
            ) : null}
          </View>

          {state.mode !== "allowlist" && state.blocklist.length > 0 ? (
            <View style={styles.configuredList}>
              {state.blocklist.map((app) => (
                <View key={app.packageName} style={styles.configuredCard}>
                  <View style={styles.configuredTop}>
                    <View style={styles.configuredCopy}>
                      <SystemText variant="body" weight="semibold">
                        {app.label}
                      </SystemText>
                      <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                        {app.packageName}
                      </SystemText>
                    </View>
                    <Pressable
                      onPress={() => void toggleBlockedApp(app.packageName, app.label)}
                      accessibilityLabel={`Remove ${app.label}`}
                    >
                      <MaterialCommunityIcons
                        name="close"
                        size={20}
                        color={SYSTEM_COLORS.crimson}
                      />
                    </Pressable>
                  </View>
                  <View style={styles.presetRow}>
                    {LIMIT_PRESETS.map((mins) => {
                      const active = app.dailyLimitMinutes === mins;
                      return (
                        <Pressable
                          key={mins}
                          onPress={() =>
                            void updateBlockedApp(app.packageName, { dailyLimitMinutes: mins })
                          }
                          style={[styles.presetChip, active ? styles.presetChipActive : null]}
                        >
                          <SystemText
                            variant="caption"
                            color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                            tabular
                          >
                            {mins === 0 ? "Always" : `${mins}m`}
                          </SystemText>
                        </Pressable>
                      );
                    })}
                  </View>
                  <View style={styles.inlineToggle}>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                      Always lock during active Gate
                    </SystemText>
                    <Switch
                      value={app.lockDuringGate}
                      onValueChange={(next) =>
                        void updateBlockedApp(app.packageName, { lockDuringGate: next })
                      }
                      trackColor={{ false: SYSTEM_COLORS.abyss, true: SYSTEM_COLORS.cyanDim }}
                      thumbColor={app.lockDuringGate ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                    />
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          {state.mode === "allowlist" ? (
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              Protected defaults always allowed: THE SYSTEM, Phone/Emergency, Messages, Clock, Maps, Camera, Settings, Keyboard, Launcher, and common Authenticators. User allowlist extras: {state.allowlist.length}.
            </SystemText>
          ) : null}
        </View>

        {/* Optional Device Admin uninstall guard */}
        {isAndroid ? (
          <View style={styles.section}>
            <SystemButton
              label={
                permissions.deviceAdmin
                  ? "Uninstall Guard: Active (Tap to Disable)"
                  : "Enable Optional Uninstall Guard (Device Admin)"
              }
              icon="shield-lock-outline"
              variant="secondary"
              fullWidth
              disabled={!nativeAvailable}
              onPress={() => {
                if (permissions.deviceAdmin) {
                  void (async () => {
                    await openPermissionSetting("disableDeviceAdmin");
                    await setDeviceAdminOptIn(false);
                    await refreshPermissions();
                    onNotice("Uninstall Guard disabled.");
                  })();
                  return;
                }
                setConfirmDeviceAdmin(true);
              }}
            />
          </View>
        ) : null}

        {/* Honest limits footer */}
        <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
          Honest limit: Android cannot truly block force-stop, uninstall, or Safe Mode without Device Owner. This is strong friction, not prison. Personal sideloaded APK only.
        </SystemText>
      </View>

      {/* Installed Launchable Apps Picker Modal */}
      <Modal
        visible={pickerVisible}
        animationType="slide"
        onRequestClose={() => setPickerVisible(false)}
      >
        <SafeAreaView style={styles.modalScreen} edges={["top", "bottom"]}>
          <View style={styles.modalHeader}>
            <SystemText variant="heading" weight="bold">
              {state.mode === "allowlist" ? "Select Allowed Apps" : "Select Blocked Apps"}
            </SystemText>
            <SystemButton
              label="Done"
              variant="primary"
              onPress={() => setPickerVisible(false)}
            />
          </View>

          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search app name or package..."
            placeholderTextColor={SYSTEM_COLORS.text3}
            autoCapitalize="none"
            autoCorrect={false}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={styles.searchInput}
          />

          {!nativeAvailable ? (
            <View style={styles.modalEmpty}>
              <SystemText variant="body" color={SYSTEM_COLORS.text2}>
                App enumeration requires the Android native Gatekeeper module.
              </SystemText>
            </View>
          ) : loadingApps ? (
            <View style={styles.modalEmpty}>
              <SystemText variant="body" color={SYSTEM_COLORS.cyan}>
                Loading installed launchable apps...
              </SystemText>
            </View>
          ) : (
            <FlatList
              data={filteredApps}
              keyExtractor={(item) => item.packageName}
              contentContainerStyle={styles.appList}
              renderItem={({ item }) => {
                const isAllowMode = state.mode === "allowlist";
                const checked = isAllowMode
                  ? item.isDefaultSafe || allowSet.has(item.packageName)
                  : blockedByPkg.has(item.packageName);
                const disabled = isAllowMode && item.isDefaultSafe;

                return (
                  <Pressable
                    disabled={disabled}
                    onPress={() => {
                      triggerFeedback("tap");
                      if (isAllowMode) {
                        void toggleAllowedApp(item.packageName);
                      } else {
                        void toggleBlockedApp(item.packageName, item.label);
                      }
                    }}
                    style={[styles.appRow, checked ? styles.appRowSelected : null]}
                  >
                    {item.iconBase64 ? (
                      <Image source={{ uri: item.iconBase64 }} style={styles.appIcon} />
                    ) : (
                      <View style={styles.appIconPlaceholder}>
                        <MaterialCommunityIcons
                          name="application"
                          size={20}
                          color={SYSTEM_COLORS.text2}
                        />
                      </View>
                    )}
                    <View style={styles.appCopy}>
                      <SystemText variant="body" weight="semibold" numberOfLines={1}>
                        {item.label}
                      </SystemText>
                      <SystemText variant="caption" color={SYSTEM_COLORS.text2} numberOfLines={1}>
                        {`${item.packageName}${item.usageTodayMinutes > 0 ? ` · ${item.usageTodayMinutes}m today` : ""}${item.isDefaultSafe ? " · Safe default" : ""}`}
                      </SystemText>
                    </View>
                    <MaterialCommunityIcons
                      name={checked ? "checkbox-marked" : "checkbox-blank-outline"}
                      size={24}
                      color={
                        disabled
                          ? SYSTEM_COLORS.emerald
                          : checked
                            ? SYSTEM_COLORS.cyan
                            : SYSTEM_COLORS.text2
                      }
                    />
                  </Pressable>
                );
              }}
            />
          )}
        </SafeAreaView>
      </Modal>

      <ConfirmSheet
        visible={confirmDeviceAdmin}
        tone="crimson"
        title="Enable Optional Uninstall Guard?"
        message="Adds Device Admin friction before uninstalling THE SYSTEM. Grants ZERO wipe, password, or lock policies. Off by default and can be disabled anytime in Android Settings → Device admin apps."
        confirmLabel="Open Android Prompt"
        cancelLabel="Keep Off"
        onCancel={() => setConfirmDeviceAdmin(false)}
        onConfirm={() => {
          setConfirmDeviceAdmin(false);
          void setDeviceAdminOptIn(true);
          void openPermissionSetting("deviceAdmin");
        }}
      />
    </SystemWindow>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: SYSTEM_SPACING.md,
  },
  noticeBox: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    padding: SYSTEM_SPACING.sm + 2,
  },
  section: {
    gap: SYSTEM_SPACING.sm,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  segmentedRow: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
  },
  segmentBtn: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SYSTEM_SPACING.xs,
  },
  segmentBtnActive: {
    backgroundColor: SYSTEM_COLORS.cyanDim,
    borderBottomWidth: 2,
    borderBottomColor: SYSTEM_COLORS.cyan,
  },
  inlineToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  inlineToggleCopy: {
    flex: 1,
    gap: 2,
  },
  statsStrip: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    paddingVertical: SYSTEM_SPACING.sm,
  },
  statCell: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  chipsBox: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    padding: SYSTEM_SPACING.sm,
    gap: 4,
  },
  readyBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.xs + 2,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.emerald,
    backgroundColor: SYSTEM_COLORS.emeraldDim,
    padding: SYSTEM_SPACING.sm,
  },
  permList: {
    gap: SYSTEM_SPACING.sm,
  },
  permRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SYSTEM_SPACING.sm,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    padding: SYSTEM_SPACING.sm + 2,
  },
  permCopy: {
    flex: 1,
    gap: 3,
  },
  permActions: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
    marginTop: 4,
  },
  miniBtn: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    paddingHorizontal: SYSTEM_SPACING.sm + 2,
    paddingVertical: 6,
  },
  btnRow: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
  },
  flexBtn: {
    flex: 1,
  },
  configuredList: {
    gap: SYSTEM_SPACING.sm,
  },
  configuredCard: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    padding: SYSTEM_SPACING.sm + 2,
    gap: SYSTEM_SPACING.xs + 2,
  },
  configuredTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
  configuredCopy: {
    flex: 1,
  },
  presetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  presetChip: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  presetChipActive: {
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  modalScreen: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.void,
    paddingHorizontal: SYSTEM_SPACING.md,
    gap: SYSTEM_SPACING.sm,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: SYSTEM_SPACING.sm,
    gap: SYSTEM_SPACING.sm,
  },
  searchInput: {
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.azure,
    backgroundColor: SYSTEM_COLORS.abyss,
    color: SYSTEM_COLORS.text1,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    fontFamily: SYSTEM_FONTS.bodyRegular,
    fontSize: 15,
  },
  modalEmpty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: SYSTEM_SPACING.lg,
  },
  appList: {
    paddingVertical: SYSTEM_SPACING.sm,
    gap: 6,
  },
  appRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    padding: SYSTEM_SPACING.sm + 2,
    minHeight: 58,
  },
  appRowSelected: {
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  appIcon: {
    width: 36,
    height: 36,
    borderRadius: 6,
  },
  appIconPlaceholder: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: SYSTEM_COLORS.void,
    alignItems: "center",
    justifyContent: "center",
  },
  appCopy: {
    flex: 1,
    gap: 2,
  },
});
