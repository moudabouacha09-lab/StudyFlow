/**
 * Nezu remote control: polls public.system_commands for pending commands
 * inserted by Nezu via Supabase REST, applies them in-app, then PATCHes
 * status/result/applied_at. Reuses the Supabase sync config (anon key only).
 * Table: system_commands(id uuid PK, command jsonb, status text,
 * result text, created_at timestamptz, applied_at timestamptz)
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

import { getSupabaseSyncConfig } from "@/lib/supabase-sync";

export type NezuCommandRow = {
  id: string;
  command: Record<string, unknown>;
  status: string;
  created_at?: string;
};

const LAST_COMMAND_KEY = "the_system_nezu_last_command";

export async function setLastNezuCommandStatus(text: string): Promise<void> {
  try {
    await AsyncStorage.setItem(LAST_COMMAND_KEY, text);
  } catch {
    // best effort
  }
}

export async function getLastNezuCommandStatus(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(LAST_COMMAND_KEY);
  } catch {
    return null;
  }
}

async function commandHeaders(): Promise<{
  url: string;
  headers: Record<string, string>;
} | null> {
  const config = await getSupabaseSyncConfig();
  if (!config.anonKey) {
    return null;
  }
  return {
    url: config.url,
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${config.anonKey}`,
      "Content-Type": "application/json",
    },
  };
}

export async function fetchPendingNezuCommands(): Promise<NezuCommandRow[]> {
  const ctx = await commandHeaders();
  if (!ctx) {
    return [];
  }
  const response = await fetch(
    `${ctx.url}/rest/v1/system_commands?status=eq.pending&select=id,command,status,created_at&order=created_at.asc&limit=20`,
    { headers: ctx.headers },
  );
  if (!response.ok) {
    throw new Error(
      `Nezu commands fetch failed (${response.status}): ${(await response.text()).slice(0, 200)}`,
    );
  }
  const rows = (await response.json()) as NezuCommandRow[];
  return Array.isArray(rows)
    ? rows.filter((r) => r && typeof r.id === "string" && r.command && typeof r.command === "object")
    : [];
}

export async function markNezuCommand(
  id: string,
  status: "applied" | "failed",
  result: string,
  maxResultChars = 500,
): Promise<void> {
  const ctx = await commandHeaders();
  if (!ctx) {
    return;
  }
  const response = await fetch(
    `${ctx.url}/rest/v1/system_commands?id=eq.${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: { ...ctx.headers, Prefer: "return=minimal" },
      body: JSON.stringify({
        status,
        result: result.slice(0, Math.max(500, maxResultChars)),
        applied_at: new Date().toISOString(),
      }),
    },
  );
  if (!response.ok) {
    throw new Error(
      `Nezu command update failed (${response.status}): ${(await response.text()).slice(0, 200)}`,
    );
  }
}
