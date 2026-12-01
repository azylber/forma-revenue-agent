// Real workspaces ("Conta"): sign-in, workspace list, overview, customers, import and team.
// Same visual language as the main app (sidebar, hero card with the agent line-art, stat cards).
// Data comes from Supabase with the signed-in user's token; RLS isolates each tenant.
// Customer data stays in memory only (never in localStorage) and sending is OFF here: no campaign,
// automation or message can be started from this area.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Lang } from "../../portal/types";
import { LangPill, readLang, saveLang, T, IS_EN } from "../portal/lang-pill";
import { AgentHero, Face } from "../portal/personas";
import { parseCsv } from "../../domain/csv";
import { autoMapColumns, buildImport, IMPORT_FIELDS, type ImportField, type ImportPreview } from "../../domain/import";
import { baseHealth, monthlyRevenueSplit } from "../../domain/insights";
import { autoMapOrderColumns, buildOrdersImport, ORDER_FIELDS, type OrderField, type OrdersPreview } from "../../domain/orders-import";
import { computeStats, LIFECYCLE_LABEL } from "../../domain/stats";
import { normalizeBrazilPhone } from "../../domain/phone";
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
const LC_EN: Record<string, string> = { sem_compra: "No purchases", novo: "New", ativo: "Active", em_risco: "At risk", inativo: "Inactive", perdido: "Lost" };
const LC = (l: Lifecycle) => (IS_EN ? LC_EN[l] ?? LIFECYCLE_LABEL[l] : LIFECYCLE_LABEL[l]);
const FL_EN: Record<string, string> = { nome: "Name", telefone: "Phone (WhatsApp)", consentimento: "Marketing consent", origem_consentimento: "Consent source", ultima_compra: "Last purchase date", total_compras: "Number of purchases", gasto_total: "Total spend (R$)", tags: "Tags", ignorar: "Ignore column", codigo: "Order code", data: "Order date", cliente: "Customer (name)", total: "Total", total_recebido: "Amount received", status: "Status", origem: "Source / channel", tipo: "Type (delivery, pickup…)" };
const FL = (field: string, label: string) => (IS_EN ? FL_EN[field] ?? label : label);
const greetingT = (d: Date) => { const g = greeting(d); return IS_EN ? ({ "Bom dia": "Good morning", "Boa tarde": "Good afternoon", "Boa noite": "Good evening" } as Record<string, string>)[g] ?? g : g; };
const NAV_EN: Record<string, string> = { "Visão geral": "Overview", Clientes: "Customers", Importar: "Import", Equipe: "Team", Copiloto: "Copilot", "Início": "Home" };
const ROLE_LABEL: Record<Workspace["role"], string> = { owner: T("Proprietário", "Owner"), admin: T("Administrador", "Admin"), operator: T("Operador", "Operator"), viewer: T("Leitura", "Viewer") };
const CONSENT: Record<Customer["consent"], { label: string; tone: "good" | "neutral" | "bad" }> = {
  opt_in: { label: T("Autorizado", "Opted in"), tone: "good" }, unknown: { label: T("Sem registro", "No record"), tone: "neutral" }, opt_out: { label: T("Descadastrado", "Opted out"), tone: "bad" },
};

const friendly = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  if (/only Forma staff/.test(m)) return T("Só a equipe da Forma pode criar um espaço de cliente.", "Only the Forma team can create a customer space.");
  if (/must sign in once/.test(m)) return T("Essa pessoa precisa entrar uma vez com o e-mail dela antes de ser adicionada.", "This person must sign in once with their e-mail before being added.");
  if (/only an owner/.test(m)) return T("Só um proprietário pode adicionar outro proprietário.", "Only an owner can add another owner.");
  if (/not allowed/.test(m)) return T("Você não tem permissão para isso neste espaço.", "You don't have permission for this in this space.");
  if (/rate limit|security purposes/i.test(m)) return T("Muitos pedidos de link em pouco tempo. Espere alguns minutos e tente de novo.", "Too many link requests in a short time. Wait a few minutes and try again.");
  if (e instanceof ApiError && e.status === 401) return T("Sua sessão expirou. Entre de novo.", "Your session expired. Please sign in again.");
  return m;
};

export const maskPhone = (p: string) => p.replace(/^(\+\d{2})(\d{2})(\d+)(\d{4})$/, (_m, c, ddd, mid: string, end) => `${c} (${ddd}) ${"•".repeat(mid.length)}-${end}`);
const fmtPhone = (p: string) => p.replace(/^(\+\d{2})(\d{2})(\d+)(\d{4})$/, "$1 ($2) $3-$4");
const fmtDate = (iso?: string) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(T("pt-BR", "en-GB")) : "—");

function Logo({ className }: { className?: string }) {
  return <a href="#/conta" className={cx("text-[26px] font-extrabold tracking-[-0.06em]", className)} aria-label={T("forma. — início", "forma. — home")}>forma<span className="text-sage">.</span></a>;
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
    <span className={cx("inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-2.5 py-1 text-[12px] text-ink/70", className)} title={T("Dados reais da empresa. Envio de mensagens desligado.", "Real company data. Messaging is off.")}>
      <Icon name="shield" size={13} className="text-brand" /> {T("Dados reais · envio desligado", "Real data · sending off")}
    </span>
  );
}

// ───────────── Shell ─────────────
const NAV: { id: string; label: string; icon: IconName; write?: boolean; admin?: boolean }[] = [
  { id: "", label: T("Visão geral", "Overview"), icon: "chart" },
  { id: "clientes", label: T("Clientes", "Customers"), icon: "users" },
  { id: "importar", label: T("Importar", "Import"), icon: "upload", write: true },
  { id: "copiloto", label: T("Copiloto", "Copilot"), icon: "chat", admin: true },
  { id: "equipe", label: T("Equipe", "Team"), icon: "user", admin: true },
];

function Switcher({ list, current }: { list: Workspace[]; current?: Workspace }) {
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, useCallback(() => setOpen(false), []));
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-card px-2.5 py-2 text-left hover:border-ink/20" aria-label={T("Trocar de espaço", "Switch space")} aria-expanded={open}>
        {current ? <WsAvatar name={current.name} /> : <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-soft text-ink/50"><Icon name="grid" size={16} /></span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold">{current?.name ?? T("Seus espaços", "Your spaces")}</span>
          <span className="block truncate text-[11.5px] text-ink/50">{current ? ROLE_LABEL[current.role] : `${list.length} ${list.length === 1 ? T("espaço", "space") : T("espaços", "spaces")}`}</span>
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
          <a href="#/conta" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-[13px] text-ink/70 hover:bg-soft">{T("Ver todos os espaços", "See all spaces")}</a>
          <a href="#/workspace?demo=1" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-[13px] text-ink/70 hover:bg-soft">{T("Abrir a demonstração", "Open the demo")}</a>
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
      <button onClick={() => setOpen((o) => !o)} className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-soft text-[12px] font-semibold text-ink/70 hover:bg-sage-soft" aria-label={T("Sua conta", "Your account")} aria-expanded={open}>
        {(email ?? "?").slice(0, 2).toUpperCase()}
      </button>
      {open && (
        <div className="anim-rise absolute right-0 top-11 z-50 w-64 rounded-2xl border border-line bg-card p-1.5 shadow-2xl">
          <div className="truncate px-3 py-2 text-[12.5px] text-ink/55">{email}</div>
          <button onClick={onSignOut} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] hover:bg-soft"><Icon name="logout" size={15} /> {T("Sair", "Sign out")}</button>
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
          <a href={`#/workspace${ws ? `?org=${ws.id}` : ""}`} data-testid="back-workspace" className="mb-4 flex items-center gap-1.5 px-2 text-[12.5px] text-ink/55 hover:text-ink">← {T("Início da Forma", "Forma home")}</a>
          {logo && ws && <div className="mb-3 flex flex-col items-start gap-1 px-2" data-testid="org-logo"><img src={logo} alt={`${ws.name} logo`} className="max-h-9 max-w-[180px] object-contain" /><PoweredBy className="text-ink/45" /></div>}
          <Switcher list={list} current={ws} />
          {ws && (
            <nav className="mt-6 flex flex-col gap-0.5" aria-label={T("Navegação principal", "Main navigation")}>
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
              {ws ? <a href={`#/workspace${ws ? `?org=${ws.id}` : ""}`} className="flex items-center gap-1 lg:hidden" aria-label={T("Voltar ao início da Forma", "Back to Forma home")} data-testid="back-workspace-mobile"><Icon name="arrowLeft" size={18} className="text-ink/60" /><WsAvatar name={ws.name} size={28} /></a> : <span className="lg:hidden"><Logo className="text-[22px]" /></span>}
              {ws && <Face a="revenue" size={30} className="hidden sm:block" />}<h1 className="truncate text-[17px] font-semibold tracking-[-0.01em] sm:text-[19px]">{title}</h1>
            </div>
            <div className="flex items-center gap-2">{actions}<LangPill lang={lang} set={(l) => { saveLang(l); setLang(l); location.reload(); }} className="hidden sm:flex" /><UserMenu email={email} onSignOut={onSignOut} /></div>
          </header>
          <main id="conteudo" className={cx("px-4 pt-5 sm:px-8 sm:pt-6 lg:px-10 lg:pb-16", ws ? "pb-28" : "pb-16")}>{ws && <RealPill className="mb-4 lg:hidden" />}{children}</main>
        </div>
      </div>
      {ws && (
        <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 backdrop-blur lg:hidden" aria-label={T("Navegação", "Navigation")}>
          <div className="mx-auto grid max-w-md px-2 pt-1.5" style={{ gridTemplateColumns: `repeat(${nav.length + 1}, minmax(0, 1fr))` }}>
            <a href={`#/workspace${ws ? `?org=${ws.id}` : ""}`} data-testid="tab-workspace" className="flex flex-col items-center gap-0.5 py-1.5 text-[11px] text-ink/55"><Icon name="home" size={22} /> {T("Início", "Home")}</a>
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
  if (err) return <RealShell title={T("Conta", "Account")} list={[]} email={session.email} onSignOut={out}><Callout tone="bad">{err}</Callout></RealShell>;
  if (!list) return <RealShell title={T("Conta", "Account")} list={[]} email={session.email} onSignOut={out}><Loading /></RealShell>;
  if (!wsId) return <WorkspaceList api={api} list={list} staff={staff} email={session.email} onSignOut={out} onCreated={loadList} />;
  const ws = list.find((w) => w.id === wsId);
  if (!ws) return <RealShell title={T("Conta", "Account")} list={list} email={session.email} onSignOut={out}><Callout tone="bad">{T("Este espaço não existe ou você não tem acesso a ele.", "This space doesn't exist or you don't have access to it.")}</Callout></RealShell>;
  return <WorkspaceView key={ws.id} api={api} list={list} ws={ws} tab={tab} email={session.email} onSignOut={out} />;
}

function Loading({ text = T("Carregando…", "Loading…") }: { text?: string }) {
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
    <RealShell title={T("Seus espaços", "Your spaces")} list={list} email={email} onSignOut={onSignOut}>
      <Hero eyebrow={<><Icon name="shield" size={14} /> {T("Conta Forma", "Forma account")}</>} title={<>{greetingT(new Date())}.<br />{list.length ? T("Escolha um espaço para começar.", "Pick a space to start.") : T("Vamos configurar seu primeiro espaço.", "Let's set up your first space.")}</>}>
        <p className="mt-2 text-[15px] text-ink/60">{T("Cada empresa tem o seu espaço, com dados separados e acesso só de quem você autorizar.", "Each company has its own space, with separate data and access only for people you authorize.")}</p>
      </Hero>
      <ul className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="workspaces">
        {list.map((w) => (
          <li key={w.id}>
            <a href={`#/conta/${w.id}`} className="group flex h-full items-center gap-3.5 rounded-2xl border border-line bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-ink/20 hover:shadow-[0_8px_30px_rgb(0_0_0/.06)]">
              <WsAvatar name={w.name} size={44} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15.5px] font-semibold">{w.name}</span>
                <span className="mt-0.5 block text-[12.5px] text-ink/55">{ROLE_LABEL[w.role]} · {T("envio", "sending")} {w.real_sending ? T("ligado", "on") : T("desligado", "off")}</span>
              </span>
              <Icon name="chevronRight" size={18} className="text-ink/35 transition-transform group-hover:translate-x-0.5" />
            </a>
          </li>
        ))}
        {staff && (
          <li>
            <form className="flex h-full flex-col rounded-2xl border border-dashed border-ink/20 p-5" onSubmit={(e) => { e.preventDefault(); create(); }}>
              <span className="flex items-center gap-2 text-[14px] font-semibold"><Icon name="plus" size={16} className="text-brand" /> {T("Novo espaço de cliente", "New customer space")}</span>
              <p className="mt-1 text-[12.5px] text-ink/55">{T("Crie depois do acordo de tratamento de dados (LGPD) assinado.", "Create it after the data processing agreement (LGPD) is signed.")}</p>
              <div className="mt-auto flex gap-2 pt-4">
                <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder={T("Nome da empresa", "Company name")} aria-label={T("Nome da empresa", "Company name")} />
                <Button type="submit" variant="primary" disabled={busy || name.trim().length < 2}>{T("Criar", "Create")}</Button>
              </div>
            </form>
          </li>
        )}
      </ul>
      {!list.length && !staff && <p className="mt-6 max-w-lg text-[14px] text-ink/60">{T("Você ainda não faz parte de nenhum espaço. Peça para quem administra o espaço da sua empresa adicionar o seu e-mail", "You are not part of any space yet. Ask whoever manages your company's space to add your e-mail")} ({email}).</p>}
      {err && <div className="mt-4 max-w-lg"><Callout tone="bad">{err}</Callout></div>}
    </RealShell>
  );
}

const TITLES: Record<string, string> = { "": T("Visão geral", "Overview"), clientes: T("Clientes", "Customers"), importar: T("Importar planilha", "Import spreadsheet"), copiloto: T("Copiloto no WhatsApp", "WhatsApp copilot"), equipe: T("Equipe", "Team") };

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
  const section = tab === "importar" && !canWrite ? "" : (tab === "equipe" || tab === "copiloto") && !canAdmin ? "" : tab in TITLES ? tab : "";
  const toImport = () => navigate(`/conta/${ws.id}/importar`);
  const actions = canWrite && section !== "importar" && section !== "copiloto" ? <span className="hidden sm:block"><Button variant="primary" size="sm" icon="upload" onClick={toImport}>{T("Importar planilha", "Import spreadsheet")}</Button></span> : undefined;
  return (
    <RealShell title={TITLES[section]} list={list} ws={ws} section={section} email={email} onSignOut={onSignOut} actions={actions} logo={logo}>
      {locked ? <Callout tone="bad">{T("O agente Revenue não está ativo neste workspace.", "The Revenue agent is not active in this workspace.")} <a className="underline" href={`#/workspace`}>{T("Voltar ao Forma Workspace", "Back to Forma Workspace")}</a></Callout>
        : err ? <Callout tone="bad">{err}</Callout>
        : !customers ? <Loading text={`${T("Carregando clientes…", "Loading customers…")} ${loaded ? fmtInt(loaded) : ""}`} />
        : section === "clientes" ? <CustomerList customers={customers} orders={orders} onImport={canWrite ? toImport : undefined} />
        : section === "importar" ? <ImportHub api={api} wsId={ws.id} customers={customers} orders={orders} onDone={reload} />
        : section === "equipe" ? <Team api={api} ws={ws} />
        : section === "copiloto" ? <Copilot api={api} ws={ws} />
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
      <h3 className="text-[14px] font-semibold">{T("Autorização para WhatsApp", "WhatsApp consent")}</h3>
      <p className="mt-0.5 text-[12px] text-ink/55">{T("Campanhas de marketing só podem ir para quem autorizou.", "Marketing campaigns can only go to people who opted in.")}</p>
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
    { title: T("Importe seus clientes", "Import your customers"), gives: T("Sua base organizada em um só lugar, sem duplicados.", "Your base in one place, without duplicates."), state: customers ? "done" : "todo",
      action: !customers && onImport ? <Button size="sm" variant="primary" icon="upload" onClick={onImport}>{T("Importar planilha", "Import spreadsheet")}</Button> : undefined },
    { title: T("Traga o histórico de compras", "Bring in purchase history"), gives: T("Mostra quem está sumindo e quem mais compra. Vale a data da última compra na planilha ou o relatório de pedidos.", "Shows who is slipping away and who buys the most. The last purchase date in the sheet or the orders report both work."), state: hasHistory ? "done" : "optional",
      action: customers && !hasHistory && onImport ? <Button size="sm" icon="upload" onClick={onImport}>{T("Importar pedidos", "Import orders")}</Button> : undefined },
    { title: T("Conecte o WhatsApp oficial", "Connect the official WhatsApp"), gives: T("Libera as campanhas para trazer clientes de volta. Cada envio só sai com a sua aprovação.", "Unlocks win-back campaigns. Every send goes out only with your approval."), state: whatsapp == null ? "unknown" : whatsapp ? "done" : "todo",
      action: whatsapp === false ? <a href="mailto:zylberberg.a@gmail.com?subject=Conectar%20WhatsApp%20oficial" className="text-[13px] font-medium text-brand hover:underline">{T("Pedir à Forma para conectar", "Ask Forma to connect")}</a> : undefined },
  ];
  if (compact && steps.every((x) => x.state === "done")) return null;
  const badge = { done: [T("Feito", "Done"), "good"], todo: [T("Pendente", "Pending"), "warn"], optional: [T("Recomendado", "Recommended"), "neutral"], unknown: ["—", "neutral"] } as const;
  return (
    <section className={cx(compact ? "mt-6" : "mt-8")} aria-labelledby="setup" data-testid="revenue-setup">
      <h2 id="setup" className="mb-3 text-[15px] font-semibold">{compact ? T("Para aproveitar tudo", "To get the most out of it") : T("Como o revenue. funciona", "How revenue. works")}</h2>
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
          <a href={location.hash.replace(/\/(importar|equipe)?$/, "").replace(/(#\/conta\/[^/?]+).*/, "$1/clientes")} className="mt-2 inline-flex text-[13px] font-medium text-brand hover:underline">{T("Ver todos os clientes", "See all customers")}</a>
        </>
      ) : (
        <div className="mt-3 rounded-xl bg-soft px-3.5 py-3 text-[13px] text-ink/65">{empty}{onImport && <> <button onClick={onImport} className="font-medium text-brand hover:underline">{T("Importar agora", "Import now")}</button></>}</div>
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
    .map(([id, s]) => ({ id, name: byId.get(id)!.name, main: `${fmtInt(s.daysSinceLastPurchase ?? 0)} ${T("dias", "days")}`, sub: s.lifetimeSpend > 0 ? `${fmtBRL(s.lifetimeSpend, 0)} ${T("gastos", "spent")}` : T("sem compra", "no purchase") })) : [];
  const top = hasSpend ? entries.filter(([, s]) => s.lifetimeSpend > 0).sort(([, a], [, b]) => b.lifetimeSpend - a.lifetimeSpend).slice(0, 5)
    .map(([id, s]) => ({ id, name: byId.get(id)!.name, main: fmtBRL(s.lifetimeSpend, 0), sub: `${fmtInt(s.totalPurchases)} ${s.totalPurchases === 1 ? T("compra", "purchase") : T("compras", "purchases")}` })) : [];
  return (
    <div>
      <AgentHero id="revenue" en={IS_EN} status={T("modo análise", "analysis mode")} statusTone="muted" sub={<><b className="font-medium text-ink">{greetingT(new Date())}.</b>{" "}
          {customers.length ? <>{fmtInt(customers.length)} {T("clientes na base,", "customers in your base,")} {fmtInt(atRisk)} {T("esfriando ou inativos. O envio de mensagens está desligado até o WhatsApp oficial estar conectado.", "cooling off or inactive. Messaging stays off until the official WhatsApp is connected.")}</>
            : <>{T("Importe a planilha de clientes do seu sistema de vendas. Se ela trouxer a data da última compra e o valor gasto, você já vê quem está sumindo e quem mais compra.", "Import the customer spreadsheet from your sales system. If it includes the last purchase date and amount spent, you'll already see who is slipping away and who buys the most.")}</>}
        </>}>
        {onImport && !customers.length && <Button variant="primary" icon="upload" onClick={onImport}>{T("Importar planilha", "Import spreadsheet")}</Button>}
      </AgentHero>
      {!customers.length && <Setup customers={0} hasHistory={false} whatsapp={whatsapp} onImport={onImport} />}
      {customers.length > 0 && (
        <>
          <Setup customers={customers.length} hasHistory={hasDates} whatsapp={whatsapp} onImport={onImport} compact />
          <h2 className="mb-3 mt-10 text-[15px] font-semibold">{T("Sua base em números", "Your base in numbers")}</h2>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="real-stats">
            <StatCard icon="users" label={T("Clientes na base", "Customers in base")} value={fmtInt(customers.length)} hint={`${fmtInt(buyers)} ${T("com compra registrada", "with a recorded purchase")}`} />
            <StatCard icon="check" label={T("Autorizaram WhatsApp", "Opted in to WhatsApp")} value={fmtInt(optIn)} hint={`${Math.round((optIn / customers.length) * 100)}% ${T("da base", "of base")}`} />
            <StatCard icon="clock" label={T("Esfriando ou inativos", "Cooling off or inactive")} value={fmtInt(atRisk)} hint={T("pela data da última compra", "by last purchase date")} />
            <StatCard icon="coins" label={T("Gasto registrado", "Recorded spend")} value={fmtBRL(spend, 0)} hint={T("conforme a planilha", "per the spreadsheet")} />
          </dl>
          <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
            <PeopleList testid="slipping" title={T("Quem está sumindo", "Who is slipping away")} hint={T("De 31 a 120 dias sem comprar, começando por quem mais gastou.", "31 to 120 days without buying, starting with the biggest spenders.")} rows={slipping}
              empty={hasDates ? T("Ninguém entre 31 e 120 dias sem comprar agora.", "Nobody between 31 and 120 days without buying right now.") : T("Para ver quem está sumindo, precisamos da data da última compra: importe o relatório de pedidos ou uma planilha com essa coluna.", "To see who is slipping away we need the last purchase date: import the orders report or a spreadsheet with that column.")} onImport={hasDates ? undefined : onImport} />
            <PeopleList testid="top-buyers" title={T("Quem mais compra", "Top buyers")} hint={T("Pelo valor gasto registrado.", "By recorded spend.")} rows={top}
              empty={T("Para ver quem mais compra, precisamos do valor gasto: importe o relatório de pedidos ou uma planilha com essa coluna.", "To see top buyers we need the amount spent: import the orders report or a spreadsheet with that column.")} onImport={onImport} />
            <HealthChart rows={health} />
            {hasMonths ? <MonthlyChart months={months} /> : <ConsentCard customers={customers} />}
            {hasMonths && <ConsentCard customers={customers} />}
            {!hasMonths && onImport && (
              <button onClick={onImport} className="flex items-center gap-4 rounded-2xl border border-dashed border-ink/20 px-5 py-5 text-left hover:border-brand/50 lg:col-span-2">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-brand"><Icon name="chart" size={19} /></span>
                <span><span className="block text-[14px] font-semibold">{T("Veja a receita mês a mês", "See revenue month by month")}</span><span className="text-[13px] text-ink/60">{T("Importe o relatório de pedidos (Consumer ou outro sistema) para separar clientes novos e recorrentes.", "Import the orders report (Consumer or another system) to split new and returning customers.")}</span></span>
              </button>
            )}
          </div>
          {optIn === 0 && <div className="mt-4"><Callout tone="warn">{T("Nenhum cliente com autorização registrada para receber WhatsApp. A análise funciona, mas campanhas de marketing só podem ir para quem autorizou.", "No customer has a recorded WhatsApp opt-in. Analysis works, but marketing campaigns can only go to people who opted in.")}</Callout></div>}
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
        <input className={inputCls + " !h-11 !rounded-xl sm:!w-72"} placeholder={T("Buscar por nome ou telefone", "Search by name or phone")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={T("Buscar clientes", "Search customers")} />
        <select className={inputCls + " !h-11 !w-auto !rounded-xl"} value={life} onChange={(e) => setLife(e.target.value as Lifecycle)} aria-label={T("Ciclo", "Lifecycle")}><option value="">{T("Todos os ciclos", "All lifecycles")}</option>{LIFECYCLES.map((l) => <option key={l} value={l}>{LC(l)}</option>)}</select>
        <select className={inputCls + " !h-11 !w-auto !rounded-xl"} value={consent} onChange={(e) => setConsent(e.target.value as Customer["consent"])} aria-label={T("Autorização", "Consent")}><option value="">{T("Toda autorização", "All consent")}</option>{(["opt_in", "unknown", "opt_out"] as const).map((k) => <option key={k} value={k}>{CONSENT[k].label}</option>)}</select>
        <label className="flex items-center gap-2 px-1 text-[13px] text-ink/60"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> {T("Telefones completos", "Full phone numbers")}</label>
        <span className="tnum ml-auto text-[12.5px] text-ink/50">{fmtInt(list.length)} {T("clientes", "customers")}{list.length > 200 ? T(" · mostrando 200", " · showing 200") : ""}</span>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[720px] text-[13.5px]" data-testid="real-customers">
          <thead><tr className="border-b border-line text-left text-[12.5px] text-ink/50">
            <th className="py-2.5 pr-3 font-normal">{T("Cliente", "Customer")}</th><th className="px-3 py-2.5 font-normal">{T("Ciclo", "Lifecycle")}</th><th className="px-3 py-2.5 font-normal">{T("Última compra", "Last purchase")}</th><th className="px-3 py-2.5 text-right font-normal">{T("Compras", "Purchases")}</th><th className="px-3 py-2.5 text-right font-normal">{T("Gasto total", "Total spend")}</th><th className="py-2.5 pl-3 font-normal">WhatsApp</th>
          </tr></thead>
          <tbody>
            {list.slice(0, 200).map((c) => { const s = stats.get(c.id); return (
              <tr key={c.id} className="border-b border-line">
                <td className="py-3 pr-3"><div className="font-medium">{c.name}</div><div className="tnum text-[12.5px] text-ink/50">{show ? fmtPhone(c.phone) : maskPhone(c.phone)}</div></td>
                <td className="whitespace-nowrap px-3 py-3">{s ? LC(s.lifecycle) : "—"}</td>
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
      <h2 className="mt-4 text-[17px] font-semibold">{T("Nenhum cliente ainda", "No customers yet")}</h2>
      <p className="mt-1 max-w-sm text-[14px] text-ink/60">{T("Importe a planilha exportada do sistema de vendas (Excel ou CSV).", "Import the spreadsheet exported from your sales system (Excel or CSV).")}</p>
      {onImport && <Button className="mt-5" variant="primary" icon="upload" onClick={onImport}>{T("Importar planilha", "Import spreadsheet")}</Button>}
    </div>
  );
}

// ───────────── Import ─────────────
function Steps({ step }: { step: number }) {
  return (
    <ol className="mb-6 flex flex-wrap gap-x-4 gap-y-2 text-[12.5px]" aria-label={T("Etapas da importação", "Import steps")}>
      {[T("Arquivo", "File"), T("Colunas", "Columns"), T("Validação", "Validation"), T("Pronto", "Done")].map((l, i) => (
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
    if (r.length < 2) return setErr(T("A planilha precisa de um cabeçalho e pelo menos uma linha.", "The spreadsheet needs a header and at least one row."));
    setErr(""); setRows(r); setFileName(name); setMapping(autoMapColumns(r[0])); setPreview(null); setResult(null);
  };
  const onFile = async (f: File) => {
    try {
      if (/\.xlsx$/i.test(f.name)) load(await readXlsx(await f.arrayBuffer()), f.name);
      else if (/\.(csv|txt)$/i.test(f.name)) load(parseCsv(await f.text()), f.name);
      else setErr(T("Formato não suportado. Envie .csv ou .xlsx (Excel).", "Unsupported format. Upload .csv or .xlsx (Excel)."));
    } catch (e) { setErr(`${T("Não consegui ler o arquivo", "Couldn't read the file")}: ${(e as Error).message}`); }
  };
  const run = async () => {
    if (!preview) return;
    setProgress(0); setErr("");
    try { const r = await api.importCustomers(wsId, [...preview.valid, ...preview.updates], setProgress); setResult(r); setRows(null); onDone(); }
    catch (e) { setErr(`${T("A importação parou", "The import stopped")}: ${friendly(e)}. ${T("O que já foi enviado ficou salvo; importe o mesmo arquivo de novo, sem risco de duplicar.", "What was already sent is saved; import the same file again, with no risk of duplicates.")}`); }
    finally { setProgress(null); }
  };
  const total = preview ? preview.valid.length + preview.updates.length : 0;
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        <Steps step={step} />
        {result ? (
          <div className="max-w-xl" data-testid="real-import-done">
            <h2 className="display text-[24px]">{T("Importação concluída", "Import complete")}</h2>
            <dl className="mt-4 grid grid-cols-3 gap-3">{([[T("Novos", "New"), result.inserted], [T("Atualizados", "Updated"), result.updated], [T("Ignorados", "Skipped"), result.skipped]] as [string, number][]).map(([k, v]) => <div key={k} className="rounded-2xl border border-line bg-card px-4 py-3"><dt className="text-[12px] text-ink/55">{k}</dt><dd className="tnum text-[24px] font-semibold">{fmtInt(v)}</dd></div>)}</dl>
            <p className="mt-3 text-[13px] text-ink/60">{T("Descadastros e autorizações que já existiam foram mantidos. Clientes sem autorização registrada entram para análise, mas não recebem marketing.", "Existing opt-outs and opt-ins were kept. Customers without a recorded opt-in are included for analysis but won't receive marketing.")}</p>
            <div className="mt-5 flex gap-2"><Button variant="primary" onClick={() => navigate(`/conta/${wsId}`)}>{T("Ver a análise", "See the analysis")}</Button><Button onClick={() => setResult(null)}>{T("Importar outra", "Import another")}</Button></div>
          </div>
        ) : !rows ? (
          <>
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-3xl border border-dashed border-ink/20 bg-card px-6 py-16 text-center transition-colors hover:border-brand/50"
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-soft text-brand"><Icon name="upload" size={22} /></span>
            <span className="mt-4 text-[15.5px] font-medium">{T("Arraste a planilha de clientes ou clique para escolher", "Drag the customer spreadsheet here or click to choose")}</span>
            <span className="mt-1 text-[13px] text-ink/55">{T("Excel (.xlsx) ou CSV · nome e telefone são obrigatórios", "Excel (.xlsx) or CSV · name and phone are required")}</span>
            <input type="file" accept=".csv,.txt,.xlsx" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          <div className="mt-5 flex items-start gap-3 px-1" data-testid="import-auto-note">
            <Icon name="sparkle" size={20} className="mt-0.5 shrink-0 text-brand" />
            <div><p className="text-[15px] font-semibold">{T("Organização automática", "Automatic organization")}</p><p className="mt-0.5 text-[13.5px] text-ink/60">{T("Identificamos as informações, eliminamos duplicidades e atualizamos os cadastros existentes.", "We identify the information, remove duplicates and update existing records.")}</p></div>
          </div>
          </>
        ) : !preview ? (
          <div>
            <h2 className="text-[15px] font-semibold">{T("Colunas de", "Columns of")} “{fileName}” <span className="font-normal text-ink/50">· {fmtInt(rows.length - 1)} {T("linhas", "rows")}</span></h2>
            <p className="mb-4 mt-1 text-[13px] text-ink/55">{T("Reconhecemos as colunas automaticamente. Confira antes de validar.", "We recognized the columns automatically. Check them before validating.")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {rows[0].map((h, i) => (
                <div key={i} className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2.5">
                  <div className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{h || `${T("Coluna", "Column")} ${i + 1}`}</div>
                  <select className={inputCls + " !h-9 !w-44"} value={mapping[i]} aria-label={`${T("Campo para", "Field for")} ${h}`} onChange={(e) => setMapping(mapping.map((m, j) => (j === i ? (e.target.value as ImportField) : m)))}>
                    {IMPORT_FIELDS.map((f) => <option key={f.field} value={f.field} disabled={f.field !== "ignorar" && mapping.includes(f.field) && mapping[i] !== f.field}>{FL(f.field, f.label)}{f.required ? " *" : ""}</option>)}
                  </select>
                </div>
              ))}
            </div>
            {!required && <div className="mt-3"><Callout tone="warn">{T("Associe as colunas obrigatórias: nome e telefone.", "Map the required columns: name and phone.")}</Callout></div>}
            <div className="mt-5 flex gap-2"><Button variant="primary" disabled={!required} onClick={() => setPreview(buildImport(rows, mapping, existing, { now: new Date() }))}>{T("Validar dados", "Validate data")}</Button><Button variant="ghost" onClick={() => setRows(null)}>{T("Escolher outro arquivo", "Choose another file")}</Button></div>
          </div>
        ) : (
          <div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {([[T("novos clientes", "new customers"), preview.valid.length, ""], [T("já existentes (atualizar)", "existing (update)"), preview.updates.length, ""], [T("duplicados na planilha", "duplicates in sheet"), preview.duplicatesInFile, ""], [T("linhas com erro", "rows with errors"), preview.issues.filter((i) => i.severity === "erro").length, "text-bad"]] as [string, number, string][]).map(([k, v, c]) => <div key={k} className="rounded-2xl border border-line bg-card px-4 py-3"><div className={cx("tnum text-[22px] font-semibold", c)}>{fmtInt(v)}</div><div className="text-[12px] text-ink/55">{k}</div></div>)}
            </div>
            {preview.issues.length > 0 && (
              <div className="mt-4 max-h-72 overflow-y-auto rounded-2xl border border-line bg-card text-[13px]">
                {preview.issues.slice(0, 300).map((is, k) => <div key={k} className="flex items-center gap-3 border-b border-line px-3 py-2 last:border-0"><span className="tnum w-16 shrink-0 text-ink/50">{T("linha", "row")} {is.row}</span><Badge tone={is.severity === "erro" ? "bad" : "warn"}>{is.severity}</Badge><span>{is.message}</span></div>)}
              </div>
            )}
            {progress !== null && <div className="mt-5 h-2 overflow-hidden rounded-full bg-soft" role="progressbar" aria-valuenow={progress} aria-valuemax={total}><div className="h-full bg-brand transition-all" style={{ width: `${(progress / Math.max(total, 1)) * 100}%` }} /></div>}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Button variant="primary" disabled={progress !== null || !total} onClick={run}>{progress !== null ? `${T("Enviando…", "Sending…")} ${fmtInt(progress)} ${T("de", "of")} ${fmtInt(total)}` : `${T("Importar", "Import")} ${fmtInt(total)} ${T("clientes", "customers")}`}</Button>
              <Button variant="ghost" disabled={progress !== null} onClick={() => setPreview(null)}>{T("Voltar às colunas", "Back to columns")}</Button>
            </div>
          </div>
        )}
        {err && <div className="mt-4"><Callout tone="bad">{err}</Callout></div>}
      </div>
      <aside className="space-y-3">
        <div className="rounded-2xl border border-line bg-card p-5">
          <div className="flex items-center gap-2 text-[13px] font-semibold"><Icon name="shield" size={15} className="text-brand" /> {T("Como protegemos os dados", "How we protect the data")}</div>
          <ul className="mt-3 space-y-2 text-[12.5px] text-ink/60">
            <li>{T("A planilha é lida no seu navegador. Só as colunas mapeadas vão para o banco; as marcadas como “Ignorar” não saem do seu computador.", "The spreadsheet is read in your browser. Only mapped columns go to the database; those marked “Ignore” never leave your computer.")}</li>
            <li>{T("Os dados ficam no espaço desta empresa e só quem você adicionar tem acesso.", "Data stays in this company's space and only people you add have access.")}</li>
            <li>{T("Uma nova importação nunca desfaz um descadastro.", "A new import never undoes an opt-out.")}</li>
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
      <div className="mb-6 inline-flex rounded-xl border border-line bg-card p-1" role="tablist" aria-label={T("Tipo de planilha", "Spreadsheet type")}>
        {([["clientes", T("Cadastro de clientes", "Customer list"), "users"], ["pedidos", T("Relatório de pedidos", "Orders report"), "list"]] as const).map(([id, label, icon]) => (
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
  throw new Error(T("Formato não suportado. Envie .csv ou .xlsx (Excel).", "Unsupported format. Upload .csv or .xlsx (Excel)."));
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
      if (r.length < 2) return setErr(T("A planilha precisa de um cabeçalho e pelo menos uma linha.", "The spreadsheet needs a header and at least one row."));
      setErr(""); setRows(r); setFileName(f.name); setMapping(autoMapOrderColumns(r[0])); setPreview(null); setResult(null);
    } catch (e) { setErr(`${T("Não consegui ler o arquivo", "Couldn't read the file")}: ${(e as Error).message}`); }
  };
  const run = async () => {
    if (!preview) return;
    setProgress(0); setErr("");
    try { const r = await api.importOrders(wsId, preview.rows, preview.cancelled, setProgress); setResult(r); setRows(null); onDone(); }
    catch (e) { setErr(`${T("A importação parou", "The import stopped")}: ${friendly(e)}. ${T("O que já foi enviado ficou salvo; importe o mesmo arquivo de novo, sem risco de duplicar.", "What was already sent is saved; import the same file again, with no risk of duplicates.")}`); }
    finally { setProgress(null); }
  };
  if (!customers.length) {
    return <Callout tone="warn">{T("Importe primeiro o cadastro de clientes (com nome e telefone). Os pedidos são ligados aos clientes pelo nome.", "Import the customer list first (with name and phone). Orders are linked to customers by name.")}</Callout>;
  }
  const unmatchedOrders = preview ? preview.unmatched.reduce((n, u) => n + u.orders, 0) : 0;
  const ambiguousOrders = preview ? preview.ambiguous.reduce((n, u) => n + u.orders, 0) : 0;
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        <Steps step={step} />
        {result ? (
          <div className="max-w-xl" data-testid="orders-import-done">
            <h2 className="display text-[24px]">{T("Pedidos importados", "Orders imported")}</h2>
            <dl className="mt-4 grid grid-cols-3 gap-3">{([[T("Novos", "New"), result.inserted], [T("Atualizados", "Updated"), result.updated], [T("Cancelados removidos", "Cancelled removed"), result.removed ?? 0]] as [string, number][]).map(([k, v]) => <div key={k} className="rounded-2xl border border-line bg-card px-4 py-3"><dt className="text-[12px] text-ink/55">{k}</dt><dd className="tnum text-[24px] font-semibold">{fmtInt(v)}</dd></div>)}</dl>
            <p className="mt-3 text-[13px] text-ink/60">{T("Importar o mesmo relatório de novo não duplica nada: cada pedido é identificado pelo código.", "Importing the same report again never duplicates anything: each order is identified by its code.")}</p>
            <div className="mt-5 flex gap-2"><Button variant="primary" onClick={() => navigate(`/conta/${wsId}`)}>{T("Ver a análise", "See the analysis")}</Button><Button onClick={() => setResult(null)}>{T("Importar outro", "Import another")}</Button></div>
          </div>
        ) : !rows ? (
          <>
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-3xl border border-dashed border-ink/20 bg-card px-6 py-16 text-center transition-colors hover:border-brand/50"
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-soft text-brand"><Icon name="list" size={22} /></span>
            <span className="mt-4 text-[15.5px] font-medium">{T("Arraste o relatório de pedidos ou clique para escolher", "Drag the orders report here or click to choose")}</span>
            <span className="mt-1 text-[13px] text-ink/55">{T("Excel (.xlsx) ou CSV · código, data, cliente e total são obrigatórios", "Excel (.xlsx) or CSV · code, date, customer and total are required")}</span>
            <input type="file" accept=".csv,.txt,.xlsx" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          <div className="mt-5 flex items-start gap-3 px-1" data-testid="import-auto-note">
            <Icon name="sparkle" size={20} className="mt-0.5 shrink-0 text-brand" />
            <div><p className="text-[15px] font-semibold">{T("Organização automática", "Automatic organization")}</p><p className="mt-0.5 text-[13.5px] text-ink/60">{T("Identificamos as informações, eliminamos duplicidades e atualizamos os cadastros existentes.", "We identify the information, remove duplicates and update existing records.")}</p></div>
          </div>
          </>
        ) : !preview ? (
          <div>
            <h2 className="text-[15px] font-semibold">{T("Colunas de", "Columns of")} “{fileName}” <span className="font-normal text-ink/50">· {fmtInt(rows.length - 1)} {T("linhas", "rows")}</span></h2>
            <p className="mb-4 mt-1 text-[13px] text-ink/55">{T("Reconhecemos as colunas do relatório do Consumer automaticamente. Confira antes de validar.", "We recognized the Consumer report columns automatically. Check them before validating.")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {rows[0].map((h, i) => (
                <div key={i} className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2.5">
                  <div className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{h || `${T("Coluna", "Column")} ${i + 1}`}</div>
                  <select className={inputCls + " !h-9 !w-44"} value={mapping[i]} aria-label={`${T("Campo para", "Field for")} ${h}`} onChange={(e) => setMapping(mapping.map((m, j) => (j === i ? (e.target.value as OrderField) : m)))}>
                    {ORDER_FIELDS.map((f) => <option key={f.field} value={f.field} disabled={f.field !== "ignorar" && mapping.includes(f.field) && mapping[i] !== f.field}>{FL(f.field, f.label)}{f.required ? " *" : ""}</option>)}
                  </select>
                </div>
              ))}
            </div>
            {!required && <div className="mt-3"><Callout tone="warn">{T("Associe as colunas obrigatórias: código, data, cliente e total.", "Map the required columns: code, date, customer and total.")}</Callout></div>}
            <div className="mt-5 flex gap-2"><Button variant="primary" disabled={!required} onClick={() => setPreview(buildOrdersImport(rows, mapping, customers))}>{T("Validar pedidos", "Validate orders")}</Button><Button variant="ghost" onClick={() => setRows(null)}>{T("Escolher outro arquivo", "Choose another file")}</Button></div>
          </div>
        ) : (
          <div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="orders-preview">
              {([[T("pedidos ligados a clientes", "orders linked to customers"), preview.rows.length, ""], [T("clientes com pedidos", "customers with orders"), preview.matchedCustomers, ""], [T("cancelados (ignorados)", "cancelled (ignored)"), preview.cancelled.length, ""], [T("sem cliente no cadastro", "no matching customer"), unmatchedOrders + ambiguousOrders, unmatchedOrders + ambiguousOrders ? "text-[#9a6a12]" : ""]] as [string, number, string][]).map(([k, v, c]) => <div key={k} className="rounded-2xl border border-line bg-card px-4 py-3"><div className={cx("tnum text-[22px] font-semibold", c)}>{fmtInt(v)}</div><div className="text-[12px] text-ink/55">{k}</div></div>)}
            </div>
            <p className="mt-3 text-[13px] text-ink/60">{fmtBRL(preview.matchedRevenue, 0)} {T("em pedidos ligados a clientes.", "in orders linked to customers.")}{preview.duplicates ? ` ${fmtInt(preview.duplicates)} ${T("linhas repetidas na planilha foram ignoradas.", "repeated rows in the sheet were ignored.")}` : ""}</p>
            {(preview.unmatched.length > 0 || preview.ambiguous.length > 0 || preview.invalid.length > 0) && (
              <div className="mt-4 max-h-72 overflow-y-auto rounded-2xl border border-line bg-card text-[13px]">
                {preview.ambiguous.map((a) => <div key={"a" + a.name} className="flex items-center gap-3 border-b border-line px-3 py-2"><Badge tone="warn">{T("nome repetido", "duplicate name")}</Badge><span className="min-w-0 flex-1 truncate">{a.name}</span><span className="tnum text-ink/50">{fmtInt(a.orders)} {T("pedidos", "orders")}</span></div>)}
                {preview.unmatched.slice(0, 200).map((u) => <div key={"u" + u.name} className="flex items-center gap-3 border-b border-line px-3 py-2"><Badge tone="neutral">{T("sem cadastro", "not in list")}</Badge><span className="min-w-0 flex-1 truncate">{u.name}</span><span className="tnum text-ink/50">{fmtInt(u.orders)} {T("pedidos", "orders")} · {fmtBRL(u.total, 0)}</span></div>)}
                {preview.invalid.slice(0, 100).map((v) => <div key={"i" + v.row} className="flex items-center gap-3 border-b border-line px-3 py-2 last:border-0"><Badge tone="bad">{T("erro", "error")}</Badge><span className="tnum w-16 text-ink/50">{T("linha", "row")} {v.row}</span><span>{v.message}</span></div>)}
              </div>
            )}
            {(unmatchedOrders + ambiguousOrders) > 0 && <p className="mt-2 text-[12.5px] text-ink/55">{T("Pedidos sem cliente no cadastro (ou com nome repetido) ficam de fora para não ligar a compra à pessoa errada. Atualize o cadastro de clientes e importe este relatório de novo.", "Orders without a matching customer (or with a duplicate name) are left out so a purchase isn't linked to the wrong person. Update the customer list and import this report again.")}</p>}
            {progress !== null && <div className="mt-5 h-2 overflow-hidden rounded-full bg-soft" role="progressbar" aria-valuenow={progress} aria-valuemax={preview.rows.length}><div className="h-full bg-brand transition-all" style={{ width: `${(progress / Math.max(preview.rows.length, 1)) * 100}%` }} /></div>}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Button variant="primary" disabled={progress !== null || (!preview.rows.length && !preview.cancelled.length)} onClick={run}>{progress !== null ? `${T("Enviando…", "Sending…")} ${fmtInt(progress)} ${T("de", "of")} ${fmtInt(preview.rows.length)}` : `${T("Importar", "Import")} ${fmtInt(preview.rows.length)} ${T("pedidos", "orders")}`}</Button>
              <Button variant="ghost" disabled={progress !== null} onClick={() => setPreview(null)}>{T("Voltar às colunas", "Back to columns")}</Button>
            </div>
          </div>
        )}
        {err && <div className="mt-4"><Callout tone="bad">{err}</Callout></div>}
      </div>
      <aside className="space-y-3">
        <div className="rounded-2xl border border-line bg-card p-5">
          <div className="flex items-center gap-2 text-[13px] font-semibold"><Icon name="info" size={15} className="text-brand" /> {T("Como os pedidos entram", "How orders come in")}</div>
          <ul className="mt-3 space-y-2 text-[12.5px] text-ink/60">
            <li>{T("Cada pedido é ligado ao cliente pelo nome. Nomes repetidos ou sem cadastro ficam de fora.", "Each order is linked to the customer by name. Duplicate or unknown names are left out.")}</li>
            <li>{T("Pedidos cancelados não contam. Se um pedido já importado for cancelado, ele sai na próxima importação.", "Cancelled orders don't count. If an imported order is later cancelled, it's removed on the next import.")}</li>
            <li>{T("Usamos o “Total Recebido” quando existe; senão, o “Total”.", "We use “Total Recebido” (amount received) when present; otherwise “Total”.")}</li>
            <li>{T("Pode importar o mesmo relatório quantas vezes quiser: o código do pedido evita duplicidade.", "You can import the same report as many times as you like: the order code prevents duplicates.")}</li>
          </ul>
          <p className="mt-3 text-[12px] text-ink/45">{fmtInt(ordersCount)} {T("pedidos neste espaço hoje.", "orders in this space today.")}</p>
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
    try { await api.addMember(ws.id, email, role); setMsg({ tone: "good", text: `${email} ${T("agora tem acesso como", "now has access as")} ${ROLE_LABEL[role].toLowerCase()}.` }); setEmail(""); }
    catch (e) { setMsg({ tone: "bad", text: friendly(e) }); }
  };
  const roles: [Workspace["role"], string][] = [["admin", T("Vê tudo, importa e adiciona pessoas.", "Sees everything, imports and adds people.")], ["operator", T("Vê e importa clientes.", "Sees and imports customers.")], ["viewer", T("Só visualiza.", "View only.")], ...(ws.role === "owner" ? [["owner", T("Controle total do espaço.", "Full control of the space.")] as [Workspace["role"], string]] : [])];
  return (
    <form className="max-w-2xl" onSubmit={(e) => { e.preventDefault(); add(); }}>
      <div className="rounded-3xl border border-line bg-card p-5 sm:p-7">
        <h2 className="text-[17px] font-semibold">{T("Adicionar pessoa", "Add a person")}</h2>
        <p className="mt-1 text-[13.5px] text-ink/60">{T("A pessoa entra uma vez em app.agentsbyforma.com/#/conta com o e-mail dela. Depois, adicione aqui.", "The person signs in once at app.agentsbyforma.com/#/conta with their e-mail. Then add them here.")}</p>
        <input className={inputCls + " mt-5 !h-11 !rounded-xl"} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@empresa.com.br" aria-label="E-mail" />
        <fieldset className="mt-4 grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">{T("Papel", "Role")}</legend>
          {roles.map(([r, hint]) => (
            <label key={r} className={cx("flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 text-[13px]", role === r ? "border-brand/50 bg-sage-soft" : "border-line hover:border-ink/20")}>
              <input type="radio" name="role" className="mt-0.5" checked={role === r} onChange={() => setRole(r)} />
              <span><span className="block font-medium">{ROLE_LABEL[r]}</span><span className="text-ink/55">{hint}</span></span>
            </label>
          ))}
        </fieldset>
        <Button type="submit" variant="primary" className="mt-5" disabled={!/\S+@\S+\.\S+/.test(email)}>{T("Adicionar", "Add")}</Button>
        {msg && <div className="mt-4"><Callout tone={msg.tone}>{msg.text}</Callout></div>}
      </div>
    </form>
  );
}

// ───────────── Copiloto do dono no WhatsApp ─────────────
type CopilotDigest = "diario" | "semanal" | "alertas" | "nenhum" | "cada_pedido";
interface CopilotView { enabled: boolean; owner_name: string | null; owner_phone: string | null; digest: CopilotDigest; approvals: boolean; notice_template: string | null; last_inbound_at: string | null; whatsapp: boolean; sent_7d: number }

const DIGESTS: [CopilotDigest, string, string][] = [
  ["diario", T("Resumo do dia", "Daily summary"), T("Todo dia às 20h: pedidos, faturamento e comparação com a semana passada.", "Every day at 8pm: orders, revenue and comparison with last week.")],
  ["semanal", T("Resumo da semana", "Weekly summary"), T("Segunda às 20h: a semana anterior, melhor dia e tendência.", "Monday at 8pm: the previous week, best day and trend.")],
  ["alertas", T("Só alertas", "Alerts only"), T("Só quando algo pede atenção: dia fraco ou campanha parada esperando.", "Only when something needs attention: a slow day or a campaign waiting.")],
  ["nenhum", T("Nada", "Nothing"), T("Sem resumos. As campanhas para aprovar continuam chegando.", "No summaries. Campaigns to approve still arrive.")],
];

function Copilot({ api, ws }: { api: Api; ws: Workspace }) {
  const [v, setV] = useState<CopilotView | null>(null);
  const [form, setForm] = useState({ enabled: false, owner_name: "", owner_phone: "", digest: "diario" as CopilotDigest, approvals: true, notice_template: "" });
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const isOwner = ws.role === "owner";
  const load = useCallback(() => {
    api.rpc<CopilotView>("get_copilot_settings", { p_ws: ws.id }).then((r) => {
      setV(r);
      setForm({ enabled: r.enabled, owner_name: r.owner_name ?? "", owner_phone: r.owner_phone ? fmtPhone(r.owner_phone) : "", digest: r.digest === "cada_pedido" ? "diario" : r.digest, approvals: r.approvals, notice_template: r.notice_template ?? "" });
    }).catch((e) => setMsg({ tone: "bad", text: friendly(e) }));
  }, [api, ws.id]);
  useEffect(load, [load]);
  if (!v) return msg ? <Callout tone="bad">{msg.text}</Callout> : <Loading />;

  const phone = form.owner_phone.trim() ? normalizeBrazilPhone(form.owner_phone) : null;
  const phoneErr = phone && !phone.ok ? phone.error : phone?.ok && phone.kind === "fixo" ? T("Use um celular com WhatsApp.", "Use a mobile number with WhatsApp.") : "";
  const tplErr = form.notice_template && !/^[a-z0-9_]{1,512}$/.test(form.notice_template) ? T("Use o nome do modelo como está na Meta (letras minúsculas, números e _).", "Use the template name as in Meta (lowercase, digits and _).") : "";
  const save = async () => {
    setMsg(null); setSaving(true);
    const p: Record<string, unknown> = { digest: form.digest, approvals: form.approvals, notice_template: form.notice_template.trim() };
    if (isOwner) Object.assign(p, { enabled: form.enabled, owner_name: form.owner_name.trim(), owner_phone: phone?.ok ? phone.e164 : "" });
    try { await api.rpc("set_copilot_settings", { p_ws: ws.id, p }); setMsg({ tone: "good", text: T("Salvo.", "Saved.") }); load(); }
    catch (e) {
      const m = e instanceof Error ? e.message : "";
      setMsg({ tone: "bad", text: /owner phone before/.test(m) ? T("Informe o WhatsApp do dono antes de ligar o copiloto.", "Add the owner's WhatsApp before turning the copilot on.") : /only the owner/.test(m) ? T("Só o proprietário pode mudar o número ou ligar o copiloto.", "Only the owner can change the number or turn the copilot on.") : friendly(e) });
    } finally { setSaving(false); }
  };
  const windowOpen = !!v.last_inbound_at && Date.now() - Date.parse(v.last_inbound_at) < 24 * 3_600_000;

  return (
    <form className="grid max-w-3xl gap-5" data-testid="copilot" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="rounded-3xl border border-line bg-card p-5 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[17px] font-semibold">{T("O agente no WhatsApp do dono", "The agent on the owner's WhatsApp")}</h2>
            <p className="mt-1 text-[13.5px] text-ink/60">{T("O dono recebe os resumos que escolher, pergunta quanto vendeu e aprova campanhas com um toque, sem entrar no painel. As mensagens saem do número oficial da empresa para o celular pessoal do dono.", "The owner gets the summaries they choose, asks how much they sold and approves campaigns with one tap, without opening the dashboard. Messages go from the business's official number to the owner's personal phone.")}</p>
          </div>
          <label className={cx("flex shrink-0 items-center gap-2 text-[13px] font-medium", !isOwner && "opacity-60")}>
            <input type="checkbox" data-testid="copilot-enabled" checked={form.enabled} disabled={!isOwner} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
            {form.enabled ? T("Ligado", "On") : T("Desligado", "Off")}
          </label>
        </div>
        <div className="mt-4">
          {!v.whatsapp
            ? <Callout tone="warn">{T("O WhatsApp oficial ainda não está conectado neste espaço. Dá para deixar tudo configurado; o copiloto começa a falar assim que a conexão for feita.", "The official WhatsApp isn't connected in this space yet. You can set everything up now; the copilot starts talking once it's connected.")}</Callout>
            : v.enabled && !windowOpen
              ? <Callout tone="neutral">{T("Peça para o dono mandar um \"oi\" para o número da empresa. O WhatsApp só deixa o agente escrever livremente até 24h depois da última mensagem dele.", "Ask the owner to send a \"hi\" to the business number. WhatsApp only lets the agent write freely up to 24h after their last message.")}</Callout>
              : v.enabled ? <Callout tone="good">{T(`Conversa ativa. ${v.sent_7d} mensagens enviadas ao dono nos últimos 7 dias.`, `Conversation active. ${v.sent_7d} messages sent to the owner in the last 7 days.`)}</Callout> : null}
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-[13px] font-medium">{T("Nome do dono", "Owner's name")}
            <input className={inputCls + " mt-1.5 !h-11 !rounded-xl"} value={form.owner_name} maxLength={60} disabled={!isOwner} onChange={(e) => setForm({ ...form, owner_name: e.target.value })} placeholder={T("Como o agente chama o dono", "How the agent greets the owner")} />
          </label>
          <label className="text-[13px] font-medium">{T("WhatsApp pessoal do dono", "Owner's personal WhatsApp")}
            <input className={inputCls + " mt-1.5 !h-11 !rounded-xl"} data-testid="copilot-phone" inputMode="tel" value={form.owner_phone} disabled={!isOwner} onChange={(e) => setForm({ ...form, owner_phone: e.target.value })} placeholder="(48) 99999-0000" />
            {phoneErr ? <span className="mt-1 block text-[12px] font-normal text-bad">{phoneErr}</span> : <span className="mt-1 block text-[12px] font-normal text-ink/50">{T("Só este número aprova campanhas e muda os avisos. Não use o número da empresa.", "Only this number approves campaigns and changes alerts. Don't use the business number.")}</span>}
          </label>
        </div>
        {!isOwner && <p className="mt-3 text-[12.5px] text-ink/55">{T("Só o proprietário muda o número e liga ou desliga o copiloto.", "Only the owner changes the number and turns the copilot on or off.")}</p>}
      </div>

      <div className="rounded-3xl border border-line bg-card p-5 sm:p-7">
        <h2 className="text-[17px] font-semibold">{T("O que o dono recebe", "What the owner receives")}</h2>
        <p className="mt-1 text-[13.5px] text-ink/60">{T("Ele também pode mudar pelo WhatsApp, escrevendo por exemplo \"só alertas\" ou \"resumo semanal\".", "They can also change it on WhatsApp by writing e.g. \"só alertas\" or \"resumo semanal\".")}</p>
        <fieldset className="mt-4 grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">{T("Resumos", "Summaries")}</legend>
          {DIGESTS.map(([d, label, hint]) => (
            <label key={d} className={cx("flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 text-[13px]", form.digest === d ? "border-brand/50 bg-sage-soft" : "border-line hover:border-ink/20")}>
              <input type="radio" name="digest" className="mt-0.5" data-testid={`digest-${d}`} checked={form.digest === d} onChange={() => setForm({ ...form, digest: d })} />
              <span><span className="block font-medium">{label}</span><span className="text-ink/55">{hint}</span></span>
            </label>
          ))}
        </fieldset>
        <p className="mt-3 text-[12.5px] text-ink/55">{T("Os números vêm dos pedidos importados. Aviso a cada pedido fica disponível quando os pedidos chegarem em tempo real.", "Numbers come from imported orders. A notice per order becomes available once orders arrive in real time.")}</p>
        <label className="mt-5 flex items-start gap-3 rounded-xl border border-line px-3.5 py-3 text-[13px]">
          <input type="checkbox" className="mt-0.5" data-testid="copilot-approvals" checked={form.approvals} onChange={(e) => setForm({ ...form, approvals: e.target.checked })} />
          <span><span className="block font-medium">{T("Pedir aprovação de campanhas pelo WhatsApp", "Ask for campaign approval on WhatsApp")}</span><span className="text-ink/55">{T("Cada campanha chega com Aprovar, Ver mensagem e Pular. A trava de envio real continua valendo.", "Each campaign arrives with Approve, See message and Skip. The real-sending lock still applies.")}</span></span>
        </label>
      </div>

      <details className="rounded-3xl border border-line bg-card p-5 sm:p-7">
        <summary className="cursor-pointer text-[15px] font-semibold">{T("Avisos fora da janela de 24h (avançado)", "Notices outside the 24h window (advanced)")}</summary>
        <p className="mt-2 text-[13px] text-ink/60">{T("Se o dono não falou com o número da empresa nas últimas 24h, o WhatsApp só aceita um modelo aprovado pela Meta. Crie um modelo de utilidade com o texto \"Olá, {{1}}! {{2}}\" e informe o nome dele aqui. Sem modelo, o aviso espera o dono escrever.", "If the owner hasn't messaged the business number in the last 24h, WhatsApp only accepts a Meta-approved template. Create a utility template with the text \"Olá, {{1}}! {{2}}\" and enter its name here. Without one, the notice waits for the owner to write.")}</p>
        <input className={inputCls + " mt-3 !h-11 !rounded-xl font-mono"} value={form.notice_template} onChange={(e) => setForm({ ...form, notice_template: e.target.value })} placeholder="forma_copiloto_aviso" aria-label={T("Nome do modelo", "Template name")} />
        {tplErr && <span className="mt-1 block text-[12px] text-bad">{tplErr}</span>}
      </details>

      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={saving || !!phoneErr || !!tplErr || (isOwner && form.enabled && !phone?.ok)}>{saving ? T("Salvando…", "Saving…") : T("Salvar", "Save")}</Button>
        {msg && <span className={cx("text-[13px]", msg.tone === "good" ? "text-good" : "text-bad")}>{msg.text}</span>}
      </div>
    </form>
  );
}
