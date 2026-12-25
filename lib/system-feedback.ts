/**
 * Unified preloaded expo-audio + expo-haptics feedback service for THE SYSTEM v2.
 * Honors silent mode (`playsInSilentMode: false`), soundEnabled, hapticsEnabled,
 * and Ultra Battery Saver. Safe no-op on web and audio init failures.
 */

import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
} from "expo-audio";
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export type SystemFeedbackCue =
  | "tap"
  | "window_open"
  | "tab_change"
  | "confirm"
  | "quest_done"
  | "gate_clear"
  | "level_up"
  | "alarm"
  | "heartbeat"
  | "arise";

export type FeedbackOptions = {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  ultraBatterySaver: boolean;
};

type SoundAssetKey = "popup" | "slash" | "levelup" | "heartbeat" | "arise";

const SOUND_SOURCES: Record<SoundAssetKey, number> = {
  popup: require("@/assets/sounds/system-popup.mp3"),
  slash: require("@/assets/sounds/sword-slash.mp3"),
  levelup: require("@/assets/sounds/levelup.mp3"),
  heartbeat: require("@/assets/sounds/Hearbeat.mp3"),
  arise: require("@/assets/sounds/arise.mp3"),
};

const CUE_CONFIG: Record<
  SystemFeedbackCue,
  {
    asset: SoundAssetKey;
    volume: number;
    playbackRate: number;
    haptic: "light" | "medium" | "heavy" | "success" | "warning" | "selection";
  }
> = {
  tap: { asset: "popup", volume: 0.22, playbackRate: 1.35, haptic: "light" },
  window_open: { asset: "popup", volume: 0.32, playbackRate: 0.95, haptic: "light" },
  tab_change: { asset: "popup", volume: 0.16, playbackRate: 1.6, haptic: "selection" },
  confirm: { asset: "popup", volume: 0.45, playbackRate: 1.1, haptic: "medium" },
  quest_done: { asset: "popup", volume: 0.55, playbackRate: 1.18, haptic: "success" },
  gate_clear: { asset: "slash", volume: 0.85, playbackRate: 1.0, haptic: "heavy" },
  level_up: { asset: "levelup", volume: 0.9, playbackRate: 1.0, haptic: "heavy" },
  alarm: { asset: "heartbeat", volume: 0.68, playbackRate: 1.3, haptic: "warning" },
  heartbeat: { asset: "heartbeat", volume: 0.78, playbackRate: 1.0, haptic: "heavy" },
  arise: { asset: "arise", volume: 0.9, playbackRate: 1.0, haptic: "heavy" },
};

const players = new Map<SoundAssetKey, AudioPlayer>();
let audioModeReady = false;
let preloadPromise: Promise<void> | null = null;

async function ensureAudioMode(): Promise<boolean> {
  if (Platform.OS === "web") {
    return false;
  }
  if (audioModeReady) {
    return true;
  }
  try {
    await setAudioModeAsync({
      playsInSilentMode: false,
      allowsRecording: false,
      shouldPlayInBackground: false,
      interruptionMode: "duckOthers",
      shouldRouteThroughEarpiece: false,
    });
    audioModeReady = true;
    return true;
  } catch {
    return false;
  }
}

export async function preloadSystemFeedback(): Promise<void> {
  if (Platform.OS === "web") {
    return;
  }
  if (preloadPromise) {
    return preloadPromise;
  }
  preloadPromise = (async () => {
    const ok = await ensureAudioMode();
    if (!ok) {
      return;
    }
    for (const [key, source] of Object.entries(SOUND_SOURCES) as Array<
      [SoundAssetKey, number]
    >) {
      if (players.has(key)) {
        continue;
      }
      try {
        const player = createAudioPlayer(source, {
          keepAudioSessionActive: false,
          updateInterval: 250,
        });
        players.set(key, player);
      } catch {
        // Ignore individual preload failures to keep the app offline-safe.
      }
    }
  })().finally(() => {
    preloadPromise = null;
  });

  return preloadPromise;
}

async function triggerHaptic(
  kind: (typeof CUE_CONFIG)[SystemFeedbackCue]["haptic"],
): Promise<void> {
  if (Platform.OS === "web") {
    return;
  }
  try {
    switch (kind) {
      case "light":
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        break;
      case "medium":
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        break;
      case "heavy":
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        break;
      case "selection":
        await Haptics.selectionAsync();
        break;
      case "success":
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        break;
      case "warning":
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        break;
    }
  } catch {
    // Ignore unsupported haptic engines.
  }
}

export async function playSystemFeedback(
  cue: SystemFeedbackCue,
  options: FeedbackOptions,
): Promise<void> {
  const config = CUE_CONFIG[cue];
  const allowSound = options.soundEnabled && !options.ultraBatterySaver;
  const allowHaptics = options.hapticsEnabled && !options.ultraBatterySaver;

  if (allowHaptics) {
    void triggerHaptic(config.haptic);
  }

  if (!allowSound || Platform.OS === "web") {
    return;
  }

  const ok = await ensureAudioMode();
  if (!ok) {
    return;
  }

  try {
    let player = players.get(config.asset);
    if (!player) {
      player = createAudioPlayer(SOUND_SOURCES[config.asset], {
        keepAudioSessionActive: false,
        updateInterval: 250,
      });
      players.set(config.asset, player);
    }
    player.volume = config.volume;
    try {
      player.playbackRate = config.playbackRate;
    } catch {
      // Some Android decoders reject playbackRate changes; fall back to 1.0x.
    }
    await player.seekTo(0);
    player.play();
  } catch {
    // Never interrupt user actions when audio playback fails.
  }
}
