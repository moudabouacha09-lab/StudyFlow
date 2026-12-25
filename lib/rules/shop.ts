/**
 * Pure shop, shadow arising, single-slot equipment, custom rewards, and
 * save-level ledger undo transitions for THE SYSTEM (StudyFlow v2).
 */

import { computeLevelState, CONSUMABLE_BALANCE } from "../balance";
import {
  CONSUMABLE_CATALOG_BY_ID,
  isArmorId,
  isArtifactId,
  isConsumableId,
  isEquipmentId,
  isLegendaryWeaponId,
  isShadowId,
  isWeaponId,
  SHADOW_CATALOG,
  SHADOW_CATALOG_BY_ID,
  SHOP_CATALOG_BY_ID,
  type ArmorId,
  type ArtifactId,
  type ConsumableId,
  type EquipmentId,
  type LegendaryWeaponId,
  type ShadowId,
  type WeaponId,
} from "../catalog";
import { undoLedgerEntry, type UndoLedgerResult } from "../ledger";
import type { CustomReward, SystemSaveV2 } from "../save-schema";
import { applyGoldSpend } from "./progression";
import { assertValidTimestamp } from "./time";

export type PurchaseShopItemFailureReason =
  | "UNKNOWN_ITEM"
  | "ALREADY_OWNED"
  | "INSUFFICIENT_GOLD"
  | "DUPLICATE_TRANSACTION"
  | "MAX_STREAK_SHIELDS_HELD";

export type PurchaseShopItemResult =
  | {
      ok: true;
      save: SystemSaveV2;
      itemId: EquipmentId | LegendaryWeaponId | ConsumableId;
      goldSpent: number;
    }
  | {
      ok: false;
      reason: PurchaseShopItemFailureReason;
      cost?: number;
      availableGold?: number;
      shortfall?: number;
      maxHeld?: number;
      currentHeld?: number;
    };

export function purchaseShopItem(
  save: SystemSaveV2,
  itemId: EquipmentId | LegendaryWeaponId | ConsumableId,
  nowMs: number,
  options?: { autoEquip?: boolean; idempotencyKey?: string },
): PurchaseShopItemResult {
  const safeNow = assertValidTimestamp(nowMs);

  if (
    options?.idempotencyKey &&
    save.ledger.some((entry) => entry.id === options.idempotencyKey)
  ) {
    return { ok: false, reason: "DUPLICATE_TRANSACTION" };
  }

  // Consumables
  if (isConsumableId(itemId)) {
    const entry = CONSUMABLE_CATALOG_BY_ID[itemId];
    for (const effect of entry.effects) {
      if (effect.type === "streak_shield") {
        const maxHeld = CONSUMABLE_BALANCE.streak_shield.maxHeld;
        if (save.player.streakShields + effect.charges > maxHeld) {
          return {
            ok: false,
            reason: "MAX_STREAK_SHIELDS_HELD",
            maxHeld,
            currentHeld: save.player.streakShields,
          };
        }
      }
    }

    const spend = applyGoldSpend(save, entry.cost, "shop_purchase", safeNow, {
      refId: itemId,
      note: `Purchased ${entry.name}`,
      idempotencyKey: options?.idempotencyKey,
    });
    if (!spend.ok) {
      return {
        ok: false,
        reason: spend.reason,
        cost: spend.cost,
        availableGold: spend.availableGold,
        shortfall: spend.shortfall,
      };
    }

    let nextPlayer = spend.save.player;
    for (const effect of entry.effects) {
      if (effect.type === "streak_shield") {
        nextPlayer = {
          ...nextPlayer,
          streakShields: nextPlayer.streakShields + effect.charges,
        };
      } else if (effect.type === "timed_xp_boost") {
        const baseTime =
          nextPlayer.xpBoostExpiresAt !== null && nextPlayer.xpBoostExpiresAt > safeNow
            ? nextPlayer.xpBoostExpiresAt
            : safeNow;
        nextPlayer = {
          ...nextPlayer,
          xpBoostExpiresAt: baseTime + effect.durationMs,
        };
      }
    }

    return {
      ok: true,
      save: {
        ...spend.save,
        updatedAt: safeNow,
        player: nextPlayer,
      },
      itemId,
      goldSpent: spend.goldSpent,
    };
  }

  // Standard equipment (gold-purchase only — legacyUnlockedAtXP is ignored)
  if (isEquipmentId(itemId)) {
    if (save.inventory.ownedEquipmentIds.includes(itemId)) {
      return { ok: false, reason: "ALREADY_OWNED" };
    }
    const entry = SHOP_CATALOG_BY_ID[itemId];
    const spend = applyGoldSpend(save, entry.cost, "shop_purchase", safeNow, {
      refId: itemId,
      note: `Purchased ${entry.name}`,
      idempotencyKey: options?.idempotencyKey,
    });
    if (!spend.ok) {
      return {
        ok: false,
        reason: spend.reason,
        cost: spend.cost,
        availableGold: spend.availableGold,
        shortfall: spend.shortfall,
      };
    }

    const autoEquip = options?.autoEquip ?? false;
    return {
      ok: true,
      save: {
        ...spend.save,
        updatedAt: safeNow,
        inventory: {
          ...spend.save.inventory,
          ownedEquipmentIds: [...spend.save.inventory.ownedEquipmentIds, itemId],
          equippedWeaponId:
            autoEquip && entry.category === "weapon"
              ? (itemId as WeaponId)
              : spend.save.inventory.equippedWeaponId,
          equippedArmorId:
            autoEquip && entry.category === "armor"
              ? (itemId as ArmorId)
              : spend.save.inventory.equippedArmorId,
          equippedArtifactId:
            autoEquip && entry.category === "artifact"
              ? (itemId as ArtifactId)
              : spend.save.inventory.equippedArtifactId,
        },
      },
      itemId,
      goldSpent: spend.goldSpent,
    };
  }

  // Legendary weapons
  if (isLegendaryWeaponId(itemId)) {
    if (save.inventory.ownedLegendaryIds.includes(itemId)) {
      return { ok: false, reason: "ALREADY_OWNED" };
    }
    const entry = SHOP_CATALOG_BY_ID[itemId];
    const spend = applyGoldSpend(save, entry.cost, "shop_purchase", safeNow, {
      refId: itemId,
      note: `Purchased ${entry.name}`,
      idempotencyKey: options?.idempotencyKey,
    });
    if (!spend.ok) {
      return {
        ok: false,
        reason: spend.reason,
        cost: spend.cost,
        availableGold: spend.availableGold,
        shortfall: spend.shortfall,
      };
    }

    return {
      ok: true,
      save: {
        ...spend.save,
        updatedAt: safeNow,
        inventory: {
          ...spend.save.inventory,
          ownedLegendaryIds: [...spend.save.inventory.ownedLegendaryIds, itemId],
          equippedWeaponId: options?.autoEquip
            ? itemId
            : spend.save.inventory.equippedWeaponId,
        },
      },
      itemId,
      goldSpent: spend.goldSpent,
    };
  }

  return { ok: false, reason: "UNKNOWN_ITEM" };
}

export type AriseShadowResult =
  | {
      ok: true;
      save: SystemSaveV2;
      shadowId: ShadowId;
      goldSpent: number;
    }
  | {
      ok: false;
      reason:
        | "UNKNOWN_SHADOW"
        | "ALREADY_ARISEN"
        | "INSUFFICIENT_BOSS_KILLS"
        | "INSUFFICIENT_GOLD"
        | "DUPLICATE_TRANSACTION";
      requiredBossKills?: number;
      currentBossKills?: number;
      cost?: number;
      availableGold?: number;
      shortfall?: number;
    };

export function ariseShadow(
  save: SystemSaveV2,
  shadowId: ShadowId,
  nowMs: number,
  options?: { autoEquip?: boolean; idempotencyKey?: string },
): AriseShadowResult {
  const safeNow = assertValidTimestamp(nowMs);
  if (!isShadowId(shadowId)) {
    return { ok: false, reason: "UNKNOWN_SHADOW" };
  }
  if (
    options?.idempotencyKey &&
    save.ledger.some((entry) => entry.id === options.idempotencyKey)
  ) {
    return { ok: false, reason: "DUPLICATE_TRANSACTION" };
  }
  if (save.inventory.arisenShadowIds.includes(shadowId)) {
    return { ok: false, reason: "ALREADY_ARISEN" };
  }

  const shadow = SHADOW_CATALOG_BY_ID[shadowId];
  const currentBossKills = save.progress.totalBossesDefeated;
  if (currentBossKills < shadow.requiredBossKills) {
    return {
      ok: false,
      reason: "INSUFFICIENT_BOSS_KILLS",
      requiredBossKills: shadow.requiredBossKills,
      currentBossKills,
    };
  }

  const spend = applyGoldSpend(save, shadow.cost, "shadow_arise", safeNow, {
    refId: shadowId,
    note: `Arise ${shadow.title}`,
    idempotencyKey: options?.idempotencyKey,
  });
  if (!spend.ok) {
    return {
      ok: false,
      reason: spend.reason,
      cost: spend.cost,
      availableGold: spend.availableGold,
      shortfall: spend.shortfall,
    };
  }

  const arisenSet = new Set<ShadowId>([...spend.save.inventory.arisenShadowIds, shadowId]);
  const orderedArisen = SHADOW_CATALOG.map((s) => s.id).filter((id) => arisenSet.has(id));

  return {
    ok: true,
    save: {
      ...spend.save,
      updatedAt: safeNow,
      inventory: {
        ...spend.save.inventory,
        arisenShadowIds: orderedArisen,
        shadowArisenAt: {
          ...spend.save.inventory.shadowArisenAt,
          [shadowId]: safeNow,
        },
        equippedShadowId: options?.autoEquip
          ? shadowId
          : spend.save.inventory.equippedShadowId,
      },
    },
    shadowId,
    goldSpent: spend.goldSpent,
  };
}

// ── Single-Slot Equip / Unequip ──────────────────────────────────────────

export function equipWeapon(
  save: SystemSaveV2,
  weaponId: WeaponId | null,
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2 }
  | { ok: false; reason: "INVALID_WEAPON" | "NOT_OWNED" } {
  const safeNow = assertValidTimestamp(nowMs);
  if (weaponId === null) {
    return {
      ok: true,
      save: {
        ...save,
        updatedAt: safeNow,
        inventory: { ...save.inventory, equippedWeaponId: null },
      },
    };
  }
  if (!isWeaponId(weaponId)) {
    return { ok: false, reason: "INVALID_WEAPON" };
  }
  const owned =
    save.inventory.ownedEquipmentIds.includes(weaponId as EquipmentId) ||
    save.inventory.ownedLegendaryIds.includes(weaponId as LegendaryWeaponId);
  if (!owned) {
    return { ok: false, reason: "NOT_OWNED" };
  }
  return {
    ok: true,
    save: {
      ...save,
      updatedAt: safeNow,
      inventory: { ...save.inventory, equippedWeaponId: weaponId },
    },
  };
}

export function equipArmor(
  save: SystemSaveV2,
  armorId: ArmorId | null,
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2 }
  | { ok: false; reason: "INVALID_ARMOR" | "NOT_OWNED" } {
  const safeNow = assertValidTimestamp(nowMs);
  if (armorId === null) {
    return {
      ok: true,
      save: {
        ...save,
        updatedAt: safeNow,
        inventory: { ...save.inventory, equippedArmorId: null },
      },
    };
  }
  if (!isArmorId(armorId)) {
    return { ok: false, reason: "INVALID_ARMOR" };
  }
  if (!save.inventory.ownedEquipmentIds.includes(armorId)) {
    return { ok: false, reason: "NOT_OWNED" };
  }
  return {
    ok: true,
    save: {
      ...save,
      updatedAt: safeNow,
      inventory: { ...save.inventory, equippedArmorId: armorId },
    },
  };
}

export function equipArtifact(
  save: SystemSaveV2,
  artifactId: ArtifactId | null,
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2 }
  | { ok: false; reason: "INVALID_ARTIFACT" | "NOT_OWNED" } {
  const safeNow = assertValidTimestamp(nowMs);
  if (artifactId === null) {
    return {
      ok: true,
      save: {
        ...save,
        updatedAt: safeNow,
        inventory: { ...save.inventory, equippedArtifactId: null },
      },
    };
  }
  if (!isArtifactId(artifactId)) {
    return { ok: false, reason: "INVALID_ARTIFACT" };
  }
  if (!save.inventory.ownedEquipmentIds.includes(artifactId)) {
    return { ok: false, reason: "NOT_OWNED" };
  }
  return {
    ok: true,
    save: {
      ...save,
      updatedAt: safeNow,
      inventory: { ...save.inventory, equippedArtifactId: artifactId },
    },
  };
}

export function equipShadow(
  save: SystemSaveV2,
  shadowId: ShadowId | null,
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2 }
  | { ok: false; reason: "INVALID_SHADOW" | "NOT_ARISEN" } {
  const safeNow = assertValidTimestamp(nowMs);
  if (shadowId === null) {
    return {
      ok: true,
      save: {
        ...save,
        updatedAt: safeNow,
        inventory: { ...save.inventory, equippedShadowId: null },
      },
    };
  }
  if (!isShadowId(shadowId)) {
    return { ok: false, reason: "INVALID_SHADOW" };
  }
  if (!save.inventory.arisenShadowIds.includes(shadowId)) {
    return { ok: false, reason: "NOT_ARISEN" };
  }
  return {
    ok: true,
    save: {
      ...save,
      updatedAt: safeNow,
      inventory: { ...save.inventory, equippedShadowId: shadowId },
    },
  };
}

// ── Custom Real-Life Rewards ─────────────────────────────────────────────

export function addCustomReward(
  save: SystemSaveV2,
  input: { id: string; name: string; cost: number },
  nowMs: number,
):
  | { ok: true; save: SystemSaveV2; reward: CustomReward }
  | { ok: false; reason: "INVALID_ID" | "INVALID_NAME" | "INVALID_COST" | "DUPLICATE_ID" } {
  const safeNow = assertValidTimestamp(nowMs);
  const id = input.id.trim();
  const name = input.name.trim();
  if (!id) {
    return { ok: false, reason: "INVALID_ID" };
  }
  if (!name) {
    return { ok: false, reason: "INVALID_NAME" };
  }
  if (
    typeof input.cost !== "number" ||
    !Number.isFinite(input.cost) ||
    !Number.isInteger(input.cost) ||
    input.cost < 0
  ) {
    return { ok: false, reason: "INVALID_COST" };
  }
  if (save.inventory.customRewards.some((r) => r.id === id)) {
    return { ok: false, reason: "DUPLICATE_ID" };
  }

  const reward: CustomReward = { id, name, cost: input.cost, createdAt: safeNow };
  return {
    ok: true,
    save: {
      ...save,
      updatedAt: safeNow,
      inventory: {
        ...save.inventory,
        customRewards: [...save.inventory.customRewards, reward],
      },
    },
    reward,
  };
}

export function removeCustomReward(
  save: SystemSaveV2,
  rewardId: string,
  nowMs: number,
): { ok: true; save: SystemSaveV2 } | { ok: false; reason: "NOT_FOUND" } {
  const safeNow = assertValidTimestamp(nowMs);
  if (!save.inventory.customRewards.some((r) => r.id === rewardId)) {
    return { ok: false, reason: "NOT_FOUND" };
  }
  return {
    ok: true,
    save: {
      ...save,
      updatedAt: safeNow,
      inventory: {
        ...save.inventory,
        customRewards: save.inventory.customRewards.filter((r) => r.id !== rewardId),
      },
    },
  };
}

export function purchaseCustomReward(
  save: SystemSaveV2,
  rewardId: string,
  nowMs: number,
  options?: { idempotencyKey?: string },
):
  | { ok: true; save: SystemSaveV2; reward: CustomReward; goldSpent: number }
  | {
      ok: false;
      reason: "NOT_FOUND" | "INSUFFICIENT_GOLD" | "DUPLICATE_TRANSACTION";
      cost?: number;
      availableGold?: number;
      shortfall?: number;
    } {
  const safeNow = assertValidTimestamp(nowMs);
  const reward = save.inventory.customRewards.find((r) => r.id === rewardId);
  if (!reward) {
    return { ok: false, reason: "NOT_FOUND" };
  }

  const spend = applyGoldSpend(
    save,
    reward.cost,
    "custom_reward_purchase",
    safeNow,
    {
      refId: reward.id,
      note: `Redeemed custom reward: ${reward.name}`,
      idempotencyKey: options?.idempotencyKey,
    },
  );
  if (!spend.ok) {
    return {
      ok: false,
      reason: spend.reason,
      cost: spend.cost,
      availableGold: spend.availableGold,
      shortfall: spend.shortfall,
    };
  }

  return {
    ok: true,
    save: spend.save,
    reward,
    goldSpent: spend.goldSpent,
  };
}

// ── Save-Level Ledger Undo ───────────────────────────────────────────────

export function undoSaveLedgerEntry(
  save: SystemSaveV2,
  targetEntryId: string,
  nowMs: number,
  options?: { undoEntryId?: string; note?: string },
):
  | {
      ok: true;
      save: SystemSaveV2;
      reversalEntry: Extract<UndoLedgerResult, { ok: true }>["reversalEntry"];
    }
  | Extract<UndoLedgerResult, { ok: false }> {
  const safeNow = assertValidTimestamp(nowMs);
  const result = undoLedgerEntry(save.ledger, targetEntryId, safeNow, {
    undoEntryId: options?.undoEntryId,
    note: options?.note,
    allowNegativeBalance: false,
  });

  if (!result.ok) {
    return result;
  }

  if (result.reversalEntry.currency === "xp") {
    const levelState = computeLevelState(result.nextCurrencyTotal);
    return {
      ok: true,
      reversalEntry: result.reversalEntry,
      save: {
        ...save,
        updatedAt: safeNow,
        player: {
          ...save.player,
          totalXP: levelState.totalXP,
          level: levelState.level,
          rank: levelState.rank,
        },
        ledger: result.ledger,
      },
    };
  }

  return {
    ok: true,
    reversalEntry: result.reversalEntry,
    save: {
      ...save,
      updatedAt: safeNow,
      player: {
        ...save.player,
        gold: result.nextCurrencyTotal,
      },
      ledger: result.ledger,
    },
  };
}
