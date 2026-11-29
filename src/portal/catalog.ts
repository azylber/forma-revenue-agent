// Default agent catalog. Mirrors the seed in the portal migration (the live app reads it from the database).
import type { CatalogAgent } from "./types";

export const CATALOG: CatalogAgent[] = [
  { id: "revenue", name: "Revenue", tagline: "Your personal growth agent.", description: "Finds inactive and high-value customers, prepares WhatsApp campaigns for your approval and measures the results.", icon: "chart", art: "wave", availability: "early_access", health: "operational", appUrl: "#/conta/{workspace}", capabilities: ["Customer base analysis", "Campaign preparation", "Approval before every send", "Consent and opt-out handling"], requiredIntegrations: ["whatsapp", "csv"], industries: ["food", "retail", "services"], version: "0.9.0", sort: 1 },
  { id: "site", name: "Site", tagline: "Answer questions and sell on your website.", description: "A chat on your website that answers from what you publish (menu, delivery, payment), builds the order with the customer and hands it ready to your WhatsApp. The menu refreshes daily from your site.", icon: "chat", art: "site", availability: "retired", health: "operational", appUrl: "#/workspace/sales?org={workspace}", capabilities: ["Answers from your site", "Order building", "Order sent to your WhatsApp", "Daily menu refresh", "Funnel numbers"], requiredIntegrations: ["whatsapp"], industries: ["food", "retail"], version: "1.0.0", sort: 99 },
  { id: "support", name: "Support", tagline: "Customer experience that never sleeps.", description: "Answers common customer questions around the clock and hands off to your team when a person is needed.", icon: "headset", art: "support", availability: "coming_soon", health: "not_operational", capabilities: ["Site and WhatsApp answers", "Knowledge base", "Human handoff"], requiredIntegrations: ["whatsapp"], industries: ["food", "retail", "services"], version: "0.3.0", sort: 3 },
  { id: "sales", name: "Sales", tagline: "Transform conversations into sales opportunities.", description: "A sales assistant on your website: it answers from what you publish, recommends products, builds the order with the customer and hands it ready to your WhatsApp. The catalog refreshes daily from your site.", icon: "chat", art: "site", availability: "available", health: "operational", appUrl: "#/workspace/sales?org={workspace}", capabilities: ["Website sales assistant", "Product and menu sync", "Product recommendations", "Cart and price calculation", "Order handed to WhatsApp", "Anonymous conversion funnel"], requiredIntegrations: ["whatsapp"], industries: ["food", "retail"], version: "1.0.0", sort: 2 },
  { id: "knowledge", name: "Knowledge", tagline: "Your company's knowledge, unlocked.", description: "Answers questions from your company documents, with the source for every answer.", icon: "layers", art: "knowledge", availability: "coming_soon", health: "not_operational", capabilities: ["Document search", "Answers with sources"], requiredIntegrations: [], industries: ["services", "health"], version: "0.2.0", sort: 4 },
  { id: "operations", name: "Operations", tagline: "Automate routines and reduce busywork.", description: "Turns documents like invoices into organized, approved work, with a person in control.", icon: "orbs", art: "operations", availability: "coming_soon", health: "not_operational", capabilities: ["Document extraction", "Approval steps"], requiredIntegrations: [], industries: ["services", "retail"], version: "0.2.0", sort: 5 },
  { id: "rights", name: "Rights", tagline: "Protect your brand and products online.", description: "Discovers potential infringements, investigates suspicious listings and prepares enforcement with human approval.", icon: "eye", art: "rights", availability: "available", health: "operational", appUrl: "#/rights/{workspace}", capabilities: ["Protected assets", "PDQ image matching", "Visual embeddings (when configured)", "Mercado Livre and Google Vision discovery", "Investigations", "AI enforcement drafts for human approval"], requiredIntegrations: [], industries: ["retail", "brands"], version: "0.2.0", sort: 6 },
  { id: "contract-intelligence", name: "Contract Intelligence", tagline: "Analyze contracts, changes and tender requirements.", description: "Compares contract versions deterministically, explains what changed and reviews tender requirements.", icon: "file", art: "contract", availability: "available", health: "operational", appUrl: "#/ci/{workspace}", capabilities: ["PDF and scanned PDF extraction", "Deterministic contract comparison", "AI explanations with page citations", "Questions with sources"], requiredIntegrations: [], industries: ["services", "health", "construction"], version: "0.2.0", sort: 7 },
];

/** Interactive public demos shown in the product overview (fictional data, not connected to a workspace). */
export const AGENT_DEMO: Record<string, string> = {
  // Only demos in the current look. The old Revenue/Rights/Contracts demos were retired from here.
  revenue: "#/demo/revenue",
  rights: "#/demo/rights",
  "contract-intelligence": "#/demo/contract-intelligence",
  sales: "/chat-demo.html",
};

export const INTEGRATIONS: { id: string; name: string; icon: string; description: string; agents: string[] }[] = [
  { id: "whatsapp", name: "WhatsApp Business", icon: "chat", description: "Official Meta API for messages, delivery status and replies.", agents: ["revenue", "sales", "support"] },
  { id: "consumer", name: "Consumer", icon: "utensils", description: "Customer and sales exports. No public API is assumed: data arrives by file import until an official integration exists.", agents: ["revenue"] },
  { id: "csv", name: "Excel and CSV imports", icon: "upload", description: "Customer lists and sales reports from any system.", agents: ["revenue"] },
  { id: "crm", name: "CRM", icon: "users", description: "Contacts and deals from your CRM.", agents: ["sales"] },
  { id: "pos", name: "POS", icon: "card", description: "Sales from your point-of-sale system.", agents: ["revenue"] },
  { id: "email", name: "Email provider", icon: "send", description: "Monthly reports and notifications by email.", agents: ["revenue", "support"] },
];
