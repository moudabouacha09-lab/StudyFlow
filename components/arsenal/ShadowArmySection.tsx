import React, { useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  ConfirmSheet,
  ItemSlot,
  SystemButton,
  SystemText,
  SystemWindow,
} from "@/components/system";
import { SYSTEM_COLORS, SYSTEM_SPACING } from "@/constants/system-tokens";
import { SHADOW_CATALOG, type ShadowCatalogEntry } from "@/lib/catalog";

type ShadowArmySectionProps = {
  onShadowArisen: (shadow: ShadowCatalogEntry) => void;
  onNotice: (message: string) => void;
};

export function ShadowArmySection({
  onShadowArisen,
  onNotice,
}: ShadowArmySectionProps) {
  const {
    save,
    equippedShadow,
    ariseShadowSoldier,
    equipShadowSlot,
  } = useSystemHunter();
  const { triggerFeedback } = useSystemSettings();

  const [selectedShadow, setSelectedShadow] = useState<ShadowCatalogEntry | null>(null);
  const [confirmTxKey, setConfirmTxKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const submitGuardRef = useRef(false);

  const arisenSet = useMemo(
    () => new Set(save?.inventory.arisenShadowIds ?? []),
    [save?.inventory.arisenShadowIds],
  );

  if (!save) {
    return null;
  }

  const gold = save.player.gold;
  const bossKills = save.progress.totalBossesDefeated;

  const openUnlockConfirm = (shadow: ShadowCatalogEntry) => {
    setErrorMsg(null);
    setSelectedShadow(shadow);
    setConfirmTxKey(`arise_${shadow.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  };

  const handleShadowPress = async (shadow: ShadowCatalogEntry) => {
    const arisen = arisenSet.has(shadow.id);
    if (!arisen) {
      openUnlockConfirm(shadow);
      return;
    }

    if (save.inventory.equippedShadowId === shadow.id) {
      const res = await equipShadowSlot(null);
      if (res.ok) {
        triggerFeedback("confirm");
        onNotice(`${shadow.title} dismissed from active slot.`);
      } else {
        onNotice(res.error);
      }
      return;
    }

    const res = await equipShadowSlot(shadow.id);
    if (res.ok) {
      triggerFeedback("confirm");
      onNotice(`${shadow.title} equipped. STATUS hero updated.`);
    } else {
      onNotice(res.error);
    }
  };

  const handleConfirmArise = async () => {
    if (!selectedShadow || !confirmTxKey || submitGuardRef.current) {
      return;
    }
    submitGuardRef.current = true;
    setBusy(true);
    setErrorMsg(null);

    try {
      const res = await ariseShadowSoldier(selectedShadow.id, {
        idempotencyKey: confirmTxKey,
        autoEquip: true,
      });
      if (!res.ok) {
        if (res.reason === "INSUFFICIENT_BOSS_KILLS") {
          const req = "requiredBossKills" in res ? res.requiredBossKills : undefined;
          setErrorMsg(
            `Need ${req ?? selectedShadow.requiredBossKills} boss clears (have ${bossKills}).`,
          );
        } else if (res.reason === "INSUFFICIENT_GOLD") {
          const shortfall = "shortfall" in res ? res.shortfall : undefined;
          setErrorMsg(
            `You need ${(shortfall ?? Math.max(0, selectedShadow.cost - gold)).toLocaleString()} more gold.`,
          );
        } else if (res.reason === "ALREADY_ARISEN") {
          setErrorMsg(`${selectedShadow.title} is already arisen.`);
        } else if (res.reason === "DUPLICATE_TRANSACTION") {
          setErrorMsg("Transaction already processed.");
        } else {
          setErrorMsg("error" in res ? res.error : "Unable to unlock shadow.");
        }
        return;
      }

      const shadow = selectedShadow;
      setSelectedShadow(null);
      setConfirmTxKey(null);
      onShadowArisen(shadow);
      onNotice(`${shadow.title} arisen and equipped.`);
    } finally {
      setBusy(false);
      submitGuardRef.current = false;
    }
  };

  const canAffordSelected =
    selectedShadow !== null && gold >= selectedShadow.cost;
  const hasBossesForSelected =
    selectedShadow !== null && bossKills >= selectedShadow.requiredBossKills;

  return (
    <View style={styles.container}>
      <SystemWindow tone="violet" title="Shadow Army">
        <View style={styles.summaryCol}>
          <View style={styles.summaryRow}>
            <SystemText variant="body" color={SYSTEM_COLORS.text2}>
              Active shadow (max 1 — bonuses never stack)
            </SystemText>
            <SystemText
              variant="caption"
              role="display"
              weight="bold"
              color={SYSTEM_COLORS.violet}
              tabular
            >
              {`${arisenSet.size}/${SHADOW_CATALOG.length}`}
            </SystemText>
          </View>
          <View style={styles.summaryRow}>
            <SystemText variant="body" weight="semibold">
              {equippedShadow ? equippedShadow.title : "None equipped"}
            </SystemText>
            <SystemText
              variant="caption"
              role="display"
              weight="semibold"
              color={SYSTEM_COLORS.text2}
              tabular
            >
              {`${bossKills} boss clears`}
            </SystemText>
          </View>
          {equippedShadow ? (
            <SystemButton
              label={`Unequip ${equippedShadow.title}`}
              variant="secondary"
              onPress={() => {
                void equipShadowSlot(null).then((r) => {
                  if (r.ok) {
                    triggerFeedback("tap");
                    onNotice(`${equippedShadow.title} unequipped.`);
                  }
                });
              }}
            />
          ) : null}
        </View>
      </SystemWindow>

      <View style={styles.grid}>
        {SHADOW_CATALOG.map((shadow) => {
          const arisen = arisenSet.has(shadow.id);
          const equipped = save.inventory.equippedShadowId === shadow.id;
          const shortfall = Math.max(0, shadow.cost - gold);
          const bossShortfall = Math.max(0, shadow.requiredBossKills - bossKills);

          return (
            <View key={shadow.id} style={styles.gridCell}>
              <ItemSlot
                slotLabel={shadow.rarity.toUpperCase()}
                state={equipped ? "equipped" : arisen ? "owned" : "locked"}
                name={shadow.title}
                spriteKey={shadow.spriteKey}
                subtitle={shadow.v1PassiveText}
                price={!arisen ? shadow.cost : undefined}
                shortfall={!arisen && shortfall > 0 ? shortfall : undefined}
                requirementText={
                  !arisen && bossShortfall > 0
                    ? `Requires ${shadow.requiredBossKills} boss clears (${bossKills}/${shadow.requiredBossKills})`
                    : !arisen
                      ? `Boss req met (${bossKills}/${shadow.requiredBossKills})`
                      : undefined
                }
                isShadow
                onPress={() => void handleShadowPress(shadow)}
              />
            </View>
          );
        })}
      </View>

      <ConfirmSheet
        visible={selectedShadow !== null}
        title={selectedShadow ? `ARISE ${selectedShadow.title}?` : "ARISE Shadow?"}
        message={
          selectedShadow
            ? errorMsg ??
              (hasBossesForSelected && canAffordSelected
                ? `${selectedShadow.v1PassiveText}\n\nUnlocks permanently and equips automatically.`
                : `${selectedShadow.v1PassiveText}\n\n${
                    !hasBossesForSelected
                      ? `Requires ${selectedShadow.requiredBossKills} boss clears (you have ${bossKills}). `
                      : ""
                  }${
                    !canAffordSelected
                      ? `You need ${(selectedShadow.cost - gold).toLocaleString()} more gold.`
                      : ""
                  }`)
            : ""
        }
        tone="violet"
        diffRows={
          selectedShadow
            ? [
                {
                  label: "Gold",
                  before: `${gold.toLocaleString()} g`,
                  after: `${Math.max(0, gold - selectedShadow.cost).toLocaleString()} g`,
                },
                {
                  label: "Boss clears",
                  before: String(bossKills),
                  after: `${selectedShadow.requiredBossKills} required`,
                },
              ]
            : undefined
        }
        confirmLabel={
          selectedShadow
            ? canAffordSelected && hasBossesForSelected
              ? `ARISE for ${selectedShadow.cost.toLocaleString()}`
              : "Locked"
            : "ARISE"
        }
        loading={busy}
        onConfirm={() => {
          if (!selectedShadow || !canAffordSelected || !hasBossesForSelected) {
            setSelectedShadow(null);
            setConfirmTxKey(null);
            return;
          }
          void handleConfirmArise();
        }}
        onCancel={() => {
          if (!busy) {
            setSelectedShadow(null);
            setConfirmTxKey(null);
            setErrorMsg(null);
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
  summaryCol: {
    gap: SYSTEM_SPACING.sm,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SYSTEM_SPACING.sm,
  },
  gridCell: {
    width: "48.6%",
  },
});
