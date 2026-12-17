// Rights — weekly report and dashboard series, computed only from the workspace's own records. Pure: shared by
// the screens and the tests. Nothing is estimated: no lost or recovered revenue, no projected numbers.
export interface WFinding { id: string; status: string; domain: string | null; created_at: string; reviewed_at?: string | null }
export interface WCase { id: string; candidate_id: string | null; status: string; enforcement_status: string | null; filed_at: string | null; resolved_at: string | null; created_at: string; updated_at?: string | null }
export interface WRun { id: string; status: string; started_at: string; asset_id: string | null; provider: string }

export interface WeeklyReport {
  from: string; to: string;
  newFindings: number; pendingApproval: number; casesOpened: number; submitted: number; removed: number; rejected: number;
  recurring: { domain: string; count: number }[];
  coverage: { scans: number; failed: number; products: number };
  actions: { code: "review" | "evidence" | "failed_scans" | "no_scans"; count: number }[];
}
const within = (iso: string | null | undefined, from: string, to: string) => !!iso && iso >= from && iso < to;

/** The seven days ending at `now`. "Pending approval" is the state at the moment of the report, not of the week. */
export function weeklyReport(findings: WFinding[], cases: WCase[], runs: WRun[], now: Date = new Date(), incompleteEvidence = 0): WeeklyReport {
  const to = now.toISOString(); const from = new Date(now.getTime() - 7 * 864e5).toISOString();
  const fresh = findings.filter((f) => within(f.created_at, from, to));
  const pending = findings.filter((f) => f.status === "new").length;
  const weekRuns = runs.filter((r) => within(r.started_at, from, to));
  const failed = weekRuns.filter((r) => r.status === "error").length;
  // Recurring: a site that showed up this week and already had findings before it.
  const before = new Map<string, number>();
  for (const f of findings) if (f.domain && f.created_at < from) before.set(f.domain, (before.get(f.domain) ?? 0) + 1);
  const now7 = new Map<string, number>();
  for (const f of fresh) if (f.domain && before.has(f.domain)) now7.set(f.domain, (now7.get(f.domain) ?? 0) + 1);
  const recurring = [...now7].map(([domain, n]) => ({ domain, count: n + (before.get(domain) ?? 0) })).sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain)).slice(0, 5);
  const actions: WeeklyReport["actions"] = [];
  if (pending) actions.push({ code: "review", count: pending });
  if (incompleteEvidence) actions.push({ code: "evidence", count: incompleteEvidence });
  if (failed) actions.push({ code: "failed_scans", count: failed });
  if (!weekRuns.length) actions.push({ code: "no_scans", count: 0 });
  return {
    from, to, newFindings: fresh.length, pendingApproval: pending,
    casesOpened: cases.filter((c) => within(c.created_at, from, to)).length,
    submitted: cases.filter((c) => within(c.filed_at, from, to)).length,
    removed: cases.filter((c) => c.enforcement_status === "removed" && within(c.resolved_at, from, to)).length,
    rejected: cases.filter((c) => c.enforcement_status === "rejected" && within(c.resolved_at ?? c.updated_at, from, to)).length,
    recurring, coverage: { scans: weekRuns.length, failed, products: new Set(weekRuns.filter((r) => r.status === "done" && r.asset_id).map((r) => r.asset_id)).size }, actions,
  };
}

export interface Bar { key: string; value: number }
/** Findings per week for the last `n` weeks (oldest first). Weeks with nothing are kept as zero. */
export function byWeek(findings: { created_at: string }[], n = 8, now: Date = new Date()): Bar[] {
  const end = now.getTime(); const out: Bar[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const a = new Date(end - (i + 1) * 7 * 864e5).toISOString(), b = new Date(end - i * 7 * 864e5).toISOString();
    out.push({ key: b.slice(0, 10), value: findings.filter((f) => f.created_at >= a && f.created_at < b).length });
  }
  return out;
}
/** Counts by a label, largest first; everything past `max` is folded into one "other" bar. */
export function countBy<T>(rows: T[], label: (r: T) => string | null | undefined, max = 6, other = "other"): Bar[] {
  const m = new Map<string, number>();
  for (const r of rows) { const k = label(r); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
  const all = [...m].map(([key, value]) => ({ key, value })).sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
  if (all.length <= max) return all;
  return [...all.slice(0, max - 1), { key: other, value: all.slice(max - 1).reduce((n, x) => n + x.value, 0) }];
}
/** Share of filed requests that ended in removal. Null (not zero) when nothing was filed. */
export const removalRate = (cases: WCase[]): number | null => { const filed = cases.filter((c) => c.filed_at); return filed.length ? cases.filter((c) => c.filed_at && c.enforcement_status === "removed").length / filed.length : null; };
