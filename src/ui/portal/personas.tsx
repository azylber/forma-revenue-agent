// The agents' faces and names, shared with agentsbyforma.com (same portraits and colors).
import type { ReactNode } from "react";
import type { CatalogAgent } from "../../portal/types";
import { cx } from "../ui";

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

type Copy = { a: [string, string]; b: [string, string]; does: [string, string][] };
const COPY: Record<string, Copy> = {
  revenue: { a: ["Traga de volta quem", "Win back who"], b: ["parou de comprar.", "stopped buying."], does: [["Encontra na sua base quem está sumindo", "Finds who is slipping away in your base"], ["Prepara campanhas pelo WhatsApp oficial", "Prepares campaigns over the official WhatsApp"], ["Só envia depois da sua aprovação", "Only sends after your approval"]] },
  sales: { a: ["Venda no seu site,", "Sell on your site,"], b: ["a qualquer hora.", "at any hour."], does: [["Responde dúvidas com base no seu site", "Answers questions from what your site says"], ["Monta o pedido com o cliente", "Builds the order with the customer"], ["Entrega o pedido pronto no seu WhatsApp", "Hands the finished order to your WhatsApp"]] },
  rights: { a: ["Proteja sua marca", "Protect your brand"], b: ["e suas fotos.", "and your photos."], does: [["Procura cópias das suas fotos na internet", "Looks for copies of your photos online"], ["Investiga e documenta cada caso", "Investigates and documents each case"], ["Prepara notificações; só envia com seu ok", "Prepares notices; only sends with your ok"]] },
  "contract-intelligence": { a: ["Revise contratos", "Review contracts"], b: ["com mais confiança.", "with more confidence."], does: [["Compara versões e mostra o que mudou", "Compares versions and shows what changed"], ["Aponta mudanças de preço, prazo e multa", "Flags price, deadline and penalty changes"], ["Lista obrigações e prazos importantes", "Lists key obligations and deadlines"]] },
};
const WORD: Record<string, string> = { revenue: "revenue", sales: "sales", rights: "rights", "contract-intelligence": "contracts", support: "support", knowledge: "knowledge", operations: "operations" };

/** Agent home header, same structure as the agent pages on agentsbyforma.com: portrait card + what it does + actions. */
export function AgentHero({ id, en, status, sub, dark, children }: { id: string; en: boolean; status?: ReactNode; sub?: ReactNode; dark?: boolean; children?: ReactNode }) {
  const p = PERSONAS[id]; const c = COPY[id];
  if (!p || !c) return null;
  const t = (x: [string, string]) => (en ? x[1] : x[0]);
  return (
    <section className="grid gap-4 md:grid-cols-[minmax(0,260px)_minmax(0,1fr)]" data-testid={`agent-hero-${id}`}>
      <div className="relative min-h-[240px] overflow-hidden rounded-[26px] md:min-h-[300px]" style={{ background: p.color }}>
        <img src={p.img} alt={en ? `Portrait of ${p.name}` : `Retrato de ${p.name}`} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: "50% 20%" }} />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0E1014]/85 to-transparent p-5 text-white">
          <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-white/80">{WORD[id]}.{status ? <> · {status}</> : null}</div>
          <div className="text-[40px] font-medium leading-none tracking-[-0.04em]">{p.name}</div>
        </div>
      </div>
      <div className={cx("flex flex-col rounded-[26px] p-6 sm:p-7", dark ? "border border-white/10 bg-white/[0.04] text-r-text" : "border border-line bg-card")}>
        <h1 className="text-[30px] font-medium leading-[1.05] tracking-[-0.035em] sm:text-[40px]">{t(c.a)} <span className="serif-i" style={{ color: p.color }}>{t(c.b)}</span></h1>
        {sub && <div className={cx("mt-3 text-[15px]", dark ? "text-r-muted" : "text-ink/60")}>{sub}</div>}
        <div className={cx("mt-5 font-mono text-[11px] uppercase tracking-[0.12em]", dark ? "text-r-muted" : "text-ink/55")}>{en ? "What it does" : "O que faz"}</div>
        <ul className="mt-2.5 flex flex-col gap-2">
          {c.does.map((d) => <li key={d[0]} className="flex items-start gap-2.5 text-[15px] leading-snug"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md text-white" style={{ background: p.color }}><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" aria-hidden="true"><path d="M5 12.5 10 17 19 7" /></svg></span>{t(d)}</li>)}
        </ul>
        {children && <div className="mt-6 flex flex-wrap items-center gap-2">{children}</div>}
      </div>
    </section>
  );
}
