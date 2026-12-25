/**
 * Pure state container for the Chrome Control Panel web app (Phase A).
 */

import type { ArchitectAuditEntry } from "../../lib/architect-audit";
import type { BackupManifestV1 } from "../../lib/backup-service";
import {
  buildVaultEntryZipPath,
  createConsoleChangeZip,
  type ConsoleMessage,
  type ConsoleSyncState,
} from "../../lib/console-sync";
import type { SystemQuestsState } from "../../lib/quests-model";
import type { SystemSaveV2 } from "../../lib/save-schema";
import type { SystemSettings } from "../../lib/settings-model";
import {
  cloneSeedSemester,
  type CurriculumModule,
  type CurriculumSemester,
} from "../../lib/university-s1-curriculum";
import type { VaultCategory, VaultIndexV1 } from "../../lib/vault-model";
import {
  createBrowserBlobZipSink,
  streamBrowserFileChunks,
} from "./browser-zip";

export type ConsoleTabId =
  | "dashboard"
  | "vault"
  | "curriculum"
  | "ai"
  | "audit";

export type LoadedPhoneSnapshot = {
  fileName: string;
  manifest: BackupManifestV1;
  save: SystemSaveV2;
  questsState: SystemQuestsState;
  semester: CurriculumSemester;
  settings: SystemSettings;
  vaultIndex: VaultIndexV1;
  auditLog: ArchitectAuditEntry[];
  consoleSyncState: ConsoleSyncState;
  warnings: string[];
};

export type StagedConsoleFile = {
  messageId: string;
  file: File;
  name: string;
  mime: string;
  bytes: number;
  sha256: string;
  moduleId: string;
  category: VaultCategory;
  tags: string[];
  createdAt: number;
};

export type StagedCurriculumChange =
  | {
      messageId: string;
      kind: "upsert_module";
      module: CurriculumModule;
      createdAt: number;
    }
  | {
      messageId: string;
      kind: "delete_module";
      moduleId: string;
      moduleName: string;
      createdAt: number;
    }
  | {
      messageId: string;
      kind: "set_semester_meta";
      patch: {
        id?: string;
        verified?: boolean;
        passMark?: number;
        eliminatoryMark?: number | null;
      };
      createdAt: number;
    };

export type StagedAiCommand = {
  messageId: string;
  prompt: string;
  attachedVaultFileId: string | null;
  createdAt: number;
};

export function generateConsoleId(prefix: string, nowMs: number = Date.now()): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${nowMs.toString(36)}_${rand}`;
}

export function getEffectiveSemester(
  snapshot: LoadedPhoneSnapshot | null,
  changes: readonly StagedCurriculumChange[],
): CurriculumSemester {
  const base: CurriculumSemester = snapshot
    ? {
        ...snapshot.semester,
        modules: snapshot.semester.modules.map((m) => ({
          ...m,
          evaluation: m.evaluation.map((e) => ({ ...e })),
          chapters: m.chapters.map((c) => ({ ...c })),
          ...(m.grades ? { grades: { ...m.grades } } : {}),
        })),
      }
    : cloneSeedSemester();

  for (const ch of changes) {
    if (ch.kind === "set_semester_meta") {
      if (ch.patch.id !== undefined) base.id = ch.patch.id;
      if (ch.patch.verified !== undefined) base.verified = ch.patch.verified;
      if (ch.patch.passMark !== undefined) base.passMark = ch.patch.passMark;
      if (ch.patch.eliminatoryMark !== undefined) {
        base.eliminatoryMark = ch.patch.eliminatoryMark;
      }
    } else if (ch.kind === "upsert_module") {
      const idx = base.modules.findIndex((m) => m.id === ch.module.id);
      const clone: CurriculumModule = {
        ...ch.module,
        evaluation: ch.module.evaluation.map((e) => ({ ...e })),
        chapters: ch.module.chapters.map((c) => ({ ...c })),
        ...(ch.module.grades ? { grades: { ...ch.module.grades } } : {}),
      };
      if (idx >= 0) {
        base.modules[idx] = clone;
      } else {
        base.modules.push(clone);
      }
    } else if (ch.kind === "delete_module") {
      base.modules = base.modules.filter((m) => m.id !== ch.moduleId);
    }
  }
  return base;
}

export function buildOutgoingMessages(
  stagedFiles: readonly StagedConsoleFile[],
  curriculumChanges: readonly StagedCurriculumChange[],
  aiCommands: readonly StagedAiCommand[],
): {
  messages: ConsoleMessage[];
  fileStreams: Record<string, () => AsyncIterable<Uint8Array>>;
} {
  const messages: ConsoleMessage[] = [];
  const fileStreams: Record<string, () => AsyncIterable<Uint8Array>> = {};
  let seq = 1;

  for (const item of stagedFiles) {
    const zipEntryPath = buildVaultEntryZipPath(item.messageId, item.name);
    messages.push({
      id: item.messageId,
      seq: seq++,
      type: "vault_add_file",
      createdAt: item.createdAt,
      payload: {
        name: item.name,
        moduleId: item.moduleId,
        category: item.category,
        mime: item.mime,
        bytes: item.bytes,
        sha256: item.sha256,
        tags: item.tags,
        zipEntryPath,
      },
    });
    fileStreams[zipEntryPath] = () => streamBrowserFileChunks(item.file);
  }

  for (const ch of curriculumChanges) {
    if (ch.kind === "upsert_module") {
      messages.push({
        id: ch.messageId,
        seq: seq++,
        type: "curriculum_upsert_module",
        createdAt: ch.createdAt,
        payload: { module: ch.module },
      });
    } else if (ch.kind === "delete_module") {
      messages.push({
        id: ch.messageId,
        seq: seq++,
        type: "curriculum_delete_module",
        createdAt: ch.createdAt,
        payload: { moduleId: ch.moduleId },
      });
    } else {
      messages.push({
        id: ch.messageId,
        seq: seq++,
        type: "curriculum_set_semester_meta",
        createdAt: ch.createdAt,
        payload: ch.patch,
      });
    }
  }

  for (const cmd of aiCommands) {
    messages.push({
      id: cmd.messageId,
      seq: seq++,
      type: "architect_command",
      createdAt: cmd.createdAt,
      payload: {
        prompt: cmd.prompt,
        attachedVaultFileId: cmd.attachedVaultFileId,
      },
    });
  }

  return { messages, fileStreams };
}

export async function exportConsoleChangeZipBlob(params: {
  snapshot: LoadedPhoneSnapshot | null;
  stagedFiles: readonly StagedConsoleFile[];
  curriculumChanges: readonly StagedCurriculumChange[];
  aiCommands: readonly StagedAiCommand[];
  onProgress?: (current: number, total: number, label: string) => void;
}): Promise<{ blob: Blob; fileName: string; messageCount: number }> {
  const nowMs = Date.now();
  const { messages, fileStreams } = buildOutgoingMessages(
    params.stagedFiles,
    params.curriculumChanges,
    params.aiCommands,
  );
  if (messages.length === 0) {
    throw new Error("Stage at least one vault file, curriculum edit, or AI command first.");
  }

  const sinkHandle = createBrowserBlobZipSink();
  await createConsoleChangeZip({
    sink: sinkHandle.sink,
    messages,
    fileStreams,
    sourceSnapshotCreatedAt: params.snapshot?.manifest.createdAt ?? null,
    nowMs,
    onProgress: params.onProgress,
  });
  const stamp = new Date(nowMs).toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return {
    blob: sinkHandle.toBlob(),
    fileName: `the-system-changes-${stamp}.zip`,
    messageCount: messages.length,
  };
}
