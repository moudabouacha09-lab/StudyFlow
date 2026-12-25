/**
 * THE SYSTEM — Chrome Control Panel (Phase A, zero-server ZIP exchange).
 * XSS-safe DOM rendering (textContent only, never innerHTML with user data).
 */

import { readPhoneExportSnapshot } from "../../lib/backup-service";
import { computeLevelState } from "../../lib/balance";
import {
  formatSnapshotAge,
  MAX_CONSOLE_COMMAND_CHARS,
} from "../../lib/console-sync";
import { auditLedgerTotals } from "../../lib/ledger";
import { CORE_STAT_KEYS, type CoreStatKey } from "../../lib/save-schema";
import { hashChunksSha256 } from "../../lib/sha256";
import {
  computeModuleCurrentAverage,
  computeSemesterAverage,
  computeWeeklyMinutesByModule,
  EVALUATION_KEYS,
  slugifyModuleId,
  UNIT_TYPES,
  validateEvaluationWeights,
  type CurriculumModule,
  type EvaluationComponent,
  type EvaluationKey,
  type UnitType,
} from "../../lib/university-s1-curriculum";
import {
  filterVaultFiles,
  guessVaultMime,
  sanitizeVaultFileName,
  suggestVaultPlacement,
  VAULT_CATEGORIES,
  type VaultCategory,
} from "../../lib/vault-model";
import {
  createBrowserBlobZipSource,
  streamBrowserFileChunks,
  triggerBrowserDownload,
} from "./browser-zip";
import {
  exportConsoleChangeZipBlob,
  generateConsoleId,
  getEffectiveSemester,
  type ConsoleTabId,
  type LoadedPhoneSnapshot,
  type StagedAiCommand,
  type StagedCurriculumChange,
  type StagedConsoleFile,
} from "./state";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const appState = {
  tab: "dashboard" as ConsoleTabId,
  snapshot: null as LoadedPhoneSnapshot | null,
  stagedFiles: [] as StagedConsoleFile[],
  curriculumChanges: [] as StagedCurriculumChange[],
  aiCommands: [] as StagedAiCommand[],
  notice: null as { kind: "info" | "warn" | "error"; text: string } | null,
  progressText: null as string | null,
  vaultSearch: "",
  vaultFilterModule: "",
  vaultFilterCategory: "",
  auditFilter: "all",
  expandedAuditId: null as string | null,
  editingModuleId: null as string | null,
  deferredInstallPrompt: null as BeforeInstallPromptEvent | null,
  exporting: false,
  hashing: false,
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string>,
  ...children: Array<Node | string | null | undefined>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") {
        node.className = v;
      } else {
        node.setAttribute(k, v);
      }
    }
  }
  for (const child of children) {
    if (child === null || child === undefined) continue;
    node.appendChild(
      typeof child === "string" ? document.createTextNode(child) : child,
    );
  }
  return node;
}

function makeButton(
  label: string,
  opts: {
    variant?: "primary" | "secondary" | "danger" | "ghost";
    small?: boolean;
    disabled?: boolean;
    onClick: () => void;
  },
): HTMLButtonElement {
  const classes = ["btn"];
  if (opts.variant && opts.variant !== "secondary") classes.push(opts.variant);
  if (opts.small) classes.push("small");
  const btn = el("button", { type: "button", class: classes.join(" ") }, label);
  if (opts.disabled) btn.disabled = true;
  btn.addEventListener("click", opts.onClick);
  return btn;
}

function makeWindow(
  title: string,
  opts: { tone?: "cyan" | "azure" | "crimson" | "violet" | "gold"; tag?: string; right?: Node },
  body: Node,
): HTMLElement {
  const headerLeft = el("div", { class: "inline-controls" });
  if (opts.tag) {
    headerLeft.appendChild(el("span", { class: "sys-tag" }, opts.tag));
  }
  headerLeft.appendChild(el("h2", { class: "sys-window-title" }, title));

  const header = el("div", { class: "sys-window-header" }, headerLeft);
  if (opts.right) {
    header.appendChild(opts.right);
  }
  const win = el(
    "section",
    { class: `sys-window${opts.tone && opts.tone !== "cyan" ? ` tone-${opts.tone}` : ""}` },
    header,
    body,
  );
  return win;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function setNotice(kind: "info" | "warn" | "error", text: string): void {
  appState.notice = { kind, text };
  render();
}

function totalStagedCount(): number {
  return (
    appState.stagedFiles.length +
    appState.curriculumChanges.length +
    appState.aiCommands.length
  );
}

async function handleSnapshotZipFile(file: File): Promise<void> {
  appState.progressText = `Reading ${file.name}...`;
  render();
  try {
    const source = createBrowserBlobZipSource(file);
    const parsed = await readPhoneExportSnapshot(source);
    if (!parsed.ok) {
      setNotice("error", `Invalid snapshot ZIP: ${parsed.error}`);
      return;
    }
    appState.snapshot = {
      fileName: file.name,
      manifest: parsed.manifest,
      save: parsed.save,
      questsState: parsed.questsState,
      semester: parsed.semester,
      settings: parsed.settings,
      vaultIndex: parsed.vaultIndex,
      auditLog: parsed.auditLog,
      consoleSyncState: parsed.consoleSyncState,
      warnings: parsed.warnings,
    };
    appState.notice = {
      kind: "info",
      text: `Loaded ${file.name} (${parsed.manifest.snapshotOnly ? "Snapshot ZIP" : "Full Backup ZIP"}) · ${parsed.vaultIndex.files.length} vault files · keys excluded.`,
    };
  } catch (err) {
    appState.notice = {
      kind: "error",
      text: err instanceof Error ? err.message : "Could not read ZIP file.",
    };
  } finally {
    appState.progressText = null;
    render();
  }
}

async function handleVaultFilesPicked(fileList: FileList | File[]): Promise<void> {
  const files = Array.from(fileList);
  if (files.length === 0 || appState.hashing) return;

  appState.hashing = true;
  const semester = getEffectiveSemester(appState.snapshot, appState.curriculumChanges);
  const existingMap = new Map<string, string>();
  for (const f of appState.snapshot?.vaultIndex.files ?? []) {
    existingMap.set(f.sha256.toLowerCase(), f.path);
  }
  for (const s of appState.stagedFiles) {
    existingMap.set(s.sha256.toLowerCase(), `staged:${s.name}`);
  }

  let added = 0;
  let dupes = 0;
  const dupNames: string[] = [];

  try {
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const safeName = sanitizeVaultFileName(file.name);
      appState.progressText = `Hashing ${i + 1}/${files.length}: ${safeName}...`;
      render();

      const { sha256, bytes } = await hashChunksSha256(
        streamBrowserFileChunks(file),
      );
      if (existingMap.has(sha256)) {
        dupes += 1;
        dupNames.push(`${safeName} (matches ${existingMap.get(sha256)})`);
        continue;
      }
      existingMap.set(sha256, `staged:${safeName}`);
      const mime = file.type || guessVaultMime(safeName);
      const suggested = suggestVaultPlacement(safeName, mime, semester.modules);
      appState.stagedFiles.push({
        messageId: generateConsoleId("vfmsg"),
        file,
        name: safeName,
        mime,
        bytes,
        sha256,
        moduleId: suggested.moduleId,
        category: suggested.category,
        tags: [],
        createdAt: Date.now(),
      });
      added += 1;
    }

    if (dupes > 0) {
      appState.notice = {
        kind: "warn",
        text: `Staged ${added} file(s). Skipped ${dupes} duplicate(s): ${dupNames.join(", ")}`,
      };
    } else {
      appState.notice = {
        kind: "info",
        text: `Hashed and staged ${added} vault file(s). Review placement, then Export Change ZIP.`,
      };
    }
  } catch (err) {
    appState.notice = {
      kind: "error",
      text: err instanceof Error ? err.message : "Failed while hashing files.",
    };
  } finally {
    appState.hashing = false;
    appState.progressText = null;
    render();
  }
}

async function handleExportChanges(): Promise<void> {
  if (appState.exporting) return;
  if (totalStagedCount() === 0) {
    setNotice("warn", "Nothing staged to export yet.");
    return;
  }
  appState.exporting = true;
  appState.progressText = "Building Change ZIP...";
  render();

  try {
    const out = await exportConsoleChangeZipBlob({
      snapshot: appState.snapshot,
      stagedFiles: appState.stagedFiles,
      curriculumChanges: appState.curriculumChanges,
      aiCommands: appState.aiCommands,
      onProgress: (cur, tot, label) => {
        appState.progressText = `Packing ${cur}/${tot}: ${label}`;
        render();
      },
    });
    triggerBrowserDownload(out.blob, out.fileName);
    appState.notice = {
      kind: "info",
      text: `Exported ${out.fileName} (${out.messageCount} change(s), ${formatBytes(out.blob.size)}). Import it on your phone in ARSENAL → Settings or SPACE → BACKUP.`,
    };
  } catch (err) {
    appState.notice = {
      kind: "error",
      text: err instanceof Error ? err.message : "Failed to build Change ZIP.",
    };
  } finally {
    appState.exporting = false;
    appState.progressText = null;
    render();
  }
}

function renderTopBar(): HTMLElement {
  const brand = el(
    "div",
    { class: "brand" },
    el("img", { src: "./icon.png", alt: "THE SYSTEM" }),
    el(
      "div",
      {},
      el("h1", { class: "brand-title" }, "THE SYSTEM — Control Panel"),
      el("div", { class: "brand-sub" }, "Phase A · Offline ZIP Exchange · Zero server"),
    ),
  );

  const actions = el("div", { class: "topbar-actions" });
  if (appState.snapshot) {
    const age = formatSnapshotAge(appState.snapshot.manifest.createdAt, Date.now());
    actions.appendChild(
      el("span", { class: "chip cyan tabular", id: "snapshot-age-chip" }, `Snapshot: ${age}`),
    );
  } else {
    actions.appendChild(el("span", { class: "chip" }, "No snapshot loaded"));
  }

  const count = totalStagedCount();
  actions.appendChild(
    el(
      "span",
      { class: `chip tabular${count > 0 ? " gold" : ""}` },
      `Staged: ${count}`,
    ),
  );

  const snapInput = el("input", {
    type: "file",
    accept: ".zip,application/zip",
    style: "display:none",
  });
  snapInput.addEventListener("change", () => {
    const f = snapInput.files?.[0];
    if (f) void handleSnapshotZipFile(f);
    snapInput.value = "";
  });
  actions.appendChild(snapInput);
  actions.appendChild(
    makeButton("Load Phone ZIP", {
      variant: appState.snapshot ? "secondary" : "primary",
      small: true,
      onClick: () => snapInput.click(),
    }),
  );

  actions.appendChild(
    makeButton("Export Change ZIP", {
      variant: count > 0 ? "primary" : "secondary",
      small: true,
      disabled: count === 0 || appState.exporting,
      onClick: () => void handleExportChanges(),
    }),
  );

  if (appState.deferredInstallPrompt) {
    actions.appendChild(
      makeButton("Install App", {
        variant: "primary",
        small: true,
        onClick: () => {
          const promptEvent = appState.deferredInstallPrompt;
          if (!promptEvent) return;
          void promptEvent.prompt().then(() => {
            appState.deferredInstallPrompt = null;
            render();
          });
        },
      }),
    );
  }

  return el("header", { class: "topbar" }, brand, actions);
}

function renderTabs(): HTMLElement {
  const defs: Array<{ id: ConsoleTabId; label: string }> = [
    { id: "dashboard", label: "DASHBOARD MIRROR" },
    { id: "vault", label: `VAULT (${appState.stagedFiles.length})` },
    {
      id: "curriculum",
      label: `CURRICULUM (${appState.curriculumChanges.length})`,
    },
    { id: "ai", label: `AI COMMAND (${appState.aiCommands.length})` },
    { id: "audit", label: "AUDIT & PUSH" },
  ];

  const bar = el("nav", { class: "tabs", role: "tablist" });
  for (const def of defs) {
    const btn = el(
      "button",
      {
        type: "button",
        role: "tab",
        "aria-selected": String(appState.tab === def.id),
        class: `tab-btn${appState.tab === def.id ? " active" : ""}`,
      },
      def.label,
    );
    btn.addEventListener("click", () => {
      appState.tab = def.id;
      render();
    });
    bar.appendChild(btn);
  }
  return bar;
}

function renderDashboardTab(): HTMLElement {
  const wrap = el("div", { class: "stack" });
  if (!appState.snapshot) {
    const drop = el(
      "div",
      { class: "dropzone" },
      el("p", { class: "dropzone-title" }, "Drop phone Snapshot ZIP or Full Backup ZIP here"),
      el(
        "p",
        { class: "dropzone-sub" },
        "Export from phone: ARSENAL → Settings → Export Snapshot ZIP (Console). Everything stays local in Chrome; zero data leaves your computer.",
      ),
    );
    drop.addEventListener("dragover", (e) => {
      e.preventDefault();
      drop.classList.add("drag-over");
    });
    drop.addEventListener("dragleave", () => drop.classList.remove("drag-over"));
    drop.addEventListener("drop", (e) => {
      e.preventDefault();
      drop.classList.remove("drag-over");
      const file = e.dataTransfer?.files?.[0];
      if (file) void handleSnapshotZipFile(file);
    });
    const input = el("input", {
      type: "file",
      accept: ".zip,application/zip",
      style: "display:none",
    });
    input.addEventListener("change", () => {
      const f = input.files?.[0];
      if (f) void handleSnapshotZipFile(f);
    });
    drop.addEventListener("click", () => input.click());
    wrap.appendChild(makeWindow("Load Phone Snapshot", { tag: "[SYSTEM]" }, el("div", {}, drop, input)));
    return wrap;
  }

  const snap = appState.snapshot;
  const lvl = computeLevelState(snap.save.player.totalXP);
  const audit = auditLedgerTotals(
    snap.save.ledger,
    snap.save.player.totalXP,
    snap.save.player.gold,
  );
  const weeklyMins = computeWeeklyMinutesByModule(
    snap.save.recordedSessions,
    snap.semester.modules,
    snap.manifest.createdAt,
  );
  const xpPct = Math.min(100, Math.round((lvl.xpIntoLevel / Math.max(1, lvl.xpForNextLevel)) * 100));

  const overviewGrid = el(
    "div",
    { class: "grid-3" },
    el(
      "div",
      { class: "metric-card" },
      el("div", { class: "metric-label" }, "RANK / LEVEL"),
      el("div", { class: "metric-val cyan tabular" }, `${lvl.rank} · LV ${lvl.level}`),
      el("div", { class: "row-sub tabular" }, `${lvl.xpIntoLevel} / ${lvl.xpForNextLevel} XP (${xpPct}%)`),
      el("div", { class: "bar-track" }, el("div", { class: "bar-fill", style: `width:${xpPct}%` })),
    ),
    el(
      "div",
      { class: "metric-card" },
      el("div", { class: "metric-label" }, "GOLD BALANCE"),
      el("div", { class: "metric-val gold tabular" }, snap.save.player.gold.toLocaleString()),
      el(
        "div",
        { class: "row-sub tabular" },
        audit.ok
          ? `Ledger OK (${audit.entryCount} entries · 0 drift)`
          : `Ledger drift: XP ${audit.xpDrift}, Gold ${audit.goldDrift}`,
      ),
    ),
    el(
      "div",
      { class: "metric-card" },
      el("div", { class: "metric-label" }, "STREAK & SHIELDS"),
      el("div", { class: "metric-val emerald tabular" }, `${snap.save.player.streak}d`),
      el(
        "div",
        { class: "row-sub tabular" },
        `Best ${snap.save.player.bestStreak}d · Shields ${snap.save.player.streakShields}/2`,
      ),
    ),
  );

  wrap.appendChild(
    makeWindow(
      "Hunter Mirror (Read-Only)",
      {
        tone: "cyan",
        tag: "[READ-ONLY]",
        right: el(
          "span",
          { class: "chip tabular" },
          `Exported ${new Date(snap.manifest.createdAt).toLocaleString()}`,
        ),
      },
      el(
        "div",
        { class: "stack" },
        overviewGrid,
        snap.save.pendingPenaltyQuest &&
          !snap.save.pendingPenaltyQuest.resolvedAt &&
          !snap.save.pendingPenaltyQuest.ignoredAt
          ? el("div", { class: "notice error" }, "Active Penalty Survival Quest (30 min) on phone.")
          : null,
        snap.save.activeGate
          ? el(
              "div",
              { class: "notice" },
              `Active Gate: ${snap.save.activeGate.subject} (${snap.save.activeGate.sessionType.toUpperCase()})`,
            )
          : null,
        el(
          "div",
          { class: "grid-2" },
          el(
            "div",
            { class: "metric-card" },
            el("div", { class: "metric-label" }, "EQUIPPED LOADOUT"),
            el("div", { class: "row-sub" }, `Weapon: ${snap.save.inventory.equippedWeaponId ?? "none"}`),
            el("div", { class: "row-sub" }, `Armor: ${snap.save.inventory.equippedArmorId ?? "none"}`),
            el("div", { class: "row-sub" }, `Artifact: ${snap.save.inventory.equippedArtifactId ?? "none"}`),
            el("div", { class: "row-sub" }, `Shadow: ${snap.save.inventory.equippedShadowId ?? "none"}`),
          ),
          el(
            "div",
            { class: "metric-card" },
            el("div", { class: "metric-label" }, `CORE STATS (${snap.save.player.unspentStatPoints} unspent)`),
            el(
              "div",
              { class: "inline-controls tabular" },
              ...CORE_STAT_KEYS.map((k) =>
                el("span", { class: "chip" }, `${k} ${snap.save.player.stats[k]}`),
              ),
            ),
          ),
        ),
      ),
    ),
  );

  // S1 Modules + Boss Raids mirror
  const modList = el("div", { class: "flat-list" });
  if (snap.semester.modules.length === 0) {
    modList.appendChild(el("div", { class: "flat-row" }, el("span", { class: "row-sub" }, "No modules configured.")));
  } else {
    for (const mod of snap.semester.modules) {
      const avg = computeModuleCurrentAverage(mod);
      modList.appendChild(
        el(
          "div",
          { class: "flat-row" },
          el(
            "div",
            { class: "row-grow" },
            el("div", { class: "row-title" }, mod.name),
            el(
              "div",
              { class: "row-sub tabular" },
              `${mod.primary}${mod.secondary ? `/${mod.secondary}` : ""} · coef ${mod.coefficient ?? "null"} · ${mod.chapters.filter((c) => c.done).length}/${mod.chapters.length} chapters`,
            ),
          ),
          el("span", { class: "chip tabular" }, `${weeklyMins[mod.id] ?? 0}m wk`),
          el("span", { class: "chip tabular" }, avg !== null ? `${avg}/20` : "no grades"),
        ),
      );
    }
  }
  wrap.appendChild(makeWindow("S1 Modules Snapshot", { tone: "azure" }, modList));

  const raids = (snap.save.progress.bossRaids ?? []).filter((r) => !r.archived);
  const raidList = el("div", { class: "flat-list" });
  if (raids.length === 0) {
    raidList.appendChild(el("div", { class: "flat-row" }, el("span", { class: "row-sub" }, "No active exam boss raids.")));
  } else {
    for (const r of raids) {
      const pct = Math.min(100, Math.round((r.damageMinutes / Math.max(1, r.targetMinutes)) * 100));
      const daysLeft = Math.ceil((r.examDateMs - snap.manifest.createdAt) / 86_400_000);
      raidList.appendChild(
        el(
          "div",
          { class: "flat-row" },
          el(
            "div",
            { class: "row-grow stack-sm" },
            el("div", { class: "row-title" }, `${r.title} (${r.status.toUpperCase()})`),
            el(
              "div",
              { class: "row-sub tabular" },
              `${r.damageMinutes}/${r.targetMinutes} min · ${daysLeft >= 0 ? `${daysLeft}d left` : "date passed"}`,
            ),
            el("div", { class: "bar-track" }, el("div", { class: `bar-fill ${r.status === "cleared" ? "emerald" : "crimson"}`, style: `width:${pct}%` })),
          ),
        ),
      );
    }
  }
  wrap.appendChild(makeWindow("Boss Raids", { tone: "crimson" }, raidList));

  return wrap;
}

function renderVaultTab(): HTMLElement {
  const wrap = el("div", { class: "stack" });
  const semester = getEffectiveSemester(appState.snapshot, appState.curriculumChanges);
  const modIds = semester.modules.map((m) => ({ id: m.id, name: m.name }));

  const fileInput = el("input", {
    type: "file",
    multiple: "multiple",
    style: "display:none",
  });
  fileInput.addEventListener("change", () => {
    if (fileInput.files) {
      void handleVaultFilesPicked(fileInput.files);
    }
    fileInput.value = "";
  });

  const drop = el(
    "div",
    { class: "dropzone" },
    el("p", { class: "dropzone-title" }, "Drag & drop study files here (or click to browse)"),
    el(
      "p",
      { class: "dropzone-sub" },
      "Files are hashed incrementally with SHA-256 in the browser. Duplicates against your phone vault snapshot are skipped automatically.",
    ),
  );
  drop.addEventListener("click", () => fileInput.click());
  drop.addEventListener("dragover", (e) => {
    e.preventDefault();
    drop.classList.add("drag-over");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("drag-over"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("drag-over");
    if (e.dataTransfer?.files) {
      void handleVaultFilesPicked(e.dataTransfer.files);
    }
  });

  const stagedList = el("div", { class: "flat-list" });
  if (appState.stagedFiles.length === 0) {
    stagedList.appendChild(
      el("div", { class: "flat-row" }, el("span", { class: "row-sub" }, "No outgoing files staged yet.")),
    );
  } else {
    for (const item of appState.stagedFiles) {
      const modSelect = el("select", { "aria-label": "Module" });
      const opts = modIds.length > 0 ? modIds : [{ id: "_general", name: "General" }];
      for (const m of opts) {
        const opt = el("option", { value: m.id }, m.name);
        if (m.id === item.moduleId) opt.selected = true;
        modSelect.appendChild(opt);
      }
      if (!opts.some((o) => o.id === item.moduleId)) {
        const fallback = el("option", { value: item.moduleId }, item.moduleId);
        fallback.selected = true;
        modSelect.appendChild(fallback);
      }
      modSelect.addEventListener("change", () => {
        item.moduleId = modSelect.value;
      });

      const catSelect = el("select", { "aria-label": "Category" });
      for (const cat of VAULT_CATEGORIES) {
        const opt = el("option", { value: cat }, cat);
        if (cat === item.category) opt.selected = true;
        catSelect.appendChild(opt);
      }
      catSelect.addEventListener("change", () => {
        item.category = catSelect.value as VaultCategory;
      });

      const tagsInput = el("input", {
        type: "text",
        value: item.tags.join(", "),
        placeholder: "Tags (comma-separated)",
      });
      tagsInput.addEventListener("change", () => {
        item.tags = tagsInput.value
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
      });

      stagedList.appendChild(
        el(
          "div",
          { class: "flat-row" },
          el(
            "div",
            { class: "row-grow stack-sm" },
            el("div", { class: "row-title" }, item.name),
            el(
              "div",
              { class: "row-sub tabular" },
              `${formatBytes(item.bytes)} · SHA-256 ${item.sha256.slice(0, 16)}...`,
            ),
            el("div", { class: "grid-3" }, modSelect, catSelect, tagsInput),
          ),
          makeButton("Remove", {
            variant: "danger",
            small: true,
            onClick: () => {
              appState.stagedFiles = appState.stagedFiles.filter(
                (f) => f.messageId !== item.messageId,
              );
              render();
            },
          }),
        ),
      );
    }
  }

  wrap.appendChild(
    makeWindow(
      "Stage New Vault Files",
      { tone: "cyan" },
      el("div", { class: "stack" }, drop, fileInput, stagedList),
    ),
  );

  // Existing phone vault index browser (read-only mirror)
  const phoneFiles = appState.snapshot?.vaultIndex.files ?? [];
  const searchInput = el("input", {
    type: "search",
    value: appState.vaultSearch,
    placeholder: "Search phone vault by name or tag...",
  });
  searchInput.addEventListener("input", () => {
    appState.vaultSearch = searchInput.value;
    render();
  });

  const filtered = filterVaultFiles(phoneFiles, {
    query: appState.vaultSearch,
    moduleId: appState.vaultFilterModule || null,
    category: (appState.vaultFilterCategory || null) as VaultCategory | null,
  });

  const phoneList = el("div", { class: "flat-list" });
  if (!appState.snapshot) {
    phoneList.appendChild(
      el("div", { class: "flat-row" }, el("span", { class: "row-sub" }, "Load a Phone Snapshot ZIP to view existing vault files and check duplicates.")),
    );
  } else if (filtered.length === 0) {
    phoneList.appendChild(
      el("div", { class: "flat-row" }, el("span", { class: "row-sub" }, "No matching files in phone vault.")),
    );
  } else {
    for (const f of filtered.slice(0, 80)) {
      phoneList.appendChild(
        el(
          "div",
          { class: "flat-row" },
          el(
            "div",
            { class: "row-grow" },
            el("div", { class: "row-title" }, f.name),
            el(
              "div",
              { class: "row-sub tabular" },
              `${f.path} · ${formatBytes(f.bytes)} · SHA-256 ${f.sha256.slice(0, 12)}`,
            ),
          ),
          el("span", { class: "chip" }, f.category),
        ),
      );
    }
  }

  wrap.appendChild(
    makeWindow(
      `Phone Vault Index (${phoneFiles.length})`,
      { tone: "azure" },
      el("div", { class: "stack" }, searchInput, phoneList),
    ),
  );

  return wrap;
}

function renderCurriculumTab(): HTMLElement {
  const wrap = el("div", { class: "stack" });
  const sem = getEffectiveSemester(appState.snapshot, appState.curriculumChanges);
  const avgRes = computeSemesterAverage(sem);

  // Semester meta editor
  const semIdInput = el("input", { type: "text", value: sem.id });
  const passInput = el("input", { type: "number", step: "0.5", min: "0", max: "20", value: String(sem.passMark) });
  const elimInput = el("input", {
    type: "number",
    step: "0.5",
    min: "0",
    max: "20",
    placeholder: "null (none)",
    value: sem.eliminatoryMark !== null ? String(sem.eliminatoryMark) : "",
  });
  const verifiedCheck = el("input", { type: "checkbox" });
  verifiedCheck.checked = sem.verified;

  const metaForm = el(
    "div",
    { class: "stack" },
    el(
      "div",
      { class: "grid-3" },
      el("div", { class: "field" }, el("label", {}, "Semester ID"), semIdInput),
      el("div", { class: "field" }, el("label", {}, "Pass Mark (/20)"), passInput),
      el("div", { class: "field" }, el("label", {}, "Eliminatory Mark (optional)"), elimInput),
    ),
    el(
      "div",
      { class: "inline-controls" },
      el("label", { class: "inline-controls" }, verifiedCheck, el("span", {}, "Verified against official course sheet")),
      makeButton("Stage Semester Settings", {
        variant: "primary",
        small: true,
        onClick: () => {
          const passVal = Number(passInput.value);
          if (!Number.isFinite(passVal) || passVal < 0 || passVal > 20) {
            setNotice("error", "Pass mark must be between 0 and 20.");
            return;
          }
          const elimRaw = elimInput.value.trim();
          const elimVal = elimRaw === "" ? null : Number(elimRaw);
          if (elimVal !== null && (!Number.isFinite(elimVal) || elimVal < 0 || elimVal > 20)) {
            setNotice("error", "Eliminatory mark must be blank (null) or 0–20.");
            return;
          }
          appState.curriculumChanges.push({
            messageId: generateConsoleId("curmeta"),
            kind: "set_semester_meta",
            patch: {
              id: semIdInput.value.trim() || sem.id,
              verified: verifiedCheck.checked,
              passMark: passVal,
              eliminatoryMark: elimVal,
            },
            createdAt: Date.now(),
          });
          setNotice("info", "Staged semester metadata update.");
        },
      }),
    ),
    el(
      "div",
      { class: "row-sub tabular" },
      avgRes.status === "complete"
        ? `Semester average preview: ${avgRes.average}/20 (coef sum ${avgRes.totalCoefficient})`
        : `Semester average preview: incomplete (${avgRes.missingModuleIds.length} module(s) missing coef/weights/grades — never guessed).`,
    ),
  );

  wrap.appendChild(
    makeWindow(
      "Semester Metadata",
      { tone: sem.verified ? "cyan" : "gold" },
      metaForm,
    ),
  );

  // Module list
  const modList = el("div", { class: "flat-list" });
  for (const mod of sem.modules) {
    const isEditing = appState.editingModuleId === mod.id;
    const wCheck = validateEvaluationWeights(mod.evaluation);
    const weightSummary =
      mod.evaluation.length > 0
        ? mod.evaluation.map((e) => `${e.key}:${e.weight}`).join(", ") +
          (wCheck.sumsToOne ? " (sum 1.0)" : ` (sum ${wCheck.totalWeight})`)
        : "weights: null";

    const row = el(
      "div",
      { class: "flat-row" },
      el(
        "div",
        { class: "row-grow" },
        el("div", { class: "row-title" }, mod.name),
        el(
          "div",
          { class: "row-sub tabular" },
          `${mod.unitType ?? "unit:null"} · coef ${mod.coefficient ?? "null"} · credits ${mod.credits ?? "null"} · ${weightSummary} · ${mod.chapters.length} ch`,
        ),
      ),
      makeButton(isEditing ? "Close" : "Edit", {
        variant: "secondary",
        small: true,
        onClick: () => {
          appState.editingModuleId = isEditing ? null : mod.id;
          render();
        },
      }),
      makeButton("Remove", {
        variant: "danger",
        small: true,
        onClick: () => {
          appState.curriculumChanges.push({
            messageId: generateConsoleId("curdel"),
            kind: "delete_module",
            moduleId: mod.id,
            moduleName: mod.name,
            createdAt: Date.now(),
          });
          setNotice("info", `Staged removal of module "${mod.name}" (vault files kept).`);
        },
      }),
    );
    modList.appendChild(row);

    if (isEditing) {
      modList.appendChild(renderModuleEditorRow(mod, sem.modules.map((m) => m.id)));
    }
  }

  // Add new module button
  const addBtn = makeButton("+ Add Module", {
    variant: "primary",
    small: true,
    onClick: () => {
      appState.editingModuleId = "__new__";
      render();
    },
  });
  if (appState.editingModuleId === "__new__") {
    modList.appendChild(
      renderModuleEditorRow(null, sem.modules.map((m) => m.id)),
    );
  }

  wrap.appendChild(
    makeWindow(
      `Curriculum Modules (${sem.modules.length})`,
      { tone: "cyan", right: addBtn },
      modList,
    ),
  );
  return wrap;
}

function renderModuleEditorRow(
  existing: CurriculumModule | null,
  existingIds: string[],
): HTMLElement {
  const nameInput = el("input", {
    type: "text",
    placeholder: "Module name",
    value: existing?.name ?? "",
  });
  const unitSelect = el("select");
  unitSelect.appendChild(el("option", { value: "" }, "null"));
  for (const u of UNIT_TYPES) {
    const o = el("option", { value: u }, u);
    if (existing?.unitType === u) o.selected = true;
    unitSelect.appendChild(o);
  }
  const coefInput = el("input", {
    type: "number",
    step: "0.5",
    min: "0.1",
    placeholder: "null",
    value: existing?.coefficient !== null && existing?.coefficient !== undefined ? String(existing.coefficient) : "",
  });
  const credInput = el("input", {
    type: "number",
    step: "0.5",
    min: "0.1",
    placeholder: "null",
    value: existing?.credits !== null && existing?.credits !== undefined ? String(existing.credits) : "",
  });
  const primarySelect = el("select");
  for (const s of CORE_STAT_KEYS) {
    const o = el("option", { value: s }, s);
    if ((existing?.primary ?? "INT") === s) o.selected = true;
    primarySelect.appendChild(o);
  }
  const secSelect = el("select");
  secSelect.appendChild(el("option", { value: "" }, "none"));
  for (const s of CORE_STAT_KEYS) {
    const o = el("option", { value: s }, s);
    if (existing?.secondary === s) o.selected = true;
    secSelect.appendChild(o);
  }
  const stemCheck = el("input", { type: "checkbox" });
  stemCheck.checked = existing ? existing.stem : true;

  const weightInputs: Partial<Record<EvaluationKey, HTMLInputElement>> = {};
  const weightRow = el("div", { class: "grid-3" });
  for (const key of EVALUATION_KEYS) {
    const cur = existing?.evaluation.find((e) => e.key === key)?.weight;
    const inp = el("input", {
      type: "number",
      step: "0.05",
      min: "0",
      max: "1",
      placeholder: "unused",
      value: cur !== undefined ? String(cur) : "",
    });
    weightInputs[key] = inp;
    weightRow.appendChild(el("div", { class: "field" }, el("label", {}, `${key.toUpperCase()} weight`), inp));
  }

  const chaptersText = el("textarea", {
    placeholder: "One chapter per line (prefix [x] for done)",
  });
  chaptersText.value = (existing?.chapters ?? [])
    .map((c) => `${c.done ? "[x] " : ""}${c.title}`)
    .join("\n");

  const editor = el(
    "div",
    { class: "flat-row", style: "background: var(--void);" },
    el(
      "div",
      { class: "stack", style: "width: 100%;" },
      el(
        "div",
        { class: "grid-3" },
        el("div", { class: "field" }, el("label", {}, "Module name"), nameInput),
        el("div", { class: "field" }, el("label", {}, "Unit type"), unitSelect),
        el("div", { class: "field" }, el("label", {}, "Coefficient"), coefInput),
        el("div", { class: "field" }, el("label", {}, "Credits"), credInput),
        el("div", { class: "field" }, el("label", {}, "Primary stat"), primarySelect),
        el("div", { class: "field" }, el("label", {}, "Secondary stat"), secSelect),
      ),
      el("label", { class: "inline-controls" }, stemCheck, el("span", {}, "STEM module (Kasaka bonus)")),
      weightRow,
      el("div", { class: "field" }, el("label", {}, "Chapters (one per line)"), chaptersText),
      el(
        "div",
        { class: "inline-controls" },
        makeButton("Stage Module", {
          variant: "primary",
          small: true,
          onClick: () => {
            const name = nameInput.value.trim();
            if (!name) {
              setNotice("error", "Module name is required.");
              return;
            }
            const evaluation: EvaluationComponent[] = [];
            for (const key of EVALUATION_KEYS) {
              const raw = weightInputs[key]?.value.trim() ?? "";
              if (!raw) continue;
              const num = Number(raw);
              if (!Number.isFinite(num) || num <= 0) {
                setNotice("error", `Weight for ${key} must be positive or blank.`);
                return;
              }
              evaluation.push({ key, weight: Math.round(num * 1000) / 1000 });
            }
            if (evaluation.length > 0) {
              const sumCheck = validateEvaluationWeights(evaluation);
              if (!sumCheck.sumsToOne) {
                setNotice("warn", `Note: evaluation weights sum to ${sumCheck.totalWeight} (expected 1.00).`);
              }
            }
            const coefRaw = coefInput.value.trim();
            const credRaw = credInput.value.trim();
            const coefVal = coefRaw === "" ? null : Number(coefRaw);
            const credVal = credRaw === "" ? null : Number(credRaw);
            if (coefVal !== null && (!Number.isFinite(coefVal) || coefVal <= 0)) {
              setNotice("error", "Coefficient must be blank (null) or > 0.");
              return;
            }
            if (credVal !== null && (!Number.isFinite(credVal) || credVal <= 0)) {
              setNotice("error", "Credits must be blank (null) or > 0.");
              return;
            }

            const modId = existing?.id ?? slugifyModuleId(name, existingIds);
            const chapters = chaptersText.value
              .split(/\r?\n/)
              .map((line) => line.trim())
              .filter(Boolean)
              .map((line, idx) => {
                const done = /^\[x\]\s*/i.test(line);
                const title = line.replace(/^\[[ x]\]\s*/i, "").trim();
                return {
                  id: existing?.chapters[idx]?.id ?? `${modId}_ch_${idx + 1}`,
                  title,
                  done,
                };
              });

            const primary = primarySelect.value as CoreStatKey;
            const secRaw = secSelect.value;
            const secondary =
              secRaw && secRaw !== primary ? (secRaw as CoreStatKey) : undefined;

            const nextMod: CurriculumModule = {
              id: modId,
              name,
              unitType: (unitSelect.value || null) as UnitType | null,
              coefficient: coefVal,
              credits: credVal,
              evaluation,
              chapters,
              primary,
              ...(secondary ? { secondary } : {}),
              stem: stemCheck.checked,
              ...(existing?.grades ? { grades: existing.grades } : {}),
            };
            appState.curriculumChanges.push({
              messageId: generateConsoleId("curmod"),
              kind: "upsert_module",
              module: nextMod,
              createdAt: Date.now(),
            });
            appState.editingModuleId = null;
            setNotice("info", `Staged ${existing ? "update" : "new module"}: ${name}.`);
          },
        }),
        makeButton("Cancel", {
          variant: "secondary",
          small: true,
          onClick: () => {
            appState.editingModuleId = null;
            render();
          },
        }),
      ),
    ),
  );
  return editor;
}

function renderAiCommandTab(): HTMLElement {
  const wrap = el("div", { class: "stack" });
  const promptInput = el("textarea", {
    placeholder:
      'Example: "Plan my S1 study week focusing on Analysis 1 and Physics 1"',
    maxlength: String(MAX_CONSOLE_COMMAND_CHARS),
  });

  const fileSelect = el("select");
  fileSelect.appendChild(el("option", { value: "" }, "No vault file attached"));
  for (const f of appState.snapshot?.vaultIndex.files ?? []) {
    fileSelect.appendChild(el("option", { value: f.id }, `${f.name} (${f.category})`));
  }

  const form = el(
    "div",
    { class: "stack" },
    el(
      "div",
      { class: "notice" },
      "Commands typed here run locally through the Architect on your phone with the exact same permissions, diff confirmation, and audit log. Your Gemini API key never enters the Console or any ZIP file.",
    ),
    el("div", { class: "field" }, el("label", {}, "Architect Prompt"), promptInput),
    el("div", { class: "field" }, el("label", {}, "Optional Phone Vault File (data only)"), fileSelect),
    el(
      "div",
      { class: "inline-controls" },
      makeButton("Stage AI Command", {
        variant: "primary",
        onClick: () => {
          const text = promptInput.value.trim();
          if (!text) {
            setNotice("warn", "Enter a prompt first.");
            return;
          }
          appState.aiCommands.push({
            messageId: generateConsoleId("aicmd"),
            prompt: text.slice(0, MAX_CONSOLE_COMMAND_CHARS),
            attachedVaultFileId: fileSelect.value || null,
            createdAt: Date.now(),
          });
          setNotice("info", "Staged Architect command. Export Change ZIP and run it on your phone.");
        },
      }),
      makeButton("Quick: Weekly Plan", {
        variant: "secondary",
        small: true,
        onClick: () => {
          promptInput.value = "Review my S1 modules and propose 3 weekly study goals.";
        },
      }),
    ),
  );

  wrap.appendChild(makeWindow("Queue Architect Command", { tag: "[SYSTEM]" }, form));

  const list = el("div", { class: "flat-list" });
  if (appState.aiCommands.length === 0) {
    list.appendChild(el("div", { class: "flat-row" }, el("span", { class: "row-sub" }, "No AI commands staged.")));
  } else {
    for (const cmd of appState.aiCommands) {
      list.appendChild(
        el(
          "div",
          { class: "flat-row" },
          el(
            "div",
            { class: "row-grow" },
            el("div", { class: "row-title" }, cmd.prompt),
            cmd.attachedVaultFileId
              ? el("div", { class: "row-sub" }, `Attached file ID: ${cmd.attachedVaultFileId}`)
              : null,
          ),
          makeButton("Remove", {
            variant: "danger",
            small: true,
            onClick: () => {
              appState.aiCommands = appState.aiCommands.filter(
                (c) => c.messageId !== cmd.messageId,
              );
              render();
            },
          }),
        ),
      );
    }
  }
  wrap.appendChild(makeWindow(`Staged Commands (${appState.aiCommands.length})`, { tone: "violet" }, list));
  return wrap;
}

function renderAuditAndPushTab(): HTMLElement {
  const wrap = el("div", { class: "stack" });

  // Staged outgoing changes
  const stagedList = el("div", { class: "flat-list" });
  if (totalStagedCount() === 0) {
    stagedList.appendChild(
      el("div", { class: "flat-row" }, el("span", { class: "row-sub" }, "No changes staged yet. Add files, edit curriculum, or queue an AI command.")),
    );
  } else {
    for (const f of appState.stagedFiles) {
      stagedList.appendChild(
        el(
          "div",
          { class: "flat-row" },
          el(
            "div",
            { class: "row-grow" },
            el("div", { class: "row-title" }, `Vault + ${f.name}`),
            el("div", { class: "row-sub tabular" }, `${f.moduleId}/${f.category} · ${formatBytes(f.bytes)}`),
          ),
          el("span", { class: "chip cyan" }, "FILE"),
        ),
      );
    }
    for (const ch of appState.curriculumChanges) {
      const label =
        ch.kind === "upsert_module"
          ? `Upsert module: ${ch.module.name}`
          : ch.kind === "delete_module"
            ? `Delete module: ${ch.moduleName}`
            : `Update semester meta (${ch.patch.id ?? "current"})`;
      stagedList.appendChild(
        el(
          "div",
          { class: "flat-row" },
          el("div", { class: "row-grow" }, el("div", { class: "row-title" }, label)),
          el("span", { class: "chip gold" }, "CURRICULUM"),
        ),
      );
    }
    for (const cmd of appState.aiCommands) {
      stagedList.appendChild(
        el(
          "div",
          { class: "flat-row" },
          el("div", { class: "row-grow" }, el("div", { class: "row-title" }, cmd.prompt)),
          el("span", { class: "chip violet" }, "AI CMD"),
        ),
      );
    }
  }

  wrap.appendChild(
    makeWindow(
      `Outgoing Change ZIP (${totalStagedCount()} item(s))`,
      {
        tone: "cyan",
        right: el(
          "div",
          { class: "inline-controls" },
          makeButton("Clear All", {
            variant: "secondary",
            small: true,
            disabled: totalStagedCount() === 0,
            onClick: () => {
              appState.stagedFiles = [];
              appState.curriculumChanges = [];
              appState.aiCommands = [];
              render();
            },
          }),
          makeButton("Download Change ZIP", {
            variant: "primary",
            small: true,
            disabled: totalStagedCount() === 0 || appState.exporting,
            onClick: () => void handleExportChanges(),
          }),
        ),
      },
      stagedList,
    ),
  );

  // Sync receipts from phone snapshot
  const receipts = [...(appState.snapshot?.consoleSyncState.receipts ?? [])].reverse();
  const receiptList = el("div", { class: "flat-list" });
  if (receipts.length === 0) {
    receiptList.appendChild(
      el("div", { class: "flat-row" }, el("span", { class: "row-sub" }, "No Console sync receipts recorded in snapshot yet.")),
    );
  } else {
    for (const r of receipts) {
      const chipCls =
        r.status === "applied"
          ? "emerald"
          : r.status === "rejected"
            ? "crimson"
            : r.status === "duplicate_skipped"
              ? "gold"
              : "cyan";
      receiptList.appendChild(
        el(
          "div",
          { class: "flat-row" },
          el(
            "div",
            { class: "row-grow" },
            el("div", { class: "row-title" }, r.summary),
            el(
              "div",
              { class: "row-sub tabular" },
              `#${r.seq} · ${r.type} · ${new Date(r.processedAt).toLocaleString()}${r.reason ? ` — ${r.reason}` : ""}`,
            ),
          ),
          el("span", { class: `chip ${chipCls}` }, r.status.toUpperCase()),
        ),
      );
    }
  }
  wrap.appendChild(makeWindow(`Phone Sync Receipts (${receipts.length})`, { tone: "azure" }, receiptList));

  // Architect audit log from phone snapshot
  const allAudit = [...(appState.snapshot?.auditLog ?? [])].reverse();
  const filterSelect = el("select", { style: "width:auto;min-width:140px;" });
  for (const st of ["all", "applied", "undone", "pending", "rejected", "failed"]) {
    const o = el("option", { value: st }, st.toUpperCase());
    if (appState.auditFilter === st) o.selected = true;
    filterSelect.appendChild(o);
  }
  filterSelect.addEventListener("change", () => {
    appState.auditFilter = filterSelect.value;
    render();
  });

  const shownAudit =
    appState.auditFilter === "all"
      ? allAudit
      : allAudit.filter((a) => a.status === appState.auditFilter);
  const auditList = el("div", { class: "flat-list" });
  if (shownAudit.length === 0) {
    auditList.appendChild(
      el("div", { class: "flat-row" }, el("span", { class: "row-sub" }, "No matching Architect audit entries.")),
    );
  } else {
    for (const a of shownAudit) {
      const expanded = appState.expandedAuditId === a.id;
      const chipCls =
        a.status === "applied"
          ? "emerald"
          : a.status === "failed"
            ? "crimson"
            : a.status === "undone"
              ? "cyan"
              : "gold";
      const content = el(
        "div",
        { class: "row-grow" },
        el("div", { class: "row-title" }, a.summary || a.tool),
        el(
          "div",
          { class: "row-sub tabular" },
          `${a.tool} · ${a.source} · ${new Date(a.time).toLocaleString()}`,
        ),
        expanded
          ? el(
              "pre",
              { class: "details-json" },
              JSON.stringify({ args: a.args, before: a.before, after: a.after, error: a.error }, null, 2),
            )
          : null,
      );
      auditList.appendChild(
        el(
          "div",
          { class: "flat-row" },
          content,
          el("span", { class: `chip ${chipCls}` }, a.status.toUpperCase()),
          makeButton(expanded ? "Hide" : "Inspect", {
            variant: "ghost",
            small: true,
            onClick: () => {
              appState.expandedAuditId = expanded ? null : a.id;
              render();
            },
          }),
        ),
      );
    }
  }
  wrap.appendChild(
    makeWindow(`Architect Audit History (${allAudit.length})`, { tone: "azure", right: filterSelect }, auditList),
  );

  wrap.appendChild(
    el(
      "div",
      { class: "row-sub" },
      "Phase B live encrypted relay (Cloudflare Worker + X25519 + XChaCha20-Poly1305) is deferred and optional. This Phase A web app works 100% offline with zero server.",
    ),
  );
  return wrap;
}

function render(): void {
  const root = document.getElementById("app");
  if (!root) return;
  root.replaceChildren();

  root.appendChild(renderTopBar());

  if (appState.progressText) {
    root.appendChild(el("div", { class: "notice tabular" }, appState.progressText));
  }

  if (appState.notice) {
    const cls =
      appState.notice.kind === "error"
        ? "notice error"
        : appState.notice.kind === "warn"
          ? "notice warn"
          : "notice";
    const bar = el(
      "div",
      { class: cls },
      el("span", {}, appState.notice.text),
      makeButton("Dismiss", {
        variant: "ghost",
        small: true,
        onClick: () => {
          appState.notice = null;
          render();
        },
      }),
    );
    root.appendChild(bar);
  }

  root.appendChild(renderTabs());

  const main = el("main");
  switch (appState.tab) {
    case "dashboard":
      main.appendChild(renderDashboardTab());
      break;
    case "vault":
      main.appendChild(renderVaultTab());
      break;
    case "curriculum":
      main.appendChild(renderCurriculumTab());
      break;
    case "ai":
      main.appendChild(renderAiCommandTab());
      break;
    case "audit":
      main.appendChild(renderAuditAndPushTab());
      break;
  }
  root.appendChild(main);
}

// Chrome PWA install hook
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  appState.deferredInstallPrompt = event as BeforeInstallPromptEvent;
  render();
});

// Register Service Worker for offline installable app shell
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

// Refresh snapshot age cleanly when tab becomes visible again (no busy polling)
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && appState.snapshot) {
    const chip = document.getElementById("snapshot-age-chip");
    if (chip) {
      chip.textContent = `Snapshot: ${formatSnapshotAge(appState.snapshot.manifest.createdAt, Date.now())}`;
    }
  }
});

// Gentle 60 s age refresh strictly while visible
setInterval(() => {
  if (document.visibilityState === "visible" && appState.snapshot) {
    const chip = document.getElementById("snapshot-age-chip");
    if (chip) {
      chip.textContent = `Snapshot: ${formatSnapshotAge(appState.snapshot.manifest.createdAt, Date.now())}`;
    }
  }
}, 60_000);

render();
