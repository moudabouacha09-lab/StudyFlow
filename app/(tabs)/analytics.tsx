import React from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useStudyData } from "@/app/context/study-data-context";
import { ScreenContainer } from "@/components/screen-container";
import { ProgressRing } from "@/components/study/progress-ring";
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

export default function AnalyticsScreen() {
  const colors = useColors();
  const { isReady, analytics, subjectsOverview, weeklyReports } = useStudyData();

  if (!isReady) {
    return (
      <ScreenContainer className="p-6">
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </ScreenContainer>
    );
  }

  const projection = analytics.projection;

  return (
    <ScreenContainer className="p-6">
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <View className="gap-6 pb-6">
          <View className="gap-2">
            <Text className="text-3xl font-bold text-foreground">Analytics</Text>
            <Text className="text-base text-muted">
              Overall progress is weighted by coefficient, and the projection estimates whether you can finish before your earliest exam.
            </Text>
          </View>

          <View
            className="rounded-3xl border p-5 gap-5"
            style={{ backgroundColor: colors.surface, borderColor: colors.border }}
          >
            <ProgressRing
              progress={analytics.overallProgress}
              helper={`${analytics.subjectCount} subjects in your workspace`}
            />

            <View className="flex-row gap-3">
              <View
                className="flex-1 rounded-2xl p-4"
                style={{ backgroundColor: colors.background }}
              >
                <Text className="text-xs text-muted">Lessons completed</Text>
                <Text className="mt-1 text-2xl font-bold text-foreground">
                  {analytics.totalLessonsCompleted}
                </Text>
              </View>
              <View
                className="flex-1 rounded-2xl p-4"
                style={{ backgroundColor: colors.background }}
              >
                <Text className="text-xs text-muted">Lessons remaining</Text>
                <Text className="mt-1 text-2xl font-bold text-foreground">
                  {analytics.totalLessonsRemaining}
                </Text>
              </View>
            </View>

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
                <Text className="text-xs text-muted">Current streak</Text>
                <Text className="mt-1 text-2xl font-bold text-foreground">{analytics.currentStreak}d</Text>
              </View>
            </View>
          </View>

          {projection ? (
            <View
              className="rounded-3xl border p-5 gap-4"
              style={{ backgroundColor: colors.surface, borderColor: colors.border }}
            >
              <Text className="text-lg font-semibold text-foreground">Exam progress predictor</Text>
              <Text className="text-sm text-muted">{projection.summary}</Text>

              <View
                className="h-3 rounded-full overflow-hidden"
                style={{ backgroundColor: colors.border }}
              >
                <View
                  className="h-full rounded-full"
                  style={{
                    backgroundColor: projection.onTrack ? colors.success : colors.warning,
                    width: projection.onTrack ? "72%" : "42%",
                  }}
                />
              </View>

              <View className="flex-row gap-3">
                <View
                  className="flex-1 rounded-2xl p-4"
                  style={{ backgroundColor: colors.background }}
                >
                  <Text className="text-xs text-muted">Predicted finish</Text>
                  <Text className="mt-1 text-sm font-semibold text-foreground">
                    {projection.predictedCompletionDate
                      ? new Date(projection.predictedCompletionDate).toLocaleDateString()
                      : "Not enough data"}
                  </Text>
                </View>
                <View
                  className="flex-1 rounded-2xl p-4"
                  style={{ backgroundColor: colors.background }}
                >
                  <Text className="text-xs text-muted">Recommended pace</Text>
                  <Text className="mt-1 text-sm font-semibold text-foreground">
                    {projection.recommendedLessonsPerWeek} lessons/week
                  </Text>
                </View>
              </View>

              <Text
                className="text-sm font-semibold"
                style={{ color: projection.onTrack ? colors.success : colors.warning }}
              >
                {projection.onTrack ? "You are on track. Keep going." : "You need a faster pace to finish on time."}
              </Text>
            </View>
          ) : null}

          <View className="gap-3">
            <Text className="text-lg font-semibold text-foreground">Subject performance</Text>
            {subjectsOverview.map((subject) => {
              const progress = Number(subject.averageLessonProgress) || 0;

              return (
                <View
                  key={subject.id}
                  className="rounded-3xl border p-5 gap-3"
                  style={{ backgroundColor: colors.surface, borderColor: colors.border }}
                >
                  <View className="flex-row items-start justify-between gap-3">
                    <View className="flex-1 gap-1">
                      <Text className="text-lg font-semibold text-foreground">{subject.name}</Text>
                      <Text className="text-sm text-muted">
                        {subject.completedLessons}/{subject.totalLessons} lessons complete
                      </Text>
                    </View>
                    <Text className="text-sm font-semibold text-foreground">
                      Coef {subject.coefficient}
                    </Text>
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
                        minWidth: progress > 0 ? 10 : 0,
                      }}
                    />
                  </View>

                  <View className="flex-row flex-wrap gap-3">
                    <Text className="text-sm text-muted">{formatProgress(progress)}% complete</Text>
                    <Text className="text-sm text-muted">{subject.remainingLessons} remaining</Text>
                    <Text className="text-sm text-muted">{subject.resourceCount} resources</Text>
                  </View>
                </View>
              );
            })}
          </View>

          {weeklyReports.length > 0 ? (
            <View className="gap-3">
              <Text className="text-lg font-semibold text-foreground">Weekly reports</Text>
              {weeklyReports.slice(0, 6).map((report) => (
                <View
                  key={report.id}
                  className="rounded-3xl border p-5 gap-3"
                  style={{ backgroundColor: colors.surface, borderColor: colors.border }}
                >
                  <Text className="text-sm font-semibold text-foreground">
                    Week of {new Date(report.weekStartDate).toLocaleDateString()}
                  </Text>
                  <Text className="text-sm text-muted">{report.motivationalFeedback}</Text>
                  <View className="flex-row flex-wrap gap-3">
                    <Text className="text-sm text-foreground">Lessons: {report.lessonsCompleted}</Text>
                    <Text className="text-sm text-foreground">
                      Progress: +{Math.round(report.progressGained)}%
                    </Text>
                    <Text className="text-sm text-foreground">Study days: {report.studyDays}/7</Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}
