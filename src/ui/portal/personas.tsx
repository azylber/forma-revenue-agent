// The agents' faces and names, shared with agentsbyforma.com (same portraits and colors).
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
