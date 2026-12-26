import AsyncStorage from "@react-native-async-storage/async-storage";
import { fetch as expoFetch } from "expo/fetch";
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

import { SYSTEM_TIMINGS } from "@/constants/system-tokens";
import { runArchitectTurn, type ArchitectAttachedFilePayload } from "@/lib/architect-agent";
import {
  ARCHITECT_AUDIT_STORAGE_KEY,
  executePlannedToolMutation,
  planToolMutation,
  sanitizeAuditLog,
  undoAuditEntry,
  type ArchitectAuditEntry,
  type ArchitectLiveStore,
  type ArchitectToolName,
  type ArchitectToolProposal,
} from "@/lib/architect-audit";
import { loadArchitectKeys, maskApiKey } from "@/lib/architect-key-storage";
import {
  ARCHITECT_QUOTA_STORAGE_KEY,
  createDefaultQuotaState,
  sanitizeQuotaState,
  type ArchitectQuotaState,
} from "@/lib/architect-quota";
import { ARCHITECT_CONFIG } from "@/lib/balance";
import {
  buildRolling48hNotificationPlan,
  sanitizeCustomReminders,
  SYSTEM_REMINDERS_STORAGE_KEY,
  type CustomSystemReminder,
  type NotificationPlanResult,
} from "@/lib/notification-planner";
import { getLocalDateParts } from "@/lib/rules-engine";
import {
  getNotificationPermissionStatus,
  scheduleTestLocalNotification,
  syncRolling48hNotifications,
  type NotificationPermissionState,
} from "@/lib/system-notifications";
import type { VaultFileEntry } from "@/lib/vault-model";
import { useSystemGatekeeper } from "./system-gatekeeper-context";
import { useSystemHunter } from "./system-hunter-context";
import { useSystemQuests } from "./system-quests-context";
import { useSystemSettings } from "./system-settings-context";
import { useSystemVault } from "./system-vault-context";

export type ArchitectChatMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  time: number;
  attachedFileName?: string;
  error?: boolean;
};

export type ArchitectKeyStatus = {
  hasPrimaryKey: boolean;
  hasFallbackKey: boolean;
  primaryMasked: string;
  fallbackMasked: string;
};

export type NotificationStatus = {
  permission: NotificationPermissionState;
  scheduledCount: number;
  lastSyncedAt: number | null;
  lastError: string | null;
};

type SystemArchitectContextValue = {
  isReady: boolean;
  messages: ArchitectChatMessage[];
  isStreaming: boolean;
  streamingText: string;
  lastError: string | null;
  keyStatus: ArchitectKeyStatus;
  quotaState: ArchitectQuotaState;
  auditLog: ArchitectAuditEntry[];
  pendingProposals: ArchitectToolProposal[];
  customReminders: CustomSystemReminder[];
  notificationStatus: NotificationStatus;
  scheduledPlan: NotificationPlanResult | null;
  refreshKeyStatus: () => Promise<void>;
  sendPrompt: (
    text: string,
    attachedFile?: VaultFileEntry | null,
  ) => Promise<{ ok: boolean; error?: string }>;
  abortStream: () => void;
  clearChat: () => void;
  confirmProposal: (proposalId: string) => Promise<{ ok: boolean; message: string }>;
  rejectProposal: (proposalId: string) => void;
  undoAudit: (auditId: string) => Promise<{ ok: boolean; message: string; conflict?: boolean }>;
  applyLocalToolAction: (
    tool: ArchitectToolName,
    args: Record<string, unknown>,
  ) => Promise<{ ok: boolean; message: string; auditId?: string }>;
  addCustomReminder: (input: {
    title: string;
    body?: string;
    triggerAtMs: number;
  }) => Promise<{ ok: boolean; error?: string; reminder?: CustomSystemReminder }>;
  cancelCustomReminder: (reminderId: string) => Promise<{ ok: boolean; error?: string }>;
  rebuildNotificationsNow: (options?: {
    requestPermission?: boolean;
  }) => Promise<{ ok: boolean; message: string }>;
  sendTestNotification: () => Promise<{ ok: boolean; message: string }>;
};

const SystemArchitectContext = createContext<SystemArchitectContextValue | null>(null);

function getDeviceTz() {
  try {
    return { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || undefined };
  } catch {
    return { timeZone: undefined };
  }
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

const DEFAULT_KEY_STATUS: ArchitectKeyStatus = {
  hasPrimaryKey: false,
  hasFallbackKey: false,
  primaryMasked: "Not set",
  fallbackMasked: "Not set",
};

const DEFAULT_NOTIF_STATUS: NotificationStatus = {
  permission: "undetermined",
  scheduledCount: 0,
  lastSyncedAt: null,
  lastError: null,
};

export function SystemArchitectProvider({ children }: { children: ReactNode }) {
  const hunter = useSystemHunter();
  const quests = useSystemQuests();
  const vault = useSystemVault();
  const gatekeeper = useSystemGatekeeper();
  const { settings, isOffline, triggerFeedback } = useSystemSettings();

  const [isReady, setIsReady] = useState(false);
  const [messages, setMessages] = useState<ArchitectChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [lastError, setLastError] = useState<string | null>(null);
  const [keyStatus, setKeyStatus] = useState<ArchitectKeyStatus>(DEFAULT_KEY_STATUS);
  const [quotaState, setQuotaState] = useState<ArchitectQuotaState>(() =>
    createDefaultQuotaState(getLocalDateParts(Date.now(), getDeviceTz()).dateKey),
  );
  const [auditLog, setAuditLog] = useState<ArchitectAuditEntry[]>([]);
  const [pendingProposals, setPendingProposals] = useState<ArchitectToolProposal[]>([]);
  const [customReminders, setCustomReminders] = useState<CustomSystemReminder[]>([]);
  const [notificationStatus, setNotificationStatus] =
    useState<NotificationStatus>(DEFAULT_NOTIF_STATUS);
  const [scheduledPlan, setScheduledPlan] = useState<NotificationPlanResult | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const auditRef = useRef<ArchitectAuditEntry[]>([]);
  const quotaRef = useRef<ArchitectQuotaState>(quotaState);
  const remindersRef = useRef<CustomSystemReminder[]>([]);
  const messagesRef = useRef<ArchitectChatMessage[]>([]);
  const settingsRef = useRef(settings);
  const pendingRef = useRef<ArchitectToolProposal[]>([]);

  useEffect(() => {
    auditRef.current = auditLog;
  }, [auditLog]);
  useEffect(() => {
    quotaRef.current = quotaState;
  }, [quotaState]);
  useEffect(() => {
    remindersRef.current = customReminders;
  }, [customReminders]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    pendingRef.current = pendingProposals;
  }, [pendingProposals]);

  const persistAudit = useCallback(async (next: ArchitectAuditEntry[]) => {
    const trimmed = next.slice(-ARCHITECT_CONFIG.maxAuditEntries);
    auditRef.current = trimmed;
    setAuditLog(trimmed);
    try {
      await AsyncStorage.setItem(ARCHITECT_AUDIT_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // Keep running offline in memory.
    }
  }, []);

  const persistQuota = useCallback(async (next: ArchitectQuotaState) => {
    quotaRef.current = next;
    setQuotaState(next);
    try {
      await AsyncStorage.setItem(ARCHITECT_QUOTA_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage failure.
    }
  }, []);

  const persistReminders = useCallback(async (next: CustomSystemReminder[]) => {
    remindersRef.current = next;
    setCustomReminders(next);
    try {
      await AsyncStorage.setItem(SYSTEM_REMINDERS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage failure.
    }
  }, []);

  const refreshKeyStatus = useCallback(async () => {
    const keys = await loadArchitectKeys();
    setKeyStatus({
      hasPrimaryKey: Boolean(keys.primaryKey),
      hasFallbackKey: Boolean(keys.fallbackKey),
      primaryMasked: maskApiKey(keys.primaryKey),
      fallbackMasked: maskApiKey(keys.fallbackKey),
    });
  }, []);

  // Load persisted audit, quota, reminders, and SecureStore key status once.
  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const todayKey = getLocalDateParts(Date.now(), getDeviceTz()).dateKey;
        const [rawAudit, rawQuota, rawReminders, permission] = await Promise.all([
          AsyncStorage.getItem(ARCHITECT_AUDIT_STORAGE_KEY),
          AsyncStorage.getItem(ARCHITECT_QUOTA_STORAGE_KEY),
          AsyncStorage.getItem(SYSTEM_REMINDERS_STORAGE_KEY),
          getNotificationPermissionStatus(),
        ]);
        if (!mounted) return;
        if (rawAudit) {
          const parsed = sanitizeAuditLog(JSON.parse(rawAudit));
          auditRef.current = parsed;
          setAuditLog(parsed);
        }
        if (rawQuota) {
          const parsed = sanitizeQuotaState(JSON.parse(rawQuota), todayKey);
          quotaRef.current = parsed;
          setQuotaState(parsed);
        }
        if (rawReminders) {
          const parsed = sanitizeCustomReminders(JSON.parse(rawReminders));
          remindersRef.current = parsed;
          setCustomReminders(parsed);
        }
        setNotificationStatus((prev) => ({ ...prev, permission }));
        await refreshKeyStatus();
      } catch {
        // Proceed cleanly with defaults.
      } finally {
        if (mounted) {
          setIsReady(true);
        }
      }
    })();

    return () => {
      mounted = false;
      abortRef.current?.abort();
    };
  }, [refreshKeyStatus]);

  // Live store bridge connecting pure Architect tools to the real contexts.
  const buildLiveStore = useCallback((): ArchitectLiveStore => {
    return {
      getSave: () => {
        const snap = hunter.getHunterSnapshot();
        if (!snap.save) {
          throw new Error("Save data is not ready.");
        }
        return snap.save;
      },
      getQuestsState: () => quests.getQuestsSnapshot(),
      getSemester: () => hunter.getHunterSnapshot().semester,
      getWeeklyMinutesByModule: () => hunter.getHunterSnapshot().weeklyMinutesByModule,
      getVaultFiles: () => vault.getVaultSnapshot().files,
      getTrashedVaultFiles: () => vault.getVaultSnapshot().trashedFiles,
      getCustomReminders: () => remindersRef.current,
      getNowMs: () => Date.now(),
      getTz: () => getDeviceTz(),

      createWeeklyGoal: async (goal) => {
        const res = quests.addWeeklyGoal({
          id: goal.id,
          weekKey: goal.weekKey,
          title: goal.title,
          moduleId: goal.moduleId,
          targetMinutes: goal.targetMinutes,
          createdAt: goal.createdAt,
        });
        return { ok: res.ok, error: res.error };
      },
      updateWeeklyGoal: async (goalId, patch) => {
        quests.updateWeeklyGoal(goalId, patch);
        return { ok: true };
      },
      setWeeklyGoalArchived: async (goalId, archived) => {
        quests.setWeeklyGoalArchived(goalId, archived);
        return { ok: true };
      },
      deleteWeeklyGoal: async (goalId) => {
        quests.removeWeeklyGoal(goalId);
        return { ok: true };
      },
      setDailyStudyTarget: async (minutes) => {
        quests.setDailyStudyTarget(minutes);
        return { ok: true };
      },
      createBossRaid: async (input) => {
        const res = await hunter.createExamBossRaid({
          id: input.id,
          moduleId: input.moduleId,
          moduleName: input.moduleName,
          title: input.title,
          examDateMs: input.examDateMs,
          targetMinutes: input.targetMinutes,
        });
        return res.ok ? { ok: true } : { ok: false, error: res.error };
      },
      updateBossRaid: async (raidId, patch) => hunter.updateExamBossRaid(raidId, patch),
      setBossRaidArchived: async (raidId, archived) =>
        hunter.setExamBossRaidArchived(raidId, archived),
      deleteBossRaid: async (raidId) => hunter.deleteExamBossRaid(raidId),

      createHabit: async (habit) => {
        const res = quests.addHabit({
          id: habit.id,
          title: habit.title,
          stat: habit.stat,
          category: habit.category,
          createdAt: habit.createdAt,
        });
        return { ok: res.ok, error: res.error };
      },
      updateHabit: async (habitId, patch) => {
        quests.updateHabit(habitId, patch);
        return { ok: true };
      },
      setHabitArchived: async (habitId, archived) => {
        if (archived) {
          quests.archiveHabit(habitId);
        } else {
          quests.unarchiveHabit(habitId);
        }
        return { ok: true };
      },
      deleteHabit: async (habitId) => {
        quests.deleteHabit(habitId);
        return { ok: true };
      },

      replaceModule: async (moduleId, nextModule) => {
        await hunter.updateSemester((prev) => ({
          ...prev,
          modules: prev.modules.map((m) => (m.id === moduleId ? nextModule : m)),
        }));
        return { ok: true };
      },

      equipSlot: async (slot, itemId) => {
        if (slot === "weapon") return hunter.equipWeaponSlot(itemId as never);
        if (slot === "armor") return hunter.equipArmorSlot(itemId as never);
        if (slot === "artifact") return hunter.equipArtifactSlot(itemId as never);
        return hunter.equipShadowSlot(itemId as never);
      },
      renameHunter: async (nextName) => {
        const res = await hunter.renameHunterProfile(nextName);
        return res.ok ? { ok: true } : { ok: false, error: res.error };
      },
      allocateStats: async (allocation) => {
        const res = hunter.allocateStats(allocation);
        return res.ok ? { ok: true } : { ok: false, error: res.error };
      },
      revertStatAllocation: async (allocation) => {
        const res = await hunter.revertAllocatedStats(allocation);
        return res.ok ? { ok: true } : { ok: false, error: res.error };
      },

      updateVaultFile: async (fileId, patch) => vault.updateFileMetadata(fileId, patch),
      trashVaultFile: async (fileId) => vault.trashFile(fileId),
      restoreVaultFile: async (fileId) => vault.restoreFromTrash(fileId),

      createCustomReminder: async (reminder) => {
        const next = [...remindersRef.current.filter((r) => r.id !== reminder.id), reminder];
        await persistReminders(next);
        return { ok: true };
      },
      cancelCustomReminder: async (reminderId) => {
        const next = remindersRef.current.map((r) =>
          r.id === reminderId ? { ...r, cancelled: true } : r,
        );
        await persistReminders(next);
        return { ok: true };
      },
      restoreCustomReminder: async (reminderId) => {
        const next = remindersRef.current.map((r) =>
          r.id === reminderId ? { ...r, cancelled: false } : r,
        );
        await persistReminders(next);
        return { ok: true };
      },

      getGatekeeperState: () => gatekeeper.getGatekeeperSnapshot(),
      evaluateGatekeeperPass: ({ packageName, requestedMinutes }) =>
        gatekeeper.evaluatePass({
          packageName,
          requestedMinutes,
          grantedBy: "architect",
        }),
      grantGatekeeperPass: async ({ packageName, requestedMinutes, reason }) => {
        const res = await gatekeeper.requestPass({
          packageName,
          requestedMinutes,
          grantedBy: "architect",
          reason,
        });
        if (!res.ok) {
          return { ok: false, error: res.message };
        }
        return {
          ok: true,
          summary: `PASS granted: ${packageName} (${res.pass.durationMinutes}m)`,
        };
      },
      recordGatekeeperHold: async (packageName) => {
        await gatekeeper.recordHold(packageName);
        return { ok: true };
      },
    };
  }, [gatekeeper, hunter, persistReminders, quests, vault]);

  // ── 48-hour rolling local notification scheduler ───────────────────────

  const rebuildNotificationsNow = useCallback(
    async (options?: {
      requestPermission?: boolean;
    }): Promise<{ ok: boolean; message: string }> => {
      const snap = hunter.getHunterSnapshot();
      if (!snap.save) {
        return { ok: false, message: "Save data is not ready." };
      }
      const plan = buildRolling48hNotificationPlan({
        nowMs: Date.now(),
        tz: getDeviceTz(),
        save: snap.save,
        questsState: quests.getQuestsSnapshot(),
        semester: snap.semester,
        settings: settingsRef.current,
        customReminders: remindersRef.current,
      });
      setScheduledPlan(plan);

      const syncRes = await syncRolling48hNotifications(plan, {
        requestPermission: Boolean(options?.requestPermission),
      });
      setNotificationStatus({
        permission: syncRes.permission,
        scheduledCount: syncRes.scheduledCount,
        lastSyncedAt: Date.now(),
        lastError: syncRes.error ?? null,
      });

      if (!settingsRef.current.notificationsEnabled) {
        return { ok: true, message: "Local reminders disabled." };
      }
      if (syncRes.permission === "web") {
        return { ok: true, message: `Planned ${plan.notifications.length} reminder(s) (native only).` };
      }
      if (!syncRes.ok) {
        return {
          ok: false,
          message:
            syncRes.error ??
            (syncRes.permission === "denied"
              ? "Notification permission denied. Enable in Android settings."
              : "Tap Sync 48 h Reminders to grant permission."),
        };
      }
      return {
        ok: true,
        message: `Scheduled ${syncRes.scheduledCount} reminder(s) for the next 48 h.`,
      };
    },
    [hunter, quests],
  );

  // Debounced automatic rebuild on relevant state changes (never pops OS permission dialog).
  const notifDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dailyClaimKey = hunter.save
    ? Object.keys(hunter.save.progress.claimedDailyQuestSetDates ?? {}).length
    : 0;
  const penaltyId = hunter.save?.pendingPenaltyQuest?.id ?? null;
  const penaltyResolved = hunter.save?.pendingPenaltyQuest?.resolvedAt ?? null;
  const penaltyIgnored = hunter.save?.pendingPenaltyQuest?.ignoredAt ?? null;
  const raidStamp = (hunter.save?.progress.bossRaids ?? [])
    .map((r) => `${r.id}:${r.status}:${r.archived ? 1 : 0}:${r.examDateMs}:${r.damageMinutes}`)
    .join("|");
  const reminderStamp = customReminders
    .map((r) => `${r.id}:${r.cancelled ? 1 : 0}:${r.triggerAtMs}`)
    .join("|");

  useEffect(() => {
    if (!isReady || hunter.status !== "ready" || !hunter.save) {
      return;
    }
    if (notifDebounceRef.current) {
      clearTimeout(notifDebounceRef.current);
    }
    notifDebounceRef.current = setTimeout(() => {
      notifDebounceRef.current = null;
      void rebuildNotificationsNow({ requestPermission: false });
    }, SYSTEM_TIMINGS.saveDebounceMs);
    return () => {
      if (notifDebounceRef.current) {
        clearTimeout(notifDebounceRef.current);
      }
    };
  }, [
    dailyClaimKey,
    hunter.save,
    hunter.status,
    isReady,
    penaltyId,
    penaltyIgnored,
    penaltyResolved,
    quests.questsState.dailyStudyTargetMinutes,
    raidStamp,
    rebuildNotificationsNow,
    reminderStamp,
    settings.dailyReminderHour,
    settings.dailyReminderMinute,
    settings.notificationsEnabled,
    settings.quietHoursEnabled,
    settings.quietHoursEndHour,
    settings.quietHoursStartHour,
  ]);

  // Rebuild 48 h schedule every time app returns to foreground.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active" && isReady && hunter.status === "ready") {
        void rebuildNotificationsNow({ requestPermission: false });
        void refreshKeyStatus();
      }
    });
    return () => sub.remove();
  }, [hunter.status, isReady, rebuildNotificationsNow, refreshKeyStatus]);

  const sendTestNotification = useCallback(async () => {
    const res = await scheduleTestLocalNotification();
    if (!res.ok) {
      return { ok: false, message: res.error ?? "Failed to send test notification." };
    }
    return {
      ok: true,
      message: "Test notification scheduled for 5 seconds from now.",
    };
  }, []);

  // ── Chat, Proposals, Audit & Undo ───────────────────────────────────────

  const abortStream = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
  }, []);

  const clearChat = useCallback(() => {
    abortStream();
    setMessages([]);
    setStreamingText("");
    setLastError(null);
  }, [abortStream]);

  const appendMessage = useCallback((msg: ArchitectChatMessage) => {
    setMessages((prev) => [...prev, msg].slice(-ARCHITECT_CONFIG.maxChatMessages));
  }, []);

  const sendPrompt = useCallback(
    async (
      rawText: string,
      attachedVaultFile?: VaultFileEntry | null,
    ): Promise<{ ok: boolean; error?: string }> => {
      const prompt = rawText.trim();
      if (!prompt) {
        return { ok: false, error: "Enter a message first." };
      }
      if (isStreaming) {
        return { ok: false, error: "Architect is already responding." };
      }
      if (isOffline) {
        const msg =
          "Offline — Gemini requests are not silently queued. Use the Local tab or offline commands.";
        setLastError(msg);
        return { ok: false, error: msg };
      }

      const keys = await loadArchitectKeys();
      setKeyStatus({
        hasPrimaryKey: Boolean(keys.primaryKey),
        hasFallbackKey: Boolean(keys.fallbackKey),
        primaryMasked: maskApiKey(keys.primaryKey),
        fallbackMasked: maskApiKey(keys.fallbackKey),
      });
      if (!keys.primaryKey) {
        const msg =
          "No Gemini API key configured in SecureStore. Add your key in ARSENAL → Settings or use the Local tab offline.";
        setLastError(msg);
        return { ok: false, error: msg };
      }

      let attachedPayload: ArchitectAttachedFilePayload | null = null;
      if (attachedVaultFile) {
        const readRes = await vault.readVaultFileForArchitect(attachedVaultFile);
        if (!readRes.ok) {
          setLastError(readRes.error);
          return { ok: false, error: readRes.error };
        }
        attachedPayload = {
          fileId: attachedVaultFile.id,
          fileName: readRes.fileName,
          mime: readRes.mime,
          kind: readRes.kind,
          content: readRes.content,
          truncated: readRes.truncated,
        };
      }

      setLastError(null);
      const userMsg: ArchitectChatMessage = {
        id: makeId("msg_u"),
        role: "user",
        text: prompt,
        time: Date.now(),
        ...(attachedVaultFile ? { attachedFileName: attachedVaultFile.name } : {}),
      };
      const priorConversation = [...messagesRef.current, userMsg]
        .filter((m): m is ArchitectChatMessage & { role: "user" | "assistant" } =>
          m.role === "user" || m.role === "assistant",
        )
        .slice(-12)
        .map((m) => ({ role: m.role, text: m.text }));

      appendMessage(userMsg);
      setIsStreaming(true);
      setStreamingText("");

      const controller = new AbortController();
      abortRef.current = controller;
      const store = buildLiveStore();
      let stagedThisTurn = 0;

      try {
        const result = await runArchitectTurn({
          messages: priorConversation,
          modelId: settingsRef.current.architectModelId,
          primaryKey: keys.primaryKey,
          fallbackKey: keys.fallbackKey,
          mode: settingsRef.current.architectMode,
          attachedFile: attachedPayload,
          store,
          quotaState: quotaRef.current,
          fetchImpl: expoFetch as unknown as typeof globalThis.fetch,
          abortSignal: controller.signal,
          onTextDelta: (delta) => {
            setStreamingText((prev) => prev + delta);
          },
          onStageProposal: (proposal, auditEntry) => {
            stagedThisTurn += 1;
            setPendingProposals((prev) => [...prev, proposal]);
            void persistAudit([...auditRef.current, auditEntry]);
          },
          onRecordAudit: (auditEntry) => {
            void persistAudit([...auditRef.current, auditEntry]);
          },
        });

        await persistQuota(result.quotaState);
        setStreamingText("");

        if (result.ok) {
          appendMessage({
            id: makeId("msg_a"),
            role: "assistant",
            text:
              result.text.trim() ||
              (stagedThisTurn > 0
                ? "Action staged. Review the confirmation sheet below before applying."
                : "The Architect returned no reply. Try again."),
            time: Date.now(),
          });
          if (result.usedFailoverKey) {
            appendMessage({
              id: makeId("msg_s"),
              role: "system",
              text: "Primary key was rejected; failover key succeeded.",
              time: Date.now(),
            });
          }
          return { ok: true };
        }

        const errText = result.errorMessage ?? "Architect request failed.";
        setLastError(errText);
        appendMessage({
          id: makeId("msg_e"),
          role: "system",
          text: errText,
          time: Date.now(),
          error: true,
        });
        return { ok: false, error: errText };
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Unexpected Architect error. Offline tools remain available.";
        setStreamingText("");
        setLastError(msg);
        appendMessage({
          id: makeId("msg_e"),
          role: "system",
          text: msg,
          time: Date.now(),
          error: true,
        });
        return { ok: false, error: msg };
      } finally {
        abortRef.current = null;
        setIsStreaming(false);
      }
    },
    [appendMessage, buildLiveStore, isOffline, isStreaming, persistAudit, persistQuota, vault],
  );

  const confirmProposal = useCallback(
    async (proposalId: string): Promise<{ ok: boolean; message: string }> => {
      const proposal = pendingRef.current.find((p) => p.proposalId === proposalId);
      if (!proposal) {
        return { ok: false, message: "Proposal is no longer pending." };
      }
      setPendingProposals((prev) => prev.filter((p) => p.proposalId !== proposalId));
      const store = buildLiveStore();
      const exec = await executePlannedToolMutation(store, proposal.tool, proposal.args);

      if (!exec.ok) {
        const nextAudit = auditRef.current.map((entry) =>
          entry.id === proposal.auditId
            ? { ...entry, status: "failed" as const, error: exec.error }
            : entry,
        );
        await persistAudit(nextAudit);
        return { ok: false, message: exec.error };
      }

      const nextAudit = auditRef.current.map((entry) =>
        entry.id === proposal.auditId
          ? { ...entry, status: "applied" as const }
          : entry,
      );
      await persistAudit(nextAudit);
      if (
        proposal.tool === "scheduleSystemNotification" &&
        proposal.args.operation === "create"
      ) {
        void rebuildNotificationsNow({ requestPermission: true });
      }
      triggerFeedback("confirm");
      return { ok: true, message: `Applied: ${proposal.summary}` };
    },
    [buildLiveStore, persistAudit, rebuildNotificationsNow, triggerFeedback],
  );

  const rejectProposal = useCallback(
    (proposalId: string) => {
      const proposal = pendingRef.current.find((p) => p.proposalId === proposalId);
      if (!proposal) return;
      setPendingProposals((prev) => prev.filter((p) => p.proposalId !== proposalId));
      const nextAudit = auditRef.current.map((entry) =>
        entry.id === proposal.auditId
          ? { ...entry, status: "rejected" as const }
          : entry,
      );
      void persistAudit(nextAudit);
      triggerFeedback("tap");
    },
    [persistAudit, triggerFeedback],
  );

  const undoAudit = useCallback(
    async (
      auditId: string,
    ): Promise<{ ok: boolean; message: string; conflict?: boolean }> => {
      const entry = auditRef.current.find((e) => e.id === auditId);
      if (!entry) {
        return { ok: false, message: "Audit entry not found." };
      }
      const store = buildLiveStore();
      const res = await undoAuditEntry(store, entry, Date.now());
      if (!res.ok) {
        return {
          ok: false,
          message: res.message,
          conflict: res.reason === "CONFLICT_MODIFIED_SINCE",
        };
      }
      const nextAudit = auditRef.current.map((e) =>
        e.id === auditId ? res.updatedEntry : e,
      );
      await persistAudit(nextAudit);
      triggerFeedback("confirm");
      return { ok: true, message: res.message };
    },
    [buildLiveStore, persistAudit, triggerFeedback],
  );

  const applyLocalToolAction = useCallback(
    async (
      tool: ArchitectToolName,
      args: Record<string, unknown>,
    ): Promise<{ ok: boolean; message: string; auditId?: string }> => {
      const store = buildLiveStore();
      const plan = planToolMutation(store, tool, args);
      if (!plan.ok) {
        return { ok: false, message: plan.error };
      }
      const exec = await executePlannedToolMutation(store, tool, plan.normalizedArgs);
      const nowMs = Date.now();
      const auditId = makeId("aud");
      const entry: ArchitectAuditEntry = {
        id: auditId,
        time: nowMs,
        tool,
        args,
        before: plan.before,
        after: plan.after,
        source: "offline_command",
        status: exec.ok ? "applied" : "failed",
        undoneAt: null,
        summary: plan.summary,
        ...(exec.ok ? {} : { error: exec.error }),
      };
      await persistAudit([...auditRef.current, entry]);
      if (!exec.ok) {
        return { ok: false, message: exec.error, auditId };
      }
      triggerFeedback("confirm");
      return { ok: true, message: plan.summary, auditId };
    },
    [buildLiveStore, persistAudit, triggerFeedback],
  );

  const addCustomReminder = useCallback(
    async (input: { title: string; body?: string; triggerAtMs: number }) => {
      const title = input.title.trim();
      if (!title) {
        return { ok: false, error: "Reminder title is required." };
      }
      if (!Number.isFinite(input.triggerAtMs) || input.triggerAtMs <= Date.now()) {
        return { ok: false, error: "Reminder time must be in the future." };
      }
      const reminder: CustomSystemReminder = {
        id: makeId("rem"),
        title: title.slice(0, 100),
        body: (input.body ?? "").trim().slice(0, 240),
        triggerAtMs: Math.floor(input.triggerAtMs),
        createdAt: Date.now(),
        cancelled: false,
      };
      const res = await applyLocalToolAction("scheduleSystemNotification", {
        operation: "create",
        reminderId: reminder.id,
        title: reminder.title,
        body: reminder.body,
        triggerAtMs: reminder.triggerAtMs,
      });
      if (!res.ok) {
        return { ok: false, error: res.message };
      }
      void rebuildNotificationsNow({ requestPermission: true });
      return { ok: true, reminder };
    },
    [applyLocalToolAction, rebuildNotificationsNow],
  );

  const cancelCustomReminder = useCallback(
    async (reminderId: string) => {
      const res = await applyLocalToolAction("scheduleSystemNotification", {
        operation: "cancel",
        reminderId,
      });
      return res.ok ? { ok: true } : { ok: false, error: res.message };
    },
    [applyLocalToolAction],
  );

  const value = useMemo<SystemArchitectContextValue>(
    () => ({
      isReady,
      messages,
      isStreaming,
      streamingText,
      lastError,
      keyStatus,
      quotaState,
      auditLog,
      pendingProposals,
      customReminders,
      notificationStatus,
      scheduledPlan,
      refreshKeyStatus,
      sendPrompt,
      abortStream,
      clearChat,
      confirmProposal,
      rejectProposal,
      undoAudit,
      applyLocalToolAction,
      addCustomReminder,
      cancelCustomReminder,
      rebuildNotificationsNow,
      sendTestNotification,
    }),
    [
      isReady,
      messages,
      isStreaming,
      streamingText,
      lastError,
      keyStatus,
      quotaState,
      auditLog,
      pendingProposals,
      customReminders,
      notificationStatus,
      scheduledPlan,
      refreshKeyStatus,
      sendPrompt,
      abortStream,
      clearChat,
      confirmProposal,
      rejectProposal,
      undoAudit,
      applyLocalToolAction,
      addCustomReminder,
      cancelCustomReminder,
      rebuildNotificationsNow,
      sendTestNotification,
    ],
  );

  return (
    <SystemArchitectContext.Provider value={value}>
      {children}
    </SystemArchitectContext.Provider>
  );
}

export function useSystemArchitect(): SystemArchitectContextValue {
  const ctx = useContext(SystemArchitectContext);
  if (!ctx) {
    throw new Error("useSystemArchitect must be used within SystemArchitectProvider");
  }
  return ctx;
}
