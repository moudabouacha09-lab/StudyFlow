import React, { useEffect } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import { usePlanning } from "@/app/context/planning-context";
import { useStudyData } from "@/app/context/study-data-context";
import { AppScreen } from "@/components/app-screen";
import { AppButton, AppCard, AppSectionHeader, StatTile, SubjectBadge, getSubjectCardAccent } from "@/components/premium-ui";
import { ProgressRing } from "@/components/study/progress-ring";
import { premiumColors, spacing, typography, uiStyles } from "@/constants/premium-ui";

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
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { isReady, subjectsOverview, analytics, coach } = useStudyData();
  const { isReady: isPlanningReady, isInitialized: isPlanningInitialized, overview: planningOverview } = usePlanning();
  const stackCards = width < 390;
  const planningProgressColor =
    planningOverview.completionPercentage > 70
      ? premiumColors.green
      : planningOverview.completionPercentage >= 40
        ? premiumColors.warning
        : premiumColors.danger;
  const planningHelper = !isPlanningReady || !isPlanningInitialized
    ? "Open Planning to preload your schedule."
    : planningOverview.todayRemainingTasks > 0
      ? `${planningOverview.todayRemainingTasks} tasks remaining today`
      : "All done for today! 🎉";

  useEffect(() => {
    if (isReady && subjectsOverview.length === 0) {
      router.replace("/setup/step1-subjects");
    }
  }, [isReady, router, subjectsOverview.length]);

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
        <View style={styles.heroHeader}>
          <Text style={styles.eyebrow}>OFFLINE STUDY COMPANION</Text>
          <Text style={typography.appTitle}>StudyFlow</Text>
          <Text style={typography.body}>
            Keep your subjects balanced, track real lesson progress, and stay motivated with a cleaner daily study flow.
          </Text>
        </View>

        <AppCard style={styles.heroCard}>
          <ProgressRing
            progress={analytics.overallProgress}
            helper="Overall progress is weighted by subject coefficient."
          />

          <View style={[styles.statRow, stackCards && styles.stackColumn]}>
            <StatTile
              label="Weekly logs"
              value={`${analytics.weeklyLogsCompleted}/${analytics.weeklyLogTarget}`}
              helper={`${analytics.weeklyLogsRemaining} left this week`}
            />
            <StatTile
              label="Daily streak"
              value={`${analytics.currentStreak}d`}
              helper="Keep your chain alive today"
            />
          </View>

          <View style={styles.focusPanel}>
            <Text style={typography.statLabel}>Coach focus</Text>
            <View style={styles.focusHeader}>
              <Text numberOfLines={2} style={styles.focusSubject}>
                {coach.focusSubject}
              </Text>
              <SubjectBadge subjectName={coach.focusSubject} label="PRIORITY" />
            </View>
            <Text style={typography.body}>{coach.balanceAdvice}</Text>
          </View>
        </AppCard>

        <AppCard>
          <AppSectionHeader
            title="Planning Progress"
            subtitle="Track checklist momentum across your full exam schedule."
          />

          <View style={styles.planningProgressHeader}>
            <Text style={styles.planningProgressValue}>
              {planningOverview.completedTasks}/{planningOverview.totalTasks}
            </Text>
            <Text style={typography.caption}>tasks completed</Text>
          </View>

          <View style={uiStyles.progressTrack}>
            <View
              style={[
                uiStyles.progressFill,
                {
                  width: `${planningOverview.completionPercentage}%`,
                  minWidth: planningOverview.totalTasks > 0 ? 10 : 0,
                  backgroundColor: planningProgressColor,
                },
              ]}
            />
          </View>

          <Text style={[typography.body, styles.planningHelper]}>{planningHelper}</Text>
        </AppCard>

        <View style={[styles.actionRow, stackCards && styles.stackColumn]}>
          <AppButton
            label="Log Study"
            style={styles.flexButton}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              router.push("/study-log");
            }}
          />
          <AppButton
            label="Add Subject"
            variant="secondary"
            style={styles.flexButton}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              router.push("/setup/step1-subjects");
            }}
          />
        </View>

        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeadingRow}>
            <AppSectionHeader title="Your subjects" subtitle="Tap a subject to manage lessons, files, and notes." />
            <Text style={typography.caption}>{subjectsOverview.length} total</Text>
          </View>

          {subjectsOverview.map((subject) => {
            const progress = Number(subject.averageLessonProgress) || 0;
            const accentColor = getSubjectCardAccent(subject.name);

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
                style={({ pressed }) => [pressed && styles.pressedCard]}
              >
                <AppCard accentColor={accentColor} style={styles.subjectCard}>
                  <View style={styles.subjectCardHeader}>
                    <View style={styles.subjectTitleGroup}>
                      <Text numberOfLines={2} style={typography.subjectName}>
                        {subject.name}
                      </Text>
                      <Text style={typography.body}>
                        {subject.chapterCount} chapters, {subject.totalLessons} lessons
                      </Text>
                    </View>
                    <SubjectBadge subjectName={subject.name} label={`Coef ${subject.coefficient}`} />
                  </View>

                  <View style={uiStyles.progressTrack}>
                    <View
                      style={[
                        uiStyles.progressFill,
                        {
                          width: `${progress}%`,
                          minWidth: progress > 0 ? 10 : 0,
                          backgroundColor: accentColor,
                        },
                      ]}
                    />
                  </View>

                  <View style={styles.subjectMetaRow}>
                    <Text style={typography.caption}>{formatProgress(progress)}% complete</Text>
                    <Text style={typography.caption}>{subject.remainingLessons} lessons left</Text>
                    <Text style={typography.caption}>{subject.resourceCount} resources</Text>
                  </View>
                </AppCard>
              </Pressable>
            );
          })}
        </View>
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
    gap: spacing.sm,
  },
  eyebrow: {
    color: premiumColors.indigo,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1,
  },
  heroCard: {
    gap: spacing.lg,
  },
  statRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  actionRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  flexButton: {
    flex: 1,
  },
  stackColumn: {
    flexDirection: "column",
  },
  focusPanel: {
    backgroundColor: premiumColors.surfaceMuted,
    borderRadius: 16,
    padding: spacing.md,
    gap: spacing.sm,
  },
  focusHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  focusSubject: {
    flex: 1,
    color: premiumColors.text,
    fontSize: 20,
    fontFamily: "sans-serif-medium",
    fontWeight: "800",
  },
  planningProgressHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: spacing.sm,
  },
  planningProgressValue: {
    color: premiumColors.text,
    fontSize: 28,
    fontWeight: "800",
    fontFamily: "sans-serif-medium",
  },
  planningHelper: {
    fontWeight: "700",
  },
  sectionBlock: {
    gap: spacing.md,
  },
  sectionHeadingRow: {
    gap: spacing.sm,
  },
  subjectCard: {
    width: "100%",
  },
  subjectCardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  subjectTitleGroup: {
    flex: 1,
    gap: spacing.xs,
  },
  subjectMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  pressedCard: {
    opacity: 0.97,
    transform: [{ translateY: 1 }],
  },
});
