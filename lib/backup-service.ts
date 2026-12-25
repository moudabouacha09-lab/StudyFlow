/**
 * Streaming backup ZIP creation, preview-first validation, and SHA-256-verified
 * restore for THE SYSTEM (StudyFlow v2) per SPEC-v2 §7.3.
 *
 * Security guarantee: Architect API keys live strictly in expo-secure-store and
 * are NEVER written to backups. `stripSensitiveFieldsFromSettings` enforces an
 * allowlist on settings serialized into the ZIP.
 */

import {
  sanitizeAuditLog,
  type ArchitectAuditEntry,
} from "./architect-audit";
import { VAULT_BALANCE } from "./balance";
import {
  createEmptyConsoleSyncState,
  sanitizeConsoleSyncState,
  type ConsoleSyncState,
} from "./console-sync";
import { auditLedgerTotals } from "./ledger";
import { sanitizeQuestsState, type SystemQuestsState } from "./quests-model";
import { validateSystemSaveV2, type SystemSaveV2 } from "./save-schema";
import {
  stripSensitiveFieldsFromSettings,
  sanitizeSystemSettings,
  type SystemSettings,
} from "./settings-model";
import { utf8Encode } from "./sha256";
import {
  sanitizeCurriculumSemester,
  type CurriculumSemester,
} from "./university-s1-curriculum";
import {
  VAULT_INBOX_DIR_NAME,
  VAULT_INDEX_FILE_NAME,
  VAULT_RESTORE_STAGING_DIR_NAME,
  VAULT_TRASH_DIR_NAME,
  validateVaultIndexV1,
  type VaultIndexV1,
} from "./vault-model";
import {
  ensureVaultStructure,
  loadVaultIndex,
  saveVaultIndexAtomic,
  type VaultFsAdapter,
} from "./vault-service";
import {
  extractZipEntryStreaming,
  readZipCentralDirectory,
  readZipEntryUtf8,
  writeStreamingZip,
  type ZipEntryRecord,
  type ZipRandomAccessSource,
  type ZipSeekableSink,
  type ZipWriteEntry,
} from "./zip-stream";

export const BACKUP_FORMAT_ID = "the-system-backup-v2" as const;
export const BACKUP_SCHEMA_VERSION = 1 as const;

const MANIFEST_PATH = "backup-manifest.json";
const SAVE_PATH = "data/system-save-v2.json";
const QUESTS_PATH = "data/system-quests-v2.json";
const CURRICULUM_PATH = "data/s1-curriculum-v2.json";
const SETTINGS_PATH = "data/system-settings-v2.json";
const ARCHITECT_AUDIT_PATH = "data/architect-audit-v2.json";
const CONSOLE_SYNC_PATH = "data/console-sync-v2.json";
const VAULT_INDEX_PATH = "vault/vault-index.json";
const VAULT_FILES_PREFIX = "vault/files/";

export type BackupManifestV1 = {
  format: typeof BACKUP_FORMAT_ID;
  schema: typeof BACKUP_SCHEMA_VERSION;
  createdAt: number;
  appVersion: string;
  includesKeys: false;
  snapshotOnly?: boolean;
  vaultFileCount: number;
  vaultTotalBytes: number;
  ledgerCount: number;
};

export type BackupCreateResult =
  | {
      ok: true;
      totalBytes: number;
      entryCount: number;
      vaultFileCount: number;
      manifest: BackupManifestV1;
    }
  | { ok: false; error: string };

export type BackupPreview = {
  ok: true;
  createdAt: number;
  appVersion: string;
  level: number;
  rank: string;
  totalXP: number;
  gold: number;
  ledgerCount: number;
  moduleCount: number;
  curriculumVerified: boolean;
  vaultFileCount: number;
  vaultTotalBytes: number;
  missingVaultEntries: string[];
  warnings: string[];
};

export type BackupPreviewResult = BackupPreview | { ok: false; error: string };

export type RestoreBackupResult =
  | {
      ok: true;
      save: SystemSaveV2;
      questsState: SystemQuestsState;
      semester: CurriculumSemester;
      settings: SystemSettings;
      vaultIndex: VaultIndexV1;
      auditLog: ArchitectAuditEntry[];
      consoleSyncState: ConsoleSyncState;
      restoredFilesCount: number;
      verifiedHashesCount: number;
    }
  | { ok: false; error: string };

export type PhoneExportSnapshotResult =
  | {
      ok: true;
      manifest: BackupManifestV1;
      save: SystemSaveV2;
      questsState: SystemQuestsState;
      semester: CurriculumSemester;
      settings: SystemSettings;
      vaultIndex: VaultIndexV1;
      auditLog: ArchitectAuditEntry[];
      consoleSyncState: ConsoleSyncState;
      warnings: string[];
    }
  | { ok: false; error: string };

export async function createBackupZip(params: {
  sink: ZipSeekableSink;
  fs: VaultFsAdapter;
  save: SystemSaveV2;
  questsState: SystemQuestsState;
  semester: CurriculumSemester;
  settings: SystemSettings;
  appVersion: string;
  nowMs: number;
  auditLog?: readonly ArchitectAuditEntry[];
  consoleSyncState?: ConsoleSyncState;
  includeVaultBinaries?: boolean;
  onProgress?: (current: number, total: number, label: string) => void;
}): Promise<BackupCreateResult> {
  const saveCheck = validateSystemSaveV2(params.save);
  if (!saveCheck.ok) {
    return {
      ok: false,
      error: `Cannot back up invalid save state: ${saveCheck.errors[0] ?? "unknown error"}`,
    };
  }

  const includeBinaries = params.includeVaultBinaries !== false;
  const vaultIndex = await loadVaultIndex(params.fs);
  const existingVaultFiles = [];
  let vaultTotalBytes = 0;

  for (const file of vaultIndex.files) {
    if (!includeBinaries || (await params.fs.exists(file.path))) {
      existingVaultFiles.push(file);
      vaultTotalBytes += file.bytes;
    }
  }

  const filteredIndex: VaultIndexV1 = {
    schema: 1,
    files: existingVaultFiles,
  };

  const manifest: BackupManifestV1 = {
    format: BACKUP_FORMAT_ID,
    schema: BACKUP_SCHEMA_VERSION,
    createdAt: Math.floor(params.nowMs),
    appVersion: params.appVersion,
    includesKeys: false,
    ...(includeBinaries ? {} : { snapshotOnly: true }),
    vaultFileCount: existingVaultFiles.length,
    vaultTotalBytes,
    ledgerCount: params.save.ledger.length,
  };

  const safeSettings = stripSensitiveFieldsFromSettings(params.settings);
  const safeAuditLog = sanitizeAuditLog(params.auditLog ?? []);
  const safeConsoleSync = sanitizeConsoleSyncState(
    params.consoleSyncState ?? createEmptyConsoleSyncState(),
  );

  const entries: ZipWriteEntry[] = [
    {
      name: MANIFEST_PATH,
      mtimeMs: params.nowMs,
      data: utf8Encode(JSON.stringify(manifest, null, 2)),
    },
    {
      name: SAVE_PATH,
      mtimeMs: params.nowMs,
      data: utf8Encode(JSON.stringify(params.save)),
    },
    {
      name: QUESTS_PATH,
      mtimeMs: params.nowMs,
      data: utf8Encode(JSON.stringify(params.questsState)),
    },
    {
      name: CURRICULUM_PATH,
      mtimeMs: params.nowMs,
      data: utf8Encode(JSON.stringify(params.semester)),
    },
    {
      name: SETTINGS_PATH,
      mtimeMs: params.nowMs,
      data: utf8Encode(JSON.stringify(safeSettings)),
    },
    {
      name: ARCHITECT_AUDIT_PATH,
      mtimeMs: params.nowMs,
      data: utf8Encode(JSON.stringify(safeAuditLog)),
    },
    {
      name: CONSOLE_SYNC_PATH,
      mtimeMs: params.nowMs,
      data: utf8Encode(JSON.stringify(safeConsoleSync)),
    },
    {
      name: VAULT_INDEX_PATH,
      mtimeMs: params.nowMs,
      data: utf8Encode(JSON.stringify(filteredIndex, null, 2)),
    },
  ];

  if (includeBinaries) {
    for (const file of existingVaultFiles) {
      entries.push({
        name: `${VAULT_FILES_PREFIX}${file.path}`,
        mtimeMs: file.updatedAt,
        readChunks: () =>
          params.fs.readChunks(file.path, VAULT_BALANCE.zipChunkBytes),
      });
    }
  }

  const result = await writeStreamingZip(
    params.sink,
    entries,
    params.onProgress,
  );

  return {
    ok: true,
    totalBytes: result.totalBytes,
    entryCount: result.entryCount,
    vaultFileCount: existingVaultFiles.length,
    manifest,
  };
}

function indexEntriesByName(
  records: readonly ZipEntryRecord[],
): Map<string, ZipEntryRecord> {
  const map = new Map<string, ZipEntryRecord>();
  for (const rec of records) {
    map.set(rec.name, rec);
  }
  return map;
}

async function parseBackupPayloads(source: ZipRandomAccessSource): Promise<
  | {
      ok: true;
      manifest: BackupManifestV1;
      save: SystemSaveV2;
      questsState: SystemQuestsState;
      semester: CurriculumSemester;
      settings: SystemSettings;
      vaultIndex: VaultIndexV1;
      auditLog: ArchitectAuditEntry[];
      consoleSyncState: ConsoleSyncState;
      entryMap: Map<string, ZipEntryRecord>;
      missingVaultEntries: string[];
      warnings: string[];
    }
  | { ok: false; error: string }
> {
  let records: ZipEntryRecord[];
  try {
    records = await readZipCentralDirectory(source);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not read ZIP archive.",
    };
  }

  const entryMap = indexEntriesByName(records);
  const manifestEntry = entryMap.get(MANIFEST_PATH);
  const saveEntry = entryMap.get(SAVE_PATH);
  const vaultIndexEntry = entryMap.get(VAULT_INDEX_PATH);

  if (!manifestEntry || !saveEntry) {
    return {
      ok: false,
      error: "Backup ZIP is missing required manifest or system save file.",
    };
  }

  try {
    const manifestRaw = JSON.parse(await readZipEntryUtf8(source, manifestEntry)) as Partial<BackupManifestV1>;
    if (manifestRaw.format !== BACKUP_FORMAT_ID) {
      return { ok: false, error: "Unrecognized backup archive format." };
    }
    const manifest: BackupManifestV1 = {
      format: BACKUP_FORMAT_ID,
      schema: BACKUP_SCHEMA_VERSION,
      createdAt:
        typeof manifestRaw.createdAt === "number" ? manifestRaw.createdAt : 0,
      appVersion:
        typeof manifestRaw.appVersion === "string" ? manifestRaw.appVersion : "unknown",
      includesKeys: false,
      ...(manifestRaw.snapshotOnly === true ? { snapshotOnly: true } : {}),
      vaultFileCount:
        typeof manifestRaw.vaultFileCount === "number" ? manifestRaw.vaultFileCount : 0,
      vaultTotalBytes:
        typeof manifestRaw.vaultTotalBytes === "number" ? manifestRaw.vaultTotalBytes : 0,
      ledgerCount:
        typeof manifestRaw.ledgerCount === "number" ? manifestRaw.ledgerCount : 0,
    };

    const saveRaw = JSON.parse(await readZipEntryUtf8(source, saveEntry)) as unknown;
    const saveCheck = validateSystemSaveV2(saveRaw);
    if (!saveCheck.ok) {
      return {
        ok: false,
        error: `Backup save validation failed: ${saveCheck.errors[0] ?? "corrupt data"}`,
      };
    }

    const audit = auditLedgerTotals(
      saveCheck.data.ledger,
      saveCheck.data.player.totalXP,
      saveCheck.data.player.gold,
    );
    if (!audit.ok) {
      return {
        ok: false,
        error: `Backup ledger drift detected (xpDrift=${audit.xpDrift}, goldDrift=${audit.goldDrift}).`,
      };
    }

    const warnings: string[] = [];

    const questsEntry = entryMap.get(QUESTS_PATH);
    const questsState = questsEntry
      ? sanitizeQuestsState(JSON.parse(await readZipEntryUtf8(source, questsEntry)))
      : sanitizeQuestsState(null);
    if (!questsEntry) {
      warnings.push("Quests state missing from backup; defaults will be used.");
    }

    const curriculumEntry = entryMap.get(CURRICULUM_PATH);
    const semester = curriculumEntry
      ? sanitizeCurriculumSemester(
          JSON.parse(await readZipEntryUtf8(source, curriculumEntry)),
        )
      : sanitizeCurriculumSemester(null);
    if (!curriculumEntry) {
      warnings.push("S1 curriculum missing from backup; unverified seed will be used.");
    }

    const settingsEntry = entryMap.get(SETTINGS_PATH);
    const settings = settingsEntry
      ? sanitizeSystemSettings(
          JSON.parse(await readZipEntryUtf8(source, settingsEntry)),
        )
      : sanitizeSystemSettings(null);

    const auditEntry = entryMap.get(ARCHITECT_AUDIT_PATH);
    const auditLog = auditEntry
      ? sanitizeAuditLog(JSON.parse(await readZipEntryUtf8(source, auditEntry)))
      : [];

    const consoleSyncEntry = entryMap.get(CONSOLE_SYNC_PATH);
    const consoleSyncState = consoleSyncEntry
      ? sanitizeConsoleSyncState(
          JSON.parse(await readZipEntryUtf8(source, consoleSyncEntry)),
        )
      : createEmptyConsoleSyncState();

    let vaultIndex: VaultIndexV1 = { schema: 1, files: [] };
    if (vaultIndexEntry) {
      const idxRaw = JSON.parse(
        await readZipEntryUtf8(source, vaultIndexEntry),
      ) as unknown;
      const idxCheck = validateVaultIndexV1(idxRaw);
      if (!idxCheck.ok) {
        return {
          ok: false,
          error: `Backup vault index invalid: ${idxCheck.error}`,
        };
      }
      vaultIndex = idxCheck.index;
    } else {
      warnings.push("Vault index missing from backup; vault will start empty.");
    }

    const missingVaultEntries: string[] = [];
    if (!manifest.snapshotOnly) {
      for (const file of vaultIndex.files) {
        if (!entryMap.has(`${VAULT_FILES_PREFIX}${file.path}`)) {
          missingVaultEntries.push(file.path);
        }
      }
      if (missingVaultEntries.length > 0) {
        warnings.push(
          `${missingVaultEntries.length} indexed vault file(s) missing inside ZIP.`,
        );
      }
    } else {
      warnings.push(
        "Console Snapshot ZIP (no vault file binaries). Use a Full Backup ZIP to restore.",
      );
    }

    return {
      ok: true,
      manifest,
      save: saveCheck.data,
      questsState,
      semester,
      settings,
      vaultIndex,
      auditLog,
      consoleSyncState,
      entryMap,
      missingVaultEntries,
      warnings,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Failed to parse backup ZIP.",
    };
  }
}

export async function previewBackupZip(
  source: ZipRandomAccessSource,
): Promise<BackupPreviewResult> {
  const parsed = await parseBackupPayloads(source);
  if (!parsed.ok) {
    return parsed;
  }

  return {
    ok: true,
    createdAt: parsed.manifest.createdAt,
    appVersion: parsed.manifest.appVersion,
    level: parsed.save.player.level,
    rank: parsed.save.player.rank,
    totalXP: parsed.save.player.totalXP,
    gold: parsed.save.player.gold,
    ledgerCount: parsed.save.ledger.length,
    moduleCount: parsed.semester.modules.length,
    curriculumVerified: parsed.semester.verified,
    vaultFileCount: parsed.vaultIndex.files.length,
    vaultTotalBytes: parsed.vaultIndex.files.reduce((sum, f) => sum + f.bytes, 0),
    missingVaultEntries: parsed.missingVaultEntries,
    warnings: parsed.warnings,
  };
}

export async function readPhoneExportSnapshot(
  source: ZipRandomAccessSource,
): Promise<PhoneExportSnapshotResult> {
  const parsed = await parseBackupPayloads(source);
  if (!parsed.ok) {
    return parsed;
  }
  return {
    ok: true,
    manifest: parsed.manifest,
    save: parsed.save,
    questsState: parsed.questsState,
    semester: parsed.semester,
    settings: parsed.settings,
    vaultIndex: parsed.vaultIndex,
    auditLog: parsed.auditLog,
    consoleSyncState: parsed.consoleSyncState,
    warnings: parsed.warnings,
  };
}

function createSingleFileQueue(): {
  push: (chunk: Uint8Array) => void;
  close: () => void;
  fail: (err: unknown) => void;
  iterable: AsyncIterable<Uint8Array>;
} {
  const queue: Uint8Array[] = [];
  let done = false;
  let error: unknown = null;
  let waiter: (() => void) | null = null;

  const wake = () => {
    if (waiter) {
      const fn = waiter;
      waiter = null;
      fn();
    }
  };

  return {
    push(chunk: Uint8Array) {
      queue.push(chunk);
      wake();
    },
    close() {
      done = true;
      wake();
    },
    fail(err: unknown) {
      error = err;
      done = true;
      wake();
    },
    iterable: {
      async *[Symbol.asyncIterator]() {
        while (true) {
          if (queue.length > 0) {
            yield queue.shift()!;
            continue;
          }
          if (error) {
            throw error;
          }
          if (done) {
            return;
          }
          await new Promise<void>((resolve) => {
            waiter = resolve;
          });
        }
      },
    },
  };
}

export async function restoreBackupZip(params: {
  source: ZipRandomAccessSource;
  fs: VaultFsAdapter;
  onProgress?: (current: number, total: number, label: string) => void;
}): Promise<RestoreBackupResult> {
  const parsed = await parseBackupPayloads(params.source);
  if (!parsed.ok) {
    return parsed;
  }

  if (parsed.manifest.snapshotOnly) {
    return {
      ok: false,
      error:
        "This archive is a Console Snapshot without vault file binaries. Use a Full Backup ZIP to restore.",
    };
  }

  if (parsed.missingVaultEntries.length > 0) {
    return {
      ok: false,
      error: `Backup ZIP is missing ${parsed.missingVaultEntries.length} vault file(s). Restore aborted.`,
    };
  }

  // Clean staging folder first, then extract & SHA-256 verify EVERY file before
  // touching existing vault files.
  await params.fs.deleteRel(VAULT_RESTORE_STAGING_DIR_NAME).catch(() => {});
  await params.fs.ensureDir(VAULT_RESTORE_STAGING_DIR_NAME);

  let verifiedHashesCount = 0;
  try {
    const files = parsed.vaultIndex.files;
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      params.onProgress?.(i + 1, files.length, file.name);
      const entry = parsed.entryMap.get(`${VAULT_FILES_PREFIX}${file.path}`);
      if (!entry) {
        throw new Error(`Missing vault file in archive: ${file.path}`);
      }

      const stagingRelPath = `${VAULT_RESTORE_STAGING_DIR_NAME}/${file.path}`;
      const stream = createSingleFileQueue();
      const writePromise = params.fs.writeChunksRel(stagingRelPath, stream.iterable);

      let extracted;
      try {
        extracted = await extractZipEntryStreaming(
          params.source,
          entry,
          (chunk) => {
            stream.push(chunk);
          },
          VAULT_BALANCE.zipChunkBytes,
        );
        stream.close();
        await writePromise;
      } catch (err) {
        stream.fail(err);
        await writePromise.catch(() => {});
        throw err;
      }

      if (extracted.sha256 !== file.sha256.toLowerCase()) {
        throw new Error(
          `SHA-256 mismatch for "${file.path}". Backup may be corrupted; existing vault was not modified.`,
        );
      }
      if (extracted.bytesRead !== file.bytes) {
        throw new Error(
          `Size mismatch for "${file.path}" (expected ${file.bytes}, got ${extracted.bytesRead}).`,
        );
      }
      verifiedHashesCount += 1;
    }

    // All hashes verified — swap staged files into place cleanly.
    const existingTop = await params.fs.listDir("");
    for (const item of existingTop) {
      if (
        item.name === VAULT_RESTORE_STAGING_DIR_NAME ||
        item.name === VAULT_INBOX_DIR_NAME ||
        item.name === VAULT_TRASH_DIR_NAME ||
        item.name === VAULT_INDEX_FILE_NAME
      ) {
        continue;
      }
      await params.fs.deleteRel(item.name).catch(() => {});
    }

    for (const file of files) {
      const stagingRelPath = `${VAULT_RESTORE_STAGING_DIR_NAME}/${file.path}`;
      const parentParts = file.path.split("/");
      parentParts.pop();
      if (parentParts.length > 0) {
        await params.fs.ensureDir(parentParts.join("/"));
      }
      await params.fs.moveRel(stagingRelPath, file.path);
    }

    await ensureVaultStructure(params.fs, parsed.semester.modules);
    await saveVaultIndexAtomic(params.fs, parsed.vaultIndex);
    await params.fs.deleteRel(VAULT_RESTORE_STAGING_DIR_NAME).catch(() => {});

    return {
      ok: true,
      save: parsed.save,
      questsState: parsed.questsState,
      semester: parsed.semester,
      settings: parsed.settings,
      vaultIndex: parsed.vaultIndex,
      auditLog: parsed.auditLog,
      consoleSyncState: parsed.consoleSyncState,
      restoredFilesCount: files.length,
      verifiedHashesCount,
    };
  } catch (error) {
    await params.fs.deleteRel(VAULT_RESTORE_STAGING_DIR_NAME).catch(() => {});
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Restore failed.",
    };
  }
}
