// Default WhatsApp template library (pt-BR). In production these are synced from Meta;
// in the demo their approval states are simulated.
import type { CampaignObjective, MessageTemplate, TemplateVariable } from "./types";

const FOOTER = "Responda SAIR para não receber mais mensagens";

export function defaultTemplates(business: string): MessageTemplate[] {
  return [
    {
      id: "tpl_reativacao", name: "reativacao_cardapio_v1", language: "pt_BR", category: "marketing", status: "aprovado",
      body: `Oi, {{1}}! Faz um tempinho que você não pede na ${business} e o cardápio da semana chegou cheio de novidades. Que tal voltar com {{2}}? É só responder esta mensagem que a gente te ajuda com o pedido.`,
      variables: ["primeiro_nome", "prato_favorito"], footer: FOOTER,
      buttons: [{ type: "quick_reply", text: "Ver cardápio" }, { type: "quick_reply", text: "Parar promoções" }],
    },
    {
      id: "tpl_reativacao_cupom", name: "reativacao_cupom_10_v1", language: "pt_BR", category: "marketing", status: "aprovado",
      body: "Oi, {{1}}! Sentimos sua falta por aqui. No seu próximo pedido, use o cupom {{2}} e ganhe 10% de desconto até domingo. Quer que eu te mande o cardápio da semana?",
      variables: ["primeiro_nome", "cupom"], footer: FOOTER,
      buttons: [{ type: "quick_reply", text: "Quero o cardápio" }, { type: "quick_reply", text: "Parar promoções" }],
    },
    {
      id: "tpl_reativacao_desconto", name: "sentimos_sua_falta_desconto_v1", language: "pt_BR", category: "marketing", status: "aprovado",
      body: "Oi, {{1}}! Faz tempo que não te vemos por aqui. Que tal voltar com {{2}} de desconto no seu próximo pedido? Use o cupom {{3}}.",
      variables: ["primeiro_nome", "desconto", "cupom"], footer: FOOTER,
      buttons: [{ type: "quick_reply", text: "Fazer meu pedido" }, { type: "quick_reply", text: "Parar promoções" }],
    },
    {
      id: "tpl_segunda", name: "segunda_compra_cupom_v1", language: "pt_BR", category: "marketing", status: "aprovado",
      body: "Oi, {{1}}! Que bom que você experimentou a nossa comida. Para o seu segundo pedido, separamos o cupom {{2}} com 10% de desconto. Quer repetir {{3}} ou conhecer outros pratos?",
      variables: ["primeiro_nome", "cupom", "prato_favorito"], footer: FOOTER,
      buttons: [{ type: "quick_reply", text: "Repetir pedido" }, { type: "quick_reply", text: "Parar promoções" }],
    },
    {
      id: "tpl_vip", name: "vip_primeira_mao_v1", language: "pt_BR", category: "marketing", status: "aprovado",
      body: "Oi, {{1}}! Você é um dos nossos clientes mais especiais e queríamos contar em primeira mão: o cardápio desta semana tem {{2}}. Quer que a gente reserve o seu pedido?",
      variables: ["primeiro_nome", "prato_favorito"], footer: FOOTER,
      buttons: [{ type: "quick_reply", text: "Reservar" }, { type: "quick_reply", text: "Parar promoções" }],
    },
    {
      id: "tpl_cardapio", name: "cardapio_semana_v2", language: "pt_BR", category: "marketing", status: "aprovado",
      body: "Oi, {{1}}! Chegou o cardápio da semana, com {{2}} entre as novidades. Os pedidos para entrega {{3}} vão até quinta-feira. Quer ver as opções?",
      variables: ["primeiro_nome", "prato_favorito", "dia_entrega"], footer: FOOTER,
      buttons: [{ type: "quick_reply", text: "Ver opções" }, { type: "quick_reply", text: "Parar promoções" }],
    },
    {
      id: "tpl_recomendacao", name: "recomendacao_prato_v1", language: "pt_BR", category: "marketing", status: "aprovado",
      body: "Oi, {{1}}! Separamos uma sugestão para você: {{2}}, que combina com os pratos que você mais pede. Quer incluir no próximo pedido?",
      variables: ["primeiro_nome", "prato_favorito"], footer: FOOTER,
      buttons: [{ type: "quick_reply", text: "Quero" }, { type: "quick_reply", text: "Parar promoções" }],
    },
    {
      id: "tpl_carrinho", name: "carrinho_abandonado_v1", language: "pt_BR", category: "marketing", status: "nao_enviado",
      body: "Oi, {{1}}! Seu pedido ficou pela metade. Quer ajuda para finalizar? Os pratos que você escolheu ainda estão disponíveis.",
      variables: ["primeiro_nome"], footer: FOOTER,
    },
  ];
}

export const OBJECTIVE_LABEL: Record<CampaignObjective, string> = {
  reativacao: "Reativar clientes inativos",
  segunda_compra: "Incentivar a segunda compra",
  vip: "Relacionamento com clientes VIP",
  recomendacao: "Recomendação de pratos",
  cardapio_semana: "Divulgar o cardápio da semana",
  carrinho_abandonado: "Recuperar carrinho abandonado",
};

/** Friendly default campaign names shown to the owner (editable). */
export const CAMPAIGN_NAME: Record<CampaignObjective, string> = {
  reativacao: "Sentimos sua falta",
  segunda_compra: "Segunda compra",
  vip: "Oferta especial VIP",
  recomendacao: "Recomendações para você",
  cardapio_semana: "Cardápio da semana",
  carrinho_abandonado: "Seu pedido ficou pela metade",
};

export function templateFor(objective: CampaignObjective, withCoupon: boolean, templates: MessageTemplate[], withDiscount = false): MessageTemplate {
  const id =
    objective === "reativacao" ? (withDiscount && templates.some((t) => t.id === "tpl_reativacao_desconto") ? "tpl_reativacao_desconto" : withCoupon ? "tpl_reativacao_cupom" : "tpl_reativacao")
    : objective === "segunda_compra" ? "tpl_segunda"
    : objective === "vip" ? "tpl_vip"
    : objective === "cardapio_semana" ? "tpl_cardapio"
    : objective === "recomendacao" ? "tpl_recomendacao"
    : "tpl_carrinho";
  return templates.find((t) => t.id === id) ?? templates[0];
}

// Editor format: named tokens ({{primeiro_nome}}) <-> Meta numbered placeholders ({{1}}).
const NAMES: TemplateVariable[] = ["primeiro_nome", "prato_favorito", "cupom", "nome_negocio", "dia_entrega", "desconto"];

export function toNamed(body: string, variables: TemplateVariable[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (m, n) => (variables[Number(n) - 1] ? `{{${variables[Number(n) - 1]}}}` : m));
}

export function fromNamed(text: string): { body: string; variables: TemplateVariable[]; unknown: string[] } {
  const variables: TemplateVariable[] = [];
  const unknown: string[] = [];
  const body = text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, name: string) => {
    if (!NAMES.includes(name as TemplateVariable)) {
      unknown.push(name);
      return m;
    }
    let i = variables.indexOf(name as TemplateVariable);
    if (i < 0) i = variables.push(name as TemplateVariable) - 1;
    return `{{${i + 1}}}`;
  });
  return { body, variables, unknown };
}
