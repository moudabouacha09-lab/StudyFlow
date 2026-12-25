/**
 * Expo FileSystem v19 + legacy SAF adapter for StudyFlowVault, streaming ZIP
 * backup/restore, SAF folder import, and external PDF viewer handoff.
 *
 * Android note: `File(uri).open()` (`FileHandle`) supports local `file://` URIs
 * only. Inbound `content://` URIs from DocumentPicker or SAF are always copied
 * to local `file://` first via `FileSystemLegacy.copyAsync`.
 */

import { Directory, File, Paths } from "expo-file-system";
import * as FileSystemLegacy from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import { Linking, Platform } from "react-native";

import { VAULT_BALANCE } from "./balance";
import {
  VAULT_INDEX_BAK_FILE_NAME,
  VAULT_INDEX_FILE_NAME,
  VAULT_ROOT_DIR_NAME,
  guessVaultMime,
} from "./vault-model";
import type { VaultDirItem, VaultFsAdapter } from "./vault-service";
import type { ZipRandomAccessSource, ZipSeekableSink } from "./zip-stream";

function getVaultRootUri(): string {
  const base = FileSystemLegacy.documentDirectory;
  if (!base) {
    throw new Error("Local document directory is unavailable on this platform.");
  }
  return `${base}${VAULT_ROOT_DIR_NAME}/`;
}

function normalizeRel(relPath: string): string {
  return relPath
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
}

function joinVaultUri(relPath: string): string {
  const root = getVaultRootUri();
  const clean = normalizeRel(relPath);
  if (!clean) {
    return root;
  }
  return `${root}${clean}`;
}

function getParentDirUri(fileUri: string): string {
  const idx = fileUri.lastIndexOf("/");
  if (idx <= 0) {
    return getVaultRootUri();
  }
  return fileUri.slice(0, idx + 1);
}

export function createExpoVaultFsAdapter(): VaultFsAdapter {
  const ensureDir = async (relPath: string): Promise<void> => {
    const uri = joinVaultUri(relPath);
    const info = await FileSystemLegacy.getInfoAsync(uri);
    if (!info.exists) {
      await FileSystemLegacy.makeDirectoryAsync(uri, { intermediates: true });
    }
  };

  const exists = async (relPath: string): Promise<boolean> => {
    const info = await FileSystemLegacy.getInfoAsync(joinVaultUri(relPath));
    return info.exists;
  };

  const stat = async (
    relPath: string,
  ): Promise<{ exists: boolean; isDirectory: boolean; size: number }> => {
    const info = await FileSystemLegacy.getInfoAsync(joinVaultUri(relPath));
    if (!info.exists) {
      return { exists: false, isDirectory: false, size: 0 };
    }
    return {
      exists: true,
      isDirectory: Boolean(info.isDirectory),
      size: "size" in info && typeof info.size === "number" ? info.size : 0,
    };
  };

  const listDir = async (relPath: string): Promise<VaultDirItem[]> => {
    const uri = joinVaultUri(relPath);
    const normalized = uri.endsWith("/") ? uri : `${uri}/`;
    const info = await FileSystemLegacy.getInfoAsync(normalized);
    if (!info.exists || !info.isDirectory) {
      return [];
    }
    const names = await FileSystemLegacy.readDirectoryAsync(normalized);
    const out: VaultDirItem[] = [];
    for (const name of names) {
      const childInfo = await FileSystemLegacy.getInfoAsync(`${normalized}${name}`);
      if (childInfo.exists) {
        out.push({ name, isDirectory: Boolean(childInfo.isDirectory) });
      }
    }
    return out;
  };

  const readText = async (relPath: string): Promise<string | null> => {
    const uri = joinVaultUri(relPath);
    const info = await FileSystemLegacy.getInfoAsync(uri);
    if (info.exists && !info.isDirectory) {
      try {
        return await FileSystemLegacy.readAsStringAsync(uri, {
          encoding: FileSystemLegacy.EncodingType.UTF8,
        });
      } catch {
        // Fall through to .bak recovery if primary vault index failed.
      }
    }
    if (normalizeRel(relPath) === VAULT_INDEX_FILE_NAME) {
      const bakUri = joinVaultUri(VAULT_INDEX_BAK_FILE_NAME);
      const bakInfo = await FileSystemLegacy.getInfoAsync(bakUri);
      if (bakInfo.exists && !bakInfo.isDirectory) {
        try {
          return await FileSystemLegacy.readAsStringAsync(bakUri, {
            encoding: FileSystemLegacy.EncodingType.UTF8,
          });
        } catch {
          return null;
        }
      }
    }
    return null;
  };

  const writeTextAtomic = async (
    relPath: string,
    tmpRelPath: string,
    content: string,
  ): Promise<void> => {
    const targetUri = joinVaultUri(relPath);
    const tmpUri = joinVaultUri(tmpRelPath);
    const parentUri = getParentDirUri(targetUri);
    const parentInfo = await FileSystemLegacy.getInfoAsync(parentUri);
    if (!parentInfo.exists) {
      await FileSystemLegacy.makeDirectoryAsync(parentUri, { intermediates: true });
    }

    await FileSystemLegacy.writeAsStringAsync(tmpUri, content, {
      encoding: FileSystemLegacy.EncodingType.UTF8,
    });

    const tmpInfo = await FileSystemLegacy.getInfoAsync(tmpUri);
    if (!tmpInfo.exists || ("size" in tmpInfo && (tmpInfo.size ?? 0) === 0)) {
      throw new Error(`Atomic write verification failed for "${relPath}".`);
    }

    const bakUri = `${targetUri}.bak`;
    const targetInfo = await FileSystemLegacy.getInfoAsync(targetUri);
    const hadTarget = targetInfo.exists && !targetInfo.isDirectory;
    if (hadTarget) {
      await FileSystemLegacy.deleteAsync(bakUri, { idempotent: true });
      await FileSystemLegacy.moveAsync({ from: targetUri, to: bakUri });
    }

    try {
      await FileSystemLegacy.moveAsync({ from: tmpUri, to: targetUri });
      if (hadTarget) {
        await FileSystemLegacy.deleteAsync(bakUri, { idempotent: true });
      }
    } catch (error) {
      if (hadTarget) {
        const restored = await FileSystemLegacy.getInfoAsync(bakUri);
        if (restored.exists) {
          await FileSystemLegacy.moveAsync({ from: bakUri, to: targetUri }).catch(() => {});
        }
      }
      throw error;
    }
  };

  const copyFromExternalUri = async (
    sourceUri: string,
    destRelPath: string,
  ): Promise<void> => {
    const destUri = joinVaultUri(destRelPath);
    const parentUri = getParentDirUri(destUri);
    const parentInfo = await FileSystemLegacy.getInfoAsync(parentUri);
    if (!parentInfo.exists) {
      await FileSystemLegacy.makeDirectoryAsync(parentUri, { intermediates: true });
    }
    await FileSystemLegacy.deleteAsync(destUri, { idempotent: true });
    await FileSystemLegacy.copyAsync({ from: sourceUri, to: destUri });
  };

  const writeChunksRel = async (
    relPath: string,
    chunks: AsyncIterable<Uint8Array>,
  ): Promise<number> => {
    const destUri = joinVaultUri(relPath);
    const parentUri = getParentDirUri(destUri);
    const parentInfo = await FileSystemLegacy.getInfoAsync(parentUri);
    if (!parentInfo.exists) {
      await FileSystemLegacy.makeDirectoryAsync(parentUri, { intermediates: true });
    }
    const file = new File(destUri);
    if (file.exists) {
      file.delete();
    }
    file.create({ intermediates: true, overwrite: true });
    const handle = file.open();
    let written = 0;
    try {
      for await (const chunk of chunks) {
        if (chunk.length > 0) {
          handle.writeBytes(chunk);
          written += chunk.length;
        }
      }
    } finally {
      handle.close();
    }
    return written;
  };

  const moveRel = async (fromRelPath: string, toRelPath: string): Promise<void> => {
    const fromUri = joinVaultUri(fromRelPath);
    const toUri = joinVaultUri(toRelPath);
    const parentUri = getParentDirUri(toUri);
    const parentInfo = await FileSystemLegacy.getInfoAsync(parentUri);
    if (!parentInfo.exists) {
      await FileSystemLegacy.makeDirectoryAsync(parentUri, { intermediates: true });
    }
    await FileSystemLegacy.deleteAsync(toUri, { idempotent: true });
    await FileSystemLegacy.moveAsync({ from: fromUri, to: toUri });
  };

  const deleteRel = async (relPath: string): Promise<void> => {
    await FileSystemLegacy.deleteAsync(joinVaultUri(relPath), { idempotent: true });
  };

  async function* readChunks(
    relPath: string,
    chunkSize: number = VAULT_BALANCE.hashChunkBytes,
  ): AsyncIterable<Uint8Array> {
    const file = new File(joinVaultUri(relPath));
    if (!file.exists) {
      return;
    }
    const handle = file.open();
    try {
      const total = handle.size ?? file.size ?? 0;
      let offset = 0;
      handle.offset = 0;
      while (offset < total) {
        const take = Math.min(chunkSize, total - offset);
        const bytes = handle.readBytes(take);
        if (bytes.length === 0) {
          break;
        }
        yield bytes;
        offset += bytes.length;
      }
    } finally {
      handle.close();
    }
  }

  return {
    ensureDir,
    exists,
    stat,
    listDir,
    readText,
    writeTextAtomic,
    copyFromExternalUri,
    writeChunksRel,
    moveRel,
    deleteRel,
    readChunks,
    resolveAbsoluteUri: (relPath: string) => joinVaultUri(relPath),
  };
}

export function createTempCacheFileUri(fileName: string): string {
  const dir = new Directory(Paths.cache, "the_system_tmp");
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return new File(dir, fileName).uri;
}

export function createExpoZipFileSink(localZipUri: string): {
  sink: ZipSeekableSink;
  close: () => void;
} {
  const file = new File(localZipUri);
  if (file.exists) {
    file.delete();
  }
  file.create({ intermediates: true, overwrite: true });
  const handle = file.open();
  let cursor = 0;

  return {
    sink: {
      async writeChunk(chunk: Uint8Array) {
        if (chunk.length === 0) {
          return;
        }
        handle.offset = cursor;
        handle.writeBytes(chunk);
        cursor += chunk.length;
      },
      async writeAt(offset: number, data: Uint8Array) {
        if (data.length === 0) {
          return;
        }
        handle.offset = offset;
        handle.writeBytes(data);
        handle.offset = cursor;
      },
      position() {
        return cursor;
      },
    },
    close() {
      handle.close();
    },
  };
}

export function createExpoZipFileSource(localZipUri: string): {
  source: ZipRandomAccessSource;
  close: () => void;
} {
  const file = new File(localZipUri);
  if (!file.exists) {
    throw new Error("Selected backup ZIP file does not exist locally.");
  }
  const handle = file.open();
  const totalSize = handle.size ?? file.size ?? 0;

  return {
    source: {
      size() {
        return totalSize;
      },
      async readRange(offset: number, length: number): Promise<Uint8Array> {
        handle.offset = offset;
        return handle.readBytes(length);
      },
    },
    close() {
      handle.close();
    },
  };
}

export async function copyExternalUriToTempFile(
  sourceUri: string,
  tempFileName: string,
): Promise<string> {
  const destUri = createTempCacheFileUri(tempFileName);
  await FileSystemLegacy.deleteAsync(destUri, { idempotent: true });
  await FileSystemLegacy.copyAsync({ from: sourceUri, to: destUri });
  return destUri;
}

export async function deleteTempFile(uri: string | null): Promise<void> {
  if (!uri) {
    return;
  }
  await FileSystemLegacy.deleteAsync(uri, { idempotent: true }).catch(() => {});
}

export async function exportLocalFileToSafDirectory(
  localFileUri: string,
  fileNameWithoutExt: string,
  mimeType: string,
): Promise<{ status: "exported" | "cancelled"; uri?: string }> {
  if (Platform.OS !== "android") {
    return { status: "cancelled" };
  }
  const permissions =
    await FileSystemLegacy.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!permissions.granted || !permissions.directoryUri) {
    return { status: "cancelled" };
  }

  const destUri = await FileSystemLegacy.StorageAccessFramework.createFileAsync(
    permissions.directoryUri,
    fileNameWithoutExt,
    mimeType,
  );
  const srcFile = new File(localFileUri);
  const destFile = new File(destUri);
  const srcHandle = srcFile.open();
  try {
    const size = srcHandle.size ?? srcFile.size ?? 0;
    const allBytes = await srcFile.bytes();
    destFile.write(allBytes);
    if (size === 0 && allBytes.length === 0) {
      destFile.write(new Uint8Array(0));
    }
  } finally {
    srcHandle.close();
  }

  return { status: "exported", uri: destUri };
}

export async function listSafFolderFilesRecursive(
  dirUri: string,
  relPrefix = "",
): Promise<Array<{ sourceUri: string; name: string; mime: string; sourceRelativePath: string }>> {
  if (Platform.OS !== "android") {
    return [];
  }
  const entries =
    await FileSystemLegacy.StorageAccessFramework.readDirectoryAsync(dirUri);
  const out: Array<{
    sourceUri: string;
    name: string;
    mime: string;
    sourceRelativePath: string;
  }> = [];

  for (const entryUri of entries) {
    const info = await FileSystemLegacy.getInfoAsync(entryUri);
    const decoded = decodeURIComponent(entryUri);
    const rawName = decoded.split("/").pop()?.split(":").pop() ?? "file";
    const relPath = relPrefix ? `${relPrefix}/${rawName}` : rawName;

    if (info.exists && info.isDirectory) {
      const nested = await listSafFolderFilesRecursive(entryUri, relPath);
      out.push(...nested);
    } else if (info.exists) {
      out.push({
        sourceUri: entryUri,
        name: rawName,
        mime: guessVaultMime(rawName),
        sourceRelativePath: relPath,
      });
    }
  }
  return out;
}

export async function openVaultPdfExternally(localFileUri: string): Promise<void> {
  if (Platform.OS === "android") {
    const contentUri = localFileUri.startsWith("content://")
      ? localFileUri
      : await FileSystemLegacy.getContentUriAsync(localFileUri);
    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
      data: contentUri,
      flags: 1,
      type: "application/pdf",
    });
    return;
  }
  await Linking.openURL(localFileUri);
}
