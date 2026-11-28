// Typed facade over the deterministic comparison engine.
import { compareDocs as raw } from "./engine";

export interface Clause { num: string; heading: string; text: string; page: number | null }
export interface Op { t: "eq" | "ins" | "del"; s: string }
export interface Pair { kind: "same" | "moved" | "modified" | "moved-modified" | "added" | "removed"; a: Clause | null; b: Clause | null; ops: Op[] | null; uncertain: boolean }
export interface Finding { id: string; kind: string; icon?: string; severity: "high" | "medium" | "low"; title: string; what: string; impact: string; topic: string; refA: string | null; refB: string | null; original: string | null; revised: string | null; cost?: boolean; pair?: unknown }
export interface Stats { added: number; removed: number; modified: number; moved: number; same: number; uncertain: number }
export interface EngineResult { A: { warnings: string[]; title: string }; B: { warnings: string[]; title: string }; pairs: Pair[]; findings: Finding[]; stats: Stats }
export interface Comparison { stats: Stats; warnings: string[]; pairs: Pair[]; findings: Omit<Finding, "pair">[] }

export const compareDocs = raw as unknown as (a: string, b: string, o?: { side?: "supplier" | "client"; nameA?: string; nameB?: string; lang?: "pt" | "en" }) => EngineResult;

/** JSON-safe result (no object cycles), unchanged pairs omitted. */
export function serialize(r: EngineResult): Comparison {
  const c = (x: Clause | null) => (x ? { num: x.num, heading: x.heading, text: x.text, page: x.page } : null);
  return {
    // Titles and headers before the first clause are expected; only report warnings that affect the result.
    stats: r.stats, warnings: [...r.A.warnings, ...r.B.warnings].filter((w) => !/kept as part of the preamble/.test(w)),
    pairs: r.pairs.filter((p) => p.kind !== "same").map((p) => ({ kind: p.kind, a: c(p.a), b: c(p.b), ops: p.ops, uncertain: Boolean(p.uncertain) })),
    findings: r.findings.map(({ pair, ...rest }) => { void pair; return rest; }),
  };
}
