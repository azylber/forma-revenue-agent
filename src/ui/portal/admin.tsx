// Forma Control — internal admin portal (#/admin). Forma staff only: the database rejects every admin function
// for anyone else, and staff never read customer personal data from here (metadata, entitlements, pricing,
// usage and billing only). Visual reference: approved Control mockup.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { INTEGRATIONS } from "../../portal/catalog";
import { money } from "../../portal/i18n";
import { activeAgents, costs, mrrByCurrency, type BillingRecord, type CatalogAgent, type Currency, type EntStatus, type Impact, type Lang, type NewWorkspace, type Org, type Snapshot, type UsageEvent } from "../../portal/types";
import { Icon, type IconName } from "../icons";
import { cx } from "../ui";
import { AgentWord, Wave } from "./art";
import { DemoBar, usePortal } from "./context";
import { LogoField } from "./logo";
import { Battery, Facts } from "./wa-panel";
import { FunnelView, type FunnelRow } from "./site-funnel";
import { Models } from "./admin-models";
import { Api, loadSession, saveSession, signOut } from "../../real/supabase";

const FOREST = "#0E1014";
const CUR: Currency[] = ["BRL", "USD", "EUR", "GBP"];
const L: Lang = "en";
const fmtMoney = (byCur: Record<string, number>, digits = 0) => Object.keys(byCur).length ? Object.entries(byCur).map(([c, v]) => money(v, c as Currency, L, digits)).join(" + ") : money(0, "BRL", L, digits);
const fmtDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");
const fmtDT = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const NAV: [string, string, IconName][] = [["", "Overview", "home"], ["workspaces", "Workspaces", "building"], ["brands", "Proteção de marca", "shield"], ["models", "Modelos", "grid"], ["prospects", "Prospects", "mail"], ["agents", "Agents", "grid"], ["billing", "Plans & Billing", "card"], ["usage", "Usage & Costs", "chart"], ["integrations", "Integrations", "link"], ["activity", "Activity Log", "history"], ["settings", "Settings", "settings"]];

export function Control({ sub, query }: { sub: string[]; query: URLSearchParams }) {
  const { snap } = usePortal();
  const q = query.has("demo") ? "?demo=1" : "";
  const link = (p: string) => `#/admin${p ? `/${p}` : ""}${q}`;
  if (!snap.me.staff) return <Unauthorized />;
  const [section = "", id, tab] = sub;
  const ctx: AdminCtx = { snap, link };
  const page =
    section === "workspaces" && id ? <WorkspaceDetail ctx={ctx} id={id} tab={tab ?? "overview"} />
    : section === "workspaces" ? <Workspaces ctx={ctx} />
    : section === "new" ? <AddWorkspace ctx={ctx} />
    : section === "models" ? <Models snap={snap} />
    : section === "agents" ? <Agents ctx={ctx} />
    : section === "billing" ? <Billing ctx={ctx} />
    : section === "usage" ? <Usage ctx={ctx} />
    : section === "integrations" ? <IntegrationsAdmin ctx={ctx} />
    : section === "activity" ? <Activity ctx={ctx} />
    : section === "settings" ? <SettingsAdmin ctx={ctx} />
    : section === "brands" ? <Brands ctx={ctx} />
    : section === "prospects" ? <Prospects />
    : <Overview ctx={ctx} />;
  const active = section === "new" ? "workspaces" : section;
  return (
    <div className="portal min-h-dvh bg-[#f8f6f0] text-[#0E1014]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[256px] flex-col overflow-y-auto px-5 pb-6 pt-8 text-white lg:flex" style={{ background: FOREST }} aria-label="Forma Control">
        <a href={link("")} className="block px-2"><span className="serif block text-[34px] leading-none tracking-[-0.03em]">forma<span className="text-[#C3C9FF]">.</span></span><span className="mt-1.5 block text-[15px] text-white/75">Control</span></a>
        <nav className="mt-10 flex flex-col gap-1">
          {NAV.map(([id, label, ic]) => (
            <a key={id} href={link(id)} aria-current={active === id ? "page" : undefined} className={cx("flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[14.5px] transition-colors", active === id ? "bg-white/12 text-white" : "text-white/72 hover:bg-white/6 hover:text-white")}>
              <Icon name={ic} size={18} /> {label}
            </a>
          ))}
        </nav>
        <div className="mt-auto border-t border-white/10 px-2 pt-4 text-[12.5px] text-white/60">
          <span className="block text-white/85">{snap.me.email}</span>{snap.me.staff === "admin" ? "Super admin" : "Operator"}{snap.mode === "demo" ? " · demo data" : ""}
        </div>
      </aside>
      <div className="min-w-0 lg:pl-[256px]">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 px-4 text-white lg:hidden" style={{ background: FOREST }}>
          <span className="serif text-[24px]">forma<span className="text-[#C3C9FF]">.</span></span><span className="text-[13px] text-white/70">Control</span>
          <select className="ml-auto h-9 rounded-lg bg-white/10 px-2 text-[13px]" value={active} onChange={(e) => (location.hash = link(e.target.value))} aria-label="Section">{NAV.map(([id, label]) => <option key={id} value={id} className="text-ink">{label}</option>)}</select>
        </header>
        <main className="mx-auto max-w-[1240px] px-4 pb-28 pt-8 [overflow-wrap:break-word] [&_.grid>*]:min-w-0 sm:px-8 lg:px-10" key={`${section}-${id}-${tab}`}><div className="anim-rise">{page}</div></main>
      </div>
      <DemoBar />
    </div>
  );
}

interface AdminCtx { snap: Snapshot; link: (p: string) => string }

function Unauthorized() {
  return (
    <div className="portal grid min-h-dvh place-items-center bg-[#f8f6f0] px-6 text-center" data-testid="unauthorized">
      <div className="max-w-md"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#f0efe8]"><Icon name="lock" size={24} /></span>
        <p className="serif mt-5 text-[32px] leading-tight">Forma Control is for the Forma team.</p>
        <p className="mt-3 text-[15px] text-ink/60">Your account doesn't have access. If you're a customer, your workspace is here:</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <a href="#/workspace" className="inline-block rounded-full bg-[#1B1E25] px-5 py-2.5 text-[14px] text-white">Open my workspace</a>
          <button data-testid="switch-account" onClick={async () => { const s = loadSession(); if (s) await signOut(s); location.reload(); }} className="rounded-full border border-[#d9d6cb] px-5 py-2.5 text-[14px]">Sign in with another e-mail</button>
        </div></div>
    </div>
  );
}

// ───────────── shared bits ─────────────
function Head({ eyebrow, title, sub, action }: { eyebrow?: string; title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="relative flex flex-wrap items-start gap-4">
      <div className="min-w-0 flex-1">{eyebrow && <p className="text-[14px] font-medium text-ink/70">{eyebrow}</p>}<h1 className="serif mt-1 text-[32px] leading-[1.08] sm:text-[44px]">{title}</h1>{sub && <p className="mt-2 text-[15.5px] text-ink/60">{sub}</p>}</div>
      {action}
    </div>
  );
}
const Btn = ({ children, onClick, kind = "dark", type = "button", disabled, className, ...rest }: { children: ReactNode; onClick?: () => void; kind?: "dark" | "line" | "ghost" | "bad"; type?: "button" | "submit"; disabled?: boolean; className?: string; "data-testid"?: string }) => (
  <button type={type} onClick={onClick} disabled={disabled} {...rest} className={cx("inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[14px] font-medium transition-colors disabled:opacity-40", kind === "dark" ? "bg-[#0E1014] text-white hover:bg-[#2b3b25]" : kind === "line" ? "border border-[#d9d6cb] bg-white hover:border-[#3F4CF2]" : kind === "bad" ? "text-[#a33a2c] hover:bg-[#f6e4e0]" : "text-ink/70 hover:bg-[#f0efe8]", className)}>{children}</button>
);
const Pill = ({ children, tone = "neutral" }: { children: ReactNode; tone?: "good" | "warn" | "bad" | "neutral" }) => (
  <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12.5px]", tone === "good" ? "bg-[#E6E8FF] text-[#2B35C2]" : tone === "warn" ? "bg-[#f6eedc] text-[#7a5a17]" : tone === "bad" ? "bg-[#f6e4e0] text-[#a33a2c]" : "border border-[#dedbd0] text-ink/65")}>
    {tone === "good" && <span className="h-1.5 w-1.5 rounded-full bg-[#5f9a3a]" />}{children}
  </span>
);
const statusTone = (s: string) => (s === "active" || s === "paid" ? "good" : s === "paused" || s === "invoiced" || s === "scheduled" ? "warn" : s === "suspended" || s === "overdue" ? "bad" : "neutral") as "good" | "warn" | "bad" | "neutral";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");
const inputCls = "h-11 w-full rounded-xl border border-[#dedbd0] bg-white px-3.5 text-[14px] outline-none focus:border-[#3F4CF2]";
function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block"><span className="mb-1.5 block text-[13px] text-ink/65">{label}</span>{children}{hint && <span className="mt-1 block text-[12px] text-ink/45">{hint}</span>}</label>;
}
function Card({ children, className }: { children: ReactNode; className?: string }) { return <section className={cx("rounded-3xl border border-[#e4e1d6] bg-[#fcfbf7]", className)}>{children}</section>; }
function AgentChips({ ctx, orgId }: { ctx: AdminCtx; orgId: string }) {
  const ents = ctx.snap.entitlements[orgId] ?? [];
  const shown = ents.slice(0, 3);
  return (
    <span className="flex items-center gap-1.5">
      {shown.map((e) => { const a = ctx.snap.catalog.find((c) => c.id === e.agentId); return <span key={e.agentId} title={`${a?.name} · ${e.status}`} className={cx("grid h-8 w-8 place-items-center rounded-lg", e.status === "active" ? "bg-[#ECEEFF] text-[#3F4CF2]" : "bg-[#f0efe8] text-ink/40")}><Icon name={(a?.icon ?? "sparkle") as IconName} size={16} /></span>; })}
      {ents.length > 3 && <span className="text-[13px] text-ink/55">+{ents.length - 3}</span>}
      {!ents.length && <span className="text-[13px] text-ink/40">—</span>}
    </span>
  );
}
function initials(name: string) { return name.split(/\s+/).filter((w) => /^[A-ZÀ-Ú]/.test(w)).slice(0, 2).map((w) => w[0]).join("") || name.slice(0, 2).toUpperCase(); }
function useAsync() {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [ok, setOk] = useState("");
  const run = async (fn: () => Promise<unknown>, okMsg?: string) => { setBusy(true); setErr(""); setOk(""); try { await fn(); if (okMsg) setOk(okMsg); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } };
  return { busy, err, ok, run };
}

// ───────────── overview ─────────────
function Overview({ ctx }: { ctx: AdminCtx }) {
  const { snap, link } = ctx;
  const { actions } = usePortal();
  const [range, setRange] = useState(30);
  const [tab, setTab] = useState<"workspaces" | "agents" | "usage" | "billing" | "sales funnel">("workspaces");
  const since = new Date(Date.now() - range * 86_400_000).toISOString();
  const orgs = snap.orgs;
  const activeCount = orgs.reduce((n, o) => n + activeAgents(snap, o.id).length, 0);
  const mrr = mrrByCurrency(snap);
  const c = costs(snap, { sinceDays: range });
  const newOrgs = orgs.filter((o) => o.createdAt >= since).length;
  const attention = orgs.filter((o) => needsAttention(snap, o));
  const pending = snap.requests.filter((r) => r.status === "pending");
  const metric = (ic: IconName, value: string, label: string, note?: string, testid?: string) => (
    <div className="flex items-center gap-4 rounded-2xl border border-[#e4e1d6] bg-[#fcfbf7] px-5 py-4" data-testid={testid}>
      <span className="grid h-11 w-11 shrink-0 place-items-center text-ink/60"><Icon name={ic} size={24} /></span>
      <span className="min-w-0 flex-1"><span className="tnum block truncate text-[24px] font-semibold tracking-[-0.02em]">{value}</span><span className="block text-[13.5px] text-ink/60">{label}</span></span>
      {note && <span className="shrink-0 self-start rounded-full bg-[#E6E8FF] px-2 py-0.5 text-[11.5px] text-[#2B35C2]">{note}</span>}
    </div>
  );
  return (
    <>
      <div className="relative">
        <Wave className="absolute -top-6 right-40 hidden h-[130px] w-[420px] text-[#8F98FF] opacity-60 xl:block" />
        <Head eyebrow="Admin Portal" title="Manage your customers and agents." sub="Activate agents, control plans and monitor usage across all workspaces."
          action={<a href={link("new")} className="relative inline-flex items-center gap-2 rounded-xl bg-[#0E1014] px-4 py-3 text-[14px] font-medium text-white" data-testid="add-workspace"><Icon name="plus" size={17} /> Add workspace</a>} />
      </div>
      <div className="mt-6 flex justify-end">
        <div className="inline-flex rounded-xl border border-[#e4e1d6] bg-white p-1" role="group" aria-label="Date range">
          {[30, 90, 365].map((d) => <button key={d} onClick={() => setRange(d)} aria-pressed={range === d} className={cx("rounded-lg px-3 py-1.5 text-[13px]", range === d ? "bg-[#E6E8FF] font-medium text-[#2B35C2]" : "text-ink/60")}>{d === 365 ? "12 months" : `${d} days`}</button>)}
        </div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="admin-metrics">
        {metric("building", String(orgs.length), "Workspaces", newOrgs ? `+${newOrgs} in period` : undefined, "m-workspaces")}
        {metric("layers", String(activeCount), "Active agents")}
        {metric("chart", fmtMoney(mrr), "Total MRR")}
        {metric("cpu", fmtMoney(c.measured, 0), `AI & infrastructure cost (${range === 365 ? "12m" : `${range}d`})`, Object.keys(c.estimated).length ? `+${fmtMoney(c.estimated, 0)} est.` : undefined)}
        {metric("coins", grossMargin(snap, mrr, c.measured, c.estimated, range), fxRate() ? "Estimated gross margin" : "Gross margin — set USD→BRL rate in Settings")}
        {metric("alert", String(attention.length), "Workspaces requiring attention")}
        {metric("inbox", String(pending.length), "Pending activation requests")}
      </div>
      <p className="mt-2 text-[12.5px] text-ink/55">Gross margin = (contracted monthly fees − measured attributable API and infrastructure costs) ÷ fees. Excludes staff, taxes and implementation. Customers without measured cost count as unknown, not zero. Risk signals are recorded facts, not cancellation predictions.</p>

      {pending.length > 0 && (
        <Card className="mt-6 p-5" >
          <h2 className="text-[15px] font-semibold">Activation requests</h2>
          <ul className="mt-3 divide-y divide-[#ecebe3]" data-testid="requests">
            {pending.map((r) => { const o = orgs.find((x) => x.id === r.orgId); const a = snap.catalog.find((x) => x.id === r.agentId); return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1 basis-[260px] text-[14px]"><b className="font-medium">{o?.name}</b> wants <b className="font-medium">{a?.name}</b>{r.message && <span className="block text-[13px] text-ink/55">“{r.message}”</span>}<span className="block text-[12px] text-ink/45">{fmtDT(r.createdAt || new Date().toISOString())}{a?.availability === "coming_soon" ? " · not available yet — approve when it ships" : ""}</span></span>
                <Btn kind="line" disabled={a?.availability === "coming_soon"} onClick={() => actions.decideRequest(r.id, true)} data-testid="approve-request">Approve & activate</Btn>
                <Btn kind="ghost" onClick={() => actions.decideRequest(r.id, false)}>Decline</Btn>
              </li>); })}
          </ul>
        </Card>
      )}

      <div className="mt-6 inline-flex gap-1 rounded-xl bg-[#f0efe8] p-1" role="tablist">
        {(["workspaces", "agents", "usage", "billing", "sales funnel"] as const).map((x) => <button key={x} role="tab" aria-selected={tab === x} onClick={() => setTab(x)} className={cx("rounded-lg px-4 py-2 text-[14px]", tab === x ? "bg-[#E1E4FF] font-medium text-[#2B35C2]" : "text-ink/65")}>{cap(x)}</button>)}
      </div>
      <Card className="mt-3 overflow-x-auto">
        {tab === "sales funnel" ? <SiteAssistantFunnel days={range} /> : tab === "workspaces" ? <WorkspaceTable ctx={ctx} orgs={orgs} /> : tab === "agents" ? <AgentTable ctx={ctx} /> : tab === "usage" ? <UsageTable ctx={ctx} days={range} /> : <BillingTable ctx={ctx} records={snap.billing.slice(0, 12)} />}
      </Card>
    </>
  );
}

// ───────────── prospects (sign-ups and contacts from agentsbyforma.com) ─────────────
type Prospect = { id: string; created_at: string; kind: "signup" | "contact"; name: string; email: string; whatsapp: string | null; company: string | null; segment: string | null; website: string | null; topic: string | null; message: string | null; agents: string[]; lang: string | null; status: string; notes: string | null };
const P_STATUS = ["new", "contacted", "qualified", "won", "lost", "archived"] as const;
// Brand protection (Ivo) across clients: who needs attention, one click into each client's queue.
interface BrandRow { workspace_id: string; name: string; brand: string | null; website: string | null; assets: number; pending: number; open_cases: number; removed: number; last_scan: string | null; failed_scans_7d: number; auto_scan: boolean; frequency: string }
function Brands({ ctx }: { ctx: AdminCtx }) {
  const [rows, setRows] = useState<BrandRow[] | null>(null);
  const [err, setErr] = useState(""); const [q, setQ] = useState("");
  const api = useMemo(() => { const s = loadSession(); return s ? new Api(s, saveSession) : null; }, []);
  useEffect(() => { if (!api) { setErr("Entre com a sua conta para ver os dados reais (não disponível na demonstração)."); return; } api.rpc<BrandRow[]>("rights_agency_overview", {}).then(setRows).catch((e) => setErr(e instanceof Error ? e.message : String(e))); }, [api]);
  const list = (rows ?? []).filter((r) => !q || [r.name, r.brand, r.website].some((v) => v?.toLowerCase().includes(q.toLowerCase())));
  const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }) : "nunca");
  const total = (rows ?? []).reduce((n, r) => n + r.pending, 0);
  return (
    <div data-testid="brands">
      <Head eyebrow="Ivo" title="Proteção de marca" sub={rows ? `${rows.length} ${rows.length === 1 ? "cliente" : "clientes"} · ${total} ${total === 1 ? "ocorrência aguardando" : "ocorrências aguardando"} revisão` : "Clientes com o Ivo ativo."}
        action={<a href={ctx.link("new")} className="inline-flex h-11 items-center gap-2 rounded-full bg-[#0E1014] px-5 text-[14.5px] font-medium text-white"><Icon name="plus" size={16} /> Novo cliente</a>} />
      {err && <p className="mt-6 rounded-2xl border border-[#e7c3ba] bg-[#f6e4e0] px-4 py-3 text-[14px] text-[#a33a2c]">{err}</p>}
      {rows && rows.length > 6 && <input className="mt-6 h-11 w-full max-w-sm rounded-xl border border-[#e4e1d6] bg-white px-3.5 text-[14.5px]" placeholder="Buscar cliente…" value={q} onChange={(e) => setQ(e.target.value)} />}
      {rows && !rows.length && <Card className="mt-6 p-8 text-center text-[15px] text-ink/60">Nenhum cliente com o Ivo ativo. Crie um workspace e ative o agente Rights.</Card>}
      {list.length > 0 && <Card className="mt-6 overflow-hidden">
        <ul className="divide-y divide-[#e4e1d6]">{list.map((r) => (
          <li key={r.workspace_id} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4" data-testid="brand-row">
            <div className="min-w-0 flex-1 basis-[220px]"><b className="block truncate text-[16px] font-medium">{r.brand || r.name}</b><span className="block truncate text-[13px] text-ink/55">{r.brand && r.brand !== r.name ? `${r.name} · ` : ""}{r.website ? r.website.replace(/^https?:\/\//, "") : "site não informado"}</span></div>
            <dl className="flex flex-wrap gap-x-6 gap-y-2 text-[13px]">
              <div><dd className={cx("text-[20px] font-medium tabular-nums", r.pending > 0 && "text-[#3F4CF2]")}>{r.pending}</dd><dt className="text-ink/55">para revisar</dt></div>
              <div><dd className="text-[20px] font-medium tabular-nums">{r.open_cases}</dd><dt className="text-ink/55">casos abertos</dt></div>
              <div><dd className="text-[20px] font-medium tabular-nums">{r.removed}</dd><dt className="text-ink/55">removidos</dt></div>
              <div><dd className="text-[20px] font-medium tabular-nums">{r.assets}</dd><dt className="text-ink/55">referências</dt></div>
              <div><dd className="pt-1 text-[14px] font-medium">{day(r.last_scan)}{r.failed_scans_7d > 0 && <span className="ml-1 text-[#a33a2c]">· {r.failed_scans_7d} com falha</span>}</dd><dt className="text-ink/55">última varredura · {r.auto_scan ? (r.frequency === "daily" ? "diária" : "semanal") : "manual"}</dt></div>
            </dl>
            <div className="flex shrink-0 gap-2">
              <a href={`#/rights/${r.workspace_id}/${r.assets ? "revisao" : "marca"}`} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#0E1014] px-4 text-[14px] font-medium text-white" data-testid="brand-open">{r.assets ? "Revisar" : "Configurar marca"} <Icon name="arrowRight" size={15} /></a>
              {r.assets > 0 && <a href={`#/rights/${r.workspace_id}/marca`} className="inline-flex h-10 items-center rounded-full border border-[#dedbd0] px-4 text-[14px]">Marca</a>}
            </div>
          </li>))}</ul>
      </Card>}
    </div>
  );
}

function Prospects() {
  const [rows, setRows] = useState<Prospect[] | null>(null);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState<string>("open");
  const [open, setOpen] = useState<string | null>(null);
  const api = useMemo(() => { const s = loadSession(); return s ? new Api(s, saveSession) : null; }, []);
  const load = () => { if (!api) { setErr("Sign in to see live data (not available in the demo)."); return; } api.rpc<Prospect[]>("list_prospects", { p_status: null }).then(setRows).catch((e) => setErr(e instanceof Error ? e.message : String(e))); };
  useEffect(load, [api]);
  const save = async (id: string, status: string, notes: string | null) => {
    if (!api) return;
    try { await api.rpc("update_prospect", { p_id: id, p_status: status, p_notes: notes }); setRows((r) => r && r.map((x) => (x.id === id ? { ...x, status, notes } : x))); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const shown = (rows ?? []).filter((r) => filter === "all" ? true : filter === "open" ? !["won", "lost", "archived"].includes(r.status) : r.status === filter);
  const count = (st: string) => (rows ?? []).filter((r) => r.status === st).length;
  return (
    <>
      <Head eyebrow="Pipeline" title="Prospects" sub="Sign-ups and contact messages from agentsbyforma.com. Nothing here is a customer until a workspace is created." />
      <div className="mt-6 flex flex-wrap gap-1 rounded-xl bg-[#f0efe8] p-1" role="tablist" data-testid="prospect-filter">
        {["open", ...P_STATUS, "all"].map((x) => <button key={x} role="tab" aria-selected={filter === x} onClick={() => setFilter(x)} className={cx("rounded-lg px-3.5 py-2 text-[13.5px]", filter === x ? "bg-[#E1E4FF] font-medium text-[#2B35C2]" : "text-ink/65")}>{cap(x)}{P_STATUS.includes(x as typeof P_STATUS[number]) && rows ? ` · ${count(x)}` : ""}</button>)}
      </div>
      <Card className="mt-3 overflow-x-auto">
        {err ? <p className="p-5 text-[14px] text-ink/60">{err}</p> : !rows ? <p className="p-5 text-[14px] text-ink/55">Loading…</p> : !shown.length ? <p className="p-5 text-[14px] text-ink/55" data-testid="prospects-empty">No prospects here yet.</p> : (
          <ul className="divide-y divide-[#ecebe3]" data-testid="prospects">
            {shown.map((r) => (
              <li key={r.id} className="px-5 py-4">
                <button className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 text-left" onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id}>
                  <span className="min-w-0 flex-1 basis-[240px]"><b className="font-medium">{r.name}</b>{r.company && <span className="text-ink/60"> · {r.company}</span>}<span className="block text-[12.5px] text-ink/50">{fmtDT(r.created_at)} · {r.kind === "signup" ? "Sign-up" : "Contact"}{r.lang ? ` · ${r.lang.toUpperCase()}` : ""}</span></span>
                  {r.agents.length > 0 && <span className="text-[12.5px] text-ink/60">{r.agents.map((a) => `${a}.`).join(" ")}</span>}
                  <Pill tone={r.status === "new" ? "warn" : r.status === "won" ? "good" : r.status === "lost" ? "bad" : "neutral"}>{r.status}</Pill>
                </button>
                {open === r.id && <ProspectDetail p={r} onSave={save} />}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="mt-2 text-[12.5px] text-ink/55">Only staff can read this list (checked in the database). Prospects agreed to be contacted about their request; don't add them to marketing lists.</p>
    </>
  );
}
function ProspectDetail({ p, onSave }: { p: Prospect; onSave: (id: string, status: string, notes: string | null) => Promise<void> }) {
  const [status, setStatus] = useState(p.status);
  const [notes, setNotes] = useState(p.notes ?? "");
  const row = (k: string, v: ReactNode) => <div className="flex gap-3 py-1"><span className="w-[92px] shrink-0 text-ink/50">{k}</span><span className="min-w-0 flex-1 break-words">{v}</span></div>;
  return (
    <div className="mt-3 grid gap-4 rounded-2xl bg-[#f3f2ec] p-4 text-[13.5px] md:grid-cols-2">
      <div>
        {row("E-mail", <a className="underline" href={`mailto:${p.email}`}>{p.email}</a>)}
        {p.whatsapp && row("WhatsApp", <a className="underline" href={`https://wa.me/${p.whatsapp.replace(/[^0-9]/g, "")}`} target="_blank" rel="noreferrer">{p.whatsapp}</a>)}
        {p.website && row("Website", p.website)}
        {p.segment && row("Segment", p.segment)}
        {p.topic && row("Topic", p.topic)}
        {p.message && row("Message", <span className="whitespace-pre-wrap">{p.message}</span>)}
      </div>
      <div className="flex flex-col gap-2">
        <label className="flex flex-col gap-1 text-[12.5px] text-ink/60">Status<select value={status} onChange={(e) => setStatus(e.target.value)} className="h-10 rounded-lg border border-[#d9d6cb] bg-white px-2 text-[14px] text-ink">{P_STATUS.map((x) => <option key={x} value={x}>{cap(x)}</option>)}</select></label>
        <label className="flex flex-col gap-1 text-[12.5px] text-ink/60">Notes<textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} rows={3} className="rounded-lg border border-[#d9d6cb] bg-white p-2 text-[14px] text-ink" /></label>
        <div><Btn kind="line" onClick={() => onSave(p.id, status, notes || null)} data-testid="save-prospect">Save</Btn></div>
      </div>
    </div>
  );
}

function needsAttention(s: Snapshot, o: Org) {
  return o.status !== "active" || s.integrations.some((i) => i.orgId === o.id && i.status === "error") || s.requests.some((r) => r.orgId === o.id && r.status === "pending") || s.billing.some((b) => b.orgId === o.id && b.status === "overdue") || overBudget(s, o.id);
}
const FX_KEY = "forma-control-fx";
function fxRate(): number | null { try { const v = Number(localStorage.getItem(FX_KEY)); return v > 0 ? v : null; } catch { return null; } }
function grossMargin(s: Snapshot, mrr: Record<string, number>, measured: Record<string, number>, est: Record<string, number>, days: number) {
  const fx = fxRate(); // manual USD→BRL rate set in Settings; no live FX is assumed
  const toBRL = (byCur: Record<string, number>) => { let t = 0; for (const [c, v] of Object.entries(byCur)) { if (c === "BRL") t += v; else if (c === "USD" && fx) t += v * fx; else return null; } return t; };
  const rev = toBRL(mrr), cost = toBRL(Object.fromEntries(Object.keys({ ...measured, ...est }).map((c) => [c, (measured[c] ?? 0) + (est[c] ?? 0)])));
  if (rev === null || cost === null) return "—";
  const monthlyCost = cost * (30 / days);
  return rev ? `${Math.round(((rev - monthlyCost) / rev) * 100)}%` : "—";
}
function overBudget(s: Snapshot, orgId: string) {
  const budget = Number((s.entitlements[orgId] ?? []).reduce((n, e) => n + Number(e.limits?.monthly_cost_budget ?? 0), 0));
  if (!budget) return false;
  const c = costs(s, { orgId, sinceDays: 30 });
  return Object.values({ ...c.measured }).reduce((a, b) => a + b, 0) > budget * 0.8;
}

function WorkspaceTable({ ctx, orgs }: { ctx: AdminCtx; orgs: Org[] }) {
  const { snap, link } = ctx;
  return (
    <table className="w-full min-w-[780px] text-[14px]" data-testid="workspace-table">
      <thead><tr className="border-b border-[#ecebe3] text-left text-[13px] text-ink/55"><th className="px-5 py-3.5 font-normal">Workspace</th><th className="px-3 font-normal">Plan</th><th className="px-3 font-normal">Active agents</th><th className="px-3 font-normal">MRR</th><th className="px-3 font-normal">Usage (30d)</th><th className="px-3 font-normal">Status</th><th className="px-5 font-normal"><span className="sr-only">Actions</span></th></tr></thead>
      <tbody>
        {orgs.map((o) => { const c = costs(snap, { orgId: o.id }); return (
          <tr key={o.id} className="border-b border-[#ecebe3] last:border-0 hover:bg-[#f6f5ef]">
            <td className="px-5 py-3"><a href={link(`workspaces/${o.id}`)} className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-full bg-[#ECEEFF] text-[13px] font-semibold text-[#2B35C2]">{initials(o.name)}</span><span className="font-medium">{o.name}</span></a></td>
            <td className="px-3"><Pill>{o.planName ?? "Custom"}</Pill></td>
            <td className="px-3"><AgentChips ctx={ctx} orgId={o.id} /></td>
            <td className="tnum px-3">{fmtMoney(mrrByCurrency(snap, [o.id]))}</td>
            <td className="tnum px-3">{fmtMoney(c.measured, 0)}{Object.keys(c.estimated).length ? <span className="text-ink/45"> +est.</span> : ""}</td>
            <td className="px-3"><Pill tone={statusTone(o.status)}>{cap(o.status)}</Pill>{needsAttention(snap, o) && o.status === "active" && <span className="ml-2 text-[12px] text-[#7a5a17]">attention</span>}</td>
            <td className="whitespace-nowrap px-5 text-right"><OpenWorkspace orgId={o.id} small /> <a href={link(`workspaces/${o.id}`)} className="ml-1 inline-grid h-8 w-8 place-items-center rounded-lg align-middle text-ink/55 hover:bg-[#ecebe3]" aria-label={`Manage ${o.name}`}><Icon name="more" size={18} /></a></td>
          </tr>); })}
        {!orgs.length && <tr><td colSpan={7} className="px-5 py-10 text-center text-ink/55">No workspaces yet. Add the first one.</td></tr>}
      </tbody>
    </table>
  );
}

function AgentTable({ ctx }: { ctx: AdminCtx }) {
  const { snap } = ctx;
  return (
    <table className="w-full min-w-[640px] text-[14px]">
      <thead><tr className="border-b border-[#ecebe3] text-left text-[13px] text-ink/55"><th className="px-5 py-3.5 font-normal">Agent</th><th className="px-3 font-normal">Availability</th><th className="px-3 font-normal">Health</th><th className="px-3 font-normal">Workspaces</th><th className="px-3 font-normal">Version</th></tr></thead>
      <tbody>{snap.catalog.map((a) => <tr key={a.id} className="border-b border-[#ecebe3] last:border-0"><td className="px-5 py-3"><span className="flex items-center gap-3"><Icon name={a.icon as IconName} size={17} className="text-[#3F4CF2]" />{a.name}</span></td><td className="px-3"><Pill tone={a.availability === "coming_soon" ? "neutral" : "good"}>{cap(a.availability)}</Pill></td><td className="px-3 text-ink/65">{cap(a.health)}</td><td className="tnum px-3">{Object.values(snap.entitlements).filter((es) => es.some((e) => e.agentId === a.id && e.status === "active")).length}</td><td className="px-3 text-ink/55">{a.version}</td></tr>)}</tbody>
    </table>
  );
}

function SiteAssistantFunnel({ days }: { days: number }) {
  const [rows, setRows] = useState<FunnelRow[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    const sess = loadSession();
    if (!sess) { setErr("Sign in to see live data (not available in the demo)."); return; }
    new Api(sess, saveSession).rpc<FunnelRow[]>("widget_stats", { p_client: "leveamesa", p_days: days }).then(setRows).catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [days]);
  return (
    <div className="p-5"><h2 className="text-[15px] font-semibold">Leve à Mesa · site assistant</h2>
      {err ? <p className="mt-3 text-[14px] text-ink/60">{err}</p> : !rows ? <p className="mt-3 text-[14px] text-ink/55">Loading…</p> : <div className="mt-2"><FunnelView rows={rows} days={days} lang="en" /></div>}
    </div>
  );
}

function UsageTable({ ctx, days }: { ctx: AdminCtx; days: number }) {
  const { snap, link } = ctx;
  return (
    <table className="w-full min-w-[760px] text-[14px]" data-testid="usage-table">
      <thead><tr className="border-b border-[#ecebe3] text-left text-[13px] text-ink/55"><th className="px-5 py-3.5 font-normal">Workspace</th><th className="px-3 font-normal">MRR</th><th className="px-3 font-normal">Forma cost · measured</th><th className="px-3 font-normal">Forma cost · estimated</th><th className="px-3 font-normal">Paid by customer</th><th className="px-3 font-normal">Margin</th></tr></thead>
      <tbody>{snap.orgs.map((o) => { const c = costs(snap, { orgId: o.id, sinceDays: days }); const mrr = mrrByCurrency(snap, [o.id]); return (
        <tr key={o.id} className="border-b border-[#ecebe3] last:border-0"><td className="px-5 py-3"><a className="font-medium hover:underline" href={link(`workspaces/${o.id}/usage`)}>{o.name}</a>{overBudget(snap, o.id) && <span className="ml-2"><Pill tone="warn">budget 80%+</Pill></span>}</td>
          <td className="tnum px-3">{fmtMoney(mrr)}</td><td className="tnum px-3">{fmtMoney(c.measured, 2)}</td><td className="tnum px-3 text-ink/60">{fmtMoney(c.estimated, 2)}</td><td className="tnum px-3 text-ink/60">{fmtMoney(c.customerPaid, 2)}</td><td className="tnum px-3">{grossMargin(snap, mrr, c.measured, c.estimated, days)}</td></tr>); })}</tbody>
    </table>
  );
}

function BillingTable({ ctx, records }: { ctx: AdminCtx; records: BillingRecord[] }) {
  const { snap, link } = ctx;
  return (
    <table className="w-full min-w-[760px] text-[14px]" data-testid="billing-table">
      <thead><tr className="border-b border-[#ecebe3] text-left text-[13px] text-ink/55"><th className="px-5 py-3.5 font-normal">Workspace</th><th className="px-3 font-normal">Description</th><th className="px-3 font-normal">Type</th><th className="px-3 font-normal">Amount</th><th className="px-3 font-normal">Status</th><th className="px-3 font-normal">Due / paid</th></tr></thead>
      <tbody>{records.map((b) => <tr key={b.id} className="border-b border-[#ecebe3] last:border-0"><td className="px-5 py-3"><a className="hover:underline" href={link(`workspaces/${b.orgId}/billing`)}>{snap.orgs.find((o) => o.id === b.orgId)?.name ?? "—"}</a></td><td className="px-3">{b.description}</td><td className="px-3 text-ink/60">{cap(b.kind)}</td><td className="tnum px-3">{money(b.amount, b.currency, L, 2)}</td><td className="px-3"><Pill tone={statusTone(b.status)}>{cap(b.status)}</Pill></td><td className="px-3 text-ink/60">{b.paidAt ? fmtDate(b.paidAt) : fmtDate(b.dueDate)}</td></tr>)}
        {!records.length && <tr><td colSpan={6} className="px-5 py-10 text-center text-ink/55">No billing records yet.</td></tr>}</tbody>
    </table>
  );
}

// ───────────── workspaces ─────────────
function Workspaces({ ctx }: { ctx: AdminCtx }) {
  const { snap, link } = ctx;
  const [q, setQ] = useState(""); const [st, setSt] = useState(""); const [agent, setAgent] = useState("");
  const orgs = snap.orgs.filter((o) => (!q || o.name.toLowerCase().includes(q.toLowerCase())) && (!st || (st === "attention" ? needsAttention(snap, o) : o.status === st)) && (!agent || activeAgents(snap, o.id).some((e) => e.agentId === agent)));
  return (
    <>
      <Head title="Workspaces" sub={`${snap.orgs.length} customer workspaces`} action={<a href={link("new")} className="inline-flex items-center gap-2 rounded-xl bg-[#0E1014] px-4 py-3 text-[14px] font-medium text-white"><Icon name="plus" size={17} /> Add workspace</a>} />
      <div className="mt-6 flex flex-wrap gap-2">
        <input className={inputCls + " max-w-xs"} placeholder="Search workspaces" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search workspaces" />
        <select className={inputCls + " w-auto"} value={st} onChange={(e) => setSt(e.target.value)} aria-label="Status"><option value="">All statuses</option><option value="active">Active</option><option value="paused">Paused</option><option value="suspended">Suspended</option><option value="attention">Needs attention</option></select>
        <select className={inputCls + " w-auto"} value={agent} onChange={(e) => setAgent(e.target.value)} aria-label="Agent"><option value="">All agents</option>{snap.catalog.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      </div>
      <Card className="mt-4 overflow-x-auto"><WorkspaceTable ctx={ctx} orgs={orgs} /></Card>
    </>
  );
}

const STEPS = ["Company", "Locale", "Administrator", "Agents", "Pricing", "Limits", "Integrations", "Activate"];

function AddWorkspace({ ctx }: { ctx: AdminCtx }) {
  const { snap, link } = ctx;
  const { actions } = usePortal();
  const [step, setStep] = useState(0);
  const [w, setW] = useState<NewWorkspace>({ name: "", legalName: "", industry: "food", language: "pt-BR", timezone: "America/Sao_Paulo", currency: "BRL", adminEmail: "", agents: [], limits: { monthlyMessages: 2000, monthlyCostBudget: 50 }, integrations: ["csv"], planName: "Custom" });
  const { busy, err, run } = useAsync();
  const set = <K extends keyof NewWorkspace>(k: K, v: NewWorkspace[K]) => setW((x) => ({ ...x, [k]: v }));
  const toggleAgent = (a: CatalogAgent) => set("agents", w.agents.some((x) => x.agentId === a.id) ? w.agents.filter((x) => x.agentId !== a.id) : [...w.agents, { agentId: a.id, setupFee: 0, monthlyFee: 0 }]);
  const valid = [w.name.trim().length >= 2, Boolean(w.timezone), /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(w.adminEmail), true, w.agents.every((a) => a.monthlyFee >= 0 && a.setupFee >= 0), w.limits.monthlyMessages > 0, true, true];
  const activate = () => run(async () => { const id = await actions.createWorkspace(w); location.hash = link(`workspaces/${id}`).replace(/^#/, ""); });
  return (
    <>
      <a href={link("workspaces")} className="inline-flex items-center gap-1.5 text-[13.5px] text-ink/60 hover:text-ink"><Icon name="arrowLeft" size={15} /> Workspaces</a>
      <Head title="Add workspace" sub="Onboard a customer: no new deployment needed. Their workspace is generated from these settings." />
      <ol className="mt-6 flex flex-wrap gap-x-4 gap-y-2 text-[13px]" aria-label="Steps">
        {STEPS.map((s, i) => <li key={s}><button onClick={() => i <= step && setStep(i)} className={cx("flex items-center gap-2", i === step ? "font-medium" : i < step ? "text-[#3F4CF2]" : "text-ink/40")}><span className={cx("grid h-6 w-6 place-items-center rounded-full border text-[11.5px]", i === step ? "border-[#0E1014] bg-[#0E1014] text-white" : i < step ? "border-[#b7c99a] bg-[#E6E8FF]" : "border-[#dedbd0]")}>{i < step ? "✓" : i + 1}</span>{s}</button></li>)}
      </ol>
      <Card className="mt-5 p-6 sm:p-8" >
        <div data-testid={`step-${step}`}>
          {step === 0 && <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Company name"><input className={inputCls} value={w.name} onChange={(e) => set("name", e.target.value)} data-testid="ws-name" /></Field>
            <Field label="Legal name (optional)"><input className={inputCls} value={w.legalName} onChange={(e) => set("legalName", e.target.value)} /></Field>
            <Field label="Industry"><select className={inputCls} value={w.industry} onChange={(e) => set("industry", e.target.value)}>{[["food", "Food & restaurants"], ["retail", "Retail"], ["services", "Services"], ["health", "Health & wellness"], ["brands", "Consumer brands"], ["construction", "Construction"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label="Plan label"><input className={inputCls} value={w.planName} onChange={(e) => set("planName", e.target.value)} /></Field>
          </div>}
          {step === 1 && <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Language"><select className={inputCls} value={w.language} onChange={(e) => set("language", e.target.value as Lang)}><option value="pt-BR">Português (Brasil)</option><option value="en">English</option></select></Field>
            <Field label="Timezone"><select className={inputCls} value={w.timezone} onChange={(e) => set("timezone", e.target.value)}>{["America/Sao_Paulo", "America/Manaus", "America/New_York", "America/Los_Angeles", "Europe/Lisbon", "Europe/London"].map((z) => <option key={z}>{z}</option>)}</select></Field>
            <Field label="Currency"><select className={inputCls} value={w.currency} onChange={(e) => set("currency", e.target.value as Currency)}>{CUR.map((c) => <option key={c}>{c}</option>)}</select></Field>
          </div>}
          {step === 2 && <div className="max-w-md"><Field label="Customer administrator e-mail" hint="They get a secure invitation and become the workspace owner on first sign-in."><input type="email" className={inputCls} value={w.adminEmail} onChange={(e) => set("adminEmail", e.target.value)} data-testid="ws-email" /></Field></div>}
          {step === 3 && <div className="grid gap-3 sm:grid-cols-2" data-testid="agent-picker">
            {snap.catalog.map((a) => { const on = w.agents.some((x) => x.agentId === a.id); const disabled = a.availability === "coming_soon"; return (
              <label key={a.id} className={cx("flex cursor-pointer items-start gap-3 rounded-2xl border p-4", on ? "border-[#3F4CF2] bg-[#eef3e4]" : "border-[#e4e1d6] bg-white", disabled && "cursor-not-allowed opacity-50")}>
                <input type="checkbox" className="mt-1" checked={on} disabled={disabled} onChange={() => toggleAgent(a)} data-testid={`pick-${a.id}`} />
                <span><AgentWord name={a.name} className="text-[22px]" /><span className="block text-[13px] text-ink/60">{a.tagline}</span><span className="mt-1 block text-[12px] text-ink/45">{disabled ? "Coming soon — cannot be activated yet" : cap(a.availability)}</span></span>
              </label>); })}
          </div>}
          {step === 4 && <div className="space-y-3">
            {!w.agents.length && <p className="text-[14px] text-ink/60">No agents selected. You can activate agents later.</p>}
            {w.agents.map((a, i) => { const c = snap.catalog.find((x) => x.id === a.agentId)!; const upd = (k: "setupFee" | "monthlyFee", v: number) => set("agents", w.agents.map((x, j) => (j === i ? { ...x, [k]: v } : x))); return (
              <div key={a.agentId} className="grid items-end gap-3 rounded-2xl border border-[#e4e1d6] bg-white p-4 sm:grid-cols-[1fr_180px_180px]">
                <AgentWord name={c.name} className="text-[22px]" />
                <Field label={`Implementation fee (${w.currency})`}><input type="number" min={0} className={inputCls} value={a.setupFee} onChange={(e) => upd("setupFee", Number(e.target.value))} data-testid={`setup-${a.agentId}`} /></Field>
                <Field label={`Monthly fee (${w.currency})`}><input type="number" min={0} className={inputCls} value={a.monthlyFee} onChange={(e) => upd("monthlyFee", Number(e.target.value))} data-testid={`monthly-${a.agentId}`} /></Field>
              </div>); })}
            <p className="text-[12.5px] text-ink/50">Custom pricing per customer. Billing is managed manually for now (no payment provider connected).</p>
          </div>}
          {step === 5 && <div className="grid max-w-xl gap-4 sm:grid-cols-2">
            <Field label="Monthly WhatsApp messages" hint="Sending stops at this limit."><input type="number" min={0} className={inputCls} value={w.limits.monthlyMessages} onChange={(e) => set("limits", { ...w.limits, monthlyMessages: Number(e.target.value) })} /></Field>
            <Field label="Monthly AI/infra cost budget (USD)" hint="Alert at 80%."><input type="number" min={0} className={inputCls} value={w.limits.monthlyCostBudget} onChange={(e) => set("limits", { ...w.limits, monthlyCostBudget: Number(e.target.value) })} /></Field>
          </div>}
          {step === 6 && <div className="grid gap-3 sm:grid-cols-2">
            {INTEGRATIONS.map((x) => <label key={x.id} className="flex items-start gap-3 rounded-2xl border border-[#e4e1d6] bg-white p-4"><input type="checkbox" className="mt-1" checked={w.integrations.includes(x.id)} onChange={() => set("integrations", w.integrations.includes(x.id) ? w.integrations.filter((y) => y !== x.id) : [...w.integrations, x.id])} /><span><b className="block text-[14px] font-medium">{x.name}</b><span className="text-[12.5px] text-ink/55">{x.description}</span></span></label>)}
          </div>}
          {step === 7 && <dl className="grid gap-3 text-[14px] sm:grid-cols-2" data-testid="review">
            {[["Company", w.name], ["Locale", `${w.language} · ${w.timezone} · ${w.currency}`], ["Administrator", w.adminEmail], ["Agents", w.agents.map((a) => `${snap.catalog.find((c) => c.id === a.agentId)?.name} (${money(a.monthlyFee, w.currency, L)}/mo + ${money(a.setupFee, w.currency, L)} setup)`).join(", ") || "None yet"], ["Limits", `${w.limits.monthlyMessages.toLocaleString()} messages · US$ ${w.limits.monthlyCostBudget} budget`], ["Integrations", w.integrations.map((i) => INTEGRATIONS.find((x) => x.id === i)?.name).join(", ") || "—"]].map(([k, v]) => <div key={k} className="rounded-2xl bg-[#f3f2ec] p-4"><dt className="text-[12.5px] text-ink/55">{k}</dt><dd className="mt-0.5">{v}</dd></div>)}
          </dl>}
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-2">
          {step > 0 && <Btn kind="ghost" onClick={() => setStep(step - 1)}>Back</Btn>}
          {step < STEPS.length - 1 ? <Btn onClick={() => setStep(step + 1)} disabled={!valid[step]} data-testid="next">Continue</Btn> : <Btn onClick={activate} disabled={busy || !valid.every(Boolean)} data-testid="activate">{busy ? "Creating…" : "Activate workspace"}</Btn>}
          {err && <span className="text-[13.5px] text-[#a33a2c]">{err}</span>}
        </div>
      </Card>
    </>
  );
}

const TABS = [["overview", "Overview"], ["users", "Users & permissions"], ["agents", "Subscribed agents"], ["config", "Agent configuration"], ["integrations", "Integrations"], ["usage", "Usage & costs"], ["billing", "Billing"], ["activity", "Activity"]] as const;

/** Do Control para o painel do cliente: garante o acesso de admin da equipe naquele workspace e abre. */
function OpenWorkspace({ orgId, small }: { orgId: string; small?: boolean }) {
  const { actions, demo } = usePortal();
  const [state, setState] = useState<"" | "busy" | "err">("");
  const to = `#/workspace?${demo ? "demo=1&" : ""}org=${orgId}`;
  const go = async (e: { preventDefault(): void; stopPropagation(): void }) => {
    e.preventDefault(); e.stopPropagation(); setState("busy");
    try { await actions.enterWorkspace(orgId); location.hash = to; }
    catch { setState("err"); }
  };
  return <a href={to} onClick={go} aria-busy={state === "busy"} className={cx("shrink-0 rounded-xl border border-[#d9d6cb] bg-white text-[14px] hover:bg-[#f3f2ec]", small ? "px-3 py-1.5 text-[13px]" : "px-4 py-2.5", state === "err" && "border-[#a33a2c] text-[#a33a2c]")} data-testid="open-workspace">{state === "busy" ? "Abrindo…" : state === "err" ? "Não consegui abrir. Tentar de novo" : "Abrir workspace"}</a>;
}

function WorkspaceDetail({ ctx, id, tab }: { ctx: AdminCtx; id: string; tab: string }) {
  const { snap, link } = ctx;
  const { actions, demo } = usePortal();
  const org = snap.orgs.find((o) => o.id === id);
  const { busy, err, ok, run } = useAsync();
  const waCall = useCallback(<T,>(action: string, query?: Record<string, string>, post?: Record<string, unknown>) => actions.whatsapp<T>(id, action, query, post), [actions, id]);
  if (!org) return <p className="text-ink/60">Workspace not found.</p>;
  const ents = snap.entitlements[org.id] ?? [];
  return (
    <>
      <a href={link("workspaces")} className="inline-flex items-center gap-1.5 text-[13.5px] text-ink/60 hover:text-ink"><Icon name="arrowLeft" size={15} /> Workspaces</a>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        {org.logo ? <span className="grid h-14 min-w-14 place-items-center rounded-2xl border border-[#e4e1d6] bg-white px-2"><img src={org.logo} alt="" className="max-h-9 max-w-[140px] object-contain" /></span>
          : <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#ECEEFF] text-[18px] font-semibold text-[#2B35C2]">{initials(org.name)}</span>}
        <div className="min-w-[200px] flex-1"><h1 className="serif text-[30px] leading-tight sm:text-[34px]" data-testid="ws-title">{org.name}</h1><p className="text-[14px] text-ink/60">{org.planName ?? "Custom"} · {org.industry ?? "—"} · {org.language} · {org.currency} · created {fmtDate(org.createdAt)}</p></div>
        <Pill tone={statusTone(org.status)}>{cap(org.status)}</Pill>
        {demo ? <a href={`#/workspace?demo=1&org=${org.id}`} className="rounded-xl border border-[#d9d6cb] bg-white px-4 py-2.5 text-[14px]" data-testid="view-as-customer">View as customer</a>
          : <OpenWorkspace orgId={org.id} />}
        {org.status === "active" ? <Btn kind="bad" onClick={() => run(() => actions.setWorkspaceStatus(org.id, "suspended"), "Workspace suspended")}>Suspend</Btn> : <Btn kind="line" onClick={() => run(() => actions.setWorkspaceStatus(org.id, "active"), "Workspace reactivated")}>Reactivate</Btn>}
      </div>
      {(err || ok) && <p className={cx("mt-3 text-[13.5px]", err ? "text-[#a33a2c]" : "text-[#2B35C2]")} role="status">{err || ok}</p>}
      <nav className="mt-6 flex gap-1 overflow-x-auto border-b border-[#e4e1d6]" aria-label="Workspace sections">
        {TABS.map(([k, l]) => <a key={k} href={link(`workspaces/${org.id}/${k}`)} aria-current={tab === k ? "page" : undefined} className={cx("shrink-0 border-b-2 px-3 py-2.5 text-[14px]", tab === k ? "border-[#0E1014] font-medium" : "border-transparent text-ink/60 hover:text-ink")}>{l}</a>)}
      </nav>
      <div className="mt-6">
        {tab === "users" ? <UsersTab ctx={ctx} org={org} />
          : tab === "agents" ? <AgentsTab ctx={ctx} org={org} busy={busy} run={run} />
          : tab === "config" ? <Card className="p-6"><h2 className="text-[15px] font-semibold">Agent configuration</h2>{ents.length ? ents.map((e) => <div key={e.agentId} className="mt-4 rounded-2xl bg-[#f3f2ec] p-4 text-[13px]"><b className="text-[14px]">{snap.catalog.find((c) => c.id === e.agentId)?.name}</b><pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-ink/70">{JSON.stringify({ config: e.config ?? {}, limits: e.limits ?? {} }, null, 2)}</pre></div>) : <p className="mt-3 text-[14px] text-ink/60">No agents subscribed.</p>}<p className="mt-4 text-[12.5px] text-ink/50">Agent-specific settings (brand voice, sending rules, quiet hours) live inside each agent and are edited there by the customer or with a time-boxed support grant.</p></Card>
          : tab === "integrations" ? <IntegrationsList ctx={ctx} orgId={org.id} />
          : tab === "usage" ? <UsageTab ctx={ctx} org={org} />
          : tab === "billing" ? <BillingTab ctx={ctx} org={org} />
          : tab === "activity" ? <ActivityList ctx={ctx} orgId={org.id} />
          : <div className="grid gap-4 lg:grid-cols-3">
              <Card className="p-6"><p className="text-[13px] text-ink/55">MRR</p><p className="tnum mt-1 text-[26px] font-semibold">{fmtMoney(mrrByCurrency(snap, [org.id]))}</p></Card>
              <Card className="p-6"><p className="text-[13px] text-ink/55">Forma cost · 30 days</p><p className="tnum mt-1 text-[26px] font-semibold">{fmtMoney(costs(snap, { orgId: org.id }).measured, 2)}</p><p className="text-[12px] text-ink/45">measured; estimates in Usage</p></Card>
              <Card className="p-6"><p className="text-[13px] text-ink/55">Active agents</p><div className="mt-2"><AgentChips ctx={ctx} orgId={org.id} /></div></Card>
              {!demo && ents.some((e) => e.agentId === "sales") && <div className="grid gap-4 lg:col-span-3"><Facts ctx={{ lang: "pt-BR" }} call={waCall} /><Battery ctx={{ lang: "pt-BR" }} call={waCall} /></div>}
              <Card className="p-6 lg:col-span-3"><CustomerOutcomes ctx={ctx} orgId={org.id} /></Card>
              <Card className="p-6 lg:col-span-3"><LogoField name={org.name} logo={org.logo} onSave={(d) => actions.setLogo(org.id, d)}
                labels={{ title: "Customer logo", hint: "Shown small at the top of the customer's Workspace and agent apps, with “powered by forma.”.", upload: "Upload logo", replace: "Replace logo", remove: "Remove" }} /></Card>
              <Card className="p-6 lg:col-span-3"><h2 className="text-[15px] font-semibold">Recent activity</h2><ActivityList ctx={ctx} orgId={org.id} limit={6} bare /></Card>
            </div>}
      </div>
    </>
  );
}

/** Customer-level observable outcomes from the Forma Impact Engine (last 30 days), the same numbers the customer sees. */
function CustomerOutcomes({ ctx, orgId }: { ctx: AdminCtx; orgId: string }) {
  const { actions } = usePortal();
  const [imp, setImp] = useState<Impact | null | undefined>(undefined);
  useEffect(() => {
    let alive = true; const to = new Date(); const from = new Date(to.getTime() - 30 * 86_400_000);
    actions.impact(orgId, from.toISOString(), to.toISOString()).then((x) => alive && setImp(x)).catch(() => alive && setImp(null));
    return () => { alive = false; };
  }, [actions, orgId]);
  const name = (id: string) => ctx.snap.catalog.find((c) => c.id === id)?.name ?? id;
  return (
    <div data-testid="customer-outcomes">
      <h2 className="text-[15px] font-semibold">Observable outcomes · last 30 days</h2>
      <p className="text-[12.5px] text-ink/50">Recorded by the Forma Impact Engine. “—” means not available for this customer (not instrumented or integration missing), not zero.</p>
      {imp === undefined ? <p className="mt-3 text-[13.5px] text-ink/55">Loading…</p> : imp === null ? <p className="mt-3 text-[13.5px] text-[#a33a2c]">Couldn't load.</p>
        : !Object.keys(imp.agents).length ? <p className="mt-3 text-[13.5px] text-ink/55">No active agents.</p>
        : <div className="mt-3 grid gap-4 md:grid-cols-2">{Object.entries(imp.agents).map(([id, ag]) => (
          <div key={id} className="rounded-2xl bg-[#f3f2ec] p-4"><b className="text-[14px]">{name(id)}</b>{!ag.ever && <span className="ml-2 text-[12px] text-ink/50">no events recorded yet</span>}
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">{ag.metrics.map((m) => <div key={m.id} className="flex justify-between gap-2"><dt className="min-w-0 truncate text-ink/60">{m.id.replace(/_/g, " ")}</dt><dd className="tnum shrink-0 whitespace-nowrap">{m.value == null ? "—" : m.unit === "money" ? m.value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : m.unit === "percent" ? `${m.value}%` : m.value}</dd></div>)}</dl>
          </div>))}</div>}
    </div>
  );
}

function UsersTab({ ctx, org }: { ctx: AdminCtx; org: Org }) {
  const { snap } = ctx;
  const { actions } = usePortal();
  const [email, setEmail] = useState(""); const [role, setRole] = useState<"owner" | "admin" | "operator" | "viewer">("admin"); const [note, setNote] = useState("");
  const { busy, err, ok, run } = useAsync();
  const members = snap.members[org.id] ?? [];
  const invites = snap.invites.filter((i) => i.orgId === org.id);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="p-6"><h2 className="text-[15px] font-semibold">People</h2>
        {members.length ? <ul className="mt-3 divide-y divide-[#ecebe3]">{members.map((m) => <li key={m.email} className="flex justify-between py-2.5 text-[14px]"><span>{m.email}</span><Pill>{m.role === "owner" || m.role === "admin" ? `Customer ${m.role}` : "Customer member"}</Pill></li>)}</ul>
          : <p className="mt-3 text-[14px] text-ink/60">{org.memberCount ?? 0} members. E-mails of customer users are not shown to Forma staff.</p>}
        {invites.length > 0 && <><h3 className="mt-5 text-[13px] font-medium text-ink/60">Invitations</h3><ul className="mt-2 space-y-1.5 text-[13.5px]">{invites.map((i) => <li key={i.id} className="flex justify-between"><span>{i.email} · {i.role}</span><span className="text-ink/50">{i.acceptedAt ? "accepted" : "pending"}</span></li>)}</ul></>}
      </Card>
      <Card className="p-6"><h2 className="text-[15px] font-semibold">Invite a person</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_170px]"><input type="email" className={inputCls} placeholder="email@company.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="E-mail" />
          <select className={inputCls} value={role} onChange={(e) => setRole(e.target.value as typeof role)} aria-label="Role"><option value="owner">Customer owner</option><option value="admin">Customer administrator</option><option value="operator">Customer member (edit)</option><option value="viewer">Customer member (view)</option></select></div>
        <Btn className="mt-3" disabled={busy || !/\S+@\S+\.\S+/.test(email)} onClick={() => run(async () => { const r = await actions.invite(org.id, email, role); setEmail(""); setNote(r && r.existing ? "Esta pessoa já tem conta: o acesso aparece no próximo login ou ao recarregar o app. Ela recebe um link de entrada, sem precisar trocar a senha." : r && !r.emailed ? "Convite registrado, mas o e-mail não saiu. A pessoa ganha acesso ao entrar com este e-mail." : ""); }, "Invitation sent")}>Send invitation</Btn>
        {(err || ok) && <p className={cx("mt-3 text-[13.5px]", err ? "text-[#a33a2c]" : "text-[#2B35C2]")}>{err || ok}</p>}
        {note && !err && <p className="mt-2 text-[13px] text-ink/65" data-testid="invite-note">{note}</p>}
        <p className="mt-4 text-[12.5px] text-ink/50">Roles: owner/administrator manage people and request agents; members use the active agents. Forma roles (super admin, operator) are set in Settings.</p>
      </Card>
    </div>
  );
}

function AgentsTab({ ctx, org, busy, run }: { ctx: AdminCtx; org: Org; busy: boolean; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const { snap } = ctx;
  const { actions } = usePortal();
  const ents = snap.entitlements[org.id] ?? [];
  const [edit, setEdit] = useState<Record<string, { setupFee: number; monthlyFee: number; currency: Currency }>>({});
  return (
    <div className="grid gap-3" data-testid="ws-agents">
      {snap.catalog.map((a) => {
        const e = ents.find((x) => x.agentId === a.id);
        const p = edit[a.id] ?? { setupFee: e?.setupFee ?? 0, monthlyFee: e?.monthlyFee ?? 0, currency: e?.currency ?? org.currency };
        const setP = (k: keyof typeof p, v: number | Currency) => setEdit({ ...edit, [a.id]: { ...p, [k]: v } });
        const soon = a.availability === "coming_soon";
        const set = (status: EntStatus | null, label: string) => run(() => actions.setAgent(org.id, a.id, status, status === "active" ? p : undefined), label);
        return (
          <Card key={a.id} className="flex flex-wrap items-center gap-4 p-5" >
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#ECEEFF] text-[#3F4CF2]"><Icon name={a.icon as IconName} size={20} /></span>
            <span className="min-w-0 flex-1 basis-[180px]"><AgentWord name={a.name} className="text-[22px]" /><span className="block text-[12.5px] text-ink/55">{cap(a.availability)} · {cap(a.health)}{e && ` · since ${fmtDate(e.activatedAt)}`}</span></span>
            {e ? <Pill tone={statusTone(e.status)}>{cap(e.status)}</Pill> : <Pill>Not subscribed</Pill>}
            <span className="flex flex-wrap items-center gap-2">
              <input type="number" min={0} aria-label={`${a.name} setup fee`} className={inputCls + " !h-9 w-24"} value={p.setupFee} onChange={(x) => setP("setupFee", Number(x.target.value))} disabled={soon} />
              <input type="number" min={0} aria-label={`${a.name} monthly fee`} className={inputCls + " !h-9 w-24"} value={p.monthlyFee} onChange={(x) => setP("monthlyFee", Number(x.target.value))} disabled={soon} data-testid={`fee-${a.id}`} />
              <select aria-label={`${a.name} currency`} className={inputCls + " !h-9 w-20"} value={p.currency} onChange={(x) => setP("currency", x.target.value as Currency)} disabled={soon}>{CUR.map((c) => <option key={c}>{c}</option>)}</select>
            </span>
            <span className="flex gap-1">
              {(!e || e.status !== "active") && <Btn kind="line" disabled={busy || soon} onClick={() => set("active", `${a.name} activated`)} data-testid={`activate-${a.id}`}>{soon ? "Coming soon" : "Activate"}</Btn>}
              {e?.status === "active" && <><Btn kind="line" disabled={busy} onClick={() => set("active", "Pricing saved")}>Save</Btn><Btn kind="ghost" disabled={busy} onClick={() => set("paused", `${a.name} paused`)}>Pause</Btn><Btn kind="bad" disabled={busy} onClick={() => set("suspended", `${a.name} suspended`)} data-testid={`suspend-${a.id}`}>Suspend</Btn></>}
              {e && e.status !== "active" && <Btn kind="ghost" disabled={busy} onClick={() => set(null, `${a.name} removed`)}>Remove</Btn>}
            </span>
          </Card>
        );
      })}
      <p className="text-[12.5px] text-ink/50">Changes apply to the customer's workspace immediately; suspending an agent also cuts its data access in the database.</p>
    </div>
  );
}

function UsageTab({ ctx, org }: { ctx: AdminCtx; org: Org }) {
  const { snap } = ctx;
  const { actions } = usePortal();
  const { busy, err, ok, run } = useAsync();
  const [u, setU] = useState<Omit<UsageEvent, "orgId">>({ kind: "whatsapp", quantity: 0, unit: "messages", cost: 0, currency: "USD", paidBy: "forma", measured: true, at: new Date().toISOString(), agentId: "revenue", note: "" });
  const rows = snap.usage.filter((x) => x.orgId === org.id).slice(0, 40);
  return (
    <div className="grid gap-5">
      <Card className="overflow-x-auto"><UsageTable ctx={{ ...ctx, snap: { ...snap, orgs: [org] } }} days={30} /></Card>
      <Card className="overflow-x-auto"><table className="w-full min-w-[720px] text-[14px]"><thead><tr className="border-b border-[#ecebe3] text-left text-[13px] text-ink/55"><th className="px-5 py-3 font-normal">Date</th><th className="px-3 font-normal">Agent</th><th className="px-3 font-normal">Kind</th><th className="px-3 font-normal">Quantity</th><th className="px-3 font-normal">Cost</th><th className="px-3 font-normal">Paid by</th><th className="px-3 font-normal">Type</th></tr></thead>
        <tbody>{rows.map((x, i) => <tr key={i} className="border-b border-[#ecebe3] last:border-0"><td className="px-5 py-2.5 text-ink/60">{fmtDate(x.at)}</td><td className="px-3">{x.agentId ?? "—"}</td><td className="px-3">{cap(x.kind)}</td><td className="tnum px-3">{x.quantity.toLocaleString()} {x.unit}</td><td className="tnum px-3">{money(x.cost, x.currency, L, 2)}</td><td className="px-3">{x.paidBy === "forma" ? "Forma" : "Customer"}</td><td className="px-3">{x.measured ? <Pill tone="good">Measured</Pill> : <Pill tone="warn">Estimated</Pill>}</td></tr>)}
          {!rows.length && <tr><td colSpan={7} className="px-5 py-8 text-center text-ink/55">No usage recorded yet.</td></tr>}</tbody></table></Card>
      <Card className="p-6"><h2 className="text-[15px] font-semibold">Add a cost entry</h2><p className="mt-1 text-[13px] text-ink/55">For invoices that aren't metered automatically (e.g. a monthly provider bill). Mark allocations as estimated.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <select className={inputCls} value={u.kind} onChange={(e) => setU({ ...u, kind: e.target.value as UsageEvent["kind"] })} aria-label="Kind">{["llm", "whatsapp", "processing", "storage", "third_party", "other"].map((k) => <option key={k} value={k}>{cap(k)}</option>)}</select>
          <input type="number" className={inputCls} value={u.cost} onChange={(e) => setU({ ...u, cost: Number(e.target.value) })} aria-label="Cost" />
          <select className={inputCls} value={u.currency} onChange={(e) => setU({ ...u, currency: e.target.value as Currency })} aria-label="Currency">{CUR.map((c) => <option key={c}>{c}</option>)}</select>
          <select className={inputCls} value={u.paidBy} onChange={(e) => setU({ ...u, paidBy: e.target.value as UsageEvent["paidBy"] })} aria-label="Paid by"><option value="forma">Paid by Forma</option><option value="customer">Paid by customer</option></select>
          <select className={inputCls} value={String(u.measured)} onChange={(e) => setU({ ...u, measured: e.target.value === "true" })} aria-label="Type"><option value="true">Measured</option><option value="false">Estimated / allocated</option></select>
          <Btn disabled={busy || u.cost <= 0} onClick={() => run(() => actions.addUsage(org.id, { ...u, at: new Date().toISOString() }), "Cost recorded")}>Add</Btn>
        </div>
        {(err || ok) && <p className={cx("mt-3 text-[13.5px]", err ? "text-[#a33a2c]" : "text-[#2B35C2]")}>{err || ok}</p>}
      </Card>
    </div>
  );
}

function BillingTab({ ctx, org }: { ctx: AdminCtx; org: Org }) {
  const { snap } = ctx;
  const { actions } = usePortal();
  const { busy, err, ok, run } = useAsync();
  const [b, setB] = useState<Omit<BillingRecord, "id" | "orgId" | "createdAt">>({ kind: "recurring", description: "", amount: 0, currency: org.currency, status: "invoiced" });
  return (
    <div className="grid gap-5">
      <Card className="overflow-x-auto"><BillingTable ctx={ctx} records={snap.billing.filter((x) => x.orgId === org.id)} /></Card>
      <Card className="p-6"><h2 className="text-[15px] font-semibold">Add billing record</h2><p className="mt-1 text-[13px] text-ink/55">Manual billing: implementation fees, monthly fees, customer-paid API costs and payments.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <select className={inputCls} value={b.kind} onChange={(e) => setB({ ...b, kind: e.target.value as BillingRecord["kind"] })} aria-label="Type">{["setup_fee", "recurring", "usage_passthrough", "payment", "credit"].map((k) => <option key={k} value={k}>{cap(k)}</option>)}</select>
          <input className={inputCls + " lg:col-span-2"} placeholder="Description" value={b.description} onChange={(e) => setB({ ...b, description: e.target.value })} aria-label="Description" />
          <input type="number" className={inputCls} value={b.amount} onChange={(e) => setB({ ...b, amount: Number(e.target.value) })} aria-label="Amount" />
          <select className={inputCls} value={b.currency} onChange={(e) => setB({ ...b, currency: e.target.value as Currency })} aria-label="Currency">{CUR.map((c) => <option key={c}>{c}</option>)}</select>
          <select className={inputCls} value={b.status} onChange={(e) => setB({ ...b, status: e.target.value as BillingRecord["status"] })} aria-label="Status">{["scheduled", "invoiced", "paid", "overdue", "void"].map((k) => <option key={k} value={k}>{cap(k)}</option>)}</select>
        </div>
        <Btn className="mt-3" disabled={busy || !b.description || b.amount <= 0} onClick={() => run(async () => { await actions.addBilling(org.id, { ...b, paidAt: b.status === "paid" ? new Date().toISOString() : undefined }); setB({ ...b, description: "", amount: 0 }); }, "Billing record added")}>Add record</Btn>
        {(err || ok) && <p className={cx("mt-3 text-[13.5px]", err ? "text-[#a33a2c]" : "text-[#2B35C2]")}>{err || ok}</p>}
      </Card>
    </div>
  );
}

function IntegrationsList({ ctx, orgId }: { ctx: AdminCtx; orgId: string }) {
  const list = ctx.snap.integrations.filter((i) => i.orgId === orgId);
  return (
    <Card className="overflow-x-auto"><table className="w-full min-w-[600px] text-[14px]"><thead><tr className="border-b border-[#ecebe3] text-left text-[13px] text-ink/55"><th className="px-5 py-3 font-normal">Integration</th><th className="px-3 font-normal">Status</th><th className="px-3 font-normal">Last sync</th><th className="px-3 font-normal">Error</th></tr></thead>
      <tbody>{list.map((i) => <tr key={i.provider} className="border-b border-[#ecebe3] last:border-0"><td className="px-5 py-3">{INTEGRATIONS.find((x) => x.id === i.provider)?.name ?? i.provider}</td><td className="px-3"><Pill tone={i.status === "connected" ? "good" : i.status === "error" ? "bad" : "neutral"}>{cap(i.status)}</Pill></td><td className="px-3 text-ink/60">{fmtDate(i.lastSyncAt)}</td><td className="px-3 text-[#a33a2c]">{i.lastError ?? ""}</td></tr>)}
        {!list.length && <tr><td colSpan={4} className="px-5 py-8 text-center text-ink/55">No integrations configured.</td></tr>}</tbody></table></Card>
  );
}

function ActivityList({ ctx, orgId, limit = 200, bare }: { ctx: AdminCtx; orgId?: string; limit?: number; bare?: boolean }) {
  const [f, setF] = useState("");
  const rows = ctx.snap.audit.filter((a) => (!orgId || a.orgId === orgId) && (!f || a.action.startsWith(f))).slice(0, limit);
  const list = (
    <ul className="divide-y divide-[#ecebe3]" data-testid="activity">{rows.map((a, i) => (
      <li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-1 py-2.5 text-[14px]">
        <span className="tnum w-32 shrink-0 text-[12.5px] text-ink/50">{fmtDT(a.at)}</span>
        <code className="max-w-full rounded bg-[#f0efe8] px-1.5 py-0.5 text-[12.5px]">{a.action}</code>
        <span className="min-w-[160px] flex-1">{a.target}{!orgId && a.orgId && <span className="text-ink/50"> · {ctx.snap.orgs.find((o) => o.id === a.orgId)?.name}</span>}</span>
        <span className="text-[12.5px] text-ink/50">{a.actor}</span>
      </li>))}
      {!rows.length && <li className="py-6 text-center text-ink/55">No activity.</li>}</ul>
  );
  if (bare) return list;
  return <Card className="p-5"><div className="mb-3 flex flex-wrap gap-1">{["", "workspace.", "agent.", "member.", "billing.", "usage.", "integration."].map((p) => <button key={p} onClick={() => setF(p)} aria-pressed={f === p} className={cx("rounded-full px-3 py-1 text-[12.5px]", f === p ? "bg-[#0E1014] text-white" : "bg-[#f0efe8]")}>{p ? cap(p.slice(0, -1)) : "All"}</button>)}</div>{list}</Card>;
}

// ───────────── global pages ─────────────
function Agents({ ctx }: { ctx: AdminCtx }) {
  const { snap } = ctx;
  const { actions } = usePortal();
  const [edit, setEdit] = useState<CatalogAgent | null>(null);
  const { busy, err, ok, run } = useAsync();
  const blank: CatalogAgent = { id: "", name: "", tagline: "", description: "", icon: "sparkle", art: "wave", availability: "coming_soon", health: "not_operational", capabilities: [], requiredIntegrations: [], industries: [], version: "0.1.0", sort: 100 };
  const superAdmin = snap.me.staff === "admin";
  return (
    <>
      <Head title="Agents" sub="The global agent registry. New agents appear in eligible workspaces automatically — never as operational until they are." action={superAdmin ? <Btn onClick={() => setEdit(blank)} data-testid="register-agent"><Icon name="plus" size={16} /> Register agent</Btn> : undefined} />
      <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {snap.catalog.map((a) => { const assigned = Object.entries(snap.entitlements).filter(([, es]) => es.some((e) => e.agentId === a.id && e.status === "active")).length; return (
          <Card key={a.id} className="flex flex-col p-5">
            <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#E6E8FF] text-[#3F4CF2]"><Icon name={a.icon as IconName} size={19} /></span><AgentWord name={a.name} className="text-[26px]" /><span className="ml-auto text-[12px] text-ink/45">v{a.version}</span></div>
            <p className="mt-2 text-[14px] text-ink/65">{a.tagline}</p>
            <dl className="mt-4 grid grid-cols-3 gap-2 text-[12.5px]"><div><dt className="text-ink/50">Availability</dt><dd>{cap(a.availability)}</dd></div><div><dt className="text-ink/50">Health</dt><dd className={a.health === "operational" ? "text-[#2B35C2]" : a.health === "degraded" ? "text-[#7a5a17]" : "text-ink/60"}>{cap(a.health)}</dd></div><div><dt className="text-ink/50">Workspaces</dt><dd>{assigned}</dd></div></dl>
            <p className="mt-3 text-[12.5px] text-ink/50">Needs: {a.requiredIntegrations.join(", ") || "—"}</p>
            {superAdmin && <Btn kind="line" className="mt-4 self-start" onClick={() => setEdit(a)}>Edit</Btn>}
          </Card>); })}
      </div>
      {edit && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-black/25 p-4" role="dialog" aria-modal="true" aria-label="Agent registry" onClick={() => setEdit(null)}>
          <div className="anim-sheet max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-3xl bg-[#fcfbf7] p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="serif text-[24px]">{edit.id && snap.catalog.some((c) => c.id === edit.id) ? `Edit ${edit.name}` : "Register agent"}</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field label="ID (slug)"><input className={inputCls} value={edit.id} onChange={(e) => setEdit({ ...edit, id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} disabled={snap.catalog.some((c) => c.id === edit.id) && edit !== blank} /></Field>
              <Field label="Name"><input className={inputCls} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
              <Field label="Tagline"><input className={inputCls} value={edit.tagline} onChange={(e) => setEdit({ ...edit, tagline: e.target.value })} /></Field>
              <Field label="Availability" hint="Health is reported by the agent, not set here."><select className={inputCls} value={edit.availability} onChange={(e) => setEdit({ ...edit, availability: e.target.value as CatalogAgent["availability"] })}><option value="coming_soon">Coming soon</option><option value="early_access">Early access</option><option value="available">Available</option></select></Field>
              <Field label="Icon"><select className={inputCls} value={edit.icon} onChange={(e) => setEdit({ ...edit, icon: e.target.value })}>{["chart", "headset", "bolt", "layers", "orbs", "eye", "file", "sparkle", "calendar", "chat", "shield"].map((x) => <option key={x}>{x}</option>)}</select></Field>
              <Field label="Illustration"><select className={inputCls} value={edit.art} onChange={(e) => setEdit({ ...edit, art: e.target.value })}>{["wave", "support", "sales", "knowledge", "operations", "rights", "contract"].map((x) => <option key={x}>{x}</option>)}</select></Field>
              <Field label="App URL"><input className={inputCls} value={edit.appUrl ?? ""} onChange={(e) => setEdit({ ...edit, appUrl: e.target.value || undefined })} placeholder="#/conta/{workspace} or https://…" /></Field>
              <Field label="Version"><input className={inputCls} value={edit.version} onChange={(e) => setEdit({ ...edit, version: e.target.value })} /></Field>
              <div className="sm:col-span-2"><Field label="Capabilities (one per line)"><textarea rows={3} className={inputCls + " !h-auto py-2"} value={edit.capabilities.join("\n")} onChange={(e) => setEdit({ ...edit, capabilities: e.target.value.split("\n").filter(Boolean) })} /></Field></div>
              <div className="sm:col-span-2"><Field label="Required integrations (comma separated)"><input className={inputCls} value={edit.requiredIntegrations.join(", ")} onChange={(e) => setEdit({ ...edit, requiredIntegrations: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} /></Field></div>
            </div>
            <div className="mt-5 flex gap-2"><Btn disabled={busy || !/^[a-z][a-z0-9-]{1,40}$/.test(edit.id) || !edit.name || !edit.tagline} onClick={() => run(async () => { await actions.setCatalog(edit); setEdit(null); }, "Registry saved")} data-testid="save-agent">Save</Btn><Btn kind="ghost" onClick={() => setEdit(null)}>Cancel</Btn></div>
            {err && <p className="mt-3 text-[13.5px] text-[#a33a2c]">{err}</p>}
          </div>
        </div>
      )}
      {ok && <p className="mt-4 text-[13.5px] text-[#2B35C2]" role="status">{ok}</p>}
    </>
  );
}

function Billing({ ctx }: { ctx: AdminCtx }) {
  const { snap } = ctx;
  const [st, setSt] = useState("");
  const records = snap.billing.filter((b) => !st || b.status === st);
  const sum = (s: string) => { const out: Record<string, number> = {}; for (const b of snap.billing) if (b.status === s) out[b.currency] = (out[b.currency] ?? 0) + b.amount; return out; };
  return (
    <>
      <Head title="Plans & Billing" sub="Custom implementation and monthly fees per customer, in BRL, USD, EUR or GBP. Managed manually — no payment provider is connected." />
      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[["Total MRR", fmtMoney(mrrByCurrency(snap))], ["Open invoices", fmtMoney(sum("invoiced"))], ["Overdue", fmtMoney(sum("overdue"))]].map(([k, v]) => <Card key={k} className="p-5"><p className="text-[13px] text-ink/55">{k}</p><p className="tnum mt-1 text-[24px] font-semibold">{v}</p></Card>)}
      </div>
      <div className="mt-5 flex gap-1">{["", "scheduled", "invoiced", "paid", "overdue"].map((s) => <button key={s} onClick={() => setSt(s)} aria-pressed={st === s} className={cx("rounded-full px-3 py-1.5 text-[13px]", st === s ? "bg-[#0E1014] text-white" : "bg-[#f0efe8]")}>{s ? cap(s) : "All"}</button>)}</div>
      <Card className="mt-3 overflow-x-auto"><BillingTable ctx={ctx} records={records} /></Card>
      <p className="mt-3 text-[12.5px] text-ink/50">Add records from a workspace's Billing tab. Customer-paid API costs (e.g. WhatsApp billed by Meta to the customer) are tracked as “usage passthrough” or in Usage & Costs as paid by customer.</p>
    </>
  );
}

function Usage({ ctx }: { ctx: AdminCtx }) {
  const { snap } = ctx;
  const [days, setDays] = useState(30);
  const c = costs(snap, { sinceDays: days });
  const byKind = useMemo(() => {
    const since = new Date(Date.now() - days * 86_400_000).toISOString();
    const out: Record<string, Record<string, number>> = {};
    for (const u of snap.usage) if (u.at >= since && u.paidBy === "forma") { out[u.kind] ??= {}; out[u.kind][u.currency] = (out[u.kind][u.currency] ?? 0) + u.cost; }
    return out;
  }, [snap.usage, days]);
  // Unusual spending: last 7 days vs the previous 7 days, per workspace (Forma-paid, measured).
  const spikes = snap.orgs.flatMap((o) => {
    const w1 = costs(snap, { orgId: o.id, sinceDays: 7 }).measured, w2 = costs(snap, { orgId: o.id, sinceDays: 14 }).measured;
    return Object.keys(w1).filter((cur) => { const last = w1[cur], prev = (w2[cur] ?? 0) - last; return prev > 0 && last > prev * 1.5; }).map((cur) => ({ o, cur }));
  });
  return (
    <>
      <Head title="Usage & Costs" sub="What each customer costs Forma to serve, and what they pay. Measured costs and allocations are kept apart." />
      <div className="mt-6 flex justify-end"><div className="inline-flex rounded-xl border border-[#e4e1d6] bg-white p-1">{[7, 30, 90].map((d) => <button key={d} onClick={() => setDays(d)} aria-pressed={days === d} className={cx("rounded-lg px-3 py-1.5 text-[13px]", days === d ? "bg-[#E6E8FF] font-medium text-[#2B35C2]" : "text-ink/60")}>{d} days</button>)}</div></div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[["Forma cost · measured", fmtMoney(c.measured, 2)], ["Forma cost · estimated", fmtMoney(c.estimated, 2)], ["Paid directly by customers", fmtMoney(c.customerPaid, 2)], ["Estimated gross margin", grossMargin(snap, mrrByCurrency(snap), c.measured, c.estimated, days)]].map(([k, v]) => <Card key={k} className="p-5"><p className="text-[13px] text-ink/55">{k}</p><p className="tnum mt-1 text-[22px] font-semibold">{v}</p></Card>)}
      </div>
      {spikes.length > 0 && <Card className="mt-4 border-[#ead9b0] bg-[#fbf5e8] p-5"><b className="text-[14px]">Unusual spending</b><ul className="mt-2 text-[13.5px]">{spikes.map(({ o, cur }) => <li key={o.id + cur}>{o.name}: last 7 days are more than 50% above the previous week ({cur}).</li>)}</ul></Card>}
      <Card className="mt-4 overflow-x-auto"><UsageTable ctx={ctx} days={days} /></Card>
      <Card className="mt-4 p-5"><h2 className="text-[15px] font-semibold">By cost type (Forma-paid)</h2><ul className="mt-3 grid gap-2 sm:grid-cols-3">{Object.entries(byKind).map(([k, v]) => <li key={k} className="flex justify-between rounded-xl bg-[#f3f2ec] px-4 py-3 text-[14px]"><span>{cap(k)}</span><b className="tnum font-medium">{fmtMoney(v, 2)}</b></li>)}</ul></Card>
      <p className="mt-3 text-[12.5px] text-ink/50">Budgets are set per workspace (onboarding, limits). Alerts show at 80%. LLM usage is metered from the AI usage log; WhatsApp from Meta pricing per delivered template; storage and processing are monthly allocations (estimated).</p>
    </>
  );
}

function IntegrationsAdmin({ ctx }: { ctx: AdminCtx }) {
  const { snap, link } = ctx;
  return (
    <>
      <Head title="Integrations" sub="Connection health across all workspaces." />
      <Card className="mt-6 overflow-x-auto"><table className="w-full min-w-[720px] text-[14px]"><thead><tr className="border-b border-[#ecebe3] text-left text-[13px] text-ink/55"><th className="px-5 py-3 font-normal">Workspace</th>{INTEGRATIONS.map((x) => <th key={x.id} className="px-3 font-normal">{x.name}</th>)}</tr></thead>
        <tbody>{snap.orgs.map((o) => <tr key={o.id} className="border-b border-[#ecebe3] last:border-0"><td className="px-5 py-3"><a className="font-medium hover:underline" href={link(`workspaces/${o.id}/integrations`)}>{o.name}</a></td>{INTEGRATIONS.map((x) => { const i = snap.integrations.find((y) => y.orgId === o.id && y.provider === x.id); return <td key={x.id} className="px-3">{i ? <Pill tone={i.status === "connected" ? "good" : i.status === "error" ? "bad" : "neutral"}>{cap(i.status)}</Pill> : <span className="text-ink/30">—</span>}</td>; })}</tr>)}</tbody></table></Card>
      <p className="mt-3 text-[12.5px] text-ink/50">Consumer has no assumed API: it's tracked as a manual file import until an official integration exists.{snap.mode === "demo" ? " Demo statuses are simulated." : ""}</p>
    </>
  );
}

function Activity({ ctx }: { ctx: AdminCtx }) {
  return <><Head title="Activity Log" sub="Append-only record of administrative and operational events." /><div className="mt-6"><ActivityList ctx={ctx} /></div></>;
}

function SettingsAdmin({ ctx }: { ctx: AdminCtx }) {
  const { snap } = ctx;
  const [fx, setFx] = useState(String(fxRate() ?? ""));
  return (
    <>
      <Head title="Settings" />
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <Card className="p-6"><h2 className="text-[15px] font-semibold">Currency conversion for margins</h2><p className="mt-1 text-[13px] text-ink/55">Most AI costs are in USD and fees in BRL. Margins use this manual rate (no live exchange rate is assumed).</p>
          <div className="mt-4 flex gap-2"><Field label="1 USD = BRL"><input type="number" step="0.01" className={inputCls} value={fx} onChange={(e) => setFx(e.target.value)} data-testid="fx" /></Field><Btn className="self-end" onClick={() => { try { localStorage.setItem(FX_KEY, fx); } catch { /* ignore */ } location.reload(); }}>Save</Btn></div></Card>
        <Card className="p-6"><h2 className="text-[15px] font-semibold">Forma roles</h2><ul className="mt-3 space-y-2 text-[14px]"><li><b className="font-medium">Super admin</b> — everything, including the agent registry and limits.</li><li><b className="font-medium">Operator</b> — workspaces, entitlements, pricing, billing, usage.</li><li className="text-ink/55">Neither role reads customer data. Support access needs a time-boxed grant from the customer.</li></ul><p className="mt-3 text-[13px] text-ink/55">You: {snap.me.email} · {snap.me.staff === "admin" ? "Super admin" : "Operator"}</p></Card>
      </div>
    </>
  );
}
