import assert from "node:assert/strict";
import { test } from "node:test";
import { baseHealth, monthlyRevenueSplit } from "../src/domain/insights";
import type { CustomerStats, Order } from "../src/domain/types";

const st = (id: string, lifecycle: CustomerStats["lifecycle"], spend = 100): CustomerStats =>
  ({ customerId: id, totalPurchases: 1, lifetimeSpend: spend, avgOrderValue: spend, preferredCategories: [], lifecycle, rfm: { r: 1, f: 1, m: 1 } });

test("insights: base health counts buyers by lifecycle and ignores customers without purchases", () => {
  const rows = baseHealth([st("a", "ativo"), st("b", "ativo"), st("c", "em_risco"), st("d", "perdido", 50), st("e", "sem_compra")]);
  assert.deepEqual(rows.map((r) => [r.key, r.count]), [["novo", 0], ["ativo", 2], ["em_risco", 1], ["inativo", 0], ["perdido", 1]]);
  assert.equal(rows.find((r) => r.key === "ativo")!.share, 0.5);
  assert.equal(rows.find((r) => r.key === "perdido")!.spend, 50);
});

test("insights: monthly revenue splits first orders from returning ones, by São Paulo month", () => {
  const now = new Date("2026-11-27T15:00:00Z");
  const o = (id: string, c: string, date: string, total: number): Order => ({ id, customerId: c, date, total, items: [] });
  const orders = [
    o("1", "a", "2026-09-10T15:00:00Z", 100), // a: first
    o("2", "a", "2026-10-05T15:00:00Z", 80),  // a: returning
    o("3", "b", "2026-10-31T23:30:00Z", 50),  // 20:30 in SP -> still October; b: first
    o("4", "b", "2026-11-01T02:30:00Z", 40),  // 23:30 Oct 31 in SP -> October; b: returning
    o("5", "c", "2026-11-20T15:00:00Z", 70),  // c: first
    o("6", "z", "2025-01-01T15:00:00Z", 999), // outside window, but it is z's first order
    o("7", "z", "2026-11-21T15:00:00Z", 30),  // z: returning
  ];
  const m = monthlyRevenueSplit(orders, now, 3);
  assert.deepEqual(m.map((x) => [x.key, x.first, x.returning, x.partial]), [
    ["2026-09", 100, 0, false],
    ["2026-10", 50, 120, false],
    ["2026-11", 70, 30, true],
  ]);
  assert.equal(m[0].label, "set/26");
});
