import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useRouter, type Href } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  ConfirmSheet,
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
import { CORE_STAT_KEYS, type CoreStatKey } from "@/lib/save-schema";
import {
  cloneSeedSemester,
  createEmptySpecialtySemester,
  EVALUATION_KEYS,
  MAX_GRADE,
  parsePositiveCurriculumNumber,
  slugifyModuleId,
  UNIT_TYPES,
  updateModuleCoefficient,
  updateModuleCredits,
  validateEvaluationWeights,
  type CurriculumModule,
  type EvaluationKey,
  type UnitType,
} from "@/lib/university-s1-curriculum";

function parseGradeOrUndefined(raw: string): number | undefined {
  const trimmed = raw.trim().replace(",", ".");
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0 || n > MAX_GRADE) return undefined;
  return Math.round(n * 100) / 100;
}

type S1CurriculumSectionProps = {
  onNotice: (message: string) => void;
  initialModuleId?: string;
};

export function S1CurriculumSection({
  onNotice,
  initialModuleId,
}: S1CurriculumSectionProps) {
  const router = useRouter();
  const { semester, updateSemester } = useSystemHunter();
  const { triggerFeedback } = useSystemSettings();

  const [expandedId, setExpandedId] = useState<string | null>(initialModuleId ?? null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [newModuleName, setNewModuleName] = useState("");
  const [newChapterText, setNewChapterText] = useState<Record<string, string>>({});
  const [confirmMode, setConfirmMode] = useState<"verify" | "clear" | "reset" | null>(null);
  const [pendingDeleteModule, setPendingDeleteModule] = useState<CurriculumModule | null>(null);

  useEffect(() => {
    if (
      initialModuleId &&
      semester.modules.some((m) => m.id === initialModuleId)
    ) {
      setExpandedId(initialModuleId);
    }
  }, [initialModuleId, semester.modules]);

  const setDraft = (key: string, value: string) => {
    setDrafts((prev) => ({ ...prev, [key]: value }));
  };

  const clearDraft = (key: string) => {
    setDrafts((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const addModule = () => {
    const name = newModuleName.trim();
    if (!name) return;
    void updateSemester((prev) => {
      const id = slugifyModuleId(
        name,
        prev.modules.map((m) => m.id),
      );
      const nextMod: CurriculumModule = {
        id,
        name,
        unitType: null,
        coefficient: null,
        credits: null,
        evaluation: [],
        chapters: [],
        primary: "INT",
        stem: true,
      };
      return { ...prev, modules: [...prev.modules, nextMod] };
    });
    setNewModuleName("");
    triggerFeedback("confirm");
    onNotice(`Added module "${name}".`);
  };

  const patchModule = (
    moduleId: string,
    updater: (mod: CurriculumModule) => CurriculumModule,
  ) => {
    void updateSemester((prev) => ({
      ...prev,
      modules: prev.modules.map((m) => (m.id === moduleId ? updater(m) : m)),
    }));
  };

  const toggleEvaluationWeight = (mod: CurriculumModule, key: EvaluationKey, rawWeight: string) => {
    const trimmed = rawWeight.trim();
    if (!trimmed) {
      patchModule(mod.id, (cur) => ({
        ...cur,
        evaluation: cur.evaluation.filter((c) => c.key !== key),
      }));
      return;
    }
    const parsed = parsePositiveCurriculumNumber(rawWeight);
    if (parsed === null) {
      return;
    }
    patchModule(mod.id, (cur) => {
      const rest = cur.evaluation.filter((c) => c.key !== key);
      return { ...cur, evaluation: [...rest, { key, weight: parsed }] };
    });
  };

  const addChapter = (moduleId: string) => {
    const title = (newChapterText[moduleId] ?? "").trim();
    if (!title) return;
    patchModule(moduleId, (cur) => ({
      ...cur,
      chapters: [
        ...cur.chapters,
        { id: `ch_${Date.now()}_${cur.chapters.length + 1}`, title, done: false },
      ],
    }));
    setNewChapterText((prev) => ({ ...prev, [moduleId]: "" }));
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
          <View style={styles.warnCopy}>
            <SystemText variant="body" weight="semibold" color={SYSTEM_COLORS.gold}>
              Unverified NHSAST S1 seed
            </SystemText>
            <SystemText variant="caption" color={SYSTEM_COLORS.text1}>
              Coefficients, credits, and evaluation weights are intentionally null — never guessed. Fill them from your official course sheet before marking verified.
            </SystemText>
          </View>
        </View>
      ) : (
        <View style={styles.verifiedBanner}>
          <MaterialCommunityIcons
            name="check-decagram-outline"
            size={18}
            color={SYSTEM_COLORS.emerald}
          />
          <SystemText variant="caption" color={SYSTEM_COLORS.emerald} style={styles.flexText}>
            Curriculum marked verified against your official course sheet.
          </SystemText>
        </View>
      )}

      <SystemWindow tone="azure" title="Semester Settings">
        <View style={styles.body}>
          <View style={styles.field}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              Semester label / ID
            </SystemText>
            <TextInput
              defaultValue={semester.id}
              key={`sid-${semester.id}`}
              placeholder="e.g. nhsa-s1, nhsa-s2, specialty-y3"
              placeholderTextColor={SYSTEM_COLORS.text3}
              autoCapitalize="none"
              autoCorrect={false}
              onEndEditing={(e) => {
                const trimmed = e.nativeEvent.text.trim();
                if (trimmed && trimmed !== semester.id) {
                  void updateSemester((prev) => ({ ...prev, id: trimmed }));
                  onNotice(`Semester ID updated to "${trimmed}".`);
                }
              }}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              style={styles.input}
            />
          </View>
          <View style={styles.settingsRow}>
            <View style={styles.field}>
              <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                Pass mark (/20)
              </SystemText>
              <TextInput
                value={drafts["passMark"] ?? String(semester.passMark)}
                onChangeText={(txt) => {
                  setDraft("passMark", txt);
                  const val = parseGradeOrUndefined(txt);
                  if (val !== undefined) {
                    void updateSemester((prev) => ({ ...prev, passMark: val }));
                  }
                }}
                onBlur={() => clearDraft("passMark")}
                onSubmitEditing={() => clearDraft("passMark")}
                keyboardType="decimal-pad"
                returnKeyType="done"
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={styles.smallInput}
              />
            </View>
            <View style={styles.field}>
              <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                Eliminatory (optional)
              </SystemText>
              <TextInput
                value={
                  drafts["eliminatoryMark"] ??
                  (semester.eliminatoryMark !== null ? String(semester.eliminatoryMark) : "")
                }
                placeholder="null"
                placeholderTextColor={SYSTEM_COLORS.text3}
                onChangeText={(txt) => {
                  setDraft("eliminatoryMark", txt);
                  if (txt.trim() === "") {
                    void updateSemester((prev) => ({ ...prev, eliminatoryMark: null }));
                    return;
                  }
                  const val = parseGradeOrUndefined(txt);
                  if (val !== undefined) {
                    void updateSemester((prev) => ({ ...prev, eliminatoryMark: val }));
                  }
                }}
                onBlur={() => clearDraft("eliminatoryMark")}
                onSubmitEditing={() => clearDraft("eliminatoryMark")}
                keyboardType="decimal-pad"
                returnKeyType="done"
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={styles.smallInput}
              />
            </View>
          </View>

          <View style={styles.actionsWrap}>
            {!semester.verified ? (
              <SystemButton
                label="Mark verified"
                variant="primary"
                onPress={() => setConfirmMode("verify")}
              />
            ) : (
              <SystemButton
                label="Unverify"
                variant="secondary"
                onPress={() =>
                  void updateSemester((prev) => ({ ...prev, verified: false }))
                }
              />
            )}
            <SystemButton
              label="Open GPA Sim"
              variant="secondary"
              onPress={() => router.push("/(tabs)/arsenal?section=gpa" as Href)}
            />
            <SystemButton
              label="Clear (Specialty)"
              variant="secondary"
              onPress={() => setConfirmMode("clear")}
            />
            <SystemButton
              label="Reset S1 Seed"
              variant="secondary"
              onPress={() => setConfirmMode("reset")}
            />
          </View>
        </View>
      </SystemWindow>

      <View style={styles.addModuleRow}>
        <TextInput
          value={newModuleName}
          onChangeText={setNewModuleName}
          placeholder="Add module (e.g. Signals & Systems)"
          placeholderTextColor={SYSTEM_COLORS.text3}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          style={[styles.input, styles.flexText]}
        />
        <SystemButton
          label="Add"
          variant="secondary"
          onPress={addModule}
          disabled={!newModuleName.trim()}
        />
      </View>

      {semester.modules.length === 0 ? (
        <StateView
          mode="empty"
          title="Curriculum is empty"
          message="Add modules above for your specialty year, or load the unverified NHSAST S1 seed."
          actionLabel="Load NHSAST S1 seed"
          onAction={() => setConfirmMode("reset")}
        />
      ) : (
        <View style={styles.modulesList}>
          {semester.modules.map((mod) => {
            const expanded = expandedId === mod.id;
            const weightCheck = validateEvaluationWeights(mod.evaluation);
            return (
              <View key={mod.id} style={styles.modCard}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    triggerFeedback("tap");
                    setExpandedId(expanded ? null : mod.id);
                  }}
                  style={styles.modHeader}
                >
                  <View style={styles.flexText}>
                    <SystemText variant="body" role="display" weight="bold">
                      {mod.name}
                    </SystemText>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
                      {`${mod.unitType ?? "—"} · Coef: ${mod.coefficient ?? "null"} · Cr: ${mod.credits ?? "null"} · ${mod.primary}${mod.secondary ? `/${mod.secondary}` : ""} · ${mod.stem ? "STEM" : "Non-STEM"}`}
                    </SystemText>
                  </View>
                  <MaterialCommunityIcons
                    name={expanded ? "chevron-up" : "chevron-down"}
                    size={22}
                    color={SYSTEM_COLORS.text2}
                  />
                </Pressable>

                {expanded ? (
                  <View style={styles.modBody}>
                    <View style={styles.field}>
                      <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                        Module name
                      </SystemText>
                      <TextInput
                        defaultValue={mod.name}
                        key={`mname-${semester.id}-${mod.id}-${mod.name}`}
                        placeholder="Module name"
                        placeholderTextColor={SYSTEM_COLORS.text3}
                        onEndEditing={(e) => {
                          const trimmed = e.nativeEvent.text.trim();
                          if (trimmed && trimmed !== mod.name) {
                            patchModule(mod.id, (cur) => ({ ...cur, name: trimmed }));
                            onNotice(`Renamed module to "${trimmed}".`);
                          }
                        }}
                        maxFontSizeMultiplier={MAX_FONT_SCALE}
                        style={styles.input}
                      />
                    </View>
                    <View style={styles.settingsRow}>
                      <View style={styles.field}>
                        <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                          Coef
                        </SystemText>
                        <TextInput
                          value={
                            drafts[`coef:${mod.id}`] ??
                            (mod.coefficient !== null ? String(mod.coefficient) : "")
                          }
                          placeholder="null"
                          placeholderTextColor={SYSTEM_COLORS.text3}
                          keyboardType="decimal-pad"
                          returnKeyType="done"
                          accessibilityLabel={`${mod.name} coefficient`}
                          onChangeText={(txt) => {
                            setDraft(`coef:${mod.id}`, txt);
                            if (txt.trim() === "") {
                              void updateSemester((prev) =>
                                updateModuleCoefficient(prev, mod.id, null),
                              );
                              return;
                            }
                            const parsed = parsePositiveCurriculumNumber(txt);
                            if (parsed !== null) {
                              void updateSemester((prev) =>
                                updateModuleCoefficient(prev, mod.id, parsed),
                              );
                            }
                          }}
                          onBlur={() => clearDraft(`coef:${mod.id}`)}
                          onSubmitEditing={() => clearDraft(`coef:${mod.id}`)}
                          maxFontSizeMultiplier={MAX_FONT_SCALE}
                          style={styles.smallInput}
                        />
                      </View>
                      <View style={styles.field}>
                        <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                          Credits
                        </SystemText>
                        <TextInput
                          value={
                            drafts[`cred:${mod.id}`] ??
                            (mod.credits !== null ? String(mod.credits) : "")
                          }
                          placeholder="null"
                          placeholderTextColor={SYSTEM_COLORS.text3}
                          keyboardType="decimal-pad"
                          returnKeyType="done"
                          accessibilityLabel={`${mod.name} credits`}
                          onChangeText={(txt) => {
                            setDraft(`cred:${mod.id}`, txt);
                            if (txt.trim() === "") {
                              void updateSemester((prev) =>
                                updateModuleCredits(prev, mod.id, null),
                              );
                              return;
                            }
                            const parsed = parsePositiveCurriculumNumber(txt);
                            if (parsed !== null) {
                              void updateSemester((prev) =>
                                updateModuleCredits(prev, mod.id, parsed),
                              );
                            }
                          }}
                          onBlur={() => clearDraft(`cred:${mod.id}`)}
                          onSubmitEditing={() => clearDraft(`cred:${mod.id}`)}
                          maxFontSizeMultiplier={MAX_FONT_SCALE}
                          style={styles.smallInput}
                        />
                      </View>
                    </View>

                    <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                      Unit type
                    </SystemText>
                    <View style={styles.chipsWrap}>
                      {UNIT_TYPES.map((ut: UnitType) => {
                        const active = mod.unitType === ut;
                        return (
                          <Pressable
                            key={ut}
                            onPress={() =>
                              patchModule(mod.id, (cur) => ({
                                ...cur,
                                unitType: active ? null : ut,
                              }))
                            }
                            style={[styles.chip, active ? styles.chipActive : null]}
                          >
                            <SystemText
                              variant="caption"
                              color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                            >
                              {ut}
                            </SystemText>
                          </Pressable>
                        );
                      })}
                      <Pressable
                        onPress={() =>
                          patchModule(mod.id, (cur) => ({ ...cur, stem: !cur.stem }))
                        }
                        style={[styles.chip, mod.stem ? styles.chipActive : null]}
                      >
                        <SystemText
                          variant="caption"
                          color={mod.stem ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                        >
                          {mod.stem ? "STEM ✓" : "Non-STEM"}
                        </SystemText>
                      </Pressable>
                    </View>

                    <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                      Primary stat
                    </SystemText>
                    <View style={styles.chipsWrap}>
                      {CORE_STAT_KEYS.map((stat: CoreStatKey) => {
                        const active = mod.primary === stat;
                        return (
                          <Pressable
                            key={stat}
                            onPress={() =>
                              patchModule(mod.id, (cur) => ({
                                ...cur,
                                primary: stat,
                                secondary: cur.secondary === stat ? undefined : cur.secondary,
                              }))
                            }
                            style={[styles.chip, active ? styles.chipActive : null]}
                          >
                            <SystemText
                              variant="caption"
                              color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                            >
                              {stat}
                            </SystemText>
                          </Pressable>
                        );
                      })}
                    </View>

                    <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                      Secondary stat (optional)
                    </SystemText>
                    <View style={styles.chipsWrap}>
                      <Pressable
                        onPress={() =>
                          patchModule(mod.id, (cur) => ({
                            ...cur,
                            secondary: undefined,
                          }))
                        }
                        style={[styles.chip, mod.secondary === undefined ? styles.chipActive : null]}
                      >
                        <SystemText
                          variant="caption"
                          color={
                            mod.secondary === undefined ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2
                          }
                        >
                          None
                        </SystemText>
                      </Pressable>
                      {CORE_STAT_KEYS.filter((s) => s !== mod.primary).map((stat: CoreStatKey) => {
                        const active = mod.secondary === stat;
                        return (
                          <Pressable
                            key={stat}
                            onPress={() =>
                              patchModule(mod.id, (cur) => ({
                                ...cur,
                                secondary: stat,
                              }))
                            }
                            style={[styles.chip, active ? styles.chipActive : null]}
                          >
                            <SystemText
                              variant="caption"
                              color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                            >
                              {stat}
                            </SystemText>
                          </Pressable>
                        );
                      })}
                    </View>

                    <View style={styles.evalHeader}>
                      <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                        Evaluation weights (sum must equal 1.00)
                      </SystemText>
                      <SystemText
                        variant="caption"
                        color={
                          weightCheck.sumsToOne
                            ? SYSTEM_COLORS.emerald
                            : SYSTEM_COLORS.gold
                        }
                        tabular
                      >
                        {`Sum: ${weightCheck.totalWeight.toFixed(2)}`}
                      </SystemText>
                    </View>
                    <View style={styles.evalGrid}>
                      {EVALUATION_KEYS.map((key) => {
                        const comp = mod.evaluation.find((c) => c.key === key);
                        const grade = mod.grades?.[key];
                        return (
                          <View key={key} style={styles.evalPair}>
                            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                              {key.toUpperCase()}
                            </SystemText>
                            <TextInput
                              value={
                                drafts[`wt:${mod.id}:${key}`] ??
                                (comp ? String(comp.weight) : "")
                              }
                              placeholder="wt"
                              placeholderTextColor={SYSTEM_COLORS.text3}
                              keyboardType="decimal-pad"
                              returnKeyType="done"
                              onChangeText={(txt) => {
                                setDraft(`wt:${mod.id}:${key}`, txt);
                                toggleEvaluationWeight(mod, key, txt);
                              }}
                              onBlur={() => clearDraft(`wt:${mod.id}:${key}`)}
                              onSubmitEditing={() => clearDraft(`wt:${mod.id}:${key}`)}
                              maxFontSizeMultiplier={MAX_FONT_SCALE}
                              style={styles.miniInput}
                            />
                            <TextInput
                              value={
                                drafts[`gr:${mod.id}:${key}`] ??
                                (typeof grade === "number" ? String(grade) : "")
                              }
                              placeholder="/20"
                              placeholderTextColor={SYSTEM_COLORS.text3}
                              keyboardType="decimal-pad"
                              returnKeyType="done"
                              onChangeText={(txt) => {
                                setDraft(`gr:${mod.id}:${key}`, txt);
                                if (txt.trim() !== "" && parseGradeOrUndefined(txt) === undefined) {
                                  return;
                                }
                                const parsed = parseGradeOrUndefined(txt);
                                patchModule(mod.id, (cur) => {
                                  const nextGrades = { ...(cur.grades ?? {}) };
                                  if (parsed === undefined) {
                                    delete nextGrades[key];
                                  } else {
                                    nextGrades[key] = parsed;
                                  }
                                  return {
                                    ...cur,
                                    grades:
                                      Object.keys(nextGrades).length > 0
                                        ? nextGrades
                                        : undefined,
                                  };
                                });
                              }}
                              onBlur={() => clearDraft(`gr:${mod.id}:${key}`)}
                              onSubmitEditing={() => clearDraft(`gr:${mod.id}:${key}`)}
                              maxFontSizeMultiplier={MAX_FONT_SCALE}
                              style={styles.miniInput}
                            />
                          </View>
                        );
                      })}
                    </View>

                    {/* Chapters */}
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                      {`Chapters (${mod.chapters.filter((c) => c.done).length}/${mod.chapters.length} done)`}
                    </SystemText>
                    {mod.chapters.map((ch) => (
                      <View key={ch.id} style={styles.chapterRow}>
                        <Pressable
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: ch.done }}
                          onPress={() =>
                            patchModule(mod.id, (cur) => ({
                              ...cur,
                              chapters: cur.chapters.map((item) =>
                                item.id === ch.id ? { ...item, done: !item.done } : item,
                              ),
                            }))
                          }
                          style={styles.chapterCheck}
                        >
                          <MaterialCommunityIcons
                            name={
                              ch.done
                                ? "checkbox-marked"
                                : "checkbox-blank-outline"
                            }
                            size={20}
                            color={ch.done ? SYSTEM_COLORS.emerald : SYSTEM_COLORS.text2}
                          />
                          <SystemText
                            variant="body"
                            color={ch.done ? SYSTEM_COLORS.text2 : SYSTEM_COLORS.text1}
                            style={styles.flexText}
                          >
                            {ch.title}
                          </SystemText>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Delete chapter ${ch.title}`}
                          onPress={() =>
                            patchModule(mod.id, (cur) => ({
                              ...cur,
                              chapters: cur.chapters.filter((item) => item.id !== ch.id),
                            }))
                          }
                          style={styles.iconBtn}
                        >
                          <MaterialCommunityIcons name="close" size={18} color={SYSTEM_COLORS.text2} />
                        </Pressable>
                      </View>
                    ))}
                    <View style={styles.addModuleRow}>
                      <TextInput
                        value={newChapterText[mod.id] ?? ""}
                        onChangeText={(txt) =>
                          setNewChapterText((prev) => ({ ...prev, [mod.id]: txt }))
                        }
                        placeholder="Add chapter title"
                        placeholderTextColor={SYSTEM_COLORS.text3}
                        maxFontSizeMultiplier={MAX_FONT_SCALE}
                        style={[styles.input, styles.flexText]}
                      />
                      <SystemButton
                        label="Add"
                        variant="secondary"
                        onPress={() => addChapter(mod.id)}
                      />
                    </View>

                    <SystemButton
                      label={`Remove ${mod.name}`}
                      variant="danger"
                      onPress={() => setPendingDeleteModule(mod)}
                    />
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      <ConfirmSheet
        visible={confirmMode !== null}
        title={
          confirmMode === "verify"
            ? "Mark curriculum verified?"
            : confirmMode === "clear"
              ? "Clear for specialty year?"
              : "Reset to NHSAST S1 seed?"
        }
        message={
          confirmMode === "verify"
            ? "Only mark verified after confirming every coefficient, credit, and evaluation weight against your official school document."
            : confirmMode === "clear"
              ? "Removes all current modules from the curriculum plug-in so you can enter a specialty year cleanly."
              : "Replaces current curriculum modules with the unverified NHSAST S1 seed (all coefficients and weights reset to null)."
        }
        destructive={confirmMode === "clear" || confirmMode === "reset"}
        confirmLabel={
          confirmMode === "verify"
            ? "Mark verified"
            : confirmMode === "clear"
              ? "Clear modules"
              : "Reset seed"
        }
        onConfirm={() => {
          const mode = confirmMode;
          setConfirmMode(null);
          if (mode === "verify") {
            void updateSemester((prev) => ({ ...prev, verified: true }));
            onNotice("Curriculum marked verified.");
          } else if (mode === "clear") {
            void updateSemester(() => createEmptySpecialtySemester());
            onNotice("Curriculum cleared for specialty year.");
          } else if (mode === "reset") {
            void updateSemester(() => cloneSeedSemester());
            onNotice("Loaded unverified NHSAST S1 seed.");
          }
          triggerFeedback("confirm");
        }}
        onCancel={() => setConfirmMode(null)}
      />

      <ConfirmSheet
        visible={pendingDeleteModule !== null}
        title={
          pendingDeleteModule
            ? `Remove ${pendingDeleteModule.name}?`
            : "Remove module?"
        }
        message="Removes this module along with its configured weights, grades, and chapters from the curriculum. Existing study logs remain safe."
        destructive
        confirmLabel="Remove module"
        onConfirm={() => {
          const target = pendingDeleteModule;
          setPendingDeleteModule(null);
          if (!target) return;
          void updateSemester((prev) => ({
            ...prev,
            modules: prev.modules.filter((m) => m.id !== target.id),
          }));
          if (expandedId === target.id) {
            setExpandedId(null);
          }
          triggerFeedback("confirm");
          onNotice(`Removed module "${target.name}".`);
        }}
        onCancel={() => setPendingDeleteModule(null)}
      />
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
  warnCopy: {
    flex: 1,
    gap: 2,
  },
  verifiedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.emerald,
    backgroundColor: SYSTEM_COLORS.emeraldDim,
    padding: SYSTEM_SPACING.sm + 4,
  },
  body: {
    gap: SYSTEM_SPACING.sm,
  },
  settingsRow: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.md,
    flexWrap: "wrap",
  },
  field: {
    gap: 4,
  },
  smallInput: {
    width: 96,
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    color: SYSTEM_COLORS.text1,
    paddingHorizontal: SYSTEM_SPACING.sm,
    fontFamily: SYSTEM_FONTS.displaySemiBold,
    fontSize: 15,
  },
  miniInput: {
    width: 68,
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    color: SYSTEM_COLORS.text1,
    paddingHorizontal: SYSTEM_SPACING.xs + 2,
    fontFamily: SYSTEM_FONTS.displaySemiBold,
    fontSize: 14,
  },
  actionsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SYSTEM_SPACING.sm,
  },
  addModuleRow: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
    alignItems: "center",
  },
  input: {
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    color: SYSTEM_COLORS.text1,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    fontFamily: SYSTEM_FONTS.bodyRegular,
    fontSize: 15,
  },
  flexText: {
    flex: 1,
  },
  modulesList: {
    gap: SYSTEM_SPACING.sm,
  },
  modCard: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
  },
  modHeader: {
    minHeight: MIN_TOUCH_TARGET + 8,
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    paddingHorizontal: SYSTEM_SPACING.md,
    paddingVertical: SYSTEM_SPACING.sm,
  },
  modBody: {
    borderTopWidth: 1,
    borderTopColor: SYSTEM_COLORS.divider,
    padding: SYSTEM_SPACING.md,
    gap: SYSTEM_SPACING.sm,
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SYSTEM_SPACING.xs + 2,
  },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    alignItems: "center",
    justifyContent: "center",
  },
  chipActive: {
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  evalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  evalGrid: {
    gap: SYSTEM_SPACING.xs + 2,
  },
  evalPair: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  chapterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.xs,
  },
  chapterCheck: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
  iconBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
});
