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

import { factChanges, meaningShift, spellingOnly } from "./context";

const WORD = /(\s+)/;
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const tokens = (s) => norm(s).match(/[a-z0-9%$]+/g) ?? [];

// ───────────── 1. parsing ─────────────
const SECTION = /^(\d{1,2})\.\s+([A-ZÀ-Ú][^.]{1,90})$/; // "4. Payment Terms"
const CLAUSE = /^(\d{1,2}(?:\.\d{1,2}){1,3})\.?\s+(.+)$/; // "4.1. The Client shall…", "6.2.1. Rescindido o contrato…"
const PAGE = /^\[page (\d+)\]$/i;
// Reviewer notes from the margin of a Word/PDF file ("Comentado [MZ16]: …"). They are not contract text.
const COMMENT = /\b(?:Comentado|Coment[áa]rio|Commented|Comment)\s*\[[^\]]{1,14}\]\s*:/i;
// A clause slot with no real content yet.
const PLACEHOLDER = /^(?:nova cl[áa]usula sugerida|cl[áa]usula (?:suprimida|exclu[íi]da|reservada|revogada)|\[?\s*(?:a definir|tbd|to be defined|reservad[oa]|intencionalmente em branco|intentionally (?:left )?blank|omitted)\s*\]?|[x_.…\-\s]{3,})\.?$/i;
const edgeKey = (l) => norm(l).replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
const PAGE_NO = /^(?:p[áa]g(?:ina)?\.?\s*)?\d{1,3}(?:\s*(?:\/|de|of)\s*\d{1,3})?$/i;

/** Lines that repeat at the top or bottom of the pages (running titles, page numbers): they are layout, not contract text. */
function runningLines(lines) {
  const pages = []; let cur = [];
  for (const l of lines) { if (PAGE.test(l)) { pages.push(cur); cur = []; } else if (l) cur.push(l); }
  pages.push(cur);
  const real = pages.filter((p) => p.length);
  if (real.length < 3) return new Set();
  const seen = new Map();
  for (const p of real) {
    const edge = new Set([...p.slice(0, 2), ...p.slice(-2)].map(edgeKey).filter((k) => k.replace(/[^a-z]/g, "").length >= 8));
    for (const k of edge) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const need = Math.max(3, Math.ceil(real.length * 0.4));
  return new Set([...seen].filter(([, n]) => n >= need).map(([k]) => k));
}

export function parseDoc(text, name = "Document") {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim());
  const running = runningLines(lines);
  const clauses = [], comments = [];
  let section = { num: "", title: "" }, page = 1, maxPage = 1, title = "", lastPageMarker = false, inComment = false, stripped = 0;
  const warnings = [];
  const pageEdge = (i) => { // first/last two text lines of a page
    let before = 0, after = 0;
    for (let k = i - 1; k >= 0 && !PAGE.test(lines[k]); k--) if (lines[k]) before++;
    for (let k = i + 1; k < lines.length && !PAGE.test(lines[k]); k++) if (lines[k]) after++;
    return before < 2 || after < 2;
  };
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (!line) { inComment = false; continue; }
    if (/_{5,}/.test(line)) continue; // signature lines: scans often drop them, so they are not contract text
    let m;
    if ((m = PAGE.exec(line))) { page = +m[1]; maxPage = Math.max(maxPage, page); lastPageMarker = true; inComment = false; continue; }
    if (pageEdge(i) && (PAGE_NO.test(line) || running.has(edgeKey(line)))) { stripped++; continue; }
    // Reviewer comments: everything from the marker to the end of that paragraph is kept apart.
    const cm = COMMENT.exec(line);
    if (cm) {
      const head = line.slice(0, cm.index).trim();
      comments.push({ page, near: clauses.length ? clauses[clauses.length - 1].num : null, text: line.slice(cm.index).trim() });
      inComment = true;
      if (!head) continue;
      line = head;
    } else if (inComment && !SECTION.test(line) && !CLAUSE.test(line)) { comments[comments.length - 1].text += " " + line; continue; }
    else inComment = false;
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
  // The same clause number twice in one document: keep both, but make the ids unique so nothing is overwritten.
  const count = new Map();
  for (const c of clauses) { const n = (count.get(c.num) ?? 0) + 1; count.set(c.num, n); if (n > 1) c.id = `${c.id}~${n}`; c.placeholder = PLACEHOLDER.test(c.text.trim()); }
  if (!clauses.length) warnings.push("No numbered clauses found; the comparison falls back to full text.");
  if (!lastPageMarker) warnings.push("Page numbers are not available for plain text; references use clause numbers.");
  if (comments.length) warnings.push(`Reviewer comments were found (${comments.length}) and kept apart from the contract text.`);
  return { name, title: title || name, clauses, comments, stripped, pages: lastPageMarker ? maxPage : null, warnings };
}

// ───────────── 2. alignment ─────────────
export function similarity(a, b) {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (!A.size && !B.size) return 1;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

/** How much of the shorter text is inside the longer one. Catches a clause that picked up stray text (a footer,
 *  a note) on one side, which plain similarity would treat as a different clause. */
export function containment(a, b) {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  const small = A.size <= B.size ? A : B, big = small === A ? B : A;
  if (small.size < 8) return 0;
  let inter = 0;
  for (const t of small) if (big.has(t)) inter++;
  return inter / small.size;
}
const textSim = (a, b) => { const j = similarity(a, b); return containment(a, b) >= 0.92 ? Math.max(j, 0.8) : j; };

export function align(docA, docB) {
  // Score every candidate pair; same clause number gives a bonus but never beats a much better text match.
  const cands = [];
  for (const a of docA.clauses) for (const b of docB.clauses) {
    if (a.placeholder !== b.placeholder && a.num !== b.num) continue; // an empty slot only pairs with its own number
    const sim = a.placeholder && b.placeholder ? (a.num === b.num ? 1 : 0) : textSim(a.text, b.text), same = a.num === b.num;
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
  // Same clause number left over on both sides: it is one clause that was rewritten, not a removal plus an
  // addition. Paired as "replaced" and flagged when the texts have little in common.
  for (const a of docA.clauses) {
    if (usedA.has(a.id)) continue;
    const b = docB.clauses.find((x) => !usedB.has(x.id) && x.num === a.num && norm(x.heading ?? "") === norm(a.heading ?? ""));
    if (!b) continue;
    usedA.add(a.id); usedB.add(b.id);
    pairs.push({ a, b, sim: textSim(a.text, b.text), how: "number", moved: false, replaced: true });
  }
  // Nothing is dropped: whatever is left is removed (original only) or added (revised only).
  for (const a of docA.clauses) if (!usedA.has(a.id)) pairs.push({ a, b: null, sim: 0, how: "none" });
  for (const b of docB.clauses) if (!usedB.has(b.id)) pairs.push({ a: null, b, sim: 0, how: "none" });
  for (const p of pairs) {
    p.uncertain = Boolean(p.a && p.b && p.sim < 0.5 && !(p.a.placeholder || p.b.placeholder));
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
const DURATION = new RegExp(`(\\d+)${NUMWORDS}\\s*(business days|calendar days|days|months|years|hours|dias úteis|dias corridos|dias|meses|anos|horas)`, "gi");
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
  ["readjust", /reajust|ipca|igp-?m|inpc|adjust(?:ed|ment)|indexa/i],
  ["payment", /payment|invoice|pay\b|fees|pagamento|pagar|nota fiscal|notas fiscais/i],
  ["warranty", /warrant|guarantee|garantia/i],
  ["liability", /liabilit|indemn|responsabilidade/i],
  ["termination", /terminat|notice|rescis/i],
  ["confidentiality", /confidential|confidencial|sigilo|data|security|privacy|personal|dados pessoais/i],
  ["law", /governing law|jurisdiction|courts|foro|venue/i],
  ["scope", /scope|services|deliverable|service level|response|serviços|chamados|plantão|atendimento/i],
  ["deadline", /prazo|vig[eê]ncia|renova|term\b|duration/i],
];
const topicOf = (c) => (TOPIC.find(([, re]) => re.test(`${c.heading} ${c.text}`)) ?? ["general"])[0];
const ICON = { payment: "scale", warranty: "shield", penalty: "percent", liability: "shieldOff", termination: "calendar", confidentiality: "obligation", law: "globe", scope: "list", readjust: "percent", deadline: "calendar", general: "file" };
export const CATEGORY = {
  pt: { payment: "Financeiro", penalty: "Multas", readjust: "Reajustes", warranty: "Garantias", liability: "Responsabilidade", termination: "Rescisão", confidentiality: "Confidencialidade", law: "Foro", scope: "Escopo", deadline: "Prazos", general: "Geral" },
  en: { payment: "Financial", penalty: "Penalties", readjust: "Adjustments", warranty: "Warranties", liability: "Liability", termination: "Termination", confidentiality: "Confidentiality", law: "Jurisdiction", scope: "Scope", deadline: "Deadlines", general: "General" },
};

// Who carries a duty in a sentence ("A Contratada deverá…"): supplier-like or client-like roles.
const SUPPLIER_ROLE = /\b(contratad[ao]|fornecedor[a]?|prestador[a]?|locador[a]?|vendedor[a]?|supplier|provider|lessor|seller)\b/i;
const CLIENT_ROLE = /\b(contratante|cliente|tomador[a]?|locat[aá]ri[oa]|comprador[a]?|client|customer|lessee|buyer)\b/i;
export function dutyHolder(text) {
  const t = text.replace(/\s+/g, " ");
  const m = /\b(?:a|o|as|os|the)?\s*(contratad[ao]|fornecedor[a]?|prestador[a]?|locador[a]?|vendedor[a]?|contratante|cliente|tomador[a]?|locat[aá]ri[oa]|comprador[a]?|supplier|provider|client|customer|lessor|lessee|seller|buyer|(?:ambas as |qualquer das )?partes|(?:both |either )?part(?:y|ies))\b[^.;]{0,40}?\b(dever[áa]o?|dever[ãa]o|obriga-se|obrigam-se|se obrigam?|compromete-se|se comprometem?|pagar[áa]|manter[áa]|garante|prestar[áa]|atender[áa]|ser[áa] respons[áa]vel|shall|must|will pay|agrees to|is responsible)(?![\wÀ-ú])/i.exec(t);
  if (!m) return null;
  const who = m[1];
  if (/part/i.test(who)) return "both";
  return SUPPLIER_ROLE.test(who) ? "supplier" : CLIENT_ROLE.test(who) ? "client" : null;
}
/** Who pays a late-payment / late-delivery penalty, when the clause says so. */
function penaltyPayer(text) {
  if (/atraso (?:no|de) pagamento|pagamentos? em atraso|valores (?:não pagos|em atraso)|late payment|overdue (?:amounts|invoices)/i.test(text)) return "client";
  if (/atraso na (?:entrega|execução|prestação)|descumprimento d[oa]s? (?:prazo|nível|sla)|late delivery|service level/i.test(text)) return "supplier";
  const d = dutyHolder(text); return d === "supplier" || d === "client" ? d : null;
}
const ref = (c, doc) => `${doc} §${c.num}${c.page ? ` · p. ${c.page}` : ""}`;

/** Impact texts depend on which side you are on. */
const IMPACT = {
  en: {
    "payment-longer": (S, d) => S ? `You receive payment ${d} days later, which may increase working capital requirements.` : `You pay ${d} days later, which improves your cash flow.`,
    "payment-shorter": (S, d) => S ? `You receive payment ${d} days sooner.` : `You must pay ${d} days sooner, which may pressure your cash flow.`,
    "warranty-removed": (S) => S ? "Your obligation to fix defects after delivery disappears; confirm the client accepted this." : "Defects found after delivery are no longer covered by a contractual warranty.",
    "penalty-up": (S) => S ? "The penalty rate increased; check which party it applies to." : "The penalty rate increased; check which party it applies to.",
    "penalty-down": () => "The penalty rate decreased; check which party it applies to.",
    "liability-down": (S) => S ? "Your maximum liability decreases." : "Your ability to recover losses from the supplier is reduced.",
    "liability-up": (S) => S ? "Your maximum liability increases." : "You can recover more in case of losses.",
    "notice-shorter": () => "Either party can exit the contract faster; plan for a shorter transition.",
    "notice-longer": () => "Exiting the contract takes longer.",
    "new-obligation": (S) => S ? "A new duty applies to you; check cost and feasibility before accepting." : "A new duty is imposed on the supplier; confirm it is enforceable and measurable.",
    "price-up": (S) => S ? "The amount you receive under the contract increases." : "The amount you pay under the contract increases.",
    "price-down": (S) => S ? "The amount you receive under the contract decreases." : "The amount you pay under the contract decreases.",
    "term-longer": () => "The contract stays in force for longer; check renewal and exit conditions.",
    "term-shorter": () => "The contract ends sooner; check whether that fits your plans.",
    "warranty-longer": (S) => S ? "You stay responsible for defects for longer." : "Defects are covered for longer.",
    "warranty-shorter": (S) => S ? "You stay responsible for defects for less time." : "Defects are covered for less time.",
    "delivery-longer": () => "There is more time to deliver or respond.",
    "delivery-shorter": () => "There is less time to deliver or respond; check that it is feasible.",
    "delay-longer": () => "A longer delay is tolerated before consequences apply.",
    "delay-shorter": () => "Consequences for delay apply sooner.",
    "cure-longer": () => "There is more time to fix a failure before consequences apply.",
    "cure-shorter": () => "There is less time to fix a failure before consequences apply.",
    "renewal-longer": () => "The renewal period changed; check when you need to act.",
    "renewal-shorter": () => "The renewal period changed; check when you need to act.",
    number: () => "A number in this clause changed; check the effect on what you deliver or receive.",
    date: () => "A date in this clause changed; check your schedule.",
    replaced: () => "The clause was rewritten; read both versions before drawing conclusions.",
    law: () => "Disputes would be heard in a different place, which can change cost and strategy.",
    removed: () => "Text that existed in the original is gone; confirm the removal was agreed.",
    other: () => "Wording changed; confirm the meaning is unchanged.",
  },
  pt: {
    "payment-longer": (S, d) => S ? `Você recebe ${d} dias mais tarde, o que pode aumentar a necessidade de capital de giro.` : `Você paga ${d} dias mais tarde, o que melhora seu fluxo de caixa.`,
    "payment-shorter": (S, d) => S ? `Você recebe ${d} dias mais cedo.` : `Você precisa pagar ${d} dias mais cedo, o que pode apertar seu caixa.`,
    "warranty-removed": (S) => S ? "Sua obrigação de corrigir defeitos após a entrega deixa de existir; confirme que o contratante aceitou isso." : "Defeitos encontrados após a entrega deixam de ter garantia contratual.",
    "penalty-up": (S) => S ? "A taxa da multa aumentou; confira a qual parte ela se aplica." : "A taxa da multa aumentou; confira a qual parte ela se aplica.",
    "penalty-down": () => "A taxa da multa diminuiu; confira a qual parte ela se aplica.",
    "liability-down": (S) => S ? "Sua responsabilidade máxima diminui." : "Sua capacidade de recuperar prejuízos junto ao fornecedor diminui.",
    "liability-up": (S) => S ? "Sua responsabilidade máxima aumenta." : "Você pode recuperar mais em caso de prejuízo.",
    "notice-shorter": () => "As partes podem sair do contrato mais rápido; planeje uma transição mais curta.",
    "notice-longer": () => "Sair do contrato passa a levar mais tempo.",
    "new-obligation": (S) => S ? "Uma nova obrigação passa a valer para você; avalie custo e viabilidade antes de aceitar." : "Uma nova obrigação é imposta ao fornecedor; confirme que ela é exigível e mensurável.",
    "price-up": (S) => S ? "O valor que você recebe pelo contrato aumenta." : "O valor que você paga pelo contrato aumenta.",
    "price-down": (S) => S ? "O valor que você recebe pelo contrato diminui." : "O valor que você paga pelo contrato diminui.",
    "term-longer": () => "O contrato fica em vigor por mais tempo; confira as condições de renovação e de saída.",
    "term-shorter": () => "O contrato termina antes; confira se isso combina com o seu planejamento.",
    "warranty-longer": (S) => S ? "Você responde por defeitos por mais tempo." : "Os defeitos ficam cobertos por mais tempo.",
    "warranty-shorter": (S) => S ? "Você responde por defeitos por menos tempo." : "Os defeitos ficam cobertos por menos tempo.",
    "delivery-longer": () => "Há mais tempo para entregar ou atender.",
    "delivery-shorter": () => "Há menos tempo para entregar ou atender; confira se é viável.",
    "delay-longer": () => "Um atraso maior passa a ser tolerado antes de haver consequência.",
    "delay-shorter": () => "As consequências por atraso passam a valer mais cedo.",
    "cure-longer": () => "Há mais tempo para corrigir uma falha antes de haver consequência.",
    "cure-shorter": () => "Há menos tempo para corrigir uma falha antes de haver consequência.",
    "renewal-longer": () => "O prazo de renovação mudou; confira quando você precisa agir.",
    "renewal-shorter": () => "O prazo de renovação mudou; confira quando você precisa agir.",
    number: () => "Um número desta cláusula mudou; confira o efeito no que você entrega ou recebe.",
    date: () => "Uma data desta cláusula mudou; confira o seu cronograma.",
    replaced: () => "A cláusula foi reescrita; leia as duas versões antes de tirar conclusões.",
    law: () => "Disputas passam a ser julgadas em outro lugar, o que pode mudar custo e estratégia.",
    removed: () => "Um texto que existia no original sumiu; confirme que a remoção foi combinada.",
    other: () => "A redação mudou; confirme que o sentido continua o mesmo.",
  },
};
function impactFor(kind, side, d, lang = "en") {
  const t = IMPACT[lang === "pt" ? "pt" : "en"];
  const f = t[kind] ?? t.other;
  if (side === "neutral") {
    const a = f(true, d), b = f(false, d);
    return a === b ? a : lang === "pt" ? `Para o fornecedor: ${a} Para o cliente: ${b}` : `For the supplier: ${a} For the client: ${b}`;
  }
  return f(side === "supplier", d);
}

/** Favourable / unfavourable / needs review for each party, by rule. null holder = can't tell from the text. */
function effectFor(kind, side, holder) {
  if (side === "neutral") return "review";
  const S = side === "supplier";
  const good = (forSupplier) => (forSupplier === S ? "favorable" : "unfavorable");
  switch (kind) {
    case "payment-longer": return good(false);
    case "payment-shorter": return good(true);
    case "warranty-removed": return good(true);
    case "liability-down": return good(true);
    case "liability-up": return good(false);
    case "penalty-up": return holder ? (holder === side ? "unfavorable" : "favorable") : "review";
    case "penalty-down": return holder ? (holder === side ? "favorable" : "unfavorable") : "review";
    case "new-obligation": return holder === "supplier" || holder === "client" ? (holder === side ? "unfavorable" : "favorable") : "review";
    // The party that must give notice carries the burden of a longer period; the other side gains time.
    case "notice-longer": return holder === "supplier" || holder === "client" ? (holder === side ? "unfavorable" : "favorable") : "review";
    case "notice-shorter": return holder === "supplier" || holder === "client" ? (holder === side ? "favorable" : "unfavorable") : "review";
    case "price-up": return good(true);
    case "price-down": return good(false);
    case "warranty-longer": return good(false);
    case "warranty-shorter": return good(true);
    // More time to deliver or to fix a failure helps whoever carries that duty.
    case "delivery-longer": case "cure-longer": return holder === "supplier" || holder === "client" ? (holder === side ? "favorable" : "unfavorable") : "review";
    case "delivery-shorter": case "cure-shorter": return holder === "supplier" || holder === "client" ? (holder === side ? "unfavorable" : "favorable") : "review";
    default: return "review";
  }
}

const NEGOTIATE = {
  pt: {
    "payment-longer": "Negociar manter o prazo original ou contrapartidas, como desconto por antecipação ou correção dos valores no período.",
    "payment-shorter": "Negociar um prazo compatível com o seu ciclo de aprovação e pagamento.",
    "warranty-removed": "Pedir a volta da garantia ou um período mínimo de cobertura para defeitos.",
    "penalty-up": "Negociar manter a taxa original ou um teto para a multa.",
    "penalty-down": "Confirmar se a multa menor ainda desestimula atrasos da outra parte.",
    "liability-down": "Avaliar se o novo limite cobre os prejuízos possíveis; negociar um valor maior ou exceções.",
    "liability-up": "Negociar um limite proporcional ao valor do contrato.",
    "notice-shorter": "Confirmar se o novo aviso prévio dá tempo para uma transição; negociar o prazo anterior se necessário.",
    "notice-longer": "Confirmar se o prazo maior para sair do contrato é aceitável.",
    "new-obligation": "Confirmar custo, prazo e critério de cumprimento da nova obrigação antes de aceitar.",
    "price-up": "Confirmar o motivo do novo valor e o que ele inclui.",
    "price-down": "Confirmar o motivo do novo valor e se o escopo continua o mesmo.",
    "term-longer": "Confirmar se a vigência maior é aceitável e como sair antes, se preciso.",
    "term-shorter": "Confirmar se a vigência menor atende e como fica a renovação.",
    "warranty-longer": "Avaliar o custo de responder por defeitos por mais tempo.",
    "warranty-shorter": "Avaliar se o prazo menor de garantia é suficiente.",
    "delivery-shorter": "Confirmar se o novo prazo é viável antes de aceitar.",
    "delivery-longer": "Confirmar se o prazo maior atende à operação.",
    "cure-shorter": "Confirmar se o prazo para corrigir falhas é viável.",
    replaced: "Ler as duas versões lado a lado e confirmar o que mudou de fato.",
    number: "Confirmar a que se refere o novo número e se foi combinado.",
    date: "Confirmar a nova data com a outra parte.",
    law: "Avaliar o custo de resolver disputas no novo foro; negociar o foro anterior se for desfavorável.",
    removed: "Confirmar com a outra parte se a remoção foi intencional.",
    other: "Confirmar se a mudança foi combinada e se o sentido continua o mesmo.",
  },
  en: {
    "payment-longer": "Negotiate keeping the original term or compensation, such as an early-payment discount or indexation.",
    "payment-shorter": "Negotiate a term that fits your approval and payment cycle.",
    "warranty-removed": "Ask to restore the warranty or a minimum defect-coverage period.",
    "penalty-up": "Negotiate keeping the original rate or a cap on the penalty.",
    "penalty-down": "Check the lower penalty still discourages late performance by the other party.",
    "liability-down": "Check the new cap covers likely losses; negotiate a higher cap or carve-outs.",
    "liability-up": "Negotiate a cap proportional to the contract value.",
    "notice-shorter": "Check the shorter notice allows a transition; negotiate the previous period if needed.",
    "notice-longer": "Check the longer exit period is acceptable.",
    "new-obligation": "Confirm the cost, deadline and acceptance criteria of the new duty before accepting.",
    "price-up": "Confirm the reason for the new amount and what it covers.",
    "price-down": "Confirm the reason for the new amount and that the scope is unchanged.",
    "term-longer": "Check the longer term is acceptable and how to exit early if needed.",
    "term-shorter": "Check the shorter term works and how renewal is handled.",
    "warranty-longer": "Assess the cost of covering defects for longer.",
    "warranty-shorter": "Check the shorter warranty is enough.",
    "delivery-shorter": "Confirm the new deadline is feasible before accepting.",
    "delivery-longer": "Check the longer deadline works for your operation.",
    "cure-shorter": "Confirm the time to fix failures is feasible.",
    replaced: "Read both versions side by side and confirm what actually changed.",
    number: "Confirm what the new number refers to and that it was agreed.",
    date: "Confirm the new date with the other party.",
    law: "Assess the cost of disputes in the new venue; negotiate the previous one if unfavourable.",
    removed: "Confirm with the other party that the removal was intended.",
    other: "Confirm the change was agreed and the meaning is unchanged.",
  },
};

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
    addedWhat: (ob, n, h, t) => `${ob ? "Uma nova obrigação foi incluída" : "Um novo texto foi incluído"} no §${n} (${h}): “${t}”`,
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

function penaltyText(L, up, payer, side) {
  if (!payer) return null;
  const pt = L === "pt";
  if (side === "neutral") return pt ? `A multa paga pelo ${payer === "client" ? "contratante" : "fornecedor"} em caso de atraso ${up ? "aumentou" : "diminuiu"}.` : `The penalty paid by the ${payer} for delays ${up ? "increased" : "decreased"}.`;
  if (payer === side) return pt ? `A multa que você paga em caso de atraso ficou ${up ? "mais cara" : "mais barata"}.` : `The penalty you pay for delays became ${up ? "more" : "less"} expensive.`;
  return pt ? `A multa que a outra parte paga em caso de atraso ${up ? "aumentou" : "diminuiu"}.` : `The penalty the other party pays for delays ${up ? "increased" : "decreased"}.`;
}

/** Edits that only touch punctuation, spacing, accents or letter case. */
export function formatOnly(p) {
  if (!p.a || !p.b) return false;
  const k = (t) => norm(t).replace(/[^a-z0-9%$]+/g, "");
  return p.a.text !== p.b.text && k(p.a.text) === k(p.b.text);
}

// Texts for the result-oriented headline and for the rules added with number-in-context reading.
const H = {
  pt: {
    dur: { payment: "Prazo de pagamento", notice: "Antecedência para rescisão", term: "Vigência do contrato", renewal: "Prazo de renovação", warranty: "Prazo de garantia", cure: "Prazo para corrigir falhas", delivery: "Prazo de entrega ou atendimento", delay: "Tolerância de atraso", retention: "Prazo de guarda ou sigilo", advance: "Antecedência de aviso", other: "Prazo" },
    pct: { penalty: "Multa ou juros", readjust: "Reajuste", discount: "Desconto", tax: "Retenção ou imposto", cap: "Limite percentual", sla: "Índice de desempenho", fee: "Taxa ou comissão", other: "Percentual" },
    money: { cap: "Limite de responsabilidade", penalty: "Valor da multa", indemnity: "Valor de indenização", insurance: "Valor do seguro", deposit: "Valor da garantia", price: "Valor do contrato", other: "Valor" },
    up: "aumentou", down: "diminuiu", changed: "mudou", fromTo: (f, t) => `de ${f} para ${t}`,
    verify: "Requer verificação", verifyWhat: (label, f, t, n) => `${label} passou de ${f} para ${t} no §${n}, mas o texto não deixa claro a que obrigação esse número se refere.`,
    verifyImpact: "Não foi possível determinar com segurança a que esse número se refere. Nenhuma conclusão sobre impacto foi tirada.",
    verifyAction: "Confira o trecho nas duas versões e confirme a que obrigação o número se refere antes de decidir.",
    numWhat: (label, f, t, n) => `${label}: ${f} → ${t} no §${n}`,
    dateLabel: "Data", dateWhat: (f, t, n) => `A data mudou de ${f} para ${t} no §${n}`,
    added: (h) => `Nova cláusula em ${h}`, addedDuty: (who) => (who ? `Nova obrigação para ${who}` : "Nova obrigação incluída"), removed: (n, h) => `Cláusula ${n} removida${h ? ` (${h})` : ""}`, warranty: "Garantia removida",
    replaced: (n) => `Cláusula ${n} reescrita`, replacedWhat: (n) => `O texto do §${n} foi substituído por outro. As duas versões têm pouco em comum: confira as duas lado a lado.`,
    filled: (n) => `Cláusula ${n} preenchida`, filledWhat: (n, t) => `O §${n} estava reservado e agora tem texto: “${t}”`,
    emptied: (n) => `Cláusula ${n} esvaziada`, emptiedWhat: (n) => `O texto do §${n} foi retirado e a cláusula ficou sem conteúdo.`,
    editorial: (n) => `Ajuste de formatação na cláusula ${n}`, editorialWhat: (n) => `Só pontuação, acentos, espaços ou maiúsculas mudaram no §${n}. O conteúdo é o mesmo.`,
    spelling: (n) => `Diferença de grafia na cláusula ${n}`, spellingWhat: (n, a, b) => `Só a grafia mudou no §${n} (“${a}” → “${b}”). Pode ser erro de leitura do arquivo.`,
    slot: (n) => `Marcador de cláusula ${n} alterado`, slotWhat: (n) => `O §${n} era só um marcador sem conteúdo contratual.`,
    editorialImpact: "Mudança editorial, sem efeito no conteúdo do contrato.",
    reworded: (h) => `Redação alterada em ${h}`, law: "Foro alterado",
    meaning: { "negation-added": "Negação incluída", "negation-removed": "Negação removida", "party-swapped": "Parte responsável alterada", "may-to-must": "Faculdade virou obrigação", "must-to-may": "Obrigação virou faculdade" },
    meaningImpact: { "negation-added": "Uma negação foi incluída: o sentido da cláusula pode ter se invertido.", "negation-removed": "Uma negação foi retirada: o sentido da cláusula pode ter se invertido.", "party-swapped": "A parte citada na cláusula mudou: a responsabilidade pode ter trocado de lado.", "may-to-must": "O que era opcional passou a ser obrigatório.", "must-to-may": "O que era obrigatório passou a ser opcional." },
    meaningAction: "Leia as duas versões com atenção e confirme se a mudança de sentido foi combinada.",
    valueAdded: "Novo número incluído", valueRemoved: "Número retirado", valueAddedWhat: (x, n) => `${x} passou a constar no §${n}.`, valueRemovedWhat: (x, n) => `${x} deixou de constar no §${n}.`,
    who: { supplier: "o fornecedor", client: "o contratante", both: "as duas partes" },
  },
  en: {
    dur: { payment: "Payment term", notice: "Termination notice", term: "Contract term", renewal: "Renewal period", warranty: "Warranty period", cure: "Time to cure a breach", delivery: "Delivery or response time", delay: "Late-payment tolerance", retention: "Retention or confidentiality period", advance: "Advance notice", other: "Period" },
    pct: { penalty: "Penalty or interest", readjust: "Price adjustment", discount: "Discount", tax: "Withholding or tax", cap: "Percentage cap", sla: "Service level", fee: "Fee or commission", other: "Percentage" },
    money: { cap: "Liability cap", penalty: "Penalty amount", indemnity: "Indemnity amount", insurance: "Insurance amount", deposit: "Security amount", price: "Contract value", other: "Amount" },
    up: "increased", down: "decreased", changed: "changed", fromTo: (f, t) => `from ${f} to ${t}`,
    verify: "Needs verification", verifyWhat: (label, f, t, n) => `${label} changed from ${f} to ${t} in §${n}, but the text does not make clear which obligation the number refers to.`,
    verifyImpact: "It was not possible to tell with confidence what this number refers to. No conclusion about impact was drawn.",
    verifyAction: "Check the passage in both versions and confirm which obligation the number refers to before deciding.",
    numWhat: (label, f, t, n) => `${label}: ${f} → ${t} in §${n}`,
    dateLabel: "Date", dateWhat: (f, t, n) => `The date changed from ${f} to ${t} in §${n}`,
    added: (h) => `New clause in ${h}`, addedDuty: (who) => (who ? `New obligation for ${who}` : "New obligation added"), removed: (n, h) => `Clause ${n} removed${h ? ` (${h})` : ""}`, warranty: "Warranty removed",
    replaced: (n) => `Clause ${n} rewritten`, replacedWhat: (n) => `The text of §${n} was replaced. The two versions have little in common: read them side by side.`,
    filled: (n) => `Clause ${n} filled in`, filledWhat: (n, t) => `§${n} was reserved and now has text: “${t}”`,
    emptied: (n) => `Clause ${n} emptied`, emptiedWhat: (n) => `The text of §${n} was taken out and the clause is now empty.`,
    editorial: (n) => `Formatting edit in clause ${n}`, editorialWhat: (n) => `Only punctuation, accents, spacing or capitals changed in §${n}. The content is the same.`,
    spelling: (n) => `Spelling difference in clause ${n}`, spellingWhat: (n, a, b) => `Only the spelling changed in §${n} (“${a}” → “${b}”). It may be a file-reading error.`,
    slot: (n) => `Clause ${n} placeholder changed`, slotWhat: (n) => `§${n} was only a placeholder with no contract content.`,
    editorialImpact: "Editorial change, with no effect on the content of the contract.",
    reworded: (h) => `Wording changed in ${h}`, law: "Jurisdiction changed",
    meaning: { "negation-added": "Negation added", "negation-removed": "Negation removed", "party-swapped": "Responsible party changed", "may-to-must": "Option became an obligation", "must-to-may": "Obligation became an option" },
    meaningImpact: { "negation-added": "A negation was added: the meaning of the clause may be reversed.", "negation-removed": "A negation was removed: the meaning of the clause may be reversed.", "party-swapped": "The party named in the clause changed: the responsibility may have switched sides.", "may-to-must": "What was optional is now mandatory.", "must-to-may": "What was mandatory is now optional." },
    meaningAction: "Read both versions carefully and confirm the change of meaning was agreed.",
    valueAdded: "New number added", valueRemoved: "Number removed", valueAddedWhat: (x, n) => `${x} now appears in §${n}.`, valueRemovedWhat: (x, n) => `${x} no longer appears in §${n}.`,
    who: { supplier: "the supplier", client: "the client", both: "both parties" },
  },
};
// Deadlines whose direction has an obvious meaning for whoever carries the duty or the right.
const DIRECTIONAL = { term: 1, delay: 1, delivery: 1, warranty: 1, cure: 1, renewal: 1 };
const RANK = ["payment", "price", "cap", "penalty", "notice", "term", "warranty", "delivery", "delay", "cure", "readjust", "renewal", "discount", "indemnity", "insurance", "deposit", "tax", "fee", "sla", "retention", "advance", "other"];

/** Who holds the right to end the contract in a sentence ("A CONTRATANTE poderá rescindir…"). */
function terminator(text) {
  const t = text.replace(/\s+/g, " ");
  if (/\b(qualquer das partes|ambas as partes|as partes|either party|both parties|the parties)\b[^.;]{0,80}(rescin|resili|den[úu]nci|encerr|terminat|cancel)/i.test(t)) return "both";
  const m = /\b(contratad[ao]|fornecedor[a]?|prestador[a]?|locador[a]?|vendedor[a]?|contratante|cliente|tomador[a]?|locat[aá]ri[oa]|comprador[a]?|supplier|provider|client|customer|lessor|lessee|seller|buyer)\b[^.;]{0,60}?(poder[áa]o?|pode[m]?|[ée] facultado|may|can|tem o direito|ter[áa] o direito)[^.;]{0,60}?(rescin|resili|den[úu]nci|encerr|terminat|cancel)/i.exec(t);
  if (!m) return null;
  return SUPPLIER_ROLE.test(m[1]) ? "supplier" : CLIENT_ROLE.test(m[1]) ? "client" : null;
}
function noticeImpact(L, longer, holder, side, from, to, unit) {
  const pt = L === "pt";
  if (holder === "supplier" || holder === "client") {
    const who = H[L].who[holder];
    if (side === "neutral") return pt ? `Para rescindir, ${who} passa a ter de avisar com ${to} ${unit} de antecedência (antes eram ${from}).` : `To terminate, ${who} must now give ${to} ${unit} of notice (it was ${from}).`;
    if (holder === side) return pt ? `Para rescindir, você passa a ter de avisar com ${to} ${unit} de antecedência (antes eram ${from}). ${longer ? "Sair do contrato fica mais demorado." : "Sair do contrato fica mais rápido."}` : `To terminate, you must now give ${to} ${unit} of notice (it was ${from}). ${longer ? "Leaving the contract takes longer." : "Leaving the contract is faster."}`;
    return pt ? `Se a outra parte quiser rescindir, ela passa a ter de avisar você com ${to} ${unit} de antecedência (antes eram ${from}). ${longer ? "Você ganha mais tempo para se reorganizar." : "Você tem menos tempo para se reorganizar."}` : `If the other party wants to terminate, it must now give you ${to} ${unit} of notice (it was ${from}). ${longer ? "You get more time to reorganise." : "You get less time to reorganise."}`;
  }
  return null;
}

export function findings(pairs, { side = "supplier", lang = "en" } = {}) {
  const L = lang === "pt" ? "pt" : "en", w = W[L], h = H[L];
  const imp = (k, d) => impactFor(k, side, d, L);
  const extra = (k, holder = null) => { const effect = effectFor(k, side, holder); return { rule: k, holder, effect, negotiate: effect === "favorable" ? null : NEGOTIATE[L][k] ?? NEGOTIATE[L].other }; };
  // "CLÁUSULA SEXTA – PRAZO DE VALIDADE E RESCISÃO" → "prazo de validade e rescisão"
  const hd = (c) => (c.heading ? c.heading.replace(/^(?:cl[áa]usula|clause|se[çc][ãa]o|section|art(?:igo|icle)?\.?)\s+[^–—:-]{1,40}\s*[–—:-]\s*/i, "").toLowerCase() : w.clause(c.num));
  const dutyText = (holder, generic) => {
    if (side === "neutral" || (holder !== "supplier" && holder !== "client")) return generic;
    const mine = holder === side;
    return L === "pt" ? (mine ? "Uma nova obrigação passa a valer para você; avalie custo e viabilidade antes de aceitar." : "Uma nova obrigação passa a valer para a outra parte; confirme que ela é clara e exigível.")
      : (mine ? "A new duty applies to you; check cost and feasibility before accepting." : "A new duty applies to the other party; confirm it is clear and enforceable.");
  };
  const out = [];
  const add = (f) => out.push({ id: `f${out.length + 1}`, reviewed: false, material: true, verify: false, basis: "rules", changes: [], headline: f.title, ...f });
  const editorial = (base, title, what, rule) => add({ ...base, kind: base.kind ?? "modified", severity: "low", material: false, title, headline: title, what, impact: h.editorialImpact, rule, holder: null, effect: "review", negotiate: null });
  for (const p of pairs) {
    if (p.kind === "same" || p.kind === "moved") continue;
    const c = p.b ?? p.a, topic = topicOf(c);
    const base = { pair: p, topic, category: CATEGORY[L][topic] ?? CATEGORY[L].general, icon: ICON[topic], pageA: p.a?.page ?? null, pageB: p.b?.page ?? null, numA: p.a?.num ?? null, numB: p.b?.num ?? null, heading: c.heading || null, refA: p.a ? ref(p.a, w.orig) : null, refB: p.b ? ref(p.b, w.rev) : null, original: p.a?.text ?? null, revised: p.b?.text ?? null };
    const emptyA = !p.a || p.a.placeholder, emptyB = !p.b || p.b.placeholder;
    // Empty slots ("Nova cláusula sugerida", "[reservado]") carry no contract content.
    if (emptyA && emptyB) { editorial({ ...base, kind: p.kind === "added" || p.kind === "removed" ? p.kind : "modified" }, h.slot(c.num), h.slotWhat(c.num), "placeholder"); continue; }
    if (emptyB) {
      const prot = topic === "warranty", gone = !p.b;
      add({ ...base, kind: "removed", severity: prot ? "high" : "medium", title: prot ? w.warrantyRemoved : gone ? w.clauseRemoved(p.a.num) : h.emptied(p.a.num),
        headline: prot ? h.warranty : gone ? h.removed(p.a.num, p.a.heading ? cap(hd(p.a)) : "") : h.emptied(p.a.num),
        what: prot ? w.warrantyWhat(hd(p.a), p.a.num) : gone ? w.removedWhat(p.a.num, hd(p.a)) : h.emptiedWhat(p.a.num),
        impact: imp(prot ? "warranty-removed" : "removed"), cost: prot && side === "client", ...extra(prot ? "warranty-removed" : "removed") });
      continue;
    }
    if (emptyA) {
      const obligation = /\bshall\b|\bmust\b|\bdever(?:á|ão)(?=\s|$)|\bobriga-se\b|\bobrigam-se\b|\bse obriga\b|\bse obrigam\b|\bcompromete-se\b/i.test(p.b.text);
      const holder = obligation ? dutyHolder(p.b.text) : null, filled = Boolean(p.a);
      add({ ...base, kind: "added", severity: obligation ? "medium" : "low", title: obligation ? w.newObligation : filled ? h.filled(p.b.num) : w.newClause(p.b.num),
        headline: obligation ? h.addedDuty(holder ? h.who[holder] : null) : filled ? h.filled(p.b.num) : h.added(cap(hd(p.b))),
        what: filled && !obligation ? h.filledWhat(p.b.num, clip(p.b.text, 90)) : w.addedWhat(obligation, p.b.num, hd(p.b), clip(p.b.text, 90)),
        impact: obligation ? dutyText(holder, imp("new-obligation")) : imp("other"), cost: obligation && (holder ? holder === side : side === "supplier"), ...extra(obligation ? "new-obligation" : "other", holder) });
      continue;
    }
    // modified (possibly renumbered)
    if (formatOnly(p)) { editorial(base, h.editorial(p.b.num), h.editorialWhat(p.b.num), "editorial"); continue; }
    const dels = p.ops.filter((o) => o.t === "del").map((o) => o.s), inss = p.ops.filter((o) => o.t === "ins").map((o) => o.s);
    const del = dels.join(" "), ins = inss.join(" ");
    const moved = p.moved ? w.moved(p.a.num, p.b.num) : "";
    const dw = del.split(/\s+/).filter(Boolean), iw = ins.split(/\s+/).filter(Boolean);
    if (spellingOnly(dw, iw)) { editorial(base, h.spelling(p.b.num), h.spellingWhat(p.b.num, clip(del, 40), clip(ins, 40)), "spelling"); continue; }
    // Same number, but the two texts have little in common: say so instead of interpreting a word-by-word diff.
    if (p.replaced && p.sim < 0.3) {
      add({ ...base, kind: "modified", severity: "medium", verify: true, title: h.replaced(p.b.num), headline: h.replaced(p.b.num), what: h.replacedWhat(p.b.num), impact: imp("other"), ...extra("replaced") });
      continue;
    }
    const all = factChanges(p.a.text, p.b.text, p.a.heading, p.b.heading);
    const changes = all.map((x) => ({ type: x.type, from: x.from?.raw ?? null, to: x.to?.raw ?? null, fromN: x.from?.n ?? null, toN: x.to?.n ?? null, unit: (x.to ?? x.from).unit, cat: x.cat, strength: x.strength }));
    const paired = all.filter((x) => x.from && x.to).sort((x, y) => (RANK.indexOf(x.cat) + (x.strength === "strong" ? 0 : 50)) - (RANK.indexOf(y.cat) + (y.strength === "strong" ? 0 : 50)));
    const ch = paired[0];
    const b2 = { ...base, kind: "modified", changes };
    if (ch) {
      const from = ch.from, to = ch.to, up = to.n > from.n, d = to.n - from.n, strong = ch.strength === "strong";
      const label = ch.type === "date" ? h.dateLabel : (ch.type === "duration" ? h.dur : ch.type === "percent" ? h.pct : h.money)[ch.cat] ?? (ch.type === "duration" ? h.dur.other : ch.type === "percent" ? h.pct.other : h.money.other);
      const bare = (x) => x.raw.replace(/\s*\([^)]*\)/, "");
      const span = ch.type === "duration" && from.unit === to.unit ? h.fromTo(from.n, bare(to)) : h.fromTo(bare(from), bare(to));
      const headline = ch.type === "date" ? `${label} ${h.changed} ${span}` : `${label} ${up ? h.up : h.down} ${span}`;
      const sentence = ch.b?.sentence ?? p.b.text;
      const isCap = ch.type === "money" && (ch.cat === "cap" || (topic === "liability" && ch.cat !== "penalty" && ch.cat !== "price"));
      if (!strong && !isCap) {
        // The number changed, but nothing reliable says what it is for: no directional or financial conclusion.
        add({ ...b2, severity: "medium", verify: true, title: h.verify, headline, what: `${h.verifyWhat(label, from.raw, to.raw, p.b.num)}${moved}`, impact: h.verifyImpact, rule: "verify", holder: null, effect: "review", negotiate: h.verifyAction });
      } else if (ch.type === "duration" && ch.cat === "payment") {
        add({ ...b2, severity: Math.abs(d) >= 30 ? "high" : "medium", title: d > 0 ? w.payLonger : w.payShorter, headline,
          what: `${w.payWhat(from.n, to.n, to.unit, d)}${moved}.`, impact: imp(d > 0 ? "payment-longer" : "payment-shorter", Math.abs(d)), cost: side === "supplier" ? d > 0 : d < 0, ...extra(d > 0 ? "payment-longer" : "payment-shorter") });
      } else if (ch.type === "duration" && ch.cat === "notice") {
        const holder = terminator(sentence), k = up ? "notice-longer" : "notice-shorter";
        add({ ...b2, severity: "medium", title: up ? w.noticeLong : w.noticeShort, headline,
          what: `${w.noticeWhat(from.n, to.n, to.unit)}${moved}.`, impact: noticeImpact(L, up, holder, side, from.n, to.n, to.unit) ?? imp(k), ...extra(k, holder) });
      } else if ((ch.type === "percent" || ch.type === "money") && ch.cat === "penalty") {
        const payer = penaltyPayer(`${p.b.heading} ${sentence}`) ?? penaltyPayer(`${p.b.heading} ${p.b.text}`);
        add({ ...b2, severity: to.n >= from.n * 2 ? "medium" : "low", title: up ? w.penUp : w.penDown, headline,
          what: `${w.penWhat(from.raw, to.raw, ch.type === "percent" && /month|m[eê]s/i.test(p.b.text))}${moved}.`, impact: penaltyText(L, up, payer, side) ?? imp(up ? "penalty-up" : "penalty-down"), cost: payer ? payer === side && up : up && side === "client", ...extra(up ? "penalty-up" : "penalty-down", payer) });
      } else if (isCap) {
        add({ ...b2, severity: "high", title: up ? w.capUp : w.capDown, headline: `${h.money.cap} ${up ? h.up : h.down} ${span}`,
          what: `${w.capWhat(from.raw, to.raw)}${moved}.`, impact: imp(up ? "liability-up" : "liability-down"), cost: side === "client" ? !up : up, ...extra(up ? "liability-up" : "liability-down") });
      } else if (ch.type === "money" && ch.cat === "price") {
        const k = up ? "price-up" : "price-down";
        add({ ...b2, severity: "high", title: headline, headline, what: `${h.numWhat(label, from.raw, to.raw, p.b.num)}${moved}.`, impact: imp(k), cost: side === "client" ? up : !up, ...extra(k) });
      } else {
        const k = DIRECTIONAL[ch.cat] ? `${ch.cat}-${up ? "longer" : "shorter"}` : ch.type === "date" ? "date" : "number";
        const holder = ch.cat === "delivery" || ch.cat === "cure" ? dutyHolder(sentence) : null;
        add({ ...b2, severity: "medium", title: headline, headline, what: ch.type === "date" ? `${h.dateWhat(from.raw, to.raw, p.b.num)}${moved}.` : `${h.numWhat(label, from.raw, to.raw, p.b.num)}${moved}.`, impact: imp(k), ...extra(k, holder) });
      }
      continue;
    }
    const shift = meaningShift(del, ins);
    if (shift) {
      add({ ...b2, severity: "medium", title: h.meaning[shift], headline: `${h.meaning[shift]} · §${p.b.num}`, what: w.rewordWhat(p.b.num, moved, clip(del, 60), clip(ins, 60)), impact: h.meaningImpact[shift], rule: "meaning", holder: null, effect: "review", negotiate: h.meaningAction });
    } else if (topic === "law") {
      add({ ...b2, severity: "low", title: w.law, headline: h.law, what: `${w.lawWhat(clip(del, 60), clip(ins, 60))}${moved}.`, impact: imp("law"), ...extra("law") });
    } else if (all.length) {
      const x = all[0], plus = Boolean(x.to), raw = (x.to ?? x.from).raw;
      add({ ...b2, severity: "medium", title: plus ? h.valueAdded : h.valueRemoved, headline: `${plus ? h.valueAdded : h.valueRemoved}: ${raw}`, what: `${plus ? h.valueAddedWhat(raw, p.b.num) : h.valueRemovedWhat(raw, p.b.num)}${moved}`, impact: imp("other"), ...extra("other") });
    } else {
      add({ ...b2, severity: "low", title: w.reworded(cap(hd(p.b))), headline: h.reworded(cap(hd(p.b))), what: w.rewordWhat(p.b.num, moved, clip(del, 50), clip(ins, 50)), impact: imp("other"), ...extra("other") });
    }
  }
  const order = { high: 0, medium: 1, low: 2 };
  return out.sort((x, y) => Number(y.material) - Number(x.material) || order[x.severity] - order[y.severity]).map((f, i) => ({ ...f, id: `f${i + 1}` }));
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


// ───────────── obligations & deadlines (deterministic; only what the text states) ─────────────
const OBLIG_VERB = /\b(dever[áa]o?|dever[ãa]o|obriga-se|obrigam-se|compromete-se|comprometem-se|pagar[áa]|manter[áa]|manter[ãa]o|prestar[áa]|atender[áa]|garante|ser[áa] (?:realizad[ao]|pag[ao]|emitid[ao]|refeit[ao])s?|ser[ãa]o (?:realizad[ao]|pag[ao]|emitid[ao]|refeit[ao])s|shall|must|agrees? to|will pay)(?![\wÀ-ú])/i;
const CONDITION = /\b(sob pena de|em caso de|caso|se houver|desde que|mediante|salvo|under penalty of|in case of|provided that|unless|subject to)\b\s*[^.;]{3,140}/i;
const DEADLINE_EXTRA = /\b(?:até o (?:\d{1,2}º?|primeiro|último) dia (?:útil )?(?:de cada mês|do mês(?: subsequente| seguinte)?)?|no (?:primeiro|último) dia útil de cada mês|mensalmente|anualmente|trimestralmente|durante toda a vigência|monthly|annually|quarterly|by the \d{1,2}(?:st|nd|rd|th) of each month)\b/i;
const sentences = (t) => t.replace(/\s+/g, " ").split(/(?<=[.;])\s+(?=[A-ZÀ-Ú0-9])/).map((x) => x.trim()).filter(Boolean);

/** Obligations and deadlines stated in a parsed document. Nothing is inferred: a deadline is only listed when written. */
export function obligations(doc, lang = "pt") {
  const L = lang === "pt" ? "pt" : "en";
  const out = [];
  for (const c of doc.clauses) {
    const topic = topicOf(c);
    for (const s of sentences(c.text)) {
      const f = facts(s);
      const durations = f.durations.map((d) => d.raw), dates = f.dates.map((d) => d.raw), extra = DEADLINE_EXTRA.exec(s)?.[0];
      const hasDeadline = durations.length || dates.length || extra;
      const isDuty = OBLIG_VERB.test(s);
      const penalty = /\b(multa|juros|penalidade|penalty|interest|fine)\b/i.test(s);
      const relevant = isDuty || penalty || (hasDeadline && ["payment", "termination", "deadline", "readjust", "penalty", "warranty", "confidentiality", "scope"].includes(topic));
      if (!relevant) continue;
      const holder = dutyHolder(s) ?? (/\b(qualquer das partes|ambas as partes|as partes|either party|both parties|the parties)\b/i.test(s) ? "both" : null);
      const who = /\b(contratad[ao]|fornecedor[a]?|prestador[a]?|locador[a]?|vendedor[a]?|contratante|cliente|locat[aá]ri[oa]|comprador[a]?|supplier|client|customer)\b/i.exec(s.split(OBLIG_VERB)[0] ?? "")?.[1];
      out.push({
        id: `o${out.length + 1}`, text: s.length > 220 ? s.slice(0, 219) + "…" : s, holder,
        party: who ? who.charAt(0).toUpperCase() + who.slice(1).toLowerCase() : holder === "both" ? (L === "pt" ? "Ambas as partes" : "Both parties") : null,
        deadline: [...durations, ...dates, ...(extra ? [extra] : [])].join(" · ") || null, explicitDate: dates.length > 0,
        condition: (CONDITION.exec(s)?.[0] ?? (penalty ? /\b(multa|juros|penalidade|penalty|interest|fine)\b[^.;]{0,120}/i.exec(s)?.[0] : null))?.replace(/[.;]$/, "") ?? null,
        category: CATEGORY[L][topic] ?? CATEGORY[L].general, topic, num: c.num, heading: c.heading || null, page: c.page ?? null,
      });
    }
  }
  return out;
}

// ───────────── parties (only when the contract names them explicitly) ─────────────
const ROLE = "(contratante|contratad[ao]|locador[a]?|locat[aá]ri[oa]|vendedor[a]?|comprador[a]?|fornecedor[a]?|prestador[a]?|cliente)";
export function parties(text) {
  const t = text.replace(/\s+/g, " ");
  const found = new Map();
  const add = (role, name) => {
    const r = role.toLowerCase(), n = name.split(/\b(?:entre|e)\s+(?=[A-ZÀ-Ú])/).pop().replace(/^(?:de um lado|o|a)\s+/i, "").replace(/\s*,$/, "").trim();
    if (n.length < 3 || n.length > 90 || /^(o|a|as|os)$/i.test(n) || found.has(r)) return;
    found.set(r, { role: r.charAt(0).toUpperCase() + r.slice(1), name: n, side: SUPPLIER_ROLE.test(r) ? "supplier" : "client" });
  };
  for (const m of t.matchAll(new RegExp(`([A-ZÀ-Ú][^,()"“”]{2,90}?),[^()]{0,160}?\\((?:doravante |o |a |os |as )?["“”]?${ROLE}["“”]?\\)`, "gi"))) add(m[2], m[1].split(/ e (?=[A-ZÀ-Ú])/).pop());
  for (const m of t.matchAll(new RegExp(`([A-ZÀ-Ú][^,()"“”]{2,90}?),[^.]{0,200}?doravante (?:denominad[ao]|chamad[ao])s? (?:simplesmente )?["“”]?${ROLE}\\b`, "gi"))) add(m[2], m[1].split(/ e (?=[A-ZÀ-Ú])/).pop());
  for (const m of t.matchAll(new RegExp(`\\b${ROLE}\\s*[:–-]\\s*([A-ZÀ-Ú][^,;]{2,80})`, "gi"))) add(m[1], m[2]);
  const list = [...found.values()];
  return list.some((p) => p.side === "supplier") && list.some((p) => p.side === "client") ? list : [];
}
