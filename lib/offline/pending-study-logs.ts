import { loadJsonStorage, saveJsonStorage } from "@/lib/offline/async-storage";

const STORAGE_KEY = "studyflow_pending_study_logs_v1";

export type PendingStudyLog = {
  localId: string;
  entry: string;
  subjectId: number;
  lessonId: number | null;
  createdAt: string;
  subjectName: string;
};

export async function getPendingStudyLogs(): Promise<PendingStudyLog[]> {
  return loadJsonStorage<PendingStudyLog[]>(STORAGE_KEY, {
    fallback: [],
    sanitize: (value) => (Array.isArray(value) ? (value as PendingStudyLog[]) : []),
  });
}

export async function addPendingStudyLog(entry: PendingStudyLog): Promise<void> {
  const current = await getPendingStudyLogs();
  current.unshift(entry);
  await saveJsonStorage(STORAGE_KEY, current);
}

export async function removePendingStudyLog(localId: string): Promise<void> {
  const current = await getPendingStudyLogs();
  await saveJsonStorage(
    STORAGE_KEY,
    current.filter((item) => item.localId !== localId),
  );
}
