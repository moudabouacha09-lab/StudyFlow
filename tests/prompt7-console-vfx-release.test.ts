import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ArchitectAuditEntry } from "../lib/architect-audit";
import {
  createBackupZip,
  readPhoneExportSnapshot,
  restoreBackupZip,
} from "../lib/backup-service";
import {
  applyConsoleChangeZip,
  buildVaultEntryZipPath,
  createConsoleChangeZip,
  createEmptyConsoleSyncState,
  formatSnapshotAge,
  markConsoleCommandHandled,
  previewConsoleChangeZip,
  type ConsoleMessage,
} from "../lib/console-sync";
import { auditLedgerTotals } from "../lib/ledger";
import { migrateStorageFromV1, type KeyValueStorage } from "../lib/migration";
import { createDefaultQuestsState } from "../lib/quests-model";
import { applyGoldGrant, applyXpGrant } from "../lib/rules-engine";
import {
  createDefaultSystemSaveV2,
  V1_HUNTER_STORAGE_KEY,
} from "../lib/save-schema";
import { DEFAULT_SYSTEM_SETTINGS } from "../lib/settings-model";
import { sha256Hex } from "../lib/sha256";
import { cloneSeedSemester } from "../lib/university-s1-curriculum";
import { loadVaultIndex, type VaultFsAdapter } from "../lib/vault-service";
import {
  advanceVfxQueue,
  createEmptyVfxQueue,
  enqueueVfxEvent,
  getVfxDurationMs,
  VFX_DURATION_MS,
} from "../lib/vfx-queue";
import type { ZipRandomAccessSource, ZipSeekableSink } from "../lib/zip-stream";

function createNodeVaultFsAdapter(rootDir: string): VaultFsAdapter {
  const resolvePath = (rel: string): string => {
    const clean = rel.replace(/\\/g, "/").replace(/^\/+/, "");
    const resolved = path.resolve(rootDir, clean);
    const normRoot = path.resolve(rootDir);
    if (resolved !== normRoot && !resolved.startsWith(normRoot + path.sep)) {
      throw new Error(`Path escapes vault root: ${rel}`);
    }
    return resolved;
  };

  return {
    async ensureDir(relPath) {
      await fs.promises.mkdir(resolvePath(relPath), { recursive: true });
    },
    async exists(relPath) {
      return fs.existsSync(resolvePath(relPath));
    },
    async stat(relPath) {
      const target = resolvePath(relPath);
      if (!fs.existsSync(target)) {
        return { exists: false, isDirectory: false, size: 0 };
      }
      const st = await fs.promises.stat(target);
      return { exists: true, isDirectory: st.isDirectory(), size: st.size };
    },
    async listDir(relPath) {
      const target = resolvePath(relPath);
      if (!fs.existsSync(target)) return [];
      const entries = await fs.promises.readdir(target, { withFileTypes: true });
      return entries.map((e) => ({ name: e.name, isDirectory: e.isDirectory() }));
    },
    async readText(relPath) {
      const target = resolvePath(relPath);
      if (!fs.existsSync(target)) return null;
      return fs.promises.readFile(target, "utf8");
    },
    async writeTextAtomic(relPath, tmpRelPath, content) {
      const target = resolvePath(relPath);
      const tmp = resolvePath(tmpRelPath);
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.writeFile(tmp, content, "utf8");
      await fs.promises.rename(tmp, target);
    },
    async copyFromExternalUri(sourceUri, destRelPath) {
      const target = resolvePath(destRelPath);
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.copyFile(sourceUri, target);
    },
    async writeChunksRel(relPath, chunks) {
      const target = resolvePath(relPath);
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      const handle = await fs.promises.open(target, "w");
      let total = 0;
      try {
        for await (const chunk of chunks) {
          if (chunk.length > 0) {
            await handle.write(chunk);
            total += chunk.length;
          }
        }
      } finally {
        await handle.close();
      }
      return total;
    },
    async moveRel(fromRelPath, toRelPath) {
      const from = resolvePath(fromRelPath);
      const to = resolvePath(toRelPath);
      await fs.promises.mkdir(path.dirname(to), { recursive: true });
      await fs.promises.rename(from, to);
    },
    async deleteRel(relPath) {
      await fs.promises.rm(resolvePath(relPath), { recursive: true, force: true });
    },
    async *readChunks(relPath, chunkSize = 64 * 1024) {
      const target = resolvePath(relPath);
      if (!fs.existsSync(target)) return;
      const handle = await fs.promises.open(target, "r");
      try {
        const buffer = Buffer.allocUnsafe(chunkSize);
        let pos = 0;
        while (true) {
          const { bytesRead } = await handle.read(buffer, 0, chunkSize, pos);
          if (bytesRead <= 0) break;
          yield new Uint8Array(buffer.subarray(0, bytesRead));
          pos += bytesRead;
        }
      } finally {
        await handle.close();
      }
    },
    resolveAbsoluteUri(relPath) {
      return resolvePath(relPath);
    },
  };
}

function createNodeZipSink(zipPath: string): { sink: ZipSeekableSink; close: () => void } {
  const fd = fs.openSync(zipPath, "w+");
  let cursor = 0;
  return {
    sink: {
      async writeChunk(chunk) {
        fs.writeSync(fd, chunk, 0, chunk.length, cursor);
        cursor += chunk.length;
      },
      async writeAt(offset, data) {
        fs.writeSync(fd, data, 0, data.length, offset);
      },
      position() {
        return cursor;
      },
    },
    close() {
      fs.closeSync(fd);
    },
  };
}

function createNodeZipSource(zipPath: string): { source: ZipRandomAccessSource; close: () => void } {
  const fd = fs.openSync(zipPath, "r");
  const size = fs.fstatSync(fd).size;
  return {
    source: {
      size() {
        return size;
      },
      async readRange(offset, length) {
        const buf = Buffer.allocUnsafe(length);
        const bytesRead = fs.readSync(fd, buf, 0, length, offset);
        return new Uint8Array(buf.subarray(0, bytesRead));
      },
    },
    close() {
      fs.closeSync(fd);
    },
  };
}

function createMemoryKv(): KeyValueStorage & { dump: () => Map<string, string> } {
  const map = new Map<string, string>();
  return {
    async getItem(key) {
      return map.get(key) ?? null;
    },
    async setItem(key, value) {
      map.set(key, value);
    },
    async removeItem(key) {
      map.delete(key);
    },
    dump: () => map,
  };
}

function walkFiles(dir: string, exts: readonly string[]): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

describe("Prompt 7 — Console Snapshot & Phase A Change ZIP Protocol", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "the-system-p7-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("exports lightweight Console Snapshot ZIP with audit/sync state, zero keys, and blocks restoreBackupZip", async () => {
    const vaultDir = path.join(tmpDir, "vault_snap");
    const snapZip = path.join(tmpDir, "snapshot.zip");
    const fsAdapter = createNodeVaultFsAdapter(vaultDir);
    const t0 = Date.parse("2026-12-25T12:00:00.000Z");

    let save = createDefaultSystemSaveV2(t0);
    save = applyXpGrant(save, 300, "study_session", t0).save;
    save = applyGoldGrant(save, 120, "quest", t0).save;

    const auditEntry: ArchitectAuditEntry = {
      id: "aud_test_1",
      time: t0,
      tool: "manageQuests",
      args: { operation: "set_daily_target", targetMinutes: 90 },
      before: { dailyStudyTargetMinutes: 60 },
      after: { dailyStudyTargetMinutes: 90 },
      source: "architect_confirm",
      status: "applied",
      undoneAt: null,
      summary: "Set daily study target to 90 min",
    };

    const syncState = createEmptyConsoleSyncState();
    const dirtySettings = {
      ...DEFAULT_SYSTEM_SETTINGS,
      apiKey: "AIzaNEVER_INCLUDE_IN_SNAPSHOT",
    } as typeof DEFAULT_SYSTEM_SETTINGS;

    const sink = createNodeZipSink(snapZip);
    const created = await createBackupZip({
      sink: sink.sink,
      fs: fsAdapter,
      save,
      questsState: createDefaultQuestsState(),
      semester: cloneSeedSemester(),
      settings: dirtySettings,
      auditLog: [auditEntry],
      consoleSyncState: syncState,
      includeVaultBinaries: false,
      appVersion: "1.0.0",
      nowMs: t0,
    });
    sink.close();
    expect(created.ok).toBe(true);

    const rawBytes = fs.readFileSync(snapZip).toString("latin1");
    expect(rawBytes).not.toContain("AIzaNEVER_INCLUDE_IN_SNAPSHOT");

    const reader = createNodeZipSource(snapZip);
    const snap = await readPhoneExportSnapshot(reader.source);
    expect(snap.ok).toBe(true);
    if (snap.ok) {
      expect(snap.manifest.snapshotOnly).toBe(true);
      expect(snap.manifest.includesKeys).toBe(false);
      expect(snap.auditLog).toHaveLength(1);
      expect(snap.auditLog[0].id).toBe("aud_test_1");
    }

    // Snapshot ZIPs MUST be refused by restoreBackupZip to prevent wiping binaries
    const restoreAttempt = await restoreBackupZip({
      source: reader.source,
      fs: createNodeVaultFsAdapter(path.join(tmpDir, "vault_restore_blocked")),
    });
    reader.close();
    expect(restoreAttempt.ok).toBe(false);
    expect(formatSnapshotAge(t0, t0 + 125_000)).toBe("2m ago");
    expect(formatSnapshotAge(t0, t0 + 2 * 3_600_000 + 10 * 60_000)).toBe("2h 10m ago");
  });

  it("round-trips Change ZIP (vault >256 KB, curriculum, AI queue, forbidden reject, idempotency, dup skip, tamper reject)", async () => {
    const vaultDir = path.join(tmpDir, "vault_p7");
    const changeZip = path.join(tmpDir, "changes.zip");
    const fsAdapter = createNodeVaultFsAdapter(vaultDir);
    const t0 = Date.parse("2026-12-25T14:00:00.000Z");

    const bigFile = crypto.randomBytes(290_000); // > 256 KB chunk
    const bigSha = sha256Hex(bigFile);
    const fileZipPath = buildVaultEntryZipPath("msg_vf_1", "analysis_ch2.bin");

    const messages: ConsoleMessage[] = [
      {
        id: "msg_vf_1",
        seq: 1,
        type: "vault_add_file",
        createdAt: t0,
        payload: {
          name: "analysis_ch2.bin",
          moduleId: "analysis-1",
          category: "Cours",
          mime: "application/octet-stream",
          bytes: bigFile.length,
          sha256: bigSha,
          tags: ["ch2", "limits"],
          zipEntryPath: fileZipPath,
        },
      },
      {
        id: "msg_mod_1",
        seq: 2,
        type: "curriculum_upsert_module",
        createdAt: t0,
        payload: {
          module: {
            id: "analysis-1",
            name: "Analysis 1",
            unitType: "UEF",
            coefficient: 4,
            credits: 6,
            evaluation: [
              { key: "exam", weight: 0.6 },
              { key: "td", weight: 0.4 },
            ],
            chapters: [{ id: "ch1", title: "Real numbers", done: true }],
            primary: "INT",
            secondary: "WIS",
            stem: true,
          },
        },
      },
      {
        id: "msg_del_1",
        seq: 3,
        type: "curriculum_delete_module",
        createdAt: t0,
        payload: { moduleId: "chemistry-1" },
      },
      {
        id: "msg_meta_1",
        seq: 4,
        type: "curriculum_set_semester_meta",
        createdAt: t0,
        payload: { id: "nhsa-s1-2026", verified: true, passMark: 10, eliminatoryMark: 5 },
      },
      {
        id: "msg_ai_1",
        seq: 5,
        type: "architect_command",
        createdAt: t0,
        payload: { prompt: "Build a 5-day revision plan for Analysis 1" },
      },
    ];

    // Write valid Change ZIP first, verify createConsoleChangeZip blocks forbidden keys
    await expect(
      createConsoleChangeZip({
        sink: createNodeZipSink(path.join(tmpDir, "bad.zip")).sink,
        messages: [
          {
            id: "msg_bad",
            seq: 1,
            type: "architect_command",
            createdAt: t0,
            payload: { prompt: "cheat", totalXP: 99999 } as never,
          },
        ],
        sourceSnapshotCreatedAt: t0,
        nowMs: t0,
      }),
    ).rejects.toThrow(/forbidden key/i);

    const sink = createNodeZipSink(changeZip);
    await createConsoleChangeZip({
      sink: sink.sink,
      messages,
      fileStreams: {
        [fileZipPath]: async function* () {
          yield bigFile.subarray(0, 150_000);
          yield bigFile.subarray(150_000);
        },
      },
      sourceSnapshotCreatedAt: t0,
      nowMs: t0,
    });
    sink.close();

    // Preview without mutating disk
    const initialSem = cloneSeedSemester();
    const initialSync = createEmptyConsoleSyncState();
    const reader = createNodeZipSource(changeZip);
    const preview = await previewConsoleChangeZip(reader.source, {
      syncState: initialSync,
      existingVaultFiles: [],
      semester: initialSem,
    });
    expect(preview.ok).toBe(true);
    if (preview.ok) {
      expect(preview.newCount).toBe(5);
      expect(preview.vaultAddCount).toBe(1);
      expect(preview.curriculumCount).toBe(3);
      expect(preview.commandCount).toBe(1);
      expect(preview.invalidCount).toBe(0);
    }
    expect((await loadVaultIndex(fsAdapter)).files).toHaveLength(0);

    // Apply
    const applied = await applyConsoleChangeZip({
      source: reader.source,
      fs: fsAdapter,
      syncState: initialSync,
      semester: initialSem,
      nowMs: t0 + 1000,
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.appliedCount).toBe(4);
    expect(applied.queuedCommandsCount).toBe(1);
    expect(applied.rejectedCount).toBe(0);
    expect(applied.vaultChanged).toBe(true);
    expect(applied.semesterChanged).toBe(true);
    expect(applied.nextSemester.verified).toBe(true);
    expect(applied.nextSemester.eliminatoryMark).toBe(5);
    expect(applied.nextSemester.modules.find((m) => m.id === "chemistry-1")).toBeUndefined();
    expect(applied.nextSemester.modules.find((m) => m.id === "analysis-1")?.coefficient).toBe(4);
    expect(applied.nextSyncState.pendingCommands).toHaveLength(1);

    // Idempotency: re-applying the exact same ZIP applies ZERO changes
    const reapplied = await applyConsoleChangeZip({
      source: reader.source,
      fs: fsAdapter,
      syncState: applied.nextSyncState,
      semester: applied.nextSemester,
      nowMs: t0 + 2000,
    });
    reader.close();
    expect(reapplied.ok).toBe(true);
    if (reapplied.ok) {
      expect(reapplied.appliedCount).toBe(0);
      expect(reapplied.queuedCommandsCount).toBe(0);
      expect(reapplied.alreadyProcessedCount).toBe(5);
    }

    // Duplicate detection: NEW message ID with identical file SHA-256 is skipped
    const dupZip = path.join(tmpDir, "dup.zip");
    const dupPath = buildVaultEntryZipPath("msg_vf_dup", "copy_of_analysis.bin");
    const dupSink = createNodeZipSink(dupZip);
    await createConsoleChangeZip({
      sink: dupSink.sink,
      messages: [
        {
          id: "msg_vf_dup",
          seq: 1,
          type: "vault_add_file",
          createdAt: t0 + 3000,
          payload: {
            name: "copy_of_analysis.bin",
            moduleId: "analysis-1",
            category: "Cours",
            mime: "application/octet-stream",
            bytes: bigFile.length,
            sha256: bigSha,
            tags: [],
            zipEntryPath: dupPath,
          },
        },
      ],
      fileStreams: {
        [dupPath]: async function* () {
          yield bigFile;
        },
      },
      sourceSnapshotCreatedAt: t0,
      nowMs: t0 + 3000,
    });
    dupSink.close();

    const dupReader = createNodeZipSource(dupZip);
    const dupApply = await applyConsoleChangeZip({
      source: dupReader.source,
      fs: fsAdapter,
      syncState: applied.nextSyncState,
      semester: applied.nextSemester,
      nowMs: t0 + 4000,
    });
    dupReader.close();
    expect(dupApply.ok).toBe(true);
    if (dupApply.ok) {
      expect(dupApply.skippedDuplicateCount).toBe(1);
      expect(dupApply.nextVaultIndex.files).toHaveLength(1);
    }

    // Mark queued AI command handled -> removes from pending & updates receipt
    const handled = markConsoleCommandHandled(
      applied.nextSyncState,
      "msg_ai_1",
      "applied",
      t0 + 5000,
      "Ran on phone.",
    );
    expect(handled.pendingCommands).toHaveLength(0);
    expect(handled.receipts.find((r) => r.id === "msg_ai_1")?.status).toBe("applied");

    // Tamper 1 byte inside Change ZIP binary payload -> rejected safely
    const tamperedPath = path.join(tmpDir, "tampered_change.zip");
    const tamperedBytes = fs.readFileSync(dupZip);
    const idx = tamperedBytes.indexOf(bigFile.subarray(0, 32));
    expect(idx).toBeGreaterThan(0);
    tamperedBytes[idx + 50] ^= 0xff;
    fs.writeFileSync(tamperedPath, tamperedBytes);

    const freshVault = createNodeVaultFsAdapter(path.join(tmpDir, "vault_tamper_safe"));
    const tamperReader = createNodeZipSource(tamperedPath);
    const tamperRes = await applyConsoleChangeZip({
      source: tamperReader.source,
      fs: freshVault,
      syncState: createEmptyConsoleSyncState(),
      semester: cloneSeedSemester(),
      nowMs: t0 + 6000,
    });
    tamperReader.close();
    expect(tamperRes.ok).toBe(true);
    if (tamperRes.ok) {
      expect(tamperRes.rejectedCount).toBe(1);
      expect(tamperRes.nextVaultIndex.files).toHaveLength(0);
    }
  });
});

describe("Prompt 7 — Non-stacking Big VFX Queue (§4.3 & §4.4)", () => {
  it("queues big effects FIFO without stacking, deduplicates IDs, and suppresses vignettes in Ultra Saver", () => {
    let q = createEmptyVfxQueue();
    q = enqueueVfxEvent(q, {
      id: "warn_1",
      kind: "penalty_warning",
      title: "PENALTY",
    });
    q = enqueueVfxEvent(q, {
      id: "lvl_1",
      kind: "level_up",
      newLevel: 10,
      previousRank: "E",
      newRank: "D",
      rankChanged: true,
      freeStatPointsGained: 3,
      goldGained: 50,
    });
    // Duplicate id ignored
    q = enqueueVfxEvent(q, {
      id: "lvl_1",
      kind: "level_up",
      newLevel: 10,
      previousRank: "E",
      newRank: "D",
      rankChanged: true,
      freeStatPointsGained: 3,
      goldGained: 50,
    });

    expect(q.active?.id).toBe("warn_1");
    expect(q.pending).toHaveLength(1);
    expect(getVfxDurationMs(q.active!)).toBe(VFX_DURATION_MS.warningVignette);

    q = advanceVfxQueue(q);
    expect(q.active?.id).toBe("lvl_1");
    expect(getVfxDurationMs(q.active!)).toBe(VFX_DURATION_MS.levelUp);
    expect(q.pending).toHaveLength(0);

    q = advanceVfxQueue(q);
    expect(q.active).toBeNull();

    // Ultra Battery Saver suppresses red_gate_warning / penalty_warning vignettes
    const suppressed = enqueueVfxEvent(
      createEmptyVfxQueue(),
      { id: "rg_1", kind: "red_gate_warning", title: "RED GATE" },
      { ultraBatterySaver: true },
    );
    expect(suppressed.active).toBeNull();
    expect(suppressed.pending).toHaveLength(0);
    expect(
      getVfxDurationMs({ id: "ar_1", kind: "arise", shadowId: "igris" }),
    ).toBeLessThan(2000);
  });
});

describe("Prompt 7 — Automated Release Audit (§9.2)", () => {
  const repoRoot = path.resolve(__dirname, "..");

  it("has zero idle timers/loops on v2 screens, zero expo-av, zero silent-mode overrides in lib/, and zero hardcoded keys", () => {
    const idleScreenFiles = [
      path.join(repoRoot, "app", "(tabs)", "index.tsx"),
      path.join(repoRoot, "app", "(tabs)", "quests.tsx"),
      path.join(repoRoot, "app", "(tabs)", "space.tsx"),
      path.join(repoRoot, "app", "(tabs)", "architect.tsx"),
      path.join(repoRoot, "app", "(tabs)", "arsenal.tsx"),
      ...walkFiles(path.join(repoRoot, "app", "context"), [".tsx"]).filter((f) =>
        path.basename(f).startsWith("system-"),
      ),
    ];

    for (const file of idleScreenFiles) {
      const content = fs.readFileSync(file, "utf8");
      expect(content, `Idle setInterval in ${file}`).not.toMatch(/\bsetInterval\s*\(/);
      expect(content, `Idle withRepeat in ${file}`).not.toMatch(/\bwithRepeat\s*\(/);
    }

    const scanTargets = [
      ...walkFiles(path.join(repoRoot, "app"), [".ts", ".tsx"]),
      ...walkFiles(path.join(repoRoot, "components"), [".ts", ".tsx"]),
      ...walkFiles(path.join(repoRoot, "lib"), [".ts", ".tsx"]),
      ...walkFiles(path.join(repoRoot, "constants"), [".ts", ".tsx"]),
      ...walkFiles(path.join(repoRoot, "console", "src"), [".ts", ".tsx"]),
    ];

    for (const file of scanTargets) {
      const content = fs.readFileSync(file, "utf8");
      expect(content, `expo-av reference in ${file}`).not.toMatch(/from\s+["']expo-av["']/);
      expect(content, `Hardcoded Google key in ${file}`).not.toMatch(/AIza[0-9A-Za-z\-_]{20,}/);
      expect(content, `Hardcoded sk- key in ${file}`).not.toMatch(/sk-[0-9A-Za-z]{20,}/);
    }

    for (const file of walkFiles(path.join(repoRoot, "lib"), [".ts", ".tsx"])) {
      const content = fs.readFileSync(file, "utf8");
      expect(content, `Silent mode override in ${file}`).not.toMatch(/playsInSilentMode:\s*true/);
    }
  });

  it("repeats v1 migration idempotently on fresh storage with zero ledger drift", async () => {
    const kv = createMemoryKv();
    await kv.setItem(
      V1_HUNTER_STORAGE_KEY,
      JSON.stringify({
        totalXP: 1250,
        coins: 480,
        rank: "D",
        unlockedEquipment: ["wooden_sword"],
        equippedWeapon: "wooden_sword",
        legendaryWeapons: [],
        shadowArmy: [{ id: "kasaka", arisen: true, arisenAt: "2026-12-01T10:00:00.000Z" }],
        skills: [],
        skillPoints: 2,
        streak: 3,
      }),
    );

    const first = await migrateStorageFromV1(kv, { nowMs: 1_766_000_000_000 });
    expect(first.status).toBe("migrated");
    if (first.status !== "migrated") return;
    expect(
      auditLedgerTotals(
        first.save.ledger,
        first.save.player.totalXP,
        first.save.player.gold,
      ).ok,
    ).toBe(true);

    const second = await migrateStorageFromV1(kv, { nowMs: 1_766_000_050_000 });
    expect(second.status).toBe("already_v2");
  });

  it("verifies built Chrome Control Panel PWA artifacts exist in console/dist/", () => {
    const distDir = path.join(repoRoot, "console", "dist");
    const required = [
      "index.html",
      "app.js",
      "styles.css",
      "manifest.webmanifest",
      "sw.js",
      "icon.png",
      "fonts/ChakraPetch-Bold.ttf",
      "fonts/IBMPlexSans-Regular.ttf",
      "fonts/Cairo-Regular.ttf",
    ];
    for (const rel of required) {
      const full = path.join(distDir, rel);
      expect(fs.existsSync(full), `Missing console PWA artifact: ${rel}`).toBe(true);
    }
  });
});
