import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  createBackupZip,
  previewBackupZip,
  restoreBackupZip,
} from "../lib/backup-service";
import { TIME_CONSTANTS } from "../lib/balance";
import { auditLedgerTotals } from "../lib/ledger";
import { createDefaultQuestsState } from "../lib/quests-model";
import { applyGoldGrant, applyXpGrant } from "../lib/rules-engine";
import { createDefaultSystemSaveV2, validateSystemSaveV2 } from "../lib/save-schema";
import { DEFAULT_SYSTEM_SETTINGS } from "../lib/settings-model";
import { Sha256Hasher, sha256Hex, sha256Utf8Hex } from "../lib/sha256";
import { NHSAST_S1_SEED_SEMESTER } from "../lib/university-s1-curriculum";
import {
  VAULT_INDEX_TMP_FILE_NAME,
  filterVaultFiles,
  suggestVaultPlacement,
} from "../lib/vault-model";
import {
  commitStagedImport,
  loadVaultIndex,
  moveVaultFileToTrash,
  purgeExpiredTrash,
  rebuildVaultIndex,
  restoreVaultFileFromTrash,
  stageBatchImport,
  type VaultFsAdapter,
} from "../lib/vault-service";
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

function createNodeZipSink(zipPath: string): { sink: ZipSeekableSink; close: () => Promise<void> } {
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
    async close() {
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

describe("Prompt 5 — Pure TS SHA-256, SPACE vault dedup, trash, and streaming ZIP backup/restore", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "the-system-p5-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("matches node:crypto SHA-256 byte-for-byte across boundaries and multi-chunk > 1 MB", () => {
    const cases: Uint8Array[] = [
      new Uint8Array(0),
      Buffer.from("abc", "utf8"),
      Buffer.alloc(55, 0x61),
      Buffer.alloc(56, 0x62),
      Buffer.alloc(64, 0x63),
      Buffer.alloc(119, 0x64),
    ];

    for (const buf of cases) {
      const expected = crypto.createHash("sha256").update(buf).digest("hex");
      expect(sha256Hex(buf)).toBe(expected);
    }

    expect(sha256Utf8Hex("THE SYSTEM — by the Architect")).toBe(
      crypto.createHash("sha256").update("THE SYSTEM — by the Architect", "utf8").digest("hex"),
    );

    // > 1 MB streamed in uneven chunks
    const big = crypto.randomBytes(1024 * 1024 + 137);
    const hasher = new Sha256Hasher();
    const chunkSizes = [7, 63, 64, 65, 4096, 131072];
    let offset = 0;
    let idx = 0;
    while (offset < big.length) {
      const take = Math.min(chunkSizes[idx % chunkSizes.length], big.length - offset);
      hasher.update(big.subarray(offset, offset + take));
      offset += take;
      idx += 1;
    }
    expect(hasher.digestHex()).toBe(crypto.createHash("sha256").update(big).digest("hex"));
  });

  it("importing the same folder twice adds nothing, atomic index leaves no .tmp, rebuild recovers", async () => {
    const srcDir = path.join(tmpDir, "source_folder");
    const vaultDir = path.join(tmpDir, "StudyFlowVault");
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(path.join(srcDir, "algebra_td3.pdf"), "PDF-DATA-ALGEBRA-TD3");
    fs.writeFileSync(path.join(srcDir, "physics_notes.md"), "# Physics 1\n- Kinematics");
    // Same content under a different filename inside the SAME folder
    fs.writeFileSync(path.join(srcDir, "algebra_td3_copy.pdf"), "PDF-DATA-ALGEBRA-TD3");

    const adapter = createNodeVaultFsAdapter(vaultDir);
    const t0 = Date.parse("2026-12-20T10:00:00.000Z");

    const sources = [
      { sourceUri: path.join(srcDir, "algebra_td3.pdf"), name: "algebra_td3.pdf" },
      { sourceUri: path.join(srcDir, "algebra_td3_copy.pdf"), name: "algebra_td3_copy.pdf" },
      { sourceUri: path.join(srcDir, "physics_notes.md"), name: "physics_notes.md" },
    ];

    const stage1 = await stageBatchImport(adapter, sources, NHSAST_S1_SEED_SEMESTER.modules, t0);
    expect(stage1.staged).toHaveLength(2);
    expect(stage1.skippedDuplicates).toHaveLength(1);
    expect(stage1.skippedDuplicates[0].reason).toBe("duplicate_in_batch");

    const commit1 = await commitStagedImport(adapter, stage1.staged, t0);
    expect(commit1.added).toHaveLength(2);
    expect(fs.existsSync(path.join(vaultDir, VAULT_INDEX_TMP_FILE_NAME))).toBe(false);

    // Placement suggestions matched module + category accurately
    expect(suggestVaultPlacement("algebra_td3.pdf", "application/pdf", NHSAST_S1_SEED_SEMESTER.modules))
      .toEqual({ moduleId: "algebra-1", category: "TD" });
    expect(filterVaultFiles(commit1.index.files, { query: "physics" })).toHaveLength(1);

    // Importing the EXACT same folder a second time adds ZERO files
    const stage2 = await stageBatchImport(adapter, sources, NHSAST_S1_SEED_SEMESTER.modules, t0 + 1000);
    expect(stage2.staged).toHaveLength(0);
    expect(stage2.skippedDuplicates).toHaveLength(3);
    expect(stage2.skippedDuplicates.every((s) => s.reason === "already_in_vault")).toBe(true);
    const afterSecond = await loadVaultIndex(adapter);
    expect(afterSecond.files).toHaveLength(2);

    // Delete vault-index.json and verify rebuildIndex reconstructs everything with identical hashes
    const originalHashes = new Map(afterSecond.files.map((f) => [f.path, f.sha256]));
    fs.unlinkSync(path.join(vaultDir, "vault-index.json"));
    const rebuilt = await rebuildVaultIndex(adapter, t0 + 2000);
    expect(rebuilt.indexedCount).toBe(2);
    for (const file of rebuilt.index.files) {
      expect(file.sha256).toBe(originalHashes.get(file.path));
    }
  });

  it("soft-deletes to .trash, restores cleanly, and auto-purges strictly at 30 days", async () => {
    const srcDir = path.join(tmpDir, "src_trash");
    const vaultDir = path.join(tmpDir, "vault_trash");
    fs.mkdirSync(srcDir, { recursive: true });
    const f1 = path.join(srcDir, "chem_summary.txt");
    fs.writeFileSync(f1, "Chemistry chapter 1 notes");

    const adapter = createNodeVaultFsAdapter(vaultDir);
    const t0 = Date.parse("2026-12-01T12:00:00.000Z");

    const staged = await stageBatchImport(
      adapter,
      [{ sourceUri: f1, name: "chem_summary.txt" }],
      NHSAST_S1_SEED_SEMESTER.modules,
      t0,
    );
    const committed = await commitStagedImport(adapter, staged.staged, t0);
    const fileId = committed.added[0].id;

    // Move to .trash & restore
    const trashed = await moveVaultFileToTrash(adapter, fileId, t0);
    expect(trashed.index.files).toHaveLength(0);
    expect(trashed.trash.items).toHaveLength(1);
    expect(fs.existsSync(path.join(vaultDir, trashed.trashed.trashPath))).toBe(true);

    const restored = await restoreVaultFileFromTrash(adapter, fileId, t0 + 5000);
    expect(restored.index.files).toHaveLength(1);
    expect(restored.trash.items).toHaveLength(0);

    // Trash again, verify 29 days kept, 30 days purged
    const trashed2 = await moveVaultFileToTrash(adapter, fileId, t0 + 10_000);
    const at29 = await purgeExpiredTrash(
      adapter,
      t0 + 10_000 + 29 * TIME_CONSTANTS.msPerDay,
    );
    expect(at29.purgedCount).toBe(0);
    expect(at29.trash.items).toHaveLength(1);

    const at30 = await purgeExpiredTrash(
      adapter,
      t0 + 10_000 + 30 * TIME_CONSTANTS.msPerDay,
    );
    expect(at30.purgedCount).toBe(1);
    expect(at30.trash.items).toHaveLength(0);
    expect(fs.existsSync(path.join(vaultDir, trashed2.trashed.trashPath))).toBe(false);
  });

  it("streams backup ZIP (excluding keys), previews safely, restores on clean install with matching SHA-256, and rejects tampered archives", async () => {
    const srcDir = path.join(tmpDir, "src_bk");
    const vaultA = path.join(tmpDir, "vault_a");
    const vaultB = path.join(tmpDir, "vault_b_clean");
    const zipPath = path.join(tmpDir, "backup.zip");
    fs.mkdirSync(srcDir, { recursive: true });
    fs.mkdirSync(vaultB, { recursive: true });

    const binaryData = crypto.randomBytes(310_000); // > 1 zip chunk (256 KB)
    const binPath = path.join(srcDir, "analysis_lecture.bin");
    const txtPath = path.join(srcDir, "analysis_summary.md");
    fs.writeFileSync(binPath, binaryData);
    fs.writeFileSync(txtPath, "# Analysis 1\nLimits and continuity.");

    const fsA = createNodeVaultFsAdapter(vaultA);
    const t0 = Date.parse("2026-12-22T09:00:00.000Z");

    const staged = await stageBatchImport(
      fsA,
      [
        { sourceUri: binPath, name: "analysis_lecture.bin" },
        { sourceUri: txtPath, name: "analysis_summary.md" },
      ],
      NHSAST_S1_SEED_SEMESTER.modules,
      t0,
    );
    const committed = await commitStagedImport(fsA, staged.staged, t0);
    expect(committed.added).toHaveLength(2);

    let save = createDefaultSystemSaveV2(t0);
    save = applyXpGrant(save, 450, "study_session", t0).save;
    save = applyGoldGrant(save, 220, "quest", t0).save;

    // Inject a synthetic secret property to prove allowlist strips it cleanly.
    const dirtySettings = {
      ...DEFAULT_SYSTEM_SETTINGS,
      apiKey: "SECRET_SHOULD_NEVER_APPEAR_IN_ZIP",
      fallbackKey: "SECRET_TWO",
    } as typeof DEFAULT_SYSTEM_SETTINGS;

    const sinkHandle = createNodeZipSink(zipPath);
    const created = await createBackupZip({
      sink: sinkHandle.sink,
      fs: fsA,
      save,
      questsState: createDefaultQuestsState(),
      semester: NHSAST_S1_SEED_SEMESTER,
      settings: dirtySettings,
      appVersion: "1.0.0",
      nowMs: t0,
    });
    await sinkHandle.close();
    expect(created.ok).toBe(true);

    // Ensure secret never appears anywhere in raw ZIP bytes
    const rawZipText = fs.readFileSync(zipPath).toString("latin1");
    expect(rawZipText).not.toContain("SECRET_SHOULD_NEVER_APPEAR_IN_ZIP");
    expect(rawZipText).not.toContain("SECRET_TWO");

    // Preview does NOT write to vaultB
    const srcHandle1 = createNodeZipSource(zipPath);
    const preview = await previewBackupZip(srcHandle1.source);
    expect(preview.ok).toBe(true);
    if (preview.ok) {
      expect(preview.vaultFileCount).toBe(2);
      expect(preview.totalXP).toBe(450);
      expect(preview.gold).toBe(save.player.gold);
      expect(preview.missingVaultEntries).toEqual([]);
    }
    expect(fs.readdirSync(vaultB)).toHaveLength(0);

    // Full restore onto clean vaultB
    const fsB = createNodeVaultFsAdapter(vaultB);
    const restored = await restoreBackupZip({ source: srcHandle1.source, fs: fsB });
    srcHandle1.close();
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.verifiedHashesCount).toBe(2);
    expect(validateSystemSaveV2(restored.save).ok).toBe(true);
    expect(
      auditLedgerTotals(
        restored.save.ledger,
        restored.save.player.totalXP,
        restored.save.player.gold,
      ).ok,
    ).toBe(true);

    // Compare every restored file hash against original vaultA index
    const indexB = await loadVaultIndex(fsB);
    expect(indexB.files).toHaveLength(2);
    for (const origFile of committed.added) {
      const restoredPath = path.join(vaultB, origFile.path);
      const actualHash = crypto
        .createHash("sha256")
        .update(fs.readFileSync(restoredPath))
        .digest("hex");
      expect(actualHash).toBe(origFile.sha256);
    }

    // Tamper 1 byte inside binary payload & ensure restore rejects cleanly without touching sentinel
    const tamperedPath = path.join(tmpDir, "backup_tampered.zip");
    const tamperedBuf = fs.readFileSync(zipPath);
    const markerOffset = tamperedBuf.indexOf(binaryData.subarray(0, 32));
    expect(markerOffset).toBeGreaterThan(0);
    tamperedBuf[markerOffset + 100] ^= 0xff;
    fs.writeFileSync(tamperedPath, tamperedBuf);

    const vaultC = path.join(tmpDir, "vault_c_safe");
    fs.mkdirSync(vaultC, { recursive: true });
    fs.writeFileSync(path.join(vaultC, "keep_me.txt"), "safe");
    const fsC = createNodeVaultFsAdapter(vaultC);
    const tamperedReader = createNodeZipSource(tamperedPath);
    const tamperedRes = await restoreBackupZip({ source: tamperedReader.source, fs: fsC });
    tamperedReader.close();
    expect(tamperedRes.ok).toBe(false);
    expect(fs.existsSync(path.join(vaultC, "keep_me.txt"))).toBe(true);
  });
});
