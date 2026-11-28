// PDQ perceptual image hash (Meta's open algorithm, ThreatExchange "pdq"), implemented from the published
// description: luminance → two Jarosz (tent) filter passes → 64×64 decimation → 16×16 DCT (DC excluded) →
// bit = coefficient > median. 256 bits, compared by Hamming distance; ≤ 31 is Meta's suggested match
// threshold for images of reasonable quality (quality ≥ 50).
//
// Pure function over a luminance buffer so it runs identically in the browser and in tests.
// Not yet checked against Meta's official test vectors (needs the reference images), so hashes may not be
// bit-identical to other PDQ implementations; they are consistent within Forma.

export interface Pdq { bits: Uint8Array; hex: string; quality: number }

const N = 64;
const D16 = (() => {
  const m = new Float64Array(16 * N);
  const s = Math.sqrt(2 / N);
  for (let i = 0; i < 16; i++) for (let j = 0; j < N; j++) m[i * N + j] = s * Math.cos((Math.PI / 2 / N) * (i + 1) * (2 * j + 1));
  return m;
})();

const windowSize = (oldDim: number, newDim: number) => Math.floor((oldDim + 2 * newDim - 1) / (2 * newDim));

function box1D(input: Float64Array, output: Float64Array, start: number, length: number, stride: number, win: number) {
  const half = Math.floor((win + 2) / 2);
  const p1 = half - 1, p2 = win - half + 1, p3 = length - win, p4 = half - 1;
  let li = start, ri = start, oi = start, sum = 0, cur = 0;
  for (let i = 0; i < p1; i++) { sum += input[ri]; cur++; ri += stride; }
  for (let i = 0; i < p2; i++) { sum += input[ri]; cur++; output[oi] = sum / cur; ri += stride; oi += stride; }
  for (let i = 0; i < p3; i++) { sum += input[ri]; sum -= input[li]; output[oi] = sum / cur; li += stride; ri += stride; oi += stride; }
  for (let i = 0; i < p4; i++) { sum -= input[li]; cur--; output[oi] = sum / cur; li += stride; oi += stride; }
}

function jarosz(buf: Float64Array, rows: number, cols: number) {
  const tmp = new Float64Array(buf.length);
  const wr = windowSize(cols, N), wc = windowSize(rows, N);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < rows; i++) box1D(buf, tmp, i * cols, cols, 1, Math.max(1, Math.min(wr, cols)));
    for (let j = 0; j < cols; j++) box1D(tmp, buf, j, rows, cols, Math.max(1, Math.min(wc, rows)));
  }
}

/** luma: row-major luminance values in 0..255. */
export function pdqFromLuma(luma: ArrayLike<number>, width: number, height: number): Pdq {
  if (width < 1 || height < 1 || luma.length !== width * height) throw new Error("invalid image buffer");
  const buf = Float64Array.from(luma);
  jarosz(buf, height, width);
  const a = new Float64Array(N * N);
  for (let i = 0; i < N; i++) {
    const r = Math.min(height - 1, Math.floor(((i + 0.5) * height) / N));
    for (let j = 0; j < N; j++) a[i * N + j] = buf[r * width + Math.min(width - 1, Math.floor(((j + 0.5) * width) / N))];
  }
  // quality: total gradient of the 64×64 image, capped at 100
  let grad = 0;
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < N; j++) grad += Math.floor(Math.abs(((a[i * N + j] - a[(i + 1) * N + j]) * 100) / 255));
  for (let i = 0; i < N; i++) for (let j = 0; j < N - 1; j++) grad += Math.floor(Math.abs(((a[i * N + j] - a[i * N + j + 1]) * 100) / 255));
  const quality = Math.min(100, Math.floor(grad / 90));
  const dct = dct16(a);
  return { ...toHash(dct), quality };
}

function dct16(a: Float64Array): Float64Array {
  const t = new Float64Array(16 * N); // D · A
  for (let i = 0; i < 16; i++) for (let j = 0; j < N; j++) { let s = 0; for (let k = 0; k < N; k++) s += D16[i * N + k] * a[k * N + j]; t[i * N + j] = s; }
  const b = new Float64Array(256); // (D · A) · Dᵀ
  for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { let s = 0; for (let k = 0; k < N; k++) s += t[i * N + k] * D16[j * N + k]; b[i * 16 + j] = s; }
  return b;
}

function toHash(b: Float64Array): { bits: Uint8Array; hex: string } {
  const sorted = Array.from(b).sort((x, y) => x - y);
  const median = (sorted[127] + sorted[128]) / 2;
  const bits = new Uint8Array(256);
  for (let k = 0; k < 256; k++) bits[k] = b[k] > median ? 1 : 0;
  return { bits, hex: bitsToHex(bits) };
}

export function bitsToHex(bits: Uint8Array): string {
  let s = "";
  for (let k = 0; k < 256; k += 4) s += ((bits[k] << 3) | (bits[k + 1] << 2) | (bits[k + 2] << 1) | bits[k + 3]).toString(16);
  return s;
}
export const bitsToString = (bits: Uint8Array) => Array.from(bits).join("");
export function hamming(a: Uint8Array, b: Uint8Array): number { let n = 0; for (let k = 0; k < 256; k++) n += a[k] ^ b[k]; return n; }

/** Mirror/rotation variants computed from the DCT (8 dihedral transforms), so flipped or rotated copies
 *  of a protected image can still be matched. Returned in the order: original, flipX, flipY, flipXY,
 *  transpose, transpose·flipX, transpose·flipY, transpose·flipXY. */
export function pdqDihedral(luma: ArrayLike<number>, width: number, height: number): Pdq[] {
  const base = pdqFromLuma(luma, width, height);
  // Recompute the DCT once more to transform coefficients (cheap compared with filtering).
  const buf = Float64Array.from(luma);
  jarosz(buf, height, width);
  const a = new Float64Array(N * N);
  for (let i = 0; i < N; i++) { const r = Math.min(height - 1, Math.floor(((i + 0.5) * height) / N)); for (let j = 0; j < N; j++) a[i * N + j] = buf[r * width + Math.min(width - 1, Math.floor(((j + 0.5) * width) / N))]; }
  const b = dct16(a);
  // Flipping columns negates odd-frequency basis functions; with frequency index k = j+1, that is even j.
  const sx = (j: number) => (j % 2 === 0 ? -1 : 1);
  const variant = (tr: boolean, fx: boolean, fy: boolean) => {
    const o = new Float64Array(256);
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
      let v = tr ? b[j * 16 + i] : b[i * 16 + j];
      if (fx) v *= sx(j);
      if (fy) v *= sx(i);
      o[i * 16 + j] = v;
    }
    return { ...toHash(o), quality: base.quality };
  };
  return [base, variant(false, true, false), variant(false, false, true), variant(false, true, true),
    variant(true, false, false), variant(true, true, false), variant(true, false, true), variant(true, true, true)];
}

/** Rec. 601 luma, same weights as the reference implementation. */
export function lumaFromRgba(data: ArrayLike<number>, width: number, height: number): Float64Array {
  const out = new Float64Array(width * height);
  for (let p = 0, i = 0; p < out.length; p++, i += 4) out[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  return out;
}
