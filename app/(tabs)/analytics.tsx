import React from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View, useWindowDimensions } from "react-native";

import { useHunter } from "@/app/context/hunter-context";
import { useStudyData } from "@/app/context/study-data-context";
import { AppScreen } from "@/components/app-screen";
import { HunterStatsPanel } from "@/components/hunter/hunter-system-ui";
import { AppCard, AppSectionHeader, StatTile, SubjectBadge, getSubjectCardAccent } from "@/components/premium-ui";
import { ProgressRing } from "@/components/study/progress-ring";
import { premiumColors, spacing, typography, uiStyles } from "@/constants/premium-ui";

const HEATMAP_COLORS = ["#E5E7EB", "#D4F5C0", "#95D56B", "#58CC02"] as const;

const formatProgress = (value: number) => {
  if (value <= 0) {
    return "0";
  }

  if (value < 10) {
    return value.toFixed(1);
  }

  return Math.round(value).toString();
};

const formatHeatmapDate = (value: string | null) => {
  if (!value) {
    return null;
  }

  return new Date(`${value}T00:00:00`).toLocaleDateString();
};

export default function AnalyticsScreen() {
  const { width } = useWindowDimensions();
  const { isReady, analytics, subjectsOverview, weeklyReports } = useStudyData();
  const { isReady: isHunterReady } = useHunter();
  const stackCards = width < 390;

  if (!isReady || !isHunterReady) {
    return (
      <AppScreen scroll={false} tabBarPadding contentClassName="items-center justify-center">
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color={premiumColors.indigo} />
        </View>
      </AppScreen>
    );
  }

  const projection = analytics.projection;
  const projectionStatus = projection?.status ?? "on_track";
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

  return (
    <AppScreen tabBarPadding>
      <View style={styles.page}>
        <AppSectionHeader
          title="Analytics"
          subtitle="Overall progress is weighted by coefficient, and the projection estimates whether you can finish before your earliest exam."
        />

        <AppCard>
          <ProgressRing
            progress={analytics.overallProgress}
            helper={`${analytics.subjectCount} subjects in your workspace`}
          />

          <View style={[styles.statRow, stackCards && styles.stackColumn]}>
            <StatTile label="Lessons completed" value={analytics.totalLessonsCompleted} />
            <StatTile label="Lessons remaining" value={analytics.totalLessonsRemaining} />
          </View>

          <View style={[styles.statRow, stackCards && styles.stackColumn]}>
            <StatTile label="Weekly logs" value={`${analytics.weeklyLogsCompleted}/${analytics.weeklyLogTarget}`} />
            <StatTile label="Current streak" value={`${analytics.currentStreak}d`} />
          </View>
        </AppCard>

        <HunterStatsPanel />

        {projection ? (
          <AppCard>
            <AppSectionHeader title="Exam progress predictor" subtitle={projection.summary} />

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

            <View style={[styles.statRow, stackCards && styles.stackColumn]}>
              <StatTile
                label="Predicted finish"
                value={
                  projection.predictedCompletionDate
                    ? new Date(projection.predictedCompletionDate).toLocaleDateString()
                    : "Not enough data"
                }
              />
              {showRecommendedPace ? (
                <StatTile
                  label="Recommended pace"
                  value={`${projection.recommendedLessonsPerWeek} lessons/week`}
                />
              ) : (
                <StatTile
                  label="Status"
                  value={projection.statusLabel}
                  helper={projection.examDate ? `Exam ${new Date(projection.examDate).toLocaleDateString()}` : undefined}
                />
              )}
            </View>

            <Text style={[typography.body, { color: projectionStatusColor, fontWeight: "700" }]}>
              {projection.statusLabel}
            </Text>
          </AppCard>
        ) : null}

        <AppCard>
          <AppSectionHeader
            title="Study heatmap"
            subtitle="The last 30 days of lesson activity, using your existing study logs."
          />

          <View style={styles.heatmapGrid}>
            {analytics.studyHeatmap.map((day) => (
              <View key={day.date} style={styles.heatmapCellWrap}>
                <View style={[styles.heatmapCell, { backgroundColor: HEATMAP_COLORS[day.intensity] }]} />
              </View>
            ))}
          </View>

          <View style={styles.heatmapLegend}>
            <Text style={typography.caption}>0</Text>
            <View style={styles.heatmapLegendScale}>
              {HEATMAP_COLORS.map((color) => (
                <View key={color} style={[styles.heatmapLegendCell, { backgroundColor: color }]} />
              ))}
            </View>
            <Text style={typography.caption}>5+</Text>
          </View>

          <Text style={[styles.heatmapSummary, styles.arabicText]}>
            {analytics.topStudyDay.lessonsCount > 0
              ? `أكثر يوم دراسة: ${analytics.topStudyDay.lessonsCount} دروس 📈`
              : "أكثر يوم دراسة: لا يوجد بعد 📈"}
          </Text>
          {analytics.topStudyDay.date ? (
            <Text style={[typography.caption, styles.arabicText]}>
              {formatHeatmapDate(analytics.topStudyDay.date)}
            </Text>
          ) : null}
        </AppCard>

        <View style={styles.sectionBlock}>
          <Text style={typography.sectionHeader}>Subject performance</Text>
          <FlatList
            data={subjectsOverview}
            keyExtractor={(item) => item.id}
            scrollEnabled={false}
            contentContainerStyle={styles.flatSection}
            renderItem={({ item: subject }) => {
              const progress = Number(subject.averageLessonProgress) || 0;
              const accent = getSubjectCardAccent(subject.name);

              return (
                <AppCard accentColor={accent}>
                  <View style={styles.subjectHeader}>
                    <View style={styles.subjectInfo}>
                      <Text style={typography.subjectName}>{subject.name}</Text>
                      <Text style={typography.body}>
                        {subject.completedLessons}/{subject.totalLessons} lessons complete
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
                          backgroundColor: accent,
                        },
                      ]}
                    />
                  </View>

                  <View style={styles.metaRow}>
                    <Text style={typography.caption}>{formatProgress(progress)}% complete</Text>
                    <Text style={typography.caption}>{subject.remainingLessons} remaining</Text>
                    <Text style={typography.caption}>{subject.resourceCount} resources</Text>
                  </View>
                </AppCard>
              );
            }}
          />
        </View>

        {weeklyReports.length > 0 ? (
          <View style={styles.sectionBlock}>
            <Text style={typography.sectionHeader}>Weekly reports</Text>
            <FlatList
              data={weeklyReports.slice(0, 6)}
              keyExtractor={(item) => item.id}
              scrollEnabled={false}
              contentContainerStyle={styles.flatSection}
              renderItem={({ item: report }) => (
                <AppCard>
                  <Text style={typography.subjectName}>
                    Week of {new Date(report.weekStartDate).toLocaleDateString()}
                  </Text>
                  <Text style={typography.body}>{report.motivationalFeedback}</Text>
                  <View style={styles.metaRow}>
                    <Text style={typography.caption}>Lessons: {report.lessonsCompleted}</Text>
                    <Text style={typography.caption}>Progress: +{Math.round(report.progressGained)}%</Text>
                    <Text style={typography.caption}>Study days: {report.studyDays}/7</Text>
                  </View>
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
  statRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  stackColumn: {
    flexDirection: "column",
  },
  sectionBlock: {
    gap: spacing.md,
  },
  flatSection: {
    gap: spacing.md,
  },
  subjectHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  subjectInfo: {
    flex: 1,
    gap: spacing.xs,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  heatmapGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  heatmapCellWrap: {
    width: 18,
    height: 18,
  },
  heatmapCell: {
    width: "100%",
    height: "100%",
    borderRadius: 5,
  },
  heatmapLegend: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  heatmapLegendScale: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  heatmapLegendCell: {
    width: 16,
    height: 16,
    borderRadius: 4,
  },
  heatmapSummary: {
    color: premiumColors.text,
    fontSize: 15,
    fontWeight: "800",
  },
  arabicText: {
    textAlign: "right",
    writingDirection: "rtl",
  },
});
