import AsyncStorage from "@react-native-async-storage/async-storage";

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
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as PendingStudyLog[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function addPendingStudyLog(entry: PendingStudyLog): Promise<void> {
  const current = await getPendingStudyLogs();
  current.unshift(entry);
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(current));
}

export async function removePendingStudyLog(localId: string): Promise<void> {
  const current = await getPendingStudyLogs();
  await AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(current.filter((item) => item.localId !== localId)),
  );
}
