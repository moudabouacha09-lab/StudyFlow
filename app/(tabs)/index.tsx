import React, { useEffect } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { ScreenContainer } from "@/components/screen-container";
import { ProgressRing } from "@/components/study/progress-ring";
import { useStudyData } from "@/app/context/study-data-context";
import { useColors } from "@/hooks/use-colors";

const formatProgress = (value: number) => {
  if (value <= 0) {
    return "0";
  }

  if (value < 10) {
    return value.toFixed(1);
  }

  return Math.round(value).toString();
};

export default function HomeScreen() {
  const colors = useColors();
  const router = useRouter();
  const { isReady, subjectsOverview, analytics, coach } = useStudyData();

  useEffect(() => {
    if (isReady && subjectsOverview.length === 0) {
      router.replace("/setup/step1-subjects");
    }
  }, [isReady, router, subjectsOverview.length]);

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
            <Text className="text-3xl font-bold text-foreground">StudyFlow</Text>
            <Text className="text-base text-muted">
              An offline study workspace that tracks progress with simple lesson logic and coefficient-based priorities.
            </Text>
          </View>

          <View
            className="rounded-3xl border p-5 gap-5"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <ProgressRing
              progress={analytics.overallProgress}
              helper="Overall progress is weighted by subject coefficient."
            />

            <View className="flex-row gap-3">
              <View
                className="flex-1 rounded-2xl p-4"
                style={{ backgroundColor: colors.background }}
              >
                <Text className="text-xs text-muted">Weekly logs</Text>
                <Text className="mt-1 text-2xl font-bold text-foreground">
                  {analytics.lessonsPerWeek}/{analytics.weeklyLogTarget}
                </Text>
              </View>

              <View
                className="flex-1 rounded-2xl p-4"
                style={{ backgroundColor: colors.background }}
              >
                <Text className="text-xs text-muted">Daily streak</Text>
                <Text className="mt-1 text-2xl font-bold text-foreground">{analytics.currentStreak}d</Text>
              </View>
            </View>

            <View
              className="rounded-2xl p-4"
              style={{ backgroundColor: colors.background }}
            >
              <Text className="text-xs text-muted">Coach focus</Text>
              <Text className="mt-1 text-xl font-semibold text-foreground">{coach.focusSubject}</Text>
              <Text className="mt-2 text-sm text-muted">{coach.balanceAdvice}</Text>
            </View>
          </View>

          <View className="flex-row gap-3">
            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                router.push("/study-log");
              }}
              style={({ pressed }) => ({
                backgroundColor: colors.primary,
                opacity: pressed ? 0.92 : 1,
              })}
              className="flex-1 rounded-2xl p-4 items-center"
            >
              <Text className="font-semibold text-background">Log study</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                router.push("/setup/step1-subjects");
              }}
              style={({ pressed }) => ({
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity: pressed ? 0.92 : 1,
              })}
              className="flex-1 rounded-2xl border p-4 items-center"
            >
              <Text className="font-semibold text-foreground">Add subject</Text>
            </Pressable>
          </View>

          <View className="gap-3">
            <View className="flex-row items-center justify-between">
              <Text className="text-lg font-semibold text-foreground">Your subjects</Text>
              <Text className="text-sm text-muted">{subjectsOverview.length} total</Text>
            </View>

            {subjectsOverview.map((subject) => {
              const progress = Number(subject.averageLessonProgress) || 0;

              return (
                <Pressable
                  key={subject.id}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    router.push({
                      pathname: "/subject/[subjectId]",
                      params: { subjectId: subject.id },
                    });
                  }}
                  style={({ pressed }) => ({
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    opacity: pressed ? 0.94 : 1,
                  })}
                  className="rounded-3xl border p-5 gap-4"
                >
                  <View className="flex-row items-start justify-between gap-3">
                    <View className="flex-1 gap-1">
                      <Text className="text-xl font-semibold text-foreground">{subject.name}</Text>
                      <Text className="text-sm text-muted">
                        {subject.chapterCount} chapters, {subject.totalLessons} lessons
                      </Text>
                    </View>

                    <View
                      className="rounded-full px-3 py-1"
                      style={{ backgroundColor: colors.primary }}
                    >
                      <Text className="font-semibold text-background">Coef {subject.coefficient}</Text>
                    </View>
                  </View>

                  <View
                    className="h-3 rounded-full overflow-hidden"
                    style={{ backgroundColor: colors.border }}
                  >
                    <View
                      className="h-full rounded-full"
                      style={{
                        backgroundColor: colors.primary,
                        width: `${progress}%`,
                        minWidth: progress > 0 ? 12 : 0,
                      }}
                    />
                  </View>

                  <View className="flex-row flex-wrap gap-3">
                    <Text className="text-sm text-muted">{formatProgress(progress)}% complete</Text>
                    <Text className="text-sm text-muted">{subject.remainingLessons} lessons left</Text>
                    <Text className="text-sm text-muted">{subject.resourceCount} resources</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}
