// Where to land after the e-mail sign-in link. The link always comes back to "/", so the page the
// person was on is remembered locally (same browser) and restored; otherwise Forma Workspace.
const KEY = "forma-return-to";
const ALLOWED = /^#\/(workspace|admin|ci|rights|conta)(\/|\?|$)/;
export const DEFAULT_LANDING = "#/workspace";

export function rememberReturn(hash: string) {
  try { localStorage.setItem(KEY, ALLOWED.test(hash) ? hash : DEFAULT_LANDING); } catch { /* private mode */ }
}
export function takeReturn(): string {
  try { const h = localStorage.getItem(KEY); localStorage.removeItem(KEY); return h && ALLOWED.test(h) ? h : DEFAULT_LANDING; } catch { return DEFAULT_LANDING; }
}

// After an invitation, account confirmation or "forgot my password" link: ask for a password first.
const PW_KEY = "forma-set-password";
const PW_KIND = "forma-set-password-kind";
export function requirePassword(returnTo: string, kind: "invite" | "recovery" = "recovery") {
  try { localStorage.setItem(PW_KEY, ALLOWED.test(returnTo) ? returnTo : DEFAULT_LANDING); localStorage.setItem(PW_KIND, kind); } catch { /* private mode */ }
}
export function pendingKind(): "invite" | "recovery" { try { return localStorage.getItem(PW_KIND) === "invite" ? "invite" : "recovery"; } catch { return "recovery"; } }
export function pendingPassword(): string | null { try { return localStorage.getItem(PW_KEY); } catch { return null; } }
export function clearPassword(): string { const r = pendingPassword() ?? DEFAULT_LANDING; try { localStorage.removeItem(PW_KEY); localStorage.removeItem(PW_KIND); } catch { /* ignore */ } return r; }
