import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AgencyPage } from "./pages/agency";
import { AgentPage } from "./pages/agent";
import { AutomationsPage } from "./pages/automations";
import { CampaignsPage } from "./pages/campaigns";
import { CustomersPage } from "./pages/customers";
import { InboxPage } from "./pages/inbox";
import { NewCampaignPage } from "./pages/new-campaign";
import { Onboarding } from "./pages/onboarding";
import { Overview } from "./pages/overview";
import { SettingsPage } from "./pages/settings";
import { Shell } from "./shell";
import { StoreProvider, useRoute } from "./store";

const TITLE: Record<string, string> = {
  "": "Visão geral", agente: "Meu agente", campanhas: "Campanhas", automacoes: "Automações", clientes: "Clientes", conversas: "Conversas", configuracoes: "Configurações", agencia: "Área da agência",
};

function App() {
  const [parts, , query] = useRoute();
  const [section = "", sub] = parts;
  if (section === "onboarding") return <main className="px-4 py-10 sm:px-8"><Onboarding /></main>;
  const creating = section === "campanhas" && sub === "nova";
  const page =
    section === "agente" ? <AgentPage />
    : creating ? <NewCampaignPage key={location.hash} query={query} />
    : section === "campanhas" ? <CampaignsPage id={sub} />
    : section === "automacoes" ? <AutomationsPage />
    : section === "clientes" ? <CustomersPage tab={sub} query={query} />
    : section === "conversas" ? <InboxPage />
    : section === "configuracoes" ? <SettingsPage tab={sub} />
    : section === "agencia" ? <AgencyPage />
    : <Overview />;
  return <Shell section={section} title={creating ? "Nova campanha" : TITLE[section] ?? "Visão geral"} hideNewCampaign={creating}>{page}</Shell>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);
