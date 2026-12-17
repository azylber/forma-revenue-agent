import { test } from "node:test";
import assert from "node:assert/strict";
import { byWeek, countBy, removalRate, weeklyReport } from "../src/agents/rights-weekly";

const NOW = new Date("2026-03-15T12:00:00Z");
const d = (days: number) => new Date(NOW.getTime() - days * 864e5).toISOString();
const f = (id: string, days: number, status = "new", domain: string | null = "a.test") => ({ id, status, domain, created_at: d(days) });
const c = (id: string, o: Partial<{ enforcement_status: string; filed_at: string | null; resolved_at: string | null; created_at: string }>) => ({ id, candidate_id: null, status: "open", enforcement_status: "none", filed_at: null, resolved_at: null, created_at: d(30), ...o });

test("relatório semanal: só o que está nos registros, na janela de sete dias", () => {
  const findings = [f("1", 1), f("2", 3, "dismissed", "b.test"), f("3", 10), f("4", 40, "confirmed", "b.test"), f("5", 2, "new", null)];
  const cases = [c("k1", { created_at: d(2) }), c("k2", { filed_at: d(1), enforcement_status: "filed" }), c("k3", { filed_at: d(20), enforcement_status: "removed", resolved_at: d(3) }), c("k4", { filed_at: d(20), enforcement_status: "rejected", resolved_at: d(9) })];
  const runs = [{ id: "r1", status: "done", started_at: d(1), asset_id: "p1", provider: "google_vision" }, { id: "r2", status: "error", started_at: d(2), asset_id: "p2", provider: "google_vision" }, { id: "r3", status: "done", started_at: d(12), asset_id: "p3", provider: "google_vision" }];
  const r = weeklyReport(findings, cases, runs, NOW, 2);
  assert.equal(r.newFindings, 3); assert.equal(r.pendingApproval, 3, "pendentes é o estado de agora, incluindo os antigos");
  assert.equal(r.casesOpened, 1); assert.equal(r.submitted, 1); assert.equal(r.removed, 1); assert.equal(r.rejected, 0, "rejeição de 9 dias atrás fica fora");
  assert.deepEqual(r.recurring, [{ domain: "a.test", count: 2 }, { domain: "b.test", count: 2 }]);
  assert.deepEqual(r.coverage, { scans: 2, failed: 1, products: 1 });
  assert.deepEqual(r.actions.map((a) => [a.code, a.count]), [["review", 3], ["evidence", 2], ["failed_scans", 1]]);
});
test("semana sem varredura é dita como tal, não como 'zero infrações'", () => {
  const r = weeklyReport([], [], [], NOW);
  assert.equal(r.newFindings, 0); assert.deepEqual(r.actions, [{ code: "no_scans", count: 0 }]);
});
test("séries do painel: semanas vazias ficam em zero; sobra vira 'outros'; taxa sem pedidos é nula", () => {
  const w = byWeek([f("1", 1), f("2", 8), f("3", 9)], 3, NOW);
  assert.deepEqual(w.map((x) => x.value), [0, 2, 1]);
  const b = countBy(["a", "a", "b", "c", "d", null], (x) => x, 3, "outros");
  assert.deepEqual(b, [{ key: "a", value: 2 }, { key: "b", value: 1 }, { key: "outros", value: 2 }]);
  assert.equal(removalRate([c("1", {})]), null);
  assert.equal(removalRate([c("1", { filed_at: d(5), enforcement_status: "removed" }), c("2", { filed_at: d(5), enforcement_status: "filed" })]), 0.5);
});
