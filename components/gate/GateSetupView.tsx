import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from "react-native";

import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemQuests } from "@/app/context/system-quests-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  Sprite,
  SystemButton,
  SystemText,
  SystemWindow,
} from "@/components/system";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_FONTS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import { PENALTY_BALANCE } from "@/lib/balance";
import {
  calculateGateGold,
  calculateSessionXp,
  getEnemyForDuration,
  isRedGateDuration,
  resolveSubjectStatMapping,
} from "@/lib/rules-engine";
import type { StudySessionType } from "@/lib/save-schema";

export type GateSetupPreset = {
  moduleId?: string;
  subject?: string;
  sessionType?: StudySessionType;
  durationMinutes?: number;
  isPenaltyGate?: boolean;
};

type GateSetupViewProps = {
  preset?: GateSetupPreset | null;
  onStart: (gateInput: {
    durationMinutes: number;
    moduleId?: string;
    subject: string;
    sessionType: StudySessionType;
    strictMode: boolean;
    keepScreenOn: boolean;
    isPenaltyGate: boolean;
    isStemOverride: boolean | null;
  }) => Promise<{ ok: boolean; error?: string }>;
  onCancel: () => void;
};

const SESSION_TYPES: Array<{ value: StudySessionType; label: string }> = [
  { value: "cours", label: "Cours" },
  { value: "td", label: "TD" },
  { value: "tp", label: "TP" },
  { value: "revision", label: "Revision" },
];

const DURATION_PRESETS = [15, 25, 30, 45, 60, 90, 120, 180] as const;

export function GateSetupView({
  preset,
  onStart,
  onCancel,
}: GateSetupViewProps) {
  const { save, semester } = useSystemHunter();
  const { getUnmappedSubjectStem, setUnmappedSubjectStem } = useSystemQuests();
  const { settings, triggerFeedback } = useSystemSettings();

  const isPenaltyGate = Boolean(preset?.isPenaltyGate);
  const initialModule =
    semester.modules.find((m) => m.id === preset?.moduleId) ??
    semester.modules[0] ??
    null;

  const [useCustomSubject, setUseCustomSubject] = useState(
    Boolean(preset?.subject && !preset?.moduleId) || semester.modules.length === 0,
  );
  const [selectedModuleId, setSelectedModuleId] = useState<string>(
    initialModule?.id ?? "",
  );
  const [customSubject, setCustomSubject] = useState(
    preset?.subject && !preset?.moduleId ? preset.subject : "",
  );
  const [sessionType, setSessionType] = useState<StudySessionType>(
    preset?.sessionType ?? "td",
  );
  const minDuration = isPenaltyGate ? PENALTY_BALANCE.questDurationMinutes : 5;
  const [durationMinutes, setDurationMinutes] = useState<number>(() => {
    const base = preset?.durationMinutes ?? (isPenaltyGate ? 30 : 45);
    return Math.max(minDuration, Math.min(180, base));
  });
  const [strictMode, setStrictMode] = useState(settings.strictModeDefault);
  const [keepScreenOn, setKeepScreenOn] = useState(settings.strictModeDefault);
  const [stemChoice, setStemChoice] = useState<boolean | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedModule = useMemo(
    () => semester.modules.find((m) => m.id === selectedModuleId) ?? null,
    [selectedModuleId, semester.modules],
  );

  const effectiveSubject = useCustomSubject
    ? customSubject.trim() || "General Study"
    : selectedModule?.name ?? "General Study";

  const mapping = useMemo(
    () =>
      resolveSubjectStatMapping(
        effectiveSubject,
        !useCustomSubject && selectedModule
          ? {
              primary: selectedModule.primary,
              secondary: selectedModule.secondary,
              stem: selectedModule.stem,
            }
          : undefined,
      ),
    [effectiveSubject, selectedModule, useCustomSubject],
  );

  const savedStemOverride = useCustomSubject
    ? getUnmappedSubjectStem(effectiveSubject)
    : null;
  const needsStemQuestion =
    useCustomSubject && mapping.needsStemPrompt && savedStemOverride === null;

  const isRedGate = isRedGateDuration(durationMinutes);
  const enemy = getEnemyForDuration(durationMinutes);

  const preview = useMemo(() => {
    if (!save) return { xp: 0, gold: 0 };
    const effectiveStem =
      savedStemOverride ?? stemChoice ?? (mapping.stem === true ? true : undefined);
    const xp = calculateSessionXp(
      save,
      {
        minutes: durationMinutes,
        sessionType,
        mode: isRedGate ? "red_gate_clear" : "gate_clear",
        subject: effectiveSubject,
        isStem: effectiveStem,
      },
      Date.now(),
    ).totalXP;
    const gold = calculateGateGold(save, durationMinutes, isRedGate).totalGold;
    return { xp, gold };
  }, [
    durationMinutes,
    effectiveSubject,
    isRedGate,
    mapping.stem,
    save,
    savedStemOverride,
    sessionType,
    stemChoice,
  ]);

  const handleToggleStrict = (next: boolean) => {
    setStrictMode(next);
    // Mouda's A2: enabling Strict Mode auto-enables Keep Screen On.
    if (next) {
      setKeepScreenOn(true);
    }
  };

  const adjustDuration = (delta: number) => {
    triggerFeedback("tap");
    setDurationMinutes((prev) =>
      Math.max(minDuration, Math.min(180, prev + delta)),
    );
  };

  const handleEnterGate = async () => {
    setErrorMsg(null);
    if (useCustomSubject && !customSubject.trim()) {
      setErrorMsg("Enter a subject name or choose an S1 module.");
      return;
    }
    if (needsStemQuestion && stemChoice === null) {
      setErrorMsg("Select whether this subject counts as STEM once for Kasaka bonuses.");
      return;
    }

    setSubmitting(true);
    try {
      if (useCustomSubject && stemChoice !== null && mapping.needsStemPrompt) {
        setUnmappedSubjectStem(effectiveSubject, stemChoice);
      }
      const res = await onStart({
        durationMinutes,
        moduleId: useCustomSubject ? undefined : selectedModule?.id,
        subject: effectiveSubject,
        sessionType,
        strictMode,
        keepScreenOn,
        isPenaltyGate,
        isStemOverride: useCustomSubject
          ? (savedStemOverride ?? stemChoice)
          : (selectedModule?.stem ?? null),
      });
      if (!res.ok) {
        setErrorMsg(res.error ?? "Unable to enter gate.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const gateRankBadge = isRedGate ? "RED GATE" : isPenaltyGate ? "PENALTY GATE" : "BLUE GATE";
  const ctaLabel = isPenaltyGate
    ? `Enter Penalty Gate (${durationMinutes}m)`
    : isRedGate
      ? "Enter Red Gate (180m)"
      : `Enter Gate (${durationMinutes}m)`;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.topRow}>
        <SystemText variant="title" weight="bold">
          {isPenaltyGate ? "PENALTY SURVIVAL" : "ENTER GATE"}
        </SystemText>
        <SystemButton
          label="Close"
          icon="close"
          variant="ghost"
          onPress={onCancel}
        />
      </View>

      {isPenaltyGate ? (
        <SystemWindow tone="crimson" showSystemTag title="Penalty Survival Quest">
          <SystemText variant="body" color={SYSTEM_COLORS.text2}>
            Complete a 30-minute survival gate to clear your active penalty. XP and levels are never lost.
          </SystemText>
        </SystemWindow>
      ) : null}

      {/* Enemy preview */}
      <SystemWindow
        tone={isRedGate || isPenaltyGate ? "crimson" : "cyan"}
        showSystemTag={isRedGate}
        headerRight={
          <View
            style={[
              styles.rankTag,
              isRedGate || isPenaltyGate ? styles.rankTagCrimson : styles.rankTagCyan,
            ]}
          >
            <MaterialCommunityIcons
              name={isRedGate || isPenaltyGate ? "fire" : "door-open"}
              size={12}
              color={isRedGate || isPenaltyGate ? SYSTEM_COLORS.crimson : SYSTEM_COLORS.cyan}
            />
            <SystemText
              variant="caption"
              role="display"
              weight="bold"
              color={isRedGate || isPenaltyGate ? SYSTEM_COLORS.crimson : SYSTEM_COLORS.cyan}
            >
              {gateRankBadge}
            </SystemText>
          </View>
        }
      >
        <View style={styles.enemyRow}>
          <Sprite spriteKey={enemy.spriteKey} size={76} accessibilityLabel={enemy.name} />
          <View style={styles.enemyInfo}>
            <SystemText variant="heading" weight="bold">
              {enemy.name}
            </SystemText>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              {isRedGate
                ? "180m Boss · +400 flat XP & +150 gold · 5m phase breaks"
                : `${durationMinutes}m · 1.5× gate XP multiplier on clear`}
            </SystemText>
            <View style={styles.rewardPreview}>
              <SystemText
                variant="caption"
                role="display"
                weight="bold"
                color={SYSTEM_COLORS.cyan}
                tabular
              >
                {`+${preview.xp.toLocaleString()} XP`}
              </SystemText>
              <SystemText
                variant="caption"
                role="display"
                weight="bold"
                color={SYSTEM_COLORS.gold}
                tabular
              >
                {`+${preview.gold.toLocaleString()} gold`}
              </SystemText>
            </View>
          </View>
        </View>
      </SystemWindow>

      {/* Module / Subject */}
      <View style={styles.section}>
        <SystemText variant="caption" role="display" weight="bold" color={SYSTEM_COLORS.text2}>
          MODULE / SUBJECT
        </SystemText>
        <View style={styles.chipWrap}>
          {semester.modules.map((mod) => {
            const active = !useCustomSubject && selectedModuleId === mod.id;
            return (
              <Pressable
                key={mod.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  triggerFeedback("tab_change");
                  setUseCustomSubject(false);
                  setSelectedModuleId(mod.id);
                  setErrorMsg(null);
                }}
                style={[styles.chip, active ? styles.chipActive : null]}
              >
                <SystemText
                  variant="caption"
                  role="display"
                  weight="semibold"
                  color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text1}
                >
                  {mod.name}
                </SystemText>
              </Pressable>
            );
          })}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: useCustomSubject }}
            onPress={() => {
              triggerFeedback("tab_change");
              setUseCustomSubject(true);
              setErrorMsg(null);
            }}
            style={[styles.chip, useCustomSubject ? styles.chipActive : null]}
          >
            <SystemText
              variant="caption"
              role="display"
              weight="semibold"
              color={useCustomSubject ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text1}
            >
              Custom subject
            </SystemText>
          </Pressable>
        </View>

        {useCustomSubject ? (
          <View style={styles.customBox}>
            <TextInput
              value={customSubject}
              onChangeText={(txt) => {
                setCustomSubject(txt);
                setStemChoice(null);
                setErrorMsg(null);
              }}
              placeholder="e.g. Control Systems"
              placeholderTextColor={SYSTEM_COLORS.text3}
              style={styles.input}
              maxFontSizeMultiplier={1.3}
            />
            {needsStemQuestion ? (
              <View style={styles.stemPrompt}>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  Count this subject as STEM (for Kasaka bonus)? Asked once.
                </SystemText>
                <View style={styles.stemRow}>
                  <Pressable
                    onPress={() => setStemChoice(true)}
                    style={[
                      styles.chip,
                      styles.flexChip,
                      stemChoice === true ? styles.chipActive : null,
                    ]}
                  >
                    <SystemText
                      variant="caption"
                      role="display"
                      weight="bold"
                      color={stemChoice === true ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text1}
                    >
                      Yes, STEM
                    </SystemText>
                  </Pressable>
                  <Pressable
                    onPress={() => setStemChoice(false)}
                    style={[
                      styles.chip,
                      styles.flexChip,
                      stemChoice === false ? styles.chipActive : null,
                    ]}
                  >
                    <SystemText
                      variant="caption"
                      role="display"
                      weight="bold"
                      color={stemChoice === false ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text1}
                    >
                      No, Non-STEM
                    </SystemText>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Session Type */}
      <View style={styles.section}>
        <SystemText variant="caption" role="display" weight="bold" color={SYSTEM_COLORS.text2}>
          SESSION TYPE
        </SystemText>
        <View style={styles.chipRow}>
          {SESSION_TYPES.map((st) => {
            const active = sessionType === st.value;
            return (
              <Pressable
                key={st.value}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  triggerFeedback("tab_change");
                  setSessionType(st.value);
                }}
                style={[
                  styles.chip,
                  styles.typeChip,
                  active ? styles.chipActive : null,
                ]}
              >
                <SystemText
                  variant="caption"
                  role="display"
                  weight="bold"
                  color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text1}
                >
                  {st.label}
                </SystemText>
                {st.value === "revision" ? (
                  <SystemText variant="caption" color={SYSTEM_COLORS.emerald}>
                    1.2×
                  </SystemText>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Duration */}
      <View style={styles.section}>
        <View style={styles.durationHead}>
          <SystemText variant="caption" role="display" weight="bold" color={SYSTEM_COLORS.text2}>
            DURATION
          </SystemText>
          <View style={styles.stepper}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Decrease duration by 5 minutes"
              onPress={() => adjustDuration(-5)}
              style={styles.stepBtn}
            >
              <MaterialCommunityIcons name="minus" size={18} color={SYSTEM_COLORS.text1} />
            </Pressable>
            <SystemText variant="heading" weight="bold" tabular style={styles.durationValue}>
              {`${durationMinutes}m`}
            </SystemText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Increase duration by 5 minutes"
              onPress={() => adjustDuration(5)}
              style={styles.stepBtn}
            >
              <MaterialCommunityIcons name="plus" size={18} color={SYSTEM_COLORS.cyan} />
            </Pressable>
          </View>
        </View>
        <View style={styles.chipWrap}>
          {DURATION_PRESETS.map((presetMin) => {
            const disabled = isPenaltyGate && presetMin < PENALTY_BALANCE.questDurationMinutes;
            const active = durationMinutes === presetMin;
            const isRedPreset = presetMin === 180;
            return (
              <Pressable
                key={presetMin}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityState={{ selected: active, disabled }}
                onPress={() => {
                  triggerFeedback("tab_change");
                  setDurationMinutes(presetMin);
                }}
                style={[
                  styles.presetChip,
                  active
                    ? isRedPreset
                      ? styles.presetCrimson
                      : styles.chipActive
                    : null,
                  disabled ? styles.disabledChip : null,
                ]}
              >
                <SystemText
                  variant="caption"
                  role="display"
                  weight="bold"
                  tabular
                  color={
                    disabled
                      ? SYSTEM_COLORS.text3
                      : isRedPreset
                        ? SYSTEM_COLORS.crimson
                        : active
                          ? SYSTEM_COLORS.cyan
                          : SYSTEM_COLORS.text1
                  }
                >
                  {isRedPreset ? "180m RED" : `${presetMin}m`}
                </SystemText>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Options */}
      <View style={styles.optionsCard}>
        <View style={styles.toggleRow}>
          <View style={styles.toggleCopy}>
            <SystemText variant="body" weight="semibold">
              Strict mode
            </SystemText>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              Leaving the app for 60 s fails the gate. Auto-enables Keep screen on.
            </SystemText>
          </View>
          <Switch
            value={strictMode}
            onValueChange={handleToggleStrict}
            trackColor={{ false: SYSTEM_COLORS.void, true: SYSTEM_COLORS.crimsonDim }}
            thumbColor={strictMode ? SYSTEM_COLORS.crimson : SYSTEM_COLORS.text2}
          />
        </View>

        <View style={styles.divider} />

        <View style={styles.toggleRow}>
          <View style={styles.toggleCopy}>
            <SystemText variant="body" weight="semibold">
              Keep screen on
            </SystemText>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              {strictMode
                ? "Locked on for Strict mode. Screen still dims after 2 min idle."
                : "Off by default to save battery. Dims after 2 min untouched."}
            </SystemText>
          </View>
          <Switch
            value={keepScreenOn}
            disabled={strictMode}
            onValueChange={setKeepScreenOn}
            trackColor={{ false: SYSTEM_COLORS.void, true: SYSTEM_COLORS.cyanDim }}
            thumbColor={keepScreenOn ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
          />
        </View>
      </View>

      {errorMsg ? (
        <View style={styles.errorRow}>
          <MaterialCommunityIcons
            name="alert-circle-outline"
            size={18}
            color={SYSTEM_COLORS.crimson}
          />
          <SystemText variant="caption" color={SYSTEM_COLORS.crimson} style={styles.flexText}>
            {errorMsg}
          </SystemText>
        </View>
      ) : null}

      <SystemButton
        label={ctaLabel}
        icon={isRedGate || isPenaltyGate ? "fire" : "door-open"}
        variant={isRedGate || isPenaltyGate ? "danger" : "primary"}
        loading={submitting}
        fullWidth
        onPress={() => void handleEnterGate()}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: SYSTEM_SPACING.md,
    gap: SYSTEM_SPACING.md,
    paddingBottom: SYSTEM_SPACING.xl,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  rankTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  rankTagCyan: {
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  rankTagCrimson: {
    borderColor: SYSTEM_COLORS.crimson,
    backgroundColor: SYSTEM_COLORS.crimsonDim,
  },
  enemyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.md,
  },
  enemyInfo: {
    flex: 1,
    gap: 4,
  },
  rewardPreview: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.md,
    marginTop: 4,
  },
  section: {
    gap: SYSTEM_SPACING.sm,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SYSTEM_SPACING.sm,
  },
  chipRow: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
  },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    justifyContent: "center",
    alignItems: "center",
  },
  typeChip: {
    flex: 1,
    gap: 2,
  },
  flexChip: {
    flex: 1,
  },
  presetChip: {
    minHeight: MIN_TOUCH_TARGET,
    minWidth: 66,
    paddingHorizontal: SYSTEM_SPACING.sm + 2,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    justifyContent: "center",
    alignItems: "center",
  },
  chipActive: {
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  presetCrimson: {
    borderColor: SYSTEM_COLORS.crimson,
    backgroundColor: SYSTEM_COLORS.crimsonDim,
  },
  disabledChip: {
    opacity: 0.4,
  },
  customBox: {
    gap: SYSTEM_SPACING.sm,
  },
  input: {
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.azure,
    backgroundColor: SYSTEM_COLORS.abyss,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    color: SYSTEM_COLORS.text1,
    fontFamily: SYSTEM_FONTS.bodyRegular,
    fontSize: 15,
  },
  stemPrompt: {
    gap: SYSTEM_SPACING.sm,
    padding: SYSTEM_SPACING.sm,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
  },
  stemRow: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
  },
  durationHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
  stepBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    alignItems: "center",
    justifyContent: "center",
  },
  durationValue: {
    minWidth: 52,
    textAlign: "center",
  },
  optionsCard: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
  },
  toggleRow: {
    minHeight: MIN_TOUCH_TARGET + 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
    paddingVertical: SYSTEM_SPACING.sm,
  },
  toggleCopy: {
    flex: 1,
    gap: 2,
  },
  divider: {
    height: 1,
    backgroundColor: SYSTEM_COLORS.divider,
  },
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
  flexText: {
    flex: 1,
  },
});
