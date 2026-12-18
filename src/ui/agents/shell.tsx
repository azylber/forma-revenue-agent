// Shared frame for the Rights and Contract Intelligence apps (#/rights/<ws>, #/ci/<ws>).
// Signs in with the same session as Forma Workspace and asks the database whether the agent is active
// (open_agent) before rendering anything.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AgentClient, tx, type Providers } from "../../agents/client";
import { Api, loadSession, saveSession, type Session } from "../../real/supabase";
import { Icon, type IconName } from "../icons";
import { AuthFlow, takeNotice } from "../auth/auth";
import { cx } from "../ui";
import { AgentWord } from "../portal/art";
import { OrgLogo, PoweredBy } from "../portal/logo";

export interface AgentCtx { client: AgentClient; providers: Providers; role: string; ws: string; wsName: string; logo?: string | null; /** Forma staff: gets a way back to Control from every agent screen. */ staff?: boolean }

/** Session + database check that the agent is active for this workspace (open_agent), then the agent context. */
export function useAgentAccess(agent: "rights" | "contract-intelligence", ws: string) {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const api = useMemo(() => (session ? new Api(session, (s) => { saveSession(s); setSession(s); }) : null), [session?.refreshToken]); // eslint-disable-line react-hooks/exhaustive-deps
  const [state, setState] = useState<"loading" | "denied" | "ready" | "error">("loading");
  const [ctx, setCtx] = useState<AgentCtx | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!api) return;
    let alive = true;
    const client = new AgentClient(ws, () => api.accessToken());
    (async () => {
      try {
        await api.rpc("open_agent", { p_ws: ws, p_agent: agent });
        const [role, providers, wsRows, logo, staff] = await Promise.all([
          api.rpc<string>("agent_access", { p_ws: ws, p_agent: agent }), client.providers(), api.workspaces(),
          api.rpc<string | null>("workspace_logo", { p_ws: ws }).catch(() => null),
          api.isStaff().then(Boolean).catch(() => false),
        ]);
        if (!alive) return;
        setCtx({ client, providers, role, ws, wsName: wsRows.find((w) => w.id === ws)?.name ?? "", logo, staff });
        setState("ready");
      } catch (e) {
        if (!alive) return;
        const m = e instanceof Error ? e.message : String(e);
        if (/not enabled|not allowed|invalid input syntax/i.test(m)) setState("denied"); else { setErr(m); setState("error"); }
      }
    })();
    return () => { alive = false; };
  }, [api, ws, agent]);
  return { session, api, state, ctx, err };
}

export function AgentShell({ agent, name, ws, tabs, tab, children }: {
  agent: "rights" | "contract-intelligence"; name: string; ws: string; tabs: [string, string, IconName][]; tab: string; children: (c: AgentCtx) => ReactNode;
}) {
  const { session, api, state, ctx, err } = useAgentAccess(agent, ws);
  if (!session || !api) return <SignedOutAgent />;
  const back = `#/workspace?org=${ws}`;
  return (
    <div className={cx("portal min-h-dvh", agent === "contract-intelligence" ? "ci-dark bg-r-bg text-r-text" : "bg-[#f8f6f0] text-[#0E1014]")}>
      <header className="sticky top-0 z-40 text-white" style={{ background: "#0E1014" }}>
        <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-3 px-4 sm:px-6">
          <a href={back} className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[13px] text-white/75 hover:bg-white/8 hover:text-white"><Icon name="arrowLeft" size={15} /> Workspace</a>
          <span className="h-7 w-px bg-white/15" />
          {ctx?.logo && <a href={back} aria-label={tx("Ir para a página da organização", "Go to the organization page")}><OrgLogo src={ctx.logo} name={ctx.wsName} /></a>}
          <AgentWord name={name} className="text-[26px] leading-none" />
          {ctx?.logo ? <PoweredBy className="hidden text-white/55 md:inline" /> : ctx?.wsName && <span className="hidden truncate text-[13px] text-white/60 sm:inline">· {ctx.wsName}</span>}
          {state === "ready" && (
            <nav className="ml-auto flex gap-1 overflow-x-auto" aria-label={name}>
              {tabs.map(([id, label, ic]) => (
                <a key={id} href={`#/${agent === "rights" ? "rights" : "ci"}/${ws}${id ? `/${id}` : ""}`} aria-current={tab === id ? "page" : undefined}
                  className={cx("flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-[14px]", tab === id ? "bg-white/12 text-white" : "text-white/72 hover:bg-white/6")}>
                  <Icon name={ic} size={16} /><span className="hidden sm:inline">{label}</span>
                </a>
              ))}
            </nav>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-[1280px] px-4 pb-24 pt-6 sm:px-6">
        {state === "loading" ? <p className="py-20 text-center text-ink/55" role="status">{tx("Carregando…", "Loading…")}</p>
          : state === "denied" ? (
            <div className="mx-auto max-w-lg py-16 text-center" data-testid="denied">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#f0efe8]"><Icon name="lock" size={24} /></span>
              <h1 className="serif mt-5 text-[30px]">{tx("Este agente não está ativo neste workspace.", "This agent isn't active in this workspace.")}</h1>
              <a href={back} className="mt-6 inline-block rounded-full bg-r-elev px-5 py-2.5 text-[14px] text-white">{tx("Voltar ao Workspace", "Back to Workspace")}</a>
            </div>)
          : state === "error" ? <p className="py-16 text-center text-[#a33a2c]">{err}</p>
          : ctx && <div className="anim-rise" key={tab}>{children(ctx)}</div>}
      </main>
    </div>
  );
}

// ───────────── small shared UI pieces ─────────────
export const Card = ({ children, className }: { children: ReactNode; className?: string }) => <section className={cx("rounded-3xl border border-[#e4e1d6] bg-[#fcfbf7]", className)}>{children}</section>;
export const Btn = ({ children, onClick, kind = "dark", disabled, type = "button", className, ...rest }: { children: ReactNode; onClick?: () => void; kind?: "dark" | "line" | "ghost" | "bad"; disabled?: boolean; type?: "button" | "submit"; className?: string; "data-testid"?: string; title?: string }) => (
  <button type={type} onClick={onClick} disabled={disabled} {...rest} className={cx("inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[14px] font-medium transition-colors disabled:opacity-40", kind === "dark" ? "bg-[#0E1014] text-white hover:bg-[#2b3b25]" : kind === "line" ? "border border-[#d9d6cb] bg-white hover:border-[#3F4CF2]" : kind === "bad" ? "text-[#a33a2c] hover:bg-[#f6e4e0]" : "text-ink/70 hover:bg-[#f0efe8]", className)}>{children}</button>
);
export const Pill = ({ children, tone = "neutral" }: { children: ReactNode; tone?: "good" | "warn" | "bad" | "neutral" }) => (
  <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px]", tone === "good" ? "bg-[#E6E8FF] text-[#2B35C2]" : tone === "warn" ? "bg-[#f6eedc] text-[#7a5a17]" : tone === "bad" ? "bg-[#f6e4e0] text-[#a33a2c]" : "border border-[#dedbd0] text-ink/65")}>{children}</span>
);
export const input = "h-11 w-full rounded-xl border border-[#dedbd0] bg-white px-3.5 text-[14px] outline-none focus:border-[#3F4CF2]";
export function Head({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return <div className="flex flex-wrap items-end gap-4"><div className="min-w-0 flex-1"><h1 className="serif text-[30px] leading-tight sm:text-[38px]">{title}</h1>{sub && <p className="mt-1 text-[14.5px] text-ink/60">{sub}</p>}</div>{action}</div>;
}
export function Notice({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "warn" | "bad" }) {
  return <p className={cx("rounded-2xl px-4 py-3 text-[13.5px]", tone === "bad" ? "bg-[#f6e4e0] text-[#a33a2c]" : tone === "warn" ? "bg-[#fbf5e8] text-[#7a5a17]" : "bg-[#f0efe8] text-ink/70")} role="status">{children}</p>;
}
export function useAsync() {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [msg, setMsg] = useState("");
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true); setErr(""); setMsg("");
    try { await fn(); if (ok) setMsg(ok); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  return { busy, err, msg, run, setMsg };
}
/** Object URL for a private file, revoked on unmount. */
export function useBlobUrl(load: (() => Promise<Blob>) | null, key: string) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!load) return;
    let u: string | null = null, alive = true;
    load().then((b) => { if (alive) { u = URL.createObjectURL(b); setUrl(u); } }).catch(() => undefined);
    return () => { alive = false; if (u) URL.revokeObjectURL(u); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return url;
}

export function SignedOutAgent() {
  const [notice] = useState(takeNotice);
  return <AuthFlow notice={notice} />;
}
