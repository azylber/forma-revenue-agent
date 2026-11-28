// Forma Workspace entrance (#/workspace when nobody is signed in, or the account has no workspace yet).
// It is a home page, not a bare login form: every Forma agent is listed (locked, not clickable) next to a
// "sign in or create an account" card. Opening an agent still requires an active workspace entitlement,
// which the database enforces (open_agent / agent_access) — the locks here are only a visual indicator.
import { useState, type InputHTMLAttributes } from "react";
import { CATALOG } from "../../portal/catalog";
import type { CatalogAgent } from "../../portal/types";
import { loadSession, saveSession, sendPasswordReset, setPassword, signInWithPassword, signOut, signUp } from "../../real/supabase";
import { clearPassword, rememberReturn } from "../../real/return-to";
import { Icon, type IconName } from "../icons";
import { cx } from "../ui";
import { AgentArt, AgentWord, Wave } from "./art";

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
  if (wait) return `Por segurança, espere ${wait[1]} segundos para pedir outro e-mail.`;
  if (/invalid login credentials/i.test(m)) return "E-mail ou senha incorretos. Se é seu primeiro acesso ou você ainda não tem senha, toque em “Esqueci minha senha” para criar uma.";
  if (/email not confirmed/i.test(m)) return "Falta confirmar seu e-mail. Abra o link que enviamos quando você criou a conta.";
  if (/already registered|already been registered|user already exists/i.test(m)) return "Já existe uma conta com esse e-mail. Entre com sua senha ou toque em “Esqueci minha senha”.";
  if (/password.*(at least|characters|weak|short)/i.test(m)) return "Escolha uma senha mais forte, com pelo menos 8 caracteres.";
  if (/same.*password|different from the old/i.test(m)) return "A nova senha precisa ser diferente da anterior.";
  if (/rate limit|security purposes/i.test(m)) return "Muitos pedidos em pouco tempo. Espere alguns minutos e tente de novo.";
  if (/invalid.*email|email.*invalid/i.test(m)) return "Esse e-mail não parece válido. Confira e tente de novo.";
  if (/failed to fetch|network/i.test(m)) return "Sem conexão com o servidor. Confira sua internet e tente de novo.";
  return "Não deu certo agora. Tente de novo em instantes.";
}

type Mode = "entrar" | "criar" | "esqueci";

function Field({ dark, id, label, ...rest }: { dark?: boolean; id: string; label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="mt-3 first:mt-0">
      <label className={cx("text-[13px] font-medium", dark ? "text-white/70" : "text-ink/70")} htmlFor={id}>{label}</label>
      <input id={id} {...rest} className={cx("mt-1.5 h-12 w-full rounded-xl border px-4 text-[16px] outline-none focus:ring-2", dark ? "border-white/15 bg-white/10 text-white placeholder:text-white/40 focus:ring-white/30" : "border-[#d9d6cb] bg-white focus:ring-[#a9bd86]")} />
    </div>
  );
}

/** Customer sign-in: e-mail + password, create account, forgot password. */
export function SignInCard({ dark, bare, initialNotice }: { dark?: boolean; bare?: boolean; initialNotice?: string }) {
  const [mode, setMode] = useState<Mode>("entrar");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [sent, setSent] = useState<"" | "confirm" | "reset">("");
  const [err, setErr] = useState(initialNotice ?? "");
  const [busy, setBusy] = useState(false);
  const validEmail = /\S+@\S+\.\S+/.test(email);
  const ready = validEmail && (mode === "esqueci" || (mode === "entrar" ? pw.length > 0 : pw.length >= 8 && pw === pw2));
  const go = (m: Mode) => { setMode(m); setErr(""); setSent(""); setPw(""); setPw2(""); };
  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true); setErr("");
    try {
      rememberReturn(location.hash);
      if (mode === "entrar") { saveSession(await signInWithPassword(email, pw)); location.reload(); return; }
      if (mode === "criar") {
        const s = await signUp(email, pw, `${location.origin}/`);
        if (s) { saveSession(s); location.reload(); return; }
        setSent("confirm");
      } else { await sendPasswordReset(email, `${location.origin}/`); setSent("reset"); }
    } catch (e) { setErr(loginError(e)); } finally { setBusy(false); }
  };
  const box = bare ? "" : cx("rounded-[24px] border p-6 sm:p-7", dark ? "border-white/10 bg-white/[0.06] text-white" : "border-[#e4e1d6] bg-white");
  const muted = dark ? "text-white/65" : "text-ink/60";
  const linkCls = cx("text-[14px] font-medium underline underline-offset-2", dark ? "text-white/85 hover:text-white" : "text-ink/75 hover:text-ink");
  if (sent) return (
    <div className={box} data-testid="login-sent" aria-live="polite">
      <span className={cx("grid h-11 w-11 place-items-center rounded-2xl", dark ? "bg-white/10" : "bg-[#e8eedb] text-[#3b5a2a]")}><Icon name="send" size={20} /></span>
      <h2 className="serif mt-4 text-[26px] leading-tight">Confira seu e-mail</h2>
      <p className={cx("mt-2 text-[15px]", muted)}>{sent === "confirm"
        ? <>Enviamos um link de confirmação para <b className={dark ? "text-white" : "text-ink"}>{email.trim().toLowerCase()}</b>. Abra o link para ativar sua conta.</>
        : <>Se existir uma conta com <b className={dark ? "text-white" : "text-ink"}>{email.trim().toLowerCase()}</b>, você recebe um link para criar uma nova senha. Use o e-mail <b>mais recente</b>.</>}</p>
      <p className={cx("mt-3 text-[13.5px]", muted)}>Não chegou em 1 minuto? Veja a caixa de spam ou promoções.</p>
      <button className={cx("mt-5", linkCls)} onClick={() => go("entrar")}>Voltar para entrar</button>
    </div>
  );
  const title = mode === "entrar" ? "Área do cliente" : mode === "criar" ? "Criar conta" : "Esqueci minha senha";
  const sub = mode === "entrar" ? "Entre com seu e-mail e senha." : mode === "criar" ? "Use o e-mail da sua empresa e escolha uma senha." : "Digite seu e-mail. Enviamos um link para você criar uma nova senha.";
  const pwType = show ? "text" : "password";
  return (
    <div className={box} id="entrar" data-testid="sign-in-card" data-mode={mode}>
      <h2 className="serif text-[28px] leading-tight">{title}</h2>
      <p className={cx("mt-2 text-[15px]", muted)}>{sub}</p>
      <form className="mt-5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field dark={dark} id="entrance-email" label="E-mail" type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@empresa.com.br" />
        {mode !== "esqueci" && <Field dark={dark} id="entrance-password" label={mode === "criar" ? "Senha (mínimo 8 caracteres)" : "Senha"} type={pwType} required autoComplete={mode === "criar" ? "new-password" : "current-password"} value={pw} onChange={(e) => setPw(e.target.value)} />}
        {mode === "criar" && <Field dark={dark} id="entrance-password2" label="Repita a senha" type={pwType} required autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />}
        {mode !== "esqueci" && (
          <label className={cx("mt-2 flex items-center gap-2 text-[13px]", muted)}><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Mostrar senha</label>
        )}
        {mode === "criar" && pw2 && pw !== pw2 && <p className={cx("mt-2 text-[13px]", dark ? "text-[#f3c4b8]" : "text-[#7a2e1f]")}>As senhas não são iguais.</p>}
        <button type="submit" disabled={!ready || busy} className={cx("mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] font-medium transition-opacity disabled:opacity-60", dark ? "bg-[#f7f5e8] text-[#1f2c1b]" : "bg-[#24331f] text-white")}>
          {busy ? "Aguarde…" : <>{mode === "entrar" ? "Entrar" : mode === "criar" ? "Criar conta" : "Enviar link"} <Icon name="arrowRight" size={16} /></>}
        </button>
      </form>
      {err && <p role="alert" className={cx("mt-4 rounded-xl px-4 py-3 text-[14px]", dark ? "bg-[#5a2a22]/60 text-white" : "bg-[#fbeae6] text-[#7a2e1f]")} data-testid="login-error">{err}</p>}
      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
        {mode !== "entrar" && <button className={linkCls} onClick={() => go("entrar")}>Já tenho conta</button>}
        {mode !== "criar" && <button className={linkCls} onClick={() => go("criar")}>Criar conta</button>}
        {mode !== "esqueci" && <button className={linkCls} onClick={() => go("esqueci")}>Esqueci minha senha</button>}
      </div>
    </div>
  );
}

/** Shown after an invitation, new-account or "forgot my password" link: the person picks a password. */
export function SetPasswordPage() {
  const session = loadSession();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!session) { clearPassword(); location.hash = "#/workspace"; return null; }
  const ready = pw.length >= 8 && pw === pw2;
  const save = async () => {
    if (!ready || busy) return;
    setBusy(true); setErr("");
    try { await setPassword(session, pw); location.hash = clearPassword(); location.reload(); }
    catch (e) { setErr(loginError(e)); setBusy(false); }
  };
  const pwType = show ? "text" : "password";
  return (
    <div className="portal grid min-h-dvh place-items-center bg-[#f8f6f0] px-4 py-10" data-testid="set-password">
      <div className="w-full max-w-[440px]">
        <p className="serif mb-5 text-center text-[30px] font-semibold tracking-[-0.03em]">forma<span className="text-[#8aa070]">.</span></p>
        <article className="relative overflow-hidden rounded-[28px] p-6 text-white sm:p-8" style={{ background: `radial-gradient(120% 90% at 20% 10%, #33452b 0%, ${FOREST} 60%)` }}>
          <h1 className="serif text-[28px] leading-tight">Crie sua senha</h1>
          <p className="mt-2 text-[15px] text-white/70">Para <b className="text-white">{session.email}</b>. Nas próximas vezes, é só entrar com e-mail e senha.</p>
          <form className="mt-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <input type="email" value={session.email ?? ""} autoComplete="username" readOnly hidden />
            <Field dark id="new-password" label="Nova senha (mínimo 8 caracteres)" type={pwType} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
            <Field dark id="new-password2" label="Repita a senha" type={pwType} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            <label className="mt-2 flex items-center gap-2 text-[13px] text-white/65"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Mostrar senha</label>
            {pw2 && pw !== pw2 && <p className="mt-2 text-[13px] text-[#f3c4b8]">As senhas não são iguais.</p>}
            <button type="submit" disabled={!ready || busy} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#f7f5e8] text-[15px] font-medium text-[#1f2c1b] disabled:opacity-60">{busy ? "Salvando…" : <>Salvar e continuar <Icon name="arrowRight" size={16} /></>}</button>
          </form>
          {err && <p role="alert" className="mt-4 rounded-xl bg-[#5a2a22]/60 px-4 py-3 text-[14px]">{err}</p>}
        </article>
      </div>
    </div>
  );
}

function LockedCard({ agent }: { agent: CatalogAgent }) {
  return (
    <div className="relative flex min-h-[200px] flex-col overflow-hidden rounded-[22px] border border-[#e4e1d6] bg-[#f6f5f0] p-5 sm:p-6" aria-disabled="true" data-testid={`entrance-card-${agent.id}`}>
      <AgentArt art={agent.art} className="absolute -bottom-3 -right-4 h-[118px] w-[190px] text-[#8aa070] opacity-40" />
      <div className="relative flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#f0efe8] text-ink/45"><Icon name={agent.icon as IconName} size={19} /></span>
        <AgentWord name={agent.name} className="text-[28px] leading-none text-ink/55 sm:text-[30px]" />
        <span className="ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#e4e1d6] text-ink/50" aria-label="Bloqueado"><Icon name="lock" size={15} /></span>
      </div>
      <p className="relative mt-3 max-w-[62%] text-[15px] leading-snug text-ink/45">{TAGLINE_PT[agent.id] ?? agent.tagline}</p>
      <div className="relative mt-auto pt-6"><span className="rounded-full bg-[#f0efe8] px-2.5 py-1 text-[12px] text-ink/55">{STATE_PT[agent.availability] ?? "Bloqueado"}</span></div>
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
  const box = "relative overflow-hidden rounded-[28px] p-6 text-white sm:p-8";
  const bg = { background: `radial-gradient(120% 90% at 20% 10%, #33452b 0%, ${FOREST} 60%)` };
  return (
    <div className="portal min-h-dvh bg-[#f8f6f0] text-[#1b1d1a]" data-testid="entrance">
      <header className="sticky top-0 z-40 text-white" style={{ background: FOREST }}>
        <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-3 px-4 sm:px-6 lg:h-[68px] lg:px-8">
          <a href="#/workspace" className="serif shrink-0 text-[26px] font-semibold tracking-[-0.03em] lg:text-[30px]" aria-label="forma. Workspace">forma<span className="text-[#a9bd86]">.</span></a>
          <span className="mx-1 hidden h-8 w-px bg-white/15 sm:block" />
          <span className="hidden text-[14px] text-white/70 sm:block">Workspace</span>
          <nav className="ml-auto flex items-center gap-1 text-[14.5px]">
            <a href="https://agentsbyforma.com" className="hidden rounded-xl px-4 py-2 text-white/75 hover:bg-white/6 hover:text-white sm:block">Site</a>
            {email
              ? <button onClick={out} className="rounded-xl px-4 py-2 text-white/80 hover:bg-white/6 hover:text-white" data-testid="switch-account">Sair</button>
              : <a href="#entrar" onClick={(e) => { e.preventDefault(); document.getElementById("entrance-email")?.focus(); }} className="rounded-full bg-[#f7f5e8] px-4 py-2 font-medium text-[#1f2c1b]">Entrar</a>}
          </nav>
        </div>
      </header>
      <main id="conteudo" className="mx-auto max-w-[1180px] px-4 pb-20 pt-6 sm:px-8">
        <div className="anim-rise">
          <section className="relative">
            <Wave className="absolute -top-8 right-0 hidden h-[170px] w-[520px] text-[#8aa070] opacity-70 md:block" />
            <p className="relative text-[11.5px] font-medium uppercase tracking-[0.08em] text-ink/55">Workspace</p>
            <h1 className="serif relative mt-2 text-[34px] leading-[1.05] sm:text-[48px]">{email ? "Sua conta está pronta." : "Bem-vindo à Forma."}</h1>
            <p className="relative mt-2 text-[16px] text-ink/65">{email ? "Falta só liberar um agente para você." : "Entre na área do cliente para abrir os seus agentes."}</p>
          </section>

          <section className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            {email ? (
              <article className={box} style={bg} data-testid="no-workspace">
                <AgentArt art="wave" className="absolute -bottom-10 -left-10 h-[210px] w-[520px] text-[#b5c98f] opacity-55" />
                <div className="relative">
                  <p className="text-[13px] text-white/60">Conectado como</p>
                  <p className="mt-0.5 break-all text-[18px] font-semibold">{email}</p>
                  {staff ? (
                    <>
                      <p className="mt-4 max-w-[30rem] text-[15px] text-white/75">Você é da equipe Forma. Crie e gerencie os espaços dos clientes no Forma Control.</p>
                      <a href="#/admin" className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#f7f5e8] px-6 py-3.5 text-[15px] font-medium text-[#1f2c1b]">Abrir Forma Control <Icon name="arrowRight" size={17} /></a>
                    </>
                  ) : (
                    <>
                      <p className="mt-4 max-w-[30rem] text-[15px] text-white/75">Este e-mail ainda não tem nenhum agente liberado. Se a sua empresa já contratou a Forma, peça para incluírem este e-mail. Se ainda não, fale com a gente.</p>
                      <div className="mt-6 flex flex-wrap gap-2">
                        <a href={CONTACT} className="inline-flex items-center gap-2 rounded-full bg-[#f7f5e8] px-6 py-3.5 text-[15px] font-medium text-[#1f2c1b]">Falar com a Forma <Icon name="arrowRight" size={17} /></a>
                        <button onClick={out} className="rounded-full border border-white/25 px-6 py-3.5 text-[15px] text-white/85">Entrar com outro e-mail</button>
                      </div>
                    </>
                  )}
                </div>
              </article>
            ) : (
              <article className={box} style={bg}>
                <AgentArt art="wave" className="absolute -bottom-10 -left-10 h-[210px] w-[520px] text-[#b5c98f] opacity-55" />
                <div className="relative"><SignInCard dark bare initialNotice={notice} /></div>
              </article>
            )}
            <article className="relative flex flex-col rounded-[28px] border border-[#e4e1d6] bg-[#fcfbf7] p-6 sm:p-7">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#e8eedb] text-[#3b5a2a]"><Icon name="sparkle" size={19} /></span>
                <span className="text-[15px] font-medium">Como funciona</span>
              </div>
              <ol className="mt-5 space-y-4 text-[14.5px] leading-relaxed text-ink/70">
                {["Entre com seu e-mail e senha. Primeiro acesso? Toque em “Criar conta” ou use o link do convite.", "A Forma libera para a sua empresa os agentes contratados.", "Os agentes liberados aparecem abertos; os outros ficam com cadeado."].map((x, i) => (
                  <li key={i} className="flex gap-3"><span className="serif grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#f0efe8] text-[15px] text-[#2f4a22]">{i + 1}</span><span>{x}</span></li>
                ))}
              </ol>
            </article>
          </section>

          <section className="mt-14" aria-labelledby="agentes">
            <h2 id="agentes" className="serif text-[30px] leading-tight sm:text-[40px]">Agentes Forma</h2>
            <p className="mt-1 text-[15px] text-ink/60">{email ? "Quando um agente for liberado para você, ele aparece aberto aqui." : "Entre para abrir os agentes liberados para a sua empresa."}</p>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{agents.map((a) => <LockedCard key={a.id} agent={a} />)}</div>
          </section>
        </div>
      </main>
      <footer className="border-t border-[#e4e1d6]">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-6 text-[14px] sm:px-8">
          <span className="serif text-[24px]">forma<span className="text-[#8aa070]">.</span></span>
          <span className="ml-auto flex gap-5">
            <a href="mailto:contato@agentsbyforma.com?subject=Ajuda%20com%20o%20Forma%20Workspace" className="flex items-center gap-2 text-ink/70 hover:text-ink"><Icon name="help" size={17} /> Ajuda</a>
            <a href="https://agentsbyforma.com" className="text-ink/70 hover:text-ink">agentsbyforma.com</a>
          </span>
        </div>
      </footer>
    </div>
  );
}
