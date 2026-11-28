// Forma Workspace entrance (#/workspace when nobody is signed in, or the account has no workspace yet).
// It is a home page, not a bare login form: every Forma agent is listed (locked, not clickable) next to a
// "sign in or create an account" card. Opening an agent still requires an active workspace entitlement,
// which the database enforces (open_agent / agent_access) — the locks here are only a visual indicator.
import { useState } from "react";
import { CATALOG } from "../../portal/catalog";
import type { CatalogAgent } from "../../portal/types";
import { loadSession, sendLoginLink, signOut } from "../../real/supabase";
import { rememberReturn } from "../../real/return-to";
import { Icon, type IconName } from "../icons";
import { cx } from "../ui";
import { AgentArt, AgentWord } from "./art";

const FOREST = "#1f2c1b";
export const NOTICE_KEY = "forma-login-notice";
const CONTACT = "https://agentsbyforma.com/#contact";

const TAGLINE_PT: Record<string, string> = {
  revenue: "Seu agente pessoal de crescimento.",
  support: "Atendimento que não dorme.",
  sales: "Transforme conversas em clientes.",
  knowledge: "O conhecimento da sua empresa, à mão.",
  operations: "Automatize rotinas e reduza trabalho manual.",
  rights: "Proteja sua marca e seus produtos na internet.",
  "contract-intelligence": "Analise contratos, mudanças e exigências de editais.",
};
const STATE_PT: Record<string, string> = { early_access: "Acesso antecipado", coming_soon: "Em breve", available: "Disponível" };

/** Reads (once) the message left by a failed e-mail link, e.g. an old or already-used link. */
export function takeNotice(): string {
  try { const n = sessionStorage.getItem(NOTICE_KEY) ?? ""; sessionStorage.removeItem(NOTICE_KEY); return n; } catch { return ""; }
}

export function loginError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  const wait = /after (\d+) seconds/i.exec(m);
  if (wait) return `Por segurança, espere ${wait[1]} segundos para pedir outro link.`;
  if (/rate limit|security purposes/i.test(m)) return "Muitos pedidos de link em pouco tempo. Espere alguns minutos e tente de novo.";
  if (/invalid.*email|email.*invalid/i.test(m)) return "Esse e-mail não parece válido. Confira e tente de novo.";
  if (/failed to fetch|network/i.test(m)) return "Sem conexão com o servidor. Confira sua internet e tente de novo.";
  return "Não foi possível enviar o link agora. Tente de novo em instantes.";
}

/** E-mail sign-in card. Works for new and existing people (the account is created on first sign-in). */
export function SignInCard({ dark, initialNotice }: { dark?: boolean; initialNotice?: string }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState("");
  const [err, setErr] = useState(initialNotice ?? "");
  const [busy, setBusy] = useState(false);
  const valid = /\S+@\S+\.\S+/.test(email);
  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true); setErr("");
    try {
      // After the link, come back to the page that was open (Workspace, Control, an agent…).
      rememberReturn(location.hash);
      await sendLoginLink(email, `${location.origin}/`);
      setSent(email.trim().toLowerCase());
    } catch (e) { setErr(loginError(e)); } finally { setBusy(false); }
  };
  const box = cx("rounded-[24px] border p-6 sm:p-7", dark ? "border-white/10 bg-white/[0.06] text-white" : "border-[#e4e1d6] bg-white");
  const muted = dark ? "text-white/65" : "text-ink/60";
  if (sent) return (
    <div className={box} data-testid="login-sent" aria-live="polite">
      <span className={cx("grid h-11 w-11 place-items-center rounded-2xl", dark ? "bg-white/10" : "bg-[#e8eedb] text-[#3b5a2a]")}><Icon name="send" size={20} /></span>
      <h2 className="serif mt-4 text-[26px] leading-tight">Confira seu e-mail</h2>
      <p className={cx("mt-2 text-[15px]", muted)}>Mandamos um link de acesso para <b className={dark ? "text-white" : "text-ink"}>{sent}</b>. Toque em <b>Log In</b> no e-mail <b>mais recente</b> — links anteriores deixam de valer quando você pede um novo.</p>
      <p className={cx("mt-3 text-[13.5px]", muted)}>Não chegou em 1 minuto? Veja a caixa de spam ou promoções.</p>
      <button className={cx("mt-5 text-[14px] font-medium underline underline-offset-2", dark ? "text-white/80" : "text-ink/70")} onClick={() => { setSent(""); setErr(""); }}>Usar outro e-mail ou reenviar</button>
    </div>
  );
  return (
    <div className={box} id="entrar" data-testid="sign-in-card">
      <h2 className="serif text-[28px] leading-tight">Entrar ou criar conta</h2>
      <p className={cx("mt-2 text-[15px]", muted)}>Sem senha. Digite seu e-mail e você recebe um link de acesso.</p>
      <form className="mt-5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <label className={cx("text-[13px] font-medium", muted)} htmlFor="entrance-email">E-mail</label>
        <input id="entrance-email" type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@empresa.com.br"
          className={cx("mt-1.5 h-12 w-full rounded-xl border px-4 text-[16px] outline-none focus:ring-2", dark ? "border-white/15 bg-white/10 text-white placeholder:text-white/40 focus:ring-white/30" : "border-[#d9d6cb] bg-white focus:ring-[#a9bd86]")} />
        <button type="submit" disabled={!valid || busy} className={cx("mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-semibold transition-opacity disabled:opacity-50", dark ? "bg-white text-[#1f2c1b]" : "bg-[#24331f] text-white")}>
          {busy ? "Enviando…" : <>Receber link de acesso <Icon name="arrowRight" size={16} /></>}
        </button>
      </form>
      {err && <p role="alert" className={cx("mt-4 rounded-xl px-4 py-3 text-[14px]", dark ? "bg-[#5a2a22]/60 text-white" : "bg-[#fbeae6] text-[#7a2e1f]")} data-testid="login-error">{err}</p>}
      <p className={cx("mt-4 text-[13px]", muted)}>Novo por aqui? É só digitar seu e-mail: a conta é criada no primeiro acesso. Os agentes são liberados pela Forma para a sua empresa.</p>
    </div>
  );
}

function LockedCard({ agent }: { agent: CatalogAgent }) {
  return (
    <div className="relative flex min-h-[180px] flex-col overflow-hidden rounded-[22px] border border-[#e4e1d6] bg-[#f6f5f0] p-5" aria-disabled="true" data-testid={`entrance-card-${agent.id}`}>
      <AgentArt art={agent.art} className="absolute -bottom-3 -right-4 h-[110px] w-[180px] text-[#8aa070] opacity-40" />
      <div className="relative flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#f0efe8] text-ink/45"><Icon name={agent.icon as IconName} size={19} /></span>
        <AgentWord name={agent.name} className="text-[24px] leading-none text-ink/60 sm:text-[26px]" />
        <span className="ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#e4e1d6] text-ink/50" aria-label="Bloqueado"><Icon name="lock" size={15} /></span>
      </div>
      <p className="relative mt-3 max-w-[70%] text-[14.5px] leading-snug text-ink/50">{TAGLINE_PT[agent.id] ?? agent.tagline}</p>
      <span className="relative mt-auto w-fit rounded-full bg-[#f0efe8] px-2.5 py-1 text-[12px] text-ink/55">{STATE_PT[agent.availability] ?? "Bloqueado"}</span>
    </div>
  );
}

/**
 * The entrance. Signed out: hero + sign-in card + every agent locked.
 * Signed in without a workspace: same page, with who is signed in, how to get access and "switch account".
 */
export function Entrance({ email, staff }: { email?: string; staff?: boolean }) {
  const [notice] = useState(takeNotice);
  const agents = [...CATALOG].sort((a, b) => a.sort - b.sort);
  const out = async () => { const s = loadSession(); if (s) await signOut(s); location.hash = "#/workspace"; location.reload(); };
  return (
    <div className="portal min-h-dvh bg-[#f8f6f0] text-[#1b1d1a]" data-testid="entrance">
      <header className="text-white" style={{ background: FOREST }}>
        <div className="mx-auto flex h-16 max-w-[1180px] items-center gap-3 px-4 sm:px-8">
          <a href="https://agentsbyforma.com" className="serif text-[26px] font-semibold tracking-[-0.03em]" aria-label="forma. — site">forma<span className="text-[#a9bd86]">.</span></a>
          <span className="hidden text-[14px] text-white/60 sm:inline">Workspace</span>
          <nav className="ml-auto flex items-center gap-1 text-[14px]">
            <a href="https://agentsbyforma.com" className="hidden rounded-xl px-3 py-2 text-white/75 hover:bg-white/6 hover:text-white sm:block">Site</a>
            {email
              ? <button onClick={out} className="rounded-xl px-3 py-2 text-white/80 hover:bg-white/6 hover:text-white" data-testid="switch-account">Sair</button>
              : <a href="#entrar" onClick={(e) => { e.preventDefault(); document.getElementById("entrance-email")?.focus(); }} className="rounded-full bg-white px-4 py-2 font-semibold text-[#1f2c1b]">Entrar</a>}
          </nav>
        </div>
        <div className="mx-auto grid max-w-[1180px] gap-8 px-4 pb-10 pt-8 sm:px-8 lg:grid-cols-[1.15fr_1fr] lg:items-center lg:pb-14 lg:pt-12">
          <div>
            <p className="text-[13px] font-medium uppercase tracking-[0.1em] text-[#a9bd86]">Forma Workspace</p>
            <h1 className="serif mt-3 text-[40px] leading-[1.03] sm:text-[52px]">Seus agentes de IA,<br className="hidden sm:block" /> em um só lugar.</h1>
            <p className="mt-4 max-w-[34rem] text-[16px] text-white/70">Entre com o e-mail da sua empresa para abrir os agentes liberados para você. Os outros aparecem com cadeado até serem ativados.</p>
          </div>
          {email ? (
            <div className="rounded-[24px] border border-white/10 bg-white/[0.06] p-6 sm:p-7" data-testid="no-workspace">
              <p className="text-[13px] text-white/60">Conectado como</p>
              <p className="mt-0.5 break-all text-[17px] font-semibold">{email}</p>
              {staff ? (
                <>
                  <p className="mt-4 text-[15px] text-white/70">Você é da equipe Forma. Crie e gerencie os espaços dos clientes no Forma Control.</p>
                  <a href="#/admin" className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-[15px] font-semibold text-[#1f2c1b]">Abrir Forma Control <Icon name="arrowRight" size={16} /></a>
                </>
              ) : (
                <>
                  <p className="mt-4 text-[15px] text-white/70">Este e-mail ainda não tem nenhum agente liberado. Se a sua empresa já contratou a Forma, peça para incluírem este e-mail. Se ainda não, fale com a gente.</p>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <a href={CONTACT} className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-[15px] font-semibold text-[#1f2c1b]">Falar com a Forma</a>
                    <button onClick={out} className="h-11 rounded-xl border border-white/20 px-5 text-[15px] text-white/85">Entrar com outro e-mail</button>
                  </div>
                </>
              )}
            </div>
          ) : <SignInCard dark initialNotice={notice} />}
        </div>
      </header>
      <main className="mx-auto max-w-[1180px] px-4 pb-20 pt-10 sm:px-8">
        <h2 className="text-[13px] font-medium uppercase tracking-[0.08em] text-ink/55">Agentes Forma</h2>
        <p className="mt-1 text-[15px] text-ink/60">{email ? "Quando um agente for liberado para você, ele aparece aqui sem cadeado." : "Entre para ver e abrir os agentes liberados para a sua empresa."}</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{agents.map((a) => <LockedCard key={a.id} agent={a} />)}</div>
        <p className="mt-10 text-center text-[13px] text-ink/45">forma. · <a className="underline underline-offset-2" href="https://agentsbyforma.com">agentsbyforma.com</a></p>
      </main>
    </div>
  );
}
