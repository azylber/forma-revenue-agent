// Tender Review — deterministic requirement extraction and checking (no AI).
// Requirements = numbered clauses with "must/shall" in the tender notice; amendments with the same clause number
// supersede the original (and the change is recorded); new numbers are added. Each requirement is checked
// against the company's attachments (documents) or proposal (technical items). Anything the rules cannot
// confirm is marked "Requires verification" — never "Satisfied".
import { facts, parseDoc, similarity } from "./engine.js";

const STOP = new Set("the a an of for in on at to by and or be is are must shall bidders bidder submit submitted provide include service services least last".split(" "));
const sig = (s) => (s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").match(/[a-z0-9]+/g) ?? []).filter((t) => !STOP.has(t) && t !== "pdf");
const DOC = /certificate|card|statement|declaration|registration|balance sheet|license|licence/i;

export const STATUS = ["Satisfied", "Missing", "Potential discrepancy", "Requires verification", "Not applicable"];

export function reviewTender(tender) {
  const [notice, ...rest] = tender.docs;
  const proposal = tender.docs.find((d) => d.id === "proposal");
  const amendments = rest.filter((d) => d.id !== "proposal");
  const P = parseDoc(notice.text, notice.name);
  const reqs = new Map();
  for (const c of P.clauses) if (/\b(must|shall)\b/i.test(c.text)) reqs.set(c.num, { ...c, doc: notice, history: [] });
  for (const a of amendments) {
    for (const c of parseDoc(a.text, a.name).clauses) {
      if (!/\b(must|shall)\b/i.test(c.text)) continue;
      const prev = reqs.get(c.num);
      reqs.set(c.num, { ...c, doc: a, history: prev ? [{ doc: prev.doc, text: prev.text, page: prev.page }] : [], isNew: !prev });
    }
  }
  const prop = parseDoc(proposal.text, proposal.name);
  const items = [...reqs.values()].map((r) => check(r, prop, tender.attachments));
  const order = { Missing: 0, "Potential discrepancy": 1, "Requires verification": 2, Satisfied: 3, "Not applicable": 4 };
  items.sort((x, y) => order[x.status] - order[y.status] || x.num.localeCompare(y.num, undefined, { numeric: true }));
  return { items, attention: items.filter((i) => ["Missing", "Potential discrepancy", "Requires verification"].includes(i.status)) };
}

function check(r, prop, attachments) {
  const base = { id: `r${r.num}`, num: r.num, heading: r.heading, text: r.text, doc: r.doc.name, docId: r.doc.id, page: r.page, history: r.history, isNew: r.isNew };
  const fr = facts(r.text);
  // Deadlines changed by an amendment
  if (fr.dates.length && r.history.length) {
    const before = facts(r.history[0].text).dates[0]?.raw, after = fr.dates[0].raw;
    const days = before ? Math.round((Date.parse(after) - Date.parse(before)) / 864e5) : null;
    return { ...base, kind: "deadline", title: "Submission deadline changed", status: "Requires verification",
      action: `Plan for the new deadline: ${after}${days ? ` (${Math.abs(days)} days ${days < 0 ? "earlier" : "later"} than the original notice)` : ""}.`,
      evidence: before ? `${r.history[0].doc.name}: “${before}” → ${r.doc.name}: “${after}”` : null };
  }
  // Documents to attach
  if (DOC.test(r.text) && /submit|demonstrate/i.test(r.text)) {
    const want = sig(r.text);
    let best = null;
    for (const a of attachments) {
      const have = sig(a), overlap = have.filter((t) => want.includes(t)).length;
      const score = have.length ? overlap / have.length : 0;
      if (overlap >= 2 && (!best || score > best.score)) best = { name: a, score };
    }
    const threshold = /\d/.test(r.text.replace(/27001/, ""));
    if (!best) return { ...base, kind: "document", title: titleFor(r, "missing"), status: "Missing", action: "Obtain this document and add it to the submission folder.", evidence: "No matching file in the submission folder." };
    if (threshold) return { ...base, kind: "document", title: titleFor(r, "verify"), status: "Requires verification", action: "A matching file exists; check that it meets the stated minimum.", evidence: `Possible match: ${best.name}` };
    return { ...base, kind: "document", title: titleFor(r, "ok"), status: "Satisfied", action: "Keep the file in the submission folder.", evidence: `Matched file: ${best.name}` };
  }
  // Technical requirements answered in the proposal
  if (/technical/i.test(r.heading)) {
    let best = null;
    for (const c of prop.clauses) { const s = similarity(r.text, c.text); if (!best || s > best.s) best = { c, s }; }
    if (!best || best.s < 0.15) return { ...base, kind: "technical", title: "Technical specification not addressed", status: "Missing", action: "Address this requirement explicitly in the technical proposal.", evidence: "No matching statement in the proposal." };
    const a = facts(r.text).durations[0], b = facts(best.c.text).durations[0];
    const num = (s) => +(s.match(/(\d+)\s*hours?/i)?.[1] ?? NaN);
    const ra = num(r.text), pb = num(best.c.text);
    const ev = { proposalRef: `${prop.name} §${best.c.num} · p. ${best.c.page}`, proposalText: best.c.text };
    if ((a && b && a.n !== b.n) || (!Number.isNaN(ra) && !Number.isNaN(pb) && ra !== pb))
      return { ...base, ...ev, kind: "technical", title: "Technical specification not met", status: "Potential discrepancy", action: `The tender asks for ${!Number.isNaN(ra) ? ra + " hours" : a.raw}; the proposal offers ${!Number.isNaN(pb) ? pb + " hours" : b.raw}. Adjust the proposal or confirm the requirement.`, evidence: `${ev.proposalRef}: “${best.c.text}”` };
    return { ...base, ...ev, kind: "technical", title: titleFor(r, "ok"), status: "Satisfied", action: "Covered in the proposal.", evidence: `${ev.proposalRef}: “${best.c.text}”` };
  }
  return { ...base, kind: "procedural", title: titleFor(r, "verify"), status: "Requires verification", action: "This cannot be checked from the documents; confirm before submission.", evidence: null };
}

function titleFor(r, mode) {
  const t = r.text.replace(/^(Bidders|The bidder|Proposals|The service) (must|shall) (submit|include|provide|be|demonstrate)\s*/i, "").replace(/\.$/, "");
  const short = t.length > 64 ? t.slice(0, 62) + "…" : t;
  const cap = short.charAt(0).toUpperCase() + short.slice(1);
  if (mode === "missing") return /certificate/i.test(t) ? "Mandatory certificate missing" : `Missing: ${cap}`;
  if (mode === "verify" && /equity|balance/i.test(t)) return "Financial qualification requires verification";
  return cap;
}
