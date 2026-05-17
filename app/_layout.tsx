import "@/global.css";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Platform, Text, TextInput } from "react-native";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import "@/lib/_core/nativewind-pressable";
import { ThemeProvider } from "@/lib/theme-provider";
import {
  SafeAreaFrameContext,
  SafeAreaInsetsContext,
  SafeAreaProvider,
  initialWindowMetrics,
} from "react-native-safe-area-context";
import type { EdgeInsets, Metrics, Rect } from "react-native-safe-area-context";
import { StudyDataProvider } from "@/app/context/study-data-context";
import { initManusRuntime, subscribeSafeAreaInsets } from "@/lib/_core/manus-runtime";
import { preloadSystemSound } from "@/lib/use-system-sound";
import { Fonts } from "@/constants/theme";
import { PlanningProvider } from "@/app/context/planning-context";
import { HunterProvider } from "@/app/context/hunter-context";
import { AriseOverlay } from "@/components/hunter/arise-overlay";
import { FullScreenVideo } from "@/components/hunter/full-screen-video";
import { useHunter } from "@/app/context/hunter-context";

// Video sources MUST be required at module level (outside component)
// Inline require() causes silent failures on Android with expo-video
const RED_GATE_VIDEO = require('@/assets/videos/red-gate-entrance.mov');
const IGRIS_VIDEO = require('@/assets/videos/igris-arise.mov');
const GREED_VIDEO = require('@/assets/videos/Greed-arise.mp4');
const BERU_VIDEO = require('@/assets/videos/Beru-arise.mp4');
const BELLION_VIDEO = require('@/assets/videos/Bellion-arise.mp4');

void SplashScreen.preventAutoHideAsync().catch(() => {});

const DEFAULT_WEB_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const DEFAULT_WEB_FRAME: Rect = { x: 0, y: 0, width: 0, height: 0 };

export const unstable_settings = {
  anchor: "(tabs)",
};

let typographyApplied = false;

function applyGlobalTypography() {
  if (typographyApplied) {
    return;
  }

  typographyApplied = true;

  const baseFontFamily = Fonts.sans;
  const TextComponent = Text as typeof Text & { defaultProps?: Record<string, unknown> };
  const TextInputComponent = TextInput as typeof TextInput & { defaultProps?: Record<string, unknown> };

  TextComponent.defaultProps = {
    ...TextComponent.defaultProps,
    maxFontSizeMultiplier: 1.12,
    style: [{ fontFamily: baseFontFamily, letterSpacing: 0.1 }, TextComponent.defaultProps?.style],
  };

  TextInputComponent.defaultProps = {
    ...TextInputComponent.defaultProps,
    maxFontSizeMultiplier: 1.08,
    style: [{ fontFamily: baseFontFamily, letterSpacing: 0.1 }, TextInputComponent.defaultProps?.style],
  };
}

function RootOverlays() {
  const {
    ariseOverlay,
    dismissAriseOverlay,
    redGateVideoVisible,
    onRedGateVideoFinish,
    shadowVideoVisible,
    onShadowVideoFinish,
  } = useHunter();

  return (
    <>
      {/* Layer 1: Red Gate Video (highest z-order) */}
      <FullScreenVideo
        visible={redGateVideoVisible}
        source={RED_GATE_VIDEO}
        onFinish={onRedGateVideoFinish}
      />

      {shadowVideoVisible ? (
        <FullScreenVideo
          visible
          source={
            shadowVideoVisible === "igris"
              ? IGRIS_VIDEO
              : shadowVideoVisible === "greed"
                ? GREED_VIDEO
                : shadowVideoVisible === "beru"
                  ? BERU_VIDEO
                  : shadowVideoVisible === "bellion"
                    ? BELLION_VIDEO
                    : IGRIS_VIDEO
          }
          onFinish={onShadowVideoFinish}
        />
      ) : null}

      {/* Layer 3: ARISE Animation */}
      <AriseOverlay
        visible={ariseOverlay.visible}
        shadow={ariseOverlay.shadow}
        onDismiss={dismissAriseOverlay}
      />
    </>
  );
}

import { MaterialIcons, MaterialCommunityIcons } from '@expo/vector-icons';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Orbitron: require("../assets/fonts/Orbitron-VariableFont_wght.ttf"),
    ...MaterialIcons.font,
    ...MaterialCommunityIcons.font,
  });
  const [canRenderApp, setCanRenderApp] = useState(false);

  const initialInsets = initialWindowMetrics?.insets ?? DEFAULT_WEB_INSETS;
  const initialFrame = initialWindowMetrics?.frame ?? DEFAULT_WEB_FRAME;

  const [insets, setInsets] = useState<EdgeInsets>(initialInsets);
  const [frame, setFrame] = useState<Rect>(initialFrame);

  useEffect(() => {
    try {
      initManusRuntime();
      applyGlobalTypography();
    } catch {}
    void preloadSystemSound();
  }, []);

  useEffect(() => {
    if (!fontsLoaded && !fontError) {
      return;
    }

    let isMounted = true;

    const finishStartup = async () => {
      try {
        await SplashScreen.hideAsync();
      } catch {
        // Ignore repeated or unavailable splash-hide calls.
      } finally {
        if (isMounted) {
          setCanRenderApp(true);
        }
      }
    };

    void finishStartup();

    return () => {
      isMounted = false;
    };
  }, [fontError, fontsLoaded]);

  const handleSafeAreaUpdate = useCallback((metrics: Metrics) => {
    setInsets(metrics.insets);
    setFrame(metrics.frame);
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web") {
      return;
    }

    const unsubscribe = subscribeSafeAreaInsets(handleSafeAreaUpdate);
    return () => unsubscribe();
  }, [handleSafeAreaUpdate]);

  const providerInitialMetrics = useMemo(() => {
    const metrics = initialWindowMetrics ?? { insets: initialInsets, frame: initialFrame };
    return {
      ...metrics,
      insets: {
        ...metrics.insets,
        top: Math.max(metrics.insets.top, 16),
        bottom: Math.max(metrics.insets.bottom, 12),
      },
    };
  }, [initialInsets, initialFrame]);

  const content = (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StudyDataProvider>
        <PlanningProvider>
          <HunterProvider>
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="setup" />
              <Stack.Screen name="oauth/callback" />
              <Stack.Screen name="resource-viewer" />
              <Stack.Screen name="subject/[subjectId]" />
            </Stack>
            <StatusBar style="light" />
            <RootOverlays />
          </HunterProvider>
        </PlanningProvider>
      </StudyDataProvider>
    </GestureHandlerRootView>
  );

  if (!canRenderApp) {
    return null;
  }

  if (Platform.OS === "web") {
    return (
      <ThemeProvider>
        <SafeAreaProvider initialMetrics={providerInitialMetrics}>
          <SafeAreaFrameContext.Provider value={frame}>
            <SafeAreaInsetsContext.Provider value={insets}>
              {content}
            </SafeAreaInsetsContext.Provider>
          </SafeAreaFrameContext.Provider>
        </SafeAreaProvider>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <SafeAreaProvider initialMetrics={providerInitialMetrics}>{content}</SafeAreaProvider>
    </ThemeProvider>
  );
}
