import { useEffect, useRef } from "react";
import { useOffline } from "@/hooks/use-offline";
import { trpc } from "@/lib/trpc";
import { getPendingStudyLogs, removePendingStudyLog } from "@/lib/offline/pending-study-logs";
import { dequeueSyncItem, getSyncQueue } from "@/lib/offline/sync-queue";

/**
 * When the device comes online, flush pending study logs and queued AI/sync tasks.
 */
export function SyncEngine() {
  const { isOnline } = useOffline();
  const utils = trpc.useUtils();
  const createLog = trpc.studyLogs.create.useMutation();
  const reanalyze = trpc.subjects.reanalyzeCurriculum.useMutation();
  const createResource = trpc.resources.create.useMutation();
  const updateAi = trpc.settings.updateAiConfig.useMutation();
  const updateSubject = trpc.subjects.update.useMutation();

  const createLogRef = useRef(createLog.mutateAsync);
  createLogRef.current = createLog.mutateAsync;
  const reanalyzeRef = useRef(reanalyze.mutateAsync);
  reanalyzeRef.current = reanalyze.mutateAsync;
  const createResourceRef = useRef(createResource.mutateAsync);
  createResourceRef.current = createResource.mutateAsync;
  const updateAiRef = useRef(updateAi.mutateAsync);
  updateAiRef.current = updateAi.mutateAsync;
  const updateSubjectRef = useRef(updateSubject.mutateAsync);
  updateSubjectRef.current = updateSubject.mutateAsync;
  const utilsRef = useRef(utils);
  utilsRef.current = utils;

  const busyRef = useRef(false);

  useEffect(() => {
    if (!isOnline || busyRef.current) {
      return;
    }

    const run = async () => {
      busyRef.current = true;
      try {
        const pendingLogs = await getPendingStudyLogs();

        for (const log of pendingLogs) {
          try {
            await createLogRef.current({
              entry: log.entry,
              subjectId: log.subjectId,
              lessonId: log.lessonId,
            });
            await removePendingStudyLog(log.localId);
            const u = utilsRef.current;
            await u.studyLogs.list.invalidate();
            await u.subjects.overview.invalidate();
            await u.analytics.get.invalidate();
            await u.coach.getRecommendations.invalidate();
          } catch {
            // Keep in queue; retry on next connectivity window.
          }
        }

        const queue = await getSyncQueue();
        for (const item of queue) {
          try {
            if (item.kind === "reanalyzeCurriculum") {
              const p = item.payload;
              await reanalyzeRef.current({
                id: p.id,
                name: p.name,
                curriculum: p.curriculum,
                coefficient: p.coefficient,
                notes: p.notes ?? null,
                examDate:
                  p.examDate === undefined
                    ? undefined
                    : p.examDate === null
                      ? null
                      : new Date(p.examDate),
                curriculumSource: p.curriculumSource,
              });
            } else if (item.kind === "resourceCreate") {
              await createResourceRef.current(item.payload);
            } else if (item.kind === "settingsAi") {
              await updateAiRef.current(item.payload);
            } else if (item.kind === "subjectUpdate") {
              const p = item.payload;
              await updateSubjectRef.current({
                id: p.id,
                name: p.name,
                educationSystem: p.educationSystem,
                gradeLevel: p.gradeLevel,
                curriculumSource: p.curriculumSource,
                coefficient: p.coefficient,
                templateId: p.templateId,
                notes: p.notes,
                examDate:
                  p.examDate === undefined
                    ? undefined
                    : p.examDate === null
                      ? null
                      : new Date(p.examDate),
              });
            }
            await dequeueSyncItem(item.id);
            const u = utilsRef.current;
            await u.subjects.overview.invalidate();
            await u.subjects.detail.invalidate();
            await u.resources.library.invalidate();
            await u.settings.get.invalidate();
            await u.coach.getRecommendations.invalidate();
          } catch {
            // Leave item in queue for a later attempt.
          }
        }
      } finally {
        busyRef.current = false;
      }
    };

    void run();
  }, [isOnline]);

  return null;
}
