import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystemLegacy from "expo-file-system/legacy";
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

import {
  ARCHITECT_AUDIT_STORAGE_KEY,
  sanitizeAuditLog,
} from "@/lib/architect-audit";
import { ARCHITECT_CONFIG } from "@/lib/balance";
import {
  CONSOLE_SYNC_STORAGE_KEY,
  createEmptyConsoleSyncState,
  sanitizeConsoleSyncState,
} from "@/lib/console-sync";
import {
  createBackupZip,
  previewBackupZip,
  restoreBackupZip,
  type BackupPreview,
} from "@/lib/backup-service";
import type { VaultFsAdapter } from "@/lib/vault-service";
import {
  copyExternalUriToTempFile,
  createExpoVaultFsAdapter,
  createExpoZipFileSink,
  createExpoZipFileSource,
  createTempCacheFileUri,
  deleteTempFile,
  exportLocalFileToSafDirectory,
  listSafFolderFilesRecursive,
  openVaultPdfExternally,
} from "@/lib/vault-fs-expo";
import {
  classifyVaultViewerKind,
  formatLedgerAsCsv,
  formatLedgerExportJson,
  type VaultCategory,
  type VaultFileEntry,
  type VaultTrashedEntry,
  type VaultViewerKind,
} from "@/lib/vault-model";
import {
  cancelStagedImport,
  commitStagedImport,
  emptyVaultTrash,
  ensureVaultStructure,
  loadTrashIndex,
  loadVaultIndex,
  moveVaultFileToTrash,
  purgeExpiredTrash,
  rebuildVaultIndex,
  restoreVaultFileFromTrash,
  stageBatchImport,
  updateVaultFileMetadata,
  type ImportSourceFile,
  type SkippedDuplicateItem,
  type StagedImportItem,
} from "@/lib/vault-service";
import { useSystemHunter } from "./system-hunter-context";
import { useSystemQuests } from "./system-quests-context";
import { useSystemSettings } from "./system-settings-context";

export type VaultStatus = "loading" | "ready" | "error" | "unsupported";

export type PendingRestoreState = {
  tempZipUri: string;
  fileName: string;
  preview: BackupPreview;
};

export type OpenVaultFileOutcome =
  | {
      ok: true;
      mode: "external_pdf" | "in_app_viewer";
      viewerKind: VaultViewerKind;
      uri: string;
    }
  | { ok: false; error: string; isPdfMissingReader?: boolean };

export type ImportSummary = {
  addedCount: number;
  skippedDuplicates: SkippedDuplicateItem[];
  failed: Array<{ name: string; error: string }>;
};

type SystemVaultContextValue = {
  status: VaultStatus;
  errorMessage: string | null;
  busyMessage: string | null;
  files: VaultFileEntry[];
  trashedFiles: VaultTrashedEntry[];
  stagedImports: StagedImportItem[];
  lastImportSummary: ImportSummary | null;
  clearLastImportSummary: () => void;
  stagedArchitectFileId: string | null;
  stagedArchitectFile: VaultFileEntry | null;
  setStagedArchitectFile: (fileId: string | null) => void;
  pendingRestore: PendingRestoreState | null;
  cancelPendingRestore: () => Promise<void>;
  refreshVault: () => Promise<void>;
  pickAndStageFiles: () => Promise<{ ok: boolean; error?: string; skippedCount?: number }>;
  pickAndStageFolder: () => Promise<{ ok: boolean; error?: string; skippedCount?: number }>;
  updateStagedItem: (
    stagingId: string,
    patch: { moduleId?: string; category?: VaultCategory; tags?: string[] },
  ) => void;
  confirmStagedImports: () => Promise<{ ok: boolean; addedCount?: number; error?: string }>;
  cancelPendingImports: () => Promise<void>;
  rebuildIndex: () => Promise<{ ok: boolean; indexedCount?: number; error?: string }>;
  updateFileMetadata: (
    fileId: string,
    patch: { tags?: string[]; moduleId?: string; category?: VaultCategory },
  ) => Promise<{ ok: boolean; error?: string }>;
  trashFile: (fileId: string) => Promise<{ ok: boolean; error?: string }>;
  restoreFromTrash: (fileId: string) => Promise<{ ok: boolean; error?: string }>;
  emptyTrash: () => Promise<{ ok: boolean; error?: string }>;
  getVaultSnapshot: () => {
    files: VaultFileEntry[];
    trashedFiles: VaultTrashedEntry[];
  };
  getVaultFsAdapter: () => VaultFsAdapter;
  readVaultFileForArchitect: (
    file: VaultFileEntry,
  ) => Promise<
    | {
        ok: true;
        fileName: string;
        mime: string;
        kind: "text" | "binary";
        content: string;
        truncated: boolean;
      }
    | { ok: false; error: string }
  >;
  openVaultFile: (file: VaultFileEntry) => Promise<OpenVaultFileOutcome>;
  createAndExportBackupZip: () => Promise<
    { ok: true; message: string } | { ok: false; cancelled?: boolean; error?: string }
  >;
  pickAndPreviewRestoreZip: () => Promise<
    { ok: true; preview: BackupPreview } | { ok: false; cancelled?: boolean; error?: string }
  >;
  confirmRestoreFromPreview: () => Promise<
    { ok: true; message: string } | { ok: false; error?: string }
  >;
  exportLedgerFile: (
    format: "json" | "csv",
  ) => Promise<{ ok: true; message: string } | { ok: false; cancelled?: boolean; error?: string }>;
};

const SystemVaultContext = createContext<SystemVaultContextValue | null>(null);

export function SystemVaultProvider({ children }: { children: ReactNode }) {
  const { save, semester, applyRestoredSaveAndSemester } = useSystemHunter();
  const { questsState, replaceQuestsState } = useSystemQuests();
  const { settings, updateSettings, replaceSettingsFromBackup } = useSystemSettings();

  const [status, setStatus] = useState<VaultStatus>(() =>
    Platform.OS === "web" ? "unsupported" : "loading",
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [files, setFiles] = useState<VaultFileEntry[]>([]);
  const [trashedFiles, setTrashedFiles] = useState<VaultTrashedEntry[]>([]);
  const [stagedImports, setStagedImports] = useState<StagedImportItem[]>([]);
  const [lastImportSummary, setLastImportSummary] = useState<ImportSummary | null>(null);
  const [stagedArchitectFileId, setStagedArchitectFileId] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<PendingRestoreState | null>(null);

  const fsRef = useRef(createExpoVaultFsAdapter());
  const mountedRef = useRef(true);
  const filesRef = useRef<VaultFileEntry[]>([]);
  const trashedFilesRef = useRef<VaultTrashedEntry[]>([]);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(() => {
    trashedFilesRef.current = trashedFiles;
  }, [trashedFiles]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshVault = useCallback(async () => {
    if (Platform.OS === "web") {
      setStatus("unsupported");
      return;
    }
    setStatus("loading");
    setErrorMessage(null);
    try {
      const fs = fsRef.current;
      await ensureVaultStructure(fs, semester.modules);
      await purgeExpiredTrash(fs, Date.now());
      const [index, trash] = await Promise.all([
        loadVaultIndex(fs),
        loadTrashIndex(fs),
      ]);
      if (!mountedRef.current) return;
      setFiles(index.files);
      setTrashedFiles(trash.items);
      setStatus("ready");
    } catch (error) {
      if (!mountedRef.current) return;
      setErrorMessage(
        error instanceof Error ? error.message : "Could not open local vault.",
      );
      setStatus("error");
    }
  }, [semester.modules]);

  useEffect(() => {
    void refreshVault();
  }, [refreshVault]);

  const clearLastImportSummary = useCallback(() => {
    setLastImportSummary(null);
  }, []);

  const setStagedArchitectFile = useCallback((fileId: string | null) => {
    setStagedArchitectFileId(fileId);
  }, []);

  const stageSources = useCallback(
    async (sources: readonly ImportSourceFile[]) => {
      if (sources.length === 0) {
        return { ok: true, skippedCount: 0 };
      }
      setBusyMessage(`Copying & hashing 0/${sources.length}...`);
      try {
        const res = await stageBatchImport(
          fsRef.current,
          sources,
          semester.modules,
          Date.now(),
          (current, total, name) => {
            if (mountedRef.current) {
              setBusyMessage(`Hashing ${current}/${total}: ${name}`);
            }
          },
        );
        if (mountedRef.current) {
          setStagedImports((prev) => [...prev, ...res.staged]);
          if (res.staged.length === 0) {
            setLastImportSummary({
              addedCount: 0,
              skippedDuplicates: res.skippedDuplicates,
              failed: res.failed,
            });
          } else {
            setLastImportSummary({
              addedCount: 0,
              skippedDuplicates: res.skippedDuplicates,
              failed: res.failed,
            });
          }
        }
        return { ok: true, skippedCount: res.skippedDuplicates.length };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : "Batch import failed.",
        };
      } finally {
        if (mountedRef.current) {
          setBusyMessage(null);
        }
      }
    },
    [semester.modules],
  );

  const pickAndStageFiles = useCallback(async () => {
    if (Platform.OS === "web") {
      return { ok: false, error: "File vault requires Android or iOS local storage." };
    }
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets || picked.assets.length === 0) {
        return { ok: true, skippedCount: 0 };
      }
      const sources: ImportSourceFile[] = picked.assets.map((asset) => ({
        sourceUri: asset.uri,
        name: asset.name,
        mime: asset.mimeType ?? undefined,
      }));
      return stageSources(sources);
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Could not pick files.",
      };
    }
  }, [stageSources]);

  const pickAndStageFolder = useCallback(async () => {
    if (Platform.OS !== "android") {
      return pickAndStageFiles();
    }
    try {
      const perms =
        await FileSystemLegacy.StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!perms.granted || !perms.directoryUri) {
        return { ok: true, skippedCount: 0 };
      }
      setBusyMessage("Scanning selected folder...");
      const sources = await listSafFolderFilesRecursive(perms.directoryUri);
      if (sources.length === 0) {
        setBusyMessage(null);
        return { ok: false, error: "Selected folder contains no files." };
      }
      return stageSources(sources);
    } catch (error) {
      setBusyMessage(null);
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Could not scan folder.",
      };
    }
  }, [pickAndStageFiles, stageSources]);

  const updateStagedItem = useCallback(
    (
      stagingId: string,
      patch: { moduleId?: string; category?: VaultCategory; tags?: string[] },
    ) => {
      setStagedImports((prev) =>
        prev.map((item) => (item.stagingId === stagingId ? { ...item, ...patch } : item)),
      );
    },
    [],
  );

  const confirmStagedImports = useCallback(async () => {
    if (stagedImports.length === 0) {
      return { ok: true, addedCount: 0 };
    }
    setBusyMessage("Saving files into StudyFlowVault...");
    try {
      const res = await commitStagedImport(fsRef.current, stagedImports, Date.now());
      if (mountedRef.current) {
        setFiles(res.index.files);
        setStagedImports([]);
        setLastImportSummary((prev) => ({
          addedCount: res.added.length,
          skippedDuplicates: [
            ...(prev?.skippedDuplicates ?? []),
            ...res.skippedDuplicates,
          ],
          failed: prev?.failed ?? [],
        }));
      }
      return { ok: true, addedCount: res.added.length };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Could not finalize import.",
      };
    } finally {
      if (mountedRef.current) {
        setBusyMessage(null);
      }
    }
  }, [stagedImports]);

  const cancelPendingImports = useCallback(async () => {
    const toCancel = stagedImports;
    setStagedImports([]);
    if (toCancel.length > 0) {
      await cancelStagedImport(fsRef.current, toCancel);
    }
  }, [stagedImports]);

  const rebuildIndex = useCallback(async () => {
    if (Platform.OS === "web") {
      return { ok: false, error: "Vault index rebuild requires native device storage." };
    }
    setBusyMessage("Rebuilding vault index...");
    try {
      const res = await rebuildVaultIndex(
        fsRef.current,
        Date.now(),
        (current, total, path) => {
          if (mountedRef.current) {
            setBusyMessage(`Hashing ${current}/${total}: ${path}`);
          }
        },
      );
      if (mountedRef.current) {
        setFiles(res.index.files);
      }
      return { ok: true, indexedCount: res.indexedCount };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Failed to rebuild index.",
      };
    } finally {
      if (mountedRef.current) {
        setBusyMessage(null);
      }
    }
  }, []);

  const updateFileMetadata = useCallback(
    async (
      fileId: string,
      patch: { tags?: string[]; moduleId?: string; category?: VaultCategory },
    ) => {
      try {
        const nextIndex = await updateVaultFileMetadata(
          fsRef.current,
          fileId,
          patch,
          Date.now(),
        );
        if (mountedRef.current) {
          setFiles(nextIndex.files);
        }
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : "Could not update file metadata.",
        };
      }
    },
    [],
  );

  const trashFile = useCallback(async (fileId: string) => {
    try {
      const res = await moveVaultFileToTrash(fsRef.current, fileId, Date.now());
      if (mountedRef.current) {
        setFiles(res.index.files);
        setTrashedFiles(res.trash.items);
        setStagedArchitectFileId((prev) => (prev === fileId ? null : prev));
      }
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Could not move file to trash.",
      };
    }
  }, []);

  const restoreFromTrash = useCallback(async (fileId: string) => {
    try {
      const res = await restoreVaultFileFromTrash(fsRef.current, fileId, Date.now());
      if (mountedRef.current) {
        setFiles(res.index.files);
        setTrashedFiles(res.trash.items);
      }
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Could not restore file.",
      };
    }
  }, []);

  const emptyTrash = useCallback(async () => {
    try {
      const nextTrash = await emptyVaultTrash(fsRef.current);
      if (mountedRef.current) {
        setTrashedFiles(nextTrash.items);
      }
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Could not empty trash.",
      };
    }
  }, []);

  const getVaultSnapshot = useCallback(
    () => ({
      files: filesRef.current,
      trashedFiles: trashedFilesRef.current,
    }),
    [],
  );

  const getVaultFsAdapter = useCallback(() => fsRef.current, []);

  const readVaultFileForArchitect = useCallback(async (file: VaultFileEntry) => {
    if (Platform.OS === "web") {
      return {
        ok: false as const,
        error: "Vault file reading is only available on Android or iOS.",
      };
    }
    if (file.bytes > ARCHITECT_CONFIG.maxAttachedFileBytes) {
      const maxMb = Math.round(ARCHITECT_CONFIG.maxAttachedFileBytes / (1024 * 1024));
      return {
        ok: false as const,
        error: `File exceeds the ${maxMb} MB Architect attachment cap.`,
      };
    }
    const kind = classifyVaultViewerKind(file.name, file.mime);
    const uri = fsRef.current.resolveAbsoluteUri(file.path);
    try {
      if (kind === "text" || kind === "markdown") {
        const rawText = await FileSystemLegacy.readAsStringAsync(uri, {
          encoding: FileSystemLegacy.EncodingType.UTF8,
        });
        const truncated = rawText.length > ARCHITECT_CONFIG.maxAttachedTextChars;
        return {
          ok: true as const,
          fileName: file.name,
          mime: file.mime || "text/plain",
          kind: "text" as const,
          content: truncated
            ? rawText.slice(0, ARCHITECT_CONFIG.maxAttachedTextChars)
            : rawText,
          truncated,
        };
      }
      if (kind === "pdf" || kind === "image") {
        const base64 = await FileSystemLegacy.readAsStringAsync(uri, {
          encoding: FileSystemLegacy.EncodingType.Base64,
        });
        return {
          ok: true as const,
          fileName: file.name,
          mime: file.mime || (kind === "pdf" ? "application/pdf" : "image/jpeg"),
          kind: "binary" as const,
          content: base64,
          truncated: false,
        };
      }
      return {
        ok: false as const,
        error: `File type "${file.mime}" cannot be sent directly to Gemini. Use PDF, image, text, or markdown.`,
      };
    } catch (error) {
      return {
        ok: false as const,
        error: error instanceof Error ? error.message : "Could not read vault file.",
      };
    }
  }, []);

  const openVaultFile = useCallback(
    async (file: VaultFileEntry): Promise<OpenVaultFileOutcome> => {
      const viewerKind = classifyVaultViewerKind(file.name, file.mime);
      const uri = fsRef.current.resolveAbsoluteUri(file.path);
      if (viewerKind === "pdf" || viewerKind === "external") {
        try {
          await openVaultPdfExternally(uri);
          return { ok: true, mode: "external_pdf", viewerKind, uri };
        } catch (error) {
          return {
            ok: false,
            isPdfMissingReader: viewerKind === "pdf",
            error:
              viewerKind === "pdf"
                ? "No PDF viewer app found on this device."
                : error instanceof Error
                  ? error.message
                  : "Could not open file externally.",
          };
        }
      }
      return { ok: true, mode: "in_app_viewer", viewerKind, uri };
    },
    [],
  );

  const createAndExportBackupZip = useCallback(async (): Promise<
    { ok: true; message: string } | { ok: false; cancelled?: boolean; error?: string }
  > => {
    if (Platform.OS === "web") {
      return { ok: false, error: "SAF ZIP backup is available on Android." };
    }
    if (!save) {
      return { ok: false, error: "Save data is not ready." };
    }
    const nowMs = Date.now();
    const stamp = new Date(nowMs).toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const fileNameNoExt = `the-system-backup-${stamp}`;
    const localZipUri = createTempCacheFileUri(`${fileNameNoExt}.zip`);
    const appVersion = Constants.expoConfig?.version ?? "1.0.0";

    setBusyMessage("Preparing backup archive...");
    let writer: ReturnType<typeof createExpoZipFileSink> | null = null;
    try {
      const [rawAudit, rawConsoleSync] = await Promise.all([
        AsyncStorage.getItem(ARCHITECT_AUDIT_STORAGE_KEY).catch(() => null),
        AsyncStorage.getItem(CONSOLE_SYNC_STORAGE_KEY).catch(() => null),
      ]);
      const auditLog = rawAudit ? sanitizeAuditLog(JSON.parse(rawAudit)) : [];
      const consoleSyncState = rawConsoleSync
        ? sanitizeConsoleSyncState(JSON.parse(rawConsoleSync))
        : createEmptyConsoleSyncState();

      writer = createExpoZipFileSink(localZipUri);
      const created = await createBackupZip({
        sink: writer.sink,
        fs: fsRef.current,
        save,
        questsState,
        semester,
        settings,
        auditLog,
        consoleSyncState,
        appVersion,
        nowMs,
        onProgress: (current, total, label) => {
          if (mountedRef.current) {
            setBusyMessage(`Packing ${current}/${total}: ${label}`);
          }
        },
      });
      writer.close();
      writer = null;

      if (!created.ok) {
        await deleteTempFile(localZipUri);
        return { ok: false, error: created.error };
      }

      if (Platform.OS !== "android") {
        updateSettings({ lastBackupAt: nowMs });
        return {
          ok: true,
          message: `Backup created locally (${created.vaultFileCount} vault files, ${created.entryCount} entries).`,
        };
      }

      setBusyMessage("Choose a folder to save backup ZIP...");
      const exported = await exportLocalFileToSafDirectory(
        localZipUri,
        fileNameNoExt,
        "application/zip",
      );
      await deleteTempFile(localZipUri);

      if (exported.status === "cancelled") {
        return { ok: false, cancelled: true };
      }
      updateSettings({ lastBackupAt: nowMs });
      return {
        ok: true,
        message: `Backup saved (${created.vaultFileCount} vault files · keys excluded).`,
      };
    } catch (error) {
      writer?.close();
      await deleteTempFile(localZipUri);
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Backup failed.",
      };
    } finally {
      if (mountedRef.current) {
        setBusyMessage(null);
      }
    }
  }, [questsState, save, semester, settings, updateSettings]);

  const cancelPendingRestore = useCallback(async () => {
    const prev = pendingRestore;
    setPendingRestore(null);
    if (prev) {
      await deleteTempFile(prev.tempZipUri);
    }
  }, [pendingRestore]);

  const pickAndPreviewRestoreZip = useCallback(async (): Promise<
    { ok: true; preview: BackupPreview } | { ok: false; cancelled?: boolean; error?: string }
  > => {
    if (Platform.OS === "web") {
      return { ok: false, error: "ZIP restore is available on Android/iOS." };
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
      setBusyMessage("Inspecting backup ZIP...");
      const tempZipUri = await copyExternalUriToTempFile(
        asset.uri,
        `restore_preview_${Date.now()}.zip`,
      );

      let reader: ReturnType<typeof createExpoZipFileSource> | null = null;
      try {
        reader = createExpoZipFileSource(tempZipUri);
        const preview = await previewBackupZip(reader.source);
        reader.close();
        reader = null;

        if (!preview.ok) {
          await deleteTempFile(tempZipUri);
          return { ok: false, error: preview.error };
        }
        setPendingRestore({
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
          error: error instanceof Error ? error.message : "Could not read backup ZIP.",
        };
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Could not pick backup ZIP.",
      };
    } finally {
      if (mountedRef.current) {
        setBusyMessage(null);
      }
    }
  }, []);

  const confirmRestoreFromPreview = useCallback(async (): Promise<
    { ok: true; message: string } | { ok: false; error?: string }
  > => {
    const active = pendingRestore;
    if (!active) {
      return { ok: false, error: "No backup selected for restore." };
    }
    setBusyMessage("Verifying SHA-256 hashes and restoring...");
    let reader: ReturnType<typeof createExpoZipFileSource> | null = null;
    try {
      reader = createExpoZipFileSource(active.tempZipUri);
      const restored = await restoreBackupZip({
        source: reader.source,
        fs: fsRef.current,
        onProgress: (current, total, name) => {
          if (mountedRef.current) {
            setBusyMessage(`Verifying ${current}/${total}: ${name}`);
          }
        },
      });
      reader.close();
      reader = null;

      if (!restored.ok) {
        return { ok: false, error: restored.error };
      }

      await applyRestoredSaveAndSemester(restored.save, restored.semester);
      await replaceQuestsState(restored.questsState);
      await replaceSettingsFromBackup(restored.settings);
      if (restored.auditLog.length > 0) {
        await AsyncStorage.setItem(
          ARCHITECT_AUDIT_STORAGE_KEY,
          JSON.stringify(restored.auditLog),
        ).catch(() => {});
      }
      if (
        restored.consoleSyncState.receipts.length > 0 ||
        restored.consoleSyncState.pendingCommands.length > 0
      ) {
        await AsyncStorage.setItem(
          CONSOLE_SYNC_STORAGE_KEY,
          JSON.stringify(restored.consoleSyncState),
        ).catch(() => {});
      }

      if (mountedRef.current) {
        setFiles(restored.vaultIndex.files);
        setTrashedFiles([]);
        setPendingRestore(null);
      }
      await deleteTempFile(active.tempZipUri);
      return {
        ok: true,
        message: `Restore complete (${restored.verifiedHashesCount} SHA-256 hashes verified).`,
      };
    } catch (error) {
      reader?.close();
      return {
        ok: false,
        error: error instanceof Error ? error.message : "Restore failed.",
      };
    } finally {
      if (mountedRef.current) {
        setBusyMessage(null);
      }
    }
  }, [
    applyRestoredSaveAndSemester,
    pendingRestore,
    replaceQuestsState,
    replaceSettingsFromBackup,
  ]);

  const exportLedgerFile = useCallback(
    async (
      format: "json" | "csv",
    ): Promise<
      { ok: true; message: string } | { ok: false; cancelled?: boolean; error?: string }
    > => {
      if (Platform.OS !== "android") {
        return { ok: false, error: "SAF ledger export is available on Android." };
      }
      if (!save) {
        return { ok: false, error: "Save data is not ready." };
      }
      const nowMs = Date.now();
      const stamp = new Date(nowMs).toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const nameNoExt = `the-system-ledger-${stamp}`;
      const mime = format === "csv" ? "text/csv" : "application/json";
      const content =
        format === "csv"
          ? formatLedgerAsCsv(save.ledger)
          : formatLedgerExportJson(save, nowMs);
      const tempUri = createTempCacheFileUri(`${nameNoExt}.${format}`);

      try {
        await FileSystemLegacy.writeAsStringAsync(tempUri, content, {
          encoding: FileSystemLegacy.EncodingType.UTF8,
        });
        const exported = await exportLocalFileToSafDirectory(tempUri, nameNoExt, mime);
        await deleteTempFile(tempUri);
        if (exported.status === "cancelled") {
          return { ok: false, cancelled: true };
        }
        return {
          ok: true,
          message: `Exported ${save.ledger.length} ledger entries as ${format.toUpperCase()}.`,
        };
      } catch (error) {
        await deleteTempFile(tempUri);
        return {
          ok: false,
          error: error instanceof Error ? error.message : "Ledger export failed.",
        };
      }
    },
    [save],
  );

  const stagedArchitectFile = useMemo(
    () => files.find((f) => f.id === stagedArchitectFileId) ?? null,
    [files, stagedArchitectFileId],
  );

  const value = useMemo<SystemVaultContextValue>(
    () => ({
      status,
      errorMessage,
      busyMessage,
      files,
      trashedFiles,
      stagedImports,
      lastImportSummary,
      clearLastImportSummary,
      stagedArchitectFileId,
      stagedArchitectFile,
      setStagedArchitectFile,
      pendingRestore,
      cancelPendingRestore,
      refreshVault,
      pickAndStageFiles,
      pickAndStageFolder,
      updateStagedItem,
      confirmStagedImports,
      cancelPendingImports,
      rebuildIndex,
      updateFileMetadata,
      trashFile,
      restoreFromTrash,
      emptyTrash,
      getVaultSnapshot,
      getVaultFsAdapter,
      readVaultFileForArchitect,
      openVaultFile,
      createAndExportBackupZip,
      pickAndPreviewRestoreZip,
      confirmRestoreFromPreview,
      exportLedgerFile,
    }),
    [
      status,
      errorMessage,
      busyMessage,
      files,
      trashedFiles,
      stagedImports,
      lastImportSummary,
      clearLastImportSummary,
      stagedArchitectFileId,
      stagedArchitectFile,
      setStagedArchitectFile,
      pendingRestore,
      cancelPendingRestore,
      refreshVault,
      pickAndStageFiles,
      pickAndStageFolder,
      updateStagedItem,
      confirmStagedImports,
      cancelPendingImports,
      rebuildIndex,
      updateFileMetadata,
      trashFile,
      restoreFromTrash,
      emptyTrash,
      getVaultSnapshot,
      getVaultFsAdapter,
      readVaultFileForArchitect,
      openVaultFile,
      createAndExportBackupZip,
      pickAndPreviewRestoreZip,
      confirmRestoreFromPreview,
      exportLedgerFile,
    ],
  );

  return (
    <SystemVaultContext.Provider value={value}>
      {children}
    </SystemVaultContext.Provider>
  );
}

export function useSystemVault(): SystemVaultContextValue {
  const ctx = useContext(SystemVaultContext);
  if (!ctx) {
    throw new Error("useSystemVault must be used within SystemVaultProvider");
  }
  return ctx;
}
