import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  computeLevelState,
  computeRankFromLevel,
  totalXpForLevel,
  xpToNextLevel,
} from "../lib/balance";
import {
  ENEMY_CATALOG,
  EQUIPMENT_CATALOG,
  LEGENDARY_WEAPON_CATALOG,
  SHADOW_CATALOG,
  SHADOW_CATALOG_BY_ID,
  SKILL_CATALOG,
  SPRITE_MANIFEST,
  V1_EQUIPMENT_TOTAL_GOLD,
  V1_LEGENDARY_TOTAL_GOLD,
  V1_SHOP_TOTAL_GOLD,
} from "../lib/catalog";
import {
  HUNTER_EQUIPMENT,
  LEGENDARY_WEAPONS,
  SHADOW_ARMY_DEFINITIONS,
  SKILL_DEFINITIONS,
} from "../lib/hunter-system";

const REPO_ROOT = path.resolve(__dirname, "..");
const SPRITES_DIR = path.join(REPO_ROOT, "assets", "sprites");

describe("catalog parity with v1 hunter-system.ts", () => {
  it("preserves every v1 equipment ID, cost, and legacy unlock threshold", () => {
    expect(EQUIPMENT_CATALOG.length).toBe(HUNTER_EQUIPMENT.length);

    for (const v1Item of HUNTER_EQUIPMENT) {
      const entry = EQUIPMENT_CATALOG.find((item) => item.id === v1Item.id);
      expect(entry, `Missing equipment ${v1Item.id}`).toBeDefined();
      expect(entry?.cost).toBe(v1Item.cost);
      expect(entry?.legacyUnlockedAtXP).toBe(v1Item.unlockedAt);
      expect(entry?.category).toBe(v1Item.type);
      expect(entry?.v1BonusText).toBe(v1Item.bonus);
    }
  });

  it("preserves every v1 legendary weapon ID, cost, and bonus", () => {
    expect(LEGENDARY_WEAPON_CATALOG.length).toBe(LEGENDARY_WEAPONS.length);

    for (const v1Weapon of LEGENDARY_WEAPONS) {
      const entry = LEGENDARY_WEAPON_CATALOG.find((item) => item.id === v1Weapon.id);
      expect(entry, `Missing legendary weapon ${v1Weapon.id}`).toBeDefined();
      expect(entry?.cost).toBe(v1Weapon.cost);
      expect(entry?.v1BonusText).toBe(v1Weapon.bonus);
    }
  });

  it("matches the 28,300 gold v1 shop total (16,100 equipment + 12,200 legendary)", () => {
    expect(V1_EQUIPMENT_TOTAL_GOLD).toBe(16100);
    expect(V1_LEGENDARY_TOTAL_GOLD).toBe(12200);
    expect(V1_SHOP_TOTAL_GOLD).toBe(28300);
  });

  it("preserves every v1 shadow ID, cost, boss kill gate, and ability spec", () => {
    expect(SHADOW_CATALOG.length).toBe(SHADOW_ARMY_DEFINITIONS.length);

    for (const v1Shadow of SHADOW_ARMY_DEFINITIONS) {
      const entry = SHADOW_CATALOG.find((s) => s.id === v1Shadow.id);
      expect(entry, `Missing shadow ${v1Shadow.id}`).toBeDefined();
      expect(entry?.cost).toBe(v1Shadow.requiredCoins);
      expect(entry?.requiredBossKills).toBe(v1Shadow.requiredBossKills);
      expect(entry?.rarity).toBe(v1Shadow.rarity);
      expect(entry?.abilities).toEqual(v1Shadow.abilities);
      expect(entry?.v1PassiveText).toBe(v1Shadow.passive);
    }
  });

  it("preserves every v1 skill ID and maxLevel", () => {
    expect(SKILL_CATALOG.length).toBe(SKILL_DEFINITIONS.length);

    for (const v1Skill of SKILL_DEFINITIONS) {
      const entry = SKILL_CATALOG.find((s) => s.id === v1Skill.id);
      expect(entry, `Missing skill ${v1Skill.id}`).toBeDefined();
      expect(entry?.maxLevel).toBe(v1Skill.maxLevel);
      expect(entry?.v1Description).toBe(v1Skill.description);
    }
  });

  it("applies sprite mapping rules for iron, greed, and excludes tusk", () => {
    expect(SHADOW_CATALOG_BY_ID.iron.spriteFile).toBe("assets/sprites/shadow_iron.png");
    expect(SHADOW_CATALOG_BY_ID.greed.spriteFile).toBe("assets/sprites/shadow_greed.png");
    expect(SHADOW_CATALOG.some((s) => s.id.toLowerCase().includes("tusk"))).toBe(false);
    expect(Object.keys(SPRITE_MANIFEST).some((k) => k.toLowerCase().includes("tusk"))).toBe(false);
  });

  it("maps all 33 sprite PNG files on disk bidirectionally", () => {
    const diskFiles = fs
      .readdirSync(SPRITES_DIR)
      .filter((name) => name.endsWith(".png"))
      .sort();

    expect(diskFiles.length).toBe(33);

    const manifestFiles = Object.values(SPRITE_MANIFEST)
      .map((meta) => path.basename(meta.file))
      .sort();

    expect(manifestFiles).toEqual(diskFiles);

    for (const meta of Object.values(SPRITE_MANIFEST)) {
      const absPath = path.join(REPO_ROOT, meta.file);
      expect(fs.existsSync(absPath), `Sprite file missing: ${meta.file}`).toBe(true);
    }

    const catalogPaths = [
      ...EQUIPMENT_CATALOG.map((i) => i.spriteFile),
      ...LEGENDARY_WEAPON_CATALOG.map((i) => i.spriteFile),
      ...SHADOW_CATALOG.map((s) => s.spriteFile),
      ...SKILL_CATALOG.map((s) => s.spriteFile),
      ...ENEMY_CATALOG.map((e) => e.spriteFile),
    ];

    for (const relPath of catalogPaths) {
      expect(fs.existsSync(path.join(REPO_ROOT, relPath)), `Missing ${relPath}`).toBe(true);
    }
  });
});

describe("level curve and rank thresholds in lib/balance.ts", () => {
  it("matches exact cumulative XP checkpoints", () => {
    expect(xpToNextLevel(1)).toBe(100);
    expect(xpToNextLevel(2)).toBe(150);
    expect(totalXpForLevel(1)).toBe(0);
    expect(totalXpForLevel(2)).toBe(100);
    expect(totalXpForLevel(3)).toBe(250);
    expect(totalXpForLevel(10)).toBe(2700);
    expect(totalXpForLevel(60)).toBe(91450);
    expect(totalXpForLevel(120)).toBe(362950);
  });

  it("handles exact level boundary transitions without rounding drift", () => {
    expect(computeLevelState(-50).level).toBe(1);
    expect(computeLevelState(0)).toMatchObject({ level: 1, rank: "E", xpIntoLevel: 0, xpForNextLevel: 100 });
    expect(computeLevelState(99)).toMatchObject({ level: 1, rank: "E", xpIntoLevel: 99 });
    expect(computeLevelState(100)).toMatchObject({ level: 2, rank: "E", xpIntoLevel: 0, xpForNextLevel: 150 });
    expect(computeLevelState(249)).toMatchObject({ level: 2, rank: "E", xpIntoLevel: 149 });
    expect(computeLevelState(250)).toMatchObject({ level: 3, rank: "E", xpIntoLevel: 0, xpForNextLevel: 200 });
    expect(computeLevelState(362949)).toMatchObject({ level: 119, rank: "SSS" });
    expect(computeLevelState(362950)).toMatchObject({ level: 120, rank: "SHADOW MONARCH", xpIntoLevel: 0 });
  });

  it("maps every rank boundary accurately", () => {
    expect(computeRankFromLevel(1)).toBe("E");
    expect(computeRankFromLevel(9)).toBe("E");
    expect(computeRankFromLevel(10)).toBe("D");
    expect(computeRankFromLevel(19)).toBe("D");
    expect(computeRankFromLevel(20)).toBe("C");
    expect(computeRankFromLevel(29)).toBe("C");
    expect(computeRankFromLevel(30)).toBe("B");
    expect(computeRankFromLevel(44)).toBe("B");
    expect(computeRankFromLevel(45)).toBe("A");
    expect(computeRankFromLevel(59)).toBe("A");
    expect(computeRankFromLevel(60)).toBe("S");
    expect(computeRankFromLevel(79)).toBe("S");
    expect(computeRankFromLevel(80)).toBe("SS");
    expect(computeRankFromLevel(99)).toBe("SS");
    expect(computeRankFromLevel(100)).toBe("SSS");
    expect(computeRankFromLevel(119)).toBe("SSS");
    expect(computeRankFromLevel(120)).toBe("SHADOW MONARCH");
    expect(computeRankFromLevel(150)).toBe("SHADOW MONARCH");
  });
});
