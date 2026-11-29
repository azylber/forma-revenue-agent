// Strings for the authentication screens (pt-BR and en). Shares the language choice with Forma Workspace
// (same localStorage key), so a person who switches language here keeps it after signing in.
import { useState } from "react";
import type { Lang } from "../../portal/types";

const LANG_KEY = "forma-portal-lang";

const ptBR = {
  "brand.headline": "Seus agentes estão esperando por você.",
  "lang.label": "Idioma",
  "login.title": "Bem-vindo de volta.",
  "login.sub": "Seus agentes estão esperando por você.",
  "login.subDesk": "Acesse seu workspace e continue de onde parou.",
  "login.subControl": "Entre para abrir o Forma Control.",
  "login.cta": "Entrar no workspace",
  "login.ctaControl": "Entrar no Control",
  "login.first": "Primeiro acesso?",
  "login.create": "Criar conta",
  "field.name": "Nome completo",
  "field.email": "E-mail profissional",
  "field.password": "Senha",
  "field.newPassword": "Nova senha",
  "field.confirm": "Confirme a senha",
  "field.emailPh": "voce@empresa.com.br",
  "field.namePh": "Seu nome",
  "pw.show": "Mostrar senha",
  "pw.hide": "Ocultar senha",
  "pw.rules": "A senha precisa ter:",
  "pw.len": "Pelo menos 8 caracteres",
  "pw.mix": "Letras e números",
  "pw.match": "As senhas são iguais",
  "forgot.link": "Esqueci minha senha",
  "forgot.title": "Recupere sua senha.",
  "forgot.sub": "Digite o e-mail da sua conta. Se ele estiver cadastrado, enviamos um link para você criar uma nova senha.",
  "forgot.cta": "Enviar link de recuperação",
  "back.login": "Voltar para o login",
  "signup.title": "Crie sua conta.",
  "signup.sub": "Use o e-mail da sua empresa. O acesso aos agentes é liberado pela Forma ou por um convite.",
  "signup.cta": "Criar conta",
  "signup.have": "Já tem conta?",
  "signup.login": "Entrar",
  "sent.title": "Confira seu e-mail.",
  "sent.signup": "Enviamos um link de confirmação para {email}.",
  "sent.recovery": "Se houver uma conta com {email}, você vai receber um link para criar uma nova senha.",
  "sent.step1": "Abra o e-mail mais recente da Forma.",
  "sent.step2Signup": "Toque no link para confirmar sua conta.",
  "sent.step2Recovery": "Toque no link e crie sua nova senha.",
  "sent.step3": "Não chegou em alguns minutos? Veja o spam ou a aba Promoções.",
  "sent.resend": "Reenviar e-mail",
  "sent.resendIn": "Reenviar em {s}s",
  "sent.resent": "Enviamos de novo. Use o e-mail mais recente.",
  "reset.title": "Crie uma nova senha.",
  "reset.sub": "Para {email}. Depois é só entrar com e-mail e senha.",
  "reset.cta": "Salvar nova senha",
  "invite.title": "Você foi convidado.",
  "invite.welcome": "Bem-vindo à Forma",
  "invite.company": "{company} convidou você para usar os agentes da Forma.",
  "invite.generic": "Você recebeu um convite para usar os agentes da Forma.",
  "invite.sub": "Crie sua senha para aceitar. Nas próximas vezes, é só entrar com e-mail e senha.",
  "invite.cta": "Aceitar convite",
  "invite.gone": "Este convite expirou ou já foi usado.",
  "invite.goneSub": "Se você já aceitou, é só seguir para o workspace. Se não, peça um novo convite a quem convidou você.",
  "invite.goWorkspace": "Ir para o workspace",
  "pending.title": "Sua conta está pronta.",
  "pending.signedAs": "Conectado como {email}",
  "pending.sub": "Ainda não há um workspace ou agente ativado para este e-mail. Se a sua empresa já usa a Forma, peça ao administrador para convidar este e-mail. Se ainda não, fale com a gente.",
  "pending.staff": "Você é da equipe Forma. Crie e gerencie os workspaces dos clientes no Forma Control.",
  "pending.openControl": "Abrir Forma Control",
  "pending.contact": "Falar com a Forma",
  "pending.other": "Entrar com outro e-mail",
  "foot.secure": "Ambiente seguro e privado",
  "foot.help": "Precisa de ajuda?",
  "foot.contact": "Fale com a Forma.",
  "busy": "Aguarde…",
  "err.required": "Preencha este campo.",
  "err.email": "Digite um e-mail válido, como voce@empresa.com.br.",
  "err.password": "A senha não atende aos requisitos.",
  "err.confirm": "As senhas não são iguais.",
  "err.credentials": "E-mail ou senha incorretos. Ainda não tem senha? Use “Esqueci minha senha”.",
  "err.unconfirmed": "Falta confirmar seu e-mail. Abra o link que enviamos quando você criou a conta.",
  "err.exists": "Já existe uma conta com este e-mail. Entre com sua senha ou use “Esqueci minha senha”.",
  "err.weak": "Escolha uma senha mais forte.",
  "err.same": "A nova senha precisa ser diferente da anterior.",
  "err.wait": "Por segurança, espere {s} segundos antes de pedir outro e-mail.",
  "err.hourly": "Limite de e-mails atingido. Tente de novo em alguns minutos.",
  "err.network": "Sem conexão com o servidor. Confira sua internet e tente de novo.",
  "err.session": "Sua sessão expirou. Entre de novo.",
  "err.generic": "Não deu certo agora. Tente de novo em instantes.",
  "err.link": "Este link expirou ou já foi usado. Se era um convite, peça um novo a quem convidou você. Se era para recuperar a senha, peça outro link em “Esqueci minha senha”.",
};
type Key = keyof typeof ptBR;

const en: Record<Key, string> = {
  "brand.headline": "Your agents are waiting for you.",
  "lang.label": "Language",
  "login.title": "Welcome back.",
  "login.sub": "Your agents are waiting for you.",
  "login.subDesk": "Sign in to your workspace and pick up where you left off.",
  "login.subControl": "Sign in to open Forma Control.",
  "login.cta": "Sign in to workspace",
  "login.ctaControl": "Sign in to Control",
  "login.first": "First time here?",
  "login.create": "Create account",
  "field.name": "Full name",
  "field.email": "Work e-mail",
  "field.password": "Password",
  "field.newPassword": "New password",
  "field.confirm": "Confirm password",
  "field.emailPh": "you@company.com",
  "field.namePh": "Your name",
  "pw.show": "Show password",
  "pw.hide": "Hide password",
  "pw.rules": "Your password needs:",
  "pw.len": "At least 8 characters",
  "pw.mix": "Letters and numbers",
  "pw.match": "Passwords match",
  "forgot.link": "Forgot password",
  "forgot.title": "Reset your password.",
  "forgot.sub": "Enter your account e-mail. If it is registered, we'll send you a link to create a new password.",
  "forgot.cta": "Send reset link",
  "back.login": "Back to sign in",
  "signup.title": "Create your account.",
  "signup.sub": "Use your work e-mail. Access to agents is granted by Forma or through an invitation.",
  "signup.cta": "Create account",
  "signup.have": "Already have an account?",
  "signup.login": "Sign in",
  "sent.title": "Check your e-mail.",
  "sent.signup": "We sent a confirmation link to {email}.",
  "sent.recovery": "If there is an account for {email}, you'll receive a link to create a new password.",
  "sent.step1": "Open the most recent e-mail from Forma.",
  "sent.step2Signup": "Tap the link to confirm your account.",
  "sent.step2Recovery": "Tap the link and create your new password.",
  "sent.step3": "Nothing after a few minutes? Check spam or Promotions.",
  "sent.resend": "Resend e-mail",
  "sent.resendIn": "Resend in {s}s",
  "sent.resent": "Sent again. Use the most recent e-mail.",
  "reset.title": "Create a new password.",
  "reset.sub": "For {email}. From now on, just sign in with e-mail and password.",
  "reset.cta": "Save new password",
  "invite.title": "You've been invited.",
  "invite.welcome": "Welcome to Forma",
  "invite.company": "{company} invited you to use Forma agents.",
  "invite.generic": "You've been invited to use Forma agents.",
  "invite.sub": "Create your password to accept. Next time, just sign in with e-mail and password.",
  "invite.cta": "Accept invitation",
  "invite.gone": "This invitation has expired or was already used.",
  "invite.goneSub": "If you already accepted it, continue to your workspace. If not, ask whoever invited you for a new one.",
  "invite.goWorkspace": "Go to workspace",
  "pending.title": "Your account is ready.",
  "pending.signedAs": "Signed in as {email}",
  "pending.sub": "No workspace or agent has been activated for this e-mail yet. If your company already uses Forma, ask your administrator to invite this e-mail. If not, talk to us.",
  "pending.staff": "You're on the Forma team. Create and manage customer workspaces in Forma Control.",
  "pending.openControl": "Open Forma Control",
  "pending.contact": "Talk to Forma",
  "pending.other": "Sign in with another e-mail",
  "foot.secure": "Secure and private",
  "foot.help": "Need help?",
  "foot.contact": "Talk to Forma.",
  "busy": "Please wait…",
  "err.required": "This field is required.",
  "err.email": "Enter a valid e-mail, like you@company.com.",
  "err.password": "The password doesn't meet the requirements.",
  "err.confirm": "Passwords don't match.",
  "err.credentials": "Wrong e-mail or password. No password yet? Use “Forgot password”.",
  "err.unconfirmed": "Please confirm your e-mail first. Open the link we sent when you created the account.",
  "err.exists": "An account with this e-mail already exists. Sign in or use “Forgot password”.",
  "err.weak": "Choose a stronger password.",
  "err.same": "The new password must be different from the old one.",
  "err.wait": "For security, wait {s} seconds before requesting another e-mail.",
  "err.hourly": "E-mail limit reached. Try again in a few minutes.",
  "err.network": "Can't reach the server. Check your connection and try again.",
  "err.session": "Your session expired. Please sign in again.",
  "err.generic": "Something went wrong. Please try again in a moment.",
  "err.link": "This link has expired or was already used. If it was an invitation, ask whoever invited you for a new one. If it was a password reset, request a new link with “Forgot password”.",
};

export type AuthKey = Key;
export type AuthT = (k: Key, vars?: Record<string, string | number>) => string;
const DICT: Record<Lang, Record<Key, string>> = { "pt-BR": ptBR, en };

export const authT = (lang: Lang): AuthT => (k, vars = {}) =>
  DICT[lang][k].replace(/\{(\w+)\}/g, (_m, v: string) => String(vars[v] ?? ""));

function initialLang(): Lang {
  try { const s = localStorage.getItem(LANG_KEY); if (s === "en" || s === "pt-BR") return s; } catch { /* ignore */ }
  return "pt-BR"; // Forma's customers are in Brazil; English is one tap away and remembered.
}

export function useAuthLang(): [Lang, (l: Lang) => void, AuthT] {
  const [lang, setLang] = useState<Lang>(initialLang);
  const set = (l: Lang) => { setLang(l); try { localStorage.setItem(LANG_KEY, l); } catch { /* ignore */ } document.documentElement.lang = l; };
  return [lang, set, authT(lang)];
}

/** Maps Supabase Auth errors to a translated message. Never says whether an e-mail is registered on recovery. */
export function authError(e: unknown, t: AuthT): { message: string; wait?: number } {
  const m = e instanceof Error ? e.message : String(e);
  const wait = /after (\d+) seconds/i.exec(m);
  if (wait) return { message: t("err.wait", { s: wait[1] }), wait: Number(wait[1]) };
  if (/email rate limit|over_email_send_rate_limit/i.test(m)) return { message: t("err.hourly") };
  if (/invalid login credentials/i.test(m)) return { message: t("err.credentials") };
  if (/email not confirmed/i.test(m)) return { message: t("err.unconfirmed") };
  if (/already registered|already been registered|user already exists/i.test(m)) return { message: t("err.exists") };
  if (/same.*password|different from the old/i.test(m)) return { message: t("err.same") };
  if (/password/i.test(m) && /(at least|characters|weak|short|pwned|leaked)/i.test(m)) return { message: t("err.weak") };
  if (/jwt|session|401|not authenticated/i.test(m)) return { message: t("err.session") };
  if (/rate limit|too many/i.test(m)) return { message: t("err.hourly") };
  if (/failed to fetch|network|load failed/i.test(m)) return { message: t("err.network") };
  return { message: t("err.generic") };
}
