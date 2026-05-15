import { useEffect, useRef, useCallback } from "react";
import { Platform } from "react-native";
import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
} from "expo-audio";

const SYSTEM_POPUP_SOUND = require("@/assets/sounds/system pop-up.mp3");

let sharedPopupPlayer: AudioPlayer | null = null;

function getPopupPlayer() {
  if (!sharedPopupPlayer) {
    sharedPopupPlayer = createAudioPlayer(SYSTEM_POPUP_SOUND, {
      keepAudioSessionActive: false,
      updateInterval: 250,
    });
  }
  return sharedPopupPlayer;
}

export function useSystemSound() {
  const playSystemSound = useCallback(async () => {
    try {
      if (Platform.OS === "web") {
        return;
      }

      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        shouldPlayInBackground: false,
        interruptionMode: "duckOthers",
        shouldRouteThroughEarpiece: false,
      });

      const player = getPopupPlayer();
      await player.seekTo(0);
      player.play();
    } catch {
      return;
    }
  }, []);

  return { playSystemSound };
}
