// Orders report import (e.g. Consumer "Relatório de vendas": Código, Data Abertura, Status, Cliente, Total,
// Total Recebido, Origem, Tipo…). Pure functions: the UI shows the preview, the database applies it again.
// Orders are linked to customers already in the workspace by NAME (the report has no phone). Ambiguous names
// (two customers with the same name) and names without a customer are reported, never guessed.
import { parseDate, parseMoney } from "./import";
import type { Customer } from "./types";

export type OrderField = "codigo" | "data" | "status" | "cliente" | "total" | "total_recebido" | "origem" | "tipo" | "ignorar";

export const ORDER_FIELDS: { field: OrderField; label: string; required?: boolean }[] = [
  { field: "codigo", label: "Código do pedido", required: true },
  { field: "data", label: "Data do pedido", required: true },
  { field: "cliente", label: "Cliente (nome)", required: true },
  { field: "total", label: "Total", required: true },
  { field: "total_recebido", label: "Total recebido" },
  { field: "status", label: "Status" },
  { field: "origem", label: "Origem / canal" },
  { field: "tipo", label: "Tipo (entrega, retirada…)" },
  { field: "ignorar", label: "Ignorar coluna" },
];

const ALIASES: Record<Exclude<OrderField, "ignorar">, string[]> = {
  codigo: ["codigo", "código", "cod", "numero do pedido", "nº pedido", "pedido"],
  data: ["data abertura", "data do pedido", "data", "data venda", "data da venda", "abertura"],
  cliente: ["cliente", "nome do cliente", "nome"],
  total: ["total", "valor total", "valor"],
  total_recebido: ["total recebido", "recebido", "valor recebido", "valor pago"],
  status: ["status", "situacao", "situação"],
  origem: ["origem", "canal"],
  tipo: ["tipo", "tipo de entrega", "modalidade"],
};

export const normName = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

export function autoMapOrderColumns(headers: string[]): OrderField[] {
  const used = new Set<OrderField>();
  const pick = (n: string, exact: boolean): OrderField => {
    for (const [field, aliases] of Object.entries(ALIASES) as [OrderField, string[]][]) {
      if (used.has(field)) continue;
      if (aliases.some((a) => (exact ? normName(a) === n : n.startsWith(normName(a))))) { used.add(field); return field; }
    }
    return "ignorar";
  };
  const first = headers.map((h) => pick(normName(h), true));
  return first.map((f, i) => (f !== "ignorar" ? f : normName(headers[i]) === "data fechamento" ? "ignorar" : pick(normName(headers[i]), false)));
}

const CANCELLED = /cancel|estorn|recusad|devolvid|rejeitad|nao entregue|não entregue/i;

export interface OrderRow { externalId: string; customerId: string; orderedAt: string; total: number; channel?: string; kind?: string }
export interface OrdersPreview {
  rows: OrderRow[];
  cancelled: string[]; // external ids of cancelled orders (removed if already imported)
  unmatched: { name: string; orders: number; total: number }[];
  ambiguous: { name: string; orders: number }[];
  invalid: { row: number; message: string }[];
  duplicates: number;
  totalRows: number;
  matchedCustomers: number;
  matchedRevenue: number;
}

/** Date cells like "27/11/2026 14:33" or Excel serials with a time fraction. */
function parseDateTime(v: string): string | undefined {
  return parseDate(v.trim().split(/\s+/)[0]) ?? parseDate(v.trim());
}

export function buildOrdersImport(rows: string[][], mapping: OrderField[], customers: Customer[]): OrdersPreview {
  const [, ...data] = rows;
  const col = (f: OrderField) => mapping.indexOf(f);
  const byName = new Map<string, Customer[]>();
  for (const c of customers) { const k = normName(c.name); byName.set(k, [...(byName.get(k) ?? []), c]); }
  const out: OrdersPreview = { rows: [], cancelled: [], unmatched: [], ambiguous: [], invalid: [], duplicates: 0, totalRows: data.length, matchedCustomers: 0, matchedRevenue: 0 };
  const seen = new Set<string>();
  const unmatched = new Map<string, { name: string; orders: number; total: number }>();
  const ambiguous = new Map<string, { name: string; orders: number }>();
  const matched = new Set<string>();

  data.forEach((r, i) => {
    const get = (f: OrderField) => (col(f) >= 0 ? (r[col(f)] ?? "").trim() : "");
    const rowNum = i + 2;
    if (r.every((c) => !String(c ?? "").trim())) return;
    const code = get("codigo");
    if (!code) return void out.invalid.push({ row: rowNum, message: "Pedido sem código" });
    if (seen.has(code)) return void out.duplicates++;
    seen.add(code);
    if (CANCELLED.test(get("status"))) return void out.cancelled.push(code);
    const date = parseDateTime(get("data"));
    if (!date) return void out.invalid.push({ row: rowNum, message: `Data inválida: "${get("data")}"` });
    const received = get("total_recebido") ? parseMoney(get("total_recebido")) : undefined;
    const total = received && received > 0 ? received : parseMoney(get("total"));
    if (total === undefined) return void out.invalid.push({ row: rowNum, message: `Valor inválido: "${get("total")}"` });
    const rawName = get("cliente").replace(/\s+/g, " ");
    const key = normName(rawName);
    const found = key ? byName.get(key) ?? [] : [];
    if (found.length === 1) {
      out.rows.push({ externalId: code, customerId: found[0].id, orderedAt: date, total, channel: get("origem") || undefined, kind: get("tipo") || undefined });
      matched.add(found[0].id);
      out.matchedRevenue += total;
    } else if (found.length > 1) {
      const a = ambiguous.get(key) ?? { name: rawName, orders: 0 }; a.orders++; ambiguous.set(key, a);
    } else {
      const k = key || "(sem nome)";
      const u = unmatched.get(k) ?? { name: rawName || "(sem nome)", orders: 0, total: 0 }; u.orders++; u.total += total; unmatched.set(k, u);
    }
  });
  out.unmatched = [...unmatched.values()].sort((a, b) => b.total - a.total);
  out.ambiguous = [...ambiguous.values()].sort((a, b) => b.orders - a.orders);
  out.matchedCustomers = matched.size;
  out.matchedRevenue = Math.round(out.matchedRevenue * 100) / 100;
  return out;
}
