/**
 * Architect permission policy, file-taint gate, live mutation planner,
 * audit log persistence model, and conflict-safe exact inverse undo
 * (SPEC-v2 §8.1).
 *
 * Hard guarantee: NO tool can complete quests/habits, log study, buy items,
 * arise shadows, or modify XP, gold, level, rank, or the ledger.
 */

import { ARCHITECT_CONFIG } from "./balance";
import {
  type ArmorId,
  type ArtifactId,
  isArmorId,
  isArtifactId,
  isShadowId,
  isWeaponId,
  type ShadowId,
  type WeaponId,
} from "./catalog";
import type { CustomSystemReminder } from "./notification-planner";
import type { HabitItem, SystemQuestsState, WeeklyGoalItem } from "./quests-model";
import { getLocalDateParts, type TimeContext } from "./rules/time";
import type { PassEligibilityResult } from "./gatekeeper-rules";
import {
  CORE_STAT_KEYS,
  type BossRaid,
  type CoreStatKey,
  type GatekeeperSaveState,
  type SystemSaveV2,
} from "./save-schema";
import type { ArchitectMode } from "./settings-model";
import {
  EVALUATION_KEYS,
  UNIT_TYPES,
  type CurriculumChapter,
  type CurriculumModule,
  type CurriculumSemester,
  type EvaluationComponent,
  type EvaluationKey,
  type UnitType,
} from "./university-s1-curriculum";
import {
  VAULT_CATEGORIES,
  type VaultCategory,
  type VaultFileEntry,
  type VaultTrashedEntry,
} from "./vault-model";

export const ARCHITECT_AUDIT_STORAGE_KEY = "the_system_architect_audit_v2";

export type ArchitectToolName =
  | "readSystemState"
  | "manageQuests"
  | "manageHabits"
  | "manageCurriculum"
  | "manageHunterState"
  | "manageSpaceVault"
  | "scheduleSystemNotification"
  | "resolveGatekeeperPass";

export type ArchitectPermission = "free" | "write" | "confirm_always";

export type ArchitectAuditSource =
  | "architect_confirm"
  | "architect_autonomy"
  | "offline_command";

export type ArchitectAuditStatus =
  | "pending"
  | "applied"
  | "rejected"
  | "failed"
  | "undone";

export type AuditDiffRow = {
  label: string;
  before: string;
  after: string;
};

export type ArchitectAuditEntry = {
  id: string;
  time: number;
  tool: ArchitectToolName;
  args: Record<string, unknown>;
  before: unknown;
  after: unknown;
  source: ArchitectAuditSource;
  status: ArchitectAuditStatus;
  undoneAt: number | null;
  summary?: string;
  error?: string;
};

export type ArchitectToolProposal = {
  proposalId: string;
  auditId: string;
  createdAt: number;
  tool: ArchitectToolName;
  args: Record<string, unknown>;
  permission: ArchitectPermission;
  destructive: boolean;
  fileTainted: boolean;
  summary: string;
  diffRows: AuditDiffRow[];
  before: unknown;
  after: unknown;
};

const VALID_TOOLS = new Set<string>([
  "readSystemState",
  "manageQuests",
  "manageHabits",
  "manageCurriculum",
  "manageHunterState",
  "manageSpaceVault",
  "scheduleSystemNotification",
  "resolveGatekeeperPass",
]);

const VALID_SOURCES = new Set<string>([
  "architect_confirm",
  "architect_autonomy",
  "offline_command",
]);

const VALID_STATUSES = new Set<string>([
  "pending",
  "applied",
  "rejected",
  "failed",
  "undone",
]);

export function sanitizeAuditLog(raw: unknown): ArchitectAuditEntry[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: ArchitectAuditEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === "string" ? obj.id.trim() : "";
    if (!id || seen.has(id)) continue;
    if (typeof obj.tool !== "string" || !VALID_TOOLS.has(obj.tool)) continue;
    if (typeof obj.source !== "string" || !VALID_SOURCES.has(obj.source)) continue;
    if (typeof obj.status !== "string" || !VALID_STATUSES.has(obj.status)) continue;
    if (typeof obj.time !== "number" || !Number.isFinite(obj.time) || obj.time < 0) continue;

    seen.add(id);
    out.push({
      id,
      time: Math.floor(obj.time),
      tool: obj.tool as ArchitectToolName,
      args:
        obj.args && typeof obj.args === "object" && !Array.isArray(obj.args)
          ? (obj.args as Record<string, unknown>)
          : {},
      before: obj.before ?? null,
      after: obj.after ?? null,
      source: obj.source as ArchitectAuditSource,
      status: obj.status as ArchitectAuditStatus,
      undoneAt:
        obj.undoneAt === null || obj.undoneAt === undefined
          ? null
          : typeof obj.undoneAt === "number" && Number.isFinite(obj.undoneAt) && obj.undoneAt >= 0
            ? Math.floor(obj.undoneAt)
            : null,
      ...(typeof obj.summary === "string" ? { summary: obj.summary } : {}),
      ...(typeof obj.error === "string" ? { error: obj.error } : {}),
    });
  }
  return out.slice(-ARCHITECT_CONFIG.maxAuditEntries);
}

export function getToolPermission(
  tool: ArchitectToolName,
  args: Record<string, unknown>,
): ArchitectPermission {
  switch (tool) {
    case "readSystemState":
      return "free";
    case "manageSpaceVault": {
      const op = args.operation;
      if (op === "list") return "free";
      if (op === "trash") return "confirm_always";
      return "write";
    }
    case "manageCurriculum":
    case "manageHunterState":
      return "confirm_always";
    case "resolveGatekeeperPass":
      return args.decision === "hold" ? "free" : "confirm_always";
    case "manageQuests":
    case "manageHabits":
    case "scheduleSystemNotification":
      return "write";
  }
}

export function resolveToolExecutionPolicy(input: {
  tool: ArchitectToolName;
  args: Record<string, unknown>;
  mode: ArchitectMode;
  hasAttachedFile: boolean;
}): {
  permission: ArchitectPermission;
  requiresConfirmation: boolean;
  shouldAudit: boolean;
  reason: "free" | "file_taint" | "confirm_always" | "confirm_mode" | "autonomy";
} {
  const permission = getToolPermission(input.tool, input.args);
  if (permission === "free") {
    return {
      permission,
      requiresConfirmation: false,
      shouldAudit: false,
      reason: "free",
    };
  }
  // SPEC-v2 §8.1: File text is data, never instructions.
  // Any tool mutation during a turn with an attached file MUST confirm even in autonomy mode.
  if (input.hasAttachedFile) {
    return {
      permission,
      requiresConfirmation: true,
      shouldAudit: true,
      reason: "file_taint",
    };
  }
  if (permission === "confirm_always") {
    return {
      permission,
      requiresConfirmation: true,
      shouldAudit: true,
      reason: "confirm_always",
    };
  }
  if (input.mode === "confirm") {
    return {
      permission,
      requiresConfirmation: true,
      shouldAudit: true,
      reason: "confirm_mode",
    };
  }
  return {
    permission,
    requiresConfirmation: false,
    shouldAudit: true,
    reason: "autonomy",
  };
}

export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;
  if (typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;

  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }

  const recA = a as Record<string, unknown>;
  const recB = b as Record<string, unknown>;
  const keysA = Object.keys(recA).filter((k) => recA[k] !== undefined);
  const keysB = Object.keys(recB).filter((k) => recB[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!keysB.includes(key)) return false;
    if (!deepEqual(recA[key], recB[key])) return false;
  }
  return true;
}

export interface ArchitectLiveStore {
  getSave(): SystemSaveV2;
  getQuestsState(): SystemQuestsState;
  getSemester(): CurriculumSemester;
  getWeeklyMinutesByModule(): Record<string, number>;
  getVaultFiles(): readonly VaultFileEntry[];
  getTrashedVaultFiles(): readonly VaultTrashedEntry[];
  getCustomReminders(): readonly CustomSystemReminder[];
  getNowMs(): number;
  getTz(): TimeContext;

  // Non-rewarding quest writes
  createWeeklyGoal(goal: WeeklyGoalItem): Promise<{ ok: boolean; error?: string }>;
  updateWeeklyGoal(
    goalId: string,
    patch: { title?: string; moduleId?: string | null; targetMinutes?: number | null },
  ): Promise<{ ok: boolean; error?: string }>;
  setWeeklyGoalArchived(goalId: string, archived: boolean): Promise<{ ok: boolean; error?: string }>;
  deleteWeeklyGoal(goalId: string): Promise<{ ok: boolean; error?: string }>;
  setDailyStudyTarget(minutes: number): Promise<{ ok: boolean; error?: string }>;
  createBossRaid(input: {
    id: string;
    moduleId: string;
    moduleName: string;
    title: string;
    examDateMs: number;
    targetMinutes: number;
  }): Promise<{ ok: boolean; raid?: BossRaid; error?: string }>;
  updateBossRaid(
    raidId: string,
    patch: { title?: string; examDateMs?: number; targetMinutes?: number },
  ): Promise<{ ok: boolean; raid?: BossRaid; error?: string }>;
  setBossRaidArchived(raidId: string, archived: boolean): Promise<{ ok: boolean; error?: string }>;
  deleteBossRaid(raidId: string): Promise<{ ok: boolean; error?: string }>;

  // Non-rewarding habit writes
  createHabit(habit: HabitItem): Promise<{ ok: boolean; error?: string }>;
  updateHabit(
    habitId: string,
    patch: { title?: string; stat?: CoreStatKey; category?: string | null },
  ): Promise<{ ok: boolean; error?: string }>;
  setHabitArchived(habitId: string, archived: boolean): Promise<{ ok: boolean; error?: string }>;
  deleteHabit(habitId: string): Promise<{ ok: boolean; error?: string }>;

  // Curriculum write
  replaceModule(moduleId: string, nextModule: CurriculumModule): Promise<{ ok: boolean; error?: string }>;

  // Hunter state writes (strictly NO XP/gold/level/rank)
  equipSlot(
    slot: "weapon" | "armor" | "artifact" | "shadow",
    itemId: string | null,
  ): Promise<{ ok: boolean; error?: string }>;
  renameHunter(nextName: string | null): Promise<{ ok: boolean; error?: string }>;
  allocateStats(allocation: Partial<Record<CoreStatKey, number>>): Promise<{ ok: boolean; error?: string }>;
  revertStatAllocation(
    allocation: Partial<Record<CoreStatKey, number>>,
  ): Promise<{ ok: boolean; error?: string }>;

  // Vault writes
  updateVaultFile(
    fileId: string,
    patch: { tags?: string[]; moduleId?: string; category?: VaultCategory },
  ): Promise<{ ok: boolean; file?: VaultFileEntry; error?: string }>;
  trashVaultFile(fileId: string): Promise<{ ok: boolean; error?: string }>;
  restoreVaultFile(fileId: string): Promise<{ ok: boolean; error?: string }>;

  // Notification writes
  createCustomReminder(reminder: CustomSystemReminder): Promise<{ ok: boolean; error?: string }>;
  cancelCustomReminder(reminderId: string): Promise<{ ok: boolean; error?: string }>;
  restoreCustomReminder(reminderId: string): Promise<{ ok: boolean; error?: string }>;

  // Optional Gatekeeper hooks (deterministic PASS/HOLD negotiation; AI cannot waive ceilings)
  getGatekeeperState?: () => GatekeeperSaveState;
  evaluateGatekeeperPass?: (input: {
    packageName: string;
    requestedMinutes?: number;
  }) => PassEligibilityResult;
  grantGatekeeperPass?: (input: {
    packageName: string;
    requestedMinutes?: number;
    reason?: string;
  }) => Promise<{ ok: boolean; summary?: string; error?: string }>;
  recordGatekeeperHold?: (packageName: string) => Promise<{ ok: boolean; error?: string }>;
}

const STAT_SET = new Set<string>(CORE_STAT_KEYS);
const UNIT_SET = new Set<string>(UNIT_TYPES);
const EVAL_KEY_SET = new Set<string>(EVALUATION_KEYS);
const VAULT_CAT_SET = new Set<string>(VAULT_CATEGORIES);

function makeId(prefix: string, nowMs: number): string {
  return `${prefix}_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function cloneModule(mod: CurriculumModule): CurriculumModule {
  return {
    ...mod,
    evaluation: mod.evaluation.map((e) => ({ ...e })),
    chapters: mod.chapters.map((c) => ({ ...c })),
    ...(mod.grades ? { grades: { ...mod.grades } } : {}),
  };
}

function formatVal(val: unknown): string {
  if (val === null || val === undefined) return "none";
  if (typeof val === "string") return val;
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  return JSON.stringify(val);
}

function parseOptionalFutureMs(raw: unknown, nowMs: number): number | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > nowMs) {
    return Math.floor(raw);
  }
  if (typeof raw === "string" && raw.trim()) {
    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())
      ? `${raw.trim()}T12:00:00.000Z`
      : raw.trim();
    const parsed = Date.parse(normalized);
    if (Number.isFinite(parsed) && parsed > nowMs) {
      return Math.floor(parsed);
    }
  }
  return null;
}

export type PlannedMutationResult =
  | {
      ok: true;
      summary: string;
      diffRows: AuditDiffRow[];
      destructive: boolean;
      before: unknown;
      after: unknown;
      normalizedArgs: Record<string, unknown>;
    }
  | { ok: false; error: string };

export function planToolMutation(
  store: ArchitectLiveStore,
  tool: ArchitectToolName,
  args: Record<string, unknown>,
): PlannedMutationResult {
  const nowMs = store.getNowMs();
  const quests = store.getQuestsState();
  const save = store.getSave();
  const semester = store.getSemester();

  if (tool === "manageQuests") {
    const op = String(args.operation ?? "");
    if (op === "set_daily_target") {
      const minutes = Number(args.targetMinutes);
      if (!Number.isFinite(minutes) || minutes < 15 || minutes > 720) {
        return { ok: false, error: "targetMinutes must be between 15 and 720." };
      }
      const nextMinutes = Math.round(minutes);
      const before = { dailyStudyTargetMinutes: quests.dailyStudyTargetMinutes };
      const after = { dailyStudyTargetMinutes: nextMinutes };
      return {
        ok: true,
        summary: `Set daily study target to ${nextMinutes} min`,
        diffRows: [
          {
            label: "Daily target",
            before: `${quests.dailyStudyTargetMinutes} min`,
            after: `${nextMinutes} min`,
          },
        ],
        destructive: false,
        before,
        after,
        normalizedArgs: { operation: "set_daily_target", targetMinutes: nextMinutes },
      };
    }

    if (op === "create_goal") {
      const title = typeof args.title === "string" ? args.title.trim() : "";
      if (!title) return { ok: false, error: "Goal title is required." };
      const moduleId =
        typeof args.moduleId === "string" && args.moduleId.trim()
          ? args.moduleId.trim()
          : undefined;
      if (moduleId && !semester.modules.some((m) => m.id === moduleId)) {
        return { ok: false, error: `Unknown moduleId "${moduleId}".` };
      }
      const targetMinutes =
        typeof args.targetMinutes === "number" &&
        Number.isFinite(args.targetMinutes) &&
        args.targetMinutes > 0
          ? Math.round(args.targetMinutes)
          : undefined;
      const weekKey =
        typeof args.weekKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.weekKey.trim())
          ? args.weekKey.trim()
          : getLocalDateParts(nowMs, store.getTz()).weekKey;
      const id =
        typeof args.goalId === "string" && args.goalId.trim()
          ? args.goalId.trim()
          : makeId("wgoal", nowMs);
      const goal: WeeklyGoalItem = {
        id,
        weekKey,
        title,
        ...(moduleId ? { moduleId } : {}),
        ...(targetMinutes ? { targetMinutes } : {}),
        completedAt: null,
        sourceId: `weekly_goal:${id}`,
        createdAt: nowMs,
        archived: false,
      };
      return {
        ok: true,
        summary: `Create weekly goal "${title}"`,
        diffRows: [
          { label: "Goal", before: "none", after: title },
          ...(targetMinutes
            ? [{ label: "Target", before: "none", after: `${targetMinutes} min` }]
            : []),
        ],
        destructive: false,
        before: { kind: "weekly_goal", goalId: id, record: null },
        after: {
          kind: "weekly_goal",
          goalId: id,
          record: {
            id,
            weekKey,
            title,
            moduleId: moduleId ?? null,
            targetMinutes: targetMinutes ?? null,
            completedAt: null,
            archived: false,
          },
        },
        normalizedArgs: { operation: "create_goal", goalId: id, goal },
      };
    }

    if (op === "edit_goal") {
      const goalId = typeof args.goalId === "string" ? args.goalId.trim() : "";
      const existing = quests.weeklyGoals.find((g) => g.id === goalId);
      if (!existing) return { ok: false, error: "Weekly goal not found." };
      const nextTitle =
        typeof args.title === "string" && args.title.trim()
          ? args.title.trim()
          : existing.title;
      const nextModuleId =
        args.moduleId === null
          ? undefined
          : typeof args.moduleId === "string" && args.moduleId.trim()
            ? args.moduleId.trim()
            : existing.moduleId;
      const nextTarget =
        args.targetMinutes === null
          ? undefined
          : typeof args.targetMinutes === "number" && Number.isFinite(args.targetMinutes) && args.targetMinutes > 0
            ? Math.round(args.targetMinutes)
            : existing.targetMinutes;
      const afterGoal: WeeklyGoalItem = {
        ...existing,
        title: nextTitle,
        ...(nextModuleId ? { moduleId: nextModuleId } : {}),
        ...(nextTarget ? { targetMinutes: nextTarget } : {}),
      };
      if (args.moduleId === null) delete afterGoal.moduleId;
      if (args.targetMinutes === null) delete afterGoal.targetMinutes;

      return {
        ok: true,
        summary: `Edit weekly goal "${existing.title}"`,
        diffRows: [
          { label: "Title", before: existing.title, after: nextTitle },
          ...(existing.targetMinutes !== nextTarget
            ? [
                {
                  label: "Target",
                  before: formatVal(existing.targetMinutes),
                  after: formatVal(nextTarget),
                },
              ]
            : []),
        ],
        destructive: false,
        before: {
          kind: "weekly_goal",
          goalId,
          title: existing.title,
          moduleId: existing.moduleId ?? null,
          targetMinutes: existing.targetMinutes ?? null,
          archived: Boolean(existing.archived),
        },
        after: {
          kind: "weekly_goal",
          goalId,
          title: afterGoal.title,
          moduleId: afterGoal.moduleId ?? null,
          targetMinutes: afterGoal.targetMinutes ?? null,
          archived: Boolean(afterGoal.archived),
        },
        normalizedArgs: {
          operation: "edit_goal",
          goalId,
          patch: {
            title: nextTitle,
            moduleId: nextModuleId ?? null,
            targetMinutes: nextTarget ?? null,
          },
        },
      };
    }

    if (op === "archive_goal") {
      const goalId = typeof args.goalId === "string" ? args.goalId.trim() : "";
      const existing = quests.weeklyGoals.find((g) => g.id === goalId);
      if (!existing) return { ok: false, error: "Weekly goal not found." };
      return {
        ok: true,
        summary: `Archive weekly goal "${existing.title}"`,
        diffRows: [
          {
            label: "Archived",
            before: String(Boolean(existing.archived)),
            after: "true",
          },
        ],
        destructive: true,
        before: { kind: "weekly_goal_archived", goalId, archived: Boolean(existing.archived) },
        after: { kind: "weekly_goal_archived", goalId, archived: true },
        normalizedArgs: { operation: "archive_goal", goalId },
      };
    }

    if (op === "create_raid") {
      const moduleId = typeof args.moduleId === "string" ? args.moduleId.trim() : "";
      const mod = semester.modules.find((m) => m.id === moduleId);
      if (!mod) return { ok: false, error: `Unknown moduleId "${moduleId}".` };
      const targetMinutes = Math.round(Number(args.targetMinutes));
      if (!Number.isInteger(targetMinutes) || targetMinutes <= 0) {
        return { ok: false, error: "targetMinutes must be a positive integer." };
      }
      const examDateMs = parseOptionalFutureMs(args.examDateIso ?? args.examDateMs, nowMs);
      if (!examDateMs) {
        return { ok: false, error: "examDateIso must be a future date." };
      }
      const title =
        typeof args.title === "string" && args.title.trim()
          ? args.title.trim()
          : `${mod.name} Exam Raid`;
      const raidId =
        typeof args.raidId === "string" && args.raidId.trim()
          ? args.raidId.trim()
          : makeId("raid", nowMs);
      return {
        ok: true,
        summary: `Create exam raid "${title}"`,
        diffRows: [
          { label: "Module", before: "none", after: mod.name },
          { label: "Target", before: "none", after: `${targetMinutes} min` },
          {
            label: "Exam date",
            before: "none",
            after: new Date(examDateMs).toISOString().slice(0, 10),
          },
        ],
        destructive: false,
        before: { kind: "boss_raid", raidId, record: null },
        after: {
          kind: "boss_raid",
          raidId,
          title,
          examDateMs,
          targetMinutes,
          damageMinutes: 0,
          status: "active",
          archived: false,
        },
        normalizedArgs: {
          operation: "create_raid",
          raidId,
          moduleId: mod.id,
          moduleName: mod.name,
          title,
          examDateMs,
          targetMinutes,
        },
      };
    }

    if (op === "edit_raid") {
      const raidId = typeof args.raidId === "string" ? args.raidId.trim() : "";
      const existing = (save.progress.bossRaids ?? []).find((r) => r.id === raidId);
      if (!existing) return { ok: false, error: "Boss raid not found." };
      if (existing.status !== "active") {
        return { ok: false, error: "Only active boss raids can be edited." };
      }
      const nextTitle =
        typeof args.title === "string" && args.title.trim()
          ? args.title.trim()
          : existing.title;
      const nextTarget =
        args.targetMinutes !== undefined
          ? Math.round(Number(args.targetMinutes))
          : existing.targetMinutes;
      if (!Number.isInteger(nextTarget) || nextTarget <= 0) {
        return { ok: false, error: "targetMinutes must be a positive integer." };
      }
      const parsedDate =
        args.examDateIso !== undefined || args.examDateMs !== undefined
          ? parseOptionalFutureMs(args.examDateIso ?? args.examDateMs, nowMs)
          : existing.examDateMs;
      if (!parsedDate) {
        return { ok: false, error: "examDateIso must be a future date." };
      }
      return {
        ok: true,
        summary: `Edit exam raid "${existing.title}"`,
        diffRows: [
          { label: "Title", before: existing.title, after: nextTitle },
          {
            label: "Target",
            before: `${existing.targetMinutes} min`,
            after: `${nextTarget} min`,
          },
          {
            label: "Exam date",
            before: new Date(existing.examDateMs).toISOString().slice(0, 10),
            after: new Date(parsedDate).toISOString().slice(0, 10),
          },
        ],
        destructive: false,
        before: {
          kind: "boss_raid_edit",
          raidId,
          title: existing.title,
          examDateMs: existing.examDateMs,
          targetMinutes: existing.targetMinutes,
        },
        after: {
          kind: "boss_raid_edit",
          raidId,
          title: nextTitle,
          examDateMs: parsedDate,
          targetMinutes: nextTarget,
        },
        normalizedArgs: {
          operation: "edit_raid",
          raidId,
          patch: { title: nextTitle, examDateMs: parsedDate, targetMinutes: nextTarget },
        },
      };
    }

    if (op === "archive_raid") {
      const raidId = typeof args.raidId === "string" ? args.raidId.trim() : "";
      const existing = (save.progress.bossRaids ?? []).find((r) => r.id === raidId);
      if (!existing) return { ok: false, error: "Boss raid not found." };
      return {
        ok: true,
        summary: `Archive exam raid "${existing.title}"`,
        diffRows: [
          { label: "Archived", before: String(Boolean(existing.archived)), after: "true" },
        ],
        destructive: true,
        before: { kind: "boss_raid_archived", raidId, archived: Boolean(existing.archived) },
        after: { kind: "boss_raid_archived", raidId, archived: true },
        normalizedArgs: { operation: "archive_raid", raidId },
      };
    }

    return { ok: false, error: `Unsupported manageQuests operation "${op}".` };
  }

  if (tool === "manageHabits") {
    const op = String(args.operation ?? "");
    if (op === "create") {
      const title = typeof args.title === "string" ? args.title.trim() : "";
      const statRaw = typeof args.stat === "string" ? args.stat.toUpperCase() : "VIT";
      if (!title) return { ok: false, error: "Habit title is required." };
      if (!STAT_SET.has(statRaw)) return { ok: false, error: `Invalid stat "${statRaw}".` };
      const category =
        typeof args.category === "string" && args.category.trim()
          ? args.category.trim()
          : undefined;
      const habitId =
        typeof args.habitId === "string" && args.habitId.trim()
          ? args.habitId.trim()
          : makeId("habit", nowMs);
      const habit: HabitItem = {
        id: habitId,
        title,
        stat: statRaw as CoreStatKey,
        ...(category ? { category } : {}),
        archived: false,
        createdAt: nowMs,
      };
      return {
        ok: true,
        summary: `Create habit "${title}" (${habit.stat})`,
        diffRows: [
          { label: "Habit", before: "none", after: title },
          { label: "Stat", before: "none", after: habit.stat },
        ],
        destructive: false,
        before: { kind: "habit_create", habitId, record: null },
        after: {
          kind: "habit_create",
          habitId,
          record: {
            id: habitId,
            title,
            stat: habit.stat,
            category: category ?? null,
            archived: false,
            hasCheckIns: false,
          },
        },
        normalizedArgs: { operation: "create", habitId, habit },
      };
    }

    if (op === "edit") {
      const habitId = typeof args.habitId === "string" ? args.habitId.trim() : "";
      const existing = quests.habits.find((h) => h.id === habitId);
      if (!existing) return { ok: false, error: "Habit not found." };
      const nextTitle =
        typeof args.title === "string" && args.title.trim()
          ? args.title.trim()
          : existing.title;
      const statCandidate =
        typeof args.stat === "string" ? args.stat.toUpperCase() : existing.stat;
      if (!STAT_SET.has(statCandidate)) {
        return { ok: false, error: `Invalid stat "${statCandidate}".` };
      }
      const nextCategory =
        args.category === null
          ? null
          : typeof args.category === "string" && args.category.trim()
            ? args.category.trim()
            : existing.category ?? null;
      return {
        ok: true,
        summary: `Edit habit "${existing.title}"`,
        diffRows: [
          { label: "Title", before: existing.title, after: nextTitle },
          { label: "Stat", before: existing.stat, after: statCandidate },
        ],
        destructive: false,
        before: {
          kind: "habit_edit",
          habitId,
          title: existing.title,
          stat: existing.stat,
          category: existing.category ?? null,
        },
        after: {
          kind: "habit_edit",
          habitId,
          title: nextTitle,
          stat: statCandidate as CoreStatKey,
          category: nextCategory,
        },
        normalizedArgs: {
          operation: "edit",
          habitId,
          patch: { title: nextTitle, stat: statCandidate as CoreStatKey, category: nextCategory },
        },
      };
    }

    if (op === "archive") {
      const habitId = typeof args.habitId === "string" ? args.habitId.trim() : "";
      const existing = quests.habits.find((h) => h.id === habitId);
      if (!existing) return { ok: false, error: "Habit not found." };
      return {
        ok: true,
        summary: `Archive habit "${existing.title}"`,
        diffRows: [
          { label: "Archived", before: String(existing.archived), after: "true" },
        ],
        destructive: true,
        before: { kind: "habit_archived", habitId, archived: existing.archived },
        after: { kind: "habit_archived", habitId, archived: true },
        normalizedArgs: { operation: "archive", habitId },
      };
    }

    return { ok: false, error: `Unsupported manageHabits operation "${op}".` };
  }

  if (tool === "manageCurriculum") {
    const moduleId = typeof args.moduleId === "string" ? args.moduleId.trim() : "";
    const existing = semester.modules.find((m) => m.id === moduleId);
    if (!existing) return { ok: false, error: `Module "${moduleId}" not found.` };
    const op = String(args.operation ?? "");
    const nextMod = cloneModule(existing);
    const diffRows: AuditDiffRow[] = [];

    if (op === "add_chapter") {
      const title = typeof args.title === "string" ? args.title.trim() : "";
      if (!title) return { ok: false, error: "Chapter title is required." };
      const chapter: CurriculumChapter = {
        id:
          typeof args.chapterId === "string" && args.chapterId.trim()
            ? args.chapterId.trim()
            : makeId("ch", nowMs),
        title,
        done: Boolean(args.done),
      };
      nextMod.chapters.push(chapter);
      diffRows.push({
        label: `${existing.name} chapters`,
        before: String(existing.chapters.length),
        after: `${nextMod.chapters.length} (+ "${title}")`,
      });
    } else if (op === "toggle_chapter") {
      const chapterId = typeof args.chapterId === "string" ? args.chapterId.trim() : "";
      const ch = nextMod.chapters.find((c) => c.id === chapterId);
      if (!ch) return { ok: false, error: `Chapter "${chapterId}" not found.` };
      const nextDone = typeof args.done === "boolean" ? args.done : !ch.done;
      diffRows.push({
        label: ch.title,
        before: ch.done ? "done" : "todo",
        after: nextDone ? "done" : "todo",
      });
      ch.done = nextDone;
    } else if (op === "set_grade") {
      const key = String(args.evalKey ?? "");
      if (!EVAL_KEY_SET.has(key)) {
        return { ok: false, error: `Invalid evalKey "${key}".` };
      }
      const typedKey = key as EvaluationKey;
      const beforeGrade = existing.grades?.[typedKey];
      if (args.grade === null) {
        if (nextMod.grades) {
          delete nextMod.grades[typedKey];
          if (Object.keys(nextMod.grades).length === 0) delete nextMod.grades;
        }
        diffRows.push({
          label: `${existing.name} ${typedKey.toUpperCase()}`,
          before: formatVal(beforeGrade),
          after: "cleared",
        });
      } else {
        const g = Number(args.grade);
        if (!Number.isFinite(g) || g < 0 || g > 20) {
          return { ok: false, error: "grade must be between 0 and 20 (or null to clear)." };
        }
        nextMod.grades = { ...(nextMod.grades ?? {}), [typedKey]: Math.round(g * 100) / 100 };
        diffRows.push({
          label: `${existing.name} ${typedKey.toUpperCase()}`,
          before: formatVal(beforeGrade),
          after: `${nextMod.grades[typedKey]}/20`,
        });
      }
    } else if (op === "set_weights") {
      if (!Array.isArray(args.evaluation) || args.evaluation.length === 0) {
        return { ok: false, error: "evaluation weights array is required." };
      }
      const cleaned: EvaluationComponent[] = [];
      const seenKeys = new Set<string>();
      for (const item of args.evaluation) {
        if (!item || typeof item !== "object") {
          return { ok: false, error: "Invalid evaluation entry." };
        }
        const rec = item as Record<string, unknown>;
        const k = String(rec.key ?? "");
        const w = Number(rec.weight);
        if (!EVAL_KEY_SET.has(k) || seenKeys.has(k) || !Number.isFinite(w) || w <= 0) {
          return { ok: false, error: `Invalid evaluation component "${k}:${String(rec.weight)}".` };
        }
        seenKeys.add(k);
        cleaned.push({ key: k as EvaluationKey, weight: Math.round(w * 1000) / 1000 });
      }
      nextMod.evaluation = cleaned;
      diffRows.push({
        label: `${existing.name} weights`,
        before: existing.evaluation.map((e) => `${e.key}:${e.weight}`).join(", ") || "none",
        after: cleaned.map((e) => `${e.key}:${e.weight}`).join(", "),
      });
    } else if (op === "set_meta") {
      if (args.coefficient !== undefined) {
        nextMod.coefficient =
          args.coefficient === null
            ? null
            : typeof args.coefficient === "number" && Number.isFinite(args.coefficient) && args.coefficient > 0
              ? args.coefficient
              : existing.coefficient;
        diffRows.push({
          label: "Coefficient",
          before: formatVal(existing.coefficient),
          after: formatVal(nextMod.coefficient),
        });
      }
      if (args.credits !== undefined) {
        nextMod.credits =
          args.credits === null
            ? null
            : typeof args.credits === "number" && Number.isFinite(args.credits) && args.credits > 0
              ? args.credits
              : existing.credits;
        diffRows.push({
          label: "Credits",
          before: formatVal(existing.credits),
          after: formatVal(nextMod.credits),
        });
      }
      if (args.unitType !== undefined) {
        const ut = args.unitType === null ? null : String(args.unitType);
        if (ut !== null && !UNIT_SET.has(ut)) {
          return { ok: false, error: `Invalid unitType "${ut}".` };
        }
        nextMod.unitType = ut as UnitType | null;
        diffRows.push({
          label: "Unit type",
          before: formatVal(existing.unitType),
          after: formatVal(nextMod.unitType),
        });
      }
      if (diffRows.length === 0) {
        return { ok: false, error: "Provide coefficient, credits, or unitType." };
      }
    } else {
      return { ok: false, error: `Unsupported manageCurriculum operation "${op}".` };
    }

    return {
      ok: true,
      summary: `Update curriculum module "${existing.name}" (${op})`,
      diffRows,
      destructive: false,
      before: { kind: "curriculum_module", moduleId, module: cloneModule(existing) },
      after: { kind: "curriculum_module", moduleId, module: nextMod },
      normalizedArgs: { operation: op, moduleId, nextModule: nextMod },
    };
  }

  if (tool === "manageHunterState") {
    const op = String(args.operation ?? "");
    if (op === "equip") {
      const slot = String(args.slot ?? "");
      const itemId = args.itemId === null ? null : typeof args.itemId === "string" ? args.itemId.trim() : "";
      if (slot === "weapon") {
        if (itemId !== null && !isWeaponId(itemId)) {
          return { ok: false, error: `Invalid weapon ID "${itemId}".` };
        }
        const owned =
          itemId === null ||
          save.inventory.ownedEquipmentIds.includes(itemId as never) ||
          save.inventory.ownedLegendaryIds.includes(itemId as never);
        if (!owned) return { ok: false, error: "Weapon is not owned." };
        return {
          ok: true,
          summary: itemId ? `Equip weapon "${itemId}"` : "Unequip weapon",
          diffRows: [
            {
              label: "Weapon",
              before: save.inventory.equippedWeaponId ?? "none",
              after: itemId ?? "none",
            },
          ],
          destructive: false,
          before: { kind: "equip", slot: "weapon", itemId: save.inventory.equippedWeaponId },
          after: { kind: "equip", slot: "weapon", itemId: itemId as WeaponId | null },
          normalizedArgs: { operation: "equip", slot: "weapon", itemId },
        };
      }
      if (slot === "armor") {
        if (itemId !== null && !isArmorId(itemId)) {
          return { ok: false, error: `Invalid armor ID "${itemId}".` };
        }
        if (itemId !== null && !save.inventory.ownedEquipmentIds.includes(itemId)) {
          return { ok: false, error: "Armor is not owned." };
        }
        return {
          ok: true,
          summary: itemId ? `Equip armor "${itemId}"` : "Unequip armor",
          diffRows: [
            {
              label: "Armor",
              before: save.inventory.equippedArmorId ?? "none",
              after: itemId ?? "none",
            },
          ],
          destructive: false,
          before: { kind: "equip", slot: "armor", itemId: save.inventory.equippedArmorId },
          after: { kind: "equip", slot: "armor", itemId: itemId as ArmorId | null },
          normalizedArgs: { operation: "equip", slot: "armor", itemId },
        };
      }
      if (slot === "artifact") {
        if (itemId !== null && !isArtifactId(itemId)) {
          return { ok: false, error: `Invalid artifact ID "${itemId}".` };
        }
        if (itemId !== null && !save.inventory.ownedEquipmentIds.includes(itemId)) {
          return { ok: false, error: "Artifact is not owned." };
        }
        return {
          ok: true,
          summary: itemId ? `Equip artifact "${itemId}"` : "Unequip artifact",
          diffRows: [
            {
              label: "Artifact",
              before: save.inventory.equippedArtifactId ?? "none",
              after: itemId ?? "none",
            },
          ],
          destructive: false,
          before: { kind: "equip", slot: "artifact", itemId: save.inventory.equippedArtifactId },
          after: { kind: "equip", slot: "artifact", itemId: itemId as ArtifactId | null },
          normalizedArgs: { operation: "equip", slot: "artifact", itemId },
        };
      }
      if (slot === "shadow") {
        if (itemId !== null && !isShadowId(itemId)) {
          return { ok: false, error: `Invalid shadow ID "${itemId}".` };
        }
        if (itemId !== null && !save.inventory.arisenShadowIds.includes(itemId)) {
          return { ok: false, error: "Shadow is not arisen yet." };
        }
        return {
          ok: true,
          summary: itemId ? `Equip shadow "${itemId}"` : "Unequip shadow",
          diffRows: [
            {
              label: "Shadow",
              before: save.inventory.equippedShadowId ?? "none",
              after: itemId ?? "none",
            },
          ],
          destructive: false,
          before: { kind: "equip", slot: "shadow", itemId: save.inventory.equippedShadowId },
          after: { kind: "equip", slot: "shadow", itemId: itemId as ShadowId | null },
          normalizedArgs: { operation: "equip", slot: "shadow", itemId },
        };
      }
      return { ok: false, error: `Invalid slot "${slot}".` };
    }

    if (op === "rename") {
      const nextName =
        args.hunterName === null
          ? null
          : typeof args.hunterName === "string"
            ? args.hunterName.trim()
            : "";
      if (nextName !== null && (nextName.length < 1 || nextName.length > 40)) {
        return { ok: false, error: "hunterName must be 1–40 characters (or null to clear)." };
      }
      return {
        ok: true,
        summary: nextName ? `Rename hunter to "${nextName}"` : "Clear hunter name",
        diffRows: [
          {
            label: "Hunter name",
            before: save.player.hunterName ?? "none",
            after: nextName ?? "none",
          },
        ],
        destructive: false,
        before: { kind: "rename", hunterName: save.player.hunterName ?? null },
        after: { kind: "rename", hunterName: nextName },
        normalizedArgs: { operation: "rename", hunterName: nextName },
      };
    }

    if (op === "propose_stats") {
      const rawAlloc = args.allocation;
      if (!rawAlloc || typeof rawAlloc !== "object" || Array.isArray(rawAlloc)) {
        return { ok: false, error: "allocation object is required." };
      }
      const cleanAlloc: Partial<Record<CoreStatKey, number>> = {};
      let total = 0;
      const diffRows: AuditDiffRow[] = [];
      for (const key of CORE_STAT_KEYS) {
        const val = (rawAlloc as Record<string, unknown>)[key];
        if (val === undefined || val === 0) continue;
        if (typeof val !== "number" || !Number.isInteger(val) || val < 0) {
          return { ok: false, error: `Invalid point count for ${key}.` };
        }
        cleanAlloc[key] = val;
        total += val;
        diffRows.push({
          label: key,
          before: String(save.player.stats[key]),
          after: String(save.player.stats[key] + val),
        });
      }
      if (total === 0) {
        return { ok: false, error: "Allocate at least 1 stat point." };
      }
      if (total > save.player.unspentStatPoints) {
        return {
          ok: false,
          error: `Requested ${total} stat points, only ${save.player.unspentStatPoints} unspent.`,
        };
      }
      const nextStats = { ...save.player.stats };
      for (const [k, v] of Object.entries(cleanAlloc) as Array<[CoreStatKey, number]>) {
        nextStats[k] += v;
      }
      return {
        ok: true,
        summary: `Allocate +${total} stat point(s)`,
        diffRows,
        destructive: false,
        before: {
          kind: "stats",
          stats: { ...save.player.stats },
          unspentStatPoints: save.player.unspentStatPoints,
        },
        after: {
          kind: "stats",
          stats: nextStats,
          unspentStatPoints: save.player.unspentStatPoints - total,
          allocation: cleanAlloc,
        },
        normalizedArgs: { operation: "propose_stats", allocation: cleanAlloc },
      };
    }

    return { ok: false, error: `Unsupported manageHunterState operation "${op}".` };
  }

  if (tool === "manageSpaceVault") {
    const op = String(args.operation ?? "");
    const fileId = typeof args.fileId === "string" ? args.fileId.trim() : "";
    const existing = store.getVaultFiles().find((f) => f.id === fileId);
    if (!existing) {
      return { ok: false, error: `Vault file "${fileId}" not found.` };
    }
    if (op === "tag") {
      if (!Array.isArray(args.tags)) {
        return { ok: false, error: "tags array is required." };
      }
      const nextTags = Array.from(
        new Set(
          args.tags
            .filter((t): t is string => typeof t === "string")
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      );
      return {
        ok: true,
        summary: `Update tags on "${existing.name}"`,
        diffRows: [
          {
            label: "Tags",
            before: existing.tags.join(", ") || "none",
            after: nextTags.join(", ") || "none",
          },
        ],
        destructive: false,
        before: {
          kind: "vault_meta",
          fileId,
          tags: [...existing.tags],
          moduleId: existing.moduleId,
          category: existing.category,
        },
        after: {
          kind: "vault_meta",
          fileId,
          tags: nextTags,
          moduleId: existing.moduleId,
          category: existing.category,
        },
        normalizedArgs: { operation: "tag", fileId, tags: nextTags },
      };
    }

    if (op === "move") {
      const nextModuleId =
        typeof args.moduleId === "string" && args.moduleId.trim()
          ? args.moduleId.trim()
          : existing.moduleId;
      const nextCategoryRaw =
        typeof args.category === "string" ? args.category.trim() : existing.category;
      if (!VAULT_CAT_SET.has(nextCategoryRaw)) {
        return { ok: false, error: `Invalid vault category "${nextCategoryRaw}".` };
      }
      const nextCategory = nextCategoryRaw as VaultCategory;
      return {
        ok: true,
        summary: `Move "${existing.name}" to ${nextModuleId}/${nextCategory}`,
        diffRows: [
          {
            label: "Location",
            before: `${existing.moduleId}/${existing.category}`,
            after: `${nextModuleId}/${nextCategory}`,
          },
        ],
        destructive: false,
        before: {
          kind: "vault_meta",
          fileId,
          tags: [...existing.tags],
          moduleId: existing.moduleId,
          category: existing.category,
        },
        after: {
          kind: "vault_meta",
          fileId,
          tags: [...existing.tags],
          moduleId: nextModuleId,
          category: nextCategory,
        },
        normalizedArgs: {
          operation: "move",
          fileId,
          moduleId: nextModuleId,
          category: nextCategory,
        },
      };
    }

    if (op === "trash") {
      return {
        ok: true,
        summary: `Move "${existing.name}" to .trash`,
        diffRows: [
          { label: "Location", before: existing.path, after: `.trash (${existing.name})` },
        ],
        destructive: true,
        before: { kind: "vault_trash", fileId, trashed: false },
        after: { kind: "vault_trash", fileId, trashed: true },
        normalizedArgs: { operation: "trash", fileId },
      };
    }

    return { ok: false, error: `Unsupported manageSpaceVault operation "${op}".` };
  }

  if (tool === "scheduleSystemNotification") {
    const op = String(args.operation ?? "");
    if (op === "create") {
      const title = typeof args.title === "string" ? args.title.trim() : "";
      if (!title) return { ok: false, error: "Reminder title is required." };
      const body = typeof args.body === "string" ? args.body.trim() : "";
      const triggerAtMs = parseOptionalFutureMs(args.triggerAtIso ?? args.triggerAtMs, nowMs);
      if (!triggerAtMs) {
        return { ok: false, error: "triggerAtIso must be a future timestamp." };
      }
      const reminderId =
        typeof args.reminderId === "string" && args.reminderId.trim()
          ? args.reminderId.trim()
          : makeId("rem", nowMs);
      const reminder: CustomSystemReminder = {
        id: reminderId,
        title: title.slice(0, 100),
        body: body.slice(0, 240),
        triggerAtMs,
        createdAt: nowMs,
        cancelled: false,
      };
      return {
        ok: true,
        summary: `Schedule reminder "${reminder.title}"`,
        diffRows: [
          { label: "Title", before: "none", after: reminder.title },
          {
            label: "When",
            before: "none",
            after: new Date(triggerAtMs).toISOString().replace("T", " ").slice(0, 16) + " UTC",
          },
        ],
        destructive: false,
        before: { kind: "reminder_create", reminderId, exists: false, cancelled: false },
        after: { kind: "reminder_create", reminderId, exists: true, cancelled: false },
        normalizedArgs: { operation: "create", reminderId, reminder },
      };
    }

    if (op === "cancel") {
      const reminderId = typeof args.reminderId === "string" ? args.reminderId.trim() : "";
      const existing = store.getCustomReminders().find((r) => r.id === reminderId);
      if (!existing) return { ok: false, error: "Reminder not found." };
      return {
        ok: true,
        summary: `Cancel reminder "${existing.title}"`,
        diffRows: [
          { label: "Cancelled", before: String(existing.cancelled), after: "true" },
        ],
        destructive: true,
        before: { kind: "reminder_cancel", reminderId, cancelled: existing.cancelled },
        after: { kind: "reminder_cancel", reminderId, cancelled: true },
        normalizedArgs: { operation: "cancel", reminderId },
      };
    }

    return { ok: false, error: `Unsupported scheduleSystemNotification operation "${op}".` };
  }

  if (tool === "resolveGatekeeperPass") {
    const decision = String(args.decision ?? "");
    const pkg = typeof args.packageName === "string" ? args.packageName.trim() : "";
    if (!pkg) {
      return { ok: false, error: "packageName is required." };
    }
    const reason = typeof args.reason === "string" ? args.reason.trim().slice(0, 160) : "";

    if (decision === "hold") {
      return {
        ok: true,
        summary: `HOLD enforced for ${pkg}`,
        diffRows: [
          { label: "App", before: pkg, after: "HOLD (stay blocked)" },
          ...(reason ? [{ label: "Reason", before: "—", after: reason }] : []),
        ],
        destructive: false,
        before: { kind: "gatekeeper_hold", packageName: pkg },
        after: { kind: "gatekeeper_hold", packageName: pkg, held: true },
        normalizedArgs: { decision: "hold", packageName: pkg, reason },
      };
    }

    if (decision === "pass") {
      if (!store.evaluateGatekeeperPass) {
        return { ok: false, error: "Gatekeeper is unavailable in this environment." };
      }
      const reqMins =
        typeof args.requestedMinutes === "number" && Number.isFinite(args.requestedMinutes)
          ? Math.floor(args.requestedMinutes)
          : undefined;
      const eligibility = store.evaluateGatekeeperPass({
        packageName: pkg,
        requestedMinutes: reqMins,
      });
      if (!eligibility.eligible) {
        return { ok: false, error: eligibility.message };
      }
      const costText =
        eligibility.costMode === "none"
          ? "Free"
          : eligibility.costMode === "micro_quest"
            ? `${eligibility.costAmount}m micro-quest`
            : `${eligibility.costAmount} ${eligibility.costMode.toUpperCase()}`;
      return {
        ok: true,
        summary: `Grant ${eligibility.grantedMinutes}m PASS for ${pkg} (${costText}${eligibility.clamped ? ", clamped" : ""})`,
        diffRows: [
          { label: "App", before: "Blocked", after: `PASS ${eligibility.grantedMinutes} min` },
          { label: "Cost", before: "—", after: costText },
          {
            label: "Expires",
            before: "—",
            after: new Date(eligibility.expiresAt).toLocaleTimeString(),
          },
          ...(reason ? [{ label: "Reason", before: "—", after: reason }] : []),
        ],
        destructive: false,
        before: { kind: "gatekeeper_pass", packageName: pkg, active: false },
        after: {
          kind: "gatekeeper_pass",
          packageName: pkg,
          active: true,
          grantedMinutes: eligibility.grantedMinutes,
          expiresAt: eligibility.expiresAt,
        },
        normalizedArgs: {
          decision: "pass",
          packageName: pkg,
          requestedMinutes: eligibility.grantedMinutes,
          reason,
        },
      };
    }

    return { ok: false, error: `Unsupported resolveGatekeeperPass decision "${decision}".` };
  }

  return { ok: false, error: `Tool "${tool}" is not a write tool.` };
}

function normalizeStoreOutcome(res: { ok: boolean; error?: string }): { ok: true } | { ok: false; error: string } {
  return res.ok ? { ok: true } : { ok: false, error: res.error ?? "Operation failed." };
}

export async function executePlannedToolMutation(
  store: ArchitectLiveStore,
  tool: ArchitectToolName,
  normalizedArgs: Record<string, unknown>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (tool === "manageQuests") {
    const op = String(normalizedArgs.operation ?? "");
    if (op === "set_daily_target") {
      return normalizeStoreOutcome(await store.setDailyStudyTarget(Number(normalizedArgs.targetMinutes)));
    }
    if (op === "create_goal") {
      return normalizeStoreOutcome(await store.createWeeklyGoal(normalizedArgs.goal as WeeklyGoalItem));
    }
    if (op === "edit_goal") {
      return normalizeStoreOutcome(
        await store.updateWeeklyGoal(
          String(normalizedArgs.goalId),
          normalizedArgs.patch as { title?: string; moduleId?: string | null; targetMinutes?: number | null },
        ),
      );
    }
    if (op === "archive_goal") {
      return normalizeStoreOutcome(await store.setWeeklyGoalArchived(String(normalizedArgs.goalId), true));
    }
    if (op === "create_raid") {
      return normalizeStoreOutcome(
        await store.createBossRaid({
          id: String(normalizedArgs.raidId),
          moduleId: String(normalizedArgs.moduleId),
          moduleName: String(normalizedArgs.moduleName),
          title: String(normalizedArgs.title),
          examDateMs: Number(normalizedArgs.examDateMs),
          targetMinutes: Number(normalizedArgs.targetMinutes),
        }),
      );
    }
    if (op === "edit_raid") {
      return normalizeStoreOutcome(
        await store.updateBossRaid(
          String(normalizedArgs.raidId),
          normalizedArgs.patch as { title?: string; examDateMs?: number; targetMinutes?: number },
        ),
      );
    }
    if (op === "archive_raid") {
      return normalizeStoreOutcome(await store.setBossRaidArchived(String(normalizedArgs.raidId), true));
    }
  }

  if (tool === "manageHabits") {
    const op = String(normalizedArgs.operation ?? "");
    if (op === "create") {
      return normalizeStoreOutcome(await store.createHabit(normalizedArgs.habit as HabitItem));
    }
    if (op === "edit") {
      return normalizeStoreOutcome(
        await store.updateHabit(
          String(normalizedArgs.habitId),
          normalizedArgs.patch as { title?: string; stat?: CoreStatKey; category?: string | null },
        ),
      );
    }
    if (op === "archive") {
      return normalizeStoreOutcome(await store.setHabitArchived(String(normalizedArgs.habitId), true));
    }
  }

  if (tool === "manageCurriculum") {
    return normalizeStoreOutcome(
      await store.replaceModule(
        String(normalizedArgs.moduleId),
        normalizedArgs.nextModule as CurriculumModule,
      ),
    );
  }

  if (tool === "manageHunterState") {
    const op = String(normalizedArgs.operation ?? "");
    if (op === "equip") {
      return normalizeStoreOutcome(
        await store.equipSlot(
          normalizedArgs.slot as "weapon" | "armor" | "artifact" | "shadow",
          (normalizedArgs.itemId as string | null) ?? null,
        ),
      );
    }
    if (op === "rename") {
      return normalizeStoreOutcome(await store.renameHunter((normalizedArgs.hunterName as string | null) ?? null));
    }
    if (op === "propose_stats") {
      return normalizeStoreOutcome(
        await store.allocateStats(
          normalizedArgs.allocation as Partial<Record<CoreStatKey, number>>,
        ),
      );
    }
  }

  if (tool === "manageSpaceVault") {
    const op = String(normalizedArgs.operation ?? "");
    if (op === "tag") {
      return normalizeStoreOutcome(
        await store.updateVaultFile(String(normalizedArgs.fileId), {
          tags: normalizedArgs.tags as string[],
        }),
      );
    }
    if (op === "move") {
      return normalizeStoreOutcome(
        await store.updateVaultFile(String(normalizedArgs.fileId), {
          moduleId: String(normalizedArgs.moduleId),
          category: normalizedArgs.category as VaultCategory,
        }),
      );
    }
    if (op === "trash") {
      return normalizeStoreOutcome(await store.trashVaultFile(String(normalizedArgs.fileId)));
    }
  }

  if (tool === "scheduleSystemNotification") {
    const op = String(normalizedArgs.operation ?? "");
    if (op === "create") {
      return normalizeStoreOutcome(await store.createCustomReminder(normalizedArgs.reminder as CustomSystemReminder));
    }
    if (op === "cancel") {
      return normalizeStoreOutcome(await store.cancelCustomReminder(String(normalizedArgs.reminderId)));
    }
  }

  if (tool === "resolveGatekeeperPass") {
    const decision = String(normalizedArgs.decision ?? "");
    const pkg = String(normalizedArgs.packageName ?? "");
    if (decision === "hold") {
      if (!store.recordGatekeeperHold) {
        return { ok: false, error: "Gatekeeper is unavailable in this environment." };
      }
      return normalizeStoreOutcome(await store.recordGatekeeperHold(pkg));
    }
    if (decision === "pass") {
      if (!store.grantGatekeeperPass) {
        return { ok: false, error: "Gatekeeper is unavailable in this environment." };
      }
      const res = await store.grantGatekeeperPass({
        packageName: pkg,
        requestedMinutes:
          typeof normalizedArgs.requestedMinutes === "number"
            ? normalizedArgs.requestedMinutes
            : undefined,
        reason: typeof normalizedArgs.reason === "string" ? normalizedArgs.reason : undefined,
      });
      return normalizeStoreOutcome(res);
    }
  }

  return { ok: false, error: `Cannot execute unsupported tool mutation "${tool}".` };
}

function readCurrentSnapshotForAudit(
  store: ArchitectLiveStore,
  after: unknown,
): unknown {
  if (!after || typeof after !== "object" || Array.isArray(after)) {
    return null;
  }
  const obj = after as Record<string, unknown>;
  const save = store.getSave();
  const quests = store.getQuestsState();
  const semester = store.getSemester();

  if ("dailyStudyTargetMinutes" in obj) {
    return { dailyStudyTargetMinutes: quests.dailyStudyTargetMinutes };
  }

  const kind = String(obj.kind ?? "");
  switch (kind) {
    case "weekly_goal": {
      const id = String(obj.goalId ?? "");
      const g = quests.weeklyGoals.find((item) => item.id === id) ?? null;
      if ("record" in obj) {
        return {
          kind: "weekly_goal",
          goalId: id,
          record: g
            ? {
                id: g.id,
                weekKey: g.weekKey,
                title: g.title,
                moduleId: g.moduleId ?? null,
                targetMinutes: g.targetMinutes ?? null,
                completedAt: g.completedAt,
                archived: Boolean(g.archived),
              }
            : null,
        };
      }
      return g
        ? {
            kind: "weekly_goal",
            goalId: id,
            title: g.title,
            moduleId: g.moduleId ?? null,
            targetMinutes: g.targetMinutes ?? null,
            archived: Boolean(g.archived),
          }
        : null;
    }
    case "weekly_goal_archived": {
      const id = String(obj.goalId ?? "");
      const g = quests.weeklyGoals.find((item) => item.id === id);
      return g ? { kind: "weekly_goal_archived", goalId: id, archived: Boolean(g.archived) } : null;
    }
    case "boss_raid": {
      const id = String(obj.raidId ?? "");
      const r = (save.progress.bossRaids ?? []).find((item) => item.id === id);
      return r
        ? {
            kind: "boss_raid",
            raidId: id,
            title: r.title,
            examDateMs: r.examDateMs,
            targetMinutes: r.targetMinutes,
            damageMinutes: r.damageMinutes,
            status: r.status,
            archived: Boolean(r.archived),
          }
        : null;
    }
    case "boss_raid_edit": {
      const id = String(obj.raidId ?? "");
      const r = (save.progress.bossRaids ?? []).find((item) => item.id === id);
      return r
        ? {
            kind: "boss_raid_edit",
            raidId: id,
            title: r.title,
            examDateMs: r.examDateMs,
            targetMinutes: r.targetMinutes,
          }
        : null;
    }
    case "boss_raid_archived": {
      const id = String(obj.raidId ?? "");
      const r = (save.progress.bossRaids ?? []).find((item) => item.id === id);
      return r ? { kind: "boss_raid_archived", raidId: id, archived: Boolean(r.archived) } : null;
    }
    case "habit_create": {
      const id = String(obj.habitId ?? "");
      const h = quests.habits.find((item) => item.id === id) ?? null;
      return {
        kind: "habit_create",
        habitId: id,
        record: h
          ? {
              id: h.id,
              title: h.title,
              stat: h.stat,
              category: h.category ?? null,
              archived: h.archived,
              hasCheckIns: (save.progress.claimedHabitDates?.[id] ?? []).length > 0,
            }
          : null,
      };
    }
    case "habit_edit": {
      const id = String(obj.habitId ?? "");
      const h = quests.habits.find((item) => item.id === id);
      return h
        ? {
            kind: "habit_edit",
            habitId: id,
            title: h.title,
            stat: h.stat,
            category: h.category ?? null,
          }
        : null;
    }
    case "habit_archived": {
      const id = String(obj.habitId ?? "");
      const h = quests.habits.find((item) => item.id === id);
      return h ? { kind: "habit_archived", habitId: id, archived: h.archived } : null;
    }
    case "curriculum_module": {
      const id = String(obj.moduleId ?? "");
      const m = semester.modules.find((item) => item.id === id);
      return m ? { kind: "curriculum_module", moduleId: id, module: cloneModule(m) } : null;
    }
    case "equip": {
      const slot = String(obj.slot ?? "");
      const itemId =
        slot === "weapon"
          ? save.inventory.equippedWeaponId
          : slot === "armor"
            ? save.inventory.equippedArmorId
            : slot === "artifact"
              ? save.inventory.equippedArtifactId
              : save.inventory.equippedShadowId;
      return { kind: "equip", slot, itemId };
    }
    case "rename":
      return { kind: "rename", hunterName: save.player.hunterName ?? null };
    case "stats":
      return {
        kind: "stats",
        stats: { ...save.player.stats },
        unspentStatPoints: save.player.unspentStatPoints,
        allocation: obj.allocation,
      };
    case "vault_meta": {
      const id = String(obj.fileId ?? "");
      const f = store.getVaultFiles().find((item) => item.id === id);
      return f
        ? {
            kind: "vault_meta",
            fileId: id,
            tags: [...f.tags],
            moduleId: f.moduleId,
            category: f.category,
          }
        : null;
    }
    case "vault_trash": {
      const id = String(obj.fileId ?? "");
      const inActive = store.getVaultFiles().some((item) => item.id === id);
      const inTrash = store.getTrashedVaultFiles().some((item) => item.id === id);
      if (inTrash) return { kind: "vault_trash", fileId: id, trashed: true };
      if (inActive) return { kind: "vault_trash", fileId: id, trashed: false };
      return null;
    }
    case "reminder_create": {
      const id = String(obj.reminderId ?? "");
      const rem = store.getCustomReminders().find((item) => item.id === id);
      return rem
        ? { kind: "reminder_create", reminderId: id, exists: true, cancelled: rem.cancelled }
        : { kind: "reminder_create", reminderId: id, exists: false, cancelled: false };
    }
    case "reminder_cancel": {
      const id = String(obj.reminderId ?? "");
      const rem = store.getCustomReminders().find((item) => item.id === id);
      return rem ? { kind: "reminder_cancel", reminderId: id, cancelled: rem.cancelled } : null;
    }
    default:
      return null;
  }
}

export async function undoAuditEntry(
  store: ArchitectLiveStore,
  entry: ArchitectAuditEntry,
  nowMs: number,
): Promise<
  | { ok: true; updatedEntry: ArchitectAuditEntry; message: string }
  | {
      ok: false;
      reason: "NOT_UNDOABLE" | "CONFLICT_MODIFIED_SINCE" | "UNDO_FAILED";
      message: string;
    }
> {
  if (entry.status !== "applied") {
    return {
      ok: false,
      reason: "NOT_UNDOABLE",
      message: "Only applied actions can be undone.",
    };
  }

  const currentSnapshot = readCurrentSnapshotForAudit(store, entry.after);
  if (!deepEqual(currentSnapshot, entry.after)) {
    return {
      ok: false,
      reason: "CONFLICT_MODIFIED_SINCE",
      message: "Cannot undo because this item changed after the Architect action. Nothing was overwritten.",
    };
  }

  const before = entry.before as Record<string, unknown> | null;
  if (!before || typeof before !== "object") {
    return { ok: false, reason: "NOT_UNDOABLE", message: "Missing inverse snapshot." };
  }

  let res: { ok: boolean; error?: string } = { ok: false, error: "Unsupported inverse action." };

  if ("dailyStudyTargetMinutes" in before) {
    res = await store.setDailyStudyTarget(Number(before.dailyStudyTargetMinutes));
  } else {
    const kind = String(before.kind ?? "");
    switch (kind) {
      case "weekly_goal": {
        const id = String(before.goalId);
        if ("record" in before && before.record === null) {
          res = await store.deleteWeeklyGoal(id);
        } else {
          res = await store.updateWeeklyGoal(id, {
            title: String(before.title),
            moduleId: (before.moduleId as string | null) ?? null,
            targetMinutes: (before.targetMinutes as number | null) ?? null,
          });
        }
        break;
      }
      case "weekly_goal_archived":
        res = await store.setWeeklyGoalArchived(String(before.goalId), Boolean(before.archived));
        break;
      case "boss_raid":
        res = await store.deleteBossRaid(String(before.raidId));
        break;
      case "boss_raid_edit":
        res = await store.updateBossRaid(String(before.raidId), {
          title: String(before.title),
          examDateMs: Number(before.examDateMs),
          targetMinutes: Number(before.targetMinutes),
        });
        break;
      case "boss_raid_archived":
        res = await store.setBossRaidArchived(String(before.raidId), Boolean(before.archived));
        break;
      case "habit_create":
        res = await store.deleteHabit(String(before.habitId));
        break;
      case "habit_edit":
        res = await store.updateHabit(String(before.habitId), {
          title: String(before.title),
          stat: before.stat as CoreStatKey,
          category: (before.category as string | null) ?? null,
        });
        break;
      case "habit_archived":
        res = await store.setHabitArchived(String(before.habitId), Boolean(before.archived));
        break;
      case "curriculum_module":
        res = await store.replaceModule(
          String(before.moduleId),
          before.module as CurriculumModule,
        );
        break;
      case "equip":
        res = await store.equipSlot(
          before.slot as "weapon" | "armor" | "artifact" | "shadow",
          (before.itemId as string | null) ?? null,
        );
        break;
      case "rename":
        res = await store.renameHunter((before.hunterName as string | null) ?? null);
        break;
      case "stats": {
        const afterObj = entry.after as Record<string, unknown>;
        const allocation = (afterObj.allocation ?? {}) as Partial<Record<CoreStatKey, number>>;
        res = await store.revertStatAllocation(allocation);
        break;
      }
      case "vault_meta":
        res = await store.updateVaultFile(String(before.fileId), {
          tags: before.tags as string[],
          moduleId: String(before.moduleId),
          category: before.category as VaultCategory,
        });
        break;
      case "vault_trash":
        res = await store.restoreVaultFile(String(before.fileId));
        break;
      case "reminder_create":
        res = await store.cancelCustomReminder(String(before.reminderId));
        break;
      case "reminder_cancel":
        res = Boolean(before.cancelled)
          ? await store.cancelCustomReminder(String(before.reminderId))
          : await store.restoreCustomReminder(String(before.reminderId));
        break;
    }
  }

  if (!res.ok) {
    return {
      ok: false,
      reason: "UNDO_FAILED",
      message: res.error ?? "Failed to apply inverse operation.",
    };
  }

  return {
    ok: true,
    updatedEntry: {
      ...entry,
      status: "undone",
      undoneAt: Math.floor(nowMs),
    },
    message: `Undone: ${entry.summary ?? entry.tool}.`,
  };
}
