import { useMemo, useState } from "react";
import { toCsv, parseCsv } from "../../domain/csv";
import { formatDatePt } from "../../domain/dates";
import { autoMapColumns, buildImport, IMPORT_FIELDS, type ImportField, type ImportPreview } from "../../domain/import";
import { formatPhone } from "../../domain/phone";
import { CATEGORY_LABEL, describeRule, evaluateSegment, SYSTEM_SEGMENTS } from "../../domain/segments";
import { LIFECYCLE_LABEL } from "../../domain/stats";
import type { Customer, Lifecycle, Segment, SegmentRule } from "../../domain/types";
import { readXlsx } from "../../domain/xlsx";
import { deleteCustomer, importCustomers, saveSegment, setOptOut } from "../../demo/state";
import { RuleEditor } from "../rule-editor";
import { navigate, useStore } from "../store";
import { ask, Badge, Button, Callout, Drawer, Empty, fmtBRL, fmtInt, inputCls, PageHeader, Section, Tabs } from "../ui";

type Tab = "lista" | "segmentos" | "importar";

export function CustomersPage({ tab }: { tab?: string }) {
  const t = (tab === "segmentos" || tab === "importar" ? tab : "lista") as Tab;
  const { state } = useStore();
  return (
    <div>
      <PageHeader
        eyebrow="Clientes"
        title="Clientes"
        subtitle="Histórico, preferências derivadas dos pedidos e consentimento de cada cliente. O agente nunca usa dados de saúde ou outros dados sensíveis."
        actions={<Button onClick={() => navigate("/clientes/importar")}>Importar planilha</Button>}
      />
      <Tabs value={t} onChange={(v) => navigate(v === "lista" ? "/clientes" : `/clientes/${v}`)} tabs={[{ id: "lista", label: `Clientes · ${fmtInt(state.customers.length)}` }, { id: "segmentos", label: "Segmentos" }, { id: "importar", label: "Importar" }]} />
      {t === "lista" && <CustomerList />}
      {t === "segmentos" && <Segments />}
      {t === "importar" && <ImportFlow />}
    </div>
  );
}

const CONSENT: Record<Customer["consent"], { label: string; tone: "good" | "outline" | "bad" }> = {
  opt_in: { label: "Autorizado", tone: "good" },
  unknown: { label: "Sem consentimento", tone: "outline" },
  opt_out: { label: "Pediu para sair", tone: "bad" },
};
const SOURCE: Record<string, string> = { checkout_site: "checkout do site", whatsapp: "WhatsApp", balcao: "balcão", importacao: "importação", formulario: "formulário", desconhecida: "origem desconhecida" };

function CustomerList() {
  const { state, stats } = useStore();
  const [q, setQ] = useState("");
  const [lc, setLc] = useState<Lifecycle | "">("");
  const [consent, setConsent] = useState<Customer["consent"] | "">("");
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(60);
  const list = useMemo(
    () =>
      state.customers
        .filter((c) => (!q || c.name.toLowerCase().includes(q.toLowerCase()) || c.phone.includes(q.replace(/\D/g, ""))) && (!lc || stats.get(c.id)?.lifecycle === lc) && (!consent || c.consent === consent))
        .sort((a, b) => (stats.get(b.id)?.lifetimeSpend ?? 0) - (stats.get(a.id)?.lifetimeSpend ?? 0)),
    [state.customers, stats, q, lc, consent],
  );
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <input className={inputCls + " !w-full sm:!w-64"} placeholder="Buscar por nome ou telefone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar cliente" />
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
      <div className="overflow-x-auto">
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

function Segments() {
  const { state, stats, update, toast } = useStore();
  const all: Segment[] = [...SYSTEM_SEGMENTS, ...state.segments];
  const [editing, setEditing] = useState<Segment | null>(null);
  return (
    <>
      <div className="mb-4 flex justify-between">
        <p className="max-w-xl text-[13.5px] text-ink/60">Segmentos são calculados na hora a partir de recência, frequência, valor, preferências e ciclo de vida. Antes de qualquer envio, consentimento e limites de frequência são aplicados por cima.</p>
        <Button onClick={() => setEditing({ id: `seg_${Date.now()}`, name: "Novo segmento", description: "", rule: { match: "all", conditions: [{ field: "dias_sem_compra", op: "gte", value: 30 }] } })}>Novo segmento</Button>
      </div>
      <ul className="divide-y divide-line border-b border-line">
        {all.map((s) => {
          const n = evaluateSegment(s.rule, state.customers, stats).length;
          return (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div>
                <div className="flex items-center gap-2 text-[14.5px] font-medium">{s.name} {s.system && <Badge tone="outline">padrão</Badge>}</div>
                <div className="text-[12.5px] text-ink/55">{describeRule(s.rule)}</div>
              </div>
              <div className="flex items-center gap-4">
                <span className="tnum text-[14px]">{fmtInt(n)} <span className="text-[12px] text-ink/50">clientes</span></span>
                <Button size="sm" onClick={() => setEditing(s.system ? { ...s, id: `seg_${Date.now()}`, name: `${s.name} (cópia)`, system: false } : s)}>{s.system ? "Duplicar e editar" : "Editar"}</Button>
              </div>
            </li>
          );
        })}
      </ul>
      {editing && <SegmentDrawer seg={editing} onClose={() => setEditing(null)} onSave={(s) => { update((st, t) => saveSegment(st, s, t)); toast("Segmento salvo"); setEditing(null); }} />}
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
const SAMPLE = [
  ["Nome", "Celular", "Aceita WhatsApp", "Origem", "Última compra", "Pedidos", "Valor total", "Tags"],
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

function ImportFlow() {
  const { state, update, toast } = useStore();
  const [rows, setRows] = useState<string[][] | null>(null);
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<ImportField[]>([]);
  const [error, setError] = useState("");
  const [done, setDone] = useState<ImportPreview | null>(null);
  const preview = useMemo(() => (rows ? buildImport(rows, mapping, state.customers, { now: new Date(), idPrefix: "imp" }) : null), [rows, mapping, state.customers]);

  const load = (r: string[][], name: string) => {
    if (r.length < 2) return setError("A planilha precisa de um cabeçalho e pelo menos uma linha.");
    setError("");
    setDone(null);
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
    a.href = URL.createObjectURL(new Blob(["﻿" + toCsv(SAMPLE)], { type: "text/csv" }));
    a.download = "modelo-clientes.csv";
    a.click();
  };

  if (done) {
    return (
      <div className="max-w-xl">
        <Callout tone="good">Importação concluída: {done.valid.length} clientes novos e {done.updates.length} atualizados. {done.skipped} linhas ignoradas.</Callout>
        <div className="mt-4 flex gap-2"><Button variant="primary" onClick={() => navigate("/clientes")}>Ver clientes</Button><Button onClick={() => { setRows(null); setDone(null); }}>Importar outra</Button></div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl">
      {!rows ? (
        <div>
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-ink/20 bg-card px-6 py-14 text-center hover:border-ink/40"
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
            <span className="text-[15px] font-medium">Arraste a planilha de clientes ou clique para escolher</span>
            <span className="mt-1 text-[13px] text-ink/55">CSV ou Excel (.xlsx) · nome e telefone são obrigatórios</span>
            <input type="file" accept=".csv,.txt,.xlsx" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => load(SAMPLE, "exemplo.csv")}>Usar planilha de exemplo</Button>
            <Button variant="ghost" onClick={downloadSample}>Baixar modelo CSV</Button>
          </div>
          {error && <div className="mt-4"><Callout tone="bad">{error}</Callout></div>}
          <p className="mt-6 text-[12.5px] text-ink/50">Só importe clientes que autorizaram contato. Quem não tiver consentimento registrado entra na base, mas não recebe campanhas de marketing. Opt-outs existentes nunca são revertidos por importação.</p>
        </div>
      ) : (
        <div>
          <Section title={`1. Colunas de “${fileName}”`} aside={`${rows.length - 1} linhas`}>
            <div className="grid gap-3 sm:grid-cols-2">
              {rows[0].map((h, i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-medium">{h || `Coluna ${i + 1}`}</div>
                    <div className="truncate text-[12px] text-ink/45">{rows.slice(1, 3).map((r) => r[i]).filter(Boolean).join(" · ") || "vazia"}</div>
                  </div>
                  <select className={inputCls + " !h-9 !w-52"} value={mapping[i]} onChange={(e) => setMapping(mapping.map((m, j) => (j === i ? (e.target.value as ImportField) : m)))} aria-label={`Campo para ${h}`}>
                    {IMPORT_FIELDS.map((f) => <option key={f.field} value={f.field} disabled={f.field !== "ignorar" && mapping.includes(f.field) && mapping[i] !== f.field}>{f.label}{f.required ? " *" : ""}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </Section>
          {preview && (
            <Section title="2. Validação">
              <div className="mb-5 grid grid-cols-2 gap-6 sm:grid-cols-4">
                <div><div className="tnum display text-[26px]">{preview.valid.length}</div><div className="text-[12.5px] text-ink/55">novos clientes</div></div>
                <div><div className="tnum display text-[26px]">{preview.updates.length}</div><div className="text-[12.5px] text-ink/55">já existentes (atualizar)</div></div>
                <div><div className="tnum display text-[26px]">{preview.duplicatesInFile}</div><div className="text-[12.5px] text-ink/55">duplicados na planilha</div></div>
                <div><div className="tnum display text-[26px] text-bad">{preview.issues.filter((i) => i.severity === "erro").length}</div><div className="text-[12.5px] text-ink/55">linhas com erro</div></div>
              </div>
              {preview.issues.length > 0 && (
                <div className="max-h-72 overflow-y-auto rounded-md border border-line">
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
                <Button variant="primary" disabled={!preview.valid.length && !preview.updates.length} onClick={() => { update((s, t) => importCustomers(s, preview.valid, preview.updates, t)); toast("Clientes importados"); setDone(preview); }}>
                  Importar {preview.valid.length + preview.updates.length} clientes
                </Button>
                <Button variant="ghost" onClick={() => setRows(null)}>Escolher outro arquivo</Button>
              </div>
            </Section>
          )}
        </div>
      )}
      {!rows && state.customers.length === 0 && <Empty title="Nenhum cliente ainda" />}
    </div>
  );
}
