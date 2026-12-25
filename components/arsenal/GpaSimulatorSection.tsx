import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useRouter, type Href } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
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
  parsePositiveCurriculumNumber,
  updateModuleCoefficient,
  updateModuleCredits,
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
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, string>>({});
  const [coefDrafts, setCoefDrafts] = useState<Record<string, string>>({});
  const [creditDrafts, setCreditDrafts] = useState<Record<string, string>>({});
  const [targetText, setTargetText] = useState(String(semester.passMark));
  const [passMarkText, setPassMarkText] = useState(String(semester.passMark));

  useEffect(() => {
    setPassMarkText(String(semester.passMark));
  }, [semester.passMark]);

  const activeWhatIf = mode === "what_if" ? whatIfGrades : undefined;
  const semResult = useMemo(
    () => computeSemesterAverage(semester, activeWhatIf),
    [activeWhatIf, semester],
  );

  const parsedTarget = parseOptionalGrade(targetText) ?? semester.passMark;

  const setGrade = (moduleId: string, key: EvaluationKey, raw: string) => {
    const draftKey = `${mode}:${moduleId}:${key}`;
    setGradeDrafts((prev) => ({ ...prev, [draftKey]: raw }));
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

    if (raw.trim() !== "" && parsed === null) {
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

  const clearGradeDraft = (moduleId: string, key: EvaluationKey) => {
    const draftKey = `${mode}:${moduleId}:${key}`;
    setGradeDrafts((prev) => {
      if (!(draftKey in prev)) return prev;
      const next = { ...prev };
      delete next[draftKey];
      return next;
    });
  };

  const handleCoefChange = (moduleId: string, raw: string) => {
    setCoefDrafts((prev) => ({ ...prev, [moduleId]: raw }));
    if (raw.trim() === "") {
      void updateSemester((prev) => updateModuleCoefficient(prev, moduleId, null));
      return;
    }
    const parsed = parsePositiveCurriculumNumber(raw);
    if (parsed !== null) {
      void updateSemester((prev) => updateModuleCoefficient(prev, moduleId, parsed));
    }
  };

  const handleCoefBlur = (moduleId: string) => {
    setCoefDrafts((prev) => {
      if (!(moduleId in prev)) return prev;
      const next = { ...prev };
      delete next[moduleId];
      return next;
    });
  };

  const handleCreditsChange = (moduleId: string, raw: string) => {
    setCreditDrafts((prev) => ({ ...prev, [moduleId]: raw }));
    if (raw.trim() === "") {
      void updateSemester((prev) => updateModuleCredits(prev, moduleId, null));
      return;
    }
    const parsed = parsePositiveCurriculumNumber(raw);
    if (parsed !== null) {
      void updateSemester((prev) => updateModuleCredits(prev, moduleId, parsed));
    }
  };

  const handleCreditsBlur = (moduleId: string) => {
    setCreditDrafts((prev) => {
      if (!(moduleId in prev)) return prev;
      const next = { ...prev };
      delete next[moduleId];
      return next;
    });
  };

  const handlePassMarkChange = (raw: string) => {
    setPassMarkText(raw);
    const parsed = parseOptionalGrade(raw);
    if (parsed !== null) {
      void updateSemester((prev) => ({ ...prev, passMark: parsed }));
    }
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
            Unverified S1 seed: edit coefficients &amp; credits directly below, or open SPACE → S1 Curriculum for weights and chapters.
          </SystemText>
        </View>
      ) : null}

      <View style={styles.modeRow}>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === "real" }}
          onPress={() => {
            triggerFeedback("tab_change");
            setGradeDrafts({});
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
            triggerFeedback("tab_change");
            setGradeDrafts({});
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
                onChangeText={handlePassMarkChange}
                onBlur={applyPassMark}
                keyboardType="decimal-pad"
                returnKeyType="done"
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
                returnKeyType="done"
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
                  setGradeDrafts({});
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
            const coefValue =
              mod.id in coefDrafts
                ? coefDrafts[mod.id]
                : mod.coefficient !== null
                  ? String(mod.coefficient)
                  : "";
            const creditValue =
              mod.id in creditDrafts
                ? creditDrafts[mod.id]
                : mod.credits !== null
                  ? String(mod.credits)
                  : "";

            return (
              <View key={mod.id} style={styles.moduleCard}>
                <View style={styles.moduleHeader}>
                  <View style={styles.flexText}>
                    <SystemText variant="body" role="display" weight="bold">
                      {mod.name}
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

                <View style={styles.metaEditRow}>
                  <View style={styles.metaField}>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                      Coef
                    </SystemText>
                    <TextInput
                      value={coefValue}
                      onChangeText={(txt) => handleCoefChange(mod.id, txt)}
                      onBlur={() => handleCoefBlur(mod.id)}
                      onSubmitEditing={() => handleCoefBlur(mod.id)}
                      placeholder="Set"
                      placeholderTextColor={SYSTEM_COLORS.text3}
                      keyboardType="decimal-pad"
                      returnKeyType="done"
                      accessibilityLabel={`${mod.name} coefficient`}
                      maxFontSizeMultiplier={MAX_FONT_SCALE}
                      style={[
                        styles.metaInput,
                        mod.coefficient === null ? styles.metaInputHighlight : null,
                      ]}
                    />
                  </View>
                  <View style={styles.metaField}>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                      Credits
                    </SystemText>
                    <TextInput
                      value={creditValue}
                      onChangeText={(txt) => handleCreditsChange(mod.id, txt)}
                      onBlur={() => handleCreditsBlur(mod.id)}
                      onSubmitEditing={() => handleCreditsBlur(mod.id)}
                      placeholder="—"
                      placeholderTextColor={SYSTEM_COLORS.text3}
                      keyboardType="decimal-pad"
                      returnKeyType="done"
                      accessibilityLabel={`${mod.name} credits`}
                      maxFontSizeMultiplier={MAX_FONT_SCALE}
                      style={styles.metaInput}
                    />
                  </View>
                </View>

                {mod.evaluation.length === 0 ? (
                  <View style={styles.weightsHintRow}>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2} style={styles.flexText}>
                      Evaluation weights not configured yet.
                    </SystemText>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Set weights for ${mod.name}`}
                      onPress={() =>
                        router.push(
                          `/(tabs)/space?section=curriculum&moduleId=${encodeURIComponent(mod.id)}` as Href,
                        )
                      }
                      style={styles.weightsLinkBtn}
                    >
                      <SystemText
                        variant="caption"
                        role="display"
                        weight="bold"
                        color={SYSTEM_COLORS.cyan}
                      >
                        {"Set weights →"}
                      </SystemText>
                    </Pressable>
                  </View>
                ) : (
                  <View style={styles.evalInputsRow}>
                    {mod.evaluation.map((comp) => {
                      const val = currentMap[comp.key];
                      const draftKey = `${mode}:${mod.id}:${comp.key}`;
                      const inputVal =
                        draftKey in gradeDrafts
                          ? gradeDrafts[draftKey]
                          : typeof val === "number"
                            ? String(val)
                            : "";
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
                            value={inputVal}
                            onChangeText={(txt) => setGrade(mod.id, comp.key, txt)}
                            onBlur={() => clearGradeDraft(mod.id, comp.key)}
                            onSubmitEditing={() => clearGradeDraft(mod.id, comp.key)}
                            placeholder="—"
                            placeholderTextColor={SYSTEM_COLORS.text3}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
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
  metaEditRow: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
    alignItems: "flex-end",
  },
  metaField: {
    flex: 1,
    maxWidth: 120,
    gap: 4,
  },
  metaInput: {
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    color: SYSTEM_COLORS.text1,
    paddingHorizontal: SYSTEM_SPACING.sm,
    fontFamily: SYSTEM_FONTS.displaySemiBold,
    fontSize: 15,
  },
  metaInputHighlight: {
    borderColor: SYSTEM_COLORS.cyan,
  },
  weightsHintRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  weightsLinkBtn: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: "center",
    paddingHorizontal: SYSTEM_SPACING.xs,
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
