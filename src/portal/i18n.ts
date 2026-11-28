// Localization for the customer portal. Add a language by adding one dictionary with the same keys.
// Formatting always follows the organization's locale, timezone and currency.
import type { Currency, Lang } from "./types";

const en = {
  "nav.home": "Home", "nav.agents": "Agents", "nav.reports": "Reports", "nav.integrations": "Integrations", "nav.notifications": "Notifications",
  "greet.morning": "Good morning", "greet.afternoon": "Good afternoon", "greet.evening": "Good evening",
  "home.ready": "Your AI workforce is ready.", "home.readySome": "Your AI workforce is ready.", "home.none": "Activate your first agent to get started.",
  "home.expand": "Expand your workforce", "home.expandSub": "Activate new agents to automate more areas of your business.", "home.seeAll": "See all agents",
  "agent.open": "Open {name}", "agent.update": "Agent update", "agent.review": "Review recommendation", "agent.noUpdate": "No pending recommendations. Your agent will bring the next one here.",
  "agent.estimated": "Estimated", "state.active": "Active", "state.paused": "Paused", "state.suspended": "Suspended", "state.requested": "Activation requested",
  "state.locked": "Not subscribed", "state.early_access": "Early access", "state.coming_soon": "Coming soon",
  "cta.learn": "Learn more", "cta.request": "Request activation", "cta.early": "Request early access", "cta.notify": "Join the waitlist",
  "overview.capabilities": "What it does", "overview.demo": "Illustrative demo", "overview.demoNote": "Fictional data. Not connected to your workspace.",
  "overview.requestSent": "Request sent. The Forma team will contact you to set it up.", "overview.message": "What would you like this agent to do? (optional)",
  "overview.notAvailable": "This agent is still in development. We'll let you know when you can activate it.",
  "reports.title": "Reports", "reports.sub": "The measurable value your agents delivered.", "reports.monthly": "Monthly impact report", "reports.download": "Download report",
  "reports.history": "History", "reports.recs": "Agent recommendations", "reports.measured": "measured", "reports.estimated": "estimated", "reports.empty": "Your first monthly report will appear after a full month with an active agent.",
  "int.title": "Integrations", "int.sub": "Connected services and data sources.", "int.lastSync": "Last sync", "int.never": "never", "int.configure": "Configure", "int.reconnect": "Reconnect", "int.disconnect": "Disconnect",
  "int.connected": "Connected", "int.error": "Error", "int.disconnected": "Not connected", "int.manual": "Manual import", "int.not_configured": "Not configured",
  "notif.title": "Notifications", "notif.empty": "You're all caught up.", "notif.markAll": "Mark all as read",
  "foot.help": "Help & support", "foot.settings": "Workspace settings",
  "denied.title": "This agent isn't active in your workspace", "denied.body": "Ask the Forma team to activate it, or explore what it does first.",
  "demo.label": "Demo", "demo.note": "Fictional data · simulated integrations",
};
type Key = keyof typeof en;

const ptBR: Record<Key, string> = {
  "nav.home": "Início", "nav.agents": "Agentes", "nav.reports": "Relatórios", "nav.integrations": "Integrações", "nav.notifications": "Notificações",
  "greet.morning": "Bom dia", "greet.afternoon": "Boa tarde", "greet.evening": "Boa noite",
  "home.ready": "Sua equipe de IA está pronta.", "home.readySome": "Sua equipe de IA está pronta.", "home.none": "Ative seu primeiro agente para começar.",
  "home.expand": "Amplie sua equipe", "home.expandSub": "Ative novos agentes para automatizar mais áreas do seu negócio.", "home.seeAll": "Ver todos os agentes",
  "agent.open": "Abrir {name}", "agent.update": "Atualização do agente", "agent.review": "Revisar recomendação", "agent.noUpdate": "Nenhuma recomendação pendente. O agente traz a próxima aqui.",
  "agent.estimated": "Estimativa", "state.active": "Ativo", "state.paused": "Pausado", "state.suspended": "Suspenso", "state.requested": "Ativação solicitada",
  "state.locked": "Não contratado", "state.early_access": "Acesso antecipado", "state.coming_soon": "Em breve",
  "cta.learn": "Saiba mais", "cta.request": "Solicitar ativação", "cta.early": "Pedir acesso antecipado", "cta.notify": "Entrar na lista de espera",
  "overview.capabilities": "O que ele faz", "overview.demo": "Demonstração ilustrativa", "overview.demoNote": "Dados fictícios. Não conectado ao seu espaço.",
  "overview.requestSent": "Pedido enviado. A equipe Forma vai entrar em contato para configurar.", "overview.message": "O que você gostaria que este agente fizesse? (opcional)",
  "overview.notAvailable": "Este agente ainda está em desenvolvimento. Avisaremos quando puder ser ativado.",
  "reports.title": "Relatórios", "reports.sub": "O valor mensurável que seus agentes entregaram.", "reports.monthly": "Relatório mensal de impacto", "reports.download": "Baixar relatório",
  "reports.history": "Histórico", "reports.recs": "Recomendações do agente", "reports.measured": "medido", "reports.estimated": "estimativa", "reports.empty": "Seu primeiro relatório mensal aparece depois de um mês completo com um agente ativo.",
  "int.title": "Integrações", "int.sub": "Serviços conectados e fontes de dados.", "int.lastSync": "Última sincronização", "int.never": "nunca", "int.configure": "Configurar", "int.reconnect": "Reconectar", "int.disconnect": "Desconectar",
  "int.connected": "Conectado", "int.error": "Erro", "int.disconnected": "Não conectado", "int.manual": "Importação manual", "int.not_configured": "Não configurado",
  "notif.title": "Notificações", "notif.empty": "Tudo em dia.", "notif.markAll": "Marcar todas como lidas",
  "foot.help": "Ajuda e suporte", "foot.settings": "Configurações do espaço",
  "denied.title": "Este agente não está ativo no seu espaço", "denied.body": "Peça à equipe Forma para ativá-lo, ou conheça o que ele faz.",
  "demo.label": "Demo", "demo.note": "Dados fictícios · integrações simuladas",
};

const DICT: Record<Lang, Record<Key, string>> = { en, "pt-BR": ptBR };

export function t(lang: Lang, key: Key, vars: Record<string, string | number> = {}): string {
  const s = DICT[lang]?.[key] ?? en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}
export type T = (key: Key, vars?: Record<string, string | number>) => string;
export const translator = (lang: Lang): T => (k, v) => t(lang, k, v);

export const money = (n: number, currency: Currency, lang: Lang, digits = 0) =>
  n.toLocaleString(lang, { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
export const num = (n: number, lang: Lang) => n.toLocaleString(lang);
export const date = (iso: string, lang: Lang, timeZone: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) =>
  new Date(iso).toLocaleDateString(lang, { timeZone, ...opts });
export const dateTime = (iso: string, lang: Lang, timeZone: string) =>
  new Date(iso).toLocaleString(lang, { timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const monthLabel = (period: string, lang: Lang) => new Date(`${period}-15T12:00:00Z`).toLocaleDateString(lang, { month: "long", year: "numeric", timeZone: "UTC" });

/** Greeting by the organization's local time, not the viewer's. */
export function greetingKey(now: Date, timeZone: string): "greet.morning" | "greet.afternoon" | "greet.evening" {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" }).format(now));
  return h >= 5 && h < 12 ? "greet.morning" : h >= 12 && h < 18 ? "greet.afternoon" : "greet.evening";
}
