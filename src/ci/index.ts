// Typed facade over the deterministic comparison engine.
import { compareDocs as raw, findings as rawFindings, obligations as rawObligations, parties as rawParties, parseDoc as rawParse, formatOnly as rawFormatOnly } from "./engine";

export interface Clause { num: string; heading: string; text: string; page: number | null; placeholder?: boolean }
export interface Op { t: "eq" | "ins" | "del"; s: string }
export interface Pair { kind: "same" | "moved" | "modified" | "moved-modified" | "added" | "removed"; a: Clause | null; b: Clause | null; ops: Op[] | null; uncertain: boolean; replaced?: boolean; sim?: number }
export type Side = "supplier" | "client" | "neutral";
export type Effect = "favorable" | "unfavorable" | "review";
export interface NumberChange { type: "duration" | "percent" | "money" | "date"; from: string | null; to: string | null; fromN: number | null; toN: number | null; unit: string; cat: string; strength: "strong" | "weak" | "ambiguous" }
/** One change between the two versions. `material: false` = editorial (formatting, spelling, empty slots).
 *  `verify: true` = the rules could not tell what it means with confidence, or the AI reading contradicted them. */
export interface Finding { id: string; headline?: string; material?: boolean; verify?: boolean; basis?: "rules" | "ai"; changes?: NumberChange[]; kind: string; icon?: string; category?: string; effect?: Effect; negotiate?: string | null; rule?: string; holder?: string | null; pageA?: number | null; pageB?: number | null; numA?: string | null; numB?: string | null; heading?: string | null; severity: "high" | "medium" | "low"; title: string; what: string; impact: string; topic: string; refA: string | null; refB: string | null; original: string | null; revised: string | null; cost?: boolean; pair?: unknown }
export interface Stats { added: number; removed: number; modified: number; moved: number; same: number; uncertain: number }
export interface EngineResult { A: { warnings: string[]; title: string }; B: { warnings: string[]; title: string }; pairs: Pair[]; findings: Finding[]; stats: Stats }
/** Version of the comparison rules that produced a stored result. Older results can be refreshed from the same pages. */
export const ENGINE = 2;
export interface Comparison { engine?: number; stats: Stats; warnings: string[]; pairs: Pair[]; findings: Omit<Finding, "pair">[] }

export const compareDocs = raw as unknown as (a: string, b: string, o?: { side?: Side; nameA?: string; nameB?: string; lang?: "pt" | "en" }) => EngineResult;

/** JSON-safe result (no object cycles), unchanged pairs omitted. */
export function serialize(r: EngineResult): Comparison {
  const c = (x: Clause | null) => (x ? { num: x.num, heading: x.heading, text: x.text, page: x.page, ...(x.placeholder ? { placeholder: true } : {}) } : null);
  return {
    engine: ENGINE,
    // Titles and headers before the first clause are expected; only report warnings that affect the result.
    stats: r.stats, warnings: [...r.A.warnings, ...r.B.warnings].filter((w) => !/kept as part of the preamble/.test(w)),
    pairs: r.pairs.filter((p) => p.kind !== "same").map((p) => ({ kind: p.kind, a: c(p.a), b: c(p.b), ops: p.ops, uncertain: Boolean(p.uncertain), ...(p.replaced ? { replaced: true, sim: Math.round((p.sim ?? 0) * 100) / 100 } : {}) })),
    findings: r.findings.map(({ pair, ...rest }) => { void pair; return rest; }),
  };
}

export interface ParsedClause { id: string; num: string; section: string; heading: string; text: string; page: number | null }
export interface ParsedDoc { name: string; title: string; clauses: ParsedClause[]; pages: number | null; warnings: string[] }
export interface Obligation { id: string; text: string; holder: string | null; party: string | null; deadline: string | null; explicitDate: boolean; condition: string | null; category: string; topic: string; num: string; heading: string | null; page: number | null }
export interface Party { role: string; name: string; side: "supplier" | "client" }

export const parseDoc = rawParse as unknown as (text: string, name?: string) => ParsedDoc;
export const obligations = rawObligations as unknown as (doc: ParsedDoc, lang?: "pt" | "en") => Obligation[];
export const parties = rawParties as unknown as (text: string) => Party[];
export const formatOnly = rawFormatOnly as unknown as (p: Pair) => boolean;

/** Findings for a perspective, recomputed from the stored objective differences (pairs). Changing the perspective
 *  never changes the pairs: only the rule-based interpretation (impact, effect, negotiation point) changes. */
export function findingsFor(pairs: Pair[], side: Side, lang: "pt" | "en" = "pt"): Finding[] {
  const enginePairs = pairs.map((p) => ({ ...p, sim: p.sim ?? 1, moved: p.kind === "moved" || p.kind === "moved-modified" }));
  return (rawFindings as unknown as (p: unknown[], o: { side: Side; lang: string }) => (Finding & { pair?: unknown })[])(enginePairs, { side, lang })
    .map(({ pair, ...f }) => { void pair; return f; });
}
/** Text of extracted pages in the same layout the server compares ("[page n]" markers). */
export const pagesText = (pages: { page: number; text: string }[]) => pages.map((p) => `[page ${p.page}]\n${p.text}`).join("\n");
export * from "./analysis";
