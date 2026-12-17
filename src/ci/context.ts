// Contract Intelligence — what a changed number refers to.
//
// A number that changes inside a clause (15 → 30 days, 2% → 5%, R$ 10.000 → R$ 8.000) only means something once
// we know which obligation it belongs to. The clause's general subject is not enough: a termination clause can
// mention payment, and a payment clause can mention termination. So each number is read inside its own sentence,
// and the wording closest to it decides. When two readings are equally close, or nothing supports any reading,
// the answer is "ambiguous" and the finding is shown as "needs verification" instead of a confident conclusion.

export type FactType = "duration" | "percent" | "money" | "date";
export interface Fact { type: FactType; n: number; unit: string; raw: string; at: number }
export type Strength = "strong" | "weak" | "ambiguous";
export interface Context { cat: string; strength: Strength; sentence: string; cue: string | null }
export interface FactChange { type: FactType; from: Fact | null; to: Fact | null; a: Context | null; b: Context | null; cat: string; strength: Strength }

const NUMWORDS = "(?:\\s*\\([a-zà-ú\\- ]+\\))?";
const DURATION = new RegExp(`(\\d+)${NUMWORDS}\\s*(business days|calendar days|working days|days|months|years|hours|dias úteis|dias corridos|dias|meses|mês|anos|ano|horas)`, "gi");
const PERCENT = /(\d+(?:[.,]\d+)?)\s*%/g;
const MONEY = /(R\$|US\$|BRL|USD|€|\$)\s?(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?)/g;
const DATE = /\b(\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4}|\d{1,2} de (?:janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro) de \d{4}|\d{2}\/\d{2}\/\d{4})\b/gi;

const UNIT: Record<string, string> = { mês: "meses", ano: "anos", "working days": "business days" };
const unitOf = (u: string) => { const k = u.toLowerCase(); return UNIT[k] ?? k; };

/** Every number with a unit in a text, with its position. */
export function factsIn(text: string): Fact[] {
  const out: Fact[] = [];
  for (const m of text.matchAll(DURATION)) out.push({ type: "duration", n: +m[1], unit: unitOf(m[2]), raw: m[0], at: m.index ?? 0 });
  for (const m of text.matchAll(PERCENT)) out.push({ type: "percent", n: +m[1].replace(",", "."), unit: "%", raw: m[0], at: m.index ?? 0 });
  for (const m of text.matchAll(MONEY)) out.push({ type: "money", n: +m[2].replace(/[.,](\d{3})/g, "$1").replace(",", "."), unit: m[1], raw: m[0], at: m.index ?? 0 });
  for (const m of text.matchAll(DATE)) out.push({ type: "date", n: 0, unit: "date", raw: m[0], at: m.index ?? 0 });
  return out.sort((x, y) => x.at - y.at);
}

/** The sentence around a position (sentences end at . ; : followed by a capital letter or a list marker). */
export function sentenceAt(text: string, at: number): { s: string; start: number } {
  const re = /[.;:]\s+(?=[A-ZÀ-Ú(0-9])/g;
  let start = 0, end = text.length;
  for (const m of text.matchAll(re)) {
    const cut = (m.index ?? 0) + 1;
    // "15 (quinze) dias. " ends a sentence; "art. 5" or "nº. 3" do not move the start past the number itself
    if (cut <= at) start = cut; else { end = cut; break; }
  }
  return { s: text.slice(start, end).trim(), start };
}

type Cue = [cat: string, re: RegExp];
// Words that say what a period of time is for. The closest one to the number wins.
const DURATION_CUES: Cue[] = [
  ["notice", /anteced[êe]ncia|aviso[- ]pr[ée]vio|notifica[çc][ãa]o pr[ée]via|pr[ée]vio aviso|comunica[çc][ãa]o pr[ée]via|prior (?:written )?notice|advance notice|notice period|days'? notice|written notice/gi],
  ["delay", /atras\w+|inadimpl\w+|\bmora\b|em aberto|overdue|\bdelay\w*|\blate\b|default/gi],
  ["payment", /pagamento\w*|\bpag(?:ar|ará|arão|os?|as?)\b|quita\w+|vencimento|\bvenc\w+|fatura\w*|notas? fisca\w+|boleto\w*|invoice\w*|payable|payment\w*|\bpay\b|\bdue\b|remit\w*/gi],
  ["term", /vig[êe]ncia|vigorar\w*|prazo de validade|validade|dura[çc][ãa]o do contrato|prazo (?:do|deste|do presente) contrato|term of (?:this|the) agreement|initial term|remain in force/gi],
  ["renewal", /renova\w+|prorrog\w+|renew\w*|extension/gi],
  ["warranty", /garantia\w*|warrant\w+/gi],
  ["cure", /sanar|sanad\w+|regulariz\w+|corrigi\w+|corre[çc][ãa]o do|remedy|remedied|\bcure\w*/gi],
  ["delivery", /entreg\w+|execu[çc][ãa]o|conclus[ãa]o|mobiliza\w+|atend\w+|respost\w+|chegada|in[íi]cio d[oa]s? servi[çc]os|deliver\w*|completion|response|turnaround/gi],
  ["retention", /guarda|arquiv\w+|reten[çc][ãa]o de (?:dados|documentos)|sigilo|confidencial\w+|retain\w*|confidential\w*/gi],
];
const PERCENT_CUES: Cue[] = [
  ["penalty", /multa\w*|penalidade\w*|juros|\bmora\b|cl[áa]usula penal|penalt\w+|interest|\bfine\b|liquidated/gi],
  ["readjust", /reajust\w+|ipca|igp-?m|inpc|corre[çc][ãa]o monet[áa]ria|indexa\w+|adjustment|index\w*/gi],
  ["discount", /descont\w+|abatimento|discount\w*|rebate/gi],
  ["tax", /reten[çc][ãa]o|\biss\b|\binss\b|irrf|imposto\w*|tribut\w+|\btax\w*|withhold\w+/gi],
  ["cap", /limitad\w+|limite|teto|m[áa]xim\w+|\bcap\b|not exceed|maximum/gi],
  ["sla", /disponibilidade|[íi]ndice\w*|desempenho|\bsla\b|uptime|availability|service level/gi],
  ["fee", /comiss[ãa]o|taxa de administra[çc][ãa]o|honor[áa]rios|commission|\bfee\b/gi],
];
const MONEY_CUES: Cue[] = [
  ["cap", /limitad\w+|limite|teto|at[ée] o (?:valor|montante|limite)|m[áa]xim\w+|\bcap\b|not exceed|maximum|up to/gi],
  ["penalty", /multa\w*|penalidade\w*|cl[áa]usula penal|penalt\w+|\bfine\b|liquidated/gi],
  ["indemnity", /indeniza\w+|ressarc\w+|indemn\w+|damages/gi],
  ["insurance", /seguro\w*|ap[óo]lice|cobertura|insurance|coverage/gi],
  ["deposit", /cau[çc][ãa]o|dep[óo]sito|garantia|deposit|security/gi],
  ["price", /valor (?:total|global|mensal|anual|do contrato|dos servi[çc]os|da proposta|unit[áa]rio)|pre[çc]o\w*|remunera[çc][ãa]o|mensalidade|honor[áa]rios|price|\bfees?\b|consideration|amount payable/gi],
];
// Does the sentence talk about ending the contract? Needed to call an advance-notice period a termination notice.
const TERMINATION = /rescin\w+|rescis\w+|resili\w+|den[úu]nci\w+|encerr\w+|extin\w+|cancel\w+|terminat\w+/i;

function nearest(sentence: string, pos: number, len: number, cues: Cue[]) {
  const hits: { cat: string; dist: number; cue: string; before: boolean }[] = [];
  for (const [cat, re] of cues) {
    let best: { dist: number; cue: string; before: boolean } | null = null;
    for (const m of sentence.matchAll(re)) {
      const i = m.index ?? 0, end = i + m[0].length;
      const before = end <= pos;
      const dist = before ? pos - end : i >= pos + len ? i - (pos + len) : 0;
      if (!best || dist < best.dist) best = { dist, cue: m[0], before };
    }
    if (best) hits.push({ cat, ...best });
  }
  return hits.sort((x, y) => x.dist - y.dist);
}

/** What a number refers to, read from its own sentence. `heading` only breaks ties, never decides alone. */
export function contextOf(text: string, fact: Fact, heading = ""): Context {
  const { s, start } = sentenceAt(text, fact.at);
  const pos = Math.max(0, fact.at - start);
  const cues = fact.type === "duration" ? DURATION_CUES : fact.type === "percent" ? PERCENT_CUES : fact.type === "money" ? MONEY_CUES : [];
  const hits = nearest(s, pos, fact.raw.length, cues);
  if (!hits.length) {
    // Nothing in the sentence says what the number is for. The heading alone is a weak hint.
    const h = nearest(heading, heading.length, 0, cues)[0];
    return { cat: h ? h.cat : "other", strength: h ? "weak" : "ambiguous", sentence: s, cue: h?.cue ?? null };
  }
  let [top, second] = hits;
  // "Atraso de pagamento superior a 30 dias" is a tolerance for late payment, not the payment term.
  if (top.cat === "payment") { const d = hits.find((x) => x.cat === "delay"); if (d && d.dist <= top.dist + 40) { second = top; top = d; } }
  if (top.cat === "notice" && !TERMINATION.test(`${s} ${heading}`)) return { cat: "advance", strength: "weak", sentence: s, cue: top.cue };
  // Two different readings almost equally close to the number: do not pick one.
  const far = top.dist > 110;
  const tie = second && second.cat !== top.cat && Math.abs(second.dist - top.dist) <= 6 && !(top.cat === "delay" && second.cat === "payment");
  return { cat: top.cat, strength: tie ? "ambiguous" : far ? "weak" : "strong", sentence: s, cue: top.cue };
}

const sameFact = (x: Fact, y: Fact) => x.type === y.type && x.unit === y.unit && x.n === y.n && (x.type !== "date" || x.raw === y.raw);

/** Numbers that differ between two versions of a clause, each with what it refers to on both sides.
 *  Numbers that exist in both versions are matched first (wherever they are), so inserting a new number in the
 *  middle of a clause never makes the following ones look changed. */
export function factChanges(a: string, b: string, headingA = "", headingB = headingA): FactChange[] {
  const A = factsIn(a), B = factsIn(b);
  const usedB = new Set<number>(), restA: Fact[] = [];
  for (const x of A) { const j = B.findIndex((y, k) => !usedB.has(k) && sameFact(x, y)); if (j >= 0) usedB.add(j); else restA.push(x); }
  const restB = B.filter((_, k) => !usedB.has(k));
  const out: FactChange[] = [];
  const takenB = new Set<Fact>();
  const mk = (from: Fact | null, to: Fact | null): FactChange => {
    const ca = from ? contextOf(a, from, headingA) : null, cb = to ? contextOf(b, to, headingB) : null;
    const main = cb ?? ca!;
    // The two versions must agree on what the number is for; otherwise it is not a like-for-like change.
    const agree = !ca || !cb || ca.cat === cb.cat;
    return { type: (to ?? from)!.type, from, to, a: ca, b: cb, cat: agree ? main.cat : "other", strength: !agree ? "ambiguous" : ca && cb && (ca.strength !== "strong" || cb.strength !== "strong") ? (ca.strength === "ambiguous" || cb.strength === "ambiguous" ? "ambiguous" : "weak") : main.strength };
  };
  for (const x of restA) {
    const sameKind = restB.filter((y) => !takenB.has(y) && y.type === x.type && (x.type === "date" || y.unit === x.unit));
    // Prefer the candidate whose sentence reads the same way; then the closest in position.
    const cx = contextOf(a, x, headingA);
    const y = sameKind.find((c) => contextOf(b, c, headingB).cat === cx.cat) ?? sameKind[0];
    if (y) { takenB.add(y); out.push(mk(x, y)); } else out.push(mk(x, null));
  }
  for (const y of restB) if (!takenB.has(y)) out.push(mk(null, y));
  return out;
}

// ───────────── meaning changes without numbers ─────────────
const NEG = /^(n[ãa]o|nunca|jamais|nem|sem|exceto|salvo|vedad[oa]s?|proibid[oa]s?|not|no|never|without|except|unless|neither|nor)$/i;
const SUPPLIER = /^(contratad[ao]s?|fornecedor(?:a|es)?|prestador(?:a|es)?|locador(?:a|es)?|vendedor(?:a|es)?|supplier|provider|lessor|seller)$/i;
const CLIENT = /^(contratantes?|clientes?|tomador(?:a|es)?|locat[áa]ri[oa]s?|comprador(?:a|es)?|client|customer|lessee|buyer)$/i;
const MAY = /^(poder[áa]|poder[ãa]o|pode|podem|facultad[oa]|may|can)$/i;
const MUST = /^(dever[áa]|dever[ãa]o|deve|devem|obriga-se|obrigam-se|shall|must)$/i;
const words = (s: string) => s.toLowerCase().match(/[a-zà-ú][a-zà-ú-]*/gi) ?? [];
export type Meaning = "negation-added" | "negation-removed" | "party-swapped" | "may-to-must" | "must-to-may";

/** Small wording edits that reverse or shift meaning: a negation, the responsible party, "may" versus "must". */
export function meaningShift(del: string, ins: string): Meaning | null {
  const D = words(del), I = words(ins);
  const has = (list: string[], re: RegExp) => list.some((w) => re.test(w));
  if (has(I, NEG) && !has(D, NEG)) return "negation-added";
  if (has(D, NEG) && !has(I, NEG)) return "negation-removed";
  if ((has(D, SUPPLIER) && has(I, CLIENT) && !has(I, SUPPLIER)) || (has(D, CLIENT) && has(I, SUPPLIER) && !has(I, CLIENT))) return "party-swapped";
  if (has(D, MAY) && has(I, MUST) && !has(I, MAY)) return "may-to-must";
  if (has(D, MUST) && has(I, MAY) && !has(I, MUST)) return "must-to-may";
  return null;
}

/** One-letter spelling differences in long words, with no digits involved: usually a reading (OCR) slip. */
export function spellingOnly(del: string[], ins: string[]): boolean {
  if (!del.length || del.length !== ins.length) return false;
  return del.every((d, i) => {
    const a = d.toLowerCase().replace(/[^a-zà-ú]/gi, ""), b = ins[i].toLowerCase().replace(/[^a-zà-ú]/gi, "");
    if (/\d/.test(d + ins[i]) || a.length < 5 || b.length < 5 || NEG.test(a) || NEG.test(b)) return false;
    if (SUPPLIER.test(a) || CLIENT.test(a) || SUPPLIER.test(b) || CLIENT.test(b) || MAY.test(a) || MUST.test(a)) return false;
    return a.slice(0, 3) === b.slice(0, 3) && lev1(a, b);
  });
}
function lev1(a: string, b: string) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}
