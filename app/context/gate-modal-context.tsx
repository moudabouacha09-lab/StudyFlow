import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  GateFocusModal,
  type GateModalMode,
} from "@/components/gate/GateFocusModal";
import type { GateSetupPreset } from "@/components/gate/GateSetupView";
import { isRedGateDuration } from "@/lib/rules-engine";
import {
  useSystemHunter,
  type GateCompleteOutcome,
  type GateStartInput,
} from "./system-hunter-context";
import { useSystemVfx } from "./system-vfx-context";

type GateModalContextValue = {
  openGateSetup: (preset?: GateSetupPreset) => void;
  openActiveGate: () => void;
};

const GateModalContext = createContext<GateModalContextValue | null>(null);

export function GateModalProvider({ children }: { children: ReactNode }) {
  const {
    status,
    save,
    startGateSession,
    lastStrictModeFailure,
    clearStrictModeFailure,
    pendingAutoCompleteGateId,
    clearPendingAutoCompleteGate,
  } = useSystemHunter();
  const { enqueueVfx } = useSystemVfx();

  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<GateModalMode>("setup");
  const [preset, setPreset] = useState<GateSetupPreset | null>(null);
  const [autoComplete, setAutoComplete] = useState(false);
  const [rewardOutcome, setRewardOutcome] = useState<GateCompleteOutcome | null>(
    null,
  );

  // Automatically open the completion dialog when a Gate reached its target while killed/away.
  useEffect(() => {
    if (
      status !== "ready" ||
      !pendingAutoCompleteGateId ||
      !save?.activeGate ||
      save.activeGate.id !== pendingAutoCompleteGateId
    ) {
      return;
    }
    setRewardOutcome(null);
    setAutoComplete(true);
    setMode("active");
    setVisible(true);
    clearPendingAutoCompleteGate();
  }, [clearPendingAutoCompleteGate, pendingAutoCompleteGateId, save?.activeGate, status]);

  // Automatically surface Strict Mode failure notice when app returns after >= 60s away.
  useEffect(() => {
    if (!lastStrictModeFailure) {
      return;
    }
    setRewardOutcome(null);
    setAutoComplete(false);
    setMode("failed");
    setVisible(true);
  }, [lastStrictModeFailure]);

  const openGateSetup = useCallback(
    (nextPreset?: GateSetupPreset) => {
      if (save?.activeGate) {
        setRewardOutcome(null);
        setAutoComplete(false);
        setMode("active");
        setVisible(true);
        return;
      }
      setPreset(nextPreset ?? null);
      setRewardOutcome(null);
      setAutoComplete(false);
      setMode("setup");
      setVisible(true);
    },
    [save?.activeGate],
  );

  const openActiveGate = useCallback(() => {
    if (!save?.activeGate) {
      setPreset(null);
      setMode("setup");
      setVisible(true);
      return;
    }
    setRewardOutcome(null);
    setAutoComplete(false);
    setMode("active");
    setVisible(true);
  }, [save?.activeGate]);

  const handleStartGate = useCallback(
    async (input: GateStartInput) => {
      const res = await startGateSession(input);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      setAutoComplete(false);
      setRewardOutcome(null);
      setMode("active");
      setVisible(true);
      if (input.isPenaltyGate || isRedGateDuration(input.durationMinutes)) {
        enqueueVfx({
          id: `${input.isPenaltyGate ? "penalty" : "red_gate"}_${res.gate.id}`,
          kind: input.isPenaltyGate ? "penalty_warning" : "red_gate_warning",
          title: input.isPenaltyGate ? "PENALTY GATE" : "RED GATE",
          subtitle: `${input.subject} · ${input.durationMinutes} min`,
        });
      }
      return { ok: true };
    },
    [enqueueVfx, startGateSession],
  );

  const handleGateOutcome = useCallback(
    (outcome: GateCompleteOutcome) => {
      setAutoComplete(false);
      setRewardOutcome(outcome);
      setMode("reward");
      setVisible(true);
      if (outcome.ok && outcome.xpGrant.levelsGained > 0) {
        enqueueVfx({
          id: `lvl_gate_${Date.now()}`,
          kind: "level_up",
          newLevel: outcome.xpGrant.newLevel,
          previousRank: outcome.xpGrant.previousRank,
          newRank: outcome.xpGrant.newRank,
          rankChanged: outcome.xpGrant.previousRank !== outcome.xpGrant.newRank,
          freeStatPointsGained: outcome.xpGrant.freeStatPointsGained,
          goldGained: outcome.xpGrant.levelUpGoldGained,
        });
      }
    },
    [enqueueVfx],
  );

  const handleClose = useCallback(() => {
    setVisible(false);
    setAutoComplete(false);
    if (mode === "reward") {
      setRewardOutcome(null);
    }
    if (mode === "failed") {
      clearStrictModeFailure();
    }
  }, [clearStrictModeFailure, mode]);

  const value = useMemo<GateModalContextValue>(
    () => ({
      openGateSetup,
      openActiveGate,
    }),
    [openActiveGate, openGateSetup],
  );

  return (
    <GateModalContext.Provider value={value}>
      {children}
      <GateFocusModal
        visible={visible}
        mode={mode}
        preset={preset}
        activeGate={save?.activeGate ?? null}
        autoCompleteOnMount={autoComplete}
        rewardOutcome={rewardOutcome}
        failureInfo={lastStrictModeFailure}
        onStartGate={handleStartGate}
        onGateOutcome={handleGateOutcome}
        onClose={handleClose}
      />
    </GateModalContext.Provider>
  );
}

export function useGateModal(): GateModalContextValue {
  const ctx = useContext(GateModalContext);
  if (!ctx) {
    throw new Error("useGateModal must be used within GateModalProvider");
  }
  return ctx;
}
