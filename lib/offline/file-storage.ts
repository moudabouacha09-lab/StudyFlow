import * as FileSystem from "expo-file-system/legacy";

export const STUDYFLOW_DIR_NAME = "StudyFlow";

/**
 * Root folder for user files on device (offline-accessible).
 */
export async function ensureStudyFlowDirectory(): Promise<string> {
  const base = FileSystem.documentDirectory;
  if (!base) {
    throw new Error("Document directory is not available on this platform.");
  }
  const root = `${base}${STUDYFLOW_DIR_NAME}/`;
  const info = await FileSystem.getInfoAsync(root);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(root, { intermediates: true });
  }
  return root;
}

/**
 * Copy a picked file into StudyFlow storage and return a file:// URI.
 */
export async function copyPickedFileToStudyFlow(
  sourceUri: string,
  suggestedName: string,
): Promise<{ localUri: string; size: number | null }> {
  const root = await ensureStudyFlowDirectory();
  const safeName = suggestedName.replace(/[^a-zA-Z0-9._-]+/g, "_");
  const dest = `${root}${Date.now()}_${safeName}`;
  await FileSystem.copyAsync({ from: sourceUri, to: dest });
  const info = await FileSystem.getInfoAsync(dest);
  return {
    localUri: dest,
    size: info.exists && "size" in info ? info.size ?? null : null,
  };
}

function guessMimeType(fileName: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    pdf: "application/pdf",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif",
    heic: "image/heic",
    mp3: "audio/mpeg",
    m4a: "audio/mp4",
    wav: "audio/wav",
    ogg: "audio/ogg",
    aac: "audio/aac",
    mp4: "video/mp4",
    mov: "video/quicktime",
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

async function listFilesRecursive(dirUri: string, prefix = ""): Promise<Array<{ uri: string; name: string }>> {
  const normalized = dirUri.endsWith("/") ? dirUri : `${dirUri}/`;
  const info = await FileSystem.getInfoAsync(normalized);
  if (!info.exists) return [];
  const entries = await FileSystem.readDirectoryAsync(normalized);
  const results: Array<{ uri: string; name: string }> = [];
  for (const entry of entries) {
    const fullUri = `${normalized}${entry}`;
    const entryInfo = await FileSystem.getInfoAsync(fullUri);
    if (entryInfo.exists && entryInfo.isDirectory) {
      const nested = await listFilesRecursive(fullUri, prefix ? `${prefix}_${entry}` : entry);
      results.push(...nested);
    } else if (entryInfo.exists) {
      results.push({ uri: fullUri, name: prefix ? `${prefix}_${entry}` : entry });
    }
  }
  return results;
}

export async function exportAllStudyFiles(
  onProgress?: (current: number, total: number, fileName: string) => void,
): Promise<{ total: number; exported: number; failed: number; cancelled?: boolean }> {
  const root = await ensureStudyFlowDirectory();
  const files = await listFilesRecursive(root);

  if (files.length === 0) {
    return { total: 0, exported: 0, failed: 0 };
  }

  const permissions = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!permissions.granted || !permissions.directoryUri) {
    return { total: files.length, exported: 0, failed: 0, cancelled: true };
  }

  const targetDirUri = permissions.directoryUri;
  let exported = 0;
  let failed = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(i + 1, files.length, file.name);
    try {
      const base64 = await FileSystem.readAsStringAsync(file.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const mime = guessMimeType(file.name);
      const destUri = await FileSystem.StorageAccessFramework.createFileAsync(
        targetDirUri,
        file.name,
        mime,
      );
      await FileSystem.writeAsStringAsync(destUri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      exported += 1;
    } catch {
      failed += 1;
    }
  }

  return { total: files.length, exported, failed };
}
