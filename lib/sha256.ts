/**
 * Pure TypeScript FIPS 180-4 incremental SHA-256 hasher (zero dependencies).
 * Tracks 64-bit message length via high/low 32-bit counters so large files
 * (> 512 MB) hash accurately without 32-bit overflow.
 */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const INITIAL_H = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

const HEX = "0123456789abcdef";

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    out += HEX[b >>> 4] + HEX[b & 0x0f];
  }
  return out;
}

function utf8Encode(text: string): Uint8Array {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text);
  }
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >>> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(
        0xe0 | (code >>> 12),
        0x80 | ((code >>> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    } else {
      bytes.push(
        0xf0 | (code >>> 18),
        0x80 | ((code >>> 12) & 0x3f),
        0x80 | ((code >>> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return new Uint8Array(bytes);
}

export class Sha256Hasher {
  private readonly h = new Uint32Array(INITIAL_H);
  private readonly w = new Uint32Array(64);
  private readonly buffer = new Uint8Array(64);
  private bufferLen = 0;
  private bitLenLow = 0;
  private bitLenHigh = 0;
  private finalized = false;

  update(chunk: Uint8Array): this {
    if (this.finalized) {
      throw new Error("Sha256Hasher cannot be updated after digest().");
    }
    const len = chunk.length;
    if (len === 0) {
      return this;
    }

    // Add (len * 8) to 64-bit bit counter without overflow.
    const addLow = (len << 3) >>> 0;
    const addHigh = len >>> 29;
    const nextLow = (this.bitLenLow + addLow) >>> 0;
    const carry = nextLow < this.bitLenLow ? 1 : 0;
    this.bitLenLow = nextLow;
    this.bitLenHigh = (this.bitLenHigh + addHigh + carry) >>> 0;

    let offset = 0;
    if (this.bufferLen > 0) {
      const need = 64 - this.bufferLen;
      const take = Math.min(need, len);
      this.buffer.set(chunk.subarray(0, take), this.bufferLen);
      this.bufferLen += take;
      offset += take;
      if (this.bufferLen === 64) {
        this.compress(this.buffer, 0);
        this.bufferLen = 0;
      }
    }

    while (offset + 64 <= len) {
      this.compress(chunk, offset);
      offset += 64;
    }

    if (offset < len) {
      this.buffer.set(chunk.subarray(offset), 0);
      this.bufferLen = len - offset;
    }

    return this;
  }

  private compress(block: Uint8Array, offset: number): void {
    const w = this.w;
    for (let i = 0; i < 16; i += 1) {
      const j = offset + i * 4;
      w[i] =
        ((block[j] << 24) |
          (block[j + 1] << 16) |
          (block[j + 2] << 8) |
          block[j + 3]) >>>
        0;
    }
    for (let i = 16; i < 64; i += 1) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const s0 = rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3);
      const s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    const h = this.h;
    let a = h[0];
    let b = h[1];
    let c = h[2];
    let d = h[3];
    let e = h[4];
    let f = h[5];
    let g = h[6];
    let hh = h[7];

    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + s1 + ch + K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;

      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  digest(): Uint8Array {
    if (!this.finalized) {
      this.finalized = true;
      this.buffer[this.bufferLen] = 0x80;
      this.bufferLen += 1;

      if (this.bufferLen > 56) {
        this.buffer.fill(0, this.bufferLen, 64);
        this.compress(this.buffer, 0);
        this.bufferLen = 0;
      }

      this.buffer.fill(0, this.bufferLen, 56);

      const hi = this.bitLenHigh;
      const lo = this.bitLenLow;
      this.buffer[56] = (hi >>> 24) & 0xff;
      this.buffer[57] = (hi >>> 16) & 0xff;
      this.buffer[58] = (hi >>> 8) & 0xff;
      this.buffer[59] = hi & 0xff;
      this.buffer[60] = (lo >>> 24) & 0xff;
      this.buffer[61] = (lo >>> 16) & 0xff;
      this.buffer[62] = (lo >>> 8) & 0xff;
      this.buffer[63] = lo & 0xff;
      this.compress(this.buffer, 0);
    }

    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i += 1) {
      const val = this.h[i];
      out[i * 4] = (val >>> 24) & 0xff;
      out[i * 4 + 1] = (val >>> 16) & 0xff;
      out[i * 4 + 2] = (val >>> 8) & 0xff;
      out[i * 4 + 3] = val & 0xff;
    }
    return out;
  }

  digestHex(): string {
    return bytesToHex(this.digest());
  }
}

export function sha256Hex(data: Uint8Array): string {
  return new Sha256Hasher().update(data).digestHex();
}

export function sha256Utf8Hex(text: string): string {
  return sha256Hex(utf8Encode(text));
}

export async function hashChunksSha256(
  chunks: AsyncIterable<Uint8Array> | Iterable<Uint8Array>,
): Promise<{ sha256: string; bytes: number }> {
  const hasher = new Sha256Hasher();
  let bytes = 0;
  for await (const chunk of chunks) {
    if (chunk.length > 0) {
      hasher.update(chunk);
      bytes += chunk.length;
    }
  }
  return { sha256: hasher.digestHex(), bytes };
}

export { utf8Encode };
