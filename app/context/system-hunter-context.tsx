import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";

import { SYSTEM_TIMINGS } from "@/constants/system-tokens";
import {
  computeLevelState,
  GOLD_REWARDS,
  XP_REWARDS,
  type LevelState,
} from "@/lib/balance";
import {
  ENEMY_CATALOG_BY_ID,
  type ArmorId,
  type ArtifactId,
  type ConsumableId,
  type EquipmentCategory,
  type EquipmentId,
  type LegendaryWeaponId,
  type ShadowCatalogEntry,
  type ShadowId,
  type ShopItemEntry,
  type SkillId,
  type WeaponId,
} from "@/lib/catalog";
import {
  cancelGateNotification,
  scheduleGateEndNotification,
  scheduleRedGateBreakEndNotification,
} from "@/lib/gate-notifications";
import { migrateStorageFromV1 } from "@/lib/migration";
import {
  getLastSyncAt,
  pullSave,
  scheduleSupabasePush,
} from "@/lib/supabase-sync";
import {
  addCustomReward,
  allocateStatPoints,
  ariseShadow,
  claimDailyQuestSet,
  claimHabit,
  claimWeeklyQuest,
  completeActiveGate,
  createBossRaid,
  equipArmor,
  equipArtifact,
  equipShadow,
  equipWeapon,
  evaluateDailyRollover,
  evaluateExpiredRaids,
  evaluateGateReturn,
  failActiveGate,
  getEquippedArmor,
  getEquippedArtifact,
  getEquippedShadow,
  getEquippedWeapon,
  ignorePenaltyQuest,
  isRedGateDuration,
  logManualStudySession,
  markGateBackgrounded,
  purchaseCustomReward,
  purchaseShopItem,
  removeBossRaid,
  removeCustomReward,
  renameHunter,
  resumeGate,
  retreatActiveGate,
  revertStatAllocation,
  setBossRaidArchived,
  startGate,
  startRedGateBreak,
  triggerMissedDailyQuestSetPenalty,
  updateActiveGateNotificationIds,
  updateBossRaid,
  upgradeSkill,
  type AriseShadowResult,
  type GatePhasePercent,
  type PenaltySkipSource,
  type PurchaseShopItemResult,
  type StudySessionResult,
  type TriggerPenaltyResult,
} from "@/lib/rules-engine";
import {
  V2_SYSTEM_SAVE_STORAGE_KEY,
  type ActiveGateState,
  type CoreStatKey,
  type CustomReward,
  type GatekeeperSaveState,
  type StudySessionType,
  type SystemSaveV2,
} from "@/lib/save-schema";
import { getGatekeeperState } from "@/lib/gatekeeper-rules";
import {
  computeWeeklyMinutesByModule,
  NHSAST_S1_SEED_SEMESTER,
  S1_CURRICULUM_STORAGE_KEY,
  sanitizeCurriculumSemester,
  type CurriculumSemester,
} from "@/lib/university-s1-curriculum";
import { TIME_CONSTANTS } from "@/lib/balance";

export type SystemHunterStatus = "loading" | "ready" | "error";

export type StrictModeFailureInfo = {
  gate: ActiveGateState;
  awayMs: number;
  failedAt: number;
};

export type GateStartInput = {
  durationMinutes: number;
  moduleId?: string;
  subject: string;
  sessionType: StudySessionType;
  strictMode?: boolean;
  keepScreenOn?: boolean;
  isPenaltyGate?: boolean;
  isStemOverride?: boolean | null;
};

export type GateCompleteOutcome =
  | ({
      ok: true;
      mode: "complete" | "retreat";
      penaltyResolved: boolean;
      raidGoldAwarded: number;
      clearedRaidTitles: string[];
      studiedMinutes: number;
    } & StudySessionResult)
  | { ok: false; error: string };

export type ManualStudyInput = {
  sourceId?: string;
  startedAt: number;
  endedAt: number;
  sessionType: StudySessionType;
  moduleId?: string;
  subject: string;
  isStem?: boolean;
  primaryStat?: CoreStatKey;
  secondaryStat?: CoreStatKey;
};

export type WeeklyGoalRewardOutcome =
  | {
      ok: true;
      xpGranted: number;
      goldGranted: number;
      skillPointsGranted: number;
      leveledUp: boolean;
      newLevel: number;
      newRank: string;
    }
  | { ok: false; error: string };

export type DailyPrepClaimOutcome =
  | {
      ok: true;
      xpGranted: number;
      goldGranted: number;
      skillPointsGranted: number;
      leveledUp: boolean;
      newLevel: number;
      newRank: string;
    }
  | { ok: false; error: string };

export type HabitClaimOutcome =
  | {
      ok: true;
      xpGranted: number;
      goldGranted: number;
      stat: CoreStatKey;
      leveledUp: boolean;
      newLevel: number;
      newRank: string;
    }
  | { ok: false; error: string };

type SystemHunterContextValue = {
  status: SystemHunterStatus;
  errorMessage: string | null;
  backupKey: string | null;
  save: SystemSaveV2 | null;
  levelState: LevelState | null;
  equippedWeapon: ShopItemEntry<EquipmentId | LegendaryWeaponId, EquipmentCategory> | null;
  equippedArmor: ShopItemEntry<EquipmentId | LegendaryWeaponId, EquipmentCategory> | null;
  equippedArtifact: ShopItemEntry<EquipmentId | LegendaryWeaponId, EquipmentCategory> | null;
  equippedShadow: ShadowCatalogEntry | null;
  semester: CurriculumSemester;
  weeklyMinutesByModule: Record<string, number>;
  migrationWarnings: string[];
  lastStrictModeFailure: StrictModeFailureInfo | null;
  clearStrictModeFailure: () => void;
  pendingAutoCompleteGateId: string | null;
  clearPendingAutoCompleteGate: () => void;
  allocateStats: (pending: Partial<Record<CoreStatKey, number>>) => {
    ok: boolean;
    error?: string;
  };
  getHunterSnapshot: () => {
    save: SystemSaveV2 | null;
    semester: CurriculumSemester;
    weeklyMinutesByModule: Record<string, number>;
  };
  renameHunterProfile: (
    nextName: string | null,
  ) => Promise<{ ok: true; hunterName: string | undefined } | { ok: false; error: string }>;
  revertAllocatedStats: (
    allocation: Partial<Record<CoreStatKey, number>>,
  ) => Promise<{ ok: true; pointsReturned: number } | { ok: false; error: string }>;
  updateExamBossRaid: (
    raidId: string,
    patch: { title?: string; examDateMs?: number; targetMinutes?: number },
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  setExamBossRaidArchived: (
    raidId: string,
    archived: boolean,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  deleteExamBossRaid: (
    raidId: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  startGateSession: (
    input: GateStartInput,
  ) => Promise<{ ok: true; gate: ActiveGateState } | { ok: false; error: string }>;
  startRedGateBreakSession: (
    phasePercent: GatePhasePercent,
  ) => Promise<{ ok: true; gate: ActiveGateState } | { ok: false; error: string }>;
  resumeGateSession: () => Promise<
    { ok: true; gate: ActiveGateState } | { ok: false; error: string }
  >;
  completeGateSession: () => Promise<GateCompleteOutcome>;
  retreatGateSession: () => Promise<GateCompleteOutcome>;
  failGateSession: () => Promise<{ ok: boolean; error?: string }>;
  recordManualStudy: (
    input: ManualStudyInput,
  ) => Promise<
    | ({ ok: true } & StudySessionResult)
    | { ok: false; reason: string; error: string }
  >;
  claimDailyHabit: (input: {
    habitId: string;
    habitCategory?: string;
    linkedStat?: CoreStatKey;
  }) => Promise<HabitClaimOutcome>;
  claimDailyPrepSet: () => Promise<DailyPrepClaimOutcome>;
  claimWeeklyGoalReward: (input: {
    sourceId: string;
    title: string;
    moduleId?: string;
    isStem?: boolean;
  }) => Promise<WeeklyGoalRewardOutcome>;
  createExamBossRaid: (input: {
    id?: string;
    moduleId: string;
    moduleName: string;
    title?: string;
    examDateMs: number;
    targetMinutes: number;
  }) => Promise<{ ok: true; raidId: string } | { ok: false; error: string }>;
  resolvePenaltyByIgnoring: () => Promise<
    | {
        ok: true;
        skipped: boolean;
        skipSource: PenaltySkipSource | null;
        goldCharged: number;
      }
    | { ok: false; error: string }
  >;
  triggerPenaltyIfMissed: (nowMs?: number) => Promise<TriggerPenaltyResult | null>;
  purchaseShopCatalogItem: (
    itemId: EquipmentId | LegendaryWeaponId | ConsumableId,
    options: { idempotencyKey: string; autoEquip?: boolean },
  ) => Promise<PurchaseShopItemResult | { ok: false; reason: string; error: string }>;
  ariseShadowSoldier: (
    shadowId: ShadowId,
    options: { idempotencyKey: string; autoEquip?: boolean },
  ) => Promise<AriseShadowResult | { ok: false; reason: string; error: string }>;
  equipWeaponSlot: (
    weaponId: WeaponId | null,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  equipArmorSlot: (
    armorId: ArmorId | null,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  equipArtifactSlot: (
    artifactId: ArtifactId | null,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  equipShadowSlot: (
    shadowId: ShadowId | null,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  upgradeHunterSkill: (
    skillId: SkillId,
  ) => Promise<
    | { ok: true; skillId: SkillId; newLevel: number; spSpent: number }
    | { ok: false; error: string }
  >;
  createCustomReward: (input: {
    name: string;
    cost: number;
  }) => Promise<{ ok: true; reward: CustomReward } | { ok: false; error: string }>;
  deleteCustomReward: (
    rewardId: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  redeemCustomReward: (
    rewardId: string,
    idempotencyKey: string,
  ) => Promise<
    | { ok: true; reward: CustomReward; goldSpent: number }
    | { ok: false; reason: string; error: string; shortfall?: number }
  >;
  updateSemester: (
    updater: (prev: CurriculumSemester) => CurriculumSemester,
  ) => Promise<void>;
  applyRestoredSaveAndSemester: (
    nextSave: SystemSaveV2,
    nextSemester: CurriculumSemester,
  ) => Promise<void>;
  updateGatekeeperSave: (
    updater: (
      currentGatekeeper: GatekeeperSaveState,
      currentSave: SystemSaveV2,
    ) => { gatekeeper: GatekeeperSaveState; nextSave?: SystemSaveV2 } | null,
  ) => Promise<SystemSaveV2 | null>;
  reloadSave: () => Promise<void>;
};

const SystemHunterContext = createContext<SystemHunterContextValue | null>(null);

function getDeviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

function getTzContext() {
  return { timeZone: getDeviceTimeZone() };
}

function parseCurriculum(raw: string | null): CurriculumSemester {
  if (!raw) {
    return NHSAST_S1_SEED_SEMESTER;
  }
  try {
    return sanitizeCurriculumSemester(JSON.parse(raw));
  } catch {
    return NHSAST_S1_SEED_SEMESTER;
  }
}

function generateId(prefix: string, nowMs: number): string {
  return `${prefix}_${nowMs}_${Math.random().toString(36).slice(2, 8)}`;
}

export function SystemHunterProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SystemHunterStatus>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [backupKey, setBackupKey] = useState<string | null>(null);
  const [save, setSave] = useState<SystemSaveV2 | null>(null);
  const [semester, setSemester] = useState<CurriculumSemester>(NHSAST_S1_SEED_SEMESTER);
  const [migrationWarnings, setMigrationWarnings] = useState<string[]>([]);
  const [lastStrictModeFailure, setLastStrictModeFailure] =
    useState<StrictModeFailureInfo | null>(null);
  const [pendingAutoCompleteGateId, setPendingAutoCompleteGateId] = useState<
    string | null
  >(null);

  const saveRef = useRef<SystemSaveV2 | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyRef = useRef(false);
  const completingGateIdRef = useRef<string | null>(null);
  const inFlightTxRef = useRef<Set<string>>(new Set());
  const semesterRef = useRef<CurriculumSemester>(NHSAST_S1_SEED_SEMESTER);
  const appStateRef = useRef(AppState.currentState);

  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  useEffect(() => {
    semesterRef.current = semester;
  }, [semester]);

  const flushSave = useCallback(async () => {
    if (!dirtyRef.current || !saveRef.current) {
      return;
    }
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    dirtyRef.current = false;
    try {
      await AsyncStorage.setItem(
        V2_SYSTEM_SAVE_STORAGE_KEY,
        JSON.stringify(saveRef.current),
      );
      scheduleSupabasePush(saveRef.current);
    } catch {
      dirtyRef.current = true;
    }
  }, []);

  const flushSaveImmediate = useCallback(async (nextSave: SystemSaveV2) => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    saveRef.current = nextSave;
    setSave(nextSave);
    dirtyRef.current = false;
    try {
      await AsyncStorage.setItem(
        V2_SYSTEM_SAVE_STORAGE_KEY,
        JSON.stringify(nextSave),
      );
      scheduleSupabasePush(nextSave);
    } catch {
      dirtyRef.current = true;
    }
  }, []);

  const scheduleSave = useCallback(() => {
    dirtyRef.current = true;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void flushSave();
    }, SYSTEM_TIMINGS.saveDebounceMs);
  }, [flushSave]);

  const applyRolloversAndGateReturn = useCallback(
    (
      current: SystemSaveV2,
      nowMs: number,
    ): {
      next: SystemSaveV2;
      changed: boolean;
      gateFailed: StrictModeFailureInfo | null;
      autoCompleteGateId: string | null;
      clearedNotificationIds: Array<string | null | undefined>;
    } => {
      const tz = getTzContext();
      const rollover = evaluateDailyRollover(current, nowMs, tz);
      const raids = evaluateExpiredRaids(rollover.save, nowMs);
      const gateReturn = evaluateGateReturn(raids.save, nowMs);

      const changed =
        rollover.save !== current ||
        raids.missedRaidIds.length > 0 ||
        gateReturn.save !== raids.save;

      let gateFailed: StrictModeFailureInfo | null = null;
      let autoCompleteGateId: string | null = null;
      const clearedNotificationIds: Array<string | null | undefined> = [];

      if (gateReturn.status === "failed") {
        clearedNotificationIds.push(
          gateReturn.failedGate.notificationId,
          gateReturn.failedGate.breakNotificationId,
        );
        gateFailed = {
          gate: gateReturn.failedGate,
          awayMs: gateReturn.awayMs,
          failedAt: nowMs,
        };
      } else if (
        gateReturn.status === "ready_to_complete" &&
        gateReturn.save.activeGate
      ) {
        autoCompleteGateId = gateReturn.save.activeGate.id;
      }

      return {
        next: gateReturn.save,
        changed,
        gateFailed,
        autoCompleteGateId,
        clearedNotificationIds,
      };
    },
    [],
  );

  const reloadSave = useCallback(async () => {
    setStatus("loading");
    setErrorMessage(null);
    setBackupKey(null);
    try {
      const nowMs = Date.now();
      const [migration, rawCurriculum] = await Promise.all([
        migrateStorageFromV1(AsyncStorage, { nowMs }),
        AsyncStorage.getItem(S1_CURRICULUM_STORAGE_KEY),
      ]);

      setSemester(parseCurriculum(rawCurriculum));

      if (migration.status === "corrupt_v1_backed_up") {
        setBackupKey(migration.backupKey);
        setMigrationWarnings(migration.warnings);
        setErrorMessage(
          `Existing v1 save could not be parsed and was backed up safely to "${migration.backupKey}". ${migration.error}`,
        );
        setSave(null);
        setStatus("error");
        return;
      }

      const evaluated = applyRolloversAndGateReturn(migration.save, nowMs);
      setMigrationWarnings(migration.warnings);

      if (evaluated.clearedNotificationIds.length > 0) {
        for (const id of evaluated.clearedNotificationIds) {
          void cancelGateNotification(id);
        }
      }

      if (evaluated.gateFailed) {
        setLastStrictModeFailure(evaluated.gateFailed);
        setPendingAutoCompleteGateId(null);
      } else if (evaluated.autoCompleteGateId) {
        setPendingAutoCompleteGateId(evaluated.autoCompleteGateId);
      } else {
        setPendingAutoCompleteGateId(null);
      }

      if (evaluated.changed) {
        await flushSaveImmediate(evaluated.next);
      } else {
        saveRef.current = evaluated.next;
        setSave(evaluated.next);
      }
      setStatus("ready");
    } catch (error) {
      setSave(null);
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to load THE SYSTEM save data.",
      );
      setStatus("error");
    }
  }, [applyRolloversAndGateReturn, flushSaveImmediate]);

  useEffect(() => {
    void reloadSave();
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, [reloadSave]);

  // Zero polling: handle Strict Mode background timestamp + foreground recovery + flush.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      const current = saveRef.current;

      if (nextState === "active") {
        if (!current) {
          return;
        }
        const evaluated = applyRolloversAndGateReturn(current, Date.now());
        if (evaluated.clearedNotificationIds.length > 0) {
          for (const id of evaluated.clearedNotificationIds) {
            void cancelGateNotification(id);
          }
        }
        if (evaluated.gateFailed) {
          setLastStrictModeFailure(evaluated.gateFailed);
          setPendingAutoCompleteGateId(null);
        } else if (evaluated.autoCompleteGateId) {
          setPendingAutoCompleteGateId(evaluated.autoCompleteGateId);
        }
        if (evaluated.changed) {
          void flushSaveImmediate(evaluated.next);
        }
      } else if (prevState === "active") {
        if (current?.activeGate?.strictMode && current.activeGate.pausedAt === null) {
          const marked = markGateBackgrounded(current, Date.now());
          if (marked.changed) {
            void flushSaveImmediate(marked.save);
            return;
          }
        }
        void flushSave();
      }
    });
    return () => sub.remove();
  }, [applyRolloversAndGateReturn, flushSave, flushSaveImmediate]);

  const clearStrictModeFailure = useCallback(() => {
    setLastStrictModeFailure(null);
  }, []);

  const clearPendingAutoCompleteGate = useCallback(() => {
    setPendingAutoCompleteGateId(null);
  }, []);

  const allocateStats = useCallback(
    (pending: Partial<Record<CoreStatKey, number>>): { ok: boolean; error?: string } => {
      const current = saveRef.current;
      if (!current) {
        return { ok: false, error: "Save data is not ready." };
      }

      const entries = (Object.entries(pending) as [CoreStatKey, number][]).filter(
        ([, amount]) => typeof amount === "number" && amount > 0,
      );
      if (entries.length === 0) {
        return { ok: false, error: "Select at least one stat point to allocate." };
      }

      let working = current;
      const nowMs = Date.now();
      for (const [stat, count] of entries) {
        const res = allocateStatPoints(working, stat, count, nowMs);
        if (!res.ok) {
          return {
            ok: false,
            error:
              res.reason === "INSUFFICIENT_STAT_POINTS"
                ? "Not enough unspent stat points."
                : "Invalid stat allocation amount.",
          };
        }
        working = res.save;
      }

      saveRef.current = working;
      setSave(working);
      scheduleSave();
      return { ok: true };
    },
    [scheduleSave],
  );

  const getHunterSnapshot = useCallback(() => {
    const currentSave = saveRef.current;
    const currentSemester = semesterRef.current;
    return {
      save: currentSave,
      semester: currentSemester,
      weeklyMinutesByModule: computeWeeklyMinutesByModule(
        currentSave?.recordedSessions,
        currentSemester.modules,
        Date.now(),
        getTzContext(),
      ),
    };
  }, []);

  const renameHunterProfile = useCallback(
    async (
      nextName: string | null,
    ): Promise<{ ok: true; hunterName: string | undefined } | { ok: false; error: string }> => {
      const current = saveRef.current;
      if (!current) return { ok: false, error: "Save data is not ready." };
      const res = renameHunter(current, nextName, Date.now());
      if (!res.ok) return { ok: false, error: "Hunter name must be 1–40 characters." };
      await flushSaveImmediate(res.save);
      return { ok: true, hunterName: res.hunterName };
    },
    [flushSaveImmediate],
  );

  const revertAllocatedStats = useCallback(
    async (
      allocation: Partial<Record<CoreStatKey, number>>,
    ): Promise<{ ok: true; pointsReturned: number } | { ok: false; error: string }> => {
      const current = saveRef.current;
      if (!current) return { ok: false, error: "Save data is not ready." };
      const res = revertStatAllocation(current, allocation, Date.now());
      if (!res.ok) {
        return {
          ok: false,
          error:
            res.reason === "INSUFFICIENT_ALLOCATED_STATS"
              ? "Cannot revert stats below current values."
              : "Invalid stat reversion amount.",
        };
      }
      await flushSaveImmediate(res.save);
      return { ok: true, pointsReturned: res.pointsReturned };
    },
    [flushSaveImmediate],
  );

  const updateExamBossRaid = useCallback(
    async (
      raidId: string,
      patch: { title?: string; examDateMs?: number; targetMinutes?: number },
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      const current = saveRef.current;
      if (!current) return { ok: false, error: "Save data is not ready." };
      const res = updateBossRaid(current, raidId, patch, Date.now());
      if (!res.ok) {
        return { ok: false, error: `Could not update raid (${res.reason}).` };
      }
      await flushSaveImmediate(res.save);
      return { ok: true };
    },
    [flushSaveImmediate],
  );

  const setExamBossRaidArchived = useCallback(
    async (
      raidId: string,
      archived: boolean,
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      const current = saveRef.current;
      if (!current) return { ok: false, error: "Save data is not ready." };
      const res = setBossRaidArchived(current, raidId, archived, Date.now());
      if (!res.ok) return { ok: false, error: "Boss raid not found." };
      await flushSaveImmediate(res.save);
      return { ok: true };
    },
    [flushSaveImmediate],
  );

  const deleteExamBossRaid = useCallback(
    async (raidId: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      const current = saveRef.current;
      if (!current) return { ok: false, error: "Save data is not ready." };
      const res = removeBossRaid(current, raidId, Date.now());
      if (!res.ok) {
        return {
          ok: false,
          error:
            res.reason === "CANNOT_REMOVE_DAMAGED_OR_SETTLED"
              ? "Cannot remove a raid that already has progress or is settled."
              : "Boss raid not found.",
        };
      }
      await flushSaveImmediate(res.save);
      return { ok: true };
    },
    [flushSaveImmediate],
  );

  const startGateSession = useCallback(
    async (
      input: GateStartInput,
    ): Promise<{ ok: true; gate: ActiveGateState } | { ok: false; error: string }> => {
      const current = saveRef.current;
      if (!current) {
        return { ok: false, error: "Save data is not ready." };
      }
      const nowMs = Date.now();
      const gateId = generateId("gate", nowMs);
      const started = startGate(
        current,
        {
          id: gateId,
          durationMinutes: input.durationMinutes,
          moduleId: input.moduleId,
          subject: input.subject.trim() || "General",
          sessionType: input.sessionType,
          strictMode: Boolean(input.strictMode),
          keepScreenOn: Boolean(input.keepScreenOn),
          isPenaltyGate: Boolean(input.isPenaltyGate),
          isStemOverride: input.isStemOverride,
        },
        nowMs,
      );
      if (!started.ok) {
        return {
          ok: false,
          error:
            started.reason === "GATE_ALREADY_ACTIVE"
              ? "A gate is already active."
              : "Invalid gate duration.",
        };
      }

      completingGateIdRef.current = null;
      setPendingAutoCompleteGateId(null);
      setLastStrictModeFailure(null);
      await flushSaveImmediate(started.save);

      // Schedule local notification without blocking gate entry.
      const enemyName = ENEMY_CATALOG_BY_ID[started.gate.enemyId].name;
      const notificationId = await scheduleGateEndNotification({
        gateId: started.gate.id,
        subject: started.gate.subject,
        enemyName,
        endsAtMs: started.gate.endsAt,
        isRedGate: isRedGateDuration(input.durationMinutes),
      });
      if (
        notificationId &&
        saveRef.current?.activeGate?.id === started.gate.id
      ) {
        const withNotif = updateActiveGateNotificationIds(
          saveRef.current,
          { notificationId },
          Date.now(),
        );
        await flushSaveImmediate(withNotif);
        return { ok: true, gate: withNotif.activeGate! };
      }

      return { ok: true, gate: started.gate };
    },
    [flushSaveImmediate],
  );

  const startRedGateBreakSession = useCallback(
    async (
      phasePercent: GatePhasePercent,
    ): Promise<{ ok: true; gate: ActiveGateState } | { ok: false; error: string }> => {
      const current = saveRef.current;
      if (!current?.activeGate) {
        return { ok: false, error: "No active gate." };
      }
      const nowMs = Date.now();
      const prevGateNotif = current.activeGate.notificationId;
      const res = startRedGateBreak(current, phasePercent, nowMs);
      if (!res.ok) {
        return { ok: false, error: `Break unavailable (${res.reason}).` };
      }

      await flushSaveImmediate(res.save);
      await cancelGateNotification(prevGateNotif);

      const breakNotificationId = await scheduleRedGateBreakEndNotification({
        gateId: res.gate.id,
        subject: res.gate.subject,
        breakEndsAtMs: res.breakEndsAt,
      });
      if (saveRef.current?.activeGate?.id === res.gate.id) {
        const updated = updateActiveGateNotificationIds(
          saveRef.current,
          { notificationId: null, breakNotificationId },
          Date.now(),
        );
        await flushSaveImmediate(updated);
        return { ok: true, gate: updated.activeGate! };
      }

      return { ok: true, gate: res.gate };
    },
    [flushSaveImmediate],
  );

  const resumeGateSession = useCallback(async (): Promise<
    { ok: true; gate: ActiveGateState } | { ok: false; error: string }
  > => {
    const current = saveRef.current;
    if (!current?.activeGate) {
      return { ok: false, error: "No active gate." };
    }
    const nowMs = Date.now();
    const prevBreakNotif = current.activeGate.breakNotificationId;
    const prevGateNotif = current.activeGate.notificationId;
    const res = resumeGate(current, nowMs);
    if (!res.ok) {
      return { ok: false, error: "Gate is not currently on break." };
    }

    await flushSaveImmediate(res.save);
    await cancelGateNotification(prevBreakNotif);
    await cancelGateNotification(prevGateNotif);

    const enemyName = ENEMY_CATALOG_BY_ID[res.gate.enemyId].name;
    const notificationId = await scheduleGateEndNotification({
      gateId: res.gate.id,
      subject: res.gate.subject,
      enemyName,
      endsAtMs: res.gate.endsAt,
      isRedGate: isRedGateDuration(res.gate.durationMs / TIME_CONSTANTS.msPerMinute),
    });
    if (saveRef.current?.activeGate?.id === res.gate.id) {
      const updated = updateActiveGateNotificationIds(
        saveRef.current,
        { notificationId, breakNotificationId: null },
        Date.now(),
      );
      await flushSaveImmediate(updated);
      return { ok: true, gate: updated.activeGate! };
    }
    return { ok: true, gate: res.gate };
  }, [flushSaveImmediate]);

  const completeGateSession = useCallback(async (): Promise<GateCompleteOutcome> => {
    const current = saveRef.current;
    if (!current?.activeGate) {
      return { ok: false, error: "No active gate to complete." };
    }
    const gateId = current.activeGate.id;
    if (completingGateIdRef.current === gateId) {
      return { ok: false, error: "Gate reward is already being claimed." };
    }
    completingGateIdRef.current = gateId;

    try {
      const prevNotif = current.activeGate.notificationId;
      const prevBreakNotif = current.activeGate.breakNotificationId;
      const res = completeActiveGate(current, Date.now(), getTzContext());
      if (!res.ok) {
        return {
          ok: false,
          error:
            res.reason === "GATE_NOT_FINISHED"
              ? "Gate timer has not finished yet."
              : res.reason === "DUPLICATE_SOURCE_ID"
                ? "Reward already claimed for this gate."
                : "No active gate found.",
        };
      }

      setPendingAutoCompleteGateId(null);
      await flushSaveImmediate(res.save);
      await cancelGateNotification(prevNotif);
      await cancelGateNotification(prevBreakNotif);

      return {
        ...res,
        mode: "complete",
        raidGoldAwarded: res.raidResult.goldAwarded,
        clearedRaidTitles: res.raidResult.clearedRaids.map((r) => r.title),
        studiedMinutes: Math.floor(res.xpBreakdown.minutes),
      };
    } finally {
      completingGateIdRef.current = null;
    }
  }, [flushSaveImmediate]);

  const retreatGateSession = useCallback(async (): Promise<GateCompleteOutcome> => {
    const current = saveRef.current;
    if (!current?.activeGate) {
      return { ok: false, error: "No active gate to retreat from." };
    }
    const gateId = current.activeGate.id;
    if (completingGateIdRef.current === gateId) {
      return { ok: false, error: "Gate is already closing." };
    }
    completingGateIdRef.current = gateId;

    try {
      const prevNotif = current.activeGate.notificationId;
      const prevBreakNotif = current.activeGate.breakNotificationId;
      const res = retreatActiveGate(current, Date.now(), getTzContext());
      if (!res.ok) {
        return {
          ok: false,
          error:
            res.reason === "DUPLICATE_SOURCE_ID"
              ? "Gate already resolved."
              : "No active gate found.",
        };
      }

      setPendingAutoCompleteGateId(null);
      await flushSaveImmediate(res.save);
      await cancelGateNotification(prevNotif);
      await cancelGateNotification(prevBreakNotif);

      return {
        ...res,
        mode: "retreat",
        penaltyResolved: false,
        raidGoldAwarded: res.raidResult.goldAwarded,
        clearedRaidTitles: res.raidResult.clearedRaids.map((r) => r.title),
        studiedMinutes: res.studiedMinutes,
      };
    } finally {
      completingGateIdRef.current = null;
    }
  }, [flushSaveImmediate]);

  const failGateSession = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    const current = saveRef.current;
    if (!current?.activeGate) {
      return { ok: false, error: "No active gate." };
    }
    const prevNotif = current.activeGate.notificationId;
    const prevBreakNotif = current.activeGate.breakNotificationId;
    const failed = failActiveGate(current, Date.now());
    if (!failed.ok) {
      return { ok: false, error: "No active gate." };
    }
    setPendingAutoCompleteGateId(null);
    await flushSaveImmediate(failed.save);
    await cancelGateNotification(prevNotif);
    await cancelGateNotification(prevBreakNotif);
    return { ok: true };
  }, [flushSaveImmediate]);

  const recordManualStudy = useCallback(
    async (
      input: ManualStudyInput,
    ): Promise<
      | ({ ok: true } & StudySessionResult)
      | { ok: false; reason: string; error: string }
    > => {
      const current = saveRef.current;
      if (!current) {
        return { ok: false, reason: "NOT_READY", error: "Save data is not ready." };
      }
      const nowMs = Date.now();
      const sourceId = input.sourceId?.trim() || generateId("manual", nowMs);
      const res = logManualStudySession(
        current,
        {
          sourceId,
          startedAt: input.startedAt,
          endedAt: input.endedAt,
          sessionType: input.sessionType,
          moduleId: input.moduleId,
          subject: input.subject.trim() || "General",
          isStem: input.isStem,
          primaryStat: input.primaryStat,
          secondaryStat: input.secondaryStat,
        },
        nowMs,
        getTzContext(),
      );

      if (!res.ok) {
        let error = "Unable to log study session.";
        switch (res.reason) {
          case "FUTURE_TIMESTAMP":
            error = "Future study times are rejected. Move the end time to now or earlier.";
            break;
          case "OVERLAPPING_SESSION":
            error = "This time window overlaps an existing logged session or active gate.";
            break;
          case "INVALID_TIME_RANGE":
            error = "End time must be after start time.";
            break;
          case "ZERO_DURATION":
            error = "Session must be at least 1 minute long.";
            break;
          case "DUPLICATE_SOURCE_ID":
            error = "This study session was already recorded.";
            break;
        }
        return { ok: false, reason: res.reason, error };
      }

      await flushSaveImmediate(res.save);
      return res;
    },
    [flushSaveImmediate],
  );

  const claimDailyHabit = useCallback(
    async (input: {
      habitId: string;
      habitCategory?: string;
      linkedStat?: CoreStatKey;
    }): Promise<HabitClaimOutcome> => {
      const current = saveRef.current;
      if (!current) {
        return { ok: false, error: "Save data is not ready." };
      }
      const res = claimHabit(current, input, Date.now(), getTzContext());
      if (!res.ok) {
        return {
          ok: false,
          error:
            res.reason === "ALREADY_CLAIMED_TODAY"
              ? "Habit already completed today."
              : "Unable to complete habit.",
        };
      }
      await flushSaveImmediate(res.save);
      return {
        ok: true,
        xpGranted: res.xpGrant.xpGranted,
        goldGranted: res.goldGrant.goldGranted,
        stat: res.stat,
        leveledUp: res.xpGrant.levelsGained > 0,
        newLevel: res.xpGrant.newLevel,
        newRank: res.xpGrant.newRank,
      };
    },
    [flushSaveImmediate],
  );

  const claimDailyPrepSet = useCallback(async (): Promise<DailyPrepClaimOutcome> => {
    const current = saveRef.current;
    if (!current) {
      return { ok: false, error: "Save data is not ready." };
    }
    const res = claimDailyQuestSet(current, Date.now(), getTzContext());
    if (!res.ok) {
      return {
        ok: false,
        error:
          res.reason === "ALREADY_CLAIMED_TODAY"
            ? "Daily quest set already claimed today."
            : "Daily quest set reward already recorded.",
      };
    }
    await flushSaveImmediate(res.save);
    return {
      ok: true,
      xpGranted: res.xpGrant.xpGranted,
      goldGranted: res.goldGrant.goldGranted,
      skillPointsGranted: res.rewards.skillPoints,
      leveledUp: res.xpGrant.levelsGained > 0 || res.streakResult.levelsGained > 0,
      newLevel: res.save.player.level,
      newRank: res.save.player.rank,
    };
  }, [flushSaveImmediate]);

  const claimWeeklyGoalReward = useCallback(
    async (input: {
      sourceId: string;
      title: string;
      moduleId?: string;
      isStem?: boolean;
    }): Promise<WeeklyGoalRewardOutcome> => {
      const current = saveRef.current;
      if (!current) {
        return { ok: false, error: "Save data is not ready." };
      }
      const res = claimWeeklyQuest(
        current,
        {
          sourceId: input.sourceId,
          refId: input.sourceId,
          baseXP: XP_REWARDS.weeklyGoal,
          baseGold: GOLD_REWARDS.weeklyGoal,
          subject: input.title,
          isStem: input.isStem,
        },
        Date.now(),
        getTzContext(),
      );
      if (!res.ok) {
        return {
          ok: false,
          error:
            res.reason === "DUPLICATE_SOURCE_ID"
              ? "Weekly goal reward was already claimed."
              : "Invalid weekly goal reward ID.",
        };
      }
      await flushSaveImmediate(res.save);
      return {
        ok: true,
        xpGranted: res.xpGrant.xpGranted,
        goldGranted: res.goldGrant.goldGranted,
        skillPointsGranted: res.skillPointsGranted,
        leveledUp: res.xpGrant.levelsGained > 0,
        newLevel: res.xpGrant.newLevel,
        newRank: res.xpGrant.newRank,
      };
    },
    [flushSaveImmediate],
  );

  const createExamBossRaid = useCallback(
    async (input: {
      id?: string;
      moduleId: string;
      moduleName: string;
      title?: string;
      examDateMs: number;
      targetMinutes: number;
    }): Promise<{ ok: true; raidId: string } | { ok: false; error: string }> => {
      const current = saveRef.current;
      if (!current) {
        return { ok: false, error: "Save data is not ready." };
      }
      const nowMs = Date.now();
      const id = input.id?.trim() || generateId("raid", nowMs);
      const res = createBossRaid(current, { ...input, id }, nowMs);
      if (!res.ok) {
        let error = "Unable to create exam raid.";
        if (res.reason === "INVALID_EXAM_DATE") {
          error = "Exam date must be in the future.";
        } else if (res.reason === "INVALID_TARGET_MINUTES") {
          error = "Target study minutes must be a positive whole number.";
        } else if (res.reason === "INVALID_MODULE") {
          error = "Select a valid module.";
        }
        return { ok: false, error };
      }
      await flushSaveImmediate(res.save);
      return { ok: true, raidId: res.raid.id };
    },
    [flushSaveImmediate],
  );

  const resolvePenaltyByIgnoring = useCallback(async () => {
    const current = saveRef.current;
    if (!current) {
      return { ok: false as const, error: "Save data is not ready." };
    }
    const res = ignorePenaltyQuest(current, Date.now(), getTzContext());
    if (!res.ok) {
      return { ok: false as const, error: "No active penalty quest." };
    }
    await flushSaveImmediate(res.save);
    return {
      ok: true as const,
      skipped: res.skipped,
      skipSource: res.skipSource,
      goldCharged: res.goldCharged,
    };
  }, [flushSaveImmediate]);

  const triggerPenaltyIfMissed = useCallback(
    async (nowMs: number = Date.now()): Promise<TriggerPenaltyResult | null> => {
      const current = saveRef.current;
      if (!current) {
        return null;
      }
      const res = triggerMissedDailyQuestSetPenalty(current, nowMs, getTzContext());
      if (res.save !== current) {
        await flushSaveImmediate(res.save);
      }
      return res;
    },
    [flushSaveImmediate],
  );

  // ── ARSENAL: Shop, Shadows, Equipment, Skills, Custom Rewards ───────────

  const purchaseShopCatalogItem = useCallback(
    async (
      itemId: EquipmentId | LegendaryWeaponId | ConsumableId,
      options: { idempotencyKey: string; autoEquip?: boolean },
    ): Promise<PurchaseShopItemResult | { ok: false; reason: string; error: string }> => {
      const key = options.idempotencyKey.trim();
      if (!key) {
        return { ok: false, reason: "INVALID_KEY", error: "Missing transaction key." };
      }
      if (inFlightTxRef.current.has(key)) {
        return { ok: false, reason: "DUPLICATE_TRANSACTION", error: "Purchase already processing." };
      }
      const current = saveRef.current;
      if (!current) {
        return { ok: false, reason: "NOT_READY", error: "Save data is not ready." };
      }

      inFlightTxRef.current.add(key);
      try {
        const res = purchaseShopItem(current, itemId, Date.now(), {
          autoEquip: options.autoEquip,
          idempotencyKey: key,
        });
        if (!res.ok) {
          return res;
        }
        // Update ref synchronously BEFORE async storage write so rapid double-taps see the new state.
        await flushSaveImmediate(res.save);
        return res;
      } finally {
        inFlightTxRef.current.delete(key);
      }
    },
    [flushSaveImmediate],
  );

  const ariseShadowSoldier = useCallback(
    async (
      shadowId: ShadowId,
      options: { idempotencyKey: string; autoEquip?: boolean },
    ): Promise<AriseShadowResult | { ok: false; reason: string; error: string }> => {
      const key = options.idempotencyKey.trim();
      if (!key) {
        return { ok: false, reason: "INVALID_KEY", error: "Missing transaction key." };
      }
      if (inFlightTxRef.current.has(key)) {
        return { ok: false, reason: "DUPLICATE_TRANSACTION", error: "Arise already processing." };
      }
      const current = saveRef.current;
      if (!current) {
        return { ok: false, reason: "NOT_READY", error: "Save data is not ready." };
      }

      inFlightTxRef.current.add(key);
      try {
        const res = ariseShadow(current, shadowId, Date.now(), {
          autoEquip: options.autoEquip,
          idempotencyKey: key,
        });
        if (!res.ok) {
          return res;
        }
        await flushSaveImmediate(res.save);
        return res;
      } finally {
        inFlightTxRef.current.delete(key);
      }
    },
    [flushSaveImmediate],
  );

  const equipWeaponSlot = useCallback(
    async (weaponId: WeaponId | null): Promise<{ ok: true } | { ok: false; error: string }> => {
      const current = saveRef.current;
      if (!current) return { ok: false, error: "Save data is not ready." };
      const res = equipWeapon(current, weaponId, Date.now());
      if (!res.ok) {
        return {
          ok: false,
          error: res.reason === "NOT_OWNED" ? "You do not own this weapon." : "Invalid weapon.",
        };
      }
      await flushSaveImmediate(res.save);
      return { ok: true };
    },
    [flushSaveImmediate],
  );

  const equipArmorSlot = useCallback(
    async (armorId: ArmorId | null): Promise<{ ok: true } | { ok: false; error: string }> => {
      const current = saveRef.current;
      if (!current) return { ok: false, error: "Save data is not ready." };
      const res = equipArmor(current, armorId, Date.now());
      if (!res.ok) {
        return {
          ok: false,
          error: res.reason === "NOT_OWNED" ? "You do not own this armor." : "Invalid armor.",
        };
      }
      await flushSaveImmediate(res.save);
      return { ok: true };
    },
    [flushSaveImmediate],
  );

  const equipArtifactSlot = useCallback(
    async (artifactId: ArtifactId | null): Promise<{ ok: true } | { ok: false; error: string }> => {
      const current = saveRef.current;
      if (!current) return { ok: false, error: "Save data is not ready." };
      const res = equipArtifact(current, artifactId, Date.now());
      if (!res.ok) {
        return {
          ok: false,
          error: res.reason === "NOT_OWNED" ? "You do not own this artifact." : "Invalid artifact.",
        };
      }
      await flushSaveImmediate(res.save);
      return { ok: true };
    },
    [flushSaveImmediate],
  );

  const equipShadowSlot = useCallback(
    async (shadowId: ShadowId | null): Promise<{ ok: true } | { ok: false; error: string }> => {
      const current = saveRef.current;
      if (!current) return { ok: false, error: "Save data is not ready." };
      const res = equipShadow(current, shadowId, Date.now());
      if (!res.ok) {
        return {
          ok: false,
          error: res.reason === "NOT_ARISEN" ? "Shadow is not arisen yet." : "Invalid shadow.",
        };
      }
      await flushSaveImmediate(res.save);
      return { ok: true };
    },
    [flushSaveImmediate],
  );

  const upgradeHunterSkill = useCallback(
    async (
      skillId: SkillId,
    ): Promise<
      | { ok: true; skillId: SkillId; newLevel: number; spSpent: number }
      | { ok: false; error: string }
    > => {
      const current = saveRef.current;
      if (!current) return { ok: false, error: "Save data is not ready." };
      const res = upgradeSkill(current, skillId, Date.now());
      if (!res.ok) {
        return {
          ok: false,
          error:
            res.reason === "MAX_LEVEL_REACHED"
              ? "Skill is already at max level."
              : `Need ${res.required ?? 0} SP (have ${res.available ?? 0}).`,
        };
      }
      await flushSaveImmediate(res.save);
      return {
        ok: true,
        skillId: res.skillId,
        newLevel: res.newLevel,
        spSpent: res.spSpent,
      };
    },
    [flushSaveImmediate],
  );

  const createCustomReward = useCallback(
    async (input: {
      name: string;
      cost: number;
    }): Promise<{ ok: true; reward: CustomReward } | { ok: false; error: string }> => {
      const current = saveRef.current;
      if (!current) return { ok: false, error: "Save data is not ready." };
      const nowMs = Date.now();
      const id = generateId("rew", nowMs);
      const res = addCustomReward(current, { id, name: input.name, cost: input.cost }, nowMs);
      if (!res.ok) {
        return {
          ok: false,
          error:
            res.reason === "INVALID_NAME"
              ? "Reward name is required."
              : res.reason === "INVALID_COST"
                ? "Price must be a whole number of gold (0 or higher)."
                : "Could not add reward.",
        };
      }
      await flushSaveImmediate(res.save);
      return { ok: true, reward: res.reward };
    },
    [flushSaveImmediate],
  );

  const deleteCustomReward = useCallback(
    async (rewardId: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      const current = saveRef.current;
      if (!current) return { ok: false, error: "Save data is not ready." };
      const res = removeCustomReward(current, rewardId, Date.now());
      if (!res.ok) return { ok: false, error: "Reward not found." };
      await flushSaveImmediate(res.save);
      return { ok: true };
    },
    [flushSaveImmediate],
  );

  const redeemCustomReward = useCallback(
    async (
      rewardId: string,
      idempotencyKey: string,
    ): Promise<
      | { ok: true; reward: CustomReward; goldSpent: number }
      | { ok: false; reason: string; error: string; shortfall?: number }
    > => {
      const key = idempotencyKey.trim();
      if (!key) {
        return { ok: false, reason: "INVALID_KEY", error: "Missing transaction key." };
      }
      if (inFlightTxRef.current.has(key)) {
        return { ok: false, reason: "DUPLICATE_TRANSACTION", error: "Redeem already processing." };
      }
      const current = saveRef.current;
      if (!current) {
        return { ok: false, reason: "NOT_READY", error: "Save data is not ready." };
      }
      inFlightTxRef.current.add(key);
      try {
        const res = purchaseCustomReward(current, rewardId, Date.now(), {
          idempotencyKey: key,
        });
        if (!res.ok) {
          return {
            ok: false,
            reason: res.reason,
            shortfall: res.shortfall,
            error:
              res.reason === "INSUFFICIENT_GOLD"
                ? `You need ${(res.shortfall ?? 0).toLocaleString()} more gold.`
                : res.reason === "DUPLICATE_TRANSACTION"
                  ? "Reward already redeemed for this confirmation."
                  : "Reward not found.",
          };
        }
        await flushSaveImmediate(res.save);
        return { ok: true, reward: res.reward, goldSpent: res.goldSpent };
      } finally {
        inFlightTxRef.current.delete(key);
      }
    },
    [flushSaveImmediate],
  );

  const updateSemester = useCallback(
    async (updater: (prev: CurriculumSemester) => CurriculumSemester): Promise<void> => {
      const next = sanitizeCurriculumSemester(updater(semesterRef.current));
      semesterRef.current = next;
      setSemester(next);
      try {
        await AsyncStorage.setItem(S1_CURRICULUM_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Keep state in memory if storage write fails temporarily.
      }
    },
    [],
  );

  const applyRestoredSaveAndSemester = useCallback(
    async (nextSave: SystemSaveV2, nextSemester: CurriculumSemester): Promise<void> => {
      const cleanSemester = sanitizeCurriculumSemester(nextSemester);
      semesterRef.current = cleanSemester;
      setSemester(cleanSemester);
      setPendingAutoCompleteGateId(null);
      setLastStrictModeFailure(null);
      await flushSaveImmediate(nextSave);
      await AsyncStorage.setItem(
        S1_CURRICULUM_STORAGE_KEY,
        JSON.stringify(cleanSemester),
      );
      setStatus("ready");
      setErrorMessage(null);
    },
    [flushSaveImmediate],
  );

  const updateGatekeeperSave = useCallback(
    async (
      updater: (
        currentGatekeeper: GatekeeperSaveState,
        currentSave: SystemSaveV2,
      ) => { gatekeeper: GatekeeperSaveState; nextSave?: SystemSaveV2 } | null,
    ): Promise<SystemSaveV2 | null> => {
      const current = saveRef.current;
      if (!current) {
        return null;
      }
      const nowMs = Date.now();
      const currentGk = getGatekeeperState(current, nowMs, getTzContext());
      const res = updater(currentGk, current);
      if (!res) {
        return current;
      }
      const base = res.nextSave ?? current;
      const merged: SystemSaveV2 = {
        ...base,
        gatekeeper: {
          ...res.gatekeeper,
          updatedAt: nowMs,
        },
        updatedAt: nowMs,
      };
      await flushSaveImmediate(merged);
      return merged;
    },
    [flushSaveImmediate],
  );

  const autoPullDoneRef = useRef(false);
  useEffect(() => {
    if (status !== "ready" || !save || autoPullDoneRef.current) {
      return;
    }
    autoPullDoneRef.current = true;
    const localAtStart = save;
    void (async () => {
      try {
        const lastSyncAt = await getLastSyncAt();
        const remote = await pullSave();
        if (
          remote &&
          remote.updatedAt > lastSyncAt &&
          !dirtyRef.current &&
          saveRef.current === localAtStart &&
          JSON.stringify(remote.save) !== JSON.stringify(localAtStart)
        ) {
          await applyRestoredSaveAndSemester(remote.save, semesterRef.current);
        }
      } catch {
        // No key / offline / no remote row yet: keep local save.
      }
    })();
    // Run once when the save first becomes ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const levelState = useMemo(
    () => (save ? computeLevelState(save.player.totalXP) : null),
    [save],
  );
  const equippedWeapon = useMemo(() => (save ? getEquippedWeapon(save) : null), [save]);
  const equippedArmor = useMemo(() => (save ? getEquippedArmor(save) : null), [save]);
  const equippedArtifact = useMemo(
    () => (save ? getEquippedArtifact(save) : null),
    [save],
  );
  const equippedShadow = useMemo(() => (save ? getEquippedShadow(save) : null), [save]);
  const weeklyMinutesByModule = useMemo(
    () =>
      computeWeeklyMinutesByModule(
        save?.recordedSessions,
        semester.modules,
        Date.now(),
        getTzContext(),
      ),
    [save?.recordedSessions, semester.modules],
  );

  const value = useMemo<SystemHunterContextValue>(
    () => ({
      status,
      errorMessage,
      backupKey,
      save,
      levelState,
      equippedWeapon,
      equippedArmor,
      equippedArtifact,
      equippedShadow,
      semester,
      weeklyMinutesByModule,
      migrationWarnings,
      lastStrictModeFailure,
      clearStrictModeFailure,
      pendingAutoCompleteGateId,
      clearPendingAutoCompleteGate,
      allocateStats,
      getHunterSnapshot,
      renameHunterProfile,
      revertAllocatedStats,
      updateExamBossRaid,
      setExamBossRaidArchived,
      deleteExamBossRaid,
      startGateSession,
      startRedGateBreakSession,
      resumeGateSession,
      completeGateSession,
      retreatGateSession,
      failGateSession,
      recordManualStudy,
      claimDailyHabit,
      claimDailyPrepSet,
      claimWeeklyGoalReward,
      createExamBossRaid,
      resolvePenaltyByIgnoring,
      triggerPenaltyIfMissed,
      purchaseShopCatalogItem,
      ariseShadowSoldier,
      equipWeaponSlot,
      equipArmorSlot,
      equipArtifactSlot,
      equipShadowSlot,
      upgradeHunterSkill,
      createCustomReward,
      deleteCustomReward,
      redeemCustomReward,
      updateSemester,
      applyRestoredSaveAndSemester,
      updateGatekeeperSave,
      reloadSave,
    }),
    [
      status,
      errorMessage,
      backupKey,
      save,
      levelState,
      equippedWeapon,
      equippedArmor,
      equippedArtifact,
      equippedShadow,
      semester,
      weeklyMinutesByModule,
      migrationWarnings,
      lastStrictModeFailure,
      clearStrictModeFailure,
      pendingAutoCompleteGateId,
      clearPendingAutoCompleteGate,
      allocateStats,
      getHunterSnapshot,
      renameHunterProfile,
      revertAllocatedStats,
      updateExamBossRaid,
      setExamBossRaidArchived,
      deleteExamBossRaid,
      startGateSession,
      startRedGateBreakSession,
      resumeGateSession,
      completeGateSession,
      retreatGateSession,
      failGateSession,
      recordManualStudy,
      claimDailyHabit,
      claimDailyPrepSet,
      claimWeeklyGoalReward,
      createExamBossRaid,
      resolvePenaltyByIgnoring,
      triggerPenaltyIfMissed,
      purchaseShopCatalogItem,
      ariseShadowSoldier,
      equipWeaponSlot,
      equipArmorSlot,
      equipArtifactSlot,
      equipShadowSlot,
      upgradeHunterSkill,
      createCustomReward,
      deleteCustomReward,
      redeemCustomReward,
      updateSemester,
      applyRestoredSaveAndSemester,
      updateGatekeeperSave,
      reloadSave,
    ],
  );

  return (
    <SystemHunterContext.Provider value={value}>
      {children}
    </SystemHunterContext.Provider>
  );
}

export function useSystemHunter(): SystemHunterContextValue {
  const ctx = useContext(SystemHunterContext);
  if (!ctx) {
    throw new Error("useSystemHunter must be used within SystemHunterProvider");
  }
  return ctx;
}
