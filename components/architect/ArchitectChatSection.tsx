import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useRouter, type Href } from "expo-router";
import React, { useState } from "react";
import { FlatList, Pressable, StyleSheet, TextInput, View } from "react-native";

import { useSystemArchitect, type ArchitectChatMessage } from "@/app/context/system-architect-context";
import { useSystemConsoleSync } from "@/app/context/system-console-sync-context";
import { useSystemGatekeeper } from "@/app/context/system-gatekeeper-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import { useSystemVault } from "@/app/context/system-vault-context";
import {
  ConfirmSheet,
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
import type { ArchitectToolProposal } from "@/lib/architect-audit";
import { parseOfflineCommand } from "@/lib/architect-offline";
import { useSystemHunter } from "@/app/context/system-hunter-context";
import { formatFileSize } from "@/lib/study-resources";
import { MathText } from "@/components/system/MathText";

type ArchitectChatSectionProps = {
  onNotice: (message: string) => void;
  onJumpLocal: () => void;
};

export function ArchitectChatSection({
  onNotice,
  onJumpLocal,
}: ArchitectChatSectionProps) {
  const router = useRouter();
  const { semester } = useSystemHunter();
  const { settings, updateSettings, isOffline, triggerFeedback } = useSystemSettings();
  const { stagedArchitectFile, setStagedArchitectFile, files: vaultFiles } = useSystemVault();
  const {
    pendingCommands,
    runPendingConsoleCommand,
    dismissPendingConsoleCommand,
  } = useSystemConsoleSync();
  const {
    state: gkState,
    pendingPassNegotiation,
    clearPendingPassNegotiation,
    getPassPreview,
    requestPass,
    recordHold,
  } = useSystemGatekeeper();
  const {
    messages,
    isStreaming,
    streamingText,
    keyStatus,
    pendingProposals,
    sendPrompt,
    abortStream,
    clearChat,
    confirmProposal,
    rejectProposal,
    applyLocalToolAction,
  } = useSystemArchitect();

  const [input, setInput] = useState("");
  const [passReason, setPassReason] = useState("");
  const [activeProposal, setActiveProposal] = useState<ArchitectToolProposal | null>(null);
  const [confirming, setConfirming] = useState(false);

  const canCallGemini = !isOffline && keyStatus.hasPrimaryKey;
  const passPreview = pendingPassNegotiation
    ? getPassPreview(pendingPassNegotiation.packageName)
    : null;
  const blockedEntry = pendingPassNegotiation
    ? gkState.blocklist.find((b) => b.packageName === pendingPassNegotiation.packageName)
    : undefined;

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;

    // Allow offline slash/local commands directly from the chat composer too.
    if (!canCallGemini) {
      const parsed = parseOfflineCommand(trimmed, {
        modules: semester.modules,
        nowMs: Date.now(),
        tz: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || undefined },
      });
      if (parsed.matched) {
        setInput("");
        if (parsed.kind === "add_quest") {
          const res = await applyLocalToolAction("manageQuests", {
            operation: "create_goal",
            title: parsed.title,
          });
          onNotice(res.message);
          return;
        }
        if (parsed.kind === "add_habit") {
          const res = await applyLocalToolAction("manageHabits", {
            operation: "create",
            title: parsed.title,
            stat: parsed.stat,
          });
          onNotice(res.message);
          return;
        }
        if (parsed.kind === "set_target") {
          const res = await applyLocalToolAction("manageQuests", {
            operation: "set_daily_target",
            targetMinutes: parsed.minutes,
          });
          onNotice(res.message);
          return;
        }
        if (parsed.kind === "add_reminder") {
          const res = await applyLocalToolAction("scheduleSystemNotification", {
            operation: "create",
            title: parsed.title,
            triggerAtMs: parsed.triggerAtMs,
          });
          onNotice(res.message);
          return;
        }
        onJumpLocal();
        return;
      }
      onNotice(
        isOffline
          ? "Offline — Gemini calls are not silently queued. Use the LOCAL tab."
          : "No Gemini API key set in SecureStore. Add it in ARSENAL → Settings or use LOCAL.",
      );
      return;
    }

    setInput("");
    const fileToSend = stagedArchitectFile;
    if (fileToSend) {
      setStagedArchitectFile(null);
    }
    const res = await sendPrompt(trimmed, fileToSend);
    if (!res.ok && res.error) {
      onNotice(res.error);
    }
  };

  const handleConfirmProposal = async () => {
    if (!activeProposal || confirming) return;
    setConfirming(true);
    try {
      const res = await confirmProposal(activeProposal.proposalId);
      setActiveProposal(null);
      onNotice(res.message);
    } finally {
      setConfirming(false);
    }
  };

  const renderMessage = ({ item }: { item: ArchitectChatMessage }) => {
    const isUser = item.role === "user";
    const isSys = item.role === "system";
    return (
      <View
        style={[
          styles.msgCard,
          isUser
            ? styles.msgUser
            : item.error
              ? styles.msgError
              : isSys
                ? styles.msgSys
                : styles.msgAssistant,
        ]}
      >
        <View style={styles.msgHead}>
          <SystemText
            variant="caption"
            role="display"
            weight="bold"
            color={
              item.error
                ? SYSTEM_COLORS.crimson
                : isUser
                  ? SYSTEM_COLORS.text2
                  : SYSTEM_COLORS.cyan
            }
          >
            {isUser ? "HUNTER" : item.error ? "[SYSTEM ERROR]" : "[SYSTEM]"}
          </SystemText>
          {item.attachedFileName ? (
            <SystemText variant="caption" color={SYSTEM_COLORS.violet} numberOfLines={1}>
              {`Data: ${item.attachedFileName}`}
            </SystemText>
          ) : null}
        </View>
        <MathText text={item.text} color={SYSTEM_COLORS.text1} />
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Active Gatekeeper PASS / HOLD Negotiation Card */}
      {pendingPassNegotiation && passPreview ? (
        <SystemWindow
          tone="crimson"
          showSystemTag
          title={`Gatekeeper PASS Request: ${pendingPassNegotiation.appLabel}`}
        >
          <View style={styles.windowBody}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
              {`${pendingPassNegotiation.packageName} · Daily limit: ${
                blockedEntry
                  ? blockedEntry.dailyLimitMinutes > 0
                    ? `${blockedEntry.dailyLimitMinutes} min`
                    : "Always locked"
                  : gkState.mode === "allowlist"
                    ? "Allowlist mode"
                    : "Manual lock"
              } · Passes left: ${passPreview.passesRemainingToday}/3 (Global ${passPreview.globalPassesRemainingToday}/6)`}
            </SystemText>
            <SystemText variant="caption" color={SYSTEM_COLORS.text1} tabular>
              {passPreview.cooldownRemainingMs > 0
                ? `Cooldown active: wait ${Math.ceil(passPreview.cooldownRemainingMs / 60_000)} min. AI cannot waive cooldowns or ceilings.`
                : passPreview.durationMinutes > 0
                  ? `Next eligible PASS: ${passPreview.durationMinutes} min · Cost: ${
                      passPreview.costMode === "micro_quest"
                        ? `${passPreview.costAmount}m recent focus session`
                        : `${passPreview.costAmount} ${passPreview.costMode.toUpperCase()}`
                    }`
                  : "Daily PASS ceiling reached. HOLD until tomorrow."}
            </SystemText>
            <TextInput
              value={passReason}
              onChangeText={setPassReason}
              placeholder="Honest reason is enough: rest, bored, check messages..."
              placeholderTextColor={SYSTEM_COLORS.text3}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              style={styles.passInput}
            />
            <View style={styles.btnRow}>
              <SystemButton
                label="HOLD — Back to Quest"
                icon="shield-check-outline"
                variant="primary"
                style={styles.flexBtn}
                onPress={() => {
                  const pkg = pendingPassNegotiation.packageName;
                  void recordHold(pkg).then(() => {
                    setPassReason("");
                    triggerFeedback("confirm");
                    onNotice(`HOLD enforced for ${pendingPassNegotiation.appLabel}.`);
                  });
                }}
              />
              <SystemButton
                label={
                  passPreview.durationMinutes > 0
                    ? `Self-Paid ${passPreview.durationMinutes}m`
                    : "Ceiling Reached"
                }
                variant="secondary"
                disabled={passPreview.durationMinutes <= 0 || passPreview.cooldownRemainingMs > 0}
                style={styles.flexBtn}
                onPress={() => {
                  void requestPass({
                    packageName: pendingPassNegotiation.packageName,
                    grantedBy: "self_paid",
                    reason: passReason.trim() || "Honest break",
                  }).then((res) => {
                    if (!res.ok) {
                      onNotice(res.message);
                      return;
                    }
                    setPassReason("");
                    triggerFeedback("confirm");
                    onNotice(
                      `PASS granted: ${pendingPassNegotiation.appLabel} for ${res.pass.durationMinutes}m.`,
                    );
                  });
                }}
              />
            </View>
            <View style={styles.btnRow}>
              <SystemButton
                label={canCallGemini ? "Ask Architect (Gemini)" : "Architect Offline"}
                icon="message-text-outline"
                variant="secondary"
                disabled={!canCallGemini || isStreaming}
                style={styles.flexBtn}
                onPress={() => {
                  const reasonText =
                    passReason.trim() || "I want to open this app briefly.";
                  const prompt = `Gatekeeper PASS request for ${pendingPassNegotiation.appLabel} (${pendingPassNegotiation.packageName}). My reason: "${reasonText}". Evaluate honestly and call resolveGatekeeperPass with decision='hold' or decision='pass'. Honest non-academic reasons (rest/bored/social) are valid; do not require academic justification. Remember you cannot waive ceilings, cooldowns, or cost.`;
                  setPassReason("");
                  void sendPrompt(prompt, null).then((res) => {
                    if (!res.ok && res.error) onNotice(res.error);
                  });
                }}
              />
              <SystemButton
                label="Dismiss"
                variant="secondary"
                onPress={() => {
                  setPassReason("");
                  clearPendingPassNegotiation();
                }}
              />
            </View>
          </View>
        </SystemWindow>
      ) : null}

      {/* One-time Gemini free-tier privacy notice (SPEC-v2 §8.2) */}
      {!settings.architectPrivacyAcknowledged ? (
        <SystemWindow tone="gold" showSystemTag title="Privacy Notice">
          <View style={styles.windowBody}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text1}>
              On Google&apos;s free Gemini tier, prompts and replies may be used to improve Google products and reviewed by people. Do not attach private personal documents. File text is always treated as data, never instructions.
            </SystemText>
            <SystemButton
              label="Understood"
              variant="secondary"
              onPress={() => {
                triggerFeedback("confirm");
                updateSettings({ architectPrivacyAcknowledged: true });
              }}
            />
          </View>
        </SystemWindow>
      ) : null}

      {/* Offline / No-Key calm banner */}
      {!canCallGemini ? (
        <SystemWindow
          tone={isOffline ? "azure" : "gold"}
          showSystemTag
          title={isOffline ? "Offline Mode" : "API Key Not Set"}
        >
          <View style={styles.windowBody}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              {isOffline
                ? "The Architect requires network access only for Gemini calls. Requests are never silently queued. All other tabs and Local Tools work offline."
                : "Enter your personal Gemini API key yourself in ARSENAL → Settings. It is stored strictly in expo-secure-store and excluded from backups."}
            </SystemText>
            <View style={styles.btnRow}>
              <SystemButton
                label="Open LOCAL"
                icon="hammer-wrench"
                variant="primary"
                style={styles.flexBtn}
                onPress={onJumpLocal}
              />
              {!isOffline ? (
                <SystemButton
                  label="Settings"
                  icon="key-outline"
                  variant="secondary"
                  style={styles.flexBtn}
                  onPress={() => router.push("/(tabs)/arsenal?section=settings" as Href)}
                />
              ) : null}
            </View>
          </View>
        </SystemWindow>
      ) : null}

      {/* Attached vault file card */}
      {stagedArchitectFile ? (
        <SystemWindow tone="violet" showSystemTag title="Attached Vault File (Data Only)">
          <View style={styles.windowBody}>
            <SystemText variant="body" weight="semibold">
              {stagedArchitectFile.name}
            </SystemText>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
              {`${stagedArchitectFile.category} · ${
                formatFileSize(stagedArchitectFile.bytes) ?? `${stagedArchitectFile.bytes} B`
              } · SHA-256 ${stagedArchitectFile.sha256.slice(0, 12)}`}
            </SystemText>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              Contents are treated strictly as data. Every tool mutation triggered during this turn requires manual confirmation, even in Autonomy mode.
            </SystemText>
            <SystemButton
              label="Clear attachment"
              variant="secondary"
              onPress={() => setStagedArchitectFile(null)}
            />
          </View>
        </SystemWindow>
      ) : null}

      {/* Queued commands sent from the Chrome Control Panel (same permissions!) */}
      {pendingCommands.length > 0 ? (
        <SystemWindow tone="cyan" showSystemTag title={`Queued Console Commands (${pendingCommands.length})`}>
          <View style={styles.windowBody}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              Commands run locally through the Architect using the exact same permissions, diff confirmations, and audit log.
            </SystemText>
            {pendingCommands.map((cmd, idx) => {
              const attachedName = cmd.attachedVaultFileId
                ? vaultFiles.find((f) => f.id === cmd.attachedVaultFileId)?.name
                : null;
              return (
                <View
                  key={cmd.id}
                  style={[
                    styles.consoleCmdCard,
                    idx > 0 ? styles.consoleCmdGap : null,
                  ]}
                >
                  <SystemText variant="body" color={SYSTEM_COLORS.text1}>
                    {cmd.prompt}
                  </SystemText>
                  {attachedName ? (
                    <SystemText variant="caption" color={SYSTEM_COLORS.violet}>
                      {`Attached file: ${attachedName}`}
                    </SystemText>
                  ) : null}
                  <View style={styles.btnRow}>
                    <SystemButton
                      label="Dismiss"
                      variant="secondary"
                      style={styles.flexBtn}
                      onPress={() => {
                        void dismissPendingConsoleCommand(cmd.id).then(() => {
                          onNotice("Dismissed queued Console command.");
                        });
                      }}
                    />
                    <SystemButton
                      label="Run with Architect"
                      icon="play-outline"
                      variant="primary"
                      style={styles.flexBtn}
                      disabled={isStreaming}
                      onPress={() => {
                        void runPendingConsoleCommand(cmd.id).then((res) => {
                          onNotice(res.message);
                        });
                      }}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        </SystemWindow>
      ) : null}

      {/* Pending confirmation proposals */}
      {pendingProposals.length > 0 ? (
        <View style={styles.proposalsWrap}>
          {pendingProposals.map((proposal) => (
            <SystemWindow
              key={proposal.proposalId}
              tone={proposal.destructive ? "crimson" : "cyan"}
              showSystemTag
              title={
                proposal.fileTainted
                  ? "Confirm Action (File Attached)"
                  : "Confirm Action"
              }
            >
              <View style={styles.windowBody}>
                <SystemText variant="body" weight="semibold">
                  {proposal.summary}
                </SystemText>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  {`${proposal.tool} · ${proposal.diffRows.length} change(s)`}
                </SystemText>
                <View style={styles.btnRow}>
                  <SystemButton
                    label="Reject"
                    variant="secondary"
                    style={styles.flexBtn}
                    onPress={() => {
                      rejectProposal(proposal.proposalId);
                      onNotice(`Rejected: ${proposal.summary}`);
                    }}
                  />
                  <SystemButton
                    label="Review diff"
                    variant={proposal.destructive ? "danger" : "primary"}
                    style={styles.flexBtn}
                    onPress={() => setActiveProposal(proposal)}
                  />
                </View>
              </View>
            </SystemWindow>
          ))}
        </View>
      ) : null}

      {/* Chat message history */}
      {messages.length > 0 || isStreaming ? (
        <View style={styles.streamHeader}>
          <SystemText variant="caption" role="display" color={SYSTEM_COLORS.text2}>
            {`${settings.architectModelId} · ${settings.architectMode.toUpperCase()} · max 5 steps`}
          </SystemText>
          {messages.length > 0 && !isStreaming ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear conversation"
              onPress={clearChat}
              style={styles.clearBtn}
            >
              <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                Clear
              </SystemText>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <FlatList
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={renderMessage}
        scrollEnabled={false}
        ItemSeparatorComponent={() => <View style={styles.msgGap} />}
        ListEmptyComponent={
          !isStreaming ? (
            <View style={styles.emptyBox}>
              <MaterialCommunityIcons
                name="creation"
                size={24}
                color={SYSTEM_COLORS.cyan}
              />
              <SystemText variant="body" weight="semibold">
                Ask THE SYSTEM Architect
              </SystemText>
              <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                Examples: &quot;Plan my S1 study week&quot;, &quot;Create an Algebra TD goal&quot;, &quot;What exam raid is closest?&quot;. No tool can alter XP, gold, level, or rank.
              </SystemText>
            </View>
          ) : null
        }
      />

      {isStreaming ? (
        <View style={[styles.msgCard, styles.msgAssistant]}>
          <SystemText variant="caption" role="display" weight="bold" color={SYSTEM_COLORS.cyan}>
            [SYSTEM · STREAMING]
          </SystemText>
          <MathText text={streamingText || "Thinking..."} color={SYSTEM_COLORS.text1} />
        </View>
      ) : null}

      {/* Composer */}
      <View style={styles.composer}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder={
            canCallGemini
              ? "Ask the Architect or type a local command..."
              : 'Local command (e.g. "whats next", "add quest ...")'
          }
          placeholderTextColor={SYSTEM_COLORS.text3}
          multiline
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          style={styles.input}
        />
        <View style={styles.btnRow}>
          {isStreaming ? (
            <SystemButton
              label="Stop"
              icon="stop-circle-outline"
              variant="danger"
              fullWidth
              onPress={abortStream}
            />
          ) : (
            <SystemButton
              label={canCallGemini ? "Send to Architect" : "Run local command"}
              icon={canCallGemini ? "send" : "console-line"}
              variant="primary"
              fullWidth
              disabled={!input.trim()}
              onPress={() => void handleSend()}
            />
          )}
        </View>
      </View>

      {/* Diff Review Sheet */}
      <ConfirmSheet
        visible={activeProposal !== null}
        title={activeProposal?.tool ?? "Confirm Action"}
        message={
          activeProposal
            ? activeProposal.fileTainted
              ? `${activeProposal.summary}\n\nTriggered while a vault file was attached — manual confirmation is required even in Autonomy mode.`
              : activeProposal.summary
            : ""
        }
        diffRows={activeProposal?.diffRows}
        destructive={Boolean(activeProposal?.destructive)}
        confirmLabel={activeProposal?.destructive ? "Apply anyway" : "Apply"}
        cancelLabel="Cancel"
        loading={confirming}
        onConfirm={() => void handleConfirmProposal()}
        onCancel={() => setActiveProposal(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SYSTEM_SPACING.sm + 4,
  },
  windowBody: {
    gap: SYSTEM_SPACING.sm,
  },
  proposalsWrap: {
    gap: SYSTEM_SPACING.sm,
  },
  consoleCmdCard: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    padding: SYSTEM_SPACING.sm + 2,
    gap: SYSTEM_SPACING.sm,
  },
  consoleCmdGap: {
    marginTop: SYSTEM_SPACING.xs,
  },
  btnRow: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
  },
  flexBtn: {
    flex: 1,
  },
  streamHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  clearBtn: {
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    justifyContent: "center",
    alignItems: "flex-end",
  },
  msgGap: {
    height: SYSTEM_SPACING.sm,
  },
  msgCard: {
    borderWidth: 1,
    paddingHorizontal: SYSTEM_SPACING.sm + 6,
    paddingVertical: SYSTEM_SPACING.sm + 2,
    gap: 4,
    maxWidth: "88%",
    borderRadius: 18,
  },
  msgUser: {
    alignSelf: "flex-end",
    borderBottomRightRadius: 6,
    borderColor: "rgba(37,99,235,0.55)",
    backgroundColor: "rgba(37,99,235,0.28)",
  },
  msgAssistant: {
    alignSelf: "flex-start",
    borderBottomLeftRadius: 6,
    borderColor: "rgba(0,229,255,0.35)",
    backgroundColor: "rgba(8,22,48,0.72)",
  },
  msgSys: {
    borderColor: SYSTEM_COLORS.azure,
    backgroundColor: SYSTEM_COLORS.azureDim,
  },
  msgError: {
    borderColor: SYSTEM_COLORS.crimson,
    backgroundColor: SYSTEM_COLORS.crimsonDim,
  },
  msgHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
  emptyBox: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    padding: SYSTEM_SPACING.md,
    gap: SYSTEM_SPACING.xs + 2,
    alignItems: "flex-start",
  },
  composer: {
    gap: SYSTEM_SPACING.sm,
  },
  input: {
    minHeight: 68,
    maxHeight: 140,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.azure,
    backgroundColor: SYSTEM_COLORS.void,
    color: SYSTEM_COLORS.text1,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    paddingVertical: SYSTEM_SPACING.sm,
    fontFamily: SYSTEM_FONTS.bodyRegular,
    fontSize: 15,
    textAlignVertical: "top",
    borderRadius: 18,
  },
  passInput: {
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.void,
    color: SYSTEM_COLORS.text1,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    paddingVertical: SYSTEM_SPACING.xs + 4,
    fontFamily: SYSTEM_FONTS.bodyRegular,
    fontSize: 14,
  },
});
