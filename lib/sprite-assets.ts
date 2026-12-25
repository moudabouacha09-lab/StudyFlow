/**
 * Static React Native require() map for every verified sprite in SPRITE_MANIFEST.
 * All 33 PNG assets come verbatim from assets/sprites/ — never generated or replaced.
 */

import type { ImageSourcePropType } from "react-native";

import type { SpriteKey } from "./catalog";

export const SPRITE_SOURCES: Record<SpriteKey, ImageSourcePropType> = {
  hero: require("@/assets/sprites/hero.png"),
  coin: require("@/assets/sprites/coin.png"),
  item_rune_stone: require("@/assets/sprites/item_rune_stone.png"),
  wooden_sword: require("@/assets/sprites/wooden_sword.png"),
  iron_blade: require("@/assets/sprites/iron_blade.png"),
  shadow_dagger: require("@/assets/sprites/shadow_dagger.png"),
  ruler_sword: require("@/assets/sprites/ruler_sword.png"),
  shadow_monarch_blade: require("@/assets/sprites/shadow_monarch_blade.png"),
  armor_hunter_coat: require("@/assets/sprites/armor_hunter_coat.png"),
  armor_shadow_armor: require("@/assets/sprites/armor_shadow_armor.png"),
  armor_monarch_robe: require("@/assets/sprites/armor_monarch_robe.png"),
  artifact_system_watch: require("@/assets/sprites/artifact_system_watch.png"),
  artifact_elixir_of_focus: require("@/assets/sprites/artifact_elixir_of_focus.png"),
  knight_killer: require("@/assets/sprites/knight_killer.png"),
  demon_king_longsword: require("@/assets/sprites/demon_king_longsword.png"),
  kamish_wrath: require("@/assets/sprites/kamish_wrath.png"),
  ashborn_sword: require("@/assets/sprites/ashborn_sword.png"),
  shadow_sovereign_blade: require("@/assets/sprites/shadow_sovereign_blade.png"),
  shadow_kasaka: require("@/assets/sprites/shadow_kasaka.png"),
  shadow_iron: require("@/assets/sprites/shadow_iron.png"),
  shadow_tank: require("@/assets/sprites/shadow_tank.png"),
  shadow_igris: require("@/assets/sprites/shadow_igris.png"),
  shadow_greed: require("@/assets/sprites/shadow_greed.png"),
  shadow_kaisel: require("@/assets/sprites/shadow_kaisel.png"),
  shadow_beru: require("@/assets/sprites/shadow_beru.png"),
  shadow_bellion: require("@/assets/sprites/shadow_bellion.png"),
  item_streak_shield: require("@/assets/sprites/item_streak_shield.png"),
  item_xp_boost: require("@/assets/sprites/item_xp_boost.png"),
  monster_blue_wolf: require("@/assets/sprites/monster_blue_wolf.png"),
  monster_goblin_knight: require("@/assets/sprites/monster_goblin_knight.png"),
  monster_stone_golem: require("@/assets/sprites/monster_stone_golem.png"),
  monster_red_drake: require("@/assets/sprites/monster_red_drake.png"),
  boss_red_gate: require("@/assets/sprites/boss_red_gate.png"),
};
