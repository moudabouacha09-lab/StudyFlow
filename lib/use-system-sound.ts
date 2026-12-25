import { useEffect } from "react";
import { Platform } from "react-native";
import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
} from "expo-audio";

let globalSound: AudioPlayer | null = null;
let isLoaded = false;
let loadingPromise: Promise<void> | null = null;

const SYSTEM_POPUP_SOUND = require("@/assets/sounds/system-popup.mp3");

export const preloadSystemSound = async () => {
  if (Platform.OS === "web" || isLoaded) {
    return;
  }

  if (loadingPromise) {
    return loadingPromise;
  }

  loadingPromise = (async () => {
    try {
      await setAudioModeAsync({
        playsInSilentMode: false,
        allowsRecording: false,
        shouldPlayInBackground: false,
        interruptionMode: "duckOthers",
        shouldRouteThroughEarpiece: false,
      });

      if (!globalSound) {
        globalSound = createAudioPlayer(SYSTEM_POPUP_SOUND, {
          keepAudioSessionActive: false,
          updateInterval: 250,
        });
        globalSound.volume = 1;
      }

      isLoaded = true;
    } catch (e) {
      console.warn("[SystemSound] Load error:", e);
    } finally {
      loadingPromise = null;
    }
  })();

  return loadingPromise;
};

export const playSystemSoundGlobal = async () => {
  if (Platform.OS === "web") {
    return;
  }

  if (!isLoaded || !globalSound) {
    await preloadSystemSound();
  }

  try {
    if (!globalSound) {
      return;
    }

    await globalSound.seekTo(0);
    globalSound.play();
  } catch (e) {
    console.warn("[SystemSound] Play error:", e);
  }
};

export const useSystemSound = () => {
  useEffect(() => {
    void preloadSystemSound();
  }, []);

  return { playSystemSound: playSystemSoundGlobal };
};
