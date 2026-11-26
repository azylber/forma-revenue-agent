// Customer import: column mapping, validation, phone normalization and duplicate detection.
import { normalizeBrazilPhone } from "./phone";
import { excelSerialToISO } from "./xlsx";
import type { ConsentSource, ConsentStatus, Customer } from "./types";

export type ImportField =
  | "nome"
  | "telefone"
  | "consentimento"
  | "origem_consentimento"
  | "ultima_compra"
  | "total_compras"
  | "gasto_total"
  | "tags"
  | "ignorar";

export const IMPORT_FIELDS: { field: ImportField; label: string; required?: boolean }[] = [
  { field: "nome", label: "Nome", required: true },
  { field: "telefone", label: "Telefone (WhatsApp)", required: true },
  { field: "consentimento", label: "Consentimento para marketing" },
  { field: "origem_consentimento", label: "Origem do consentimento" },
  { field: "ultima_compra", label: "Data da última compra" },
  { field: "total_compras", label: "Total de compras" },
  { field: "gasto_total", label: "Gasto total (R$)" },
  { field: "tags", label: "Tags" },
  { field: "ignorar", label: "Ignorar coluna" },
];

const ALIASES: Record<Exclude<ImportField, "ignorar">, string[]> = {
  nome: ["nome", "name", "cliente", "nome completo", "nome do cliente"],
  telefone: ["telefone", "celular", "whatsapp", "fone", "phone", "telefone celular", "numero", "número", "fone celular", "tel celular"],
  consentimento: ["consentimento", "opt-in", "optin", "opt in", "aceita marketing", "aceita whatsapp", "autoriza", "lgpd", "aceita receber whatsapp", "aceita receber mensagens"],
  origem_consentimento: ["origem", "origem consentimento", "origem do consentimento", "fonte", "canal"],
  ultima_compra: ["ultima compra", "última compra", "data ultima compra", "data da última compra", "last purchase", "dt ultima compra", "data ult compra", "ultima venda"],
  total_compras: ["total compras", "total de compras", "pedidos", "qtd pedidos", "numero de pedidos", "compras", "qtde pedidos", "qtd vendas", "qtde vendas"],
  gasto_total: ["gasto total", "valor total", "total gasto", "ltv", "receita", "faturamento", "valor total compras", "total vendido"],
  tags: ["tags", "etiquetas", "marcadores", "grupo"],
};

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[_\-]+/g, " ").replace(/\s+/g, " ").trim();

export function autoMapColumns(headers: string[]): ImportField[] {
  const used = new Set<ImportField>();
  return headers.map((h) => {
    const n = norm(h);
    for (const [field, aliases] of Object.entries(ALIASES) as [ImportField, string[]][]) {
      if (!used.has(field) && aliases.some((a) => norm(a) === n)) {
        used.add(field);
        return field;
      }
    }
    for (const [field, aliases] of Object.entries(ALIASES) as [ImportField, string[]][]) {
      if (!used.has(field) && aliases.some((a) => n.includes(norm(a)))) {
        used.add(field);
        return field;
      }
    }
    return "ignorar";
  });
}

export function parseConsent(v: string): ConsentStatus {
  const n = norm(v);
  if (!n) return "unknown";
  if (["sim", "s", "yes", "y", "true", "1", "opt in", "optin", "autorizado", "aceito", "verdadeiro"].includes(n)) return "opt_in";
  // explicit refusal is treated as opt-out: never contact
  if (["nao", "n", "no", "false", "0", "opt out", "optout", "recusado", "falso", "descadastrado"].includes(n)) return "opt_out";
  return "unknown";
}

export function parseConsentSource(v: string): ConsentSource {
  const n = norm(v);
  if (n.includes("site") || n.includes("checkout") || n.includes("loja virtual")) return "checkout_site";
  if (n.includes("whats")) return "whatsapp";
  if (n.includes("balcao") || n.includes("loja") || n.includes("presencial")) return "balcao";
  if (n.includes("form")) return "formulario";
  return n ? "importacao" : "desconhecida";
}

export function parseDate(v: string): string | undefined {
  const s = v.trim();
  if (!s) return undefined;
  if (/^\d{4,5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 20000 && serial < 80000) return excelSerialToISO(serial);
  }
  let m = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/.exec(s);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const iso = `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    return isValidIso(iso) ? iso : undefined;
  }
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return isValidIso(m[0]) ? m[0] : undefined;
  return undefined;
}

function isValidIso(iso: string): boolean {
  const d = new Date(iso + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

export function parseMoney(v: string): number | undefined {
  let s = v.replace(/R\$\s?/i, "").replace(/\s/g, "");
  if (!s) return undefined;
  // pt-BR "1.234,56" vs en "1,234.56"
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined;
}

export interface ImportIssue {
  row: number; // 1-based spreadsheet row (header = 1)
  severity: "erro" | "aviso";
  message: string;
}

export interface ImportPreview {
  valid: Customer[];
  updates: Customer[]; // existing customers matched by phone
  issues: ImportIssue[];
  duplicatesInFile: number;
  skipped: number;
  totalRows: number;
}

export function buildImport(
  rows: string[][],
  mapping: ImportField[],
  existing: Customer[],
  opts: { now: Date; idPrefix?: string } = { now: new Date() },
): ImportPreview {
  const [, ...data] = rows;
  const issues: ImportIssue[] = [];
  const valid: Customer[] = [];
  const updates: Customer[] = [];
  const byPhone = new Map(existing.map((c) => [c.phone, c]));
  const seen = new Map<string, number>();
  let duplicatesInFile = 0;
  let skipped = 0;
  const col = (f: ImportField) => mapping.indexOf(f);

  if (col("nome") < 0 || col("telefone") < 0) {
    return {
      valid: [],
      updates: [],
      issues: [{ row: 1, severity: "erro", message: "Mapeie as colunas obrigatórias: Nome e Telefone" }],
      duplicatesInFile: 0,
      skipped: data.length,
      totalRows: data.length,
    };
  }
  const today = opts.now.toISOString().slice(0, 10);

  data.forEach((r, i) => {
    const rowNum = i + 2;
    const get = (f: ImportField) => (col(f) >= 0 ? (r[col(f)] ?? "").trim() : "");
    const name = get("nome").replace(/\s+/g, " ");
    if (!name) {
      issues.push({ row: rowNum, severity: "erro", message: "Nome vazio" });
      skipped++;
      return;
    }
    const phone = normalizeBrazilPhone(get("telefone"));
    if (!phone.ok) {
      issues.push({ row: rowNum, severity: "erro", message: `Telefone inválido (${phone.error})` });
      skipped++;
      return;
    }
    if (phone.warning) issues.push({ row: rowNum, severity: "aviso", message: phone.warning });
    if (phone.corrected) issues.push({ row: rowNum, severity: "aviso", message: `Telefone corrigido para ${phone.e164}` });
    if (seen.has(phone.e164)) {
      duplicatesInFile++;
      skipped++;
      issues.push({ row: rowNum, severity: "aviso", message: `Duplicado na planilha (mesmo telefone da linha ${seen.get(phone.e164)})` });
      return;
    }
    seen.set(phone.e164, rowNum);

    const consentRaw = get("consentimento");
    const consent = col("consentimento") >= 0 ? parseConsent(consentRaw) : "unknown";
    const prior = byPhone.get(phone.e164);
    // Consent records are never lost on update: an empty column keeps what we already had.
    const finalConsent = prior?.consent === "opt_out" ? "opt_out" : consent === "unknown" && prior ? prior.consent : consent;
    const keepRecord = prior && prior.consent === finalConsent;
    if (finalConsent === "unknown") {
      issues.push({ row: rowNum, severity: "aviso", message: "Sem consentimento registrado — não receberá campanhas de marketing" });
    }
    const lastRaw = get("ultima_compra");
    const lastPurchase = lastRaw ? parseDate(lastRaw) : undefined;
    if (lastRaw && !lastPurchase) issues.push({ row: rowNum, severity: "aviso", message: `Data inválida: "${lastRaw}"` });
    if (lastPurchase && lastPurchase > today) issues.push({ row: rowNum, severity: "aviso", message: "Data da última compra no futuro" });
    const totalRaw = get("total_compras");
    const total = totalRaw ? Number(totalRaw.replace(/\D/g, "")) : undefined;
    const spendRaw = get("gasto_total");
    const spend = spendRaw ? parseMoney(spendRaw) : undefined;
    if (spendRaw && spend === undefined) issues.push({ row: rowNum, severity: "aviso", message: `Valor inválido: "${spendRaw}"` });

    const customer: Customer = {
      id: prior?.id ?? `${opts.idPrefix ?? "imp"}_${phone.e164.slice(1)}`,
      name,
      phone: phone.e164,
      consent: finalConsent, // never revive an opt-out through import
      consentSource: keepRecord
        ? prior!.consentSource
        : finalConsent === "opt_in"
          ? ((s) => (s === "desconhecida" ? "importacao" : s))(parseConsentSource(get("origem_consentimento")))
          : prior?.consentSource ?? "desconhecida",
      consentAt: keepRecord ? prior!.consentAt : finalConsent === "opt_in" ? today : prior?.consentAt,
      tags: Array.from(new Set([...(prior?.tags ?? []), ...get("tags").split(/[,|]/).map((t) => t.trim().toLowerCase()).filter(Boolean)])),
      createdAt: prior?.createdAt ?? today,
      optOutAt: prior?.optOutAt ?? (finalConsent === "opt_out" ? today : undefined),
      importedStats:
        lastPurchase || total !== undefined || spend !== undefined
          ? { lastPurchase, totalPurchases: total ?? (lastPurchase ? 1 : 0), lifetimeSpend: spend ?? 0 }
          : prior?.importedStats,
    };
    if (prior?.consent === "opt_out" && consent === "opt_in") {
      issues.push({ row: rowNum, severity: "aviso", message: "Cliente já pediu para sair — opt-out mantido" });
    }
    (prior ? updates : valid).push(customer);
  });

  return { valid, updates, issues, duplicatesInFile, skipped, totalRows: data.length };
}
