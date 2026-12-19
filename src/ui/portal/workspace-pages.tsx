// Forma Workspace — customer pages. Navigation (sidebar on desktop, header + bottom bar on mobile), Início built
// around observable impact per agent, every agent on Home (contracted open, the rest locked), product-led discovery pages with an
// activation request in a modal, Minha assinatura and Mais.
// Rules: only metrics the Impact Engine actually records; unavailable ≠ no activity ≠ zero; no combined money totals;
// demo data labelled; nothing activated or charged automatically — requests go to the Forma team.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AGENT_DEMO } from "../../portal/catalog";
import { agentCopy, dateTime, money, type T } from "../../portal/i18n";
import { activeAgents, cardState, roleIn, type AgentImpact, type AttentionItem, type CatalogAgent, type CardState, type Impact, type Lang, type Org, type Snapshot } from "../../portal/types";
import { Icon, type IconName } from "../icons";
import { cx } from "../ui";
import { usePortal } from "./context";
import { card, fmt, KEY, L, METRICS, REASON, rolling, useImpact, variation } from "./impact-ui";
import { OrgLogo, PoweredBy } from "./logo";
import { AgentHero, Face, personaOf } from "./personas";

export interface PageCtx { snap: Snapshot; org: Org; t: T; lang: Lang; link: (p: string) => string; query: URLSearchParams }
const FOREST = "#0E1014";
export { L };
const iconOf = (a: CatalogAgent) => a.icon as IconName;

/** Customer-facing name: Contract Intelligence is shown as "contracts." (ids, routes and data unchanged). */
export const displayName = (a: CatalogAgent) => (a.id === "contract-intelligence" ? "Contracts" : a.name);
export function Word({ a, className }: { a: CatalogAgent; className?: string }) {
  return <span className={cx("serif", className)}>{displayName(a).split(" ")[0].toLowerCase()}<span className="text-[#8F98FF]">.</span></span>;
}
export const word = (a: CatalogAgent, cls?: string) => <Word a={a} className={cls} />;

// ───────────── discovery content (business language first) ─────────────
interface Discovery { headline: string; problem: string; benefits: [IconName, string][]; steps: string[]; needs: string[]; outcomes: string[]; limits: string[]; hint: string }
const DISCOVERY: Record<string, Discovery> = {
  revenue: { headline: "Recupere clientes e estimule novas compras.", problem: "Clientes somem sem aviso, e campanhas genéricas no WhatsApp gastam dinheiro e incomodam quem não quer receber.",
    benefits: [["users", "Encontra clientes inativos e de maior valor"], ["send", "Prepara campanhas para sua aprovação"], ["shield", "Respeita consentimento e descadastro"], ["chart", "Mede os pedidos depois de cada campanha"]],
    steps: ["Importe sua base de clientes e pedidos.", "O agente encontra quem vale a pena contatar.", "Você revisa e aprova cada campanha.", "As mensagens saem pelo WhatsApp oficial.", "Os pedidos seguintes são associados à campanha."],
    needs: ["Planilha de clientes e pedidos (ou exportação do seu sistema)", "WhatsApp Business oficial para envios reais"], outcomes: ["Pedidos e receita associados a cada campanha", "Clientes reativados"],
    limits: ["Pedidos associados a uma campanha não provam que ela os causou.", "Nada é enviado sem a sua aprovação."], hint: "Traz de volta quem parou de comprar, com campanhas no WhatsApp aprovadas por você. Você vai medir quantos clientes responderam." },
  sales: { headline: "Transforme conversas em oportunidades de venda.", problem: "Visitantes desistem quando não acham a resposta ou precisam esperar alguém no WhatsApp para montar o pedido.",
    benefits: [["chat", "Atende e recomenda produtos no seu site"], ["bag", "Monta o pedido e calcula o valor"], ["send", "Entrega o pedido pronto no seu WhatsApp"]],
    steps: ["Indicamos o endereço do seu site e o WhatsApp que recebe pedidos.", "O chat lê o catálogo e as informações publicadas.", "Você instala uma linha de código no site.", "O cliente tira dúvidas e monta o pedido.", "O pedido chega pronto no seu WhatsApp."],
    needs: ["Site com produtos ou serviços publicados", "Um número de WhatsApp para receber pedidos"], outcomes: ["Conversas no site", "Pedidos encaminhados ao WhatsApp"],
    limits: ["Abrir o pedido no WhatsApp não confirma a venda.", "Dúvidas que ele não sabe responder vão para a sua equipe."], hint: "Atende quem chega no seu site e entrega o pedido pronto no WhatsApp. Você vai medir pedidos preparados e o valor dos carrinhos." },
  support: { headline: "Atenda seus clientes com rapidez, a qualquer hora.", problem: "As mesmas perguntas chegam todos os dias e ocupam a equipe, principalmente fora do horário.",
    benefits: [["chat", "Responde perguntas frequentes"], ["clock", "Funciona fora do horário"], ["users", "Passa para a equipe quando precisa de uma pessoa"]],
    steps: ["Reunimos as respostas que sua empresa já usa.", "Configuramos os canais.", "O agente responde e encaminha o que não sabe."], needs: ["Perguntas e respostas mais comuns", "Canal de atendimento"],
    outcomes: ["Perguntas respondidas", "Conversas encaminhadas à equipe"], limits: ["Em desenvolvimento: ainda não está disponível para contratação."], hint: "Se sua equipe recebe perguntas recorrentes pelo WhatsApp, o support. pode ajudar a automatizar essas respostas." },
  knowledge: { headline: "O conhecimento da sua empresa, sempre à mão.", problem: "Informação importante fica espalhada em documentos que ninguém encontra quando precisa.",
    benefits: [["search", "Busca em documentos internos"], ["file", "Respostas com a fonte"]], steps: ["Reunimos seus documentos.", "A equipe pergunta e recebe respostas com a fonte."],
    needs: ["Documentos internos"], outcomes: ["Perguntas respondidas com fonte"], limits: ["Em desenvolvimento: ainda não está disponível para contratação."], hint: "Se sua equipe perde tempo procurando informações em documentos, o knowledge. pode ajudar." },
  operations: { headline: "Menos trabalho manual. Mais tempo para o seu negócio.", problem: "Documentos como notas fiscais viram digitação manual e retrabalho.",
    benefits: [["file", "Extrai dados de documentos"], ["check", "Etapas de aprovação"]], steps: ["Mapeamos a rotina.", "O agente organiza os documentos.", "Uma pessoa aprova."],
    needs: ["Os documentos da rotina"], outcomes: ["Documentos processados"], limits: ["Em desenvolvimento: ainda não está disponível para contratação."], hint: "Se sua equipe digita dados de notas fiscais à mão, o operations. pode ajudar." },
  rights: { headline: "Proteja sua marca na internet.", problem: "Imagens dos seus produtos aparecem em sites e anúncios que você não autorizou, e é difícil achar, comparar e documentar tudo.",
    benefits: [["search", "Encontra possíveis usos não autorizados"], ["image", "Compara imagens e reúne evidências"], ["folder", "Organiza investigações"], ["mail", "Prepara notificações para sua aprovação"]],
    steps: ["Cadastre ou importe seus produtos.", "Encontre correspondências visuais.", "Revise os resultados.", "Organize investigações e evidências.", "Prepare notificações para aprovação humana."],
    needs: ["Fotos oficiais dos seus produtos", "Alguém para revisar os resultados"], outcomes: ["Correspondências revisadas", "Casos documentados com evidências"],
    limits: ["Semelhança visual não prova violação.", "A busca não cobre a internet inteira e não garante remoções.", "Nenhuma notificação é enviada sem aprovação."], hint: "Encontra cópias das fotos dos seus produtos e organiza as evidências. Você vai medir as ocorrências validadas pela sua equipe." },
  "contract-intelligence": { headline: "Revise contratos com mais confiança.", problem: "Comparar versões de contratos e achar o que mudou leva horas e é fácil deixar passar uma cláusula.",
    benefits: [["file", "Compara versões automaticamente"], ["scale", "Classifica mudanças do seu ponto de vista"], ["obligation", "Lista obrigações e prazos"], ["chat", "Responde perguntas citando a página"]],
    steps: ["Envie as duas versões do contrato.", "Escolha de que lado você está.", "Veja o que mudou, riscos e prazos.", "Pergunte e receba a resposta com a página."],
    needs: ["Contratos em PDF ou texto"], outcomes: ["Contratos analisados"], limits: ["Não é aconselhamento jurídico.", "PDFs escaneados podem ter leitura imperfeita."], hint: "Compara versões de contratos com fornecedores e clientes. Você vai medir as alterações relevantes identificadas." },
};


// ───────────── navigation ─────────────
type NavId = "" | "agents" | "explore" | "approvals" | "reports" | "subscription" | "settings";
export function navOf(section: string): NavId | "more" {
  // Home is the work desk (what needs a decision, the contracted agents); the catalog of other agents has its own page.
  if (section === "") return "";
  if (section === "explore" || section === "agents") return "explore";
  if (section === "approvals") return "approvals";
  if (section === "site" || section === "sales" || section === "open") return "agents";
  if (section === "reports") return "reports";
  if (section === "subscription") return "subscription";
  if (section === "settings" || section === "integrations") return "settings";
  return "more";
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

function OrgPicker({ ctx, dark }: { ctx: PageCtx; dark?: boolean }) {
  const { snap, org, query } = ctx;
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, useCallback(() => setOpen(false), []));
  const multi = snap.orgs.length > 1;
  const qs = (id: string) => { const p = new URLSearchParams(query); p.set("org", id); return `?${p.toString()}`; };
  return (
    <div className="relative min-w-0" ref={ref}>
      <button onClick={() => multi && setOpen((o) => !o)} aria-expanded={multi ? open : undefined} aria-label={L(ctx, "Trocar de empresa", "Switch company")} data-testid="org-picker"
        className={cx("flex w-full min-w-0 items-center gap-2.5 rounded-xl px-2.5 py-2 text-left", dark ? "bg-white/[0.06] hover:bg-white/10" : "hover:bg-white/10", !multi && "cursor-default")}>
        {<span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#f6f3e8] text-[12px] font-semibold text-[#0E1014]">{org.name.slice(0, 2).toUpperCase()}</span>}
        <span className="min-w-0 flex-1"><span className="block text-[11px] text-white/55">{L(ctx, "Empresa", "Company")}</span><span className="block truncate text-[14px] font-medium text-white">{org.name}</span></span>
        {multi && <Icon name="chevronDown" size={15} className="shrink-0 text-white/60" />}
      </button>
      {open && (
        <div className="anim-rise absolute left-0 top-14 z-50 w-64 rounded-2xl border border-[#e0e2d7] bg-white p-1.5 text-[#16181D] shadow-2xl">
          {snap.orgs.map((o) => (
            <a key={o.id} href={`#/workspace${qs(o.id)}`} onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13.5px] hover:bg-[#f2f1ea]">
              {o.id === org.id ? <Icon name="check" size={15} className="text-[#3F4CF2]" /> : <span className="w-[15px]" />}<span className="truncate">{o.name}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

function Brand({ ctx, compact }: { ctx: PageCtx; compact?: boolean }) {
  const { org, link } = ctx;
  if (org.logo) return (
    <a href={link("")} className="flex min-w-0 shrink-0 flex-col items-start gap-1" aria-label={`${org.name} · Início`}>
      <OrgLogo src={org.logo} name={org.name} className={compact ? "!h-8" : ""} />
      {!compact && <PoweredBy className="text-white/60" />}
    </a>
  );
  return <a href={link("")} className={cx("serif shrink-0 font-semibold tracking-[-0.03em]", compact ? "text-[24px]" : "px-2 text-[28px]")} aria-label="forma. Início">forma<span className="text-[#C3C9FF]">.</span></a>;
}

/** Desktop sidebar + mobile header/bottom bar. Organization context travels in ?org= on every link. */
export function Shell({ ctx, section, top, children }: { ctx: PageCtx; section: string; top: ReactNode; children: ReactNode }) {
  const { snap, org, link } = ctx;
  const nav = navOf(section);
  const actives = activeAgents(snap, org.id).map((e) => snap.catalog.find((c) => c.id === e.agentId)).filter(Boolean) as CatalogAgent[];
  const item = (id: NavId, label: string, ic: IconName, extra?: ReactNode) => (
    <a href={link(id)} aria-current={nav === id ? "page" : undefined} data-testid={`nav-${id || "home"}`}
      className={cx("flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px] transition-colors", nav === id ? "bg-white/12 font-medium text-white" : "text-white/70 hover:bg-white/[0.06] hover:text-white")}>
      <Icon name={ic} size={18} /> <span className="min-w-0 flex-1 truncate">{label}</span>{extra}
    </a>
  );
  const pending = snap.requests.filter((r) => r.orgId === org.id && r.status === "pending").length;
  const waiting = useAttention(ctx)?.length ?? 0;
  const others = snap.catalog.some((a) => a.availability !== "retired" && !actives.some((m) => m.id === a.id));
  const badge = (n: number) => (n ? <span className="rounded-full bg-[#C3C9FF] px-1.5 text-[11.5px] font-semibold text-[#0E1014]" data-testid="approvals-badge">{n}</span> : undefined);
  return (
    <div className="portal min-h-dvh bg-[#f6f4ee] text-[#16181D] lg:grid lg:grid-cols-[252px_minmax(0,1fr)]">
      <div className="hidden lg:block" style={{ background: FOREST }}>
        <aside className="sticky top-0 flex h-dvh flex-col overflow-y-auto px-3.5 pb-4 pt-5 text-white" aria-label="Workspace">
          <header><Brand ctx={ctx} /></header>
          <div className="mt-4"><OrgPicker ctx={ctx} dark /></div>
          <nav className="mt-5 grid gap-0.5" aria-label={L(ctx, "Navegação", "Navigation")}>
            {item("", L(ctx, "Início", "Home"), "home")}
            {actives.length > 0 && <p className="mt-3 px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-white/40">{L(ctx, "Agentes contratados", "Your agents")}</p>}
            {actives.length > 0 && (
              <ul className="mb-2 grid gap-0.5" data-testid="nav-actives">
                {actives.map((a) => <li key={a.id}><a href={link(`open/${a.id}`)} className="flex h-9 items-center gap-2 rounded-lg px-2.5 text-[14px] text-white/75 hover:bg-white/[0.06] hover:text-white">{personaOf(a) ? <img src={personaOf(a)!.img} alt="" className="h-6 w-6 rounded-full object-cover" style={{ objectPosition: "50% 18%" }} /> : <span className="h-1.5 w-1.5 rounded-full bg-[#C3C9FF]" />}<Word a={a} className="text-[15px]" />{personaOf(a) && <span className="text-[12px] text-white/50">{personaOf(a)!.name}</span>}</a></li>)}
              </ul>
            )}
            {item("approvals", L(ctx, "Aprovações", "Approvals"), "checkCircle", badge(waiting))}
            {item("reports", L(ctx, "Resultados", "Results"), "chart")}
            {others && item("explore", L(ctx, "Explorar agentes", "Explore agents"), "sparkle")}
            {item("subscription", L(ctx, "Assinatura", "Subscription"), "card", pending ? <span className="rounded-full bg-[#C3C9FF]/20 px-1.5 text-[11.5px] text-[#cfe0b6]">{pending}</span> : undefined)}
            {item("settings", L(ctx, "Configurações", "Settings"), "settings")}
          </nav>
          <div className="mt-auto grid gap-0.5 border-t border-white/10 pt-3">
            <a href={helpHref(ctx)} className="flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px] text-white/70 hover:bg-white/[0.06] hover:text-white" data-testid="nav-help"><Icon name="help" size={18} /> {L(ctx, "Ajuda", "Help")}</a>
            {snap.mode === "demo" && <span className="mx-3 mt-1 rounded-full bg-white/10 px-2 py-1 text-center text-[11.5px] text-white/70">{L(ctx, "Dados fictícios de demonstração", "Fictional demo data")}</span>}
          </div>
        </aside>
      </div>
      <div className="min-w-0">
        <header className="sticky top-0 z-40 pt-[env(safe-area-inset-top)] text-white lg:static lg:bg-transparent lg:pt-0 lg:text-[#16181D]" style={{ background: undefined }}>
          <div className="flex h-14 items-center gap-2 px-3 lg:hidden" style={{ background: FOREST }}>
            <Brand ctx={ctx} compact />
            <div className="min-w-0 flex-1"><OrgPicker ctx={ctx} /></div>
            {top}
          </div>
          <div className="mx-auto hidden h-16 max-w-[1240px] items-center justify-end gap-1.5 px-8 lg:flex">{top}</div>
        </header>
        <main id="conteudo" className="mx-auto max-w-[1240px] px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-16 lg:pt-1">{children}</main>
        <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-[#e0e2d7] bg-[#f6f4ee]/95 backdrop-blur lg:hidden" aria-label={L(ctx, "Navegação", "Navigation")}>
          <div className="mx-auto grid max-w-md grid-cols-4 px-2 pt-1.5">
            {([["", "home", L(ctx, "Início", "Home")], ["approvals", "checkCircle", L(ctx, "Aprovações", "Approvals")], ["reports", "chart", L(ctx, "Resultados", "Results")], ["more", "menu", L(ctx, "Mais", "More")]] as [string, IconName, string][]).map(([id, ic, label]) => {
              const on = id === "more" ? ["subscription", "settings", "more", "explore"].includes(nav) : id === "" ? nav === "" || nav === "agents" : nav === id;
              return <a key={id} href={link(id)} aria-current={on ? "page" : undefined} data-testid={`tab-${id || "home"}`} className={cx("relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[11.5px]", on ? "font-semibold text-[#2B35C2]" : "text-[#6B6B66]")}><Icon name={ic} size={22} /> {label}{id === "approvals" && waiting > 0 && <span className="absolute right-[22%] top-1 rounded-full bg-[#3F4CF2] px-1.5 text-[10.5px] font-semibold text-white">{waiting}</span>}</a>;
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}

const RECENT: Record<string, [string, string]> = {
  menu_refreshed: ["Cardápio atualizado a partir do site", "Menu refreshed from the site"], whatsapp_order_click: ["Pedido preparado para envio pelo WhatsApp", "Order prepared for WhatsApp"],
  investigation_opened: ["Investigação documentada", "Investigation documented"], notice_prepared: ["Notificação preparada para aprovação", "Notice prepared for approval"],
  search_completed: ["Busca de proteção de marca concluída", "Brand protection search completed"], comparison_completed: ["Comparação de contrato concluída", "Contract comparison completed"],
  campaign_aguardando_aprovacao: ["Campanha pronta para aprovação", "Campaign ready for approval"], campaign_agendada: ["Campanha aprovada e agendada", "Campaign approved and scheduled"],
  campaign_em_andamento: ["Campanha em envio", "Campaign sending"], campaign_concluida: ["Campanha concluída", "Campaign completed"],
};

// ───────────── shared ─────────────
const btnPrimary = "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#0E1014] px-5 text-[14.5px] font-medium text-white transition hover:bg-[#2c3d26]";
const btnLine = "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#d6d8cc] bg-white px-5 text-[14.5px] font-medium hover:border-[#3F4CF2]";
const actives = (ctx: PageCtx) => activeAgents(ctx.snap, ctx.org.id).map((e) => ctx.snap.catalog.find((c) => c.id === e.agentId)).filter(Boolean) as CatalogAgent[];
const Illustrative = ({ ctx }: { ctx: PageCtx }) => <p className="inline-block rounded-full bg-[#ECEEFF] px-3 py-1 text-[12.5px] text-[#3F4CF2]">{L(ctx, "Demonstração ilustrativa · dados fictícios", "Illustrative demo · fictional data")}</p>;

// ───────────── Início ─────────────
function Period({ ctx, days, set }: { ctx: PageCtx; days: number; set: (d: number) => void }) {
  return (
    <div role="group" aria-label={L(ctx, "Período", "Period")} className="inline-flex rounded-full border border-[#e0e2d7] bg-white p-1" data-testid="range">
      {[7, 30, 90].map((d) => <button key={d} onClick={() => set(d)} aria-pressed={days === d} className={cx("min-h-[36px] rounded-full px-3.5 text-[13.5px]", days === d ? "bg-[#0E1014] font-medium text-white" : "text-[#5B5B57]")}>{d} {L(ctx, "dias", "days")}</button>)}
    </div>
  );
}

// Support address: one place, set at build time (FORMA_SUPPORT_EMAIL) when a company address exists.
export const SUPPORT_EMAIL = process.env.FORMA_SUPPORT_EMAIL || "zylberberg.a@gmail.com";
export const helpHref = (ctx: PageCtx) => `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`${L(ctx, "Ajuda", "Help")} — ${ctx.org.name}`)}`;

// ───────────── o que precisa de uma decisão ─────────────
const plural = (ctx: PageCtx, n: number, pt: [string, string], en: [string, string]) => `${n} ${L(ctx, n === 1 ? pt[0] : pt[1], n === 1 ? en[0] : en[1])}`;
/** One line per pending item, in the person's words. Only real pending work recorded by the agents. */
export function attentionText(ctx: PageCtx, x: AttentionItem): string {
  switch (x.id) {
    case "campaigns_awaiting": return plural(ctx, x.value, ["campanha aguardando sua aprovação", "campanhas aguardando sua aprovação"], ["campaign awaiting your approval", "campaigns awaiting your approval"]);
    case "findings_awaiting": return plural(ctx, x.value, ["ocorrência aguardando revisão", "ocorrências aguardando revisão"], ["finding awaiting review", "findings awaiting review"]);
    case "notices_awaiting": return plural(ctx, x.value, ["notificação aguardando aprovação", "notificações aguardando aprovação"], ["notice awaiting approval", "notices awaiting approval"]);
    case "contract_points": return plural(ctx, x.value, ["ponto contratual para verificar", "pontos contratuais para verificar"], ["contract point to verify", "contract points to verify"]);
    case "menu_held": return L(ctx, "Atualização do catálogo aguardando sua revisão", "Catalog update awaiting your review");
    case "integration_error": return L(ctx, `Integração com falha${x.provider ? `: ${x.provider}` : ""}`, `Integration failing${x.provider ? `: ${x.provider}` : ""}`);
    default: return x.id;
  }
}
const attentionCache = new Map<string, { at: number; p: Promise<Impact> }>();
/** Pending items for the sidebar badge and the Aprovações page (one request per organization, reused for a minute). */
export function useAttention(ctx: PageCtx): AttentionItem[] | null {
  const { actions } = usePortal();
  const [items, set] = useState<AttentionItem[] | null>(null);
  useEffect(() => {
    let alive = true;
    const hit = attentionCache.get(ctx.org.id);
    const p = hit && Date.now() - hit.at < 60_000 ? hit.p : (() => { const r = rolling(30, ctx.lang); const q = actions.impact(ctx.org.id, r.from, r.to); attentionCache.set(ctx.org.id, { at: Date.now(), p: q }); return q; })();
    p.then((x) => alive && set(x?.attention ?? [])).catch(() => { attentionCache.delete(ctx.org.id); if (alive) set([]); });
    return () => { alive = false; };
  }, [actions, ctx.org.id, ctx.lang, ctx.snap.entitlements]); // eslint-disable-line react-hooks/exhaustive-deps
  return items;
}
function AttentionList({ ctx, items }: { ctx: PageCtx; items: AttentionItem[] }) {
  return (
    <ul className={cx(card, "divide-y divide-[#ecebe3] overflow-hidden")} data-testid="attention-list">
      {items.map((x, i) => { const a = ctx.snap.catalog.find((c) => c.id === x.agent); const who = a ? personaOf(a)?.name ?? displayName(a) : L(ctx, "Integrações", "Integrations");
        return <li key={`${x.id}-${i}`}><a href={x.href} className="group flex min-h-[64px] items-center gap-3.5 px-4 py-3 hover:bg-[#f3f2ec] sm:px-5" data-testid={`attention-${x.id}`}>
          {a && personaOf(a) ? <Face a={a} size={44} /> : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#f6ecd9] text-[#6e5012]"><Icon name={a ? iconOf(a) : "link"} size={19} /></span>}
          <span className="min-w-0 flex-1"><b className="block text-[13px] font-semibold text-[#5B5B57]">{who}</b><span className="block text-[15.5px] font-medium leading-snug">{attentionText(ctx, x)}</span></span>
          <span className="hidden shrink-0 text-[14px] font-semibold text-[#2B35C2] sm:inline">{L(ctx, "Resolver", "Resolve")}</span><Icon name="arrowRight" size={17} className="shrink-0 text-[#2B35C2] transition-transform group-hover:translate-x-0.5" />
        </a></li>; })}
    </ul>
  );
}

export function Home({ ctx }: { ctx: PageCtx }) {
  const { snap, org, link } = ctx;
  const [days, setDays] = useState(30);
  const p = useMemo(() => rolling(days, ctx.lang), [days, ctx.lang]);
  const imp = useImpact(ctx, p);
  const mine = actives(ctx);
  const others = snap.catalog.filter((a) => a.availability !== "retired" && !mine.some((m) => m.id === a.id));
  const attention = imp?.attention ?? [];
  return (
    <div data-testid="home">
      {(snap.joined ?? 0) > 0 && snap.orgs.length > 1 && <p className="mb-4 rounded-2xl border border-[#c9cdfb] bg-[#eef0ff] px-4 py-3 text-[14px] text-[#2B35C2]" role="status" data-testid="joined">{L(ctx, snap.joined === 1 ? "Você foi adicionado a uma nova organização. Troque de organização no menu para acessá-la." : `Você foi adicionado a ${snap.joined} novas organizações. Troque de organização no menu para acessá-las.`, snap.joined === 1 ? "You were added to a new organization. Switch organization in the menu to open it." : `You were added to ${snap.joined} new organizations. Switch organization in the menu to open them.`)}</p>}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 basis-[300px] grow">
          <h1 className="serif text-[28px] leading-[1.1] sm:text-[32px]" data-testid="greeting">{L(ctx, `Olá, ${org.name}.`, `Hello, ${org.name}.`)}</h1>
          <p className="mt-1 text-[15px] text-[#5B5B57]">{L(ctx, "Veja o que seus agentes estão fazendo pelo seu negócio.", "See what your agents are doing for your business.")}</p>
        </div>
        <Period ctx={ctx} days={days} set={setDays} />
      </header>
      {imp?.illustrative && <div className="mt-3"><Illustrative ctx={ctx} /></div>}

      {mine.length > 0 && (
        <section className="mt-6" aria-labelledby="attention" data-testid="attention">
          <h2 id="attention" className="serif text-[20px]">{L(ctx, "Precisam da sua atenção", "Need your attention")}</h2>
          {imp === undefined ? <p className="mt-2 text-[14px] text-[#5B5B57]" role="status">{L(ctx, "Carregando…", "Loading…")}</p>
            : attention.length ? <div className="mt-3"><AttentionList ctx={ctx} items={attention} /></div>
            : <p className={cx(card, "mt-3 flex items-center gap-3 px-5 py-4 text-[14.5px] text-[#4A4A47]")} data-testid="attention-empty"><Icon name="checkCircle" size={19} className="shrink-0 text-[#3f6b2e]" />{L(ctx, "Tudo em dia. Nada precisa da sua decisão agora.", "All clear. Nothing needs your decision right now.")}</p>}
        </section>
      )}

      <section className="mt-7" aria-labelledby="impact" data-testid="impact">
        <h2 id="impact" className="serif text-[20px]">{L(ctx, "Seus agentes", "Your agents")}</h2>
        {!mine.length ? <div className={cx(card, "mt-3 p-6 text-center")}><p className="text-[15px]">{L(ctx, "Você ainda não tem agentes ativos.", "You don't have active agents yet.")}</p><a href={link("explore")} className={cx(btnPrimary, "mt-4")}>{L(ctx, "Ver agentes disponíveis", "See available agents")}</a></div>
          : imp === null ? <p className="mt-3 text-[14px] text-[#a33a2c]">{L(ctx, "Não foi possível carregar os resultados agora.", "Couldn't load results right now.")}</p>
          : <div className={cx("mt-3 grid gap-4 [&>*]:min-w-0", mine.length > 1 && "lg:grid-cols-2", mine.length > 2 && "xl:grid-cols-3")}>{mine.map((a) => <ImpactCard key={a.id} ctx={ctx} a={a} ag={imp?.agents?.[a.id]} loading={imp === undefined} wide={mine.length === 1} days={days} next={attention.find((x) => x.agent === a.id)} />)}</div>}
      </section>

      <div className="mt-7">
        <section className={cx(card, "p-5")} aria-labelledby="recent" data-testid="recent">
          <h2 id="recent" className="serif text-[19px]">{L(ctx, "Atividade recente", "Recent activity")}</h2>
          {!imp?.recent?.length ? <p className="mt-2 text-[14px] text-[#5B5B57]">{imp === undefined ? L(ctx, "Carregando…", "Loading…") : L(ctx, "Nenhuma atividade registrada ainda. Ela aparece aqui assim que seus agentes começarem a trabalhar.", "No activity recorded yet.")}</p>
            : <ul className="mt-1 divide-y divide-[#ecebe3]">{imp.recent.slice(0, 3).map((r, i) => { const a = snap.catalog.find((c) => c.id === r.agent); const lab = RECENT[r.kind];
              const extra = r.kind.startsWith("campaign") && r.text ? `: ${r.text}` : r.kind === "menu_refreshed" ? ` · ${r.text} ${L(ctx, "produtos", "products")}` : r.kind === "whatsapp_order_click" && r.text ? ` · ${money(Number(r.text), org.currency, ctx.lang, 2)}` : "";
              return <li key={i} className="flex flex-wrap items-baseline gap-x-2 py-2.5 text-[14px]"><span className="h-1.5 w-1.5 shrink-0 translate-y-[-2px] rounded-full bg-[#8F98FF]" /><span className="min-w-0 flex-1">{lab ? L(ctx, lab[0], lab[1]) : r.kind}{extra}{a && <span className="text-[#5B5B57]"> · {personaOf(a)?.name ?? <Word a={a} className="text-[14px]" />}</span>}</span><span className="text-[12.5px] text-[#6B6B66]">{dateTime(r.at, ctx.lang, org.timezone)}</span></li>; })}</ul>}
        </section>
      </div>

      {others.length > 0 && <p className="mt-6 text-[14px]"><a href={link("explore")} className="inline-flex items-center gap-1.5 font-medium text-[#2B35C2] hover:underline" data-testid="explore-link">{L(ctx, "Explorar outros agentes", "Explore other agents")} <Icon name="arrowRight" size={15} /></a></p>}
    </div>
  );
}

/** The catalog of agents this organization does not have yet. Each is contracted separately. */
export function Explore({ ctx }: { ctx: PageCtx }) {
  const mine = actives(ctx);
  const others = ctx.snap.catalog.filter((a) => a.availability !== "retired" && !mine.some((m) => m.id === a.id)).sort((x, y) => Number(x.availability === "coming_soon") - Number(y.availability === "coming_soon") || x.sort - y.sort);
  return (
    <div data-testid="explore">
      <h1 className="serif text-[28px] leading-[1.1] sm:text-[32px]">{L(ctx, "Explorar agentes", "Explore agents")}</h1>
      <p className="mt-1 text-[15px] text-[#5B5B57]">{L(ctx, "Cada agente é contratado à parte. Toque para entender o que ele faz e como funciona.", "Each agent is contracted separately. Tap to see what it does.")}</p>
      {others.length ? <section className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label={L(ctx, "Agentes disponíveis", "Available agents")} data-testid="locked-agents">{others.map((a) => <SolutionCard key={a.id} ctx={ctx} a={a} />)}</section>
        : <p className={cx(card, "mt-5 p-6 text-[14.5px] text-[#5B5B57]")}>{L(ctx, "Você já tem todos os agentes disponíveis.", "You already have every available agent.")}</p>}
    </div>
  );
}

/** Everything waiting for a decision, across the contracted agents. */
export function Approvals({ ctx }: { ctx: PageCtx }) {
  const items = useAttention(ctx);
  return (
    <div data-testid="approvals">
      <h1 className="serif text-[28px] leading-[1.1] sm:text-[32px]">{L(ctx, "Aprovações", "Approvals")}</h1>
      <p className="mt-1 text-[15px] text-[#5B5B57]">{L(ctx, "O que seus agentes prepararam e depende de uma decisão sua. Nada é enviado ou publicado sem a sua aprovação.", "What your agents prepared and needs your decision. Nothing is sent or published without your approval.")}</p>
      <div className="mt-5">
        {items === null ? <p className="text-[14px] text-[#5B5B57]" role="status">{L(ctx, "Carregando…", "Loading…")}</p>
          : items.length ? <AttentionList ctx={ctx} items={items} />
          : <div className={cx(card, "px-6 py-10 text-center")} data-testid="approvals-empty"><Icon name="checkCircle" size={26} className="mx-auto text-[#3f6b2e]" /><p className="mt-3 text-[16px] font-medium">{L(ctx, "Tudo em dia.", "All clear.")}</p><p className="mt-1 text-[14px] text-[#5B5B57]">{L(ctx, "Quando um agente precisar da sua decisão, ela aparece aqui.", "When an agent needs your decision, it shows up here.")}</p></div>}
      </div>
    </div>
  );
}

function agentStatus(ctx: PageCtx, a: CatalogAgent, ag?: AgentImpact): { label: string; tone: "ok" | "warn" | "muted" } {
  const st = ag?.state ?? {};
  if (a.id === "sales") {
    // Status from verified telemetry: the widget's load signal (or any recorded event), never from the entitlement alone.
    const seen = [st.last_seen, ag?.last].filter(Boolean).map((x) => new Date(String(x)).getTime()).sort((x, y) => y - x)[0];
    if (!seen) return { label: L(ctx, "Aguardando instalação", "Awaiting installation"), tone: "muted" };
    const days = Math.floor((Date.now() - seen) / 86_400_000);
    if (days >= 7) return { label: L(ctx, `Sem sinal do site há ${days} dias`, `No site signal for ${days} days`), tone: "warn" };
    if (st.menu_status === "held") return { label: L(ctx, "Atenção: catálogo", "Attention: catalog"), tone: "warn" };
    return { label: L(ctx, "Em operação", "Operating"), tone: "ok" };
  }
  if (a.id === "revenue") {
    // Real state, not the contract: no customers yet = not set up; no official WhatsApp = analysis only, nothing is sent.
    if (!Number(st.customers ?? 0)) return { label: L(ctx, "Aguardando configuração", "Awaiting setup"), tone: "muted" };
    if (!st.whatsapp) return { label: L(ctx, "Só análise · WhatsApp não conectado", "Analysis only · WhatsApp not connected"), tone: "muted" };
  }
  if (a.health === "degraded") return { label: L(ctx, "Instável", "Degraded"), tone: "warn" };
  return { label: L(ctx, "Em operação", "Operating"), tone: "ok" };
}

/** Why an agent shows no numbers yet — always a real reason, never an invented problem. */
function emptyNote(ctx: PageCtx, a: CatalogAgent, ag: AgentImpact): string {
  const st = ag.state ?? {};
  if (a.id === "revenue" && !st.whatsapp) return L(ctx, "Respostas e alcance aparecem quando o WhatsApp oficial estiver conectado. Não mostramos zero para o que ainda não medimos.", "Replies and reach appear once the official WhatsApp is connected.");
  if (a.id === "sales" && !st.last_seen && !ag.ever) return L(ctx, "Ainda não recebemos sinal do assistente no seu site. Os números aparecem assim que ele for instalado e usado.", "No signal from the assistant on your site yet.");
  if (ag.metrics.every((m) => m.value == null)) return L(ctx, "Este agente ainda não registra métricas.", "This agent doesn't record metrics yet.");
  return L(ctx, "Nenhuma atividade registrada até agora.", "No activity recorded yet.");
}

const BENEFIT: Record<string, [string, string]> = {
  revenue: ["Recuperação de clientes", "Customer win-back"], sales: ["Atendimento comercial", "Sales assistance"], rights: ["Proteção de marca", "Brand protection"],
  "contract-intelligence": ["Revisão de contratos", "Contract review"], support: ["Atendimento ao cliente", "Customer support"], knowledge: ["Conhecimento interno", "Internal knowledge"], operations: ["Rotinas automatizadas", "Automated routines"],
};

function ImpactCard({ ctx, a, ag, loading, wide, days, next }: { ctx: PageCtx; a: CatalogAgent; ag?: AgentImpact; loading: boolean; wide: boolean; days: number; next?: AttentionItem }) {
  const { link, org } = ctx;
  const st = agentStatus(ctx, a, ag);
  const keys = KEY[a.id] ?? [];
  const metrics = (ag?.metrics ?? []).filter((m) => keys.includes(m.id)).sort((x, y) => keys.indexOf(x.id) - keys.indexOf(y.id));
  const [primary, ...support] = metrics;
  const showMetrics = Boolean(ag && ag.ever && primary && primary.value != null);
  const state = ag?.state ?? {};
  const facts: [string, string][] = a.id === "revenue" ? [[fmt(ctx, { unit: "count" }, Number(state.customers ?? 0)), L(ctx, "clientes na base", "customers in your base")], [fmt(ctx, { unit: "count" }, Number(state.awaiting ?? 0)), L(ctx, "campanhas aguardando aprovação", "campaigns awaiting approval")]]
    : a.id === "sales" && state.menu_items ? [[fmt(ctx, { unit: "count" }, Number(state.menu_items)), L(ctx, "produtos no catálogo sincronizado", "products in the synced catalog")]]
    : a.id === "rights" && state.awaiting ? [[fmt(ctx, { unit: "count" }, Number(state.awaiting)), L(ctx, "correspondências aguardando revisão", "matches awaiting review")]] : [];
  const v = primary ? variation(ctx, primary) : null;
  const action = a.id === "sales" && !state.last_seen && !ag?.last ? [link("sales"), L(ctx, "Ver instalação", "See installation")] : [link(`open/${a.id}`), L(ctx, "Abrir agente", "Open agent")];
  return (
    <article className={cx(card, "flex flex-col gap-4 p-5", wide && "sm:grid sm:grid-cols-[260px_minmax(0,1fr)_auto] sm:items-center sm:gap-7")} data-testid={`agent-card-${a.id}`}>
      <div className={cx("flex flex-wrap items-center gap-3", wide && "sm:flex-col sm:flex-nowrap sm:items-start sm:gap-2")}>
        {personaOf(a) ? <Face a={a} size={48} /> : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#E6E8FF] text-[#3F4CF2]"><Icon name={iconOf(a)} size={19} /></span>}
        <div className="min-w-0 flex-1">{personaOf(a) && <span className="block text-[13px] font-semibold" style={{ color: personaOf(a)!.color }} data-testid={`persona-${a.id}`}>{personaOf(a)!.name}</span>}<Word a={a} className="text-[25px] leading-none" /><p className="mt-1 text-[13px] text-[#5B5B57]">{L(ctx, ...(BENEFIT[a.id] ?? ["", ""]))}</p></div>
        <span className={cx("inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium", st.tone === "ok" ? "bg-[#E6E8FF] text-[#2B35C2]" : st.tone === "warn" ? "bg-[#f6ecd9] text-[#6e5012]" : "bg-[#f0efe8] text-[#4A4A47]")}>
          <span className={cx("h-1.5 w-1.5 rounded-full", st.tone === "ok" ? "bg-[#5f9a3a]" : st.tone === "warn" ? "bg-[#c7843b]" : "bg-[#8a8e85]")} />{st.label}</span>
      </div>
      <div className={cx("min-w-0", wide && "sm:border-l sm:border-[#ecebe3] sm:pl-7")}>
        {loading ? <p className="text-[13px] text-[#5B5B57]" role="status">{L(ctx, "Carregando…", "Loading…")}</p>
          : showMetrics ? (
            <div className={cx("grid gap-4", wide && "sm:grid-cols-[1.3fr_1fr_1fr] sm:items-start")}>
              <div data-testid={`m-${primary.id}`}>
                <div className="tnum text-[38px] font-medium leading-none tracking-[-0.02em]">{fmt(ctx, primary, primary.value!)}</div>
                <div className="mt-1.5 text-[14.5px] font-medium leading-snug">{L(ctx, METRICS[primary.id]?.pt ?? primary.id, METRICS[primary.id]?.en ?? primary.id)}</div>
                {v && <div className={cx("mt-1 text-[12.5px]", v.up ? "text-[#3f6b2e]" : "text-[#8a5a2b]")}>{v.text} <span className="text-[#6B6B66]">{L(ctx, `vs. ${days} dias anteriores`, `vs. previous ${days} days`)}</span></div>}
              </div>
              {support.length > 0 && <div className={cx("grid grid-cols-2 gap-3 border-t border-[#ecebe3] pt-3", wide && "sm:contents")}>
                {support.slice(0, 2).map((m) => <div key={m.id} data-testid={`m-${m.id}`} className={cx(wide && "sm:pt-1")}>
                  <div className="tnum text-[20px] font-medium leading-tight">{m.value == null ? "—" : fmt(ctx, m, m.value)}</div>
                  <div className="text-[12.5px] leading-snug text-[#5B5B57]">{L(ctx, METRICS[m.id]?.short ?? METRICS[m.id]?.pt ?? m.id, METRICS[m.id]?.en ?? m.id)}</div>
                  {m.value == null && <div className="text-[11.5px] text-[#6B6B66]">{REASON(ctx, m.reason)}</div>}
                </div>)}
              </div>}
            </div>)
          : <>
            {facts.length > 0 && <div className="mb-2 flex flex-wrap gap-x-6 gap-y-2">{facts.map(([v2, l]) => <div key={l}><b className="tnum block text-[22px] font-medium leading-tight">{v2}</b><span className="text-[12.5px] text-[#5B5B57]">{l}</span></div>)}</div>}
            {ag && <p className="text-[13.5px] text-[#4A4A47]" data-testid={`empty-${a.id}`}>{emptyNote(ctx, a, ag)}</p>}
          </>}
      </div>
      <div className={cx("flex flex-wrap items-center justify-between gap-2", !wide && "mt-auto border-t border-[#ecebe3] pt-3")}>
        <span className="min-w-0 basis-[160px] grow text-[12.5px] text-[#6B6B66]">
          {next ? <a href={next.href} className="block truncate text-[13.5px] font-medium text-[#2B35C2] hover:underline" data-testid={`next-${a.id}`}>{attentionText(ctx, next)}</a> : null}
          {ag?.last ? <span className="block truncate">{L(ctx, "Última atividade", "Last activity")}: {dateTime(ag.last, ctx.lang, org.timezone)}</span> : null}
        </span>
        <a href={action[0]} className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[#0E1014] px-4 text-[13.5px] font-medium text-white" data-testid={`open-${a.id}`}>{action[1]} <Icon name="arrowRight" size={15} /></a>
      </div>
    </article>
  );
}

// ───────────── Agent cards (locked / available / coming soon) ─────────────
function commercialState(ctx: PageCtx, a: CatalogAgent): { st: CardState; label: string; cta: string; href: string } {
  const st = cardState(ctx.snap, ctx.org.id, a);
  const lab: Record<CardState, [string, string, string, string]> = {
    active: ["Contratado", "Contracted", "Abrir agente", "Open agent"], paused: ["Pausado", "Paused", "Conhecer solução", "Learn more"],
    requested: ["Solicitação enviada", "Request sent", "Ver solicitação", "View request"], locked: ["Disponível", "Available", "Conhecer solução", "Learn more"],
    early_access: ["Disponível", "Available", "Conhecer solução", "Learn more"], coming_soon: ["Em breve", "Coming soon", "Registrar interesse", "Register interest"],
  };
  const [pl, el, pc, ec] = lab[st];
  return { st, label: L(ctx, pl, el), cta: L(ctx, pc, ec), href: st === "active" ? ctx.link(`open/${a.id}`) : ctx.link(`agents/${a.id}`) };
}

function SolutionCard({ ctx, a }: { ctx: PageCtx; a: CatalogAgent }) {
  const c = commercialState(ctx, a);
  const d = DISCOVERY[a.id];
  return (
    <a href={c.href} className={cx(card, "lift group flex min-h-[176px] flex-col gap-2.5 p-5")} data-testid={`card-${a.id}`} data-state={c.st}>
      <div className="flex items-center gap-3">
        {personaOf(a) ? <Face a={a} size={48} dim={c.st === "coming_soon"} /> : <span className={cx("grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[#3F4CF2]", c.st === "coming_soon" ? "bg-[#f0efe8]" : "bg-[#E6E8FF]")}><Icon name={iconOf(a)} size={19} /></span>}
        <span className="min-w-0">{personaOf(a) && <span className="block text-[13px] font-semibold" style={{ color: personaOf(a)!.color }}>{personaOf(a)!.name}</span>}<Word a={a} className="text-[25px] leading-none" /></span>
        {c.st !== "active" && <span className="ml-auto grid h-8 w-8 place-items-center rounded-full bg-[#f0efe8] text-[#5B5B57]" aria-label={L(ctx, "Não contratado", "Not contracted")} data-testid={`lock-${a.id}`}><Icon name="lock" size={15} /></span>}
      </div>
      <p className="text-[15px] font-medium leading-snug">{ctx.lang === "pt-BR" && d ? d.headline : agentCopy(a, ctx.lang).tagline}</p>
      <p className="line-clamp-2 text-[13.5px] leading-snug text-[#5B5B57]">{agentCopy(a, ctx.lang).description.split(". ")[0].replace(/\.$/, "")}.</p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className={cx("rounded-full px-2.5 py-1 text-[12px] font-medium", c.st === "active" ? "bg-[#E6E8FF] text-[#2B35C2]" : c.st === "requested" ? "bg-[#f6ecd9] text-[#6e5012]" : c.st === "coming_soon" ? "bg-[#f0efe8] text-[#4A4A47]" : "bg-[#ECEEFF] text-[#3F4CF2]")}>{c.label}</span>
        <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#2B35C2]">{c.cta} <Icon name="arrowRight" size={15} className="transition-transform group-hover:translate-x-0.5" /></span>
      </div>
    </a>
  );
}

function DemoVisual({ ctx, id }: { ctx: PageCtx; id: string }) {
  const box = "rounded-2xl border border-[#e0e2d7] bg-white p-4";
  let body: ReactNode;
  if (id === "rights") body = (
    <div className="flex items-center gap-2 sm:gap-3">
      <figure className={cx(box, "min-w-0 flex-1 !p-2.5 text-center sm:!p-4")}><svg viewBox="0 0 120 70" className="mx-auto h-16 w-full" aria-hidden="true"><path d="M14 52c6-14 22-24 44-26 14-1 24-8 34-14l12 4-4 22c10 2 14 8 12 14H14z" fill="#f2efe6" stroke="#b9b3a2" /><path d="M20 58h92" stroke="#cfc9b8" strokeWidth="4" strokeLinecap="round" /></svg><figcaption className="mt-1 text-[12px] text-[#5B5B57]">{L(ctx, "Seu produto", "Your product")}</figcaption></figure>
      <Icon name="arrowRight" size={18} className="shrink-0 text-[#6B6B66]" />
      <figure className={cx(box, "min-w-0 flex-1 !p-2.5 text-center sm:!p-4")}><svg viewBox="0 0 120 70" className="mx-auto h-16 w-full" aria-hidden="true"><rect x="2" y="2" width="116" height="66" rx="8" fill="#f7efe2" /><path d="M14 52c6-14 22-24 44-26 14-1 24-8 34-14l12 4-4 22c10 2 14 8 12 14H14z" fill="#efe4cf" stroke="#b9a684" /><path d="M20 58h92" stroke="#cdb990" strokeWidth="4" strokeLinecap="round" /></svg><figcaption className="mt-1 inline-flex max-w-full items-center gap-1 rounded-full bg-[#f6ecd9] px-2 py-0.5 text-left text-[11px] leading-tight text-[#7a5a17]"><Icon name="alert" size={12} /> {L(ctx, "Possível correspondência", "Possible match")}</figcaption></figure>
    </div>);
  else if (id === "sales") body = (
    <div className="grid gap-2 text-[13px]">
      <p className="ml-auto max-w-[75%] rounded-2xl rounded-br-md bg-[#2E7D52] px-3 py-2 text-white">{L(ctx, "quero 2 unidades do kit básico e 1 do premium", "2 basic kits and 1 premium, please")}</p>
      <div className={cx(box, "!p-3")}><b className="block text-[13px]">{L(ctx, "Seu pedido · R$ 240,00", "Your order · R$ 240.00")}</b><span className="block text-[#5B5B57]">{L(ctx, "2× Kit básico · 1× Kit premium", "2× Basic kit · 1× Premium kit")}</span><span className="mt-2 inline-flex rounded-full bg-[#1f7a4a] px-3 py-1 text-[12px] font-medium text-white">{L(ctx, "Enviar pedido no WhatsApp", "Send order on WhatsApp")}</span></div>
      <div className={cx(box, "!p-3")} aria-label={L(ctx, "Funil ilustrativo", "Illustrative funnel")}>
        {([["Conversas", 100, "315"], ["Produtos adicionados", 60, "188"], ["Pedidos para WhatsApp", 27, "86"]] as const).map(([l, w, n]) => <div key={l} className="mt-1 first:mt-0"><div className="flex justify-between text-[12px]"><span>{l}</span><b className="font-medium">{n}</b></div><span className="mt-0.5 block h-1.5 rounded bg-[#ecebe3]"><span className="block h-1.5 rounded bg-[#8F98FF]" style={{ width: `${w}%` }} /></span></div>)}
      </div>
    </div>);
  else if (id === "revenue") body = (
    <div className="grid gap-2 text-[13px]">
      <div className={cx(box, "!p-3")}><span className="text-[11.5px] text-[#6B6B66]">{L(ctx, "Clientes sem comprar há 45+ dias", "Customers inactive 45+ days")}</span><p className="mt-1">{L(ctx, "Oi, Ana! Sentimos sua falta. Separamos uma condição especial para a sua próxima compra 🙂", "Hi Ana! We missed you. We saved a special offer for your next purchase 🙂")}</p></div>
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#f6ecd9] px-3 py-1 text-[12px] text-[#7a5a17]"><Icon name="clock" size={13} /> {L(ctx, "Aguardando sua aprovação para enviar", "Awaiting your approval to send")}</span>
    </div>);
  else if (id === "contract-intelligence") body = (
    <div className={cx(box, "text-[13px]")}><span className="text-[11.5px] text-[#6B6B66]">§4.1 · {L(ctx, "Pagamento", "Payment")}</span><p className="mt-1">{L(ctx, "A Contratante pagará em até", "Payment due within")} <s className="text-[#a33a2c]">30</s> <b className="text-[#2B35C2]">60</b> {L(ctx, "dias.", "days.")}</p><span className="mt-2 inline-flex rounded-full bg-[#f6ecd9] px-2.5 py-0.5 text-[11.5px] text-[#7a5a17]">{L(ctx, "Atenção alta · você recebe 30 dias depois", "High attention · you get paid 30 days later")}</span></div>);
  else if (id === "knowledge") body = (
    <div className="grid gap-2 text-[13px]"><p className="ml-auto max-w-[75%] rounded-2xl rounded-br-md bg-[#0E1014] px-3 py-2 text-white">{L(ctx, "Qual é o prazo para trocar um produto?", "What's the window to exchange a product?")}</p><div className="max-w-[85%] rounded-2xl rounded-bl-md bg-white px-3 py-2 ring-1 ring-[#e0e2d7]"><p>{L(ctx, "Até 7 dias depois da entrega, com o produto sem uso.", "Up to 7 days after delivery, unused.")}</p><span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#f0efe8] px-2 py-0.5 text-[11.5px] text-[#4A4A47]"><Icon name="file" size={12} /> {L(ctx, "Política de trocas.pdf · p. 2", "Exchange policy.pdf · p. 2")}</span></div></div>);
  else if (id === "operations") body = (
    <div className={cx(box, "text-[13px]")}><span className="text-[11.5px] text-[#6B6B66]">{L(ctx, "Nota fiscal lida", "Invoice read")}</span>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1"><dt className="text-[#6B6B66]">{L(ctx, "Fornecedor", "Supplier")}</dt><dd>Hortifruti Exemplo</dd><dt className="text-[#6B6B66]">{L(ctx, "Valor", "Amount")}</dt><dd>R$ 1.240,00</dd><dt className="text-[#6B6B66]">{L(ctx, "Vencimento", "Due")}</dt><dd>15/12</dd></dl>
      <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#f6ecd9] px-3 py-1 text-[12px] text-[#7a5a17]"><Icon name="clock" size={13} /> {L(ctx, "Aguardando aprovação de uma pessoa", "Awaiting a person's approval")}</span></div>);
  else body = (
    <div className="grid gap-2 text-[13px]"><p className="ml-auto max-w-[75%] rounded-2xl rounded-br-md bg-[#0E1014] px-3 py-2 text-white">{L(ctx, "Vocês atendem no sábado?", "Are you open on Saturday?")}</p><p className="max-w-[80%] rounded-2xl rounded-bl-md bg-white px-3 py-2 ring-1 ring-[#e0e2d7]">{L(ctx, "Sim, das 9h às 13h. Quer que eu passe para a equipe?", "Yes, 9am–1pm. Want me to pass you to the team?")}</p></div>);
  return (
    <figure className="rounded-[22px] bg-[#f1efe7] p-4 sm:p-5" data-testid="demo-visual">
      {body}
      <figcaption className="mt-3 text-[11.5px] text-[#6B6B66]">{L(ctx, "Demonstração ilustrativa — exemplo fictício, não são dados reais.", "Illustrative demo — fictional example, not real data.")}</figcaption>
    </figure>
  );
}

// ───────────── discovery page (agent not contracted) ─────────────
export function Discover({ ctx, id }: { ctx: PageCtx; id: string }) {
  const { snap, org, link } = ctx;
  const { actions } = usePortal();
  const a = snap.catalog.find((x) => x.id === id);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (a) actions.logCommercial(org.id, a.id, "agent_viewed"); }, [a?.id, org.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!a) return <p className={cx(card, "p-6")}>{L(ctx, "Solução não encontrada.", "Solution not found.")}</p>;
  const c = commercialState(ctx, a);
  const d = ctx.lang === "pt-BR" ? DISCOVERY[a.id] : undefined;
  const copy = agentCopy(a, ctx.lang);
  const role = roleIn(snap.me, org.id);
  const canRequest = role === "owner" || role === "admin";
  const req = snap.requests.find((r) => r.orgId === org.id && r.agentId === a.id && r.status === "pending");
  const ent = (snap.entitlements[org.id] ?? []).find((e) => e.agentId === a.id);
  const demo = AGENT_DEMO[a.id];
  const soon = c.st === "coming_soon";
  const primary = soon ? L(ctx, "Registrar interesse", "Register interest") : L(ctx, "Solicitar ativação", "Request activation");
  const measures = (KEY[a.id] ?? []).map((k) => METRICS[k]).filter(Boolean);
  return (
    <article data-testid="discover" className="pb-20 lg:pb-0">
      <a href={link("explore")} className="inline-flex min-h-[40px] items-center gap-1.5 text-[13.5px] text-[#6B6B66] hover:text-[#16181D]"><Icon name="arrowLeft" size={15} /> {L(ctx, "Início", "Home")}</a>
      {personaOf(a) ? (
        <div className="mt-2" data-testid="activation">
          <AgentHero id={a.id} en={ctx.lang !== "pt-BR"} status={c.label} statusTone={soon ? "soon" : c.st === "active" ? "ok" : "muted"}>
            {c.st === "active" ? <a href={link(`open/${a.id}`)} className={btnPrimary} data-testid={`open-${a.id}`}>{L(ctx, "Abrir agente", "Open agent")}</a>
              : req ? <span className="inline-flex items-center gap-2 rounded-2xl bg-[#E6E8FF] px-4 py-2.5 text-[14px] text-[#2B35C2]" data-testid="request-status"><Icon name="check" size={16} />{req.kind === "interest" ? L(ctx, "Interesse registrado", "Interest registered") : L(ctx, "Solicitação enviada", "Request sent")}{req.createdAt && <span className="text-[#5B5B57]"> · {dateTime(req.createdAt, ctx.lang, org.timezone).split(",")[0]} · {L(ctx, "em análise", "under review")}</span>}</span>
              : canRequest ? <button onClick={() => setOpen(true)} className={btnPrimary} data-testid="request-activation">{primary}</button>
              : <span className="text-[14px] text-[#6B6B66]">{L(ctx, "Peça ao administrador da empresa para solicitar.", "Ask your company administrator to request it.")}</span>}
            {demo && <a href={demo} target={demo.startsWith("http") || demo.endsWith(".html") ? "_blank" : undefined} rel="noopener" onClick={() => actions.logCommercial(org.id, a.id, "demo_opened")} className={btnLine} data-testid="open-demo">{L(ctx, "Ver demonstração", "See demo")}</a>}
          </AgentHero>
        </div>
      ) : (
        <section className="mt-2">
          <div className="flex flex-wrap items-center gap-3"><Word a={a} className="text-[46px] leading-none sm:text-[56px]" /><span className="rounded-full bg-[#ECEEFF] px-3 py-1 text-[12.5px] font-medium text-[#3F4CF2]">{c.label}</span></div>
          <h1 className="serif mt-3 text-[28px] leading-tight sm:text-[34px]">{d?.headline ?? copy.tagline}</h1>
          <p className="mt-3 max-w-[560px] text-[15.5px] leading-relaxed text-[#5B5B57]">{d?.problem ?? copy.description}</p>
          <div className="mt-5 flex flex-wrap items-center gap-2" data-testid="activation">{c.st === "active" ? <a href={link(`open/${a.id}`)} className={btnPrimary} data-testid={`open-${a.id}`}>{L(ctx, "Abrir agente", "Open agent")}</a>
              : req ? <span className="inline-flex items-center gap-2 rounded-2xl bg-[#E6E8FF] px-4 py-2.5 text-[14px] text-[#2B35C2]" data-testid="request-status"><Icon name="check" size={16} />{req.kind === "interest" ? L(ctx, "Interesse registrado", "Interest registered") : L(ctx, "Solicitação enviada", "Request sent")}{req.createdAt && <span className="text-[#5B5B57]"> · {dateTime(req.createdAt, ctx.lang, org.timezone).split(",")[0]} · {L(ctx, "em análise", "under review")}</span>}</span>
              : canRequest ? <button onClick={() => setOpen(true)} className={btnPrimary} data-testid="request-activation">{primary}</button>
              : <span className="text-[14px] text-[#6B6B66]">{L(ctx, "Peça ao administrador da empresa para solicitar.", "Ask your company administrator to request it.")}</span>}
            {demo && <a href={demo} target={demo.startsWith("http") || demo.endsWith(".html") ? "_blank" : undefined} rel="noopener" onClick={() => actions.logCommercial(org.id, a.id, "demo_opened")} className={btnLine} data-testid="open-demo">{L(ctx, "Ver demonstração", "See demo")}</a>}</div>
        </section>
      )}

      <div className={cx("mt-5 grid gap-5", d && "lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]")}>
        {d && <section className={cx(card, "p-5")}><h2 className="serif text-[19px]">{L(ctx, "Como funciona", "How it works")}</h2>
          <ol className="mt-3 grid gap-2 text-[14px]">{d.steps.map((x, i) => <li key={x} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#0E1014]/[0.06] text-[12px] font-semibold">{i + 1}</span><span className="pt-0.5">{x}</span></li>)}</ol>
        </section>}
        <DemoVisual ctx={ctx} id={a.id} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <section className={cx(card, "p-5")} data-testid="measures"><h2 className="serif text-[19px]">{L(ctx, "O que você vai medir", "What you'll measure")}</h2>
          {measures.length ? <ul className="mt-3 grid gap-1.5 text-[14px]">{measures.map((x, i) => <li key={x.pt} className="flex gap-2"><Icon name="chart" size={15} className="mt-0.5 shrink-0 text-[#3F4CF2]" /><span className={cx(i === 0 && "font-semibold")}>{L(ctx, x.pt, x.en)}</span></li>)}</ul>
            : <p className="mt-2 text-[14px] text-[#4A4A47]">{L(ctx, "As métricas são definidas antes da ativação, só com o que a Forma consegue medir.", "Metrics are defined before activation.")}</p>}
          <h3 className="mt-4 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#5B5B57]">{L(ctx, "O que está incluído", "What's included")}</h3>
          <ul className="mt-2 grid gap-1.5 text-[14px]">{copy.capabilities.slice(0, 6).map((x) => <li key={x} className="flex gap-2"><Icon name="check" size={15} className="mt-0.5 shrink-0 text-[#3F4CF2]" />{x}</li>)}</ul>
        </section>
        <section className={cx(card, "p-5")}><h2 className="serif text-[19px]">{L(ctx, "Para ativar", "To activate")}</h2>
          <ul className="mt-3 grid gap-2 text-[14px]">{(d?.needs ?? []).map((x) => <li key={x} className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0 text-[#3F4CF2]" />{x}</li>)}</ul>
          {d && <><h3 className="mt-4 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#5B5B57]">{L(ctx, "Bom saber", "Good to know")}</h3><ul className="mt-2 grid gap-1 text-[13px] text-[#4A4A47]">{d.limits.map((x) => <li key={x}>• {x}</li>)}</ul></>}
        </section>
        <section className={cx(card, "p-5")} data-testid="pricing"><h2 className="serif text-[19px]">{L(ctx, "Investimento", "Pricing")}</h2>
          {ent?.termsVisible && (ent.monthlyFee || ent.setupFee) ? <dl className="mt-3 grid gap-2 text-[14px]"><div className="flex justify-between"><dt className="text-[#6B6B66]">{L(ctx, "Implantação", "Setup")}</dt><dd>{money(ent.setupFee, ent.currency, ctx.lang)}</dd></div><div className="flex justify-between"><dt className="text-[#6B6B66]">{L(ctx, "Mensalidade", "Monthly")}</dt><dd>{money(ent.monthlyFee, ent.currency, ctx.lang)}</dd></div></dl>
            : <p className="mt-2 text-[15px] font-medium">{L(ctx, "Investimento sob consulta", "Pricing on request")}<span className="mt-1 block text-[13px] font-normal text-[#6B6B66]">{L(ctx, "Implantação, mensalidade e uso incluído são combinados com a equipe Forma. Nada é cobrado automaticamente.", "Agreed with the Forma team. Nothing is charged automatically.")}</span></p>}
          {c.st !== "active" && !req && canRequest && <button onClick={() => setOpen(true)} className={cx(btnPrimary, "mt-4 w-full")}>{primary}</button>}
        </section>
      </div>

      {c.st !== "active" && !req && canRequest && (
        <div className="pb-safe fixed inset-x-0 bottom-[60px] z-30 border-t border-[#e0e2d7] bg-[#f6f4ee]/95 px-4 py-2.5 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(true)} className={cx(btnPrimary, "w-full")} data-testid="sticky-cta">{primary}</button>
        </div>
      )}
      {open && <RequestSheet ctx={ctx} a={a} soon={soon} onClose={() => setOpen(false)} />}
    </article>
  );
}

/** Activation / interest request: modal on desktop, bottom sheet on mobile. Goes to the Forma team; nothing is activated or charged. */
function RequestSheet({ ctx, a, soon, onClose }: { ctx: PageCtx; a: CatalogAgent; soon: boolean; onClose: () => void }) {
  const { actions } = usePortal();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { ref.current?.focus(); const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  const send = async () => {
    setBusy(true); setErr("");
    try { await actions.requestActivation(ctx.org.id, a.id, msg.trim() || undefined); onClose(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };
  const title = soon ? L(ctx, "Registrar interesse", "Register interest") : L(ctx, "Solicitar ativação", "Request activation");
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/35 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="req-title" onClick={(e) => e.target === e.currentTarget && onClose()} data-testid="request-sheet">
      <div className="anim-sheet w-full max-w-md rounded-t-[26px] bg-[#fcfbf7] p-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[26px] sm:p-6">
        <div className="flex items-start justify-between gap-3"><h2 id="req-title" className="serif text-[22px]">{title} · <Word a={a} className="text-[22px]" /></h2><button onClick={onClose} className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-[#f0efe8]" aria-label={L(ctx, "Fechar", "Close")}><Icon name="x" size={17} /></button></div>
        <p className="mt-1 text-[13.5px] text-[#6B6B66]">{soon ? L(ctx, "Ainda em desenvolvimento. Avisamos quando puder ser ativado.", "Still in development. We'll let you know.") : L(ctx, "A equipe Forma entra em contato para combinar a implantação.", "The Forma team will contact you to plan the setup.")}</p>
        <label className="mt-4 block text-[13px] text-[#6B6B66]" htmlFor="req-msg">{L(ctx, "Conte o que você precisa (opcional)", "Tell us what you need (optional)")}</label>
        <textarea id="req-msg" ref={ref} value={msg} onChange={(e) => setMsg(e.target.value.slice(0, 1000))} rows={3} className="mt-1.5 w-full rounded-xl border border-[#d6d8cc] bg-white px-3 py-2.5 text-[14px] outline-none focus:border-[#3F4CF2]" />
        <button onClick={send} disabled={busy} className={cx(btnPrimary, "mt-3 w-full")} data-testid="confirm-request">{busy ? L(ctx, "Enviando…", "Sending…") : title}</button>
        <p className="mt-2 text-center text-[12px] text-[#6B6B66]">{L(ctx, "Nada é ativado nem cobrado automaticamente.", "Nothing is activated or charged automatically.")}</p>
        {err && <p className="mt-2 text-[13px] text-[#a33a2c]" role="alert">{err}</p>}
      </div>
    </div>
  );
}

// ───────────── Minha assinatura ─────────────
export function Subscription({ ctx }: { ctx: PageCtx }) {
  const { snap, org, link } = ctx;
  const ents = snap.entitlements[org.id] ?? [];
  const role = roleIn(snap.me, org.id);
  const admin = role === "owner" || role === "admin";
  const reqs = snap.requests.filter((r) => r.orgId === org.id);
  const bills = snap.billing.filter((b) => b.orgId === org.id);
  const name = (id: string) => snap.catalog.find((c) => c.id === id);
  const active = ents.filter((e) => e.status === "active");
  const priced = active.filter((e) => e.termsVisible && e.monthlyFee > 0);
  const total = priced.length && priced.length === active.length && new Set(priced.map((e) => e.currency)).size === 1 ? priced.reduce((s, e) => s + e.monthlyFee, 0) : null;
  const today = new Date().toISOString().slice(0, 10);
  const next = bills.filter((b) => b.status === "scheduled" && b.dueDate && b.dueDate >= today).sort((x, y) => x.dueDate!.localeCompare(y.dueDate!))[0];
  const history = bills.filter((b) => b.status !== "scheduled").slice(0, 12);
  const statusLabel = (s: string) => ({ pending: L(ctx, "Em análise", "Under review"), approved: L(ctx, "Aprovada", "Approved"), declined: L(ctx, "Recusada", "Declined") }[s] ?? s);
  const billLabel = (s: string) => ({ scheduled: L(ctx, "Previsto", "Scheduled"), invoiced: L(ctx, "Faturado", "Invoiced"), paid: L(ctx, "Pago", "Paid"), overdue: L(ctx, "Em atraso", "Overdue"), void: L(ctx, "Cancelado", "Void") }[s] ?? s);
  const limitLabel = (k: string) => ({ messages: L(ctx, "mensagens/mês", "messages/mo"), searches: L(ctx, "buscas/mês", "searches/mo"), documents: L(ctx, "documentos/mês", "documents/mo"), ai_usd: L(ctx, "US$ de IA/mês", "AI US$/mo"), seats: L(ctx, "usuários", "seats") }[k] ?? k);
  return (
    <div data-testid="subscription">
      <h1 className="serif text-[32px] leading-tight sm:text-[40px]">{L(ctx, "Minha assinatura", "My subscription")}</h1>
      <div className="flex flex-wrap items-end justify-between gap-3"><p className="mt-1 text-[14.5px] text-[#5B5B57]">{L(ctx, "Cada agente é contratado separadamente. Nada muda sem o seu acordo.", "Each agent is contracted separately.")}</p><a href={link("explore")} className={btnLine}>{L(ctx, "Conhecer outras soluções", "Explore other solutions")}</a></div>
      {admin && <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <section className={cx(card, "p-5")} data-testid="sub-total"><p className="text-[12.5px] text-[#6B6B66]">{L(ctx, "Mensalidade total contratada", "Total monthly fee")}</p><p className="tnum mt-1 text-[26px] font-medium">{total != null ? money(total, priced[0].currency, ctx.lang) : <span className="text-[15px] font-normal text-[#6B6B66]">{L(ctx, "Conforme contrato", "As per contract")}</span>}</p></section>
        <section className={cx(card, "p-5")}><p className="text-[12.5px] text-[#6B6B66]">{L(ctx, "Próxima cobrança", "Next charge")}</p><p className="mt-1 text-[17px] font-medium">{next ? `${new Date(next.dueDate! + "T12:00:00Z").toLocaleDateString(ctx.lang)} · ${money(next.amount, next.currency, ctx.lang, 2)}` : <span className="text-[15px] font-normal text-[#6B6B66]">{L(ctx, "Não informada", "Not set")}</span>}</p></section>
      </div>}
      <section className={cx(card, "mt-5 overflow-hidden")}>
        <h2 className="serif px-5 pt-5 text-[20px]">{L(ctx, "Agentes contratados", "Contracted agents")}</h2>
        {!ents.length ? <p className="p-5 text-[14px] text-[#6B6B66]">{L(ctx, "Nenhum agente contratado.", "No contracted agents.")}</p> : (
          <ul className="mt-2 divide-y divide-[#ecebe3]">{ents.map((e) => { const a = name(e.agentId); const lim = Object.entries(e.limits ?? {}); return (
            <li key={e.agentId} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
              {a && <Word a={a} className="min-w-[110px] text-[21px]" />}
              <span className={cx("rounded-full px-2.5 py-0.5 text-[12px]", e.status === "active" ? "bg-[#E6E8FF] text-[#2B35C2]" : "bg-[#f0efe8] text-[#6B6B66]")}>{e.status === "active" ? L(ctx, "Ativo", "Active") : L(ctx, "Pausado", "Paused")}</span>
              <span className="min-w-0 flex-1 text-[12.5px] text-[#4A4A47]">
                {e.includedCapabilities?.length ? <span className="block">{e.includedCapabilities.join(" · ")}</span> : a ? <span className="block">{agentCopy(a, ctx.lang).capabilities.slice(0, 3).join(" · ")}</span> : null}
                {admin && lim.length > 0 && <span className="block">{L(ctx, "Uso incluído", "Included usage")}: {lim.map(([k, v]) => `${v} ${limitLabel(k)}`).join(" · ")}</span>}
                {admin && e.extraCapabilities?.length ? <span className="block">{L(ctx, "Capacidades adicionais", "Extra capabilities")}: {e.extraCapabilities.map((x) => x.name).join(" · ")}</span> : null}
                {admin && e.overage && Object.keys(e.overage).length > 0 && <span className="block">{L(ctx, "Uso adicional conforme contrato", "Overage per contract")}: {Object.entries(e.overage).map(([k, v]) => `${money(v, e.currency, ctx.lang, 2)} por ${limitLabel(k).replace("/mês", "")}`).join(" · ")}</span>}
              </span>
              <span className="ml-auto text-right text-[14px]">{admin && e.termsVisible && e.monthlyFee ? <>{money(e.monthlyFee, e.currency, ctx.lang)}<span className="text-[12px] text-[#6B6B66]">/{L(ctx, "mês", "mo")}</span></> : <span className="text-[13px] text-[#6B6B66]">{admin ? L(ctx, "Conforme contrato", "As per contract") : L(ctx, "Visível para administradores", "Visible to administrators")}</span>}</span>
            </li>); })}</ul>)}
        <p className="border-t border-[#ecebe3] px-5 py-3 text-[12.5px] text-[#6B6B66]">{L(ctx, "Uso incluído, limites e renovação seguem o seu contrato. Mudanças são feitas com a equipe Forma, nunca automaticamente.", "Included usage, limits and renewal follow your contract. Changes are made with the Forma team, never automatically.")}</p>
      </section>
      <section className={cx(card, "mt-5 p-5")} data-testid="requests">
        <h2 className="serif text-[20px]">{L(ctx, "Solicitações", "Requests")}</h2>
        {!reqs.length ? <p className="mt-2 text-[14px] text-[#6B6B66]">{L(ctx, "Nenhuma solicitação.", "No requests.")}</p>
          : <ul className="mt-3 grid gap-2">{reqs.map((r) => { const a = name(r.agentId); return <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#f3f2ec] px-4 py-3">{a && <Word a={a} className="text-[19px]" />}<span className="text-[13px] text-[#6B6B66]">{r.kind === "interest" ? L(ctx, "Interesse", "Interest") : L(ctx, "Ativação", "Activation")}{r.createdAt ? ` · ${new Date(r.createdAt).toLocaleDateString(ctx.lang)}` : ""}</span><span className="ml-auto rounded-full bg-white px-2.5 py-0.5 text-[12px]">{statusLabel(r.status)}</span></li>; })}</ul>}
        <a href={link("explore")} className={cx(btnLine, "mt-4")}>{L(ctx, "Explorar soluções", "Explore solutions")}</a>
      </section>
      {admin && <section className={cx(card, "mt-5 p-5")} data-testid="payments">
        <h2 className="serif text-[20px]">{L(ctx, "Histórico de pagamentos", "Payment history")}</h2>
        {!history.length ? <p className="mt-2 text-[14px] text-[#6B6B66]">{L(ctx, "Nenhum lançamento registrado aqui. Faturas e boletos seguem enviados pela equipe Forma.", "No records here yet.")}</p>
          : <ul className="mt-3 divide-y divide-[#ecebe3]">{history.map((b) => <li key={b.id} className="flex flex-wrap items-center gap-3 py-2.5 text-[14px]"><span className="w-[92px] text-[12.5px] text-[#6B6B66]">{new Date(b.paidAt ?? b.dueDate ?? b.createdAt).toLocaleDateString(ctx.lang)}</span><span className="min-w-0 flex-1">{b.description}</span><span className="tnum">{money(b.amount, b.currency, ctx.lang, 2)}</span><span className="rounded-full bg-[#f0efe8] px-2.5 py-0.5 text-[12px]">{billLabel(b.status)}</span></li>)}</ul>}
      </section>}
    </div>
  );
}

// ───────────── Mais (mobile) ─────────────
export function More({ ctx }: { ctx: PageCtx }) {
  const { link } = ctx;
  const rows: [string, IconName, string][] = [
    [link("explore"), "sparkle", L(ctx, "Explorar agentes", "Explore agents")], [link("subscription"), "card", L(ctx, "Assinatura", "Subscription")], [link("integrations"), "link", L(ctx, "Integrações", "Integrations")], [link("settings"), "settings", L(ctx, "Configurações", "Settings")],
    [helpHref(ctx), "help", L(ctx, "Ajuda", "Help")],
  ];
  if (ctx.snap.me.staff) rows.unshift(["#/admin", "cpu", L(ctx, "Painel da Forma (Control)", "Forma panel (Control)")]);
  return (
    <div data-testid="more">
      <h1 className="serif text-[32px] leading-tight">{L(ctx, "Mais", "More")}</h1>
      <ul className={cx(card, "mt-5 divide-y divide-[#ecebe3] overflow-hidden")}>{rows.map(([href, ic, label]) => <li key={label}><a href={href} className="flex min-h-[54px] items-center gap-3 px-4 text-[15px] hover:bg-[#f3f2ec]"><Icon name={ic} size={19} className="text-[#3F4CF2]" /><span className="flex-1">{label}</span><Icon name="chevronRight" size={16} className="text-[#6B6B66]" /></a></li>)}</ul>
    </div>
  );
}

export type { Impact };
