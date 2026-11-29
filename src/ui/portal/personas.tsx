// The agents' faces and names, shared with agentsbyforma.com (same portraits and colors).
import type { ReactNode } from "react";
import type { CatalogAgent } from "../../portal/types";
import { cx } from "../ui";
import { Icon, type IconName } from "../icons";

export interface Persona { name: string; color: string; soft: string; img: string }
export const PERSONAS: Record<string, Persona> = {
  revenue: { name: "Vera", color: "#8E6BC4", soft: "#EEE7F7", img: "/agents/vera.webp" },
  sales: { name: "Leo", color: "#D9744F", soft: "#F7DDD2", img: "/agents/leo.webp" },
  rights: { name: "Ivo", color: "#5A86C8", soft: "#DFE8F5", img: "/agents/ivo.webp" },
  "contract-intelligence": { name: "Clara", color: "#6E9A5A", soft: "#E3EEDB", img: "/agents/clara.webp" },
  support: { name: "Nina", color: "#D8955A", soft: "#F7E6D6", img: "/agents/nina.webp" },
  knowledge: { name: "Ella", color: "#3E9C9A", soft: "#DDF0EF", img: "/agents/ella.webp" },
  operations: { name: "Adrian", color: "#B3803A", soft: "#F3E7D4", img: "/agents/adrian.webp" },
};
export const personaOf = (a: CatalogAgent | string) => PERSONAS[typeof a === "string" ? a : a.id];

/** Round portrait with the agent's color ring; falls back to nothing for agents without a persona. */
export function Face({ a, size = 44, className, dim }: { a: CatalogAgent | string; size?: number; className?: string; dim?: boolean }) {
  const p = personaOf(a);
  if (!p) return null;
  return (
    <img src={p.img} alt="" width={size} height={size} loading="lazy" decoding="async"
      className={cx("shrink-0 rounded-full object-cover", dim && "opacity-60 grayscale-[.4]", className)}
      style={{ width: size, height: size, objectPosition: "50% 18%", boxShadow: `0 0 0 2px #fff, 0 0 0 4px ${p.color}` }} />
  );
}

type Pair = [string, string];
type Copy = { label: Pair; a: Pair; b: Pair; desc: Pair; caps: [IconName, Pair, Pair][] };
const COPY: Record<string, Copy> = {
  revenue: { label: ["Recuperação de clientes", "Customer win-back"], a: ["Traga de volta quem", "Win back who"], b: ["parou de comprar.", "stopped buying."],
    desc: ["Encontra na sua base quem está sumindo e prepara campanhas no WhatsApp oficial, que só saem com a sua aprovação.", "Finds who is slipping away in your base and prepares official WhatsApp campaigns that only go out with your approval."],
    caps: [["users", ["Clientes", "Customers"], ["sumindo", "slipping away"]], ["send", ["Campanhas", "Campaigns"], ["no WhatsApp", "on WhatsApp"]], ["shield", ["Envio só", "Sent only"], ["com seu ok", "with your ok"]], ["chart", ["Pedidos", "Orders"], ["acompanhados", "tracked"]]] },
  sales: { label: ["Vendas no site", "Website sales"], a: ["Venda no seu site,", "Sell on your site,"], b: ["a qualquer hora.", "at any hour."],
    desc: ["Responde dúvidas com base no que está no seu site, monta o pedido com o cliente e entrega tudo pronto no seu WhatsApp.", "Answers questions from what your site says, builds the order with the customer and hands it over ready on your WhatsApp."],
    caps: [["chat", ["Responde", "Answers"], ["dúvidas", "questions"]], ["bag", ["Monta", "Builds"], ["o pedido", "the order"]], ["send", ["Pedido pronto", "Order ready"], ["no WhatsApp", "on WhatsApp"]], ["clock", ["Atende", "Works"], ["fora do horário", "after hours"]]] },
  rights: { label: ["Proteção de marca", "Brand protection"], a: ["Proteja sua marca", "Protect your brand"], b: ["na internet.", "online."],
    desc: ["Encontra usos não autorizados das suas imagens, acompanha vendedores e prepara notificações que só saem com a sua aprovação.", "Finds unauthorized uses of your images, tracks sellers and prepares notices that only go out with your approval."],
    caps: [["image", ["Busca visual", "Visual search"], ["por imagem", "by image"]], ["store", ["Vendedores", "Sellers"], ["e marketplaces", "and marketplaces"]], ["folder", ["Investigações", "Investigations"], ["documentadas", "documented"]], ["mail", ["Notificações", "Notices"], ["só com seu ok", "only with your ok"]]] },
  "contract-intelligence": { label: ["Revisão de contratos", "Contract review"], a: ["Revise contratos", "Review contracts"], b: ["com mais confiança.", "with more confidence."],
    desc: ["Compara versões, mostra o que mudou e aponta mudanças de preço, prazo e multa, do ponto de vista da sua empresa.", "Compares versions, shows what changed and flags price, deadline and penalty changes from your company's side."],
    caps: [["layers", ["Compara", "Compares"], ["versões", "versions"]], ["coins", ["Preço, prazo", "Price, terms"], ["e multa", "and penalties"]], ["obligation", ["Obrigações", "Obligations"], ["e prazos", "and deadlines"]], ["chat", ["Perguntas", "Questions"], ["sobre o contrato", "about the contract"]]] },
  support: { label: ["Atendimento", "Customer support"], a: ["Atenda seus clientes", "Answer your customers"], b: ["a qualquer hora.", "at any hour."],
    desc: ["As mesmas perguntas chegam todos os dias e ocupam a equipe. A Nina responde as frequentes e passa para uma pessoa quando precisa.", "The same questions arrive every day and take up your team. Nina answers the common ones and hands off to a person when needed."],
    caps: [["chat", ["Perguntas", "Common"], ["frequentes", "questions"]], ["clock", ["Fora do", "After"], ["horário", "hours"]], ["phone", ["Site e", "Website and"], ["WhatsApp", "WhatsApp"]], ["users", ["Passa para", "Hands off"], ["a equipe", "to the team"]]] },
  knowledge: { label: ["Conhecimento interno", "Internal knowledge"], a: ["O que sua empresa sabe,", "What your company knows,"], b: ["sempre à mão.", "always at hand."],
    desc: ["Informação importante fica espalhada em documentos que ninguém encontra. A Ella busca nos seus documentos e responde com a fonte.", "Important information is scattered in documents nobody finds. Ella searches your documents and answers with the source."],
    caps: [["search", ["Busca nos", "Searches your"], ["documentos", "documents"]], ["file", ["Resposta", "Answers"], ["com a fonte", "with sources"]], ["users", ["Para toda", "For the whole"], ["a equipe", "team"]], ["chat", ["Em linguagem", "In plain"], ["simples", "language"]]] },
  operations: { label: ["Rotinas", "Operations"], a: ["Menos trabalho manual,", "Less manual work,"], b: ["mais tempo pro negócio.", "more time for business."],
    desc: ["Documentos como notas fiscais viram digitação e retrabalho. O Adrian extrai os dados e organiza tudo para uma pessoa aprovar.", "Documents like invoices turn into typing and rework. Adrian extracts the data and organizes it for a person to approve."],
    caps: [["file", ["Lê notas", "Reads"], ["e documentos", "invoices & docs"]], ["list", ["Organiza", "Organizes"], ["os dados", "the data"]], ["checkCircle", ["Aprovação", "Human"], ["humana", "approval"]], ["repeat", ["Rotinas", "Recurring"], ["recorrentes", "routines"]]] },
};

/** Agent page header, same structure everywhere (modeled on the rights. home): portrait card + cream card with headline, what it does and actions. */
export function AgentHero({ id, en, status, statusTone = "ok", sub, children }: { id: string; en: boolean; status?: ReactNode; statusTone?: "ok" | "soon" | "muted"; sub?: ReactNode; dark?: boolean; children?: ReactNode }) {
  const p = PERSONAS[id]; const c = COPY[id];
  if (!p || !c) return null;
  const t = (x: Pair) => (en ? x[1] : x[0]);
  const dot = statusTone === "ok" ? "#3BB273" : statusTone === "soon" ? "#F4B860" : "#B9B9B3";
  return (
    <section className="grid gap-4 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]" data-testid={`agent-hero-${id}`}>
      <div className="relative min-h-[300px] overflow-hidden rounded-[26px]" style={{ background: p.color }}>
        <img src={p.img} alt={en ? `Portrait of ${p.name}` : `Retrato de ${p.name}`} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: "50% 22%" }} />
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-[#0B0C10]/90 to-transparent p-5 text-white">
          <div className="min-w-0"><div className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/80">{t(c.label)}</div><div className="text-[46px] font-medium leading-none tracking-[-0.04em]">{p.name}</div></div>
          {status && <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[12.5px] backdrop-blur"><span className="h-2 w-2 rounded-full" style={{ background: dot }} />{status}</span>}
        </div>
      </div>
      <div className="flex flex-col rounded-[26px] border border-[#0E1014]/[0.06] bg-[#F1EEE7] p-6 text-[#0E1014] sm:p-8">
        <h1 className="text-[34px] font-medium leading-[1.02] tracking-[-0.035em] sm:text-[44px]">{t(c.a)}<br /><span className="serif-i" style={{ color: p.color }}>{t(c.b)}</span></h1>
        <p className="mt-3 max-w-xl text-[15.5px] text-[#3b3b38]">{t(c.desc)}</p>
        {sub && <div className="mt-2 text-[14.5px] text-[#3b3b38]">{sub}</div>}
        <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {c.caps.map(([ic, a, b]) => <li key={a[0]} className="flex flex-col gap-2 border-[#0E1014]/10 text-[14px] leading-snug sm:border-l sm:pl-4 sm:first:border-0 sm:first:pl-0"><span className="grid h-10 w-10 place-items-center rounded-full bg-[#0E1014]/[0.06]"><Icon name={ic} size={18} /></span><span>{t(a)}<br />{t(b)}</span></li>)}
        </ul>
        {children && <div className="mt-7 flex flex-wrap items-center gap-2">{children}</div>}
      </div>
    </section>
  );
}
