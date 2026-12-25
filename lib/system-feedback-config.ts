/**
 * Pure TypeScript SFX and haptics routing config for THE SYSTEM v2.
 * Kept free of Expo/React Native imports so cue mapping, volume scaling,
 * and cooldown suppression can be unit-tested directly in Vitest.
 */

export type SystemFeedbackCue =
  | "tap"
  | "window_open"
  | "system_message"
  | "tab_change"
  | "confirm"
  | "quest_done"
  | "gate_clear"
  | "level_up"
  | "alarm"
  | "heartbeat"
  | "arise";

export type FeedbackAssetKey =
  | "click"
  | "popup"
  | "slash"
  | "levelup"
  | "heartbeat"
  | "arise";

export type FeedbackHapticKind =
  | "light"
  | "medium"
  | "heavy"
  | "success"
  | "warning"
  | "selection";

export type FeedbackOptions = {
  soundEnabled: boolean;
  sfxVolume: number;
  hapticsEnabled: boolean;
  ultraBatterySaver: boolean;
};

export type FeedbackCueRule = {
  asset: FeedbackAssetKey | null;
  baseVolume: number;
  playbackRate: number;
  haptic: FeedbackHapticKind;
  cooldownMs: number;
};

export const FEEDBACK_CUE_RULES: Record<SystemFeedbackCue, FeedbackCueRule> = {
  tab_change: {
    asset: null,
    baseVolume: 0,
    playbackRate: 1.0,
    haptic: "selection",
    cooldownMs: 0,
  },
  tap: {
    asset: "click",
    baseVolume: 0.2,
    playbackRate: 1.0,
    haptic: "light",
    cooldownMs: 60,
  },
  confirm: {
    asset: "click",
    baseVolume: 0.28,
    playbackRate: 1.0,
    haptic: "medium",
    cooldownMs: 60,
  },
  window_open: {
    asset: "popup",
    baseVolume: 0.48,
    playbackRate: 1.0,
    haptic: "light",
    cooldownMs: 300,
  },
  system_message: {
    asset: "popup",
    baseVolume: 0.5,
    playbackRate: 1.0,
    haptic: "light",
    cooldownMs: 300,
  },
  quest_done: {
    asset: "popup",
    baseVolume: 0.58,
    playbackRate: 1.0,
    haptic: "success",
    cooldownMs: 300,
  },
  gate_clear: {
    asset: "slash",
    baseVolume: 0.8,
    playbackRate: 1.0,
    haptic: "heavy",
    cooldownMs: 250,
  },
  level_up: {
    asset: "levelup",
    baseVolume: 0.85,
    playbackRate: 1.0,
    haptic: "heavy",
    cooldownMs: 400,
  },
  alarm: {
    asset: "heartbeat",
    baseVolume: 0.62,
    playbackRate: 1.2,
    haptic: "warning",
    cooldownMs: 250,
  },
  heartbeat: {
    asset: "heartbeat",
    baseVolume: 0.72,
    playbackRate: 1.0,
    haptic: "heavy",
    cooldownMs: 200,
  },
  arise: {
    asset: "arise",
    baseVolume: 0.85,
    playbackRate: 1.0,
    haptic: "heavy",
    cooldownMs: 400,
  },
};

export type ResolvedFeedbackAction = {
  shouldPlaySound: boolean;
  asset: FeedbackAssetKey | null;
  effectiveVolume: number;
  playbackRate: number;
  cooldownMs: number;
  shouldTriggerHaptic: boolean;
  haptic: FeedbackHapticKind;
};

export function resolveFeedbackAction(
  cue: SystemFeedbackCue,
  options: FeedbackOptions,
): ResolvedFeedbackAction {
  const rule = FEEDBACK_CUE_RULES[cue];
  const masterVolume = Number.isFinite(options.sfxVolume)
    ? Math.max(0, Math.min(1, options.sfxVolume))
    : 0.7;
  const allowHaptics = options.hapticsEnabled && !options.ultraBatterySaver;
  const allowSound =
    options.soundEnabled &&
    !options.ultraBatterySaver &&
    masterVolume > 0 &&
    rule.asset !== null;
  const effectiveVolume = allowSound
    ? Math.max(0, Math.min(1, Math.round(rule.baseVolume * masterVolume * 1000) / 1000))
    : 0;
  const shouldPlaySound = allowSound && effectiveVolume > 0;

  return {
    shouldPlaySound,
    asset: shouldPlaySound ? rule.asset : null,
    effectiveVolume,
    playbackRate: rule.playbackRate,
    cooldownMs: rule.cooldownMs,
    shouldTriggerHaptic: allowHaptics,
    haptic: rule.haptic,
  };
}

export function shouldSuppressByCooldown(
  lastPlayedByAsset: Map<FeedbackAssetKey, number>,
  asset: FeedbackAssetKey,
  nowMs: number,
  cooldownMs: number,
): boolean {
  if (cooldownMs > 0) {
    const prev = lastPlayedByAsset.get(asset);
    if (prev !== undefined && nowMs - prev < cooldownMs) {
      return true;
    }
  }
  lastPlayedByAsset.set(asset, nowMs);
  return false;
}
