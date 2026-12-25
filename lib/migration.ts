/**
 * Backup-first migration from v1 `hunterProfile` (AsyncStorage) to
 * versioned Save Schema v2 (`the_system_save_v2`).
 *
 * Guarantees:
 * - Raw v1 JSON is backed up verbatim and verified via readback strictly
 *   BEFORE any parsing, migration, or v2 write occurs.
 * - Original v1 key (`hunterProfile`) is left untouched for safe rollback.
 * - Total XP, gold (coins), and owned items survive; level & rank are
 *   recomputed deterministically from totalXP.
 * - Opening ledger entries record migrated balances with zero drift.
 */

import { computeLevelState } from "./balance";
import {
  isArmorId,
  isArtifactId,
  isEquipmentId,
  isLegendaryWeaponId,
  isShadowId,
  isSkillId,
  isStandardWeaponId,
  SHADOW_CATALOG,
  SKILL_CATALOG_BY_ID,
  type ArmorId,
  type ArtifactId,
  type EquipmentId,
  type LegendaryWeaponId,
  type ShadowId,
  type WeaponId,
} from "./catalog";
import { appendLedgerEntry, createLedgerEntry, type LedgerEntry } from "./ledger";
import {
  createDefaultSystemSaveV2,
  createZeroSkillLevels,
  parseTimestampMs,
  V1_BACKUP_STORAGE_KEY_PREFIX,
  V1_HUNTER_STORAGE_KEY,
  V1_LATEST_BACKUP_META_KEY,
  V2_CORRUPT_BACKUP_KEY_PREFIX,
  V2_SYSTEM_SAVE_STORAGE_KEY,
  validateSystemSaveV2,
  type BossTrophyV2,
  type SystemSaveV2,
  type V1BackupMetadata,
} from "./save-schema";

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem?(key: string): Promise<void>;
}

export type MigrationResult =
  | {
      status: "already_v2";
      save: SystemSaveV2;
      backupKey: null;
      warnings: string[];
    }
  | {
      status: "fresh_install";
      save: SystemSaveV2;
      backupKey: null;
      warnings: string[];
    }
  | {
      status: "migrated";
      save: SystemSaveV2;
      backupKey: string;
      warnings: string[];
    }
  | {
      status: "corrupt_v1_backed_up";
      backupKey: string;
      error: string;
      warnings: string[];
    };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asNonNegativeInt(value: unknown, fallback = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, Math.floor(value));
}

function computeByteLength(value: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(value).length;
  }
  return value.length;
}

function clampSkillLevel(skillId: keyof ReturnType<typeof createZeroSkillLevels>, value: unknown): number {
  const maxLevel = SKILL_CATALOG_BY_ID[skillId].maxLevel;
  const raw = asNonNegativeInt(value, 0);
  return Math.min(maxLevel, raw);
}

/**
 * Pure migration from a parsed v1 `HunterProfile` object into a validated
 * `SystemSaveV2` object.
 */
export function migrateV1ProfileToV2(
  rawV1: unknown,
  options?: { nowMs?: number; backupKey?: string | null },
): { save: SystemSaveV2; warnings: string[] } {
  if (!isPlainObject(rawV1)) {
    throw new Error("Cannot migrate v1 profile: input must be a plain object.");
  }

  const nowMs =
    options?.nowMs !== undefined && Number.isFinite(options.nowMs) && options.nowMs >= 0
      ? Math.floor(options.nowMs)
      : Date.now();
  const backupKey = options?.backupKey ?? null;
  const warnings: string[] = [];

  const totalXP = asNonNegativeInt(rawV1.totalXP, 0);
  const gold = asNonNegativeInt(rawV1.coins, 0);
  const levelState = computeLevelState(totalXP);

  // Equipment (standard)
  const ownedEquipmentSet = new Set<EquipmentId>();
  if (Array.isArray(rawV1.unlockedEquipment)) {
    for (const item of rawV1.unlockedEquipment) {
      if (isEquipmentId(item)) {
        ownedEquipmentSet.add(item);
      } else {
        warnings.push(`Unrecognized v1 equipment ID skipped: ${String(item)}`);
      }
    }
  }

  let v1EquippedWeapon: EquipmentId | null = null;
  if (rawV1.equippedWeapon != null && rawV1.equippedWeapon !== "") {
    if (isStandardWeaponId(rawV1.equippedWeapon)) {
      v1EquippedWeapon = rawV1.equippedWeapon;
      if (!ownedEquipmentSet.has(rawV1.equippedWeapon)) {
        ownedEquipmentSet.add(rawV1.equippedWeapon);
        warnings.push(
          `v1 equippedWeapon "${rawV1.equippedWeapon}" was missing from unlockedEquipment; added to ownedEquipmentIds.`,
        );
      }
    } else {
      warnings.push(`Unrecognized v1 equippedWeapon skipped: ${String(rawV1.equippedWeapon)}`);
    }
  }

  let equippedArmorId: ArmorId | null = null;
  if (rawV1.equippedArmor != null && rawV1.equippedArmor !== "") {
    if (isArmorId(rawV1.equippedArmor)) {
      equippedArmorId = rawV1.equippedArmor;
      if (!ownedEquipmentSet.has(rawV1.equippedArmor)) {
        ownedEquipmentSet.add(rawV1.equippedArmor);
        warnings.push(
          `v1 equippedArmor "${rawV1.equippedArmor}" was missing from unlockedEquipment; added to ownedEquipmentIds.`,
        );
      }
    } else {
      warnings.push(`Unrecognized v1 equippedArmor skipped: ${String(rawV1.equippedArmor)}`);
    }
  }

  let equippedArtifactId: ArtifactId | null = null;
  if (rawV1.equippedArtifact != null && rawV1.equippedArtifact !== "") {
    if (isArtifactId(rawV1.equippedArtifact)) {
      equippedArtifactId = rawV1.equippedArtifact;
      if (!ownedEquipmentSet.has(rawV1.equippedArtifact)) {
        ownedEquipmentSet.add(rawV1.equippedArtifact);
        warnings.push(
          `v1 equippedArtifact "${rawV1.equippedArtifact}" was missing from unlockedEquipment; added to ownedEquipmentIds.`,
        );
      }
    } else {
      warnings.push(`Unrecognized v1 equippedArtifact skipped: ${String(rawV1.equippedArtifact)}`);
    }
  }

  // Legendary weapons
  const ownedLegendarySet = new Set<LegendaryWeaponId>();
  if (Array.isArray(rawV1.legendaryWeapons)) {
    for (const weapon of rawV1.legendaryWeapons) {
      if (isLegendaryWeaponId(weapon)) {
        ownedLegendarySet.add(weapon);
      } else {
        warnings.push(`Unrecognized v1 legendary weapon ID skipped: ${String(weapon)}`);
      }
    }
  }

  let v1EquippedLegendary: LegendaryWeaponId | null = null;
  if (rawV1.equippedLegendary != null && rawV1.equippedLegendary !== "") {
    if (isLegendaryWeaponId(rawV1.equippedLegendary)) {
      v1EquippedLegendary = rawV1.equippedLegendary;
      if (!ownedLegendarySet.has(rawV1.equippedLegendary)) {
        ownedLegendarySet.add(rawV1.equippedLegendary);
        warnings.push(
          `v1 equippedLegendary "${rawV1.equippedLegendary}" was missing from legendaryWeapons; added to ownedLegendaryIds.`,
        );
      }
    } else {
      warnings.push(
        `Unrecognized v1 equippedLegendary skipped: ${String(rawV1.equippedLegendary)}`,
      );
    }
  }

  // Unified single weapon slot in v2: prefer legendary if both were equipped
  let equippedWeaponId: WeaponId | null = null;
  if (v1EquippedWeapon && v1EquippedLegendary) {
    equippedWeaponId = v1EquippedLegendary;
    warnings.push(
      `v1 had both equippedWeapon ("${v1EquippedWeapon}") and equippedLegendary ("${v1EquippedLegendary}"); equipped "${v1EquippedLegendary}" and preserved both in inventory.`,
    );
  } else {
    equippedWeaponId = v1EquippedLegendary ?? v1EquippedWeapon;
  }

  // Shadows
  const arisenShadowSet = new Set<ShadowId>();
  const shadowArisenAt: Partial<Record<ShadowId, number>> = {};
  if (Array.isArray(rawV1.shadowArmy)) {
    for (const entry of rawV1.shadowArmy) {
      if (!isPlainObject(entry)) {
        continue;
      }
      const id = entry.id;
      if (!isShadowId(id)) {
        warnings.push(`Unrecognized v1 shadow ID skipped: ${String(id)}`);
        continue;
      }
      if (entry.arisen === true) {
        arisenShadowSet.add(id);
        const parsedArisenAt = parseTimestampMs(entry.arisenAt);
        shadowArisenAt[id] = parsedArisenAt ?? nowMs;
      }
    }
  }

  // Order arisen shadows consistently in catalog order
  const arisenShadowIds: ShadowId[] = SHADOW_CATALOG.map((s) => s.id).filter((id) =>
    arisenShadowSet.has(id),
  );

  // v2 equips only one shadow at a time; pick highest-tier arisen shadow if multiple
  let equippedShadowId: ShadowId | null = null;
  if (arisenShadowIds.length === 1) {
    equippedShadowId = arisenShadowIds[0];
  } else if (arisenShadowIds.length > 1) {
    equippedShadowId = arisenShadowIds[arisenShadowIds.length - 1];
    warnings.push(
      `v1 had ${arisenShadowIds.length} arisen shadows (${arisenShadowIds.join(", ")}); equipped highest-tier "${equippedShadowId}" for single-slot v2 rule and kept all arisen shadows owned.`,
    );
  }

  // Skills
  const skills = createZeroSkillLevels();
  if (Array.isArray(rawV1.skills)) {
    for (const rawSkill of rawV1.skills) {
      if (!isPlainObject(rawSkill)) {
        continue;
      }
      if (isSkillId(rawSkill.id)) {
        skills[rawSkill.id] = clampSkillLevel(rawSkill.id, rawSkill.level);
      } else {
        warnings.push(`Unrecognized v1 skill ID skipped: ${String(rawSkill.id)}`);
      }
    }
  }
  const skillPoints = asNonNegativeInt(rawV1.skillPoints, 0);

  // Stats & progress
  const v1Stats = isPlainObject(rawV1.stats) ? rawV1.stats : {};
  const streak = asNonNegativeInt(rawV1.streak, 0);
  const bestStreak = Math.max(streak, asNonNegativeInt(v1Stats.bestStreak, 0));
  const lastStudyAt = parseTimestampMs(rawV1.lastStudyDate);
  const totalBossesDefeated = asNonNegativeInt(
    v1Stats.totalBossesDefeated,
    asNonNegativeInt(v1Stats.bossBattlesWon, 0),
  );
  const totalMissionsCompleted = asNonNegativeInt(v1Stats.totalMissions, 0);

  const bossTrophies: BossTrophyV2[] = [];
  if (Array.isArray(rawV1.bossTrophies)) {
    for (const rawTrophy of rawV1.bossTrophies) {
      if (!isPlainObject(rawTrophy)) continue;
      const id = typeof rawTrophy.id === "string" ? rawTrophy.id.trim() : "";
      const bossName =
        typeof rawTrophy.bossName === "string" ? rawTrophy.bossName.trim() : "";
      const defeatedAt = parseTimestampMs(rawTrophy.defeatedAt);
      if (!id || !bossName || defeatedAt === null) {
        warnings.push(`Incomplete v1 boss trophy skipped: ${id || "(missing id)"}`);
        continue;
      }
      bossTrophies.push({
        id,
        bossName,
        subject: typeof rawTrophy.subject === "string" ? rawTrophy.subject : "BAC",
        defeatedAt,
        timeTakenSeconds: asNonNegativeInt(rawTrophy.timeTakenSeconds, 0),
      });
    }
  }

  const achievements: string[] = Array.isArray(rawV1.achievements)
    ? Array.from(
        new Set(rawV1.achievements.filter((id): id is string => typeof id === "string" && id.trim().length > 0)),
      )
    : [];

  const tankPenaltySkipUsedAt = parseTimestampMs(
    rawV1.tankSkipWeek ?? rawV1.tankSkipMonth,
  );
  const shadowArmorSkipUsedAt = parseTimestampMs(rawV1.shadowArmorSkipWeek);

  // Ledger opening balances for exact auditability (zero drift)
  let ledger: LedgerEntry[] = [];
  if (totalXP > 0) {
    ledger = appendLedgerEntry(
      ledger,
      createLedgerEntry({
        id: "v1_opening_xp",
        currency: "xp",
        source: "v1_migration_opening",
        amount: totalXP,
        time: nowMs,
        note: "Opening XP balance migrated from v1 hunterProfile",
      }),
    );
  }
  if (gold > 0) {
    ledger = appendLedgerEntry(
      ledger,
      createLedgerEntry({
        id: "v1_opening_gold",
        currency: "gold",
        source: "v1_migration_opening",
        amount: gold,
        time: nowMs,
        note: "Opening gold balance migrated from v1 hunterProfile",
      }),
    );
  }

  const v1Rank = typeof rawV1.rank === "string" ? rawV1.rank : null;
  if (v1Rank && v1Rank !== levelState.rank) {
    warnings.push(
      `Rank recomputed from totalXP (${totalXP}): v1 "${v1Rank}" -> v2 level ${levelState.level} ("${levelState.rank}").`,
    );
  }

  const baseSave = createDefaultSystemSaveV2(nowMs);
  const save: SystemSaveV2 = {
    ...baseSave,
    migratedFromV1At: nowMs,
    player: {
      ...baseSave.player,
      totalXP,
      level: levelState.level,
      rank: levelState.rank,
      gold,
      streak,
      bestStreak,
      lastStudyAt,
    },
    inventory: {
      ...baseSave.inventory,
      ownedEquipmentIds: Array.from(ownedEquipmentSet),
      ownedLegendaryIds: Array.from(ownedLegendarySet),
      arisenShadowIds,
      shadowArisenAt,
      equippedWeaponId,
      equippedArmorId,
      equippedArtifactId,
      equippedShadowId,
      skills,
      skillPoints,
    },
    progress: {
      ...baseSave.progress,
      totalBossesDefeated,
      totalMissionsCompleted,
      bossTrophies,
      achievements,
      tankPenaltySkipUsedAt,
      shadowArmorSkipUsedAt,
    },
    ledger,
    legacyMeta: {
      v1Rank,
      v1BackupKey: backupKey,
      v1PenaltiesCount: asNonNegativeInt(rawV1.penalties, 0),
      v1EquippedWeapon,
      v1EquippedLegendary,
    },
  };

  const validation = validateSystemSaveV2(save);
  if (!validation.ok) {
    throw new Error(
      `Migrated v2 save failed schema validation: ${validation.errors.join("; ")}`,
    );
  }

  return { save: validation.data, warnings };
}

/**
 * Orchestrates idempotent, backup-first migration on a KeyValueStorage backend.
 * Throws if writing or verifying the v1 backup fails — never writes v2 without
 * a verified backup copy of v1.
 */
export async function migrateStorageFromV1(
  storage: KeyValueStorage,
  options?: { nowMs?: number },
): Promise<MigrationResult> {
  const nowMs =
    options?.nowMs !== undefined && Number.isFinite(options.nowMs) && options.nowMs >= 0
      ? Math.floor(options.nowMs)
      : Date.now();
  const warnings: string[] = [];

  // 1. Check if v2 save already exists
  const rawV2 = await storage.getItem(V2_SYSTEM_SAVE_STORAGE_KEY);
  if (rawV2 !== null && rawV2.trim().length > 0) {
    try {
      const parsedV2 = JSON.parse(rawV2) as unknown;
      const validation = validateSystemSaveV2(parsedV2);
      if (validation.ok) {
        return {
          status: "already_v2",
          save: validation.data,
          backupKey: null,
          warnings: [],
        };
      }
      const corruptKey = `${V2_CORRUPT_BACKUP_KEY_PREFIX}${nowMs}`;
      await storage.setItem(corruptKey, rawV2);
      warnings.push(
        `Existing v2 save failed validation (${validation.errors.join("; ")}); backed up to "${corruptKey}".`,
      );
    } catch (error) {
      const corruptKey = `${V2_CORRUPT_BACKUP_KEY_PREFIX}${nowMs}`;
      await storage.setItem(corruptKey, rawV2);
      warnings.push(
        `Existing v2 save could not be parsed (${error instanceof Error ? error.message : String(error)}); backed up to "${corruptKey}".`,
      );
    }
  }

  // 2. Check for v1 save
  const rawV1 = await storage.getItem(V1_HUNTER_STORAGE_KEY);
  if (rawV1 === null || rawV1.trim().length === 0) {
    const freshSave = createDefaultSystemSaveV2(nowMs);
    await storage.setItem(V2_SYSTEM_SAVE_STORAGE_KEY, JSON.stringify(freshSave));
    return {
      status: "fresh_install",
      save: freshSave,
      backupKey: null,
      warnings,
    };
  }

  // 3. Back up raw v1 verbatim and verify readback BEFORE parsing or writing v2
  const backupKey = `${V1_BACKUP_STORAGE_KEY_PREFIX}${nowMs}`;
  await storage.setItem(backupKey, rawV1);

  const backupMeta: V1BackupMetadata = {
    backupKey,
    sourceKey: V1_HUNTER_STORAGE_KEY,
    createdAt: nowMs,
    byteLength: computeByteLength(rawV1),
  };
  await storage.setItem(V1_LATEST_BACKUP_META_KEY, JSON.stringify(backupMeta));

  const readBack = await storage.getItem(backupKey);
  if (readBack !== rawV1) {
    throw new Error(
      `v1 backup verification failed for key "${backupKey}". Aborting migration; v2 save was NOT written.`,
    );
  }

  // 4. Parse raw v1
  let parsedV1: unknown;
  try {
    parsedV1 = JSON.parse(rawV1);
  } catch (error) {
    return {
      status: "corrupt_v1_backed_up",
      backupKey,
      error: error instanceof Error ? error.message : "Invalid JSON in v1 save.",
      warnings,
    };
  }

  if (!isPlainObject(parsedV1)) {
    return {
      status: "corrupt_v1_backed_up",
      backupKey,
      error: "v1 save JSON root must be a plain object.",
      warnings,
    };
  }

  // 5. Migrate & validate
  const migrated = migrateV1ProfileToV2(parsedV1, { nowMs, backupKey });
  const combinedWarnings = [...warnings, ...migrated.warnings];

  // 6. Write v2 save (leaving v1 `hunterProfile` untouched)
  await storage.setItem(V2_SYSTEM_SAVE_STORAGE_KEY, JSON.stringify(migrated.save));

  return {
    status: "migrated",
    save: migrated.save,
    backupKey,
    warnings: combinedWarnings,
  };
}

/**
 * Restores a previously created raw v1 backup into `hunterProfile`.
 */
export async function restoreV1Backup(
  storage: KeyValueStorage,
  backupKey?: string,
): Promise<{ ok: true; backupKey: string; rawV1: string } | { ok: false; error: string }> {
  let targetKey = backupKey;
  if (!targetKey) {
    const rawMeta = await storage.getItem(V1_LATEST_BACKUP_META_KEY);
    if (!rawMeta) {
      return { ok: false, error: "No v1 backup metadata found." };
    }
    try {
      const meta = JSON.parse(rawMeta) as Partial<V1BackupMetadata>;
      if (typeof meta.backupKey !== "string" || meta.backupKey.trim().length === 0) {
        return { ok: false, error: "Backup metadata is missing backupKey." };
      }
      targetKey = meta.backupKey;
    } catch {
      return { ok: false, error: "Backup metadata could not be parsed." };
    }
  }

  const rawBackup = await storage.getItem(targetKey);
  if (rawBackup === null) {
    return { ok: false, error: `Backup key "${targetKey}" not found.` };
  }

  await storage.setItem(V1_HUNTER_STORAGE_KEY, rawBackup);
  return { ok: true, backupKey: targetKey, rawV1: rawBackup };
}
