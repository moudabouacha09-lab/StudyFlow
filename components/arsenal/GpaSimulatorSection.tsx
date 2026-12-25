import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useRouter, type Href } from "expo-router";
import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  StateView,
  SystemButton,
  SystemText,
  SystemWindow,
} from "@/components/system";
import {
  MAX_FONT_SCALE,
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_FONTS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import {
  computeNeededOnExam,
  computeSemesterAverage,
  MAX_GRADE,
  type EvaluationKey,
} from "@/lib/university-s1-curriculum";

type GradeMap = Record<string, Partial<Record<EvaluationKey, number | null>>>;

function parseOptionalGrade(text: string): number | null {
  const trimmed = text.trim().replace(",", ".");
  if (!trimmed) {
    return null;
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > MAX_GRADE) {
    return null;
  }
  return Math.round(num * 100) / 100;
}

export function GpaSimulatorSection() {
  const router = useRouter();
  const { semester, updateSemester } = useSystemHunter();
  const { triggerFeedback } = useSystemSettings();

  const [mode, setMode] = useState<"real" | "what_if">("what_if");
  const [whatIfGrades, setWhatIfGrades] = useState<GradeMap>({});
  const [targetText, setTargetText] = useState(String(semester.passMark));
  const [passMarkText, setPassMarkText] = useState(String(semester.passMark));

  const activeWhatIf = mode === "what_if" ? whatIfGrades : undefined;
  const semResult = useMemo(
    () => computeSemesterAverage(semester, activeWhatIf),
    [activeWhatIf, semester],
  );

  const parsedTarget = parseOptionalGrade(targetText) ?? semester.passMark;

  const setGrade = (moduleId: string, key: EvaluationKey, raw: string) => {
    const parsed = parseOptionalGrade(raw);
    if (mode === "what_if") {
      setWhatIfGrades((prev) => ({
        ...prev,
        [moduleId]: {
          ...prev[moduleId],
          [key]: parsed,
        },
      }));
      return;
    }

    void updateSemester((prev) => ({
      ...prev,
      modules: prev.modules.map((mod) => {
        if (mod.id !== moduleId) return mod;
        const nextGrades = { ...(mod.grades ?? {}) };
        if (parsed === null) {
          delete nextGrades[key];
        } else {
          nextGrades[key] = parsed;
        }
        return {
          ...mod,
          grades: Object.keys(nextGrades).length > 0 ? nextGrades : undefined,
        };
      }),
    }));
  };

  const applyPassMark = () => {
    const parsed = parseOptionalGrade(passMarkText);
    if (parsed === null) {
      setPassMarkText(String(semester.passMark));
      return;
    }
    triggerFeedback("confirm");
    void updateSemester((prev) => ({ ...prev, passMark: parsed }));
  };

  return (
    <View style={styles.container}>
      {!semester.verified ? (
        <View style={styles.warnBanner}>
          <MaterialCommunityIcons
            name="alert-outline"
            size={18}
            color={SYSTEM_COLORS.gold}
          />
          <SystemText variant="caption" color={SYSTEM_COLORS.text1} style={styles.flexText}>
            Unverified S1 seed: official coefficients, credits, and weights are intentionally blank (null). Enter your official course sheet in SPACE → S1 Curriculum.
          </SystemText>
        </View>
      ) : null}

      <View style={styles.modeRow}>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === "real" }}
          onPress={() => {
            triggerFeedback("tap");
            setMode("real");
          }}
          style={[styles.modeBtn, mode === "real" ? styles.modeBtnActive : null]}
        >
          <SystemText
            variant="caption"
            role="display"
            weight="bold"
            color={mode === "real" ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
          >
            REAL GRADES
          </SystemText>
        </Pressable>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === "what_if" }}
          onPress={() => {
            triggerFeedback("tap");
            setMode("what_if");
          }}
          style={[styles.modeBtn, mode === "what_if" ? styles.modeBtnActive : null]}
        >
          <SystemText
            variant="caption"
            role="display"
            weight="bold"
            color={mode === "what_if" ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
          >
            WHAT-IF SIMULATOR
          </SystemText>
        </Pressable>
      </View>

      <SystemWindow
        tone={
          semResult.status === "complete"
            ? semResult.isPassing
              ? "emerald"
              : "crimson"
            : "cyan"
        }
        title={mode === "what_if" ? "What-If Semester Average" : "Real Semester Average"}
      >
        <View style={styles.summaryBody}>
          <View style={styles.avgRow}>
            <SystemText
              variant="hero"
              role="display"
              weight="bold"
              color={
                semResult.status === "complete"
                  ? semResult.isPassing
                    ? SYSTEM_COLORS.emerald
                    : SYSTEM_COLORS.crimson
                  : SYSTEM_COLORS.text1
              }
              tabular
            >
              {semResult.status === "complete" ? `${semResult.average}/20` : "Incomplete"}
            </SystemText>
            <SystemText
              variant="caption"
              color={SYSTEM_COLORS.text2}
              tabular
            >
              {`Pass mark: ${semester.passMark}/20 · Total coef: ${semResult.totalCoefficient}`}
            </SystemText>
          </View>

          {semResult.eliminatedModuleIds.length > 0 ? (
            <SystemText variant="caption" color={SYSTEM_COLORS.crimson}>
              {`Eliminatory mark triggered (< ${semester.eliminatoryMark}/20) on ${semResult.eliminatedModuleIds.length} module(s).`}
            </SystemText>
          ) : null}

          {semResult.status === "incomplete" ? (
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              {semResult.missingReasons.slice(0, 3).join(" · ")}
            </SystemText>
          ) : null}

          <View style={styles.controlsRow}>
            <View style={styles.controlField}>
              <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                Pass mark
              </SystemText>
              <TextInput
                value={passMarkText}
                onChangeText={setPassMarkText}
                onBlur={applyPassMark}
                keyboardType="decimal-pad"
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={styles.smallInput}
              />
            </View>
            <View style={styles.controlField}>
              <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                Exam target
              </SystemText>
              <TextInput
                value={targetText}
                onChangeText={setTargetText}
                keyboardType="decimal-pad"
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={styles.smallInput}
              />
            </View>
            {mode === "what_if" ? (
              <SystemButton
                label="Reset what-if"
                variant="secondary"
                onPress={() => {
                  setWhatIfGrades({});
                  triggerFeedback("tap");
                }}
              />
            ) : null}
          </View>

          <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
            Check your school&apos;s resit and elimination rules.
          </SystemText>
        </View>
      </SystemWindow>

      <SystemButton
        label="Edit S1 Coefficients & Weights"
        icon="book-edit-outline"
        variant="secondary"
        fullWidth
        onPress={() => router.push("/(tabs)/space?section=curriculum" as Href)}
      />

      {semester.modules.length === 0 ? (
        <StateView
          mode="empty"
          title="No modules configured"
          message="Add modules in SPACE → S1 Curriculum to run GPA simulations."
          actionLabel="Open Curriculum"
          onAction={() => router.push("/(tabs)/space?section=curriculum" as Href)}
        />
      ) : (
        <View style={styles.modulesList}>
          {semester.modules.map((mod) => {
            const modResult = semResult.moduleResults[mod.id];
            const needed = computeNeededOnExam(
              mod,
              parsedTarget,
              mode === "what_if" ? whatIfGrades[mod.id] : undefined,
            );
            const currentMap =
              mode === "what_if"
                ? { ...(mod.grades ?? {}), ...(whatIfGrades[mod.id] ?? {}) }
                : (mod.grades ?? {});

            return (
              <View key={mod.id} style={styles.moduleCard}>
                <View style={styles.moduleHeader}>
                  <View style={styles.flexText}>
                    <SystemText variant="body" role="display" weight="bold">
                      {mod.name}
                    </SystemText>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
                      {`Coef: ${mod.coefficient ?? "null"} · Credits: ${mod.credits ?? "null"}`}
                    </SystemText>
                  </View>
                  <SystemText
                    variant="heading"
                    weight="bold"
                    color={
                      modResult?.status === "complete"
                        ? modResult.isPassing
                          ? SYSTEM_COLORS.emerald
                          : SYSTEM_COLORS.crimson
                        : SYSTEM_COLORS.text2
                    }
                    tabular
                  >
                    {modResult?.status === "complete"
                      ? `${modResult.average}/20`
                      : "Incomplete"}
                  </SystemText>
                </View>

                {mod.evaluation.length === 0 ? (
                  <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                    Evaluation weights not configured yet.
                  </SystemText>
                ) : (
                  <View style={styles.evalInputsRow}>
                    {mod.evaluation.map((comp) => {
                      const val = currentMap[comp.key];
                      const isWhatIfOverride =
                        mode === "what_if" &&
                        whatIfGrades[mod.id] &&
                        comp.key in whatIfGrades[mod.id]!;
                      return (
                        <View key={comp.key} style={styles.evalCell}>
                          <SystemText
                            variant="caption"
                            color={isWhatIfOverride ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                            tabular
                          >
                            {`${comp.key.toUpperCase()} (${Math.round(comp.weight * 100)}%)`}
                          </SystemText>
                          <TextInput
                            defaultValue={
                              typeof val === "number" ? String(val) : ""
                            }
                            key={`${mode}-${mod.id}-${comp.key}-${
                              mode === "what_if" && Object.keys(whatIfGrades).length === 0
                                ? "clean"
                                : "dirty"
                            }`}
                            onChangeText={(txt) => setGrade(mod.id, comp.key, txt)}
                            placeholder="—"
                            placeholderTextColor={SYSTEM_COLORS.text3}
                            keyboardType="decimal-pad"
                            maxFontSizeMultiplier={MAX_FONT_SCALE}
                            style={styles.gradeInput}
                          />
                        </View>
                      );
                    })}
                  </View>
                )}

                <View style={styles.neededRow}>
                  <SystemText
                    variant="caption"
                    color={
                      needed.status === "complete"
                        ? needed.outcome === "impossible"
                          ? SYSTEM_COLORS.crimson
                          : needed.outcome === "already_secured"
                            ? SYSTEM_COLORS.emerald
                            : SYSTEM_COLORS.cyan
                        : SYSTEM_COLORS.text2
                    }
                    tabular
                  >
                    {needed.status === "complete"
                      ? needed.outcome === "already_secured"
                        ? `Target ${parsedTarget}/20 already secured (needed ${needed.needed}/20)`
                        : needed.outcome === "impossible"
                          ? `Needs ${needed.needed}/20 on exam (> 20 — target unreachable)`
                          : `Needs ${needed.needed}/20 on exam for ${parsedTarget}/20`
                      : `Exam calc incomplete: ${needed.reason}`}
                  </SystemText>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SYSTEM_SPACING.md,
  },
  warnBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SYSTEM_SPACING.sm,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.gold,
    backgroundColor: SYSTEM_COLORS.goldDim,
    padding: SYSTEM_SPACING.sm + 4,
  },
  flexText: {
    flex: 1,
  },
  modeRow: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
  },
  modeBtn: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  modeBtnActive: {
    borderBottomWidth: 2,
    borderBottomColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  summaryBody: {
    gap: SYSTEM_SPACING.sm,
  },
  avgRow: {
    gap: 2,
  },
  controlsRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: SYSTEM_SPACING.sm,
    flexWrap: "wrap",
  },
  controlField: {
    gap: 4,
  },
  smallInput: {
    width: 84,
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    color: SYSTEM_COLORS.text1,
    paddingHorizontal: SYSTEM_SPACING.sm,
    fontFamily: SYSTEM_FONTS.displaySemiBold,
    fontSize: 15,
  },
  modulesList: {
    gap: SYSTEM_SPACING.sm,
  },
  moduleCard: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    padding: SYSTEM_SPACING.md,
    gap: SYSTEM_SPACING.sm,
  },
  moduleHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  evalInputsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SYSTEM_SPACING.sm,
  },
  evalCell: {
    minWidth: 92,
    flex: 1,
    gap: 4,
  },
  gradeInput: {
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    color: SYSTEM_COLORS.text1,
    paddingHorizontal: SYSTEM_SPACING.sm,
    fontFamily: SYSTEM_FONTS.displaySemiBold,
    fontSize: 15,
  },
  neededRow: {
    borderTopWidth: 1,
    borderTopColor: SYSTEM_COLORS.divider,
    paddingTop: SYSTEM_SPACING.sm,
  },
});
