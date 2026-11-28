// Forma Rights — interactive demo (Phase 1). Browser-only: no uploads leave the device, nothing is sent to
// marketplaces, and every case is fictional. Image fingerprints (aHash/dHash/SHA-256) are computed for real.
import { esc, icon, wave } from "../apps/icons.js";
import { compare, fingerprint, sha256, toHex } from "../apps/match.js";
import { ASSETS, BRAND, CASES, REVIEWERS, SELLERS, SOURCES, STATUS } from "./data.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $("#app");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ───────────── state ─────────────
const S = {
  cases: structuredClone(CASES).map((c) => ({ ...c, notes: [], reviewer: c.reviewer ?? "Unassigned", draft: null, checks: {}, submission: c.status === "enforcement" ? "Draft approved" : null, evIndex: 0 })),
  assets: structuredClone(ASSETS),
  sellers: structuredClone(SELLERS),
  filter: "all", sort: "priority", focus: null,
  fp: new Map(), // src -> fingerprint
  scores: new Map(), // caseId -> compare result
  ingest: [], // upload queue
  scan: { running: false, done: false, checked: 0, images: 0, candidates: 0, review: 0 },
  manual: null,
  settings: { brief: "Monday 08:00", budget: 300, frequency: "Daily", retention: "12 months" },
  menu: false,
};
const caseById = (id) => S.cases.find((c) => c.id === id);
const assetById = (id) => S.assets.find((a) => a.id === id);
const sellerById = (id) => S.sellers.find((s) => s.id === id);
const PRIORITY = { high: 3, medium: 2, low: 1 };
const fmtDate = (iso) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const money = (n) => (n == null ? "—" : `US$ ${n.toFixed(2)}`);
const pct = (x) => `${Math.round(x * 100)}%`;

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2800);
}

// ───────────── fingerprints (real) ─────────────
async function fp(src) {
  if (!S.fp.has(src)) S.fp.set(src, fingerprint(src));
  return S.fp.get(src);
}
async function scoreCase(c) {
  if (S.scores.has(c.id)) return S.scores.get(c.id);
  const r = compare(await fp(assetById(c.asset).src), await fp(c.listing));
  S.scores.set(c.id, r);
  return r;
}
async function scoreAll() {
  await Promise.all(S.cases.map(scoreCase));
  render();
}

// ───────────── routing ─────────────
const NAV = [
  ["investigations", "Investigations", "cases"],
  ["discover", "Discover", "search"],
  ["assets", "Protected Assets", "layers"],
  ["sellers", "Sellers & Domains", "store"],
  ["enforcement", "Enforcement", "shield"],
];
function route() {
  const [view = "investigations", id] = location.hash.replace(/^#\/?/, "").split("?")[0].split("/");
  return { view, id };
}
window.addEventListener("hashchange", () => { S.menu = false; render(); window.scrollTo({ top: 0 }); });

// ───────────── shell ─────────────
function shell(inner) {
  const r = route();
  const open = S.cases.filter((c) => ["to_review", "investigating"].includes(c.status)).length;
  const nav = NAV.map(([id, label, ic]) => {
    const on = r.view === id || (id === "investigations" && r.view === "case");
    const count = id === "investigations" ? `<span class="count">${open}</span>` : id === "enforcement" ? `<span class="count">${S.cases.filter((c) => c.status === "enforcement").length}</span>` : "";
    return `<a href="#/${id}" class="nav-item${on ? " on" : ""}"${on ? ' aria-current="page"' : ""}>${icon(ic, 20)}<span>${label}</span>${count}</a>`;
  }).join("");
  return `
  <aside class="side${S.menu ? " open" : ""}" aria-label="Rights navigation">
    <div class="brand"><a class="wordmark" href="../">forma<span>.</span></a><span class="product">Rights</span>
      <button class="menu-btn" data-act="menu" aria-label="${S.menu ? "Close menu" : "Open menu"}" aria-expanded="${S.menu}">${icon(S.menu ? "x" : "menu", 22)}</button></div>
    <nav class="nav">${nav}<hr><a href="#/settings" class="nav-item${r.view === "settings" ? " on" : ""}">${icon("settings", 20)}<span>Settings</span></a></nav>
    <div class="side-foot">
      <button class="brief-btn" data-act="brief">${icon("sparkle", 16)} <span>Weekly brief</span></button>
      <p class="demo-note">Demo workspace · ${esc(BRAND.name)} is a fictional brand</p>
    </div>
    <div class="side-art">${wave({ n: 34, w: 600, h: 260, cls: "side-wave", gradient: "rw" })}</div>
  </aside>
  <main class="main" id="main" tabindex="-1">${inner}</main>
  <div id="drawer" class="drawer" hidden></div>`;
}

function pageHead(eyebrow, title, sub, action = "") {
  return `<header class="page-head"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p class="sub">${sub}</p></div>${action}</header>`;
}

// ───────────── investigations ─────────────
const FILTERS = [["all", "All"], ["to_review", "To review"], ["investigating", "Investigating"], ["enforcement", "Enforcement"], ["resolved", "Resolved"]];
function visibleCases() {
  let list = S.cases.filter((c) => S.filter === "all" || c.status === S.filter || (S.filter === "resolved" && c.status === "dismissed"));
  if (S.filter === "all") list = list.filter((c) => c.status !== "dismissed");
  const sc = (c) => S.scores.get(c.id)?.score ?? 0;
  list.sort((a, b) => S.sort === "newest" ? b.discovered.localeCompare(a.discovered)
    : S.sort === "match" ? sc(b) - sc(a)
    : PRIORITY[b.priority] - PRIORITY[a.priority] || b.discovered.localeCompare(a.discovered));
  return list;
}

function matchBlock(c, big = true) {
  const s = S.scores.get(c.id);
  if (!s) return `<div class="match ${big ? "big" : ""}"><b class="pending">…</b><span>Visual match</span></div>`;
  return `<div class="match ${big ? "big" : ""}" title="Perceptual-hash similarity computed in your browser (aHash ${pct(s.aHash)}, dHash ${pct(s.dHash)}). Not proof of infringement."><b>${pct(s.score)}</b><span>Visual match</span></div>`;
}

function prioPill(p) {
  return `<span class="prio prio-${p}"><i></i>${{ high: "High priority", medium: "Medium priority", low: "Low priority" }[p]}</span>`;
}

function infoList(c) {
  const seller = sellerById(c.seller);
  const host = c.url.replace(/^https?:\/\//, "");
  return `<dl class="info">
    <div>${icon("store", 20)}<dt>Marketplace</dt><dd>${esc(c.marketplace)}</dd></div>
    <div>${icon("tag", 20)}<dt>Seller</dt><dd>${esc(seller.name)} ${seller.status === "authorized" ? '<span class="ok-tag">Authorized</span>' : ""}</dd></div>
    <div>${icon("price", 20)}<dt>Price</dt><dd>${money(c.price)}${c.price ? `<small>Official store ${money(BRAND.officialPrice)}</small>` : ""}</dd></div>
    <div>${icon("link", 20)}<dt>Listing</dt><dd><span class="url" title="${esc(c.url)}">${esc(host)}</span> <span class="fict">fictional</span></dd></div>
  </dl>`;
}

function focusCard(c) {
  const a = assetById(c.asset);
  const ev = c.evidence;
  const thumbs = ev.slice(0, 4).map((src, i) => `<button class="thumb${i === c.evIndex ? " on" : ""}" data-act="ev" data-id="${c.id}" data-i="${i}" aria-label="Evidence ${i + 1}"${i === c.evIndex ? ' aria-pressed="true"' : ""}><img src="${src}" alt=""></button>`).join("")
    + (ev.length > 4 ? `<button class="thumb more" data-act="open" data-id="${c.id}" aria-label="${ev.length - 4} more evidence images">+${ev.length - 4}</button>` : "");
  return `<article class="case-card" aria-labelledby="t-${c.id}">
    <div class="case-top">
      ${prioPill(c.priority)}
      <div class="case-title"><h2 id="t-${c.id}">${esc(c.title)}</h2><p>${esc(c.subtitle)}</p></div>
      ${matchBlock(c)}
      <a class="btn-sage" href="#/case/${c.id}">Review case ${icon("arrow", 18)}</a>
      <button class="icon-btn" data-act="case-menu" data-id="${c.id}" aria-label="More actions">${icon("dots", 22)}</button>
    </div>
    <div class="case-body">
      ${comparer(c, a, "focus")}
      ${infoList(c)}
    </div>
    <div class="case-foot">
      <div class="thumbs" role="group" aria-label="Evidence">${thumbs}</div>
      <div class="ai-sum"><p class="ai-label">${icon("sparkle", 18)} AI investigation summary <span class="demo-tag">demo text</span></p><p>${esc(c.summary)}</p></div>
    </div>
  </article>`;
}

function caseRow(c) {
  const a = assetById(c.asset), s = S.scores.get(c.id), seller = sellerById(c.seller);
  return `<li><button class="case-row" data-act="focus" data-id="${c.id}">
    <span class="pair"><img src="${a.src}" alt=""><img src="${c.listing}" alt=""></span>
    <span class="row-main"><b>${esc(c.title)}</b><small>${esc(seller.name)} · ${esc(c.marketplace)} · ${fmtDate(c.discovered)}</small></span>
    <span class="row-meta">${prioPill(c.priority)}<span class="st st-${c.status}">${STATUS[c.status]}</span><span class="row-match">${s ? pct(s.score) : "…"}</span>${icon("chevronRight", 18)}</span>
  </button></li>`;
}

function investigations() {
  const list = visibleCases();
  const focus = list.find((c) => c.id === S.focus) ?? list[0];
  const counts = Object.fromEntries(FILTERS.map(([id]) => [id, S.cases.filter((c) => (id === "all" ? c.status !== "dismissed" : id === "resolved" ? ["resolved", "dismissed"].includes(c.status) : c.status === id)).length]));
  const pills = FILTERS.map(([id, label]) => `<button class="pill${S.filter === id ? " on" : ""}" data-act="filter" data-f="${id}" aria-pressed="${S.filter === id}">${label}${counts[id] ? `<span>${counts[id]}</span>` : ""}</button>`).join("");
  const newHigh = S.cases.filter((c) => c.status === "to_review" && c.priority === "high").length;
  return pageHead("Rights", "Protect your brand.", "Detect unauthorized use, potential counterfeits and brand misuse across the web.",
    `<a class="btn-outline" href="#/assets?add">${icon("plus", 18)} Add protected asset</a>`) + `
  ${newHigh ? `<button class="brief-strip" data-act="brief">${icon("sparkle", 16)}<span><b>${newHigh} high-priority cases</b> need review this week. Read the agent's brief</span>${icon("arrow", 16)}</button>` : ""}
  <div class="filters"><div class="pills" role="group" aria-label="Filter cases">${pills}</div>
    <label class="sort">Sort by <select data-act="sort" aria-label="Sort cases"><option value="priority"${S.sort === "priority" ? " selected" : ""}>High priority</option><option value="newest"${S.sort === "newest" ? " selected" : ""}>Newest</option><option value="match"${S.sort === "match" ? " selected" : ""}>Visual match</option></select></label></div>
  ${focus ? focusCard(focus) : `<div class="empty">${wave({ n: 18, w: 600, h: 200, cls: "empty-wave" })}<p>No cases in this view.</p></div>`}
  ${list.length > 1 ? `<section class="more" aria-labelledby="more-t"><h3 id="more-t">More cases</h3><ul class="case-list">${list.filter((c) => c !== focus).map(caseRow).join("")}</ul></section>` : ""}`;
}

// ───────────── image comparison ─────────────
// One comparer per view: side-by-side or overlay, zoom/pan with optional sync, fullscreen.
const CMP = { mode: "side", sync: true, opacity: 0.5, t: [{ z: 1, x: 0, y: 0 }, { z: 1, x: 0, y: 0 }] };
function comparer(c, a, where) {
  const listing = c.evidence[c.evIndex] ?? c.listing;
  const tr = (i) => `transform:translate(${CMP.t[i].x}px,${CMP.t[i].y}px) scale(${CMP.t[i].z})`;
  const controls = `<div class="cmp-tools" role="toolbar" aria-label="Image comparison">
      <button data-act="zoom" data-d="1" aria-label="Zoom in">${icon("zoomIn", 18)}</button>
      <button data-act="zoom" data-d="-1" aria-label="Zoom out">${icon("zoomOut", 18)}</button>
      <button data-act="zreset" aria-label="Reset zoom">${icon("reset", 18)}</button>
      <button data-act="sync" aria-pressed="${CMP.sync}" aria-label="Synchronize zoom" class="${CMP.sync ? "on" : ""}">${icon("sync", 18)}</button>
      <button data-act="fs" aria-label="Fullscreen">${icon("expand", 18)}</button></div>`;
  if (CMP.mode === "overlay") {
    return `<div class="cmp is-overlay" data-cmp="${where}">
      <div class="pane" data-pane="0"><span class="pane-tag">Protected asset + discovered listing</span>
        <div class="vp"><div class="stack" style="${tr(0)}"><img src="${a.src}" alt="Protected asset: ${esc(a.name)}" draggable="false"><img class="top" src="${listing}" alt="Discovered listing" draggable="false" style="opacity:${CMP.opacity}"></div></div></div>
      <button class="cmp-switch" data-act="mode" aria-label="Show side by side" title="Side by side">${icon("compare", 22)}</button>
      <label class="opacity">Listing opacity <input type="range" min="0" max="100" value="${Math.round(CMP.opacity * 100)}" data-act="opacity" aria-label="Listing opacity"></label>
      ${controls}</div>`;
  }
  return `<div class="cmp is-side" data-cmp="${where}">
    <div class="pane" data-pane="0"><span class="pane-tag">Protected asset</span><div class="vp"><img src="${a.src}" alt="Protected asset: ${esc(a.name)}" draggable="false" style="${tr(0)}"></div></div>
    <button class="cmp-switch" data-act="mode" aria-label="Overlay the two images" title="Overlay">${icon("overlay", 22)}</button>
    <div class="pane" data-pane="1"><span class="pane-tag">Discovered listing</span><div class="vp"><img src="${listing}" alt="Discovered listing image" draggable="false" style="${tr(1)}"></div></div>
    ${controls}</div>`;
}
function applyTransforms(root) {
  $$(".pane", root).forEach((p) => {
    const i = +p.dataset.pane, t = CMP.t[i], el = $(".vp > *", p);
    if (el) el.style.transform = `translate(${t.x}px,${t.y}px) scale(${t.z})`;
  });
}
function setZoom(i, z) {
  const clamp = (v) => Math.min(6, Math.max(1, v));
  const targets = CMP.sync || CMP.mode === "overlay" ? [0, 1] : [i];
  for (const k of targets) {
    CMP.t[k].z = clamp(z);
    if (CMP.t[k].z === 1) { CMP.t[k].x = 0; CMP.t[k].y = 0; }
  }
}
function bindComparer(root) {
  if (!root) return;
  let drag = null;
  root.addEventListener("pointerdown", (e) => {
    const p = e.target.closest(".pane"); if (!p || e.target.closest("button,input")) return;
    const i = +p.dataset.pane;
    if (CMP.t[i].z <= 1) return;
    drag = { i, x: e.clientX, y: e.clientY, ox: CMP.t[i].x, oy: CMP.t[i].y };
    p.setPointerCapture(e.pointerId); p.classList.add("grabbing");
  });
  root.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    for (const k of CMP.sync || CMP.mode === "overlay" ? [0, 1] : [drag.i]) { CMP.t[k].x = drag.ox + dx; CMP.t[k].y = drag.oy + dy; }
    applyTransforms(root);
  });
  const end = () => { drag = null; $$(".pane", root).forEach((p) => p.classList.remove("grabbing")); };
  root.addEventListener("pointerup", end); root.addEventListener("pointercancel", end);
  root.addEventListener("wheel", (e) => {
    const p = e.target.closest(".pane"); if (!p) return;
    const i = +p.dataset.pane;
    if (!(e.ctrlKey || e.metaKey || CMP.t[i].z > 1)) return; // plain scroll keeps scrolling the page
    e.preventDefault();
    setZoom(i, CMP.t[i].z * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
    applyTransforms(root);
  }, { passive: false });
  root.addEventListener("dblclick", (e) => {
    const p = e.target.closest(".pane"); if (!p) return;
    const i = +p.dataset.pane;
    setZoom(i, CMP.t[i].z > 1 ? 1 : 2.5); applyTransforms(root);
  });
}

// ───────────── case detail ─────────────
function caseDetail(id) {
  const c = caseById(id);
  if (!c) return pageHead("Rights", "Case not found", "This case does not exist in the demo workspace.");
  const a = assetById(c.asset), seller = sellerById(c.seller), s = S.scores.get(c.id);
  const ev = c.evidence.map((src, i) => `<button class="thumb${i === c.evIndex ? " on" : ""}" data-act="ev" data-id="${c.id}" data-i="${i}" aria-label="Evidence ${i + 1}"${i === c.evIndex ? ' aria-pressed="true"' : ""}><img src="${src}" alt=""></button>`).join("");
  const reviewers = REVIEWERS.map((r) => `<option${r === c.reviewer ? " selected" : ""}>${esc(r)}</option>`).join("");
  const notes = c.notes.map((n) => `<li><p>${esc(n.text)}</p><small>${esc(n.by)} · ${fmtDate(n.at)}</small></li>`).join("");
  const timeline = [...c.timeline.map(([at, t]) => ({ at, t })), ...c.notes.map((n) => ({ at: n.at, t: `Note added by ${n.by}` }))]
    .sort((x, y) => x.at.localeCompare(y.at)).map((x) => `<li><span>${fmtDate(x.at)}</span>${esc(x.t)}</li>`).join("");
  const done = ["dismissed", "resolved"].includes(c.status);
  return `<a class="back" href="#/investigations">${icon("arrowLeft", 18)} Investigations</a>
  <header class="detail-head">
    <div>${prioPill(c.priority)} <span class="st st-${c.status}">${STATUS[c.status]}</span><h1 class="h-detail">${esc(c.title)}</h1><p class="sub">${esc(c.subtitle)}</p></div>
    <div class="detail-actions">
      <button class="btn-sage" data-act="approve" data-id="${c.id}"${c.status === "enforcement" || done ? " disabled" : ""}>${icon("shieldCheck", 18)} Approve for enforcement preparation</button>
      <button class="btn-outline" data-act="evidence" data-id="${c.id}"${done ? " disabled" : ""}>${icon("image", 18)} Request more evidence</button>
      <button class="btn-ghost" data-act="dismiss" data-id="${c.id}"${done ? " disabled" : ""}>${icon("x", 18)} Dismiss</button>
    </div>
  </header>
  <div class="detail">
    <section class="detail-main" aria-label="Evidence">
      ${comparer(c, a, "detail")}
      <div class="thumbs wide" role="group" aria-label="Evidence images">${ev}</div>
      <section class="panel" aria-labelledby="m-t">
        <h3 id="m-t">Matching methodology</h3>
        <p class="muted">Perceptual fingerprints are computed in your browser for the protected asset and the discovered image, then compared bit by bit (Hamming distance over 64 bits). This catches near-copies of the same photograph. It does not prove infringement, and it is weak when the listing uses a different photo of a similar product.</p>
        <table class="measures"><thead><tr><th>Measurement</th><th>Result</th><th>Meaning</th></tr></thead><tbody>
          <tr><td>Average hash (aHash)</td><td>${s ? `${pct(s.aHash)} · ${s.aDist}/64 bits differ` : "…"}</td><td>Baseline from the original prototype</td></tr>
          <tr><td>Difference hash (dHash)</td><td>${s ? `${pct(s.dHash)} · ${s.dDist}/64 bits differ` : "…"}</td><td>Robust to brightness/contrast edits</td></tr>
          <tr><td>Visual match (mean)</td><td>${s ? pct(s.score) : "…"}</td><td>Shown on the case card</td></tr>
          <tr><td>PDQ · visual embeddings · OCR</td><td>Planned</td><td>Phase 2 matching engine</td></tr>
        </tbody></table>
      </section>
    </section>
    <aside class="detail-side">
      <section class="panel">${infoList(c)}
        <dl class="kv"><div><dt>Discovered</dt><dd>${fmtDate(c.discovered)} <span class="fict">demo scan</span></dd></div>
        <div><dt>Authorization</dt><dd>${seller.status === "authorized" ? "Authorized seller" : "Not on the authorized list"}${seller.status !== "authorized" ? ` <button class="link-btn" data-act="authorize" data-id="${seller.id}">Mark as authorized</button>` : ""}</dd></div></dl></section>
      <section class="panel assess" aria-labelledby="as-t">
        <h3 id="as-t">${icon("sparkle", 18)} AI assessment</h3>
        <p class="demo-tag block">Pre-written for this demo · not a live AI response</p>
        <p class="assess-label">${esc(c.assessment.label)} <small>· confidence ${esc(c.assessment.confidence.toLowerCase())}</small></p>
        <ul>${c.assessment.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
        ${c.assessment.caveats.length ? `<p class="caveat-t">What this does not prove</p><ul class="caveats">${c.assessment.caveats.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
        <p class="sep">Visual similarity and this assessment are separate: a visual match, a low price or an unknown seller alone is not proof of counterfeit or copyright infringement.</p>
        <p class="next">${icon("arrow", 16)} <b>Recommended next action:</b> ${esc(c.next)}</p>
      </section>
      <section class="panel"><h3>Reviewer</h3><select data-act="reviewer" data-id="${c.id}" aria-label="Assign a reviewer">${reviewers}</select></section>
      <section class="panel"><h3>Notes</h3><ul class="notes">${notes || '<li class="muted">No notes yet.</li>'}</ul>
        <form data-act="note" data-id="${c.id}"><textarea name="note" rows="2" placeholder="Add a note for the team…" aria-label="Note"></textarea><button class="btn-outline sm" type="submit">Add note</button></form></section>
      <section class="panel"><h3>Evidence timeline</h3><ol class="timeline">${timeline}</ol></section>
    </aside>
  </div>`;
}

// ───────────── protected assets ─────────────
function assetsView() {
  const groups = {};
  for (const a of S.assets) (groups[a.collection] ??= []).push(a);
  const queue = S.ingest.map((q) => `<li class="iq"><img src="${q.src}" alt=""><span><b>${esc(q.name)}</b><small>${q.step}</small></span><span class="bar"><i style="width:${q.pct}%"></i></span></li>`).join("");
  return pageHead("Protected assets", "Your reference library.", "Original photographs, packaging and marks the agent compares against. Files are processed in this browser only.",
    `<label class="btn-outline file-btn">${icon("upload", 18)} Upload assets<input type="file" accept="image/*" multiple data-act="upload" hidden></label>`) + `
  <label class="drop" data-drop>${icon("image", 26)}<b>Drop product photos, packaging or logos</b><span>JPG or PNG · several at once · nothing leaves your device in this demo</span><input type="file" accept="image/*" multiple data-act="upload" hidden></label>
  ${S.ingest.length ? `<section class="ingest" aria-live="polite"><h3>Ingestion</h3><ul>${queue}</ul></section>` : ""}
  ${Object.entries(groups).map(([g, list]) => `<section class="collection"><h3>${esc(g)} <small>${list.length} ${list.length === 1 ? "asset" : "assets"}</small></h3>
    <div class="asset-grid">${list.map((a) => `<button class="asset" data-act="asset" data-id="${a.id}"><span class="asset-img"><img src="${a.src}" alt="" loading="lazy"></span>
      <span class="asset-meta"><b>${esc(a.name)}</b><small>${esc(a.kind)} · SKU ${esc(a.sku)}</small></span></button>`).join("")}</div></section>`).join("")}`;
}

async function ingest(files) {
  for (const f of [...files].filter((f) => f.type.startsWith("image/"))) {
    const src = URL.createObjectURL(f);
    const q = { name: f.name, src, step: "Reading file", pct: 10 };
    S.ingest.unshift(q); render();
    const steps = [["Normalizing image", 35], ["Computing SHA-256", 60], ["Computing perceptual hashes", 85]];
    let sha = "", print = null;
    try {
      for (const [step, p] of steps) {
        q.step = step; q.pct = p; render();
        if (step.startsWith("Computing SHA")) sha = await sha256(f);
        if (step.startsWith("Computing perceptual")) print = await fp(src);
        await new Promise((r) => setTimeout(r, reduce ? 0 : 250));
      }
      q.step = `Ready · aHash ${toHex(print.a)} · ${print.w}×${print.h}`; q.pct = 100;
      S.assets.push({ id: "u" + (S.assets.length + 1), name: f.name.replace(/\.[^.]+$/, ""), collection: "Uploaded", sku: "—", kind: "Uploaded image", src, ownership: "Ownership to be confirmed", sha });
      toast(`${f.name} added to the library`);
    } catch {
      q.step = "Could not read this image"; q.pct = 0; q.err = true;
    }
    render();
  }
}

async function assetSheet(id) {
  const a = assetById(id);
  const d = $("#drawer");
  d.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="as-h"><button class="icon-btn close" data-act="close" aria-label="Close">${icon("x", 20)}</button>
    <img class="sheet-img" src="${a.src}" alt=""><h2 id="as-h">${esc(a.name)}</h2><p class="muted">${esc(a.kind)} · ${esc(a.collection)} · SKU ${esc(a.sku)}</p>
    <dl class="kv"><div><dt>Ownership</dt><dd>${esc(a.ownership)}</dd></div><div><dt>aHash</dt><dd class="mono" data-h="a">computing…</dd></div><div><dt>dHash</dt><dd class="mono" data-h="d">computing…</dd></div><div><dt>SHA-256</dt><dd class="mono" data-h="s">computing…</dd></div></dl>
    <p class="muted small">Fingerprints computed in your browser. Visual embeddings (CLIP-class) and PDQ are planned for the production engine.</p></div>`;
  d.hidden = false;
  $(".close", d).focus();
  const f = await fp(a.src);
  $('[data-h="a"]', d).textContent = toHex(f.a);
  $('[data-h="d"]', d).textContent = toHex(f.d);
  const blob = await (await fetch(a.src)).blob();
  $('[data-h="s"]', d).textContent = a.sha || (await sha256(blob));
}

// ───────────── discover ─────────────
function discoverView() {
  const sc = S.scan;
  const srcRows = SOURCES.map((s) => `<li><span>${esc(s.name)}</span><em class="${s.id === "manual" ? "ok" : ""}">${esc(s.state)}</em></li>`).join("");
  const res = S.manual?.results?.map((r) => `<li><img src="${r.src}" alt=""><span><b>${esc(r.name)}</b><small>aHash ${pct(r.aHash)} · dHash ${pct(r.dHash)}</small></span><b class="score">${pct(r.score)}</b></li>`).join("") ?? "";
  return pageHead("Discover", "Where to look.", "Configure what the agent monitors. In this demo, discovery is simulated and no external source is contacted.") + `
  <div class="discover">
    <section class="panel">
      <h3>Monitoring</h3>
      <div class="form">
        <label>Brands<input value="${esc(BRAND.name)}" aria-label="Brands"></label>
        <label>Collections<input value="Arc" aria-label="Collections"></label>
        <label>Keywords<input value="halden arc, arc headphones, halden audio" aria-label="Keywords"></label>
        <div class="row2"><label>Scan frequency<select data-act="setting" data-k="frequency">${["Daily", "Weekly", "Manual"].map((v) => `<option${S.settings.frequency === v ? " selected" : ""}>${v}</option>`).join("")}</select></label>
        <label>Monthly scan budget<span class="money"><i>US$</i><input type="number" min="0" step="50" value="${S.settings.budget}" data-act="setting" data-k="budget" aria-label="Monthly scan budget in US dollars"></span></label></div>
        <p class="muted small">${S.sellers.filter((s) => s.status === "authorized").length} authorized seller(s) are excluded from alerts. <a href="#/sellers">Manage</a></p>
      </div>
      <h3 class="mt">Approved sources</h3><ul class="sources">${srcRows}</ul>
      <p class="muted small">Each source runs behind its own connector. Terms of service, pricing and permitted access are verified before activation; access controls and CAPTCHAs are never bypassed.</p>
    </section>
    <section class="panel scan">
      <div class="scan-head"><h3>Scan</h3><span class="demo-tag">simulated</span></div>
      <div class="scan-art${sc.running ? " live" : ""}">${wave({ n: 22, w: 600, h: 180, cls: "scan-wave" })}</div>
      <dl class="scan-stats" aria-live="polite">
        <div><dt>Sources checked</dt><dd>${sc.checked}</dd></div><div><dt>Images found</dt><dd>${sc.images}</dd></div>
        <div><dt>Candidates</dt><dd>${sc.candidates}</dd></div><div><dt>Awaiting review</dt><dd>${sc.review}</dd></div></dl>
      <button class="btn-sage" data-act="scan"${sc.running ? " disabled" : ""}>${sc.running ? "Running simulated scan…" : sc.done ? "Run again" : "Run simulated scan"}</button>
      <p class="muted small">Numbers come from the fictional demo dataset, not from real monitoring.</p>
    </section>
    <section class="panel wide">
      <h3>Check an image yourself</h3>
      <p class="muted">Upload any image to compare it with the protected library. This comparison is real and runs in your browser.</p>
      <label class="drop small">${icon("upload", 22)}<b>Choose an image</b><input type="file" accept="image/*" data-act="manual" hidden></label>
      ${S.manual ? `<div class="manual"><img class="manual-src" src="${S.manual.src}" alt="Your image"><div><p class="muted small">Closest protected assets</p><ul class="results">${res || "<li>Comparing…</li>"}</ul>
        ${S.manual.results ? `<button class="btn-outline sm" data-act="manual-case">${icon("plus", 16)} Open a case with the best match</button>` : ""}</div></div>` : ""}
    </section>
  </div>`;
}

async function runScan() {
  const sc = S.scan; Object.assign(sc, { running: true, done: false, checked: 0, images: 0, candidates: 0, review: 0 });
  render();
  const target = { checked: 4, images: 128, candidates: 9, review: S.cases.filter((c) => c.status === "to_review").length };
  const steps = reduce ? 1 : 24;
  for (let i = 1; i <= steps; i++) {
    for (const k of Object.keys(target)) sc[k] = Math.round((target[k] * i) / steps);
    render();
    await new Promise((r) => setTimeout(r, reduce ? 0 : 70));
  }
  sc.running = false; sc.done = true; render(); toast("Simulated scan finished · no real sources contacted");
}

async function manualCheck(file) {
  const src = URL.createObjectURL(file);
  S.manual = { src, name: file.name, results: null }; render();
  try {
    const mine = await fp(src);
    const res = [];
    for (const a of S.assets) res.push({ ...compare(mine, await fp(a.src)), name: a.name, src: a.src, id: a.id });
    S.manual.results = res.sort((x, y) => y.score - x.score).slice(0, 4);
  } catch { S.manual.results = []; toast("Could not read this image"); }
  render();
}

// ───────────── sellers ─────────────
function sellersView() {
  const rows = S.sellers.map((s) => `<li class="seller"><span class="s-ic">${icon("store", 20)}</span><span class="s-main"><b>${esc(s.name)}</b><small>${esc(s.domain)} · ${esc(s.note)}</small></span>
    <span class="s-cases">${s.cases} case${s.cases === 1 ? "" : "s"}</span>
    <span class="st st-${s.status}">${{ authorized: "Authorized", unknown: "Not verified", flagged: "Watchlist" }[s.status]}</span>
    <span class="s-act">${s.status !== "authorized" ? `<button class="btn-outline sm" data-act="authorize" data-id="${s.id}">Mark authorized</button>` : `<button class="btn-ghost sm" data-act="unauthorize" data-id="${s.id}">Remove authorization</button>`}
    ${s.status === "unknown" ? `<button class="btn-ghost sm" data-act="watch" data-id="${s.id}">Watch</button>` : ""}</span></li>`).join("");
  return pageHead("Sellers & Domains", "Who sells your brand.", "Authorized sellers are excluded from alerts. Recurring unknown sellers are surfaced in the agent's brief.") + `<ul class="sellers">${rows}</ul>`;
}

// ───────────── enforcement ─────────────
function draftFor(c) {
  const a = assetById(c.asset), s = sellerById(c.seller);
  return `To: ${c.marketplace} — intellectual property reporting\n\nSubject: Report of potential unauthorized use — ${a.name}\n\nWe are [RIGHTS HOLDER NAME], [the rights holder / an authorized agent] for ${BRAND.name}.\n\nListing: ${c.url}\nSeller: ${s.name}\nProtected work: ${a.name} (${a.ownership})\n\nWe believe this listing may use our protected material without authorization. Evidence is attached: original asset, listing capture and fingerprint comparison.\n\n[Statement required by the platform's policy — verify the exact wording before submitting]\n\nThis draft must be reviewed and verified by the rights holder before it is submitted through the platform's official form.`;
}
const SUBMISSION = ["Draft approved", "Submitted manually", "Removed by platform", "Rejected by platform", "Withdrawn"];
function enforcementView() {
  const list = S.cases.filter((c) => c.status === "enforcement");
  const cards = list.map((c) => {
    c.draft ??= draftFor(c);
    const a = assetById(c.asset), s = S.scores.get(c.id);
    const checks = [["holder", "Rights holder identity and authority verified"], ["evidence", "Evidence reviewed by a person"], ["platform", "Platform reporting requirements checked"]]
      .map(([k, l]) => `<label class="check"><input type="checkbox" data-act="check" data-id="${c.id}" data-k="${k}"${c.checks[k] ? " checked" : ""}> ${l}</label>`).join("");
    const ready = ["holder", "evidence", "platform"].every((k) => c.checks[k]);
    return `<article class="enf">
      <div class="enf-head"><span class="pair"><img src="${a.src}" alt=""><img src="${c.listing}" alt=""></span><div><h3>${esc(c.title)}</h3><p class="muted small">${esc(sellerById(c.seller).name)} · ${esc(c.url.replace(/^https?:\/\//, ""))} · match ${s ? pct(s.score) : "…"}</p></div>
        <label class="sub-state">Status<select data-act="submission" data-id="${c.id}">${SUBMISSION.map((v) => `<option${c.submission === v ? " selected" : ""}>${v}</option>`).join("")}</select></label></div>
      <div class="enf-body"><label class="draft">Takedown draft (editable)<textarea data-act="draft" data-id="${c.id}" rows="11">${esc(c.draft)}</textarea></label>
        <div class="enf-side"><p class="eyebrow">Before submitting</p>${checks}
          <button class="btn-outline sm" data-act="export" data-id="${c.id}">${icon("download", 16)} Evidence package</button>
          <button class="btn-ghost sm" data-act="export-draft" data-id="${c.id}">${icon("file", 16)} Export draft</button>
          <p class="muted small">${ready ? "Ready to submit through the platform's official form. Forma never submits notices for you." : "Complete the checks before submitting. Forma never submits notices for you."}</p></div></div>
    </article>`;
  }).join("");
  return pageHead("Enforcement", "Act with evidence.", "Approved cases become editable drafts and evidence packages. A person verifies and submits every notice.") +
    (cards || `<div class="empty">${wave({ n: 18, w: 600, h: 200, cls: "empty-wave" })}<p>No cases approved for enforcement yet. Approve one from an investigation.</p></div>`);
}

async function exportPackage(c) {
  const a = assetById(c.asset), s = S.scores.get(c.id) ?? (await scoreCase(c)), seller = sellerById(c.seller);
  const shaA = await sha256(await (await fetch(a.src)).blob()), shaL = await sha256(await (await fetch(c.listing)).blob());
  const rows = [["Case", c.title], ["Protected asset", `${a.name} (${a.ownership})`], ["Listing", c.url], ["Seller", `${seller.name} — ${seller.status}`], ["Price", money(c.price)], ["Discovered", c.discovered],
    ["aHash similarity", `${pct(s.aHash)} (${s.aDist}/64 bits differ)`], ["dHash similarity", `${pct(s.dHash)} (${s.dDist}/64 bits differ)`], ["SHA-256 protected asset", shaA], ["SHA-256 listing image", shaL], ["Reviewer", c.reviewer], ["Status", c.submission ?? STATUS[c.status]]];
  const html = `<!doctype html><meta charset="utf-8"><title>Evidence package — ${esc(c.title)}</title><style>body{font:14px system-ui;margin:40px;color:#222}td{padding:6px 12px;border-bottom:1px solid #ddd;vertical-align:top}h1{font-size:22px}.note{color:#a33}</style>
<h1>Evidence package — ${esc(c.title)}</h1><p class="note">DEMO — fictional brand, seller and listing. Visual similarity is not proof of infringement.</p><table>${rows.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`).join("")}</table>
<h2>Timeline</h2><ol>${c.timeline.map(([at, t]) => `<li>${esc(at)} — ${esc(t)}</li>`).join("")}</ol><h2>Notes</h2><ul>${c.notes.map((n) => `<li>${esc(n.text)} — ${esc(n.by)}</li>`).join("") || "<li>None</li>"}</ul>
<h2>Draft notice</h2><pre style="white-space:pre-wrap">${esc(c.draft ?? draftFor(c))}</pre>`;
  download(`evidence-${c.id}.html`, html, "text/html");
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const l = document.createElement("a"); l.href = url; l.download = name; l.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ───────────── settings + brief ─────────────
function settingsView() {
  const sel = (k, opts) => `<select data-act="setting" data-k="${k}">${opts.map((v) => `<option${S.settings[k] === v ? " selected" : ""}>${v}</option>`).join("")}</select>`;
  return pageHead("Settings", "Workspace.", "How the Rights agent works for you.") + `<div class="settings">
    <section class="panel"><h3>Agent brief</h3><p class="muted">The agent sends a summary instead of asking you to watch a dashboard.</p><label>Deliver every ${sel("brief", ["Monday 08:00", "Friday 17:00", "Daily 08:00"])}</label>
      <button class="btn-outline sm" data-act="brief">${icon("eye", 16)} Preview this week's brief</button></section>
    <section class="panel"><h3>Data</h3><label>Keep discovered evidence for ${sel("retention", ["3 months", "12 months", "24 months"])}</label><p class="muted small">Production stores evidence in tenant-isolated storage with audit logs. This demo keeps everything in this browser tab.</p></section>
    <section class="panel"><h3>Workspace</h3><dl class="kv"><div><dt>Company</dt><dd>${esc(BRAND.owner)}</dd></div><div><dt>Plan</dt><dd>Demo</dd></div><div><dt>Enabled products</dt><dd>Rights</dd></div></dl></section></div>`;
}

function openBrief() {
  const toReview = S.cases.filter((c) => c.status === "to_review").sort((a, b) => PRIORITY[b.priority] - PRIORITY[a.priority]);
  const repeat = S.sellers.filter((s) => s.status !== "authorized" && S.cases.filter((c) => c.seller === s.id && c.status !== "dismissed").length > 1);
  const enf = S.cases.filter((c) => c.status === "enforcement");
  const d = $("#drawer");
  d.innerHTML = `<div class="sheet brief" role="dialog" aria-modal="true" aria-labelledby="b-h"><button class="icon-btn close" data-act="close" aria-label="Close">${icon("x", 20)}</button>
    <p class="eyebrow">${icon("sparkle", 14)} Weekly brief · ${esc(S.settings.brief)}</p><h2 id="b-h">${toReview.length} potential infringements need your review.</h2>
    <p class="demo-tag block">Generated from the demo workspace by rules · not a live AI response</p>
    <h3>High priority</h3><ul class="brief-list">${toReview.map((c) => `<li><a href="#/case/${c.id}" data-act="close">${esc(c.title)}<small>${esc(sellerById(c.seller).name)} · ${esc(c.marketplace)}</small></a></li>`).join("") || "<li>None</li>"}</ul>
    <h3>Recurring sellers</h3><ul class="brief-list">${repeat.map((s) => `<li>${esc(s.name)}<small>${S.cases.filter((c) => c.seller === s.id).length} cases · not authorized</small></li>`).join("") || "<li>None this week</li>"}</ul>
    <h3>Waiting for your approval</h3><ul class="brief-list">${enf.map((c) => `<li><a href="#/enforcement" data-act="close">${esc(c.title)}<small>${esc(c.submission)}</small></a></li>`).join("") || "<li>Nothing pending</li>"}</ul></div>`;
  d.hidden = false;
  $(".close", d).focus();
}

// ───────────── render + events ─────────────
function render() {
  const r = route();
  const active = document.activeElement;
  const keep = active && active.dataset && active.dataset.act && ["draft", "opacity"].includes(active.dataset.act) ? { act: active.dataset.act, id: active.dataset.id, pos: active.selectionStart } : null;
  const drawer = $("#drawer");
  const drawerHtml = drawer && !drawer.hidden ? drawer.innerHTML : null;
  const view = r.view === "case" ? caseDetail(r.id) : r.view === "discover" ? discoverView() : r.view === "assets" ? assetsView() : r.view === "sellers" ? sellersView()
    : r.view === "enforcement" ? enforcementView() : r.view === "settings" ? settingsView() : investigations();
  app.innerHTML = shell(view);
  if (drawerHtml) { $("#drawer").innerHTML = drawerHtml; $("#drawer").hidden = false; }
  bindComparer($(".cmp"));
  bindDrop();
  if (keep) {
    const el = $(`[data-act="${keep.act}"]${keep.id ? `[data-id="${keep.id}"]` : ""}`);
    if (el) { el.focus(); if (keep.pos != null && el.setSelectionRange) el.setSelectionRange(keep.pos, keep.pos); }
  }
  document.title = `Forma Rights — ${{ case: "Case", discover: "Discover", assets: "Protected assets", sellers: "Sellers & Domains", enforcement: "Enforcement", settings: "Settings" }[r.view] ?? "Investigations"} (demo)`;
}

function bindDrop() {
  const d = $("[data-drop]"); if (!d) return;
  d.addEventListener("dragover", (e) => { e.preventDefault(); d.classList.add("over"); });
  d.addEventListener("dragleave", () => d.classList.remove("over"));
  d.addEventListener("drop", (e) => { e.preventDefault(); d.classList.remove("over"); ingest(e.dataTransfer.files); });
}

function setStatus(c, status, msg) { c.status = status; c.timeline.push([new Date().toISOString().slice(0, 16), msg]); }

app.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  const c = id ? caseById(id) : null;
  switch (act) {
    case "menu": S.menu = !S.menu; render(); break;
    case "filter": S.filter = el.dataset.f; S.focus = null; render(); break;
    case "focus": S.focus = id; render(); $(".case-card")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); break;
    case "ev": c.evIndex = +el.dataset.i; render(); break;
    case "open": location.hash = `#/case/${id}`; break;
    case "case-menu": location.hash = `#/case/${id}`; break;
    case "mode": CMP.mode = CMP.mode === "side" ? "overlay" : "side"; render(); break;
    case "sync": CMP.sync = !CMP.sync; if (CMP.sync) CMP.t[1] = { ...CMP.t[0] }; render(); break;
    case "zoom": { const i = 0; setZoom(i, CMP.t[i].z * (el.dataset.d === "1" ? 1.4 : 1 / 1.4)); if (!CMP.sync) setZoom(1, CMP.t[1].z * (el.dataset.d === "1" ? 1.4 : 1 / 1.4)); applyTransforms(el.closest(".cmp")); break; }
    case "zreset": CMP.t = [{ z: 1, x: 0, y: 0 }, { z: 1, x: 0, y: 0 }]; applyTransforms(el.closest(".cmp")); break;
    case "fs": {
      const root = el.closest(".cmp");
      if (document.fullscreenElement) document.exitFullscreen();
      else if (root.requestFullscreen) root.requestFullscreen().catch(() => root.classList.toggle("fs"));
      else root.classList.toggle("fs");
      break;
    }
    case "approve": setStatus(c, "enforcement", "Approved for enforcement preparation"); c.submission = "Draft approved"; render(); toast("Approved for enforcement preparation · nothing was sent"); break;
    case "evidence": setStatus(c, "investigating", "More evidence requested"); render(); toast("Marked as investigating · evidence request logged"); break;
    case "dismiss": setStatus(c, "dismissed", "Dismissed"); render(); toast("Case dismissed"); break;
    case "authorize": case "unauthorize": case "watch": {
      const s = S.sellers.find((x) => x.id === id);
      s.status = act === "authorize" ? "authorized" : act === "watch" ? "flagged" : "unknown";
      if (act === "authorize") for (const k of S.cases.filter((x) => x.seller === id && ["to_review", "investigating"].includes(x.status))) setStatus(k, "resolved", "Seller marked as authorized");
      render(); toast(act === "authorize" ? `${s.name} marked as authorized` : act === "watch" ? `${s.name} added to the watchlist` : `Authorization removed`);
      break;
    }
    case "asset": assetSheet(id); break;
    case "close": $("#drawer").hidden = true; break;
    case "brief": openBrief(); break;
    case "scan": runScan(); break;
    case "manual-case": {
      const best = S.manual.results[0];
      const n = { ...structuredClone(CASES[1]), id: "m" + Date.now(), priority: "medium", status: "to_review", title: "Manual submission", subtitle: `Image you uploaded (${S.manual.name}).`, asset: best.id, listing: S.manual.src, evidence: [S.manual.src], marketplace: "Manual submission", seller: "s2", price: null, url: "https://manual.example/your-upload", discovered: new Date().toISOString(), summary: "Opened from a manual image check. Add the source URL and seller before taking any action.", notes: [], reviewer: "Unassigned", checks: {}, evIndex: 0, timeline: [[new Date().toISOString().slice(0, 16), "Case opened from a manual image check"]], assessment: { label: "Insufficient evidence", confidence: "Low", reasons: ["Only a visual comparison is available."], caveats: ["Source and seller are unknown."] }, next: "Add the source URL and seller." };
      S.cases.unshift(n); location.hash = `#/case/${n.id}`; break;
    }
    case "export": exportPackage(c); toast("Evidence package exported"); break;
    case "export-draft": download(`takedown-draft-${c.id}.txt`, c.draft ?? draftFor(c), "text/plain"); break;
  }
});

app.addEventListener("change", (e) => {
  const el = e.target; const act = el.dataset.act; if (!act) return;
  const c = el.dataset.id ? caseById(el.dataset.id) : null;
  if (act === "sort") { S.sort = el.value; render(); }
  if (act === "reviewer") { c.reviewer = el.value; c.timeline.push([new Date().toISOString().slice(0, 16), `Assigned to ${el.value}`]); render(); toast(`Assigned to ${el.value}`); }
  if (act === "upload") { ingest(el.files); el.value = ""; }
  if (act === "manual" && el.files[0]) manualCheck(el.files[0]);
  if (act === "setting") { S.settings[el.dataset.k] = el.type === "number" ? +el.value : el.value; toast("Saved for this demo session"); }
  if (act === "check") { c.checks[el.dataset.k] = el.checked; render(); }
  if (act === "submission") { c.submission = el.value; c.timeline.push([new Date().toISOString().slice(0, 16), `Submission status: ${el.value}`]); if (el.value === "Removed by platform") setStatus(c, "resolved", "Resolved: removed by platform"); render(); }
});
app.addEventListener("input", (e) => {
  const el = e.target;
  if (el.dataset.act === "opacity") { CMP.opacity = el.value / 100; const top = $(".stack .top"); if (top) top.style.opacity = CMP.opacity; }
  if (el.dataset.act === "draft") caseById(el.dataset.id).draft = el.value;
});
app.addEventListener("submit", (e) => {
  const f = e.target; if (f.dataset.act !== "note") return;
  e.preventDefault();
  const text = f.note.value.trim(); if (!text) return;
  caseById(f.dataset.id).notes.push({ text, by: "You (demo)", at: new Date().toISOString().slice(0, 16) });
  render(); toast("Note added");
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#drawer").hidden) $("#drawer").hidden = true; });
document.addEventListener("fullscreenchange", () => $$(".cmp").forEach((c) => c.classList.toggle("is-fs", document.fullscreenElement === c)));


render();
scoreAll();
