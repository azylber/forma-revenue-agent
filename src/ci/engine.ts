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
  const m = /\b(?:a|o|as|os|the)?\s*(contratad[ao]|fornecedor[a]?|prestador[a]?|locador[a]?|vendedor[a]?|contratante|cliente|tomador[a]?|locat[aá]ri[oa]|comprador[a]?|supplier|provider|client|customer|lessor|lessee|seller|buyer|(?:ambas as |qualquer das )?partes|(?:both |either )?part(?:y|ies))\b[^.;]{0,40}?\b(dever[áa]o?|obriga-se|obrigam-se|compromete-se|pagar[áa]|manter[áa]|garante|prestar[áa]|atender[áa]|shall|must|will pay|agrees to)(?![\wÀ-ú])/i.exec(t);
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

/** Edits that only touch punctuation, spacing or letter case. */
export function formatOnly(p) {
  if (!p.a || !p.b) return false;
  const k = (t) => norm(t).replace(/[^a-z0-9%$]+/g, "");
  return p.a.text !== p.b.text && k(p.a.text) === k(p.b.text);
}

export function findings(pairs, { side = "supplier", lang = "en" } = {}) {
  const L = lang === "pt" ? "pt" : "en", w = W[L];
  const imp = (k, d) => impactFor(k, side, d, L);
  const extra = (k, holder = null) => { const effect = effectFor(k, side, holder); return { rule: k, holder, effect, negotiate: effect === "favorable" ? null : NEGOTIATE[L][k] ?? NEGOTIATE[L].other }; };
  const hd = (c) => (c.heading ? c.heading.toLowerCase() : w.clause(c.num));
  const out = [];
  const add = (f) => out.push({ id: `f${out.length + 1}`, reviewed: false, ...f });
  for (const p of pairs) {
    if (p.kind === "same" || p.kind === "moved") continue;
    const c = p.b ?? p.a, topic = topicOf(c);
    const base = { pair: p, topic, category: CATEGORY[L][topic] ?? CATEGORY[L].general, icon: ICON[topic], pageA: p.a?.page ?? null, pageB: p.b?.page ?? null, numA: p.a?.num ?? null, numB: p.b?.num ?? null, heading: c.heading || null, refA: p.a ? ref(p.a, w.orig) : null, refB: p.b ? ref(p.b, w.rev) : null, original: p.a?.text ?? null, revised: p.b?.text ?? null };
    if (p.kind === "removed") {
      const prot = topic === "warranty";
      add({ ...base, kind: "removed", severity: prot ? "high" : "medium", title: prot ? w.warrantyRemoved : w.clauseRemoved(p.a.num),
        what: prot ? w.warrantyWhat(hd(p.a), p.a.num) : w.removedWhat(p.a.num, hd(p.a)),
        impact: imp(prot ? "warranty-removed" : "removed"), cost: prot && side === "client", ...extra(prot ? "warranty-removed" : "removed") });
      continue;
    }
    if (p.kind === "added") {
      const obligation = /\bshall\b|\bmust\b|\bdever(?:á|ão)(?=\s|$)|\bobriga-se\b|\bobrigam-se\b/i.test(p.b.text);
      add({ ...base, kind: "added", severity: obligation ? "medium" : "low", title: obligation ? w.newObligation : w.newClause(p.b.num),
        what: w.addedWhat(obligation, p.b.num, hd(p.b), clip(p.b.text, 90)),
        impact: imp(obligation ? "new-obligation" : "other"), cost: obligation && side === "supplier", ...extra(obligation ? "new-obligation" : "other", obligation ? dutyHolder(p.b.text) : null) });
      continue;
    }
    // modified (possibly renumbered); punctuation/spacing/case-only edits are formatting, not findings
    if (formatOnly(p)) continue;
    const del = p.ops.filter((o) => o.t === "del").map((o) => o.s).join(" "), ins = p.ops.filter((o) => o.t === "ins").map((o) => o.s).join(" ");
    const fa = facts(p.a.text), fb = facts(p.b.text);
    const moved = p.moved ? w.moved(p.a.num, p.b.num) : "";
    const dur = changed(fa.durations, fb.durations, (x) => x.unit);
    const pct = changed(fa.percents, fb.percents);
    const money = changed(fa.money, fb.money, (x) => x.cur);
    if (topic === "payment" && dur) {
      const d = dur.to.n - dur.from.n;
      add({ ...base, kind: "modified", severity: Math.abs(d) >= 30 ? "high" : "medium", title: d > 0 ? w.payLonger : w.payShorter,
        what: `${w.payWhat(dur.from.n, dur.to.n, dur.to.unit, d)}${moved}.`, impact: imp(d > 0 ? "payment-longer" : "payment-shorter", Math.abs(d)), cost: side === "supplier" ? d > 0 : d < 0, ...extra(d > 0 ? "payment-longer" : "payment-shorter") });
    } else if (topic === "penalty" && pct) {
      const up = pct.to.n > pct.from.n, payer = penaltyPayer(`${p.b.heading} ${p.b.text}`);
      add({ ...base, kind: "modified", severity: pct.to.n >= pct.from.n * 2 ? "medium" : "low", title: up ? w.penUp : w.penDown,
        what: `${w.penWhat(pct.from.raw, pct.to.raw, /month|m[eê]s/i.test(p.b.text))}${moved}.`, impact: penaltyText(L, up, payer, side) ?? imp(up ? "penalty-up" : "penalty-down"), cost: payer ? payer === side && up : up && side === "client", ...extra(up ? "penalty-up" : "penalty-down", payer) });
    } else if (topic === "liability" && (money || dur)) {
      const from = money?.from ?? dur.from, to = money?.to ?? dur.to, down = to.n < from.n;
      add({ ...base, kind: "modified", severity: "high", title: down ? w.capDown : w.capUp,
        what: `${w.capWhat(from.raw, to.raw)}${moved}.`, impact: imp(down ? "liability-down" : "liability-up"), cost: side === "client" ? down : !down, ...extra(down ? "liability-down" : "liability-up") });
    } else if (topic === "termination" && dur) {
      const shorter = dur.to.n < dur.from.n;
      add({ ...base, kind: "modified", severity: "medium", title: shorter ? w.noticeShort : w.noticeLong,
        what: `${w.noticeWhat(dur.from.n, dur.to.n, dur.to.unit)}${moved}.`, impact: imp(shorter ? "notice-shorter" : "notice-longer"), ...extra(shorter ? "notice-shorter" : "notice-longer") });
    } else if (topic === "law") {
      add({ ...base, kind: "modified", severity: "low", title: w.law, what: `${w.lawWhat(clip(del, 60), clip(ins, 60))}${moved}.`, impact: imp("law"), ...extra("law") });
    } else {
      const numbers = dur || pct || money;
      add({ ...base, kind: "modified", severity: numbers ? "medium" : "low", title: numbers ? w.valueChanged(cap(hd(p.b))) : w.reworded(cap(hd(p.b))),
        what: numbers ? `${w.valueWhat(numbers.from.raw, numbers.to.raw, p.b.num)}${moved}.` : w.rewordWhat(p.b.num, moved, clip(del, 50), clip(ins, 50)), impact: imp("other"), ...extra("other") });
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
