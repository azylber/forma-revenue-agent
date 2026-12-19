// Forma Workspace — the customer portal (#/workspace). Visual reference: approved Workspace mockup.
// Everything shown comes from the Snapshot: entitlements decide what is active, metrics are only shown when
// backed by data, and the database rejects opening an agent that is not active (open_agent).
import { LangPill } from "./lang-pill";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AGENT_DEMO, INTEGRATIONS } from "../../portal/catalog";
import { agentCopy, integrationCopy, dateTime, money, num, translator, type T } from "../../portal/i18n";
import { activeAgents, cardState, rankUpdates, roleIn, type AgentMetric, type CatalogAgent, type CardState, type Integration, type Lang, type Org } from "../../portal/types";
import { Icon, type IconName } from "../icons";
import { useTitle, cx } from "../ui";
import { AgentArt, AgentWord } from "./art";
import { DemoBar, usePortal } from "./context";
import { PendingAccess } from "../auth/auth";
import { LogoField } from "./logo";
import { Approvals, Discover, Explore, Home as NewHome, More, Shell, Subscription, Word, word, type PageCtx } from "./workspace-pages";
import { Results } from "./impact-ui";
import { SitePage } from "./site-page";

const FOREST = "#0E1014";
const LANG_KEY = "forma-portal-lang";

function useLang(org?: Org): [Lang, (l: Lang) => void] {
  const [over, setOver] = useState<Lang | null>(() => { try { return (localStorage.getItem(LANG_KEY) as Lang) || null; } catch { return null; } });
  const set = (l: Lang) => { setOver(l); try { localStorage.setItem(LANG_KEY, l); } catch { /* ignore */ } };
  return [over ?? org?.language ?? "en", set];
}

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const on = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", on); addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", on); removeEventListener("keydown", key); };
  }, [open, close]);
  return ref;
}

const qs = (q: URLSearchParams, org: string) => { const p = new URLSearchParams(q); p.set("org", org); return `?${p.toString()}`; };

export function Workspace({ sub, query }: { sub: string[]; query: URLSearchParams }) {
  const { snap } = usePortal();
  const orgs = snap.orgs;
  const orgId = query.get("org") && orgs.some((o) => o.id === query.get("org")) ? query.get("org")! : orgs[0]?.id;
  const org = orgs.find((o) => o.id === orgId);
  const [lang, setLang] = useLang(org);
  const t = useMemo(() => translator(lang), [lang]);
  const pt = lang === "pt-BR";
  const TITLES: Record<string, [string, string]> = { "": ["Início", "Home"], approvals: ["Aprovações", "Approvals"], reports: ["Resultados", "Results"], explore: ["Explorar agentes", "Explore agents"], agents: ["Explorar agentes", "Explore agents"], subscription: ["Assinatura", "Subscription"], settings: ["Configurações", "Settings"], integrations: ["Integrações", "Integrations"], notifications: ["Notificações", "Notifications"], more: ["Mais", "More"], sales: ["Atendimento no site", "Site assistant"], site: ["Atendimento no site", "Site assistant"] };
  const agentName = sub[0] === "agents" && sub[1] ? snap.catalog.find((a) => a.id === sub[1])?.name : null;
  useTitle([agentName ?? (TITLES[sub[0] ?? ""] ? TITLES[sub[0] ?? ""][pt ? 0 : 1] : null), org?.name]);
  if (!org) return <PendingAccess email={snap.me.email} staff={Boolean(snap.me.staff)} />;
  const [section = "", id] = sub;
  const base = `#/workspace`;
  const link = (path: string) => `${base}${path ? `/${path}` : ""}${qs(query, org.id)}`;
  const ctx: PageCtx = { snap, org, t, lang, link, query };
  const top = <><LangPill lang={lang} set={setLang} className="hidden sm:flex" /><Bell ctx={ctx} /><UserMenu ctx={ctx} setLang={setLang} /></>;
  return (
    <>
      <Shell ctx={ctx} section={section === "agents" && id && !snap.catalog.some((a) => a.id === id && cardState(snap, org.id, a) === "active") ? "explore" : section} top={top}>
        <div className="anim-rise" key={`${section}-${id}-${org.id}`}>
          {section === "agents" && id ? (snap.catalog.some((a) => a.id === id && cardState(snap, org.id, a) === "active") ? <AgentPage ctx={ctx} id={id} /> : <Discover ctx={ctx} id={id} />)
            : section === "explore" || section === "agents" ? <Explore ctx={ctx} />
            : section === "approvals" ? <Approvals ctx={ctx} />
            : section === "subscription" ? <Subscription ctx={ctx} />
            : section === "more" ? <More ctx={ctx} />
            : section === "open" && id ? <OpenAgent ctx={ctx} id={id} />
            : section === "reports" ? <Results ctx={ctx} word={word} />
            : section === "integrations" ? <Integrations ctx={ctx} />
            : section === "notifications" ? <NotificationsPage ctx={ctx} />
            : section === "settings" ? <SettingsPage ctx={ctx} setLang={setLang} />
            : section === "sales" || section === "site" ? (snap.catalog.some((a) => a.id === "sales") && (snap.entitlements[org.id] ?? []).some((e) => e.agentId === "sales" && e.status === "active") ? <SitePage ctx={ctx} word={<Word a={snap.catalog.find((a) => a.id === "sales")!} className="text-[44px] leading-none" />} /> : <Discover ctx={ctx} id="sales" />)
            : <NewHome ctx={ctx} />}
        </div>
      </Shell>
      <DemoBar />
    </>
  );
}




// ───────────── navigation ─────────────



function Bell({ ctx }: { ctx: PageCtx }) {
  const { snap, org, t, lang, link } = ctx;
  const { actions } = usePortal();
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, useCallback(() => setOpen(false), []));
  const list = snap.notifications.filter((n) => n.orgId === org.id);
  const unread = list.filter((n) => !n.readAt).length;
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="relative grid h-10 w-10 place-items-center rounded-full hover:bg-white/8 lg:hover:bg-[#ecebe3]" aria-label={`${t("nav.notifications")}${unread ? ` (${unread})` : ""}`} aria-expanded={open}>
        <Icon name="bell" size={20} />
        {unread > 0 && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full border-2 border-[#0E1014] bg-[#c9df8f] lg:border-[#f6f4ee] lg:bg-[#5f9a3a]" />}
      </button>
      {open && (
        <div className="anim-rise absolute right-0 top-12 z-50 w-[min(360px,calc(100vw-24px))] rounded-2xl border border-[#e4e1d6] bg-white p-2 text-[#0E1014] shadow-2xl" data-testid="notif-pop">
          <div className="flex items-center justify-between px-2 py-1.5"><b className="text-[14px]">{t("notif.title")}</b>{unread > 0 && <button className="text-[12.5px] text-[#3F4CF2] hover:underline" onClick={() => actions.markRead(org.id)}>{t("notif.markAll")}</button>}</div>
          {list.length ? list.slice(0, 6).map((n) => (
            <a key={n.id} href={n.href ?? link("notifications")} onClick={() => { setOpen(false); if (!n.readAt) actions.markRead(org.id, [n.id]); }} className="flex gap-3 rounded-xl px-2 py-2.5 hover:bg-[#f4f3ed]">
              <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-[#6f8f45]")} />
              <span className="min-w-0"><span className="block text-[13.5px] font-medium leading-snug">{n.title}</span>{n.body && <span className="block truncate text-[12.5px] text-ink/55">{n.body}</span>}<span className="block text-[11.5px] text-ink/40">{dateTime(n.createdAt, lang, org.timezone)}</span></span>
            </a>
          )) : <p className="px-2 py-6 text-center text-[13px] text-ink/55">{t("notif.empty")}</p>}
          <a href={link("notifications")} onClick={() => setOpen(false)} className="mt-1 block rounded-lg px-2 py-2 text-center text-[13px] text-[#3F4CF2] hover:bg-[#f4f3ed]">{t("notif.title")} →</a>
        </div>
      )}
    </div>
  );
}

function UserMenu({ ctx, setLang }: { ctx: PageCtx; setLang: (l: Lang) => void }) {
  const { snap, org, lang, link } = ctx;
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, useCallback(() => setOpen(false), []));
  const initials = org.name.split(/\s+/).filter((w) => /^[A-ZÀ-Ú]/.test(w)).slice(0, 2).map((w) => w[0]).join("") || "F";
  return (
    <div className="relative flex items-center gap-1.5" ref={ref}>
      {snap.me.staff && <a href="#/admin" className="flex h-9 items-center gap-1.5 rounded-full border border-white/25 px-3 text-[13px] font-medium hover:bg-white/8 lg:border-[#d9d6ca] lg:hover:bg-[#ecebe3]" data-testid="to-control" aria-label="Forma Control" title="Forma Control"><Icon name="cpu" size={15} /> <span className="hidden sm:inline">Control</span></a>}
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-1.5 rounded-full py-1 pl-1 pr-2 hover:bg-white/8 lg:hover:bg-[#ecebe3]" aria-label="Account" aria-expanded={open}>
        <span className="grid h-9 w-9 place-items-center rounded-full bg-[#f6f3e8] text-[13px] font-semibold text-[#0E1014]">{initials}</span>
        <Icon name="chevronDown" size={15} className="hidden text-white/70 sm:block lg:text-[#6B6B66]" />
      </button>
      {open && (
        <div className="anim-rise absolute right-0 top-12 z-50 w-64 rounded-2xl border border-[#e4e1d6] bg-white p-1.5 text-[#0E1014] shadow-2xl">
          <div className="px-3 py-2"><b className="block text-[13.5px]">{snap.me.name}</b><span className="block truncate text-[12px] text-ink/55">{snap.me.email}</span></div>
          <div className="flex gap-1 px-2 pb-2" role="group" aria-label="Language">
            {(["en", "pt-BR"] as Lang[]).map((l) => <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l} className={cx("flex-1 rounded-lg py-1.5 text-[12.5px]", lang === l ? "bg-[#1B1E25] text-white" : "bg-[#f2f1ea]")}>{l === "en" ? "English" : "Português"}</button>)}
          </div>
          <a href={link("settings")} onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13.5px] hover:bg-[#f4f3ed]"><Icon name="settings" size={16} /> {lang === "pt-BR" ? "Configurações" : "Settings"}</a>
          {snap.me.staff && <a href="#/admin" className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13.5px] hover:bg-[#f4f3ed]"><Icon name="cpu" size={16} /> Forma Control</a>}
          {snap.mode === "live" && <button onClick={() => { try { localStorage.removeItem("forma-session-v1"); } catch { /* ignore */ } location.hash = "#/conta"; location.reload(); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13.5px] hover:bg-[#f4f3ed]"><Icon name="logout" size={16} /> {lang === "pt-BR" ? "Sair" : "Sign out"}</button>}
        </div>
      )}
    </div>
  );
}



// ───────────── home ─────────────

function MetricBlock({ m, ctx, light }: { m: AgentMetric; ctx: PageCtx; light?: boolean }) {
  return (
    <div className="min-w-0">
      <div className={cx("tnum text-[30px] font-medium leading-none tracking-[-0.02em] sm:text-[36px]", light ? "text-white" : "")}>{m.kind === "money" ? money(m.value, m.currency ?? ctx.org.currency, ctx.lang) : num(m.value, ctx.lang)}</div>
      <div className={cx("mt-1.5 text-[13.5px] leading-snug", light ? "text-white/75" : "text-ink/60")}>{m.label}{!m.measured && <span className="ml-1 opacity-70">({ctx.t("agent.estimated").toLowerCase()})</span>}</div>
    </div>
  );
}

function OpenButton({ ctx, agent, className, children }: { ctx: PageCtx; agent: CatalogAgent; className?: string; children: ReactNode }) {
  return <a href={ctx.link(`open/${agent.id}`)} className={className} data-testid={`open-${agent.id}`}>{children}</a>;
}




function stateLabel(t: T, s: CardState) {
  return s === "locked" ? t("state.locked") : s === "requested" ? t("state.requested") : s === "early_access" ? t("state.early_access") : s === "coming_soon" ? t("state.coming_soon") : s === "paused" ? t("state.paused") : t("state.active");
}


// ───────────── agents ─────────────

function AgentPage({ ctx, id }: { ctx: PageCtx; id: string }) {
  const { snap, org, t, lang, link } = ctx;
  const { actions } = usePortal();
  const agent = snap.catalog.find((a) => a.id === id);
  const [msg, setMsg] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  if (!agent) return <Empty title="Agent not found" />;
  const st = cardState(snap, org.id, agent);
  const role = roleIn(snap.me, org.id);
  const canRequest = role === "owner" || role === "admin";
  const metrics = snap.metrics[org.id]?.[agent.id] ?? [];
  const updates = rankUpdates(snap, org.id).filter((u) => u.agentId === agent.id);
  const demo = AGENT_DEMO[agent.id];
  const request = async () => {
    setErr("");
    try { await actions.requestActivation(org.id, agent.id, msg || undefined); setSent(true); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <article>
      <a href={link("")} className="inline-flex items-center gap-1.5 text-[13.5px] text-ink/60 hover:text-ink"><Icon name="arrowLeft" size={15} /> {t("nav.home")}</a>
      <div className={cx("relative mt-4 overflow-hidden rounded-[28px] p-6 sm:p-10", st === "active" ? "text-white" : "border border-[#e4e1d6] bg-[#fcfbf7]")} style={st === "active" ? { background: FOREST } : undefined}>
        <AgentArt art={agent.art} className={cx("absolute -right-6 bottom-0 h-[220px] w-[420px] opacity-70", st === "active" ? "text-[#b5c98f]" : "text-[#8F98FF]")} />
        <div className="relative max-w-[620px]">
          <span className={cx("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-medium", st === "active" ? "bg-[#eef3d9] text-[#2B35C2]" : "bg-[#f0efe8] text-ink/65")}>{st !== "active" && <Icon name="lock" size={13} />}{stateLabel(t, st)}</span>
          <h1 className="mt-4"><AgentWord name={agent.name} className="text-[52px] leading-none sm:text-[72px]" /></h1>
          <p className={cx("mt-3 text-[18px]", st === "active" ? "text-white/80" : "text-ink/70")}>{agentCopy(agent, ctx.lang).tagline}</p>
          <p className={cx("mt-3 text-[15px] leading-relaxed", st === "active" ? "text-white/70" : "text-ink/60")}>{agentCopy(agent, ctx.lang).description}</p>
          {st === "active" && <OpenButton ctx={ctx} agent={agent} className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#f7f5e8] px-6 py-3 text-[15px] font-medium text-[#0E1014]">{t("agent.open", { name: agent.name })} <Icon name="arrowRight" size={17} /></OpenButton>}
        </div>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="rounded-3xl border border-[#e4e1d6] bg-[#fcfbf7] p-6">
          <h2 className="serif text-[22px]">{t("overview.capabilities")}</h2>
          <ul className="mt-4 space-y-2.5">{agentCopy(agent, ctx.lang).capabilities.map((c) => <li key={c} className="flex items-start gap-2.5 text-[14.5px]"><Icon name="check" size={17} className="mt-0.5 shrink-0 text-[#3F4CF2]" />{c}</li>)}</ul>
          {agent.requiredIntegrations.length > 0 && <p className="mt-5 text-[13px] text-ink/55">{ctx.lang === "pt-BR" ? "Usa" : "Uses"}: {agent.requiredIntegrations.map((i) => { const x = INTEGRATIONS.find((y) => y.id === i); return x ? integrationCopy(x, ctx.lang).name : i; }).join(" · ")}</p>}
        </section>
        {st === "active" ? (
          <section className="rounded-3xl border border-[#e4e1d6] bg-[#fcfbf7] p-6">
            <h2 className="serif text-[22px]">{t("agent.update")}</h2>
            {metrics.length > 0 && <div className="mt-4 grid grid-cols-2 gap-5">{metrics.map((m) => <MetricBlock key={m.label} m={m} ctx={ctx} />)}</div>}
            <ul className="mt-5 space-y-3">{updates.length ? updates.map((u) => <li key={u.id} className="text-[14px]"><b className="font-medium">{u.title}</b>{u.href && <a className="ml-2 text-[#3F4CF2] underline" href={u.href}>{ctx.lang === "pt-BR" ? "Revisar" : "Review"}</a>}<span className="block text-[12px] text-ink/45">{dateTime(u.createdAt, lang, org.timezone)}</span></li>) : <li className="text-[14px] text-ink/55">{t("agent.noUpdate")}</li>}</ul>
          </section>
        ) : (
          <section className="rounded-3xl border border-[#e4e1d6] bg-[#fcfbf7] p-6" data-testid="activation">
            {sent || st === "requested" ? (
              <div><span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#E6E8FF] text-[#3F4CF2]"><Icon name="check" size={20} /></span><p className="serif mt-4 text-[22px]">{t("state.requested")}</p><p className="mt-2 text-[14.5px] text-ink/60">{t("overview.requestSent")}</p></div>
            ) : (
              <>
                <h2 className="serif text-[22px]">{st === "coming_soon" ? t("state.coming_soon") : t("cta.request")}</h2>
                {st === "coming_soon" && <p className="mt-2 text-[14px] text-ink/60">{t("overview.notAvailable")}</p>}
                {canRequest ? (
                  <>
                    <label className="mt-4 block text-[13px] text-ink/60" htmlFor="req-msg">{t("overview.message")}</label>
                    <textarea id="req-msg" value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} className="mt-1.5 w-full rounded-xl border border-[#dedbd0] bg-white px-3 py-2.5 text-[14px] outline-none focus:border-[#3F4CF2]" />
                    <button onClick={request} className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#1B1E25] px-5 py-2.5 text-[14px] font-medium text-white" data-testid="request-activation">{st === "coming_soon" ? t("cta.early") : t("cta.request")} <Icon name="arrowRight" size={15} /></button>
                  </>
                ) : <p className="mt-3 text-[14px] text-ink/60">{ctx.lang === "pt-BR" ? "Peça ao administrador do workspace para solicitar este agente." : "Ask your workspace administrator to request this agent."}</p>}
                {err && <p className="mt-3 text-[13px] text-[#a33a2c]">{err}</p>}
              </>
            )}
          </section>
        )}
      </div>
      {st !== "active" && demo && (
        <section className="mt-5 flex flex-wrap items-center gap-4 rounded-3xl border border-[#e4e1d6] bg-[#fcfbf7] p-6">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#ECEEFF] text-[#3F4CF2]"><Icon name="play" size={18} /></span>
          <span className="min-w-0 flex-1"><b className="block text-[15px] font-medium">{t("overview.demo")}</b><span className="text-[13.5px] text-ink/55">{t("overview.demoNote")}</span></span>
          <a href={demo} target={demo.startsWith("http") || demo.endsWith(".html") ? "_blank" : undefined} rel="noopener" className="rounded-full border border-[#d9d6cb] px-4 py-2 text-[13.5px] hover:border-[#3F4CF2]">Open demo ↗</a>
        </section>
      )}
    </article>
  );
}

/** Opening an agent always goes through the entitlement check (database in live mode). */
function OpenAgent({ ctx, id }: { ctx: PageCtx; id: string }) {
  const { org, t, link } = ctx;
  const { actions } = usePortal();
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    let alive = true;
    actions.openAgent(org.id, id).then((url) => {
      if (!alive) return;
      if (!url) return setDenied(true);
      if (url.startsWith("http")) location.href = url; else location.hash = url.replace(/^#/, "");
    }).catch(() => alive && setDenied(true));
    return () => { alive = false; };
  }, [actions, org.id, id]);
  if (!denied) return <div className="py-20 text-center text-ink/55" role="status">{ctx.lang === "pt-BR" ? "Abrindo…" : "Opening…"}</div>;
  return (
    <div className="mx-auto max-w-lg py-16 text-center" data-testid="denied">
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#f0efe8] text-ink/60"><Icon name="lock" size={24} /></span>
      <h1 className="serif mt-5 text-[30px] leading-tight">{t("denied.title")}</h1>
      <p className="mt-3 text-[15px] text-ink/60">{t("denied.body")}</p>
      <div className="mt-6 flex justify-center gap-2"><a href={link(`agents/${id}`)} className="rounded-full bg-[#1B1E25] px-5 py-2.5 text-[14px] text-white">{t("cta.learn")}</a><a href={link("")} className="rounded-full border border-[#d9d6cb] px-5 py-2.5 text-[14px]">{t("nav.home")}</a></div>
    </div>
  );
}

// ───────────── integrations ─────────────
function Integrations({ ctx }: { ctx: PageCtx }) {
  const { snap, org, t, lang } = ctx;
  const active = new Set(activeAgents(snap, org.id).map((e) => e.agentId));
  const [sheet, setSheet] = useState<string | null>(null);
  const list = [...INTEGRATIONS].sort((a, b) => Number(b.agents.some((x) => active.has(x))) - Number(a.agents.some((x) => active.has(x))));
  const statusOf = (p: string): Integration => snap.integrations.find((i) => i.orgId === org.id && i.provider === p) ?? { orgId: org.id, provider: p, status: "not_configured" };
  const tone: Record<Integration["status"], string> = { connected: "bg-[#E6E8FF] text-[#2B35C2]", error: "bg-[#f6e4e0] text-[#a33a2c]", disconnected: "bg-[#f0efe8] text-ink/60", manual: "bg-[#f3ecdc] text-[#7a5a17]", not_configured: "bg-[#f0efe8] text-ink/55" };
  const label: Record<Integration["status"], "int.connected" | "int.error" | "int.disconnected" | "int.manual" | "int.not_configured"> = { connected: "int.connected", error: "int.error", disconnected: "int.disconnected", manual: "int.manual", not_configured: "int.not_configured" };
  const open = list.find((x) => x.id === sheet);
  return (
    <>
      <h1 className="serif text-[36px] leading-tight sm:text-[44px]">{t("int.title")}</h1>
      <p className="mt-1 text-[15px] text-ink/60">{t("int.sub")}</p>
      <ul className="mt-6 grid gap-3" data-testid="integrations">
        {list.map((x) => {
          const st = statusOf(x.id);
          return (
            <li key={x.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-[#e4e1d6] bg-[#fcfbf7] p-5">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#ECEEFF] text-[#3F4CF2]"><Icon name={x.icon as IconName} size={20} /></span>
              <span className="min-w-0 flex-1 basis-[240px]">
                <span className="flex flex-wrap items-center gap-2"><b className="text-[15px] font-medium">{integrationCopy(x, ctx.lang).name}</b><span className={cx("rounded-full px-2 py-0.5 text-[12px]", tone[st.status])}>{t(label[st.status])}</span>{snap.mode === "demo" && st.status !== "not_configured" && <span className="text-[11.5px] text-ink/40">{ctx.lang === "pt-BR" ? "simulado" : "simulated"}</span>}</span>
                <span className="mt-0.5 block text-[13.5px] text-ink/60">{integrationCopy(x, ctx.lang).description}</span>
                <span className="mt-1 block text-[12.5px] text-ink/45">{t("int.lastSync")}: {st.lastSyncAt ? dateTime(st.lastSyncAt, lang, org.timezone) : t("int.never")}{st.detail ? ` · ${st.detail}` : ""}</span>
                {st.lastError && <span className="mt-1 block text-[12.5px] text-[#a33a2c]">{st.lastError}</span>}
              </span>
              <span className="flex gap-2">
                <button onClick={() => setSheet(x.id)} className="rounded-full border border-[#d9d6cb] bg-white px-4 py-2 text-[13px] hover:border-[#3F4CF2]">{st.status === "error" ? t("int.reconnect") : t("int.configure")}</button>
                {(st.status === "connected" || st.status === "error") && <button onClick={() => setSheet(x.id)} className="rounded-full px-3 py-2 text-[13px] text-ink/60 hover:bg-[#f0efe8]">{t("int.disconnect")}</button>}
              </span>
            </li>
          );
        })}
      </ul>
      {open && (
        <div className="fixed inset-0 z-[80] grid place-items-end bg-black/25 sm:place-items-center" role="dialog" aria-modal="true" aria-label={open.name} onClick={() => setSheet(null)}>
          <div className="anim-sheet w-full max-w-md rounded-t-3xl bg-[#fcfbf7] p-6 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="serif text-[24px]">{integrationCopy(open, ctx.lang).name}</h2>
            <p className="mt-2 text-[14px] text-ink/65">{integrationCopy(open, ctx.lang).description}</p>
            <p className="mt-4 text-[14px]">{open.id === "whatsapp" ? "Connecting WhatsApp uses Meta's official Embedded Signup. The Forma team guides the setup with you; no passwords are shared." : open.id === "consumer" || open.id === "csv" ? "Export the customer list and sales report and upload them in the Revenue agent (Import). No system password is needed." : "This connection is configured with the Forma team for your workspace."}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {(open.id === "consumer" || open.id === "csv") && activeAgents(snap, org.id).some((e) => e.agentId === "revenue") && <a href={ctx.link("open/revenue")} className="rounded-full bg-[#1B1E25] px-5 py-2.5 text-[14px] text-white">{ctx.lang === "pt-BR" ? "Abrir importação do Revenue" : "Open Revenue import"}</a>}
              <a href={`mailto:zylberberg.a@gmail.com?subject=${encodeURIComponent(`${open.name} — ${org.name}`)}`} className="rounded-full border border-[#d9d6cb] px-5 py-2.5 text-[14px]">{ctx.lang === "pt-BR" ? "Pedir à Forma para configurar" : "Ask Forma to set it up"}</a>
              <button onClick={() => setSheet(null)} className="rounded-full px-4 py-2.5 text-[14px] text-ink/60">{ctx.lang === "pt-BR" ? "Fechar" : "Close"}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ───────────── notifications & settings ─────────────
function NotificationsPage({ ctx }: { ctx: PageCtx }) {
  const { snap, org, t, lang } = ctx;
  const { actions } = usePortal();
  const list = snap.notifications.filter((n) => n.orgId === org.id);
  const ic: Record<string, IconName> = { approval: "clock", recommendation: "sparkle", task: "check", integration: "link", report: "chart", alert: "alert" };
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3"><h1 className="serif text-[36px] leading-tight sm:text-[44px]">{t("notif.title")}</h1>{list.some((n) => !n.readAt) && <button onClick={() => actions.markRead(org.id)} className="text-[14px] text-[#2B35C2] hover:underline">{t("notif.markAll")}</button>}</div>
      {list.length ? (
        <ul className="mt-6 divide-y divide-[#ecebe3] rounded-3xl border border-[#e4e1d6] bg-[#fcfbf7]" data-testid="notifications">
          {list.map((n) => (
            <li key={n.id}><a href={n.href ?? "#"} onClick={() => !n.readAt && actions.markRead(org.id, [n.id])} className="flex items-start gap-4 px-5 py-4 hover:bg-[#f6f5ef]">
              <span className={cx("grid h-10 w-10 shrink-0 place-items-center rounded-xl", n.kind === "alert" || n.kind === "integration" ? "bg-[#f6e4e0] text-[#a33a2c]" : "bg-[#ECEEFF] text-[#3F4CF2]")}><Icon name={ic[n.kind] ?? "bell"} size={18} /></span>
              <span className="min-w-0 flex-1"><span className={cx("block text-[14.5px] leading-snug", !n.readAt && "font-semibold")}>{n.title}</span>{n.body && <span className="block text-[13.5px] text-ink/60">{n.body}</span>}<span className="text-[12px] text-ink/45">{dateTime(n.createdAt, lang, org.timezone)}</span></span>
              {!n.readAt && <span className="mt-2 h-2.5 w-2.5 rounded-full bg-[#6f8f45]" aria-label="unread" />}
            </a></li>
          ))}
        </ul>
      ) : <Empty title={t("notif.empty")} />}
    </>
  );
}

const ROLE_TXT: Record<string, [string, string]> = { owner: ["Proprietário", "Owner"], admin: ["Administrador", "Admin"], operator: ["Operador", "Operator"], viewer: ["Leitura", "Viewer"] };
function InvitePerson({ orgId, pt }: { orgId: string; pt: boolean }) {
  const { actions } = usePortal();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"owner" | "admin" | "operator" | "viewer">("admin");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const send = async () => {
    setBusy(true); setMsg(null);
    try { await actions.invite(orgId, email.trim(), role); setMsg({ ok: true, text: pt ? `Convite enviado para ${email.trim()}.` : `Invitation sent to ${email.trim()}.` }); setEmail(""); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); } finally { setBusy(false); }
  };
  return (
    <form className="mt-5 border-t border-[#ecebe3] pt-4" onSubmit={(e) => { e.preventDefault(); send(); }} data-testid="invite-person">
      <p className="text-[14px] font-medium">{pt ? "Adicionar pessoa" : "Add a person"}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_150px]">
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@empresa.com.br" aria-label="E-mail" className="h-11 rounded-xl border border-[#d9d6cb] bg-white px-3.5 text-[14px] outline-none focus:border-[#3F4CF2]" />
        <select value={role} onChange={(e) => setRole(e.target.value as typeof role)} aria-label={pt ? "Papel" : "Role"} className="h-11 rounded-xl border border-[#d9d6cb] bg-white px-3 text-[14px]">{(["admin", "operator", "viewer", "owner"] as const).map((r) => <option key={r} value={r}>{ROLE_TXT[r][pt ? 0 : 1]}</option>)}</select>
      </div>
      <button type="submit" disabled={busy || !/\S+@\S+\.\S+/.test(email)} className="mt-3 inline-flex h-11 items-center gap-2 rounded-full bg-[#0E1014] px-5 text-[14px] font-medium text-white disabled:opacity-40"><Icon name="send" size={15} /> {pt ? "Enviar convite" : "Send invitation"}</button>
      {msg && <p className={cx("mt-2 text-[13px]", msg.ok ? "text-[#2B35C2]" : "text-[#a33a2c]")} role="status">{msg.text}</p>}
      <p className="mt-2 text-[12px] text-ink/50">{pt ? "A pessoa recebe um e-mail para entrar com segurança." : "The person gets an e-mail to sign in securely."}</p>
    </form>
  );
}

function SettingsPage({ ctx, setLang }: { ctx: PageCtx; setLang: (l: Lang) => void }) {
  const { snap, org, lang, t } = ctx;
  const { actions } = usePortal();
  const members = snap.members[org.id] ?? [];
  const role = roleIn(snap.me, org.id);
  const canBrand = role === "owner" || role === "admin" || Boolean(snap.me.staff);
  const pt = lang === "pt-BR";
  void t;
  return (
    <>
      <h1 className="serif text-[36px] leading-tight sm:text-[44px]">{ctx.lang === "pt-BR" ? "Configurações do workspace" : "Workspace settings"}</h1>
      {canBrand && (
        <section className="mt-6 rounded-3xl border border-[#e4e1d6] bg-[#fcfbf7] p-6">
          <LogoField name={org.name} logo={org.logo} onSave={(d) => actions.setLogo(org.id, d)}
            labels={pt ? { title: "Logo da empresa", hint: "Aparece discreto no topo das suas páginas, com “powered by forma.”. PNG, JPG, WebP ou SVG.", upload: "Enviar logo", replace: "Trocar logo", remove: "Remover" }
              : { title: "Company logo", hint: "Shown discreetly at the top of your pages, with “powered by forma.”. PNG, JPG, WebP or SVG.", upload: "Upload logo", replace: "Replace logo", remove: "Remove" }} />
        </section>
      )}
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <section className="rounded-3xl border border-[#e4e1d6] bg-[#fcfbf7] p-6">
          <h2 className="serif text-[22px]">{ctx.lang === "pt-BR" ? "Preferências" : "Preferences"}</h2>
          <dl className="mt-4 space-y-3 text-[14px]">
            <div className="flex justify-between gap-4"><dt className="text-ink/60">{ctx.lang === "pt-BR" ? "Empresa" : "Company"}</dt><dd>{org.name}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink/60">{ctx.lang === "pt-BR" ? "Fuso horário" : "Timezone"}</dt><dd>{org.timezone}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink/60">{ctx.lang === "pt-BR" ? "Moeda" : "Currency"}</dt><dd>{org.currency}</dd></div>
            <div className="flex items-center justify-between gap-4"><dt className="text-ink/60">{ctx.lang === "pt-BR" ? "Idioma (você)" : "Language (you)"}</dt><dd className="flex gap-1">{(["en", "pt-BR"] as Lang[]).map((l) => <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l} className={cx("rounded-full px-3 py-1 text-[13px]", lang === l ? "bg-[#1B1E25] text-white" : "bg-[#f0efe8]")}>{l === "en" ? "English" : "Português"}</button>)}</dd></div>
          </dl>
          <p className="mt-4 text-[12.5px] text-ink/50">{ctx.lang === "pt-BR" ? "Nome da empresa, fuso horário e moeda são gerenciados com a equipe Forma." : "Company name, timezone and currency are managed with the Forma team."}</p>
        </section>
        <section className="rounded-3xl border border-[#e4e1d6] bg-[#fcfbf7] p-6">
          <h2 className="serif text-[22px]">{ctx.lang === "pt-BR" ? "Pessoas" : "People"}</h2>
          {members.length ? <ul className="mt-4 divide-y divide-[#ecebe3]">{members.map((m) => <li key={m.email} className="flex items-center justify-between py-2.5 text-[14px]"><span>{m.email}</span><span className="text-ink/55">{m.role}</span></li>)}</ul>
            : <p className="mt-4 text-[14px] text-ink/60">{role ? `${pt ? "Seu papel" : "Your role"}: ${ROLE_TXT[role]?.[pt ? 0 : 1] ?? role}.` : snap.me.staff ? (pt ? "Você está vendo este workspace como equipe Forma." : "You're viewing this workspace as Forma staff.") : ""}</p>}
          {snap.me.staff ? <InvitePerson orgId={org.id} pt={pt} />
            : role === "owner" || role === "admin" ? <a href={`#/conta/${org.id}/equipe`} className="mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-[#0E1014] px-5 text-[14px] font-medium text-white" data-testid="add-person-link"><Icon name="plus" size={16} /> {pt ? "Adicionar pessoa" : "Add a person"}</a>
            : <p className="mt-3 text-[13px] text-ink/50">{pt ? "Para adicionar pessoas, fale com quem administra este workspace." : "To add people, ask whoever manages this workspace."}</p>}
        </section>
      </div>
    </>
  );
}

function Empty({ title }: { title: string }) {
  return <div className="mt-8 rounded-3xl border border-dashed border-[#d9d6cb] px-6 py-14 text-center text-[15px] text-ink/60">{title}</div>;
}
