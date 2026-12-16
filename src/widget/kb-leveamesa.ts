// Knowledge base for the Leve à Mesa site assistant (demo).
// Source: public pages of leveamesa.com.br (home, "Como comprar", category pages). The menu below is the copy read
// on 2026-11-29 and is only a fallback: the widget loads the menu refreshed daily by /api/widget/refresh.
// Only facts published by the business. Anything not here gets "não tenho essa informação" + WhatsApp handoff.

export type Tag = "vegano" | "vegetariano" | "sem_gluten" | "sem_lactose" | "low_carb";
export type Category = "carnes" | "frango" | "cremes_sopas" | "vegetarianos" | "pacotes";

export interface Product { name: string; price: number; was?: number; weight?: string; category: Category; tags: Tag[]; url: string }
export interface Faq { id: string; keywords: string[]; answer: string; link?: { label: string; url: string } }

const SITE = "https://www.leveamesa.com.br";
export const BUSINESS = {
  name: "Leve à Mesa",
  site: SITE,
  whatsapp: "5521968757990",
  whatsappLabel: "(21) 96875-7990",
  email: "contato@leveamesa.com.br",
  sourceDate: "29/11/2026",
  /** Chave Pix da loja (CNPJ, informada pelo dono em 16/12/2026) para o atendente do WhatsApp. */
  pix: { key: "23828632000143", keyLabel: "CNPJ 23.828.632/0001-43", bank: "Banco Inter", name: "Leve a Mesa", city: "Rio de Janeiro" },
};

const p = (name: string, price: number, category: Category, tags: Tag[], url: string, extra: Partial<Product> = {}): Product => ({ name, price, category, tags, url: SITE + url, weight: "400g", ...extra });

export const PRODUCTS: Product[] = [
  p("Quibe de forno com cream cheese, quinoa e mix de legumes", 34, "carnes", ["low_carb"], "/quibe-de-forno-com-cream-cheese-quinoa-e-mix-de-legumes-low-carb"),
  p("Hambúrguer com creme de espinafre e arroz integral com chia", 32, "carnes", ["sem_gluten"], "/hamburguer-caseiro-de-carne-magra-com-creme-de-espinafre-com-arroz-integral-e-chia"),
  p("Isca de tilápia com hortelã, arroz negro e purê de banana-da-terra", 48, "carnes", ["sem_gluten"], "/isca-de-tilapia-na-farinha-de-coco-com-molho-de-hortela-arroz-negro-e-pure-de-banana-da-terra-low-carbgluten-free"),
  p("Penne sem glúten à bolonhesa com lascas de parmesão ralado", 32, "carnes", ["sem_gluten"], "/penne-sem-gluten-a-bolonhesa-gluten-free"),
  p("Rostie de batata-doce com cream cheese e strogonoff de camarão", 42, "carnes", ["sem_gluten"], "/rostie-de-batata-doce-recheada-com-cream-cheese-e-strogonoff-de-camarao-low-carbgluten-free"),
  p("Carne com abobrinha, purê de inhame e brócolis", 32, "carnes", ["low_carb","sem_gluten","sem_lactose"], "/patinho-com-pure-de-inhame-temperado-gluten-freelac-free"),
  p("Filé mignon suíno ao molho oriental com legumes e arroz integral com gergelim", 36, "carnes", [], "/lombo-suino-ao-molho-thai"),
  p("Salmão com molho de ervas, salada de grão de bico e repolho refogado", 70, "carnes", [], "/salmao-com-molho-de-ervas-salada-de-grao-de-bico-e-repolho-refogado", { weight: "380g" }),
  p("Tilápia com molho de páprica, legumes e arroz integral com chia", 42, "carnes", ["sem_gluten","sem_lactose"], "/tilapia-assada-ao-molho-de-paprica-lac-free-gluten-free"),
  p("Picadinho com cenoura, purê de abóbora e couve", 39, "carnes", ["low_carb","sem_gluten","sem_lactose"], "/picadinho-de-carne-magra-acompanhado-de-pure-de-abobora-e-couve-refogada-gluten-free-lac-free-low-carb"),
  p("Bobó de camarão com batata-baroa, brócolis e couve", 42, "carnes", ["sem_gluten","sem_lactose"], "/bobo-de-camarao-com-batata-baroa-gluten-free-lac-free"),
  p("Almôndegas de carne com espaguete de legumes", 32, "carnes", ["low_carb","sem_gluten"], "/almondegas-de-carne-com-espaguete-de-legumes-low-carb-gluten-free"),
  p("Carne cremosa com purê de batata-doce", 36, "carnes", ["sem_gluten"], "/carne-cremosa-com-pure-de-batata-doce-sem-gluten-400g"),
  p("Lasanha de berinjela com carne magra à bolonhesa", 32, "carnes", ["low_carb","sem_gluten"], "/lasanha-de-berinjela-com-carne-magra-a-bolonhesa-gluten-free-low-carb"),
  p("Escondidinho de batata-baroa com carne magra desfiada", 42, "carnes", ["sem_gluten","sem_lactose"], "/escondidinho-de-batata-baroa-com-carne-magra-desfiada-gluten-free-lac-free"),
  p("Strogonoff de carne magra com baroa e arroz integral", 39, "carnes", [], "/strogonoff-de-carne-com-batata-baroa-assada"),
  p("Filé de peixe com purê de baroa e legumes", 42, "carnes", ["low_carb","sem_gluten","sem_lactose"], "/file-de-peixe-com-pure-de-baroa-e-legumes"),
  p("Filé mingon suíno com arroz integral, lentilhas e hortelã com purê de couve-flor", 36, "carnes", [], "/lombo-suino-com-arroz-integral-lentilhas-e-hortela-com-pure-de-couve-flor"),
  p("Nugget caseiro de frango com baroa, arroz integral e feijão", 32, "frango", ["sem_lactose"], "/nugget-artesanal-de-frango-com-baroa-arroz-integral-e-feijao-lac-free"),
  p("PF Natureba (frango em cubos com arroz integral, feijão azuki, cenoura e couve)", 32, "frango", [], "/pf-natureba"),
  p("Panqueca integral de frango com molho de tomate caseiro com parmesão ralado", 32, "frango", [], "/panqueca-de-frango-ao-sugo"),
  p("Frango ao mel e mostarda, arroz 7 grãos e purê de beterraba", 32, "frango", ["sem_gluten","sem_lactose"], "/frango-com-mostarda-e-mel-arroz-7-graos-e-pure-de-beterraba-gluten-freelac-free"),
  p("Frango acebolado, arroz de brócolis e purê de abóbora", 32, "frango", ["low_carb","sem_gluten","sem_lactose"], "/frango-acebolado-com-arroz-de-brocolis-lac-free-gluten-free-low-carb"),
  p("Frango cremoso com cenoura e purê de abóbora", 34, "frango", ["low_carb","sem_gluten"], "/frango-cremoso-com-abobora-gluten-free-low-carb"),
  p("Strogonoff de frango com purê de batata-doce e arroz integral com chia", 32, "frango", ["sem_gluten"], "/strogonoff-light-de-frango-gluten-free"),
  p("Sobrecoxa ao molho de laranja, purê de baroa com arroz integral", 32, "frango", ["sem_gluten","sem_lactose"], "/sobrecoxa-ao-molho-de-laranja-gluten-free-lac-free"),
  p("Filé de frango com mostarda e legumes no vapor", 32, "frango", ["low_carb","sem_gluten","sem_lactose"], "/file-de-frango-grelhado-com-molho-de-mostarda-gluten-free-lac-free-low-carb"),
  p("Penne sem glúten com molho branco e almôndegas caseiras de frango", 32, "frango", ["sem_gluten"], "/penne-sem-gluten-com-almondegas-de-frango"),
  p("Lasanha de shitake e alho-poró com molho de tomate artesanal", 38, "vegetarianos", ["vegetariano"], "/lasanha-de-shitake-e-alho-poro-ao-sugo-veg"),
  p("Strogonoff de cogumelos Paris com quinoa e cenoura", 36, "vegetarianos", ["sem_gluten","sem_lactose","vegano","vegetariano"], "/strogonoff-de-cogumelos-com-arroz-de-quinoa-gluten-free-lac-freevegano"),
  p("Nhoque artesanal de espinafre ao sugo e parmesão", 32, "vegetarianos", ["vegetariano"], "/nhoque-artesanal-de-espinafre-ao-sugo-veg"),
  p("Torta fit de farinha de amêndoa com alho-poró, cenoura e ricota", 26, "vegetarianos", ["low_carb","vegetariano"], "/torta-low-carb-de-farinha-de-amendoa-com-alho-poro-cenoura-e-ricota", { weight: "250g" }),
  p("Feijão azuki com legumes e pupunha ao pesto", 36, "vegetarianos", ["sem_gluten","sem_lactose","vegano","vegetariano"], "/salada-de-feijao-azuki-com-pupunha-grelhado-ao-pesto-low-carb-gluten-free-lac-free-vegano-400g"),
  p("Moqueca de banana-da-terra com cuscuz marroquino", 36, "vegetarianos", ["sem_lactose","vegano","vegetariano"], "/moqueca-de-banana-da-terra-com-cuscuz-marroquino-lac-free-vegano"),
  p("Panqueca integral de ricota com espinafre ao molho sugo e parmesão", 32, "vegetarianos", ["vegetariano"], "/panqueca-integral-de-ricota-com-espinafre-low-carb-veg"),
  p("Creme de abóbora com frango desfiado e gengibre", 20, "cremes_sopas", ["low_carb","sem_gluten","sem_lactose"], "/creme-de-abobora-com-frango-desfiado-e-aromatizado-com-gengibre-gluten-free-lac-free-low-carb"),
  p("Sopa de grão de bico com legumes", 20, "cremes_sopas", ["low_carb","sem_gluten","sem_lactose","vegano","vegetariano"], "/sopa-de-grao-de-bico-com-legumes-low-carbgluten-freelac-free"),
  p("Creme de batata-baroa com alho-poró", 20, "cremes_sopas", ["sem_gluten","sem_lactose","vegano","vegetariano"], "/creme-de-batata-baroa-com-alho-poro-lac-freegluten-free-vegano"),
  p("Sopa Detox de legumes", 20, "cremes_sopas", ["low_carb","sem_gluten","sem_lactose","vegano","vegetariano"], "/sopa-detox-de-cenoura-repolho-aipo-couve-flor-e-abobrinha-gluten-free-lac-free-low-carb-vegano"),
  p("Creme de aipim com carne magra desfiada", 20, "cremes_sopas", ["low_carb","sem_gluten","sem_lactose"], "/creme-de-aipim-com-carne-gluten-free-lac-free"),
  p("Caldo verde: batata inglesa e couve", 20, "cremes_sopas", ["low_carb","sem_gluten","sem_lactose","vegano","vegetariano"], "/caldo-verde-gluten-free-lac-free-vegano"),
  p("Pacote Leve Clássicos (10 pratos)", 291.6, "pacotes", [], "/pacote-classicos", { was: 324, weight: undefined }),
  p("Pacote Leve Vegetariano (10 pratos)", 302.4, "pacotes", ["vegetariano"], "/pacote-vegetariano", { was: 336, weight: undefined }),
  p("Pacote Leve Emagrecimento | Low Carb (10 pratos)", 309.6, "pacotes", [], "/pacote-low-carb", { was: 344, weight: undefined }),
  p("Pacote Leve Cremes e Sopas (10 pratos)", 180, "pacotes", [], "/cremes-e-sopas-", { was: 200, weight: undefined }),
  p("Pacote Leve Fit (10 pratos)", 307.8, "pacotes", [], "/pacote-fit", { was: 342, weight: undefined }),
  p("Pacote Leve Mais Vendidos (10 pratos)", 291.6, "pacotes", [], "/pacote-mais-vendidos", { was: 324, weight: undefined }),
];

const COMO = { label: "Como comprar", url: `${SITE}/pagina/como-comprar.html` };

export const FAQS: Faq[] = [
  { id: "entrega_area", keywords: ["entrega", "entregam", "regiao", "bairro", "niteroi", "baixada", "rio", "onde", "cidade", "cep", "zona"],
    answer: "Entregamos em toda a cidade do Rio de Janeiro, em Niterói e na Baixada Fluminense. Para Niterói há pedido mínimo e um prazo diferente — vale confirmar com a equipe antes de fechar o pedido.", link: COMO },
  { id: "frete", keywords: ["frete", "taxa", "gratis", "gratuito", "valor da entrega", "custo da entrega"],
    answer: "Pedidos a partir de R$ 200 não pagam taxa de entrega. Abaixo disso, a taxa varia conforme o CEP e aparece no carrinho.", link: COMO },
  { id: "prazo", keywords: ["prazo", "quando chega", "demora", "dias", "chega quando", "horario de entrega", "agendar"],
    answer: "A entrega acontece em até 2 dias úteis depois do pedido, no horário que você escolher. A equipe entra em contato 1 dia antes para confirmar os detalhes.", link: COMO },
  { id: "pagamento", keywords: ["pagamento", "pagar", "cartao", "pix", "boleto", "dinheiro", "vale", "alelo", "sodexo", "vr", "ticket", "debito", "credito"],
    answer: "Pelo site: cartões de crédito (Master, Visa, Elo, American Express), débito e boleto. Na entrega: dinheiro, cartões de crédito e débito e vales-refeição/alimentação (Alelo, Sodexo, TR, VR, Green Card, ValeCard, Ben Visa Vale). O Pix aparece no rodapé do site; se preferir Pix, confirme com a equipe.", link: COMO },
  { id: "armazenar", keywords: ["armazenar", "guardar", "congelador", "freezer", "geladeira", "validade", "dura", "duracao", "conservar", "conservante"],
    answer: "Coloque as refeições no freezer assim que chegarem: lá elas mantêm a qualidade por 60 dias. Na geladeira, consuma em até 2 dias. As refeições não levam conservantes.", link: COMO },
  { id: "esquentar", keywords: ["esquentar", "aquecer", "microondas", "micro-ondas", "forno", "banho maria", "descongelar", "tempo"],
    answer: "Pode ir direto ao micro-ondas — a embalagem é livre de Bisfenol A. São cerca de 6 minutos, variando com a potência do aparelho e com o quanto a comida já descongelou. Para forno ou banho-maria, passe para outro recipiente. Descongelar antes na geladeira reduz o tempo.", link: COMO },
  { id: "horario", keywords: ["horario", "atendimento", "funciona", "aberto", "abre", "fecha", "sabado", "domingo"],
    answer: "O atendimento é de segunda a quinta, das 9h às 22h; sexta, das 9h às 17h; sábado e domingo, das 11h às 17h." },
  { id: "personalizados", keywords: ["personalizado", "personalizada", "plano alimentar", "nutricionista", "dieta", "sob medida", "trocar ingrediente", "tirar ingrediente", "sem cebola", "alterar prato"],
    answer: "Fazemos pratos personalizados, sim: envie seu plano alimentar e a equipe retorna em até 24h. Já nos pratos do cardápio não fazemos troca de ingredientes." },
  { id: "pacotes", keywords: ["pacote", "pacotes", "kit", "combo", "desconto", "10 pratos", "semana"],
    answer: "Os pacotes têm 10 pratos com 10% de desconto: Leve Clássicos (R$ 291,60), Leve Vegetariano (R$ 302,40), Leve Emagrecimento | Low Carb (R$ 309,60), Leve Cremes e Sopas (R$ 180,00), Leve Fit (R$ 307,80) e Leve Mais Vendidos (R$ 291,60). Para trocar algum prato do pacote, fale com a equipe no WhatsApp.", link: { label: "Ver pacotes", url: `${SITE}/pacotes` } },
  { id: "como_pedir", keywords: ["como comprar", "como pedir", "fazer pedido", "fazer um pedido", "encomendar", "comprar", "pedido", "pedir"],
    answer: "Dá para montar o pedido aqui mesmo: toque em “+ Adicionar” nos pratos ou escreva, por exemplo, “quero 2 sopas detox”. No fim, eu preparo a mensagem do pedido e você envia pelo WhatsApp da equipe, que confirma o horário de entrega e o pagamento. Se preferir, também dá para comprar direto no site.", link: COMO },
  { id: "trocas", keywords: ["cancelar", "cancelamento", "troca", "trocar", "devolucao", "devolver", "reembolso", "problema", "veio errado", "estragado"],
    answer: "Para cancelamentos, trocas ou qualquer problema com o pedido, a equipe resolve direto com você pelo WhatsApp ou pelo e-mail contato@leveamesa.com.br." },
];

export const TAG_LABEL: Record<Tag, string> = { vegano: "vegano", vegetariano: "vegetariano", sem_gluten: "sem glúten", sem_lactose: "sem lactose", low_carb: "low carb" };
export const CATEGORY_LABEL: Record<Category, string> = { carnes: "Carnes", frango: "Frango", cremes_sopas: "Cremes e sopas", vegetarianos: "Vegetarianos e veganos", pacotes: "Pacotes" };

// ───────────── live menu (refreshed daily on the server from the site) ─────────────
const TAGS = new Set<Tag>(["vegano", "vegetariano", "sem_gluten", "sem_lactose", "low_carb"]);
const CATS = new Set<Category>(["carnes", "frango", "cremes_sopas", "vegetarianos", "pacotes"]);
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** Replaces the bundled menu with the server's latest checked copy. Anything malformed is ignored, so a bad
 *  response can never put a wrong link or a missing price in front of a customer. */
export function applyCatalog(data: unknown): boolean {
  const d = data as { products?: unknown[]; fetchedAt?: string };
  if (!Array.isArray(d?.products) || !d.fetchedAt) return false;
  const next: Product[] = [];
  for (const x of d.products as Record<string, unknown>[]) {
    const price = Number(x.price), was = x.was == null ? undefined : Number(x.was);
    const url = String(x.url ?? "");
    if (typeof x.name !== "string" || !x.name.trim() || !(price > 0 && price < 5000) || !CATS.has(x.category as Category) || !url.startsWith(SITE + "/")) continue;
    next.push({ name: x.name.slice(0, 160), price, ...(was && was > price ? { was } : {}), ...(typeof x.weight === "string" ? { weight: x.weight.slice(0, 12) } : {}),
      category: x.category as Category, tags: Array.isArray(x.tags) ? (x.tags as Tag[]).filter((t) => TAGS.has(t)) : [], url });
  }
  if (next.length < 10) return false;
  PRODUCTS.splice(0, PRODUCTS.length, ...next);
  const when = new Date(d.fetchedAt);
  if (!Number.isNaN(when.getTime())) BUSINESS.sourceDate = when.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const packs = next.filter((p) => p.category === "pacotes");
  const pf = FAQS.find((f) => f.id === "pacotes");
  if (pf && packs.length) pf.answer = `Os pacotes têm 10 pratos com desconto: ${packs.map((p) => `${p.name.replace(/^Pacote\s+/i, "").replace(/\s*\(10 pratos\)/i, "")} (${brl(p.price)})`).join(", ")}. Para trocar algum prato do pacote, fale com a equipe no WhatsApp.`;
  return true;
}
