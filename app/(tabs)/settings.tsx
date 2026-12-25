import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import { useHunter } from "@/app/context/hunter-context";
import { useStudyData } from "@/app/context/study-data-context";
import { AppScreen } from "@/components/app-screen";
import { AppButton, AppCard, AppSectionHeader, StatTile, SubjectBadge, getSubjectCardAccent } from "@/components/premium-ui";
import { premiumColors, spacing, typography } from "@/constants/premium-ui";
import { TouchableOpacity } from "react-native";
import { exportAllStudyFiles } from "@/lib/offline/file-storage";

const HUNTER_RESET_TEXT = {
  sectionTitle: "\u2699\ufe0f Hunter System Controls",
  sectionSubtitle: "\u0623\u062f\u0648\u0627\u062a \u0625\u0639\u0627\u062f\u0629 \u0636\u0628\u0637 \u0646\u0638\u0627\u0645 \u0627\u0644\u0635\u064a\u0627\u062f \u0641\u0642\u0637. \u0628\u064a\u0627\u0646\u0627\u062a \u0627\u0644\u062f\u0631\u0627\u0633\u0629 \u0648\u0627\u0644\u0645\u0644\u0641\u0627\u062a \u062a\u0628\u0642\u0649 \u0643\u0645\u0627 \u0647\u064a.",
  dailyTitle: "\u0625\u0639\u0627\u062f\u0629 \u0636\u0628\u0637 \u0645\u0647\u0627\u0645 \u0627\u0644\u064a\u0648\u0645 \ud83d\udd04",
  dailyConfirm: "\u0647\u0644 \u062a\u0631\u064a\u062f \u0625\u0639\u0627\u062f\u0629 \u0636\u0628\u0637 \u0645\u0647\u0627\u0645 \u0627\u0644\u064a\u0648\u0645\u061f\n\u0633\u064a\u062a\u0645 \u0625\u0644\u063a\u0627\u0621 \u062a\u062d\u062f\u064a\u062f \u0643\u0644 \u0627\u0644\u0645\u0647\u0627\u0645 \u0627\u0644\u0645\u0646\u062c\u0632\u0629 \u0627\u0644\u064a\u0648\u0645.\n\u26a0\ufe0f \u0633\u064a\u062a\u0645 \u062e\u0635\u0645 \u0627\u0644\u0640 XP \u0627\u0644\u0630\u064a \u0643\u0633\u0628\u062a\u0647 \u0645\u0646 \u0645\u0647\u0627\u0645 \u0627\u0644\u064a\u0648\u0645",
  cancel: "\u0625\u0644\u063a\u0627\u0621",
  reset: "\u0625\u0639\u0627\u062f\u0629 \u0627\u0644\u0636\u0628\u0637",
  dailyLoading: "\u062c\u0627\u0631\u0650 \u0625\u0639\u0627\u062f\u0629 \u0627\u0644\u0636\u0628\u0637...",
  dailyDone: "\u062a\u0645\u062a \u0625\u0639\u0627\u062f\u0629 \u0636\u0628\u0637 \u0645\u0647\u0627\u0645 \u0627\u0644\u064a\u0648\u0645 \u0648\u062e\u0635\u0645 XP \u0627\u0644\u064a\u0648\u0645 \u0641\u0642\u0637.",
  achievementsTitle: "\u0625\u0639\u0627\u062f\u0629 \u0636\u0628\u0637 \u0627\u0644\u0625\u0646\u062c\u0627\u0632\u0627\u062a \u0648\u0627\u0644\u063a\u0646\u0627\u0626\u0645 \ud83c\udfc5",
  achievementsConfirm: "\u0647\u0644 \u062a\u0631\u064a\u062f \u0625\u0639\u0627\u062f\u0629 \u0636\u0628\u0637 \u0643\u0644 \u0627\u0644\u0625\u0646\u062c\u0627\u0632\u0627\u062a \u0648\u0627\u0644\u063a\u0646\u0627\u0626\u0645\u061f\n\u0633\u064a\u062a\u0645 \u062d\u0630\u0641 \u0643\u0644 \u0627\u0644\u0640 badges \u0648\u0627\u0644\u062a\u0631\u0648\u0641\u064a\u0632 \u0627\u0644\u062a\u064a \u062d\u0635\u0644\u062a \u0639\u0644\u064a\u0647\u0627.\n\u26a0\ufe0f \u0644\u0646 \u064a\u062a\u0623\u062b\u0631 \u0627\u0644\u0640 XP \u0623\u0648 \u0627\u0644\u0631\u062a\u0628\u0629 \u0623\u0648 \u0627\u0644\u0645\u0639\u062f\u0627\u062a",
  achievementsDone: "\u062a\u0645\u062a \u0625\u0639\u0627\u062f\u0629 \u0636\u0628\u0637 \u0627\u0644\u0625\u0646\u062c\u0627\u0632\u0627\u062a \u0648\u0627\u0644\u063a\u0646\u0627\u0626\u0645 \u0628\u062f\u0648\u0646 \u062a\u063a\u064a\u064a\u0631 XP \u0623\u0648 \u0627\u0644\u0631\u062a\u0628\u0629 \u0623\u0648 \u0627\u0644\u0645\u0639\u062f\u0627\u062a.",
  fullLabel: "\u26a0\ufe0f \u0625\u0639\u0627\u062f\u0629 \u0636\u0628\u0637 \u0627\u0644\u0628\u0631\u0648\u0641\u0627\u064a\u0644 \u0643\u0627\u0645\u0644\u0627\u064b",
  fullWarnTitle: "\u26a0\ufe0f \u062a\u062d\u0630\u064a\u0631 \u062e\u0637\u064a\u0631",
  fullWarn: "\u0647\u0644 \u0623\u0646\u062a \u0645\u062a\u0623\u0643\u062f \u062a\u0645\u0627\u0645\u0627\u064b\u061f\n\u0633\u064a\u062a\u0645 \u062d\u0630\u0641 \u0643\u0644 \u0634\u064a\u0621:\n\u2022 \u0627\u0644\u0631\u062a\u0628\u0629 \u2192 E Rank\n\u2022 \u0643\u0644 \u0627\u0644\u0640 XP \u2192 0\n\u2022 \u0643\u0644 \u0627\u0644\u0645\u0647\u0627\u0645 \u2192 \u0635\u0641\u0631\n\u2022 \u0643\u0644 \u0627\u0644\u0645\u0639\u062f\u0627\u062a \u2192 \u0645\u0642\u0641\u0644\u0629\n\u2022 \u0643\u0644 \u0627\u0644\u0625\u0646\u062c\u0627\u0632\u0627\u062a \u2192 \u0645\u062d\u0630\u0648\u0641\u0629\n\u2022 \u0627\u0644\u0640 Streak \u2192 0\n\u0644\u0646 \u062a\u062a\u0623\u062b\u0631 \u0628\u064a\u0627\u0646\u0627\u062a\u0643 \u0627\u0644\u062f\u0631\u0627\u0633\u064a\u0629 (\u0627\u0644\u0645\u0648\u0627\u062f \u0648\u0627\u0644\u062f\u0631\u0648\u0633)",
  continue: "\u0645\u062a\u0627\u0628\u0639\u0629",
  finalTitle: "\u0625\u0639\u0627\u062f\u0629 \u0636\u0628\u0637 \u0646\u0647\u0627\u0626\u064a\u0629",
  finalConfirm: "\u0647\u0630\u0627 \u0627\u0644\u0625\u062c\u0631\u0627\u0621 \u0644\u0627 \u064a\u0645\u0643\u0646 \u0627\u0644\u062a\u0631\u0627\u062c\u0639 \u0639\u0646\u0647.\n\u0647\u0644 \u062a\u0631\u064a\u062f \u0641\u0639\u0644\u0627\u064b \u0627\u0644\u0628\u062f\u0621 \u0645\u0646 \u0627\u0644\u0635\u0641\u0631\u061f",
  finalCancel: "\u0625\u0644\u063a\u0627\u0621 \u0646\u0647\u0627\u0626\u064a",
  finalYes: "\u0646\u0639\u0645\u060c \u0627\u0628\u062f\u0623 \u0645\u0646 \u062c\u062f\u064a\u062f",
  fullDone: "\u062a\u0645\u062a \u0625\u0639\u0627\u062f\u0629 \u0636\u0628\u0637 \u0628\u0631\u0648\u0641\u0627\u064a\u0644 \u0627\u0644\u0635\u064a\u0627\u062f \u0628\u0627\u0644\u0643\u0627\u0645\u0644. \u0628\u064a\u0627\u0646\u0627\u062a \u0627\u0644\u062f\u0631\u0627\u0633\u0629 \u0644\u0645 \u062a\u062a\u0623\u062b\u0631.",
};

export default function SettingsScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { isReady, subjectsOverview, analytics, resetSubjectProgress, resetStudyLogs } = useStudyData();
  const {
    isReady: isHunterReady,
    resetTodayDailyMissions,
    resetHunterAchievementsAndTrophies,
    resetFullHunterProfile,
    resetRankAndXP,
  } = useHunter();
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);
  const [resettingSubjectId, setResettingSubjectId] = useState<string | null>(null);
  const [isResettingLogs, setIsResettingLogs] = useState(false);
  const [isExportingFiles, setIsExportingFiles] = useState(false);
  const [exportProgress, setExportProgress] = useState<string | null>(null);

  const handleExportAllFiles = async () => {
    try {
      setIsExportingFiles(true);
      setExportProgress("Scanning StudyFlow files...");
      setSettingsMessage(null);
      const result = await exportAllStudyFiles((current, total) => {
        setExportProgress(`Exporting ${current} / ${total}...`);
      });
      if (result.cancelled) {
        setSettingsMessage("Export cancelled.");
      } else if (result.total === 0) {
        setSettingsMessage("No study files found in StudyFlow storage.");
      } else {
        setSettingsMessage(
          `Exported ${result.exported} of ${result.total} study files${result.failed > 0 ? ` (${result.failed} failed)` : ""}.`,
        );
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } catch (exportError) {
      setSettingsMessage(
        exportError instanceof Error ? exportError.message : "Could not export study files.",
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsExportingFiles(false);
      setExportProgress(null);
    }
  };
  const [hunterResetAction, setHunterResetAction] = useState<"daily" | "trophies" | "full" | null>(null);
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
        { text: "Cancel", style: "cancel" },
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

  const runHunterReset = async (
    action: "daily" | "trophies" | "full",
    resetAction: () => Promise<void>,
    successMessage: string,
  ) => {
    try {
      setHunterResetAction(action);
      setSettingsMessage(null);
      await resetAction();
      setSettingsMessage(successMessage);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (action === "full") {
        router.replace("/");
      }
    } catch (resetError) {
      setSettingsMessage(
        resetError instanceof Error ? resetError.message : "Could not reset the Hunter system.",
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setHunterResetAction(null);
    }
  };

  const handleResetDailyMissions = () => {
    Alert.alert(HUNTER_RESET_TEXT.dailyTitle, HUNTER_RESET_TEXT.dailyConfirm, [
      { text: HUNTER_RESET_TEXT.cancel, style: "cancel" },
      {
        text: HUNTER_RESET_TEXT.reset,
        style: "destructive",
        onPress: () => {
          void runHunterReset("daily", resetTodayDailyMissions, HUNTER_RESET_TEXT.dailyDone);
        },
      },
    ]);
  };

  const handleResetAchievements = () => {
    Alert.alert(HUNTER_RESET_TEXT.achievementsTitle, HUNTER_RESET_TEXT.achievementsConfirm, [
      { text: HUNTER_RESET_TEXT.cancel, style: "cancel" },
      {
        text: HUNTER_RESET_TEXT.reset,
        style: "destructive",
        onPress: () => {
          void runHunterReset(
            "trophies",
            resetHunterAchievementsAndTrophies,
            HUNTER_RESET_TEXT.achievementsDone,
          );
        },
      },
    ]);
  };

  const handleFullHunterReset = () => {
    Alert.alert(HUNTER_RESET_TEXT.fullWarnTitle, HUNTER_RESET_TEXT.fullWarn, [
      { text: HUNTER_RESET_TEXT.cancel, style: "cancel" },
      {
        text: HUNTER_RESET_TEXT.continue,
        style: "destructive",
        onPress: () => {
          Alert.alert(HUNTER_RESET_TEXT.finalTitle, HUNTER_RESET_TEXT.finalConfirm, [
            { text: HUNTER_RESET_TEXT.finalCancel, style: "cancel" },
            {
              text: HUNTER_RESET_TEXT.finalYes,
              style: "destructive",
              onPress: () => {
                void runHunterReset("full", resetFullHunterProfile, HUNTER_RESET_TEXT.fullDone);
              },
            },
          ]);
        },
      },
    ]);
  };

  if (!isReady || !isHunterReady) {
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
              label={isExportingFiles ? (exportProgress ?? "Exporting...") : "Export All Study Files"}
              variant="secondary"
              disabled={isExportingFiles}
              icon={<MaterialCommunityIcons name="folder-download-outline" size={20} color="#FFFFFF" />}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                void handleExportAllFiles();
              }}
            />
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

        <AppCard style={styles.hunterControlsCard}>
          <Text style={styles.hunterControlsTitle}>{HUNTER_RESET_TEXT.sectionTitle}</Text>
          <Text style={styles.hunterControlsSubtitle}>{HUNTER_RESET_TEXT.sectionSubtitle}</Text>

          <View style={styles.settingsActions}>
            <AppButton
              label={hunterResetAction === "daily" ? HUNTER_RESET_TEXT.dailyLoading : HUNTER_RESET_TEXT.dailyTitle}
              variant="secondary"
              disabled={hunterResetAction !== null}
              style={styles.warningResetButton}
              textStyle={styles.resetButtonText}
              onPress={handleResetDailyMissions}
            />
            <AppButton
              label={
                hunterResetAction === "trophies"
                  ? HUNTER_RESET_TEXT.dailyLoading
                  : HUNTER_RESET_TEXT.achievementsTitle
              }
              variant="secondary"
              disabled={hunterResetAction !== null}
              style={styles.purpleResetButton}
              textStyle={styles.resetButtonText}
              onPress={handleResetAchievements}
            />
            <AppButton
              label={hunterResetAction === "full" ? HUNTER_RESET_TEXT.dailyLoading : HUNTER_RESET_TEXT.fullLabel}
              variant="danger"
              disabled={hunterResetAction !== null}
              style={styles.fullResetButton}
              icon={<MaterialCommunityIcons name="alert-octagon-outline" size={20} color="#FFFFFF" />}
              onPress={handleFullHunterReset}
            />
            <TouchableOpacity
              onPress={() => {
                Alert.alert(
                  '⚠️ إعادة ضبط الرتبة والـ XP',
                  'سيتم إعادة رتبتك إلى E وXP إلى 0. كل شيء آخر (coins، ظلال، أسلحة، إنجازات) يبقى كما هو.',
                  [
                    { text: 'إلغاء', style: 'cancel' },
                    {
                      text: 'إعادة الضبط',
                      style: 'destructive',
                      onPress: () => {
                        Alert.alert(
                          'تأكيد أخير',
                          'هل أنت متأكد تماماً؟',
                          [
                            { text: 'إلغاء', style: 'cancel' },
                            {
                              text: 'نعم، أعد الضبط',
                              style: 'destructive',
                              onPress: () => runHunterReset('full', resetRankAndXP, 'تم إعادة ضبط الرتبة والـ XP فقط بنجاح.'),
                            }
                          ]
                        );
                      }
                    }
                  ]
                );
              }}
              style={{
                backgroundColor: 'rgba(255,100,0,0.2)',
                borderColor: '#ff6400',
                borderWidth: 1,
                borderRadius: 10,
                padding: 14,
                marginTop: 8,
              }}
            >
              <Text style={{ color: '#ff6400', fontFamily: 'Orbitron', fontSize: 12, textAlign: 'center' }}>
                🔄 إعادة ضبط الرتبة والـ XP فقط
              </Text>
            </TouchableOpacity>
          </View>
        </AppCard>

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
  hunterControlsCard: {
    backgroundColor: premiumColors.tabBackground,
    borderColor: premiumColors.border,
  },
  hunterControlsTitle: {
    color: premiumColors.text,
    fontSize: 18,
    fontWeight: "900",
  },
  hunterControlsSubtitle: {
    color: premiumColors.body,
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 19,
    textAlign: "right",
    writingDirection: "rtl",
  },
  warningResetButton: {
    backgroundColor: "#ff9f0a",
    borderColor: "#ff9f0a",
    borderBottomColor: "#c86d00",
  },
  purpleResetButton: {
    backgroundColor: premiumColors.glow,
    borderColor: premiumColors.glow,
    borderBottomColor: "#4d43d9",
  },
  fullResetButton: {
    minHeight: 64,
  },
  resetButtonText: {
    color: "#FFFFFF",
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
