import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

export type NativePermissionStatus = {
  accessibility: boolean;
  usageAccess: boolean;
  overlay: boolean;
  batteryOptimizationExempt: boolean;
  notifications: boolean;
  deviceAdmin: boolean;
};

export type NativePermissionTarget =
  | "accessibility"
  | "usageAccess"
  | "overlay"
  | "batteryOptimization"
  | "notifications"
  | "deviceAdmin"
  | "disableDeviceAdmin"
  | "appDetails";

export type NativeInstalledApp = {
  packageName: string;
  label: string;
  iconBase64: string;
  isDefaultSafe: boolean;
  usageTodayMinutes: number;
};

export type NativeGatekeeperEvent = {
  id: string;
  kind: "checkin" | "hold" | "emergency_override";
  packageName: string;
  time: number;
  durationMinutes?: number;
};

export type NativePendingPassRequest = {
  packageName: string;
  appLabel: string;
  timestampMs: number;
};

export type NativeGatekeeperDiagnostics = {
  serviceConnected: boolean;
  lastEnforcedPackage: string;
  lastEnforcedAt: number;
  pendingEventsCount: number;
  hasOverlayPermission: boolean;
  hasUsageAccess: boolean;
  deviceAdminActive: boolean;
};

export interface SystemGatekeeperNativeInterface {
  getPermissionStatus(): Promise<NativePermissionStatus>;
  openPermissionSettings(target: NativePermissionTarget): Promise<boolean>;
  getInstalledLaunchableApps(): Promise<NativeInstalledApp[]>;
  getDefaultAllowlistPackages(): Promise<string[]>;
  getTodayUsageMinutes(packageNames: string[]): Promise<Record<string, number>>;
  syncPolicyToNative(payloadJson: string): Promise<boolean>;
  consumeNativeEvents(): Promise<NativeGatekeeperEvent[]>;
  consumePendingPassRequest(): Promise<NativePendingPassRequest | null>;
  testShowLockScreen(packageName: string, appLabel: string): Promise<boolean>;
  getNativeDiagnostics(): Promise<NativeGatekeeperDiagnostics>;
}

export const SystemGatekeeperNative: SystemGatekeeperNativeInterface | null =
  Platform.OS === "android"
    ? requireOptionalNativeModule<SystemGatekeeperNativeInterface>("SystemGatekeeper")
    : null;
