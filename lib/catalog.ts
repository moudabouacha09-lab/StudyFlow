/**
 * Typed catalog of all v1 items, legendary weapons, consumables, shadows,
 * skills, enemies, and static sprite asset mappings.
 *
 * Uses relative string paths (`assets/sprites/<file>.png`) instead of binary
 * `require()` so this module runs cleanly in Node/Vitest tests. React Native
 * `require()` bindings belong in the UI layer (Prompt 3).
 */

import {
  CONSUMABLE_BALANCE,
  EQUIPMENT_BALANCE,
  GATE_ENEMY_THRESHOLDS_MINUTES,
  LEGENDARY_WEAPON_BALANCE,
  SHADOW_BALANCE,
  SKILL_BALANCE,
} from "./balance";

// ── ID Union Types (exact v1 IDs preserved) ──────────────────────────────

export type StandardWeaponId =
  | "wooden_sword"
  | "iron_blade"
  | "shadow_dagger"
  | "ruler_sword"
  | "shadow_monarch_blade";

export type ArmorId = "hunter_coat" | "shadow_armor" | "monarch_robe";

export type ArtifactId = "system_watch" | "elixir_of_focus";

export type EquipmentId = StandardWeaponId | ArmorId | ArtifactId;

export type LegendaryWeaponId =
  | "knight_killer"
  | "demon_king_longsword"
  | "kamish_wrath"
  | "ashborn_sword"
  | "shadow_sovereign_blade";

export type WeaponId = StandardWeaponId | LegendaryWeaponId;

export type ConsumableId = "streak_shield" | "xp_boost_1h";

export type ShadowId =
  | "kasaka"
  | "iron"
  | "tank"
  | "igris"
  | "greed"
  | "kaisel"
  | "beru"
  | "bellion";

export type SkillId =
  | "focus"
  | "memory"
  | "speed_reading"
  | "discipline"
  | "consistency"
  | "endurance";

export type EnemyId =
  | "blue_wolf"
  | "goblin_knight"
  | "stone_golem"
  | "red_drake"
  | "red_gate_boss";

export type SpriteKey =
  | "hero"
  | "coin"
  | "item_rune_stone"
  | "wooden_sword"
  | "iron_blade"
  | "shadow_dagger"
  | "ruler_sword"
  | "shadow_monarch_blade"
  | "armor_hunter_coat"
  | "armor_shadow_armor"
  | "armor_monarch_robe"
  | "artifact_system_watch"
  | "artifact_elixir_of_focus"
  | "knight_killer"
  | "demon_king_longsword"
  | "kamish_wrath"
  | "ashborn_sword"
  | "shadow_sovereign_blade"
  | "shadow_kasaka"
  | "shadow_iron"
  | "shadow_tank"
  | "shadow_igris"
  | "shadow_greed"
  | "shadow_kaisel"
  | "shadow_beru"
  | "shadow_bellion"
  | "item_streak_shield"
  | "item_xp_boost"
  | "monster_blue_wolf"
  | "monster_goblin_knight"
  | "monster_stone_golem"
  | "monster_red_drake"
  | "boss_red_gate";

// ── Sprite Manifest (all 33 PNGs verified from assets/sprites/) ──────────

export type SpriteRole =
  | "hero"
  | "currency"
  | "weapon"
  | "armor"
  | "artifact"
  | "consumable"
  | "skill"
  | "shadow"
  | "enemy"
  | "boss";

export type SpriteAssetMeta = {
  key: SpriteKey;
  file: `assets/sprites/${SpriteKey}.png`;
  role: SpriteRole;
  width: number;
  height: number;
  note?: string;
};

export const SPRITE_MANIFEST: Record<SpriteKey, SpriteAssetMeta> = {
  hero: {
    key: "hero",
    file: "assets/sprites/hero.png",
    role: "hero",
    width: 508,
    height: 508,
  },
  coin: {
    key: "coin",
    file: "assets/sprites/coin.png",
    role: "currency",
    width: 452,
    height: 452,
  },
  item_rune_stone: {
    key: "item_rune_stone",
    file: "assets/sprites/item_rune_stone.png",
    role: "skill",
    width: 424,
    height: 424,
  },
  wooden_sword: {
    key: "wooden_sword",
    file: "assets/sprites/wooden_sword.png",
    role: "weapon",
    width: 464,
    height: 464,
  },
  iron_blade: {
    key: "iron_blade",
    file: "assets/sprites/iron_blade.png",
    role: "weapon",
    width: 469,
    height: 469,
  },
  shadow_dagger: {
    key: "shadow_dagger",
    file: "assets/sprites/shadow_dagger.png",
    role: "weapon",
    width: 448,
    height: 448,
  },
  ruler_sword: {
    key: "ruler_sword",
    file: "assets/sprites/ruler_sword.png",
    role: "weapon",
    width: 475,
    height: 475,
  },
  shadow_monarch_blade: {
    key: "shadow_monarch_blade",
    file: "assets/sprites/shadow_monarch_blade.png",
    role: "weapon",
    width: 487,
    height: 487,
  },
  armor_hunter_coat: {
    key: "armor_hunter_coat",
    file: "assets/sprites/armor_hunter_coat.png",
    role: "armor",
    width: 483,
    height: 483,
  },
  armor_shadow_armor: {
    key: "armor_shadow_armor",
    file: "assets/sprites/armor_shadow_armor.png",
    role: "armor",
    width: 461,
    height: 461,
  },
  armor_monarch_robe: {
    key: "armor_monarch_robe",
    file: "assets/sprites/armor_monarch_robe.png",
    role: "armor",
    width: 517,
    height: 517,
  },
  artifact_system_watch: {
    key: "artifact_system_watch",
    file: "assets/sprites/artifact_system_watch.png",
    role: "artifact",
    width: 503,
    height: 503,
  },
  artifact_elixir_of_focus: {
    key: "artifact_elixir_of_focus",
    file: "assets/sprites/artifact_elixir_of_focus.png",
    role: "artifact",
    width: 459,
    height: 459,
  },
  knight_killer: {
    key: "knight_killer",
    file: "assets/sprites/knight_killer.png",
    role: "weapon",
    width: 481,
    height: 481,
  },
  demon_king_longsword: {
    key: "demon_king_longsword",
    file: "assets/sprites/demon_king_longsword.png",
    role: "weapon",
    width: 489,
    height: 489,
  },
  kamish_wrath: {
    key: "kamish_wrath",
    file: "assets/sprites/kamish_wrath.png",
    role: "weapon",
    width: 481,
    height: 481,
  },
  ashborn_sword: {
    key: "ashborn_sword",
    file: "assets/sprites/ashborn_sword.png",
    role: "weapon",
    width: 494,
    height: 494,
  },
  shadow_sovereign_blade: {
    key: "shadow_sovereign_blade",
    file: "assets/sprites/shadow_sovereign_blade.png",
    role: "weapon",
    width: 496,
    height: 496,
  },
  shadow_kasaka: {
    key: "shadow_kasaka",
    file: "assets/sprites/shadow_kasaka.png",
    role: "shadow",
    width: 425,
    height: 425,
  },
  shadow_iron: {
    key: "shadow_iron",
    file: "assets/sprites/shadow_iron.png",
    role: "shadow",
    width: 453,
    height: 453,
    note: "Dark shield knight sprite (per Prompt 1 [NEW] mapping).",
  },
  shadow_tank: {
    key: "shadow_tank",
    file: "assets/sprites/shadow_tank.png",
    role: "shadow",
    width: 474,
    height: 474,
  },
  shadow_igris: {
    key: "shadow_igris",
    file: "assets/sprites/shadow_igris.png",
    role: "shadow",
    width: 494,
    height: 494,
  },
  shadow_greed: {
    key: "shadow_greed",
    file: "assets/sprites/shadow_greed.png",
    role: "shadow",
    width: 454,
    height: 454,
    note: "Hooded staff figure sprite (per Prompt 1 [NEW] mapping).",
  },
  shadow_kaisel: {
    key: "shadow_kaisel",
    file: "assets/sprites/shadow_kaisel.png",
    role: "shadow",
    width: 493,
    height: 493,
  },
  shadow_beru: {
    key: "shadow_beru",
    file: "assets/sprites/shadow_beru.png",
    role: "shadow",
    width: 472,
    height: 472,
  },
  shadow_bellion: {
    key: "shadow_bellion",
    file: "assets/sprites/shadow_bellion.png",
    role: "shadow",
    width: 476,
    height: 476,
  },
  item_streak_shield: {
    key: "item_streak_shield",
    file: "assets/sprites/item_streak_shield.png",
    role: "consumable",
    width: 451,
    height: 451,
  },
  item_xp_boost: {
    key: "item_xp_boost",
    file: "assets/sprites/item_xp_boost.png",
    role: "consumable",
    width: 436,
    height: 436,
  },
  monster_blue_wolf: {
    key: "monster_blue_wolf",
    file: "assets/sprites/monster_blue_wolf.png",
    role: "enemy",
    width: 471,
    height: 471,
  },
  monster_goblin_knight: {
    key: "monster_goblin_knight",
    file: "assets/sprites/monster_goblin_knight.png",
    role: "enemy",
    width: 388,
    height: 388,
  },
  monster_stone_golem: {
    key: "monster_stone_golem",
    file: "assets/sprites/monster_stone_golem.png",
    role: "enemy",
    width: 457,
    height: 457,
  },
  monster_red_drake: {
    key: "monster_red_drake",
    file: "assets/sprites/monster_red_drake.png",
    role: "enemy",
    width: 498,
    height: 498,
  },
  boss_red_gate: {
    key: "boss_red_gate",
    file: "assets/sprites/boss_red_gate.png",
    role: "boss",
    width: 536,
    height: 536,
  },
};

// ── Effects & Catalog Entry Types ────────────────────────────────────────

export type CatalogEffect =
  | {
      type: "xp_multiplier";
      scope: "all" | "daily" | "missions_and_boss" | "boss";
      multiplier: number;
    }
  | { type: "coin_multiplier"; scope: "all"; multiplier: number }
  | { type: "penalty_xp_reduction"; ratio: number }
  | { type: "penalty_skip_weekly"; count: number }
  | { type: "full_clearance_bonus_xp"; amount: number }
  | { type: "early_study_bonus_xp"; amount: number; beforeHour: number }
  | { type: "streak_shield"; charges: number }
  | { type: "timed_xp_boost"; multiplier: number; durationMs: number };

export type EquipmentCategory = "weapon" | "armor" | "artifact";

export type ShopItemEntry<
  TId extends string = EquipmentId | LegendaryWeaponId,
  TCategory extends EquipmentCategory = EquipmentCategory,
> = {
  id: TId;
  name: string;
  nameAr: string;
  category: TCategory;
  tier: "standard" | "legendary";
  cost: number;
  legacyUnlockedAtXP: number | null;
  v1BonusText: string;
  description: string;
  effects: readonly CatalogEffect[];
  spriteKey: SpriteKey;
  spriteFile: `assets/sprites/${SpriteKey}.png`;
};

export type ConsumableCatalogEntry = {
  id: ConsumableId;
  name: string;
  category: "consumable";
  cost: number;
  description: string;
  effects: readonly CatalogEffect[];
  spriteKey: SpriteKey;
  spriteFile: `assets/sprites/${SpriteKey}.png`;
};

export type ShadowRarity = "rare" | "epic" | "legendary" | "mythic";

export type ShadowAbilityType =
  | "xp_stem_bonus"
  | "coins_mission_bonus"
  | "penalty_reduction"
  | "xp_bonus"
  | "penalty_skip_weekly"
  | "xp_global_bonus"
  | "boss_xp_bonus"
  | "coins_global_bonus"
  | "boss_coins_double"
  | "gate_xp_bonus"
  | "streak_bonus"
  | "full_clearance_multiplier"
  | "penalty_immunity_weekly";

export type ShadowAbilitySpec = {
  type: ShadowAbilityType;
  value: number;
};

export type ShadowCatalogEntry = {
  id: ShadowId;
  name: string;
  title: string;
  rarity: ShadowRarity;
  auraColor: string;
  requiredBossKills: number;
  cost: number;
  v1PassiveText: string;
  lore: string;
  abilities: readonly ShadowAbilitySpec[];
  spriteKey: SpriteKey;
  spriteFile: `assets/sprites/${SpriteKey}.png`;
  spriteNote?: string;
};

export type SkillEffectSpec =
  | { type: "daily_xp_per_level_ratio"; value: number }
  | { type: "weekly_xp_per_level_ratio"; value: number }
  | { type: "mission_coins_per_level"; value: number }
  | { type: "penalty_reduction_per_level_ratio"; value: number }
  | { type: "streak_protection_per_levels"; levelsRequired: number }
  | { type: "daily_xp_cap_per_level"; value: number };

export type SkillCatalogEntry = {
  id: SkillId;
  name: string;
  nameAr: string;
  maxLevel: number;
  v1Description: string;
  effect: SkillEffectSpec;
  spriteKey: SpriteKey;
  spriteFile: `assets/sprites/${SpriteKey}.png`;
};

export type EnemyCatalogEntry = {
  id: EnemyId;
  name: string;
  minMinutes: number;
  maxMinutesExclusive: number | null;
  isRedGateBoss: boolean;
  spriteKey: SpriteKey;
  spriteFile: `assets/sprites/${SpriteKey}.png`;
};

// ── V1 Standard Equipment Catalog (10 items — total 16,100 gold) ─────────

export const EQUIPMENT_CATALOG: readonly ShopItemEntry<EquipmentId, EquipmentCategory>[] = [
  {
    id: "wooden_sword",
    name: "Wooden Sword",
    nameAr: "السيف الخشبي",
    category: "weapon",
    tier: "standard",
    cost: EQUIPMENT_BALANCE.wooden_sword.cost,
    legacyUnlockedAtXP: EQUIPMENT_BALANCE.wooden_sword.legacyUnlockedAtXP,
    v1BonusText: "+5% XP on all missions",
    description: "سلاح المبتدئ — بداية كل أسطورة",
    effects: [
      {
        type: "xp_multiplier",
        scope: "all",
        multiplier: EQUIPMENT_BALANCE.wooden_sword.xpMultiplier,
      },
    ],
    spriteKey: "wooden_sword",
    spriteFile: SPRITE_MANIFEST.wooden_sword.file,
  },
  {
    id: "iron_blade",
    name: "Iron Blade",
    nameAr: "نصل الحديد",
    category: "weapon",
    tier: "standard",
    cost: EQUIPMENT_BALANCE.iron_blade.cost,
    legacyUnlockedAtXP: EQUIPMENT_BALANCE.iron_blade.legacyUnlockedAtXP,
    v1BonusText: "+10% XP on all missions",
    description: "سلاح الصياد المتمرس",
    effects: [
      {
        type: "xp_multiplier",
        scope: "all",
        multiplier: EQUIPMENT_BALANCE.iron_blade.xpMultiplier,
      },
    ],
    spriteKey: "iron_blade",
    spriteFile: SPRITE_MANIFEST.iron_blade.file,
  },
  {
    id: "shadow_dagger",
    name: "Shadow Dagger",
    nameAr: "خنجر الظل",
    category: "weapon",
    tier: "standard",
    cost: EQUIPMENT_BALANCE.shadow_dagger.cost,
    legacyUnlockedAtXP: EQUIPMENT_BALANCE.shadow_dagger.legacyUnlockedAtXP,
    v1BonusText: "+15% XP on missions + boss fights",
    description: "سلاح من عالم الظلام",
    effects: [
      {
        type: "xp_multiplier",
        scope: "missions_and_boss",
        multiplier: EQUIPMENT_BALANCE.shadow_dagger.xpMultiplier,
      },
    ],
    spriteKey: "shadow_dagger",
    spriteFile: SPRITE_MANIFEST.shadow_dagger.file,
  },
  {
    id: "ruler_sword",
    name: "Ruler's Sword",
    nameAr: "سيف الحاكم",
    category: "weapon",
    tier: "standard",
    cost: EQUIPMENT_BALANCE.ruler_sword.cost,
    legacyUnlockedAtXP: EQUIPMENT_BALANCE.ruler_sword.legacyUnlockedAtXP,
    v1BonusText: "+25% XP on everything",
    description: "سلاح يستحقه فقط من وصل للقمة",
    effects: [
      {
        type: "xp_multiplier",
        scope: "all",
        multiplier: EQUIPMENT_BALANCE.ruler_sword.xpMultiplier,
      },
    ],
    spriteKey: "ruler_sword",
    spriteFile: SPRITE_MANIFEST.ruler_sword.file,
  },
  {
    id: "shadow_monarch_blade",
    name: "Shadow Monarch Blade",
    nameAr: "سيف ملك الظلال",
    category: "weapon",
    tier: "standard",
    cost: EQUIPMENT_BALANCE.shadow_monarch_blade.cost,
    legacyUnlockedAtXP: EQUIPMENT_BALANCE.shadow_monarch_blade.legacyUnlockedAtXP,
    v1BonusText: "+40% XP on everything",
    description: "لا يملكه إلا Shadow Monarch واحد",
    effects: [
      {
        type: "xp_multiplier",
        scope: "all",
        multiplier: EQUIPMENT_BALANCE.shadow_monarch_blade.xpMultiplier,
      },
    ],
    spriteKey: "shadow_monarch_blade",
    spriteFile: SPRITE_MANIFEST.shadow_monarch_blade.file,
  },
  {
    id: "hunter_coat",
    name: "Hunter Coat",
    nameAr: "معطف الصياد",
    category: "armor",
    tier: "standard",
    cost: EQUIPMENT_BALANCE.hunter_coat.cost,
    legacyUnlockedAtXP: EQUIPMENT_BALANCE.hunter_coat.legacyUnlockedAtXP,
    v1BonusText: "Penalty XP reduced by 20%",
    description: "يقلل من ألم العقوبة",
    effects: [
      {
        type: "penalty_xp_reduction",
        ratio: EQUIPMENT_BALANCE.hunter_coat.penaltyXpReductionRatio,
      },
    ],
    spriteKey: "armor_hunter_coat",
    spriteFile: SPRITE_MANIFEST.armor_hunter_coat.file,
  },
  {
    id: "shadow_armor",
    name: "Shadow Armor",
    nameAr: "درع الظل",
    category: "armor",
    tier: "standard",
    cost: EQUIPMENT_BALANCE.shadow_armor.cost,
    legacyUnlockedAtXP: EQUIPMENT_BALANCE.shadow_armor.legacyUnlockedAtXP,
    v1BonusText: "One free penalty skip per week",
    description: "يحميك من عقوبة واحدة أسبوعياً",
    effects: [
      {
        type: "penalty_skip_weekly",
        count: EQUIPMENT_BALANCE.shadow_armor.penaltySkipsPerWeek,
      },
    ],
    spriteKey: "armor_shadow_armor",
    spriteFile: SPRITE_MANIFEST.armor_shadow_armor.file,
  },
  {
    id: "monarch_robe",
    name: "Monarch Robe",
    nameAr: "رداء الملك",
    category: "armor",
    tier: "standard",
    cost: EQUIPMENT_BALANCE.monarch_robe.cost,
    legacyUnlockedAtXP: EQUIPMENT_BALANCE.monarch_robe.legacyUnlockedAtXP,
    v1BonusText: "+50 XP bonus on full clearance days",
    description: "رداء لا يُرى إلا على الملوك",
    effects: [
      {
        type: "full_clearance_bonus_xp",
        amount: EQUIPMENT_BALANCE.monarch_robe.fullClearanceBonusXP,
      },
    ],
    spriteKey: "armor_monarch_robe",
    spriteFile: SPRITE_MANIFEST.armor_monarch_robe.file,
  },
  {
    id: "system_watch",
    name: "System Watch",
    nameAr: "ساعة النظام",
    category: "artifact",
    tier: "standard",
    cost: EQUIPMENT_BALANCE.system_watch.cost,
    legacyUnlockedAtXP: EQUIPMENT_BALANCE.system_watch.legacyUnlockedAtXP,
    v1BonusText: "+10 XP for every study session before 6 AM",
    description: "يكافئ أبناء الفجر",
    effects: [
      {
        type: "early_study_bonus_xp",
        amount: EQUIPMENT_BALANCE.system_watch.earlyStudyBonusXP,
        beforeHour: EQUIPMENT_BALANCE.system_watch.earlyStudyBeforeHour,
      },
    ],
    spriteKey: "artifact_system_watch",
    spriteFile: SPRITE_MANIFEST.artifact_system_watch.file,
  },
  {
    id: "elixir_of_focus",
    name: "Elixir of Focus",
    nameAr: "إكسير التركيز",
    category: "artifact",
    tier: "standard",
    cost: EQUIPMENT_BALANCE.elixir_of_focus.cost,
    legacyUnlockedAtXP: EQUIPMENT_BALANCE.elixir_of_focus.legacyUnlockedAtXP,
    v1BonusText: "Double XP on boss fights",
    description: "يضاعف قوتك في المعارك الكبرى",
    effects: [
      {
        type: "xp_multiplier",
        scope: "boss",
        multiplier: EQUIPMENT_BALANCE.elixir_of_focus.bossXpMultiplier,
      },
    ],
    spriteKey: "artifact_elixir_of_focus",
    spriteFile: SPRITE_MANIFEST.artifact_elixir_of_focus.file,
  },
] as const;

// ── V1 Legendary Weapons Catalog (5 items — total 12,200 gold) ───────────

export const LEGENDARY_WEAPON_CATALOG: readonly ShopItemEntry<LegendaryWeaponId, "weapon">[] = [
  {
    id: "knight_killer",
    name: "Knight Killer",
    nameAr: "قاتل الفرسان",
    category: "weapon",
    tier: "legendary",
    cost: LEGENDARY_WEAPON_BALANCE.knight_killer.cost,
    legacyUnlockedAtXP: null,
    v1BonusText: "+10% XP on daily missions",
    description: "سيف صُنع لاصطياد الفرسان الأقوياء",
    effects: [
      {
        type: "xp_multiplier",
        scope: "daily",
        multiplier: LEGENDARY_WEAPON_BALANCE.knight_killer.multiplier,
      },
    ],
    spriteKey: "knight_killer",
    spriteFile: SPRITE_MANIFEST.knight_killer.file,
  },
  {
    id: "demon_king_longsword",
    name: "Demon King's Longsword",
    nameAr: "سيف ملك الشياطين",
    category: "weapon",
    tier: "legendary",
    cost: LEGENDARY_WEAPON_BALANCE.demon_king_longsword.cost,
    legacyUnlockedAtXP: null,
    v1BonusText: "+20% XP on boss fights",
    description: "سلاح ملك الشياطين بالا",
    effects: [
      {
        type: "xp_multiplier",
        scope: "boss",
        multiplier: LEGENDARY_WEAPON_BALANCE.demon_king_longsword.multiplier,
      },
    ],
    spriteKey: "demon_king_longsword",
    spriteFile: SPRITE_MANIFEST.demon_king_longsword.file,
  },
  {
    id: "kamish_wrath",
    name: "Kamish's Wrath",
    nameAr: "غضب كاميش",
    category: "weapon",
    tier: "legendary",
    cost: LEGENDARY_WEAPON_BALANCE.kamish_wrath.cost,
    legacyUnlockedAtXP: null,
    v1BonusText: "+25% Coin rewards",
    description: "مصنوع من ناب أقوى تنين",
    effects: [
      {
        type: "coin_multiplier",
        scope: "all",
        multiplier: LEGENDARY_WEAPON_BALANCE.kamish_wrath.multiplier,
      },
    ],
    spriteKey: "kamish_wrath",
    spriteFile: SPRITE_MANIFEST.kamish_wrath.file,
  },
  {
    id: "ashborn_sword",
    name: "Ashborn's Sword",
    nameAr: "سيف آشبورن",
    category: "weapon",
    tier: "legendary",
    cost: LEGENDARY_WEAPON_BALANCE.ashborn_sword.cost,
    legacyUnlockedAtXP: null,
    v1BonusText: "+30% XP on everything",
    description: "سلاح ملك الظلال الأصلي",
    effects: [
      {
        type: "xp_multiplier",
        scope: "all",
        multiplier: LEGENDARY_WEAPON_BALANCE.ashborn_sword.multiplier,
      },
    ],
    spriteKey: "ashborn_sword",
    spriteFile: SPRITE_MANIFEST.ashborn_sword.file,
  },
  {
    id: "shadow_sovereign_blade",
    name: "Shadow Sovereign Blade",
    nameAr: "نصل ملك الظلال",
    category: "weapon",
    tier: "legendary",
    cost: LEGENDARY_WEAPON_BALANCE.shadow_sovereign_blade.cost,
    legacyUnlockedAtXP: null,
    v1BonusText: "+50% XP on everything",
    description: "لا يحمله إلا من أيقظ جميع الظلال",
    effects: [
      {
        type: "xp_multiplier",
        scope: "all",
        multiplier: LEGENDARY_WEAPON_BALANCE.shadow_sovereign_blade.multiplier,
      },
    ],
    spriteKey: "shadow_sovereign_blade",
    spriteFile: SPRITE_MANIFEST.shadow_sovereign_blade.file,
  },
] as const;

// ── V2 Consumables Catalog ───────────────────────────────────────────────

export const CONSUMABLE_CATALOG: readonly ConsumableCatalogEntry[] = [
  {
    id: "streak_shield",
    name: "Streak Shield",
    category: "consumable",
    cost: CONSUMABLE_BALANCE.streak_shield.cost,
    description: "Protects your streak for one missed day.",
    effects: [{ type: "streak_shield", charges: 1 }],
    spriteKey: "item_streak_shield",
    spriteFile: SPRITE_MANIFEST.item_streak_shield.file,
  },
  {
    id: "xp_boost_1h",
    name: "XP Boost x2 (1h)",
    category: "consumable",
    cost: CONSUMABLE_BALANCE.xp_boost_1h.cost,
    description: "Doubles session XP for 1 hour.",
    effects: [
      {
        type: "timed_xp_boost",
        multiplier: CONSUMABLE_BALANCE.xp_boost_1h.multiplier,
        durationMs: CONSUMABLE_BALANCE.xp_boost_1h.durationMs,
      },
    ],
    spriteKey: "item_xp_boost",
    spriteFile: SPRITE_MANIFEST.item_xp_boost.file,
  },
] as const;

// ── V1 Shadow Army Catalog (8 shadows — Tusk intentionally omitted) ──────

export const SHADOW_CATALOG: readonly ShadowCatalogEntry[] = [
  {
    id: "kasaka",
    name: "كاساكا",
    title: "Kasaka",
    rarity: "rare",
    auraColor: "#00ff88",
    requiredBossKills: SHADOW_BALANCE.kasaka.requiredBossKills,
    cost: SHADOW_BALANCE.kasaka.cost,
    v1PassiveText: "+25% XP on Maths/Physics/Science + 20 bonus coins/mission",
    lore: "أول ظل يُستدعى — ولاؤه لا حدود له",
    abilities: [
      { type: "xp_stem_bonus", value: SHADOW_BALANCE.kasaka.xpStemBonus },
      { type: "coins_mission_bonus", value: SHADOW_BALANCE.kasaka.coinsMissionBonus },
    ],
    spriteKey: "shadow_kasaka",
    spriteFile: SPRITE_MANIFEST.shadow_kasaka.file,
  },
  {
    id: "iron",
    name: "أيرون",
    title: "Iron",
    rarity: "rare",
    auraColor: "#8888ff",
    requiredBossKills: SHADOW_BALANCE.iron.requiredBossKills,
    cost: SHADOW_BALANCE.iron.cost,
    v1PassiveText: "-50% penalty XP loss + 10% all XP",
    lore: "درعك في أحلك اللحظات",
    abilities: [
      { type: "penalty_reduction", value: SHADOW_BALANCE.iron.penaltyReduction },
      { type: "xp_bonus", value: SHADOW_BALANCE.iron.xpBonus },
    ],
    spriteKey: "shadow_iron",
    spriteFile: SPRITE_MANIFEST.shadow_iron.file,
    spriteNote: SPRITE_MANIFEST.shadow_iron.note,
  },
  {
    id: "tank",
    name: "تانك",
    title: "Tank",
    rarity: "epic",
    auraColor: "#44aaff",
    requiredBossKills: SHADOW_BALANCE.tank.requiredBossKills,
    cost: SHADOW_BALANCE.tank.cost,
    v1PassiveText: "1 FREE penalty skip/WEEK + -20% penalty damage",
    lore: "الحارس الذي لا ينام — يُسقط عقوبة كاملة أسبوعياً",
    abilities: [
      { type: "penalty_skip_weekly", value: SHADOW_BALANCE.tank.penaltySkipWeekly },
      { type: "penalty_reduction", value: SHADOW_BALANCE.tank.penaltyReduction },
    ],
    spriteKey: "shadow_tank",
    spriteFile: SPRITE_MANIFEST.shadow_tank.file,
  },
  {
    id: "igris",
    name: "إغريس",
    title: "Igris",
    rarity: "epic",
    auraColor: "#ff4444",
    requiredBossKills: SHADOW_BALANCE.igris.requiredBossKills,
    cost: SHADOW_BALANCE.igris.cost,
    v1PassiveText: "+30% ALL XP globally + +30% Boss XP",
    lore: "الفارس الأحمر — الأكثر ولاءً في جيش الظلال",
    abilities: [
      { type: "xp_global_bonus", value: SHADOW_BALANCE.igris.xpGlobalBonus },
      { type: "boss_xp_bonus", value: SHADOW_BALANCE.igris.bossXpBonus },
    ],
    spriteKey: "shadow_igris",
    spriteFile: SPRITE_MANIFEST.shadow_igris.file,
  },
  {
    id: "greed",
    name: "غريد",
    title: "Greed",
    rarity: "epic",
    auraColor: "#ffaa00",
    requiredBossKills: SHADOW_BALANCE.greed.requiredBossKills,
    cost: SHADOW_BALANCE.greed.cost,
    v1PassiveText: "+40% ALL coins + x2 coins from Boss fights",
    lore: "الجشع — يحوّل كل انتصار إلى ثروة",
    abilities: [
      { type: "coins_global_bonus", value: SHADOW_BALANCE.greed.coinsGlobalBonus },
      { type: "boss_coins_double", value: SHADOW_BALANCE.greed.bossCoinsDouble },
    ],
    spriteKey: "shadow_greed",
    spriteFile: SPRITE_MANIFEST.shadow_greed.file,
    spriteNote: SPRITE_MANIFEST.shadow_greed.note,
  },
  {
    id: "kaisel",
    name: "كايسل",
    title: "Kaisel",
    rarity: "legendary",
    auraColor: "#ff6600",
    requiredBossKills: SHADOW_BALANCE.kaisel.requiredBossKills,
    cost: SHADOW_BALANCE.kaisel.cost,
    v1PassiveText: "+50% Boss XP + 30% Gate XP + 10% global XP",
    lore: "تنين الظلام — يحرق كل بوابة يدخلها",
    abilities: [
      { type: "boss_xp_bonus", value: SHADOW_BALANCE.kaisel.bossXpBonus },
      { type: "gate_xp_bonus", value: SHADOW_BALANCE.kaisel.gateXpBonus },
      { type: "xp_global_bonus", value: SHADOW_BALANCE.kaisel.xpGlobalBonus },
    ],
    spriteKey: "shadow_kaisel",
    spriteFile: SPRITE_MANIFEST.shadow_kaisel.file,
  },
  {
    id: "beru",
    name: "بيرو",
    title: "Beru",
    rarity: "legendary",
    auraColor: "#00ffff",
    requiredBossKills: SHADOW_BALANCE.beru.requiredBossKills,
    cost: SHADOW_BALANCE.beru.cost,
    v1PassiveText: "+40% ALL XP + 40% coins + 15 bonus XP per streak day",
    lore: "ملك النمل — قوته تتضاعف مع كل يوم انتصار",
    abilities: [
      { type: "xp_global_bonus", value: SHADOW_BALANCE.beru.xpGlobalBonus },
      { type: "coins_global_bonus", value: SHADOW_BALANCE.beru.coinsGlobalBonus },
      { type: "streak_bonus", value: SHADOW_BALANCE.beru.streakBonusXP },
    ],
    spriteKey: "shadow_beru",
    spriteFile: SPRITE_MANIFEST.shadow_beru.file,
  },
  {
    id: "bellion",
    name: "بيليون",
    title: "Bellion",
    rarity: "mythic",
    auraColor: "#ffffff",
    requiredBossKills: SHADOW_BALANCE.bellion.requiredBossKills,
    cost: SHADOW_BALANCE.bellion.cost,
    v1PassiveText: "x3 Full Clearance + 30% XP + 30% coins + 1 penalty immunity/weekly",
    lore: "الجنرال الأعظم — يقف بجانب Shadow Monarch وحده",
    abilities: [
      {
        type: "full_clearance_multiplier",
        value: SHADOW_BALANCE.bellion.fullClearanceMultiplier,
      },
      { type: "xp_global_bonus", value: SHADOW_BALANCE.bellion.xpGlobalBonus },
      { type: "coins_global_bonus", value: SHADOW_BALANCE.bellion.coinsGlobalBonus },
      {
        type: "penalty_immunity_weekly",
        value: SHADOW_BALANCE.bellion.penaltyImmunityWeekly,
      },
    ],
    spriteKey: "shadow_bellion",
    spriteFile: SPRITE_MANIFEST.shadow_bellion.file,
  },
] as const;

// ── V1 Skill Tree Catalog (6 skills) ─────────────────────────────────────

export const SKILL_CATALOG: readonly SkillCatalogEntry[] = [
  {
    id: "focus",
    name: "Focus",
    nameAr: "التركيز",
    maxLevel: SKILL_BALANCE.focus.maxLevel,
    v1Description: "+2% XP per level on daily missions",
    effect: {
      type: "daily_xp_per_level_ratio",
      value: SKILL_BALANCE.focus.dailyXpPerLevelRatio,
    },
    spriteKey: "item_rune_stone",
    spriteFile: SPRITE_MANIFEST.item_rune_stone.file,
  },
  {
    id: "memory",
    name: "Memory",
    nameAr: "الذاكرة",
    maxLevel: SKILL_BALANCE.memory.maxLevel,
    v1Description: "+2% XP per level on weekly missions",
    effect: {
      type: "weekly_xp_per_level_ratio",
      value: SKILL_BALANCE.memory.weeklyXpPerLevelRatio,
    },
    spriteKey: "item_rune_stone",
    spriteFile: SPRITE_MANIFEST.item_rune_stone.file,
  },
  {
    id: "speed_reading",
    name: "Speed Reading",
    nameAr: "القراءة السريعة",
    maxLevel: SKILL_BALANCE.speed_reading.maxLevel,
    v1Description: "+5 Coins per level on mission completion",
    effect: {
      type: "mission_coins_per_level",
      value: SKILL_BALANCE.speed_reading.coinsPerLevel,
    },
    spriteKey: "item_rune_stone",
    spriteFile: SPRITE_MANIFEST.item_rune_stone.file,
  },
  {
    id: "discipline",
    name: "Discipline",
    nameAr: "الانضباط",
    maxLevel: SKILL_BALANCE.discipline.maxLevel,
    v1Description: "-3% penalty per level",
    effect: {
      type: "penalty_reduction_per_level_ratio",
      value: SKILL_BALANCE.discipline.penaltyReductionPerLevelRatio,
    },
    spriteKey: "item_rune_stone",
    spriteFile: SPRITE_MANIFEST.item_rune_stone.file,
  },
  {
    id: "consistency",
    name: "Consistency",
    nameAr: "الاستمرارية",
    maxLevel: SKILL_BALANCE.consistency.maxLevel,
    v1Description: "+1 streak protection per 5 levels",
    effect: {
      type: "streak_protection_per_levels",
      levelsRequired: SKILL_BALANCE.consistency.levelsPerStreakProtection,
    },
    spriteKey: "item_rune_stone",
    spriteFile: SPRITE_MANIFEST.item_rune_stone.file,
  },
  {
    id: "endurance",
    name: "Endurance",
    nameAr: "التحمل",
    maxLevel: SKILL_BALANCE.endurance.maxLevel,
    v1Description: "+50 daily XP cap per level",
    effect: {
      type: "daily_xp_cap_per_level",
      value: SKILL_BALANCE.endurance.dailyXpCapPerLevel,
    },
    spriteKey: "item_rune_stone",
    spriteFile: SPRITE_MANIFEST.item_rune_stone.file,
  },
] as const;

// ── Gate Enemy Catalog (from Prompt 4 duration tiers) ────────────────────

export const ENEMY_CATALOG: readonly EnemyCatalogEntry[] = [
  {
    id: "blue_wolf",
    name: "Blue Wolf",
    minMinutes: 0,
    maxMinutesExclusive: GATE_ENEMY_THRESHOLDS_MINUTES.blue_wolf_maxExclusive,
    isRedGateBoss: false,
    spriteKey: "monster_blue_wolf",
    spriteFile: SPRITE_MANIFEST.monster_blue_wolf.file,
  },
  {
    id: "goblin_knight",
    name: "Goblin Knight",
    minMinutes: GATE_ENEMY_THRESHOLDS_MINUTES.blue_wolf_maxExclusive,
    maxMinutesExclusive: GATE_ENEMY_THRESHOLDS_MINUTES.goblin_knight_maxExclusive,
    isRedGateBoss: false,
    spriteKey: "monster_goblin_knight",
    spriteFile: SPRITE_MANIFEST.monster_goblin_knight.file,
  },
  {
    id: "stone_golem",
    name: "Stone Golem",
    minMinutes: GATE_ENEMY_THRESHOLDS_MINUTES.goblin_knight_maxExclusive,
    maxMinutesExclusive: GATE_ENEMY_THRESHOLDS_MINUTES.stone_golem_maxExclusive,
    isRedGateBoss: false,
    spriteKey: "monster_stone_golem",
    spriteFile: SPRITE_MANIFEST.monster_stone_golem.file,
  },
  {
    id: "red_drake",
    name: "Red Drake",
    minMinutes: GATE_ENEMY_THRESHOLDS_MINUTES.stone_golem_maxExclusive,
    maxMinutesExclusive: GATE_ENEMY_THRESHOLDS_MINUTES.red_drake_maxExclusive,
    isRedGateBoss: false,
    spriteKey: "monster_red_drake",
    spriteFile: SPRITE_MANIFEST.monster_red_drake.file,
  },
  {
    id: "red_gate_boss",
    name: "Red Gate Boss",
    minMinutes: GATE_ENEMY_THRESHOLDS_MINUTES.red_gate_boss_min,
    maxMinutesExclusive: null,
    isRedGateBoss: true,
    spriteKey: "boss_red_gate",
    spriteFile: SPRITE_MANIFEST.boss_red_gate.file,
  },
] as const;

// ── Totals & Lookups ─────────────────────────────────────────────────────

export const V1_EQUIPMENT_TOTAL_GOLD: number = EQUIPMENT_CATALOG.reduce(
  (sum, item) => sum + item.cost,
  0,
);

export const V1_LEGENDARY_TOTAL_GOLD: number = LEGENDARY_WEAPON_CATALOG.reduce(
  (sum, item) => sum + item.cost,
  0,
);

/** Matches THE-SYSTEM-PROMPTS.md line 64: 16,100 + 12,200 = 28,300 gold. */
export const V1_SHOP_TOTAL_GOLD: number =
  V1_EQUIPMENT_TOTAL_GOLD + V1_LEGENDARY_TOTAL_GOLD;

export const SHOP_CATALOG_BY_ID: Record<
  EquipmentId | LegendaryWeaponId,
  ShopItemEntry<EquipmentId | LegendaryWeaponId, EquipmentCategory>
> = Object.fromEntries(
  [...EQUIPMENT_CATALOG, ...LEGENDARY_WEAPON_CATALOG].map((item) => [item.id, item]),
) as Record<
  EquipmentId | LegendaryWeaponId,
  ShopItemEntry<EquipmentId | LegendaryWeaponId, EquipmentCategory>
>;

export const CONSUMABLE_CATALOG_BY_ID: Record<ConsumableId, ConsumableCatalogEntry> =
  Object.fromEntries(
    CONSUMABLE_CATALOG.map((item) => [item.id, item]),
  ) as Record<ConsumableId, ConsumableCatalogEntry>;

export const SHADOW_CATALOG_BY_ID: Record<ShadowId, ShadowCatalogEntry> =
  Object.fromEntries(
    SHADOW_CATALOG.map((shadow) => [shadow.id, shadow]),
  ) as Record<ShadowId, ShadowCatalogEntry>;

export const SKILL_CATALOG_BY_ID: Record<SkillId, SkillCatalogEntry> =
  Object.fromEntries(
    SKILL_CATALOG.map((skill) => [skill.id, skill]),
  ) as Record<SkillId, SkillCatalogEntry>;

export const ENEMY_CATALOG_BY_ID: Record<EnemyId, EnemyCatalogEntry> =
  Object.fromEntries(
    ENEMY_CATALOG.map((enemy) => [enemy.id, enemy]),
  ) as Record<EnemyId, EnemyCatalogEntry>;

// ── Type Guards ──────────────────────────────────────────────────────────

const EQUIPMENT_ID_SET = new Set<string>(EQUIPMENT_CATALOG.map((i) => i.id));
const STANDARD_WEAPON_ID_SET = new Set<string>(
  EQUIPMENT_CATALOG.filter((i) => i.category === "weapon").map((i) => i.id),
);
const ARMOR_ID_SET = new Set<string>(
  EQUIPMENT_CATALOG.filter((i) => i.category === "armor").map((i) => i.id),
);
const ARTIFACT_ID_SET = new Set<string>(
  EQUIPMENT_CATALOG.filter((i) => i.category === "artifact").map((i) => i.id),
);
const LEGENDARY_WEAPON_ID_SET = new Set<string>(
  LEGENDARY_WEAPON_CATALOG.map((i) => i.id),
);
const CONSUMABLE_ID_SET = new Set<string>(CONSUMABLE_CATALOG.map((i) => i.id));
const SHADOW_ID_SET = new Set<string>(SHADOW_CATALOG.map((s) => s.id));
const SKILL_ID_SET = new Set<string>(SKILL_CATALOG.map((s) => s.id));
const ENEMY_ID_SET = new Set<string>(ENEMY_CATALOG.map((e) => e.id));

export function isEquipmentId(value: unknown): value is EquipmentId {
  return typeof value === "string" && EQUIPMENT_ID_SET.has(value);
}

export function isStandardWeaponId(value: unknown): value is StandardWeaponId {
  return typeof value === "string" && STANDARD_WEAPON_ID_SET.has(value);
}

export function isLegendaryWeaponId(value: unknown): value is LegendaryWeaponId {
  return typeof value === "string" && LEGENDARY_WEAPON_ID_SET.has(value);
}

export function isWeaponId(value: unknown): value is WeaponId {
  return isStandardWeaponId(value) || isLegendaryWeaponId(value);
}

export function isArmorId(value: unknown): value is ArmorId {
  return typeof value === "string" && ARMOR_ID_SET.has(value);
}

export function isArtifactId(value: unknown): value is ArtifactId {
  return typeof value === "string" && ARTIFACT_ID_SET.has(value);
}

export function isConsumableId(value: unknown): value is ConsumableId {
  return typeof value === "string" && CONSUMABLE_ID_SET.has(value);
}

export function isShadowId(value: unknown): value is ShadowId {
  return typeof value === "string" && SHADOW_ID_SET.has(value);
}

export function isSkillId(value: unknown): value is SkillId {
  return typeof value === "string" && SKILL_ID_SET.has(value);
}

export function isEnemyId(value: unknown): value is EnemyId {
  return typeof value === "string" && ENEMY_ID_SET.has(value);
}
