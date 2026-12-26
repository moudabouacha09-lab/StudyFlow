import { useRouter, type Href } from "expo-router";
import { fetch as expoFetch } from "expo/fetch";
import React, { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Switch, TextInput, View } from "react-native";

import { useSystemArchitect } from "@/app/context/system-architect-context";
import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import { SystemButton, SystemText, SystemWindow } from "@/components/system";
import {
  MAX_FONT_SCALE,
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_FONTS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import {
  clearArchitectKeys,
  loadArchitectKeys,
  maskApiKey,
  saveArchitectKeys,
} from "@/lib/architect-key-storage";
import { testGeminiKey } from "@/lib/architect-agent";
import { ARCHITECT_CONFIG } from "@/lib/balance";
import {
  DEFAULT_SYSTEM_SETTINGS,
  SFX_VOLUME_PRESETS,
} from "@/lib/settings-model";
import { playSystemFeedback } from "@/lib/system-feedback";
import { createDefaultSystemSaveV2 } from "@/lib/save-schema";
import {
  DEFAULT_SUPABASE_URL,
  DEFAULT_SYNC_ID,
  getSupabaseSyncConfig,
  pullSave,
  pushSave,
  saveSupabaseSyncConfig,
} from "@/lib/supabase-sync";
import { getLastNezuCommandStatus } from "@/lib/nezu-commands";
import { BackupRestorePanel } from "./BackupRestorePanel";
import { ConsoleSyncPanel } from "./ConsoleSyncPanel";
import { GatekeeperPanel } from "./GatekeeperPanel";

function ToggleRow({
  label,
  description,
  value,
  disabled,
  onValueChange,
}: {
  label: string;
  description: string;
  value: boolean;
  disabled?: boolean;
  onValueChange: (next: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleCopy}>
        <SystemText
          variant="body"
          weight="semibold"
          color={disabled ? SYSTEM_COLORS.text2 : SYSTEM_COLORS.text1}
        >
          {label}
        </SystemText>
        <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
          {description}
        </SystemText>
      </View>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{ false: SYSTEM_COLORS.abyss, true: SYSTEM_COLORS.cyanDim }}
        thumbColor={value ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
      />
    </View>
  );
}

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

type ArsenalSettingsSectionProps = {
  onNotice: (message: string) => void;
};

export function ArsenalSettingsSection({ onNotice }: ArsenalSettingsSectionProps) {
  const router = useRouter();
  const { save, semester, applyRestoredSaveAndSemester } = useSystemHunter();
  const [confirmReset, setConfirmReset] = useState(false);
  const { settings, updateSettings, systemReduceMotion, triggerFeedback } =
    useSystemSettings();
  const {
    quotaState,
    notificationStatus,
    scheduledPlan,
    refreshKeyStatus,
    rebuildNotificationsNow,
    sendTestNotification,
  } = useSystemArchitect();

  const [storedPrimary, setStoredPrimary] = useState<string | null>(null);
  const [storedFallback, setStoredFallback] = useState<string | null>(null);
  const [primaryInput, setPrimaryInput] = useState("");
  const [fallbackInput, setFallbackInput] = useState("");
  const [modelInput, setModelInput] = useState(settings.architectModelId);
  const [savingKeys, setSavingKeys] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [keyTestResult, setKeyTestResult] = useState<string | null>(null);
  const [syncUrl, setSyncUrl] = useState(DEFAULT_SUPABASE_URL);
  const [syncKeyInput, setSyncKeyInput] = useState("");
  const [syncKeySet, setSyncKeySet] = useState(false);
  const [syncId, setSyncId] = useState(DEFAULT_SYNC_ID);
  const [syncStatus, setSyncStatus] = useState("Not synced yet this session.");
  const [syncBusy, setSyncBusy] = useState(false);
  const [confirmPull, setConfirmPull] = useState(false);
  const [nezuStatus, setNezuStatus] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getLastNezuCommandStatus().then(setNezuStatus);
    void getSupabaseSyncConfig().then((config) => {
      if (active) {
        setSyncUrl(config.url);
        setSyncId(config.syncId);
        setSyncKeySet(Boolean(config.anonKey));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const persistSyncConfig = async () => {
    const existing = await getSupabaseSyncConfig();
    const saved = await saveSupabaseSyncConfig({
      url: syncUrl,
      anonKey: syncKeyInput.trim() || existing.anonKey,
      syncId,
    });
    setSyncKeySet(Boolean(saved.anonKey));
    setSyncKeyInput("");
    return saved;
  };

  const handleSyncAction = async (action: "save" | "push" | "pull") => {
    setSyncBusy(true);
    try {
      const config = await persistSyncConfig();
      if (action === "save") {
        setSyncStatus("Supabase config saved.");
        onNotice("Supabase sync config saved.");
      } else if (action === "push") {
        if (!save) throw new Error("No local save loaded yet.");
        await pushSave(save, config);
        setSyncStatus(`Pushed ${new Date().toLocaleTimeString()}.`);
        onNotice("Save pushed to Supabase.");
      } else {
        const remote = await pullSave(config);
        if (!remote) {
          setSyncStatus("No remote save found for this Sync ID.");
        } else {
          await applyRestoredSaveAndSemester(remote.save, semester);
          setSyncStatus(`Pulled ${new Date().toLocaleTimeString()}.`);
          onNotice("Save pulled from Supabase.");
        }
      }
      triggerFeedback("confirm");
    } catch (error) {
      setSyncStatus(error instanceof Error ? error.message : "Sync failed.");
    } finally {
      setSyncBusy(false);
      setConfirmPull(false);
    }
  };

  useEffect(() => {
    setModelInput(settings.architectModelId);
  }, [settings.architectModelId]);

  useEffect(() => {
    let active = true;
    void loadArchitectKeys().then((keys) => {
      if (active) {
        setStoredPrimary(keys.primaryKey);
        setStoredFallback(keys.fallbackKey);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleTestKey = async () => {
    setTestingKey(true);
    setKeyTestResult(null);
    try {
      const result = await testGeminiKey({
        apiKey: primaryInput.trim() || storedPrimary || "",
        modelId: modelInput.trim() || settings.architectModelId,
        fetchImpl: expoFetch as unknown as typeof globalThis.fetch,
      });
      setKeyTestResult(result.message);
      triggerFeedback(result.ok ? "confirm" : "tap");
    } catch (error) {
      setKeyTestResult(error instanceof Error ? error.message : "Key test failed.");
    } finally {
      setTestingKey(false);
    }
  };

  const stepHour = (
    field: "quietHoursStartHour" | "quietHoursEndHour" | "dailyReminderHour",
    delta: -1 | 1,
  ) => {
    const next = (settings[field] + delta + 24) % 24;
    triggerFeedback("tap");
    updateSettings({ [field]: next });
  };

  const handleSaveKeys = async () => {
    setSavingKeys(true);
    try {
      const ok = await saveArchitectKeys({
        primaryKey: primaryInput.trim() ? primaryInput.trim() : undefined,
        fallbackKey: fallbackInput.trim() ? fallbackInput.trim() : undefined,
      });
      if (!ok) {
        onNotice("SecureStore is unavailable on web. Set keys on Android/iOS.");
        return;
      }
      const fresh = await loadArchitectKeys();
      setStoredPrimary(fresh.primaryKey);
      setStoredFallback(fresh.fallbackKey);
      setPrimaryInput("");
      setFallbackInput("");
      await refreshKeyStatus();
      triggerFeedback("confirm");
      onNotice("Architect keys saved to SecureStore (excluded from backups).");
    } finally {
      setSavingKeys(false);
    }
  };

  const handleClearKeys = async () => {
    await clearArchitectKeys();
    setStoredPrimary(null);
    setStoredFallback(null);
    setPrimaryInput("");
    setFallbackInput("");
    await refreshKeyStatus();
    triggerFeedback("tap");
    onNotice("Architect keys cleared from SecureStore.");
  };

  return (
    <View style={styles.container}>
      <SystemWindow tone="azure" title="System Preferences">
        <View style={styles.togglesList}>
          <ToggleRow
            label="Ultra Battery Saver"
            description="Disables animations, sounds, and haptics."
            value={settings.ultraBatterySaver}
            onValueChange={(next) => updateSettings({ ultraBatterySaver: next })}
          />
          <View style={styles.divider} />
          <ToggleRow
            label="Sound effects"
            description="Respects phone silent mode. Subtle click on taps; System chime on messages, rewards & level-up."
            value={settings.soundEnabled && settings.sfxVolume > 0 && !settings.ultraBatterySaver}
            disabled={settings.ultraBatterySaver}
            onValueChange={(next) =>
              updateSettings(
                next
                  ? {
                      soundEnabled: true,
                      sfxVolume:
                        settings.sfxVolume > 0
                          ? settings.sfxVolume
                          : DEFAULT_SYSTEM_SETTINGS.sfxVolume,
                    }
                  : { soundEnabled: false },
              )
            }
          />
          <View style={styles.volumeBlock}>
            <View style={styles.volumeHeader}>
              <SystemText
                variant="caption"
                color={
                  settings.ultraBatterySaver
                    ? SYSTEM_COLORS.text2
                    : SYSTEM_COLORS.text1
                }
              >
                SFX volume
              </SystemText>
              <SystemText
                variant="caption"
                role="display"
                weight="bold"
                color={
                  settings.ultraBatterySaver || !settings.soundEnabled || settings.sfxVolume === 0
                    ? SYSTEM_COLORS.text2
                    : SYSTEM_COLORS.cyan
                }
                tabular
              >
                {settings.ultraBatterySaver || !settings.soundEnabled
                  ? "0%"
                  : `${Math.round(settings.sfxVolume * 100)}%`}
              </SystemText>
            </View>
            <View style={styles.modeRow}>
              {SFX_VOLUME_PRESETS.map((preset) => {
                const effectiveVol = settings.soundEnabled ? settings.sfxVolume : 0;
                const active =
                  !settings.ultraBatterySaver &&
                  (preset.value === 0
                    ? effectiveVol === 0
                    : Math.abs(effectiveVol - preset.value) < 0.05);
                return (
                  <Pressable
                    key={preset.id}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: active,
                      disabled: settings.ultraBatterySaver,
                    }}
                    accessibilityLabel={`SFX volume ${preset.label}`}
                    disabled={settings.ultraBatterySaver}
                    onPress={() => {
                      if (preset.value === 0) {
                        updateSettings({ soundEnabled: false, sfxVolume: 0 });
                        return;
                      }
                      updateSettings({
                        soundEnabled: true,
                        sfxVolume: preset.value,
                      });
                      void playSystemFeedback("tap", {
                        soundEnabled: true,
                        sfxVolume: preset.value,
                        hapticsEnabled: settings.hapticsEnabled,
                        ultraBatterySaver: settings.ultraBatterySaver,
                      });
                    }}
                    style={[
                      styles.modeBtn,
                      active ? styles.modeBtnActive : null,
                      settings.ultraBatterySaver ? styles.disabledControl : null,
                    ]}
                  >
                    <SystemText
                      variant="caption"
                      role="display"
                      weight="bold"
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.15}
                      color={
                        settings.ultraBatterySaver
                          ? SYSTEM_COLORS.text3
                          : active
                            ? SYSTEM_COLORS.cyan
                            : SYSTEM_COLORS.text2
                      }
                    >
                      {preset.label}
                    </SystemText>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={styles.divider} />
          <ToggleRow
            label="Haptics"
            description="Tactile feedback on presses and completions."
            value={settings.hapticsEnabled && !settings.ultraBatterySaver}
            disabled={settings.ultraBatterySaver}
            onValueChange={(next) => updateSettings({ hapticsEnabled: next })}
          />
          <View style={styles.divider} />
          <ToggleRow
            label="Reduce motion"
            description={
              systemReduceMotion
                ? "System reduce-motion is enabled on device."
                : "Skip window unfold, button scanlines, and ARISE motion."
            }
            value={settings.reduceMotion || systemReduceMotion}
            disabled={systemReduceMotion}
            onValueChange={(next) => updateSettings({ reduceMotion: next })}
          />
          <View style={styles.divider} />
          <ToggleRow
            label="Strict Mode default"
            description="Fails active gates after 60 s away unless toggled off."
            value={settings.strictModeDefault}
            onValueChange={(next) => updateSettings({ strictModeDefault: next })}
          />
        </View>
      </SystemWindow>

      <GatekeeperPanel onNotice={onNotice} />

      <SystemWindow tone="azure" title="Notifications & Quiet Hours">
        <View style={styles.togglesList}>
          <ToggleRow
            label="Local reminders"
            description="Rolling 48 h schedule: daily quest, penalty, exam raids (7/3/1d), and custom reminders."
            value={settings.notificationsEnabled}
            onValueChange={(next) => {
              updateSettings({ notificationsEnabled: next });
              if (next) {
                void rebuildNotificationsNow({ requestPermission: true });
              }
            }}
          />
          <View style={styles.divider} />
          <View style={styles.hourBlock}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              Daily quest reminder time (local)
            </SystemText>
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Daily reminder earlier"
                onPress={() => stepHour("dailyReminderHour", -1)}
                style={styles.stepBtn}
              >
                <SystemText variant="heading" weight="bold">−</SystemText>
              </Pressable>
              <SystemText variant="body" role="display" weight="bold" tabular>
                {formatHour(settings.dailyReminderHour)}
              </SystemText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Daily reminder later"
                onPress={() => stepHour("dailyReminderHour", 1)}
                style={styles.stepBtn}
              >
                <SystemText variant="heading" weight="bold">+</SystemText>
              </Pressable>
            </View>
          </View>
          <View style={styles.divider} />
          <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
            {`Permission: ${notificationStatus.permission} · Scheduled: ${notificationStatus.scheduledCount} / ${scheduledPlan?.notifications.length ?? 0} planned (48 h)`}
          </SystemText>
          <View style={styles.btnRow}>
            <SystemButton
              label="Sync 48 h Reminders"
              variant="secondary"
              style={styles.flexBtn}
              onPress={() => {
                void rebuildNotificationsNow({ requestPermission: true }).then((res) => {
                  onNotice(res.message);
                });
              }}
            />
            <SystemButton
              label="Test (5s)"
              variant="secondary"
              style={styles.flexBtn}
              onPress={() => {
                void sendTestNotification().then((res) => {
                  onNotice(res.message);
                });
              }}
            />
          </View>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            Optional server push arrives with the Prompt 7 encrypted relay.
          </SystemText>
          <View style={styles.divider} />
          <ToggleRow
            label="Quiet hours"
            description="Default 23:00–07:00. Active gate end alarms always ring."
            value={settings.quietHoursEnabled}
            onValueChange={(next) => updateSettings({ quietHoursEnabled: next })}
          />
          <View style={styles.hourRow}>
            <View style={styles.hourBlock}>
              <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                Start
              </SystemText>
              <View style={styles.stepper}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Quiet hours start earlier"
                  onPress={() => stepHour("quietHoursStartHour", -1)}
                  style={styles.stepBtn}
                >
                  <SystemText variant="heading" weight="bold">−</SystemText>
                </Pressable>
                <SystemText variant="body" role="display" weight="bold" tabular>
                  {formatHour(settings.quietHoursStartHour)}
                </SystemText>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Quiet hours start later"
                  onPress={() => stepHour("quietHoursStartHour", 1)}
                  style={styles.stepBtn}
                >
                  <SystemText variant="heading" weight="bold">+</SystemText>
                </Pressable>
              </View>
            </View>
            <View style={styles.hourBlock}>
              <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                End
              </SystemText>
              <View style={styles.stepper}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Quiet hours end earlier"
                  onPress={() => stepHour("quietHoursEndHour", -1)}
                  style={styles.stepBtn}
                >
                  <SystemText variant="heading" weight="bold">−</SystemText>
                </Pressable>
                <SystemText variant="body" role="display" weight="bold" tabular>
                  {formatHour(settings.quietHoursEndHour)}
                </SystemText>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Quiet hours end later"
                  onPress={() => stepHour("quietHoursEndHour", 1)}
                  style={styles.stepBtn}
                >
                  <SystemText variant="heading" weight="bold">+</SystemText>
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </SystemWindow>

      <SystemWindow tone="cyan" title="Architect Key & Mode (SecureStore)">
        <View style={styles.togglesList}>
          <View style={styles.modeRow}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: settings.architectMode === "confirm" }}
              onPress={() => {
                triggerFeedback("tab_change");
                updateSettings({ architectMode: "confirm" });
              }}
              style={[
                styles.modeBtn,
                settings.architectMode === "confirm" ? styles.modeBtnActive : null,
              ]}
            >
              <SystemText
                variant="caption"
                role="display"
                weight="bold"
                color={
                  settings.architectMode === "confirm"
                    ? SYSTEM_COLORS.cyan
                    : SYSTEM_COLORS.text2
                }
              >
                CONFIRM (DEFAULT)
              </SystemText>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: settings.architectMode === "autonomy" }}
              onPress={() => {
                triggerFeedback("tab_change");
                updateSettings({ architectMode: "autonomy" });
              }}
              style={[
                styles.modeBtn,
                settings.architectMode === "autonomy" ? styles.modeBtnActive : null,
              ]}
            >
              <SystemText
                variant="caption"
                role="display"
                weight="bold"
                color={
                  settings.architectMode === "autonomy"
                    ? SYSTEM_COLORS.cyan
                    : SYSTEM_COLORS.text2
                }
              >
                AUTONOMY
              </SystemText>
            </Pressable>
          </View>

          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            {`Stored in expo-secure-store only — never saved to backups, AsyncStorage, or logs. Primary: ${maskApiKey(storedPrimary)} · Failover: ${maskApiKey(storedFallback)}`}
          </SystemText>

          {Platform.OS === "web" ? (
            <SystemText variant="caption" color={SYSTEM_COLORS.gold}>
              SecureStore is not available on web. Enter Gemini API keys on your phone.
            </SystemText>
          ) : (
            <>
              <TextInput
                value={primaryInput}
                onChangeText={setPrimaryInput}
                placeholder="Primary Gemini API key"
                placeholderTextColor={SYSTEM_COLORS.text3}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={styles.input}
              />
              <TextInput
                value={fallbackInput}
                onChangeText={setFallbackInput}
                placeholder="Optional failover key (different paid project)"
                placeholderTextColor={SYSTEM_COLORS.text3}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={styles.input}
              />
              <View style={styles.btnRow}>
                <SystemButton
                  label="Save keys"
                  variant="primary"
                  loading={savingKeys}
                  disabled={!primaryInput.trim() && !fallbackInput.trim()}
                  onPress={() => void handleSaveKeys()}
                  style={styles.flexBtn}
                />
                <SystemButton
                  label="Clear keys"
                  variant="secondary"
                  disabled={!storedPrimary && !storedFallback}
                  onPress={() => void handleClearKeys()}
                  style={styles.flexBtn}
                />
              </View>
            </>
          )}
          <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
            {`Model: ${settings.architectModelId} · Requests today: ${quotaState.requestsToday}/${ARCHITECT_CONFIG.maxLocalRequestsPerDay}`}
          </SystemText>
          <TextInput
            value={modelInput}
            onChangeText={setModelInput}
            placeholder={ARCHITECT_CONFIG.defaultModelId}
            placeholderTextColor={SYSTEM_COLORS.text3}
            autoCapitalize="none"
            autoCorrect={false}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={styles.input}
          />
          <View style={styles.btnRow}>
            <SystemButton
              label="Save model ID"
              variant="secondary"
              disabled={!modelInput.trim() || modelInput.trim() === settings.architectModelId}
              style={styles.flexBtn}
              onPress={() => {
                updateSettings({ architectModelId: modelInput.trim() });
                triggerFeedback("confirm");
                onNotice(`Architect model updated to ${modelInput.trim()}.`);
              }}
            />
            <SystemButton
              label="Reset default"
              variant="secondary"
              disabled={settings.architectModelId === ARCHITECT_CONFIG.defaultModelId}
              style={styles.flexBtn}
              onPress={() => {
                setModelInput(ARCHITECT_CONFIG.defaultModelId);
                updateSettings({ architectModelId: ARCHITECT_CONFIG.defaultModelId });
                onNotice(`Reset model to ${ARCHITECT_CONFIG.defaultModelId}.`);
              }}
            />
          </View>
          <SystemButton
            label="Test Gemini key"
            variant="primary"
            fullWidth
            loading={testingKey}
            disabled={testingKey || (!primaryInput.trim() && !storedPrimary)}
            onPress={() => void handleTestKey()}
          />
          {keyTestResult ? (
            <SystemText variant="caption" color={SYSTEM_COLORS.gold}>
              {keyTestResult}
            </SystemText>
          ) : null}
          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            On Google&apos;s free tier, prompts and replies may be used to improve products and reviewed by people. Secondary key is failover only (never used to bypass 429 limits).
          </SystemText>
        </View>
      </SystemWindow>

      <SystemWindow tone={semester.verified ? "emerald" : "gold"} title="Curriculum & Grading (S1)">
        <View style={styles.togglesList}>
          <SystemText variant="body" weight="semibold">
            {`${semester.id} · ${semester.modules.length} module(s)`}
          </SystemText>
          <SystemText variant="caption" color={semester.verified ? SYSTEM_COLORS.emerald : SYSTEM_COLORS.gold}>
            {semester.verified ? "Verified against official course sheet" : "Unverified NHSAST S1 seed (null coefficients/weights)"}
          </SystemText>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
            {`Pass mark: ${semester.passMark}/20 · Eliminatory mark: ${
              semester.eliminatoryMark !== null ? `${semester.eliminatoryMark}/20` : "none (null)"
            }`}
          </SystemText>
          <SystemButton
            label="Edit Curriculum & Modules"
            icon="book-edit-outline"
            variant="secondary"
            fullWidth
            onPress={() => {
              router.push("/(tabs)/space?section=curriculum" as Href);
            }}
          />
        </View>
      </SystemWindow>

      <SystemWindow tone="cyan" title="Supabase Sync">
        <View style={styles.togglesList}>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            {`Auto-push after changes, auto-pull on start if remote is newer. Anon/publishable key only — never service_role. Key: ${syncKeySet ? "set" : "not set"}`}
          </SystemText>
          <TextInput
            value={syncUrl}
            onChangeText={setSyncUrl}
            placeholder={DEFAULT_SUPABASE_URL}
            placeholderTextColor={SYSTEM_COLORS.text3}
            autoCapitalize="none"
            autoCorrect={false}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={styles.input}
          />
          <TextInput
            value={syncKeyInput}
            onChangeText={setSyncKeyInput}
            placeholder={syncKeySet ? "Anon key saved — paste to replace" : "Anon / publishable key"}
            placeholderTextColor={SYSTEM_COLORS.text3}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={styles.input}
          />
          <TextInput
            value={syncId}
            onChangeText={setSyncId}
            placeholder={DEFAULT_SYNC_ID}
            placeholderTextColor={SYSTEM_COLORS.text3}
            autoCapitalize="none"
            autoCorrect={false}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={styles.input}
          />
          <View style={styles.btnRow}>
            <SystemButton
              label="Save Config"
              variant="secondary"
              loading={syncBusy}
              onPress={() => void handleSyncAction("save")}
              style={styles.flexBtn}
            />
            <SystemButton
              label="Push Now"
              variant="primary"
              loading={syncBusy}
              disabled={!save}
              onPress={() => void handleSyncAction("push")}
              style={styles.flexBtn}
            />
            <SystemButton
              label={confirmPull ? "Tap again: overwrite local" : "Pull Now"}
              variant="secondary"
              loading={syncBusy}
              onPress={() => {
                if (!confirmPull) {
                  setConfirmPull(true);
                  return;
                }
                void handleSyncAction("pull");
              }}
              style={styles.flexBtn}
            />
          </View>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            {syncStatus}
          </SystemText>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            {`Nezu remote control: polls every 60s while app is open. Last command: ${nezuStatus ?? "none yet"}`}
          </SystemText>
        </View>
      </SystemWindow>

      <ConsoleSyncPanel onNotice={onNotice} />

      
      <SystemWindow tone="crimson" title="Reset Progress">
        <View style={styles.togglesList}>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            Reset to Day 1 seed (Lv5, 780 XP, 350 gold, Kasaka, 13 weapons). Current progress is erased.
          </SystemText>
          <SystemButton
            label={confirmReset ? "Tap again to confirm reset" : "Reset Progress"}
            icon="restart"
            variant="secondary"
            fullWidth
            onPress={async () => {
              if (!confirmReset) { setConfirmReset(true); return; }
              await applyRestoredSaveAndSemester(createDefaultSystemSaveV2(), semester);
              setConfirmReset(false);
              onNotice("Progress reset to Day 1 seed.");
            }}
          />
        </View>
      </SystemWindow>

      <BackupRestorePanel onNotice={onNotice} />

      <SystemButton
        label="Open Component Gallery"
        icon="view-grid-outline"
        variant="secondary"
        fullWidth
        onPress={() => {
          router.push("/dev/gallery" as Href);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SYSTEM_SPACING.md,
  },
  togglesList: {
    gap: SYSTEM_SPACING.sm,
  },
  toggleRow: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  toggleCopy: {
    flex: 1,
    gap: 2,
  },
  divider: {
    height: 1,
    backgroundColor: SYSTEM_COLORS.divider,
  },
  hourRow: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.md,
    flexWrap: "wrap",
    paddingTop: SYSTEM_SPACING.xs,
  },
  hourBlock: {
    gap: 4,
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
  },
  stepBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  volumeBlock: {
    gap: 6,
    paddingBottom: SYSTEM_SPACING.xs,
  },
  volumeHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  disabledControl: {
    opacity: 0.5,
  },
  modeRow: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
  },
  modeBtn: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SYSTEM_SPACING.xs,
  },
  modeBtnActive: {
    borderBottomWidth: 2,
    borderBottomColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  input: {
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    color: SYSTEM_COLORS.text1,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    fontFamily: SYSTEM_FONTS.bodyRegular,
    fontSize: 15,
  },
  btnRow: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
  },
  flexBtn: {
    flex: 1,
  },
});
