import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  ConfirmSheet,
  ItemSlot,
  Sprite,
  StateView,
  SystemButton,
  SystemText,
  SystemWindow,
} from "@/components/system";
import {
  MAX_FONT_SCALE,
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_FONTS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import { CONSUMABLE_BALANCE, TIME_CONSTANTS } from "@/lib/balance";
import {
  CONSUMABLE_CATALOG,
  EQUIPMENT_CATALOG,
  LEGENDARY_WEAPON_CATALOG,
  type ConsumableId,
  type EquipmentId,
  type LegendaryWeaponId,
  type SpriteKey,
} from "@/lib/catalog";
import type { CustomReward } from "@/lib/save-schema";

type ShopFilter = "all" | "weapons" | "armor" | "artifacts" | "consumables" | "rewards";

type PendingPurchase =
  | {
      kind: "catalog";
      itemId: EquipmentId | LegendaryWeaponId | ConsumableId;
      name: string;
      description: string;
      cost: number;
      txKey: string;
    }
  | {
      kind: "custom";
      reward: CustomReward;
      txKey: string;
    };

type ShopSectionProps = {
  onNotice: (message: string) => void;
};

const FILTERS: Array<{ id: ShopFilter; label: string }> = [
  { id: "all", label: "ALL" },
  { id: "weapons", label: "WEAPONS" },
  { id: "armor", label: "ARMOR" },
  { id: "artifacts", label: "ARTIFACTS" },
  { id: "consumables", label: "ITEMS" },
  { id: "rewards", label: "REWARDS" },
];

export function ShopSection({ onNotice }: ShopSectionProps) {
  const {
    save,
    purchaseShopCatalogItem,
    createCustomReward,
    deleteCustomReward,
    redeemCustomReward,
  } = useSystemHunter();
  const { triggerFeedback } = useSystemSettings();

  const [filter, setFilter] = useState<ShopFilter>("all");
  const [pending, setPending] = useState<PendingPurchase | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const submitGuardRef = useRef(false);

  const [rewardName, setRewardName] = useState("");
  const [rewardCostText, setRewardCostText] = useState("");
  const [rewardFormError, setRewardFormError] = useState<string | null>(null);

  const ownedEq = useMemo(
    () => new Set(save?.inventory.ownedEquipmentIds ?? []),
    [save?.inventory.ownedEquipmentIds],
  );
  const ownedLeg = useMemo(
    () => new Set(save?.inventory.ownedLegendaryIds ?? []),
    [save?.inventory.ownedLegendaryIds],
  );

  if (!save) {
    return null;
  }

  const gold = save.player.gold;
  const nowMs = Date.now();
  const boostRemainingMs =
    save.player.xpBoostExpiresAt !== null && save.player.xpBoostExpiresAt > nowMs
      ? save.player.xpBoostExpiresAt - nowMs
      : 0;
  const boostRemainingMin = Math.ceil(boostRemainingMs / TIME_CONSTANTS.msPerMinute);

  const catalogCards: Array<{
    id: EquipmentId | LegendaryWeaponId | ConsumableId;
    category: Exclude<ShopFilter, "all" | "rewards">;
    slotLabel: string;
    name: string;
    description: string;
    cost: number;
    spriteKey: SpriteKey;
    owned: boolean;
    disabledReason?: string;
  }> = [];

  for (const item of EQUIPMENT_CATALOG) {
    catalogCards.push({
      id: item.id,
      category:
        item.category === "weapon"
          ? "weapons"
          : item.category === "armor"
            ? "armor"
            : "artifacts",
      slotLabel: item.category.toUpperCase(),
      name: item.name,
      description: item.v1BonusText,
      cost: item.cost,
      spriteKey: item.spriteKey,
      owned: ownedEq.has(item.id),
    });
  }

  for (const item of LEGENDARY_WEAPON_CATALOG) {
    catalogCards.push({
      id: item.id,
      category: "weapons",
      slotLabel: "LEGENDARY",
      name: item.name,
      description: item.v1BonusText,
      cost: item.cost,
      spriteKey: item.spriteKey,
      owned: ownedLeg.has(item.id),
    });
  }

  for (const item of CONSUMABLE_CATALOG) {
    const isShield = item.id === "streak_shield";
    const maxHeld = CONSUMABLE_BALANCE.streak_shield.maxHeld;
    const shieldFull = isShield && save.player.streakShields >= maxHeld;
    catalogCards.push({
      id: item.id,
      category: "consumables",
      slotLabel: isShield
        ? `SHIELD ${save.player.streakShields}/${maxHeld}`
        : boostRemainingMin > 0
          ? `ACTIVE ${boostRemainingMin}m`
          : "CONSUMABLE",
      name: item.name,
      description: item.description,
      cost: item.cost,
      spriteKey: item.spriteKey,
      owned: false,
      disabledReason: shieldFull ? `Max ${maxHeld} Streak Shields held.` : undefined,
    });
  }

  const visibleCatalog =
    filter === "all"
      ? catalogCards
      : filter === "rewards"
        ? []
        : catalogCards.filter((c) => c.category === filter);

  const openCatalogConfirm = (card: (typeof catalogCards)[number]) => {
    if (card.owned) {
      onNotice(`${card.name} is already owned. Equip it in ARMORY.`);
      return;
    }
    if (card.disabledReason) {
      onNotice(card.disabledReason);
      return;
    }
    setConfirmError(null);
    setPending({
      kind: "catalog",
      itemId: card.id,
      name: card.name,
      description: card.description,
      cost: card.cost,
      txKey: `shop_${card.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    });
  };

  const openCustomConfirm = (reward: CustomReward) => {
    setConfirmError(null);
    setPending({
      kind: "custom",
      reward,
      txKey: `rew_${reward.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    });
  };

  const handleConfirmPurchase = async () => {
    if (!pending || submitGuardRef.current) {
      return;
    }
    const cost = pending.kind === "catalog" ? pending.cost : pending.reward.cost;
    if (gold < cost) {
      setConfirmError(
        `You need ${(cost - gold).toLocaleString()} more gold.`,
      );
      return;
    }

    submitGuardRef.current = true;
    setBusy(true);
    setConfirmError(null);
    try {
      if (pending.kind === "catalog") {
        const res = await purchaseShopCatalogItem(pending.itemId, {
          idempotencyKey: pending.txKey,
          autoEquip: false,
        });
        if (!res.ok) {
          if (res.reason === "INSUFFICIENT_GOLD") {
            const shortfall = "shortfall" in res ? res.shortfall : undefined;
            setConfirmError(
              `You need ${(shortfall ?? cost - gold).toLocaleString()} more gold.`,
            );
          } else if (res.reason === "ALREADY_OWNED") {
            setConfirmError("Item is already owned.");
          } else if (res.reason === "MAX_STREAK_SHIELDS_HELD") {
            setConfirmError(
              `Maximum ${CONSUMABLE_BALANCE.streak_shield.maxHeld} Streak Shields held.`,
            );
          } else if (res.reason === "DUPLICATE_TRANSACTION") {
            setConfirmError("Purchase already processed.");
          } else {
            setConfirmError("error" in res ? res.error : "Purchase failed.");
          }
          return;
        }
        triggerFeedback("confirm");
        onNotice(`Purchased ${pending.name} for ${res.goldSpent.toLocaleString()} gold.`);
      } else {
        const res = await redeemCustomReward(pending.reward.id, pending.txKey);
        if (!res.ok) {
          setConfirmError(res.error);
          return;
        }
        triggerFeedback("confirm");
        onNotice(
          `Redeemed "${res.reward.name}" for ${res.goldSpent.toLocaleString()} gold.`,
        );
      }
      setPending(null);
    } finally {
      setBusy(false);
      submitGuardRef.current = false;
    }
  };

  const handleAddCustomReward = async () => {
    setRewardFormError(null);
    const parsedCost = Number(rewardCostText.trim());
    if (!rewardName.trim()) {
      setRewardFormError("Enter a reward name.");
      return;
    }
    if (!Number.isFinite(parsedCost) || !Number.isInteger(parsedCost) || parsedCost < 0) {
      setRewardFormError("Enter a whole gold amount (0 or higher).");
      return;
    }
    const res = await createCustomReward({
      name: rewardName.trim(),
      cost: parsedCost,
    });
    if (!res.ok) {
      setRewardFormError(res.error);
      return;
    }
    triggerFeedback("confirm");
    setRewardName("");
    setRewardCostText("");
    onNotice(`Added custom reward "${res.reward.name}" (${res.reward.cost} gold).`);
  };

  const pendingCost = pending
    ? pending.kind === "catalog"
      ? pending.cost
      : pending.reward.cost
    : 0;
  const canAffordPending = pending !== null && gold >= pendingCost;

  return (
    <View style={styles.container}>
      <SystemWindow tone="gold" title="Gold Shop">
        <View style={styles.goldHeaderRow}>
          <SystemText variant="body" color={SYSTEM_COLORS.text2}>
            Gold only · Atomic ledger purchase
          </SystemText>
          <View style={styles.goldBadge}>
            <Sprite spriteKey="coin" size={18} accessibilityLabel="Gold" />
            <SystemText
              variant="heading"
              weight="bold"
              color={SYSTEM_COLORS.gold}
              tabular
            >
              {gold.toLocaleString()}
            </SystemText>
          </View>
        </View>
      </SystemWindow>

      <View style={styles.filterWrap}>
        {FILTERS.map((f) => {
          const active = filter === f.id;
          return (
            <Pressable
              key={f.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                triggerFeedback("tap");
                setFilter(f.id);
              }}
              style={[styles.filterChip, active ? styles.filterChipActive : null]}
            >
              <SystemText
                variant="caption"
                role="display"
                weight="bold"
                color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
              >
                {f.label}
              </SystemText>
            </Pressable>
          );
        })}
      </View>

      {visibleCatalog.length > 0 ? (
        <View style={styles.grid}>
          {visibleCatalog.map((card) => {
            const shortfall = Math.max(0, card.cost - gold);
            return (
              <ItemSlot
                key={card.id}
                slotLabel={card.slotLabel}
                state={card.owned ? "owned" : card.disabledReason ? "locked" : shortfall > 0 ? "locked" : "locked"}
                badgeTextOverride={
                  card.owned
                    ? "OWNED"
                    : card.disabledReason
                      ? "MAX"
                      : shortfall === 0
                        ? "BUY"
                        : "LOCKED"
                }
                name={card.name}
                spriteKey={card.spriteKey}
                subtitle={card.description}
                price={!card.owned ? card.cost : undefined}
                shortfall={!card.owned && shortfall > 0 ? shortfall : undefined}
                requirementText={card.disabledReason}
                style={styles.half}
                onPress={() => openCatalogConfirm(card)}
              />
            );
          })}
        </View>
      ) : null}

      {(filter === "all" || filter === "rewards") ? (
        <View style={styles.rewardsCard}>
          <SystemText variant="body" role="display" weight="bold">
            CUSTOM REAL-LIFE REWARDS
          </SystemText>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            Set your own name and gold price. Redeeming logs a gold spend atomically.
          </SystemText>

          <View style={styles.addRewardForm}>
            <TextInput
              value={rewardName}
              onChangeText={setRewardName}
              placeholder="Reward name (e.g. Iced coffee)"
              placeholderTextColor={SYSTEM_COLORS.text3}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              style={styles.input}
            />
            <TextInput
              value={rewardCostText}
              onChangeText={setRewardCostText}
              placeholder="Gold"
              placeholderTextColor={SYSTEM_COLORS.text3}
              keyboardType="number-pad"
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              style={[styles.input, styles.costInput]}
            />
            <SystemButton
              label="Add"
              variant="secondary"
              onPress={() => void handleAddCustomReward()}
            />
          </View>

          {rewardFormError ? (
            <SystemText variant="caption" color={SYSTEM_COLORS.crimson}>
              {rewardFormError}
            </SystemText>
          ) : null}

          {save.inventory.customRewards.length === 0 ? (
            <StateView
              mode="empty"
              title="No custom rewards yet"
              message="Add a real-life treat above to redeem with earned gold."
            />
          ) : (
            <View style={styles.rewardList}>
              {save.inventory.customRewards.map((reward, idx) => {
                const shortfall = Math.max(0, reward.cost - gold);
                return (
                  <View
                    key={reward.id}
                    style={[styles.rewardRow, idx > 0 ? styles.dividerTop : null]}
                  >
                    <View style={styles.rewardCopy}>
                      <SystemText variant="body" weight="semibold">
                        {reward.name}
                      </SystemText>
                      <SystemText
                        variant="caption"
                        color={shortfall > 0 ? SYSTEM_COLORS.crimson : SYSTEM_COLORS.gold}
                        tabular
                      >
                        {shortfall > 0
                          ? `${reward.cost.toLocaleString()} gold · You need ${shortfall.toLocaleString()} more gold`
                          : `${reward.cost.toLocaleString()} gold`}
                      </SystemText>
                    </View>
                    <SystemButton
                      label={`Buy ${reward.cost}`}
                      variant={shortfall === 0 ? "primary" : "secondary"}
                      onPress={() => openCustomConfirm(reward)}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${reward.name}`}
                      onPress={() => {
                        void deleteCustomReward(reward.id).then((r) => {
                          if (r.ok) onNotice(`Removed "${reward.name}".`);
                        });
                      }}
                      style={styles.deleteBtn}
                    >
                      <MaterialCommunityIcons
                        name="trash-can-outline"
                        size={20}
                        color={SYSTEM_COLORS.text2}
                      />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      ) : null}

      <ConfirmSheet
        visible={pending !== null}
        title={
          pending
            ? pending.kind === "catalog"
              ? `Buy ${pending.name}?`
              : `Redeem ${pending.reward.name}?`
            : "Confirm purchase"
        }
        message={
          pending
            ? confirmError ??
              (canAffordPending
                ? pending.kind === "catalog"
                  ? `${pending.description}\n\nRecorded atomically in the ledger.`
                  : "Redeem this custom real-life reward using gold."
                : `You need ${(pendingCost - gold).toLocaleString()} more gold.`)
            : ""
        }
        tone="gold"
        diffRows={
          pending
            ? [
                {
                  label: "Gold balance",
                  before: `${gold.toLocaleString()} g`,
                  after: `${Math.max(0, gold - pendingCost).toLocaleString()} g`,
                },
              ]
            : undefined
        }
        confirmLabel={
          canAffordPending
            ? `Buy for ${pendingCost.toLocaleString()}`
            : `Need ${(pendingCost - gold).toLocaleString()} more`
        }
        loading={busy}
        onConfirm={() => {
          if (!canAffordPending) {
            setPending(null);
            return;
          }
          void handleConfirmPurchase();
        }}
        onCancel={() => {
          if (!busy) {
            setPending(null);
            setConfirmError(null);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SYSTEM_SPACING.md,
  },
  goldHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  goldBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  filterWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SYSTEM_SPACING.xs + 2,
  },
  filterChip: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    alignItems: "center",
    justifyContent: "center",
  },
  filterChipActive: {
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SYSTEM_SPACING.sm,
  },
  half: {
    width: "48.6%",
  },
  rewardsCard: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    padding: SYSTEM_SPACING.md,
    gap: SYSTEM_SPACING.sm,
  },
  addRewardForm: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
    alignItems: "center",
    flexWrap: "wrap",
  },
  input: {
    flex: 1,
    minWidth: 140,
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    color: SYSTEM_COLORS.text1,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    fontFamily: SYSTEM_FONTS.bodyRegular,
    fontSize: 15,
  },
  costInput: {
    flex: 0,
    minWidth: 84,
    width: 84,
  },
  rewardList: {
    marginTop: SYSTEM_SPACING.xs,
  },
  rewardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    paddingVertical: SYSTEM_SPACING.sm,
  },
  dividerTop: {
    borderTopWidth: 1,
    borderTopColor: SYSTEM_COLORS.divider,
  },
  rewardCopy: {
    flex: 1,
    gap: 2,
  },
  deleteBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
});
