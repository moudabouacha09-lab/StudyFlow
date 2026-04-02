import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "studyflow_sync_queue_v1";

export type QueuedReanalyze = {
  kind: "reanalyzeCurriculum";
  id: string;
  payload: {
    id: number;
    name?: string;
    curriculum: string;
    coefficient?: number;
    notes?: string | null;
    /** ISO date string or null (JSON-safe). */
    examDate?: string | null;
    curriculumSource?: "template" | "custom" | "edited-template";
  };
};

export type QueuedResourceCreate = {
  kind: "resourceCreate";
  id: string;
  payload: {
    subjectId: number;
    title: string;
    fileName?: string;
    fileUrl: string;
    fileType: "pdf" | "image" | "document" | "link" | "other";
    mimeType?: string | null;
    fileSize?: number | null;
    notes?: string | null;
  };
};

export type QueuedSettingsAi = {
  kind: "settingsAi";
  id: string;
  payload: {
    provider: "zai" | "openai" | "anthropic" | "custom";
    apiKey: string | null;
    modelName: string | null;
    customEndpoint: string | null;
  };
};

export type QueuedSubjectUpdate = {
  kind: "subjectUpdate";
  id: string;
  payload: {
    id: number;
    name?: string;
    educationSystem?: string | null;
    gradeLevel?: string | null;
    curriculumSource?: "template" | "custom" | "edited-template";
    coefficient?: number;
    templateId?: number | null;
    notes?: string | null;
    examDate?: string | null;
  };
};

export type QueuedSyncItem =
  | QueuedReanalyze
  | QueuedResourceCreate
  | QueuedSettingsAi
  | QueuedSubjectUpdate;

async function readQueue(): Promise<QueuedSyncItem[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as QueuedSyncItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeQueue(items: QueuedSyncItem[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export async function enqueueSyncItem(item: QueuedSyncItem): Promise<void> {
  const q = await readQueue();
  q.push(item);
  await writeQueue(q);
}

export async function dequeueSyncItem(id: string): Promise<void> {
  const q = await readQueue();
  await writeQueue(q.filter((item) => item.id !== id));
}

export async function getSyncQueue(): Promise<QueuedSyncItem[]> {
  return readQueue();
}
