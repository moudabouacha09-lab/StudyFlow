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
