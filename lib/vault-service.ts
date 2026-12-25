/**
 * Pure async SPACE vault operations against an injectable VaultFsAdapter.
 * Runs identically in Node/Vitest (using NodeVaultFsAdapter) and on Android/iOS
 * (using ExpoVaultFsAdapter in lib/vault-fs-expo.ts).
 */

import { VAULT_BALANCE } from "./balance";
import { hashChunksSha256 } from "./sha256";
import type { CurriculumModule } from "./university-s1-curriculum";
import {
  buildVaultRelativePath,
  createEmptyTrashIndex,
  createEmptyVaultIndex,
  guessVaultMime,
  partitionExpiredTrash,
  sanitizeVaultFileName,
  suggestVaultPlacement,
  VAULT_CATEGORIES,
  VAULT_INBOX_DIR_NAME,
  VAULT_INDEX_FILE_NAME,
  VAULT_INDEX_SCHEMA_VERSION,
  VAULT_INDEX_TMP_FILE_NAME,
  VAULT_TRASH_DIR_NAME,
  VAULT_TRASH_INDEX_REL_PATH,
  VAULT_TRASH_INDEX_TMP_REL_PATH,
  validateTrashIndex,
  validateVaultIndexV1,
  type VaultCategory,
  type VaultFileEntry,
  type VaultIndexV1,
  type VaultTrashedEntry,
  type VaultTrashIndex,
} from "./vault-model";

export type VaultDirItem = {
  name: string;
  isDirectory: boolean;
};

export type VaultFsAdapter = {
  ensureDir(relPath: string): Promise<void>;
  exists(relPath: string): Promise<boolean>;
  stat(relPath: string): Promise<{ exists: boolean; isDirectory: boolean; size: number }>;
  listDir(relPath: string): Promise<VaultDirItem[]>;
  readText(relPath: string): Promise<string | null>;
  writeTextAtomic(relPath: string, tmpRelPath: string, content: string): Promise<void>;
  copyFromExternalUri(sourceUri: string, destRelPath: string): Promise<void>;
  writeChunksRel(relPath: string, chunks: AsyncIterable<Uint8Array>): Promise<number>;
  moveRel(fromRelPath: string, toRelPath: string): Promise<void>;
  deleteRel(relPath: string): Promise<void>;
  readChunks(relPath: string, chunkSize?: number): AsyncIterable<Uint8Array>;
  resolveAbsoluteUri(relPath: string): string;
};

export type ImportSourceFile = {
  sourceUri: string;
  name: string;
  mime?: string;
  sourceRelativePath?: string;
};

export type StagedImportItem = {
  stagingId: string;
  inboxRelPath: string;
  name: string;
  mime: string;
  bytes: number;
  sha256: string;
  moduleId: string;
  category: VaultCategory;
  tags: string[];
};

export type SkippedDuplicateItem = {
  name: string;
  sha256: string;
  reason: "already_in_vault" | "duplicate_in_batch";
  existingPath?: string;
};

export type StageBatchResult = {
  staged: StagedImportItem[];
  skippedDuplicates: SkippedDuplicateItem[];
  failed: Array<{ name: string; error: string }>;
};

export type CommitStagedResult = {
  added: VaultFileEntry[];
  skippedDuplicates: SkippedDuplicateItem[];
  index: VaultIndexV1;
};

export type RebuildIndexResult = {
  index: VaultIndexV1;
  indexedCount: number;
  preservedCount: number;
  droppedCount: number;
};

function generateVaultId(prefix: string, nowMs: number): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${nowMs.toString(36)}_${rand}`;
}

function splitFileNameExt(fileName: string): { stem: string; ext: string } {
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0) {
    return { stem: fileName, ext: "" };
  }
  return { stem: fileName.slice(0, dot), ext: fileName.slice(dot) };
}

async function resolveUniqueRelPath(
  fs: VaultFsAdapter,
  moduleId: string,
  category: VaultCategory,
  desiredName: string,
  reservedPaths: Set<string>,
): Promise<{ path: string; name: string }> {
  const cleanName = sanitizeVaultFileName(desiredName);
  const { stem, ext } = splitFileNameExt(cleanName);

  for (let attempt = 1; attempt <= 999; attempt += 1) {
    const candidateName = attempt === 1 ? cleanName : `${stem} (${attempt})${ext}`;
    const candidatePath = buildVaultRelativePath(moduleId, category, candidateName);
    if (reservedPaths.has(candidatePath)) {
      continue;
    }
    const existsOnDisk = await fs.exists(candidatePath);
    if (!existsOnDisk) {
      return { path: candidatePath, name: candidateName };
    }
  }

  const fallbackName = `${stem}_${Date.now()}${ext}`;
  return {
    path: buildVaultRelativePath(moduleId, category, fallbackName),
    name: fallbackName,
  };
}

export async function ensureVaultStructure(
  fs: VaultFsAdapter,
  modules: readonly CurriculumModule[],
): Promise<void> {
  await fs.ensureDir("");
  await fs.ensureDir(VAULT_INBOX_DIR_NAME);
  await fs.ensureDir(VAULT_TRASH_DIR_NAME);
  for (const mod of modules) {
    for (const category of VAULT_CATEGORIES) {
      await fs.ensureDir(`${mod.id}/${category}`);
    }
  }
}

export async function loadVaultIndex(fs: VaultFsAdapter): Promise<VaultIndexV1> {
  const raw = await fs.readText(VAULT_INDEX_FILE_NAME);
  if (!raw) {
    return createEmptyVaultIndex();
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    const validated = validateVaultIndexV1(parsed);
    return validated.ok ? validated.index : createEmptyVaultIndex();
  } catch {
    return createEmptyVaultIndex();
  }
}

export async function saveVaultIndexAtomic(
  fs: VaultFsAdapter,
  index: VaultIndexV1,
): Promise<void> {
  const validated = validateVaultIndexV1(index);
  if (!validated.ok) {
    throw new Error(`Refusing to write invalid vault index: ${validated.error}`);
  }
  await fs.writeTextAtomic(
    VAULT_INDEX_FILE_NAME,
    VAULT_INDEX_TMP_FILE_NAME,
    JSON.stringify(validated.index, null, 2),
  );
}

export async function loadTrashIndex(fs: VaultFsAdapter): Promise<VaultTrashIndex> {
  const raw = await fs.readText(VAULT_TRASH_INDEX_REL_PATH);
  if (!raw) {
    return createEmptyTrashIndex();
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    const validated = validateTrashIndex(parsed);
    return validated.ok ? validated.trash : createEmptyTrashIndex();
  } catch {
    return createEmptyTrashIndex();
  }
}

export async function saveTrashIndexAtomic(
  fs: VaultFsAdapter,
  trash: VaultTrashIndex,
): Promise<void> {
  await fs.ensureDir(VAULT_TRASH_DIR_NAME);
  await fs.writeTextAtomic(
    VAULT_TRASH_INDEX_REL_PATH,
    VAULT_TRASH_INDEX_TMP_REL_PATH,
    JSON.stringify(trash, null, 2),
  );
}

export async function stageBatchImport(
  fs: VaultFsAdapter,
  sources: readonly ImportSourceFile[],
  modules: readonly CurriculumModule[],
  nowMs: number,
  onProgress?: (current: number, total: number, fileName: string) => void,
): Promise<StageBatchResult> {
  await ensureVaultStructure(fs, modules);
  const index = await loadVaultIndex(fs);
  const existingHashes = new Map<string, string>();
  for (const file of index.files) {
    existingHashes.set(file.sha256, file.path);
  }
  const batchHashes = new Set<string>();
  const staged: StagedImportItem[] = [];
  const skippedDuplicates: SkippedDuplicateItem[] = [];
  const failed: Array<{ name: string; error: string }> = [];

  for (let i = 0; i < sources.length; i += 1) {
    const src = sources[i];
    const safeName = sanitizeVaultFileName(src.name);
    onProgress?.(i + 1, sources.length, safeName);

    const stagingId = generateVaultId("stg", nowMs + i);
    const inboxRelPath = `${VAULT_INBOX_DIR_NAME}/${stagingId}_${safeName}`;

    try {
      await fs.copyFromExternalUri(src.sourceUri, inboxRelPath);
      const { sha256, bytes } = await hashChunksSha256(
        fs.readChunks(inboxRelPath, VAULT_BALANCE.hashChunkBytes),
      );

      if (existingHashes.has(sha256)) {
        await fs.deleteRel(inboxRelPath);
        skippedDuplicates.push({
          name: safeName,
          sha256,
          reason: "already_in_vault",
          existingPath: existingHashes.get(sha256),
        });
        continue;
      }

      if (batchHashes.has(sha256)) {
        await fs.deleteRel(inboxRelPath);
        skippedDuplicates.push({
          name: safeName,
          sha256,
          reason: "duplicate_in_batch",
        });
        continue;
      }

      batchHashes.add(sha256);
      const mime = src.mime?.trim() || guessVaultMime(safeName);
      const placement = suggestVaultPlacement(
        safeName,
        mime,
        modules,
        src.sourceRelativePath,
      );

      staged.push({
        stagingId,
        inboxRelPath,
        name: safeName,
        mime,
        bytes,
        sha256,
        moduleId: placement.moduleId,
        category: placement.category,
        tags: [],
      });
    } catch (error) {
      await fs.deleteRel(inboxRelPath).catch(() => {});
      failed.push({
        name: safeName,
        error: error instanceof Error ? error.message : "Failed to import file.",
      });
    }
  }

  return { staged, skippedDuplicates, failed };
}

export async function commitStagedImport(
  fs: VaultFsAdapter,
  items: readonly StagedImportItem[],
  nowMs: number,
): Promise<CommitStagedResult> {
  const index = await loadVaultIndex(fs);
  const existingHashes = new Map<string, string>();
  const reservedPaths = new Set<string>();
  for (const file of index.files) {
    existingHashes.set(file.sha256, file.path);
    reservedPaths.add(file.path);
  }

  const added: VaultFileEntry[] = [];
  const skippedDuplicates: SkippedDuplicateItem[] = [];

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (existingHashes.has(item.sha256)) {
      await fs.deleteRel(item.inboxRelPath).catch(() => {});
      skippedDuplicates.push({
        name: item.name,
        sha256: item.sha256,
        reason: "already_in_vault",
        existingPath: existingHashes.get(item.sha256),
      });
      continue;
    }

    const existsInInbox = await fs.exists(item.inboxRelPath);
    if (!existsInInbox) {
      continue;
    }

    await fs.ensureDir(`${item.moduleId}/${item.category}`);
    const resolved = await resolveUniqueRelPath(
      fs,
      item.moduleId,
      item.category,
      item.name,
      reservedPaths,
    );
    await fs.moveRel(item.inboxRelPath, resolved.path);
    reservedPaths.add(resolved.path);
    existingHashes.set(item.sha256, resolved.path);

    const entry: VaultFileEntry = {
      id: generateVaultId("vf", nowMs + i),
      path: resolved.path,
      name: resolved.name,
      moduleId: item.moduleId,
      category: item.category,
      mime: item.mime || guessVaultMime(resolved.name),
      bytes: item.bytes,
      sha256: item.sha256,
      tags: item.tags.map((t) => t.trim()).filter(Boolean),
      addedAt: nowMs,
      updatedAt: nowMs,
    };
    added.push(entry);
  }

  const nextIndex: VaultIndexV1 = {
    schema: VAULT_INDEX_SCHEMA_VERSION,
    files: [...index.files, ...added],
  };
  await saveVaultIndexAtomic(fs, nextIndex);
  return { added, skippedDuplicates, index: nextIndex };
}

export async function cancelStagedImport(
  fs: VaultFsAdapter,
  staged: readonly StagedImportItem[],
): Promise<void> {
  for (const item of staged) {
    await fs.deleteRel(item.inboxRelPath).catch(() => {});
  }
}

const VALID_CATEGORY_SET = new Set<string>(VAULT_CATEGORIES);

function isReservedTopEntry(name: string): boolean {
  return (
    name === VAULT_INBOX_DIR_NAME ||
    name === VAULT_TRASH_DIR_NAME ||
    name === VAULT_INDEX_FILE_NAME ||
    name === VAULT_INDEX_TMP_FILE_NAME ||
    name === "_RestoreStaging" ||
    name.startsWith("vault-index.json")
  );
}

export async function rebuildVaultIndex(
  fs: VaultFsAdapter,
  nowMs: number,
  onProgress?: (current: number, total: number, filePath: string) => void,
): Promise<RebuildIndexResult> {
  const previous = await loadVaultIndex(fs);
  const prevByPathAndHash = new Map<string, VaultFileEntry>();
  for (const file of previous.files) {
    prevByPathAndHash.set(`${file.path}::${file.sha256}`, file);
  }

  const discovered: Array<{
    relPath: string;
    name: string;
    moduleId: string;
    category: VaultCategory;
  }> = [];

  const topItems = await fs.listDir("");
  for (const modDir of topItems) {
    if (!modDir.isDirectory || isReservedTopEntry(modDir.name)) {
      continue;
    }
    const catItems = await fs.listDir(modDir.name);
    for (const catDir of catItems) {
      if (!catDir.isDirectory || !VALID_CATEGORY_SET.has(catDir.name)) {
        continue;
      }
      const catRel = `${modDir.name}/${catDir.name}`;
      const files = await fs.listDir(catRel);
      for (const fileItem of files) {
        if (fileItem.isDirectory) {
          continue;
        }
        discovered.push({
          relPath: `${catRel}/${fileItem.name}`,
          name: fileItem.name,
          moduleId: modDir.name,
          category: catDir.name as VaultCategory,
        });
      }
    }
  }

  const rebuiltFiles: VaultFileEntry[] = [];
  let preservedCount = 0;

  for (let i = 0; i < discovered.length; i += 1) {
    const item = discovered[i];
    onProgress?.(i + 1, discovered.length, item.relPath);
    const { sha256, bytes } = await hashChunksSha256(
      fs.readChunks(item.relPath, VAULT_BALANCE.hashChunkBytes),
    );
    const prev = prevByPathAndHash.get(`${item.relPath}::${sha256}`);
    if (prev) {
      preservedCount += 1;
      rebuiltFiles.push({
        ...prev,
        bytes,
        updatedAt: prev.updatedAt,
      });
    } else {
      rebuiltFiles.push({
        id: generateVaultId("vf", nowMs + i),
        path: item.relPath,
        name: item.name,
        moduleId: item.moduleId,
        category: item.category,
        mime: guessVaultMime(item.name),
        bytes,
        sha256,
        tags: [],
        addedAt: nowMs,
        updatedAt: nowMs,
      });
    }
  }

  const nextIndex: VaultIndexV1 = {
    schema: VAULT_INDEX_SCHEMA_VERSION,
    files: rebuiltFiles,
  };
  await saveVaultIndexAtomic(fs, nextIndex);

  return {
    index: nextIndex,
    indexedCount: rebuiltFiles.length,
    preservedCount,
    droppedCount: Math.max(0, previous.files.length - preservedCount),
  };
}

export async function updateVaultFileMetadata(
  fs: VaultFsAdapter,
  fileId: string,
  patch: { tags?: string[]; moduleId?: string; category?: VaultCategory },
  nowMs: number,
): Promise<VaultIndexV1> {
  const index = await loadVaultIndex(fs);
  const idx = index.files.findIndex((f) => f.id === fileId);
  if (idx < 0) {
    throw new Error("Vault file not found.");
  }

  const current = index.files[idx];
  const nextModuleId = patch.moduleId?.trim() || current.moduleId;
  const nextCategory = patch.category ?? current.category;
  const nextTags =
    patch.tags !== undefined
      ? Array.from(new Set(patch.tags.map((t) => t.trim()).filter(Boolean)))
      : current.tags;

  let nextPath = current.path;
  let nextName = current.name;

  if (nextModuleId !== current.moduleId || nextCategory !== current.category) {
    const reserved = new Set(
      index.files.filter((f) => f.id !== fileId).map((f) => f.path),
    );
    await fs.ensureDir(`${nextModuleId}/${nextCategory}`);
    const resolved = await resolveUniqueRelPath(
      fs,
      nextModuleId,
      nextCategory,
      current.name,
      reserved,
    );
    await fs.moveRel(current.path, resolved.path);
    nextPath = resolved.path;
    nextName = resolved.name;
  }

  const updated: VaultFileEntry = {
    ...current,
    moduleId: nextModuleId,
    category: nextCategory,
    path: nextPath,
    name: nextName,
    tags: nextTags,
    updatedAt: nowMs,
  };

  const nextFiles = [...index.files];
  nextFiles[idx] = updated;
  const nextIndex: VaultIndexV1 = {
    schema: VAULT_INDEX_SCHEMA_VERSION,
    files: nextFiles,
  };
  await saveVaultIndexAtomic(fs, nextIndex);
  return nextIndex;
}

export async function moveVaultFileToTrash(
  fs: VaultFsAdapter,
  fileId: string,
  nowMs: number,
): Promise<{ index: VaultIndexV1; trash: VaultTrashIndex; trashed: VaultTrashedEntry }> {
  const [index, trash] = await Promise.all([loadVaultIndex(fs), loadTrashIndex(fs)]);
  const target = index.files.find((f) => f.id === fileId);
  if (!target) {
    throw new Error("Vault file not found.");
  }

  await fs.ensureDir(VAULT_TRASH_DIR_NAME);
  const trashPath = `${VAULT_TRASH_DIR_NAME}/${target.id}_${sanitizeVaultFileName(target.name)}`;
  if (await fs.exists(target.path)) {
    await fs.moveRel(target.path, trashPath);
  }

  const trashed: VaultTrashedEntry = {
    ...target,
    trashedAt: nowMs,
    originalPath: target.path,
    trashPath,
    updatedAt: nowMs,
  };

  const nextIndex: VaultIndexV1 = {
    schema: VAULT_INDEX_SCHEMA_VERSION,
    files: index.files.filter((f) => f.id !== fileId),
  };
  const nextTrash: VaultTrashIndex = {
    schema: VAULT_INDEX_SCHEMA_VERSION,
    items: [...trash.items, trashed],
  };

  await saveVaultIndexAtomic(fs, nextIndex);
  await saveTrashIndexAtomic(fs, nextTrash);
  return { index: nextIndex, trash: nextTrash, trashed };
}

export async function restoreVaultFileFromTrash(
  fs: VaultFsAdapter,
  fileId: string,
  nowMs: number,
): Promise<{ index: VaultIndexV1; trash: VaultTrashIndex; restored: VaultFileEntry }> {
  const [index, trash] = await Promise.all([loadVaultIndex(fs), loadTrashIndex(fs)]);
  const target = trash.items.find((item) => item.id === fileId);
  if (!target) {
    throw new Error("Trashed file not found.");
  }

  const reserved = new Set(index.files.map((f) => f.path));
  await fs.ensureDir(`${target.moduleId}/${target.category}`);
  const resolved = await resolveUniqueRelPath(
    fs,
    target.moduleId,
    target.category,
    target.name,
    reserved,
  );

  if (await fs.exists(target.trashPath)) {
    await fs.moveRel(target.trashPath, resolved.path);
  }

  const restored: VaultFileEntry = {
    id: target.id,
    path: resolved.path,
    name: resolved.name,
    moduleId: target.moduleId,
    category: target.category,
    mime: target.mime,
    bytes: target.bytes,
    sha256: target.sha256,
    tags: target.tags,
    addedAt: target.addedAt,
    updatedAt: nowMs,
  };

  const nextIndex: VaultIndexV1 = {
    schema: VAULT_INDEX_SCHEMA_VERSION,
    files: [...index.files, restored],
  };
  const nextTrash: VaultTrashIndex = {
    schema: VAULT_INDEX_SCHEMA_VERSION,
    items: trash.items.filter((item) => item.id !== fileId),
  };

  await saveVaultIndexAtomic(fs, nextIndex);
  await saveTrashIndexAtomic(fs, nextTrash);
  return { index: nextIndex, trash: nextTrash, restored };
}

export async function purgeExpiredTrash(
  fs: VaultFsAdapter,
  nowMs: number,
): Promise<{ trash: VaultTrashIndex; purgedCount: number }> {
  const trash = await loadTrashIndex(fs);
  if (trash.items.length === 0) {
    return { trash, purgedCount: 0 };
  }
  const { kept, expired } = partitionExpiredTrash(trash.items, nowMs);
  if (expired.length === 0) {
    return { trash, purgedCount: 0 };
  }

  for (const item of expired) {
    await fs.deleteRel(item.trashPath).catch(() => {});
  }

  const nextTrash: VaultTrashIndex = {
    schema: VAULT_INDEX_SCHEMA_VERSION,
    items: kept,
  };
  await saveTrashIndexAtomic(fs, nextTrash);
  return { trash: nextTrash, purgedCount: expired.length };
}

export async function emptyVaultTrash(fs: VaultFsAdapter): Promise<VaultTrashIndex> {
  const trash = await loadTrashIndex(fs);
  for (const item of trash.items) {
    await fs.deleteRel(item.trashPath).catch(() => {});
  }
  const nextTrash = createEmptyTrashIndex();
  await saveTrashIndexAtomic(fs, nextTrash);
  return nextTrash;
}
