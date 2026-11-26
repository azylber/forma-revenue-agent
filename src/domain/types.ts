// Core domain types. Shared by the demo client, the server and the agent.
// Everything here is deterministic data — no AI decisions live in these types.

export type ISODate = string; // YYYY-MM-DD or full ISO timestamp

export type ConsentStatus = "opt_in" | "unknown" | "opt_out";
export type ConsentSource = "checkout_site" | "whatsapp" | "balcao" | "importacao" | "formulario" | "desconhecida";

export type ProductCategory = "frango" | "carne" | "peixe" | "vegetariano" | "massas" | "sopas";

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  price: number; // BRL
  isNew?: boolean; // part of this week's menu launch
}

export interface Order {
  id: string;
  customerId: string;
  date: ISODate;
  total: number;
  items: { productId: string; qty: number }[];
  /** Set when an order is attributed to a campaign (deterministic attribution rule). */
  attributedCampaignId?: string;
  simulated?: boolean;
}

export interface Customer {
  id: string;
  name: string;
  phone: string; // E.164, e.g. +5511987654321
  consent: ConsentStatus;
  consentSource: ConsentSource;
  consentAt?: ISODate;
  tags: string[];
  createdAt: ISODate;
  optOutAt?: ISODate;
  /** Aggregates from a spreadsheet import, used when no order lines exist for the customer. */
  importedStats?: { lastPurchase?: ISODate; totalPurchases: number; lifetimeSpend: number };
}

/** Derived, never stored by hand. Recomputed from orders. */
export interface CustomerStats {
  customerId: string;
  lastPurchase?: ISODate;
  firstPurchase?: ISODate;
  totalPurchases: number;
  lifetimeSpend: number;
  avgOrderValue: number;
  daysSinceLastPurchase?: number;
  preferredCategories: ProductCategory[];
  lifecycle: Lifecycle;
  rfm: { r: number; f: number; m: number }; // 1..5 quintiles
}

export type Lifecycle = "sem_compra" | "novo" | "ativo" | "em_risco" | "inativo" | "perdido";

export type CampaignStatus =
  | "rascunho"
  | "aguardando_aprovacao"
  | "aguardando_meta"
  | "agendada"
  | "em_andamento"
  | "pausada"
  | "concluida"
  | "falhou"
  | "cancelada";

export type CampaignObjective =
  | "reativacao"
  | "segunda_compra"
  | "vip"
  | "recomendacao"
  | "cardapio_semana"
  | "carrinho_abandonado";

export type TemplateStatus = "aprovado" | "pendente" | "rejeitado" | "nao_enviado";
export type TemplateCategory = "marketing" | "utility";

export interface MessageTemplate {
  id: string;
  name: string; // Meta template name, snake_case
  language: "pt_BR";
  category: TemplateCategory;
  status: TemplateStatus;
  body: string; // uses {{1}}, {{2}} placeholders
  variables: TemplateVariable[]; // index i -> placeholder {{i+1}}
  footer?: string;
  buttons?: { type: "quick_reply" | "url"; text: string; url?: string }[];
  /** Media header declared in the template (Meta approves the header type, the file can vary per send). */
  header?: "image" | "video";
}

export interface CampaignMedia { type: "image" | "video"; name: string }

export type TemplateVariable = "primeiro_nome" | "prato_favorito" | "cupom" | "nome_negocio" | "dia_entrega" | "desconto";

export interface DeliveryRecord {
  idempotencyKey: string; // campaignId:customerId:attempt-scope
  campaignId: string;
  customerId: string;
  status: "pendente" | "enviada" | "entregue" | "lida" | "falhou";
  respondedAt?: ISODate;
  optedOut?: boolean;
  failureReason?: string;
  sentAt?: ISODate;
  cost: number;
  simulated: boolean;
}

export interface Campaign {
  id: string;
  name: string;
  objective: CampaignObjective;
  status: CampaignStatus;
  createdAt: ISODate;
  createdBy: "agente" | "usuario" | "automacao";
  segment: SegmentRule;
  excludedCustomerIds: string[]; // manual removals by the owner
  templateId: string;
  messageBody: string; // final text with placeholders
  variables: TemplateVariable[];
  coupon?: string;
  discountPercent?: number;
  media?: CampaignMedia;
  /** Set when a recurring automation prepared this campaign for a specific weekly occurrence. */
  automationId?: string;
  occurrenceAt?: ISODate;
  scheduledAt?: ISODate;
  estimatedCost: number;
  actualCost?: number;
  audienceSize: number;
  metrics?: CampaignMetrics;
  simulated: boolean;
  history: { at: ISODate; status: CampaignStatus; note?: string }[];
}

export interface CampaignMetrics {
  targeted: number;
  sent: number;
  delivered: number;
  failed: number;
  read: number;
  responded: number;
  optOuts: number;
  conversions: number;
  attributedRevenue: number;
}

// ---- Segments: a small, closed rule language evaluated deterministically ----
export type SegmentCondition =
  | { field: "dias_sem_compra"; op: "gte" | "lte"; value: number }
  | { field: "total_compras"; op: "gte" | "lte" | "eq"; value: number }
  | { field: "gasto_total"; op: "gte" | "lte"; value: number }
  | { field: "ticket_medio"; op: "gte" | "lte"; value: number }
  | { field: "categoria_preferida"; op: "in"; value: ProductCategory[] }
  | { field: "ciclo_de_vida"; op: "in"; value: Lifecycle[] }
  | { field: "tag"; op: "has" | "not_has"; value: string }
  | { field: "rfm_valor"; op: "gte"; value: number }
  | { field: "todos"; op: "all"; value: true };

export interface SegmentRule {
  match: "all" | "any";
  conditions: SegmentCondition[];
}

export interface Segment {
  id: string;
  name: string;
  description: string;
  rule: SegmentRule;
  system?: boolean;
}

export type ExecutionMode = "manual" | "assistido" | "automatico";

export interface SendingRules {
  executionMode: ExecutionMode;
  quietHours: { start: number; end: number }; // local hours, e.g. 21 -> 9
  allowSunday: boolean;
  frequencyCap: { maxPerWindow: number; windowDays: number };
  monthlyBudget: number; // BRL
  perCampaignBudget: number; // BRL
  emergencyStop: boolean;
  autonomousReplies: boolean; // inbox auto-replies; off by default
  timezone: string;
}

export interface ExclusionReason {
  code: "sem_consentimento" | "opt_out" | "lista_supressao" | "limite_frequencia" | "telefone_invalido" | "removido_manualmente";
  label: string;
}
