// Deterministic answer engine for the site assistant (no AI call, no cost).
// It only answers from the knowledge base; otherwise it says so and offers the WhatsApp handoff.
// Health, diet and allergy questions get safe, non-medical answers.
import { CATEGORY_LABEL, FAQS, PRODUCTS, TAG_LABEL, type Category, type Product, type Tag } from "./kb-leveamesa";

export interface Answer {
  text: string;
  products?: Product[];
  link?: { label: string; url: string };
  handoff?: boolean;
  kind: "faq" | "products" | "product" | "health" | "allergy" | "greeting" | "thanks" | "unknown";
}

export const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w\s$,.-]/g, " ").replace(/(?<!\d)[,.]|[,.](?!\d)/g, " ").replace(/\s+/g, " ").trim();
const has = (q: string, words: string[]) => words.some((w) => new RegExp(`(^|\\s)${norm(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(q));
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const TAG_WORDS: [Tag, string[]][] = [
  ["vegano", ["vegano", "vegana", "veganos", "veganas", "vegan"]],
  ["vegetariano", ["vegetariano", "vegetariana", "vegetarianos", "vegetarianas", "sem carne"]],
  ["sem_gluten", ["sem gluten", "gluten free", "gluten", "celiaco", "celiaca"]],
  ["sem_lactose", ["sem lactose", "lac free", "lactose", "zero lactose"]],
  ["low_carb", ["low carb", "lowcarb", "pouco carboidrato", "baixo carboidrato"]],
];
const CAT_WORDS: [Category, string[]][] = [
  ["cremes_sopas", ["sopa", "sopas", "creme", "cremes", "caldo"]],
  ["frango", ["frango", "galinha"]],
  ["carnes", ["carne", "carnes", "boi", "bife"]],
  ["pacotes", ["pacote", "pacotes", "kit"]],
  ["vegetarianos", ["vegetarianos e veganos"]],
];
const HEALTH = ["emagrecer", "emagrecimento", "dieta", "perder peso", "diabetes", "diabetico", "diabetica", "pressao", "hipertensao", "colesterol", "gravida", "gestante", "remedio", "doenca", "saudavel para", "caloria", "calorias", "kcal", "macro", "macros", "proteina", "proteinas", "nutricional", "tabela nutricional"];
const ALLERGY = ["celiaco", "celiaca", "alergia", "alergico", "alergica", "alergenico", "alergenicos", "amendoim", "castanha", "castanhas", "nozes", "camarao", "frutos do mar", "soja", "ovo", "intolerancia", "intolerante", "contem", "ingredientes", "ingrediente"];

function detectTags(q: string): Tag[] { return TAG_WORDS.filter(([, w]) => has(q, w)).map(([t]) => t); }
function detectCategory(q: string): Category | undefined { return CAT_WORDS.find(([, w]) => has(q, w))?.[0]; }
function maxPrice(q: string): number | undefined {
  const m = q.match(/(?:ate|abaixo de|menos de|no maximo)\s*(?:r\$\s*)?(\d+(?:[.,]\d+)?)/);
  return m ? Number(m[1].replace(",", ".")) : undefined;
}

function matchProduct(q: string): Product | undefined {
  const words = q.split(" ").filter((w) => w.length > 3);
  let best: { p: Product; score: number } | undefined;
  for (const p of PRODUCTS) {
    const pn = norm(p.name);
    const score = words.filter((w) => pn.includes(w)).length;
    if (score >= 2 && (!best || score > best.score)) best = { p, score };
  }
  return best?.p;
}

const describe = (p: Product) =>
  `${p.name}${p.weight ? ` (${p.weight})` : ""}: ${brl(p.price)}${p.was ? ` (de ${brl(p.was)})` : ""}${p.tags.length ? ` · ${p.tags.filter((t) => !(t === "vegetariano" && p.tags.includes("vegano"))).map((t) => TAG_LABEL[t]).join(", ")}` : ""}`;

/** Packages are products like any other: list them with “+ Adicionar” so the customer can buy without leaving the chat. */
function packs(faq: { answer: string; link?: Answer["link"] }): Answer {
  const list = PRODUCTS.filter((p) => p.category === "pacotes");
  if (!list.length) return { kind: "faq", text: faq.answer, link: faq.link };
  return { kind: "products", products: list.slice(0, 6), text: `Os pacotes têm 10 pratos com desconto. Toque em “+ Adicionar” para colocar no pedido. Para trocar algum prato do pacote, fale com a equipe no WhatsApp.`, link: faq.link };
}

export function answer(input: string): Answer {
  const q = norm(input);
  if (!q) return { kind: "unknown", text: "Pode me perguntar sobre o cardápio, entrega, pagamento ou como guardar e esquentar as refeições." };

  if (/^(oi|ola|bom dia|boa tarde|boa noite|e ai|opa)\b/.test(q) && q.split(" ").length <= 3)
    return { kind: "greeting", text: "Olá! Sou o assistente da Leve à Mesa. Posso ajudar com cardápio, opções veganas ou sem glúten, entrega, pagamento e como guardar e esquentar as refeições. O que você quer saber?" };
  if (/^(obrigad[oa]|valeu|brigad[oa]|show|perfeito|otimo)\b/.test(q) && q.split(" ").length <= 4)
    return { kind: "thanks", text: "Por nada! Se precisar de mais alguma coisa, é só perguntar." };

  const tags = detectTags(q);

  // Allergies and ingredients: never guess. Point to the label and the team.
  if (has(q, ALLERGY)) {
    const filtered = tags.length ? PRODUCTS.filter((p) => tags.every((t) => p.tags.includes(t))) : [];
    return {
      kind: "allergy",
      handoff: true,
      products: filtered.slice(0, 6),
      text: `Para alergias e restrições, a informação segura é a lista completa de ingredientes na embalagem e a confirmação da equipe — eu não tenho a composição detalhada de cada prato.${filtered.length ? ` Pelo nome dos pratos, estes estão marcados como ${tags.map((t) => TAG_LABEL[t]).join(" e ")} — confirme com a equipe antes de pedir:` : " A equipe confirma pelo WhatsApp."}`,
    };
  }

  // Health / diet questions: no medical or nutritional advice.
  if (has(q, HEALTH)) {
    const lc = PRODUCTS.filter((p) => p.tags.includes("low_carb")).slice(0, 4);
    return {
      kind: "health",
      handoff: true,
      products: has(q, ["low carb", "carboidrato"]) ? lc : undefined,
      text: "Não consigo dar orientação de saúde, dieta ou informação nutricional detalhada — para isso, o ideal é um nutricionista. Posso te mostrar os pratos por categoria (low carb, sem glúten, sem lactose, veganos) pelo que está no cardápio, e a equipe responde dúvidas sobre os ingredientes pelo WhatsApp.",
    };
  }

  const product = matchProduct(q);
  if (product && !tags.length) {
    return { kind: "product", text: describe(product), products: [product], link: { label: "Ver no site", url: product.url } };
  }

  const cat = detectCategory(q);
  const limit = maxPrice(q);
  const cheap = has(q, ["barato", "barata", "mais barato", "mais em conta", "economico", "preco"]);
  const wantsMenu = tags.length > 0 || cat || limit !== undefined || has(q, ["cardapio", "opcoes", "opcao", "pratos", "prato", "refeicoes", "refeicao", "menu"]);
  const faqScores = FAQS.map((f) => ({ f, score: f.keywords.filter((k) => has(q, [k])).length })).sort((a, b) => b.score - a.score);
  const topFaq = faqScores[0]?.score ? faqScores[0].f : undefined;

  if (wantsMenu && !(topFaq && topFaq.id !== "pacotes" && !tags.length && !cat && limit === undefined)) {
    if (cat === "pacotes" && topFaq?.id === "pacotes") return packs(topFaq);
    let list = PRODUCTS.filter((p) => (cat ? p.category === cat : p.category !== "pacotes") && tags.every((t) => p.tags.includes(t)) && (limit === undefined || p.price <= limit));
    if (cheap || limit !== undefined) list = list.sort((a, b) => a.price - b.price);
    if (!list.length)
      return { kind: "products", handoff: true, text: `Não encontrei no cardápio do site pratos com ${[...tags.map((t) => TAG_LABEL[t]), cat ? CATEGORY_LABEL[cat].toLowerCase() : "", limit !== undefined ? `até ${brl(limit)}` : ""].filter(Boolean).join(", ")}. A equipe pode indicar alternativas pelo WhatsApp.` };
    const label = [cat ? CATEGORY_LABEL[cat] : "Pratos", ...tags.map((t) => TAG_LABEL[t])].join(" · ");
    return {
      kind: "products",
      products: list.slice(0, 6),
      text: `${label}: encontrei ${list.length} opç${list.length === 1 ? "ão" : "ões"} no cardápio${list.length > 6 ? " (mostrando 6)" : ""}.`,
      link: { label: "Ver cardápio completo", url: "https://www.leveamesa.com.br/produtos" },
    };
  }

  if (topFaq?.id === "pacotes") return packs(topFaq);
  if (topFaq) return { kind: "faq", text: topFaq.answer, link: topFaq.link, handoff: topFaq.id === "trocas" };

  return { kind: "unknown", handoff: true, text: "Não tenho essa informação aqui. A equipe da Leve à Mesa responde pelo WhatsApp, de segunda a sexta, das 9h às 22h." };
}
