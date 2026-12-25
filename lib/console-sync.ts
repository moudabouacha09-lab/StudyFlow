/**
 * Pure TypeScript Phase A (no-server) ZIP exchange protocol for the Chrome
 * Control Panel (SPEC-v2 §9.1).
 *
 * Security & source-of-truth guarantees:
 * - Phone is the source of truth; every message ID is applied at most once.
 * - Forbidden keys (XP, gold, level, rank, ledger, API keys) are rejected.
 * - Vault additions stream into `_Inbox/`, verify SHA-256 and byte length,
 *   skip duplicates by hash, and update `vault-index.json` atomically.
 * - Gemini API keys never appear in snapshots, change ZIPs, or receipts.
 */

import { VAULT_BALANCE } from "./balance";
import { utf8Encode } from "./sha256";
import {
  CORE_STAT_KEYS,
  type CoreStatKey,
} from "./save-schema";
import {
  DEFAULT_PASS_MARK,
  EVALUATION_KEYS,
  UNIT_TYPES,
  type CurriculumChapter,
  type CurriculumModule,
  type CurriculumSemester,
  type EvaluationComponent,
  type EvaluationKey,
  type UnitType,
} from "./university-s1-curriculum";
import {
  VAULT_CATEGORIES,
  VAULT_INBOX_DIR_NAME,
  buildVaultRelativePath,
  guessVaultMime,
  sanitizeVaultFileName,
  type VaultCategory,
  type VaultFileEntry,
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

export const CONSOLE_CHANGES_FORMAT_ID = "the-system-console-changes-v1" as const;
export const CONSOLE_CHANGES_SCHEMA_VERSION = 1 as const;
export const CONSOLE_SYNC_STORAGE_KEY = "the_system_console_sync_v2";

export const CONSOLE_MANIFEST_PATH = "console-manifest.json";
export const CONSOLE_MESSAGES_PATH = "messages.json";
export const CONSOLE_FILES_PREFIX = "files/";
export const MAX_CONSOLE_RECEIPTS = 500;
export const MAX_CONSOLE_COMMAND_CHARS = 2000;

export type ConsoleMessageType =
  | "vault_add_file"
  | "curriculum_upsert_module"
  | "curriculum_delete_module"
  | "curriculum_set_semester_meta"
  | "architect_command";

export type VaultAddFilePayload = {
  name: string;
  moduleId: string;
  category: VaultCategory;
  mime: string;
  bytes: number;
  sha256: string;
  tags: string[];
  zipEntryPath: string;
};

export type CurriculumUpsertModulePayload = {
  module: CurriculumModule;
};

export type CurriculumDeleteModulePayload = {
  moduleId: string;
};

export type CurriculumSetSemesterMetaPayload = {
  id?: string;
  verified?: boolean;
  passMark?: number;
  eliminatoryMark?: number | null;
};

export type ArchitectCommandPayload = {
  prompt: string;
  attachedVaultFileId?: string | null;
};

export type ConsoleMessageEnvelope<TType extends ConsoleMessageType, TPayload> = {
  id: string;
  seq: number;
  type: TType;
  createdAt: number;
  payload: TPayload;
};

export type ConsoleMessage =
  | ConsoleMessageEnvelope<"vault_add_file", VaultAddFilePayload>
  | ConsoleMessageEnvelope<"curriculum_upsert_module", CurriculumUpsertModulePayload>
  | ConsoleMessageEnvelope<"curriculum_delete_module", CurriculumDeleteModulePayload>
  | ConsoleMessageEnvelope<"curriculum_set_semester_meta", CurriculumSetSemesterMetaPayload>
  | ConsoleMessageEnvelope<"architect_command", ArchitectCommandPayload>;

export type ConsoleChangesManifestV1 = {
  format: typeof CONSOLE_CHANGES_FORMAT_ID;
  schema: typeof CONSOLE_CHANGES_SCHEMA_VERSION;
  createdAt: number;
  sourceSnapshotCreatedAt: number | null;
  messageCount: number;
  vaultFileCount: number;
  vaultTotalBytes: number;
  includesKeys: false;
};

export type ConsoleReceiptStatus =
  | "applied"
  | "rejected"
  | "duplicate_skipped"
  | "queued_for_architect";

export type ConsoleMessageReceipt = {
  id: string;
  seq: number;
  type: string;
  createdAt: number;
  processedAt: number;
  status: ConsoleReceiptStatus;
  summary: string;
  reason?: string;
};

export type PendingConsoleCommand = {
  id: string;
  createdAt: number;
  receivedAt: number;
  prompt: string;
  attachedVaultFileId: string | null;
};

export type ConsoleSyncState = {
  schemaVersion: 1;
  receipts: ConsoleMessageReceipt[];
  pendingCommands: PendingConsoleCommand[];
  lastExportedSnapshotAt: number | null;
  lastImportedChangeAt: number | null;
};

export type ConsoleChangePreviewRow = {
  id: string;
  seq: number;
  type: string;
  label: string;
  detail: string;
  status: "ready" | "already_processed" | "duplicate" | "invalid";
};

export type ConsoleChangePreview = {
  ok: true;
  createdAt: number;
  sourceSnapshotCreatedAt: number | null;
  totalCount: number;
  newCount: number;
  alreadyProcessedCount: number;
  vaultAddCount: number;
  curriculumCount: number;
  commandCount: number;
  duplicateCount: number;
  invalidCount: number;
  rows: ConsoleChangePreviewRow[];
  warnings: string[];
};

export type ConsoleChangePreviewResult =
  | ConsoleChangePreview
  | { ok: false; error: string };

export type ConsoleChangeApplyResult =
  | {
      ok: true;
      nextSemester: CurriculumSemester;
      semesterChanged: boolean;
      nextVaultIndex: VaultIndexV1;
      vaultChanged: boolean;
      nextSyncState: ConsoleSyncState;
      appliedCount: number;
      queuedCommandsCount: number;
      skippedDuplicateCount: number;
      alreadyProcessedCount: number;
      rejectedCount: number;
      batchReceipts: ConsoleMessageReceipt[];
    }
  | { ok: false; error: string };

const FORBIDDEN_KEYS = new Set([
  "totalXP",
  "gold",
  "level",
  "rank",
  "ledger",
  "apiKey",
  "primaryKey",
  "fallbackKey",
  "geminiApiKey",
]);

const VALID_RECEIPT_STATUSES = new Set<string>([
  "applied",
  "rejected",
  "duplicate_skipped",
  "queued_for_architect",
]);

const VALID_MESSAGE_TYPES = new Set<string>([
  "vault_add_file",
  "curriculum_upsert_module",
  "curriculum_delete_module",
  "curriculum_set_semester_meta",
  "architect_command",
]);

const VALID_CATEGORIES = new Set<string>(VAULT_CATEGORIES);
const VALID_UNITS = new Set<string>(UNIT_TYPES);
const VALID_EVAL_KEYS = new Set<string>(EVALUATION_KEYS);
const VALID_STATS = new Set<string>(CORE_STAT_KEYS);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0
  );
}

function containsForbiddenKey(value: unknown, depth = 0): string | null {
  if (depth > 8 || value === null || typeof value !== "object") {
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = containsForbiddenKey(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return key;
    }
    const hit = containsForbiddenKey(nested, depth + 1);
    if (hit) return hit;
  }
  return null;
}

function isSafeZipFileEntryPath(entryPath: string): boolean {
  if (!entryPath.startsWith(CONSOLE_FILES_PREFIX)) {
    return false;
  }
  if (entryPath.includes("\0") || entryPath.includes("\\")) {
    return false;
  }
  const segments = entryPath.split("/");
  if (segments.length < 3) {
    return false;
  }
  return !segments.some((seg) => !seg || seg === "." || seg === "..");
}

function isValidSafeSegment(segment: string): boolean {
  const trimmed = segment.trim();
  if (!trimmed || trimmed === "." || trimmed === "..") {
    return false;
  }
  return !/[<>:"/\\|?*\x00-\x1f]/.test(trimmed);
}

function isValidGrade(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 20
  );
}

function validateCurriculumModulePayload(
  raw: unknown,
): { ok: true; module: CurriculumModule } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: "Module payload must be an object." };
  }
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!id || !isValidSafeSegment(id)) {
    return { ok: false, error: `Invalid module id "${id}".` };
  }
  if (!name || name.length > 120) {
    return { ok: false, error: "Module name must be 1–120 characters." };
  }

  let unitType: UnitType | null = null;
  if (raw.unitType !== null && raw.unitType !== undefined) {
    if (typeof raw.unitType !== "string" || !VALID_UNITS.has(raw.unitType)) {
      return { ok: false, error: `Invalid unitType "${String(raw.unitType)}".` };
    }
    unitType = raw.unitType as UnitType;
  }

  let coefficient: number | null = null;
  if (raw.coefficient !== null && raw.coefficient !== undefined) {
    if (
      typeof raw.coefficient !== "number" ||
      !Number.isFinite(raw.coefficient) ||
      raw.coefficient <= 0
    ) {
      return { ok: false, error: "Coefficient must be null or a positive number." };
    }
    coefficient = raw.coefficient;
  }

  let credits: number | null = null;
  if (raw.credits !== null && raw.credits !== undefined) {
    if (
      typeof raw.credits !== "number" ||
      !Number.isFinite(raw.credits) ||
      raw.credits <= 0
    ) {
      return { ok: false, error: "Credits must be null or a positive number." };
    }
    credits = raw.credits;
  }

  const evaluation: EvaluationComponent[] = [];
  if (raw.evaluation !== undefined) {
    if (!Array.isArray(raw.evaluation)) {
      return { ok: false, error: "Evaluation must be an array." };
    }
    const seenKeys = new Set<string>();
    for (const item of raw.evaluation) {
      if (!isPlainObject(item)) {
        return { ok: false, error: "Invalid evaluation component." };
      }
      const key = typeof item.key === "string" ? item.key : "";
      const weight = item.weight;
      if (!VALID_EVAL_KEYS.has(key) || seenKeys.has(key)) {
        return { ok: false, error: `Invalid or duplicate evaluation key "${key}".` };
      }
      if (typeof weight !== "number" || !Number.isFinite(weight) || weight <= 0) {
        return { ok: false, error: `Invalid weight for "${key}".` };
      }
      seenKeys.add(key);
      evaluation.push({
        key: key as EvaluationKey,
        weight: Math.round(weight * 1000) / 1000,
      });
    }
  }

  const chapters: CurriculumChapter[] = [];
  if (raw.chapters !== undefined) {
    if (!Array.isArray(raw.chapters)) {
      return { ok: false, error: "Chapters must be an array." };
    }
    const seenCh = new Set<string>();
    for (const item of raw.chapters) {
      if (!isPlainObject(item)) {
        return { ok: false, error: "Invalid chapter entry." };
      }
      const cid = typeof item.id === "string" ? item.id.trim() : "";
      const title = typeof item.title === "string" ? item.title.trim() : "";
      if (!cid || !title || seenCh.has(cid)) {
        return { ok: false, error: `Invalid or duplicate chapter "${title || cid}".` };
      }
      seenCh.add(cid);
      chapters.push({
        id: cid,
        title: title.slice(0, 160),
        done: Boolean(item.done),
      });
    }
  }

  const primaryRaw = typeof raw.primary === "string" ? raw.primary : "";
  if (!VALID_STATS.has(primaryRaw)) {
    return { ok: false, error: `Invalid primary stat "${primaryRaw}".` };
  }
  const primary = primaryRaw as CoreStatKey;

  let secondary: CoreStatKey | undefined;
  if (raw.secondary !== undefined && raw.secondary !== null && raw.secondary !== "") {
    if (typeof raw.secondary !== "string" || !VALID_STATS.has(raw.secondary)) {
      return { ok: false, error: `Invalid secondary stat "${String(raw.secondary)}".` };
    }
    if (raw.secondary !== primary) {
      secondary = raw.secondary as CoreStatKey;
    }
  }

  let grades: Partial<Record<EvaluationKey, number>> | undefined;
  if (raw.grades !== undefined && raw.grades !== null) {
    if (!isPlainObject(raw.grades)) {
      return { ok: false, error: "Grades must be an object." };
    }
    const cleaned: Partial<Record<EvaluationKey, number>> = {};
    for (const key of EVALUATION_KEYS) {
      if (raw.grades[key] !== undefined && raw.grades[key] !== null) {
        if (!isValidGrade(raw.grades[key])) {
          return { ok: false, error: `Grade for ${key} must be between 0 and 20.` };
        }
        cleaned[key] = Math.round(raw.grades[key] * 100) / 100;
      }
    }
    if (Object.keys(cleaned).length > 0) {
      grades = cleaned;
    }
  }

  return {
    ok: true,
    module: {
      id,
      name,
      unitType,
      coefficient,
      credits,
      evaluation,
      chapters,
      primary,
      ...(secondary ? { secondary } : {}),
      stem: Boolean(raw.stem),
      ...(grades ? { grades } : {}),
    },
  };
}

export function createEmptyConsoleSyncState(): ConsoleSyncState {
  return {
    schemaVersion: 1,
    receipts: [],
    pendingCommands: [],
    lastExportedSnapshotAt: null,
    lastImportedChangeAt: null,
  };
}

export function sanitizeConsoleSyncState(raw: unknown): ConsoleSyncState {
  const empty = createEmptyConsoleSyncState();
  if (!isPlainObject(raw)) {
    return empty;
  }

  const receipts: ConsoleMessageReceipt[] = [];
  const seenIds = new Set<string>();
  if (Array.isArray(raw.receipts)) {
    for (const item of raw.receipts) {
      if (!isPlainObject(item)) continue;
      const id = typeof item.id === "string" ? item.id.trim() : "";
      if (!id || seenIds.has(id)) continue;
      if (
        typeof item.status !== "string" ||
        !VALID_RECEIPT_STATUSES.has(item.status)
      ) {
        continue;
      }
      if (
        !isNonNegativeInt(item.seq) ||
        typeof item.type !== "string" ||
        !isNonNegativeInt(item.createdAt) ||
        !isNonNegativeInt(item.processedAt)
      ) {
        continue;
      }
      seenIds.add(id);
      receipts.push({
        id,
        seq: item.seq,
        type: item.type,
        createdAt: item.createdAt,
        processedAt: item.processedAt,
        status: item.status as ConsoleReceiptStatus,
        summary: typeof item.summary === "string" ? item.summary : item.type,
        ...(typeof item.reason === "string" ? { reason: item.reason } : {}),
      });
    }
  }

  const pendingCommands: PendingConsoleCommand[] = [];
  const seenCmds = new Set<string>();
  if (Array.isArray(raw.pendingCommands)) {
    for (const item of raw.pendingCommands) {
      if (!isPlainObject(item)) continue;
      const id = typeof item.id === "string" ? item.id.trim() : "";
      const prompt = typeof item.prompt === "string" ? item.prompt.trim() : "";
      if (!id || !prompt || seenCmds.has(id)) continue;
      seenCmds.add(id);
      pendingCommands.push({
        id,
        createdAt: isNonNegativeInt(item.createdAt) ? item.createdAt : 0,
        receivedAt: isNonNegativeInt(item.receivedAt) ? item.receivedAt : 0,
        prompt: prompt.slice(0, MAX_CONSOLE_COMMAND_CHARS),
        attachedVaultFileId:
          typeof item.attachedVaultFileId === "string" &&
          item.attachedVaultFileId.trim()
            ? item.attachedVaultFileId.trim()
            : null,
      });
    }
  }

  return {
    schemaVersion: 1,
    receipts: receipts.slice(-MAX_CONSOLE_RECEIPTS),
    pendingCommands,
    lastExportedSnapshotAt:
      raw.lastExportedSnapshotAt === null ||
      isNonNegativeInt(raw.lastExportedSnapshotAt)
        ? raw.lastExportedSnapshotAt
        : null,
    lastImportedChangeAt:
      raw.lastImportedChangeAt === null ||
      isNonNegativeInt(raw.lastImportedChangeAt)
        ? raw.lastImportedChangeAt
        : null,
  };
}

export function buildVaultEntryZipPath(messageId: string, fileName: string): string {
  const safeId = sanitizeVaultFileName(messageId).replace(/\s+/g, "_");
  const safeName = sanitizeVaultFileName(fileName);
  return `${CONSOLE_FILES_PREFIX}${safeId}/${safeName}`;
}

export function formatSnapshotAge(createdAtMs: number, nowMs: number): string {
  if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) {
    return "unknown age";
  }
  const diffMs = Math.max(0, nowMs - createdAtMs);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) {
    return "Just now";
  }
  if (mins < 60) {
    return `${mins}m ago`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) {
    return remMins > 0 ? `${hours}h ${remMins}m ago` : `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h ago` : `${days}d ago`;
}

export async function createConsoleChangeZip(params: {
  sink: ZipSeekableSink;
  messages: readonly ConsoleMessage[];
  fileStreams?: Record<string, () => AsyncIterable<Uint8Array>>;
  sourceSnapshotCreatedAt: number | null;
  nowMs: number;
  onProgress?: (current: number, total: number, label: string) => void;
}): Promise<{
  ok: true;
  totalBytes: number;
  entryCount: number;
  manifest: ConsoleChangesManifestV1;
}> {
  const seenIds = new Set<string>();
  const normalizedMessages: ConsoleMessage[] = [];
  const fileEntries: ZipWriteEntry[] = [];
  let vaultFileCount = 0;
  let vaultTotalBytes = 0;

  for (let i = 0; i < params.messages.length; i += 1) {
    const rawMsg = params.messages[i];
    if (!rawMsg || typeof rawMsg !== "object") {
      throw new Error(`Message at index ${i} must be an object.`);
    }
    const id = String(rawMsg.id ?? "").trim();
    if (!id) {
      throw new Error(`Message at index ${i} is missing an id.`);
    }
    if (seenIds.has(id)) {
      throw new Error(`Duplicate message id "${id}".`);
    }
    seenIds.add(id);

    const forbidden = containsForbiddenKey(rawMsg.payload);
    if (forbidden) {
      throw new Error(
        `Message "${id}" contains forbidden key "${forbidden}". Console cannot modify XP, gold, level, rank, ledger, or keys.`,
      );
    }

    if (!VALID_MESSAGE_TYPES.has(rawMsg.type)) {
      throw new Error(`Unsupported console message type "${String(rawMsg.type)}".`);
    }

    const seq = i + 1;
    const msg: ConsoleMessage = {
      ...rawMsg,
      id,
      seq,
      createdAt:
        typeof rawMsg.createdAt === "number" && Number.isFinite(rawMsg.createdAt)
          ? Math.floor(rawMsg.createdAt)
          : Math.floor(params.nowMs),
    } as ConsoleMessage;
    normalizedMessages.push(msg);

    if (msg.type === "vault_add_file") {
      const zipPath = msg.payload.zipEntryPath;
      if (!isSafeZipFileEntryPath(zipPath)) {
        throw new Error(`Unsafe vault zipEntryPath "${zipPath}".`);
      }
      const streamFactory = params.fileStreams?.[zipPath];
      if (!streamFactory) {
        throw new Error(`Missing file stream for "${zipPath}".`);
      }
      vaultFileCount += 1;
      vaultTotalBytes += Math.max(0, Math.floor(msg.payload.bytes));
      fileEntries.push({
        name: zipPath,
        mtimeMs: msg.createdAt,
        readChunks: streamFactory,
      });
    }
  }

  const manifest: ConsoleChangesManifestV1 = {
    format: CONSOLE_CHANGES_FORMAT_ID,
    schema: CONSOLE_CHANGES_SCHEMA_VERSION,
    createdAt: Math.floor(params.nowMs),
    sourceSnapshotCreatedAt:
      typeof params.sourceSnapshotCreatedAt === "number" &&
      Number.isFinite(params.sourceSnapshotCreatedAt)
        ? Math.floor(params.sourceSnapshotCreatedAt)
        : null,
    messageCount: normalizedMessages.length,
    vaultFileCount,
    vaultTotalBytes,
    includesKeys: false,
  };

  const entries: ZipWriteEntry[] = [
    {
      name: CONSOLE_MANIFEST_PATH,
      mtimeMs: params.nowMs,
      data: utf8Encode(JSON.stringify(manifest, null, 2)),
    },
    {
      name: CONSOLE_MESSAGES_PATH,
      mtimeMs: params.nowMs,
      data: utf8Encode(JSON.stringify(normalizedMessages, null, 2)),
    },
    ...fileEntries,
  ];

  const written = await writeStreamingZip(params.sink, entries, params.onProgress);
  return {
    ok: true,
    totalBytes: written.totalBytes,
    entryCount: written.entryCount,
    manifest,
  };
}

type RawParsedEnvelope = {
  id: string;
  seq: number;
  type: string;
  createdAt: number;
  payload: unknown;
};

async function parseChangeZipArchive(source: ZipRandomAccessSource): Promise<
  | {
      ok: true;
      manifest: ConsoleChangesManifestV1;
      messages: RawParsedEnvelope[];
      entryMap: Map<string, ZipEntryRecord>;
    }
  | { ok: false; error: string }
> {
  let records: ZipEntryRecord[];
  try {
    records = await readZipCentralDirectory(source);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not read change ZIP.",
    };
  }

  const entryMap = new Map<string, ZipEntryRecord>();
  for (const rec of records) {
    entryMap.set(rec.name, rec);
  }

  const manifestEntry = entryMap.get(CONSOLE_MANIFEST_PATH);
  const messagesEntry = entryMap.get(CONSOLE_MESSAGES_PATH);
  if (!manifestEntry || !messagesEntry) {
    return {
      ok: false,
      error: "Change ZIP is missing console-manifest.json or messages.json.",
    };
  }

  try {
    const manifestRaw = JSON.parse(
      await readZipEntryUtf8(source, manifestEntry),
    ) as Partial<ConsoleChangesManifestV1>;
    if (manifestRaw.format !== CONSOLE_CHANGES_FORMAT_ID) {
      return { ok: false, error: "Unrecognized console change ZIP format." };
    }

    const messagesRaw = JSON.parse(
      await readZipEntryUtf8(source, messagesEntry),
    ) as unknown;
    if (!Array.isArray(messagesRaw)) {
      return { ok: false, error: "messages.json must be an array." };
    }

    const messages: RawParsedEnvelope[] = [];
    for (let i = 0; i < messagesRaw.length; i += 1) {
      const raw = messagesRaw[i];
      if (!isPlainObject(raw)) {
        messages.push({
          id: `invalid_${i}`,
          seq: i + 1,
          type: "invalid",
          createdAt: 0,
          payload: null,
        });
        continue;
      }
      messages.push({
        id: typeof raw.id === "string" ? raw.id.trim() : "",
        seq: isNonNegativeInt(raw.seq) ? raw.seq : i + 1,
        type: typeof raw.type === "string" ? raw.type.trim() : "unknown",
        createdAt: isNonNegativeInt(raw.createdAt) ? raw.createdAt : 0,
        payload: raw.payload,
      });
    }
    messages.sort((a, b) => a.seq - b.seq);

    const manifest: ConsoleChangesManifestV1 = {
      format: CONSOLE_CHANGES_FORMAT_ID,
      schema: CONSOLE_CHANGES_SCHEMA_VERSION,
      createdAt: isNonNegativeInt(manifestRaw.createdAt) ? manifestRaw.createdAt : 0,
      sourceSnapshotCreatedAt:
        manifestRaw.sourceSnapshotCreatedAt === null ||
        isNonNegativeInt(manifestRaw.sourceSnapshotCreatedAt)
          ? manifestRaw.sourceSnapshotCreatedAt
          : null,
      messageCount: messages.length,
      vaultFileCount: isNonNegativeInt(manifestRaw.vaultFileCount)
        ? manifestRaw.vaultFileCount
        : 0,
      vaultTotalBytes: isNonNegativeInt(manifestRaw.vaultTotalBytes)
        ? manifestRaw.vaultTotalBytes
        : 0,
      includesKeys: false,
    };

    return { ok: true, manifest, messages, entryMap };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Failed to parse change ZIP.",
    };
  }
}

function summarizeMessage(
  msg: RawParsedEnvelope,
  entryMap: Map<string, ZipEntryRecord>,
  existingHashes: Set<string>,
  semester: CurriculumSemester,
): {
  valid: boolean;
  duplicate: boolean;
  label: string;
  detail: string;
  error?: string;
} {
  if (!msg.id) {
    return {
      valid: false,
      duplicate: false,
      label: msg.type,
      detail: "Missing message id.",
      error: "Missing message id.",
    };
  }

  const forbidden = containsForbiddenKey(msg.payload);
  if (forbidden) {
    return {
      valid: false,
      duplicate: false,
      label: msg.type,
      detail: `Rejected forbidden field "${forbidden}".`,
      error: `Forbidden field "${forbidden}" is never allowed.`,
    };
  }

  if (!VALID_MESSAGE_TYPES.has(msg.type)) {
    return {
      valid: false,
      duplicate: false,
      label: msg.type,
      detail: `Unsupported message type "${msg.type}".`,
      error: `Unsupported message type "${msg.type}".`,
    };
  }

  if (msg.type === "vault_add_file") {
    if (!isPlainObject(msg.payload)) {
      return {
        valid: false,
        duplicate: false,
        label: "Vault file",
        detail: "Invalid payload.",
        error: "Invalid vault_add_file payload.",
      };
    }
    const name = typeof msg.payload.name === "string" ? msg.payload.name.trim() : "";
    const moduleId =
      typeof msg.payload.moduleId === "string" ? msg.payload.moduleId.trim() : "";
    const category =
      typeof msg.payload.category === "string" ? msg.payload.category.trim() : "";
    const sha =
      typeof msg.payload.sha256 === "string"
        ? msg.payload.sha256.trim().toLowerCase()
        : "";
    const zipPath =
      typeof msg.payload.zipEntryPath === "string"
        ? msg.payload.zipEntryPath.trim()
        : "";
    if (!name || !isValidSafeSegment(moduleId) || !VALID_CATEGORIES.has(category)) {
      return {
        valid: false,
        duplicate: false,
        label: `Add ${name || "file"}`,
        detail: "Invalid name, module, or category.",
        error: "Invalid vault_add_file metadata.",
      };
    }
    if (!/^[a-f0-9]{64}$/.test(sha)) {
      return {
        valid: false,
        duplicate: false,
        label: `Add ${name}`,
        detail: "Missing or invalid SHA-256 hash.",
        error: "Invalid SHA-256 digest.",
      };
    }
    if (!isSafeZipFileEntryPath(zipPath) || !entryMap.has(zipPath)) {
      return {
        valid: false,
        duplicate: false,
        label: `Add ${name}`,
        detail: "Payload file missing from ZIP archive.",
        error: `Missing or unsafe ZIP entry "${zipPath}".`,
      };
    }
    if (existingHashes.has(sha)) {
      return {
        valid: true,
        duplicate: true,
        label: `Skip duplicate: ${name}`,
        detail: "Already exists in phone vault (matching SHA-256).",
      };
    }
    return {
      valid: true,
      duplicate: false,
      label: `Vault + ${name}`,
      detail: `${moduleId}/${category}`,
    };
  }

  if (msg.type === "curriculum_upsert_module") {
    if (!isPlainObject(msg.payload)) {
      return {
        valid: false,
        duplicate: false,
        label: "Curriculum module",
        detail: "Invalid payload.",
        error: "Invalid curriculum_upsert_module payload.",
      };
    }
    const check = validateCurriculumModulePayload(msg.payload.module);
    if (!check.ok) {
      return {
        valid: false,
        duplicate: false,
        label: "Curriculum module",
        detail: check.error,
        error: check.error,
      };
    }
    const exists = semester.modules.some((m) => m.id === check.module.id);
    return {
      valid: true,
      duplicate: false,
      label: `${exists ? "Update" : "Add"} module: ${check.module.name}`,
      detail: `${check.module.chapters.length} chapter(s) · coef ${check.module.coefficient ?? "null"}`,
    };
  }

  if (msg.type === "curriculum_delete_module") {
    const moduleId =
      isPlainObject(msg.payload) && typeof msg.payload.moduleId === "string"
        ? msg.payload.moduleId.trim()
        : "";
    const existing = semester.modules.find((m) => m.id === moduleId);
    if (!existing) {
      return {
        valid: false,
        duplicate: false,
        label: `Delete ${moduleId || "module"}`,
        detail: "Module not found on phone.",
        error: `Module "${moduleId}" not found.`,
      };
    }
    return {
      valid: true,
      duplicate: false,
      label: `Remove module: ${existing.name}`,
      detail: "Vault files on disk remain untouched.",
    };
  }

  if (msg.type === "curriculum_set_semester_meta") {
    if (!isPlainObject(msg.payload)) {
      return {
        valid: false,
        duplicate: false,
        label: "Semester settings",
        detail: "Invalid payload.",
        error: "Invalid semester metadata payload.",
      };
    }
    if (msg.payload.passMark !== undefined && !isValidGrade(msg.payload.passMark)) {
      return {
        valid: false,
        duplicate: false,
        label: "Semester settings",
        detail: "passMark must be between 0 and 20.",
        error: "passMark must be between 0 and 20.",
      };
    }
    if (
      msg.payload.eliminatoryMark !== undefined &&
      msg.payload.eliminatoryMark !== null &&
      !isValidGrade(msg.payload.eliminatoryMark)
    ) {
      return {
        valid: false,
        duplicate: false,
        label: "Semester settings",
        detail: "eliminatoryMark must be null or 0–20.",
        error: "eliminatoryMark must be null or 0–20.",
      };
    }
    return {
      valid: true,
      duplicate: false,
      label: "Update semester meta",
      detail: `pass ${msg.payload.passMark ?? semester.passMark} · verified ${String(
        msg.payload.verified ?? semester.verified,
      )}`,
    };
  }

  // architect_command
  const prompt =
    isPlainObject(msg.payload) && typeof msg.payload.prompt === "string"
      ? msg.payload.prompt.trim()
      : "";
  if (!prompt || prompt.length > MAX_CONSOLE_COMMAND_CHARS) {
    return {
      valid: false,
      duplicate: false,
      label: "Architect command",
      detail: `Prompt must be 1–${MAX_CONSOLE_COMMAND_CHARS} characters.`,
      error: `Prompt must be 1–${MAX_CONSOLE_COMMAND_CHARS} characters.`,
    };
  }
  return {
    valid: true,
    duplicate: false,
    label: "Queue Architect command",
    detail: prompt.length > 72 ? `${prompt.slice(0, 72)}...` : prompt,
  };
}

export async function previewConsoleChangeZip(
  source: ZipRandomAccessSource,
  context: {
    syncState: ConsoleSyncState;
    existingVaultFiles: readonly VaultFileEntry[];
    semester: CurriculumSemester;
  },
): Promise<ConsoleChangePreviewResult> {
  const parsed = await parseChangeZipArchive(source);
  if (!parsed.ok) {
    return parsed;
  }

  const processedIds = new Set(context.syncState.receipts.map((r) => r.id));
  const existingHashes = new Set(
    context.existingVaultFiles.map((f) => f.sha256.toLowerCase()),
  );
  const warnings: string[] = [];
  const rows: ConsoleChangePreviewRow[] = [];

  let newCount = 0;
  let alreadyProcessedCount = 0;
  let vaultAddCount = 0;
  let curriculumCount = 0;
  let commandCount = 0;
  let duplicateCount = 0;
  let invalidCount = 0;

  for (const msg of parsed.messages) {
    if (msg.id && processedIds.has(msg.id)) {
      alreadyProcessedCount += 1;
      rows.push({
        id: msg.id,
        seq: msg.seq,
        type: msg.type,
        label: `Already applied (${msg.type})`,
        detail: `ID ${msg.id} — will skip`,
        status: "already_processed",
      });
      continue;
    }

    const summary = summarizeMessage(
      msg,
      parsed.entryMap,
      existingHashes,
      context.semester,
    );
    if (!summary.valid) {
      invalidCount += 1;
      rows.push({
        id: msg.id || `seq_${msg.seq}`,
        seq: msg.seq,
        type: msg.type,
        label: summary.label,
        detail: summary.detail,
        status: "invalid",
      });
      continue;
    }

    if (summary.duplicate) {
      duplicateCount += 1;
      rows.push({
        id: msg.id,
        seq: msg.seq,
        type: msg.type,
        label: summary.label,
        detail: summary.detail,
        status: "duplicate",
      });
      continue;
    }

    newCount += 1;
    if (msg.type === "vault_add_file") {
      vaultAddCount += 1;
      const payload = msg.payload as VaultAddFilePayload;
      existingHashes.add(payload.sha256.toLowerCase());
    } else if (msg.type === "architect_command") {
      commandCount += 1;
    } else {
      curriculumCount += 1;
    }

    rows.push({
      id: msg.id,
      seq: msg.seq,
      type: msg.type,
      label: summary.label,
      detail: summary.detail,
      status: "ready",
    });
  }

  if (alreadyProcessedCount > 0) {
    warnings.push(
      `${alreadyProcessedCount} message(s) were already processed earlier and will be skipped.`,
    );
  }
  if (invalidCount > 0) {
    warnings.push(
      `${invalidCount} invalid or forbidden message(s) will be rejected safely.`,
    );
  }
  if (duplicateCount > 0) {
    warnings.push(
      `${duplicateCount} vault file(s) already match existing SHA-256 hashes and will be skipped.`,
    );
  }

  return {
    ok: true,
    createdAt: parsed.manifest.createdAt,
    sourceSnapshotCreatedAt: parsed.manifest.sourceSnapshotCreatedAt,
    totalCount: parsed.messages.length,
    newCount,
    alreadyProcessedCount,
    vaultAddCount,
    curriculumCount,
    commandCount,
    duplicateCount,
    invalidCount,
    rows,
    warnings,
  };
}

function createChunkQueue() {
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

async function resolveUniqueDestPath(
  fs: VaultFsAdapter,
  moduleId: string,
  category: VaultCategory,
  desiredName: string,
  reserved: Set<string>,
): Promise<{ path: string; name: string }> {
  const cleanName = sanitizeVaultFileName(desiredName);
  const dot = cleanName.lastIndexOf(".");
  const stem = dot > 0 ? cleanName.slice(0, dot) : cleanName;
  const ext = dot > 0 ? cleanName.slice(dot) : "";

  for (let i = 1; i <= 999; i += 1) {
    const candidateName = i === 1 ? cleanName : `${stem} (${i})${ext}`;
    const candidatePath = buildVaultRelativePath(moduleId, category, candidateName);
    if (reserved.has(candidatePath)) {
      continue;
    }
    if (!(await fs.exists(candidatePath))) {
      return { path: candidatePath, name: candidateName };
    }
  }
  const fallbackName = `${stem}_${Date.now()}${ext}`;
  return {
    path: buildVaultRelativePath(moduleId, category, fallbackName),
    name: fallbackName,
  };
}

function cloneSemester(sem: CurriculumSemester): CurriculumSemester {
  return {
    ...sem,
    modules: sem.modules.map((m) => ({
      ...m,
      evaluation: m.evaluation.map((e) => ({ ...e })),
      chapters: m.chapters.map((c) => ({ ...c })),
      ...(m.grades ? { grades: { ...m.grades } } : {}),
    })),
  };
}

export async function applyConsoleChangeZip(params: {
  source: ZipRandomAccessSource;
  fs: VaultFsAdapter;
  syncState: ConsoleSyncState;
  semester: CurriculumSemester;
  nowMs: number;
  onProgress?: (current: number, total: number, label: string) => void;
}): Promise<ConsoleChangeApplyResult> {
  const parsed = await parseChangeZipArchive(params.source);
  if (!parsed.ok) {
    return parsed;
  }

  let nextSemester = cloneSemester(params.semester);
  let semesterChanged = false;
  let vaultIndex = await loadVaultIndex(params.fs);
  let vaultChanged = false;

  const existingHashes = new Map<string, string>();
  const reservedPaths = new Set<string>();
  for (const f of vaultIndex.files) {
    existingHashes.set(f.sha256.toLowerCase(), f.path);
    reservedPaths.add(f.path);
  }

  const nextReceipts = [...params.syncState.receipts];
  const processedIds = new Set(nextReceipts.map((r) => r.id));
  const nextPendingCommands = [...params.syncState.pendingCommands];
  const batchReceipts: ConsoleMessageReceipt[] = [];

  let appliedCount = 0;
  let queuedCommandsCount = 0;
  let skippedDuplicateCount = 0;
  let alreadyProcessedCount = 0;
  let rejectedCount = 0;

  const recordReceipt = (receipt: ConsoleMessageReceipt) => {
    nextReceipts.push(receipt);
    processedIds.add(receipt.id);
    batchReceipts.push(receipt);
  };

  for (let i = 0; i < parsed.messages.length; i += 1) {
    const msg = parsed.messages[i];
    params.onProgress?.(i + 1, parsed.messages.length, msg.type);

    if (msg.id && processedIds.has(msg.id)) {
      alreadyProcessedCount += 1;
      continue;
    }

    const receiptId = msg.id || `invalid_${params.nowMs}_${i}`;
    const forbidden = containsForbiddenKey(msg.payload);
    if (!msg.id) {
      rejectedCount += 1;
      recordReceipt({
        id: receiptId,
        seq: msg.seq,
        type: msg.type,
        createdAt: msg.createdAt,
        processedAt: Math.floor(params.nowMs),
        status: "rejected",
        summary: `Rejected ${msg.type}`,
        reason: "Message id is required.",
      });
      continue;
    }
    if (forbidden) {
      rejectedCount += 1;
      recordReceipt({
        id: receiptId,
        seq: msg.seq,
        type: msg.type,
        createdAt: msg.createdAt,
        processedAt: Math.floor(params.nowMs),
        status: "rejected",
        summary: `Rejected ${msg.type}`,
        reason: `Forbidden key "${forbidden}". Console cannot modify XP, gold, level, rank, ledger, or keys.`,
      });
      continue;
    }
    if (!VALID_MESSAGE_TYPES.has(msg.type)) {
      rejectedCount += 1;
      recordReceipt({
        id: receiptId,
        seq: msg.seq,
        type: msg.type,
        createdAt: msg.createdAt,
        processedAt: Math.floor(params.nowMs),
        status: "rejected",
        summary: `Rejected unknown message type`,
        reason: `Unsupported type "${msg.type}".`,
      });
      continue;
    }

    if (msg.type === "vault_add_file") {
      if (!isPlainObject(msg.payload)) {
        rejectedCount += 1;
        recordReceipt({
          id: receiptId,
          seq: msg.seq,
          type: msg.type,
          createdAt: msg.createdAt,
          processedAt: Math.floor(params.nowMs),
          status: "rejected",
          summary: "Rejected vault file",
          reason: "Invalid payload object.",
        });
        continue;
      }

      const safeName = sanitizeVaultFileName(
        typeof msg.payload.name === "string" ? msg.payload.name : "",
      );
      const moduleId =
        typeof msg.payload.moduleId === "string" ? msg.payload.moduleId.trim() : "";
      const categoryRaw =
        typeof msg.payload.category === "string" ? msg.payload.category.trim() : "";
      const expectedSha =
        typeof msg.payload.sha256 === "string"
          ? msg.payload.sha256.trim().toLowerCase()
          : "";
      const expectedBytes =
        typeof msg.payload.bytes === "number" && Number.isFinite(msg.payload.bytes)
          ? Math.floor(msg.payload.bytes)
          : -1;
      const zipPath =
        typeof msg.payload.zipEntryPath === "string"
          ? msg.payload.zipEntryPath.trim()
          : "";
      const tags = Array.isArray(msg.payload.tags)
        ? Array.from(
            new Set(
              msg.payload.tags
                .filter((t): t is string => typeof t === "string")
                .map((t) => t.trim())
                .filter(Boolean),
            ),
          )
        : [];

      if (
        !isValidSafeSegment(moduleId) ||
        !VALID_CATEGORIES.has(categoryRaw) ||
        !/^[a-f0-9]{64}$/.test(expectedSha) ||
        expectedBytes < 0 ||
        !isSafeZipFileEntryPath(zipPath)
      ) {
        rejectedCount += 1;
        recordReceipt({
          id: receiptId,
          seq: msg.seq,
          type: msg.type,
          createdAt: msg.createdAt,
          processedAt: Math.floor(params.nowMs),
          status: "rejected",
          summary: `Rejected ${safeName}`,
          reason: "Invalid vault metadata or unsafe entry path.",
        });
        continue;
      }

      const category = categoryRaw as VaultCategory;
      const entry = parsed.entryMap.get(zipPath);
      if (!entry) {
        rejectedCount += 1;
        recordReceipt({
          id: receiptId,
          seq: msg.seq,
          type: msg.type,
          createdAt: msg.createdAt,
          processedAt: Math.floor(params.nowMs),
          status: "rejected",
          summary: `Rejected ${safeName}`,
          reason: `Missing ZIP entry "${zipPath}".`,
        });
        continue;
      }

      // Skip immediately if hash already exists in vault
      const existingPath = existingHashes.get(expectedSha);
      if (existingPath) {
        skippedDuplicateCount += 1;
        recordReceipt({
          id: receiptId,
          seq: msg.seq,
          type: msg.type,
          createdAt: msg.createdAt,
          processedAt: Math.floor(params.nowMs),
          status: "duplicate_skipped",
          summary: `Skipped duplicate ${safeName}`,
          reason: `Matches existing vault file ${existingPath}.`,
        });
        continue;
      }

      const tempInboxPath = `${VAULT_INBOX_DIR_NAME}/console_${sanitizeVaultFileName(receiptId).replace(/\s+/g, "_")}_${safeName}`;
      await params.fs.ensureDir(VAULT_INBOX_DIR_NAME);
      const stream = createChunkQueue();
      const writePromise = params.fs.writeChunksRel(tempInboxPath, stream.iterable);

      try {
        const extracted = await extractZipEntryStreaming(
          params.source,
          entry,
          (chunk) => stream.push(chunk),
          VAULT_BALANCE.zipChunkBytes,
        );
        stream.close();
        await writePromise;

        if (extracted.sha256 !== expectedSha || extracted.bytesRead !== expectedBytes) {
          await params.fs.deleteRel(tempInboxPath).catch(() => {});
          rejectedCount += 1;
          recordReceipt({
            id: receiptId,
            seq: msg.seq,
            type: msg.type,
            createdAt: msg.createdAt,
            processedAt: Math.floor(params.nowMs),
            status: "rejected",
            summary: `Rejected ${safeName}`,
            reason: "SHA-256 or byte size mismatch against manifest.",
          });
          continue;
        }

        const dupAfterHash = existingHashes.get(extracted.sha256);
        if (dupAfterHash) {
          await params.fs.deleteRel(tempInboxPath).catch(() => {});
          skippedDuplicateCount += 1;
          recordReceipt({
            id: receiptId,
            seq: msg.seq,
            type: msg.type,
            createdAt: msg.createdAt,
            processedAt: Math.floor(params.nowMs),
            status: "duplicate_skipped",
            summary: `Skipped duplicate ${safeName}`,
            reason: `Matches existing vault file ${dupAfterHash}.`,
          });
          continue;
        }

        await params.fs.ensureDir(`${moduleId}/${category}`);
        const resolved = await resolveUniqueDestPath(
          params.fs,
          moduleId,
          category,
          safeName,
          reservedPaths,
        );
        await params.fs.moveRel(tempInboxPath, resolved.path);
        reservedPaths.add(resolved.path);
        existingHashes.set(extracted.sha256, resolved.path);

        const mime =
          typeof msg.payload.mime === "string" && msg.payload.mime.trim()
            ? msg.payload.mime.trim()
            : guessVaultMime(resolved.name);
        const newFileEntry: VaultFileEntry = {
          id: `vf_c_${params.nowMs.toString(36)}_${i}`,
          path: resolved.path,
          name: resolved.name,
          moduleId,
          category,
          mime,
          bytes: extracted.bytesRead,
          sha256: extracted.sha256,
          tags,
          addedAt: Math.floor(params.nowMs),
          updatedAt: Math.floor(params.nowMs),
        };
        vaultIndex = {
          schema: 1,
          files: [...vaultIndex.files, newFileEntry],
        };
        await saveVaultIndexAtomic(params.fs, vaultIndex);
        vaultChanged = true;
        appliedCount += 1;
        recordReceipt({
          id: receiptId,
          seq: msg.seq,
          type: msg.type,
          createdAt: msg.createdAt,
          processedAt: Math.floor(params.nowMs),
          status: "applied",
          summary: `Added ${resolved.name} -> ${moduleId}/${category}`,
        });
      } catch (err) {
        stream.fail(err);
        await writePromise.catch(() => {});
        await params.fs.deleteRel(tempInboxPath).catch(() => {});
        rejectedCount += 1;
        recordReceipt({
          id: receiptId,
          seq: msg.seq,
          type: msg.type,
          createdAt: msg.createdAt,
          processedAt: Math.floor(params.nowMs),
          status: "rejected",
          summary: `Rejected ${safeName}`,
          reason: err instanceof Error ? err.message : "Stream verification failed.",
        });
      }
      continue;
    }

    if (msg.type === "curriculum_upsert_module") {
      if (!isPlainObject(msg.payload)) {
        rejectedCount += 1;
        recordReceipt({
          id: receiptId,
          seq: msg.seq,
          type: msg.type,
          createdAt: msg.createdAt,
          processedAt: Math.floor(params.nowMs),
          status: "rejected",
          summary: "Rejected curriculum module",
          reason: "Invalid payload object.",
        });
        continue;
      }
      const check = validateCurriculumModulePayload(msg.payload.module);
      if (!check.ok) {
        rejectedCount += 1;
        recordReceipt({
          id: receiptId,
          seq: msg.seq,
          type: msg.type,
          createdAt: msg.createdAt,
          processedAt: Math.floor(params.nowMs),
          status: "rejected",
          summary: "Rejected curriculum module",
          reason: check.error,
        });
        continue;
      }
      const existingIdx = nextSemester.modules.findIndex(
        (m) => m.id === check.module.id,
      );
      const mergedModule: CurriculumModule =
        existingIdx >= 0 && !check.module.grades && nextSemester.modules[existingIdx].grades
          ? {
              ...check.module,
              grades: { ...nextSemester.modules[existingIdx].grades },
            }
          : check.module;

      if (existingIdx >= 0) {
        nextSemester.modules[existingIdx] = mergedModule;
      } else {
        nextSemester.modules.push(mergedModule);
      }
      await ensureVaultStructure(params.fs, [mergedModule]);
      semesterChanged = true;
      appliedCount += 1;
      recordReceipt({
        id: receiptId,
        seq: msg.seq,
        type: msg.type,
        createdAt: msg.createdAt,
        processedAt: Math.floor(params.nowMs),
        status: "applied",
        summary: `${existingIdx >= 0 ? "Updated" : "Added"} module ${mergedModule.name}`,
      });
      continue;
    }

    if (msg.type === "curriculum_delete_module") {
      const moduleId =
        isPlainObject(msg.payload) && typeof msg.payload.moduleId === "string"
          ? msg.payload.moduleId.trim()
          : "";
      const existing = nextSemester.modules.find((m) => m.id === moduleId);
      if (!existing) {
        rejectedCount += 1;
        recordReceipt({
          id: receiptId,
          seq: msg.seq,
          type: msg.type,
          createdAt: msg.createdAt,
          processedAt: Math.floor(params.nowMs),
          status: "rejected",
          summary: `Rejected delete ${moduleId || "module"}`,
          reason: "Module not found.",
        });
        continue;
      }
      nextSemester.modules = nextSemester.modules.filter((m) => m.id !== moduleId);
      semesterChanged = true;
      appliedCount += 1;
      recordReceipt({
        id: receiptId,
        seq: msg.seq,
        type: msg.type,
        createdAt: msg.createdAt,
        processedAt: Math.floor(params.nowMs),
        status: "applied",
        summary: `Removed module ${existing.name}`,
        reason: "Vault files on disk were kept intact.",
      });
      continue;
    }

    if (msg.type === "curriculum_set_semester_meta") {
      if (!isPlainObject(msg.payload)) {
        rejectedCount += 1;
        recordReceipt({
          id: receiptId,
          seq: msg.seq,
          type: msg.type,
          createdAt: msg.createdAt,
          processedAt: Math.floor(params.nowMs),
          status: "rejected",
          summary: "Rejected semester metadata",
          reason: "Invalid payload object.",
        });
        continue;
      }
      const nextId =
        typeof msg.payload.id === "string" && msg.payload.id.trim()
          ? msg.payload.id.trim().slice(0, 64)
          : nextSemester.id;
      const nextVerified =
        typeof msg.payload.verified === "boolean"
          ? msg.payload.verified
          : nextSemester.verified;
      let nextPass = nextSemester.passMark;
      if (msg.payload.passMark !== undefined) {
        if (!isValidGrade(msg.payload.passMark)) {
          rejectedCount += 1;
          recordReceipt({
            id: receiptId,
            seq: msg.seq,
            type: msg.type,
            createdAt: msg.createdAt,
            processedAt: Math.floor(params.nowMs),
            status: "rejected",
            summary: "Rejected semester metadata",
            reason: "passMark must be between 0 and 20.",
          });
          continue;
        }
        nextPass = msg.payload.passMark;
      }
      let nextElim = nextSemester.eliminatoryMark;
      if (msg.payload.eliminatoryMark !== undefined) {
        if (
          msg.payload.eliminatoryMark !== null &&
          !isValidGrade(msg.payload.eliminatoryMark)
        ) {
          rejectedCount += 1;
          recordReceipt({
            id: receiptId,
            seq: msg.seq,
            type: msg.type,
            createdAt: msg.createdAt,
            processedAt: Math.floor(params.nowMs),
            status: "rejected",
            summary: "Rejected semester metadata",
            reason: "eliminatoryMark must be null or between 0 and 20.",
          });
          continue;
        }
        nextElim = msg.payload.eliminatoryMark;
      }
      nextSemester = {
        ...nextSemester,
        id: nextId || nextSemester.id,
        verified: nextVerified,
        passMark: Number.isFinite(nextPass) ? nextPass : DEFAULT_PASS_MARK,
        eliminatoryMark: nextElim,
      };
      semesterChanged = true;
      appliedCount += 1;
      recordReceipt({
        id: receiptId,
        seq: msg.seq,
        type: msg.type,
        createdAt: msg.createdAt,
        processedAt: Math.floor(params.nowMs),
        status: "applied",
        summary: `Updated semester ${nextSemester.id} (pass ${nextSemester.passMark}/20)`,
      });
      continue;
    }

    // architect_command
    const prompt =
      isPlainObject(msg.payload) && typeof msg.payload.prompt === "string"
        ? msg.payload.prompt.trim()
        : "";
    if (!prompt || prompt.length > MAX_CONSOLE_COMMAND_CHARS) {
      rejectedCount += 1;
      recordReceipt({
        id: receiptId,
        seq: msg.seq,
        type: msg.type,
        createdAt: msg.createdAt,
        processedAt: Math.floor(params.nowMs),
        status: "rejected",
        summary: "Rejected Architect command",
        reason: `Prompt must be 1–${MAX_CONSOLE_COMMAND_CHARS} characters.`,
      });
      continue;
    }
    const attachedVaultFileId =
      isPlainObject(msg.payload) &&
      typeof msg.payload.attachedVaultFileId === "string" &&
      msg.payload.attachedVaultFileId.trim()
        ? msg.payload.attachedVaultFileId.trim()
        : null;

    nextPendingCommands.push({
      id: receiptId,
      createdAt: msg.createdAt,
      receivedAt: Math.floor(params.nowMs),
      prompt,
      attachedVaultFileId,
    });
    queuedCommandsCount += 1;
    recordReceipt({
      id: receiptId,
      seq: msg.seq,
      type: msg.type,
      createdAt: msg.createdAt,
      processedAt: Math.floor(params.nowMs),
      status: "queued_for_architect",
      summary: `Queued command: ${prompt.length > 60 ? `${prompt.slice(0, 60)}...` : prompt}`,
    });
  }

  const nextSyncState: ConsoleSyncState = {
    schemaVersion: 1,
    receipts: nextReceipts.slice(-MAX_CONSOLE_RECEIPTS),
    pendingCommands: nextPendingCommands,
    lastExportedSnapshotAt: params.syncState.lastExportedSnapshotAt,
    lastImportedChangeAt: Math.floor(params.nowMs),
  };

  return {
    ok: true,
    nextSemester,
    semesterChanged,
    nextVaultIndex: vaultIndex,
    vaultChanged,
    nextSyncState,
    appliedCount,
    queuedCommandsCount,
    skippedDuplicateCount,
    alreadyProcessedCount,
    rejectedCount,
    batchReceipts,
  };
}

export function markConsoleCommandHandled(
  syncState: ConsoleSyncState,
  commandId: string,
  outcome: "applied" | "rejected",
  nowMs: number,
  reason?: string,
): ConsoleSyncState {
  const remaining = syncState.pendingCommands.filter((c) => c.id !== commandId);
  const receipts = syncState.receipts.map((r) =>
    r.id === commandId
      ? {
          ...r,
          processedAt: Math.floor(nowMs),
          status: outcome,
          ...(reason ? { reason } : {}),
        }
      : r,
  );
  return {
    ...syncState,
    pendingCommands: remaining,
    receipts,
  };
}
