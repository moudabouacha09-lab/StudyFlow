import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { SYSTEM_COLORS, SYSTEM_SPACING } from "@/constants/system-tokens";
import type { CoreStatKey } from "@/lib/save-schema";
import { Sprite } from "./Sprite";
import { StatBar } from "./StatBar";
import { SystemButton } from "./SystemButton";
import { SystemText } from "./SystemText";
import { SystemWindow } from "./SystemWindow";

export type RewardCardProps = {
  title: string;
  subtitle?: string;
  xpEarned?: number;
  goldEarned?: number;
  statXpEarned?: Partial<Record<CoreStatKey, number>>;
  levelProgress?: {
    level: number;
    rank: string;
    xpIntoLevel: number;
    xpForNextLevel: number;
    leveledUp?: boolean;
  };
  errorMessage?: string;
  actionLabel?: string;
  onAction?: () => void;
  animateOnMount?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function RewardCard({
  title,
  subtitle,
  xpEarned = 0,
  goldEarned = 0,
  statXpEarned,
  levelProgress,
  errorMessage,
  actionLabel = "Continue",
  onAction,
  animateOnMount = false,
  style,
  testID,
}: RewardCardProps) {
  const statEntries = statXpEarned
    ? (Object.entries(statXpEarned) as [CoreStatKey, number][]).filter(
        ([, val]) => typeof val === "number" && val > 0,
      )
    : [];
  const isEmpty = !errorMessage && xpEarned === 0 && goldEarned === 0 && statEntries.length === 0;
  const tone = errorMessage
    ? "crimson"
    : levelProgress?.leveledUp
      ? "gold"
      : "cyan";

  return (
    <SystemWindow
      testID={testID}
      tone={tone}
      showSystemTag
      systemTagLabel="[SYSTEM]"
      animateOnMount={animateOnMount}
      playOpenSound={animateOnMount && !levelProgress?.leveledUp}
      style={style}
    >
      <View style={styles.container}>
        <SystemText variant="title" weight="bold">
          {title}
        </SystemText>
        {subtitle ? (
          <SystemText variant="body" color={SYSTEM_COLORS.text2}>
            {subtitle}
          </SystemText>
        ) : null}

        {errorMessage ? (
          <View style={styles.noticeRow}>
            <MaterialCommunityIcons
              name="alert-circle-outline"
              size={18}
              color={SYSTEM_COLORS.crimson}
            />
            <SystemText variant="body" color={SYSTEM_COLORS.crimson} style={styles.flexText}>
              {errorMessage}
            </SystemText>
          </View>
        ) : isEmpty ? (
          <View style={styles.noticeRow}>
            <MaterialCommunityIcons
              name="information-outline"
              size={18}
              color={SYSTEM_COLORS.text2}
            />
            <SystemText variant="body" color={SYSTEM_COLORS.text2} style={styles.flexText}>
              No rewards recorded for this action.
            </SystemText>
          </View>
        ) : (
          <View style={styles.metricsRow}>
            <View style={styles.metricCell}>
              <MaterialCommunityIcons name="flash-outline" size={20} color={SYSTEM_COLORS.cyan} />
              <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                XP
              </SystemText>
              <SystemText
                variant="heading"
                weight="bold"
                color={SYSTEM_COLORS.cyan}
                tabular
              >
                {`+${xpEarned.toLocaleString()}`}
              </SystemText>
            </View>

            <View style={styles.metricDivider} />

            <View style={styles.metricCell}>
              <Sprite spriteKey="coin" size={22} accessibilityLabel="Gold" />
              <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                GOLD
              </SystemText>
              <SystemText
                variant="heading"
                weight="bold"
                color={SYSTEM_COLORS.gold}
                tabular
              >
                {`+${goldEarned.toLocaleString()}`}
              </SystemText>
            </View>
          </View>
        )}

        {statEntries.length > 0 ? (
          <View style={styles.statPills}>
            {statEntries.map(([stat, amount]) => (
              <View key={stat} style={styles.statPill}>
                <SystemText
                  variant="caption"
                  role="display"
                  weight="bold"
                  color={SYSTEM_COLORS.text1}
                  tabular
                >
                  {`${stat} +${amount}`}
                </SystemText>
              </View>
            ))}
          </View>
        ) : null}

        {levelProgress ? (
          <View style={styles.progressBlock}>
            {levelProgress.leveledUp ? (
              <View style={styles.levelUpRow}>
                <MaterialCommunityIcons name="arrow-up-bold-circle" size={18} color={SYSTEM_COLORS.emerald} />
                <SystemText variant="caption" role="display" weight="bold" color={SYSTEM_COLORS.emerald}>
                  {`LEVEL UP · RANK ${levelProgress.rank} · LV ${levelProgress.level}`}
                </SystemText>
              </View>
            ) : null}
            <StatBar
              label={`LV ${levelProgress.level} · RANK ${levelProgress.rank}`}
              current={levelProgress.xpIntoLevel}
              max={levelProgress.xpForNextLevel}
              unit="XP"
              tone="cyan"
            />
          </View>
        ) : null}

        {onAction ? (
          <SystemButton
            label={actionLabel}
            onPress={onAction}
            variant={errorMessage ? "danger" : "primary"}
            fullWidth
          />
        ) : null}
      </View>
    </SystemWindow>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SYSTEM_SPACING.md,
  },
  noticeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    paddingVertical: SYSTEM_SPACING.sm,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
  },
  flexText: {
    flex: 1,
  },
  metricsRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    paddingVertical: SYSTEM_SPACING.sm + 4,
  },
  metricCell: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  metricDivider: {
    width: 1,
    alignSelf: "stretch",
    backgroundColor: SYSTEM_COLORS.divider,
  },
  statPills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SYSTEM_SPACING.sm,
  },
  statPill: {
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.azure,
    backgroundColor: SYSTEM_COLORS.abyss,
    paddingHorizontal: SYSTEM_SPACING.sm + 2,
    paddingVertical: 4,
  },
  progressBlock: {
    gap: SYSTEM_SPACING.xs + 2,
  },
  levelUpRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
});
