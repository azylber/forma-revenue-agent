// Forma Workspace — Phase 1 of the product/commercial redesign:
//   shared navigation (sidebar on desktop, header + bottom bar on mobile), Início as a value dashboard,
//   Meus agentes, Explorar soluções (by business objective), agent discovery pages, Minha assinatura and Mais.
// Rules: real data only (demo data is labelled), confirmed results never mixed with activity or estimates,
// no estimates without a documented method, no prices unless configured ("Sob consulta"), nothing activated
// or charged automatically — requests go to the Forma team.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AGENT_DEMO, INTEGRATIONS } from "../../portal/catalog";
import { agentCopy, dateTime, money, num, type T } from "../../portal/i18n";
import { activeAgents, cardState, roleIn, type AttentionItem, type CatalogAgent, type CardState, type Lang, type Org, type Overview, type OverviewMetric, type Snapshot } from "../../portal/types";
import { Icon, type IconName } from "../icons";
import { cx } from "../ui";
import { AgentArt } from "./art";
import { usePortal } from "./context";
import { OrgLogo, PoweredBy } from "./logo";

export interface PageCtx { snap: Snapshot; org: Org; t: T; lang: Lang; link: (p: string) => string; query: URLSearchParams }
const FOREST = "#202d1c";
export const L = (ctx: { lang: Lang }, pt: string, en: string) => (ctx.lang === "pt-BR" ? pt : en);
const iconOf = (a: CatalogAgent) => a.icon as IconName;

/** Customer-facing name: Contract Intelligence is shown as "contracts." (ids, routes and data unchanged). */
export const displayName = (a: CatalogAgent) => (a.id === "contract-intelligence" ? "Contracts" : a.name);
export function Word({ a, className }: { a: CatalogAgent; className?: string }) {
  return <span className={cx("serif", className)}>{displayName(a).split(" ")[0].toLowerCase()}<span className="text-[#8aa070]">.</span></span>;
}

// ───────────── business objectives (discovery layer, not bundles) ─────────────
type Objective = "vender" | "atender" | "operacoes" | "proteger";
const OBJECTIVE: Record<string, Objective> = { revenue: "vender", sales: "vender", site: "atender", support: "atender", knowledge: "operacoes", operations: "operacoes", rights: "proteger", "contract-intelligence": "proteger" };
const OBJ_LABEL: Record<Objective, [string, string, string, string]> = {
  vender: ["Vender mais", "Sell more", "Recupere clientes e transforme conversas em vendas.", "Win back customers and turn conversations into sales."],
  atender: ["Atender melhor", "Serve better", "Responda clientes e receba pedidos sem esperar sua equipe.", "Answer customers and take orders without waiting for your team."],
  operacoes: ["Simplificar operações", "Simplify operations", "Menos trabalho manual e informação à mão.", "Less manual work and information at hand."],
  proteger: ["Proteger o negócio", "Protect the business", "Cuide da sua marca e dos seus contratos.", "Look after your brand and your contracts."],
};

// ───────────── discovery content (business language first) ─────────────
interface Discovery { headline: string; problem: string; benefits: [IconName, string][]; steps: string[]; needs: string[]; outcomes: string[]; limits: string[]; hint: string }
const DISCOVERY: Record<string, Discovery> = {
  revenue: { headline: "Recupere clientes que pararam de comprar.", problem: "Clientes somem sem aviso, e campanhas genéricas no WhatsApp gastam dinheiro e incomodam quem não quer receber.",
    benefits: [["users", "Encontra clientes inativos e de maior valor"], ["send", "Prepara campanhas para sua aprovação"], ["shield", "Respeita consentimento e descadastro"], ["chart", "Mede os pedidos depois de cada campanha"]],
    steps: ["Importe sua base de clientes e pedidos.", "O agente encontra quem vale a pena contatar.", "Você revisa e aprova cada campanha.", "As mensagens saem pelo WhatsApp oficial.", "Os pedidos seguintes são associados à campanha."],
    needs: ["Planilha de clientes e pedidos (ou exportação do seu sistema)", "WhatsApp Business oficial para envios reais"], outcomes: ["Pedidos e receita associados a cada campanha", "Clientes reativados"],
    limits: ["Pedidos associados a uma campanha não provam que ela os causou.", "Nada é enviado sem a sua aprovação."], hint: "Se muitos clientes compram uma vez e não voltam, o revenue. pode ajudar a trazê-los de volta." },
  site: { headline: "Tire dúvidas e venda direto no seu site.", problem: "Clientes desistem quando não acham a resposta ou precisam esperar alguém no WhatsApp para montar um pedido.",
    benefits: [["chat", "Responde com o que o seu site publica"], ["bag", "Monta o pedido com o cliente"], ["send", "Entrega o pedido pronto no seu WhatsApp"], ["repeat", "Cardápio atualizado todo dia"]],
    steps: ["Indicamos o endereço do seu site e o WhatsApp que recebe pedidos.", "O chat lê o cardápio e as informações publicadas.", "Você instala uma linha de código no site.", "O cliente tira dúvidas e monta o pedido.", "O pedido chega pronto no seu WhatsApp."],
    needs: ["Site com cardápio ou catálogo publicado", "Um número de WhatsApp para receber pedidos"], outcomes: ["Conversas no site", "Pedidos encaminhados ao WhatsApp"],
    limits: ["Abrir o pedido no WhatsApp não confirma a venda.", "Dúvidas de saúde e alergia vão para a sua equipe."], hint: "Se seu site recebe visitas mas os pedidos chegam todos por mensagem, o site. pode encurtar esse caminho." },
  support: { headline: "Atendimento que nunca dorme.", problem: "As mesmas perguntas chegam todos os dias e ocupam a equipe, principalmente fora do horário.",
    benefits: [["chat", "Responde perguntas frequentes"], ["clock", "Funciona fora do horário"], ["users", "Passa para a equipe quando precisa de uma pessoa"]],
    steps: ["Reunimos as respostas que sua empresa já usa.", "Configuramos os canais.", "O agente responde e encaminha o que não sabe."], needs: ["Perguntas e respostas mais comuns", "Canal de atendimento"],
    outcomes: ["Perguntas respondidas", "Conversas encaminhadas à equipe"], limits: ["Em desenvolvimento: ainda não está disponível para contratação."], hint: "Se sua equipe recebe perguntas recorrentes pelo WhatsApp, o support. pode ajudar a automatizar essas respostas." },
  sales: { headline: "Transforme conversas em clientes.", problem: "Contatos interessados se perdem entre mensagens, sem qualificação nem retorno.",
    benefits: [["users", "Capta contatos das conversas"], ["filter", "Qualifica o interesse"], ["repeat", "Lembra do retorno"]], steps: ["Conectamos seus canais.", "O agente identifica oportunidades.", "Sua equipe recebe contatos qualificados."],
    needs: ["Canais de conversa com clientes"], outcomes: ["Oportunidades qualificadas"], limits: ["Em desenvolvimento: ainda não está disponível para contratação."], hint: "Se muitos contatos pedem orçamento e não voltam, o sales. pode ajudar a organizar o acompanhamento." },
  knowledge: { headline: "O conhecimento da sua empresa, à mão.", problem: "Informação importante fica espalhada em documentos que ninguém encontra quando precisa.",
    benefits: [["search", "Busca em documentos internos"], ["file", "Respostas com a fonte"]], steps: ["Reunimos seus documentos.", "A equipe pergunta e recebe respostas com a fonte."],
    needs: ["Documentos internos"], outcomes: ["Perguntas respondidas com fonte"], limits: ["Em desenvolvimento: ainda não está disponível para contratação."], hint: "Se sua equipe perde tempo procurando informações em documentos, o knowledge. pode ajudar." },
  operations: { headline: "Automatize rotinas e reduza o trabalho manual.", problem: "Documentos como notas fiscais viram digitação manual e retrabalho.",
    benefits: [["file", "Extrai dados de documentos"], ["check", "Etapas de aprovação"]], steps: ["Mapeamos a rotina.", "O agente organiza os documentos.", "Uma pessoa aprova."],
    needs: ["Os documentos da rotina"], outcomes: ["Documentos processados"], limits: ["Em desenvolvimento: ainda não está disponível para contratação."], hint: "Se sua equipe digita dados de notas fiscais à mão, o operations. pode ajudar." },
  rights: { headline: "Proteja sua marca na internet.", problem: "Imagens dos seus produtos aparecem em sites e anúncios que você não autorizou, e é difícil achar, comparar e documentar tudo.",
    benefits: [["search", "Encontra possíveis usos não autorizados"], ["image", "Compara imagens e reúne evidências"], ["folder", "Organiza investigações"], ["mail", "Prepara notificações para sua aprovação"]],
    steps: ["Cadastre ou importe seus produtos.", "Encontre correspondências visuais.", "Revise os resultados.", "Organize investigações e evidências.", "Prepare notificações para aprovação humana."],
    needs: ["Fotos oficiais dos seus produtos", "Alguém para revisar os resultados"], outcomes: ["Correspondências revisadas", "Casos documentados com evidências"],
    limits: ["Semelhança visual não prova violação.", "A busca não cobre a internet inteira e não garante remoções.", "Nenhuma notificação é enviada sem aprovação."], hint: "Se suas fotos de produto são copiadas por outros vendedores, o rights. pode ajudar a encontrar e documentar esses casos." },
  "contract-intelligence": { headline: "Revise contratos com confiança.", problem: "Comparar versões de contratos e achar o que mudou leva horas e é fácil deixar passar uma cláusula.",
    benefits: [["file", "Compara versões automaticamente"], ["scale", "Classifica mudanças do seu ponto de vista"], ["obligation", "Lista obrigações e prazos"], ["chat", "Responde perguntas citando a página"]],
    steps: ["Envie as duas versões do contrato.", "Escolha de que lado você está.", "Veja o que mudou, riscos e prazos.", "Pergunte e receba a resposta com a página."],
    needs: ["Contratos em PDF ou texto"], outcomes: ["Contratos analisados"], limits: ["Não é aconselhamento jurídico.", "PDFs escaneados podem ter leitura imperfeita."], hint: "Se sua empresa assina ou renegocia contratos com frequência, o contracts. pode encurtar a revisão." },
};

// ───────────── labels for overview metrics & attention ─────────────
const METRIC: Record<string, [string, string, string]> = {
  attributed_orders: ["Pedidos associados a campanhas", "Orders attributed to campaigns", "Pedidos registrados depois de uma campanha e associados a ela pelo sistema."],
  attributed_revenue: ["Receita associada a campanhas", "Revenue attributed to campaigns", "Soma dos pedidos associados a campanhas no período. Associação não prova causa."],
  campaigns_sent: ["Campanhas enviadas", "Campaigns sent", "Campanhas aprovadas que começaram a enviar no período."],
  orders_whatsapp: ["Pedidos encaminhados ao WhatsApp", "Orders opened in WhatsApp", "Cliques em “Enviar pedido” no chat do site. Não confirma venda."],
  chats_opened: ["Conversas no site", "Site chats", "Visitas em que o chat do site foi aberto (uma por visita)."],
  findings_reviewed: ["Correspondências revisadas", "Matches reviewed", "Resultados da proteção de marca decididos por uma pessoa."],
  contracts_analyzed: ["Contratos analisados", "Contracts analyzed", "Comparações de versões concluídas no período."],
  questions_answered: ["Perguntas respondidas", "Questions answered", "Perguntas respondidas pelo agente."],
};
const ATTN: Record<string, (n: number, x: AttentionItem) => [string, string]> = {
  campaigns_awaiting: (n) => [n === 1 ? "Campanha aguardando aprovação" : `${n} campanhas aguardando aprovação`, n === 1 ? "Campaign awaiting approval" : `${n} campaigns awaiting approval`],
  menu_held: () => ["Atualização do cardápio bloqueada", "Menu update blocked"],
  findings_awaiting: (n) => [`${n} correspondências aguardando revisão`, `${n} matches awaiting review`],
  integration_error: (_n, x) => [`Integração com falha: ${x.provider ?? ""}`, `Integration failing: ${x.provider ?? ""}`],
};
const RECENT: Record<string, [string, string]> = {
  menu_refreshed: ["Cardápio atualizado a partir do site", "Menu refreshed from the site"], case_opened: ["Caso de proteção de marca aberto", "Brand protection case opened"],
  evidence_added: ["Evidência registrada", "Evidence recorded"], notice_approved: ["Notificação aprovada por uma pessoa", "Notice approved by a person"], analysis: ["Contrato analisado", "Contract analyzed"],
  campaign_aguardando_aprovacao: ["Campanha pronta para aprovação", "Campaign ready for approval"], campaign_agendada: ["Campanha aprovada e agendada", "Campaign approved and scheduled"],
  campaign_em_andamento: ["Campanha em envio", "Campaign sending"], campaign_concluida: ["Campanha concluída", "Campaign completed"],
};

function useOverview(ctx: PageCtx, days: number) {
  const { actions } = usePortal();
  const [ov, setOv] = useState<Overview | null | undefined>(undefined);
  useEffect(() => {
    let alive = true; setOv(undefined);
    actions.overview(ctx.org.id, days).then((x) => alive && setOv(x)).catch(() => alive && setOv(null));
    return () => { alive = false; };
  }, [actions, ctx.org.id, days, ctx.snap.entitlements]); // eslint-disable-line react-hooks/exhaustive-deps
  return ov;
}

// ───────────── navigation ─────────────
type NavId = "" | "agents" | "explore" | "reports" | "subscription" | "settings";
export function navOf(section: string): NavId | "more" {
  if (section === "" || section === "site" || section === "open") return section === "" ? "" : "agents";
  if (section === "agents") return "agents";
  if (section === "explore") return "explore";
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
        {<span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#f6f3e8] text-[12px] font-semibold text-[#202d1c]">{org.name.slice(0, 2).toUpperCase()}</span>}
        <span className="min-w-0 flex-1"><span className="block text-[11px] text-white/55">{L(ctx, "Empresa", "Company")}</span><span className="block truncate text-[14px] font-medium text-white">{org.name}</span></span>
        {multi && <Icon name="chevronDown" size={15} className="shrink-0 text-white/60" />}
      </button>
      {open && (
        <div className="anim-rise absolute left-0 top-14 z-50 w-64 rounded-2xl border border-[#e0e2d7] bg-white p-1.5 text-[#20251f] shadow-2xl">
          {snap.orgs.map((o) => (
            <a key={o.id} href={`#/workspace${qs(o.id)}`} onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13.5px] hover:bg-[#f2f1ea]">
              {o.id === org.id ? <Icon name="check" size={15} className="text-[#3b5a2a]" /> : <span className="w-[15px]" />}<span className="truncate">{o.name}</span>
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
  return <a href={link("")} className={cx("serif shrink-0 font-semibold tracking-[-0.03em]", compact ? "text-[24px]" : "px-2 text-[28px]")} aria-label="forma. Início">forma<span className="text-[#a9bb91]">.</span></a>;
}

/** Desktop sidebar + mobile header/bottom bar. Organization context travels in ?org= on every link. */
export function Shell({ ctx, section, top, children }: { ctx: PageCtx; section: string; top: ReactNode; children: ReactNode }) {
  const { snap, org, link } = ctx;
  const nav = navOf(section);
  const actives = activeAgents(snap, org.id).map((e) => snap.catalog.find((c) => c.id === e.agentId)).filter(Boolean) as CatalogAgent[];
  const [agentsOpen, setAgentsOpen] = useState(true);
  const item = (id: NavId, label: string, ic: IconName, extra?: ReactNode) => (
    <a href={link(id)} aria-current={nav === id ? "page" : undefined} data-testid={`nav-${id || "home"}`}
      className={cx("flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px] transition-colors", nav === id ? "bg-white/12 font-medium text-white" : "text-white/70 hover:bg-white/[0.06] hover:text-white")}>
      <Icon name={ic} size={18} /> <span className="min-w-0 flex-1 truncate">{label}</span>{extra}
    </a>
  );
  const pending = snap.requests.filter((r) => r.orgId === org.id && r.status === "pending").length;
  return (
    <div className="portal min-h-dvh bg-[#f6f4ee] text-[#20251f] lg:grid lg:grid-cols-[252px_minmax(0,1fr)]">
      <div className="hidden lg:block" style={{ background: FOREST }}>
        <aside className="sticky top-0 flex h-dvh flex-col overflow-y-auto px-3.5 pb-4 pt-5 text-white" aria-label="Workspace">
          <header><Brand ctx={ctx} /></header>
          <div className="mt-4"><OrgPicker ctx={ctx} dark /></div>
          <nav className="mt-5 grid gap-0.5" aria-label={L(ctx, "Navegação", "Navigation")}>
            {item("", L(ctx, "Início", "Home"), "home")}
            <div>
              <div className="flex items-center">
                <div className="min-w-0 flex-1">{item("agents", L(ctx, "Meus agentes", "My agents"), "grid", actives.length ? <span className="text-[12px] text-white/50">{actives.length}</span> : undefined)}</div>
                {actives.length > 0 && <button onClick={() => setAgentsOpen((o) => !o)} aria-expanded={agentsOpen} aria-label={L(ctx, "Mostrar agentes contratados", "Show contracted agents")} className="ml-0.5 grid h-10 w-8 place-items-center rounded-lg text-white/55 hover:bg-white/[0.06]"><Icon name="chevronDown" size={15} className={cx("transition-transform", !agentsOpen && "-rotate-90")} /></button>}
              </div>
              {agentsOpen && actives.length > 0 && (
                <ul className="mb-1 ml-5 border-l border-white/10 pl-2" data-testid="nav-actives">
                  {actives.map((a) => <li key={a.id}><a href={link(`open/${a.id}`)} className="flex h-9 items-center gap-2 rounded-lg px-2.5 text-[14px] text-white/75 hover:bg-white/[0.06] hover:text-white"><span className="h-1.5 w-1.5 rounded-full bg-[#a9bb91]" /><Word a={a} className="text-[15px]" /></a></li>)}
                </ul>
              )}
            </div>
            {item("explore", L(ctx, "Explorar soluções", "Explore solutions"), "sparkle")}
            {item("reports", L(ctx, "Resultados", "Results"), "chart")}
            {item("subscription", L(ctx, "Minha assinatura", "My subscription"), "card", pending ? <span className="rounded-full bg-[#a9bb91]/20 px-1.5 text-[11.5px] text-[#cfe0b6]">{pending}</span> : undefined)}
            {item("settings", L(ctx, "Configurações", "Settings"), "settings")}
          </nav>
          <div className="mt-auto grid gap-0.5 border-t border-white/10 pt-3">
            <a href={`mailto:contato@agentsbyforma.com?subject=${encodeURIComponent(`Ajuda — ${org.name}`)}`} className="flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px] text-white/70 hover:bg-white/[0.06] hover:text-white"><Icon name="help" size={18} /> {L(ctx, "Ajuda", "Help")}</a>
            {snap.mode === "demo" && <span className="mx-3 mt-1 rounded-full bg-white/10 px-2 py-1 text-center text-[11.5px] text-white/70">{L(ctx, "Dados fictícios de demonstração", "Fictional demo data")}</span>}
          </div>
        </aside>
      </div>
      <div className="min-w-0">
        <header className="sticky top-0 z-40 pt-[env(safe-area-inset-top)] text-white lg:static lg:bg-transparent lg:pt-0 lg:text-[#20251f]" style={{ background: undefined }}>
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
            {([["", "home", L(ctx, "Início", "Home")], ["agents", "grid", L(ctx, "Agentes", "Agents")], ["reports", "chart", L(ctx, "Resultados", "Results")], ["more", "menu", L(ctx, "Mais", "More")]] as [string, IconName, string][]).map(([id, ic, label]) => {
              const on = id === "more" ? ["explore", "subscription", "settings", "more"].includes(nav) : nav === id;
              return <a key={id} href={link(id)} aria-current={on ? "page" : undefined} data-testid={`tab-${id || "home"}`} className={cx("flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[11.5px]", on ? "font-semibold text-[#2f4a22]" : "text-[#747970]")}><Icon name={ic} size={22} /> {label}</a>;
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}

// ───────────── shared bits ─────────────
const card = "rounded-[22px] border border-[#e0e2d7] bg-[#fcfbf7]";
const btnPrimary = "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#202d1c] px-5 text-[14.5px] font-medium text-white transition hover:bg-[#2c3d26]";
const btnLine = "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#d6d8cc] bg-white px-5 text-[14.5px] font-medium hover:border-[#3b5a2a]";
function Range({ ctx, days, set }: { ctx: PageCtx; days: number; set: (d: number) => void }) {
  return (
    <div className="inline-flex rounded-full border border-[#e0e2d7] bg-white p-1" role="group" aria-label={L(ctx, "Período", "Period")} data-testid="range">
      {[7, 30, 90].map((d) => <button key={d} onClick={() => set(d)} aria-pressed={days === d} className={cx("min-h-[34px] rounded-full px-3 text-[13px]", days === d ? "bg-[#e8eedb] font-medium text-[#2f4a22]" : "text-[#747970]")}>{d} {L(ctx, "dias", "days")}</button>)}
    </div>
  );
}
const fmtValue = (ctx: PageCtx, m: OverviewMetric) => (m.unit === "money" ? money(m.value, ctx.org.currency, ctx.lang, 2) : num(m.value, ctx.lang));
function MetricLine({ ctx, m }: { ctx: PageCtx; m: OverviewMetric }) {
  const lab = METRIC[m.id];
  const agent = ctx.snap.catalog.find((a) => a.id === m.agent);
  return (
    <div className="min-w-0 border-l-2 border-[#d6e0c4] pl-3.5" data-testid="metric">
      <div className="tnum text-[26px] font-medium leading-tight tracking-[-0.02em]">{fmtValue(ctx, m)}</div>
      <div className="text-[13.5px] leading-snug">{lab ? L(ctx, lab[0], lab[1]) : m.id}</div>
      <details className="group text-[12px] text-[#747970]">
        <summary className="cursor-pointer list-none">{agent ? <Word a={agent} className="text-[13px]" /> : null} · {L(ctx, "como medimos", "how we measure")}</summary>
        <p className="mt-1 max-w-[260px]">{lab?.[2] ?? ""}</p>
      </details>
    </div>
  );
}

// ───────────── Início ─────────────
export function Home({ ctx }: { ctx: PageCtx }) {
  const { snap, org, link } = ctx;
  const [days, setDays] = useState(30);
  const ov = useOverview(ctx, days);
  const actives = activeAgents(snap, org.id).map((e) => snap.catalog.find((c) => c.id === e.agentId)).filter(Boolean) as CatalogAgent[];
  const raw = snap.me.name;
  const hello = /^[A-Za-zÀ-ú]+$/.test(raw) ? raw[0].toUpperCase() + raw.slice(1) : org.name;
  const decisions = snap.updates.filter((u) => u.orgId === org.id && u.needsDecision);
  const attention: { key: string; text: string; href: string; agent?: CatalogAgent }[] = [];
  for (const a of ov?.attention ?? []) {
    const f = ATTN[a.id]; if (!f) continue;
    const [pt, en] = f(a.value, a);
    attention.push({ key: `${a.id}-${a.provider ?? ""}`, text: L(ctx, pt, en), href: a.href.startsWith("#/workspace") ? a.href : a.href, agent: snap.catalog.find((c) => c.id === a.agent) });
  }
  for (const u of decisions) if (!attention.some((x) => x.agent?.id === u.agentId && x.key.startsWith("campaigns_awaiting"))) attention.push({ key: u.id, text: u.title, href: u.href ?? link(`open/${u.agentId}`), agent: snap.catalog.find((c) => c.id === u.agentId) });
  const attentionBox = (
    <section className={cx(card, "p-5")} aria-labelledby="attn" data-testid="attention">
      <h2 id="attn" className="serif text-[21px]">{L(ctx, "Precisa da sua atenção", "Needs your attention")}</h2>
      {ov === undefined ? <p className="mt-3 text-[14px] text-[#747970]" role="status">{L(ctx, "Carregando…", "Loading…")}</p>
        : !attention.length ? <p className="mt-3 flex items-center gap-2 text-[14px] text-[#747970]"><Icon name="checkCircle" size={17} className="text-[#5d7a45]" /> {L(ctx, "Nada pendente agora.", "Nothing pending right now.")}</p>
        : <ul className="mt-3 grid gap-2">{attention.map((x) => (
          <li key={x.key}><a href={x.href} className="flex min-h-[48px] items-center gap-3 rounded-2xl bg-[#f3f2ec] px-3.5 py-2.5 hover:bg-[#ecebe3]">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#c7843b]" aria-hidden="true" />
            <span className="min-w-0 flex-1 text-[14px] leading-snug">{x.text}{x.agent && <span className="block text-[12px] text-[#747970]"><Word a={x.agent} className="text-[13px]" /></span>}</span>
            <Icon name="chevronRight" size={16} className="shrink-0 text-[#747970]" />
          </a></li>))}</ul>}
    </section>
  );
  return (
    <div data-testid="home">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 basis-[320px] grow">
          <h1 className="serif text-[34px] leading-[1.05] sm:text-[44px]" data-testid="greeting">{L(ctx, `Olá, ${hello}.`, `Hello, ${hello}.`)}</h1>
          <p className="mt-1.5 text-[15.5px] text-[#747970]">{L(ctx, "Acompanhe o que a Forma está fazendo pelo seu negócio.", "See what Forma is doing for your business.")}</p>
        </div>
        <Range ctx={ctx} days={days} set={setDays} />
      </header>
      {ov?.illustrative && <p className="mt-3 inline-block rounded-full bg-[#eef0e6] px-3 py-1 text-[12.5px] text-[#3b5a2a]">{L(ctx, "Demonstração ilustrativa · dados fictícios", "Illustrative demo · fictional data")}</p>}

      <div className="mt-6 lg:hidden">{attentionBox}</div>

      <div className="mt-5 grid gap-5 lg:mt-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 content-start gap-5">
          <section className={cx(card, "p-5 sm:p-6")} aria-labelledby="results" data-testid="results">
            <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="results" className="serif text-[22px]">{L(ctx, "Resultados", "Results")}</h2><a href={link("reports")} className="text-[13.5px] font-medium text-[#2f4a22] hover:underline">{L(ctx, "Ver relatórios", "See reports")} →</a></div>
            {ov === undefined ? <p className="mt-4 text-[14px] text-[#747970]" role="status">{L(ctx, "Carregando…", "Loading…")}</p>
              : ov === null ? <p className="mt-4 text-[14px] text-[#a33a2c]">{L(ctx, "Não foi possível carregar os resultados agora.", "Couldn't load results right now.")}</p>
              : <div className="mt-4 grid gap-5 md:grid-cols-3">
                {([["confirmed", "Resultados confirmados", "Confirmed results", "Só resultados verificados com dados reais.", "Only outcomes verified with real data.", ov.confirmed],
                  ["activity", "Atividade registrada", "Recorded activity", "O que os agentes fizeram no período.", "What your agents did in the period.", ov.activity],
                  ["estimated", "Impacto estimado", "Estimated impact", "Estimativas só com método e premissas documentados.", "Estimates only with a documented method.", ov.estimated]] as [string, string, string, string, string, OverviewMetric[]][]).map(([id, pt, en, spt, sen, list]) => (
                  <div key={id} className="min-w-0" data-testid={`results-${id}`}>
                    <h3 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#5d7a45]">{L(ctx, pt, en)}</h3>
                    <p className="mt-0.5 text-[12px] text-[#747970]">{L(ctx, spt, sen)}</p>
                    <div className="mt-3 grid gap-4">
                      {list.length ? list.map((m) => <MetricLine key={`${m.agent}-${m.id}`} ctx={ctx} m={m} />)
                        : <p className="text-[13.5px] text-[#747970]">{id === "estimated" ? L(ctx, "Nenhuma estimativa configurada.", "No estimate configured.") : id === "confirmed" ? L(ctx, "Ainda não há resultados confirmáveis para os seus agentes.", "No confirmable results for your agents yet.") : L(ctx, "Sem atividade registrada.", "No recorded activity.")}</p>}
                    </div>
                  </div>
                ))}
              </div>}
          </section>

          <section aria-labelledby="mine" data-testid="my-agents">
            <div className="flex items-baseline justify-between gap-2"><h2 id="mine" className="serif text-[22px]">{L(ctx, "Meus agentes", "My agents")}</h2><a href={link("agents")} className="text-[13.5px] font-medium text-[#2f4a22] hover:underline">{L(ctx, "Ver todos", "See all")} →</a></div>
            {actives.length ? <div className="mt-3 grid gap-4 sm:grid-cols-2">{actives.map((a) => <AgentCard key={a.id} ctx={ctx} a={a} ov={ov} />)}</div>
              : <div className={cx(card, "mt-3 p-6 text-center")}><p className="text-[15px]">{L(ctx, "Você ainda não tem agentes ativos.", "You don't have active agents yet.")}</p><a href={link("explore")} className={cx(btnPrimary, "mt-4")}>{L(ctx, "Explorar soluções", "Explore solutions")}</a></div>}
          </section>

          <Opportunities ctx={ctx} />
        </div>
        <div className="grid min-w-0 content-start gap-5">
          <div className="hidden lg:block">{attentionBox}</div>
          <section className={cx(card, "p-5")} aria-labelledby="recent" data-testid="recent">
            <h2 id="recent" className="serif text-[21px]">{L(ctx, "Atividade recente", "Recent activity")}</h2>
            {!ov?.recent?.length ? <p className="mt-3 text-[14px] text-[#747970]">{ov === undefined ? L(ctx, "Carregando…", "Loading…") : L(ctx, "Nenhuma atividade recente.", "No recent activity.")}</p>
              : <ol className="mt-3 grid gap-3 border-l border-[#e0e2d7] pl-4">{ov.recent.map((r, i) => {
                const a = snap.catalog.find((c) => c.id === r.agent);
                const lab = RECENT[r.kind];
                return <li key={i} className="relative"><span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-[#f6f4ee] bg-[#8aa070]" aria-hidden="true" />
                  <p className="text-[13.5px] leading-snug">{lab ? L(ctx, lab[0], lab[1]) : r.kind}{r.text && r.kind.startsWith("campaign") ? `: ${r.text}` : r.kind === "menu_refreshed" ? ` · ${r.text} ${L(ctx, "itens", "items")}` : ""}</p>
                  <p className="text-[12px] text-[#747970]">{a ? <Word a={a} className="text-[13px]" /> : null} · {dateTime(r.at, ctx.lang, org.timezone)}</p></li>;
              })}</ol>}
          </section>
        </div>
      </div>
    </div>
  );
}

function agentStatus(ctx: PageCtx, a: CatalogAgent, ov?: Overview | null): { label: string; tone: "ok" | "warn" | "muted" } {
  const info = ov?.agents?.[a.id] ?? {};
  if (a.id === "site" && info.menu_status === "held") return { label: L(ctx, "Atenção: cardápio não atualizado", "Attention: menu not refreshed"), tone: "warn" };
  if (a.health === "degraded") return { label: L(ctx, "Instável", "Degraded"), tone: "warn" };
  return { label: L(ctx, "Em operação", "Operating"), tone: "ok" };
}

function AgentCard({ ctx, a, ov }: { ctx: PageCtx; a: CatalogAgent; ov?: Overview | null }) {
  const { link, org } = ctx;
  const st = agentStatus(ctx, a, ov);
  const info = (ov?.agents?.[a.id] ?? {}) as Record<string, number | string | null>;
  const metrics: [string, string][] = a.id === "revenue" ? [[num(Number(info.customers ?? 0), ctx.lang), L(ctx, "clientes na base", "customers in your base")], [num(Number(info.awaiting ?? 0), ctx.lang), L(ctx, "aguardando aprovação", "awaiting approval")]]
    : a.id === "site" ? [[num(Number(info.orders ?? 0), ctx.lang), L(ctx, "pedidos encaminhados", "orders handed off")], [num(Number(info.menu_items ?? 0), ctx.lang), L(ctx, "itens no cardápio", "menu items")]]
    : a.id === "rights" ? [[num(Number(info.awaiting ?? 0), ctx.lang), L(ctx, "aguardando revisão", "awaiting review")], [num(Number(info.open_cases ?? 0), ctx.lang), L(ctx, "casos abertos", "open cases")]]
    : a.id === "contract-intelligence" ? [[num(Number(info.analyses ?? 0), ctx.lang), L(ctx, "análises no período", "analyses in period")], [num(Number(info.documents ?? 0), ctx.lang), L(ctx, "documentos", "documents")]]
    : [];
  const last = typeof info.last === "string" ? info.last : null;
  return (
    <article className={cx(card, "relative flex flex-col overflow-hidden p-5")} data-testid={`agent-card-${a.id}`}>
      <AgentArt art={a.art} className="pointer-events-none absolute -bottom-6 -right-6 h-[120px] w-[210px] text-[#a9bb91] opacity-45" />
      <div className="relative flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e8eedb] text-[#3b5a2a]"><Icon name={iconOf(a)} size={19} /></span>
        <div className="min-w-0 flex-1"><Word a={a} className="text-[26px] leading-none" /><p className="mt-1 text-[13.5px] text-[#747970]">{agentCopy(a, ctx.lang).tagline}</p></div>
      </div>
      <span className={cx("relative mt-3 inline-flex items-center gap-1.5 self-start rounded-full px-2.5 py-0.5 text-[12px] font-medium", st.tone === "ok" ? "bg-[#e8eedb] text-[#2f4a22]" : st.tone === "warn" ? "bg-[#f6ecd9] text-[#7a5a17]" : "bg-[#f0efe8] text-[#747970]")}>
        <span className={cx("h-1.5 w-1.5 rounded-full", st.tone === "ok" ? "bg-[#5f9a3a]" : "bg-[#c7843b]")} />{st.label}</span>
      {ov === undefined ? <p className="relative mt-4 text-[13px] text-[#747970]">{L(ctx, "Carregando…", "Loading…")}</p>
        : metrics.length ? <div className="relative mt-4 grid grid-cols-2 gap-3">{metrics.map(([v, l]) => <div key={l}><b className="tnum block text-[22px] font-medium leading-tight">{v}</b><span className="text-[12.5px] text-[#747970]">{l}</span></div>)}</div> : null}
      <div className="relative mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
        <span className="text-[12px] text-[#747970]">{last ? `${L(ctx, "Última atividade", "Last activity")}: ${dateTime(last, ctx.lang, org.timezone)}` : ""}</span>
        <a href={link(`open/${a.id}`)} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#202d1c] px-4 text-[13.5px] font-medium text-white" data-testid={`open-${a.id}`}>{L(ctx, "Abrir agente", "Open agent")} <Icon name="arrowRight" size={15} /></a>
      </div>
    </article>
  );
}

/** One or two relevant, commercially available capabilities the customer doesn't have; dismissible, never fabricated. */
function Opportunities({ ctx }: { ctx: PageCtx }) {
  const { snap, org, link } = ctx;
  const key = `forma-dismissed-opps-${org.id}`;
  const [dismissed, setDismissed] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(key) ?? "[]"); } catch { return []; } });
  const owned = new Set(activeAgents(snap, org.id).map((e) => e.agentId));
  const picks = snap.catalog.filter((a) => !owned.has(a.id) && !dismissed.includes(a.id) && a.availability !== "coming_soon"
    && cardState(snap, org.id, a) !== "requested" && Boolean(org.industry && a.industries.includes(org.industry)) && DISCOVERY[a.id]).slice(0, 2);
  if (!picks.length) return null;
  const dismiss = (id: string) => { const next = [...dismissed, id]; setDismissed(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* private mode */ } };
  return (
    <section aria-labelledby="opps" data-testid="opportunities">
      <h2 id="opps" className="serif text-[22px]">{L(ctx, "Oportunidades para seu negócio", "Opportunities for your business")}</h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {picks.map((a) => (
          <article key={a.id} className={cx(card, "relative p-5")} data-testid={`opp-${a.id}`}>
            <button onClick={() => dismiss(a.id)} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full text-[#747970] hover:bg-[#f0efe8]" aria-label={L(ctx, "Dispensar sugestão", "Dismiss suggestion")}><Icon name="x" size={16} /></button>
            <Word a={a} className="text-[24px] leading-none" />
            <p className="mt-2 pr-8 text-[15px] font-medium leading-snug">{ctx.lang === "pt-BR" ? DISCOVERY[a.id].headline : agentCopy(a, ctx.lang).tagline}</p>
            <p className="mt-1.5 text-[13.5px] text-[#747970]">{ctx.lang === "pt-BR" ? DISCOVERY[a.id].hint : agentCopy(a, ctx.lang).description}</p>
            <a href={link(`agents/${a.id}`)} className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#2f4a22] hover:underline">{L(ctx, "Conhecer solução", "Learn more")} <Icon name="arrowRight" size={15} /></a>
          </article>
        ))}
      </div>
    </section>
  );
}

// ───────────── Meus agentes ─────────────
export function MyAgents({ ctx }: { ctx: PageCtx }) {
  const { snap, org, link } = ctx;
  const ov = useOverview(ctx, 30);
  const ents = snap.entitlements[org.id] ?? [];
  const actives = ents.filter((e) => e.status === "active").map((e) => snap.catalog.find((c) => c.id === e.agentId)).filter(Boolean) as CatalogAgent[];
  const paused = ents.filter((e) => e.status !== "active").map((e) => snap.catalog.find((c) => c.id === e.agentId)).filter(Boolean) as CatalogAgent[];
  return (
    <div data-testid="agents-page">
      <h1 className="serif text-[34px] leading-tight sm:text-[42px]">{L(ctx, "Meus agentes", "My agents")}</h1>
      <p className="mt-1 text-[15px] text-[#747970]">{L(ctx, "Os agentes que sua empresa contratou.", "The agents your company has contracted.")}</p>
      {actives.length ? <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{actives.map((a) => <AgentCard key={a.id} ctx={ctx} a={a} ov={ov} />)}</div>
        : <div className={cx(card, "mt-6 p-6 text-center")}><p>{L(ctx, "Você ainda não tem agentes ativos.", "You don't have active agents yet.")}</p></div>}
      {paused.length > 0 && <section className="mt-8"><h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#747970]">{L(ctx, "Pausados", "Paused")}</h2>
        <ul className="mt-3 grid gap-2">{paused.map((a) => <li key={a.id} className={cx(card, "flex items-center gap-3 p-4")}><Word a={a} className="text-[20px]" /><span className="text-[13.5px] text-[#747970]">{L(ctx, "Pausado pela equipe Forma. Fale com a gente para reativar.", "Paused by the Forma team. Talk to us to reactivate.")}</span></li>)}</ul></section>}
      <a href={link("explore")} className={cx(btnLine, "mt-8")}>{L(ctx, "Explorar outras soluções", "Explore other solutions")} <Icon name="arrowRight" size={16} /></a>
    </div>
  );
}

// ───────────── Explorar soluções ─────────────
function commercialState(ctx: PageCtx, a: CatalogAgent): { st: CardState; label: string; cta: string } {
  const st = cardState(ctx.snap, ctx.org.id, a);
  const lab: Record<CardState, [string, string, string, string]> = {
    active: ["Contratado", "Contracted", "Abrir agente", "Open agent"], paused: ["Pausado", "Paused", "Conhecer solução", "Learn more"],
    requested: ["Solicitação enviada", "Request sent", "Ver solicitação", "View request"], locked: ["Disponível", "Available", "Conhecer solução", "Learn more"],
    early_access: ["Acesso antecipado", "Early access", "Solicitar acesso", "Request access"], coming_soon: ["Em desenvolvimento", "In development", "Registrar interesse", "Register interest"],
  };
  const [pl, el, pc, ec] = lab[st];
  return { st, label: L(ctx, pl, el), cta: L(ctx, pc, ec) };
}

export function Explore({ ctx }: { ctx: PageCtx }) {
  const { snap, link } = ctx;
  const [filter, setFilter] = useState<"all" | "mine" | "available" | "soon">("all");
  const keep = (a: CatalogAgent) => {
    const st = cardState(snap, ctx.org.id, a);
    return filter === "all" || (filter === "mine" ? st === "active" || st === "paused" : filter === "available" ? ["locked", "early_access", "requested"].includes(st) : st === "coming_soon");
  };
  const groups = (Object.keys(OBJ_LABEL) as Objective[]).map((o) => [o, snap.catalog.filter((a) => (OBJECTIVE[a.id] ?? "operacoes") === o && keep(a)).sort((x, y) => x.sort - y.sort)] as const);
  return (
    <div data-testid="explore">
      <h1 className="serif text-[34px] leading-tight sm:text-[42px]">{L(ctx, "Explore as soluções da Forma.", "Explore Forma's solutions.")}</h1>
      <p className="mt-1 text-[15px] text-[#747970]">{L(ctx, "Escolha como a Forma pode ajudar seu negócio a crescer.", "Choose how Forma can help your business grow.")}</p>
      <div className="scroll-thin mt-5 flex gap-1.5 overflow-x-auto pb-1" role="tablist">
        {([["all", "Todos", "All"], ["mine", "Meus agentes", "My agents"], ["available", "Disponíveis", "Available"], ["soon", "Em breve", "Coming soon"]] as const).map(([k, pt, en]) => (
          <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} data-testid={`filter-${k}`} className={cx("min-h-[38px] shrink-0 rounded-full px-4 text-[13.5px]", filter === k ? "bg-[#202d1c] text-white" : "border border-[#e0e2d7] bg-white text-[#20251f]")}>{L(ctx, pt, en)}</button>
        ))}
      </div>
      {groups.filter(([, xs]) => xs.length).map(([o, xs]) => (
        <section key={o} className="mt-8" aria-labelledby={`obj-${o}`}>
          <h2 id={`obj-${o}`} className="serif text-[24px]">{L(ctx, OBJ_LABEL[o][0], OBJ_LABEL[o][1])}</h2>
          <p className="text-[14px] text-[#747970]">{L(ctx, OBJ_LABEL[o][2], OBJ_LABEL[o][3])}</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {xs.map((a) => {
              const c = commercialState(ctx, a);
              const href = c.st === "active" ? link(`open/${a.id}`) : link(`agents/${a.id}`);
              return (
                <a key={a.id} href={href} className={cx(card, "lift group relative flex min-h-[210px] flex-col overflow-hidden p-5")} data-testid={`card-${a.id}`} data-state={c.st}>
                  <AgentArt art={a.art} className="pointer-events-none absolute -bottom-4 -right-5 h-[120px] w-[200px] text-[#a9bb91] opacity-60 transition-transform duration-500 group-hover:scale-105" />
                  <div className="relative flex items-center gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e8eedb] text-[#3b5a2a]"><Icon name={iconOf(a)} size={19} /></span>
                    <Word a={a} className="text-[27px] leading-none" />
                  </div>
                  <p className="relative mt-3 text-[15px] font-medium leading-snug">{ctx.lang === "pt-BR" ? (DISCOVERY[a.id]?.headline ?? agentCopy(a, ctx.lang).tagline) : agentCopy(a, ctx.lang).tagline}</p>
                  <p className="relative mt-1 max-w-[78%] text-[13.5px] leading-snug text-[#747970]">{agentCopy(a, ctx.lang).description.split(". ")[0].replace(/\.$/, "")}.</p>
                  <div className="relative mt-auto flex flex-wrap items-center justify-between gap-2 pt-5">
                    <span className={cx("rounded-full px-2.5 py-1 text-[12px] font-medium", c.st === "active" ? "bg-[#e8eedb] text-[#2f4a22]" : c.st === "requested" ? "bg-[#f6ecd9] text-[#7a5a17]" : "bg-[#f0efe8] text-[#5f645c]")}>{c.label}</span>
                    <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#2f4a22]">{c.cta} <Icon name="arrowRight" size={15} className="transition-transform group-hover:translate-x-0.5" /></span>
                  </div>
                </a>
              );
            })}
          </div>
        </section>
      ))}
      {groups.every(([, xs]) => !xs.length) && <p className={cx(card, "mt-8 p-6 text-center text-[#747970]")}>{L(ctx, "Nada nesta lista.", "Nothing in this list.")}</p>}
    </div>
  );
}

// ───────────── discovery page (agent not contracted) ─────────────
export function Discover({ ctx, id }: { ctx: PageCtx; id: string }) {
  const { snap, org, link } = ctx;
  const { actions } = usePortal();
  const a = snap.catalog.find((x) => x.id === id);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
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
  const request = async () => {
    setBusy(true); setErr("");
    try { await actions.requestActivation(org.id, a.id, msg.trim() || undefined); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const primary = c.st === "coming_soon" ? L(ctx, "Registrar interesse", "Register interest") : c.st === "early_access" ? L(ctx, "Solicitar acesso", "Request access") : L(ctx, "Solicitar ativação", "Request activation");
  const requestBox = (
    <section className={cx(card, "p-5 sm:p-6")} id="solicitar" data-testid="activation">
      {c.st === "active" ? <><p className="serif text-[21px]">{L(ctx, "Este agente já está ativo.", "This agent is already active.")}</p><a href={link(`open/${a.id}`)} className={cx(btnPrimary, "mt-4")} data-testid={`open-${a.id}`}>{L(ctx, "Abrir agente", "Open agent")}</a></>
        : req ? (
          <div data-testid="request-status">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#e8eedb] text-[#3b5a2a]"><Icon name="check" size={20} /></span>
            <p className="serif mt-3 text-[21px]">{req.kind === "interest" ? L(ctx, "Interesse registrado", "Interest registered") : L(ctx, "Solicitação enviada", "Request sent")}</p>
            <p className="mt-1 text-[14px] text-[#747970]">{L(ctx, "A equipe Forma recebeu e vai falar com você. Nada é ativado nem cobrado sem a sua confirmação.", "The Forma team got it and will contact you. Nothing is activated or charged without your confirmation.")}</p>
            {req.createdAt && <p className="mt-2 text-[12.5px] text-[#747970]">{L(ctx, "Enviada em", "Sent on")} {dateTime(req.createdAt, ctx.lang, org.timezone)} · {L(ctx, "Em análise", "Under review")}</p>}
          </div>
        ) : canRequest ? (
          <>
            <h2 className="serif text-[21px]">{primary}</h2>
            {c.st === "coming_soon" && <p className="mt-1 text-[14px] text-[#747970]">{L(ctx, "Ainda em desenvolvimento. Avisamos quando puder ser ativado.", "Still in development. We'll let you know when it can be activated.")}</p>}
            <label className="mt-4 block text-[13px] text-[#747970]" htmlFor="req-msg">{L(ctx, "Conte o que você precisa (opcional)", "Tell us what you need (optional)")}</label>
            <textarea id="req-msg" value={msg} onChange={(e) => setMsg(e.target.value.slice(0, 1000))} rows={3} className="mt-1.5 w-full rounded-xl border border-[#d6d8cc] bg-white px-3 py-2.5 text-[14px] outline-none focus:border-[#3b5a2a]" />
            <button onClick={request} disabled={busy} className={cx(btnPrimary, "mt-3 w-full sm:w-auto")} data-testid="request-activation">{busy ? L(ctx, "Enviando…", "Sending…") : primary}</button>
            <p className="mt-2 text-[12px] text-[#747970]">{L(ctx, "Sua solicitação vai para a equipe Forma. Nada é ativado nem cobrado automaticamente.", "Your request goes to the Forma team. Nothing is activated or charged automatically.")}</p>
            {err && <p className="mt-2 text-[13px] text-[#a33a2c]" role="alert">{err}</p>}
          </>
        ) : <p className="text-[14px] text-[#747970]">{L(ctx, "Peça ao administrador da empresa para solicitar esta solução.", "Ask your company administrator to request this solution.")}</p>}
    </section>
  );
  return (
    <article data-testid="discover" className="pb-20 lg:pb-0">
      <a href={link("explore")} className="inline-flex min-h-[40px] items-center gap-1.5 text-[13.5px] text-[#747970] hover:text-[#20251f]"><Icon name="arrowLeft" size={15} /> {L(ctx, "Explorar soluções", "Explore solutions")}</a>
      <section className="relative mt-2 overflow-hidden rounded-[28px] border border-[#e0e2d7] bg-[#fcfbf7] p-6 sm:p-10">
        <AgentArt art={a.art} className="pointer-events-none absolute -right-8 bottom-0 h-[230px] w-[440px] text-[#a9bb91] opacity-70" />
        <div className="relative max-w-[640px]">
          <span className="inline-flex rounded-full bg-[#f0efe8] px-3 py-1 text-[12.5px] font-medium text-[#5f645c]">{c.label}</span>
          <h1 className="mt-4"><Word a={a} className="text-[52px] leading-none sm:text-[68px]" /></h1>
          <p className="serif mt-3 text-[26px] leading-tight sm:text-[32px]">{d?.headline ?? copy.tagline}</p>
          <p className="mt-3 text-[15.5px] leading-relaxed text-[#5f645c]">{d?.problem ?? copy.description}</p>
          <div className="mt-6 flex flex-wrap gap-2">
            {c.st !== "active" && !req && canRequest && <a href="#solicitar" onClick={(e) => { e.preventDefault(); document.getElementById("solicitar")?.scrollIntoView({ behavior: "smooth" }); }} className={btnPrimary}>{primary}</a>}
            {demo && <a href={demo} target={demo.startsWith("http") || demo.endsWith(".html") ? "_blank" : undefined} rel="noopener" onClick={() => actions.logCommercial(org.id, a.id, "demo_opened")} className={btnLine} data-testid="open-demo">{L(ctx, "Ver demonstração", "See demo")}</a>}
          </div>
        </div>
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid min-w-0 content-start gap-5">
          {d && <section className={cx(card, "p-5 sm:p-6")}>
            <h2 className="serif text-[22px]">{L(ctx, "O que muda para você", "What changes for you")}</h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">{d.benefits.map(([ic, t]) => <li key={t} className="flex items-start gap-3 text-[14.5px]"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#e8eedb] text-[#3b5a2a]"><Icon name={ic} size={17} /></span><span className="pt-1.5">{t}</span></li>)}</ul>
          </section>}
          <section className={cx(card, "p-5 sm:p-6")}>
            <h2 className="serif text-[22px]">{L(ctx, "Como funciona", "How it works")}</h2>
            {d ? <ol className="mt-4 grid gap-3">{d.steps.map((s, i) => <li key={s} className="flex items-start gap-3 text-[14.5px]"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#202d1c] text-[12.5px] font-semibold text-white">{i + 1}</span><span className="pt-0.5">{s}</span></li>)}</ol>
              : <ul className="mt-4 grid gap-2">{copy.capabilities.map((x) => <li key={x} className="flex gap-2 text-[14.5px]"><Icon name="check" size={17} className="mt-0.5 text-[#3b5a2a]" />{x}</li>)}</ul>}
          </section>
          {d && <div className="grid gap-5 sm:grid-cols-2">
            <section className={cx(card, "p-5")}><h2 className="serif text-[19px]">{L(ctx, "Para começar", "To get started")}</h2><ul className="mt-3 grid gap-2 text-[14px]">{d.needs.map((x) => <li key={x} className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0 text-[#3b5a2a]" />{x}</li>)}</ul></section>
            <section className={cx(card, "p-5")}><h2 className="serif text-[19px]">{L(ctx, "O que você poderá medir", "What you'll be able to measure")}</h2><ul className="mt-3 grid gap-2 text-[14px]">{d.outcomes.map((x) => <li key={x} className="flex gap-2"><Icon name="chart" size={16} className="mt-0.5 shrink-0 text-[#3b5a2a]" />{x}</li>)}</ul></section>
          </div>}
          {d && <section className="rounded-[22px] border border-dashed border-[#d6d8cc] p-5"><h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-[#747970]">{L(ctx, "Limites que você deve saber", "Limits you should know")}</h2>
            <ul className="mt-2 grid gap-1.5 text-[14px] text-[#5f645c]">{d.limits.map((x) => <li key={x}>• {x}</li>)}</ul></section>}
        </div>
        <div className="grid min-w-0 content-start gap-5">
          <section className={cx(card, "p-5")} data-testid="pricing">
            <h2 className="serif text-[19px]">{L(ctx, "Investimento", "Pricing")}</h2>
            {ent?.termsVisible && (ent.monthlyFee || ent.setupFee) ? <dl className="mt-3 grid gap-2 text-[14px]">
              <div className="flex justify-between"><dt className="text-[#747970]">{L(ctx, "Implantação", "Setup")}</dt><dd>{money(ent.setupFee, ent.currency, ctx.lang)}</dd></div>
              <div className="flex justify-between"><dt className="text-[#747970]">{L(ctx, "Mensalidade", "Monthly")}</dt><dd>{money(ent.monthlyFee, ent.currency, ctx.lang)}</dd></div></dl>
              : <p className="mt-2 text-[15px] font-medium">{L(ctx, "Sob consulta", "On request")}<span className="mt-1 block text-[13px] font-normal text-[#747970]">{L(ctx, "Implantação, mensalidade e uso incluído são combinados com a equipe Forma.", "Setup, monthly fee and included usage are agreed with the Forma team.")}</span></p>}
          </section>
          {requestBox}
        </div>
      </div>
      {c.st !== "active" && !req && canRequest && (
        <div className="pb-safe fixed inset-x-0 bottom-[60px] z-30 border-t border-[#e0e2d7] bg-[#f6f4ee]/95 px-4 py-2.5 backdrop-blur lg:hidden">
          <a href="#solicitar" onClick={(e) => { e.preventDefault(); document.getElementById("solicitar")?.scrollIntoView({ behavior: "smooth" }); }} className={cx(btnPrimary, "w-full")} data-testid="sticky-cta">{primary}</a>
        </div>
      )}
    </article>
  );
}

// ───────────── Minha assinatura ─────────────
export function Subscription({ ctx }: { ctx: PageCtx }) {
  const { snap, org, link } = ctx;
  const ents = snap.entitlements[org.id] ?? [];
  const role = roleIn(snap.me, org.id);
  const admin = role === "owner" || role === "admin";
  const reqs = snap.requests.filter((r) => r.orgId === org.id);
  const bills = snap.billing.filter((b) => b.orgId === org.id).slice(0, 12);
  const name = (id: string) => snap.catalog.find((c) => c.id === id);
  const statusLabel = (s: string) => ({ pending: L(ctx, "Em análise", "Under review"), approved: L(ctx, "Aprovada", "Approved"), declined: L(ctx, "Recusada", "Declined") }[s] ?? s);
  const billLabel = (s: string) => ({ scheduled: L(ctx, "Previsto", "Scheduled"), invoiced: L(ctx, "Faturado", "Invoiced"), paid: L(ctx, "Pago", "Paid"), overdue: L(ctx, "Em atraso", "Overdue"), void: L(ctx, "Cancelado", "Void") }[s] ?? s);
  return (
    <div data-testid="subscription">
      <h1 className="serif text-[34px] leading-tight sm:text-[42px]">{L(ctx, "Minha assinatura", "My subscription")}</h1>
      <p className="mt-1 text-[15px] text-[#747970]">{L(ctx, "O que sua empresa contratou e o que está em andamento.", "What your company has contracted and what's in progress.")}</p>
      <section className={cx(card, "mt-6 overflow-hidden")}>
        <h2 className="serif px-5 pt-5 text-[21px]">{L(ctx, "Agentes contratados", "Contracted agents")}</h2>
        {!ents.length ? <p className="p-5 text-[14px] text-[#747970]">{L(ctx, "Nenhum agente contratado.", "No contracted agents.")}</p> : (
          <ul className="mt-2 divide-y divide-[#ecebe3]">{ents.map((e) => { const a = name(e.agentId); return (
            <li key={e.agentId} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
              {a && <Word a={a} className="min-w-[110px] text-[21px]" />}
              <span className={cx("rounded-full px-2.5 py-0.5 text-[12px]", e.status === "active" ? "bg-[#e8eedb] text-[#2f4a22]" : "bg-[#f0efe8] text-[#747970]")}>{e.status === "active" ? L(ctx, "Ativo", "Active") : L(ctx, "Pausado", "Paused")}</span>
              <span className="text-[13px] text-[#747970]">{e.activatedAt ? `${L(ctx, "desde", "since")} ${dateTime(e.activatedAt, ctx.lang, org.timezone).split(",")[0]}` : ""}</span>
              <span className="ml-auto text-right text-[14px]">{admin && e.termsVisible && e.monthlyFee ? <>{money(e.monthlyFee, e.currency, ctx.lang)}<span className="text-[12px] text-[#747970]">/{L(ctx, "mês", "mo")}</span></> : <span className="text-[13px] text-[#747970]">{admin ? L(ctx, "Valores conforme contrato", "As per contract") : L(ctx, "Visível para administradores", "Visible to administrators")}</span>}</span>
            </li>); })}</ul>)}
        <p className="border-t border-[#ecebe3] px-5 py-3 text-[12.5px] text-[#747970]">{L(ctx, "Uso incluído e renovação seguem o seu contrato com a Forma. Mudanças são feitas com a equipe Forma, nunca automaticamente.", "Included usage and renewal follow your contract with Forma. Changes are made with the Forma team, never automatically.")}</p>
      </section>
      <section className={cx(card, "mt-5 p-5")} data-testid="requests">
        <h2 className="serif text-[21px]">{L(ctx, "Solicitações", "Requests")}</h2>
        {!reqs.length ? <p className="mt-2 text-[14px] text-[#747970]">{L(ctx, "Nenhuma solicitação.", "No requests.")}</p>
          : <ul className="mt-3 grid gap-2">{reqs.map((r) => { const a = name(r.agentId); return <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#f3f2ec] px-4 py-3">{a && <Word a={a} className="text-[19px]" />}<span className="text-[13px] text-[#747970]">{r.kind === "interest" ? L(ctx, "Interesse", "Interest") : L(ctx, "Ativação", "Activation")}</span><span className="ml-auto rounded-full bg-white px-2.5 py-0.5 text-[12px]">{statusLabel(r.status)}</span></li>; })}</ul>}
        <a href={link("explore")} className={cx(btnLine, "mt-4")}>{L(ctx, "Explorar soluções", "Explore solutions")}</a>
      </section>
      {admin && <section className={cx(card, "mt-5 p-5")}>
        <h2 className="serif text-[21px]">{L(ctx, "Cobranças", "Billing")}</h2>
        {!bills.length ? <p className="mt-2 text-[14px] text-[#747970]">{L(ctx, "Nenhuma cobrança registrada aqui. Faturas e boletos seguem enviados pela equipe Forma.", "No billing recorded here. Invoices are sent by the Forma team.")}</p>
          : <ul className="mt-3 divide-y divide-[#ecebe3]">{bills.map((b) => <li key={b.id} className="flex flex-wrap items-center gap-3 py-2.5 text-[14px]"><span className="min-w-0 flex-1">{b.description}</span><span className="tnum">{money(b.amount, b.currency, ctx.lang, 2)}</span><span className="rounded-full bg-[#f0efe8] px-2.5 py-0.5 text-[12px]">{billLabel(b.status)}</span></li>)}</ul>}
        <p className="mt-3 text-[12.5px] text-[#747970]">{L(ctx, "“Previsto” é compromisso de contrato, não fatura emitida.", "“Scheduled” is a contractual commitment, not an issued invoice.")}</p>
      </section>}
    </div>
  );
}

// ───────────── Mais (mobile) ─────────────
export function More({ ctx }: { ctx: PageCtx }) {
  const { link, org } = ctx;
  const rows: [string, IconName, string][] = [
    [link("explore"), "sparkle", L(ctx, "Explorar soluções", "Explore solutions")], [link("subscription"), "card", L(ctx, "Minha assinatura", "My subscription")],
    [link("notifications"), "bell", L(ctx, "Notificações", "Notifications")], [link("integrations"), "link", L(ctx, "Integrações", "Integrations")],
    [link("settings"), "settings", L(ctx, "Configurações", "Settings")], [`mailto:contato@agentsbyforma.com?subject=${encodeURIComponent(`Ajuda — ${org.name}`)}`, "help", L(ctx, "Ajuda", "Help")],
  ];
  return (
    <div data-testid="more">
      <h1 className="serif text-[34px] leading-tight">{L(ctx, "Mais", "More")}</h1>
      <ul className={cx(card, "mt-5 divide-y divide-[#ecebe3] overflow-hidden")}>{rows.map(([href, ic, label]) => <li key={label}><a href={href} className="flex min-h-[54px] items-center gap-3 px-4 text-[15px] hover:bg-[#f3f2ec]"><Icon name={ic} size={19} className="text-[#3b5a2a]" /><span className="flex-1">{label}</span><Icon name="chevronRight" size={16} className="text-[#747970]" /></a></li>)}</ul>
    </div>
  );
}

export { INTEGRATIONS };
