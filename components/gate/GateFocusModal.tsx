import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React from "react";
import { Modal, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import type {
  GateCompleteOutcome,
  StrictModeFailureInfo,
} from "@/app/context/system-hunter-context";
import {
  RewardCard,
  SystemButton,
  SystemText,
  SystemWindow,
} from "@/components/system";
import { SYSTEM_COLORS, SYSTEM_SPACING } from "@/constants/system-tokens";
import { computeLevelState, TIME_CONSTANTS } from "@/lib/balance";
import { ENEMY_CATALOG_BY_ID } from "@/lib/catalog";
import type { ActiveGateState } from "@/lib/save-schema";
import { GateBattleView } from "./GateBattleView";
import { GateSetupView, type GateSetupPreset } from "./GateSetupView";

export type GateModalMode = "setup" | "active" | "reward" | "failed";

type GateFocusModalProps = {
  visible: boolean;
  mode: GateModalMode;
  preset: GateSetupPreset | null;
  activeGate: ActiveGateState | null;
  autoCompleteOnMount: boolean;
  rewardOutcome: GateCompleteOutcome | null;
  failureInfo: StrictModeFailureInfo | null;
  onStartGate: GateSetupViewPropsOnStart;
  onGateOutcome: (outcome: GateCompleteOutcome) => void;
  onClose: () => void;
};

type GateSetupViewPropsOnStart = React.ComponentProps<typeof GateSetupView>["onStart"];

export function GateFocusModal({
  visible,
  mode,
  preset,
  activeGate,
  autoCompleteOnMount,
  rewardOutcome,
  failureInfo,
  onStartGate,
  onGateOutcome,
  onClose,
}: GateFocusModalProps) {
  return (
    <Modal
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
        {mode === "setup" ? (
          <GateSetupView
            preset={preset}
            onStart={onStartGate}
            onCancel={onClose}
          />
        ) : null}

        {mode === "active" && activeGate ? (
          <GateBattleView
            gate={activeGate}
            modalVisible={visible}
            autoCompleteOnMount={autoCompleteOnMount}
            onOutcome={onGateOutcome}
            onDismissToBackground={onClose}
          />
        ) : null}

        {mode === "active" && !activeGate ? (
          <View style={styles.centerContent}>
            <SystemWindow tone="cyan" showSystemTag title="Gate Cleared" animateOnMount>
              <View style={styles.failBody}>
                <SystemText variant="body" color={SYSTEM_COLORS.text2}>
                  Gate complete. Rewards have been applied to your status.
                </SystemText>
                <SystemButton label="Return" variant="primary" fullWidth onPress={onClose} />
              </View>
            </SystemWindow>
          </View>
        ) : null}

        {mode === "reward" && rewardOutcome ? (
          <ScrollView contentContainerStyle={styles.centerContent}>
            {rewardOutcome.ok ? (
              <View style={styles.rewardStack}>
                <RewardCard
                  title={
                    rewardOutcome.mode === "complete"
                      ? "Gate Cleared"
                      : "Retreated from Gate"
                  }
                  subtitle={
                    rewardOutcome.mode === "complete"
                      ? `${rewardOutcome.studiedMinutes} min completed · Full gate bonus applied`
                      : `${rewardOutcome.studiedMinutes} min credited · No gate bonus`
                  }
                  xpEarned={rewardOutcome.xpGrant.xpGranted}
                  goldEarned={rewardOutcome.goldBreakdown.totalGold}
                  statXpEarned={rewardOutcome.statXpAwarded}
                  levelProgress={{
                    level: rewardOutcome.xpGrant.newLevel,
                    rank: rewardOutcome.xpGrant.newRank,
                    xpIntoLevel:
                      rewardOutcome.save.player.totalXP -
                      rewardOutcome.xpGrant.save.player.totalXP +
                      rewardOutcome.xpGrant.xpGranted >=
                      0
                        ? computeSimpleLevelInto(rewardOutcome.save.player.totalXP)
                        : 0,
                    xpForNextLevel: computeSimpleLevelNext(
                      rewardOutcome.save.player.level,
                    ),
                    leveledUp: rewardOutcome.xpGrant.levelsGained > 0,
                  }}
                  actionLabel="Return"
                  onAction={onClose}
                  animateOnMount
                />

                {rewardOutcome.penaltyResolved ? (
                  <SystemWindow tone="emerald" showSystemTag title="Penalty Resolved">
                    <SystemText variant="body" color={SYSTEM_COLORS.text2}>
                      Penalty Survival Quest cleared. Your XP and levels remained untouched.
                    </SystemText>
                  </SystemWindow>
                ) : null}

                {rewardOutcome.clearedRaidTitles.length > 0 ? (
                  <SystemWindow tone="gold" showSystemTag title="Boss Raid Cleared">
                    <SystemText variant="body" color={SYSTEM_COLORS.text2}>
                      {`${rewardOutcome.clearedRaidTitles.join(", ")} defeated! +${rewardOutcome.raidGoldAwarded} gold and trophy awarded.`}
                    </SystemText>
                  </SystemWindow>
                ) : null}
              </View>
            ) : (
              <RewardCard
                title="Gate Action Rejected"
                errorMessage={rewardOutcome.error}
                actionLabel="Return"
                onAction={onClose}
              />
            )}
          </ScrollView>
        ) : null}

        {mode === "failed" && failureInfo ? (
          <View style={styles.centerContent}>
            <SystemWindow tone="crimson" showSystemTag title="Strict Mode Failed" animateOnMount>
              <View style={styles.failBody}>
                <View style={styles.failHead}>
                  <MaterialCommunityIcons
                    name="shield-remove-outline"
                    size={28}
                    color={SYSTEM_COLORS.crimson}
                  />
                  <SystemText variant="heading" weight="bold" color={SYSTEM_COLORS.crimson}>
                    {ENEMY_CATALOG_BY_ID[failureInfo.gate.enemyId].name}
                  </SystemText>
                </View>
                <SystemText variant="body" color={SYSTEM_COLORS.text2}>
                  {`You left the app for ${Math.ceil(failureInfo.awayMs / 1000)} s (limit: 60 s in Strict Mode). This gate awarded 0 XP and 0 gold.`}
                </SystemText>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                  {`Subject: ${failureInfo.gate.subject} · Target: ${Math.round(failureInfo.gate.durationMs / TIME_CONSTANTS.msPerMinute)} min. No existing XP or levels were lost.`}
                </SystemText>
                <SystemButton
                  label="Return"
                  variant="danger"
                  fullWidth
                  onPress={onClose}
                />
              </View>
            </SystemWindow>
          </View>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

function computeSimpleLevelInto(totalXP: number): number {
  return computeLevelState(totalXP).xpIntoLevel;
}

function computeSimpleLevelNext(level: number): number {
  return computeLevelState(
    Math.max(0, 25 * (Math.max(1, level) - 1) * (Math.max(1, level) + 2)),
  ).xpForNextLevel;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.void,
  },
  centerContent: {
    flexGrow: 1,
    justifyContent: "center",
    padding: SYSTEM_SPACING.md,
  },
  rewardStack: {
    gap: SYSTEM_SPACING.md,
  },
  failBody: {
    gap: SYSTEM_SPACING.md,
  },
  failHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
});
