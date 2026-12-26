import "@/global.css";
import { MaterialCommunityIcons, MaterialIcons } from "@expo/vector-icons";
import * as Font from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Platform, Text, TextInput } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
  initialWindowMetrics,
  SafeAreaFrameContext,
  SafeAreaInsetsContext,
  SafeAreaProvider,
  type EdgeInsets,
  type Metrics,
  type Rect,
} from "react-native-safe-area-context";

import { GateModalProvider } from "@/app/context/gate-modal-context";
import { PlanningProvider } from "@/app/context/planning-context";
import { StudyDataProvider } from "@/app/context/study-data-context";
import { SystemArchitectProvider } from "@/app/context/system-architect-context";
import { SystemConsoleSyncProvider } from "@/app/context/system-console-sync-context";
import { SystemGatekeeperProvider } from "@/app/context/system-gatekeeper-context";
import { SystemHunterProvider } from "@/app/context/system-hunter-context";
import { SystemQuestsProvider } from "@/app/context/system-quests-context";
import { SystemSettingsProvider } from "@/app/context/system-settings-context";
import { SystemToastProvider } from "@/app/context/system-toast-context";
import { SystemVaultProvider } from "@/app/context/system-vault-context";
import { NezuCommandPoller } from "@/components/system/NezuCommandPoller";
import { SystemVfxProvider } from "@/app/context/system-vfx-context";
import {
  MAX_FONT_SCALE,
  SYSTEM_COLORS,
  SYSTEM_FONTS,
} from "@/constants/system-tokens";
import { initManusRuntime, subscribeSafeAreaInsets } from "@/lib/_core/manus-runtime";
import "@/lib/_core/nativewind-pressable";
import { ThemeProvider } from "@/lib/theme-provider";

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

  const TextComponent = Text as typeof Text & { defaultProps?: Record<string, unknown> };
  const TextInputComponent = TextInput as typeof TextInput & {
    defaultProps?: Record<string, unknown>;
  };

  TextComponent.defaultProps = {
    ...TextComponent.defaultProps,
    maxFontSizeMultiplier: MAX_FONT_SCALE,
    style: [{ fontFamily: SYSTEM_FONTS.bodyRegular }, TextComponent.defaultProps?.style],
  };

  TextInputComponent.defaultProps = {
    ...TextInputComponent.defaultProps,
    maxFontSizeMultiplier: MAX_FONT_SCALE,
    style: [{ fontFamily: SYSTEM_FONTS.bodyRegular }, TextInputComponent.defaultProps?.style],
  };
}

export default function RootLayout() {
  const [fontsLoaded, setFontsLoaded] = useState(false);
  const [fontError, setFontError] = useState<Error | null>(null);
  useEffect(() => {
    let alive = true;
    // Load each font separately: one bad file must not kill all fonts + icon fonts.
    const entries: [string, unknown][] = [
      ...Object.entries(MaterialCommunityIcons.font),
      ...Object.entries(MaterialIcons.font),
      [SYSTEM_FONTS.displayRegular, require("../assets/fonts/ChakraPetch-Regular.ttf")],
      [SYSTEM_FONTS.displayMedium, require("../assets/fonts/ChakraPetch-Medium.ttf")],
      [SYSTEM_FONTS.displaySemiBold, require("../assets/fonts/ChakraPetch-SemiBold.ttf")],
      [SYSTEM_FONTS.displayBold, require("../assets/fonts/ChakraPetch-Bold.ttf")],
      [SYSTEM_FONTS.bodyRegular, require("../assets/fonts/IBMPlexSans-Regular.ttf")],
      [SYSTEM_FONTS.bodyMedium, require("../assets/fonts/IBMPlexSans-Medium.ttf")],
      [SYSTEM_FONTS.bodySemiBold, require("../assets/fonts/IBMPlexSans-SemiBold.ttf")],
      [SYSTEM_FONTS.bodyBold, require("../assets/fonts/IBMPlexSans-Bold.ttf")],
      [SYSTEM_FONTS.arabicRegular, require("../assets/fonts/Cairo-Regular.ttf")],
      [SYSTEM_FONTS.arabicSemiBold, require("../assets/fonts/Cairo-SemiBold.ttf")],
      [SYSTEM_FONTS.arabicBold, require("../assets/fonts/Cairo-Bold.ttf")],
    ];
    void Promise.allSettled(
      entries.map(([name, source]) => Font.loadAsync({ [name]: source as never })),
    ).then((results) => {
      if (!alive) return;
      const failed = results.filter((r) => r.status === "rejected");
      if (failed.length) console.warn("[SYSTEM] fonts failed:", failed.length);
      setFontsLoaded(true);
    }).catch((e) => { if (alive) setFontError(e as Error); });
    return () => { alive = false; };
  }, []);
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
        top: Math.max(metrics.insets.top, 0),
        bottom: Math.max(metrics.insets.bottom, 0),
      },
    };
  }, [initialInsets, initialFrame]);

  const content = (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: SYSTEM_COLORS.void }}>
      <SystemSettingsProvider>
        <SystemToastProvider>
          <SystemVfxProvider>
            <SystemHunterProvider>
              <SystemQuestsProvider>
                <SystemVaultProvider>
                  <SystemGatekeeperProvider>
                    <NezuCommandPoller />
                    <SystemArchitectProvider>
                      <SystemConsoleSyncProvider>
                        <GateModalProvider>
                          <StudyDataProvider>
                            <PlanningProvider>
                              <Stack
                                screenOptions={{
                                  headerShown: false,
                                  contentStyle: { backgroundColor: SYSTEM_COLORS.void },
                                }}
                              >
                                <Stack.Screen name="(tabs)" />
                                <Stack.Screen name="dev/gallery" />
                                <Stack.Screen name="setup" />
                                <Stack.Screen name="oauth/callback" />
                                <Stack.Screen name="resource-viewer" />
                                <Stack.Screen name="subject/[subjectId]" />
                              </Stack>
                              <StatusBar style="light" backgroundColor={SYSTEM_COLORS.void} />
                            </PlanningProvider>
                          </StudyDataProvider>
                        </GateModalProvider>
                      </SystemConsoleSyncProvider>
                    </SystemArchitectProvider>
                  </SystemGatekeeperProvider>
                </SystemVaultProvider>
              </SystemQuestsProvider>
            </SystemHunterProvider>
          </SystemVfxProvider>
        </SystemToastProvider>
      </SystemSettingsProvider>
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
