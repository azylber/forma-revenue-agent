// Image fingerprints computed in the browser (no upload). Used by the Rights demo.
//
// - aHash: the 64-bit average hash from the original Forma Rights prototype, kept unchanged as the baseline.
// - dHash: 64-bit difference (gradient) hash; a little more robust to brightness and contrast changes.
// - SHA-256: exact-copy check (cryptographic; any edit changes it completely).
//
// Limits (shown in the product): perceptual hashes catch near-copies of the SAME photo (resizes, recompression,
// light edits). They do NOT reliably detect counterfeits photographed separately, substantial crops, rotations
// or composites, and a match is never proof of infringement. Production plans PDQ + visual embeddings.

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.decoding = "async";
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("Could not decode image"));
    im.src = src;
  });
}

function luminance(im, w, h) {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(im, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const v = [];
  for (let i = 0; i < d.length; i += 4) v.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
  return v;
}

/** Original prototype algorithm: 8×8 grayscale, bit = pixel ≥ mean. */
export function aHash(im) {
  const v = luminance(im, 8, 8);
  const avg = v.reduce((a, b) => a + b, 0) / 64;
  return v.map((x) => (x >= avg ? 1 : 0));
}

/** 9×8 grayscale, bit = left pixel brighter than its right neighbour. */
export function dHash(im) {
  const v = luminance(im, 9, 8);
  const bits = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits.push(v[y * 9 + x] > v[y * 9 + x + 1] ? 1 : 0);
  return bits;
}

export const hamming = (a, b) => a.reduce((n, bit, i) => n + (bit !== b[i] ? 1 : 0), 0);
export const similarity = (a, b) => 1 - hamming(a, b) / a.length;
export const toHex = (bits) => bits.reduce((s, _, i) => (i % 4 ? s : s + parseInt(bits.slice(i, i + 4).join(""), 2).toString(16)), "");

export async function sha256(blob) {
  const buf = await blob.arrayBuffer();
  const dig = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(dig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Fingerprints for one image source (URL or object URL). */
export async function fingerprint(src) {
  const im = await loadImage(src);
  return { a: aHash(im), d: dHash(im), w: im.naturalWidth, h: im.naturalHeight };
}

/** Compares two fingerprints. `score` is the mean of both hash similarities (0–1). */
export function compare(fa, fb) {
  const a = similarity(fa.a, fb.a), d = similarity(fa.d, fb.d);
  return { aHash: a, dHash: d, aDist: hamming(fa.a, fb.a), dDist: hamming(fa.d, fb.d), score: (a + d) / 2 };
}
