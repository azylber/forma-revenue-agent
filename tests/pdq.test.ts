// PDQ properties on synthetic images: stable under resize/brightness/noise, far for different images,
// and dihedral variants match mirrored/rotated copies.
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { hamming, pdqDihedral, pdqFromLuma } from "../src/rights/pdq";

function rng(seed: number) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
/** A "photo": a few soft blobs and a gradient. */
function scene(seed: number, w = 320, h = 240) {
  const r = rng(seed);
  const blobs = Array.from({ length: 40 }, () => ({ x: r() * w, y: r() * h, s: 4 + r() * 36, v: r() * 200 - 100 }));
  const rects = Array.from({ length: 6 }, () => ({ x: r() * w, y: r() * h, w: 20 + r() * 80, h: 20 + r() * 80, v: r() * 120 - 60 }));
  const img = new Float64Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 90 + (x / w) * 60;
    for (const q of rects) if (x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h) v += q.v;
    for (const b of blobs) v += b.v * Math.exp(-((x - b.x) ** 2 + (y - b.y) ** 2) / (2 * b.s * b.s));
    img[y * w + x] = Math.max(0, Math.min(255, v));
  }
  return { img, w, h };
}
const resize = (s: { img: Float64Array; w: number; h: number }, f: number) => {
  const w = Math.round(s.w * f), h = Math.round(s.h * f), img = new Float64Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img[y * w + x] = s.img[Math.min(s.h - 1, Math.floor(y / f)) * s.w + Math.min(s.w - 1, Math.floor(x / f))];
  return { img, w, h };
};
const map = (s: { img: Float64Array; w: number; h: number }, fn: (v: number, i: number) => number) => ({ ...s, img: s.img.map(fn) });
const mirror = (s: { img: Float64Array; w: number; h: number }) => { const o = new Float64Array(s.img.length); for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) o[y * s.w + x] = s.img[y * s.w + (s.w - 1 - x)]; return { ...s, img: o }; };
const rot90 = (s: { img: Float64Array; w: number; h: number }) => { const w = s.h, h = s.w, o = new Float64Array(s.img.length); for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) o[x * w + (w - 1 - y)] = s.img[y * s.w + x]; return { img: o, w, h }; };
const H = (s: { img: Float64Array; w: number; h: number }) => pdqFromLuma(s.img, s.w, s.h);

test("same image is distance 0; hash is 256 bits / 64 hex chars", () => {
  const a = scene(1);
  assert.equal(hamming(H(a).bits, H(a).bits), 0);
  assert.equal(H(a).hex.length, 64);
  assert.ok(H(a).quality >= 50, `quality ${H(a).quality}`);
});

test("near-copies stay within the match threshold (≤ 31)", () => {
  const a = scene(2), h = H(a).bits;
  const r = rng(9);
  const variants = { resized: resize(a, 0.5), upscaled: resize(a, 1.7), brighter: map(a, (v) => Math.min(255, v * 1.08 + 5)), noisy: map(a, (v) => Math.max(0, Math.min(255, v + (r() - 0.5) * 20))) };
  for (const [name, v] of Object.entries(variants)) {
    const d = hamming(h, H(v).bits);
    assert.ok(d <= 31, `${name}: distance ${d}`);
  }
});

test("different images are far apart", () => {
  for (let s = 3; s < 8; s++) {
    const d = hamming(H(scene(s)).bits, H(scene(s + 100)).bits);
    assert.ok(d > 63, `seed ${s}: distance ${d}`);
  }
});

test("dihedral variants match mirrored and rotated copies", () => {
  const a = scene(11), variants = pdqDihedral(a.img, a.w, a.h);
  assert.equal(variants.length, 8);
  const best = (q: Uint8Array) => Math.min(...variants.map((v) => hamming(v.bits, q)));
  assert.ok(hamming(H(a).bits, H(mirror(a)).bits) > 31, "a mirror is not matched by the plain hash");
  assert.ok(best(H(mirror(a)).bits) <= 31, `mirror best ${best(H(mirror(a)).bits)}`);
  assert.ok(best(H(rot90(a)).bits) <= 31, `rot90 best ${best(H(rot90(a)).bits)}`);
});

test("flat images report low quality", () => {
  const flat = { img: new Float64Array(100 * 100).fill(128), w: 100, h: 100 };
  assert.ok(H(flat).quality < 50);
});
