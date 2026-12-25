import { useRouter } from "expo-router";
import React, { useState } from "react";
import { ScrollView, StyleSheet, Switch, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useSystemSettings } from "@/app/context/system-settings-context";
import { useSystemVfx } from "@/app/context/system-vfx-context";
import {
  Banner,
  ConfirmSheet,
  ItemSlot,
  ItemSlotGrid,
  RewardCard,
  Sprite,
  StatBar,
  StateView,
  SystemButton,
  SystemText,
  SystemWindow,
} from "@/components/system";
import { DEFAULT_SYSTEM_SETTINGS } from "@/lib/settings-model";
import {
  MIN_TOUCH_TARGET,
  SYSTEM_COLORS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";

const SWATCHES: { name: string; hex: string }[] = [
  { name: "void", hex: SYSTEM_COLORS.void },
  { name: "abyss", hex: SYSTEM_COLORS.abyss },
  { name: "cyan", hex: SYSTEM_COLORS.cyan },
  { name: "azure", hex: SYSTEM_COLORS.azure },
  { name: "violet", hex: SYSTEM_COLORS.violet },
  { name: "crimson", hex: SYSTEM_COLORS.crimson },
  { name: "gold", hex: SYSTEM_COLORS.gold },
  { name: "emerald", hex: SYSTEM_COLORS.emerald },
  { name: "text1", hex: SYSTEM_COLORS.text1 },
  { name: "text2", hex: SYSTEM_COLORS.text2 },
  { name: "text3", hex: SYSTEM_COLORS.text3 },
];

export default function ComponentGalleryScreen() {
  const router = useRouter();
  const { settings, updateSettings, effectiveReduceMotion } = useSystemSettings();
  const { enqueueVfx, queuedCount } = useSystemVfx();
  const [windowKey, setWindowKey] = useState(0);
  const [floatKey, setFloatKey] = useState(0);
  const [confirmMode, setConfirmMode] = useState<"none" | "standard" | "danger">("none");

  return (
    <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <SystemButton
            label="Back"
            icon="arrow-left"
            variant="secondary"
            onPress={() => router.back()}
          />
          <SystemText variant="heading" weight="bold">
            COMPONENT GALLERY
          </SystemText>
        </View>

        {/* Runtime flags */}
        <SystemWindow tone="azure" title="Runtime Flags">
          <View style={styles.flags}>
            <View style={styles.flagRow}>
              <SystemText variant="body">Ultra Battery Saver</SystemText>
              <Switch
                value={settings.ultraBatterySaver}
                onValueChange={(next) => updateSettings({ ultraBatterySaver: next })}
                trackColor={{ false: SYSTEM_COLORS.abyss, true: SYSTEM_COLORS.cyanDim }}
                thumbColor={settings.ultraBatterySaver ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
              />
            </View>
            <View style={styles.flagRow}>
              <SystemText variant="body">Reduce Motion</SystemText>
              <Switch
                value={settings.reduceMotion}
                onValueChange={(next) => updateSettings({ reduceMotion: next })}
                trackColor={{ false: SYSTEM_COLORS.abyss, true: SYSTEM_COLORS.cyanDim }}
                thumbColor={settings.reduceMotion ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
              />
            </View>
            <View style={styles.flagRow}>
              <SystemText variant="body">Sound Enabled</SystemText>
              <Switch
                value={settings.soundEnabled && settings.sfxVolume > 0}
                onValueChange={(next) =>
                  updateSettings(
                    next
                      ? {
                          soundEnabled: true,
                          sfxVolume:
                            settings.sfxVolume > 0
                              ? settings.sfxVolume
                              : DEFAULT_SYSTEM_SETTINGS.sfxVolume,
                        }
                      : { soundEnabled: false },
                  )
                }
                trackColor={{ false: SYSTEM_COLORS.abyss, true: SYSTEM_COLORS.cyanDim }}
                thumbColor={settings.soundEnabled ? SYSTEM_COLORS.cyan : SYSTEM_COLORS.text2}
              />
            </View>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              {`effectiveReduceMotion = ${String(effectiveReduceMotion)}`}
            </SystemText>
          </View>
        </SystemWindow>

        {/* Tokens & Typography */}
        <SystemWindow tone="cyan" title="Tokens & Type Scale">
          <View style={styles.swatchGrid}>
            {SWATCHES.map((s) => (
              <View key={s.name} style={styles.swatchItem}>
                <View style={[styles.swatchDot, { backgroundColor: s.hex }]} />
                <SystemText variant="caption" color={SYSTEM_COLORS.text1}>
                  {s.name}
                </SystemText>
                <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
                  {s.hex}
                </SystemText>
              </View>
            ))}
          </View>
          <View style={styles.typeStack}>
            <SystemText variant="hero" tabular>40 · 01:45:00</SystemText>
            <SystemText variant="title">24 · Title Chakra Petch</SystemText>
            <SystemText variant="heading">18 · Heading Chakra Petch</SystemText>
            <SystemText variant="body">15 · Body IBM Plex Sans reading copy.</SystemText>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              13 · Caption secondary metadata
            </SystemText>
            <SystemText variant="heading">
              النظام جاهز · التحليل 1
            </SystemText>
          </View>
        </SystemWindow>

        {/* SystemWindow tones & unfold */}
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <SystemText variant="heading" weight="bold">
              SystemWindow
            </SystemText>
            <SystemButton
              label="Replay Unfold"
              variant="ghost"
              onPress={() => setWindowKey((k) => k + 1)}
            />
          </View>
          <SystemWindow key={`w-${windowKey}`} tone="cyan" showSystemTag animateOnMount title="Cyan System Message">
            <SystemText variant="body" color={SYSTEM_COLORS.text2}>
              Opposite 12px chamfers, 1px hairline border, corner L-brackets, no BlurView.
            </SystemText>
          </SystemWindow>
          <SystemWindow tone="violet" title="Violet Shadow Window">
            <SystemText variant="body" color={SYSTEM_COLORS.text2}>
              Reserved for shadow army entries and ARISE moments.
            </SystemText>
          </SystemWindow>
          <SystemWindow tone="crimson" showSystemTag title="Crimson Warning Window">
            <SystemText variant="body" color={SYSTEM_COLORS.text2}>
              Danger, Red Gate, and penalty states.
            </SystemText>
          </SystemWindow>
        </View>

        {/* SystemButton */}
        <View style={styles.section}>
          <SystemText variant="heading" weight="bold">
            SystemButton
          </SystemText>
          <View style={styles.buttonStack}>
            <SystemButton label="Enter gate" icon="door-open" variant="primary" fullWidth onPress={() => {}} />
            <SystemButton label="Log study" icon="notebook-edit-outline" variant="secondary" fullWidth onPress={() => {}} />
            <SystemButton label="Ignore penalty (100 gold)" icon="alert-outline" variant="danger" fullWidth onPress={() => {}} />
            <SystemButton label="Ghost action" variant="ghost" onPress={() => {}} />
            <SystemButton label="Loading..." variant="primary" loading fullWidth onPress={() => {}} />
            <SystemButton label="Disabled button" variant="secondary" disabled fullWidth onPress={() => {}} />
          </View>
        </View>

        {/* StatBar */}
        <SystemWindow tone="cyan" title="StatBar">
          <View style={styles.barStack}>
            <StatBar label="XP (with preview)" current={180} max={250} previewDelta={45} unit="XP" tone="cyan" />
            <StatBar label="SHADOW PROGRESS" current={4} max={8} tone="violet" />
            <StatBar label="BOSS HP" current={30} max={180} unit="min" tone="crimson" />
            <StatBar label="STREAK BONUS" current={7} max={7} tone="gold" />
            <StatBar label="QUEST COMPLETE" current={60} max={60} unit="min" tone="emerald" />
          </View>
        </SystemWindow>

        {/* Sprite */}
        <SystemWindow tone="cyan" title="Sprite (source-clamped)">
          <View style={styles.spriteRow}>
            <View style={styles.spriteCard}>
              <Sprite
                spriteKey="hero"
                size={96}
                animate="focus_float"
                active
                triggerKey={floatKey}
              />
              <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                Normal + 3s float
              </SystemText>
            </View>
            <View style={styles.spriteCard}>
              <Sprite spriteKey="shadow_igris" size={96} silhouette />
              <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                Silhouette
              </SystemText>
            </View>
          </View>
          <SystemButton
            label="Replay 3s Hero Float"
            variant="secondary"
            fullWidth
            onPress={() => setFloatKey((k) => k + 1)}
          />
        </SystemWindow>

        {/* ItemSlot */}
        <View style={styles.section}>
          <SystemText variant="heading" weight="bold">
            ItemSlot States
          </SystemText>
          <ItemSlotGrid>
            <ItemSlot
              slotLabel="WEAPON"
              state="equipped"
              name="Iron Blade"
              spriteKey="iron_blade"
              subtitle="+10% XP"
              style={styles.slotFill}
            />
            <ItemSlot
              slotLabel="SHADOW"
              state="owned"
              name="Kasaka"
              spriteKey="shadow_kasaka"
              subtitle="+25% STEM"
              isShadow
              style={styles.slotFill}
            />
            <ItemSlot
              slotLabel="WEAPON"
              state="locked"
              name="Ruler's Sword"
              spriteKey="ruler_sword"
              price={2500}
              shortfall={340}
              style={styles.slotFill}
            />
            <ItemSlot
              slotLabel="ARTIFACT"
              state="empty"
              style={styles.slotFill}
            />
          </ItemSlotGrid>
        </View>

        {/* Banner priority states */}
        <View style={styles.section}>
          <SystemText variant="heading" weight="bold">
            Banner States
          </SystemText>
          <Banner
            tone="penalty"
            badge="PENALTY"
            title="Penalty Quest active (30 min)"
            body="Priority 1 banner. Never removes XP or levels."
            ctaLabel="Enter Penalty Gate"
            onPress={() => {}}
          />
          <Banner
            tone="gate_running"
            badge="GATE ACTIVE"
            title="Analysis 1"
            body="Priority 2 banner. 28 min remaining."
            ctaLabel="Resume Gate"
            onPress={() => {}}
          />
          <Banner
            tone="red_gate"
            badge="RED GATE"
            title="Raid near: Algebra 1"
            body="Priority 3 banner. 3d left for 300 gold."
            ctaLabel="Enter Red Gate"
            onPress={() => {}}
          />
          <Banner
            tone="blue_gate"
            badge="NEXT GATE"
            title="Physics 1 · 45 min"
            body="Priority 4 default suggestion."
            ctaLabel="Enter Gate"
            onPress={() => {}}
          />
          <Banner
            tone="offline"
            badge="OFFLINE"
            title="Offline mode active"
            body="All local data remains available."
          />
        </View>

        {/* RewardCard */}
        <View style={styles.section}>
          <SystemText variant="heading" weight="bold">
            RewardCard States
          </SystemText>
          <RewardCard
            title="Gate Cleared"
            subtitle="Analysis 1 · 60 min TD"
            xpEarned={108}
            goldEarned={60}
            statXpEarned={{ INT: 63, WIS: 27 }}
            levelProgress={{
              level: 5,
              rank: "E",
              xpIntoLevel: 120,
              xpForNextLevel: 300,
              leveledUp: true,
            }}
            actionLabel="Return to STATUS"
            onAction={() => {}}
          />
          <RewardCard title="Empty Reward" />
          <RewardCard
            title="Reward Rejected"
            errorMessage="Duplicate sourceId detected. Reward was not granted twice."
            actionLabel="Dismiss"
            onAction={() => {}}
          />
        </View>

        {/* ConfirmSheet triggers */}
        <View style={styles.section}>
          <SystemText variant="heading" weight="bold">
            ConfirmSheet
          </SystemText>
          <View style={styles.rowBtns}>
            <SystemButton
              label="Standard Sheet"
              variant="primary"
              style={styles.flexBtn}
              onPress={() => setConfirmMode("standard")}
            />
            <SystemButton
              label="Danger Sheet"
              variant="danger"
              style={styles.flexBtn}
              onPress={() => setConfirmMode("danger")}
            />
          </View>
        </View>

        {/* StateView */}
        <View style={styles.section}>
          <SystemText variant="heading" weight="bold">
            StateView Modes
          </SystemText>
          <StateView
            mode="empty"
            title="No files yet"
            message="Import course PDFs into SPACE to start."
            actionLabel="Import files"
            onAction={() => {}}
          />
          <StateView
            mode="loading"
            title="Syncing index"
            message="Hashing imported files incrementally."
          />
          <StateView
            mode="error"
            title="Corrupt save backed up"
            message="Original JSON was preserved safely before recovery."
            actionLabel="Retry"
            onAction={() => {}}
          />
          <StateView
            mode="offline"
            title="Network offline"
            message="Only ARCHITECT requires internet access."
          />
        </View>

        {/* Big VFX Queue & SFX */}
        <SystemWindow tone="violet" title="Big VFX Queue & SFX (§4.3)">
          <View style={styles.flags}>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
              {`Queued effects waiting: ${queuedCount}. Big effects play sequentially and never stack.`}
            </SystemText>
            <View style={styles.buttonStack}>
              <SystemButton
                label="Level Up (1.6 s)"
                icon="arrow-up-bold-circle-outline"
                variant="primary"
                fullWidth
                onPress={() =>
                  enqueueVfx({
                    id: `gal_lvl_${Date.now()}`,
                    kind: "level_up",
                    newLevel: 10,
                    previousRank: "E",
                    newRank: "E",
                    rankChanged: false,
                    freeStatPointsGained: 3,
                    goldGained: 50,
                  })
                }
              />
              <SystemButton
                label="Rank Up E → D (1.6 s)"
                icon="star-four-points-outline"
                variant="primary"
                fullWidth
                onPress={() =>
                  enqueueVfx({
                    id: `gal_rnk_${Date.now()}`,
                    kind: "level_up",
                    newLevel: 10,
                    previousRank: "E",
                    newRank: "D",
                    rankChanged: true,
                    freeStatPointsGained: 3,
                    goldGained: 50,
                  })
                }
              />
              <SystemButton
                label="Penalty / Red Gate Vignette (900 ms)"
                icon="fire"
                variant="danger"
                fullWidth
                onPress={() =>
                  enqueueVfx({
                    id: `gal_warn_${Date.now()}`,
                    kind: "red_gate_warning",
                    title: "RED GATE",
                    subtitle: "Analysis 1 · 180 min boss",
                  })
                }
              />
              <SystemButton
                label="ARISE Shadow (< 2 s)"
                icon="ghost-outline"
                variant="secondary"
                fullWidth
                onPress={() =>
                  enqueueVfx({
                    id: `gal_arise_${Date.now()}`,
                    kind: "arise",
                    shadowId: "igris",
                  })
                }
              />
              <SystemButton
                label="Queue 2 Effects (Vignette → Level Up)"
                icon="layers-triple-outline"
                variant="secondary"
                fullWidth
                onPress={() => {
                  const ts = Date.now();
                  enqueueVfx({
                    id: `gal_q1_${ts}`,
                    kind: "penalty_warning",
                    title: "PENALTY ALERT",
                    subtitle: "First in queue — Level Up follows",
                  });
                  enqueueVfx({
                    id: `gal_q2_${ts}`,
                    kind: "level_up",
                    newLevel: 12,
                    previousRank: "D",
                    newRank: "D",
                    rankChanged: false,
                    freeStatPointsGained: 3,
                    goldGained: 50,
                  });
                }}
              />
            </View>
          </View>
        </SystemWindow>
      </ScrollView>

      <ConfirmSheet
        visible={confirmMode === "standard"}
        title="Buy for 800 gold?"
        message="Atomic purchase recorded directly in the ledger."
        diffRows={[
          { label: "Gold", before: "1,240", after: "440" },
          { label: "Item", before: "Unowned", after: "Hunter Coat" },
        ]}
        confirmLabel="Buy for 800"
        onConfirm={() => setConfirmMode("none")}
        onCancel={() => setConfirmMode("none")}
      />
      <ConfirmSheet
        visible={confirmMode === "danger"}
        title="Ignore Penalty Quest?"
        message="Ignoring deducts gold only. XP and levels are never removed."
        diffRows={[{ label: "Gold", before: "120", after: "20" }]}
        destructive
        confirmLabel="Pay 100 gold"
        onConfirm={() => setConfirmMode("none")}
        onCancel={() => setConfirmMode("none")}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.void,
  },
  content: {
    padding: SYSTEM_SPACING.md,
    gap: SYSTEM_SPACING.md,
    paddingBottom: SYSTEM_SPACING.xl,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  flags: {
    gap: SYSTEM_SPACING.sm,
  },
  flagRow: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  swatchGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SYSTEM_SPACING.sm,
    marginBottom: SYSTEM_SPACING.md,
  },
  swatchItem: {
    width: "30%",
    gap: 2,
  },
  swatchDot: {
    height: 22,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
  },
  typeStack: {
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: SYSTEM_COLORS.divider,
    paddingTop: SYSTEM_SPACING.sm,
  },
  section: {
    gap: SYSTEM_SPACING.sm,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  buttonStack: {
    gap: SYSTEM_SPACING.sm,
  },
  barStack: {
    gap: SYSTEM_SPACING.md,
  },
  spriteRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginBottom: SYSTEM_SPACING.sm,
  },
  spriteCard: {
    alignItems: "center",
    gap: 4,
  },
  slotFill: {
    flex: 1,
  },
  rowBtns: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
  },
  flexBtn: {
    flex: 1,
  },
});
