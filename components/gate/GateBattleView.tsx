import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
  activateKeepAwakeAsync,
  deactivateKeepAwake,
} from "expo-keep-awake";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import {
  useSystemHunter,
  type GateCompleteOutcome,
} from "@/app/context/system-hunter-context";
import { useSystemSettings } from "@/app/context/system-settings-context";
import {
  ConfirmSheet,
  Sprite,
  StatBar,
  SystemButton,
  SystemText,
  SystemWindow,
} from "@/components/system";
import {
  SYSTEM_COLORS,
  SYSTEM_SPACING,
} from "@/constants/system-tokens";
import { GATE_TIMER_BALANCE, TIME_CONSTANTS } from "@/lib/balance";
import { ENEMY_CATALOG_BY_ID } from "@/lib/catalog";
import {
  calculateSessionXp,
  computeElapsedGateMs,
  computeGateHpPhase,
  computeRemainingGateMs,
  getAvailableRedGateBreakPhase,
  isRedGateDuration,
  type GatePhasePercent,
} from "@/lib/rules-engine";
import type { ActiveGateState } from "@/lib/save-schema";
import { GateCrimsonVignette, GateSlashArc } from "./GateVfxOverlay";

const KEEP_AWAKE_TAG = "the-system-gate";

type GateBattleViewProps = {
  gate: ActiveGateState;
  modalVisible: boolean;
  autoCompleteOnMount?: boolean;
  onOutcome: (outcome: GateCompleteOutcome) => void;
  onDismissToBackground: () => void;
};

type Beat = "cold_open" | "battle" | "finisher";

function formatClockMs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatMinuteOnly(ms: number): string {
  const totalMins = Math.max(0, Math.ceil(ms / TIME_CONSTANTS.msPerMinute));
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours > 0) {
    return `${hours}h ${mins}m left`;
  }
  return `${mins} min left`;
}

function formatElapsedSummary(elapsedMs: number): string {
  const mins = Math.max(0, Math.floor(elapsedMs / TIME_CONSTANTS.msPerMinute));
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours > 0) {
    return `${hours}h ${remMins}m elapsed`;
  }
  return `${mins}m elapsed`;
}

const PHASE_LINES: Record<1 | 2 | 3, string> = {
  1: "Enemy armor cracked — 75% HP remaining.",
  2: "Bloodlust rising — 50% HP remaining.",
  3: "Final phase — 25% HP remaining. Finish the gate.",
};

export function GateBattleView({
  gate,
  modalVisible,
  autoCompleteOnMount = false,
  onOutcome,
  onDismissToBackground,
}: GateBattleViewProps) {
  const {
    save,
    equippedWeapon,
    equippedShadow,
    startRedGateBreakSession,
    resumeGateSession,
    completeGateSession,
    retreatGateSession,
  } = useSystemHunter();
  const { settings, effectiveReduceMotion, triggerFeedback } = useSystemSettings();

  const ultraSaver = settings.ultraBatterySaver;
  const noMotion = effectiveReduceMotion || ultraSaver;
  const isRedGate = isRedGateDuration(gate.durationMs / TIME_CONSTANTS.msPerMinute);
  const enemy = ENEMY_CATALOG_BY_ID[gate.enemyId];

  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [beat, setBeat] = useState<Beat>(() => {
    const initialRemaining = computeRemainingGateMs(gate, Date.now());
    if (autoCompleteOnMount || initialRemaining === 0) {
      return "finisher";
    }
    const elapsed = computeElapsedGateMs(gate, Date.now());
    if (!noMotion && gate.pausedAt === null && elapsed < 3_000) {
      return "cold_open";
    }
    return "battle";
  });
  const [idleDimmed, setIdleDimmed] = useState(false);
  const [slashKey, setSlashKey] = useState(0);
  const [finisherSlashKey, setFinisherSlashKey] = useState(0);
  const [dismissedBreakPhase, setDismissedBreakPhase] = useState<GatePhasePercent | null>(null);
  const [retreatConfirmOpen, setRetreatConfirmOpen] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const lastTouchRef = useRef(Date.now());
  const completionTriggeredRef = useRef(false);
  const lastPhaseAnnouncedRef = useRef<0 | 1 | 2 | 3>(0);
  const finisherTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const outcomeDeliveredRef = useRef(false);
  const pendingOutcomeRef = useRef<GateCompleteOutcome | null>(null);

  // Reanimated shared values (UI thread)
  const heroFloatY = useSharedValue(0);
  const enemyFloatY = useSharedValue(0);
  const heroLungeX = useSharedValue(0);
  const enemyHitOpacity = useSharedValue(1);
  const enemyDissolveScale = useSharedValue(1);
  const arenaShakeX = useSharedValue(0);
  const dimOverlayOpacity = useSharedValue(0);

  const elapsedMs = computeElapsedGateMs(gate, nowMs);
  const remainingMs = computeRemainingGateMs(gate, nowMs);
  const hpInfo = computeGateHpPhase(gate, nowMs);
  const isBreak = gate.pausedAt !== null;
  const breakRemainingMs =
    isBreak && gate.breakEndsAt != null ? Math.max(0, gate.breakEndsAt - nowMs) : 0;
  const availableBreakPhase = getAvailableRedGateBreakPhase(gate, nowMs);
  const showBreakOffer =
    isRedGate &&
    !isBreak &&
    beat === "battle" &&
    availableBreakPhase !== null &&
    dismissedBreakPhase !== availableBreakPhase;

  const stopAllCombatAnimations = useCallback(() => {
    cancelAnimation(heroFloatY);
    cancelAnimation(enemyFloatY);
    cancelAnimation(heroLungeX);
    cancelAnimation(enemyHitOpacity);
    cancelAnimation(arenaShakeX);
    heroFloatY.value = 0;
    enemyFloatY.value = 0;
    heroLungeX.value = 0;
    enemyHitOpacity.value = 1;
    arenaShakeX.value = 0;
  }, [arenaShakeX, enemyFloatY, enemyHitOpacity, heroFloatY, heroLungeX]);

  // Track AppState
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      const active = next === "active";
      setAppActive(active);
      if (active) {
        setNowMs(Date.now());
      } else {
        stopAllCombatAnimations();
      }
    });
    return () => sub.remove();
  }, [stopAllCombatAnimations]);

  // Keep screen awake strictly while active gate requests it and modal is visible & foregrounded.
  useEffect(() => {
    const shouldKeepAwake =
      Boolean(gate.keepScreenOn) &&
      modalVisible &&
      appActive &&
      !isBreak &&
      remainingMs > 0 &&
      beat !== "finisher";

    if (shouldKeepAwake) {
      void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    } else {
      void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    }

    return () => {
      void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [appActive, beat, gate.keepScreenOn, isBreak, modalVisible, remainingMs]);

  // Clean up any timers on unmount
  useEffect(() => {
    return () => {
      stopAllCombatAnimations();
      if (finisherTimerRef.current) clearTimeout(finisherTimerRef.current);
    };
  }, [stopAllCombatAnimations]);

  // Beat 1: Cold open (600 ms, skippable by tap)
  useEffect(() => {
    if (beat !== "cold_open") {
      return;
    }
    if (noMotion || !modalVisible || !appActive) {
      setBeat("battle");
      return;
    }
    const timer = setTimeout(() => {
      setBeat("battle");
    }, GATE_TIMER_BALANCE.coldOpenMs);
    return () => clearTimeout(timer);
  }, [appActive, beat, modalVisible, noMotion]);

  // Timestamp-driven tick: 1 Hz ONLY when visible + foregrounded + running + NOT Ultra Saver.
  // In Ultra Battery Saver, wake only at the next minute boundary to update minute-only display.
  useEffect(() => {
    if (!modalVisible || !appActive || beat !== "battle" || remainingMs === 0) {
      return;
    }

    if (ultraSaver && !isBreak) {
      const msToNextMinute =
        TIME_CONSTANTS.msPerMinute - (elapsedMs % TIME_CONSTANTS.msPerMinute);
      const waitMs = Math.max(1000, Math.min(remainingMs, msToNextMinute));
      const timer = setTimeout(() => {
        setNowMs(Date.now());
      }, waitMs);
      return () => clearTimeout(timer);
    }

    const interval = setInterval(() => {
      const nextNow = Date.now();
      setNowMs(nextNow);
      if (!isBreak && nextNow - lastTouchRef.current >= GATE_TIMER_BALANCE.idleDimAfterMs) {
        setIdleDimmed(true);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [appActive, beat, elapsedMs, isBreak, modalVisible, remainingMs, ultraSaver]);

  // Auto-resume when Red Gate 5-minute break ends while watching.
  useEffect(() => {
    if (!isBreak || gate.breakEndsAt == null || !appActive) {
      return;
    }
    if (nowMs >= gate.breakEndsAt && !busyAction) {
      setBusyAction(true);
      void resumeGateSession().finally(() => {
        setBusyAction(false);
        setNowMs(Date.now());
      });
    }
  }, [appActive, busyAction, gate.breakEndsAt, isBreak, nowMs, resumeGateSession]);

  // Trigger subtle phase haptic/alarm once per crossed phase (no blocking popups).
  useEffect(() => {
    if (beat !== "battle" || isBreak) {
      return;
    }
    if (hpInfo.phase > lastPhaseAnnouncedRef.current) {
      lastPhaseAnnouncedRef.current = hpInfo.phase;
      if (!ultraSaver && hpInfo.phase > 0) {
        triggerFeedback("alarm");
      }
    }
  }, [beat, hpInfo.phase, isBreak, triggerFeedback, ultraSaver]);

  // Gentle idle float loop ONLY while visible + foregrounded + battle + running + !noMotion.
  useEffect(() => {
    if (!modalVisible || !appActive || beat !== "battle" || isBreak || noMotion) {
      cancelAnimation(heroFloatY);
      cancelAnimation(enemyFloatY);
      heroFloatY.value = 0;
      enemyFloatY.value = 0;
      return;
    }

    const cycleMs = idleDimmed ? 3200 : 1800;
    heroFloatY.value = withRepeat(
      withSequence(
        withTiming(-5, { duration: cycleMs, easing: Easing.inOut(Easing.sin) }),
        withTiming(3, { duration: cycleMs, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );
    enemyFloatY.value = withRepeat(
      withSequence(
        withTiming(4, { duration: cycleMs + 250, easing: Easing.inOut(Easing.sin) }),
        withTiming(-6, { duration: cycleMs + 250, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );

    return () => {
      cancelAnimation(heroFloatY);
      cancelAnimation(enemyFloatY);
      heroFloatY.value = 0;
      enemyFloatY.value = 0;
    };
  }, [appActive, beat, enemyFloatY, heroFloatY, idleDimmed, isBreak, modalVisible, noMotion]);

  // Lunge + Slash + Enemy hit flash every 10 s (slowed/paused when idle-dimmed).
  useEffect(() => {
    if (
      !modalVisible ||
      !appActive ||
      beat !== "battle" ||
      isBreak ||
      noMotion ||
      idleDimmed
    ) {
      return;
    }
    const interval = setInterval(() => {
      setSlashKey((k) => k + 1);
      heroLungeX.value = withSequence(
        withTiming(24, { duration: 120, easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: 240, easing: Easing.inOut(Easing.quad) }),
      );
      enemyHitOpacity.value = withSequence(
        withTiming(0.35, { duration: 90 }),
        withTiming(1, { duration: 180 }),
      );
    }, GATE_TIMER_BALANCE.slashIntervalMs);

    return () => clearInterval(interval);
  }, [appActive, beat, enemyHitOpacity, heroLungeX, idleDimmed, isBreak, modalVisible, noMotion]);

  // Dim overlay transition for AMOLED battery protection after 2 min untouched.
  useEffect(() => {
    dimOverlayOpacity.value = withTiming(idleDimmed && beat === "battle" && !isBreak ? 0.58 : 0, {
      duration: 380,
    });
  }, [beat, dimOverlayOpacity, idleDimmed, isBreak]);

  const deliverOutcomeOnce = useCallback(
    (outcome: GateCompleteOutcome) => {
      if (outcomeDeliveredRef.current) {
        return;
      }
      // Never deliver Gate-Cleared/reward while screen off/backgrounded:
      // hold it and deliver on next foreground (see AppState effect below).
      if (AppState.currentState !== "active") {
        pendingOutcomeRef.current = outcome;
        return;
      }
      outcomeDeliveredRef.current = true;
      onOutcome(outcome);
    },
    [onOutcome],
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active" && pendingOutcomeRef.current && !outcomeDeliveredRef.current) {
        const outcome = pendingOutcomeRef.current;
        outcomeDeliveredRef.current = true;
        onOutcome(outcome);
      }
    });
    return () => sub.remove();
  }, [onOutcome]);

  // Beat 3: Finisher -> complete gate strictly once -> queue RewardCard.
  const runFinisherAndComplete = useCallback(async () => {
    if (completionTriggeredRef.current) {
      return;
    }
    completionTriggeredRef.current = true;
    stopAllCombatAnimations();
    setBeat("finisher");
    setIdleDimmed(false);

    const outcomePromise = completeGateSession();

    if (noMotion) {
      const outcome = await outcomePromise;
      pendingOutcomeRef.current = outcome;
      if (outcome.ok) {
        triggerFeedback("gate_clear");
      }
      deliverOutcomeOnce(outcome);
      return;
    }

    setFinisherSlashKey((k) => k + 1);
    triggerFeedback("gate_clear");
    arenaShakeX.value = withSequence(
      withTiming(-9, { duration: 55 }),
      withTiming(9, { duration: 55 }),
      withTiming(-6, { duration: 55 }),
      withTiming(5, { duration: 55 }),
      withTiming(0, { duration: 80 }),
    );
    enemyDissolveScale.value = withTiming(1.22, {
      duration: GATE_TIMER_BALANCE.finisherMs,
      easing: Easing.out(Easing.cubic),
    });
    enemyHitOpacity.value = withTiming(0, {
      duration: GATE_TIMER_BALANCE.finisherMs,
      easing: Easing.in(Easing.quad),
    });

    const outcome = await outcomePromise;
    pendingOutcomeRef.current = outcome;

    // Level-up VFX/SFX is queued by GateModalProvider after the finisher completes
    // so big effects never stack or overlap (§4.3).
    finisherTimerRef.current = setTimeout(() => {
      deliverOutcomeOnce(outcome);
    }, GATE_TIMER_BALANCE.finisherMs);
  }, [
    arenaShakeX,
    completeGateSession,
    deliverOutcomeOnce,
    enemyDissolveScale,
    enemyHitOpacity,
    noMotion,
    stopAllCombatAnimations,
    triggerFeedback,
  ]);

  // Enter finisher automatically when target reached (live or recovered on relaunch).
  useEffect(() => {
    if (completionTriggeredRef.current) {
      return;
    }
    if (autoCompleteOnMount || (remainingMs === 0 && !isBreak)) {
      void runFinisherAndComplete();
    }
  }, [autoCompleteOnMount, isBreak, remainingMs, runFinisherAndComplete]);

  const handleTouchWake = () => {
    lastTouchRef.current = Date.now();
    if (idleDimmed) {
      setIdleDimmed(false);
    }
  };

  const handleSkipBeat = () => {
    handleTouchWake();
    if (beat === "cold_open") {
      setBeat("battle");
    } else if (beat === "finisher" && pendingOutcomeRef.current) {
      if (finisherTimerRef.current) clearTimeout(finisherTimerRef.current);
      deliverOutcomeOnce(pendingOutcomeRef.current);
    }
  };

  const handleTakeBreak = async () => {
    if (!availableBreakPhase || busyAction) return;
    setActionError(null);
    setBusyAction(true);
    try {
      const res = await startRedGateBreakSession(availableBreakPhase);
      if (!res.ok) {
        setActionError(res.error);
      } else {
        setNowMs(Date.now());
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleResumeBreak = async () => {
    if (busyAction) return;
    setActionError(null);
    setBusyAction(true);
    try {
      const res = await resumeGateSession();
      if (!res.ok) {
        setActionError(res.error);
      } else {
        setNowMs(Date.now());
      }
    } finally {
      setBusyAction(false);
    }
  };

  const retreatPreviewXp = useMemo(() => {
    if (!save) return 0;
    const mins = Math.floor(elapsedMs / TIME_CONSTANTS.msPerMinute);
    if (mins <= 0) return 0;
    return calculateSessionXp(
      save,
      {
        minutes: mins,
        sessionType: gate.sessionType,
        mode: "gate_retreat",
        subject: gate.subject,
        isStem: gate.isStemOverride ?? undefined,
      },
      nowMs,
    ).totalXP;
  }, [elapsedMs, gate, nowMs, save]);

  const handleConfirmRetreat = async () => {
    setRetreatConfirmOpen(false);
    if (busyAction || completionTriggeredRef.current) return;
    completionTriggeredRef.current = true;
    setBusyAction(true);
    stopAllCombatAnimations();
    try {
      const res = await retreatGateSession();
      deliverOutcomeOnce(res);
    } finally {
      setBusyAction(false);
    }
  };

  const heroStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: heroFloatY.value }, { translateX: heroLungeX.value }],
  }));

  const enemyStyle = useAnimatedStyle(() => ({
    opacity: enemyHitOpacity.value,
    transform: [
      { translateY: enemyFloatY.value },
      { scale: enemyDissolveScale.value },
    ],
  }));

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: arenaShakeX.value }],
  }));

  const dimStyle = useAnimatedStyle(() => ({
    opacity: dimOverlayOpacity.value,
  }));

  const vignetteIntensity: 0 | 1 | 2 | 3 =
    beat === "finisher"
      ? 3
      : isRedGate || gate.isPenaltyGate
        ? (Math.max(1, hpInfo.phase) as 1 | 2 | 3)
        : hpInfo.phase;

  const timerDisplay = ultraSaver
    ? formatMinuteOnly(remainingMs)
    : formatClockMs(remainingMs);
  const elapsedDisplay = formatElapsedSummary(elapsedMs);
  const gateLabel = gate.isPenaltyGate
    ? "PENALTY GATE"
    : isRedGate
      ? "RED GATE"
      : "BLUE GATE";

  if (beat === "cold_open") {
    return (
      <Pressable style={styles.coldOpenWrap} onPress={handleSkipBeat}>
        <GateCrimsonVignette intensity={isRedGate || gate.isPenaltyGate ? 2 : 0} disabled={ultraSaver} />
        <SystemWindow
          tone={isRedGate || gate.isPenaltyGate ? "crimson" : "cyan"}
          showSystemTag
          animateOnMount
          style={styles.coldOpenCard}
        >
          <View style={styles.coldOpenInner}>
            <SystemText
              variant="caption"
              role="display"
              weight="bold"
              color={isRedGate || gate.isPenaltyGate ? SYSTEM_COLORS.crimson : SYSTEM_COLORS.cyan}
            >
              {gateLabel}
            </SystemText>
            <SystemText variant="title" weight="bold">
              {enemy.name}
            </SystemText>
            <Sprite spriteKey={enemy.spriteKey} size={116} accessibilityLabel={enemy.name} />
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              {`${gate.subject} · Tap to skip`}
            </SystemText>
          </View>
        </SystemWindow>
      </Pressable>
    );
  }

  return (
    <View style={styles.root} onTouchStart={handleTouchWake}>
      <GateCrimsonVignette intensity={vignetteIntensity} disabled={ultraSaver} />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerMeta}>
            <View
              style={[
                styles.rankPill,
                isRedGate || gate.isPenaltyGate ? styles.pillCrimson : styles.pillCyan,
              ]}
            >
              <MaterialCommunityIcons
                name={isRedGate || gate.isPenaltyGate ? "fire" : "sword-cross"}
                size={12}
                color={isRedGate || gate.isPenaltyGate ? SYSTEM_COLORS.crimson : SYSTEM_COLORS.cyan}
              />
              <SystemText
                variant="caption"
                role="display"
                weight="bold"
                color={isRedGate || gate.isPenaltyGate ? SYSTEM_COLORS.crimson : SYSTEM_COLORS.cyan}
              >
                {gateLabel}
              </SystemText>
            </View>
            <SystemText variant="heading" weight="bold" numberOfLines={1}>
              {gate.subject}
            </SystemText>
            <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
              {`${gate.sessionType.toUpperCase()} · ${elapsedDisplay}`}
            </SystemText>
          </View>

          {beat === "battle" ? (
            <SystemButton
              label="Hide"
              variant="ghost"
              onPress={onDismissToBackground}
            />
          ) : null}
        </View>

        {/* Strict mode / Keep screen on badges */}
        <View style={styles.flagsRow}>
          {gate.strictMode ? (
            <View style={styles.flagBadgeCrimson}>
              <MaterialCommunityIcons name="shield-alert-outline" size={12} color={SYSTEM_COLORS.crimson} />
              <SystemText variant="caption" color={SYSTEM_COLORS.crimson}>
                Strict (60s max away)
              </SystemText>
            </View>
          ) : (
            <View style={styles.flagBadgeQuiet}>
              <MaterialCommunityIcons name="timer-outline" size={12} color={SYSTEM_COLORS.text2} />
              <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                Runs in background
              </SystemText>
            </View>
          )}
          {ultraSaver ? (
            <View style={styles.flagBadgeQuiet}>
              <MaterialCommunityIcons name="battery-charging-low" size={12} color={SYSTEM_COLORS.emerald} />
              <SystemText variant="caption" color={SYSTEM_COLORS.emerald}>
                Ultra Saver
              </SystemText>
            </View>
          ) : null}
        </View>

        {/* Main Countdown */}
        <Pressable onPress={handleSkipBeat} style={styles.timerBlock}>
          <SystemText
            variant="hero"
            weight="bold"
            color={
              isBreak
                ? SYSTEM_COLORS.gold
                : isRedGate || gate.isPenaltyGate
                  ? SYSTEM_COLORS.crimson
                  : SYSTEM_COLORS.text1
            }
            tabular
          >
            {isBreak ? `BREAK ${formatClockMs(breakRemainingMs)}` : timerDisplay}
          </SystemText>
          <SystemText variant="caption" color={SYSTEM_COLORS.text2} tabular>
            {beat === "finisher"
              ? `Gate cleared · ${elapsedDisplay} · Tap to continue`
              : isBreak
                ? "HP frozen · Break auto-resumes at 00:00"
                : `${Math.round(hpInfo.hpPercent)}% boss HP remaining`}
          </SystemText>
        </Pressable>

        {/* Boss HP Bar */}
        <StatBar
          label={`${enemy.name.toUpperCase()} HP`}
          current={Math.ceil(remainingMs / TIME_CONSTANTS.msPerMinute)}
          max={Math.max(1, Math.round(gate.durationMs / TIME_CONSTANTS.msPerMinute))}
          unit="min"
          tone={isRedGate || gate.isPenaltyGate || hpInfo.phase >= 2 ? "crimson" : "cyan"}
          height={12}
        />

        {/* Combat Arena */}
        <Animated.View style={[styles.arena, shakeStyle]}>
          <View style={styles.fighterCol}>
            <Animated.View style={heroStyle}>
              <Sprite spriteKey="hero" size={108} accessibilityLabel="Hunter hero" />
            </Animated.View>
            <View style={styles.gearRow}>
              {equippedWeapon ? (
                <Sprite spriteKey={equippedWeapon.spriteKey} size={26} />
              ) : null}
              {equippedShadow ? (
                <Sprite spriteKey={equippedShadow.spriteKey} size={26} />
              ) : null}
              <SystemText variant="caption" color={SYSTEM_COLORS.text2}>
                HUNTER
              </SystemText>
            </View>
          </View>

          <View style={styles.vsDivider}>
            <SystemText variant="caption" role="display" weight="bold" color={SYSTEM_COLORS.text3}>
              VS
            </SystemText>
          </View>

          <View style={styles.fighterCol}>
            <View style={styles.enemySpriteWrap}>
              <Animated.View style={enemyStyle}>
                <Sprite
                  spriteKey={enemy.spriteKey}
                  size={112}
                  accessibilityLabel={enemy.name}
                />
              </Animated.View>
              <GateSlashArc
                triggerKey={beat === "finisher" ? finisherSlashKey : slashKey}
                finisher={beat === "finisher"}
                isRedGate={isRedGate}
                disabled={noMotion}
              />
            </View>
            <SystemText
              variant="caption"
              role="display"
              weight="bold"
              color={isRedGate || gate.isPenaltyGate ? SYSTEM_COLORS.crimson : SYSTEM_COLORS.text1}
            >
              {enemy.name}
            </SystemText>
          </View>
        </Animated.View>

        {/* Non-blocking System phase line */}
        {hpInfo.phase !== 0 && beat === "battle" ? (
          <View style={styles.phaseLine}>
            <SystemText variant="caption" role="display" weight="bold" color={SYSTEM_COLORS.crimson}>
              [SYSTEM]
            </SystemText>
            <SystemText variant="caption" color={SYSTEM_COLORS.text1} style={styles.flexText}>
              {PHASE_LINES[hpInfo.phase]}
            </SystemText>
          </View>
        ) : null}

        {/* Optional Red Gate 5-minute break prompt (inline, non-blocking) */}
        {showBreakOffer && availableBreakPhase !== null ? (
          <SystemWindow tone="crimson" showSystemTag title={`${availableBreakPhase}% Phase Reached`}>
            <View style={styles.breakPromptBody}>
              <SystemText variant="body" color={SYSTEM_COLORS.text2}>
                Take an optional 5-minute break? Boss HP freezes while you rest.
              </SystemText>
              <View style={styles.rowBtns}>
                <SystemButton
                  label="Keep fighting"
                  variant="secondary"
                  style={styles.flexBtn}
                  onPress={() => setDismissedBreakPhase(availableBreakPhase)}
                />
                <SystemButton
                  label="5 min break"
                  icon="pause-circle-outline"
                  variant="primary"
                  loading={busyAction}
                  style={styles.flexBtn}
                  onPress={() => void handleTakeBreak()}
                />
              </View>
            </View>
          </SystemWindow>
        ) : null}

        {/* Active Red Gate Break controls */}
        {isBreak && beat === "battle" ? (
          <SystemWindow tone="gold" showSystemTag title="Break Active">
            <View style={styles.breakPromptBody}>
              <SystemText variant="body" color={SYSTEM_COLORS.text2}>
                HP is frozen. Resume anytime or wait for the 5-minute break to end automatically.
              </SystemText>
              <SystemButton
                label="Resume Battle"
                icon="play-circle-outline"
                variant="primary"
                loading={busyAction}
                fullWidth
                onPress={() => void handleResumeBreak()}
              />
            </View>
          </SystemWindow>
        ) : null}

        {actionError ? (
          <SystemText variant="caption" color={SYSTEM_COLORS.crimson}>
            {actionError}
          </SystemText>
        ) : null}

        {/* Footer actions */}
        {beat === "battle" ? (
          <View style={styles.footer}>
            <SystemButton
              label="Retreat"
              icon="exit-run"
              variant="danger"
              disabled={busyAction}
              fullWidth
              onPress={() => setRetreatConfirmOpen(true)}
            />
            {idleDimmed ? (
              <SystemText variant="caption" color={SYSTEM_COLORS.text2} style={styles.dimHint}>
                Idle power-save active · Tap screen to restore brightness
              </SystemText>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      {/* AMOLED idle dim veil */}
      <Animated.View
        pointerEvents="none"
        style={[styles.dimVeil, dimStyle]}
      />

      <ConfirmSheet
        visible={retreatConfirmOpen}
        title="Retreat from gate?"
        message="Retreating pays minutes studied × session rate only, with NO 1.5× gate bonus and NO gate gold."
        diffRows={[
          {
            label: "Minutes studied",
            before: `${Math.floor(gate.durationMs / TIME_CONSTANTS.msPerMinute)}m target`,
            after: `${Math.floor(elapsedMs / TIME_CONSTANTS.msPerMinute)}m credited`,
          },
          {
            label: "Retreat XP",
            before: "No gate bonus",
            after: `+${retreatPreviewXp.toLocaleString()} XP`,
          },
        ]}
        destructive
        confirmLabel="Retreat now"
        cancelLabel="Stay in gate"
        onConfirm={() => void handleConfirmRetreat()}
        onCancel={() => setRetreatConfirmOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.void,
  },
  content: {
    flexGrow: 1,
    padding: SYSTEM_SPACING.md,
    gap: SYSTEM_SPACING.md,
    paddingBottom: SYSTEM_SPACING.xl,
  },
  coldOpenWrap: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.void,
    justifyContent: "center",
    padding: SYSTEM_SPACING.lg,
  },
  coldOpenCard: {
    width: "100%",
  },
  coldOpenInner: {
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    paddingVertical: SYSTEM_SPACING.md,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: SYSTEM_SPACING.sm,
  },
  headerMeta: {
    flex: 1,
    gap: 4,
  },
  rankPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  pillCyan: {
    borderColor: SYSTEM_COLORS.cyan,
    backgroundColor: SYSTEM_COLORS.cyanDim,
  },
  pillCrimson: {
    borderColor: SYSTEM_COLORS.crimson,
    backgroundColor: SYSTEM_COLORS.crimsonDim,
  },
  flagsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SYSTEM_SPACING.sm,
  },
  flagBadgeQuiet: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  flagBadgeCrimson: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.crimson,
    backgroundColor: SYSTEM_COLORS.crimsonDim,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  timerBlock: {
    alignItems: "center",
    gap: 4,
    paddingVertical: SYSTEM_SPACING.sm,
  },
  arena: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    backgroundColor: SYSTEM_COLORS.abyss,
    paddingVertical: SYSTEM_SPACING.lg,
    paddingHorizontal: SYSTEM_SPACING.sm,
    minHeight: 196,
  },
  fighterCol: {
    flex: 1,
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
  },
  enemySpriteWrap: {
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
  },
  gearRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  vsDivider: {
    width: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  phaseLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: SYSTEM_SPACING.sm,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.crimson,
    backgroundColor: SYSTEM_COLORS.crimsonDim,
    paddingHorizontal: SYSTEM_SPACING.sm + 4,
    paddingVertical: SYSTEM_SPACING.sm,
  },
  flexText: {
    flex: 1,
  },
  breakPromptBody: {
    gap: SYSTEM_SPACING.sm,
  },
  rowBtns: {
    flexDirection: "row",
    gap: SYSTEM_SPACING.sm,
  },
  flexBtn: {
    flex: 1,
  },
  footer: {
    marginTop: "auto",
    gap: SYSTEM_SPACING.sm,
    paddingTop: SYSTEM_SPACING.sm,
  },
  dimHint: {
    textAlign: "center",
  },
  dimVeil: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#000000",
  },
});
