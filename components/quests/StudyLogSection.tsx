import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useMemo, useState } from "react";
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemQuests } from "@/app/context/system-quests-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  StateView,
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
import { TIME_CONSTANTS } from "@/lib/balance";
import {
  calculateSessionXp,
  getLocalDateParts,
  resolveSubjectStatMapping,
  splitSessionStatXp,
} from "@/lib/rules-engine";
import type { RecordedStudySession, StudySessionType } from "@/lib/save-schema";
import type { XpGrantResult } from "@/lib/rules-engine";
import { parseStudyLogDraft, type StudyLogDraft } from "@/lib/study-log-parser";

type StudyLogSectionProps = {
  onLogged: (info: {
    xpGranted: number;
    subject: string;
    minutes: number;
    xpGrant: XpGrantResult;
  }) => void;
};

const SESSION_TYPES: Array<{ value: StudySessionType; label: string }> = [
  { value: "cours", label: "Cours" },
  { value: "td", label: "TD" },
  { value: "tp", label: "TP" },
  { value: "revision", label: "Revision" },
];

function formatTimeRange(startedAt: number, endedAt: number): string {
  const s = getLocalDateParts(startedAt);
  const e = getLocalDateParts(endedAt);
  const fmt = (h: number, m: number) =>
    `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  return `${s.dateKey} ${fmt(s.hour, s.minute)}–${fmt(e.hour, e.minute)}`;
}

function getDeviceTz() {
  try {
    return { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || undefined };
  } catch {
    return { timeZone: undefined };
  }
}

export function StudyLogSection({ onLogged }: StudyLogSectionProps) {
  const { save, semester, recordManualStudy } = useSystemHunter();
  const { getUnmappedSubjectStem, setUnmappedSubjectStem } = useSystemQuests();
  const { triggerFeedback } = useSystemSettings();

  const [mode, setMode] = useState<"quick" | "manual">("quick");
  const [quickText, setQuickText] = useState("");
  const [draft, setDraft] = useState<StudyLogDraft | null>(null);

  // Manual form state
  const [useCustom, setUseCustom] = useState(semester.modules.length === 0);
  const [selectedModuleId, setSelectedModuleId] = useState(
    semester.modules[0]?.id ?? "",
  );
  const [customSubject, setCustomSubject] = useState("");
  const [stemChoice, setStemChoice] = useState<boolean | null>(null);
  const [sessionType, setSessionType] = useState<StudySessionType>("td");
  const [durationStr, setDurationStr] = useState("45");
  const [minutesAgoStr, setMinutesAgoStr] = useState("0");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fullLogOpen, setFullLogOpen] = useState(false);

  const selectedModule = useMemo(
    () => semester.modules.find((m) => m.id === selectedModuleId) ?? null,
    [selectedModuleId, semester.modules],
  );

  const effectiveSubject = useCustom
    ? customSubject.trim() || "General Study"
    : selectedModule?.name ?? "General Study";

  const manualDuration = Math.max(
    0,
    Number.parseInt(durationStr || "0", 10) || 0,
  );
  const manualMinutesAgo = Math.max(
    0,
    Number.parseInt(minutesAgoStr || "0", 10) || 0,
  );

  const mapping = useMemo(
    () =>
      resolveSubjectStatMapping(
        effectiveSubject,
        !useCustom && selectedModule
          ? {
              primary: selectedModule.primary,
              secondary: selectedModule.secondary,
              stem: selectedModule.stem,
            }
          : undefined,
      ),
    [effectiveSubject, selectedModule, useCustom],
  );

  const savedStem = useCustom ? getUnmappedSubjectStem(effectiveSubject) : null;
  const needsStem = useCustom && mapping.needsStemPrompt && savedStem === null;

  const manualPreview = useMemo(() => {
    if (!save || manualDuration <= 0) {
      return { xp: 0, statText: "—" };
    }
    const breakdown = calculateSessionXp(
      save,
      {
        minutes: manualDuration,
        sessionType,
        mode: "session",
        subject: effectiveSubject,
        isStem: savedStem ?? stemChoice ?? (mapping.stem === true ? true : undefined),
      },
      Date.now(),
    );
    const split = splitSessionStatXp(breakdown.baseSessionXp, {
      primary: mapping.primary,
      secondary: mapping.secondary,
    });
    const statText = Object.entries(split.entries)
      .map(([k, v]) => `${k} +${v}`)
      .join(" · ");
    return { xp: breakdown.totalXP, statText: statText || "—" };
  }, [
    effectiveSubject,
    manualDuration,
    mapping.primary,
    mapping.secondary,
    mapping.stem,
    save,
    savedStem,
    sessionType,
    stemChoice,
  ]);

  if (!save) return null;

  const sessionsDesc = [...(save.recordedSessions ?? [])].sort(
    (a, b) => b.endedAt - a.endedAt,
  );
  const recentSessions = sessionsDesc.slice(0, 5);

  const handleParseDraft = () => {
    setErrorMsg(null);
    if (!quickText.trim()) {
      setErrorMsg('Enter a note like "45 min algebra TD after lunch".');
      return;
    }
    const parsed = parseStudyLogDraft(
      quickText,
      semester.modules,
      Date.now(),
      getDeviceTz(),
    );
    setDraft(parsed);
    triggerFeedback("tap");
  };

  const handleConfirmDraft = async () => {
    if (!draft || submitting) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await recordManualStudy({
        startedAt: draft.startedAt,
        endedAt: draft.endedAt,
        sessionType: draft.sessionType,
        moduleId: draft.moduleId,
        subject: draft.subject,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setDraft(null);
      setQuickText("");
      onLogged({
        xpGranted: res.xpGrant.xpGranted,
        subject: draft.subject,
        minutes: draft.durationMinutes,
        xpGrant: res.xpGrant,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveManual = async () => {
    setErrorMsg(null);
    if (manualDuration <= 0) {
      setErrorMsg("Duration must be at least 1 minute.");
      return;
    }
    if (useCustom && !customSubject.trim()) {
      setErrorMsg("Enter a subject name or choose an S1 module.");
      return;
    }
    if (needsStem && stemChoice === null) {
      setErrorMsg("Select whether this subject counts as STEM once.");
      return;
    }
    const nowMs = Date.now();
    const endedAt = nowMs - manualMinutesAgo * TIME_CONSTANTS.msPerMinute;
    const startedAt = endedAt - manualDuration * TIME_CONSTANTS.msPerMinute;

    setSubmitting(true);
    try {
      if (useCustom && stemChoice !== null && mapping.needsStemPrompt) {
        setUnmappedSubjectStem(effectiveSubject, stemChoice);
      }
      const res = await recordManualStudy({
        startedAt,
        endedAt,
        sessionType,
        moduleId: useCustom ? undefined : selectedModule?.id,
        subject: effectiveSubject,
        isStem: useCustom
          ? (savedStem ?? stemChoice ?? undefined)
          : selectedModule?.stem,
        primaryStat: mapping.primary,
        secondaryStat: mapping.secondary,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      onLogged({
        xpGranted: res.xpGrant.xpGranted,
        subject: effectiveSubject,
        minutes: manualDuration,
        xpGrant: res.xpGrant,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const renderSessionRow = (item: RecordedStudySession) => {
    const modeLabel =
      item.mode === "red_gate_clear"
        ? "Red Gate"
        : item.mode === "gate_clear"
          ? "Blue Gate"
          : item.mode === "gate_retreat"
            ? "Retreat"
            : "Manual";
    return (
      <View style={styles.sessionRow}>
        <View style={styles.sessionCopy}>
          <SystemText variant="body" weight="semibold">
            {item.subject}
          </SystemText>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
            {`${modeLabel} · ${item.sessionType.toUpperCase()} · ${item.durationMinutes}m`}
          </SystemText>
        </View>
        <View style={styles.sessionRight}>
          <SystemText
            variant="caption"
            role="display"
            weight="bold"
            color={SYSTEM_COLORS.cyan}
            tabular
          >
            {`+${item.xpAwarded} XP`}
          </SystemText>
          {item.goldAwarded > 0 ? (
            <SystemText
              variant="caption"
              role="display"
              weight="bold"
              color={SYSTEM_COLORS.gold}
              tabular
            >
              {`+${item.goldAwarded}g`}
            </SystemText>
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Mode Switch */}
      <View style={styles.modeRow}>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === "quick" }}
          onPress={() => {
            setMode("quick");
            setErrorMsg(null);
          }}
          style={[styles.modeTab, mode === "quick" ? styles.modeTabActive : null]}
        >
          <SystemText
            variant="caption"
            role="display"
            weight="bold"
            color={mode === "quick" ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
          >
            QUICK DRAFT (OFFLINE)
          </SystemText>
        </Pressable>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === "manual" }}
          onPress={() => {
            setMode("manual");
            setErrorMsg(null);
          }}
          style={[styles.modeTab, mode === "manual" ? styles.modeTabActive : null]}
        >
          <SystemText
            variant="caption"
            role="display"
            weight="bold"
            color={mode === "manual" ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
          >
            MANUAL FORM
          </SystemText>
        </Pressable>
      </View>

      {mode === "quick" ? (
        <SystemWindow tone="cyan" title="Quick Study Entry">
          <View style={styles.form}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              Offline parser creates a draft for you to confirm. Manual logs earn 0 gate bonus and 0 gold.
            </SystemText>
            <TextInput
              value={quickText}
              onChangeText={(txt) => {
                setQuickText(txt);
                setErrorMsg(null);
              }}
              placeholder='e.g. "45 min algebra TD after lunch"'
              placeholderTextColor={SYSTEM_COLORS.text3}
              style={styles.input}
              maxFontSizeMultiplier={1.3}
            />
            <SystemButton
              label="Parse draft"
              icon="text-search"
              variant="primary"
              fullWidth
              onPress={handleParseDraft}
            />

            {draft ? (
              <SystemWindow
                tone={draft.isFutureAdjusted ? "crimson" : "emerald"}
                showSystemTag
                title="Confirm Study Draft"
              >
                <View style={styles.form}>
                  <View style={styles.draftRow}>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                      Subject
                    </SystemText>
                    <SystemText variant="body" weight="semibold">
                      {draft.subject}
                    </SystemText>
                  </View>
                  <View style={styles.draftRow}>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                      Duration / Type
                    </SystemText>
                    <SystemText variant="body" weight="semibold" tabular>
                      {`${draft.durationMinutes} min · ${draft.sessionType.toUpperCase()}`}
                    </SystemText>
                  </View>
                  <View style={styles.draftRow}>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                      Window
                    </SystemText>
                    <SystemText variant="caption" color={SYSTEM_COLORS.text1} tabular>
                      {formatTimeRange(draft.startedAt, draft.endedAt)}
                    </SystemText>
                  </View>

                  {/* Quick type tweak */}
                  <View style={styles.chipRow}>
                    {SESSION_TYPES.map((st) => (
                      <Pressable
                        key={st.value}
                        onPress={() => setDraft({ ...draft, sessionType: st.value })}
                        style={[
                          styles.chipSmall,
                          draft.sessionType === st.value ? styles.chipActive : null,
                        ]}
                      >
                        <SystemText
                          variant="caption"
                          role="display"
                          weight="bold"
                          color={
                            draft.sessionType === st.value
                              ? SYSTEM_COLORS.cyan
                              : SYSTEM_COLORS.text1
                          }
                        >
                          {st.label}
                        </SystemText>
                      </Pressable>
                    ))}
                  </View>

                  {draft.notes.map((note, idx) => (
                    <SystemText key={idx} variant="caption" color={SYSTEM_COLORS.text2}>
                      {`• ${note}`}
                    </SystemText>
                  ))}

                  <View style={styles.twoBtns}>
                    <SystemButton
                      label="Discard"
                      variant="secondary"
                      style={styles.flexBtn}
                      onPress={() => setDraft(null)}
                    />
                    <SystemButton
                      label="Confirm & Log"
                      variant="primary"
                      loading={submitting}
                      style={styles.flexBtn}
                      onPress={() => void handleConfirmDraft()}
                    />
                  </View>
                </View>
              </SystemWindow>
            ) : null}
          </View>
        </SystemWindow>
      ) : (
        <SystemWindow tone="cyan" title="Manual Study Log">
          <View style={styles.form}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              MODULE / SUBJECT
            </SystemText>
            <View style={styles.chipWrap}>
              {semester.modules.map((mod) => {
                const active = !useCustom && selectedModuleId === mod.id;
                return (
                  <Pressable
                    key={mod.id}
                    onPress={() => {
                      setUseCustom(false);
                      setSelectedModuleId(mod.id);
                    }}
                    style={[styles.chip, active ? styles.chipActive : null]}
                  >
                    <SystemText
                      variant="caption"
                      color={active ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text1}
                    >
                      {mod.name}
                    </SystemText>
                  </Pressable>
                );
              })}
              <Pressable
                onPress={() => setUseCustom(true)}
                style={[styles.chip, useCustom ? styles.chipActive : null]}
              >
                <SystemText
                  variant="caption"
                  color={useCustom ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text1}
                >
                  Custom
                </SystemText>
              </Pressable>
            </View>

            {useCustom ? (
              <TextInput
                value={customSubject}
                onChangeText={(txt) => {
                  setCustomSubject(txt);
                  setStemChoice(null);
                }}
                placeholder="Subject name"
                placeholderTextColor={SYSTEM_COLORS.text3}
                style={styles.input}
              />
            ) : null}

            {needsStem ? (
              <View style={styles.twoBtns}>
                <SystemButton
                  label="STEM: Yes"
                  variant={stemChoice === true ? "primary" : "secondary"}
                  style={styles.flexBtn}
                  onPress={() => setStemChoice(true)}
                />
                <SystemButton
                  label="STEM: No"
                  variant={stemChoice === false ? "primary" : "secondary"}
                  style={styles.flexBtn}
                  onPress={() => setStemChoice(false)}
                />
              </View>
            ) : null}

            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              SESSION TYPE
            </SystemText>
            <View style={styles.chipRow}>
              {SESSION_TYPES.map((st) => (
                <Pressable
                  key={st.value}
                  onPress={() => setSessionType(st.value)}
                  style={[
                    styles.chipSmall,
                    sessionType === st.value ? styles.chipActive : null,
                  ]}
                >
                  <SystemText
                    variant="caption"
                    role="display"
                    weight="bold"
                    color={
                      sessionType === st.value
                        ? SYSTEM_COLORS.cyan
                        : SYSTEM_COLORS.text1
                    }
                  >
                    {st.label}
                  </SystemText>
                </Pressable>
              ))}
            </View>

            <View style={styles.twoBtns}>
              <View style={styles.flexBtn}>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  DURATION (MIN)
                </SystemText>
                <TextInput
                  value={durationStr}
                  onChangeText={setDurationStr}
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
              <View style={styles.flexBtn}>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  ENDED MIN AGO
                </SystemText>
                <TextInput
                  value={minutesAgoStr}
                  onChangeText={setMinutesAgoStr}
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
            </View>

            <View style={styles.previewBox}>
              <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
                {`Preview: +${manualPreview.xp} XP · 0 gold · No gate bonus · ${manualPreview.statText}`}
              </SystemText>
            </View>

            <SystemButton
              label="Log study session"
              icon="notebook-check-outline"
              variant="primary"
              loading={submitting}
              fullWidth
              onPress={() => void handleSaveManual()}
            />
          </View>
        </SystemWindow>
      )}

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

      {/* Recent sessions */}
      <View style={styles.recentHead}>
        <SystemText variant="heading" weight="bold">
          {`RECENT LOG (${sessionsDesc.length})`}
        </SystemText>
        {sessionsDesc.length > 5 ? (
          <SystemButton
            label="View all"
            variant="ghost"
            onPress={() => setFullLogOpen(true)}
          />
        ) : null}
      </View>

      {recentSessions.length === 0 ? (
        <StateView
          mode="empty"
          title="No study sessions recorded yet"
          message="Complete a Gate or confirm a manual study session above to start tracking weekly minutes and stat XP."
        />
      ) : (
        <View style={styles.flatCard}>
          {recentSessions.map((session, idx) => (
            <View
              key={session.id}
              style={idx > 0 ? styles.rowDivider : null}
            >
              {renderSessionRow(session)}
            </View>
          ))}
        </View>
      )}

      {/* Virtualized full history modal (§4.4) */}
      <Modal
        visible={fullLogOpen}
        animationType="slide"
        onRequestClose={() => setFullLogOpen(false)}
      >
        <SafeAreaView style={styles.fullLogScreen} edges={["top", "bottom"]}>
          <View style={styles.fullLogHead}>
            <SystemText variant="title" weight="bold">
              STUDY HISTORY
            </SystemText>
            <SystemButton
              label="Close"
              icon="close"
              variant="secondary"
              onPress={() => setFullLogOpen(false)}
            />
          </View>
          <FlatList
            data={sessionsDesc}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.fullLogList}
            ItemSeparatorComponent={() => <View style={styles.rowDivider} />}
            renderItem={({ item }) => renderSessionRow(item)}
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SYSTEM_SPACING.md,
  },
  modeRow: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
  },
  modeTab: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  modeTabActive: {
    borderBottomWidth: 2,
    borderBottomColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  form: {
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
  draftRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  chipRow: {
    flexDirection: "row",
    gap: 6,
  },
  chip: {
    minHeight: MIN_TOUCH_TARGET - 4,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    justifyContent: "center",
  },
  chipSmall: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET - 4,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    alignItems: "center",
    justifyContent: "center",
  },
  chipActive: {
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  twoBtns: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
  },
  flexBtn: {
    flex: 1,
    gap: 4,
  },
  previewBox: {
    padding: SYSTEM_SPACING.sm,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
  },
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
  flexText: {
    flex: 1,
  },
  recentHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  flatCard: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
  },
  sessionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    paddingVertical: SYSTEM_SPACING.sm + 2,
    gap: SYSTEM_SPACING.sm,
  },
  sessionCopy: {
    flex: 1,
    gap: 2,
  },
  sessionRight: {
    alignItems: "flex-end",
    gap: 2,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: SYSTEM_COLORS.divider,
  },
  fullLogScreen: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.void,
  },
  fullLogHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: SYSTEM_SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: SYSTEM_COLORS.divider,
  },
  fullLogList: {
    paddingHorizontal: SYSTEM_SPACING.md,
    paddingBottom: SYSTEM_SPACING.xl,
  },
});
