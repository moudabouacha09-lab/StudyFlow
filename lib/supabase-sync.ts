/**
 * Supabase sync for THE SYSTEM save (PostgREST via fetch, no extra dependency).
 * Table: public.system_save(id text PK, data jsonb, updated_at timestamptz)
 * with anon RLS select/insert/update. Only the publishable/anon key is used,
 * entered by the user in Settings — never hardcode keys, never service_role.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

import { validateSystemSaveV2, type SystemSaveV2 } from "@/lib/save-schema";

export const DEFAULT_SUPABASE_URL = "https://zvzwhonbzidkvwkjtzde.supabase.co";
export const DEFAULT_SYNC_ID = "mouda-main";

const CONFIG_KEY = "the_system_supabase_sync_config";
const LAST_SYNC_KEY = "the_system_supabase_last_sync_at";
const PUSH_DEBOUNCE_MS = 5000;
let lastPushedJson = "";

export type SupabaseSyncConfig = {
  url: string;
  anonKey: string;
  syncId: string;
};

export async function getSupabaseSyncConfig(): Promise<SupabaseSyncConfig> {
  try {
    const raw = await AsyncStorage.getItem(CONFIG_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<SupabaseSyncConfig>) : {};
    return {
      url: (parsed.url || DEFAULT_SUPABASE_URL).replace(/\/+$/, ""),
      anonKey: parsed.anonKey?.trim() || "",
      syncId: parsed.syncId?.trim() || DEFAULT_SYNC_ID,
    };
  } catch {
    return { url: DEFAULT_SUPABASE_URL, anonKey: "", syncId: DEFAULT_SYNC_ID };
  }
}

export async function saveSupabaseSyncConfig(
  config: SupabaseSyncConfig,
): Promise<SupabaseSyncConfig> {
  const clean: SupabaseSyncConfig = {
    url: (config.url.trim() || DEFAULT_SUPABASE_URL).replace(/\/+$/, ""),
    anonKey: config.anonKey.trim(),
    syncId: config.syncId.trim() || DEFAULT_SYNC_ID,
  };
  await AsyncStorage.setItem(CONFIG_KEY, JSON.stringify(clean));
  return clean;
}

export async function getLastSyncAt(): Promise<number> {
  try {
    return Number(await AsyncStorage.getItem(LAST_SYNC_KEY)) || 0;
  } catch {
    return 0;
  }
}

async function setLastSyncAt(ms: number): Promise<void> {
  try {
    await AsyncStorage.setItem(LAST_SYNC_KEY, String(ms));
  } catch {
    // best effort only
  }
}

function headers(config: SupabaseSyncConfig): Record<string, string> {
  return {
    apikey: config.anonKey,
    Authorization: `Bearer ${config.anonKey}`,
    "Content-Type": "application/json",
  };
}

async function requireConfig(
  config?: SupabaseSyncConfig,
): Promise<SupabaseSyncConfig> {
  const resolved = config ?? (await getSupabaseSyncConfig());
  if (!resolved.anonKey) {
    throw new Error("Supabase anon/publishable key not set in Settings.");
  }
  return resolved;
}

export async function pushSave(
  save: SystemSaveV2,
  config?: SupabaseSyncConfig,
): Promise<void> {
  const resolved = await requireConfig(config);
  const response = await fetch(
    `${resolved.url}/rest/v1/system_save?on_conflict=id`,
    {
      method: "POST",
      headers: {
        ...headers(resolved),
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify({
        id: resolved.syncId,
        data: save,
        updated_at: new Date().toISOString(),
      }),
    },
  );
  if (!response.ok) {
    throw new Error(
      `Supabase push failed (${response.status}): ${(await response.text()).slice(0, 200)}`,
    );
  }
  await setLastSyncAt(Date.now());
  lastPushedJson = JSON.stringify(save);
}

export async function pullSave(
  config?: SupabaseSyncConfig,
): Promise<{ save: SystemSaveV2; updatedAt: number } | null> {
  const resolved = await requireConfig(config);
  const response = await fetch(
    `${resolved.url}/rest/v1/system_save?id=eq.${encodeURIComponent(resolved.syncId)}&select=data,updated_at`,
    { headers: headers(resolved) },
  );
  if (!response.ok) {
    throw new Error(
      `Supabase pull failed (${response.status}): ${(await response.text()).slice(0, 200)}`,
    );
  }
  const rows = (await response.json()) as Array<{
    data?: unknown;
    updated_at?: string;
  }>;
  if (!rows.length || rows[0].data == null) {
    return null;
  }
  const validated = validateSystemSaveV2(rows[0].data);
  if (!validated.ok) {
    throw new Error(
      `Remote save invalid: ${validated.errors.slice(0, 3).join("; ")}`,
    );
  }
  const rowUpdatedAt = rows[0].updated_at
    ? Date.parse(rows[0].updated_at)
    : validated.data.updatedAt;
  await setLastSyncAt(rowUpdatedAt);
  lastPushedJson = JSON.stringify(validated.data);
  return { save: validated.data, updatedAt: rowUpdatedAt };
}

let pushTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSave: SystemSaveV2 | null = null;

/** Debounced auto-push after local save persistence. Silent on failure. */
export function scheduleSupabasePush(save: SystemSaveV2): void {
  pendingSave = save;
  if (pushTimer) {
    clearTimeout(pushTimer);
  }
  pushTimer = setTimeout(() => {
    pushTimer = null;
    const next = pendingSave;
    pendingSave = null;
    if (!next) {
      return;
    }
    void (async () => {
      try {
        if (JSON.stringify(next) === lastPushedJson) {
          return;
        }
        await pushSave(next);
      } catch {
        // Offline / no key yet: local save remains source of truth.
      }
    })();
  }, PUSH_DEBOUNCE_MS);
}
