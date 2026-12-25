import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useRouter, type Href } from "expo-router";
import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { useGateModal } from "@/app/context/gate-modal-context";
import { useSystemArchitect } from "@/app/context/system-architect-context";
import { useSystemHunter } from "@/app/context/system-hunter-context";
import { useSystemQuests } from "@/app/context/system-quests-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import { SystemButton, SystemText, SystemWindow } from "@/components/system";
import {
  MAX_FONT_SCALE,
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_FONTS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import {
  computeWhatsNextRecommendation,
  OFFLINE_COMMANDS_HELP_TEXT,
  parseOfflineCommand,
} from "@/lib/architect-offline";
import { TIME_CONSTANTS } from "@/lib/balance";
import { CORE_STAT_KEYS, type CoreStatKey } from "@/lib/save-schema";
import type { StudyLogDraft } from "@/lib/study-log-parser";

type ArchitectLocalSectionProps = {
  onNotice: (message: string) => void;
};

export function ArchitectLocalSection({ onNotice }: ArchitectLocalSectionProps) {
  const router = useRouter();
  const { save, semester, weeklyMinutesByModule, recordManualStudy } = useSystemHunter();
  const { questsState } = useSystemQuests();
  const { openGateSetup } = useGateModal();
  const { triggerFeedback } = useSystemSettings();
  const { applyLocalToolAction, addCustomReminder, customReminders, cancelCustomReminder } =
    useSystemArchitect();

  const [cmdInput, setCmdInput] = useState("");
  const [cmdOutput, setCmdOutput] = useState<string | null>(null);
  const [pendingDraft, setPendingDraft] = useState<StudyLogDraft | null>(null);

  const [goalTitle, setGoalTitle] = useState("");
  const [habitTitle, setHabitTitle] = useState("");
  const [habitStat, setHabitStat] = useState<CoreStatKey>("VIT");
  const [remTitle, setRemTitle] = useState("");
  const [remMinutes, setRemMinutes] = useState("60");

  const tz = useMemo(() => {
    try {
      return { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || undefined };
    } catch {
      return { timeZone: undefined };
    }
  }, []);

  const whatsNext = useMemo(() => {
    if (!save) return null;
    return computeWhatsNextRecommendation({
      save,
      questsState,
      semester,
      weeklyMinutesByModule,
      nowMs: Date.now(),
      tz,
    });
  }, [questsState, save, semester, tz, weeklyMinutesByModule]);

  const activeReminders = useMemo(
    () =>
      customReminders
        .filter((r) => !r.cancelled && r.triggerAtMs > Date.now())
        .sort((a, b) => a.triggerAtMs - b.triggerAtMs),
    [customReminders],
  );

  const handleRunCommand = async () => {
    const trimmed = cmdInput.trim();
    if (!trimmed) return;
    const parsed = parseOfflineCommand(trimmed, {
      modules: semester.modules,
      nowMs: Date.now(),
      tz,
    });
    if (!parsed.matched) {
      setCmdOutput(
        "Unrecognized local command. AI prompts are not queued offline.\n\n" +
          OFFLINE_COMMANDS_HELP_TEXT,
      );
      return;
    }

    setCmdInput("");
    if (parsed.kind === "help") {
      setCmdOutput(OFFLINE_COMMANDS_HELP_TEXT);
      return;
    }
    if (parsed.kind === "whats_next") {
      setCmdOutput(
        whatsNext
          ? `${whatsNext.headline}\n${whatsNext.body}\n${whatsNext.facts.join(" · ")}`
          : "Save data is loading.",
      );
      return;
    }
    if (parsed.kind === "add_quest") {
      const res = await applyLocalToolAction("manageQuests", {
        operation: "create_goal",
        title: parsed.title,
      });
      setCmdOutput(res.message);
      onNotice(res.message);
      return;
    }
    if (parsed.kind === "add_habit") {
      const res = await applyLocalToolAction("manageHabits", {
        operation: "create",
        title: parsed.title,
        stat: parsed.stat,
      });
      setCmdOutput(res.message);
      onNotice(res.message);
      return;
    }
    if (parsed.kind === "set_target") {
      const res = await applyLocalToolAction("manageQuests", {
        operation: "set_daily_target",
        targetMinutes: parsed.minutes,
      });
      setCmdOutput(res.message);
      onNotice(res.message);
      return;
    }
    if (parsed.kind === "log_draft") {
      setPendingDraft(parsed.draft);
      setCmdOutput(
        `Draft ready: ${parsed.draft.durationMinutes}m ${parsed.draft.subject} (${parsed.draft.sessionType.toUpperCase()}). Confirm below to log.`,
      );
      return;
    }
    if (parsed.kind === "add_reminder") {
      const res = await addCustomReminder({
        title: parsed.title,
        triggerAtMs: parsed.triggerAtMs,
      });
      const msg = res.ok
        ? `Reminder scheduled: "${parsed.title}".`
        : res.error ?? "Failed to schedule reminder.";
      setCmdOutput(msg);
      onNotice(msg);
    }
  };

  const handleConfirmDraft = async () => {
    if (!pendingDraft) return;
    const res = await recordManualStudy({
      startedAt: pendingDraft.startedAt,
      endedAt: pendingDraft.endedAt,
      sessionType: pendingDraft.sessionType,
      moduleId: pendingDraft.moduleId,
      subject: pendingDraft.subject,
    });
    if (!res.ok) {
      onNotice(res.error);
      return;
    }
    triggerFeedback("quest_done");
    setPendingDraft(null);
    const msg = `Logged ${pendingDraft.durationMinutes}m ${pendingDraft.subject} (+${res.xpGrant.xpGranted} XP, 0 gate bonus).`;
    setCmdOutput(msg);
    onNotice(msg);
  };

  return (
    <View style={styles.container}>
      {/* Deterministic What's Next */}
      {whatsNext ? (
        <SystemWindow tone="cyan" showSystemTag title="What's Next (Local Rules)">
          <View style={styles.body}>
            <SystemText variant="heading" weight="bold">
              {whatsNext.headline}
            </SystemText>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              {whatsNext.body}
            </SystemText>
            {whatsNext.facts.map((fact, idx) => (
              <SystemText key={idx} variant="caption" color={SYSTEM_COLORS.text1} tabular>
                {`• ${fact}`}
              </SystemText>
            ))}
            <SystemButton
              label={whatsNext.ctaLabel}
              variant="primary"
              fullWidth
              onPress={() => {
                if (whatsNext.ctaTarget === "enter_gate") {
                  const mod = whatsNext.moduleId
                    ? semester.modules.find((m) => m.id === whatsNext.moduleId)
                    : undefined;
                  openGateSetup({
                    moduleId: whatsNext.moduleId,
                    subject: mod?.name,
                    durationMinutes: whatsNext.suggestedMinutes ?? 45,
                  });
                } else if (whatsNext.ctaTarget === "open_quests") {
                  router.push("/(tabs)/quests" as Href);
                } else if (whatsNext.ctaTarget === "log_study") {
                  router.push("/(tabs)/quests?section=log" as Href);
                } else {
                  router.push("/(tabs)/space" as Href);
                }
              }}
            />
          </View>
        </SystemWindow>
      ) : null}

      {/* Simple offline command runner */}
      <SystemWindow tone="azure" title="Quick Offline Command">
        <View style={styles.body}>
          <TextInput
            value={cmdInput}
            onChangeText={setCmdInput}
            placeholder='e.g. "add quest Algebra TD3" or "log 45 min algebra TD"'
            placeholderTextColor={SYSTEM_COLORS.text3}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={styles.input}
          />
          <SystemButton
            label="Run command"
            icon="console-line"
            variant="secondary"
            fullWidth
            disabled={!cmdInput.trim()}
            onPress={() => void handleRunCommand()}
          />
          {cmdOutput ? (
            <View style={styles.outputBox}>
              <SystemText variant="caption" color={SYSTEM_COLORS.text1}>
                {cmdOutput}
              </SystemText>
            </View>
          ) : null}
          {pendingDraft ? (
            <View style={styles.btnRow}>
              <SystemButton
                label="Discard"
                variant="secondary"
                style={styles.flexBtn}
                onPress={() => setPendingDraft(null)}
              />
              <SystemButton
                label="Confirm & Log"
                variant="primary"
                style={styles.flexBtn}
                onPress={() => void handleConfirmDraft()}
              />
            </View>
          ) : null}
        </View>
      </SystemWindow>

      {/* Offline forms */}
      <SystemWindow tone="azure" title="Add Weekly Goal">
        <View style={styles.body}>
          <TextInput
            value={goalTitle}
            onChangeText={setGoalTitle}
            placeholder="Goal title"
            placeholderTextColor={SYSTEM_COLORS.text3}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={styles.input}
          />
          <SystemButton
            label="Create goal"
            variant="secondary"
            disabled={!goalTitle.trim()}
            onPress={() => {
              void applyLocalToolAction("manageQuests", {
                operation: "create_goal",
                title: goalTitle.trim(),
              }).then((res) => {
                if (res.ok) setGoalTitle("");
                onNotice(res.message);
              });
            }}
          />
        </View>
      </SystemWindow>

      <SystemWindow tone="azure" title="Add Habit">
        <View style={styles.body}>
          <TextInput
            value={habitTitle}
            onChangeText={setHabitTitle}
            placeholder="Habit name"
            placeholderTextColor={SYSTEM_COLORS.text3}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={styles.input}
          />
          <View style={styles.statRow}>
            {CORE_STAT_KEYS.map((stat) => {
              const selected = habitStat === stat;
              return (
                <Pressable
                  key={stat}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setHabitStat(stat)}
                  style={[styles.statBtn, selected ? styles.statBtnActive : null]}
                >
                  <SystemText
                    variant="caption"
                    role="display"
                    weight="bold"
                    color={selected ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
                  >
                    {stat}
                  </SystemText>
                </Pressable>
              );
            })}
          </View>
          <SystemButton
            label="Create habit"
            variant="secondary"
            disabled={!habitTitle.trim()}
            onPress={() => {
              void applyLocalToolAction("manageHabits", {
                operation: "create",
                title: habitTitle.trim(),
                stat: habitStat,
              }).then((res) => {
                if (res.ok) setHabitTitle("");
                onNotice(res.message);
              });
            }}
          />
        </View>
      </SystemWindow>

      <SystemWindow tone="azure" title="Local Reminder (48 h)">
        <View style={styles.body}>
          <TextInput
            value={remTitle}
            onChangeText={setRemTitle}
            placeholder="Reminder title (e.g. Review Analysis TD)"
            placeholderTextColor={SYSTEM_COLORS.text3}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={styles.input}
          />
          <TextInput
            value={remMinutes}
            onChangeText={setRemMinutes}
            placeholder="Minutes from now"
            placeholderTextColor={SYSTEM_COLORS.text3}
            keyboardType="number-pad"
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={styles.input}
          />
          <SystemButton
            label="Schedule reminder"
            icon="bell-plus-outline"
            variant="secondary"
            disabled={!remTitle.trim()}
            onPress={() => {
              const mins = Math.max(1, Number.parseInt(remMinutes || "60", 10) || 60);
              void addCustomReminder({
                title: remTitle.trim(),
                triggerAtMs: Date.now() + mins * TIME_CONSTANTS.msPerMinute,
              }).then((res) => {
                if (res.ok) {
                  setRemTitle("");
                  onNotice(`Reminder scheduled in ${mins} min.`);
                } else {
                  onNotice(res.error ?? "Failed to schedule reminder.");
                }
              });
            }}
          />
          {activeReminders.map((rem) => (
            <View key={rem.id} style={styles.remRow}>
              <View style={styles.flexBtn}>
                <SystemText variant="body" weight="semibold" numberOfLines={1}>
                  {rem.title}
                </SystemText>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
                  {new Date(rem.triggerAtMs).toLocaleString([], {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </SystemText>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Cancel reminder ${rem.title}`}
                onPress={() => {
                  void cancelCustomReminder(rem.id).then((res) => {
                    onNotice(res.ok ? `Cancelled "${rem.title}".` : res.error ?? "Failed.");
                  });
                }}
                style={styles.iconBtn}
              >
                <MaterialCommunityIcons
                  name="bell-off-outline"
                  size={20}
                  color={SYSTEM_COLORS.crimson}
                />
              </Pressable>
            </View>
          ))}
        </View>
      </SystemWindow>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SYSTEM_SPACING.md,
  },
  body: {
    gap: SYSTEM_SPACING.sm,
  },
  input: {
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    color: SYSTEM_COLORS.text1,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    fontFamily: SYSTEM_FONTS.bodyRegular,
    fontSize: 15,
  },
  outputBox: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    padding: SYSTEM_SPACING.sm,
  },
  btnRow: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
  },
  flexBtn: {
    flex: 1,
  },
  statRow: {
    flexDirection: "row",
    gap: 6,
  },
  statBtn: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    alignItems: "center",
    justifyContent: "center",
  },
  statBtnActive: {
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  remRow: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: SYSTEM_COLORS.divider,
    paddingTop: SYSTEM_SPACING.sm,
    gap: SYSTEM_SPACING.sm,
  },
  iconBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
});
