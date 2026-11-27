// "Monte meu cardápio": a weekly selection built from the store's REAL menu.
// Rule-based and transparent: it only uses what the site publishes (category, dish name, the site's own
// tags such as "low carb" or "vegano"). It never estimates calories or macros and gives no diet advice.
// Answers live only in memory while the chat is open; nothing is stored or used for marketing.
import { PRODUCTS, type Product, type Tag } from "./kb-leveamesa";
import type { Cart } from "./cart";

export type Goal = "leve" | "proteina" | "variedade";
export type Restriction = Extract<Tag, "vegano" | "vegetariano" | "sem_gluten" | "sem_lactose">;

export const GOALS: { id: Goal; label: string }[] = [
  { id: "leve", label: "Refeições mais leves" },
  { id: "proteina", label: "Mais proteína (treino)" },
  { id: "variedade", label: "Praticidade e variedade" },
];
export const SIZES: { n: number; label: string }[] = [
  { n: 5, label: "5 · almoço nos dias úteis" },
  { n: 10, label: "10 · almoço e jantar nos dias úteis" },
  { n: 14, label: "14 · almoço e jantar a semana toda" },
];
export const RESTRICTIONS: { id: Restriction; label: string }[] = [
  { id: "vegano", label: "Vegano" },
  { id: "vegetariano", label: "Vegetariano" },
  { id: "sem_gluten", label: "Sem glúten" },
  { id: "sem_lactose", label: "Sem lactose" },
];

// What each dish is "based on", read from its published name. Descriptive, not nutritional.
const PROTEIN_BASE: [RegExp, string][] = [
  [/\bcarne\b|quibe/, "carne"],
  [/frango/, "frango"],
  [/azuki|grao de bico/, "leguminosas"],
  [/quinoa/, "quinoa"],
  [/ricota/, "ricota"],
];
const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const proteinBase = (p: Product) => PROTEIN_BASE.find(([re]) => re.test(plain(p.name)))?.[1];

export interface PlanLine { product: Product; qty: number; why: string }

function why(p: Product, goal: Goal): string {
  const base = proteinBase(p);
  if (goal === "leve") {
    if (p.category === "cremes_sopas") return p.tags.includes("low_carb") ? "creme/sopa · low carb no site" : "creme/sopa";
    if (p.tags.includes("low_carb")) return "marcado low carb no site";
  }
  if (goal === "proteina" && base) return `base de ${base}`;
  if (p.category === "cremes_sopas") return "creme/sopa";
  return base ? `prato com ${base}` : "prato principal";
}

function score(p: Product, goal: Goal): number {
  const base = proteinBase(p);
  switch (goal) {
    case "leve": return (p.category === "cremes_sopas" ? 3 : 0) + (p.tags.includes("low_carb") ? 2 : 0) + (p.weight === "250g" ? 1 : 0);
    case "proteina": return (base === "carne" || base === "frango" ? 3 : base ? 2 : 0) - (p.category === "cremes_sopas" ? 0.5 : 0);
    case "variedade": return 0;
  }
}

export function eligible(restrictions: Restriction[]): Product[] {
  return PRODUCTS.filter((p) => p.category !== "pacotes" && restrictions.every((r) => p.tags.includes(r)));
}

/** Builds the selection. Deterministic: same answers, same plan. Never exceeds 3 of the same dish. */
export function buildPlan(goal: Goal, meals: number, restrictions: Restriction[]): PlanLine[] {
  const pool = eligible(restrictions);
  if (!pool.length) return [];
  const ranked = pool
    .map((p, i) => ({ p, s: score(p, goal), i }))
    .sort((a, b) => b.s - a.s || a.i - b.i);
  // Variety goal interleaves categories so the week isn't five soups in a row.
  let order = ranked.map((r) => r.p);
  if (goal === "variedade") {
    const byCat = new Map<string, Product[]>();
    for (const p of order) byCat.set(p.category, [...(byCat.get(p.category) ?? []), p]);
    order = [];
    for (let k = 0; order.length < pool.length; k++) for (const list of byCat.values()) if (list[k]) order.push(list[k]);
  }
  const distinct = Math.min(order.length, meals <= 5 ? meals : Math.ceil(meals * 0.6));
  const picks = order.slice(0, distinct);
  // Keep at least one different kind of dish, so a "leve" week still has a main course and vice versa.
  if (picks.length >= 3 && picks.every((p) => p.category === picks[0].category)) {
    const other = order.find((p) => p.category !== picks[0].category);
    if (other) picks[picks.length - 1] = other;
  }
  const qty = picks.map(() => 1);
  const cap = 3;
  for (let left = meals - distinct, i = 0; left > 0 && picks.length; i = (i + 1) % picks.length) {
    if (qty.every((q) => q >= cap)) break;
    if (qty[i] < cap) { qty[i]++; left--; }
  }
  return picks.map((product, i) => ({ product, qty: qty[i], why: why(product, goal) }));
}

export const planToCart = (plan: PlanLine[]): Cart => plan.map(({ product, qty }) => ({ product, qty }));
export const planCount = (plan: PlanLine[]) => plan.reduce((n, l) => n + l.qty, 0);

export const PLAN_DISCLAIMER =
  "Sugestão montada pelo tipo de prato e pelas marcações do site (low carb, vegano, sem glúten…). Não é orientação nutricional: para uma dieta específica, vale falar com seu nutricionista. Em caso de alergia, confira sempre a embalagem.";
