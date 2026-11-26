import { useMemo, useState } from "react";
import { toCsv, parseCsv } from "../../domain/csv";
import { formatDatePt } from "../../domain/dates";
import { autoMapColumns, buildImport, IMPORT_FIELDS, type ImportField, type ImportPreview } from "../../domain/import";
import { formatPhone } from "../../domain/phone";
import { interpretOffline } from "../../agent/demo-interpreter";
import { ruleFromIntent } from "../../agent/orchestrator";
import { checkEligibility } from "../../domain/eligibility";
import { CATEGORY_LABEL, describeRule, evaluateSegment, segmentById } from "../../domain/segments";
import { LIFECYCLE_LABEL } from "../../domain/stats";
import type { CampaignObjective, Customer, Lifecycle, Segment, SegmentRule } from "../../domain/types";
import { readXlsx } from "../../domain/xlsx";
import { deleteCustomer, importCustomers, recordImport, saveSegment, setOptOut } from "../../demo/state";
import { Icon, type IconName } from "../icons";
import { RuleEditor } from "../rule-editor";
import { navigate, useStore } from "../store";
import { ask, Badge, Button, Callout, cx, Drawer, fmtBRL, fmtInt, fmtRelative, inputCls, Menu, PageHeader, Section, Tabs } from "../ui";

type Tab = "segmentos" | "lista" | "importar";

export function CustomersPage({ tab, query }: { tab?: string; query?: URLSearchParams }) {
  const t = (tab === "lista" || tab === "importar" ? tab : "segmentos") as Tab;
  const { state, now } = useStore();
  const last = state.imports[0];
  return (
    <div className="mx-auto max-w-[1180px]">
      <PageHeader
        subtitle={<>Segmentos prontos para agir. Dados de {state.business.salesSystem}{last ? <> · atualizado {fmtRelative(state.dataUpdatedAt, now)}</> : null}.</>}
        actions={<Button icon="upload" onClick={() => navigate("/clientes/importar")}>Importar planilha</Button>}
      />
      <Overview />
      <Tabs value={t} onChange={(v) => navigate(v === "segmentos" ? "/clientes" : `/clientes/${v}`)} tabs={[{ id: "segmentos", label: "Segmentos" }, { id: "lista", label: `Lista de clientes` }, { id: "importar", label: "Importar e atualizar" }]} />
      {t === "segmentos" && <Segments />}
      {t === "lista" && <CustomerList initialSegment={query?.get("segmento") ?? ""} />}
      {t === "importar" && <ImportFlow />}
    </div>
  );
}

function Overview() {
  const { state, stats } = useStore();
  const o = useMemo(() => {
    let active = 0, inactive = 0;
    for (const s of stats.values()) {
      if (s.lifecycle === "novo" || s.lifecycle === "ativo") active++;
      else if (s.lifecycle !== "sem_compra") inactive++;
    }
    const sup = new Set(state.suppressed);
    const eligible = state.customers.filter((c) => c.consent === "opt_in" && !c.optOutAt && !sup.has(c.phone)).length;
    return { total: state.customers.length, active, inactive, eligible };
  }, [state.customers, state.suppressed, stats]);
  const tiles: [string, number, string][] = [
    ["Total de clientes", o.total, "toda a base importada"],
    ["Clientes ativos", o.active, "compraram nos últimos 30 dias"],
    ["Clientes inativos", o.inactive, "sem comprar há mais de 30 dias"],
    ["Elegíveis para campanhas", o.eligible, "com consentimento para marketing"],
  ];
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="customer-overview">
      {tiles.map(([k, v, h]) => (
        <div key={k} className="rounded-2xl border border-line bg-card px-4 py-3.5">
          <div className="text-[12.5px] text-ink/55">{k}</div>
          <div className="tnum mt-1 text-[22px] font-semibold tracking-[-0.02em]">{fmtInt(v)}</div>
          <div className="text-[11.5px] text-ink/45">{h}</div>
        </div>
      ))}
    </div>
  );
}

const CONSENT: Record<Customer["consent"], { label: string; tone: "good" | "outline" | "bad" }> = {
  opt_in: { label: "Autorizado", tone: "good" },
  unknown: { label: "Sem consentimento", tone: "outline" },
  opt_out: { label: "Pediu para sair", tone: "bad" },
};
const SOURCE: Record<string, string> = { checkout_site: "checkout do site", whatsapp: "WhatsApp", balcao: "balcão", importacao: "importação", formulario: "formulário", desconhecida: "origem desconhecida" };

function CustomerList({ initialSegment = "" }: { initialSegment?: string }) {
  const { state, stats } = useStore();
  const [q, setQ] = useState("");
  const [seg, setSeg] = useState(initialSegment);
  const segIds = useMemo(() => {
    const sg = seg ? segmentById(seg, state.segments) : undefined;
    return sg ? new Set(evaluateSegment(sg.rule, state.customers, stats).map((c) => c.id)) : null;
  }, [seg, state.segments, state.customers, stats]);
  const [lc, setLc] = useState<Lifecycle | "">("");
  const [consent, setConsent] = useState<Customer["consent"] | "">("");
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(60);
  const list = useMemo(
    () =>
      state.customers
        .filter((c) => (!segIds || segIds.has(c.id)) && (!q || c.name.toLowerCase().includes(q.toLowerCase()) || (q.replace(/\D/g, "").length > 2 && c.phone.includes(q.replace(/\D/g, "")))) && (!lc || stats.get(c.id)?.lifecycle === lc) && (!consent || c.consent === consent))
        .sort((a, b) => (stats.get(b.id)?.lifetimeSpend ?? 0) - (stats.get(a.id)?.lifetimeSpend ?? 0)),
    [state.customers, stats, q, lc, consent, segIds],
  );
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <input className={inputCls + " !w-full sm:!w-64"} placeholder="Buscar por nome ou telefone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar cliente" />
        <select className={inputCls + " !w-auto"} value={seg} onChange={(e) => setSeg(e.target.value)} aria-label="Segmento">
          <option value="">Todos os segmentos</option>
          {[...SEGMENT_CARDS.map((x) => segmentById(x.id)!), ...state.segments].map((x) => <option key={x.id} value={x.id}>{SEGMENT_CARDS.find((k) => k.id === x.id)?.title ?? x.name}</option>)}
        </select>
        <select className={inputCls + " !w-auto"} value={lc} onChange={(e) => setLc(e.target.value as Lifecycle)} aria-label="Ciclo de vida">
          <option value="">Todos os ciclos</option>
          {(Object.keys(LIFECYCLE_LABEL) as Lifecycle[]).map((k) => <option key={k} value={k}>{LIFECYCLE_LABEL[k]}</option>)}
        </select>
        <select className={inputCls + " !w-auto"} value={consent} onChange={(e) => setConsent(e.target.value as Customer["consent"])} aria-label="Consentimento">
          <option value="">Todo consentimento</option>
          <option value="opt_in">Autorizado</option>
          <option value="unknown">Sem consentimento</option>
          <option value="opt_out">Pediu para sair</option>
        </select>
        <span className="self-center text-[12.5px] text-ink/50">{fmtInt(list.length)} clientes</span>
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card md:hidden" data-testid="customer-cards">
        {list.slice(0, limit).map((c) => {
          const s = stats.get(c.id);
          return (
            <li key={c.id}>
              <button onClick={() => setOpen(c.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{c.name}</span><span className="block text-[12px] text-ink/50">{s ? LIFECYCLE_LABEL[s.lifecycle] : "—"} · {s?.totalPurchases ?? 0} compras · {fmtBRL(s?.lifetimeSpend ?? 0, 0)}</span></span>
                <Badge tone={CONSENT[c.consent].tone}>{CONSENT[c.consent].label}</Badge>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[760px] text-[13.5px]">
          <thead>
            <tr className="border-b border-line text-left text-[12px] text-ink/50">
              <th className="py-2.5 pr-4 font-normal">Cliente</th>
              <th className="py-2.5 pr-4 font-normal">Ciclo</th>
              <th className="py-2.5 pr-4 font-normal">Última compra</th>
              <th className="py-2.5 pr-4 text-right font-normal">Compras</th>
              <th className="py-2.5 pr-4 text-right font-normal">Gasto total</th>
              <th className="py-2.5 pr-4 font-normal">Prefere</th>
              <th className="py-2.5 font-normal">Consentimento</th>
            </tr>
          </thead>
          <tbody>
            {list.slice(0, limit).map((c) => {
              const s = stats.get(c.id);
              return (
                <tr key={c.id} className="cursor-pointer border-b border-line hover:bg-soft/60" onClick={() => setOpen(c.id)}>
                  <td className="py-3 pr-4"><button className="text-left font-medium hover:underline">{c.name}</button><div className="text-[12px] text-ink/50">{formatPhone(c.phone)}</div></td>
                  <td className="py-3 pr-4">{s ? LIFECYCLE_LABEL[s.lifecycle] : "—"}</td>
                  <td className="py-3 pr-4 text-ink/70">{s?.lastPurchase ? `${formatDatePt(s.lastPurchase)} · ${s.daysSinceLastPurchase}d` : "—"}</td>
                  <td className="tnum py-3 pr-4 text-right">{s?.totalPurchases ?? 0}</td>
                  <td className="tnum py-3 pr-4 text-right">{fmtBRL(s?.lifetimeSpend ?? 0, 0)}</td>
                  <td className="py-3 pr-4 text-ink/70">{s?.preferredCategories.map((p) => CATEGORY_LABEL[p]).join(", ") || "—"}</td>
                  <td className="py-3"><Badge tone={CONSENT[c.consent].tone}>{CONSENT[c.consent].label}</Badge></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {list.length > limit && <div className="mt-4 text-center"><Button onClick={() => setLimit((l) => l + 120)}>Mostrar mais</Button></div>}
      {open && <CustomerDrawer id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function CustomerDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, stats, update, toast } = useStore();
  const c = state.customers.find((x) => x.id === id);
  const s = stats.get(id);
  if (!c) return null;
  const orders = state.orders.filter((o) => o.customerId === id).sort((a, b) => b.date.localeCompare(a.date));
  const deliveries = state.deliveries.filter((d) => d.customerId === id);
  const conv = state.conversations.find((x) => x.customerId === id);
  const exportData = () => {
    const blob = new Blob([JSON.stringify({ cliente: c, estatisticas: s, pedidos: orders, envios: deliveries, conversa: conv?.messages ?? [] }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `dados-${c.id}.json`;
    a.click();
    update((st) => ({ ...st, audit: [{ at: new Date().toISOString(), actor: "Adriano (proprietário)", action: "Exportação de dados (LGPD)", detail: c.name }, ...st.audit] }));
  };
  return (
    <Drawer open onClose={onClose} title={c.name}>
      <div className="mb-6 flex flex-wrap gap-2">
        <Badge tone={CONSENT[c.consent].tone}>{CONSENT[c.consent].label}</Badge>
        {s && <Badge>{LIFECYCLE_LABEL[s.lifecycle]}</Badge>}
        {c.tags.map((t) => <Badge key={t} tone="outline">{t}</Badge>)}
      </div>
      <dl className="mb-8 grid grid-cols-2 gap-x-6 gap-y-4 text-[13.5px]">
        <div><dt className="text-[12px] text-ink/50">Telefone</dt><dd>{formatPhone(c.phone)}</dd></div>
        <div><dt className="text-[12px] text-ink/50">Consentimento</dt><dd>{c.consent === "opt_in" ? `via ${SOURCE[c.consentSource]}${c.consentAt ? ` em ${formatDatePt(c.consentAt)}` : ""}` : c.consent === "opt_out" ? `saiu em ${c.optOutAt ? formatDatePt(c.optOutAt) : "—"}` : "não registrado"}</dd></div>
        <div><dt className="text-[12px] text-ink/50">Compras</dt><dd className="tnum">{s?.totalPurchases ?? 0}</dd></div>
        <div><dt className="text-[12px] text-ink/50">Gasto total</dt><dd className="tnum">{fmtBRL(s?.lifetimeSpend ?? 0)}</dd></div>
        <div><dt className="text-[12px] text-ink/50">Ticket médio</dt><dd className="tnum">{fmtBRL(s?.avgOrderValue ?? 0)}</dd></div>
        <div><dt className="text-[12px] text-ink/50">Última compra</dt><dd>{s?.lastPurchase ? formatDatePt(s.lastPurchase) : "—"}</dd></div>
        <div className="col-span-2"><dt className="text-[12px] text-ink/50">Preferências (pelos pedidos)</dt><dd>{s?.preferredCategories.map((p) => CATEGORY_LABEL[p]).join(", ") || "—"}</dd></div>
      </dl>
      <Section title="Comunicação">
        {deliveries.length === 0 && !conv ? <p className="text-[13px] text-ink/50">Nenhuma mensagem trocada.</p> : (
          <ul className="space-y-2 text-[13px]">
            {deliveries.map((d) => {
              const camp = state.campaigns.find((x) => x.id === d.campaignId);
              return <li key={d.idempotencyKey} className="flex justify-between gap-3"><span>{camp?.name}</span><span className="text-ink/50">{d.status}{d.optedOut ? " · saiu" : ""}</span></li>;
            })}
            {conv && <li><a className="underline" href="#/conversas" onClick={onClose}>Abrir conversa ({conv.messages.length} mensagens)</a></li>}
          </ul>
        )}
      </Section>
      <Section title="Pedidos recentes">
        <ul className="space-y-1.5 text-[13px]">
          {orders.slice(0, 8).map((o) => <li key={o.id} className="flex justify-between"><span>{formatDatePt(o.date)}{o.attributedCampaignId && <Badge tone="good" className="ml-2">atribuído</Badge>}</span><span className="tnum">{fmtBRL(o.total)}</span></li>)}
          {!orders.length && <li className="text-ink/50">{c.importedStats ? "Dados agregados da importação (sem itens)." : "Sem pedidos."}</li>}
        </ul>
      </Section>
      <Section title="Privacidade (LGPD)">
        <div className="flex flex-wrap gap-2">
          {c.consent !== "opt_out" && <Button size="sm" onClick={() => { update((st, t) => setOptOut(st, c.id, t)); toast("Cliente não receberá mais campanhas"); }}>Registrar opt-out</Button>}
          <Button size="sm" onClick={exportData}>Exportar dados</Button>
          <Button size="sm" variant="danger" onClick={async () => { if (await ask(`Excluir definitivamente os dados de ${c.name}? O telefone fica apenas como hash na lista de supressão para nunca mais receber mensagens.`)) { update((st, t) => deleteCustomer(st, c.id, t)); toast("Dados excluídos"); onClose(); } }}>Excluir dados</Button>
        </div>
      </Section>
    </Drawer>
  );
}

export const SEGMENT_CARDS: { id: string; title: string; icon: IconName }[] = [
  { id: "seg_novos", title: "Novos clientes", icon: "user" },
  { id: "seg_recorrentes", title: "Clientes recorrentes", icon: "repeat" },
  { id: "seg_vip", title: "Clientes VIP", icon: "star" },
  { id: "seg_inativos_30", title: "Clientes inativos", icon: "clock" },
  { id: "seg_uma_compra", title: "Compraram apenas uma vez", icon: "bag" },
  { id: "seg_risco", title: "Em risco de abandono", icon: "alert" },
];

function useSegmentCounts(segs: Segment[]) {
  const { state, stats, now } = useStore();
  return useMemo(() => {
    const ctx = { rules: state.rules, suppressed: new Set(state.suppressed), deliveries: state.deliveries, now };
    return new Map(segs.map((sg) => {
      const a = evaluateSegment(sg.rule, state.customers, stats);
      return [sg.id, { total: a.length, eligible: checkEligibility({ audience: a, ...ctx }).eligible.length }];
    }));
  }, [segs, state.customers, stats, state.rules, state.suppressed, state.deliveries, now]);
}

function Segments() {
  const { state, update, toast } = useStore();
  const cards = useMemo(() => SEGMENT_CARDS.map((c) => ({ ...c, seg: segmentById(c.id)! })), []);
  const all = useMemo(() => [...cards.map((c) => c.seg), ...state.segments], [cards, state.segments]);
  const counts = useSegmentCounts(all);
  const [editing, setEditing] = useState<Segment | null>(null);
  const [nl, setNl] = useState("");
  const [nlMsg, setNlMsg] = useState("");
  const fromText = () => {
    const r = interpretOffline(nl);
    if (r.kind !== "propor_campanha" || !r.objective || r.objective === "auto") { setNlMsg("Não entendi o público. Tente “clientes que gostam de frango e não compram há 45 dias”."); return; }
    const rule = ruleFromIntent(r.objective as CampaignObjective, (r.audience ?? {}) as Parameters<typeof ruleFromIntent>[1]);
    setNlMsg("");
    setEditing({ id: `seg_${Date.now()}`, name: nl.trim().replace(/^(quero |crie |criar |um |uma )*(segmento (de |com |para )?)?/i, "").replace(/^\w/, (x) => x.toUpperCase()).slice(0, 60), description: describeRule(rule), rule });
  };
  const card = (id: string, title: string, desc: string, icon: IconName, custom?: Segment) => {
    const n = counts.get(id);
    return (
      <div key={id} className="flex flex-col rounded-2xl border border-line bg-card p-4 sm:p-5" data-testid="segment-card">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sage-soft text-brand"><Icon name={icon} size={18} /></span>
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-semibold">{title}</h3>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink/55">{desc}</p>
          </div>
          {custom && <Menu items={[{ label: "Editar", icon: "edit", onClick: () => setEditing(custom) }]} />}
        </div>
        <div className="mt-4 flex items-end justify-between gap-3">
          <div>
            <div className="tnum text-[22px] font-semibold tracking-[-0.02em]">{fmtInt(n?.eligible ?? 0)}</div>
            <div className="text-[12px] text-ink/50">elegíveis de {fmtInt(n?.total ?? 0)} clientes</div>
          </div>
          <div className="flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => navigate(`/clientes/lista?segmento=${id}`)}>Ver</Button>
            <Button size="sm" variant="primary" disabled={!n?.eligible} onClick={() => navigate(`/campanhas/nova?segmento=${id}`)}>Criar campanha</Button>
          </div>
        </div>
      </div>
    );
  };
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((c) => card(c.id, c.title, c.seg.description, c.icon))}
      </div>
      <div className="mt-10 mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">Seus segmentos</h2>
          <p className="text-[12.5px] text-ink/55">Monte públicos com regras simples ou descreva em uma frase.</p>
        </div>
        <Button icon="plus" onClick={() => setEditing({ id: `seg_${Date.now()}`, name: "Novo segmento", description: "", rule: { match: "all", conditions: [{ field: "dias_sem_compra", op: "gte", value: 30 }] } })}>Novo segmento</Button>
      </div>
      <form className="mb-4 flex flex-col gap-2 rounded-2xl border border-sage-line bg-sage-soft/50 p-3 sm:flex-row sm:items-center" onSubmit={(e) => { e.preventDefault(); if (nl.trim()) fromText(); }}>
        <Icon name="sparkle" size={18} className="ml-1 hidden shrink-0 text-brand sm:block" />
        <input className="h-10 min-w-0 flex-1 rounded-lg border border-ink/10 bg-card px-3 text-[14px] outline-none focus:border-brand/50" placeholder="Ex.: clientes que gostam de frango e não compram há 45 dias" value={nl} onChange={(e) => setNl(e.target.value)} aria-label="Descrever segmento" />
        <Button type="submit" disabled={!nl.trim()}>Criar com o agente</Button>
      </form>
      {nlMsg && <p className="mb-3 text-[12.5px] text-warn">{nlMsg}</p>}
      {state.segments.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{state.segments.map((sg) => card(sg.id, sg.name, describeRule(sg.rule), "filter", sg))}</div>
      ) : (
        <p className="rounded-2xl border border-dashed border-line px-5 py-6 text-center text-[13px] text-ink/50">Nenhum segmento personalizado ainda.</p>
      )}
      <p className="mt-6 flex gap-2 text-[12px] text-ink/50"><Icon name="shield" size={15} className="shrink-0 text-sage" /> Segmentos usam só histórico de compras e preferências de pratos. Nunca usamos dados de saúde ou outros dados sensíveis.</p>
      {editing && <SegmentDrawer seg={editing} onClose={() => setEditing(null)} onSave={(sg) => { update((st, t) => saveSegment(st, sg, t)); toast("Segmento salvo"); setEditing(null); }} />}
    </>
  );
}

function SegmentDrawer({ seg, onClose, onSave }: { seg: Segment; onClose: () => void; onSave: (s: Segment) => void }) {
  const { state, stats } = useStore();
  const [name, setName] = useState(seg.name);
  const [rule, setRule] = useState<SegmentRule>(seg.rule);
  const members = useMemo(() => evaluateSegment(rule, state.customers, stats), [rule, state.customers, stats]);
  const consented = members.filter((c) => c.consent === "opt_in").length;
  return (
    <Drawer open onClose={onClose} title="Segmento" wide>
      <input className="display mb-5 w-full bg-transparent text-[22px] outline-none" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nome do segmento" />
      <RuleEditor rule={rule} onChange={setRule} />
      <div className="my-6 flex gap-8">
        <div><div className="tnum display text-[30px]">{fmtInt(members.length)}</div><div className="text-[12.5px] text-ink/55">clientes no segmento</div></div>
        <div><div className="tnum display text-[30px]">{fmtInt(consented)}</div><div className="text-[12.5px] text-ink/55">com consentimento</div></div>
      </div>
      <ul className="mb-6 divide-y divide-line text-[13px]">
        {members.slice(0, 12).map((c) => <li key={c.id} className="flex justify-between py-2"><span>{c.name}</span><span className="text-ink/50">{LIFECYCLE_LABEL[stats.get(c.id)!.lifecycle]} · {fmtBRL(stats.get(c.id)!.lifetimeSpend, 0)}</span></li>)}
        {members.length > 12 && <li className="py-2 text-ink/50">+ {fmtInt(members.length - 12)} clientes</li>}
      </ul>
      <Button variant="primary" disabled={!rule.conditions.length || !name.trim()} onClick={() => onSave({ ...seg, name: name.trim(), rule, description: describeRule(rule) })}>Salvar segmento</Button>
    </Drawer>
  );
}

// ───────────── Import ─────────────
// Shaped like a customer export from a sales system such as Consumer (Excel), with the usual problems.
const SAMPLE = [
  ["Cliente", "Telefone Celular", "Aceita receber WhatsApp", "Origem", "Data Última Compra", "Qtde Pedidos", "Valor Total Compras", "Grupo"],
  ["Paula Regina Azevedo", "(48) 90412-7781", "sim", "site", "02/11/2026", "4", "R$ 812,40", "indicacao"],
  ["Rogério Lins", "48 9 0413 2290", "sim", "balcão", "15/08/2026", "2", "389,90", ""],
  ["Simone Duarte", "(48) 90414-55", "sim", "site", "10/10/2026", "1", "199,90", ""],
  ["Tiago Bastos", "+55 48 90415-6602", "", "", "21/09/2026", "3", "560", "empresa"],
  ["Paula R. Azevedo", "48904127781", "sim", "site", "", "", "", ""],
  ["Úrsula Menezes", "(47) 90416-3321", "não", "", "05/06/2026", "6", "1.240,00", ""],
  ["", "(48) 90417-1111", "sim", "", "", "", "", ""],
  ["Vitor Hugo Prado", "(48) 3224-5566", "sim", "balcão", "30/10/2026", "2", "R$ 310,00", ""],
  ["Wesley Farias", "(48) 90418-9032", "sim", "whatsapp", "31/02/2026", "1", "abc", ""],
];

function ImportSteps({ step }: { step: number }) {
  return (
    <ol className="mb-6 flex flex-wrap gap-x-4 gap-y-2 text-[12.5px]" aria-label="Etapas da importação">
      {["Arquivo", "Colunas", "Validação", "Resumo"].map((l, i) => (
        <li key={l} className={cx("flex items-center gap-1.5", step === i + 1 ? "font-medium text-ink" : step > i + 1 ? "text-brand" : "text-ink/40")}>
          <span className={cx("flex h-5 w-5 items-center justify-center rounded-full border text-[11px]", step === i + 1 ? "border-brand bg-brand text-white" : step > i + 1 ? "border-brand/40 bg-sage-soft" : "border-ink/15")}>{step > i + 1 ? "✓" : i + 1}</span>
          {l}
        </li>
      ))}
    </ol>
  );
}

function ImportFlow() {
  const { state, now, update, toast } = useStore();
  const [rows, setRows] = useState<string[][] | null>(null);
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<ImportField[]>([]);
  const [mapped, setMapped] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<ImportPreview | null>(null);
  const preview = useMemo(() => (rows && mapped ? buildImport(rows, mapping, state.customers, { now: new Date(), idPrefix: "imp" }) : null), [rows, mapping, mapped, state.customers]);
  const step = done ? 4 : preview ? 3 : rows ? 2 : 1;
  const required = IMPORT_FIELDS.filter((f) => f.required).every((f) => mapping.includes(f.field));

  const load = (r: string[][], name: string) => {
    if (r.length < 2) return setError("A planilha precisa de um cabeçalho e pelo menos uma linha.");
    setError("");
    setDone(null);
    setMapped(false);
    setRows(r);
    setFileName(name);
    setMapping(autoMapColumns(r[0]));
  };
  const onFile = async (f: File) => {
    try {
      if (/\.xlsx$/i.test(f.name)) load(await readXlsx(await f.arrayBuffer()), f.name);
      else if (/\.(csv|txt)$/i.test(f.name)) load(parseCsv(await f.text()), f.name);
      else setError("Formato não suportado. Envie .csv ou .xlsx (Excel).");
    } catch (e) {
      setError(`Não consegui ler o arquivo: ${(e as Error).message}`);
    }
  };
  const downloadSample = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + toCsv(SAMPLE)], { type: "text/csv" }));
    a.download = "modelo-clientes.csv";
    a.click();
  };
  const run = () => {
    if (!preview) return;
    const warnings = preview.issues.filter((i) => i.severity === "aviso").length;
    update((s, t) => recordImport(importCustomers(s, preview.valid, preview.updates, t), { at: t.toISOString(), fileName, source: /xlsx$/i.test(fileName) ? `${s.business.salesSystem} (Excel)` : "Planilha CSV", created: preview.valid.length, updated: preview.updates.length, skipped: preview.skipped, warnings }, t));
    toast("Clientes importados");
    setDone(preview);
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        <ImportSteps step={step} />
        {done ? (
          <div className="max-w-xl" data-testid="import-summary">
            <h2 className="display text-[22px]">Importação concluída</h2>
            <dl className="mt-4 grid grid-cols-3 gap-3">
              {([["Novos", done.valid.length], ["Atualizados", done.updates.length], ["Ignorados", done.skipped]] as [string, number][]).map(([k, v]) => <div key={k} className="rounded-xl bg-soft/70 px-4 py-3"><dt className="text-[12px] text-ink/55">{k}</dt><dd className="tnum text-[22px] font-semibold">{fmtInt(v)}</dd></div>)}
            </dl>
            <p className="mt-3 text-[13px] text-ink/60">Consentimentos e descadastros que já existiam foram mantidos. Clientes sem consentimento registrado entram na base, mas não recebem marketing.</p>
            <div className="mt-5 flex gap-2"><Button variant="primary" onClick={() => navigate("/clientes")}>Ver segmentos</Button><Button onClick={() => { setRows(null); setDone(null); }}>Importar outra</Button></div>
          </div>
        ) : !rows ? (
          <div>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-ink/20 bg-card px-6 py-14 text-center hover:border-brand/50"
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
              <Icon name="upload" size={26} className="text-sage" />
              <span className="mt-3 text-[15px] font-medium">Arraste a exportação do {state.business.salesSystem} ou clique para escolher</span>
              <span className="mt-1 text-[13px] text-ink/55">Excel (.xlsx) ou CSV · nome e telefone são obrigatórios</span>
              <input type="file" accept=".csv,.txt,.xlsx" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
            </label>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={() => load(SAMPLE, "exportacao-exemplo.xlsx")}>Usar exportação de exemplo</Button>
              <Button variant="ghost" onClick={downloadSample}>Baixar modelo CSV</Button>
            </div>
            {error && <div className="mt-4"><Callout tone="bad">{error}</Callout></div>}
            <p className="mt-6 text-[12.5px] text-ink/50">Só importe clientes que autorizaram contato. Quem não tiver consentimento registrado entra na base, mas não recebe campanhas de marketing. Opt-outs e consentimentos existentes nunca são perdidos por uma nova importação.</p>
          </div>
        ) : !mapped ? (
          <div>
            <h2 className="text-[15px] font-semibold">Colunas de “{fileName}” <span className="font-normal text-ink/50">· {rows.length - 1} linhas</span></h2>
            <p className="mb-4 mt-1 text-[13px] text-ink/55">Reconhecemos as colunas automaticamente. Confira antes de validar.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {rows[0].map((h, i) => (
                <div key={i} className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-medium">{h || `Coluna ${i + 1}`}</div>
                    <div className="truncate text-[12px] text-ink/45">{rows.slice(1, 3).map((r) => r[i]).filter(Boolean).join(" · ") || "vazia"}</div>
                  </div>
                  <select className={inputCls + " !h-9 !w-44"} value={mapping[i]} onChange={(e) => setMapping(mapping.map((m, j) => (j === i ? (e.target.value as ImportField) : m)))} aria-label={`Campo para ${h}`}>
                    {IMPORT_FIELDS.map((f) => <option key={f.field} value={f.field} disabled={f.field !== "ignorar" && mapping.includes(f.field) && mapping[i] !== f.field}>{f.label}{f.required ? " *" : ""}</option>)}
                  </select>
                </div>
              ))}
            </div>
            {!required && <div className="mt-3"><Callout tone="warn">Associe as colunas obrigatórias: nome e telefone.</Callout></div>}
            <div className="mt-5 flex gap-2"><Button variant="primary" disabled={!required} onClick={() => setMapped(true)}>Validar dados</Button><Button variant="ghost" onClick={() => setRows(null)}>Escolher outro arquivo</Button></div>
          </div>
        ) : preview && (
          <div>
            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {([["novos clientes", preview.valid.length, ""], ["já existentes (atualizar)", preview.updates.length, ""], ["duplicados na planilha", preview.duplicatesInFile, ""], ["linhas com erro", preview.issues.filter((i) => i.severity === "erro").length, "text-bad"]] as [string, number, string][]).map(([k, v, c]) => (
                <div key={k} className="rounded-xl bg-soft/70 px-4 py-3"><div className={cx("tnum text-[22px] font-semibold", c)}>{v}</div><div className="text-[12px] text-ink/55">{k}</div></div>
              ))}
            </div>
            {preview.issues.length > 0 && (
              <div className="max-h-72 overflow-y-auto rounded-xl border border-line bg-card">
                <table className="w-full text-[13px]">
                  <tbody>
                    {preview.issues.map((is, k) => (
                      <tr key={k} className="border-b border-line last:border-0">
                        <td className="tnum w-20 px-3 py-2 text-ink/50">linha {is.row}</td>
                        <td className="w-20 py-2"><Badge tone={is.severity === "erro" ? "bad" : "warn"}>{is.severity}</Badge></td>
                        <td className="px-3 py-2">{is.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant="primary" disabled={!preview.valid.length && !preview.updates.length} onClick={run}>
                Importar {preview.valid.length + preview.updates.length} clientes
              </Button>
              <Button variant="ghost" onClick={() => setMapped(false)}>Voltar às colunas</Button>
            </div>
          </div>
        )}
      </div>
      <aside>
        <div className="rounded-2xl border border-line bg-card p-5" data-testid="import-history">
          <div className="text-[13px] font-semibold">Histórico de importações</div>
          <p className="mt-0.5 text-[12px] text-ink/50">Última atualização {fmtRelative(state.dataUpdatedAt, now)}</p>
          <ul className="mt-3 divide-y divide-line">
            {state.imports.slice(0, 8).map((i) => (
              <li key={i.id} className="py-2.5 text-[12.5px]">
                <div className="truncate font-medium">{i.fileName}</div>
                <div className="text-ink/50">{fmtRelative(i.at, now)} · {i.source}</div>
                <div className="tnum text-ink/60">{fmtInt(i.created)} novos · {fmtInt(i.updated)} atualizados{i.skipped ? ` · ${fmtInt(i.skipped)} ignorados` : ""}</div>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
