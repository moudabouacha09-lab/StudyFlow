import { describe, expect, it } from "vitest";

import {
  decodeBase64ToBytes,
  importFileToVault,
  parseImportFileCommand,
} from "../lib/nezu-import-file";
import type { VaultFsAdapter } from "../lib/vault-service";

function fakeFs(): VaultFsAdapter & { store: Map<string, Uint8Array> } {
  const store = new Map<string, Uint8Array>();
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  return {
    store,
    async ensureDir() {},
    async exists(p) {
      return store.has(p);
    },
    async stat(p) {
      const v = store.get(p);
      return { exists: !!v, isDirectory: false, size: v?.length ?? 0 };
    },
    async listDir() {
      return [];
    },
    async readText(p) {
      const v = store.get(p);
      return v ? dec.decode(v) : null;
    },
    async writeTextAtomic(p, _tmp, content) {
      store.set(p, enc.encode(content));
    },
    async copyFromExternalUri() {
      throw new Error("unused");
    },
    async writeChunksRel(p, chunks) {
      const parts: Uint8Array[] = [];
      let total = 0;
      for await (const c of chunks) {
        parts.push(c);
        total += c.length;
      }
      const out = new Uint8Array(total);
      let off = 0;
      for (const part of parts) {
        out.set(part, off);
        off += part.length;
      }
      store.set(p, out);
      return total;
    },
    async moveRel(from, to) {
      const v = store.get(from);
      if (v) store.set(to, v);
      store.delete(from);
    },
    async deleteRel(p) {
      store.delete(p);
    },
    async *readChunks(p) {
      const v = store.get(p);
      if (v) yield v;
    },
    resolveAbsoluteUri(p) {
      return `file:///vault/${p}`;
    },
  };
}

describe("parseImportFileCommand", () => {
  it("parses contentText with defaults", () => {
    const parsed = parseImportFileCommand({
      type: "import_file",
      moduleId: "physics-1",
      category: "summaries",
      filename: "pulleys.md",
      contentText: "# Pulleys",
    });
    expect(parsed.category).toBe("Summaries");
    expect(parsed.mime).toBe("text/markdown");
    expect(new TextDecoder().decode(parsed.bytes)).toBe("# Pulleys");
  });

  it("rejects traversal, bad category, and missing/dual content", () => {
    const base = { moduleId: "physics-1", category: "Summaries", filename: "a.md" };
    expect(() => parseImportFileCommand({ ...base, moduleId: "../x", contentText: "x" })).toThrow();
    expect(() => parseImportFileCommand({ ...base, category: "Secrets", contentText: "x" })).toThrow();
    expect(() => parseImportFileCommand({ ...base })).toThrow();
    expect(() =>
      parseImportFileCommand({ ...base, contentText: "x", contentBase64: "eA==" }),
    ).toThrow();
  });

  it("decodes base64 and rejects garbage", () => {
    expect([...decodeBase64ToBytes("aGVsbG8=")]).toEqual([...new TextEncoder().encode("hello")]);
    expect(() => decodeBase64ToBytes("not!base64")).toThrow();
  });
});

describe("importFileToVault", () => {
  it("writes file, updates index, dedupes by SHA", async () => {
    const fs = fakeFs();
    const parsed = parseImportFileCommand({
      moduleId: "physics-1",
      category: "Summaries",
      filename: "pulleys.md",
      contentText: "# Pulleys",
    });
    const first = await importFileToVault(fs, parsed, 1000);
    expect(first.status).toBe("added");
    if (first.status === "added") {
      expect(first.entry.path).toBe("physics-1/Summaries/pulleys.md");
    }
    expect(fs.store.has("physics-1/Summaries/pulleys.md")).toBe(true);
    const index = JSON.parse(new TextDecoder().decode(fs.store.get("vault-index.json")));
    expect(index.files).toHaveLength(1);

    const second = await importFileToVault(fs, parsed, 2000);
    expect(second.status).toBe("duplicate");
  });

  it("uniquifies same name with different content", async () => {
    const fs = fakeFs();
    const mk = (text: string) =>
      parseImportFileCommand({
        moduleId: "physics-1",
        category: "Summaries",
        filename: "notes.md",
        contentText: text,
      });
    await importFileToVault(fs, mk("one"), 1000);
    const res = await importFileToVault(fs, mk("two"), 2000);
    expect(res.status).toBe("added");
    if (res.status === "added") expect(res.entry.name).toBe("notes (2).md");
  });
});
