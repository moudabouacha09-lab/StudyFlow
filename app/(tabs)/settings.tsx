import React, { useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import { useStudyData } from "@/app/context/study-data-context";
import { AppScreen } from "@/components/app-screen";
import { AppButton, AppCard, AppSectionHeader, StatTile, SubjectBadge, getSubjectCardAccent } from "@/components/premium-ui";
import { premiumColors, spacing, typography } from "@/constants/premium-ui";

export default function SettingsScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { isReady, subjectsOverview, analytics, resetSubjectProgress, resetStudyLogs } = useStudyData();
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);
  const [resettingSubjectId, setResettingSubjectId] = useState<string | null>(null);
  const [isResettingLogs, setIsResettingLogs] = useState(false);
  const stackCards = width < 390;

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

  const handleResetLogs = () => {
    Alert.alert(
      "Reset study logs",
      "This will reset your study session count to 0. Your lessons progress and resources will NOT be affected. Are you sure?",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Reset",
          style: "destructive",
          onPress: () => {
            void (async () => {
              try {
                setIsResettingLogs(true);
                setSettingsMessage(null);
                await resetStudyLogs();
                setSettingsMessage("Study session count reset to 0. Lessons progress and resources were kept.");
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              } catch (resetError) {
                setSettingsMessage(
                  resetError instanceof Error ? resetError.message : "Could not reset study logs.",
                );
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
              } finally {
                setIsResettingLogs(false);
              }
            })();
          },
        },
      ],
    );
  };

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
          title="Settings"
          subtitle="This offline build saves your study data on the device. Resetting progress keeps the curriculum, files, and notes."
        />

        <AppCard>
          <AppSectionHeader
            title="Offline storage"
            subtitle="Subjects, lessons, logs, progress bars, reports, and coach priorities are stored locally on this device."
          />

          <View style={[styles.statRow, stackCards && styles.stackColumn]}>
            <StatTile label="Weekly target" value={analytics.weeklyLogTarget} />
            <StatTile label="Logs remaining" value={analytics.weeklyLogsRemaining} />
          </View>

          <View style={styles.settingsActions}>
            <AppButton
              label="Add Another Subject"
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                router.push("/setup/step1-subjects");
              }}
            />
            <AppButton
              label={isResettingLogs ? "Resetting..." : "Reset study logs"}
              variant="danger"
              disabled={isResettingLogs}
              onPress={handleResetLogs}
            />
          </View>
        </AppCard>

        {settingsMessage ? <Text style={styles.message}>{settingsMessage}</Text> : null}

        <View style={styles.sectionBlock}>
          <Text style={typography.sectionHeader}>Subject management</Text>
          {subjectsOverview.map((subject) => (
            <AppCard key={subject.id} accentColor={getSubjectCardAccent(subject.name)}>
              <View style={styles.subjectRow}>
                <View style={styles.subjectInfo}>
                  <Text style={typography.subjectName}>{subject.name}</Text>
                  <Text style={typography.body}>
                    {subject.completedLessons}/{subject.totalLessons} lessons complete
                  </Text>
                </View>
                <SubjectBadge subjectName={subject.name} label={`Coef ${subject.coefficient}`} />
              </View>

              <View style={[styles.actionRow, stackCards && styles.stackColumn]}>
                <AppButton
                  label="Open Workspace"
                  style={styles.flexAction}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    router.push({
                      pathname: "/subject/[subjectId]",
                      params: { subjectId: subject.id },
                    });
                  }}
                />
                <AppButton
                  label={resettingSubjectId === subject.id ? "Resetting..." : "Reset Progress"}
                  variant="danger"
                  style={styles.flexAction}
                  disabled={resettingSubjectId === subject.id}
                  onPress={() => void handleReset(subject.id)}
                />
              </View>
            </AppCard>
          ))}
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
  statRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  stackColumn: {
    flexDirection: "column",
  },
  message: {
    color: premiumColors.indigo,
    fontSize: 13,
    fontWeight: "700",
  },
  settingsActions: {
    gap: spacing.sm,
  },
  sectionBlock: {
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
  actionRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  flexAction: {
    flex: 1,
  },
});
