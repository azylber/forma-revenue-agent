// Forma Rights — brand protection workspace (dark forest).
//   Visão geral · Descobrir · Ativos protegidos · Fila de revisão · Investigações · Vendedores e domínios ·
//   Notificações e remoções · Relatórios · Configurações · Ajuda.
// Detection is real (Google Vision Web + Logo Detection, PDQ computed in the browser and compared by the database).
// Nothing is sent or reported by the system: people review, decide and act through official channels.
import { useEffect, useState, type ReactNode } from "react";
import { tx } from "../../agents/client";
import { Icon, type IconName } from "../icons";
import { cx, useTitle, ThemeToggle } from "../ui";
import { OrgLogo } from "../portal/logo";
import { SignedOutAgent, useAgentAccess, type AgentCtx } from "./shell";
import { base, StoreProvider, useStore, Note } from "./rights-shared";
import { Overview } from "./rights-overview";
import { Assets } from "./rights-assets";
import { Discover } from "./rights-discover";
import { Review } from "./rights-review";
import { CaseView, Cases } from "./rights-cases";
import { Help, Notices, Reports, Sellers, Settings } from "./rights-more";
import { Brand } from "./rights-brand";

type Route = "overview" | "brand" | "discover" | "assets" | "review" | "cases" | "sellers" | "notices" | "reports" | "settings" | "help";
const ROUTES: Record<string, Route> = {
  "": "overview", marca: "brand", descobrir: "discover", ativos: "assets", revisao: "review", candidates: "review", casos: "cases", investigations: "cases",
  vendedores: "sellers", notificacoes: "notices", relatorios: "reports", configuracoes: "settings", ajuda: "help",
};
export const PATH: Record<Route, string> = {
  overview: "", brand: "/marca", discover: "/descobrir", assets: "/ativos", review: "/revisao", cases: "/casos", sellers: "/vendedores", notices: "/notificacoes", reports: "/relatorios", settings: "/configuracoes", help: "/ajuda",
};

export function RightsApp({ ws, tab = "", id }: { ws: string; tab?: string; id?: string }) {
  const { session, api, state, ctx, err } = useAgentAccess("rights", ws);
  const route = ROUTES[tab] ?? "overview";
  const TITLES: Record<Route, string> = { overview: tx("Visão geral", "Overview"), brand: tx("Minha marca", "My brand"), discover: tx("Descobrir", "Discover"), assets: tx("Ativos protegidos", "Protected assets"), review: tx("Fila de revisão", "Review queue"), cases: tx("Investigações", "Investigations"), sellers: tx("Vendedores e domínios", "Sellers and domains"), notices: tx("Notificações e remoções", "Notices and removals"), reports: tx("Relatórios", "Reports"), settings: tx("Configurações", "Settings"), help: tx("Ajuda", "Help") };
  useTitle([TITLES[route], "Ivo", ctx?.wsName]);
  if (!session || !api) return <SignedOutAgent />;
  if (state !== "ready" || !ctx) {
    return (
      <div className="rights portal grid min-h-dvh place-items-center bg-r-bg px-6 text-r-text" data-testid="rights-app">
        {state === "loading" ? <p className="text-r-muted" role="status">{tx("Carregando…", "Loading…")}</p>
          : state === "denied" ? (
            <div className="max-w-md text-center" data-testid="denied">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-r-line bg-r-surface text-r-accent"><Icon name="lock" size={24} /></span>
              <h1 className="serif mt-5 text-[28px]">{tx("Este agente não está ativo neste workspace.", "This agent isn't active in this workspace.")}</h1>
              <a href={`#/workspace?org=${ws}`} className="mt-6 inline-block rounded-xl bg-r-accent px-5 py-2.5 text-[14px] font-semibold text-r-on">{tx("Voltar ao workspace", "Back to workspace")}</a>
            </div>
          ) : <div className="max-w-md"><Note tone="bad">{err}</Note></div>}
      </div>
    );
  }
  return (
    <StoreProvider c={ctx}>
      <Shell c={ctx} route={route}>
        {route === "overview" ? <Overview /> : route === "brand" ? <Brand /> : route === "discover" ? <Discover imageId={id} /> : route === "assets" ? <Assets openId={id} />
          : route === "review" ? <Review openId={id} /> : route === "cases" ? (id ? <CaseView key={id} id={id} /> : <Cases />)
          : route === "sellers" ? <Sellers /> : route === "notices" ? <Notices /> : route === "reports" ? <Reports /> : route === "settings" ? <Settings /> : <Help />}
      </Shell>
    </StoreProvider>
  );
}

function Shell({ c, route, children }: { c: AgentCtx; route: Route; children: ReactNode }) {
  const s = useStore();
  const [menu, setMenu] = useState(false);
  const queue = s.findings.filter((f) => f.status === "new").length;
  const open = s.cases.filter((x) => x.status !== "closed").length;
  const main: [Route, string, IconName, number?][] = [
    ["overview", tx("Visão geral", "Overview"), "home"],
    ["brand", tx("Minha marca", "My brand"), "tag"],
    ["discover", tx("Descobrir", "Discover"), "scan"],
    ["assets", tx("Ativos protegidos", "Protected assets"), "shield"],
    ["review", tx("Fila de revisão", "Review queue"), "inbox", s.loaded ? queue : undefined],
    ["cases", tx("Investigações", "Investigations"), "folder", s.loaded ? open : undefined],
    ["sellers", tx("Vendedores e domínios", "Sellers and domains"), "store"],
    ["notices", tx("Notificações e remoções", "Notices and removals"), "mail"],
    ["reports", tx("Relatórios", "Reports"), "chart"],
  ];
  const foot: [Route, string, IconName][] = [["settings", tx("Configurações", "Settings"), "settings"], ["help", tx("Ajuda", "Help"), "help"]];
  const link = ([r, label, ic, n]: [Route, string, IconName, number?]) => (
    <a key={r} href={`${base(c.ws)}${PATH[r]}`} onClick={() => setMenu(false)} aria-current={route === r ? "page" : undefined} data-testid={`nav-${r}`}
      className={cx("group flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px] transition-colors", route === r ? "bg-r-elev font-medium text-r-text" : "text-r-muted hover:bg-r-surface hover:text-r-text")}>
      <Icon name={ic} size={18} className={route === r ? "text-r-accent" : ""} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {n ? <span className="rounded-full bg-r-accent/15 px-2 text-[12px] font-semibold leading-5 text-r-accent">{n > 999 ? "999+" : n}</span> : null}
    </a>
  );
  const brand = (
    <a href={`#/workspace?org=${c.ws}`} className="flex min-w-0 items-center gap-2.5" aria-label={tx("Ir para a página da organização", "Go to the organization page")} data-testid="brand-org">
      {c.logo ? <OrgLogo src={c.logo} name={c.wsName} className="!h-7" /> : <span className="serif text-[26px] font-semibold leading-none tracking-[-0.035em] text-r-text">forma<span className="text-r-accent">.</span></span>}
      <span className="rounded-md border border-r-line px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-r-accent">Rights</span>
    </a>
  );
  const [clients, setClients] = useState<{ workspace_id: string; name: string; brand: string | null; pending: number }[]>([]);
  useEffect(() => { c.client.rpc<typeof clients>("rights_agency_overview", {}).then((r) => setClients(Array.isArray(r) ? r : [])).catch(() => setClients([])); }, [c.ws]); // eslint-disable-line react-hooks/exhaustive-deps
  const sw = clients.length > 1 ? (
    <label className="mt-2 block" data-testid="client-switch"><span className="sr-only">{tx("Trocar de cliente", "Switch client")}</span>
      <select className="h-9 w-full rounded-xl border border-r-line bg-r-surface px-2.5 text-[13px] text-r-text" value={c.ws} onChange={(e) => { location.hash = `#/rights/${e.target.value}${location.hash.match(/^#\/rights\/[^/]+(\/(?:revisao|marca|descobrir|ativos|casos|relatorios))/)?.[1] ?? ""}`; }}>
        {clients.map((x) => <option key={x.workspace_id} value={x.workspace_id}>{x.brand || x.name}{x.pending ? ` · ${x.pending}` : ""}</option>)}
      </select></label>
  ) : null;
  const org = (<>
    <a href={`#/workspace?org=${c.ws}`} className="mt-5 block rounded-xl border border-r-line bg-r-surface px-3 py-2.5 transition-colors hover:border-r-accent/50" data-testid="org-card" title={tx("Ir para a página da organização", "Go to the organization page")}>
      <p className="text-[11px] uppercase tracking-[0.12em] text-r-muted/80">{tx("Organização", "Organization")}</p>
      <p className="truncate text-[14px] font-medium text-r-text" data-testid="org-name">{c.wsName || "—"}</p>
    </a>
    {sw}
  </>);
  const bottom = (
    <div className="grid grid-cols-1 gap-0.5 border-t border-r-line pt-3">
      {foot.map(link)}
      <ThemeToggle className="h-10" />
      {c.staff && <a href="#/admin" className="flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px] text-r-muted hover:bg-r-surface hover:text-r-text" data-testid="to-control"><Icon name="cpu" size={18} /> {tx("Painel da Forma (Control)", "Forma panel (Control)")}</a>}
      <a href={`#/workspace?org=${c.ws}`} className="flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px] text-r-muted hover:bg-r-surface hover:text-r-text" data-testid="back-workspace">
        <Icon name="arrowLeft" size={18} /> {tx("Voltar ao workspace", "Back to workspace")}
      </a>
    </div>
  );
  return (
    <div className="rights portal min-h-dvh bg-r-bg text-r-text lg:grid lg:grid-cols-[256px_minmax(0,1fr)]" data-testid="rights-app">
      <div className="hidden border-r border-r-line bg-r-side lg:block">
        <aside className="scroll-thin sticky top-0 flex h-dvh flex-col overflow-y-auto px-4 pb-4 pt-6" aria-label="Forma Rights">
          {brand}{org}
          <nav className="mt-5 grid grid-cols-1 gap-0.5" aria-label={tx("Navegação", "Navigation")}>{main.map(link)}</nav>
          <div className="mt-auto pt-6">{bottom}</div>
        </aside>
      </div>
      <header className="sticky top-0 z-40 border-b border-r-line bg-r-side/95 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden">
        <div className="flex h-14 items-center justify-between gap-3 px-4">
          {brand}
          <button onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label={tx("Menu", "Menu")} className="grid h-10 w-10 place-items-center rounded-xl border border-r-line text-r-text" data-testid="menu"><Icon name={menu ? "x" : "menu"} size={20} /></button>
        </div>
        {menu && <div className="max-h-[calc(100dvh-56px)] overflow-y-auto border-t border-r-line px-4 pb-4">{org}<nav className="mt-3 grid grid-cols-1 gap-0.5">{main.map(link)}</nav><div className="mt-3">{bottom}</div></div>}
      </header>
      <main className="min-w-0 px-4 pb-16 pt-6 sm:px-6 lg:px-10 lg:pt-9" id="main">
        {s.error && <div className="mb-4"><Note tone="bad">{s.error}</Note></div>}
        {children}
      </main>
    </div>
  );
}
