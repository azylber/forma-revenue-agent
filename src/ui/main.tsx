import { StrictMode } from "react";
import { applyTheme, storedTheme } from "./ui";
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
import { AgentDemo } from "./portal/agent-demos";
import { loadSession, saveSession, sessionFromUrlHash } from "../real/supabase";
import { DEFAULT_LANDING, pendingKind, pendingPassword, requirePassword, takeReturn } from "../real/return-to";
import { InvitePage, NOTICE_KEY, NOTICE_LINK, ResetPasswordPage } from "./auth/auth";
import { StoreProvider, useRoute } from "./store";

const TITLE: Record<string, string> = {
  "": "Visão geral", agente: "Meu agente", campanhas: "Campanhas", automacoes: "Automações", clientes: "Clientes", conversas: "Conversas", configuracoes: "Configurações", agencia: "Área da agência",
};

const LEGACY_KEY = "forma-legacy-demo";
const legacyOn = () => { try { return sessionStorage.getItem(LEGACY_KEY) === "1"; } catch { return false; } };

function App() {
  const [parts, , query] = useRoute();
  const [section = "", sub] = parts;
  if (section === "convite" || section === "senha" || (pendingPassword() && loadSession())) {
    if (!pendingPassword() && section === "convite") return <InvitePage />;
    return (pendingPassword() ? pendingKind() === "invite" : section === "convite") ? <InvitePage /> : <ResetPasswordPage />;
  }
  if (section === "workspace") return <PortalProvider query={query} staff={false}><Workspace sub={parts.slice(1)} query={query} /></PortalProvider>;
  if (section === "admin") return <PortalProvider query={query} staff><Control sub={parts.slice(1)} query={query} /></PortalProvider>;
  if (section === "rights" && sub) return <RightsApp ws={sub} tab={parts[2]} id={parts[3]} />;
  if (section === "ci" && sub) return <CiApp ws={sub} tab={parts[2]} id={parts[3]} />;
  if (section === "demo") return <AgentDemo id={sub ?? ""} />;
  if (section === "conta") return <RealAccount sub={parts.slice(1)} />;
  if (section === "onboarding") return <main className="px-4 py-10 sm:px-8"><Onboarding /></main>;
  // The old Revenue demo (fictional data) is retired: its routes go to the Workspace unless the legacy flag is set.
  if (query.get("legacy") === "1") { try { sessionStorage.setItem(LEGACY_KEY, "1"); } catch { /* ignore */ } }
  if (!legacyOn()) { location.replace(`${location.pathname}#/workspace`); return null; }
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
  if ("error" in fromLink) sessionStorage.setItem(NOTICE_KEY, NOTICE_LINK);
  else {
    const { linkType, ...session } = fromLink;
    saveSession(session);
    // Invitation, new account or "forgot my password": set a password before anything else.
    if (linkType === "invite" || linkType === "recovery") {
      requirePassword(takeReturn(), linkType);
      history.replaceState(null, "", `${location.pathname}${linkType === "invite" ? "#/convite" : "#/senha"}`);
      return true;
    }
  }
  history.replaceState(null, "", `${location.pathname}${takeReturn()}`);
  return true;
}
// The bare address is the customer entrance (Forma Workspace); "#/" stays the Revenue demo.
if (!takeLinkSession() && (!location.hash || location.hash === "#")) history.replaceState(null, "", `${location.pathname}${DEFAULT_LANDING}`);
// Same tab already open on the app: the link only changes the hash, so pick it up and start fresh.
window.addEventListener("hashchange", () => { if (takeLinkSession()) location.reload(); });

// A tab left open keeps the build it loaded. When the person moves to another screen, or comes back to the tab,
// ask which build is live (at most once a minute) and reload onto it. Never while they are typing in a field.
let lastBuildCheck = Date.now();
async function freshBuild() {
  if (Date.now() - lastBuildCheck < 60_000) return;
  lastBuildCheck = Date.now();
  const el = document.activeElement;
  if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
  try {
    const r = await fetch(`/version.txt?t=${Date.now()}`, { cache: "no-store" });
    const live = r.ok ? (await r.text()).trim() : "";
    if (/^[a-z0-9]{6,12}$/.test(live) && live !== process.env.BUILD_ID) location.reload();
  } catch { /* offline: keep going with what is loaded */ }
}
window.addEventListener("hashchange", () => void freshBuild());
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void freshBuild(); });

applyTheme(storedTheme());
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);
