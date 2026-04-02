import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { ScreenContainer } from "@/components/screen-container";
import { useSetup } from "@/app/context/setup-context";
import { useColors } from "@/hooks/use-colors";

export default function Step4Complete() {
  const colors = useColors();
  const router = useRouter();
  const { setup, reset } = useSetup();

  const handleStartStudying = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    reset();
    router.replace("/(tabs)");
  };

  return (
    <ScreenContainer className="p-6">
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <View className="flex-1 justify-center gap-8">
          <View className="items-center gap-3">
            <Text className="text-5xl">Done</Text>
            <Text className="text-3xl font-bold text-foreground text-center">Workspace ready</Text>
            <Text className="text-base text-muted text-center">
              StudyFlow finished saving your subjects, lessons, coach logic, and analytics base on this device.
            </Text>
          </View>

          <View
            className="rounded-3xl border p-5 gap-3"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <Text className="text-lg font-semibold text-foreground">Subjects created</Text>
            {setup.subjects.map((subject) => (
              <View key={subject.id} className="flex-row items-center justify-between">
                <Text className="text-base font-medium text-foreground">{subject.name}</Text>
                <Text className="text-sm text-muted">Coef {subject.coefficient}</Text>
              </View>
            ))}
          </View>

          <View
            className="rounded-3xl border p-5 gap-3"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <Text className="text-lg font-semibold text-foreground">What you can do next</Text>
            {[
              "Open a subject workspace and refine curriculum, notes, and resources.",
              "Use Study Log to choose the lesson you studied and move the progress bar instantly.",
              "Check Coach for subject balancing advice based on coefficient and weak study frequency.",
              "Track overall progress and exam projection from Analytics.",
            ].map((item) => (
              <Text key={item} className="text-sm text-foreground">
                - {item}
              </Text>
            ))}
          </View>

          <View className="gap-3 pt-4">
            <Pressable
              onPress={handleStartStudying}
              style={({ pressed }) => ({
                backgroundColor: colors.primary,
                opacity: pressed ? 0.92 : 1,
              })}
              className="rounded-2xl p-4 items-center"
            >
              <Text className="font-semibold text-background text-base">Open StudyFlow</Text>
            </Pressable>

            <Text className="text-xs text-muted text-center">
              You can update subjects, curriculum, progress, and resources later from the app.
            </Text>
          </View>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}
