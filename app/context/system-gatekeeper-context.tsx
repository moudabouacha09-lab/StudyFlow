import { useRouter, type Href } from "expo-router";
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
import { AppState } from "react-native";

import { GATEKEEPER_BALANCE } from "@/lib/balance";
import {
  consumeNativeGatekeeperEvents,
  consumeNativePendingPassRequest,
  EMPTY_DIAGNOSTICS,
  EMPTY_PERMISSION_STATUS,
  getGatekeeperNativeDiagnostics,
  getGatekeeperPermissionStatus,
  isGatekeeperNativeAvailable,
  openGatekeeperPermissionSettings,
  syncGatekeeperPolicyToNative,
  testShowGatekeeperLockScreen,
  type NativeGatekeeperDiagnostics,
  type NativePermissionStatus,
  type NativePermissionTarget,
} from "@/lib/gatekeeper-native";
import {
  applyManualLock as applyManualLockRule,
  createDefaultGatekeeperState,
  evaluatePassEligibility,
  getGatekeeperState,
  getNextPassPreview,
  grantGatekeeperPass,
  mergeNativeGatekeeperEvents,
  recordGatekeeperHold,
  type GrantPassResult,
  type ManualLockResult,
  type PassEligibilityResult,
} from "@/lib/gatekeeper-rules";
import type {
  GatekeeperBlockedApp,
  GatekeeperMode,
  GatekeeperPassCostMode,
  GatekeeperPassGranter,
  GatekeeperSaveState,
} from "@/lib/save-schema";
import { useSystemHunter } from "./system-hunter-context";

const APP_SCHEME = "manus20260330083521";

export type PendingPassNegotiation = {
  packageName: string;
  appLabel: string;
  requestedAt: number;
};

type SystemGatekeeperContextValue = {
  state: GatekeeperSaveState;
  permissions: NativePermissionStatus;
  diagnostics: NativeGatekeeperDiagnostics;
  nativeAvailable: boolean;
  pendingPassNegotiation: PendingPassNegotiation | null;
  setPendingPassNegotiation: (req: PendingPassNegotiation | null) => void;
  clearPendingPassNegotiation: () => void;
  refreshPermissions: () => Promise<NativePermissionStatus>;
  openPermissionSetting: (target: NativePermissionTarget) => Promise<boolean>;
  testLockScreen: (packageName: string, appLabel: string) => Promise<boolean>;
  setMode: (
    mode: GatekeeperMode,
    options?: { allowlistOnlyDuringGate?: boolean },
  ) => Promise<void>;
  setAllowlistOnlyDuringGate: (onlyDuringGate: boolean) => Promise<void>;
  setCostMode: (costMode: GatekeeperPassCostMode) => Promise<void>;
  setDeviceAdminOptIn: (optIn: boolean) => Promise<void>;
  setBlocklist: (blocklist: GatekeeperBlockedApp[]) => Promise<void>;
  toggleBlockedApp: (packageName: string, label: string) => Promise<void>;
  updateBlockedApp: (
    packageName: string,
    patch: Partial<Pick<GatekeeperBlockedApp, "dailyLimitMinutes" | "lockDuringGate" | "label">>,
  ) => Promise<void>;
  setAllowlist: (packages: string[]) => Promise<void>;
  toggleAllowedApp: (packageName: string) => Promise<void>;
  applyManualLock: (input: {
    packageName: string;
    minutes?: number;
    reason?: string;
  }) => Promise<ManualLockResult>;
  evaluatePass: (input: {
    packageName: string;
    requestedMinutes?: number;
    grantedBy: Exclude<GatekeeperPassGranter, "emergency">;
    waiveCost?: boolean;
  }) => PassEligibilityResult;
  requestPass: (input: {
    packageName: string;
    requestedMinutes?: number;
    grantedBy: Exclude<GatekeeperPassGranter, "emergency">;
    waiveCost?: boolean;
    reason?: string;
  }) => Promise<GrantPassResult>;
  recordHold: (packageName: string) => Promise<void>;
  getPassPreview: (packageName: string) => ReturnType<typeof getNextPassPreview>;
  getGatekeeperSnapshot: () => GatekeeperSaveState;
};

const SystemGatekeeperContext = createContext<SystemGatekeeperContextValue | null>(null);

function getTzContext() {
  try {
    return { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || undefined };
  } catch {
    return { timeZone: undefined };
  }
}

/**
 * Strictly event-driven Gatekeeper context (zero setInterval, zero withRepeat).
 * Syncs policy + HUD snapshot into native SharedPreferences on change and drains
 * native AccessibilityService events on app start / foreground resume.
 */
export function SystemGatekeeperProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const hunter = useSystemHunter();
  const nativeAvailable = isGatekeeperNativeAvailable();

  const [permissions, setPermissions] = useState<NativePermissionStatus>(EMPTY_PERMISSION_STATUS);
  const [diagnostics, setDiagnostics] = useState<NativeGatekeeperDiagnostics>(EMPTY_DIAGNOSTICS);
  const [pendingPassNegotiation, setPendingPassNegotiation] =
    useState<PendingPassNegotiation | null>(null);

  const state = useMemo<GatekeeperSaveState>(() => {
    if (!hunter.save) {
      return createDefaultGatekeeperState(Date.now(), getTzContext());
    }
    return getGatekeeperState(hunter.save, Date.now(), getTzContext());
  }, [hunter.save]);

  const stateRef = useRef<GatekeeperSaveState>(state);
  stateRef.current = state;

  const pushPolicySnapshot = useCallback(
    async (gk: GatekeeperSaveState) => {
      if (!nativeAvailable) {
        return;
      }
      const save = hunter.getHunterSnapshot().save;
      await syncGatekeeperPolicyToNative({
        mode: gk.mode,
        allowlistOnlyDuringGate: gk.allowlistOnlyDuringGate,
        isGateActive: Boolean(save?.activeGate),
        blocklist: gk.blocklist,
        allowlist: gk.allowlist,
        activePasses: Object.fromEntries(
          Object.entries(gk.activePasses).map(([k, v]) => [
            k,
            {
              packageName: v.packageName,
              expiresAt: v.expiresAt,
              durationMinutes: v.durationMinutes,
              grantedBy: v.grantedBy,
            },
          ]),
        ),
        manualLocks: Object.fromEntries(
          Object.entries(gk.manualLocks).map(([k, v]) => [
            k,
            {
              packageName: v.packageName,
              lockedUntil: v.lockedUntil,
              reason: v.reason,
            },
          ]),
        ),
        streak: save?.player.streak ?? gk.disciplineStreak,
        xpAtStake: save?.activeGate
          ? Math.max(50, Math.round(save.activeGate.durationMs / 60_000) * 2)
          : gk.disciplineStreak * 25,
        gold: save?.player.gold ?? 0,
        activeQuestLabel: save?.activeGate?.subject ?? "",
        appScheme: APP_SCHEME,
        emergencyPhrase: GATEKEEPER_BALANCE.emergencyOverridePhrase,
        emergencyWaitMs: GATEKEEPER_BALANCE.emergencyOverrideWaitMs,
        emergencyUnlockMinutes: GATEKEEPER_BALANCE.emergencyOverrideUnlockMinutes,
        enforcementDebounceMs: GATEKEEPER_BALANCE.enforcementDebounceMs,
        usageCacheTtlMs: GATEKEEPER_BALANCE.usageCacheTtlMs,
      });
    },
    [hunter, nativeAvailable],
  );

  const refreshPermissions = useCallback(async (): Promise<NativePermissionStatus> => {
    const next = await getGatekeeperPermissionStatus();
    setPermissions(next);
    if (nativeAvailable) {
      const diag = await getGatekeeperNativeDiagnostics();
      setDiagnostics(diag);
    }
    return next;
  }, [nativeAvailable]);

  const drainNativeBridge = useCallback(async () => {
    if (!nativeAvailable) {
      return;
    }
    const events = await consumeNativeGatekeeperEvents();
    if (events.length > 0 && hunter.getHunterSnapshot().save) {
      await hunter.updateGatekeeperSave((_, currentSave) => {
        const merged = mergeNativeGatekeeperEvents(
          currentSave,
          events,
          Date.now(),
          getTzContext(),
        );
        return { gatekeeper: merged.gatekeeper, nextSave: merged.save };
      });
    }

    const pendingReq = await consumeNativePendingPassRequest();
    if (pendingReq) {
      setPendingPassNegotiation({
        packageName: pendingReq.packageName,
        appLabel: pendingReq.appLabel,
        requestedAt: pendingReq.timestampMs || Date.now(),
      });
      router.push(
        `/(tabs)/architect?section=chat&passRequest=${encodeURIComponent(
          pendingReq.packageName,
        )}&appLabel=${encodeURIComponent(pendingReq.appLabel)}` as Href,
      );
    }
  }, [hunter, nativeAvailable, router]);

  // Sync policy to native SharedPreferences whenever Gatekeeper state, Gate, or player changes.
  useEffect(() => {
    if (hunter.status !== "ready" || !hunter.save) {
      return;
    }
    void pushPolicySnapshot(state);
  }, [
    hunter.status,
    hunter.save?.activeGate,
    hunter.save?.player.streak,
    hunter.save?.player.gold,
    state,
    pushPolicySnapshot,
  ]);

  // Refresh permissions & drain native events on ready and on AppState active resume.
  useEffect(() => {
    if (hunter.status !== "ready") {
      return;
    }
    void refreshPermissions();
    void drainNativeBridge();

    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void refreshPermissions();
        void drainNativeBridge();
      }
    });
    return () => {
      sub.remove();
    };
  }, [hunter.status, refreshPermissions, drainNativeBridge]);

  const setMode = useCallback(
    async (mode: GatekeeperMode, options?: { allowlistOnlyDuringGate?: boolean }) => {
      await hunter.updateGatekeeperSave((prev) => ({
        gatekeeper: {
          ...prev,
          mode,
          ...(options?.allowlistOnlyDuringGate !== undefined
            ? { allowlistOnlyDuringGate: options.allowlistOnlyDuringGate }
            : {}),
        },
      }));
    },
    [hunter],
  );

  const setAllowlistOnlyDuringGate = useCallback(
    async (onlyDuringGate: boolean) => {
      await hunter.updateGatekeeperSave((prev) => ({
        gatekeeper: {
          ...prev,
          allowlistOnlyDuringGate: onlyDuringGate,
        },
      }));
    },
    [hunter],
  );

  const setCostMode = useCallback(
    async (costMode: GatekeeperPassCostMode) => {
      await hunter.updateGatekeeperSave((prev) => ({
        gatekeeper: {
          ...prev,
          costMode,
        },
      }));
    },
    [hunter],
  );

  const setDeviceAdminOptIn = useCallback(
    async (optIn: boolean) => {
      await hunter.updateGatekeeperSave((prev) => ({
        gatekeeper: {
          ...prev,
          deviceAdminOptIn: optIn,
        },
      }));
    },
    [hunter],
  );

  const setBlocklist = useCallback(
    async (blocklist: GatekeeperBlockedApp[]) => {
      await hunter.updateGatekeeperSave((prev) => ({
        gatekeeper: {
          ...prev,
          blocklist,
        },
      }));
    },
    [hunter],
  );

  const toggleBlockedApp = useCallback(
    async (packageName: string, label: string) => {
      await hunter.updateGatekeeperSave((prev) => {
        const exists = prev.blocklist.some((b) => b.packageName === packageName);
        const nextList = exists
          ? prev.blocklist.filter((b) => b.packageName !== packageName)
          : [
              ...prev.blocklist,
              {
                packageName,
                label: label || packageName,
                dailyLimitMinutes: GATEKEEPER_BALANCE.defaultBlocklistDailyLimitMinutes,
                lockDuringGate: true,
              },
            ];
        return {
          gatekeeper: {
            ...prev,
            blocklist: nextList,
          },
        };
      });
    },
    [hunter],
  );

  const updateBlockedApp = useCallback(
    async (
      packageName: string,
      patch: Partial<Pick<GatekeeperBlockedApp, "dailyLimitMinutes" | "lockDuringGate" | "label">>,
    ) => {
      await hunter.updateGatekeeperSave((prev) => ({
        gatekeeper: {
          ...prev,
          blocklist: prev.blocklist.map((b) =>
            b.packageName === packageName ? { ...b, ...patch } : b,
          ),
        },
      }));
    },
    [hunter],
  );

  const setAllowlist = useCallback(
    async (packages: string[]) => {
      const unique = Array.from(
        new Set(packages.map((p) => p.trim()).filter((p) => p.length > 0)),
      );
      await hunter.updateGatekeeperSave((prev) => ({
        gatekeeper: {
          ...prev,
          allowlist: unique,
        },
      }));
    },
    [hunter],
  );

  const toggleAllowedApp = useCallback(
    async (packageName: string) => {
      await hunter.updateGatekeeperSave((prev) => {
        const exists = prev.allowlist.includes(packageName);
        const nextAllow = exists
          ? prev.allowlist.filter((p) => p !== packageName)
          : [...prev.allowlist, packageName];
        return {
          gatekeeper: {
            ...prev,
            allowlist: nextAllow,
          },
        };
      });
    },
    [hunter],
  );

  const applyManualLock = useCallback(
    async (input: {
      packageName: string;
      minutes?: number;
      reason?: string;
    }): Promise<ManualLockResult> => {
      const save = hunter.getHunterSnapshot().save;
      if (!save) {
        return { ok: false, error: "Save not ready." };
      }
      const res = applyManualLockRule(save, input, Date.now(), getTzContext());
      if (!res.ok) {
        return res;
      }
      await hunter.updateGatekeeperSave(() => ({
        gatekeeper: res.gatekeeper,
        nextSave: res.save,
      }));
      await pushPolicySnapshot(res.gatekeeper);
      return res;
    },
    [hunter, pushPolicySnapshot],
  );

  const evaluatePass = useCallback(
    (input: {
      packageName: string;
      requestedMinutes?: number;
      grantedBy: Exclude<GatekeeperPassGranter, "emergency">;
      waiveCost?: boolean;
    }): PassEligibilityResult => {
      const save = hunter.getHunterSnapshot().save;
      if (!save) {
        return {
          eligible: false,
          reason: "INVALID_PACKAGE",
          message: "Save not ready.",
        };
      }
      return evaluatePassEligibility(save, stateRef.current, input, Date.now(), getTzContext());
    },
    [hunter],
  );

  const requestPass = useCallback(
    async (input: {
      packageName: string;
      requestedMinutes?: number;
      grantedBy: Exclude<GatekeeperPassGranter, "emergency">;
      waiveCost?: boolean;
      reason?: string;
    }): Promise<GrantPassResult> => {
      const save = hunter.getHunterSnapshot().save;
      if (!save) {
        return { ok: false, reason: "INVALID_PACKAGE", message: "Save not ready." };
      }
      const res = grantGatekeeperPass(save, input, Date.now(), getTzContext());
      if (!res.ok) {
        return res;
      }
      await hunter.updateGatekeeperSave(() => ({
        gatekeeper: res.gatekeeper,
        nextSave: res.save,
      }));
      await pushPolicySnapshot(res.gatekeeper);
      if (pendingPassNegotiation?.packageName === input.packageName) {
        setPendingPassNegotiation(null);
      }
      return res;
    },
    [hunter, pendingPassNegotiation, pushPolicySnapshot],
  );

  const recordHold = useCallback(
    async (packageName: string) => {
      await hunter.updateGatekeeperSave((_, currentSave) => {
        const res = recordGatekeeperHold(currentSave, packageName, Date.now(), getTzContext());
        return { gatekeeper: res.gatekeeper, nextSave: res.save };
      });
      if (pendingPassNegotiation?.packageName === packageName) {
        setPendingPassNegotiation(null);
      }
    },
    [hunter, pendingPassNegotiation],
  );

  const getPassPreview = useCallback(
    (packageName: string) => getNextPassPreview(stateRef.current, packageName, Date.now(), getTzContext()),
    [],
  );

  const clearPendingPassNegotiation = useCallback(() => {
    setPendingPassNegotiation(null);
  }, []);

  const getGatekeeperSnapshot = useCallback(() => stateRef.current, []);

  const value = useMemo<SystemGatekeeperContextValue>(
    () => ({
      state,
      permissions,
      diagnostics,
      nativeAvailable,
      pendingPassNegotiation,
      setPendingPassNegotiation,
      clearPendingPassNegotiation,
      refreshPermissions,
      openPermissionSetting: openGatekeeperPermissionSettings,
      testLockScreen: testShowGatekeeperLockScreen,
      setMode,
      setAllowlistOnlyDuringGate,
      setCostMode,
      setDeviceAdminOptIn,
      setBlocklist,
      toggleBlockedApp,
      updateBlockedApp,
      setAllowlist,
      toggleAllowedApp,
      applyManualLock,
      evaluatePass,
      requestPass,
      recordHold,
      getPassPreview,
      getGatekeeperSnapshot,
    }),
    [
      state,
      permissions,
      diagnostics,
      nativeAvailable,
      pendingPassNegotiation,
      clearPendingPassNegotiation,
      refreshPermissions,
      setMode,
      setAllowlistOnlyDuringGate,
      setCostMode,
      setDeviceAdminOptIn,
      setBlocklist,
      toggleBlockedApp,
      updateBlockedApp,
      setAllowlist,
      toggleAllowedApp,
      applyManualLock,
      evaluatePass,
      requestPass,
      recordHold,
      getPassPreview,
      getGatekeeperSnapshot,
    ],
  );

  return (
    <SystemGatekeeperContext.Provider value={value}>
      {children}
    </SystemGatekeeperContext.Provider>
  );
}

export function useSystemGatekeeper(): SystemGatekeeperContextValue {
  const ctx = useContext(SystemGatekeeperContext);
  if (!ctx) {
    throw new Error("useSystemGatekeeper must be used within SystemGatekeeperProvider");
  }
  return ctx;
}
