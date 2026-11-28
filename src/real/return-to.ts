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
