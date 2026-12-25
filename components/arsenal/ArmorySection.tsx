import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  ItemSlot,
  ItemSlotGrid,
  Sprite,
  SystemButton,
  SystemText,
} from "@/components/system";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import { skillUpgradeCost } from "@/lib/balance";
import {
  EQUIPMENT_CATALOG,
  LEGENDARY_WEAPON_CATALOG,
  SKILL_CATALOG,
  type ArmorId,
  type ArtifactId,
  type WeaponId,
} from "@/lib/catalog";

type ArmoryFilter = "weapons" | "armor" | "artifacts" | "skills";

type ArmorySectionProps = {
  onGoToShop: () => void;
  onNotice: (message: string) => void;
};

const FILTERS: Array<{ id: ArmoryFilter; label: string }> = [
  { id: "weapons", label: "WEAPONS" },
  { id: "armor", label: "ARMOR" },
  { id: "artifacts", label: "ARTIFACTS" },
  { id: "skills", label: "SKILLS" },
];

export function ArmorySection({ onGoToShop, onNotice }: ArmorySectionProps) {
  const {
    save,
    equippedWeapon,
    equippedArmor,
    equippedArtifact,
    equippedShadow,
    equipWeaponSlot,
    equipArmorSlot,
    equipArtifactSlot,
    equipShadowSlot,
    upgradeHunterSkill,
  } = useSystemHunter();
  const { triggerFeedback } = useSystemSettings();
  const [filter, setFilter] = useState<ArmoryFilter>("weapons");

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
  const weapons = [
    ...EQUIPMENT_CATALOG.filter((i) => i.category === "weapon"),
    ...LEGENDARY_WEAPON_CATALOG,
  ];
  const armors = EQUIPMENT_CATALOG.filter((i) => i.category === "armor");
  const artifacts = EQUIPMENT_CATALOG.filter((i) => i.category === "artifact");

  return (
    <View style={styles.container}>
      {/* Active Loadout Summary */}
      <ItemSlotGrid>
        <ItemSlot
          slotLabel="WEAPON"
          state={equippedWeapon ? "equipped" : "empty"}
          name={equippedWeapon?.name}
          spriteKey={equippedWeapon?.spriteKey}
          subtitle={equippedWeapon?.v1BonusText}
          onPress={
            equippedWeapon
              ? () => {
                  void equipWeaponSlot(null).then((r) => {
                    if (r.ok) onNotice(`${equippedWeapon.name} unequipped.`);
                  });
                }
              : undefined
          }
          style={styles.slotFill}
        />
        <ItemSlot
          slotLabel="SHADOW"
          state={equippedShadow ? "equipped" : "empty"}
          name={equippedShadow?.title}
          spriteKey={equippedShadow?.spriteKey}
          subtitle={equippedShadow?.v1PassiveText}
          isShadow
          onPress={
            equippedShadow
              ? () => {
                  void equipShadowSlot(null).then((r) => {
                    if (r.ok) onNotice(`${equippedShadow.title} unequipped.`);
                  });
                }
              : undefined
          }
          style={styles.slotFill}
        />
        <ItemSlot
          slotLabel="ARMOR"
          state={equippedArmor ? "equipped" : "empty"}
          name={equippedArmor?.name}
          spriteKey={equippedArmor?.spriteKey}
          subtitle={equippedArmor?.v1BonusText}
          onPress={
            equippedArmor
              ? () => {
                  void equipArmorSlot(null).then((r) => {
                    if (r.ok) onNotice(`${equippedArmor.name} unequipped.`);
                  });
                }
              : undefined
          }
          style={styles.slotFill}
        />
        <ItemSlot
          slotLabel="ARTIFACT"
          state={equippedArtifact ? "equipped" : "empty"}
          name={equippedArtifact?.name}
          spriteKey={equippedArtifact?.spriteKey}
          subtitle={equippedArtifact?.v1BonusText}
          onPress={
            equippedArtifact
              ? () => {
                  void equipArtifactSlot(null).then((r) => {
                    if (r.ok) onNotice(`${equippedArtifact.name} unequipped.`);
                  });
                }
              : undefined
          }
          style={styles.slotFill}
        />
      </ItemSlotGrid>

      {/* Filter Bar */}
      <View style={styles.filterRow}>
        {FILTERS.map((f) => {
          const active = filter === f.id;
          return (
            <Pressable
              key={f.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                triggerFeedback("tab_change");
                setFilter(f.id);
              }}
              style={[styles.filterBtn, active ? styles.filterBtnActive : null]}
            >
              <SystemText
                variant="caption"
                role="display"
                weight="bold"
                numberOfLines={1}
                maxFontSizeMultiplier={1.15}
                style={styles.filterLabel}
                color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
              >
                {f.label}
              </SystemText>
            </Pressable>
          );
        })}
      </View>

      {filter === "weapons" ? (
        <ItemSlotGrid>
          {weapons.map((item) => {
            const owned =
              item.tier === "legendary"
                ? ownedLeg.has(item.id as never)
                : ownedEq.has(item.id as never);
            const equipped = save.inventory.equippedWeaponId === item.id;
            const shortfall = Math.max(0, item.cost - gold);
            return (
              <ItemSlot
                key={item.id}
                slotLabel={item.tier === "legendary" ? "LEGENDARY" : "WEAPON"}
                state={equipped ? "equipped" : owned ? "owned" : "locked"}
                name={item.name}
                spriteKey={item.spriteKey}
                subtitle={item.v1BonusText}
                price={!owned ? item.cost : undefined}
                shortfall={!owned && shortfall > 0 ? shortfall : undefined}
                style={styles.slotFill}
                onPress={() => {
                  if (!owned) {
                    onNotice(`${item.name} is sold in SHOP for ${item.cost.toLocaleString()} gold.`);
                    onGoToShop();
                    return;
                  }
                  const next = equipped ? null : (item.id as WeaponId);
                  void equipWeaponSlot(next).then((r) => {
                    if (r.ok) {
                      triggerFeedback("confirm");
                      onNotice(
                        next ? `${item.name} equipped.` : `${item.name} unequipped.`,
                      );
                    }
                  });
                }}
              />
            );
          })}
        </ItemSlotGrid>
      ) : null}

      {filter === "armor" ? (
        <ItemSlotGrid>
          {armors.map((item) => {
            const owned = ownedEq.has(item.id as never);
            const equipped = save.inventory.equippedArmorId === item.id;
            const shortfall = Math.max(0, item.cost - gold);
            return (
              <ItemSlot
                key={item.id}
                slotLabel="ARMOR"
                state={equipped ? "equipped" : owned ? "owned" : "locked"}
                name={item.name}
                spriteKey={item.spriteKey}
                subtitle={item.v1BonusText}
                price={!owned ? item.cost : undefined}
                shortfall={!owned && shortfall > 0 ? shortfall : undefined}
                style={styles.slotFill}
                onPress={() => {
                  if (!owned) {
                    onGoToShop();
                    return;
                  }
                  const next = equipped ? null : (item.id as ArmorId);
                  void equipArmorSlot(next).then((r) => {
                    if (r.ok) {
                      triggerFeedback("confirm");
                      onNotice(
                        next ? `${item.name} equipped.` : `${item.name} unequipped.`,
                      );
                    }
                  });
                }}
              />
            );
          })}
        </ItemSlotGrid>
      ) : null}

      {filter === "artifacts" ? (
        <ItemSlotGrid>
          {artifacts.map((item) => {
            const owned = ownedEq.has(item.id as never);
            const equipped = save.inventory.equippedArtifactId === item.id;
            const shortfall = Math.max(0, item.cost - gold);
            return (
              <ItemSlot
                key={item.id}
                slotLabel="ARTIFACT"
                state={equipped ? "equipped" : owned ? "owned" : "locked"}
                name={item.name}
                spriteKey={item.spriteKey}
                subtitle={item.v1BonusText}
                price={!owned ? item.cost : undefined}
                shortfall={!owned && shortfall > 0 ? shortfall : undefined}
                style={styles.slotFill}
                onPress={() => {
                  if (!owned) {
                    onGoToShop();
                    return;
                  }
                  const next = equipped ? null : (item.id as ArtifactId);
                  void equipArtifactSlot(next).then((r) => {
                    if (r.ok) {
                      triggerFeedback("confirm");
                      onNotice(
                        next ? `${item.name} equipped.` : `${item.name} unequipped.`,
                      );
                    }
                  });
                }}
              />
            );
          })}
        </ItemSlotGrid>
      ) : null}

      {filter === "skills" ? (
        <View style={styles.skillsCard}>
          <View style={styles.skillsHeader}>
            <SystemText variant="body" role="display" weight="bold">
              HUNTER SKILLS
            </SystemText>
            <SystemText
              variant="caption"
              role="display"
              weight="bold"
              color={SYSTEM_COLORS.cyan}
              tabular
            >
              {`${save.inventory.skillPoints} SP available`}
            </SystemText>
          </View>
          {SKILL_CATALOG.map((skill, idx) => {
            const level = save.inventory.skills[skill.id];
            const isMax = level >= skill.maxLevel;
            const cost = skillUpgradeCost(level);
            const canUpgrade = !isMax && save.inventory.skillPoints >= cost;
            return (
              <View
                key={skill.id}
                style={[styles.skillRow, idx > 0 ? styles.dividerTop : null]}
              >
                <Sprite spriteKey={skill.spriteKey} size={40} />
                <View style={styles.skillCopy}>
                  <View style={styles.skillTitleRow}>
                    <SystemText variant="body" role="display" weight="bold">
                      {skill.name}
                    </SystemText>
                    <SystemText
                      variant="caption"
                      role="display"
                      weight="semibold"
                      color={SYSTEM_COLORS.cyan}
                      tabular
                    >
                      {`LV ${level}/${skill.maxLevel}`}
                    </SystemText>
                  </View>
                  <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                    {skill.id === "endurance"
                      ? `${skill.v1Description} (Daily XP cap is retired in v2)`
                      : skill.v1Description}
                  </SystemText>
                </View>
                <SystemButton
                  label={isMax ? "MAX" : `Up (${cost})`}
                  variant={canUpgrade ? "primary" : "secondary"}
                  disabled={!canUpgrade}
                  onPress={() => {
                    void upgradeHunterSkill(skill.id).then((res) => {
                      if (!res.ok) {
                        onNotice(res.error);
                        return;
                      }
                      triggerFeedback("confirm");
                      onNotice(`${skill.name} upgraded to LV ${res.newLevel}.`);
                    });
                  }}
                />
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SYSTEM_SPACING.md,
  },
  slotFill: {
    flex: 1,
  },
  filterRow: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
  },
  filterBtn: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  filterLabel: {
    fontSize: 11,
    lineHeight: 14,
  },
  filterBtnActive: {
    borderBottomWidth: 2,
    borderBottomColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  skillsCard: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
  },
  skillsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SYSTEM_SPACING.md,
    paddingVertical: SYSTEM_SPACING.sm + 4,
    borderBottomWidth: 1,
    borderBottomColor: SYSTEM_COLORS.divider,
  },
  skillRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    paddingVertical: SYSTEM_SPACING.sm + 2,
  },
  dividerTop: {
    borderTopWidth: 1,
    borderTopColor: SYSTEM_COLORS.divider,
  },
  skillCopy: {
    flex: 1,
    gap: 2,
  },
  skillTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
});
