/**
 * Typed JS bridge over the local Android Expo module `modules/system-gatekeeper`.
 * Safe no-op on web, iOS, and Vitest.
 */

import { Platform } from "react-native";

import {
  SystemGatekeeperNative,
  type NativeGatekeeperDiagnostics,
  type NativeGatekeeperEvent,
  type NativeInstalledApp,
  type NativePendingPassRequest,
  type NativePermissionStatus,
  type NativePermissionTarget,
} from "../modules/system-gatekeeper";

export type {
  NativeGatekeeperDiagnostics,
  NativeGatekeeperEvent,
  NativeInstalledApp,
  NativePendingPassRequest,
  NativePermissionStatus,
  NativePermissionTarget,
};

export const EMPTY_PERMISSION_STATUS: NativePermissionStatus = {
  accessibility: false,
  usageAccess: false,
  overlay: false,
  batteryOptimizationExempt: false,
  notifications: false,
  deviceAdmin: false,
};

export const EMPTY_DIAGNOSTICS: NativeGatekeeperDiagnostics = {
  serviceConnected: false,
  lastEnforcedPackage: "",
  lastEnforcedAt: 0,
  pendingEventsCount: 0,
  hasOverlayPermission: false,
  hasUsageAccess: false,
  deviceAdminActive: false,
};

export type NativePolicySyncPayload = {
  mode: "off" | "blocklist" | "allowlist";
  allowlistOnlyDuringGate: boolean;
  isGateActive: boolean;
  blocklist: Array<{
    packageName: string;
    label: string;
    dailyLimitMinutes: number;
    lockDuringGate: boolean;
  }>;
  allowlist: string[];
  activePasses: Record<
    string,
    {
      packageName: string;
      expiresAt: number;
      durationMinutes: number;
      grantedBy: string;
    }
  >;
  manualLocks: Record<
    string,
    {
      packageName: string;
      lockedUntil: number;
      reason?: string;
    }
  >;
  streak: number;
  xpAtStake: number;
  gold: number;
  activeQuestLabel: string;
  appScheme: string;
  emergencyPhrase: string;
  emergencyWaitMs: number;
  emergencyUnlockMinutes: number;
  enforcementDebounceMs: number;
  usageCacheTtlMs: number;
};

export function isGatekeeperNativeAvailable(): boolean {
  return Platform.OS === "android" && SystemGatekeeperNative !== null;
}

export async function getGatekeeperPermissionStatus(): Promise<NativePermissionStatus> {
  if (!SystemGatekeeperNative) {
    return { ...EMPTY_PERMISSION_STATUS };
  }
  try {
    const raw = await SystemGatekeeperNative.getPermissionStatus();
    return {
      accessibility: Boolean(raw.accessibility),
      usageAccess: Boolean(raw.usageAccess),
      overlay: Boolean(raw.overlay),
      batteryOptimizationExempt: Boolean(raw.batteryOptimizationExempt),
      notifications: Boolean(raw.notifications),
      deviceAdmin: Boolean(raw.deviceAdmin),
    };
  } catch {
    return { ...EMPTY_PERMISSION_STATUS };
  }
}

export async function openGatekeeperPermissionSettings(
  target: NativePermissionTarget,
): Promise<boolean> {
  if (!SystemGatekeeperNative) {
    return false;
  }
  try {
    return await SystemGatekeeperNative.openPermissionSettings(target);
  } catch {
    return false;
  }
}

export async function getInstalledLaunchableApps(): Promise<NativeInstalledApp[]> {
  if (!SystemGatekeeperNative) {
    return [];
  }
  try {
    return await SystemGatekeeperNative.getInstalledLaunchableApps();
  } catch {
    return [];
  }
}

export async function getDefaultAllowlistPackages(): Promise<string[]> {
  if (!SystemGatekeeperNative) {
    return [];
  }
  try {
    return await SystemGatekeeperNative.getDefaultAllowlistPackages();
  } catch {
    return [];
  }
}

export async function getTodayUsageMinutes(
  packageNames: string[],
): Promise<Record<string, number>> {
  if (!SystemGatekeeperNative || packageNames.length === 0) {
    return {};
  }
  try {
    return await SystemGatekeeperNative.getTodayUsageMinutes(packageNames);
  } catch {
    return {};
  }
}

export async function syncGatekeeperPolicyToNative(
  payload: NativePolicySyncPayload,
): Promise<boolean> {
  if (!SystemGatekeeperNative) {
    return false;
  }
  try {
    return await SystemGatekeeperNative.syncPolicyToNative(JSON.stringify(payload));
  } catch {
    return false;
  }
}

export async function consumeNativeGatekeeperEvents(): Promise<NativeGatekeeperEvent[]> {
  if (!SystemGatekeeperNative) {
    return [];
  }
  try {
    const raw = await SystemGatekeeperNative.consumeNativeEvents();
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export async function consumeNativePendingPassRequest(): Promise<NativePendingPassRequest | null> {
  if (!SystemGatekeeperNative) {
    return null;
  }
  try {
    return await SystemGatekeeperNative.consumePendingPassRequest();
  } catch {
    return null;
  }
}

export async function testShowGatekeeperLockScreen(
  packageName: string,
  appLabel: string,
): Promise<boolean> {
  if (!SystemGatekeeperNative) {
    return false;
  }
  try {
    return await SystemGatekeeperNative.testShowLockScreen(packageName, appLabel);
  } catch {
    return false;
  }
}

export async function getGatekeeperNativeDiagnostics(): Promise<NativeGatekeeperDiagnostics> {
  if (!SystemGatekeeperNative) {
    return { ...EMPTY_DIAGNOSTICS };
  }
  try {
    return await SystemGatekeeperNative.getNativeDiagnostics();
  } catch {
    return { ...EMPTY_DIAGNOSTICS };
  }
}
