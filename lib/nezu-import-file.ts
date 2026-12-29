/**
 * Nezu `import_file` command: import a file sent through the existing
 * system_commands channel directly into the SPACE vault, no manual
 * phone-side import. Command shape:
 * { type:"import_file", moduleId, category, filename,
 *   contentText? | contentBase64?, mime?, tags? }
 * Writes StudyFlowVault/<moduleId>/<category>/<filename>, dedupes by
 * SHA-256 against vault-index.json, updates the index atomically.
 */
import { hashChunksSha256 } from "./sha256";
import {
  buildVaultRelativePath,
  guessVaultMime,
  sanitizeVaultFileName,
  VAULT_CATEGORIES,
  VAULT_INDEX_SCHEMA_VERSION,
  type VaultCategory,
  type VaultFileEntry,
} from "./vault-model";
import {
  loadVaultIndex,
  saveVaultIndexAtomic,
  type VaultFsAdapter,
} from "./vault-service";

export const IMPORT_FILE_MAX_BYTES = 8 * 1024 * 1024;

export type ParsedImportFile = {
  moduleId: string;
  category: VaultCategory;
  filename: string;
  mime: string;
  tags: string[];
  bytes: Uint8Array;
};

const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

export function decodeBase64ToBytes(input: string): Uint8Array {
  const clean = input.replace(/\s+/g, "");
  if (!clean || clean.length % 4 === 1 || !BASE64_RE.test(clean)) {
    throw new Error("contentBase64 is not valid base64");
  }
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const lookup = new Map([...alphabet].map((c, i) => [c, i]));
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4) - padding);
  let acc = 0;
  let accBits = 0;
  let pos = 0;
  for (const ch of clean) {
    if (ch === "=") break;
    const value = lookup.get(ch);
    if (value === undefined) throw new Error("contentBase64 is not valid base64");
    acc = (acc << 6) | value;
    accBits += 6;
    if (accBits >= 8) {
      accBits -= 8;
      out[pos++] = (acc >> accBits) & 0xff;
    }
  }
  return out.subarray(0, pos);
}

export function encodeTextToBytes(text: string): Uint8Array {
  // UTF-8 encode without relying on TextEncoder availability in Hermes.
  const encoded = unescape(encodeURIComponent(text));
  const out = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) out[i] = encoded.charCodeAt(i);
  return out;
}

function cleanModuleId(raw: unknown): string {
  const id = typeof raw === "string" ? raw.trim() : "";
  if (!id || id === "." || id === ".." || /[/\\]/.test(id) || id.startsWith(".")) {
    throw new Error("import_file requires a valid moduleId");
  }
  return id;
}

export function parseImportFileCommand(
  cmd: Record<string, unknown>,
): ParsedImportFile {
  const moduleId = cleanModuleId(cmd.moduleId);
  const categoryRaw = typeof cmd.category === "string" ? cmd.category.trim() : "";
  const category = VAULT_CATEGORIES.find(
    (c) => c.toLowerCase() === categoryRaw.toLowerCase(),
  );
  if (!category) {
    throw new Error(
      `import_file category must be one of: ${VAULT_CATEGORIES.join(", ")}`,
    );
  }
  const filename = sanitizeVaultFileName(
    typeof cmd.filename === "string" ? cmd.filename : "",
  );
  if (filename === "file" && !(typeof cmd.filename === "string" && cmd.filename.trim())) {
    throw new Error("import_file requires filename");
  }
  const hasText = typeof cmd.contentText === "string";
  const hasBase64 = typeof cmd.contentBase64 === "string" && cmd.contentBase64.length > 0;
  if (hasText === hasBase64) {
    throw new Error("import_file requires exactly one of contentText / contentBase64");
  }
  const bytes = hasText
    ? encodeTextToBytes(cmd.contentText as string)
    : decodeBase64ToBytes(cmd.contentBase64 as string);
  if (bytes.length > IMPORT_FILE_MAX_BYTES) {
    throw new Error(`import_file exceeds ${IMPORT_FILE_MAX_BYTES} byte cap`);
  }
  const mime =
    (typeof cmd.mime === "string" && cmd.mime.trim()) || guessVaultMime(filename);
  const tags = Array.isArray(cmd.tags)
    ? cmd.tags.filter((t): t is string => typeof t === "string").map((t) => t.trim()).filter(Boolean)
    : [];
  return { moduleId, category, filename, mime, tags, bytes };
}

export type ImportFileResult =
  | { status: "added"; entry: VaultFileEntry }
  | { status: "duplicate"; existingPath: string; sha256: string };

export async function importFileToVault(
  fs: VaultFsAdapter,
  parsed: ParsedImportFile,
  nowMs: number,
): Promise<ImportFileResult> {
  const { sha256 } = await hashChunksSha256(
    (async function* () {
      yield parsed.bytes;
    })(),
  );
  const index = await loadVaultIndex(fs);
  const existing = index.files.find((f) => f.sha256 === sha256);
  if (existing) {
    return { status: "duplicate", existingPath: existing.path, sha256 };
  }
  await fs.ensureDir(`${parsed.moduleId}/${parsed.category}`);
  // Unique path: name, name (2), name (3), ... like commitStagedImport.
  const dot = parsed.filename.lastIndexOf(".");
  const stem = dot > 0 ? parsed.filename.slice(0, dot) : parsed.filename;
  const ext = dot > 0 ? parsed.filename.slice(dot) : "";
  let name = parsed.filename;
  let path = buildVaultRelativePath(parsed.moduleId, parsed.category, name);
  for (let attempt = 2; await fs.exists(path); attempt += 1) {
    name = `${stem} (${attempt})${ext}`;
    path = buildVaultRelativePath(parsed.moduleId, parsed.category, name);
  }
  const written = await fs.writeChunksRel(
    path,
    (async function* () {
      yield parsed.bytes;
    })(),
  );
  const entry: VaultFileEntry = {
    id: `vf_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 10)}`,
    path,
    name,
    moduleId: parsed.moduleId,
    category: parsed.category,
    mime: parsed.mime,
    bytes: written || parsed.bytes.length,
    sha256,
    tags: parsed.tags,
    addedAt: nowMs,
    updatedAt: nowMs,
  };
  await saveVaultIndexAtomic(fs, {
    schema: VAULT_INDEX_SCHEMA_VERSION,
    files: [...index.files, entry],
  });
  return { status: "added", entry };
}
