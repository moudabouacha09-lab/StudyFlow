/**
 * SecureStore-only storage for Architect Gemini API keys.
 * NEVER stored in AsyncStorage, SystemSaveV2, SystemSettings, logs, or backup ZIPs.
 */

import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const KEY_ARCHITECT_PRIMARY = "the_system_architect_key_primary";
const KEY_ARCHITECT_FALLBACK = "the_system_architect_key_fallback";

export type ArchitectStoredKeys = {
  primaryKey: string | null;
  fallbackKey: string | null;
};

export function maskApiKey(key: string | null): string {
  if (!key || key.trim().length === 0) {
    return "Not set";
  }
  const trimmed = key.trim();
  if (trimmed.length <= 8) {
    return "••••";
  }
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export async function loadArchitectKeys(): Promise<ArchitectStoredKeys> {
  if (Platform.OS === "web") {
    return { primaryKey: null, fallbackKey: null };
  }
  try {
    const [primaryKey, fallbackKey] = await Promise.all([
      SecureStore.getItemAsync(KEY_ARCHITECT_PRIMARY),
      SecureStore.getItemAsync(KEY_ARCHITECT_FALLBACK),
    ]);
    return {
      primaryKey: primaryKey?.trim() || null,
      fallbackKey: fallbackKey?.trim() || null,
    };
  } catch {
    return { primaryKey: null, fallbackKey: null };
  }
}

export async function saveArchitectKeys(input: {
  primaryKey?: string | null;
  fallbackKey?: string | null;
}): Promise<boolean> {
  if (Platform.OS === "web") {
    return false;
  }
  if (input.primaryKey !== undefined) {
    const clean = (input.primaryKey ?? "").trim();
    if (clean) {
      await SecureStore.setItemAsync(KEY_ARCHITECT_PRIMARY, clean);
    } else {
      await SecureStore.deleteItemAsync(KEY_ARCHITECT_PRIMARY);
    }
  }
  if (input.fallbackKey !== undefined) {
    const clean = (input.fallbackKey ?? "").trim();
    if (clean) {
      await SecureStore.setItemAsync(KEY_ARCHITECT_FALLBACK, clean);
    } else {
      await SecureStore.deleteItemAsync(KEY_ARCHITECT_FALLBACK);
    }
  }
  return true;
}

export async function clearArchitectKeys(): Promise<void> {
  if (Platform.OS === "web") {
    return;
  }
  await Promise.all([
    SecureStore.deleteItemAsync(KEY_ARCHITECT_PRIMARY).catch(() => {}),
    SecureStore.deleteItemAsync(KEY_ARCHITECT_FALLBACK).catch(() => {}),
  ]);
}
