// Forma authentication: one reusable AuthLayout and the functional screens built on it.
//   AuthFlow         — sign in · create account · forgot password · "check your e-mail" (with resend cooldown)
//   ResetPasswordPage— after a recovery link: create a new password
//   InvitePage       — after an invitation link: company (verified server-side) + name + password → accept
//   PendingAccess    — signed in, but no workspace/agent activated yet (no product catalog)
// Backend is unchanged in spirit: Supabase Auth (password grant, signup, recover, resend, update user) and the
// existing RPCs. Entitlements, tenant isolation and admin rules stay in the database; nothing here grants access.
import { useEffect, useId, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import type { Lang } from "../../portal/types";
import { Api, loadSession, resendSignup, saveSession, sendPasswordReset, setPassword, signInWithPassword, signOut, signUp, type Session } from "../../real/supabase";
import { clearPassword, rememberReturn } from "../../real/return-to";
import { Icon } from "../icons";
import { cx } from "../ui";
import { Wave } from "../portal/art";
import { authError, useAuthLang, type AuthT } from "./i18n";

export const NOTICE_KEY = "forma-login-notice";
export const NOTICE_LINK = "link";
const SUPPORT = "mailto:zylberberg.a@gmail.com?subject=Ajuda%20com%20o%20acesso%20%C3%A0%20Forma";
const CONTACT = "https://agentsbyforma.com/contact";

/** Reads (once) what a failed e-mail link left behind (old, used or expired link). */
export function takeNotice(): string {
  try { const n = sessionStorage.getItem(NOTICE_KEY) ?? ""; sessionStorage.removeItem(NOTICE_KEY); return n; } catch { return ""; }
}

const isEmail = (v: string) => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(v.trim());
const pwRules = (pw: string) => ({ len: pw.length >= 8, mix: /[A-Za-zÀ-ÿ]/.test(pw) && /\d/.test(pw) });
const pwOk = (pw: string) => { const r = pwRules(pw); return r.len && r.mix; };
const redirect = () => `${location.origin}/`;
const wide = () => typeof matchMedia !== "undefined" && matchMedia("(min-width: 1024px)").matches;

// ───────────── layout ─────────────
const SITE_URL = "https://agentsbyforma.com";
function Logo({ className }: { className?: string }) {
  return <a href={SITE_URL} aria-label="Forma" data-testid="auth-logo" className={cx("serif font-semibold tracking-[-0.035em] text-[#0E1014] hover:opacity-80", className)}>forma<span className="text-[#8F98FF]">.</span></a>;
}

function LangSwitch({ lang, setLang, t, dark }: { lang: Lang; setLang: (l: Lang) => void; t: AuthT; dark?: boolean }) {
  const next: Lang = lang === "pt-BR" ? "en" : "pt-BR";
  return (
    <button type="button" onClick={() => setLang(next)} aria-label={`${t("lang.label")}: ${lang === "pt-BR" ? "Português" : "English"}`} data-testid="lang"
      className={cx("inline-flex h-11 items-center gap-2 rounded-full px-3 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8F98FF]", dark ? "text-white/85 hover:bg-white/10 hover:text-white" : "text-ink/75 hover:bg-black/[0.04] hover:text-ink")}>
      <Icon name="globe" size={18} /> {lang === "pt-BR" ? "PT" : "EN"}
    </button>
  );
}

export function AuthLayout({ children, lang, setLang, t }: { children: ReactNode; lang: Lang; setLang: (l: Lang) => void; t: AuthT }) {
  return (
    <div className="portal relative min-h-dvh overflow-x-hidden bg-[#f6f4ee] text-[#0E1014] lg:grid lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]" data-testid="auth">
      {/* Desktop artwork: flows behind both columns, never over the form */}
      <div className="pointer-events-none absolute inset-0 hidden overflow-hidden lg:block" aria-hidden="true">
        <Wave className="absolute -top-[24%] -left-[14%] h-[60%] w-[96%] rotate-[172deg] text-[#A8AFFF] opacity-35" n={32} />
        <Wave className="absolute -bottom-[14%] -left-[8%] h-[66%] w-[72%] -rotate-[10deg] text-[#8F98FF] opacity-80" n={40} />
      </div>
      {/* Desktop: brand column */}
      <aside className="relative hidden lg:flex lg:flex-col lg:justify-between lg:items-start lg:p-12 xl:p-16">
        <Logo className="relative text-[44px] leading-none" />
        <div className="relative max-w-[30rem] pb-[16vh]" aria-hidden="true">
          <p className="serif text-[46px] font-normal leading-[1.08] tracking-[-0.025em] xl:text-[54px]">{t("brand.headline")}</p>
          <span className="mt-8 block h-[2px] w-16 rounded-full bg-[#b7c99a]" />
        </div>
      </aside>

      {/* Form column (mobile: the whole page) */}
      <main className="relative flex min-h-dvh flex-col px-6 pb-[max(24px,env(safe-area-inset-bottom))] lg:items-center lg:justify-center lg:px-10 lg:py-12">
        <header className="flex items-center justify-between pt-[max(14px,env(safe-area-inset-top))] lg:absolute lg:right-8 lg:top-6 lg:pt-0">
          <Logo className="text-[34px] leading-none lg:hidden" />
          <LangSwitch lang={lang} setLang={setLang} t={t} />
        </header>
        <div className="pointer-events-none -mx-6 h-[96px] overflow-hidden sm:h-[124px] lg:hidden" aria-hidden="true" style={{ maskImage: "linear-gradient(to bottom, #000 55%, transparent)", WebkitMaskImage: "linear-gradient(to bottom, #000 55%, transparent)" }}>
          <Wave className="-mt-[22px] h-[150px] w-[112%] -translate-x-[4%] text-[#8F98FF] opacity-80 sm:-mt-[30px] sm:h-[190px]" n={32} />
        </div>
        <section className="w-full pt-2 sm:mx-auto sm:max-w-[460px] lg:rounded-[28px] lg:border lg:border-[#e7e4da] lg:bg-[#fbfaf7] lg:p-10 lg:pt-10 lg:shadow-[0_1px_0_rgb(255_255_255/.6)_inset]">
          {children}
        </section>
      </main>
    </div>
  );
}

/** Invitation / new-password screens: dark welcome with the team photo, title above a cream card. */
function TeamLayout({ title, sub, children, lang, setLang, t }: { title: string; sub?: ReactNode; children: ReactNode; lang: Lang; setLang: (l: Lang) => void; t: AuthT }) {
  return (
    <div className="portal relative min-h-dvh overflow-x-hidden bg-[#131316] text-white" data-testid="auth" data-layout="team">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[210px] sm:h-[300px] lg:h-[360px]" aria-hidden="true"
        style={{ backgroundImage: "url(/team-welcome.webp)", backgroundSize: "cover", backgroundPosition: "center top", maskImage: "linear-gradient(to bottom, #000 62%, transparent)", WebkitMaskImage: "linear-gradient(to bottom, #000 62%, transparent)" }} />
      <div className="pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" style={{ backgroundImage: "radial-gradient(rgba(255,255,255,.18) 1px, transparent 1px)", backgroundSize: "6px 6px", maskImage: "radial-gradient(ellipse at 50% 0%, transparent 35%, #000 80%)", WebkitMaskImage: "radial-gradient(ellipse at 50% 0%, transparent 35%, #000 80%)" }} />
      <header className="relative flex justify-end px-4 pt-[max(12px,env(safe-area-inset-top))]">
        <LangSwitch dark lang={lang} setLang={setLang} t={t} />
      </header>
      <main className="relative mx-auto flex w-full max-w-[520px] flex-col items-center px-5 pb-[max(32px,env(safe-area-inset-bottom))] pt-[120px] text-center sm:pt-[190px] lg:pt-[240px]">
        <a href={SITE_URL} aria-label="Forma" data-testid="auth-logo" className="text-[44px] font-semibold leading-none tracking-[-0.045em] hover:opacity-80 sm:text-[52px]">forma<span className="text-[#8F98FF]">.</span></a>
        <h1 className="mt-4 text-[34px] font-semibold leading-[1.05] tracking-[-0.035em] outline-none sm:text-[44px]" tabIndex={-1} data-autofocus-heading>{title}</h1>
        {sub && <p className="mt-3 max-w-[460px] text-[16px] leading-relaxed text-white/80">{sub}</p>}
        <section className="mt-7 w-full rounded-[22px] bg-[#F1EEE7] p-6 text-left text-[#0E1014] shadow-[0_30px_80px_rgba(0,0,0,.45)] sm:p-8">{children}</section>
        <p className="mt-6 flex items-center gap-2 text-[13.5px] text-white/55"><Icon name="lock" size={15} /> {t("foot.secure")}</p>
      </main>
    </div>
  );
}

function Heading({ title, sub, center = true, icon }: { title: string; sub?: ReactNode; center?: boolean; icon?: ReactNode }) {
  return (
    <div className={cx(center && "lg:text-center")}>
      {icon}
      <h1 className="serif text-[34px] leading-[1.06] outline-none sm:text-[38px] lg:text-[40px]" tabIndex={-1} data-autofocus-heading>{title}</h1>
      {sub && <p className="mt-2.5 text-[16px] leading-relaxed text-ink/60">{sub}</p>}
    </div>
  );
}

function Alert({ children, tone = "bad" }: { children: ReactNode; tone?: "bad" | "ok" }) {
  return <p role={tone === "bad" ? "alert" : "status"} className={cx("mt-5 rounded-2xl px-4 py-3 text-[14.5px] leading-snug", tone === "bad" ? "bg-[#f8e7e2] text-[#7a2e1f]" : "bg-[#eaf0dd] text-[#2B35C2]")} data-testid={tone === "bad" ? "auth-error" : "auth-ok"}>{children}</p>;
}

type FieldProps = { label: string; error?: string; aside?: ReactNode; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>;
function Field({ label, error, aside, hint, id, className, ...rest }: FieldProps) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <div className={cx("mt-4 first:mt-0", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={fid} className="text-[14px] font-medium text-ink/85">{label}</label>
        {aside}
      </div>
      <input id={fid} aria-invalid={error ? true : undefined} aria-describedby={error ? `${fid}-err` : undefined} {...rest}
        onFocus={(e) => { rest.onFocus?.(e); const el = e.currentTarget; if (!wide()) setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 250); }}
        className={cx("mt-2 h-[52px] w-full rounded-[14px] border bg-white px-4 text-[16px] text-ink outline-none transition-[border-color,box-shadow] placeholder:text-ink/35 focus:border-[#5A66F0] focus:ring-4 focus:ring-[#C3C9FF]/30 read-only:bg-[#f3f1ea] read-only:text-ink/70",
          error ? "border-[#c0573f]" : "border-[#d9d6cb]")} />
      {error && <p id={`${fid}-err`} className="mt-1.5 text-[13px] text-[#9a3a26]">{error}</p>}
      {hint}
    </div>
  );
}

function PasswordField({ t, ...props }: FieldProps & { t: AuthT }) {
  const [show, setShow] = useState(false);
  const auto = useId();
  const fid = props.id ?? auto;
  return (
    <div className={cx("mt-4", props.className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={fid} className="text-[14px] font-medium text-ink/85">{props.label}</label>
        {props.aside}
      </div>
      <div className="relative mt-2">
        <input {...props} id={fid} type={show ? "text" : "password"} aria-invalid={props.error ? true : undefined} aria-describedby={props.error ? `${fid}-err` : undefined}
          onFocus={(e) => { const el = e.currentTarget; if (!wide()) setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 250); }}
          className={cx("h-[52px] w-full rounded-[14px] border bg-white pl-4 pr-14 text-[16px] text-ink outline-none transition-[border-color,box-shadow] placeholder:text-ink/35 focus:border-[#5A66F0] focus:ring-4 focus:ring-[#C3C9FF]/30",
            props.error ? "border-[#c0573f]" : "border-[#d9d6cb]")} />
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? t("pw.hide") : t("pw.show")} aria-pressed={show} aria-controls={fid} data-testid={`${fid}-toggle`}
          className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-xl text-ink/55 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8F98FF]">
          <Icon name={show ? "eyeOff" : "eye"} size={20} />
        </button>
      </div>
      {props.error && <p id={`${fid}-err`} className="mt-1.5 text-[13px] text-[#9a3a26]">{props.error}</p>}
      {props.hint}
    </div>
  );
}

function Rules({ pw, confirm, t }: { pw: string; confirm?: string; t: AuthT }) {
  const r = pwRules(pw);
  const items: [boolean, string][] = [[r.len, t("pw.len")], [r.mix, t("pw.mix")]];
  if (confirm !== undefined) items.push([pw.length > 0 && pw === confirm, t("pw.match")]);
  return (
    <ul className="mt-2.5 grid gap-1 text-[13px]" aria-label={t("pw.rules")} data-testid="pw-rules">
      {items.map(([ok, label]) => (
        <li key={label} className={cx("flex items-center gap-2", ok ? "text-[#3F4CF2]" : "text-ink/50")} data-ok={ok}>
          <span className={cx("grid h-4 w-4 place-items-center rounded-full", ok ? "bg-[#dfe8cc]" : "border border-[#d9d6cb]")}>{ok && <Icon name="check" size={11} />}</span>{label}
        </li>
      ))}
    </ul>
  );
}

function Primary({ busy, children, t, ...rest }: { busy?: boolean; children: ReactNode; t: AuthT } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} aria-busy={busy || undefined} data-testid="auth-submit"
      className={cx("mt-6 flex h-[54px] w-full items-center justify-center gap-2.5 rounded-full text-[16px] font-medium text-white transition-[background-color,opacity,transform] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#C3C9FF]/50 active:scale-[.99] disabled:cursor-not-allowed",
        busy ? "bg-[#2c3d25]" : "bg-[#1B1E25] hover:bg-[#1b2817]")}>
      {busy ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden="true" />{t("busy")}</> : <>{children} <Icon name="arrowRight" size={17} /></>}
    </button>
  );
}

const linkCls = "font-medium text-[#2B35C2] underline decoration-[#b7c99a] decoration-[1.5px] underline-offset-[5px] hover:decoration-[#2B35C2] focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8F98FF]";
function TextLink({ onClick, href, children, testid }: { onClick?: () => void; href?: string; children: ReactNode; testid?: string }) {
  return href
    ? <a href={href} className={linkCls} data-testid={testid}>{children}</a>
    : <button type="button" onClick={onClick} className={cx(linkCls, "inline-flex min-h-[44px] items-center")} data-testid={testid}>{children}</button>;
}

function Foot({ t }: { t: AuthT }) {
  return (
    <div className="mt-7 border-t border-[#e4e1d6] pt-5 text-center text-[14px] text-ink/60">
      <p className="flex items-center justify-center gap-2"><Icon name="lock" size={16} /> {t("foot.secure")}</p>
      <p className="mt-2">{t("foot.help")} <a href={SUPPORT} className={linkCls}>{t("foot.contact")}</a></p>
    </div>
  );
}

/** Moves focus to the new heading when the screen changes (not on first render), for screen readers and keyboards. */
function useFocusHeading(dep: unknown) {
  const prev = useRef(dep);
  useEffect(() => {
    if (prev.current === dep) return;
    prev.current = dep;
    (document.querySelector("[data-autofocus-heading]") as HTMLElement | null)?.focus({ preventScroll: true });
  }, [dep]);
}

// ───────────── sign in · create account · forgot · check e-mail ─────────────
type Screen = { name: "login" } | { name: "signup" } | { name: "forgot" } | { name: "sent"; kind: "signup" | "recovery"; email: string; wait?: number };

export function AuthFlow({ notice, control }: { notice?: string; control?: boolean }) {
  const [lang, setLang, t] = useAuthLang();
  const [screen, setScreen] = useState<Screen>({ name: "login" });
  const [email, setEmail] = useState("");
  const [err, setErr] = useState(notice === NOTICE_LINK ? t("err.link") : notice ?? "");
  useFocusHeading(screen.name);
  const go = (s: Screen) => { setErr(""); setScreen(s); };
  return (
    <AuthLayout lang={lang} setLang={setLang} t={t}>
      {screen.name === "login" && <Login t={t} email={email} setEmail={setEmail} err={err} setErr={setErr} go={go} control={control} />}
      {screen.name === "signup" && <Signup t={t} email={email} setEmail={setEmail} go={go} />}
      {screen.name === "forgot" && <Forgot t={t} email={email} setEmail={setEmail} go={go} />}
      {screen.name === "sent" && <Sent t={t} screen={screen} go={go} />}
    </AuthLayout>
  );
}

type Go = (s: Screen) => void;

function Login({ t, email, setEmail, err, setErr, go, control }: { t: AuthT; email: string; setEmail: (v: string) => void; err: string; setErr: (v: string) => void; go: Go; control?: boolean }) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState<{ email?: boolean; pw?: boolean }>({});
  const emailErr = touched.email && !email.trim() ? t("err.required") : touched.email && !isEmail(email) ? t("err.email") : "";
  const pwErr = touched.pw && !pw ? t("err.required") : "";
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched({ email: true, pw: true });
    if (!isEmail(email) || !pw || busy) return;
    setBusy(true); setErr("");
    try { rememberReturn(location.hash); saveSession(await signInWithPassword(email, pw)); location.reload(); }
    catch (x) { setErr(authError(x, t).message); setBusy(false); }
  };
  return (
    <form onSubmit={submit} noValidate data-testid="screen-login">
      <Heading title={t("login.title")} sub={<><span className="lg:hidden">{control ? t("login.subControl") : t("login.sub")}</span><span className="hidden lg:inline">{control ? t("login.subControl") : t("login.subDesk")}</span></>} />
      <div className="mt-7">
        <Field label={t("field.email")} id="auth-email" type="email" name="email" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} autoFocus={wide()}
          placeholder={t("field.emailPh")} value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => setTouched((s) => ({ ...s, email: true }))} error={emailErr} />
        <PasswordField t={t} label={t("field.password")} id="auth-password" name="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)}
          onBlur={() => setTouched((s) => ({ ...s, pw: true }))} error={pwErr}
          aside={<button type="button" onClick={() => go({ name: "forgot" })} className={cx(linkCls, "text-[14px]")} data-testid="go-forgot">{t("forgot.link")}</button>} />
      </div>
      {err && <Alert>{err}</Alert>}
      <Primary t={t} type="submit" busy={busy} disabled={busy}>{control ? t("login.ctaControl") : t("login.cta")}</Primary>
      {!control && <p className="mt-3 text-center text-[15px] text-ink/65">{t("login.first")} <TextLink onClick={() => go({ name: "signup" })} testid="go-signup">{t("login.create")}</TextLink></p>}
      <Foot t={t} />
    </form>
  );
}

function Signup({ t, email, setEmail, go }: { t: AuthT; email: string; setEmail: (v: string) => void; go: Go }) {
  const [name, setName] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const errs = {
    name: touched.name && !name.trim() ? t("err.required") : "",
    email: touched.email && !isEmail(email) ? (email.trim() ? t("err.email") : t("err.required")) : "",
    pw: touched.pw && !pwOk(pw) ? t("err.password") : "",
  };
  const valid = name.trim() && isEmail(email) && pwOk(pw);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched({ name: true, email: true, pw: true });
    if (!valid || busy) return;
    setBusy(true); setErr("");
    try {
      rememberReturn(location.hash);
      const s = await signUp(email, pw, redirect(), { full_name: name.trim() });
      if (s) { saveSession(s); location.reload(); return; }
      go({ name: "sent", kind: "signup", email: email.trim().toLowerCase(), wait: 60 });
    } catch (x) { setErr(authError(x, t).message); setBusy(false); }
  };
  return (
    <form onSubmit={submit} noValidate data-testid="screen-signup">
      <Heading title={t("signup.title")} sub={t("signup.sub")} />
      <div className="mt-7">
        <Field label={t("field.name")} id="auth-name" name="name" autoComplete="name" placeholder={t("field.namePh")} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setTouched((s) => ({ ...s, name: true }))} error={errs.name} />
        <Field label={t("field.email")} id="auth-email" type="email" name="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} placeholder={t("field.emailPh")} value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => setTouched((s) => ({ ...s, email: true }))} error={errs.email} />
        <PasswordField t={t} label={t("field.password")} id="auth-new-password" name="new-password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} onBlur={() => setTouched((s) => ({ ...s, pw: true }))} error={errs.pw} hint={<Rules pw={pw} t={t} />} />
      </div>
      {err && <Alert>{err}</Alert>}
      <Primary t={t} type="submit" busy={busy} disabled={busy}>{t("signup.cta")}</Primary>
      <p className="mt-3 text-center text-[15px] text-ink/65">{t("signup.have")} <TextLink onClick={() => go({ name: "login" })} testid="go-login">{t("signup.login")}</TextLink></p>
    </form>
  );
}

function Forgot({ t, email, setEmail, go }: { t: AuthT; email: string; setEmail: (v: string) => void; go: Go }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [touched, setTouched] = useState(false);
  const emailErr = touched && !isEmail(email) ? (email.trim() ? t("err.email") : t("err.required")) : "";
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!isEmail(email) || busy) return;
    setBusy(true); setErr("");
    try { rememberReturn(location.hash); await sendPasswordReset(email, redirect()); go({ name: "sent", kind: "recovery", email: email.trim().toLowerCase(), wait: 60 }); }
    catch (x) { setErr(authError(x, t).message); setBusy(false); }
  };
  return (
    <form onSubmit={submit} noValidate data-testid="screen-forgot">
      <Heading title={t("forgot.title")} sub={t("forgot.sub")} />
      <div className="mt-7">
        <Field label={t("field.email")} id="auth-email" type="email" name="email" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} placeholder={t("field.emailPh")} value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => setTouched(true)} error={emailErr} />
      </div>
      {err && <Alert>{err}</Alert>}
      <Primary t={t} type="submit" busy={busy} disabled={busy}>{t("forgot.cta")}</Primary>
      <p className="mt-3 text-center text-[15px]"><TextLink onClick={() => go({ name: "login" })} testid="go-login">{t("back.login")}</TextLink></p>
    </form>
  );
}

function useCountdown(initial = 0): [number, (s: number) => void] {
  const [left, setLeft] = useState(initial);
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);
  return [left, setLeft];
}

function Sent({ t, screen, go }: { t: AuthT; screen: Extract<Screen, { name: "sent" }>; go: Go }) {
  const [left, setLeft] = useCountdown(screen.wait ?? 60);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const resend = async () => {
    if (left > 0 || busy) return;
    setBusy(true); setMsg(null);
    try {
      if (screen.kind === "signup") await resendSignup(screen.email, redirect()); else await sendPasswordReset(screen.email, redirect());
      setMsg({ tone: "ok", text: t("sent.resent") }); setLeft(60);
    } catch (x) { const e = authError(x, t); setMsg({ tone: "bad", text: e.message }); setLeft(e.wait ?? 60); }
    finally { setBusy(false); }
  };
  const envelope = <span className="mb-5 grid h-14 w-14 place-items-center rounded-2xl border border-[#e4e1d6] bg-white text-[#3F4CF2] lg:mx-auto"><Icon name="mail" size={26} /></span>;
  return (
    <div data-testid="screen-sent" aria-live="polite">
      <Heading icon={envelope} title={t("sent.title")} sub={screen.kind === "signup" ? t("sent.signup", { email: screen.email }) : t("sent.recovery", { email: screen.email })} />
      <ol className="mt-6 grid gap-3 text-[15px] text-ink/75">
        {[t("sent.step1"), screen.kind === "signup" ? t("sent.step2Signup") : t("sent.step2Recovery"), t("sent.step3")].map((s, i) => (
          <li key={i} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#ecefe3] text-[12.5px] font-semibold text-[#2B35C2]">{i + 1}</span><span>{s}</span></li>
        ))}
      </ol>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <button type="button" onClick={resend} disabled={left > 0 || busy} data-testid="resend"
        className="mt-6 flex h-[54px] w-full items-center justify-center rounded-full border border-[#cfd6c0] bg-white text-[16px] font-medium text-[#1B1E25] transition-colors hover:bg-[#f3f5ec] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#C3C9FF]/50 disabled:cursor-not-allowed disabled:text-ink/40">
        {busy ? t("busy") : left > 0 ? t("sent.resendIn", { s: left }) : t("sent.resend")}
      </button>
      <p className="mt-3 text-center text-[15px]"><TextLink onClick={() => go({ name: "login" })} testid="go-login">{t("back.login")}</TextLink></p>
    </div>
  );
}

// ───────────── after an e-mail link ─────────────
function NewPasswordForm({ t, session, cta, withName, onDone }: { t: AuthT; session: Session; cta: string; withName?: boolean; onDone: () => Promise<void> | void }) {
  const [name, setName] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const valid = pwOk(pw) && pw === pw2 && (!withName || name.trim());
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched({ name: true, pw: true, pw2: true });
    if (!valid || busy) return;
    setBusy(true); setErr("");
    try { await setPassword(session, pw, withName ? { full_name: name.trim() } : undefined); await onDone(); }
    catch (x) { setErr(authError(x, t).message); setBusy(false); }
  };
  return (
    <form onSubmit={submit} noValidate>
      <input type="email" name="email" autoComplete="username" value={session.email ?? ""} readOnly hidden />
      {withName && <Field label={t("field.name")} id="auth-name" name="name" autoComplete="name" placeholder={t("field.namePh")} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setTouched((s) => ({ ...s, name: true }))} error={touched.name && !name.trim() ? t("err.required") : ""} />}
      {withName && <Field label={t("field.email")} id="auth-email-ro" value={session.email ?? ""} readOnly />}
      <PasswordField t={t} label={withName ? t("field.password") : t("field.newPassword")} id="auth-new-password" name="new-password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} onBlur={() => setTouched((s) => ({ ...s, pw: true }))} error={touched.pw && !pwOk(pw) ? t("err.password") : ""} />
      <PasswordField t={t} label={t("field.confirm")} id="auth-confirm-password" name="confirm-password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} onBlur={() => setTouched((s) => ({ ...s, pw2: true }))} error={touched.pw2 && pw2 && pw !== pw2 ? t("err.confirm") : ""} hint={<Rules pw={pw} confirm={pw2} t={t} />} />
      {err && <Alert>{err}</Alert>}
      <Primary t={t} type="submit" busy={busy} disabled={busy}>{cta}</Primary>
    </form>
  );
}

function leaveTo(hash: string) { location.hash = hash; location.reload(); }

/** Recovery link: create a new password, then continue to where the person was going. */
export function ResetPasswordPage() {
  const [lang, setLang, t] = useAuthLang();
  const session = loadSession();
  if (!session) { clearPassword(); location.hash = "#/workspace"; return null; }
  return (
    <TeamLayout lang={lang} setLang={setLang} t={t} title={t("reset.title")} sub={t("reset.sub", { email: session.email ?? "" })}>
      <div data-testid="screen-reset">
        <NewPasswordForm t={t} session={session} cta={t("reset.cta")} onDone={() => leaveTo(clearPassword())} />
      </div>
    </TeamLayout>
  );
}

/** Invitation link: show the inviting company (verified by the database), set name + password, accept. */
export function InvitePage() {
  const [lang, setLang, t] = useAuthLang();
  const session = loadSession();
  const [invites, setInvites] = useState<{ workspace_name: string }[] | null>(null);
  const [failed, setFailed] = useState(false);
  const api = useRef(session ? new Api(session, () => {}) : null);
  useEffect(() => {
    api.current?.rpc<{ workspace_name: string }[]>("my_pending_invites").then((r) => setInvites(r ?? [])).catch(() => { setFailed(true); setInvites([]); });
  }, []);
  if (!session) { clearPassword(); location.hash = "#/workspace"; return null; }
  const company = invites?.[0]?.workspace_name;
  const ready = invites !== null && (invites.length > 0 || failed);
  const gone = invites !== null && !ready;
  const title = gone ? t("invite.gone") : t("invite.welcome");
  const sub = invites === null ? undefined : gone ? t("invite.goneSub") : <>{company ? <span data-testid="invite-company">{t("invite.company", { company })}</span> : t("invite.generic")} {t("invite.sub")}</>;
  return (
    <TeamLayout lang={lang} setLang={setLang} t={t} title={title} sub={sub}>
      <div data-testid="screen-invite">
        {invites === null ? (
          <div className="grid place-items-center py-12"><span className="h-6 w-6 animate-spin rounded-full border-2 border-ink/15 border-t-[#2B35C2]" role="status" aria-label={t("busy")} /></div>
        ) : ready ? (
          <NewPasswordForm t={t} session={session} withName cta={t("invite.cta")} onDone={async () => {
            await api.current?.rpc("accept_my_invites").catch(() => 0);
            clearPassword(); leaveTo("#/workspace");
          }} />
        ) : (
          <div data-testid="invite-gone">
            <Primary t={t} type="button" onClick={() => { clearPassword(); leaveTo("#/workspace"); }}>{t("invite.goWorkspace")}</Primary>
          </div>
        )}
      </div>
    </TeamLayout>
  );
}

/** Signed in, but nothing activated for this account yet. No product catalog here. */
export function PendingAccess({ email, staff }: { email?: string; staff?: boolean }) {
  const [lang, setLang, t] = useAuthLang();
  const out = async () => { const s = loadSession(); if (s) await signOut(s); location.hash = "#/workspace"; location.reload(); };
  return (
    <AuthLayout lang={lang} setLang={setLang} t={t}>
      <div data-testid="screen-pending">
        <Heading title={t("pending.title")} sub={staff ? t("pending.staff") : t("pending.sub")} />
        <p className="mt-5 flex items-center gap-2 rounded-2xl border border-[#e4e1d6] bg-white px-4 py-3 text-[14.5px] text-ink/70 lg:justify-center"><Icon name="user" size={17} /> <span className="min-w-0 break-all">{t("pending.signedAs", { email: email ?? "" })}</span></p>
        {staff
          ? <a href="#/admin" className="mt-6 flex h-[54px] w-full items-center justify-center gap-2.5 rounded-full bg-[#1B1E25] text-[16px] font-medium text-white hover:bg-[#1b2817] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#C3C9FF]/50">{t("pending.openControl")} <Icon name="arrowRight" size={17} /></a>
          : <a href={CONTACT} className="mt-6 flex h-[54px] w-full items-center justify-center gap-2.5 rounded-full bg-[#1B1E25] text-[16px] font-medium text-white hover:bg-[#1b2817] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#C3C9FF]/50" data-testid="pending-contact">{t("pending.contact")} <Icon name="arrowRight" size={17} /></a>}
        <button type="button" onClick={out} data-testid="switch-account" className="mt-3 flex h-[54px] w-full items-center justify-center rounded-full border border-[#cfd6c0] bg-white text-[16px] font-medium text-[#1B1E25] hover:bg-[#f3f5ec] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#C3C9FF]/50">{t("pending.other")}</button>
        <Foot t={t} />
      </div>
    </AuthLayout>
  );
}

