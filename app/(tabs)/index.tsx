import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useEffect } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import { useHunter } from "@/app/context/hunter-context";
import { usePlanning } from "@/app/context/planning-context";
import { useStudyData } from "@/app/context/study-data-context";
import { AppScreen } from "@/components/app-screen";
import {
  BossBattlePanel,
  DailyMissionsPanel,
  ExtraGatesPanel,
  HunterRankCard,
  LegendaryArsenalPanel,
  ShadowArmyPanel,
  SkillTreePanel,
  WeeklyChallengesPanel,
} from "@/components/hunter/hunter-system-ui";
import { AppButton, AppCard, AppSectionHeader, StatTile, SubjectBadge, getSubjectCardAccent } from "@/components/premium-ui";
import { ProgressRing } from "@/components/study/progress-ring";
import { premiumColors, spacing, typography, uiStyles } from "@/constants/premium-ui";

const DEFAULT_BAC_EXAM_DATE = "2026-05-03";
const DAILY_QUOTES = [
  "النجاح ليس مصادفة، بل هو نتيجة عمل متواصل 💪",
  "كل دقيقة تذاكر فيها اليوم هي نقطة في ورقة الامتحان غداً 📝",
  "الباكالوريا ليست نهاية الطريق، بل بداية المجد 🎓",
  "تعب الدراسة أهون من تعب الندم 📚",
  "أنت أقوى مما تظن، واصل 🔥",
  "النوم الهنيء ليلة النتائج يستحق كل هذا التعب ✨",
  "ركز على هدفك، الوقت لا يرحم ⏳",
  "كل مسألة حللتها اليوم هي ثقة إضافية يوم الامتحان 💡",
  "المذاكرة بتعب أحسن من البكاء بندم 😤",
  "أنت لم تصل لهنا بالصدفة، واصل المشوار 🚀",
  "الفجر وقت الأبطال، قم وذاكر ⭐",
  "كل يوم تتقدم فيه هو يوم أقل على النجاح 📅",
  "لا تقارن نفسك بغيرك، قارنها بأمسك 🪞",
  "الصبر مفتاح الفرج، وأنت على الطريق الصح 🗝️",
  "عقلك أقوى من أي كتاب، استخدمه جيداً 🧠",
  "الليلة التي تنام فيها مرتاح الضمير تستحق الدراسة 🌙",
  "النجاح حليف من يستمر لا من يتوقف 🏆",
  "فيزياء اليوم، راحة الغد 🔬",
  "أنت بطل الباك قبل أن تدخل القاعة 👑",
  "كل صفحة تقرأها تقربك من حلمك 📖",
];

const MOTIVATIONAL_QUOTES = [
  "النجاح ليس مصادفة، بل هو نتيجة عمل متواصل 💪",
  "كل دقيقة تذاكر فيها اليوم هي نقطة في ورقة الامتحان غداً 📝",
  "الباكالوريا ليست نهاية الطريق، بل بداية المجد 🎓",
  "تعب الدراسة أهون من تعب الندم 📚",
  "أنت أقوى مما تظن، واصل 🔥",
  "النوم الهنيء ليلة النتائج يستحق كل هذا التعب ✨",
  "ركز على هدفك، الوقت لا يرحم ⏳",
  "كل مسألة حللتها اليوم هي ثقة إضافية يوم الامتحان 💡",
  "المذاكرة بتعب أحسن من البكاء بندم 😤",
  "أنت لم تصل لهنا بالصدفة، واص�💪",
];

export default function TabIndex() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { isReady, subjectsOverview, analytics, coach } = useStudyData();
  const formatProgress = (val: number) => Math.round(val);
  const getDayOfYear = (date: Date) => {
    const start = new Date(date.getFullYear(), 0, 0);
    const diff = (date.getTime() - start.getTime()) + ((start.getTimezoneOffset() - date.getTimezoneOffset()) * 60 * 1000);
    return Math.floor(diff / 86400000);
  };
  const { isReady: isHunterReady, syncSubjectProgressAchievement, profile } = useHunter();
  const { isReady: isPlanningReady, isInitialized: isPlanningInitialized, overview: planningOverview } = usePlanning();
  const stackCards = width < 390;
  const today = new Date();
  const todayStart = new Date(today);
  todayStart.setHours(0, 0, 0, 0);
  const quotePool = DAILY_QUOTES.length > 0 ? DAILY_QUOTES : MOTIVATIONAL_QUOTES;
  const quoteOfTheDay = quotePool[getDayOfYear(todayStart) % quotePool.length];
  const resolvedExamDate = new Date(`${DEFAULT_BAC_EXAM_DATE}T00:00:00`);
  resolvedExamDate.setHours(0, 0, 0, 0);
  const daysRemaining = Math.ceil((resolvedExamDate.getTime() - todayStart.getTime()) / 86400000);
  const countdownColor =
    daysRemaining >= 14
      ? premiumColors.green
      : daysRemaining >= 7
        ? premiumColors.warning
        : premiumColors.danger;
  const countdownTint =
    daysRemaining >= 14
      ? "rgba(48, 209, 88, 0.12)"
      : daysRemaining >= 7
        ? "rgba(255, 214, 10, 0.12)"
        : "rgba(255, 59, 48, 0.12)";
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

  const displayCountdownMessage =
    daysRemaining === 0
      ? "اليوم هو اليوم! أنت جاهز 💪"
      : `باقي ${Math.max(daysRemaining, 0)} يوم على الباكالوريا 🎓`;
  const displayStreakBadge = analytics.streakMilestoneLabel ?? "استمر اليوم لتقوية السلسلة";

  const availableGatesCount = isHunterReady ? profile.extraGates.filter(gate => 
    gate.availableAt && new Date(gate.availableAt) <= today && !gate.active && !gate.completedAt && 
    (!gate.expiresAt || new Date(gate.expiresAt) > today)
  ).length : 0;

  useEffect(() => {
    if (isReady && subjectsOverview.length === 0) {
      router.replace("/setup/step1-subjects");
    }
  }, [isReady, router, subjectsOverview.length]);

  useEffect(() => {
    if (!isReady || !isHunterReady || subjectsOverview.length === 0) {
      return;
    }

    const allSubjectsReady = subjectsOverview.every(
      (subject) => Number(subject.averageLessonProgress) >= 80,
    );
    void syncSubjectProgressAchievement(allSubjectsReady);
  }, [isHunterReady, isReady, subjectsOverview, syncSubjectProgressAchievement]);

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
        <View style={styles.heroHeader}>
          <Text style={styles.eyebrow}>OFFLINE STUDY COMPANION</Text>
          <Text style={typography.appTitle}>StudyFlow</Text>
          <Text style={typography.body}>
            Keep your subjects balanced, track real lesson progress, and stay motivated with a cleaner daily study flow.
          </Text>
        </View>

        <HunterRankCard />

        {availableGatesCount > 0 && (
          <View style={[styles.quoteCard, { borderColor: "#00e5ff", backgroundColor: "rgba(0, 229, 255, 0.1)" }]}>
            <View style={styles.quoteHeader}>
              <MaterialCommunityIcons name="gate" size={20} color="#00e5ff" />
              <Text style={[styles.quoteLabel, { color: "#00e5ff", fontFamily: "Orbitron" }]}>NEW GATE AVAILABLE 🚪</Text>
            </View>
            <Text style={{ color: "#c8d4ff", fontSize: 14, fontWeight: "700" }}>
              {availableGatesCount} extra gate(s) detected. Check the Extra Gates panel below.
            </Text>
          </View>
        )}

        <View style={[styles.topCardsRow, stackCards && styles.stackColumn]}>
          <AppCard style={[styles.topCard, { backgroundColor: countdownTint }]}>
            <View style={styles.topCardHeader}>
              <MaterialCommunityIcons name="calendar-clock-outline" size={22} color={countdownColor} />
              <Text style={[styles.topCardLabel, { color: countdownColor }]}>Countdown</Text>            </View>
            <Text style={[styles.topCardValue, styles.arabicText]}>{displayCountdownMessage}</Text>
          </AppCard>

          <AppCard style={[styles.topCard, styles.streakCard]}>
            <View style={styles.topCardHeader}>
              <MaterialCommunityIcons name="fire" size={22} color="#FF8A00" />
              <Text style={styles.topCardLabel}>Streak</Text>
            </View>
            <Text style={[styles.streakValue, styles.arabicText]}>🔥 {analytics.currentStreak} يوم متواصل</Text>
            <Text style={[typography.caption, styles.arabicText]}>{displayStreakBadge}</Text>
          </AppCard>
        </View>

        <AppCard style={styles.heroCard}>
          <ProgressRing
            progress={analytics.overallProgress}
            helper="Overall progress is weighted by subject coefficient."
          />

          <View style={styles.quoteCard}>
            <View style={styles.quoteHeader}>
              <MaterialCommunityIcons name="format-quote-close" size={20} color={premiumColors.indigo} />
              <Text style={styles.quoteLabel}>Daily Motivational Quote</Text>
            </View>
            <Text style={[styles.quoteText, styles.arabicText]}>{quoteOfTheDay}</Text>
          </View>

          <View style={[styles.statRow, stackCards && styles.stackColumn]}>
            <StatTile
              label="Weekly logs"
              value={`${analytics.weeklyLogsCompleted}/${analytics.weeklyLogTarget}`}
              helper={`${analytics.weeklyLogsRemaining} left this week`}
            />
            <StatTile
              label="Today"
              value={analytics.todayLogsCompleted}
              helper="Sessions saved today"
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

        <DailyMissionsPanel />

        <WeeklyChallengesPanel />

        <BossBattlePanel />

        <ShadowArmyPanel />

        <SkillTreePanel />

        <LegendaryArsenalPanel />

        <ExtraGatesPanel />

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
  topCardsRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  topCard: {
    flex: 1,
    gap: spacing.sm,
  },
  streakCard: {
    justifyContent: "space-between",
  },
  topCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  topCardLabel: {
    color: premiumColors.label,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  topCardValue: {
    color: premiumColors.text,
    fontSize: 18,
    fontWeight: "800",
    fontFamily: "sans-serif-medium",
    lineHeight: 26,
  },
  streakValue: {
    color: premiumColors.text,
    fontSize: 22,
    fontWeight: "800",
    fontFamily: "sans-serif-medium",
    lineHeight: 30,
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
  quoteCard: {
    backgroundColor: "rgba(74, 108, 247, 0.14)",
    borderWidth: 1,
    borderColor: premiumColors.border,
    borderRadius: 16,
    padding: spacing.md,
    gap: spacing.sm,
  },
  quoteHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  quoteLabel: {
    color: premiumColors.indigo,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  quoteText: {
    color: premiumColors.text,
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 24,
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
  arabicText: {
    textAlign: "right",
    writingDirection: "rtl",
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
