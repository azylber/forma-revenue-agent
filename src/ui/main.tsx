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
import { RealAccount } from "./real/account";
import { Control } from "./portal/admin";
import { PortalProvider } from "./portal/context";
import { Workspace } from "./portal/workspace";
import { CiApp } from "./agents/ci";
import { RightsApp } from "./agents/rights";
import { loadSession, saveSession, sessionFromUrlHash } from "../real/supabase";
import { DEFAULT_LANDING, pendingPassword, requirePassword, takeReturn } from "../real/return-to";
import { SetPasswordPage } from "./portal/entrance";
import { StoreProvider, useRoute } from "./store";

const TITLE: Record<string, string> = {
  "": "Visão geral", agente: "Meu agente", campanhas: "Campanhas", automacoes: "Automações", clientes: "Clientes", conversas: "Conversas", configuracoes: "Configurações", agencia: "Área da agência",
};

function App() {
  const [parts, , query] = useRoute();
  const [section = "", sub] = parts;
  if (section === "senha" || (pendingPassword() && loadSession())) return <SetPasswordPage />;
  if (section === "workspace") return <PortalProvider query={query} staff={false}><Workspace sub={parts.slice(1)} query={query} /></PortalProvider>;
  if (section === "admin") return <PortalProvider query={query} staff><Control sub={parts.slice(1)} query={query} /></PortalProvider>;
  if (section === "rights" && sub) return <RightsApp ws={sub} tab={parts[2]} />;
  if (section === "ci" && sub) return <CiApp ws={sub} tab={parts[2]} />;
  if (section === "conta") return <RealAccount sub={parts.slice(1)} />;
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

// Coming back from the e-mail sign-in link: Supabase puts the tokens (or an error) in the URL hash.
function takeLinkSession(): boolean {
  const fromLink = sessionFromUrlHash(location.hash);
  if (!fromLink) return false;
  if ("error" in fromLink) sessionStorage.setItem("forma-login-notice", "Esse link não vale mais: já foi usado ou foi trocado por um mais novo. Entre com sua senha ou toque em “Esqueci minha senha” para receber outro.");
  else {
    const { linkType, ...session } = fromLink;
    saveSession(session);
    // Invitation, new account or "forgot my password": set a password before anything else.
    if (linkType === "invite" || linkType === "signup" || linkType === "recovery") { requirePassword(takeReturn()); history.replaceState(null, "", `${location.pathname}#/senha`); return true; }
  }
  history.replaceState(null, "", `${location.pathname}${takeReturn()}`);
  return true;
}
// The bare address is the customer entrance (Forma Workspace); "#/" stays the Revenue demo.
if (!takeLinkSession() && (!location.hash || location.hash === "#")) history.replaceState(null, "", `${location.pathname}${DEFAULT_LANDING}`);
// Same tab already open on the app: the link only changes the hash, so pick it up and start fresh.
window.addEventListener("hashchange", () => { if (takeLinkSession()) location.reload(); });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);
