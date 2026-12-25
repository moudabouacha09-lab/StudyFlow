/**
 * Pure SPACE vault schema, placement suggestions, search/filter, trash
 * retention, weekly backup reminder, and ledger export helpers (SPEC-v2 §7.3).
 */

import { TIME_CONSTANTS, VAULT_BALANCE } from "./balance";
import { auditLedgerTotals, type LedgerEntry } from "./ledger";
import type { SystemSaveV2 } from "./save-schema";
import type { CurriculumModule } from "./university-s1-curriculum";

export const VAULT_INDEX_SCHEMA_VERSION = 1 as const;
export const VAULT_ROOT_DIR_NAME = "StudyFlowVault";
export const VAULT_INBOX_DIR_NAME = "_Inbox";
export const VAULT_TRASH_DIR_NAME = ".trash";
export const VAULT_INDEX_FILE_NAME = "vault-index.json";
export const VAULT_INDEX_TMP_FILE_NAME = "vault-index.json.tmp";
export const VAULT_INDEX_BAK_FILE_NAME = "vault-index.json.bak";
export const VAULT_TRASH_INDEX_REL_PATH = ".trash/trash-index.json";
export const VAULT_TRASH_INDEX_TMP_REL_PATH = ".trash/trash-index.json.tmp";
export const VAULT_RESTORE_STAGING_DIR_NAME = "_RestoreStaging";
export const UNASSIGNED_MODULE_ID = "_general";

export const VAULT_CATEGORIES = [
  "Cours",
  "TD",
  "TP",
  "Exams",
  "Summaries",
  "Media",
] as const;

export type VaultCategory = (typeof VAULT_CATEGORIES)[number];

export type VaultFileEntry = {
  id: string;
  path: string;
  name: string;
  moduleId: string;
  category: VaultCategory;
  mime: string;
  bytes: number;
  sha256: string;
  tags: string[];
  addedAt: number;
  updatedAt: number;
};

export type VaultIndexV1 = {
  schema: typeof VAULT_INDEX_SCHEMA_VERSION;
  files: VaultFileEntry[];
};

export type VaultTrashedEntry = VaultFileEntry & {
  trashedAt: number;
  originalPath: string;
  trashPath: string;
};

export type VaultTrashIndex = {
  schema: typeof VAULT_INDEX_SCHEMA_VERSION;
  items: VaultTrashedEntry[];
};

export type VaultViewerKind =
  | "pdf"
  | "image"
  | "audio"
  | "video"
  | "markdown"
  | "text"
  | "external";

export function createEmptyVaultIndex(): VaultIndexV1 {
  return { schema: VAULT_INDEX_SCHEMA_VERSION, files: [] };
}

export function createEmptyTrashIndex(): VaultTrashIndex {
  return { schema: VAULT_INDEX_SCHEMA_VERSION, items: [] };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value >= 0;
}

const VALID_CATEGORY_SET = new Set<string>(VAULT_CATEGORIES);

function validateVaultFileEntry(raw: unknown): VaultFileEntry | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== "string" || !raw.id.trim()) return null;
  if (typeof raw.path !== "string" || !raw.path.trim() || raw.path.includes("..")) return null;
  if (typeof raw.name !== "string" || !raw.name.trim()) return null;
  if (typeof raw.moduleId !== "string" || !raw.moduleId.trim()) return null;
  if (typeof raw.category !== "string" || !VALID_CATEGORY_SET.has(raw.category)) return null;
  if (typeof raw.mime !== "string" || !raw.mime.trim()) return null;
  if (!isNonNegativeInt(raw.bytes)) return null;
  if (typeof raw.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(raw.sha256)) return null;
  if (!Array.isArray(raw.tags) || !raw.tags.every((t) => typeof t === "string")) return null;
  if (!isNonNegativeInt(raw.addedAt) || !isNonNegativeInt(raw.updatedAt)) return null;

  return {
    id: raw.id.trim(),
    path: raw.path.trim().replace(/\\/g, "/"),
    name: raw.name.trim(),
    moduleId: raw.moduleId.trim(),
    category: raw.category as VaultCategory,
    mime: raw.mime.trim(),
    bytes: raw.bytes,
    sha256: raw.sha256.toLowerCase(),
    tags: raw.tags.map((t) => t.trim()).filter(Boolean),
    addedAt: raw.addedAt,
    updatedAt: raw.updatedAt,
  };
}

export function validateVaultIndexV1(
  raw: unknown,
): { ok: true; index: VaultIndexV1 } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: "Vault index must be a plain object." };
  }
  if (raw.schema !== VAULT_INDEX_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported vault index schema: ${String(raw.schema)}.`,
    };
  }
  if (!Array.isArray(raw.files)) {
    return { ok: false, error: "Vault index files must be an array." };
  }
  const files: VaultFileEntry[] = [];
  for (let i = 0; i < raw.files.length; i += 1) {
    const parsed = validateVaultFileEntry(raw.files[i]);
    if (!parsed) {
      return { ok: false, error: `Invalid vault file entry at index ${i}.` };
    }
    files.push(parsed);
  }
  return { ok: true, index: { schema: VAULT_INDEX_SCHEMA_VERSION, files } };
}

export function validateTrashIndex(
  raw: unknown,
): { ok: true; trash: VaultTrashIndex } | { ok: false; error: string } {
  if (!isPlainObject(raw) || raw.schema !== VAULT_INDEX_SCHEMA_VERSION || !Array.isArray(raw.items)) {
    return { ok: false, error: "Invalid vault trash index." };
  }
  const items: VaultTrashedEntry[] = [];
  for (let i = 0; i < raw.items.length; i += 1) {
    const obj = raw.items[i];
    if (!isPlainObject(obj)) {
      return { ok: false, error: `Invalid trash entry at index ${i}.` };
    }
    const base = validateVaultFileEntry(obj);
    if (
      !base ||
      !isNonNegativeInt(obj.trashedAt) ||
      typeof obj.originalPath !== "string" ||
      !obj.originalPath.trim() ||
      typeof obj.trashPath !== "string" ||
      !obj.trashPath.trim()
    ) {
      return { ok: false, error: `Invalid trash metadata at index ${i}.` };
    }
    items.push({
      ...base,
      trashedAt: obj.trashedAt,
      originalPath: obj.originalPath.trim().replace(/\\/g, "/"),
      trashPath: obj.trashPath.trim().replace(/\\/g, "/"),
    });
  }
  return { ok: true, trash: { schema: VAULT_INDEX_SCHEMA_VERSION, items } };
}

export function sanitizeVaultFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "file";
  const cleaned = base
    .replace(/[<>:"|?*\x00-\x1f]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || cleaned === "." || cleaned === "..") {
    return "file";
  }
  return cleaned;
}

export function guessVaultMime(fileName: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    pdf: "application/pdf",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif",
    bmp: "image/bmp",
    heic: "image/heic",
    mp3: "audio/mpeg",
    m4a: "audio/mp4",
    wav: "audio/wav",
    ogg: "audio/ogg",
    aac: "audio/aac",
    mp4: "video/mp4",
    mov: "video/quicktime",
    m4v: "video/mp4",
    webm: "video/webm",
    mkv: "video/x-matroska",
    md: "text/markdown",
    markdown: "text/markdown",
    txt: "text/plain",
    csv: "text/csv",
    json: "application/json",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    zip: "application/zip",
  };
  return map[ext] ?? "application/octet-stream";
}

export function classifyVaultViewerKind(
  fileName: string,
  mime?: string | null,
): VaultViewerKind {
  const name = fileName.toLowerCase();
  const normalizedMime = (mime ?? "").toLowerCase();

  if (normalizedMime === "application/pdf" || /\.pdf$/.test(name)) {
    return "pdf";
  }
  if (normalizedMime.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|heic)$/.test(name)) {
    return "image";
  }
  if (normalizedMime.startsWith("audio/") || /\.(mp3|wav|aac|m4a|ogg)$/.test(name)) {
    return "audio";
  }
  if (normalizedMime.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|avi)$/.test(name)) {
    return "video";
  }
  if (normalizedMime === "text/markdown" || /\.(md|markdown)$/.test(name)) {
    return "markdown";
  }
  if (
    normalizedMime.startsWith("text/") ||
    normalizedMime === "application/json" ||
    /\.(txt|csv|json|log|ts|js|py|c|cpp)$/.test(name)
  ) {
    return "text";
  }
  return "external";
}

const MODULE_ALIASES: Record<string, readonly string[]> = {
  "analysis-1": ["analysis", "analyse", "ana1", "calculus"],
  "algebra-1": ["algebra", "algebre", "alg1"],
  "physics-1": ["physics", "physique", "phys1", "mechanics", "meca"],
  "chemistry-1": ["chemistry", "chimie", "chem1"],
  "intro-programming": ["programming", "prog", "algo", "algorithm", "python", "cs1", "informatique"],
  "statistics-probability": ["stat", "stats", "statistics", "probability", "proba", "prob"],
};

export function suggestVaultPlacement(
  fileName: string,
  mime: string,
  modules: readonly CurriculumModule[],
  sourceRelativePath?: string,
): { moduleId: string; category: VaultCategory } {
  const haystack = `${sourceRelativePath ?? ""} ${fileName}`.toLowerCase();

  // Suggest module
  let moduleId = modules[0]?.id ?? UNASSIGNED_MODULE_ID;
  let matchedModule = false;

  for (const mod of modules) {
    const idLower = mod.id.toLowerCase();
    const nameLower = mod.name.toLowerCase();
    const shortToken = nameLower.split(/\s+/)[0];
    if (
      haystack.includes(idLower) ||
      haystack.includes(nameLower) ||
      (shortToken && shortToken.length >= 4 && haystack.includes(shortToken))
    ) {
      moduleId = mod.id;
      matchedModule = true;
      break;
    }
    const aliases = MODULE_ALIASES[mod.id] ?? [];
    if (aliases.some((alias) => new RegExp(`\\b${alias}\\b`).test(haystack))) {
      moduleId = mod.id;
      matchedModule = true;
      break;
    }
  }

  if (!matchedModule && modules.length === 0) {
    moduleId = UNASSIGNED_MODULE_ID;
  }

  // Suggest category
  let category: VaultCategory = "Cours";
  if (/(^|[\s_\-/])(td|sheet|serie|worksheet|tutorial)([\s_\-/.0-9]|$)/.test(haystack)) {
    category = "TD";
  } else if (/(^|[\s_\-/])(tp|lab|practical|atelier)([\s_\-/.0-9]|$)/.test(haystack)) {
    category = "TP";
  } else if (/(^|[\s_\-/])(exam|exams|examen|midterm|final|emd|ds|rattrapage|test|quiz)([\s_\-/.0-9]|$)/.test(haystack)) {
    category = "Exams";
  } else if (/(^|[\s_\-/])(summary|summaries|resume|fiche|notes|cheat)([\s_\-/.0-9]|$)/.test(haystack)) {
    category = "Summaries";
  } else if (
    /(^|[\s_\-/])(media|video|audio|photo|image|scan|record)([\s_\-/.0-9]|$)/.test(haystack) ||
    mime.startsWith("image/") ||
    mime.startsWith("audio/") ||
    mime.startsWith("video/")
  ) {
    category = "Media";
  } else if (/(^|[\s_\-/])(cours|course|lecture|chap|chapter|slides)([\s_\-/.0-9]|$)/.test(haystack)) {
    category = "Cours";
  }

  return { moduleId, category };
}

export function buildVaultRelativePath(
  moduleId: string,
  category: VaultCategory,
  fileName: string,
): string {
  return `${moduleId}/${category}/${sanitizeVaultFileName(fileName)}`;
}

export function filterVaultFiles(
  files: readonly VaultFileEntry[],
  filters: {
    moduleId?: string | null;
    category?: VaultCategory | null;
    query?: string;
  },
): VaultFileEntry[] {
  const q = (filters.query ?? "").trim().toLowerCase();
  return files.filter((file) => {
    if (filters.moduleId && file.moduleId !== filters.moduleId) {
      return false;
    }
    if (filters.category && file.category !== filters.category) {
      return false;
    }
    if (q.length > 0) {
      const inName = file.name.toLowerCase().includes(q);
      const inTags = file.tags.some((t) => t.toLowerCase().includes(q));
      const inPath = file.path.toLowerCase().includes(q);
      if (!inName && !inTags && !inPath) {
        return false;
      }
    }
    return true;
  });
}

export function partitionExpiredTrash(
  items: readonly VaultTrashedEntry[],
  nowMs: number,
  retentionDays: number = VAULT_BALANCE.trashRetentionDays,
): { kept: VaultTrashedEntry[]; expired: VaultTrashedEntry[] } {
  const cutoffMs = retentionDays * TIME_CONSTANTS.msPerDay;
  const kept: VaultTrashedEntry[] = [];
  const expired: VaultTrashedEntry[] = [];
  for (const item of items) {
    if (nowMs - item.trashedAt >= cutoffMs) {
      expired.push(item);
    } else {
      kept.push(item);
    }
  }
  return { kept, expired };
}

export function getTrashDaysRemaining(
  trashedAt: number,
  nowMs: number,
  retentionDays: number = VAULT_BALANCE.trashRetentionDays,
): number {
  const remainingMs = retentionDays * TIME_CONSTANTS.msPerDay - (nowMs - trashedAt);
  return Math.max(0, Math.ceil(remainingMs / TIME_CONSTANTS.msPerDay));
}

export function isBackupReminderDue(
  lastBackupAt: number | null,
  nowMs: number,
  hasContent: boolean,
  reminderDays: number = VAULT_BALANCE.backupReminderDays,
): boolean {
  if (!hasContent) {
    return false;
  }
  if (lastBackupAt === null || !Number.isFinite(lastBackupAt)) {
    return true;
  }
  return nowMs - lastBackupAt >= reminderDays * TIME_CONSTANTS.msPerDay;
}

// ── Ledger Export Formatting (JSON & CSV — never includes API keys) ──────

function escapeCsvCell(value: string | number | undefined): string {
  const str = value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatLedgerAsCsv(ledger: readonly LedgerEntry[]): string {
  const header = "id,time_ms,iso_utc,currency,source,amount,sourceId,refId,reversesEntryId,note";
  const rows = ledger.map((entry) =>
    [
      escapeCsvCell(entry.id),
      escapeCsvCell(entry.time),
      escapeCsvCell(new Date(entry.time).toISOString()),
      escapeCsvCell(entry.currency),
      escapeCsvCell(entry.source),
      escapeCsvCell(entry.amount),
      escapeCsvCell(entry.sourceId),
      escapeCsvCell(entry.refId),
      escapeCsvCell(entry.reversesEntryId),
      escapeCsvCell(entry.note),
    ].join(","),
  );
  return [header, ...rows].join("\n");
}

export function formatLedgerExportJson(save: SystemSaveV2, exportedAtMs: number): string {
  const audit = auditLedgerTotals(save.ledger, save.player.totalXP, save.player.gold);
  return JSON.stringify(
    {
      schema: 1,
      exportedAt: exportedAtMs,
      exportedAtIso: new Date(exportedAtMs).toISOString(),
      player: {
        totalXP: save.player.totalXP,
        level: save.player.level,
        rank: save.player.rank,
        gold: save.player.gold,
      },
      audit,
      ledger: save.ledger,
    },
    null,
    2,
  );
}
