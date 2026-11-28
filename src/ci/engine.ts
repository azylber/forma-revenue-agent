// @ts-nocheck — ported unchanged from the Phase 1 demo engine (forma-site assets/ci/engine.js); covered by tests/ci_engine.test.ts.
// Forma Contract Intelligence — deterministic comparison engine (no AI, no network).
//
// 1. parseDoc   : text → numbered clauses with section headings and page references.
// 2. align      : pairs clauses across versions by number + text similarity; detects moved/renumbered
//                 clauses and flags uncertain pairs. Nothing is dropped: unmatched clauses become added/removed.
// 3. diffWords  : word-level LCS diff for every aligned pair.
// 4. findings   : rule-based detection of monetary, percentage, duration, date, party and jurisdiction
//                 changes, removed protections and new obligations. Each finding points to exact clauses.
// Explanations attached to findings are deterministic templates (labelled in the UI), kept separate from
// the factual differences. A live AI layer would only rephrase/interpret these structured findings.

const WORD = /(\s+)/;
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const tokens = (s) => norm(s).match(/[a-z0-9%$]+/g) ?? [];

// ───────────── 1. parsing ─────────────
const SECTION = /^(\d{1,2})\.\s+([A-ZÀ-Ú][^.]{1,60})$/; // "4. Payment Terms"
const CLAUSE = /^(\d{1,2}\.\d{1,2})\.?\s+(.+)$/; // "4.1. The Client shall…"
const PAGE = /^\[page (\d+)\]$/i;

export function parseDoc(text, name = "Document") {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim());
  const clauses = [];
  let section = { num: "", title: "" }, page = 1, maxPage = 1, title = "", lastPageMarker = false;
  const warnings = [];
  for (const line of lines) {
    if (!line) continue;
    if (/_{5,}/.test(line)) continue; // signature lines: scans often drop them, so they are not contract text
    let m;
    if ((m = PAGE.exec(line))) { page = +m[1]; maxPage = Math.max(maxPage, page); lastPageMarker = true; continue; }
    if (!title && /^#\s+/.test(line)) { title = line.replace(/^#\s+/, ""); continue; }
    if ((m = SECTION.exec(line))) { section = { num: m[1], title: m[2].trim() }; continue; }
    if ((m = CLAUSE.exec(line))) {
      clauses.push({ id: `${name}#${m[1]}`, num: m[1], section: section.num, heading: section.title, text: m[2].trim(), page });
      continue;
    }
    // Continuation of the previous clause (wrapped paragraph), or unnumbered text.
    if (clauses.length) clauses[clauses.length - 1].text += " " + line;
    else if (!title) title = line;
    else warnings.push(`Unnumbered text was kept as part of the preamble: “${line.slice(0, 60)}…”`);
  }
  if (!clauses.length) warnings.push("No numbered clauses found; the comparison falls back to full text.");
  if (!lastPageMarker) warnings.push("Page numbers are not available for plain text; references use clause numbers.");
  return { name, title: title || name, clauses, pages: lastPageMarker ? maxPage : null, warnings };
}

// ───────────── 2. alignment ─────────────
export function similarity(a, b) {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (!A.size && !B.size) return 1;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

export function align(docA, docB) {
  // Score every candidate pair; same clause number gives a bonus but never beats a much better text match.
  const cands = [];
  for (const a of docA.clauses) for (const b of docB.clauses) {
    const sim = similarity(a.text, b.text), same = a.num === b.num;
    const headingSame = a.heading && norm(a.heading) === norm(b.heading);
    if (sim >= 0.45 || (same && sim >= 0.3)) cands.push({ a, b, sim, score: sim + (same ? 0.15 : 0) + (headingSame ? 0.05 : 0) });
  }
  cands.sort((x, y) => y.score - x.score);
  const usedA = new Set(), usedB = new Set(), pairs = [];
  for (const c of cands) {
    if (usedA.has(c.a.id) || usedB.has(c.b.id)) continue;
    usedA.add(c.a.id); usedB.add(c.b.id);
    pairs.push({ a: c.a, b: c.b, sim: c.sim, how: c.a.num === c.b.num ? "number" : "text", moved: c.a.num !== c.b.num });
  }
  // Nothing is dropped: whatever is left is removed (original only) or added (revised only).
  for (const a of docA.clauses) if (!usedA.has(a.id)) pairs.push({ a, b: null, sim: 0, how: "none" });
  for (const b of docB.clauses) if (!usedB.has(b.id)) pairs.push({ a: null, b, sim: 0, how: "none" });
  for (const p of pairs) {
    p.uncertain = p.a && p.b && p.sim < 0.5;
    p.ops = p.a && p.b ? diffWords(p.a.text, p.b.text) : null;
    p.kind = !p.a ? "added" : !p.b ? "removed" : p.ops.some((o) => o.t !== "eq") ? (p.moved ? "moved-modified" : "modified") : p.moved ? "moved" : "same";
  }
  // order by position in the revised document, removed clauses next to their original neighbour
  const posB = (p) => (p.b ? docB.clauses.indexOf(p.b) : null);
  const posA = (p) => (p.a ? docA.clauses.indexOf(p.a) : null);
  return pairs.sort((x, y) => {
    const kx = posB(x) ?? posBnear(x), ky = posB(y) ?? posBnear(y);
    return kx - ky || (posA(x) ?? 0) - (posA(y) ?? 0);
  });
  function posBnear(p) {
    const i = posA(p);
    for (let k = i - 1; k >= 0; k--) { const q = pairs.find((x) => x.a === docA.clauses[k] && x.b); if (q) return docB.clauses.indexOf(q.b) + 0.5; }
    return -0.5;
  }
}

// ───────────── 3. word diff (LCS over word tokens, whitespace preserved) ─────────────
export function diffWords(a, b) {
  const A = a.split(WORD).filter(Boolean), B = b.split(WORD).filter(Boolean);
  const n = A.length, m = B.length;
  const key = (s) => (/^\s+$/.test(s) ? " " : s);
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = key(A[i]) === key(B[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops = [];
  const push = (t, s) => { const last = ops[ops.length - 1]; if (last && last.t === t) last.s += s; else ops.push({ t, s }); };
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (key(A[i]) === key(B[j])) { push("eq", B[j]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) push("del", A[i++]);
    else push("ins", B[j++]);
  }
  while (i < n) push("del", A[i++]);
  while (j < m) push("ins", B[j++]);
  // whitespace-only edits between changes are noise: fold them into the surrounding change
  return ops.filter((o) => !(o.t !== "eq" && !o.s.trim()));
}

// ───────────── 4. facts + findings ─────────────
const NUMWORDS = "(?:\\s*\\([a-z\\- ]+\\))?";
const DURATION = new RegExp(`(\\d+)${NUMWORDS}\\s*(business days|calendar days|days|months|years|dias úteis|dias corridos|dias|meses|anos)`, "gi");
const PERCENT = /(\d+(?:[.,]\d+)?)\s*%/g;
const MONEY = /(R\$|US\$|BRL|USD|\$)\s?(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?)/g;
const DATE = /\b(\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4}|\d{2}\/\d{2}\/\d{4})\b/g;

export function facts(text) {
  const all = (re, f) => [...text.matchAll(re)].map(f);
  return {
    durations: all(DURATION, (m) => ({ n: +m[1], unit: m[2].toLowerCase(), raw: m[0] })),
    percents: all(PERCENT, (m) => ({ n: +m[1].replace(",", "."), raw: m[0] })),
    money: all(MONEY, (m) => ({ cur: m[1], n: +m[2].replace(/[.,](\d{3})/g, "$1").replace(",", "."), raw: m[0] })),
    dates: all(DATE, (m) => ({ raw: m[0] })),
  };
}

const TOPIC = [
  ["penalty", /penalt|late payment|interest|multa|liquidated/i],
  ["payment", /payment|invoice|pay\b|fees|pagamento/i],
  ["warranty", /warrant|guarantee|garantia/i],
  ["liability", /liabilit|indemn|responsabilidade/i],
  ["termination", /terminat|notice|rescis/i],
  ["confidentiality", /confidential|data|security|privacy|personal/i],
  ["law", /governing law|jurisdiction|courts|foro|venue/i],
  ["scope", /scope|services|deliverable|service level|response/i],
];
const topicOf = (c) => (TOPIC.find(([, re]) => re.test(`${c.heading} ${c.text}`)) ?? ["general"])[0];
const ICON = { payment: "scale", warranty: "shield", penalty: "percent", liability: "shieldOff", termination: "calendar", confidentiality: "obligation", law: "globe", scope: "list", general: "file" };
const ref = (c, doc) => `${doc} §${c.num}${c.page ? ` · p. ${c.page}` : ""}`;

/** Impact texts depend on which side you are on. */
const IMPACT = {
  en: {
    "payment-longer": (S, d) => S ? `You receive payment ${d} days later, which may increase working capital requirements.` : `You pay ${d} days later, which improves your cash flow.`,
    "payment-shorter": (S, d) => S ? `You receive payment ${d} days sooner.` : `You must pay ${d} days sooner, which may pressure your cash flow.`,
    "warranty-removed": (S) => S ? "Your obligation to fix defects after delivery disappears; confirm the client accepted this." : "Defects found after delivery are no longer covered by a contractual warranty.",
    "penalty-up": (S) => S ? "Late payments by the client cost them more; review whether penalties also apply to you." : "Late payments become more expensive for you.",
    "penalty-down": () => "Late-payment exposure decreases.",
    "liability-down": (S) => S ? "Your maximum liability decreases." : "Your ability to recover losses from the supplier is reduced.",
    "liability-up": (S) => S ? "Your maximum liability increases." : "You can recover more in case of losses.",
    "notice-shorter": () => "Either party can exit the contract faster; plan for a shorter transition.",
    "notice-longer": () => "Exiting the contract takes longer.",
    "new-obligation": (S) => S ? "A new duty applies to you; check cost and feasibility before accepting." : "A new duty is imposed on the supplier; confirm it is enforceable and measurable.",
    law: () => "Disputes would be heard in a different place, which can change cost and strategy.",
    removed: () => "Text that existed in the original is gone; confirm the removal was agreed.",
    other: () => "Wording changed; confirm the meaning is unchanged.",
  },
  pt: {
    "payment-longer": (S, d) => S ? `Você recebe ${d} dias mais tarde, o que pode aumentar a necessidade de capital de giro.` : `Você paga ${d} dias mais tarde, o que melhora seu fluxo de caixa.`,
    "payment-shorter": (S, d) => S ? `Você recebe ${d} dias mais cedo.` : `Você precisa pagar ${d} dias mais cedo, o que pode apertar seu caixa.`,
    "warranty-removed": (S) => S ? "Sua obrigação de corrigir defeitos após a entrega deixa de existir; confirme que o contratante aceitou isso." : "Defeitos encontrados após a entrega deixam de ter garantia contratual.",
    "penalty-up": (S) => S ? "Atrasos de pagamento do contratante ficam mais caros para ele; verifique se as multas também valem para você." : "Atrasar pagamentos fica mais caro para você.",
    "penalty-down": () => "A exposição a multas por atraso diminui.",
    "liability-down": (S) => S ? "Sua responsabilidade máxima diminui." : "Sua capacidade de recuperar prejuízos junto ao fornecedor diminui.",
    "liability-up": (S) => S ? "Sua responsabilidade máxima aumenta." : "Você pode recuperar mais em caso de prejuízo.",
    "notice-shorter": () => "As partes podem sair do contrato mais rápido; planeje uma transição mais curta.",
    "notice-longer": () => "Sair do contrato passa a levar mais tempo.",
    "new-obligation": (S) => S ? "Uma nova obrigação passa a valer para você; avalie custo e viabilidade antes de aceitar." : "Uma nova obrigação é imposta ao fornecedor; confirme que ela é exigível e mensurável.",
    law: () => "Disputas passam a ser julgadas em outro lugar, o que pode mudar custo e estratégia.",
    removed: () => "Um texto que existia no original sumiu; confirme que a remoção foi combinada.",
    other: () => "A redação mudou; confirme que o sentido continua o mesmo.",
  },
};
function impactFor(kind, side, d, lang = "en") {
  const t = IMPACT[lang === "pt" ? "pt" : "en"];
  return (t[kind] ?? t.other)(side === "supplier", d);
}

const W = {
  en: {
    orig: "Original", rev: "Revised", clause: (n) => `clause ${n}`,
    warrantyRemoved: "Warranty removed", clauseRemoved: (n) => `Clause ${n} removed`,
    warrantyWhat: (h, n) => `The ${h} clause (§${n}) was excluded in the revised version.`, removedWhat: (n, h) => `§${n} (${h}) has no counterpart in the revised version.`,
    newObligation: "New obligation added", newClause: (n) => `New clause ${n}`,
    addedWhat: (ob, n, h, t) => `${ob ? "A new obligation" : "New text"} was introduced in §${n} (${h}): “${t}”`,
    moved: (a, b) => ` (renumbered from §${a} to §${b})`,
    payLonger: "Payment term extended", payShorter: "Payment term shortened",
    payWhat: (f, t, u, d) => `Payment deadline from ${f} to ${t} ${u} (${d > 0 ? "+" : ""}${d} ${u})`,
    penUp: "Penalty increased", penDown: "Penalty reduced", penWhat: (f, t, m) => `The rate was changed from ${f} to ${t}${m ? " per month" : ""}`,
    capDown: "Liability cap reduced", capUp: "Liability cap increased", capWhat: (f, t) => `The cap moved from ${f} to ${t}`,
    noticeShort: "Termination notice shortened", noticeLong: "Termination notice extended", noticeWhat: (f, t, u) => `Notice period from ${f} to ${t} ${u}`,
    law: "Jurisdiction changed", lawWhat: (a, b) => `Changed “${a}” to “${b}”`,
    valueChanged: (h) => `${h}: value changed`, reworded: (h) => `${h} reworded`,
    valueWhat: (f, t, n) => `${f} → ${t} in §${n}`, rewordWhat: (n, m, a, b) => `Wording changed in §${n}${m}: “${a}” → “${b}”.`,
  },
  pt: {
    orig: "Original", rev: "Revisada", clause: (n) => `cláusula ${n}`,
    warrantyRemoved: "Garantia removida", clauseRemoved: (n) => `Cláusula ${n} removida`,
    warrantyWhat: (h, n) => `A cláusula de ${h} (§${n}) foi excluída na versão revisada.`, removedWhat: (n, h) => `O §${n} (${h}) não existe mais na versão revisada.`,
    newObligation: "Nova obrigação incluída", newClause: (n) => `Nova cláusula ${n}`,
    addedWhat: (ob, n, h, t) => `${ob ? "Uma nova obrigação" : "Um novo texto"} foi incluído no §${n} (${h}): “${t}”`,
    moved: (a, b) => ` (renumerada de §${a} para §${b})`,
    payLonger: "Prazo de pagamento maior", payShorter: "Prazo de pagamento menor",
    payWhat: (f, t, u, d) => `Prazo de pagamento passou de ${f} para ${t} ${u} (${d > 0 ? "+" : ""}${d} ${u})`,
    penUp: "Multa aumentada", penDown: "Multa reduzida", penWhat: (f, t, m) => `A taxa mudou de ${f} para ${t}${m ? " ao mês" : ""}`,
    capDown: "Limite de responsabilidade reduzido", capUp: "Limite de responsabilidade aumentado", capWhat: (f, t) => `O limite passou de ${f} para ${t}`,
    noticeShort: "Aviso prévio de rescisão menor", noticeLong: "Aviso prévio de rescisão maior", noticeWhat: (f, t, u) => `Aviso prévio passou de ${f} para ${t} ${u}`,
    law: "Foro alterado", lawWhat: (a, b) => `Mudou de “${a}” para “${b}”`,
    valueChanged: (h) => `${h}: valor alterado`, reworded: (h) => `${h}: redação alterada`,
    valueWhat: (f, t, n) => `${f} → ${t} no §${n}`, rewordWhat: (n, m, a, b) => `A redação mudou no §${n}${m}: “${a}” → “${b}”.`,
  },
};

export function findings(pairs, { side = "supplier", lang = "en" } = {}) {
  const L = lang === "pt" ? "pt" : "en", w = W[L];
  const imp = (k, d) => impactFor(k, side, d, L);
  const hd = (c) => (c.heading ? c.heading.toLowerCase() : w.clause(c.num));
  const out = [];
  const add = (f) => out.push({ id: `f${out.length + 1}`, reviewed: false, ...f });
  for (const p of pairs) {
    if (p.kind === "same" || p.kind === "moved") continue;
    const c = p.b ?? p.a, topic = topicOf(c);
    const base = { pair: p, topic, icon: ICON[topic], refA: p.a ? ref(p.a, w.orig) : null, refB: p.b ? ref(p.b, w.rev) : null, original: p.a?.text ?? null, revised: p.b?.text ?? null };
    if (p.kind === "removed") {
      const prot = topic === "warranty";
      add({ ...base, kind: "removed", severity: prot ? "high" : "medium", title: prot ? w.warrantyRemoved : w.clauseRemoved(p.a.num),
        what: prot ? w.warrantyWhat(hd(p.a), p.a.num) : w.removedWhat(p.a.num, hd(p.a)),
        impact: imp(prot ? "warranty-removed" : "removed"), cost: prot && side === "client" });
      continue;
    }
    if (p.kind === "added") {
      const obligation = /\bshall\b|\bmust\b|\bdever(?:á|ão)(?=\s|$)|\bobriga-se\b|\bobrigam-se\b/i.test(p.b.text);
      add({ ...base, kind: "added", severity: obligation ? "medium" : "low", title: obligation ? w.newObligation : w.newClause(p.b.num),
        what: w.addedWhat(obligation, p.b.num, hd(p.b), clip(p.b.text, 90)),
        impact: imp(obligation ? "new-obligation" : "other"), cost: obligation && side === "supplier" });
      continue;
    }
    // modified (possibly renumbered)
    const del = p.ops.filter((o) => o.t === "del").map((o) => o.s).join(" "), ins = p.ops.filter((o) => o.t === "ins").map((o) => o.s).join(" ");
    const fa = facts(p.a.text), fb = facts(p.b.text);
    const moved = p.moved ? w.moved(p.a.num, p.b.num) : "";
    const dur = changed(fa.durations, fb.durations, (x) => x.unit);
    const pct = changed(fa.percents, fb.percents);
    const money = changed(fa.money, fb.money, (x) => x.cur);
    if (topic === "payment" && dur) {
      const d = dur.to.n - dur.from.n;
      add({ ...base, kind: "modified", severity: Math.abs(d) >= 30 ? "high" : "medium", title: d > 0 ? w.payLonger : w.payShorter,
        what: `${w.payWhat(dur.from.n, dur.to.n, dur.to.unit, d)}${moved}.`, impact: imp(d > 0 ? "payment-longer" : "payment-shorter", Math.abs(d)), cost: side === "supplier" ? d > 0 : d < 0 });
    } else if (topic === "penalty" && pct) {
      const up = pct.to.n > pct.from.n;
      add({ ...base, kind: "modified", severity: pct.to.n >= pct.from.n * 2 ? "medium" : "low", title: up ? w.penUp : w.penDown,
        what: `${w.penWhat(pct.from.raw, pct.to.raw, /month|m[eê]s/i.test(p.b.text))}${moved}.`, impact: imp(up ? "penalty-up" : "penalty-down"), cost: up && side === "client" });
    } else if (topic === "liability" && (money || dur)) {
      const from = money?.from ?? dur.from, to = money?.to ?? dur.to, down = to.n < from.n;
      add({ ...base, kind: "modified", severity: "high", title: down ? w.capDown : w.capUp,
        what: `${w.capWhat(from.raw, to.raw)}${moved}.`, impact: imp(down ? "liability-down" : "liability-up"), cost: side === "client" ? down : !down });
    } else if (topic === "termination" && dur) {
      const shorter = dur.to.n < dur.from.n;
      add({ ...base, kind: "modified", severity: "medium", title: shorter ? w.noticeShort : w.noticeLong,
        what: `${w.noticeWhat(dur.from.n, dur.to.n, dur.to.unit)}${moved}.`, impact: imp(shorter ? "notice-shorter" : "notice-longer") });
    } else if (topic === "law") {
      add({ ...base, kind: "modified", severity: "low", title: w.law, what: `${w.lawWhat(clip(del, 60), clip(ins, 60))}${moved}.`, impact: imp("law") });
    } else {
      const numbers = dur || pct || money;
      add({ ...base, kind: "modified", severity: numbers ? "medium" : "low", title: numbers ? w.valueChanged(cap(hd(p.b))) : w.reworded(cap(hd(p.b))),
        what: numbers ? `${w.valueWhat(numbers.from.raw, numbers.to.raw, p.b.num)}${moved}.` : w.rewordWhat(p.b.num, moved, clip(del, 50), clip(ins, 50)), impact: imp("other") });
    }
  }
  const order = { high: 0, medium: 1, low: 2 };
  return out.sort((x, y) => order[x.severity] - order[y.severity]).map((f, i) => ({ ...f, id: `f${i + 1}` }));
}

function changed(a, b, groupKey = () => "") {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (groupKey(a[i]) === groupKey(b[i]) && a[i].n !== b[i].n) return { from: a[i], to: b[i] };
  }
  return null;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const clip = (s, n) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };

/** Counts for the summary: every textual difference, not only the "relevant" ones. */
export function stats(pairs) {
  const c = { added: 0, removed: 0, modified: 0, moved: 0, same: 0, uncertain: 0 };
  for (const p of pairs) {
    if (p.kind === "added") c.added++;
    else if (p.kind === "removed") c.removed++;
    else if (p.kind === "modified" || p.kind === "moved-modified") c.modified++;
    else if (p.kind === "same") c.same++;
    if (p.kind === "moved" || p.kind === "moved-modified") c.moved++;
    if (p.uncertain) c.uncertain++;
  }
  return c;
}

/** Full pipeline. */
export function compareDocs(textA, textB, opts = {}) {
  const A = parseDoc(textA, opts.nameA ?? "Original"), B = parseDoc(textB, opts.nameB ?? "Revised");
  const pairs = align(A, B);
  return { A, B, pairs, findings: findings(pairs, opts), stats: stats(pairs) };
}

// ───────────── questions (deterministic retrieval over findings and clauses) ─────────────
export function answer(question, result) {
  const q = norm(question);
  const F = result.findings;
  const pick = (pred) => F.filter(pred);
  let intro, list;
  if (/important|main|biggest|priorit/.test(q)) { intro = "These are the changes ranked as high impact by the rules:"; list = pick((f) => f.severity === "high"); if (!list.length) list = F.slice(0, 3); }
  else if (/cost|expens|cash|money|pay more/.test(q)) { intro = "Changes that could increase your costs or cash needs:"; list = pick((f) => f.cost); }
  else if (/guarantee|warrant|protection|remov/.test(q)) { intro = "Protections or text removed in the revised version:"; list = pick((f) => f.kind === "removed" || f.topic === "warranty"); }
  else if (/payment|pay|invoice/.test(q)) { intro = "What changed in the payment terms:"; list = pick((f) => f.topic === "payment" || f.topic === "penalty"); }
  else if (/obligation|duty|duties|new/.test(q)) { intro = "New obligations introduced in the revised version:"; list = pick((f) => f.kind === "added"); }
  else if (/summary|legal team|report|memo/.test(q)) { intro = "Summary for your legal team (every item links to its clause):"; list = F; }
  else {
    const qt = tokens(question).filter((t) => t.length > 3);
    list = pick((f) => qt.some((t) => norm(`${f.title} ${f.what} ${f.original ?? ""} ${f.revised ?? ""}`).includes(t)));
    intro = list.length ? "Changed clauses that mention what you asked about:" : null;
    if (!list.length && qt.length) {
      const same = result.pairs.filter((p) => p.kind === "same" && qt.some((t) => norm(`${p.b.heading} ${p.b.text}`).includes(t)));
      if (same.length) return { text: `No changes there. ${same.map((p) => `§${p.b.num} (${p.b.heading}) is identical in both versions`).join("; ")}.`, items: [], refs: same.map((p) => p.b) };
    }
  }
  if (!list.length) return { text: intro ? `${intro} none found.` : "I couldn't find that in either document. Try asking about payment, warranty, penalties, obligations or liability.", items: [] };
  return { text: intro, items: list };
}
