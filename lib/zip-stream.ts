/**
 * Pure TypeScript streaming PKWARE ZIP reader/writer (method 0 STORE, UTF-8
 * flag 0x0800, IEEE CRC-32). Zero npm dependencies.
 *
 * Uses seekable sink/source abstractions so large media files can be streamed
 * chunk-by-chunk during backup and restore without buffering the whole archive
 * in memory.
 */

import { VAULT_BALANCE } from "./balance";
import { Sha256Hasher, utf8Encode } from "./sha256";

const SIG_LOCAL_HEADER = 0x04034b50;
const SIG_CENTRAL_HEADER = 0x02014b50;
const SIG_EOCD = 0x06054b50;
const UTF8_FLAG = 0x0800;
const VERSION_NEEDED = 20;
const MAX_EOCD_SEARCH = 65557; // 22-byte EOCD + max 65535-byte comment

// ── IEEE CRC-32 ──────────────────────────────────────────────────────────

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let j = 0; j < 8; j += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

export class Crc32 {
  private crc = 0xffffffff;

  update(chunk: Uint8Array): this {
    let c = this.crc;
    for (let i = 0; i < chunk.length; i += 1) {
      c = CRC32_TABLE[(c ^ chunk[i]) & 0xff] ^ (c >>> 8);
    }
    this.crc = c;
    return this;
  }

  digest(): number {
    return (this.crc ^ 0xffffffff) >>> 0;
  }
}

// ── UTF-8 Decoder (Hermes / Node safe) ───────────────────────────────────

function utf8Decode(bytes: Uint8Array): string {
  if (typeof TextDecoder !== "undefined") {
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  }
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const b1 = bytes[i++];
    if (b1 < 0x80) {
      out += String.fromCharCode(b1);
    } else if ((b1 & 0xe0) === 0xc0 && i < bytes.length) {
      const b2 = bytes[i++];
      out += String.fromCharCode(((b1 & 0x1f) << 6) | (b2 & 0x3f));
    } else if ((b1 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      out += String.fromCharCode(
        ((b1 & 0x0f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f),
      );
    } else if ((b1 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      const b4 = bytes[i++];
      const code =
        ((b1 & 0x07) << 18) |
        ((b2 & 0x3f) << 12) |
        ((b3 & 0x3f) << 6) |
        (b4 & 0x3f);
      const offset = code - 0x10000;
      out += String.fromCharCode(
        0xd800 + (offset >> 10),
        0xdc00 + (offset & 0x3ff),
      );
    } else {
      out += "\uFFFD";
    }
  }
  return out;
}

// ── DOS date/time helpers ────────────────────────────────────────────────

function msToDosDateTime(mtimeMs: number): { dosTime: number; dosDate: number } {
  const date = new Date(Number.isFinite(mtimeMs) && mtimeMs > 0 ? mtimeMs : Date.now());
  const year = Math.max(1980, Math.min(2107, date.getUTCFullYear()));
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = Math.floor(date.getUTCSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

function dosDateTimeToMs(dosTime: number, dosDate: number): number {
  const year = ((dosDate >>> 9) & 0x7f) + 1980;
  const month = Math.max(1, (dosDate >>> 5) & 0x0f) - 1;
  const day = Math.max(1, dosDate & 0x1f);
  const hours = (dosTime >>> 11) & 0x1f;
  const minutes = (dosTime >>> 5) & 0x3f;
  const seconds = (dosTime & 0x1f) * 2;
  return Date.UTC(year, month, day, hours, minutes, seconds);
}

// ── Public Types & Path Validation ───────────────────────────────────────

export type ZipSeekableSink = {
  writeChunk(chunk: Uint8Array): Promise<void>;
  writeAt(offset: number, data: Uint8Array): Promise<void>;
  position(): number;
};

export type ZipRandomAccessSource = {
  size(): number;
  readRange(offset: number, length: number): Promise<Uint8Array>;
};

export type ZipWriteEntry = {
  name: string;
  mtimeMs?: number;
  data?: Uint8Array;
  readChunks?: () => AsyncIterable<Uint8Array>;
};

export type ZipEntryRecord = {
  name: string;
  compressionMethod: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  mtimeMs: number;
};

export type ZipWriteDigest = {
  crc32: number;
  bytes: number;
  sha256: string;
};

export type ZipWriteResult = {
  totalBytes: number;
  entryCount: number;
  entryDigests: Record<string, ZipWriteDigest>;
};

export function validateZipEntryName(name: string): void {
  if (!name || name.length === 0) {
    throw new Error("ZIP entry name cannot be empty.");
  }
  if (name.includes("\0")) {
    throw new Error(`ZIP entry name contains null byte: "${name}".`);
  }
  if (name.startsWith("/")) {
    throw new Error(`ZIP entry name must be relative: "${name}".`);
  }
  if (name.includes("\\")) {
    throw new Error(`ZIP entry name must use forward slashes: "${name}".`);
  }
  const segments = name.split("/");
  if (segments.some((seg) => seg === "..")) {
    throw new Error(`ZIP entry name escapes root: "${name}".`);
  }
}

// ── Streaming Writer ─────────────────────────────────────────────────────

type WrittenCentralEntry = {
  nameBytes: Uint8Array;
  dosTime: number;
  dosDate: number;
  crc32: number;
  size: number;
  localHeaderOffset: number;
};

export async function writeStreamingZip(
  sink: ZipSeekableSink,
  entries: readonly ZipWriteEntry[],
  onProgress?: (current: number, total: number, entryName: string) => void,
): Promise<ZipWriteResult> {
  const centralEntries: WrittenCentralEntry[] = [];
  const entryDigests: Record<string, ZipWriteDigest> = {};

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    validateZipEntryName(entry.name);
    onProgress?.(i + 1, entries.length, entry.name);

    const nameBytes = utf8Encode(entry.name);
    const { dosTime, dosDate } = msToDosDateTime(entry.mtimeMs ?? Date.now());
    const localHeaderOffset = sink.position();

    // 30-byte Local File Header (CRC & sizes patched after streaming data).
    const lfh = new Uint8Array(30 + nameBytes.length);
    const lfhView = new DataView(lfh.buffer);
    lfhView.setUint32(0, SIG_LOCAL_HEADER, true);
    lfhView.setUint16(4, VERSION_NEEDED, true);
    lfhView.setUint16(6, UTF8_FLAG, true);
    lfhView.setUint16(8, 0, true); // STORE
    lfhView.setUint16(10, dosTime, true);
    lfhView.setUint16(12, dosDate, true);
    lfhView.setUint32(14, 0, true); // crc32 placeholder
    lfhView.setUint32(18, 0, true); // compressed size placeholder
    lfhView.setUint32(22, 0, true); // uncompressed size placeholder
    lfhView.setUint16(26, nameBytes.length, true);
    lfhView.setUint16(28, 0, true); // extra length
    lfh.set(nameBytes, 30);
    await sink.writeChunk(lfh);

    const crc = new Crc32();
    const hasher = new Sha256Hasher();
    let bytesWritten = 0;

    if (entry.readChunks) {
      for await (const chunk of entry.readChunks()) {
        if (chunk.length > 0) {
          crc.update(chunk);
          hasher.update(chunk);
          await sink.writeChunk(chunk);
          bytesWritten += chunk.length;
        }
      }
    } else if (entry.data && entry.data.length > 0) {
      crc.update(entry.data);
      hasher.update(entry.data);
      await sink.writeChunk(entry.data);
      bytesWritten = entry.data.length;
    }

    if (bytesWritten > 0xffffffff) {
      throw new Error(`Entry "${entry.name}" exceeds 4 GiB ZIP32 limit.`);
    }

    const finalCrc = crc.digest();
    const patch = new Uint8Array(12);
    const patchView = new DataView(patch.buffer);
    patchView.setUint32(0, finalCrc, true);
    patchView.setUint32(4, bytesWritten, true);
    patchView.setUint32(8, bytesWritten, true);
    await sink.writeAt(localHeaderOffset + 14, patch);

    centralEntries.push({
      nameBytes,
      dosTime,
      dosDate,
      crc32: finalCrc,
      size: bytesWritten,
      localHeaderOffset,
    });
    entryDigests[entry.name] = {
      crc32: finalCrc,
      bytes: bytesWritten,
      sha256: hasher.digestHex(),
    };
  }

  const centralDirOffset = sink.position();
  for (const ce of centralEntries) {
    const cdh = new Uint8Array(46 + ce.nameBytes.length);
    const cdhView = new DataView(cdh.buffer);
    cdhView.setUint32(0, SIG_CENTRAL_HEADER, true);
    cdhView.setUint16(4, VERSION_NEEDED, true); // version made by
    cdhView.setUint16(6, VERSION_NEEDED, true); // version needed
    cdhView.setUint16(8, UTF8_FLAG, true);
    cdhView.setUint16(10, 0, true); // STORE
    cdhView.setUint16(12, ce.dosTime, true);
    cdhView.setUint16(14, ce.dosDate, true);
    cdhView.setUint32(16, ce.crc32, true);
    cdhView.setUint32(20, ce.size, true);
    cdhView.setUint32(24, ce.size, true);
    cdhView.setUint16(28, ce.nameBytes.length, true);
    cdhView.setUint16(30, 0, true); // extra length
    cdhView.setUint16(32, 0, true); // comment length
    cdhView.setUint16(34, 0, true); // disk number start
    cdhView.setUint16(36, 0, true); // internal attrs
    cdhView.setUint32(38, 0, true); // external attrs
    cdhView.setUint32(42, ce.localHeaderOffset, true);
    cdh.set(ce.nameBytes, 46);
    await sink.writeChunk(cdh);
  }

  const centralDirSize = sink.position() - centralDirOffset;
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, SIG_EOCD, true);
  eocdView.setUint16(4, 0, true); // disk number
  eocdView.setUint16(6, 0, true); // cd start disk
  eocdView.setUint16(8, centralEntries.length, true);
  eocdView.setUint16(10, centralEntries.length, true);
  eocdView.setUint32(12, centralDirSize, true);
  eocdView.setUint32(16, centralDirOffset, true);
  eocdView.setUint16(20, 0, true); // comment length
  await sink.writeChunk(eocd);

  return {
    totalBytes: sink.position(),
    entryCount: centralEntries.length,
    entryDigests,
  };
}

// ── Random-Access Reader ─────────────────────────────────────────────────

export async function readZipCentralDirectory(
  source: ZipRandomAccessSource,
): Promise<ZipEntryRecord[]> {
  const fileSize = source.size();
  if (fileSize < 22) {
    throw new Error("Invalid ZIP archive: file is smaller than 22 bytes.");
  }

  const tailLen = Math.min(fileSize, MAX_EOCD_SEARCH);
  const tailOffset = fileSize - tailLen;
  const tail = await source.readRange(tailOffset, tailLen);
  const tailView = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);

  let eocdPos = -1;
  for (let i = tail.length - 22; i >= 0; i -= 1) {
    if (tailView.getUint32(i, true) === SIG_EOCD) {
      const commentLen = tailView.getUint16(i + 20, true);
      if (i + 22 + commentLen === tail.length) {
        eocdPos = i;
        break;
      }
    }
  }
  if (eocdPos < 0) {
    throw new Error("Invalid ZIP archive: end-of-central-directory record not found.");
  }

  const entryCount = tailView.getUint16(eocdPos + 10, true);
  const cdSize = tailView.getUint32(eocdPos + 12, true);
  const cdOffset = tailView.getUint32(eocdPos + 16, true);
  if (cdOffset + cdSize > fileSize) {
    throw new Error("Corrupt ZIP archive: central directory extends past EOF.");
  }

  const cdBytes = await source.readRange(cdOffset, cdSize);
  const cdView = new DataView(cdBytes.buffer, cdBytes.byteOffset, cdBytes.byteLength);
  const records: ZipEntryRecord[] = [];
  let cursor = 0;

  for (let i = 0; i < entryCount; i += 1) {
    if (cursor + 46 > cdBytes.length) {
      throw new Error("Corrupt ZIP archive: truncated central directory entry.");
    }
    const sig = cdView.getUint32(cursor, true);
    if (sig !== SIG_CENTRAL_HEADER) {
      throw new Error("Corrupt ZIP archive: bad central directory header signature.");
    }
    const compressionMethod = cdView.getUint16(cursor + 10, true);
    const dosTime = cdView.getUint16(cursor + 12, true);
    const dosDate = cdView.getUint16(cursor + 14, true);
    const crc32 = cdView.getUint32(cursor + 16, true);
    const compressedSize = cdView.getUint32(cursor + 20, true);
    const uncompressedSize = cdView.getUint32(cursor + 24, true);
    const nameLen = cdView.getUint16(cursor + 28, true);
    const extraLen = cdView.getUint16(cursor + 30, true);
    const commentLen = cdView.getUint16(cursor + 32, true);
    const localHeaderOffset = cdView.getUint32(cursor + 42, true);

    const nameEnd = cursor + 46 + nameLen;
    if (nameEnd > cdBytes.length) {
      throw new Error("Corrupt ZIP archive: truncated entry filename.");
    }
    const name = utf8Decode(cdBytes.subarray(cursor + 46, nameEnd));
    validateZipEntryName(name);

    records.push({
      name,
      compressionMethod,
      crc32,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      mtimeMs: dosDateTimeToMs(dosTime, dosDate),
    });

    cursor = nameEnd + extraLen + commentLen;
  }

  return records;
}

export async function extractZipEntryStreaming(
  source: ZipRandomAccessSource,
  entry: ZipEntryRecord,
  onChunk: (chunk: Uint8Array) => Promise<void> | void,
  chunkSize: number = VAULT_BALANCE.zipChunkBytes,
): Promise<{ bytesRead: number; crc32: number; sha256: string }> {
  if (entry.compressionMethod !== 0) {
    throw new Error(
      `Unsupported compression method ${entry.compressionMethod} for "${entry.name}". Only STORE (0) ZIP backups are supported.`,
    );
  }
  const lfh = await source.readRange(entry.localHeaderOffset, 30);
  if (lfh.length < 30) {
    throw new Error(`Corrupt ZIP archive: truncated local header for "${entry.name}".`);
  }
  const lfhView = new DataView(lfh.buffer, lfh.byteOffset, lfh.byteLength);
  if (lfhView.getUint32(0, true) !== SIG_LOCAL_HEADER) {
    throw new Error(`Corrupt ZIP archive: bad local header signature for "${entry.name}".`);
  }
  const lfNameLen = lfhView.getUint16(26, true);
  const lfExtraLen = lfhView.getUint16(28, true);
  const dataOffset = entry.localHeaderOffset + 30 + lfNameLen + lfExtraLen;
  const dataEnd = dataOffset + entry.compressedSize;
  if (dataEnd > source.size()) {
    throw new Error(`Corrupt ZIP archive: payload exceeds EOF for "${entry.name}".`);
  }

  const crc = new Crc32();
  const hasher = new Sha256Hasher();
  const step = Math.max(1024, chunkSize);
  let pos = dataOffset;
  let bytesRead = 0;

  while (pos < dataEnd) {
    const take = Math.min(step, dataEnd - pos);
    const chunk = await source.readRange(pos, take);
    if (chunk.length === 0) {
      throw new Error(`Corrupt ZIP archive: unexpected EOF while reading "${entry.name}".`);
    }
    crc.update(chunk);
    hasher.update(chunk);
    await onChunk(chunk);
    pos += chunk.length;
    bytesRead += chunk.length;
  }

  const computedCrc = crc.digest();
  if (computedCrc !== entry.crc32) {
    throw new Error(
      `CRC-32 mismatch for "${entry.name}": expected ${entry.crc32.toString(16)}, got ${computedCrc.toString(16)}.`,
    );
  }

  return {
    bytesRead,
    crc32: computedCrc,
    sha256: hasher.digestHex(),
  };
}

export async function readZipEntryBytes(
  source: ZipRandomAccessSource,
  entry: ZipEntryRecord,
  maxBytes: number = 32 * 1024 * 1024,
): Promise<Uint8Array> {
  if (entry.uncompressedSize > maxBytes) {
    throw new Error(
      `ZIP entry "${entry.name}" (${entry.uncompressedSize} bytes) exceeds preview limit (${maxBytes} bytes).`,
    );
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  await extractZipEntryStreaming(source, entry, (chunk) => {
    chunks.push(chunk);
    total += chunk.length;
  });
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.length;
  }
  return combined;
}

export async function readZipEntryUtf8(
  source: ZipRandomAccessSource,
  entry: ZipEntryRecord,
  maxBytes?: number,
): Promise<string> {
  const bytes = await readZipEntryBytes(source, entry, maxBytes);
  return utf8Decode(bytes);
}

export { utf8Decode };
