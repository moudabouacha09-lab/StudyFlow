import React, { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { useStudyData } from "@/app/context/study-data-context";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";

const dayLabels: Record<string, string> = {
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
  sunday: "Sunday",
};

export default function CoachScreen() {
  const colors = useColors();
  const { isReady, coach, weeklyReports, generateWeeklyReport } = useStudyData();
  const [isGenerating, setIsGenerating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const handleGenerateReport = async () => {
    try {
      setIsGenerating(true);
      setNotice(null);
      const report = await generateWeeklyReport();
      if (report) {
        setNotice("Weekly report updated successfully.");
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } catch (reportError) {
      setNotice(
        reportError instanceof Error ? reportError.message : "Could not generate the weekly report.",
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsGenerating(false);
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
            <Text className="text-3xl font-bold text-foreground">Coach</Text>
            <Text className="text-base text-muted">
              Priority is ranked with simple logic: higher coefficient, more remaining lessons, and lower recent study attention rise to the top first.
            </Text>
          </View>

          <View
            className="rounded-3xl border p-5 gap-4"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <Text className="text-xs font-semibold text-muted">Top focus</Text>
            <Text className="text-2xl font-bold text-foreground">{coach.focusSubject}</Text>
            <Text className="text-sm text-muted">{coach.focusReason}</Text>
            <Text className="text-sm text-foreground">{coach.balanceAdvice}</Text>

            <View className="flex-row gap-3">
              <View
                className="flex-1 rounded-2xl p-4"
                style={{ backgroundColor: colors.background }}
              >
                <Text className="text-xs text-muted">Next lesson</Text>
                <Text className="mt-1 text-sm font-semibold text-foreground">{coach.nextLesson}</Text>
              </View>
              <View
                className="flex-1 rounded-2xl p-4"
                style={{ backgroundColor: colors.background }}
              >
                <Text className="text-xs text-muted">Study time</Text>
                <Text className="mt-1 text-sm font-semibold text-foreground">
                  {coach.recommendedStudyTime}
                </Text>
              </View>
            </View>

            <Text className="text-sm font-semibold text-primary">{coach.motivation}</Text>
            <Text className="text-sm text-foreground">{coach.dailyGoal}</Text>
          </View>

          <View className="flex-row gap-3">
            <View
              className="flex-1 rounded-3xl border p-5 gap-1"
              style={{ backgroundColor: colors.surface, borderColor: colors.border }}
            >
              <Text className="text-xs text-muted">Weekly logs</Text>
              <Text className="text-2xl font-bold text-foreground">
                {coach.weeklyLogsCompleted}/{coach.weeklyLogTarget}
              </Text>
              <Text className="text-sm text-muted">{coach.weeklyLogsRemaining} remaining</Text>
            </View>

            <View
              className="flex-1 rounded-3xl border p-5 gap-1"
              style={{ backgroundColor: colors.surface, borderColor: colors.border }}
            >
              <Text className="text-xs text-muted">Today</Text>
              <Text className="text-2xl font-bold text-foreground">{coach.todayLogsCompleted}</Text>
              <Text className="text-sm text-muted">Aim for {coach.suggestedDailyLogs}</Text>
            </View>
          </View>

          {coach.examProjection ? (
            <View
              className="rounded-3xl border p-5 gap-3"
              style={{ backgroundColor: colors.surface, borderColor: colors.border }}
            >
              <Text className="text-lg font-semibold text-foreground">Exam predictor</Text>
              <Text className="text-sm text-muted">{coach.examProjection.summary}</Text>
              <Text
                className="text-sm font-semibold"
                style={{
                  color: coach.examProjection.onTrack ? colors.success : colors.warning,
                }}
              >
                {coach.examProjection.onTrack ? "Ahead or on track" : "Pace needs improvement"}
              </Text>
              <Text className="text-sm text-foreground">
                Recommended pace: {coach.examProjection.recommendedLessonsPerWeek} lessons per week
              </Text>
            </View>
          ) : null}

          {coach.weeklyPlan ? (
            <View className="gap-3">
              <Text className="text-lg font-semibold text-foreground">Weekly study planner</Text>
              {Object.entries(coach.weeklyPlan).map(([day, plan]) => (
                <View
                  key={day}
                  className="rounded-3xl border p-5 gap-2"
                  style={{ backgroundColor: colors.surface, borderColor: colors.border }}
                >
                  <View className="flex-row items-center justify-between">
                    <Text className="text-lg font-semibold text-foreground">
                      {dayLabels[day] ?? day}
                    </Text>
                    <Text className="text-sm text-muted">{plan.durationMinutes} min</Text>
                  </View>
                  <Text className="text-sm font-semibold text-primary">{plan.subject}</Text>
                  <Text className="text-base text-foreground">{plan.lesson}</Text>
                  <Text className="text-sm text-muted">{plan.focus}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <View className="gap-3">
            <Text className="text-lg font-semibold text-foreground">Priority ranking</Text>
            {coach.subjectBreakdown.map((subject) => (
              <View
                key={subject.id}
                className="rounded-3xl border p-5 gap-3"
                style={{ backgroundColor: colors.surface, borderColor: colors.border }}
              >
                <View className="flex-row items-start justify-between gap-3">
                  <View className="flex-1 gap-1">
                    <Text className="text-lg font-semibold text-foreground">{subject.name}</Text>
                    <Text className="text-sm text-muted">
                      Priority score {Math.round(subject.priorityScore)}
                    </Text>
                  </View>
                  <Text className="text-sm font-semibold text-foreground">Coef {subject.coefficient}</Text>
                </View>

                <View
                  className="h-3 rounded-full overflow-hidden"
                  style={{ backgroundColor: colors.border }}
                >
                  <View
                    className="h-full rounded-full"
                    style={{
                      backgroundColor: colors.primary,
                      width: `${Math.max(4, Number(subject.progress) || 0)}%`,
                    }}
                  />
                </View>

                <Text className="text-sm text-muted">
                  {Math.round(Number(subject.progress) || 0)}% complete, {subject.remainingLessons} lessons remaining
                </Text>
                <Text className="text-sm text-foreground">{subject.recommendedAction}</Text>
              </View>
            ))}
          </View>

          {coach.tips.length > 0 ? (
            <View className="gap-3">
              <Text className="text-lg font-semibold text-foreground">Coach tips</Text>
              {coach.tips.map((tip, index) => (
                <View
                  key={`${tip}-${index}`}
                  className="rounded-3xl border p-4"
                  style={{ backgroundColor: colors.surface, borderColor: colors.border }}
                >
                  <Text className="text-sm text-foreground">{tip}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <Pressable
            onPress={() => void handleGenerateReport()}
            disabled={isGenerating}
            style={({ pressed }) => ({
              backgroundColor: isGenerating ? colors.border : colors.primary,
              opacity: pressed ? 0.92 : 1,
            })}
            className="rounded-2xl p-4 items-center"
          >
            <Text className="font-semibold text-background text-base">
              {isGenerating ? "Generating weekly report..." : "Generate weekly report"}
            </Text>
          </Pressable>

          {notice ? <Text className="text-sm text-muted text-center">{notice}</Text> : null}

          {weeklyReports.length > 0 ? (
            <View
              className="rounded-3xl border p-5 gap-3"
              style={{ backgroundColor: colors.surface, borderColor: colors.border }}
            >
              <Text className="text-lg font-semibold text-foreground">Latest weekly report</Text>
              <Text className="text-sm text-muted">{weeklyReports[0].motivationalFeedback}</Text>
              <Text className="text-sm text-foreground">
                Study days: {weeklyReports[0].studyDays}/7
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}
