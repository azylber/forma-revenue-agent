import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AgencyPage } from "./pages/agency";
import { AgentPage } from "./pages/agent";
import { CampaignsPage } from "./pages/campaigns";
import { CustomersPage } from "./pages/customers";
import { InboxPage } from "./pages/inbox";
import { Onboarding } from "./pages/onboarding";
import { Overview } from "./pages/overview";
import { SettingsPage } from "./pages/settings";
import { Shell } from "./shell";
import { StoreProvider, useRoute } from "./store";

function App() {
  const [parts] = useRoute();
  const [section, sub] = parts;
  if (section === "onboarding") return <main className="px-4 py-10 sm:px-8"><Onboarding /></main>;
  const page =
    section === "agente" ? <AgentPage />
    : section === "campanhas" ? <CampaignsPage id={sub} />
    : section === "clientes" ? <CustomersPage tab={sub} />
    : section === "conversas" ? <InboxPage />
    : section === "configuracoes" ? <SettingsPage tab={sub} />
    : section === "agencia" ? <AgencyPage />
    : <Overview />;
  return <Shell section={section ?? ""}>{page}</Shell>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);
