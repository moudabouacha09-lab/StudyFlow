import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  CONSUMABLE_CATALOG,
  EQUIPMENT_CATALOG,
  LEGENDARY_WEAPON_CATALOG,
  SHADOW_CATALOG,
} from "../lib/catalog";
import { chunkGridItems, computeItemGridLayout } from "../lib/item-slot-layout";
import {
  DEFAULT_SYSTEM_SETTINGS,
  sanitizeSystemSettings,
  SFX_VOLUME_PRESETS,
  stripSensitiveFieldsFromSettings,
} from "../lib/settings-model";
import {
  FEEDBACK_CUE_RULES,
  resolveFeedbackAction,
  shouldSuppressByCooldown,
  type FeedbackAssetKey,
} from "../lib/system-feedback-config";
import {
  clearToastQueue,
  createEmptyToastQueue,
  dismissActiveToast,
  enqueueToast,
  TOAST_AUTO_DISMISS_MS,
  TOAST_MAX_QUEUE,
} from "../lib/toast-queue";
import {
  cloneSeedSemester,
  computeSemesterAverage,
  parsePositiveCurriculumNumber,
  updateModuleCoefficient,
  updateModuleCredits,
} from "../lib/university-s1-curriculum";

const repoRoot = path.resolve(__dirname, "..");

describe("Polish — ItemSlot responsive 2-column grid & text wrapping", () => {
  it("computes responsive column counts and card widths across small Android and tablet widths", () => {
    const tiny = computeItemGridLayout(280);
    expect(tiny.columns).toBe(1);

    const small320 = computeItemGridLayout(320);
    expect(small320.columns).toBe(2);
    expect(small320.cardWidth).toBeGreaterThanOrEqual(140);
    expect(small320.innerContentWidth).toBeGreaterThanOrEqual(122);

    const phone360 = computeItemGridLayout(360);
    expect(phone360.columns).toBe(2);
    expect(phone360.cardWidth).toBeGreaterThanOrEqual(158);
    expect(phone360.innerContentWidth).toBeGreaterThanOrEqual(136);

    for (const width of [375, 390, 412]) {
      const layout = computeItemGridLayout(width);
      expect(layout.columns).toBe(2);
      expect(layout.cardWidth).toBeGreaterThanOrEqual(165);
    }

    const tablet720 = computeItemGridLayout(720);
    expect(tablet720.columns).toBe(3);

    const tablet1024 = computeItemGridLayout(1024);
    expect(tablet1024.columns).toBe(3);
  });

  it("pads uneven rows with null spacers via chunkGridItems", () => {
    const rows2 = chunkGridItems(["a", "b", "c"], 2);
    expect(rows2).toEqual([
      ["a", "b"],
      ["c", null],
    ]);

    const rows3 = chunkGridItems([1, 2, 3, 4], 3);
    expect(rows3).toEqual([
      [1, 2, 3],
      [4, null, null],
    ]);
  });

  it("fits every catalog item's longest word and max price on small Android widths (320dp & 360dp)", () => {
    const small320 = computeItemGridLayout(320);
    const phone360 = computeItemGridLayout(360);

    // Conservative display font char width (~8.5dp/char at 14dp bold display font)
    const charWidthDp = 8.5;
    const allNames = [
      ...EQUIPMENT_CATALOG.map((i) => i.name),
      ...LEGENDARY_WEAPON_CATALOG.map((i) => i.name),
      ...CONSUMABLE_CATALOG.map((i) => i.name),
      ...SHADOW_CATALOG.map((s) => s.title),
    ];

    for (const name of allNames) {
      const longestWord = name
        .split(/\s+/)
        .reduce((max, w) => (w.length > max.length ? w : max), "");
      expect(
        longestWord.length * charWidthDp,
        `Word "${longestWord}" in "${name}" overflows 320dp innerContentWidth (${small320.innerContentWidth})`,
      ).toBeLessThanOrEqual(small320.innerContentWidth);
      expect(
        longestWord.length * charWidthDp,
        `Word "${longestWord}" in "${name}" overflows 360dp innerContentWidth (${phone360.innerContentWidth})`,
      ).toBeLessThanOrEqual(phone360.innerContentWidth);
    }

    // Price line: 14dp coin + 4dp gap + "5,000 gold" at ~7.2dp/char (12dp bold display)
    const maxPrice = Math.max(
      ...EQUIPMENT_CATALOG.map((i) => i.cost),
      ...LEGENDARY_WEAPON_CATALOG.map((i) => i.cost),
      ...CONSUMABLE_CATALOG.map((i) => i.cost),
      ...SHADOW_CATALOG.map((s) => s.cost),
    );
    const maxPriceText = `${maxPrice.toLocaleString()} gold`;
    const priceRowEstWidth = 14 + 4 + maxPriceText.length * 7.2;
    expect(priceRowEstWidth).toBeLessThanOrEqual(small320.innerContentWidth);
    expect(priceRowEstWidth).toBeLessThanOrEqual(phone360.innerContentWidth);
  });

  it("enforces outer-wrapper style, overflow containment, and no mid-word breaks in ItemSlot.tsx", () => {
    const src = fs.readFileSync(
      path.join(repoRoot, "components", "system", "ItemSlot.tsx"),
      "utf8",
    );
    expect(src).toMatch(/style=\{\[styles\.pressable,\s*style\]\}/);
    expect(src).toMatch(/style=\{\[styles\.wrapper,\s*style\]\}/);
    expect(src).toContain('overflow: "hidden"');
    expect(src).toContain('android_hyphenationFrequency="none"');
    expect(src).toContain('textBreakStrategy="simple"');
    expect(src).toMatch(/numberOfLines=\{2\}[\s\S]*style=\{styles\.name\}/);
    expect(src).toMatch(/numberOfLines=\{2\}[\s\S]*style=\{styles\.subtitle\}/);
    expect(src).toMatch(/numberOfLines=\{1\}[\s\S]*style=\{styles\.slotLabel\}/);
    expect(src).toMatch(/numberOfLines=\{1\}[\s\S]*style=\{styles\.priceText\}/);
    expect(src).not.toMatch(/width:\s*["']48\.6%["']/);
  });
});

describe("Polish — SFX asset, cue mapping, volume/off settings & silent mode", () => {
  it("bundles a valid short RIFF/WAVE ui-click.wav asset (10–80 ms)", () => {
    const wavPath = path.join(repoRoot, "assets", "sounds", "ui-click.wav");
    expect(fs.existsSync(wavPath)).toBe(true);
    const buf = fs.readFileSync(wavPath);
    expect(buf.toString("ascii", 0, 4)).toBe("RIFF");
    expect(buf.toString("ascii", 8, 12)).toBe("WAVE");
    const sampleRate = buf.readUInt32LE(24);
    const blockAlign = buf.readUInt16LE(32);
    const dataSize = buf.readUInt32LE(40);
    const durationMs = (dataSize / blockAlign / sampleRate) * 1000;
    expect(durationMs).toBeGreaterThanOrEqual(10);
    expect(durationMs).toBeLessThanOrEqual(80);
  });

  it("routes taps to subtle click, silences tab/filter chips, and reserves popup for system/rewards", () => {
    expect(FEEDBACK_CUE_RULES.tap.asset).toBe("click");
    expect(FEEDBACK_CUE_RULES.confirm.asset).toBe("click");
    expect(FEEDBACK_CUE_RULES.tap.baseVolume).toBeLessThanOrEqual(0.25);
    expect(FEEDBACK_CUE_RULES.tab_change.asset).toBeNull();
    expect(FEEDBACK_CUE_RULES.tab_change.haptic).toBe("selection");
    expect(FEEDBACK_CUE_RULES.window_open.asset).toBe("popup");
    expect(FEEDBACK_CUE_RULES.system_message.asset).toBe("popup");
    expect(FEEDBACK_CUE_RULES.quest_done.asset).toBe("popup");
    expect(FEEDBACK_CUE_RULES.level_up.asset).toBe("levelup");
  });

  it("honors soundEnabled, sfxVolume scaling, and ultraBatterySaver", () => {
    const offByToggle = resolveFeedbackAction("tap", {
      soundEnabled: false,
      sfxVolume: 1,
      hapticsEnabled: true,
      ultraBatterySaver: false,
    });
    expect(offByToggle.shouldPlaySound).toBe(false);
    expect(offByToggle.effectiveVolume).toBe(0);
    expect(offByToggle.shouldTriggerHaptic).toBe(true);

    const offByVolume = resolveFeedbackAction("quest_done", {
      soundEnabled: true,
      sfxVolume: 0,
      hapticsEnabled: true,
      ultraBatterySaver: false,
    });
    expect(offByVolume.shouldPlaySound).toBe(false);
    expect(offByVolume.effectiveVolume).toBe(0);

    const ultra = resolveFeedbackAction("level_up", {
      soundEnabled: true,
      sfxVolume: 1,
      hapticsEnabled: true,
      ultraBatterySaver: true,
    });
    expect(ultra.shouldPlaySound).toBe(false);
    expect(ultra.shouldTriggerHaptic).toBe(false);

    const low = resolveFeedbackAction("tap", {
      soundEnabled: true,
      sfxVolume: 0.3,
      hapticsEnabled: true,
      ultraBatterySaver: false,
    });
    const med = resolveFeedbackAction("tap", {
      soundEnabled: true,
      sfxVolume: 0.7,
      hapticsEnabled: true,
      ultraBatterySaver: false,
    });
    const high = resolveFeedbackAction("tap", {
      soundEnabled: true,
      sfxVolume: 1.0,
      hapticsEnabled: true,
      ultraBatterySaver: false,
    });
    expect(low.effectiveVolume).toBeGreaterThan(0);
    expect(low.effectiveVolume).toBeLessThan(med.effectiveVolume);
    expect(med.effectiveVolume).toBeLessThan(high.effectiveVolume);
  });

  it("deduplicates rapid identical asset cues via cooldown without blocking different assets", () => {
    const map = new Map<FeedbackAssetKey, number>();
    expect(shouldSuppressByCooldown(map, "click", 1000, 60)).toBe(false);
    expect(shouldSuppressByCooldown(map, "click", 1030, 60)).toBe(true);
    expect(shouldSuppressByCooldown(map, "popup", 1035, 300)).toBe(false);
    expect(shouldSuppressByCooldown(map, "popup", 1200, 300)).toBe(true);
    expect(shouldSuppressByCooldown(map, "click", 1061, 60)).toBe(false);
    expect(shouldSuppressByCooldown(map, "popup", 1336, 300)).toBe(false);
  });

  it("sanitizes and preserves sfxVolume across settings & backups", () => {
    expect(SFX_VOLUME_PRESETS.map((p) => p.label)).toEqual(["OFF", "LOW", "MED", "HIGH"]);
    expect(sanitizeSystemSettings({}).sfxVolume).toBe(DEFAULT_SYSTEM_SETTINGS.sfxVolume);
    expect(sanitizeSystemSettings({ sfxVolume: 2.5 }).sfxVolume).toBe(1);
    expect(sanitizeSystemSettings({ sfxVolume: -0.4 }).sfxVolume).toBe(0);
    expect(sanitizeSystemSettings({ sfxVolume: 0.3 }).sfxVolume).toBe(0.3);
    expect(sanitizeSystemSettings({ sfxVolume: Number.NaN }).sfxVolume).toBe(
      DEFAULT_SYSTEM_SETTINGS.sfxVolume,
    );
    const stripped = stripSensitiveFieldsFromSettings({
      ...DEFAULT_SYSTEM_SETTINGS,
      sfxVolume: 0.3,
    });
    expect(stripped.sfxVolume).toBe(0.3);
  });

  it("keeps silent mode respected and removes popup triggers from filter/mode chips", () => {
    const feedbackSrc = fs.readFileSync(
      path.join(repoRoot, "lib", "system-feedback.ts"),
      "utf8",
    );
    expect(feedbackSrc).toContain("playsInSilentMode: false");
    expect(feedbackSrc).not.toContain("playsInSilentMode: true");

    for (const rel of [
      "components/arsenal/ShopSection.tsx",
      "components/arsenal/ArmorySection.tsx",
      "components/arsenal/ArsenalSettingsSection.tsx",
      "components/arsenal/GpaSimulatorSection.tsx",
    ]) {
      const src = fs.readFileSync(path.join(repoRoot, rel), "utf8");
      expect(src, `${rel} should use tab_change`).toContain('triggerFeedback("tab_change")');
    }

    const confirmSrc = fs.readFileSync(
      path.join(repoRoot, "components", "system", "ConfirmSheet.tsx"),
      "utf8",
    );
    expect(confirmSrc).toContain("if (!visible)");
    expect(confirmSrc).toContain("playOpenSound = false");
  });
});

describe("Polish — Auto-dismissing FIFO System Toast queue", () => {
  it("auto-dismisses after 2000 ms, queues FIFO, deduplicates consecutive duplicates, and bounds length", () => {
    expect(TOAST_AUTO_DISMISS_MS).toBe(2000);

    let q = createEmptyToastQueue();
    q = enqueueToast(q, {
      id: "t0",
      message: "   ",
      tone: "cyan",
      createdAt: 100,
    });
    expect(q.active).toBeNull();

    q = enqueueToast(q, {
      id: "t1",
      message: "Focus upgraded to LV 1.",
      tone: "cyan",
      createdAt: 101,
    });
    expect(q.active?.message).toBe("Focus upgraded to LV 1.");
    expect(q.pending).toHaveLength(0);

    // Consecutive duplicate ignored
    q = enqueueToast(q, {
      id: "t1-dup",
      message: "Focus upgraded to LV 1.",
      tone: "cyan",
      createdAt: 102,
    });
    expect(q.pending).toHaveLength(0);

    q = enqueueToast(q, {
      id: "t2",
      message: "Kasaka equipped.",
      tone: "violet",
      createdAt: 103,
    });
    expect(q.active?.id).toBe("t1");
    expect(q.pending.map((t) => t.id)).toEqual(["t2"]);

    q = dismissActiveToast(q);
    expect(q.active?.message).toBe("Kasaka equipped.");
    expect(q.pending).toHaveLength(0);

    q = dismissActiveToast(q);
    expect(q.active).toBeNull();

    for (let i = 0; i < TOAST_MAX_QUEUE + 5; i += 1) {
      q = enqueueToast(q, {
        id: `bulk_${i}`,
        message: `Toast ${i}`,
        tone: "cyan",
        createdAt: 200 + i,
      });
    }
    expect(q.pending.length).toBeLessThanOrEqual(TOAST_MAX_QUEUE);
    expect(clearToastQueue().active).toBeNull();
  });
});

describe("Polish — Editable GPA & S1 curriculum coefficients", () => {
  it("parses decimal/comma positive values and updates module coefficients from null", () => {
    const seed = cloneSeedSemester();
    expect(seed.modules[0].coefficient).toBeNull();

    expect(parsePositiveCurriculumNumber("4")).toBe(4);
    expect(parsePositiveCurriculumNumber("2.5")).toBe(2.5);
    expect(parsePositiveCurriculumNumber("2,5")).toBe(2.5);
    expect(parsePositiveCurriculumNumber("")).toBeNull();
    expect(parsePositiveCurriculumNumber("0")).toBeNull();
    expect(parsePositiveCurriculumNumber("-3")).toBeNull();
    expect(parsePositiveCurriculumNumber("abc")).toBeNull();

    let updated = updateModuleCoefficient(seed, "analysis-1", "4");
    expect(updated.modules.find((m) => m.id === "analysis-1")?.coefficient).toBe(4);

    updated = updateModuleCoefficient(updated, "analysis-1", "2,5");
    expect(updated.modules.find((m) => m.id === "analysis-1")?.coefficient).toBe(2.5);

    updated = updateModuleCredits(updated, "analysis-1", "6");
    expect(updated.modules.find((m) => m.id === "analysis-1")?.credits).toBe(6);

    updated = updateModuleCoefficient(updated, "analysis-1", null);
    expect(updated.modules.find((m) => m.id === "analysis-1")?.coefficient).toBeNull();

    // Verify GPA computation works cleanly once coefficients, weights & grades are edited
    const singleModuleSem = {
      ...seed,
      modules: [
        {
          ...seed.modules[0],
          coefficient: null as number | null,
          evaluation: [
            { key: "exam" as const, weight: 0.6 },
            { key: "td" as const, weight: 0.4 },
          ],
          grades: { exam: 14, td: 16 },
        },
      ],
    };
    expect(computeSemesterAverage(singleModuleSem).status).toBe("incomplete");

    const editedSem = updateModuleCoefficient(singleModuleSem, "analysis-1", "4");
    const avg = computeSemesterAverage(editedSem);
    expect(avg.status).toBe("complete");
    if (avg.status === "complete") {
      expect(avg.average).toBe(14.8);
      expect(avg.totalCoefficient).toBe(4);
    }
  });
});
