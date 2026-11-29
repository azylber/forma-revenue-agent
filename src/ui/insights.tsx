// Overview charts: base health, monthly revenue (returning × first purchase) and money on the table.
// Palette validated with the dataviz validator against the card surface (#fdfcf9):
// RETURNING #2E7D52 and FIRST #d29b3c pass lightness, chroma, CVD and normal-vision checks;
// FIRST is under 3:1 contrast, so every chart carries visible values, a legend and a table view.
import { T, IS_EN } from "./portal/lang-pill";
import { useMemo, useState, type ReactNode } from "react";
import { baseHealth, HEALTH_LABEL, monthlyRevenueSplit, type HealthRow, type MonthSplit } from "../domain/insights";
import type { Opportunity } from "../domain/opportunities";
import { useStore } from "./store";
import { cx, fmtBRL, fmtInt, fmtPct } from "./ui";

const RETURNING = "#2E7D52";
const FIRST = "#d29b3c";
const SINGLE = "#2E7D52";

const compactBRL = (n: number) =>
  n >= 1000 ? `R$ ${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: n >= 10000 ? 0 : 1 })} mil` : fmtBRL(n, 0);

function Card({ title, sub, children, table }: { title: string; sub: string; children: ReactNode; table: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-card px-4 py-4 sm:px-5">
      <h3 className="text-[14px] font-semibold">{title}</h3>
      <p className="mt-0.5 text-[12px] text-ink/55">{sub}</p>
      <div className="mt-4">{children}</div>
      <details className="mt-3 text-[12px] text-ink/60">
        <summary className="cursor-pointer select-none text-ink/50 hover:text-ink">{T("Ver em tabela", "View as table")}</summary>
        <div className="mt-2 overflow-x-auto">{table}</div>
      </details>
    </div>
  );
}

const th = "py-1 pr-3 text-left font-medium text-ink/55";
const td = "tnum py-1 pr-3 text-ink/80";

/** Horizontal bars, one per lifecycle state. Identity comes from the row label, so one hue is enough. */
const HL_EN: Record<string, { label: string; hint: string }> = { novo: { label: "New", hint: "1st purchase in the last 30 days" }, ativo: { label: "Active", hint: "bought in the last 30 days" }, em_risco: { label: "Cooling off", hint: "31 to 60 days without buying" }, inativo: { label: "Inactive", hint: "61 to 120 days without buying" }, perdido: { label: "Lost", hint: "more than 120 days without buying" } };
const HL = (k: keyof typeof HEALTH_LABEL) => (IS_EN ? HL_EN[k] : HEALTH_LABEL[k]);

export function HealthChart({ rows }: { rows: HealthRow[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...rows.map((r) => r.count), 1);
  const total = rows.reduce((n, r) => n + r.count, 0);
  const atRisk = rows.filter((r) => r.key === "em_risco" || r.key === "inativo").reduce((n, r) => n + r.count, 0);
  return (
    <Card
      title={T("Saúde da base", "Base health")}
      sub={total ? `${fmtInt(total)} ${T("clientes que já compraram", "customers who have bought")} · ${fmtInt(atRisk)} (${fmtPct(atRisk / total, 0)}) ${T("esfriando ou inativos", "cooling off or inactive")}` : T("Sem compras registradas ainda", "No purchases recorded yet")}
      table={
        <table className="w-full"><thead><tr><th className={th}>{T("Situação", "Status")}</th><th className={th}>{T("Clientes", "Customers")}</th><th className={th}>{T("% da base", "% of base")}</th><th className={th}>{T("Já gastaram", "Spent so far")}</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.key}><td className="py-1 pr-3">{HL(r.key).label}</td><td className={td}>{fmtInt(r.count)}</td><td className={td}>{fmtPct(r.share, 0)}</td><td className={td}>{fmtBRL(r.spend, 0)}</td></tr>)}</tbody></table>
      }
    >
      <ul className="space-y-2" onMouseLeave={() => setHover(null)}>
        {rows.map((r, i) => (
          <li key={r.key} className="relative">
            <button
              type="button"
              className="grid w-full grid-cols-[76px_1fr_auto] items-center gap-3 rounded-md py-0.5 text-left text-[12.5px] outline-none"
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-label={`${HL(r.key).label}: ${fmtInt(r.count)} ${T("clientes", "customers")}, ${fmtPct(r.share, 0)} ${T("da base", "of base")}, ${HL(r.key).hint}`}
            >
              <span className={cx(hover === i ? "text-ink" : "text-ink/65")}>{HL(r.key).label}</span>
              <span className="h-[14px] w-full">
                <span className="anim-fill block h-full rounded-r-[4px]" style={{ width: `${Math.max(r.count ? 1.5 : 0, (r.count / max) * 100)}%`, background: SINGLE, opacity: hover === null || hover === i ? 1 : 0.45, animationDelay: `${i * 50}ms` }} />
              </span>
              <span className="tnum whitespace-nowrap text-right text-ink/80">{fmtInt(r.count)} <span className="inline-block w-9 text-ink/45">{fmtPct(r.share, 0)}</span></span>
            </button>
            {hover === i && (
              <div role="tooltip" className="pointer-events-none absolute left-[96px] top-full z-10 mt-1 rounded-lg border border-line bg-paper px-3 py-2 text-[12px] shadow-sm">
                <div className="font-medium">{HL(r.key).label} · {fmtInt(r.count)} {T("clientes", "customers")}</div>
                <div className="text-ink/60">{HL(r.key).hint}</div>
                <div className="tnum text-ink/60">Já gastaram {fmtBRL(r.spend, 0)}</div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Stacked monthly bars: returning customers at the base, first purchases on top, 2px surface gap between them. */
export function MonthlyChart({ months }: { months: MonthSplit[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...months.map((m) => m.total), 1);
  const h = 150;
  const full = months.filter((m) => !m.partial);
  const share = full.reduce((n, m) => n + m.returning, 0) / (full.reduce((n, m) => n + m.total, 0) || 1);
  const active = hover ?? months.length - 1;
  const a = months[active];
  return (
    <Card
      title={T("Receita por mês", "Revenue by month")}
      sub={`${fmtPct(share, 0)} da receita dos meses fechados veio de clientes que voltaram a comprar`}
      table={
        <table className="w-full"><thead><tr><th className={th}>{T("Mês", "Month")}</th><th className={th}>{T("Recorrentes", "Returning")}</th><th className={th}>{T("1ª compra", "1st purchase")}</th><th className={th}>Total</th></tr></thead>
          <tbody>{months.map((m) => <tr key={m.key}><td className="py-1 pr-3">{m.label}{m.partial ? " (parcial)" : ""}</td><td className={td}>{fmtBRL(m.returning, 0)}</td><td className={td}>{fmtBRL(m.first, 0)}</td><td className={td}>{fmtBRL(m.total, 0)}</td></tr>)}</tbody></table>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink/65">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: RETURNING }} />{T("Clientes recorrentes", "Returning customers")} <b className="tnum font-medium text-ink">{fmtBRL(a.returning, 0)}</b></span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: FIRST }} />{T("Primeira compra", "First purchase")} <b className="tnum font-medium text-ink">{fmtBRL(a.first, 0)}</b></span>
        <span className="text-ink/45">{a.label}{a.partial ? " · mês em andamento" : ""}</span>
      </div>
      <div className="relative" style={{ height: h + 22 }} onMouseLeave={() => setHover(null)}>
        <div className="absolute inset-x-0 border-t border-line" style={{ top: h }} />
        <div className="absolute inset-x-0 top-0 flex items-end gap-2 sm:gap-3" style={{ height: h }}>
          {months.map((m, i) => (
            <button
              key={m.key}
              type="button"
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end outline-none"
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-label={`${m.label}${m.partial ? " (parcial)" : ""}: recorrentes ${fmtBRL(m.returning, 0)}, primeira compra ${fmtBRL(m.first, 0)}, total ${fmtBRL(m.total, 0)}`}
            >
              <span className={cx("tnum mb-1 whitespace-nowrap text-[10.5px]", i === active ? "text-ink" : "text-ink/45 max-sm:invisible")}><span className="max-sm:hidden">{compactBRL(m.total)}</span><span className="sm:hidden">{compactBRL(m.total).replace("R$ ", "")}</span></span>
              <span className="anim-grow flex w-full max-w-[44px] flex-col justify-end gap-[2px]" style={{ height: `${(m.total / max) * (h - 18)}px`, opacity: hover === null || hover === i ? 1 : 0.5, animationDelay: `${i * 40}ms` }}>
                {m.first > 0 && <span className="block w-full rounded-t-[4px]" style={{ height: `${(m.first / m.total) * 100}%`, background: FIRST, backgroundImage: m.partial ? "repeating-linear-gradient(45deg, transparent 0 3px, rgba(253,252,249,.45) 3px 5px)" : undefined }} />}
                {m.returning > 0 && <span className={cx("block w-full", m.first > 0 ? "" : "rounded-t-[4px]")} style={{ height: `${(m.returning / m.total) * 100}%`, background: RETURNING, backgroundImage: m.partial ? "repeating-linear-gradient(45deg, transparent 0 3px, rgba(253,252,249,.35) 3px 5px)" : undefined }} />}
              </span>
            </button>
          ))}
        </div>
        <div className="absolute inset-x-0 flex gap-2 sm:gap-3" style={{ top: h + 6 }}>
          {months.map((m, i) => <span key={m.key} className={cx("tnum flex-1 text-center text-[10.5px]", i === active ? "text-ink" : "text-ink/45")}>{m.label}</span>)}
        </div>
      </div>
      {months.at(-1)?.partial && <p className="mt-1 text-[11px] text-ink/45">{T("Barra listrada: mês em andamento.", "Striped bar: month in progress.")}</p>}
    </Card>
  );
}

const OBJ_LABEL: Record<Opportunity["objective"], string> = {
  reativacao: "Reativar inativos",
  segunda_compra: "Segunda compra",
  vip: "Clientes de alto valor",
  cardapio_semana: "Cardápio da semana",
  recomendacao: "Recomendação de pratos",
  carrinho_abandonado: "Pedidos não finalizados",
};

/** Range bars: each opportunity's estimated revenue band (low–high) on one shared scale. */
function MoneyChart({ ops }: { ops: Opportunity[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...ops.map((o) => o.potentialRevenue.high), 1);
  const sum = ops.reduce((n, o) => ({ low: n.low + o.potentialRevenue.low, high: n.high + o.potentialRevenue.high }), { low: 0, high: 0 });
  return (
    <Card
      title="Onde está o dinheiro"
      sub={ops.length ? `Potencial estimado das oportunidades abertas: ${compactBRL(sum.low)} a ${compactBRL(sum.high)}` : "Nenhuma oportunidade aberta agora"}
      table={
        <table className="w-full"><thead><tr><th className={th}>Oportunidade</th><th className={th}>Elegíveis</th><th className={th}>Custo</th><th className={th}>Potencial</th></tr></thead>
          <tbody>{ops.map((o) => <tr key={o.id}><td className="py-1 pr-3">{OBJ_LABEL[o.objective]}</td><td className={td}>{fmtInt(o.eligibleSize)}</td><td className={td}>{fmtBRL(o.estimatedCost)}</td><td className={td}>{fmtBRL(o.potentialRevenue.low, 0)}–{fmtBRL(o.potentialRevenue.high, 0)}</td></tr>)}</tbody></table>
      }
    >
      <ul className="space-y-3" onMouseLeave={() => setHover(null)}>
        {ops.map((o, i) => (
          <li key={o.id}>
            <button
              type="button"
              className="w-full text-left outline-none"
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-label={`${OBJ_LABEL[o.objective]}: potencial de ${fmtBRL(o.potentialRevenue.low, 0)} a ${fmtBRL(o.potentialRevenue.high, 0)}, ${fmtInt(o.eligibleSize)} clientes elegíveis, custo estimado ${fmtBRL(o.estimatedCost)}`}
            >
              <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
                <span className={cx(hover === i ? "text-ink" : "text-ink/70")}>{OBJ_LABEL[o.objective]} <span className="text-ink/45">· {fmtInt(o.eligibleSize)} clientes</span></span>
                <span className="tnum shrink-0 text-ink/80">{compactBRL(o.potentialRevenue.low)}–{compactBRL(o.potentialRevenue.high)}</span>
              </div>
              <div className="relative mt-1 h-[10px] rounded-full bg-ink/[0.06]">
                <span className="anim-fill absolute top-0 h-full rounded-[4px]" style={{ left: `${(o.potentialRevenue.low / max) * 100}%`, width: `${Math.max(1.5, ((o.potentialRevenue.high - o.potentialRevenue.low) / max) * 100)}%`, background: SINGLE, opacity: hover === null || hover === i ? 1 : 0.45, animationDelay: `${i * 50}ms` }} />
              </div>
              {hover === i && <div className="mt-1 text-[11.5px] text-ink/55">Custo estimado de envio {fmtBRL(o.estimatedCost)} · ticket médio do grupo {fmtBRL(o.avgTicket)}</div>}
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-ink/45">Faixa = estimativa conservadora a otimista. Não é receita confirmada.</p>
    </Card>
  );
}

export function Insights({ ops }: { ops: Opportunity[] }) {
  const { state, stats, now } = useStore();
  const health = useMemo(() => baseHealth(stats.values()), [stats]);
  const months = useMemo(() => monthlyRevenueSplit(state.orders, now, 6), [state.orders, now]);
  const hasMonths = months.some((m) => m.total > 0);
  return (
    <section aria-labelledby="insights" className="mt-10">
      <h2 id="insights" className="mb-3 text-[15px] font-semibold">Sua base em números</h2>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <HealthChart rows={health} />
        {hasMonths ? <MonthlyChart months={months} /> : <MoneyChart ops={ops} />}
        {hasMonths && <div className="lg:col-span-2"><MoneyChart ops={ops} /></div>}
      </div>
    </section>
  );
}
