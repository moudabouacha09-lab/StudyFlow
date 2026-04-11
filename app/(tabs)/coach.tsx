import React from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View, useWindowDimensions } from "react-native";

import { useStudyData } from "@/app/context/study-data-context";
import { AppScreen } from "@/components/app-screen";
import { AppCard, AppSectionHeader, StatTile, SubjectBadge, getSubjectCardAccent } from "@/components/premium-ui";
import { premiumColors, spacing, typography, uiStyles } from "@/constants/premium-ui";

export default function CoachScreen() {
  const { width } = useWindowDimensions();
  const { isReady, coach } = useStudyData();
  const stackCards = width < 390;
  const todayGoalHelper =
    coach.suggestedDailyLogs <= 0 || coach.todayLogsCompleted >= coach.suggestedDailyLogs
      ? "Goal reached 🎉"
      : `Aim for ${coach.suggestedDailyLogs}`;
  const projectionStatus = coach.examProjection?.status ?? "on_track";
  const projectionStatusColor =
    projectionStatus === "behind"
      ? premiumColors.danger
      : projectionStatus === "not_enough_data"
        ? premiumColors.indigo
      : projectionStatus === "at_risk"
        ? premiumColors.warning
        : premiumColors.success;
  const projectionWidth =
    projectionStatus === "behind"
      ? "34%"
      : projectionStatus === "at_risk"
        ? "58%"
        : projectionStatus === "not_enough_data"
          ? "18%"
          : "84%";
  const showRecommendedPace = projectionStatus !== "on_track";

  if (!isReady) {
    return (
      <AppScreen scroll={false} tabBarPadding contentClassName="items-center justify-center">
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color={premiumColors.indigo} />
        </View>
      </AppScreen>
    );
  }

  return (
    <AppScreen tabBarPadding>
      <View style={styles.page}>
        <AppSectionHeader
          title="Coach"
          subtitle="This coach stays lightweight: it prioritizes subjects with higher coefficient, more remaining lessons, and less recent attention."
        />

        <AppCard accentColor={getSubjectCardAccent(coach.focusSubject)}>
          <Text style={typography.statLabel}>Top focus</Text>
          <View style={styles.heroHeader}>
            <Text style={styles.focusTitle}>{coach.focusSubject}</Text>
            <SubjectBadge subjectName={coach.focusSubject} label="TODAY" />
          </View>
          <Text style={typography.body}>{coach.focusReason}</Text>
          <Text style={typography.body}>{coach.balanceAdvice}</Text>

          <View style={[styles.statRow, stackCards && styles.stackColumn]}>
            <StatTile label="Next lesson" value={coach.nextLesson} />
            <StatTile label="Study time" value={coach.recommendedStudyTime} />
          </View>

          <Text style={styles.motivation}>{coach.motivation}</Text>
          <Text style={typography.body}>{coach.dailyGoal}</Text>
        </AppCard>

        <View style={[styles.statRow, stackCards && styles.stackColumn]}>
          <StatTile
            label="Weekly logs"
            value={`${coach.weeklyLogsCompleted}/${coach.weeklyLogTarget}`}
            helper={`${coach.weeklyLogsRemaining} remaining`}
          />
          <StatTile label="Today" value={coach.todayLogsCompleted} helper={todayGoalHelper} />
        </View>

        {coach.examProjection ? (
          <AppCard>
            <AppSectionHeader title="Pace check" subtitle={coach.examProjection.summary} />
            <View style={uiStyles.progressTrack}>
              <View
                style={[
                  uiStyles.progressFill,
                  {
                    width: projectionWidth,
                    backgroundColor: projectionStatusColor,
                  },
                ]}
              />
            </View>
            <Text style={[typography.body, { color: projectionStatusColor, fontWeight: "700" }]}>
              {coach.examProjection.statusLabel}
            </Text>
            {coach.examProjection.predictedCompletionDate ? (
              <Text style={typography.body}>
                Predicted finish: {new Date(coach.examProjection.predictedCompletionDate).toLocaleDateString()}
              </Text>
            ) : null}
            {showRecommendedPace ? (
              <Text style={typography.body}>
                Recommended pace: {coach.examProjection.recommendedLessonsPerWeek} lessons per week
              </Text>
            ) : null}
          </AppCard>
        ) : null}

        <View style={styles.sectionBlock}>
          <Text style={typography.sectionHeader}>Priority ranking</Text>
          <FlatList
            data={coach.subjectBreakdown}
            keyExtractor={(item) => item.id}
            scrollEnabled={false}
            contentContainerStyle={styles.flatSection}
            renderItem={({ item: subject }) => {
              const accent = getSubjectCardAccent(subject.name);

              return (
                <AppCard accentColor={accent}>
                  <View style={styles.subjectRow}>
                    <View style={styles.subjectInfo}>
                      <Text style={typography.subjectName}>{subject.name}</Text>
                      <Text style={typography.body}>Priority score {Math.round(subject.priorityScore)}</Text>
                    </View>
                    <SubjectBadge subjectName={subject.name} label={`Coef ${subject.coefficient}`} />
                  </View>

                  <View style={uiStyles.progressTrack}>
                    <View
                      style={[
                        uiStyles.progressFill,
                        {
                          width: `${Math.max(4, Number(subject.progress) || 0)}%`,
                          backgroundColor: accent,
                        },
                      ]}
                    />
                  </View>

                  <Text style={typography.body}>
                    {Math.round(Number(subject.progress) || 0)}% complete, {subject.remainingLessons} lessons remaining
                  </Text>
                  <Text style={typography.caption}>{subject.recommendedAction}</Text>
                </AppCard>
              );
            }}
          />
        </View>

        {coach.tips.length > 0 ? (
          <View style={styles.sectionBlock}>
            <Text style={typography.sectionHeader}>Coach tips</Text>
            <FlatList
              data={coach.tips}
              keyExtractor={(item, index) => `${item}-${index}`}
              scrollEnabled={false}
              contentContainerStyle={styles.flatSection}
              renderItem={({ item: tip }) => (
                <AppCard>
                  <Text style={typography.body}>{tip}</Text>
                </AppCard>
              )}
            />
          </View>
        ) : null}
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: spacing.lg,
  },
  loadingState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  heroHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  focusTitle: {
    flex: 1,
    color: premiumColors.text,
    fontSize: 24,
    fontFamily: "sans-serif-medium",
    fontWeight: "800",
  },
  statRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  stackColumn: {
    flexDirection: "column",
  },
  motivation: {
    color: premiumColors.indigo,
    fontSize: 15,
    fontWeight: "800",
  },
  sectionBlock: {
    gap: spacing.md,
  },
  flatSection: {
    gap: spacing.md,
  },
  subjectRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  subjectInfo: {
    flex: 1,
    gap: spacing.xs,
  },
});
