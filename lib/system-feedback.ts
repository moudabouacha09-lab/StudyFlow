/**
 * Unified preloaded expo-audio + expo-haptics feedback service for THE SYSTEM v2.
 * Honors silent mode (`playsInSilentMode: false`), soundEnabled, sfxVolume,
 * hapticsEnabled, and Ultra Battery Saver. Safe no-op on web and audio init failures.
 */

import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
} from "expo-audio";
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

import {
  resolveFeedbackAction,
  shouldSuppressByCooldown,
  type FeedbackAssetKey,
  type FeedbackHapticKind,
  type FeedbackOptions,
  type SystemFeedbackCue,
} from "./system-feedback-config";

export type { FeedbackOptions, SystemFeedbackCue } from "./system-feedback-config";

const SOUND_SOURCES: Record<FeedbackAssetKey, number> = {
  click: require("@/assets/sounds/ui-click.wav"),
  popup: require("@/assets/sounds/system-popup.mp3"),
  slash: require("@/assets/sounds/sword-slash.mp3"),
  levelup: require("@/assets/sounds/levelup.mp3"),
  heartbeat: require("@/assets/sounds/Hearbeat.mp3"),
  arise: require("@/assets/sounds/arise.mp3"),
};

const players = new Map<FeedbackAssetKey, AudioPlayer>();
const lastPlayedByAsset = new Map<FeedbackAssetKey, number>();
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
      [FeedbackAssetKey, number]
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

async function triggerHaptic(kind: FeedbackHapticKind): Promise<void> {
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
  const action = resolveFeedbackAction(cue, options);

  if (action.shouldTriggerHaptic) {
    void triggerHaptic(action.haptic);
  }

  if (!action.shouldPlaySound || !action.asset || Platform.OS === "web") {
    return;
  }

  if (
    shouldSuppressByCooldown(
      lastPlayedByAsset,
      action.asset,
      Date.now(),
      action.cooldownMs,
    )
  ) {
    return;
  }

  const ok = await ensureAudioMode();
  if (!ok) {
    return;
  }

  try {
    let player = players.get(action.asset);
    if (!player) {
      player = createAudioPlayer(SOUND_SOURCES[action.asset], {
        keepAudioSessionActive: false,
        updateInterval: 250,
      });
      players.set(action.asset, player);
    }
    player.volume = action.effectiveVolume;
    try {
      player.playbackRate = action.playbackRate;
    } catch {
      // Some Android decoders reject playbackRate changes; fall back to 1.0x.
    }
    await player.seekTo(0);
    player.play();
  } catch {
    // Never interrupt user actions when audio playback fails.
  }
}
