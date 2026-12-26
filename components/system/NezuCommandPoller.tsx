import { useEffect, useRef } from "react";
import { AppState } from "react-native";

import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemQuests } from "@/app/context/system-quests-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import { useSystemToast } from "@/app/context/system-toast-context";
import {
  fetchPendingNezuCommands,
  markNezuCommand,
  setLastNezuCommandStatus,
  type NezuCommandRow,
} from "@/lib/nezu-commands";
import {
  recomputeDerivedPlayerFields,
  type CoreStatKey,
  type StudySessionType,
} from "@/lib/save-schema";
import type { SystemSettings } from "@/lib/settings-model";
import { pushSave } from "@/lib/supabase-sync";

const POLL_MS = 60_000;

const SETTING_WHITELIST = new Set<keyof SystemSettings>([
  "soundEnabled",
  "sfxVolume",
  "hapticsEnabled",
  "ultraBatterySaver",
  "reduceMotion",
  "strictModeDefault",
  "notificationsEnabled",
  "quietHoursEnabled",
  "quietHoursStartHour",
  "quietHoursEndHour",
  "dailyReminderHour",
  "dailyReminderMinute",
  "architectMode",
  "architectModelId",
]);

const STATS = new Set(["INT", "WIS", "VIT", "AGI", "PER"]);
const SESSION_TYPES = new Set(["cours", "td", "tp", "revision"]);

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}
function num(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : NaN;
}

/**
 * Polls Supabase system_commands on start and every 60s while active,
 * applies Nezu's commands, and reports status back. Renders nothing.
 */
export function NezuCommandPoller() {
  const hunter = useSystemHunter();
  const quests = useSystemQuests();
  const { updateSettings } = useSystemSettings();
  const { showToast } = useSystemToast();

  const ctxRef = useRef({ hunter, quests, updateSettings, showToast });
  ctxRef.current = { hunter, quests, updateSettings, showToast };
  const runningRef = useRef(false);
  const processedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;

    async function applyCommand(row: NezuCommandRow): Promise<string> {
      const { hunter: h, quests: q, updateSettings: upd, showToast: toast } =
        ctxRef.current;
      const cmd = row.command;
      const type = str(cmd.type);

      switch (type) {
        case "set_model": {
          const modelId = str(cmd.modelId);
          if (!modelId || /\s/.test(modelId)) throw new Error("Invalid modelId");
          upd({ architectModelId: modelId });
          return `Model set to ${modelId}`;
        }
        case "set_setting": {
          const key = str(cmd.key) as keyof SystemSettings;
          if (!SETTING_WHITELIST.has(key)) {
            throw new Error(`Setting not allowed: ${key}`);
          }
          upd({ [key]: cmd.value } as Partial<SystemSettings>);
          return `Setting ${key} updated`;
        }
        case "add_xp":
        case "add_gold": {
          const amount = Math.floor(num(cmd.amount));
          if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 100000) {
            throw new Error("Invalid amount");
          }
          const save = h.getHunterSnapshot().save;
          if (!save) throw new Error("Save not ready");
          const ledgerId = `nezu_${row.id}`;
          if (save.ledger.some((e) => e.id === ledgerId)) {
            return "Already applied (ledger)";
          }
          const isXp = type === "add_xp";
          const next = recomputeDerivedPlayerFields({
            ...save,
            player: {
              ...save.player,
              totalXP: isXp
                ? Math.max(0, save.player.totalXP + amount)
                : save.player.totalXP,
              gold: isXp
                ? save.player.gold
                : Math.max(0, save.player.gold + amount),
            },
            ledger: [
              ...save.ledger,
              {
                id: ledgerId,
                currency: isXp ? ("xp" as const) : ("gold" as const),
                source: "manual_adjustment",
                amount,
                time: Date.now(),
                note: str(cmd.note) || `Nezu ${type}`,
              },
            ],
            updatedAt: Date.now(),
          });
          await h.applyRestoredSaveAndSemester(next, h.semester);
          return `${isXp ? "XP" : "Gold"} ${amount >= 0 ? "+" : ""}${amount} (level ${next.player.level}, gold ${next.player.gold})`;
        }
        case "log_session": {
          const duration = Math.floor(num(cmd.durationMinutes));
          const subject = str(cmd.subject);
          const sessionType = str(cmd.sessionType) || "revision";
          if (!subject || !(duration > 0) || duration > 1440) {
            throw new Error("Invalid subject/durationMinutes");
          }
          if (!SESSION_TYPES.has(sessionType)) {
            throw new Error(`Invalid sessionType: ${sessionType}`);
          }
          const endedAt = Date.now();
          const res = await h.recordManualStudy({
            sourceId: `nezu:${row.id}`,
            startedAt: endedAt - duration * 60_000,
            endedAt,
            sessionType: sessionType as StudySessionType,
            subject,
            moduleId: str(cmd.moduleId) || undefined,
          });
          if (!res.ok) throw new Error(res.error);
          return `Session logged: ${subject} ${duration}m`;
        }
        case "add_habit": {
          const title = str(cmd.title);
          const stat = str(cmd.stat) || "INT";
          if (!title || !STATS.has(stat)) throw new Error("Invalid title/stat");
          const res = q.addHabit({
            title,
            stat: stat as CoreStatKey,
            category: str(cmd.category) || undefined,
          });
          if (!res.ok) throw new Error(res.error || "addHabit failed");
          return `Habit added: ${title}`;
        }
        case "create_quest": {
          const title = str(cmd.title);
          const target = Math.floor(num(cmd.targetMinutes)) || 60;
          if (!title) throw new Error("Invalid title");
          const res = q.addWeeklyGoal({
            title,
            targetMinutes: Math.max(1, Math.min(10080, target)),
            moduleId: str(cmd.moduleId) || undefined,
          });
          if (!res.ok) throw new Error(res.error || "addWeeklyGoal failed");
          return `Weekly quest added: ${title} (${target}m)`;
        }
        case "message": {
          const title = str(cmd.title);
          const body = str(cmd.body);
          if (!title && !body) throw new Error("Empty message");
          toast(title && body ? `${title}: ${body}` : title || body, "cyan");
          return "Message shown";
        }
        case "sync_now": {
          const save = h.getHunterSnapshot().save;
          if (!save) throw new Error("Save not ready");
          await pushSave(save);
          return "Save pushed to Supabase";
        }
        default:
          throw new Error(`Unknown command type: ${type || "(missing)"}`);
      }
    }

    async function poll() {
      if (runningRef.current || cancelled) return;
      if (AppState.currentState !== "active") return;
      runningRef.current = true;
      try {
        const rows = await fetchPendingNezuCommands();
        for (const row of rows) {
          if (cancelled || processedRef.current.has(row.id)) continue;
          processedRef.current.add(row.id);
          try {
            const result = await applyCommand(row);
            await markNezuCommand(row.id, "applied", result);
            await setLastNezuCommandStatus(
              `${str(row.command.type)} applied: ${result}`,
            );
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            try {
              await markNezuCommand(row.id, "failed", msg);
            } catch {
              // keep in-memory dedupe; row stays pending for manual review
            }
            await setLastNezuCommandStatus(
              `${str(row.command.type)} failed: ${msg}`,
            );
          }
        }
      } catch {
        // Offline / no key / table missing: retry next cycle silently.
      } finally {
        runningRef.current = false;
      }
    }

    void poll();
    const timer = setInterval(() => void poll(), POLL_MS);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void poll();
    });
    return () => {
      cancelled = true;
      clearInterval(timer);
      sub.remove();
    };
  }, []);

  return null;
}
