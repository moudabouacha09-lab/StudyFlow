import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { AppScreen } from "@/components/app-screen";
import { useSetup } from "@/app/context/setup-context";
import { useStudyData } from "@/app/context/study-data-context";
import { useColors } from "@/hooks/use-colors";

export default function Step3Analysis() {
  const colors = useColors();
  const router = useRouter();
  const { setup, goToStep } = useSetup();
  const { saveSetupSubjects } = useStudyData();
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState("Preparing your offline workspace...");
  const hasStartedRef = useRef(false);

  const finalizeSetup = useCallback(async () => {
    try {
      setIsFinalizing(true);
      setError(null);
      setProgress(0);
      setStatusMessage("Saving subjects...");

      if (setup.subjects.length === 0) {
        throw new Error("No subjects found. Please go back and add your subjects first.");
      }

      for (let index = 0; index < setup.subjects.length; index += 1) {
        const subject = setup.subjects[index];

        if (!subject.curriculum.trim()) {
          throw new Error(`No chapters or lessons were saved for ${subject.name}.`);
        }

        setStatusMessage(`Saving ${subject.name}...`);
        setProgress(Math.round(((index + 1) / (setup.subjects.length + 2)) * 100));
        await new Promise((resolve) => setTimeout(resolve, 180));
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }

      setStatusMessage("Building progress tracking...");
      await saveSetupSubjects(setup.subjects);
      setProgress(88);
      await new Promise((resolve) => setTimeout(resolve, 220));

      setStatusMessage("Finalizing your coach and analytics...");
      setProgress(100);
      setIsFinalizing(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      setTimeout(() => {
        goToStep(4);
        router.replace("/setup/step4-complete");
      }, 700);
    } catch (finalizeError) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(
        finalizeError instanceof Error
          ? finalizeError.message
          : "Failed to finish setup. Please try again.",
      );
      setIsFinalizing(false);
    }
  }, [goToStep, router, saveSetupSubjects, setup.subjects]);

  useEffect(() => {
    if (hasStartedRef.current) {
      return;
    }

    hasStartedRef.current = true;
    void finalizeSetup();
  }, [finalizeSetup]);

  return (
    <AppScreen showNetworkIndicator={false} contentClassName="justify-center">
      <View className="flex-1 justify-center gap-8">
          <View className="gap-2 items-center">
            <Text className="text-3xl font-bold text-foreground">Finishing Setup</Text>
            <Text className="text-base text-muted text-center">
              THE SYSTEM -by the Architect- is saving your manual subject structure so progress, analytics, and coach suggestions all work offline.
            </Text>
          </View>

          {isFinalizing && !error ? (
            <View className="gap-6 items-center">
              <ActivityIndicator size="large" color={colors.primary} />

              <View
                className="w-full rounded-3xl border p-5 gap-4"
                style={{ backgroundColor: colors.surface, borderColor: colors.border }}
              >
                <View
                  className="h-3 rounded-full overflow-hidden"
                  style={{ backgroundColor: colors.border }}
                >
                  <View
                    className="h-full rounded-full"
                    style={{ backgroundColor: colors.primary, width: `${progress}%` }}
                  />
                </View>

                <View className="flex-row items-center justify-between">
                  <Text className="text-base font-semibold text-foreground">Progress</Text>
                  <Text className="text-base font-semibold text-foreground">{progress}%</Text>
                </View>

                <Text className="text-sm text-muted">{statusMessage}</Text>

                <View className="gap-2">
                  {setup.subjects.map((subject) => (
                    <View key={subject.id} className="flex-row items-center justify-between">
                      <Text className="text-sm text-foreground">{subject.name}</Text>
                      <Text className="text-xs text-muted">Coef {subject.coefficient}</Text>
                    </View>
                  ))}
                </View>
              </View>
            </View>
          ) : null}

          {progress === 100 && !error ? (
            <View className="items-center gap-3">
              <Text className="text-5xl">Done</Text>
              <Text className="text-2xl font-bold text-foreground">Workspace ready</Text>
              <Text className="text-base text-muted text-center">
                Your subjects, lessons, and coach logic are all saved on this device.
              </Text>
            </View>
          ) : null}

          {error ? (
            <View className="gap-4 items-center">
              <Text className="text-2xl font-bold text-error text-center">Setup failed</Text>
              <Text className="text-base text-muted text-center">{error}</Text>

              <Pressable
                onPress={() => void finalizeSetup()}
                style={({ pressed }) => ({
                  backgroundColor: colors.primary,
                  opacity: pressed ? 0.92 : 1,
                })}
                className="w-full rounded-2xl p-4 items-center"
              >
                <Text className="font-semibold text-background">Try again</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  goToStep(2);
                  router.replace("/setup/step2-curriculum");
                }}
                style={({ pressed }) => ({
                  borderColor: colors.border,
                  opacity: pressed ? 0.92 : 1,
                })}
                className="w-full rounded-2xl border p-4 items-center"
              >
                <Text className="font-semibold text-foreground">Back to curriculum</Text>
              </Pressable>
            </View>
          ) : null}
      </View>
    </AppScreen>
  );
}
