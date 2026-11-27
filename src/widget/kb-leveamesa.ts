// Knowledge base for the Leve à Mesa site assistant (demo).
// Source: public pages of leveamesa.com.br read on 2026-11-27 (home, "Como comprar", category pages).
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
  sourceDate: "27/11/2026",
};

const p = (name: string, price: number, category: Category, tags: Tag[], url: string, extra: Partial<Product> = {}): Product => ({ name, price, category, tags, url: SITE + url, weight: "400g", ...extra });

export const PRODUCTS: Product[] = [
  p("Carne cremosa com purê de batata-doce", 36, "carnes", ["sem_gluten"], "/carnes-e-frutos-do-mar"),
  p("Strogonoff de carne magra com baroa e arroz integral", 39, "carnes", [], "/carnes-e-frutos-do-mar"),
  p("Quibe de forno com cream cheese, quinoa e mix de legumes", 34, "carnes", ["low_carb"], "/carnes-e-frutos-do-mar"),
  p("Nugget caseiro de frango com baroa, arroz integral e feijão", 32, "frango", ["sem_lactose"], "/frango"),
  p("PF Natureba (frango em cubos com arroz integral, feijão azuki, cenoura e couve)", 32, "frango", [], "/frango"),
  p("Panqueca integral de frango com molho de tomate caseiro e parmesão ralado", 32, "frango", [], "/frango"),
  p("Lasanha de shitake e alho-poró com molho de tomate artesanal", 38, "vegetarianos", ["vegetariano"], "/vegetarianos-e-veganos"),
  p("Feijão azuki com legumes e pupunha ao pesto", 36, "vegetarianos", ["vegano", "vegetariano", "sem_gluten", "sem_lactose"], "/vegetarianos-e-veganos"),
  p("Strogonoff de cogumelos Paris com quinoa e cenoura", 36, "vegetarianos", ["vegano", "vegetariano", "sem_gluten", "sem_lactose"], "/vegetarianos-e-veganos"),
  p("Moqueca de banana-da-terra com cuscuz marroquino", 36, "vegetarianos", ["vegano", "vegetariano", "sem_lactose"], "/vegetarianos-e-veganos"),
  p("Panqueca integral de ricota com espinafre ao molho sugo e parmesão", 32, "vegetarianos", ["vegetariano"], "/vegetarianos-e-veganos"),
  p("Nhoque artesanal de espinafre ao sugo e parmesão", 32, "vegetarianos", ["vegetariano"], "/vegetarianos-e-veganos"),
  p("Torta fit de farinha de amêndoa com alho-poró, cenoura e ricota", 26, "vegetarianos", ["vegetariano", "low_carb"], "/vegetarianos-e-veganos", { weight: "250g" }),
  p("Creme de abóbora com frango desfiado e gengibre", 20, "cremes_sopas", ["low_carb", "sem_gluten", "sem_lactose"], "/cremes-e-sopas"),
  p("Sopa de grão de bico com legumes", 20, "cremes_sopas", ["low_carb", "sem_gluten", "sem_lactose", "vegano", "vegetariano"], "/cremes-e-sopas"),
  p("Creme de batata-baroa com alho-poró", 20, "cremes_sopas", ["sem_gluten", "sem_lactose", "vegano", "vegetariano"], "/cremes-e-sopas"),
  p("Sopa Detox de legumes", 20, "cremes_sopas", ["low_carb", "sem_gluten", "sem_lactose", "vegano", "vegetariano"], "/cremes-e-sopas"),
  p("Creme de aipim com carne magra desfiada", 20, "cremes_sopas", ["low_carb", "sem_gluten", "sem_lactose"], "/cremes-e-sopas"),
  p("Caldo verde (batata inglesa e couve)", 20, "cremes_sopas", ["low_carb", "sem_gluten", "sem_lactose", "vegano", "vegetariano"], "/cremes-e-sopas"),
  p("Pacote Leve Fit (10 pratos)", 307.8, "pacotes", [], "/pacotes", { was: 342, weight: undefined }),
  p("Pacote Leve Mais Vendidos (10 pratos)", 291.6, "pacotes", [], "/pacotes", { was: 324, weight: undefined }),
  p("Pacote Leve Vegetariano (10 pratos)", 302.4, "pacotes", ["vegetariano"], "/pacotes", { was: 336, weight: undefined }),
  p("Pacote Leve Clássicos (10 pratos)", 291.6, "pacotes", [], "/pacotes", { was: 324, weight: undefined }),
];

const COMO = { label: "Como comprar", url: `${SITE}/pagina/como-comprar.html` };

export const FAQS: Faq[] = [
  { id: "entrega_area", keywords: ["entrega", "entregam", "regiao", "bairro", "niteroi", "baixada", "rio", "onde", "cidade", "cep", "zona"],
    answer: "Entregamos em toda a cidade do Rio de Janeiro, em Niterói e na Baixada Fluminense. Para Niterói há pedido mínimo e um prazo diferente — vale confirmar com a equipe antes de fechar o pedido.", link: COMO },
  { id: "frete", keywords: ["frete", "taxa", "gratis", "gratuito", "valor da entrega", "custo da entrega"],
    answer: "Pedidos acima de R$ 150 não pagam taxa de entrega. Abaixo disso, a taxa varia conforme o CEP e aparece no carrinho.", link: COMO },
  { id: "prazo", keywords: ["prazo", "quando chega", "demora", "dias", "chega quando", "horario de entrega", "agendar"],
    answer: "A entrega acontece em até 2 dias úteis depois do pedido, no horário que você escolher. A equipe entra em contato 1 dia antes para confirmar os detalhes.", link: COMO },
  { id: "pagamento", keywords: ["pagamento", "pagar", "cartao", "pix", "boleto", "dinheiro", "vale", "alelo", "sodexo", "vr", "ticket", "debito", "credito"],
    answer: "Pelo site: cartões de crédito (Master, Visa, Elo, American Express), débito e boleto. Na entrega: dinheiro, cartões de crédito e débito e vales-refeição/alimentação (Alelo, Sodexo, TR, VR, Green Card, ValeCard, Ben Visa Vale). O Pix aparece no rodapé do site; se preferir Pix, confirme com a equipe.", link: COMO },
  { id: "armazenar", keywords: ["armazenar", "guardar", "congelador", "freezer", "geladeira", "validade", "dura", "duracao", "conservar", "conservante"],
    answer: "Coloque as refeições no freezer assim que chegarem: lá elas mantêm a qualidade por 60 dias. Na geladeira, consuma em até 2 dias. As refeições não levam conservantes.", link: COMO },
  { id: "esquentar", keywords: ["esquentar", "aquecer", "microondas", "micro-ondas", "forno", "banho maria", "descongelar", "tempo"],
    answer: "Pode ir direto ao micro-ondas — a embalagem é livre de Bisfenol A. São cerca de 6 minutos, variando com a potência do aparelho e com o quanto a comida já descongelou. Para forno ou banho-maria, passe para outro recipiente. Descongelar antes na geladeira reduz o tempo.", link: COMO },
  { id: "horario", keywords: ["horario", "atendimento", "funciona", "aberto", "abre", "fecha", "sabado", "domingo"],
    answer: "O atendimento é de segunda a sexta, das 9h às 22h." },
  { id: "pacotes", keywords: ["pacote", "pacotes", "kit", "combo", "desconto", "10 pratos", "semana"],
    answer: "Os pacotes têm 10 pratos com 10% de desconto: Leve Fit (R$ 307,80), Leve Mais Vendidos (R$ 291,60), Leve Vegetariano (R$ 302,40) e Leve Clássicos (R$ 291,60). Para trocar algum prato do pacote, fale com a equipe no WhatsApp.", link: { label: "Ver pacotes", url: `${SITE}/pacotes` } },
  { id: "como_pedir", keywords: ["como comprar", "como pedir", "fazer pedido", "fazer um pedido", "encomendar", "comprar", "pedido", "pedir"],
    answer: "Dá para montar o pedido aqui mesmo: toque em “+ Adicionar” nos pratos ou escreva, por exemplo, “quero 2 sopas detox”. No fim, eu envio o pedido pronto para o WhatsApp da equipe, que confirma o horário de entrega e o pagamento. Se preferir, também dá para comprar direto no site.", link: COMO },
  { id: "trocas", keywords: ["cancelar", "cancelamento", "troca", "trocar", "devolucao", "devolver", "reembolso", "problema", "veio errado", "estragado"],
    answer: "Para cancelamentos, trocas ou qualquer problema com o pedido, a equipe resolve direto com você pelo WhatsApp ou pelo e-mail contato@leveamesa.com.br." },
];

export const TAG_LABEL: Record<Tag, string> = { vegano: "vegano", vegetariano: "vegetariano", sem_gluten: "sem glúten", sem_lactose: "sem lactose", low_carb: "low carb" };
export const CATEGORY_LABEL: Record<Category, string> = { carnes: "Carnes", frango: "Frango", cremes_sopas: "Cremes e sopas", vegetarianos: "Vegetarianos e veganos", pacotes: "Pacotes" };
