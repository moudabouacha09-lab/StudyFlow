export const GENERAL_RESOURCE_FOLDER = "General";
export const ALL_FILES_FOLDER = "__all_files__";
export const LARGE_VIDEO_THRESHOLD_BYTES = 150 * 1024 * 1024;

export const RESOURCE_TYPE_OPTIONS = [
  "pdf",
  "image",
  "document",
  "audio",
  "video",
  "link",
  "other",
] as const;

export type ResourceType = (typeof RESOURCE_TYPE_OPTIONS)[number];

export const IMAGE_FILE_PATTERN = /\.(png|jpe?g|gif|webp|bmp)$/i;
export const AUDIO_FILE_PATTERN = /\.(mp3|wav|aac|m4a)$/i;
export const VIDEO_FILE_PATTERN = /\.(mp4|mov|m4v|webm|mkv|avi)$/i;
export const PDF_FILE_PATTERN = /\.pdf$/i;

type ResourceImageLike = {
  fileType: ResourceType;
  fileUrl: string;
  images?: string[] | null;
};

export function getNormalizedChapterName(chapterName?: string | null) {
  const trimmed = typeof chapterName === "string" ? chapterName.trim() : "";
  return trimmed || GENERAL_RESOURCE_FOLDER;
}

export function buildChapterFolderChoices(
  chapters: Array<{ id?: string | null; name: string }>,
  options?: { includeGeneral?: boolean; includeAllFiles?: boolean },
) {
  const seen = new Set<string>();
  const folders: Array<{ id: string | null; name: string }> = [];

  if (options?.includeAllFiles) {
    folders.push({ id: ALL_FILES_FOLDER, name: "All files" });
  }

  if (options?.includeGeneral) {
    folders.push({ id: null, name: GENERAL_RESOURCE_FOLDER });
    seen.add(GENERAL_RESOURCE_FOLDER.toLowerCase());
  }

  chapters.forEach((chapter) => {
    const name = chapter.name.trim();
    if (!name) {
      return;
    }

    const key = name.toLowerCase();
    if (seen.has(key)) {
      return;
    }

    seen.add(key);
    folders.push({ id: chapter.id ?? null, name });
  });

  return folders;
}

export function getResourceImageUris(resource: ResourceImageLike) {
  if (resource.fileType !== "image") {
    return [];
  }

  const images = Array.isArray(resource.images)
    ? resource.images.map((value) => value.trim()).filter(Boolean)
    : [];

  if (images.length > 0) {
    return images;
  }

  if (resource.fileUrl.trim()) {
    return [resource.fileUrl.trim()];
  }

  return [];
}

export function inferResourceType(
  fileNameOrUrl: string,
  mimeType?: string | null,
  fallback: ResourceType = "document",
): ResourceType {
  const source = fileNameOrUrl.trim().toLowerCase();
  const normalizedMimeType = (mimeType ?? "").trim().toLowerCase();

  if (normalizedMimeType.startsWith("image/") || IMAGE_FILE_PATTERN.test(source)) {
    return "image";
  }

  if (normalizedMimeType.startsWith("audio/") || AUDIO_FILE_PATTERN.test(source)) {
    return "audio";
  }

  if (normalizedMimeType.startsWith("video/") || VIDEO_FILE_PATTERN.test(source)) {
    return "video";
  }

  if (normalizedMimeType === "application/pdf" || PDF_FILE_PATTERN.test(source)) {
    return "pdf";
  }

  if (/^https?:\/\//i.test(source)) {
    return "link";
  }

  if (normalizedMimeType.includes("document") || normalizedMimeType.startsWith("text/")) {
    return "document";
  }

  return fallback;
}

export function normalizeResourceFileUri(fileUrl: string) {
  if (/^(file|content):\/\//i.test(fileUrl)) {
    return fileUrl;
  }

  if (fileUrl.startsWith("/")) {
    return `file://${fileUrl}`;
  }

  return fileUrl;
}

export function formatFileSize(bytes?: number | null) {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) {
    return null;
  }

  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(bytes >= 1024 * 100 ? 0 : 1)} KB`;
  }

  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(bytes >= 1024 * 1024 * 100 ? 0 : 1)} MB`;
  }

  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export function formatMediaTime(seconds?: number | null) {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }

  const totalSeconds = Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const remainingSeconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
  }

  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

export function isAudioResource(resource: { fileType: ResourceType; fileUrl: string; mimeType?: string | null }) {
  return resource.fileType === "audio" || inferResourceType(resource.fileUrl, resource.mimeType, resource.fileType) === "audio";
}

export function isVideoResource(resource: { fileType: ResourceType; fileUrl: string; mimeType?: string | null }) {
  return resource.fileType === "video" || inferResourceType(resource.fileUrl, resource.mimeType, resource.fileType) === "video";
}

export function isImageResource(resource: ResourceImageLike & { mimeType?: string | null }) {
  return resource.fileType === "image" || inferResourceType(resource.fileUrl, resource.mimeType, resource.fileType) === "image";
}

export function isPdfResource(resource: { fileType: ResourceType; fileUrl: string; mimeType?: string | null }) {
  return resource.fileType === "pdf" || inferResourceType(resource.fileUrl, resource.mimeType, resource.fileType) === "pdf";
}
