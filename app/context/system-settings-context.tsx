import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AccessibilityInfo, AppState } from "react-native";

import { SYSTEM_TIMINGS } from "@/constants/system-tokens";
import {
  DEFAULT_SYSTEM_SETTINGS,
  sanitizeSystemSettings,
  type SystemSettings,
} from "@/lib/settings-model";
import {
  playSystemFeedback,
  preloadSystemFeedback,
  type SystemFeedbackCue,
} from "@/lib/system-feedback";

const SETTINGS_STORAGE_KEY = "the_system_settings_v2";

export type { ArchitectMode, SystemSettings } from "@/lib/settings-model";

const DEFAULT_SETTINGS: SystemSettings = DEFAULT_SYSTEM_SETTINGS;

function sanitizeSettings(raw: unknown): SystemSettings {
  return sanitizeSystemSettings(raw);
}

type SystemSettingsContextValue = {
  isReady: boolean;
  settings: SystemSettings;
  systemReduceMotion: boolean;
  isOffline: boolean;
  effectiveReduceMotion: boolean;
  effectiveSoundEnabled: boolean;
  effectiveHapticsEnabled: boolean;
  updateSettings: (patch: Partial<SystemSettings>) => void;
  replaceSettingsFromBackup: (next: SystemSettings) => Promise<void>;
  triggerFeedback: (cue: SystemFeedbackCue) => void;
};

const SystemSettingsContext = createContext<SystemSettingsContextValue | null>(null);

export function SystemSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS);
  const [isReady, setIsReady] = useState(false);
  const [systemReduceMotion, setSystemReduceMotion] = useState(false);
  const [isOffline, setIsOffline] = useState(false);

  const settingsRef = useRef(settings);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const flushSave = useCallback(async () => {
    if (!dirtyRef.current) {
      return;
    }
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    dirtyRef.current = false;
    try {
      await AsyncStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify(settingsRef.current),
      );
    } catch {
      // Keep running offline in memory if storage write fails.
    }
  }, []);

  const scheduleSave = useCallback(() => {
    dirtyRef.current = true;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void flushSave();
    }, SYSTEM_TIMINGS.saveDebounceMs);
  }, [flushSave]);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(SETTINGS_STORAGE_KEY);
        if (raw && mounted) {
          const parsed = JSON.parse(raw) as unknown;
          const sanitized = sanitizeSettings(parsed);
          settingsRef.current = sanitized;
          setSettings(sanitized);
        }
      } catch {
        // Use defaults if unreadable.
      } finally {
        if (mounted) {
          setIsReady(true);
        }
      }
    })();

    return () => {
      mounted = false;
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isReady) {
      return;
    }
    if (settings.soundEnabled && !settings.ultraBatterySaver && settings.sfxVolume > 0) {
      void preloadSystemFeedback();
    }
  }, [isReady, settings.soundEnabled, settings.sfxVolume, settings.ultraBatterySaver]);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setSystemReduceMotion(enabled);
        }
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", (enabled) => {
      setSystemReduceMotion(enabled);
    });

    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const offline = state.isConnected === false || state.isInternetReachable === false;
      setIsOffline(offline);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") {
        void flushSave();
      }
    });
    return () => sub.remove();
  }, [flushSave]);

  const updateSettings = useCallback(
    (patch: Partial<SystemSettings>) => {
      setSettings((prev) => {
        const next = sanitizeSettings({ ...prev, ...patch });
        settingsRef.current = next;
        scheduleSave();
        return next;
      });
    },
    [scheduleSave],
  );

  const replaceSettingsFromBackup = useCallback(async (nextRaw: SystemSettings) => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const clean = sanitizeSettings(nextRaw);
    settingsRef.current = clean;
    setSettings(clean);
    dirtyRef.current = false;
    try {
      await AsyncStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      dirtyRef.current = true;
    }
  }, []);

  const effectiveReduceMotion =
    systemReduceMotion || settings.reduceMotion || settings.ultraBatterySaver;
  const effectiveSoundEnabled =
    settings.soundEnabled && !settings.ultraBatterySaver && settings.sfxVolume > 0;
  const effectiveHapticsEnabled =
    settings.hapticsEnabled && !settings.ultraBatterySaver;

  const triggerFeedback = useCallback((cue: SystemFeedbackCue) => {
    const current = settingsRef.current;
    void playSystemFeedback(cue, {
      soundEnabled: current.soundEnabled,
      sfxVolume: current.sfxVolume,
      hapticsEnabled: current.hapticsEnabled,
      ultraBatterySaver: current.ultraBatterySaver,
    });
  }, []);

  const value = useMemo<SystemSettingsContextValue>(
    () => ({
      isReady,
      settings,
      systemReduceMotion,
      isOffline,
      effectiveReduceMotion,
      effectiveSoundEnabled,
      effectiveHapticsEnabled,
      updateSettings,
      replaceSettingsFromBackup,
      triggerFeedback,
    }),
    [
      isReady,
      settings,
      systemReduceMotion,
      isOffline,
      effectiveReduceMotion,
      effectiveSoundEnabled,
      effectiveHapticsEnabled,
      updateSettings,
      replaceSettingsFromBackup,
      triggerFeedback,
    ],
  );

  return (
    <SystemSettingsContext.Provider value={value}>
      {children}
    </SystemSettingsContext.Provider>
  );
}

export function useSystemSettings(): SystemSettingsContextValue {
  const ctx = useContext(SystemSettingsContext);
  if (!ctx) {
    throw new Error("useSystemSettings must be used within SystemSettingsProvider");
  }
  return ctx;
}
