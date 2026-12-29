import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import * as FileSystemLegacy from "expo-file-system/legacy";

import { useSystemGatekeeper } from "@/app/context/system-gatekeeper-context";
import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemQuests } from "@/app/context/system-quests-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import { useSystemToast } from "@/app/context/system-toast-context";
import { useSystemVfx } from "@/app/context/system-vfx-context";
import { useSystemVault } from "@/app/context/system-vault-context";
import type { VaultFileEntry } from "@/lib/vault-model";
import { importFileToVault, parseImportFileCommand } from "@/lib/nezu-import-file";
import {
  fetchPendingNezuCommands,
  markNezuCommand,
  setLastNezuCommandStatus,
  type NezuCommandRow,
} from "@/lib/nezu-commands";
import {
  recomputeDerivedPlayerFields,
  type CoreStatKey,
  type GatekeeperBlockedApp,
  type GatekeeperMode,
  type StudySessionType,
} from "@/lib/save-schema";
import { GATEKEEPER_BALANCE } from "@/lib/balance";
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


const EXPORT_BASE64_CAP = 8 * 1024 * 1024;
function isImageFile(f: VaultFileEntry): boolean {
  return f.mime.toLowerCase().startsWith("image/") || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name);
}
function matchFiles(files: VaultFileEntry[], cmd: Record<string, unknown>, imagesOnly: boolean): VaultFileEntry[] {
  const moduleId = str(cmd.moduleId).toLowerCase();
  const tokens = str(cmd.query).toLowerCase().split(/\s+/).filter(Boolean);
  return files
    .filter((f) => !imagesOnly || isImageFile(f))
    .filter((f) => !moduleId || f.moduleId.toLowerCase() === moduleId)
    .filter((f) => {
      if (!tokens.length) return true;
      const hay = `${f.name} ${f.path} ${f.moduleId} ${f.category} ${f.tags.join(" ")}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
}
function fileMeta(f: VaultFileEntry) {
  return { id: f.id, name: f.name, path: f.path, moduleId: f.moduleId, category: f.category, mime: f.mime, size: f.bytes, tags: f.tags, updatedAt: f.updatedAt };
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
  const vault = useSystemVault();
  const gatekeeper = useSystemGatekeeper();
  const { enqueueVfx } = useSystemVfx();

  const ctxRef = useRef({ hunter, quests, updateSettings, showToast, vault, gatekeeper, enqueueVfx });
  ctxRef.current = { hunter, quests, updateSettings, showToast, vault, gatekeeper, enqueueVfx };
  const runningRef = useRef(false);
  const processedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;

    async function applyCommand(row: NezuCommandRow): Promise<string> {
      const {
        hunter: h,
        quests: q,
        updateSettings: upd,
        showToast: toast,
        vault: v,
        gatekeeper: gk,
        enqueueVfx: enqueue,
      } = ctxRef.current;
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
          if (isXp && amount > 0 && next.player.level > save.player.level) {
            enqueue({
              id: `lvl_nezu_${row.id}`,
              kind: "level_up",
              newLevel: next.player.level,
              previousRank: save.player.rank,
              newRank: next.player.rank,
              rankChanged: save.player.rank !== next.player.rank,
              freeStatPointsGained: Math.max(0, next.player.unspentStatPoints - save.player.unspentStatPoints),
              goldGained: Math.max(0, next.player.gold - save.player.gold),
            });
          }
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

        case "lock_app": {
          const packageName = str(cmd.packageName);
          if (!packageName) throw new Error("packageName is required");
          const rawMins = num(cmd.minutes);
          const minutes = Number.isFinite(rawMins) && rawMins > 0 ? Math.floor(rawMins) : 60;
          const res = await gk.applyManualLock({
            packageName,
            minutes,
            reason: str(cmd.reason) || "Locked by Nezu",
          });
          if (!res.ok) throw new Error(res.error);
          try { await pushSave(res.save); } catch {}
          toast(`LOCKED: ${packageName} (${minutes}m)`, "crimson");
          return `Locked ${packageName} until ${new Date(res.lock.lockedUntil).toISOString()}`;
        }
        case "unlock_app": {
          const packageName = str(cmd.packageName);
          if (!packageName) throw new Error("packageName is required");
          const rawMins = num(cmd.minutes);
          const requestedMinutes =
            Number.isFinite(rawMins) && rawMins > 0 ? Math.floor(rawMins) : undefined;
          const res = await gk.requestPass({
            packageName,
            requestedMinutes,
            grantedBy: "nezu",
            waiveCost: true,
            reason: str(cmd.reason) || "Granted by Nezu",
          });
          if (!res.ok) throw new Error(res.message);
          try { await pushSave(res.save); } catch {}
          toast(`PASS: ${packageName} (${res.pass.durationMinutes}m)`, "cyan");
          return `Unlocked ${packageName} for ${res.pass.durationMinutes}m${res.clamped ? " (clamped by daily ceiling)" : ""}`;
        }
        case "set_blocklist": {
          if (!Array.isArray(cmd.packages)) throw new Error("packages array is required");
          const limitsMap =
            cmd.limits && typeof cmd.limits === "object" && !Array.isArray(cmd.limits)
              ? (cmd.limits as Record<string, unknown>)
              : null;
          const limitsArr = Array.isArray(cmd.limits) ? cmd.limits : null;
          const existing = gk.getGatekeeperSnapshot().blocklist;
          const existingByPkg = new Map(existing.map((b) => [b.packageName, b]));
          const nextList: GatekeeperBlockedApp[] = [];
          cmd.packages.forEach((rawPkg, idx) => {
            const pkg = str(rawPkg);
            if (!pkg) return;
            const prev = existingByPkg.get(pkg);
            const rawLim = limitsMap ? num(limitsMap[pkg]) : limitsArr ? num(limitsArr[idx]) : NaN;
            const dailyLimitMinutes = Number.isFinite(rawLim) && rawLim >= 0
              ? Math.floor(rawLim)
              : (prev?.dailyLimitMinutes ?? GATEKEEPER_BALANCE.defaultBlocklistDailyLimitMinutes);
            nextList.push({
              packageName: pkg,
              label: prev?.label ?? pkg,
              dailyLimitMinutes,
              lockDuringGate: prev?.lockDuringGate ?? true,
            });
          });
          await gk.setBlocklist(nextList);
          const save = h.getHunterSnapshot().save;
          if (save) try { await pushSave(save); } catch {}
          return `Blocklist updated (${nextList.length} app(s))`;
        }
        case "set_allowlist": {
          if (!Array.isArray(cmd.packages)) throw new Error("packages array is required");
          const pkgs = cmd.packages.map((p) => str(p)).filter(Boolean);
          await gk.setAllowlist(pkgs);
          const save = h.getHunterSnapshot().save;
          if (save) try { await pushSave(save); } catch {}
          return `Allowlist updated (${pkgs.length} app(s))`;
        }
        case "gatekeeper_mode": {
          const modeRaw = str(cmd.mode) || str(cmd.value);
          if (modeRaw !== "off" && modeRaw !== "blocklist" && modeRaw !== "allowlist") {
            throw new Error("mode must be off, blocklist, or allowlist");
          }
          const onlyDuringGate =
            typeof cmd.allowlistOnlyDuringGate === "boolean"
              ? cmd.allowlistOnlyDuringGate
              : undefined;
          await gk.setMode(modeRaw as GatekeeperMode, {
            allowlistOnlyDuringGate: onlyDuringGate,
          });
          const save = h.getHunterSnapshot().save;
          if (save) try { await pushSave(save); } catch {}
          toast(`Gatekeeper mode: ${modeRaw.toUpperCase()}`, "cyan");
          return `Gatekeeper mode set to ${modeRaw}`;
        }
        case "gatekeeper_status": {
          const snap = gk.getGatekeeperSnapshot();
          return JSON.stringify({
            mode: snap.mode,
            costMode: snap.costMode,
            allowlistOnlyDuringGate: snap.allowlistOnlyDuringGate,
            blocklistCount: snap.blocklist.length,
            allowlistCount: snap.allowlist.length,
            activePasses: Object.values(snap.activePasses).map((p) => ({
              packageName: p.packageName,
              expiresAt: p.expiresAt,
              durationMinutes: p.durationMinutes,
              grantedBy: p.grantedBy,
            })),
            manualLocks: Object.values(snap.manualLocks).map((l) => ({
              packageName: l.packageName,
              lockedUntil: l.lockedUntil,
            })),
            today: {
              dateKey: snap.today.dateKey,
              checkIns: snap.today.checkIns,
              passesGranted: snap.today.passesGranted,
              passMinutesGranted: snap.today.passMinutesGranted,
              holds: snap.today.holds,
              emergencyOverrides: snap.today.emergencyOverrides,
            },
            disciplineStreak: snap.disciplineStreak,
            permissions: gk.permissions,
          });
        }

        case "import_file": {
          const parsed = parseImportFileCommand(cmd);
          const res = await importFileToVault(v.getVaultFsAdapter(), parsed, Date.now());
          await v.refreshVault();
          if (res.status === "duplicate") {
            toast(`Already in vault: ${parsed.filename}`, "cyan");
            return JSON.stringify({ status: "duplicate", path: res.existingPath, sha256: res.sha256 });
          }
          toast(`Imported to vault: ${res.entry.path}`, "cyan");
          return JSON.stringify({ status: "added", ...fileMeta(res.entry), sha256: res.entry.sha256 });
        }
        case "list_files": {
          await v.refreshVault();
          const limit = Math.max(1, Math.min(100, Math.floor(num(cmd.limit)) || 50));
          const matched = matchFiles(v.getVaultSnapshot().files, cmd, false).slice(0, limit);
          return JSON.stringify({ files: matched.map(fileMeta) });
        }
        case "export_files": {
          await v.refreshVault();
          const limit = Math.max(1, Math.min(20, Math.floor(num(cmd.limit)) || 10));
          const matched = matchFiles(v.getVaultSnapshot().files, cmd, true).slice(0, limit);
          const files: Array<Record<string, unknown>> = [];
          const skipped: Array<Record<string, unknown>> = [];
          let totalBase64 = 0;
          for (const f of matched) {
            const estBase64 = Math.ceil(f.bytes / 3) * 4;
            if (totalBase64 + estBase64 > EXPORT_BASE64_CAP) {
              skipped.push({ ...fileMeta(f), reason: "exceeds 8MB total export cap" });
              continue;
            }
            try {
              const uri = v.getVaultFsAdapter().resolveAbsoluteUri(f.path);
              const base64 = await FileSystemLegacy.readAsStringAsync(uri, {
                encoding: FileSystemLegacy.EncodingType.Base64,
              });
              if (totalBase64 + base64.length > EXPORT_BASE64_CAP) {
                skipped.push({ ...fileMeta(f), reason: "exceeds 8MB total export cap" });
                continue;
              }
              totalBase64 += base64.length;
              files.push({ ...fileMeta(f), base64 });
            } catch (err) {
              skipped.push({ ...fileMeta(f), reason: err instanceof Error ? err.message : String(err) });
            }
          }
          return JSON.stringify({ files, skipped, totalBase64Bytes: totalBase64 });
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
            await markNezuCommand(row.id, "applied", result, result.length);
            await setLastNezuCommandStatus(
              `${str(row.command.type)} applied: ${result.slice(0, 200)}`,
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
