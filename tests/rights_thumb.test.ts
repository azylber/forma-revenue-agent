import { test } from "node:test";
import assert from "node:assert/strict";
import { ensureThumb, previewUrl } from "../src/server/rights/thumb";
import type { Db } from "../src/server/agents/http";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
type Route = (u: URL) => Response | undefined;
function world(...routes: Route[]) {
  const calls: string[] = [];
  const f = (async (input: RequestInfo | URL) => {
    const u = new URL(String(input)); calls.push(u.toString());
    for (const r of routes) { const res = r(u); if (res) return res; }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  return { f, calls };
}
const json = (x: unknown) => new Response(JSON.stringify(x), { status: 200, headers: { "content-type": "application/json" } });
const img = () => new Response(JPEG as unknown as BodyInit, { status: 200, headers: { "content-type": "image/jpeg" } });

function fakeDb() {
  const uploads: string[] = []; const updates: { filter: string; patch: Record<string, unknown> }[] = [];
  const files = new Map<string, Uint8Array>();
  const db = {
    upload: async (p: string, b: Uint8Array) => { uploads.push(p); files.set(p, b); },
    download: async (p: string) => { const b = files.get(p); if (!b) throw new Error("missing"); return { bytes: b, type: "image/jpeg" }; },
    update: async (_t: string, filter: string, patch: Record<string, unknown>) => { updates.push({ filter, patch }); },
  } as unknown as Db;
  return { db, uploads, updates, files };
}

test("thumb: YouTube video → official oEmbed thumbnail", async () => {
  const w = world((u) => u.pathname === "/oembed" && u.hostname === "www.youtube.com" ? json({ thumbnail_url: "https://i.ytimg.com/vi/abc/hqdefault.jpg" }) : undefined);
  assert.equal(await previewUrl("https://www.youtube.com/watch?v=abc", w.f), "https://i.ytimg.com/vi/abc/hqdefault.jpg");
});
test("thumb: TikTok video → official oEmbed thumbnail; non-video TikTok links → none", async () => {
  const w = world((u) => u.hostname === "www.tiktok.com" && u.pathname === "/oembed" ? json({ thumbnail_url: "https://p16.tiktokcdn.com/x.jpeg" }) : undefined);
  assert.equal(await previewUrl("https://www.tiktok.com/@a/video/7672614106276302110", w.f), "https://p16.tiktokcdn.com/x.jpeg");
  assert.equal(await previewUrl("https://www.tiktok.com/api/img/?itemId=1", w.f), null);
});
test("thumb: Instagram and Facebook have no public preview and are not fetched", async () => {
  const w = world(() => img());
  assert.equal(await previewUrl("https://www.instagram.com/reel/DRCpDofjHfi/?hl=en", w.f), null);
  assert.equal(await previewUrl("https://www.facebook.com/x/posts/1", w.f), null);
  assert.equal(w.calls.length, 0);
});
test("thumb: other sites → og:image when robots.txt allows; nothing when it disallows", async () => {
  const page = `<html><head><meta property="og:image" content="http://shop.example.com/p.jpg"></head></html>`;
  const ok = world((u) => u.pathname === "/robots.txt" ? new Response("User-agent: *\nAllow: /", { status: 200 }) : undefined, (u) => u.pathname === "/products/x" ? new Response(page, { status: 200 }) : undefined);
  assert.equal(await previewUrl("https://shop.example.com/products/x", ok.f), "https://shop.example.com/p.jpg");
  const no = world((u) => u.pathname === "/robots.txt" ? new Response("User-agent: *\nDisallow: /", { status: 200 }) : undefined, () => new Response(page, { status: 200 }));
  assert.equal(await previewUrl("https://shop2.example.com/products/x", no.f), null);
  assert.ok(!no.calls.some((c) => c.endsWith("/products/x")));
});
test("thumb: a link that is itself an image over http is read over https", async () => {
  assert.equal(await previewUrl("http://i1.adis.ws/i/jpl/jd_1?w=380&qlt=80&fmt=webp", world().f), "https://i1.adis.ws/i/jpl/jd_1?w=380&qlt=80&fmt=webp");
});
test("thumb: ensureThumb resolves, stores a private copy and records it", async () => {
  const w = world((u) => u.pathname === "/oembed" ? json({ thumbnail_url: "https://i.ytimg.com/vi/abc/hqdefault.jpg" }) : undefined, (u) => u.hostname === "i.ytimg.com" ? img() : undefined);
  const d = fakeDb();
  const r = await ensureThumb(d.db, "ws1", { id: "c1", url: "https://www.youtube.com/watch?v=abc", image_url: null, storage_path: null }, w.f);
  assert.ok(r && r.type === "image/jpeg");
  assert.deepEqual(d.uploads, ["ws1/rights/preview-c1.jpg"]);
  assert.deepEqual(d.updates[0].patch, { storage_path: "ws1/rights/preview-c1.jpg" }, "the cover is not recorded as the matched image");
  assert.match(d.updates[0].filter, /workspace_id=eq\.ws1/);
});
test("thumb: stored copy is served without touching the network; no preview → null", async () => {
  const d = fakeDb(); d.files.set("ws1/rights/found-c2.jpg", JPEG);
  const w = world(() => img());
  assert.ok(await ensureThumb(d.db, "ws1", { id: "c2", url: "https://x.com", image_url: null, storage_path: "ws1/rights/found-c2.jpg" }, w.f));
  assert.equal(w.calls.length, 0);
  assert.equal(await ensureThumb(d.db, "ws1", { id: "c3", url: "https://www.instagram.com/reel/x/", image_url: null, storage_path: null }, w.f), null);
  assert.equal(d.uploads.length, 0);
});
test("thumb: a broken image link returns null instead of failing", async () => {
  const d = fakeDb();
  assert.equal(await ensureThumb(d.db, "ws1", { id: "c4", url: null, image_url: "https://cdn.example.com/dead.jpg", storage_path: null }, world().f), null);
});
test("thumb: the image Google matched is stored as found-, not preview-", async () => {
  const d = fakeDb();
  const w = world((u) => u.hostname === "cdn.example.com" ? img() : undefined);
  await ensureThumb(d.db, "ws1", { id: "c5", url: "https://www.instagram.com/p/x/", image_url: "https://cdn.example.com/a.jpg", storage_path: null }, w.f);
  assert.deepEqual(d.uploads, ["ws1/rights/found-c5.jpg"]);
});

test("thumb: uses the images Google listed for the page when the finding has no image link; Pinterest via oEmbed", async () => {
  const w = world((u) => (u.hostname === "shop.example.com" && u.pathname === "/b.jpg" ? img() : undefined),
    (u) => (u.hostname === "www.pinterest.com" && u.pathname === "/oembed.json" ? json({ thumbnail_url: "https://i.pinimg.com/x.jpg" }) : undefined),
    (u) => (u.hostname === "i.pinimg.com" ? img() : undefined));
  const { db, uploads } = fakeDb();
  const got = await ensureThumb(db, "ws1", { id: "c9", url: "https://shop.example.com/p/1", image_url: null, storage_path: null, raw: { fullImages: [], partialImages: ["http://shop.example.com/a.jpg", "https://shop.example.com/b.jpg"] } }, w.f);
  assert.ok(got);
  assert.deepEqual(uploads, ["ws1/rights/found-c9.jpg"], "a matched image is evidence, not a cover");
  assert.equal(await previewUrl("https://www.pinterest.com/pin/nike-cow-print--312859505375412916/", w.f), "https://i.pinimg.com/x.jpg");
});
