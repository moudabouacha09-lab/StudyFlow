import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";

import { useSetup } from "@/app/context/setup-context";
import { AppScreen } from "@/components/app-screen";
import { AppTextInput } from "@/components/app-text-input";
import { AppButton, AppCard, AppSectionHeader, SubjectBadge, getSubjectCardAccent } from "@/components/premium-ui";
import { premiumColors, spacing, typography } from "@/constants/premium-ui";

export default function Step1Subjects() {
  const { setup, addSubject, removeSubject, goToStep, setCurrentSubjectIndex } = useSetup();
  const [subjectName, setSubjectName] = useState("");
  const [subjectCoefficient, setSubjectCoefficient] = useState("1");

  const handleAddSubject = () => {
    const name = subjectName.trim();
    if (!name) {
      return;
    }

    addSubject({
      name,
      educationSystem: null,
      gradeLevel: null,
      coefficient: Math.max(1, Number(subjectCoefficient) || 1),
      curriculumSource: "custom",
      templateId: null,
      curriculum: "",
      notes: "",
      examDate: "",
    });

    setSubjectName("");
    setSubjectCoefficient("1");
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  return (
    <AppScreen showNetworkIndicator={false}>
      <View style={styles.page}>
        <View style={styles.heroBlock}>
          <Text style={styles.eyebrow}>SETUP</Text>
          <Text style={typography.appTitle}>Build your subject list</Text>
          <Text style={typography.body}>
            Add each subject one by one. Every subject gets its own coefficient, chapters, lessons, and progress bar.
          </Text>
        </View>

        <AppCard>
          <AppSectionHeader
            title="Add a subject"
            subtitle="Examples: History, Mathematics, Science, Philosophy."
          />

          <View style={styles.formBlock}>
            <Text style={styles.label}>Subject name</Text>
            <AppTextInput placeholder="French" value={subjectName} onChangeText={setSubjectName} />
          </View>

          <View style={styles.formBlock}>
            <Text style={styles.label}>Coefficient</Text>
            <AppTextInput
              placeholder="1"
              value={subjectCoefficient}
              onChangeText={setSubjectCoefficient}
              keyboardType="numeric"
            />
          </View>

          <View style={styles.helperPanel}>
            <Text style={styles.label}>Offline logic mode</Text>
            <Text style={typography.body}>
              No AI is used here. Progress and coach suggestions will follow the lesson structure you type yourself.
            </Text>
          </View>

          <AppButton
            label="Add Subject"
            onPress={handleAddSubject}
            disabled={!subjectName.trim()}
          />
        </AppCard>

        <View style={styles.listBlock}>
          <View style={styles.sectionRow}>
            <Text style={typography.sectionHeader}>Selected subjects</Text>
            <Text style={typography.caption}>{setup.subjects.length} total</Text>
          </View>

          {setup.subjects.length === 0 ? (
            <AppCard>
              <Text style={typography.sectionHeader}>No subjects yet</Text>
              <Text style={typography.body}>
                Add at least one subject before continuing to the chapter and lesson setup.
              </Text>
            </AppCard>
          ) : (
            <View style={styles.subjectList}>
              {setup.subjects.map((item) => {
                const accent = getSubjectCardAccent(item.name);

                return (
                  <AppCard key={item.id} accentColor={accent}>
                    <View style={styles.subjectRow}>
                      <View style={styles.subjectInfo}>
                        <Text style={typography.subjectName}>{item.name}</Text>
                        <Text style={typography.body}>
                          Chapters and lessons will be added on the next screen.
                        </Text>
                      </View>

                      <View style={styles.subjectActions}>
                        <SubjectBadge subjectName={item.name} label={`Coef ${item.coefficient}`} />
                        <Text style={styles.removeLink} onPress={() => removeSubject(item.id)}>
                          Remove
                        </Text>
                      </View>
                    </View>
                  </AppCard>
                );
              })}
            </View>
          )}
        </View>

        <AppButton
          label="Continue to Curriculum"
          disabled={setup.subjects.length === 0}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            setCurrentSubjectIndex(0);
            goToStep(2);
            router.push("/setup/step2-curriculum");
          }}
        />
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: spacing.lg,
  },
  heroBlock: {
    gap: spacing.sm,
  },
  eyebrow: {
    color: premiumColors.indigo,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1,
  },
  formBlock: {
    gap: spacing.sm,
  },
  label: {
    ...typography.statLabel,
  },
  helperPanel: {
    backgroundColor: premiumColors.surfaceMuted,
    borderRadius: 16,
    padding: spacing.md,
    gap: spacing.sm,
  },
  listBlock: {
    gap: spacing.md,
  },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  subjectList: {
    gap: spacing.sm,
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
  subjectActions: {
    alignItems: "flex-end",
    gap: spacing.sm,
  },
  removeLink: {
    color: "#E45555",
    fontSize: 13,
    fontWeight: "700",
  },
});
