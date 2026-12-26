/**
 * Zod v4 tool definitions for THE SYSTEM Architect using Vercel AI SDK v7
 * (`tool` with `inputSchema`).
 *
 * Security guarantee (SPEC-v2 §8.1):
 * - No tool completes quests/habits, logs study, buys items, arises shadows,
 *   or modifies XP, gold, level, rank, or the ledger.
 * - File-taint gate: any mutation during a turn with an attached file MUST
 *   stage a confirmation proposal even in "autonomy" mode.
 */

import { tool } from "ai";
import { z } from "zod";

import {
  executePlannedToolMutation,
  planToolMutation,
  resolveToolExecutionPolicy,
  type ArchitectAuditEntry,
  type ArchitectLiveStore,
  type ArchitectToolName,
  type ArchitectToolProposal,
} from "./architect-audit";
import { buildCompactSystemStateSummary } from "./architect-state-summary";
import type { ArchitectMode } from "./settings-model";
import { filterVaultFiles, VAULT_CATEGORIES } from "./vault-model";

const StatEnum = z.enum(["INT", "WIS", "VIT", "AGI", "PER"]);
const UnitEnum = z.enum(["UEF", "UEM", "UED", "UET"]);
const EvalKeyEnum = z.enum(["exam", "test", "td", "tp"]);
const VaultCategoryEnum = z.enum(VAULT_CATEGORIES);

function makeAuditId(prefix: string, nowMs: number): string {
  return `${prefix}_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export type ToolLifecycleCallbacks = {
  onStageProposal?: (proposal: ArchitectToolProposal, auditEntry: ArchitectAuditEntry) => void;
  onRecordAudit?: (auditEntry: ArchitectAuditEntry) => void;
  onToolEvent?: (event: {
    tool: ArchitectToolName;
    status: "executed" | "staged" | "error";
    summary: string;
  }) => void;
};

async function handleWriteTool(
  toolName: ArchitectToolName,
  rawArgs: Record<string, unknown>,
  deps: {
    store: ArchitectLiveStore;
    mode: ArchitectMode;
    hasAttachedFile: boolean;
  } & ToolLifecycleCallbacks,
) {
  const nowMs = deps.store.getNowMs();
  const plan = planToolMutation(deps.store, toolName, rawArgs);
  if (!plan.ok) {
    deps.onToolEvent?.({ tool: toolName, status: "error", summary: plan.error });
    return {
      ok: false,
      status: "rejected_invalid",
      error: plan.error,
    };
  }

  const policy = resolveToolExecutionPolicy({
    tool: toolName,
    args: rawArgs,
    mode: deps.mode,
    hasAttachedFile: deps.hasAttachedFile,
  });

  const auditId = makeAuditId("aud", nowMs);

  if (policy.requiresConfirmation) {
    const proposalId = makeAuditId("prop", nowMs);
    const auditEntry: ArchitectAuditEntry = {
      id: auditId,
      time: nowMs,
      tool: toolName,
      args: rawArgs,
      before: plan.before,
      after: plan.after,
      source: "architect_confirm",
      status: "pending",
      undoneAt: null,
      summary: plan.summary,
    };
    const proposal: ArchitectToolProposal = {
      proposalId,
      auditId,
      createdAt: nowMs,
      tool: toolName,
      args: plan.normalizedArgs,
      permission: policy.permission,
      destructive: plan.destructive,
      fileTainted: policy.reason === "file_taint",
      summary: plan.summary,
      diffRows: plan.diffRows,
      before: plan.before,
      after: plan.after,
    };
    deps.onStageProposal?.(proposal, auditEntry);
    deps.onToolEvent?.({
      tool: toolName,
      status: "staged",
      summary: `Pending confirmation: ${plan.summary}`,
    });
    return {
      ok: true,
      status: "awaiting_user_confirmation",
      reason: policy.reason,
      proposalId,
      summary: plan.summary,
      note: "Proposed to the user. Do not claim this change is applied yet.",
    };
  }

  const exec = await executePlannedToolMutation(
    deps.store,
    toolName,
    plan.normalizedArgs,
  );
  if (!exec.ok) {
    const failedEntry: ArchitectAuditEntry = {
      id: auditId,
      time: nowMs,
      tool: toolName,
      args: rawArgs,
      before: plan.before,
      after: plan.after,
      source: "architect_autonomy",
      status: "failed",
      undoneAt: null,
      summary: plan.summary,
      error: exec.error,
    };
    deps.onRecordAudit?.(failedEntry);
    deps.onToolEvent?.({ tool: toolName, status: "error", summary: exec.error });
    return { ok: false, status: "failed", error: exec.error };
  }

  const appliedEntry: ArchitectAuditEntry = {
    id: auditId,
    time: nowMs,
    tool: toolName,
    args: rawArgs,
    before: plan.before,
    after: plan.after,
    source: "architect_autonomy",
    status: "applied",
    undoneAt: null,
    summary: plan.summary,
  };
  deps.onRecordAudit?.(appliedEntry);
  deps.onToolEvent?.({
    tool: toolName,
    status: "executed",
    summary: `Applied (autonomy): ${plan.summary}`,
  });
  return {
    ok: true,
    status: "applied",
    auditId,
    summary: plan.summary,
  };
}

export function createArchitectTools(
  deps: {
    store: ArchitectLiveStore;
    mode: ArchitectMode;
    hasAttachedFile: boolean;
  } & ToolLifecycleCallbacks,
) {
  return {
    readSystemState: tool({
      description:
        "Read a compact summary of today's progress, level, rank, gold, active quests, habits, boss raids, S1 modules, vault counts, custom reminders, and Gatekeeper app-lock status. Free read-only tool.",
      inputSchema: z.object({
        focus: z
          .enum(["all", "today", "quests", "curriculum", "vault", "reminders"])
          .optional()
          .describe("Optional section focus; defaults to all."),
      }),
      execute: async () => {
        const summary = buildCompactSystemStateSummary({
          save: deps.store.getSave(),
          questsState: deps.store.getQuestsState(),
          semester: deps.store.getSemester(),
          weeklyMinutesByModule: deps.store.getWeeklyMinutesByModule(),
          vaultFiles: deps.store.getVaultFiles(),
          customReminders: deps.store.getCustomReminders(),
          gatekeeper: deps.store.getGatekeeperState?.() ?? null,
          nowMs: deps.store.getNowMs(),
          tz: deps.store.getTz(),
        });
        deps.onToolEvent?.({
          tool: "readSystemState",
          status: "executed",
          summary: "Read compact system summary",
        });
        return summary;
      },
    }),

    manageQuests: tool({
      description:
        "Create, edit, or archive weekly goals and exam boss raids, or update the daily study target minutes. CANNOT complete quests or grant XP/gold.",
      inputSchema: z.object({
        operation: z.enum([
          "set_daily_target",
          "create_goal",
          "edit_goal",
          "archive_goal",
          "create_raid",
          "edit_raid",
          "archive_raid",
        ]),
        goalId: z.string().optional(),
        raidId: z.string().optional(),
        title: z.string().optional(),
        moduleId: z.string().nullable().optional(),
        targetMinutes: z.number().int().positive().nullable().optional(),
        examDateIso: z
          .string()
          .optional()
          .describe("Future ISO date/datetime for create_raid or edit_raid."),
      }),
      execute: async (input) =>
        handleWriteTool("manageQuests", input as Record<string, unknown>, deps),
    }),

    manageHabits: tool({
      description:
        "Create, edit, or archive daily habits (and their linked stat). CANNOT mark habits completed or grant rewards.",
      inputSchema: z.object({
        operation: z.enum(["create", "edit", "archive"]),
        habitId: z.string().optional(),
        title: z.string().optional(),
        stat: StatEnum.optional(),
        category: z.string().nullable().optional(),
      }),
      execute: async (input) =>
        handleWriteTool("manageHabits", input as Record<string, unknown>, deps),
    }),

    manageCurriculum: tool({
      description:
        "Propose edits to S1 curriculum modules (chapters, grades /20, evaluation weights, coefficient, credits, unitType). Always requires user confirmation.",
      inputSchema: z.object({
        operation: z.enum([
          "add_chapter",
          "toggle_chapter",
          "set_grade",
          "set_weights",
          "set_meta",
        ]),
        moduleId: z.string(),
        chapterId: z.string().optional(),
        title: z.string().optional(),
        done: z.boolean().optional(),
        evalKey: EvalKeyEnum.optional(),
        grade: z.number().min(0).max(20).nullable().optional(),
        evaluation: z
          .array(
            z.object({
              key: EvalKeyEnum,
              weight: z.number().positive(),
            }),
          )
          .optional(),
        coefficient: z.number().positive().nullable().optional(),
        credits: z.number().positive().nullable().optional(),
        unitType: UnitEnum.nullable().optional(),
      }),
      execute: async (input) =>
        handleWriteTool("manageCurriculum", input as Record<string, unknown>, deps),
    }),

    manageHunterState: tool({
      description:
        "Propose equipping owned weapon/armor/artifact or arisen shadow, renaming the hunter, or allocating unspent stat points. Always requires user confirmation. CANNOT edit XP, gold, level, or rank.",
      inputSchema: z.object({
        operation: z.enum(["equip", "rename", "propose_stats"]),
        slot: z.enum(["weapon", "armor", "artifact", "shadow"]).optional(),
        itemId: z.string().nullable().optional(),
        hunterName: z.string().max(40).nullable().optional(),
        allocation: z
          .object({
            INT: z.number().int().min(0).optional(),
            WIS: z.number().int().min(0).optional(),
            VIT: z.number().int().min(0).optional(),
            AGI: z.number().int().min(0).optional(),
            PER: z.number().int().min(0).optional(),
          })
          .optional(),
      }),
      execute: async (input) =>
        handleWriteTool("manageHunterState", input as Record<string, unknown>, deps),
    }),

    manageSpaceVault: tool({
      description:
        "List, tag, move, or move a SPACE vault file to .trash. Listing is free; trash always requires user confirmation.",
      inputSchema: z.object({
        operation: z.enum(["list", "tag", "move", "trash"]),
        fileId: z.string().optional(),
        moduleId: z.string().optional(),
        category: VaultCategoryEnum.optional(),
        query: z.string().optional(),
        tags: z.array(z.string()).optional(),
      }),
      execute: async (input) => {
        if (input.operation === "list") {
          const matches = filterVaultFiles(deps.store.getVaultFiles(), {
            moduleId: input.moduleId ?? null,
            category: input.category ?? null,
            query: input.query,
          }).slice(0, 40);
          deps.onToolEvent?.({
            tool: "manageSpaceVault",
            status: "executed",
            summary: `Listed ${matches.length} vault file(s)`,
          });
          return {
            ok: true,
            files: matches.map((f) => ({
              id: f.id,
              name: f.name,
              moduleId: f.moduleId,
              category: f.category,
              tags: f.tags,
              bytes: f.bytes,
            })),
          };
        }
        return handleWriteTool(
          "manageSpaceVault",
          input as Record<string, unknown>,
          deps,
        );
      },
    }),

    scheduleSystemNotification: tool({
      description:
        "Create or cancel a local reminder within THE SYSTEM's rolling 48 h notification scheduler. Respects quiet hours.",
      inputSchema: z.object({
        operation: z.enum(["create", "cancel"]),
        reminderId: z.string().optional(),
        title: z.string().max(100).optional(),
        body: z.string().max(240).optional(),
        triggerAtIso: z
          .string()
          .optional()
          .describe("Future ISO timestamp for the local reminder."),
      }),
      execute: async (input) =>
        handleWriteTool(
          "scheduleSystemNotification",
          input as Record<string, unknown>,
          deps,
        ),
    }),

    resolveGatekeeperPass: tool({
      description:
        "Resolve a blocked app PASS request with deterministic Gatekeeper rules. 'pass' ALWAYS requires user confirmation and enforces diminishing durations (10->5->3 min), escalating cooldowns, hard daily ceilings, and gold/XP/micro-quest cost — AI CANNOT waive them. 'hold' records that the Hunter chose to stay locked.",
      inputSchema: z.object({
        decision: z.enum(["pass", "hold"]),
        packageName: z.string().min(1),
        requestedMinutes: z.number().int().positive().max(15).optional(),
        reason: z.string().max(160).optional(),
      }),
      execute: async (input) => {
        if (input.decision === "hold" && deps.store.recordGatekeeperHold) {
          await deps.store.recordGatekeeperHold(input.packageName);
          deps.onToolEvent?.({
            tool: "resolveGatekeeperPass",
            status: "executed",
            summary: `HOLD recorded for ${input.packageName}`,
          });
          return {
            ok: true,
            status: "hold_enforced",
            packageName: input.packageName,
            note: "App remains blocked. Guide the Hunter back to their active quest.",
          };
        }
        return handleWriteTool(
          "resolveGatekeeperPass",
          input as Record<string, unknown>,
          deps,
        );
      },
    }),
  };
}
