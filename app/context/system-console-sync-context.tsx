import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as DocumentPicker from "expo-document-picker";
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
import { Platform } from "react-native";

import { parseOfflineCommand } from "@/lib/architect-offline";
import { createBackupZip } from "@/lib/backup-service";
import {
  applyConsoleChangeZip,
  CONSOLE_SYNC_STORAGE_KEY,
  createEmptyConsoleSyncState,
  markConsoleCommandHandled,
  previewConsoleChangeZip,
  sanitizeConsoleSyncState,
  type ConsoleChangePreview,
  type ConsoleSyncState,
  type PendingConsoleCommand,
} from "@/lib/console-sync";
import {
  copyExternalUriToTempFile,
  createExpoZipFileSink,
  createExpoZipFileSource,
  createTempCacheFileUri,
  deleteTempFile,
  exportLocalFileToSafDirectory,
} from "@/lib/vault-fs-expo";
import { useSystemArchitect } from "./system-architect-context";
import { useSystemHunter } from "./system-hunter-context";
import { useSystemQuests } from "./system-quests-context";
import { useSystemSettings } from "./system-settings-context";
import { useSystemVault } from "./system-vault-context";

export type PendingConsoleImportState = {
  tempZipUri: string;
  fileName: string;
  preview: ConsoleChangePreview;
};

type SystemConsoleSyncContextValue = {
  isReady: boolean;
  syncState: ConsoleSyncState;
  pendingCommands: PendingConsoleCommand[];
  busyMessage: string | null;
  pendingImport: PendingConsoleImportState | null;
  exportConsoleSnapshotZip: () => Promise<
    { ok: true; message: string } | { ok: false; cancelled?: boolean; error?: string }
  >;
  pickAndPreviewConsoleChangeZip: () => Promise<
    | { ok: true; preview: ConsoleChangePreview }
    | { ok: false; cancelled?: boolean; error?: string }
  >;
  confirmApplyConsoleChangeZip: () => Promise<
    { ok: true; message: string } | { ok: false; error?: string }
  >;
  cancelPendingConsoleImport: () => Promise<void>;
  runPendingConsoleCommand: (
    commandId: string,
  ) => Promise<{ ok: boolean; message: string }>;
  dismissPendingConsoleCommand: (commandId: string) => Promise<void>;
};

const SystemConsoleSyncContext = createContext<SystemConsoleSyncContextValue | null>(
  null,
);

export function SystemConsoleSyncProvider({ children }: { children: ReactNode }) {
  const hunter = useSystemHunter();
  const quests = useSystemQuests();
  const vault = useSystemVault();
  const architect = useSystemArchitect();
  const { settings, isOffline, triggerFeedback } = useSystemSettings();

  const [isReady, setIsReady] = useState(false);
  const [syncState, setSyncState] = useState<ConsoleSyncState>(
    createEmptyConsoleSyncState,
  );
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [pendingImport, setPendingImport] =
    useState<PendingConsoleImportState | null>(null);

  const syncRef = useRef<ConsoleSyncState>(syncState);
  const mountedRef = useRef(true);

  useEffect(() => {
    syncRef.current = syncState;
  }, [syncState]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const persistSyncState = useCallback(async (next: ConsoleSyncState) => {
    const clean = sanitizeConsoleSyncState(next);
    syncRef.current = clean;
    if (mountedRef.current) {
      setSyncState(clean);
    }
    try {
      await AsyncStorage.setItem(CONSOLE_SYNC_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Keep running offline in memory if write fails.
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(CONSOLE_SYNC_STORAGE_KEY);
        if (raw && active) {
          const clean = sanitizeConsoleSyncState(JSON.parse(raw));
          syncRef.current = clean;
          setSyncState(clean);
        }
      } catch {
        // Use empty sync state on unreadable JSON.
      } finally {
        if (active) {
          setIsReady(true);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const exportConsoleSnapshotZip = useCallback(async (): Promise<
    { ok: true; message: string } | { ok: false; cancelled?: boolean; error?: string }
  > => {
    if (Platform.OS === "web") {
      return {
        ok: false,
        error: "Exporting a Console Snapshot ZIP is available on Android/iOS.",
      };
    }
    if (!hunter.save) {
      return { ok: false, error: "Save data is not ready." };
    }
    const nowMs = Date.now();
    const stamp = new Date(nowMs).toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const fileNameNoExt = `the-system-snapshot-${stamp}`;
    const localZipUri = createTempCacheFileUri(`${fileNameNoExt}.zip`);
    const appVersion = Constants.expoConfig?.version ?? "1.0.0";

    setBusyMessage("Preparing Console Snapshot ZIP...");
    let writer: ReturnType<typeof createExpoZipFileSink> | null = null;
    try {
      const nextSync: ConsoleSyncState = {
        ...syncRef.current,
        lastExportedSnapshotAt: nowMs,
      };
      writer = createExpoZipFileSink(localZipUri);
      const created = await createBackupZip({
        sink: writer.sink,
        fs: vault.getVaultFsAdapter(),
        save: hunter.save,
        questsState: quests.questsState,
        semester: hunter.semester,
        settings,
        auditLog: architect.auditLog,
        consoleSyncState: nextSync,
        includeVaultBinaries: false,
        appVersion,
        nowMs,
      });
      writer.close();
      writer = null;

      if (!created.ok) {
        await deleteTempFile(localZipUri);
        return { ok: false, error: created.error };
      }

      if (Platform.OS !== "android") {
        await persistSyncState(nextSync);
        return {
          ok: true,
          message: `Snapshot ZIP created (${created.vaultFileCount} indexed files, no binaries or keys).`,
        };
      }

      setBusyMessage("Choose a folder to save Console Snapshot ZIP...");
      const exported = await exportLocalFileToSafDirectory(
        localZipUri,
        fileNameNoExt,
        "application/zip",
      );
      await deleteTempFile(localZipUri);
      if (exported.status === "cancelled") {
        return { ok: false, cancelled: true };
      }
      await persistSyncState(nextSync);
      return {
        ok: true,
        message: `Snapshot saved (${created.vaultFileCount} indexed files · keys excluded).`,
      };
    } catch (error) {
      writer?.close();
      await deleteTempFile(localZipUri);
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Snapshot export failed.",
      };
    } finally {
      if (mountedRef.current) {
        setBusyMessage(null);
      }
    }
  }, [architect.auditLog, hunter.save, hunter.semester, persistSyncState, quests.questsState, settings, vault]);

  const cancelPendingConsoleImport = useCallback(async () => {
    const prev = pendingImport;
    setPendingImport(null);
    if (prev) {
      await deleteTempFile(prev.tempZipUri);
    }
  }, [pendingImport]);

  const pickAndPreviewConsoleChangeZip = useCallback(async (): Promise<
    | { ok: true; preview: ConsoleChangePreview }
    | { ok: false; cancelled?: boolean; error?: string }
  > => {
    if (Platform.OS === "web") {
      return {
        ok: false,
        error: "Importing a Console Change ZIP runs on Android/iOS.",
      };
    }
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        multiple: false,
        type: ["application/zip", "application/x-zip-compressed", "*/*"],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets || picked.assets.length === 0) {
        return { ok: false, cancelled: true };
      }
      const asset = picked.assets[0];
      setBusyMessage("Inspecting Console Change ZIP...");
      const tempZipUri = await copyExternalUriToTempFile(
        asset.uri,
        `console_change_${Date.now()}.zip`,
      );

      let reader: ReturnType<typeof createExpoZipFileSource> | null = null;
      try {
        reader = createExpoZipFileSource(tempZipUri);
        const preview = await previewConsoleChangeZip(reader.source, {
          syncState: syncRef.current,
          existingVaultFiles: vault.getVaultSnapshot().files,
          semester: hunter.semester,
        });
        reader.close();
        reader = null;

        if (!preview.ok) {
          await deleteTempFile(tempZipUri);
          return { ok: false, error: preview.error };
        }
        setPendingImport({
          tempZipUri,
          fileName: asset.name,
          preview,
        });
        return { ok: true, preview };
      } catch (error) {
        reader?.close();
        await deleteTempFile(tempZipUri);
        return {
          ok: false,
          error: error instanceof Error ? error.message : "Could not read change ZIP.",
        };
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Could not pick change ZIP.",
      };
    } finally {
      if (mountedRef.current) {
        setBusyMessage(null);
      }
    }
  }, [hunter.semester, vault]);

  const confirmApplyConsoleChangeZip = useCallback(async (): Promise<
    { ok: true; message: string } | { ok: false; error?: string }
  > => {
    const active = pendingImport;
    if (!active) {
      return { ok: false, error: "No Console Change ZIP selected." };
    }
    setBusyMessage("Applying verified Console changes...");
    let reader: ReturnType<typeof createExpoZipFileSource> | null = null;
    try {
      reader = createExpoZipFileSource(active.tempZipUri);
      const res = await applyConsoleChangeZip({
        source: reader.source,
        fs: vault.getVaultFsAdapter(),
        syncState: syncRef.current,
        semester: hunter.semester,
        nowMs: Date.now(),
        onProgress: (current, total, label) => {
          if (mountedRef.current) {
            setBusyMessage(`Applying ${current}/${total}: ${label}`);
          }
        },
      });
      reader.close();
      reader = null;

      if (!res.ok) {
        return { ok: false, error: res.error };
      }

      if (res.semesterChanged) {
        await hunter.updateSemester(() => res.nextSemester);
      }
      if (res.vaultChanged) {
        await vault.refreshVault();
      }
      await persistSyncState(res.nextSyncState);
      setPendingImport(null);
      await deleteTempFile(active.tempZipUri);
      triggerFeedback("confirm");

      return {
        ok: true,
        message: `Console sync: ${res.appliedCount} applied · ${res.queuedCommandsCount} AI queued · ${res.skippedDuplicateCount + res.alreadyProcessedCount} skipped · ${res.rejectedCount} rejected.`,
      };
    } catch (error) {
      reader?.close();
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Failed to apply change ZIP.",
      };
    } finally {
      if (mountedRef.current) {
        setBusyMessage(null);
      }
    }
  }, [hunter, pendingImport, persistSyncState, triggerFeedback, vault]);

  const runPendingConsoleCommand = useCallback(
    async (commandId: string): Promise<{ ok: boolean; message: string }> => {
      const cmd = syncRef.current.pendingCommands.find((c) => c.id === commandId);
      if (!cmd) {
        return { ok: false, message: "Queued command not found." };
      }
      const attachedFile = cmd.attachedVaultFileId
        ? vault.files.find((f) => f.id === cmd.attachedVaultFileId) ?? null
        : null;

      // Try local offline command first if offline or no API key is configured.
      if (isOffline || !architect.keyStatus.hasPrimaryKey) {
        const parsed = parseOfflineCommand(cmd.prompt, {
          modules: hunter.semester.modules,
          nowMs: Date.now(),
          tz: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || undefined },
        });
        if (parsed.matched) {
          let execRes: { ok: boolean; message: string } | null = null;
          if (parsed.kind === "add_quest") {
            execRes = await architect.applyLocalToolAction("manageQuests", {
              operation: "create_goal",
              title: parsed.title,
            });
          } else if (parsed.kind === "add_habit") {
            execRes = await architect.applyLocalToolAction("manageHabits", {
              operation: "create",
              title: parsed.title,
              stat: parsed.stat,
            });
          } else if (parsed.kind === "set_target") {
            execRes = await architect.applyLocalToolAction("manageQuests", {
              operation: "set_daily_target",
              targetMinutes: parsed.minutes,
            });
          } else if (parsed.kind === "add_reminder") {
            execRes = await architect.applyLocalToolAction(
              "scheduleSystemNotification",
              {
                operation: "create",
                title: parsed.title,
                triggerAtMs: parsed.triggerAtMs,
              },
            );
          }
          if (execRes?.ok) {
            await persistSyncState(
              markConsoleCommandHandled(
                syncRef.current,
                commandId,
                "applied",
                Date.now(),
                `Ran offline: ${execRes.message}`,
              ),
            );
            return { ok: true, message: execRes.message };
          }
        }
        return {
          ok: false,
          message: isOffline
            ? "Offline — connect to internet or add a Gemini key in Settings to run this Architect command."
            : "Add your Gemini API key in ARSENAL → Settings to run this Architect command.",
        };
      }

      const res = await architect.sendPrompt(cmd.prompt, attachedFile);
      if (res.ok) {
        await persistSyncState(
          markConsoleCommandHandled(
            syncRef.current,
            commandId,
            "applied",
            Date.now(),
            "Sent to Architect on phone.",
          ),
        );
        return { ok: true, message: "Command sent to Architect. Review any staged proposals below." };
      }
      return { ok: false, message: res.error ?? "Architect request failed." };
    },
    [architect, hunter.semester.modules, isOffline, persistSyncState, vault.files],
  );

  const dismissPendingConsoleCommand = useCallback(
    async (commandId: string) => {
      await persistSyncState(
        markConsoleCommandHandled(
          syncRef.current,
          commandId,
          "rejected",
          Date.now(),
          "Dismissed on phone.",
        ),
      );
      triggerFeedback("tap");
    },
    [persistSyncState, triggerFeedback],
  );

  const value = useMemo<SystemConsoleSyncContextValue>(
    () => ({
      isReady,
      syncState,
      pendingCommands: syncState.pendingCommands,
      busyMessage,
      pendingImport,
      exportConsoleSnapshotZip,
      pickAndPreviewConsoleChangeZip,
      confirmApplyConsoleChangeZip,
      cancelPendingConsoleImport,
      runPendingConsoleCommand,
      dismissPendingConsoleCommand,
    }),
    [
      busyMessage,
      cancelPendingConsoleImport,
      confirmApplyConsoleChangeZip,
      dismissPendingConsoleCommand,
      exportConsoleSnapshotZip,
      isReady,
      pendingImport,
      pickAndPreviewConsoleChangeZip,
      runPendingConsoleCommand,
      syncState,
    ],
  );

  return (
    <SystemConsoleSyncContext.Provider value={value}>
      {children}
    </SystemConsoleSyncContext.Provider>
  );
}

export function useSystemConsoleSync(): SystemConsoleSyncContextValue {
  const ctx = useContext(SystemConsoleSyncContext);
  if (!ctx) {
    throw new Error(
      "useSystemConsoleSync must be used within SystemConsoleSyncProvider",
    );
  }
  return ctx;
}
