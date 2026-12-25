/**
 * Browser Blob-backed random-access ZIP reader & chunked sink for the
 * Chrome Control Panel static web app (zero npm dependencies).
 */

import { VAULT_BALANCE } from "../../lib/balance";
import type {
  ZipRandomAccessSource,
  ZipSeekableSink,
} from "../../lib/zip-stream";

export function createBrowserBlobZipSource(blob: Blob): ZipRandomAccessSource {
  return {
    size() {
      return blob.size;
    },
    async readRange(offset: number, length: number): Promise<Uint8Array> {
      const end = Math.min(blob.size, offset + length);
      const slice = blob.slice(offset, end);
      const buf = await slice.arrayBuffer();
      return new Uint8Array(buf);
    },
  };
}

type StoredSegment = {
  offset: number;
  bytes: Uint8Array;
};

/**
 * Chunked in-memory sink that stores written slices without copying/growing a
 * single giant contiguous buffer and supports `writeAt` header patching for
 * PKWARE ZIP local file headers.
 */
export function createBrowserBlobZipSink(): {
  sink: ZipSeekableSink;
  toBlob: () => Blob;
} {
  const segments: StoredSegment[] = [];
  let cursor = 0;

  return {
    sink: {
      async writeChunk(chunk: Uint8Array): Promise<void> {
        if (chunk.length === 0) {
          return;
        }
        const copy = new Uint8Array(chunk.byteLength);
        copy.set(chunk);
        segments.push({ offset: cursor, bytes: copy });
        cursor += copy.byteLength;
      },
      async writeAt(offset: number, data: Uint8Array): Promise<void> {
        if (data.length === 0) {
          return;
        }
        let patchPos = 0;
        let targetOffset = offset;
        for (const seg of segments) {
          if (patchPos >= data.length) {
            break;
          }
          const segStart = seg.offset;
          const segEnd = segStart + seg.bytes.length;
          if (segEnd <= targetOffset || segStart >= targetOffset + (data.length - patchPos)) {
            continue;
          }
          const copyStart = Math.max(segStart, targetOffset);
          const copyEnd = Math.min(segEnd, targetOffset + (data.length - patchPos));
          const segLocalOffset = copyStart - segStart;
          const count = copyEnd - copyStart;
          seg.bytes.set(data.subarray(patchPos, patchPos + count), segLocalOffset);
          patchPos += count;
          targetOffset += count;
        }
      },
      position(): number {
        return cursor;
      },
    },
    toBlob(): Blob {
      return new Blob(
        segments.map((s) => s.bytes as BlobPart),
        { type: "application/zip" },
      );
    },
  };
}

export async function* streamBrowserFileChunks(
  file: File,
  chunkSize: number = VAULT_BALANCE.hashChunkBytes,
  onProgress?: (bytesRead: number, totalBytes: number) => void,
): AsyncIterable<Uint8Array> {
  const step = Math.max(1024, chunkSize);
  let offset = 0;
  const total = file.size;

  while (offset < total) {
    const end = Math.min(total, offset + step);
    const buf = await file.slice(offset, end).arrayBuffer();
    const chunk = new Uint8Array(buf);
    offset = end;
    onProgress?.(offset, total);
    yield chunk;
  }
}

export function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
