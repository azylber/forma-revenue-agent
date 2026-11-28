// Forma Contract Intelligence — interactive demo (Phase 1).
// Comparison and requirement checks are deterministic and run in the browser (engine.js, tender.js).
// Explanations and answers are rule-based demo text built from those results — no live AI is called.
import { esc, icon, wave } from "../apps/icons.js";
import { readDocument } from "./docx.js";
import { answer as answerContract, compareDocs } from "./engine.js";
import { CONTRACT_V1, CONTRACT_V2, TENDER } from "./samples.js";
import { reviewTender, STATUS as REQ_STATUS } from "./tender.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $("#app");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const now = () => new Date().toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

// ───────────── state ─────────────
const S = {
  menu: false, share: false,
  history: [],
  docs: [
    { id: "v1", name: "Contract v1.0", kind: "Contract", file: "msa-v1.0.docx", pages: 11, added: "26 Nov 2026", sample: true },
    { id: "v2", name: "Contract v2.0 (Revised)", kind: "Contract", file: "msa-v2.0-revised.docx", pages: 11, added: "26 Nov 2026", sample: true },
    ...TENDER.docs.map((d) => ({ id: d.id, name: d.name, kind: "Tender", file: `${d.id}.pdf`, pages: d.pages, added: "25 Nov 2026", sample: true })),
  ],
  c: { result: null, names: ["Contract v1.0", "Contract v2.0 (Revised)"], texts: [CONTRACT_V1, CONTRACT_V2], side: "supplier", sel: null, mode: "key", all: false, thread: [], reviewed: new Set(), left: 46, wide: false, draft: "", sync: true, method: "Sample text" },
  t: { result: null, tender: TENDER, sel: null, tab: "notice", all: false, filter: "attention", thread: [], reviewed: new Set(), overrides: {}, draft: "" },
  up: { a: null, b: null, stage: -1, error: "" },
};
function log(action) { S.history.unshift({ at: now(), action }); }
function runContract() {
  S.c.result = compareDocs(S.c.texts[0], S.c.texts[1], { side: S.c.side, nameA: S.c.names[0], nameB: S.c.names[1] });
  S.c.result.findings.forEach((f) => { f.reviewed = S.c.reviewed.has(f.title); });
}
function runTender() {
  S.t.result = reviewTender(S.t.tender);
  for (const it of S.t.result.items) if (S.t.overrides[it.id]) it.status = S.t.overrides[it.id];
}
runContract(); runTender();

// ───────────── routing ─────────────
const route = () => location.hash.replace(/^#\/?/, "").split("?")[0] || "contract";
window.addEventListener("hashchange", () => { S.menu = false; S.share = false; render(); window.scrollTo({ top: 0 }); });
const isTender = () => route() === "tender" || route() === "new-tender";

function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2600); }
function download(name, text, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const l = document.createElement("a"); l.href = url; l.download = name; l.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ───────────── shell ─────────────
function shell(inner) {
  const r = route();
  const mod = isTender() || (r === "documents" || r === "cases" || r === "templates" ? S.lastModule === "tender" : false) ? "tender" : "contract";
  const nav = [["analyze", "Analyze", "search"], ["documents", "Documents", "layers"], ["cases", "Cases", "folder"], ["templates", "Templates", "templates"]].map(([id, label, ic]) => {
    const href = id === "analyze" ? `#/${mod}` : `#/${id}`;
    const on = id === "analyze" ? ["contract", "tender", "new", "new-tender"].includes(r) : r === id;
    return `<a href="${href}" class="nav-item${on ? " on" : ""}"${on ? ' aria-current="page"' : ""}>${icon(ic, 20)}<span>${label}</span></a>`;
  }).join("");
  return `<aside class="side${S.menu ? " open" : ""}" aria-label="Contract Intelligence navigation">
    <div class="brand"><a class="wordmark" href="../">forma<span>.</span></a><span class="product">Contract Intelligence</span>
      <button class="menu-btn" data-act="menu" aria-expanded="${S.menu}" aria-label="${S.menu ? "Close menu" : "Open menu"}">${icon(S.menu ? "x" : "menu", 22)}</button></div>
    <div class="module" role="group" aria-label="Module"><a href="#/contract" class="${mod === "contract" ? "on" : ""}">Contract Review</a><a href="#/tender" class="${mod === "tender" ? "on" : ""}">Tender Review</a></div>
    <nav class="nav">${nav}</nav>
    <div class="side-foot"><span class="ws">F</span><span><b>Forma Studio</b><small>Demo workspace · fictional documents</small></span></div>
  </aside><main class="main" id="main" tabindex="-1">${inner}</main>`;
}

const SEV = { high: "High", medium: "Medium", low: "Low" };
function topbar(title, back = "Analyze") {
  const menu = S.share ? `<div class="share-menu" role="menu">${isTender()
    ? `<button role="menuitem" data-act="exp" data-x="checklist">${icon("download", 16)} Compliance checklist (CSV)</button><button role="menuitem" data-act="exp" data-x="missing">${icon("download", 16)} Missing documents (TXT)</button><button role="menuitem" data-act="exp" data-x="history">${icon("history", 16)} Review history (CSV)</button>`
    : `<button role="menuitem" data-act="exp" data-x="report">${icon("download", 16)} Comparison report (HTML)</button><button role="menuitem" data-act="exp" data-x="summary">${icon("file", 16)} Executive summary (TXT)</button><button role="menuitem" data-act="exp" data-x="register">${icon("list", 16)} Change register (CSV)</button><button role="menuitem" data-act="exp" data-x="history">${icon("history", 16)} Review history (CSV)</button>`}</div>` : "";
  return `<div class="topbar"><a class="crumb" href="#/cases">${icon("arrowLeft", 18)} ${esc(back)}</a><span class="crumb-title">${esc(title)}</span>
    <div class="top-actions"><button class="icon-btn" data-act="new" aria-label="New ${isTender() ? "review" : "comparison"}" title="New ${isTender() ? "review" : "comparison"}">${icon("plus", 20)}</button>
    <div class="share-wrap"><button class="btn-dark" data-act="share" aria-expanded="${S.share}">${icon("share", 18)} Share</button>${menu}</div></div></div>`;
}

// ───────────── Contract Review ─────────────
function contractView() {
  const R = S.c.result, F = R.findings;
  const shown = S.c.all ? F : F.slice(0, 4);
  const reviewed = F.filter((f) => f.reviewed).length;
  const items = shown.map((f) => `<li><button class="finding sev-${f.severity}${S.c.sel === f.id ? " on" : ""}" data-act="sel" data-id="${f.id}" aria-pressed="${S.c.sel === f.id}">
      <span class="f-ic">${icon(f.icon, 24)}</span>
      <span class="f-main"><b>${esc(f.title)}${f.reviewed ? ` <span class="rev">${icon("check", 14)} reviewed</span>` : ""}</b><small>${esc(f.what)}</small></span>
      <span class="sev">${SEV[f.severity]}</span>${icon("chevronRight", 18)}</button></li>`).join("");
  const thread = S.c.thread.map(msgHtml).join("");
  const sugg = ["What are the most important changes?", "Which changes could increase my costs?", "Did they remove any guarantees?", "What changed in the payment terms?", "Show me all new obligations.", "Generate a summary for my legal team."];
  return topbar(`${S.c.names[0]} → ${S.c.names[1]}`) + `<div class="work${S.c.wide ? " wide" : ""}" style="--left:${S.c.left}%">
    <section class="analysis" aria-label="Analysis">
      <div class="analysis-scroll" data-scroll="left">
        <p class="eyebrow">Contract comparison</p>
        <h1 class="serif">I found ${F.length} relevant change${F.length === 1 ? "" : "s"} in the revised contract.</h1>
        <p class="lede">Here's a summary of what changed and the potential impact for your business.</p>
        <div class="meta-row"><label class="side-pick">Reviewing as <select data-act="side"><option value="supplier"${S.c.side === "supplier" ? " selected" : ""}>the Supplier</option><option value="client"${S.c.side === "client" ? " selected" : ""}>the Client</option></select></label>
          <span class="facts" title="Differences come from a deterministic word-level comparison; impact texts are rule-based demo explanations.">${icon("info", 15)} ${R.stats.modified} modified · ${R.stats.added} added · ${R.stats.removed} removed${R.stats.moved ? ` · ${R.stats.moved} renumbered` : ""}${reviewed ? ` · ${reviewed} reviewed` : ""}</span></div>
        ${[...R.A.warnings, ...R.B.warnings].length ? `<p class="warn">${icon("alert", 15)} ${esc([...new Set([...R.A.warnings, ...R.B.warnings])].join(" "))}</p>` : ""}
        <ul class="findings">${items}</ul>
        ${F.length > 4 ? `<button class="view-all" data-act="all" aria-expanded="${S.c.all}">${S.c.all ? "Show fewer" : `View all ${F.length} changes`} ${icon("chevron", 16)}</button>` : ""}
        ${thread ? `<div class="thread" aria-live="polite">${thread}</div>` : ""}
      </div>
      ${composer("Ask a question about the changes…", S.c.thread.length ? [] : sugg, S.c.draft)}
    </section>
    <div class="resizer" data-act="resize" role="separator" aria-orientation="vertical" aria-label="Resize panels" tabindex="0">${icon("handle", 16)}</div>
    ${canvasContract()}
  </div>`;
}

function composer(placeholder, sugg, draft) {
  return `<div class="composer-wrap">${sugg.length ? `<div class="chips">${sugg.map((s) => `<button class="chip" data-act="ask" data-q="${esc(s)}">${esc(s)}</button>`).join("")}</div>` : ""}
    <form class="composer" data-act="ask-form"><label class="sr" for="q">${placeholder}</label><textarea id="q" name="q" rows="1" placeholder="${placeholder}" data-act="draft">${esc(draft)}</textarea>
    <div class="comp-row"><button type="button" class="round ghost" data-act="new" aria-label="Start a new review">${icon("plus", 18)}</button><span class="comp-note">Answers come from the documents · live AI not connected in this demo</span><button class="round send" type="submit" aria-label="Send">${icon("arrowUp", 18)}</button></div></form></div>`;
}

function msgHtml(m) {
  if (m.role === "user") return `<div class="msg user"><p>${esc(m.text)}</p></div>`;
  const items = (m.items ?? []).map((it) => `<li><button class="ref" data-act="${m.kind === "tender" ? "selr" : "sel"}" data-id="${it.id}"><b>${esc(it.title)}</b><small>${esc(m.kind === "tender" ? `${it.status} · ${it.doc} §${it.num} · p. ${it.page}` : [it.refA, it.refB].filter(Boolean).join(" → "))}</small></button></li>`).join("");
  const refs = (m.refs ?? []).map((c) => `<li class="plain">§${esc(c.num)} · p. ${c.page}: “${esc(c.text)}”</li>`).join("");
  return `<div class="msg agent"><p class="who">${icon("sparkle", 15)} Forma <span class="tag">from the documents · rule-based</span></p><p>${esc(m.text)}</p>${items || refs ? `<ul class="refs">${items}${refs}</ul>` : ""}${m.download ? `<button class="btn-line sm" data-act="exp" data-x="${m.download}">${icon("download", 16)} Download</button>` : ""}</div>`;
}

function sideHtml(p, which) {
  const c = which === "a" ? p.a : p.b;
  if (!c) return `<div class="placeholder">${which === "b" ? `${icon("minusCircle", 18)} Clause removed` : "—"}</div>`;
  let body;
  if (p.kind === "removed") body = `<span class="hl-del">${esc(c.text)}</span>`;
  else if (p.kind === "added") body = `<span class="hl-ins">${esc(c.text)}</span>`;
  else if (p.ops) {
    // keep one highlight across a single space between two changed words ("30 (thirty)")
    const segs = p.ops.filter((o) => o.t === "eq" || o.t === (which === "a" ? "del" : "ins")).map((o) => ({ hl: o.t !== "eq", s: o.s }));
    for (let i = 1; i < segs.length - 1; i++) if (!segs[i].hl && !segs[i].s.trim() && segs[i - 1].hl && segs[i + 1].hl) segs[i].hl = true;
    const merged = [];
    for (const g of segs) { const last = merged[merged.length - 1]; if (last && last.hl === g.hl) last.s += g.s; else merged.push({ ...g }); }
    body = merged.map((g) => (g.hl ? `<mark class="${which === "a" ? "hl-del" : "hl-ins"}">${esc(g.s)}</mark>` : esc(g.s))).join("");
  }
  else body = esc(c.text);
  const badges = [p.moved && which === "b" ? `<span class="badge">Renumbered from §${p.a.num}</span>` : "", p.uncertain && which === "b" ? `<span class="badge warn">Uncertain alignment · check manually</span>` : ""].join("");
  return `<p class="clause${p.kind === "added" && which === "b" ? " added" : ""}${p.kind === "removed" && which === "a" ? " removed" : ""}"><span class="num">${esc(c.num)}.</span> ${body}</p>${badges}`;
}

function canvasContract() {
  const R = S.c.result;
  const sel = R.findings.find((f) => f.id === S.c.sel);
  const tabs = [["key", "Key findings"], ["compare", "Comparison"], ["full", "Full documents"]].map(([id, l]) => `<button role="tab" class="${S.c.mode === id ? "on" : ""}" aria-selected="${S.c.mode === id}" data-act="mode" data-m="${id}">${l}</button>`).join("");
  const hd = (doc, name, i) => `<div class="doc-h">${icon("file", 22)}<span><b>${esc(name)}</b><small>${doc.pages ? `${doc.pages} pages` : `${doc.clauses.length} clauses`}</small></span></div>`;
  let body = "";
  const pairRow = (p) => {
    const f = R.findings.find((x) => x.pair === p);
    const c = p.b ?? p.a;
    const head = `<h3 class="serif">${esc(c.section)}. ${esc(c.heading || "Clause " + c.num)}</h3>`;
    return `<div class="pair${f && f.id === S.c.sel ? " sel" : ""}${f ? " changed" : ""}" data-pair="${esc((p.a ?? p.b).id)}"${f ? ` data-act="sel" data-id="${f.id}"` : ""}>
      <div class="col">${head}${sideHtml(p, "a")}</div><div class="col">${head}${sideHtml(p, "b")}</div></div>`;
  };
  if (S.c.mode === "key") {
    const pairs = R.pairs.filter((p) => R.findings.some((f) => f.pair === p));
    body = `<div class="rows">${pairs.map(pairRow).join("")}</div>`;
  } else if (S.c.mode === "compare") {
    body = `<div class="rows all">${R.pairs.map(pairRow).join("")}</div>`;
  } else {
    const col = (doc, which) => {
      let sec = "";
      return doc.clauses.map((c) => {
        const p = R.pairs.find((x) => (which === "a" ? x.a : x.b) === c);
        const f = R.findings.find((x) => x.pair === p);
        const h = c.section !== sec ? `<h3 class="serif">${esc(c.section)}. ${esc(c.heading)}</h3>` : "";
        sec = c.section;
        const changed = p && p.kind !== "same";
        return `${h}<div class="full-c${f && f.id === S.c.sel ? " sel" : ""}${changed ? " changed" : ""}" data-pair="${esc((p.a ?? p.b).id)}"${f ? ` data-act="sel" data-id="${f.id}"` : ""}><span class="pg">p. ${c.page}</span>${sideHtml(p, which)}</div>`;
      }).join("");
    };
    body = `<div class="fulldocs"><div class="col scroller" data-scroll="fa">${col(R.A, "a")}</div><div class="col scroller" data-scroll="fb">${col(R.B, "b")}</div></div>`;
  }
  const card = sel ? `<div class="ctx" role="dialog" aria-labelledby="ctx-t">
      <div class="ctx-head"><span class="f-ic">${icon(sel.icon, 22)}</span><h3 id="ctx-t" class="serif">${esc(sel.title)}</h3><span class="sev sev-${sel.severity}">${SEV[sel.severity]} impact</span><button class="icon-btn" data-act="unsel" aria-label="Close">${icon("x", 18)}</button></div>
      <div class="ctx-grid"><div><h4>What changed</h4><p>${esc(sel.what)}</p><p class="refs-line">${esc([sel.refA, sel.refB].filter(Boolean).join(" → "))}</p></div>
      <div><h4>Potential impact <span class="tag">interpretation · rule-based</span></h4><p>${esc(sel.impact)}</p></div></div>
      <details class="ctx-text"><summary>Original and revised text</summary><p><b>Original:</b> ${esc(sel.original ?? "— (not present)")}</p><p><b>Revised:</b> ${esc(sel.revised ?? "— (removed)")}</p></details>
      <div class="ctx-actions"><button data-act="view-docs" data-id="${sel.id}">${icon("file", 18)} View in documents</button><button data-act="mark" data-id="${sel.id}">${icon("check", 18)} ${sel.reviewed ? "Reviewed" : "Mark as reviewed"}</button><button data-act="follow" data-id="${sel.id}">${icon("chat", 18)} Ask a follow-up</button></div></div>` : "";
  return `<section class="canvas" aria-label="Documents">
    <div class="canvas-top"><div class="seg" role="tablist" aria-label="View">${tabs}</div>
      <div class="canvas-tools">${S.c.mode === "full" ? `<button class="icon-btn${S.c.sync ? " on" : ""}" data-act="sync" aria-pressed="${S.c.sync}" title="Synchronized scrolling" aria-label="Synchronized scrolling">${icon("sync", 18)}</button>` : ""}
      <button class="icon-btn" data-act="wide" aria-label="${S.c.wide ? "Show analysis" : "Expand documents"}" title="${S.c.wide ? "Show analysis" : "Expand documents"}">${icon(S.c.wide ? "collapse" : "expand", 18)}</button></div></div>
    <div class="paper"><div class="paper-h">${hd(R.A, S.c.names[0])}${hd(R.B, S.c.names[1])}</div>
      <div class="paper-body" data-scroll="canvas">${body}</div>${card}</div>
  </section>`;
}

// ───────────── Tender Review ─────────────
const ST_CLASS = { Satisfied: "ok", Missing: "bad", "Potential discrepancy": "warn", "Requires verification": "verify", "Not applicable": "na" };
function tenderView() {
  const R = S.t.result;
  const list = S.t.filter === "attention" ? R.attention : S.t.filter === "all" ? R.items : R.items.filter((i) => i.status === S.t.filter);
  const shown = S.t.all ? list : list.slice(0, 5);
  const items = shown.map((r) => `<li><button class="finding req st-${ST_CLASS[r.status]}${S.t.sel === r.id ? " on" : ""}" data-act="selr" data-id="${r.id}" aria-pressed="${S.t.sel === r.id}">
      <span class="f-ic">${icon(r.kind === "document" ? "file" : r.kind === "deadline" ? "calendar" : r.kind === "technical" ? "list" : "obligation", 22)}</span>
      <span class="f-main"><b>${esc(r.title)}${S.t.reviewed.has(r.id) ? ` <span class="rev">${icon("check", 14)} reviewed</span>` : ""}</b><small>${esc(r.doc)} · §${esc(r.num)} · p. ${r.page}</small></span>
      <span class="sev">${esc(r.status)}</span>${icon("chevronRight", 18)}</button></li>`).join("");
  const counts = Object.fromEntries(REQ_STATUS.map((s) => [s, R.items.filter((i) => i.status === s).length]));
  const filt = [["attention", `Needs attention`, R.attention.length], ["all", "All", R.items.length], ...REQ_STATUS.filter((s) => counts[s]).map((s) => [s, s, counts[s]])].map(([id, l, n]) => `<button class="fchip${S.t.filter === id ? " on" : ""}" data-act="tfilter" data-f="${esc(id)}" aria-pressed="${S.t.filter === id}">${esc(l)} <span>${n}</span></button>`).join("");
  const sugg = ["What documents are missing?", "What changed in the amendment?", "Could anything disqualify my proposal?", "Show the technical requirements."];
  return topbar(S.t.tender.title.split(" — ")[0]) + `<div class="work" style="--left:${S.c.left}%">
    <section class="analysis" aria-label="Analysis"><div class="analysis-scroll" data-scroll="left">
      <p class="eyebrow">Tender review</p>
      <h1 class="serif">I found ${R.attention.length} requirement${R.attention.length === 1 ? "" : "s"} that need${R.attention.length === 1 ? "s" : ""} your attention before submission.</h1>
      <p class="lede">What do I need to submit, and what could disqualify my proposal? ${R.items.length} requirements extracted from ${S.t.tender.docs.length - 1} tender documents.</p>
      <div class="fchips" role="group" aria-label="Filter requirements">${filt}</div>
      <ul class="findings">${items || '<li class="muted">Nothing in this view.</li>'}</ul>
      ${list.length > 5 ? `<button class="view-all" data-act="tall" aria-expanded="${S.t.all}">${S.t.all ? "Show fewer" : `View all ${list.length}`} ${icon("chevron", 16)}</button>` : ""}
      <p class="fine">${icon("info", 15)} Requirements and statuses come from deterministic rules over the documents. They are not a legal opinion and do not guarantee eligibility; a person confirms each item.</p>
      ${S.t.thread.length ? `<div class="thread" aria-live="polite">${S.t.thread.map(msgHtml).join("")}</div>` : ""}
    </div>${composer("Ask about the tender…", S.t.thread.length ? [] : sugg, S.t.draft)}</section>
    <div class="resizer" data-act="resize" role="separator" aria-orientation="vertical" aria-label="Resize panels" tabindex="0">${icon("handle", 16)}</div>
    ${canvasTender()}</div>`;
}

function canvasTender() {
  const R = S.t.result;
  const sel = R.items.find((i) => i.id === S.t.sel);
  const tabs = [...S.t.tender.docs.map((d) => [d.id, d.name]), ["folder", "Submission folder"]].map(([id, l]) => `<button role="tab" class="${S.t.tab === id ? "on" : ""}" aria-selected="${S.t.tab === id}" data-act="ttab" data-t="${id}">${esc(l)}</button>`).join("");
  let body;
  if (S.t.tab === "folder") {
    body = `<ul class="folder">${S.t.tender.attachments.map((a) => { const used = R.items.filter((i) => (i.evidence ?? "").includes(a)); return `<li>${icon("file", 20)}<span><b>${esc(a)}</b><small>${used.length ? used.map((u) => `§${u.num} ${u.status.toLowerCase()}`).join(" · ") : "Not linked to a requirement"}</small></span></li>`; }).join("")}
      ${R.items.filter((i) => i.kind === "document" && i.status === "Missing").map((i) => `<li class="missing">${icon("plusCircle", 20)}<span><b>Missing: ${esc(i.title)}</b><small>Required by ${esc(i.doc)} §${esc(i.num)}</small></span></li>`).join("")}</ul>`;
  } else {
    const doc = S.t.tender.docs.find((d) => d.id === S.t.tab);
    let sec = "";
    const lines = doc.text.split("\n").filter((l) => l.trim() && !/^#/.test(l));
    body = `<div class="tdoc">${lines.map((l) => {
      const pm = /^\[page (\d+)\]$/i.exec(l.trim()); if (pm) return `<div class="pg-break">Page ${pm[1]}</div>`;
      const sm = /^(\d{1,2})\.\s+([A-Z].+)$/.exec(l.trim()); if (sm && !/^\d+\.\d+/.test(l.trim())) { sec = sm[1]; return `<h3 class="serif">${esc(l.trim())}</h3>`; }
      const cm = /^(\d{1,2}\.\d{1,2})\.?\s+(.+)$/.exec(l.trim());
      if (!cm) return `<p>${esc(l)}</p>`;
      const req = doc.id !== "proposal" ? R.items.find((i) => i.num === cm[1] && i.docId === doc.id) : R.items.find((i) => (i.proposalRef ?? "").includes(`§${cm[1]} `));
      const superseded = doc.id === "notice" && R.items.find((i) => i.num === cm[1] && i.docId !== "notice");
      const cls = req ? ` req st-${ST_CLASS[req.status]}${req.id === S.t.sel ? " sel" : ""}` : superseded ? " superseded" : "";
      return `<p class="clause${cls}" data-num="${cm[1]}"${req ? ` data-act="selr" data-id="${req.id}"` : ""}><span class="num">${cm[1]}.</span> ${esc(cm[2])}${superseded ? ` <span class="badge">Superseded by ${esc(superseded.doc)}</span>` : ""}${req && doc.id !== "proposal" ? ` <span class="badge st">${esc(req.status)}</span>` : ""}</p>`;
    }).join("")}</div>`;
  }
  const opts = REQ_STATUS.map((s) => `<option${sel && sel.status === s ? " selected" : ""}>${s}</option>`).join("");
  const card = sel ? `<div class="ctx" role="dialog" aria-labelledby="ctx-t">
      <div class="ctx-head"><span class="f-ic">${icon("obligation", 22)}</span><h3 id="ctx-t" class="serif">${esc(sel.title)}</h3><button class="icon-btn" data-act="unselr" aria-label="Close">${icon("x", 18)}</button></div>
      <div class="ctx-grid"><div><h4>Source text</h4><p>“${esc(sel.text)}”</p><p class="refs-line">${esc(sel.doc)} · §${esc(sel.num)} ${esc(sel.heading)} · p. ${sel.page}${sel.history.length ? ` · supersedes ${esc(sel.history[0].doc.name)}` : ""}</p></div>
      <div><h4>Required action</h4><p>${esc(sel.action)}</p>${sel.evidence ? `<h4>Supporting evidence</h4><p class="ev">${esc(sel.evidence)}</p>` : ""}</div></div>
      <div class="ctx-actions"><label class="status-sel">Review status <select data-act="rstatus" data-id="${sel.id}">${opts}</select></label><button data-act="rmark" data-id="${sel.id}">${icon("check", 18)} ${S.t.reviewed.has(sel.id) ? "Reviewed" : "Mark as reviewed"}</button></div></div>` : "";
  return `<section class="canvas" aria-label="Tender documents"><div class="canvas-top"><div class="seg scroll" role="tablist" aria-label="Documents">${tabs}</div></div>
    <div class="paper"><div class="paper-body" data-scroll="canvas">${body}</div>${card}</div></section>`;
}

// ───────────── new comparison / upload ─────────────
const STAGES = ["Reading documents", "Extracting text and structure", "Aligning clauses", "Identifying changes", "Preparing analysis"];
function uploadView() {
  const u = S.up;
  const slot = (k, label) => {
    const f = u[k];
    return `<label class="slot${f ? " has" : ""}" data-drop="${k}">${icon(f ? "checkCircle" : "upload", 26)}<b>${f ? esc(f.name) : label}</b><span>${f ? `${f.text.split(/\s+/).length.toLocaleString("en")} words · ${esc(f.method)}` : "DOCX or TXT · drag and drop"}</span><input type="file" accept=".docx,.txt,.md,.pdf" data-act="upfile" data-k="${k}" hidden></label>`;
  };
  const stages = u.stage >= 0 ? `<ol class="stages">${STAGES.map((s, i) => `<li class="${i < u.stage ? "done" : i === u.stage ? "now" : ""}">${i < u.stage ? icon("check", 16) : `<i></i>`}<span>${s}</span>${u.detail?.[i] ? `<small>${esc(u.detail[i])}</small>` : ""}</li>`).join("")}</ol>` : "";
  return `<div class="hello">${wave({ n: 22, w: 600, h: 200, cls: "hello-wave" })}
    <p class="eyebrow">Contract review</p><h1 class="serif">Let's review your documents.</h1>
    <p class="lede">Add the original and the revised contract. Forma aligns the clauses, finds every textual difference with a deterministic comparison, then explains what matters.</p>
    <div class="slots">${slot("a", "Original contract")}${slot("b", "Revised contract")}</div>
    ${u.error ? `<p class="warn">${icon("alert", 15)} ${esc(u.error)}</p>` : ""}
    <div class="hello-actions"><button class="btn-dark" data-act="compare"${u.a && u.b && u.stage < 0 ? "" : " disabled"}>Compare documents ${icon("arrow", 18)}</button><button class="btn-line" data-act="sample">Use the sample contracts</button></div>
    ${stages}
    <p class="fine">In this demo, DOCX and TXT files are read in your browser and never uploaded. PDF and scanned documents (OCR) need the processing service planned for Phase 2. Tables, headers and footers are not extracted from DOCX here.</p></div>`;
}

async function runUpload(sample = false) {
  const u = S.up;
  if (sample) { u.a = { name: "Contract v1.0", text: CONTRACT_V1, method: "Sample text" }; u.b = { name: "Contract v2.0 (Revised)", text: CONTRACT_V2, method: "Sample text" }; }
  u.detail = [];
  const step = async (i, fn) => { u.stage = i; render(); const d = await fn(); u.detail[i] = d; await new Promise((r) => setTimeout(r, reduce ? 0 : 420)); };
  let res;
  await step(0, () => `${u.a.name} · ${u.b.name}`);
  await step(1, () => { res = compareDocs(u.a.text, u.b.text, { side: S.c.side, nameA: "Original", nameB: "Revised" }); return `${res.A.clauses.length} + ${res.B.clauses.length} numbered clauses`; });
  await step(2, () => `${res.pairs.filter((p) => p.a && p.b).length} aligned${res.stats.moved ? `, ${res.stats.moved} renumbered` : ""}${res.stats.uncertain ? `, ${res.stats.uncertain} uncertain` : ""}`);
  await step(3, () => `${res.stats.modified} modified · ${res.stats.added} added · ${res.stats.removed} removed`);
  await step(4, () => `${res.findings.length} relevant changes`);
  S.c.names = [u.a.name.replace(/\.(docx|txt|md)$/i, ""), u.b.name.replace(/\.(docx|txt|md)$/i, "")];
  S.c.texts = [u.a.text, u.b.text]; S.c.method = u.a.method; S.c.sel = null; S.c.thread = []; S.c.reviewed = new Set();
  runContract();
  if (!sample) for (const [k, f] of [["a", u.a], ["b", u.b]]) S.docs.unshift({ id: "up-" + k + Date.now(), name: f.name, kind: "Contract", file: f.name, pages: res[k === "a" ? "A" : "B"].pages, added: "Today", sample: false });
  log(`Compared ${S.c.names[0]} with ${S.c.names[1]}`);
  S.up = { a: null, b: null, stage: -1, error: "" };
  location.hash = "#/contract";
}

// ───────────── documents / cases / templates ─────────────
function documentsView() {
  return `<div class="page"><p class="eyebrow">Documents</p><h1 class="serif">Your documents.</h1><p class="lede">Everything you've compared or reviewed in this workspace.</p>
    <ul class="doc-grid">${S.docs.map((d) => `<li class="doc-card"><span class="doc-ic">${icon("file", 22)}</span><b>${esc(d.name)}</b><small>${esc(d.kind)} · ${d.pages ? `${d.pages} pages` : "pages n/a"} · added ${esc(d.added)}${d.sample ? " · fictional sample" : ""}</small></li>`).join("")}</ul></div>`;
}
function casesView() {
  const c = S.c.result, t = S.t.result;
  return `<div class="page"><p class="eyebrow">Cases</p><h1 class="serif">Your reviews.</h1><p class="lede">Each case keeps its findings, review status and history.</p>
    <ul class="case-cards">
      <li><a href="#/contract" class="case-card">${icon("scale", 24)}<span><b>${esc(S.c.names[0])} → ${esc(S.c.names[1])}</b><small>Contract review · ${c.findings.length} relevant changes · ${c.findings.filter((f) => f.reviewed).length} reviewed</small></span>${icon("chevronRight", 18)}</a></li>
      <li><a href="#/tender" class="case-card">${icon("obligation", 24)}<span><b>${esc(S.t.tender.title.split(" — ")[0])}</b><small>Tender review · ${t.attention.length} need attention · ${S.t.reviewed.size} reviewed</small></span>${icon("chevronRight", 18)}</a></li>
    </ul>
    <h2 class="h2">Review history</h2><ol class="history">${S.history.map((h) => `<li><span>${esc(h.at)}</span>${esc(h.action)}</li>`).join("") || '<li class="muted">No actions yet in this session.</li>'}</ol></div>`;
}
function templatesView() {
  const rules = [["scale", "Payment terms", "Days to pay; flags changes of 30+ days as high impact"], ["shield", "Warranties and guarantees", "Any removed warranty clause"], ["shieldOff", "Liability cap", "Changes to monetary caps"], ["percent", "Penalties and interest", "Rate changes, doubled rates"], ["calendar", "Termination", "Notice periods"], ["obligation", "New obligations", "Added clauses with shall / must"], ["globe", "Governing law", "Jurisdiction and venue"]];
  return `<div class="page"><p class="eyebrow">Templates</p><h1 class="serif">Review playbooks.</h1><p class="lede">The rules behind each finding. Production playbooks are configured per company.</p>
    <div class="tpl"><div class="tpl-h"><b>Supplier services agreement</b><span class="tag">active in this demo</span></div><ul>${rules.map(([ic, t, d]) => `<li>${icon(ic, 20)}<span><b>${t}</b><small>${d}</small></span></li>`).join("")}</ul></div>
    <div class="tpl muted-tpl"><div class="tpl-h"><b>Public tender checklist</b><span class="tag">active in Tender Review</span></div><ul><li>${icon("file", 20)}<span><b>Qualification documents</b><small>Matched against the submission folder</small></span></li><li>${icon("list", 20)}<span><b>Technical specifications</b><small>Compared with the proposal, numbers included</small></span></li><li>${icon("calendar", 20)}<span><b>Amendments</b><small>Superseded clauses and changed deadlines</small></span></li></ul></div></div>`;
}

// ───────────── exports ─────────────
function exportIt(x) {
  if (x === "history") return download("review-history.csv", "time,action\n" + S.history.map((h) => `"${h.at}","${h.action.replace(/"/g, '""')}"`).join("\n"), "text/csv");
  if (isTender()) {
    const R = S.t.result;
    if (x === "checklist") return download("tender-compliance-checklist.csv", "requirement,document,section,page,status,required action,evidence,reviewed\n" + R.items.map((i) => [i.title, i.doc, i.num, i.page, i.status, i.action, i.evidence ?? "", S.t.reviewed.has(i.id) ? "yes" : "no"].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n"), "text/csv");
    if (x === "missing") return download("missing-documents.txt", `Missing documents — ${S.t.tender.title}\n(demo · fictional tender)\n\n` + R.items.filter((i) => i.status === "Missing").map((i) => `• ${i.title} — ${i.doc} §${i.num}, p. ${i.page}`).join("\n"));
  }
  const R = S.c.result;
  if (x === "register") return download("change-register.csv", "clause original,clause revised,type,similarity,uncertain,original text,revised text\n" + R.pairs.filter((p) => p.kind !== "same").map((p) => [p.a?.num ?? "", p.b?.num ?? "", p.kind, p.sim.toFixed(2), p.uncertain ? "yes" : "no", p.a?.text ?? "", p.b?.text ?? ""].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n"), "text/csv");
  if (x === "summary") return download("executive-summary.txt", `Executive summary — ${S.c.names[0]} vs ${S.c.names[1]}\nReviewing as: ${S.c.side}\n(demo · fictional documents · impact texts are rule-based)\n\n` + R.findings.map((f) => `• [${SEV[f.severity]}] ${f.title}: ${f.what}\n  Impact: ${f.impact}\n  Ref: ${[f.refA, f.refB].filter(Boolean).join(" → ")}`).join("\n\n"));
  if (x === "report") {
    const rows = R.findings.map((f) => `<tr><td>${SEV[f.severity]}</td><td><b>${esc(f.title)}</b><br>${esc(f.what)}</td><td>${esc(f.impact)}</td><td>${esc([f.refA, f.refB].filter(Boolean).join(" → "))}</td></tr>`).join("");
    const all = R.pairs.filter((p) => p.kind !== "same").map((p) => `<tr><td>${esc(p.a?.num ?? "—")} → ${esc(p.b?.num ?? "—")}</td><td>${esc(p.kind)}</td><td>${p.ops ? p.ops.map((o) => (o.t === "eq" ? esc(o.s) : o.t === "del" ? `<del>${esc(o.s)}</del>` : `<ins>${esc(o.s)}</ins>`)).join("") : esc((p.a ?? p.b).text)}</td></tr>`).join("");
    return download("contract-comparison-report.html", `<!doctype html><meta charset="utf-8"><title>Contract comparison report</title><style>body{font:14px/1.5 Georgia,serif;margin:40px;color:#22241f;max-width:1000px}td,th{border-bottom:1px solid #e6e3da;padding:8px;vertical-align:top;text-align:left}del{background:#f6dad3}ins{background:#e0eacd;text-decoration:none}.n{color:#a33}</style>
<h1>Contract comparison report</h1><p>${esc(S.c.names[0])} → ${esc(S.c.names[1])} · generated ${now()} · reviewing as ${S.c.side}</p><p class="n">Demo with fictional documents. Differences are computed deterministically; impact texts are rule-based interpretation, not legal advice.</p>
<h2>Relevant changes (${R.findings.length})</h2><table><tr><th>Impact</th><th>Change</th><th>Potential impact</th><th>Reference</th></tr>${rows}</table>
<h2>Every textual difference</h2><table><tr><th>Clause</th><th>Type</th><th>Text</th></tr>${all}</table>`, "text/html");
  }
}

// ───────────── answers ─────────────
function askContract(q) {
  S.c.thread.push({ role: "user", text: q });
  const a = answerContract(q, S.c.result);
  S.c.thread.push({ role: "agent", ...a, download: /summary|legal team|report/i.test(q) ? "summary" : null });
  log(`Asked: ${q}`);
}
function askTender(q) {
  S.t.thread.push({ role: "user", text: q });
  const R = S.t.result, n = q.toLowerCase();
  let text, items;
  if (/missing|document/.test(n)) { items = R.items.filter((i) => i.status === "Missing" && i.kind === "document"); text = items.length ? "These required documents are not in the submission folder:" : "No required documents are missing from the folder."; }
  else if (/amend|changed|change/.test(n)) { items = R.items.filter((i) => i.docId !== "notice"); text = "Amendment 1 changes or adds these requirements:"; }
  else if (/disqualif|risk|attention/.test(n)) { items = R.items.filter((i) => ["Missing", "Potential discrepancy"].includes(i.status)); text = "These items could lead to disqualification if not fixed (a person must confirm):"; }
  else if (/technical|spec/.test(n)) { items = R.items.filter((i) => i.kind === "technical"); text = "Technical requirements and how the proposal answers them:"; }
  else { const t = n.match(/[a-z0-9]{4,}/g) ?? []; items = R.items.filter((i) => t.some((w) => `${i.title} ${i.text}`.toLowerCase().includes(w))); text = items.length ? "Requirements that mention what you asked about:" : "I couldn't find that in the tender documents."; }
  S.t.thread.push({ role: "agent", kind: "tender", text, items });
  log(`Asked: ${q}`);
}

// ───────────── render ─────────────
function render() {
  const keep = {};
  for (const el of $$("[data-scroll]")) keep[el.dataset.scroll] = el.scrollTop;
  const r = route();
  if (["contract", "tender"].includes(r)) S.lastModule = r;
  const view = r === "tender" ? tenderView() : r === "new" ? uploadView() : r === "documents" ? documentsView() : r === "cases" ? casesView() : r === "templates" ? templatesView() : contractView();
  app.innerHTML = shell(view);
  for (const el of $$("[data-scroll]")) if (keep[el.dataset.scroll] != null) el.scrollTop = keep[el.dataset.scroll];
  bindAfter();
  document.title = `Forma Contract Intelligence — ${{ tender: "Tender Review", new: "New comparison", documents: "Documents", cases: "Cases", templates: "Templates" }[r] ?? "Contract Review"} (demo)`;
}

function scrollToSel(selector) {
  const el = $(selector); const box = $('[data-scroll="canvas"]');
  if (!el) return;
  if (box && box.contains(el) && getComputedStyle(box).overflowY !== "visible") box.scrollTo({ top: el.offsetTop - 16, behavior: reduce ? "auto" : "smooth" });
  else el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
}

function bindAfter() {
  // drag and drop on upload slots
  for (const d of $$("[data-drop]")) {
    d.addEventListener("dragover", (e) => { e.preventDefault(); d.classList.add("over"); });
    d.addEventListener("dragleave", () => d.classList.remove("over"));
    d.addEventListener("drop", (e) => { e.preventDefault(); d.classList.remove("over"); if (e.dataTransfer.files[0]) takeFile(d.dataset.drop, e.dataTransfer.files[0]); });
  }
  // synchronized scrolling of full documents, by clause anchor
  const fa = $('[data-scroll="fa"]'), fb = $('[data-scroll="fb"]');
  if (fa && fb) {
    let lock = false;
    const sync = (from, to) => from.addEventListener("scroll", () => {
      if (!S.c.sync || lock) return;
      const top = from.scrollTop;
      const first = [...from.querySelectorAll("[data-pair]")].find((x) => x.offsetTop + x.offsetHeight > top);
      if (!first) return;
      const twin = to.querySelector(`[data-pair="${CSS.escape(first.dataset.pair)}"]`);
      if (!twin) return;
      lock = true; to.scrollTop = twin.offsetTop - (first.offsetTop - top); requestAnimationFrame(() => (lock = false));
    });
    sync(fa, fb); sync(fb, fa);
  }
  // auto-grow composer
  const q = $("#q"); if (q) { q.style.height = "auto"; q.style.height = Math.min(q.scrollHeight, 140) + "px"; }
}

async function takeFile(k, file) {
  S.up.error = "";
  try { const r = await readDocument(file); S.up[k] = { name: file.name, ...r }; }
  catch (e) { S.up.error = e.message; }
  render();
}

// ───────────── events ─────────────
app.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  const act = el.dataset.act, id = el.dataset.id;
  if (act !== "share" && !el.closest(".share-menu")) S.share = false;
  switch (act) {
    case "menu": S.menu = !S.menu; render(); break;
    case "share": S.share = !S.share; render(); break;
    case "exp": exportIt(el.dataset.x); S.share = false; render(); toast("Downloaded"); break;
    case "new": location.hash = isTender() ? "#/tender" : "#/new"; if (isTender()) toast("New tender uploads arrive in Phase 2 · showing the sample tender"); break;
    case "sel": if (e.target.closest(".ctx")) break; S.c.sel = S.c.sel === id && el.classList.contains("finding") ? null : id; if (S.c.mode === "full" && !el.closest(".paper")) S.c.mode = "key"; render(); scrollToSel(`.pair.sel, .full-c.sel`); break;
    case "unsel": S.c.sel = null; render(); break;
    case "all": S.c.all = !S.c.all; render(); break;
    case "mode": S.c.mode = el.dataset.m; render(); scrollToSel(".pair.sel, .full-c.sel"); break;
    case "wide": S.c.wide = !S.c.wide; render(); break;
    case "sync": S.c.sync = !S.c.sync; render(); break;
    case "view-docs": S.c.mode = "full"; render(); for (const col of ["fa", "fb"]) { const box = $(`[data-scroll="${col}"]`), t = box?.querySelector(".full-c.sel"); if (t) box.scrollTop = t.offsetTop - 40; } break;
    case "mark": { const f = S.c.result.findings.find((x) => x.id === id); f.reviewed = !f.reviewed; f.reviewed ? S.c.reviewed.add(f.title) : S.c.reviewed.delete(f.title); log(`${f.reviewed ? "Marked as reviewed" : "Reopened"}: ${f.title}`); render(); break; }
    case "follow": { const f = S.c.result.findings.find((x) => x.id === id); S.c.thread.push({ role: "user", text: `Tell me more about: ${f.title}` }, { role: "agent", text: `${f.what} ${f.impact} Original: ${f.original ?? "not present"} Revised: ${f.revised ?? "removed"}`, items: [f] }); log(`Follow-up on ${f.title}`); render(); const l = $('[data-scroll="left"]'); if (l) l.scrollTop = l.scrollHeight; break; }
    case "ask": isTender() ? askTender(el.dataset.q) : askContract(el.dataset.q); render(); { const l = $('[data-scroll="left"]'); if (l) l.scrollTop = l.scrollHeight; } break;
    case "selr": S.t.sel = S.t.sel === id && el.classList.contains("finding") ? null : id; if (S.t.sel) { const it = S.t.result.items.find((i) => i.id === id); S.t.tab = el.closest(".paper") ? S.t.tab : it.docId; } render(); scrollToSel(".tdoc .sel"); break;
    case "unselr": S.t.sel = null; render(); break;
    case "tfilter": S.t.filter = el.dataset.f; S.t.all = false; render(); break;
    case "tall": S.t.all = !S.t.all; render(); break;
    case "ttab": S.t.tab = el.dataset.t; render(); break;
    case "rmark": S.t.reviewed.has(id) ? S.t.reviewed.delete(id) : S.t.reviewed.add(id); log(`${S.t.reviewed.has(id) ? "Marked as reviewed" : "Reopened"}: requirement §${S.t.result.items.find((i) => i.id === id).num}`); render(); break;
    case "sample": runUpload(true); break;
    case "compare": runUpload(false); break;
  }
});
app.addEventListener("change", (e) => {
  const el = e.target, act = el.dataset.act;
  if (act === "side") { S.c.side = el.value; const sel = S.c.sel; runContract(); S.c.sel = sel; log(`Perspective: ${el.value}`); render(); }
  if (act === "upfile" && el.files[0]) takeFile(el.dataset.k, el.files[0]);
  if (act === "rstatus") { S.t.overrides[el.dataset.id] = el.value; const sel = S.t.sel; runTender(); S.t.sel = sel; log(`Status of §${S.t.result.items.find((i) => i.id === el.dataset.id).num} set to ${el.value}`); render(); }
});
app.addEventListener("input", (e) => {
  if (e.target.dataset.act === "draft") { (isTender() ? S.t : S.c).draft = e.target.value; e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight, 140) + "px"; }
});
app.addEventListener("keydown", (e) => {
  if (e.target.id === "q" && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.target.form.requestSubmit(); }
  if (e.target.dataset.act === "resize" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { S.c.left = Math.min(65, Math.max(30, S.c.left + (e.key === "ArrowLeft" ? -2 : 2))); $(".work").style.setProperty("--left", S.c.left + "%"); }
});
app.addEventListener("submit", (e) => {
  if (e.target.dataset.act !== "ask-form") return;
  e.preventDefault();
  const q = e.target.q.value.trim(); if (!q) return;
  if (isTender()) { askTender(q); S.t.draft = ""; } else { askContract(q); S.c.draft = ""; }
  render(); const l = $('[data-scroll="left"]'); if (l) l.scrollTop = l.scrollHeight;
});
// resizable split
app.addEventListener("pointerdown", (e) => {
  const h = e.target.closest('[data-act="resize"]'); if (!h) return;
  const work = h.closest(".work"); const box = work.getBoundingClientRect();
  h.setPointerCapture(e.pointerId);
  const move = (ev) => { S.c.left = Math.min(65, Math.max(30, ((ev.clientX - box.left) / box.width) * 100)); work.style.setProperty("--left", S.c.left + "%"); };
  const up = () => { h.removeEventListener("pointermove", move); h.removeEventListener("pointerup", up); };
  h.addEventListener("pointermove", move); h.addEventListener("pointerup", up);
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (S.share) { S.share = false; render(); } else if (S.c.sel || S.t.sel) { S.c.sel = null; S.t.sel = null; render(); } } });

render();
