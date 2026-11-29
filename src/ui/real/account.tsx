// Real workspaces ("Conta"): sign-in, workspace list, overview, customers, import and team.
// Same visual language as the main app (sidebar, hero card with the agent line-art, stat cards).
// Data comes from Supabase with the signed-in user's token; RLS isolates each tenant.
// Customer data stays in memory only (never in localStorage) and sending is OFF here: no campaign,
// automation or message can be started from this area.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Lang } from "../../portal/types";
import { LangPill, readLang, saveLang } from "../portal/lang-pill";
import { Face } from "../portal/personas";
import { parseCsv } from "../../domain/csv";
import { autoMapColumns, buildImport, IMPORT_FIELDS, type ImportField, type ImportPreview } from "../../domain/import";
import { baseHealth, monthlyRevenueSplit } from "../../domain/insights";
import { autoMapOrderColumns, buildOrdersImport, ORDER_FIELDS, type OrderField, type OrdersPreview } from "../../domain/orders-import";
import { computeStats, LIFECYCLE_LABEL } from "../../domain/stats";
import type { Customer, Lifecycle, Order } from "../../domain/types";
import { readXlsx } from "../../domain/xlsx";
import { AuthFlow, takeNotice } from "../auth/auth";
import { Api, ApiError, loadSession, signOut, type ImportResult, type Session, type Workspace } from "../../real/supabase";
import { AgentFlow } from "../agent-art";
import { Icon, type IconName } from "../icons";
import { HealthChart, MonthlyChart } from "../insights";
import { greeting } from "../pages/overview";
import { initials } from "../shell";
import { navigate } from "../store";
import { Badge, Button, Callout, cx, fmtBRL, fmtInt, inputCls } from "../ui";
import { PoweredBy } from "../portal/logo";

const BRAND = "#3F4CF2";
const NAV_EN: Record<string, string> = { "Visão geral": "Overview", Clientes: "Customers", Importar: "Import", Equipe: "Team", "Início": "Home" };
const ROLE_LABEL: Record<Workspace["role"], string> = { owner: "Proprietário", admin: "Administrador", operator: "Operador", viewer: "Leitura" };
const CONSENT: Record<Customer["consent"], { label: string; tone: "good" | "neutral" | "bad" }> = {
  opt_in: { label: "Autorizado", tone: "good" }, unknown: { label: "Sem registro", tone: "neutral" }, opt_out: { label: "Descadastrado", tone: "bad" },
};

const friendly = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  if (/only Forma staff/.test(m)) return "Só a equipe da Forma pode criar um espaço de cliente.";
  if (/must sign in once/.test(m)) return "Essa pessoa precisa entrar uma vez com o e-mail dela antes de ser adicionada.";
  if (/only an owner/.test(m)) return "Só um proprietário pode adicionar outro proprietário.";
  if (/not allowed/.test(m)) return "Você não tem permissão para isso neste espaço.";
  if (/rate limit|security purposes/i.test(m)) return "Muitos pedidos de link em pouco tempo. Espere alguns minutos e tente de novo.";
  if (e instanceof ApiError && e.status === 401) return "Sua sessão expirou. Entre de novo.";
  return m;
};

export const maskPhone = (p: string) => p.replace(/^(\+\d{2})(\d{2})(\d+)(\d{4})$/, (_m, c, ddd, mid: string, end) => `${c} (${ddd}) ${"•".repeat(mid.length)}-${end}`);
const fmtPhone = (p: string) => p.replace(/^(\+\d{2})(\d{2})(\d+)(\d{4})$/, "$1 ($2) $3-$4");
const fmtDate = (iso?: string) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString("pt-BR") : "—");

function Logo({ className }: { className?: string }) {
  return <a href="#/conta" className={cx("text-[26px] font-extrabold tracking-[-0.06em]", className)} aria-label="forma. — início">forma<span className="text-sage">.</span></a>;
}

function WsAvatar({ name, size = 32 }: { name: string; size?: number }) {
  return <span className="inline-flex shrink-0 items-center justify-center rounded-lg bg-brand text-[12px] font-semibold text-white" style={{ width: size, height: size }} aria-hidden="true">{initials(name)}</span>;
}

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const on = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", on); window.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", on); window.removeEventListener("keydown", key); };
  }, [open, close]);
  return ref;
}

function RealPill({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-2.5 py-1 text-[12px] text-ink/70", className)} title="Dados reais da empresa. Envio de mensagens desligado.">
      <Icon name="shield" size={13} className="text-brand" /> Dados reais · envio desligado
    </span>
  );
}

// ───────────── Shell ─────────────
const NAV: { id: string; label: string; icon: IconName; write?: boolean; admin?: boolean }[] = [
  { id: "", label: "Visão geral", icon: "chart" },
  { id: "clientes", label: "Clientes", icon: "users" },
  { id: "importar", label: "Importar", icon: "upload", write: true },
  { id: "equipe", label: "Equipe", icon: "user", admin: true },
];

function Switcher({ list, current }: { list: Workspace[]; current?: Workspace }) {
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, useCallback(() => setOpen(false), []));
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-card px-2.5 py-2 text-left hover:border-ink/20" aria-label="Trocar de espaço" aria-expanded={open}>
        {current ? <WsAvatar name={current.name} /> : <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-soft text-ink/50"><Icon name="grid" size={16} /></span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold">{current?.name ?? "Seus espaços"}</span>
          <span className="block truncate text-[11.5px] text-ink/50">{current ? ROLE_LABEL[current.role] : `${list.length} ${list.length === 1 ? "espaço" : "espaços"}`}</span>
        </span>
        <Icon name="chevronDown" size={15} className="text-ink/45" />
      </button>
      {open && (
        <div className="anim-rise absolute left-0 right-0 top-14 z-50 rounded-2xl border border-line bg-card p-1.5 shadow-2xl">
          {list.map((w) => (
            <a key={w.id} href={`#/conta/${w.id}`} onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] hover:bg-soft">
              {w.id === current?.id ? <Icon name="check" size={15} className="text-brand" /> : <span className="w-[15px]" />}<span className="truncate">{w.name}</span>
            </a>
          ))}
          <a href="#/conta" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-[13px] text-ink/70 hover:bg-soft">Ver todos os espaços</a>
          <a href="#/" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-[13px] text-ink/70 hover:bg-soft">Abrir a demonstração</a>
        </div>
      )}
    </div>
  );
}

function UserMenu({ email, onSignOut }: { email?: string; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, useCallback(() => setOpen(false), []));
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-soft text-[12px] font-semibold text-ink/70 hover:bg-sage-soft" aria-label="Sua conta" aria-expanded={open}>
        {(email ?? "?").slice(0, 2).toUpperCase()}
      </button>
      {open && (
        <div className="anim-rise absolute right-0 top-11 z-50 w-64 rounded-2xl border border-line bg-card p-1.5 shadow-2xl">
          <div className="truncate px-3 py-2 text-[12.5px] text-ink/55">{email}</div>
          <button onClick={onSignOut} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] hover:bg-soft"><Icon name="logout" size={15} /> Sair</button>
        </div>
      )}
    </div>
  );
}

function RealShell({ title, list, ws, section, email, onSignOut, children, actions, logo }: {
  title: string; list: Workspace[]; ws?: Workspace; section?: string; email?: string; onSignOut: () => void; children: ReactNode; actions?: ReactNode; logo?: string | null;
}) {
  const nav = ws ? NAV.filter((n) => (!n.write || ws.role !== "viewer") && (!n.admin || ws.role === "owner" || ws.role === "admin")) : [];
  const href = (id: string) => `#/conta/${ws?.id}${id ? `/${id}` : ""}`;
  const [lang, setLang] = useState<Lang>(() => readLang());
  const lbl = (x: string) => (lang === "en" ? NAV_EN[x] ?? x : x);
  return (
    <div className="min-h-dvh" style={{ ["--brand" as string]: BRAND }}>
      <div className="mx-auto flex max-w-[1480px]">
        <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-r border-line px-4 pb-5 pt-6 lg:flex">
          <Logo className="mb-3 px-2" />
          <a href={`#/workspace${ws ? `?org=${ws.id}` : ""}`} data-testid="back-workspace" className="mb-4 flex items-center gap-1.5 px-2 text-[12.5px] text-ink/55 hover:text-ink">← Início da Forma</a>
          {logo && ws && <div className="mb-3 flex flex-col items-start gap-1 px-2" data-testid="org-logo"><img src={logo} alt={`${ws.name} logo`} className="max-h-9 max-w-[180px] object-contain" /><PoweredBy className="text-ink/45" /></div>}
          <Switcher list={list} current={ws} />
          {ws && (
            <nav className="mt-6 flex flex-col gap-0.5" aria-label="Navegação principal">
              {nav.map((n) => {
                const active = section === n.id;
                return (
                  <a key={n.id} href={href(n.id)} aria-current={active ? "page" : undefined} className={cx("flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] transition-colors", active ? "bg-soft font-medium text-ink" : "text-ink/65 hover:bg-soft/70 hover:text-ink")}>
                    <Icon name={n.icon} size={18} className={active ? "text-brand" : undefined} /> <span className="flex-1">{lbl(n.label)}</span>
                  </a>
                );
              })}
            </nav>
          )}
          <div className="mt-auto"><RealPill /></div>
        </aside>
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-paper/90 px-4 backdrop-blur sm:h-16 sm:px-8 lg:border-0 lg:bg-paper/80 lg:px-10">
            <div className="flex min-w-0 items-center gap-2.5">
              {ws ? <a href={`#/workspace${ws ? `?org=${ws.id}` : ""}`} className="flex items-center gap-1 lg:hidden" aria-label="Voltar ao início da Forma" data-testid="back-workspace-mobile"><Icon name="arrowLeft" size={18} className="text-ink/60" /><WsAvatar name={ws.name} size={28} /></a> : <span className="lg:hidden"><Logo className="text-[22px]" /></span>}
              {ws && <Face a="revenue" size={30} className="hidden sm:block" />}<h1 className="truncate text-[17px] font-semibold tracking-[-0.01em] sm:text-[19px]">{title}</h1>
            </div>
            <div className="flex items-center gap-2">{actions}<LangPill lang={lang} set={(l) => { saveLang(l); setLang(l); }} className="hidden sm:flex" /><UserMenu email={email} onSignOut={onSignOut} /></div>
          </header>
          <main id="conteudo" className={cx("px-4 pt-5 sm:px-8 sm:pt-6 lg:px-10 lg:pb-16", ws ? "pb-28" : "pb-16")}>{ws && <RealPill className="mb-4 lg:hidden" />}{children}</main>
        </div>
      </div>
      {ws && (
        <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 backdrop-blur lg:hidden" aria-label="Navegação">
          <div className="mx-auto grid max-w-md px-2 pt-1.5" style={{ gridTemplateColumns: `repeat(${nav.length + 1}, minmax(0, 1fr))` }}>
            <a href={`#/workspace${ws ? `?org=${ws.id}` : ""}`} data-testid="tab-workspace" className="flex flex-col items-center gap-0.5 py-1.5 text-[11px] text-ink/55"><Icon name="home" size={22} /> Início</a>
            {nav.map((n) => (
              <a key={n.id} href={href(n.id)} aria-current={section === n.id ? "page" : undefined} className={cx("flex flex-col items-center gap-0.5 py-1.5 text-[11px]", section === n.id ? "font-semibold text-brand" : "text-ink/55")}>
                <Icon name={n.icon} size={22} /> {lbl(n.label)}
              </a>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}

// ───────────── Entry ─────────────
export function RealAccount({ sub }: { sub: string[] }) {
  const [session, setSession] = useState<Session | null>(loadSession);
  const [notice] = useState(takeNotice);
  const api = useMemo(() => (session ? new Api(session, setSession) : null), [session?.refreshToken]); // eslint-disable-line react-hooks/exhaustive-deps
  const [list, setList] = useState<Workspace[] | null>(null);
  const [staff, setStaff] = useState(false);
  const [err, setErr] = useState("");
  const loadList = useCallback(() => {
    if (!api) return;
    Promise.all([api.workspaces(), api.isStaff()]).then(([w, s]) => { setList(w); setStaff(s); }).catch((e) => setErr(friendly(e)));
  }, [api]);
  useEffect(loadList, [loadList]);
  const out = useCallback(async () => { if (session) await signOut(session); setSession(null); setList(null); navigate("/conta"); }, [session]);
  if (!session || !api) return <AuthFlow notice={notice} />;
  const [wsId, tab = ""] = sub;
  if (err) return <RealShell title="Conta" list={[]} email={session.email} onSignOut={out}><Callout tone="bad">{err}</Callout></RealShell>;
  if (!list) return <RealShell title="Conta" list={[]} email={session.email} onSignOut={out}><Loading /></RealShell>;
  if (!wsId) return <WorkspaceList api={api} list={list} staff={staff} email={session.email} onSignOut={out} onCreated={loadList} />;
  const ws = list.find((w) => w.id === wsId);
  if (!ws) return <RealShell title="Conta" list={list} email={session.email} onSignOut={out}><Callout tone="bad">Este espaço não existe ou você não tem acesso a ele.</Callout></RealShell>;
  return <WorkspaceView key={ws.id} api={api} list={list} ws={ws} tab={tab} email={session.email} onSignOut={out} />;
}

function Loading({ text = "Carregando…" }: { text?: string }) {
  return <div className="flex items-center gap-3 py-10 text-[14px] text-ink/55" role="status"><span className="h-4 w-4 animate-spin rounded-full border-2 border-ink/15 border-t-brand" />{text}</div>;
}

function Hero({ eyebrow, title, children }: { eyebrow: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <section className="relative overflow-hidden rounded-3xl border border-line bg-card px-5 pb-6 pt-6 sm:px-8 sm:pb-8 sm:pt-8">
      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl" aria-hidden="true">
        <AgentFlow className="absolute -right-28 -top-16 h-[360px] w-[640px] opacity-80 max-sm:-right-56 max-sm:opacity-50" />
      </div>
      <div className="relative max-w-[640px]">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-brand">{eyebrow}</div>
        <h2 className="display mt-3 text-[28px] sm:text-[38px]">{title}</h2>
        {children}
      </div>
    </section>
  );
}

// ───────────── Workspaces ─────────────
function WorkspaceList({ api, list, staff, email, onSignOut, onCreated }: { api: Api; list: Workspace[]; staff: boolean; email?: string; onSignOut: () => void; onCreated: () => void }) {
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setErr(""); setBusy(true);
    try { const id = await api.createWorkspace(name); onCreated(); navigate(`/conta/${id}`); } catch (e) { setErr(friendly(e)); } finally { setBusy(false); }
  };
  return (
    <RealShell title="Seus espaços" list={list} email={email} onSignOut={onSignOut}>
      <Hero eyebrow={<><Icon name="shield" size={14} /> Conta Forma</>} title={<>{greeting(new Date())}.<br />{list.length ? "Escolha um espaço para começar." : "Vamos configurar seu primeiro espaço."}</>}>
        <p className="mt-2 text-[15px] text-ink/60">Cada empresa tem o seu espaço, com dados separados e acesso só de quem você autorizar.</p>
      </Hero>
      <ul className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="workspaces">
        {list.map((w) => (
          <li key={w.id}>
            <a href={`#/conta/${w.id}`} className="group flex h-full items-center gap-3.5 rounded-2xl border border-line bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-ink/20 hover:shadow-[0_8px_30px_rgb(0_0_0/.06)]">
              <WsAvatar name={w.name} size={44} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15.5px] font-semibold">{w.name}</span>
                <span className="mt-0.5 block text-[12.5px] text-ink/55">{ROLE_LABEL[w.role]} · envio {w.real_sending ? "ligado" : "desligado"}</span>
              </span>
              <Icon name="chevronRight" size={18} className="text-ink/35 transition-transform group-hover:translate-x-0.5" />
            </a>
          </li>
        ))}
        {staff && (
          <li>
            <form className="flex h-full flex-col rounded-2xl border border-dashed border-ink/20 p-5" onSubmit={(e) => { e.preventDefault(); create(); }}>
              <span className="flex items-center gap-2 text-[14px] font-semibold"><Icon name="plus" size={16} className="text-brand" /> Novo espaço de cliente</span>
              <p className="mt-1 text-[12.5px] text-ink/55">Crie depois do acordo de tratamento de dados (LGPD) assinado.</p>
              <div className="mt-auto flex gap-2 pt-4">
                <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome da empresa" aria-label="Nome da empresa" />
                <Button type="submit" variant="primary" disabled={busy || name.trim().length < 2}>Criar</Button>
              </div>
            </form>
          </li>
        )}
      </ul>
      {!list.length && !staff && <p className="mt-6 max-w-lg text-[14px] text-ink/60">Você ainda não faz parte de nenhum espaço. Peça para quem administra o espaço da sua empresa adicionar o seu e-mail ({email}).</p>}
      {err && <div className="mt-4 max-w-lg"><Callout tone="bad">{err}</Callout></div>}
    </RealShell>
  );
}

const TITLES: Record<string, string> = { "": "Visão geral", clientes: "Clientes", importar: "Importar planilha", equipe: "Equipe" };

function WorkspaceView({ api, list, ws, tab, email, onSignOut }: { api: Api; list: Workspace[]; ws: Workspace; tab: string; email?: string; onSignOut: () => void }) {
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loaded, setLoaded] = useState(0);
  const [err, setErr] = useState("");
  const [locked, setLocked] = useState(false);
  const [logo, setLogo] = useState<string | null>(null);
  useEffect(() => { api.rpc<string | null>("workspace_logo", { p_ws: ws.id }).then(setLogo).catch(() => setLogo(null)); }, [api, ws.id]);
  const [whatsapp, setWhatsapp] = useState<boolean | null>(null);
  useEffect(() => {
    const to = new Date(); const from = new Date(to.getTime() - 30 * 86_400_000);
    api.rpc<{ agents?: { revenue?: { state?: { whatsapp?: boolean } } } }>("workspace_impact", { p_ws: ws.id, p_from: from.toISOString(), p_to: to.toISOString() })
      .then((r) => setWhatsapp(Boolean(r?.agents?.revenue?.state?.whatsapp))).catch(() => setWhatsapp(null));
  }, [api, ws.id]);
  const reload = useCallback(() => {
    setErr("");
    // Entitlement check (UX). The database enforces the same rule on every Revenue table via agent_enabled().
    api.rpc<string>("open_agent", { p_ws: ws.id, p_agent: "revenue" }).then(() => setLocked(false)).catch((e) => { if (/not enabled/i.test(String(e?.message ?? e))) setLocked(true); });
    Promise.all([api.customers(ws.id, setLoaded), api.orders(ws.id)]).then(([c, o]) => { setOrders(o); setCustomers(c); }).catch((e) => setErr(friendly(e)));
  }, [api, ws.id]);
  useEffect(reload, [reload]);
  const canWrite = ws.role !== "viewer";
  const canAdmin = ws.role === "owner" || ws.role === "admin";
  const section = tab === "importar" && !canWrite ? "" : tab === "equipe" && !canAdmin ? "" : tab in TITLES ? tab : "";
  const toImport = () => navigate(`/conta/${ws.id}/importar`);
  const actions = canWrite && section !== "importar" ? <span className="hidden sm:block"><Button variant="primary" size="sm" icon="upload" onClick={toImport}>Importar planilha</Button></span> : undefined;
  return (
    <RealShell title={TITLES[section]} list={list} ws={ws} section={section} email={email} onSignOut={onSignOut} actions={actions} logo={logo}>
      {locked ? <Callout tone="bad">O agente Revenue não está ativo neste workspace. <a className="underline" href={`#/workspace`}>Voltar ao Forma Workspace</a></Callout>
        : err ? <Callout tone="bad">{err}</Callout>
        : !customers ? <Loading text={`Carregando clientes… ${loaded ? fmtInt(loaded) : ""}`} />
        : section === "clientes" ? <CustomerList customers={customers} orders={orders} onImport={canWrite ? toImport : undefined} />
        : section === "importar" ? <ImportHub api={api} wsId={ws.id} customers={customers} orders={orders} onDone={reload} />
        : section === "equipe" ? <Team api={api} ws={ws} />
        : <Overview ws={ws} customers={customers} orders={orders} whatsapp={whatsapp} onImport={canWrite ? toImport : undefined} />}
    </RealShell>
  );
}

function StatCard({ icon, label, value, hint }: { icon: IconName; label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-card px-4 py-4 sm:px-5">
      <Icon name={icon} size={17} className="text-ink/45" />
      <dt className="mt-3 text-[13px] text-ink/60">{label}</dt>
      <dd className="tnum mt-1 text-[26px] font-semibold tracking-[-0.02em]">{value}</dd>
      {hint && <dd className="mt-0.5 text-[12px] text-ink/50">{hint}</dd>}
    </div>
  );
}

function ConsentCard({ customers }: { customers: Customer[] }) {
  const rows = (["opt_in", "unknown", "opt_out"] as const).map((k) => ({ k, n: customers.filter((c) => c.consent === k).length }));
  const total = Math.max(customers.length, 1);
  const color = { opt_in: "#2E7D52", unknown: "#c9c6bb", opt_out: "#b4533f" };
  return (
    <div className="rounded-2xl border border-line bg-card px-4 py-4 sm:px-5">
      <h3 className="text-[14px] font-semibold">Autorização para WhatsApp</h3>
      <p className="mt-0.5 text-[12px] text-ink/55">Campanhas de marketing só podem ir para quem autorizou.</p>
      <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-soft" role="img" aria-label={rows.map((r) => `${CONSENT[r.k].label}: ${r.n}`).join(", ")}>
        {rows.map((r) => r.n > 0 && <span key={r.k} style={{ width: `${(r.n / total) * 100}%`, background: color[r.k] }} className="h-full border-r-2 border-card last:border-0" />)}
      </div>
      <ul className="mt-4 space-y-2.5">
        {rows.map((r) => (
          <li key={r.k} className="flex items-center gap-2.5 text-[13px]">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: color[r.k] }} aria-hidden="true" />
            <span className="flex-1 text-ink/70">{CONSENT[r.k].label}</span>
            <span className="tnum font-medium">{fmtInt(r.n)}</span>
            <span className="tnum w-12 text-right text-ink/50">{Math.round((r.n / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The three things that unlock revenue., each with what it gives — status from real data only. */
function Setup({ customers, hasHistory, whatsapp, onImport, compact }: { customers: number; hasHistory: boolean; whatsapp: boolean | null; onImport?: () => void; compact?: boolean }) {
  const steps: { title: string; gives: string; state: "done" | "todo" | "optional" | "unknown"; action?: ReactNode }[] = [
    { title: "Importe seus clientes", gives: "Sua base organizada em um só lugar, sem duplicados.", state: customers ? "done" : "todo",
      action: !customers && onImport ? <Button size="sm" variant="primary" icon="upload" onClick={onImport}>Importar planilha</Button> : undefined },
    { title: "Traga o histórico de compras", gives: "Mostra quem está sumindo e quem mais compra. Vale a data da última compra na planilha ou o relatório de pedidos.", state: hasHistory ? "done" : "optional",
      action: customers && !hasHistory && onImport ? <Button size="sm" icon="upload" onClick={onImport}>Importar pedidos</Button> : undefined },
    { title: "Conecte o WhatsApp oficial", gives: "Libera as campanhas para trazer clientes de volta. Cada envio só sai com a sua aprovação.", state: whatsapp == null ? "unknown" : whatsapp ? "done" : "todo",
      action: whatsapp === false ? <a href="mailto:contato@agentsbyforma.com?subject=Conectar%20WhatsApp%20oficial" className="text-[13px] font-medium text-brand hover:underline">Pedir à Forma para conectar</a> : undefined },
  ];
  if (compact && steps.every((x) => x.state === "done")) return null;
  const badge = { done: ["Feito", "good"], todo: ["Pendente", "warn"], optional: ["Recomendado", "neutral"], unknown: ["—", "neutral"] } as const;
  return (
    <section className={cx(compact ? "mt-6" : "mt-8")} aria-labelledby="setup" data-testid="revenue-setup">
      <h2 id="setup" className="mb-3 text-[15px] font-semibold">{compact ? "Para aproveitar tudo" : "Como o revenue. funciona"}</h2>
      <ol className="grid gap-3 lg:grid-cols-3">
        {steps.map((x, i) => (
          <li key={x.title} className={cx("flex flex-col gap-2 rounded-2xl border bg-card px-4 py-4 sm:px-5", x.state === "done" ? "border-line" : "border-line")}>
            <div className="flex items-center gap-2.5">
              <span className={cx("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12.5px] font-semibold", x.state === "done" ? "bg-sage-soft text-brand" : "bg-soft text-ink/60")}>{x.state === "done" ? "✓" : i + 1}</span>
              <span className="flex-1 text-[14.5px] font-semibold">{x.title}</span>
              {x.state !== "unknown" && <Badge tone={badge[x.state][1]}>{badge[x.state][0]}</Badge>}
            </div>
            <p className="text-[13px] text-ink/60">{x.gives}</p>
            {x.action && <div className="mt-auto pt-1">{x.action}</div>}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Named lists for "who is slipping away" and "who buys the most". Shown only when the data exists. */
function PeopleList({ title, hint, rows, empty, onImport, testid }: { title: string; hint: string; rows: { id: string; name: string; main: string; sub: string }[]; empty: string; onImport?: () => void; testid: string }) {
  return (
    <section className="rounded-2xl border border-line bg-card px-4 py-4 sm:px-5" data-testid={testid}>
      <h3 className="text-[14px] font-semibold">{title}</h3>
      <p className="mt-0.5 text-[12px] text-ink/55">{hint}</p>
      {rows.length ? (
        <>
          <ul className="mt-3 divide-y divide-line">{rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-2.5 text-[13.5px]">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-soft text-[11.5px] font-semibold text-ink/65">{initials(r.name)}</span>
              <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
              <span className="text-right"><span className="tnum block font-medium">{r.main}</span><span className="tnum block text-[12px] text-ink/50">{r.sub}</span></span>
            </li>))}</ul>
          <a href={location.hash.replace(/\/(importar|equipe)?$/, "").replace(/(#\/conta\/[^/?]+).*/, "$1/clientes")} className="mt-2 inline-flex text-[13px] font-medium text-brand hover:underline">Ver todos os clientes</a>
        </>
      ) : (
        <div className="mt-3 rounded-xl bg-soft px-3.5 py-3 text-[13px] text-ink/65">{empty}{onImport && <> <button onClick={onImport} className="font-medium text-brand hover:underline">Importar agora</button></>}</div>
      )}
    </section>
  );
}

function Overview({ ws, customers, orders, whatsapp, onImport }: { ws: Workspace; customers: Customer[]; orders: Order[]; whatsapp: boolean | null; onImport?: () => void }) {
  const stats = useMemo(() => computeStats(customers, orders, [], new Date()), [customers, orders]);
  const health = useMemo(() => baseHealth(stats.values()), [stats]);
  const months = useMemo(() => monthlyRevenueSplit(orders, new Date(), 6), [orders]);
  const hasMonths = months.some((m) => m.total > 0);
  const values = [...stats.values()];
  const optIn = customers.filter((c) => c.consent === "opt_in").length;
  const spend = values.reduce((n, s) => n + s.lifetimeSpend, 0);
  const atRisk = values.filter((s) => s.lifecycle === "em_risco" || s.lifecycle === "inativo").length;
  const buyers = values.filter((s) => s.totalPurchases > 0).length;
  const byId = new Map(customers.map((c) => [c.id, c]));
  const hasDates = values.some((s) => s.lastPurchase);
  const hasSpend = values.some((s) => s.lifetimeSpend > 0);
  const entries = [...stats.entries()].filter(([id]) => byId.has(id));
  const slipping = hasDates ? entries.filter(([, s]) => s.lifecycle === "em_risco" || s.lifecycle === "inativo")
    .sort(([, a], [, b]) => b.lifetimeSpend - a.lifetimeSpend || (b.daysSinceLastPurchase ?? 0) - (a.daysSinceLastPurchase ?? 0)).slice(0, 5)
    .map(([id, s]) => ({ id, name: byId.get(id)!.name, main: `${fmtInt(s.daysSinceLastPurchase ?? 0)} dias`, sub: s.lifetimeSpend > 0 ? `${fmtBRL(s.lifetimeSpend, 0)} gastos` : "sem compra" })) : [];
  const top = hasSpend ? entries.filter(([, s]) => s.lifetimeSpend > 0).sort(([, a], [, b]) => b.lifetimeSpend - a.lifetimeSpend).slice(0, 5)
    .map(([id, s]) => ({ id, name: byId.get(id)!.name, main: fmtBRL(s.lifetimeSpend, 0), sub: `${fmtInt(s.totalPurchases)} ${s.totalPurchases === 1 ? "compra" : "compras"}` })) : [];
  return (
    <div>
      <Hero eyebrow={<><span className="h-2 w-2 rounded-full bg-[#5f9a6a]" /> {ws.name} · modo análise</>}
        title={customers.length ? <>{greeting(new Date())}.<br />Sua base em um olhar.</> : <>{greeting(new Date())}.<br />Vamos trazer seus clientes?</>}>
        <p className="mt-2 text-[15px] text-ink/60">
          {customers.length ? <>{fmtInt(customers.length)} clientes na base, {fmtInt(atRisk)} esfriando ou inativos. O envio de mensagens está desligado até o WhatsApp oficial estar conectado.</>
            : <>Importe a planilha de clientes do seu sistema de vendas. Se ela trouxer a data da última compra e o valor gasto, você já vê quem está sumindo e quem mais compra.</>}
        </p>
        {onImport && !customers.length && <Button className="mt-6" variant="primary" icon="upload" onClick={onImport}>Importar planilha</Button>}
      </Hero>
      {!customers.length && <Setup customers={0} hasHistory={false} whatsapp={whatsapp} onImport={onImport} />}
      {customers.length > 0 && (
        <>
          <Setup customers={customers.length} hasHistory={hasDates} whatsapp={whatsapp} onImport={onImport} compact />
          <h2 className="mb-3 mt-10 text-[15px] font-semibold">Sua base em números</h2>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="real-stats">
            <StatCard icon="users" label="Clientes na base" value={fmtInt(customers.length)} hint={`${fmtInt(buyers)} com compra registrada`} />
            <StatCard icon="check" label="Autorizaram WhatsApp" value={fmtInt(optIn)} hint={`${Math.round((optIn / customers.length) * 100)}% da base`} />
            <StatCard icon="clock" label="Esfriando ou inativos" value={fmtInt(atRisk)} hint="pela data da última compra" />
            <StatCard icon="coins" label="Gasto registrado" value={fmtBRL(spend, 0)} hint="conforme a planilha" />
          </dl>
          <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
            <PeopleList testid="slipping" title="Quem está sumindo" hint="De 31 a 120 dias sem comprar, começando por quem mais gastou." rows={slipping}
              empty={hasDates ? "Ninguém entre 31 e 120 dias sem comprar agora." : "Para ver quem está sumindo, precisamos da data da última compra: importe o relatório de pedidos ou uma planilha com essa coluna."} onImport={hasDates ? undefined : onImport} />
            <PeopleList testid="top-buyers" title="Quem mais compra" hint="Pelo valor gasto registrado." rows={top}
              empty="Para ver quem mais compra, precisamos do valor gasto: importe o relatório de pedidos ou uma planilha com essa coluna." onImport={onImport} />
            <HealthChart rows={health} />
            {hasMonths ? <MonthlyChart months={months} /> : <ConsentCard customers={customers} />}
            {hasMonths && <ConsentCard customers={customers} />}
            {!hasMonths && onImport && (
              <button onClick={onImport} className="flex items-center gap-4 rounded-2xl border border-dashed border-ink/20 px-5 py-5 text-left hover:border-brand/50 lg:col-span-2">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-brand"><Icon name="chart" size={19} /></span>
                <span><span className="block text-[14px] font-semibold">Veja a receita mês a mês</span><span className="text-[13px] text-ink/60">Importe o relatório de pedidos (Consumer ou outro sistema) para separar clientes novos e recorrentes.</span></span>
              </button>
            )}
          </div>
          {optIn === 0 && <div className="mt-4"><Callout tone="warn">Nenhum cliente com autorização registrada para receber WhatsApp. A análise funciona, mas campanhas de marketing só podem ir para quem autorizou.</Callout></div>}
        </>
      )}
    </div>
  );
}

// ───────────── Customers ─────────────
const LIFECYCLES: Lifecycle[] = ["novo", "ativo", "em_risco", "inativo", "perdido", "sem_compra"];

function CustomerList({ customers, orders, onImport }: { customers: Customer[]; orders: Order[]; onImport?: () => void }) {
  const [q, setQ] = useState("");
  const [life, setLife] = useState<"" | Lifecycle>("");
  const [consent, setConsent] = useState<"" | Customer["consent"]>("");
  const [show, setShow] = useState(false);
  const stats = useMemo(() => computeStats(customers, orders, [], new Date()), [customers, orders]);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase(); const d = n.replace(/\D/g, "");
    return customers
      .filter((c) => (!n || c.name.toLowerCase().includes(n) || (d.length >= 4 && c.phone.includes(d))) && (!life || stats.get(c.id)?.lifecycle === life) && (!consent || c.consent === consent))
      .sort((a, b) => (stats.get(b.id)?.lifetimeSpend ?? 0) - (stats.get(a.id)?.lifetimeSpend ?? 0));
  }, [customers, q, life, consent, stats]);
  if (!customers.length) return <Empty onImport={onImport} />;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={inputCls + " !h-11 !rounded-xl sm:!w-72"} placeholder="Buscar por nome ou telefone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar clientes" />
        <select className={inputCls + " !h-11 !w-auto !rounded-xl"} value={life} onChange={(e) => setLife(e.target.value as Lifecycle)} aria-label="Ciclo"><option value="">Todos os ciclos</option>{LIFECYCLES.map((l) => <option key={l} value={l}>{LIFECYCLE_LABEL[l]}</option>)}</select>
        <select className={inputCls + " !h-11 !w-auto !rounded-xl"} value={consent} onChange={(e) => setConsent(e.target.value as Customer["consent"])} aria-label="Autorização"><option value="">Toda autorização</option>{(["opt_in", "unknown", "opt_out"] as const).map((k) => <option key={k} value={k}>{CONSENT[k].label}</option>)}</select>
        <label className="flex items-center gap-2 px-1 text-[13px] text-ink/60"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Telefones completos</label>
        <span className="tnum ml-auto text-[12.5px] text-ink/50">{fmtInt(list.length)} clientes{list.length > 200 ? " · mostrando 200" : ""}</span>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[720px] text-[13.5px]" data-testid="real-customers">
          <thead><tr className="border-b border-line text-left text-[12.5px] text-ink/50">
            <th className="py-2.5 pr-3 font-normal">Cliente</th><th className="px-3 py-2.5 font-normal">Ciclo</th><th className="px-3 py-2.5 font-normal">Última compra</th><th className="px-3 py-2.5 text-right font-normal">Compras</th><th className="px-3 py-2.5 text-right font-normal">Gasto total</th><th className="py-2.5 pl-3 font-normal">WhatsApp</th>
          </tr></thead>
          <tbody>
            {list.slice(0, 200).map((c) => { const s = stats.get(c.id); return (
              <tr key={c.id} className="border-b border-line">
                <td className="py-3 pr-3"><div className="font-medium">{c.name}</div><div className="tnum text-[12.5px] text-ink/50">{show ? fmtPhone(c.phone) : maskPhone(c.phone)}</div></td>
                <td className="whitespace-nowrap px-3 py-3">{s ? LIFECYCLE_LABEL[s.lifecycle] : "—"}</td>
                <td className="tnum whitespace-nowrap px-3 py-3 text-ink/65">{fmtDate(s?.lastPurchase)}{s?.daysSinceLastPurchase !== undefined ? ` · ${s.daysSinceLastPurchase}d` : ""}</td>
                <td className="tnum px-3 py-3 text-right">{s ? fmtInt(s.totalPurchases) : "—"}</td>
                <td className="tnum whitespace-nowrap px-3 py-3 text-right">{s ? fmtBRL(s.lifetimeSpend, 0) : "—"}</td>
                <td className="py-3 pl-3"><Badge tone={CONSENT[c.consent].tone}>{CONSENT[c.consent].label}</Badge></td>
              </tr>); })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Empty({ onImport }: { onImport?: () => void }) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-dashed border-ink/15 px-6 py-16 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-soft text-brand"><Icon name="users" size={22} /></span>
      <h2 className="mt-4 text-[17px] font-semibold">Nenhum cliente ainda</h2>
      <p className="mt-1 max-w-sm text-[14px] text-ink/60">Importe a planilha exportada do sistema de vendas (Excel ou CSV).</p>
      {onImport && <Button className="mt-5" variant="primary" icon="upload" onClick={onImport}>Importar planilha</Button>}
    </div>
  );
}

// ───────────── Import ─────────────
function Steps({ step }: { step: number }) {
  return (
    <ol className="mb-6 flex flex-wrap gap-x-4 gap-y-2 text-[12.5px]" aria-label="Etapas da importação">
      {["Arquivo", "Colunas", "Validação", "Pronto"].map((l, i) => (
        <li key={l} className={cx("flex items-center gap-1.5", step === i + 1 ? "font-medium text-ink" : step > i + 1 ? "text-brand" : "text-ink/40")}>
          <span className={cx("flex h-5 w-5 items-center justify-center rounded-full border text-[11px]", step === i + 1 ? "border-brand bg-brand text-white" : step > i + 1 ? "border-brand/40 bg-sage-soft" : "border-ink/15")}>{step > i + 1 ? "✓" : i + 1}</span>{l}
        </li>
      ))}
    </ol>
  );
}

function RealImport({ api, wsId, existing, onDone }: { api: Api; wsId: string; existing: Customer[]; onDone: () => void }) {
  const [rows, setRows] = useState<string[][] | null>(null);
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<ImportField[]>([]);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [err, setErr] = useState("");
  const required = IMPORT_FIELDS.filter((f) => f.required).every((f) => mapping.includes(f.field));
  const step = result ? 4 : preview ? 3 : rows ? 2 : 1;
  const load = (r: string[][], name: string) => {
    if (r.length < 2) return setErr("A planilha precisa de um cabeçalho e pelo menos uma linha.");
    setErr(""); setRows(r); setFileName(name); setMapping(autoMapColumns(r[0])); setPreview(null); setResult(null);
  };
  const onFile = async (f: File) => {
    try {
      if (/\.xlsx$/i.test(f.name)) load(await readXlsx(await f.arrayBuffer()), f.name);
      else if (/\.(csv|txt)$/i.test(f.name)) load(parseCsv(await f.text()), f.name);
      else setErr("Formato não suportado. Envie .csv ou .xlsx (Excel).");
    } catch (e) { setErr(`Não consegui ler o arquivo: ${(e as Error).message}`); }
  };
  const run = async () => {
    if (!preview) return;
    setProgress(0); setErr("");
    try { const r = await api.importCustomers(wsId, [...preview.valid, ...preview.updates], setProgress); setResult(r); setRows(null); onDone(); }
    catch (e) { setErr(`A importação parou: ${friendly(e)}. O que já foi enviado ficou salvo; importe o mesmo arquivo de novo, sem risco de duplicar.`); }
    finally { setProgress(null); }
  };
  const total = preview ? preview.valid.length + preview.updates.length : 0;
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        <Steps step={step} />
        {result ? (
          <div className="max-w-xl" data-testid="real-import-done">
            <h2 className="display text-[24px]">Importação concluída</h2>
            <dl className="mt-4 grid grid-cols-3 gap-3">{([["Novos", result.inserted], ["Atualizados", result.updated], ["Ignorados", result.skipped]] as [string, number][]).map(([k, v]) => <div key={k} className="rounded-2xl border border-line bg-card px-4 py-3"><dt className="text-[12px] text-ink/55">{k}</dt><dd className="tnum text-[24px] font-semibold">{fmtInt(v)}</dd></div>)}</dl>
            <p className="mt-3 text-[13px] text-ink/60">Descadastros e autorizações que já existiam foram mantidos. Clientes sem autorização registrada entram para análise, mas não recebem marketing.</p>
            <div className="mt-5 flex gap-2"><Button variant="primary" onClick={() => navigate(`/conta/${wsId}`)}>Ver a análise</Button><Button onClick={() => setResult(null)}>Importar outra</Button></div>
          </div>
        ) : !rows ? (
          <>
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-3xl border border-dashed border-ink/20 bg-card px-6 py-16 text-center transition-colors hover:border-brand/50"
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-soft text-brand"><Icon name="upload" size={22} /></span>
            <span className="mt-4 text-[15.5px] font-medium">Arraste a planilha de clientes ou clique para escolher</span>
            <span className="mt-1 text-[13px] text-ink/55">Excel (.xlsx) ou CSV · nome e telefone são obrigatórios</span>
            <input type="file" accept=".csv,.txt,.xlsx" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          <div className="mt-5 flex items-start gap-3 px-1" data-testid="import-auto-note">
            <Icon name="sparkle" size={20} className="mt-0.5 shrink-0 text-brand" />
            <div><p className="text-[15px] font-semibold">Organização automática</p><p className="mt-0.5 text-[13.5px] text-ink/60">Identificamos as informações, eliminamos duplicidades e atualizamos os cadastros existentes.</p></div>
          </div>
          </>
        ) : !preview ? (
          <div>
            <h2 className="text-[15px] font-semibold">Colunas de “{fileName}” <span className="font-normal text-ink/50">· {fmtInt(rows.length - 1)} linhas</span></h2>
            <p className="mb-4 mt-1 text-[13px] text-ink/55">Reconhecemos as colunas automaticamente. Confira antes de validar.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {rows[0].map((h, i) => (
                <div key={i} className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2.5">
                  <div className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{h || `Coluna ${i + 1}`}</div>
                  <select className={inputCls + " !h-9 !w-44"} value={mapping[i]} aria-label={`Campo para ${h}`} onChange={(e) => setMapping(mapping.map((m, j) => (j === i ? (e.target.value as ImportField) : m)))}>
                    {IMPORT_FIELDS.map((f) => <option key={f.field} value={f.field} disabled={f.field !== "ignorar" && mapping.includes(f.field) && mapping[i] !== f.field}>{f.label}{f.required ? " *" : ""}</option>)}
                  </select>
                </div>
              ))}
            </div>
            {!required && <div className="mt-3"><Callout tone="warn">Associe as colunas obrigatórias: nome e telefone.</Callout></div>}
            <div className="mt-5 flex gap-2"><Button variant="primary" disabled={!required} onClick={() => setPreview(buildImport(rows, mapping, existing, { now: new Date() }))}>Validar dados</Button><Button variant="ghost" onClick={() => setRows(null)}>Escolher outro arquivo</Button></div>
          </div>
        ) : (
          <div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {([["novos clientes", preview.valid.length, ""], ["já existentes (atualizar)", preview.updates.length, ""], ["duplicados na planilha", preview.duplicatesInFile, ""], ["linhas com erro", preview.issues.filter((i) => i.severity === "erro").length, "text-bad"]] as [string, number, string][]).map(([k, v, c]) => <div key={k} className="rounded-2xl border border-line bg-card px-4 py-3"><div className={cx("tnum text-[22px] font-semibold", c)}>{fmtInt(v)}</div><div className="text-[12px] text-ink/55">{k}</div></div>)}
            </div>
            {preview.issues.length > 0 && (
              <div className="mt-4 max-h-72 overflow-y-auto rounded-2xl border border-line bg-card text-[13px]">
                {preview.issues.slice(0, 300).map((is, k) => <div key={k} className="flex items-center gap-3 border-b border-line px-3 py-2 last:border-0"><span className="tnum w-16 shrink-0 text-ink/50">linha {is.row}</span><Badge tone={is.severity === "erro" ? "bad" : "warn"}>{is.severity}</Badge><span>{is.message}</span></div>)}
              </div>
            )}
            {progress !== null && <div className="mt-5 h-2 overflow-hidden rounded-full bg-soft" role="progressbar" aria-valuenow={progress} aria-valuemax={total}><div className="h-full bg-brand transition-all" style={{ width: `${(progress / Math.max(total, 1)) * 100}%` }} /></div>}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Button variant="primary" disabled={progress !== null || !total} onClick={run}>{progress !== null ? `Enviando… ${fmtInt(progress)} de ${fmtInt(total)}` : `Importar ${fmtInt(total)} clientes`}</Button>
              <Button variant="ghost" disabled={progress !== null} onClick={() => setPreview(null)}>Voltar às colunas</Button>
            </div>
          </div>
        )}
        {err && <div className="mt-4"><Callout tone="bad">{err}</Callout></div>}
      </div>
      <aside className="space-y-3">
        <div className="rounded-2xl border border-line bg-card p-5">
          <div className="flex items-center gap-2 text-[13px] font-semibold"><Icon name="shield" size={15} className="text-brand" /> Como protegemos os dados</div>
          <ul className="mt-3 space-y-2 text-[12.5px] text-ink/60">
            <li>A planilha é lida no seu navegador. Só as colunas mapeadas vão para o banco; as marcadas como “Ignorar” não saem do seu computador.</li>
            <li>Os dados ficam no espaço desta empresa e só quem você adicionar tem acesso.</li>
            <li>Uma nova importação nunca desfaz um descadastro.</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}

function ImportHub({ api, wsId, customers, orders, onDone }: { api: Api; wsId: string; customers: Customer[]; orders: Order[]; onDone: () => void }) {
  const [kind, setKind] = useState<"clientes" | "pedidos">("clientes");
  return (
    <div>
      <div className="mb-6 inline-flex rounded-xl border border-line bg-card p-1" role="tablist" aria-label="Tipo de planilha">
        {([["clientes", "Cadastro de clientes", "users"], ["pedidos", "Relatório de pedidos", "list"]] as const).map(([id, label, icon]) => (
          <button key={id} role="tab" aria-selected={kind === id} onClick={() => setKind(id)} className={cx("flex items-center gap-2 rounded-lg px-3.5 py-2 text-[13.5px]", kind === id ? "bg-soft font-medium text-ink" : "text-ink/60 hover:text-ink")}>
            <Icon name={icon} size={15} className={kind === id ? "text-brand" : undefined} /> {label}
          </button>
        ))}
      </div>
      {kind === "clientes" ? <RealImport api={api} wsId={wsId} existing={customers} onDone={onDone} />
        : <RealOrdersImport api={api} wsId={wsId} customers={customers} ordersCount={orders.length} onDone={onDone} />}
    </div>
  );
}

async function readSheet(f: File): Promise<string[][]> {
  if (/\.xlsx$/i.test(f.name)) return readXlsx(await f.arrayBuffer());
  if (/\.(csv|txt)$/i.test(f.name)) return parseCsv(await f.text());
  throw new Error("Formato não suportado. Envie .csv ou .xlsx (Excel).");
}

function RealOrdersImport({ api, wsId, customers, ordersCount, onDone }: { api: Api; wsId: string; customers: Customer[]; ordersCount: number; onDone: () => void }) {
  const [rows, setRows] = useState<string[][] | null>(null);
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<OrderField[]>([]);
  const [preview, setPreview] = useState<OrdersPreview | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [err, setErr] = useState("");
  const required = ORDER_FIELDS.filter((f) => f.required).every((f) => mapping.includes(f.field));
  const step = result ? 4 : preview ? 3 : rows ? 2 : 1;
  const onFile = async (f: File) => {
    try {
      const r = await readSheet(f);
      if (r.length < 2) return setErr("A planilha precisa de um cabeçalho e pelo menos uma linha.");
      setErr(""); setRows(r); setFileName(f.name); setMapping(autoMapOrderColumns(r[0])); setPreview(null); setResult(null);
    } catch (e) { setErr(`Não consegui ler o arquivo: ${(e as Error).message}`); }
  };
  const run = async () => {
    if (!preview) return;
    setProgress(0); setErr("");
    try { const r = await api.importOrders(wsId, preview.rows, preview.cancelled, setProgress); setResult(r); setRows(null); onDone(); }
    catch (e) { setErr(`A importação parou: ${friendly(e)}. O que já foi enviado ficou salvo; importe o mesmo arquivo de novo, sem risco de duplicar.`); }
    finally { setProgress(null); }
  };
  if (!customers.length) {
    return <Callout tone="warn">Importe primeiro o cadastro de clientes (com nome e telefone). Os pedidos são ligados aos clientes pelo nome.</Callout>;
  }
  const unmatchedOrders = preview ? preview.unmatched.reduce((n, u) => n + u.orders, 0) : 0;
  const ambiguousOrders = preview ? preview.ambiguous.reduce((n, u) => n + u.orders, 0) : 0;
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        <Steps step={step} />
        {result ? (
          <div className="max-w-xl" data-testid="orders-import-done">
            <h2 className="display text-[24px]">Pedidos importados</h2>
            <dl className="mt-4 grid grid-cols-3 gap-3">{([["Novos", result.inserted], ["Atualizados", result.updated], ["Cancelados removidos", result.removed ?? 0]] as [string, number][]).map(([k, v]) => <div key={k} className="rounded-2xl border border-line bg-card px-4 py-3"><dt className="text-[12px] text-ink/55">{k}</dt><dd className="tnum text-[24px] font-semibold">{fmtInt(v)}</dd></div>)}</dl>
            <p className="mt-3 text-[13px] text-ink/60">Importar o mesmo relatório de novo não duplica nada: cada pedido é identificado pelo código.</p>
            <div className="mt-5 flex gap-2"><Button variant="primary" onClick={() => navigate(`/conta/${wsId}`)}>Ver a análise</Button><Button onClick={() => setResult(null)}>Importar outro</Button></div>
          </div>
        ) : !rows ? (
          <>
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-3xl border border-dashed border-ink/20 bg-card px-6 py-16 text-center transition-colors hover:border-brand/50"
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-soft text-brand"><Icon name="list" size={22} /></span>
            <span className="mt-4 text-[15.5px] font-medium">Arraste o relatório de pedidos ou clique para escolher</span>
            <span className="mt-1 text-[13px] text-ink/55">Excel (.xlsx) ou CSV · código, data, cliente e total são obrigatórios</span>
            <input type="file" accept=".csv,.txt,.xlsx" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          <div className="mt-5 flex items-start gap-3 px-1" data-testid="import-auto-note">
            <Icon name="sparkle" size={20} className="mt-0.5 shrink-0 text-brand" />
            <div><p className="text-[15px] font-semibold">Organização automática</p><p className="mt-0.5 text-[13.5px] text-ink/60">Identificamos as informações, eliminamos duplicidades e atualizamos os cadastros existentes.</p></div>
          </div>
          </>
        ) : !preview ? (
          <div>
            <h2 className="text-[15px] font-semibold">Colunas de “{fileName}” <span className="font-normal text-ink/50">· {fmtInt(rows.length - 1)} linhas</span></h2>
            <p className="mb-4 mt-1 text-[13px] text-ink/55">Reconhecemos as colunas do relatório do Consumer automaticamente. Confira antes de validar.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {rows[0].map((h, i) => (
                <div key={i} className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2.5">
                  <div className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{h || `Coluna ${i + 1}`}</div>
                  <select className={inputCls + " !h-9 !w-44"} value={mapping[i]} aria-label={`Campo para ${h}`} onChange={(e) => setMapping(mapping.map((m, j) => (j === i ? (e.target.value as OrderField) : m)))}>
                    {ORDER_FIELDS.map((f) => <option key={f.field} value={f.field} disabled={f.field !== "ignorar" && mapping.includes(f.field) && mapping[i] !== f.field}>{f.label}{f.required ? " *" : ""}</option>)}
                  </select>
                </div>
              ))}
            </div>
            {!required && <div className="mt-3"><Callout tone="warn">Associe as colunas obrigatórias: código, data, cliente e total.</Callout></div>}
            <div className="mt-5 flex gap-2"><Button variant="primary" disabled={!required} onClick={() => setPreview(buildOrdersImport(rows, mapping, customers))}>Validar pedidos</Button><Button variant="ghost" onClick={() => setRows(null)}>Escolher outro arquivo</Button></div>
          </div>
        ) : (
          <div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="orders-preview">
              {([["pedidos ligados a clientes", preview.rows.length, ""], ["clientes com pedidos", preview.matchedCustomers, ""], ["cancelados (ignorados)", preview.cancelled.length, ""], ["sem cliente no cadastro", unmatchedOrders + ambiguousOrders, unmatchedOrders + ambiguousOrders ? "text-[#9a6a12]" : ""]] as [string, number, string][]).map(([k, v, c]) => <div key={k} className="rounded-2xl border border-line bg-card px-4 py-3"><div className={cx("tnum text-[22px] font-semibold", c)}>{fmtInt(v)}</div><div className="text-[12px] text-ink/55">{k}</div></div>)}
            </div>
            <p className="mt-3 text-[13px] text-ink/60">{fmtBRL(preview.matchedRevenue, 0)} em pedidos ligados a clientes.{preview.duplicates ? ` ${fmtInt(preview.duplicates)} linhas repetidas na planilha foram ignoradas.` : ""}</p>
            {(preview.unmatched.length > 0 || preview.ambiguous.length > 0 || preview.invalid.length > 0) && (
              <div className="mt-4 max-h-72 overflow-y-auto rounded-2xl border border-line bg-card text-[13px]">
                {preview.ambiguous.map((a) => <div key={"a" + a.name} className="flex items-center gap-3 border-b border-line px-3 py-2"><Badge tone="warn">nome repetido</Badge><span className="min-w-0 flex-1 truncate">{a.name}</span><span className="tnum text-ink/50">{fmtInt(a.orders)} pedidos</span></div>)}
                {preview.unmatched.slice(0, 200).map((u) => <div key={"u" + u.name} className="flex items-center gap-3 border-b border-line px-3 py-2"><Badge tone="neutral">sem cadastro</Badge><span className="min-w-0 flex-1 truncate">{u.name}</span><span className="tnum text-ink/50">{fmtInt(u.orders)} pedidos · {fmtBRL(u.total, 0)}</span></div>)}
                {preview.invalid.slice(0, 100).map((v) => <div key={"i" + v.row} className="flex items-center gap-3 border-b border-line px-3 py-2 last:border-0"><Badge tone="bad">erro</Badge><span className="tnum w-16 text-ink/50">linha {v.row}</span><span>{v.message}</span></div>)}
              </div>
            )}
            {(unmatchedOrders + ambiguousOrders) > 0 && <p className="mt-2 text-[12.5px] text-ink/55">Pedidos sem cliente no cadastro (ou com nome repetido) ficam de fora para não ligar a compra à pessoa errada. Atualize o cadastro de clientes e importe este relatório de novo.</p>}
            {progress !== null && <div className="mt-5 h-2 overflow-hidden rounded-full bg-soft" role="progressbar" aria-valuenow={progress} aria-valuemax={preview.rows.length}><div className="h-full bg-brand transition-all" style={{ width: `${(progress / Math.max(preview.rows.length, 1)) * 100}%` }} /></div>}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Button variant="primary" disabled={progress !== null || (!preview.rows.length && !preview.cancelled.length)} onClick={run}>{progress !== null ? `Enviando… ${fmtInt(progress)} de ${fmtInt(preview.rows.length)}` : `Importar ${fmtInt(preview.rows.length)} pedidos`}</Button>
              <Button variant="ghost" disabled={progress !== null} onClick={() => setPreview(null)}>Voltar às colunas</Button>
            </div>
          </div>
        )}
        {err && <div className="mt-4"><Callout tone="bad">{err}</Callout></div>}
      </div>
      <aside className="space-y-3">
        <div className="rounded-2xl border border-line bg-card p-5">
          <div className="flex items-center gap-2 text-[13px] font-semibold"><Icon name="info" size={15} className="text-brand" /> Como os pedidos entram</div>
          <ul className="mt-3 space-y-2 text-[12.5px] text-ink/60">
            <li>Cada pedido é ligado ao cliente pelo nome. Nomes repetidos ou sem cadastro ficam de fora.</li>
            <li>Pedidos cancelados não contam. Se um pedido já importado for cancelado, ele sai na próxima importação.</li>
            <li>Usamos o “Total Recebido” quando existe; senão, o “Total”.</li>
            <li>Pode importar o mesmo relatório quantas vezes quiser: o código do pedido evita duplicidade.</li>
          </ul>
          <p className="mt-3 text-[12px] text-ink/45">{fmtInt(ordersCount)} pedidos neste espaço hoje.</p>
        </div>
      </aside>
    </div>
  );
}

// ───────────── Team ─────────────
function Team({ api, ws }: { api: Api; ws: Workspace }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Workspace["role"]>("admin");
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const add = async () => {
    setMsg(null);
    try { await api.addMember(ws.id, email, role); setMsg({ tone: "good", text: `${email} agora tem acesso como ${ROLE_LABEL[role].toLowerCase()}.` }); setEmail(""); }
    catch (e) { setMsg({ tone: "bad", text: friendly(e) }); }
  };
  const roles: [Workspace["role"], string][] = [["admin", "Vê tudo, importa e adiciona pessoas."], ["operator", "Vê e importa clientes."], ["viewer", "Só visualiza."], ...(ws.role === "owner" ? [["owner", "Controle total do espaço."] as [Workspace["role"], string]] : [])];
  return (
    <form className="max-w-2xl" onSubmit={(e) => { e.preventDefault(); add(); }}>
      <div className="rounded-3xl border border-line bg-card p-5 sm:p-7">
        <h2 className="text-[17px] font-semibold">Adicionar pessoa</h2>
        <p className="mt-1 text-[13.5px] text-ink/60">A pessoa entra uma vez em app.agentsbyforma.com/#/conta com o e-mail dela. Depois, adicione aqui.</p>
        <input className={inputCls + " mt-5 !h-11 !rounded-xl"} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@empresa.com.br" aria-label="E-mail" />
        <fieldset className="mt-4 grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">Papel</legend>
          {roles.map(([r, hint]) => (
            <label key={r} className={cx("flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 text-[13px]", role === r ? "border-brand/50 bg-sage-soft" : "border-line hover:border-ink/20")}>
              <input type="radio" name="role" className="mt-0.5" checked={role === r} onChange={() => setRole(r)} />
              <span><span className="block font-medium">{ROLE_LABEL[r]}</span><span className="text-ink/55">{hint}</span></span>
            </label>
          ))}
        </fieldset>
        <Button type="submit" variant="primary" className="mt-5" disabled={!/\S+@\S+\.\S+/.test(email)}>Adicionar</Button>
        {msg && <div className="mt-4"><Callout tone={msg.tone}>{msg.text}</Callout></div>}
      </div>
    </form>
  );
}
