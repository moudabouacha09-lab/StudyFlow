import React, { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { useStudyData } from "@/app/context/study-data-context";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";

export default function SettingsScreen() {
  const colors = useColors();
  const router = useRouter();
  const { isReady, subjectsOverview, analytics, resetSubjectProgress } = useStudyData();
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);
  const [resettingSubjectId, setResettingSubjectId] = useState<string | null>(null);

  const handleReset = async (subjectId: string) => {
    try {
      setResettingSubjectId(subjectId);
      setSettingsMessage(null);
      await resetSubjectProgress(subjectId);
      setSettingsMessage("Progress reset successfully. Curriculum, resources, and notes were kept.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (resetError) {
      setSettingsMessage(
        resetError instanceof Error ? resetError.message : "Could not reset this subject.",
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setResettingSubjectId(null);
    }
  };

  if (!isReady) {
    return (
      <ScreenContainer className="p-6">
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer className="p-6">
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <View className="gap-6 pb-6">
          <View className="gap-2">
            <Text className="text-3xl font-bold text-foreground">Settings</Text>
            <Text className="text-base text-muted">
              This offline build saves your study data on the device. Resetting progress keeps the curriculum, files, and notes.
            </Text>
          </View>

          <View
            className="rounded-3xl border p-5 gap-4"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <Text className="text-lg font-semibold text-foreground">Offline storage</Text>
            <Text className="text-sm text-muted">
              Subjects, lessons, logs, progress bars, reports, and coach priorities are stored locally on this device with no AI or server required.
            </Text>

            <View className="flex-row gap-3">
              <View
                className="flex-1 rounded-2xl p-4"
                style={{ backgroundColor: colors.background }}
              >
                <Text className="text-xs text-muted">Weekly target</Text>
                <Text className="mt-1 text-2xl font-bold text-foreground">{analytics.weeklyLogTarget}</Text>
              </View>
              <View
                className="flex-1 rounded-2xl p-4"
                style={{ backgroundColor: colors.background }}
              >
                <Text className="text-xs text-muted">Logs remaining</Text>
                <Text className="mt-1 text-2xl font-bold text-foreground">{analytics.weeklyLogsRemaining}</Text>
              </View>
            </View>

            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                router.push("/setup/step1-subjects");
              }}
              style={({ pressed }) => ({
                backgroundColor: colors.primary,
                opacity: pressed ? 0.92 : 1,
              })}
              className="rounded-2xl p-4 items-center"
            >
              <Text className="font-semibold text-background">Add another subject</Text>
            </Pressable>
          </View>

          {settingsMessage ? <Text className="text-sm text-muted">{settingsMessage}</Text> : null}

          <View className="gap-3">
            <Text className="text-lg font-semibold text-foreground">Subject management</Text>
            {subjectsOverview.map((subject) => (
              <View
                key={subject.id}
                className="rounded-3xl border p-5 gap-4"
                style={{ backgroundColor: colors.surface, borderColor: colors.border }}
              >
                <View className="flex-row items-start justify-between gap-3">
                  <View className="flex-1 gap-1">
                    <Text className="text-lg font-semibold text-foreground">{subject.name}</Text>
                    <Text className="text-sm text-muted">
                      {subject.completedLessons}/{subject.totalLessons} lessons complete
                    </Text>
                  </View>
                  <Text className="text-sm font-semibold text-foreground">Coef {subject.coefficient}</Text>
                </View>

                <View className="flex-row gap-3">
                  <Pressable
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      router.push({
                        pathname: "/subject/[subjectId]",
                        params: { subjectId: subject.id },
                      });
                    }}
                    style={({ pressed }) => ({
                      backgroundColor: colors.primary,
                      opacity: pressed ? 0.92 : 1,
                    })}
                    className="flex-1 rounded-2xl p-4 items-center"
                  >
                    <Text className="font-semibold text-background">Open workspace</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => void handleReset(subject.id)}
                    style={({ pressed }) => ({
                      backgroundColor:
                        resettingSubjectId === subject.id ? colors.border : colors.error,
                      opacity: pressed ? 0.92 : 1,
                    })}
                    className="flex-1 rounded-2xl p-4 items-center"
                  >
                    <Text className="font-semibold text-background">
                      {resettingSubjectId === subject.id ? "Resetting..." : "Reset progress"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}
