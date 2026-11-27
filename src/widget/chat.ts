// Embeddable site assistant. One script tag:
//   <script src="https://forma-revenue-agent.vercel.app/chat-widget.js" defer></script>
// Optional: data-open="true" (start open), data-color="#2e7d52".
// Runs in a Shadow DOM so it never inherits or breaks the host site's styles. No cookies, no tracking.
import { answer, type Answer } from "./engine";
import { BUSINESS } from "./kb-leveamesa";

const script = document.currentScript as HTMLScriptElement | null;
const color = script?.dataset.color || "#2e7d52";
const startOpen = script?.dataset.open === "true";

const css = `
:host { all: initial; }
* { box-sizing: border-box; font-family: ui-sans-serif, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
.fab { position: fixed; right: 20px; bottom: 20px; z-index: 2147483000; display: flex; align-items: center; gap: 8px; height: 52px; padding: 0 18px 0 16px; border: 0; border-radius: 999px; background: ${color}; color: #fff; font-size: 15px; font-weight: 600; cursor: pointer; box-shadow: 0 8px 24px rgba(0,0,0,.18); }
.fab:focus-visible, button:focus-visible, a:focus-visible, input:focus-visible { outline: 2px solid ${color}; outline-offset: 2px; }
.fab svg { width: 22px; height: 22px; }
.panel { position: fixed; right: 20px; bottom: 84px; z-index: 2147483000; width: 370px; max-width: calc(100vw - 24px); height: 560px; max-height: calc(100vh - 110px); display: none; flex-direction: column; overflow: hidden; border-radius: 18px; background: #fdfcf9; color: #1b1d1a; box-shadow: 0 18px 60px rgba(0,0,0,.22); border: 1px solid rgba(27,29,26,.08); }
.panel.open { display: flex; }
@media (max-width: 480px) { .panel { right: 0; bottom: 0; width: 100vw; max-width: 100vw; height: 100dvh; max-height: 100dvh; border-radius: 0; } .fab.hidden { display: none; } }
.head { display: flex; align-items: center; gap: 10px; padding: 14px 14px 12px 16px; background: ${color}; color: #fff; }
.head b { display: block; font-size: 15px; }
.head small { display: block; font-size: 12px; opacity: .85; }
.avatar { width: 34px; height: 34px; flex: none; border-radius: 50%; background: rgba(255,255,255,.18); display: grid; place-items: center; font-weight: 700; }
.x { margin-left: auto; width: 34px; height: 34px; border: 0; border-radius: 50%; background: transparent; color: #fff; font-size: 22px; cursor: pointer; }
.x:hover { background: rgba(255,255,255,.15); }
.log { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
.msg { max-width: 88%; padding: 10px 12px; border-radius: 14px; font-size: 14px; line-height: 1.45; white-space: pre-wrap; }
.bot { align-self: flex-start; background: #fff; border: 1px solid rgba(27,29,26,.08); border-bottom-left-radius: 4px; }
.me { align-self: flex-end; background: ${color}; color: #fff; border-bottom-right-radius: 4px; }
.items { margin: 8px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; }
.items li { padding: 8px 10px; border-radius: 10px; background: #f6f5f1; font-size: 13px; }
.items li span { display: block; color: #5b5a54; font-size: 12px; margin-top: 2px; }
.link { display: inline-block; margin-top: 8px; color: ${color}; font-size: 13px; font-weight: 600; text-decoration: none; }
.link:hover { text-decoration: underline; }
.wa { display: inline-flex; align-items: center; gap: 6px; margin-top: 8px; padding: 8px 12px; border-radius: 999px; background: #e7f6ec; color: #1f6e3d; font-size: 13px; font-weight: 600; text-decoration: none; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 14px 10px; }
.chip { border: 1px solid rgba(27,29,26,.14); background: #fff; color: #1b1d1a; border-radius: 999px; padding: 6px 10px; font-size: 12.5px; cursor: pointer; }
.chip:hover { border-color: ${color}; }
form { display: flex; gap: 8px; padding: 10px 12px; border-top: 1px solid rgba(27,29,26,.08); background: #fff; }
input { flex: 1; min-width: 0; height: 42px; border: 1px solid rgba(27,29,26,.16); border-radius: 12px; padding: 0 12px; font-size: 15px; color: #1b1d1a; background: #fff; }
.send { height: 42px; padding: 0 14px; border: 0; border-radius: 12px; background: ${color}; color: #fff; font-weight: 600; font-size: 14px; cursor: pointer; }
.note { padding: 0 14px 10px; background: #fff; color: #77756d; font-size: 11px; line-height: 1.4; }
.typing { display: inline-flex; gap: 4px; } .typing i { width: 6px; height: 6px; border-radius: 50%; background: #9b9a93; animation: b 1s infinite; } .typing i:nth-child(2){animation-delay:.15s} .typing i:nth-child(3){animation-delay:.3s}
@keyframes b { 50% { opacity: .25; } }
@media (prefers-reduced-motion: reduce) { .typing i { animation: none; } }
`;

const ICON_CHAT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 5.5h15v10h-8l-4.5 4v-4h-2.5z"/></svg>`;
const SUGGESTIONS = ["Opções veganas", "Vocês entregam em Niterói?", "Como esquentar?", "Formas de pagamento", "Pacotes com desconto"];

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const waLink = (question?: string) =>
  `https://wa.me/${BUSINESS.whatsapp}?text=${encodeURIComponent(question ? `Olá! Vim pelo site e tenho uma dúvida: ${question}` : "Olá! Vim pelo site e tenho uma dúvida.")}`;

function mount() {
  const host = el("div");
  host.setAttribute("data-forma-assistant", "");
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: "open" });
  const style = el("style"); style.textContent = css; root.appendChild(style);

  const fab = el("button", "fab"); fab.type = "button"; fab.setAttribute("aria-label", "Abrir o assistente da Leve à Mesa"); fab.setAttribute("aria-expanded", "false");
  fab.innerHTML = `${ICON_CHAT}<span>Dúvidas?</span>`;

  const panel = el("div", "panel"); panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Assistente da Leve à Mesa");
  const head = el("div", "head");
  head.append(el("div", "avatar", "L"));
  const title = el("div"); title.append(el("b", undefined, "Assistente Leve à Mesa"), el("small", undefined, "Responde na hora · equipe no WhatsApp"));
  const close = el("button", "x", "×"); close.type = "button"; close.setAttribute("aria-label", "Fechar");
  head.append(title, close);

  const log = el("div", "log"); log.setAttribute("aria-live", "polite");
  const chips = el("div", "chips");
  const form = el("form");
  const input = el("input"); input.placeholder = "Escreva sua dúvida…"; input.setAttribute("aria-label", "Sua dúvida"); input.maxLength = 300; input.autocomplete = "off";
  const send = el("button", "send", "Enviar"); send.type = "submit";
  form.append(input, send);
  const note = el("div", "note", `Respostas automáticas com base nas informações do site (${BUSINESS.sourceDate}). Não envie dados pessoais por aqui.`);
  panel.append(head, log, chips, form, note);
  root.append(fab, panel);

  const scroll = () => { log.scrollTop = log.scrollHeight; };
  const addMe = (t: string) => { log.append(el("div", "msg me", t)); scroll(); };
  const addBot = (a: Answer, question?: string) => {
    const m = el("div", "msg bot");
    m.append(document.createTextNode(a.text));
    if (a.products?.length) {
      const ul = el("ul", "items");
      for (const p of a.products) {
        const li = el("li", undefined, p.name);
        li.append(el("span", undefined, `${brl(p.price)}${p.was ? ` (de ${brl(p.was)})` : ""}${p.weight ? ` · ${p.weight}` : ""}`));
        ul.append(li);
      }
      m.append(ul);
    }
    if (a.link) { const l = el("a", "link", `${a.link.label} →`); l.href = a.link.url; l.target = "_blank"; l.rel = "noopener"; m.append(el("br"), l); }
    if (a.handoff) { const w = el("a", "wa", "Falar com a equipe no WhatsApp"); w.href = waLink(question); w.target = "_blank"; w.rel = "noopener"; m.append(el("br"), w); }
    log.append(m); scroll();
  };
  const ask = (q: string) => {
    const text = q.trim(); if (!text) return;
    addMe(text); input.value = ""; chips.style.display = "none";
    const t = el("div", "msg bot"); t.innerHTML = `<span class="typing" aria-label="digitando"><i></i><i></i><i></i></span>`; log.append(t); scroll();
    setTimeout(() => { t.remove(); addBot(answer(text), text); }, 450);
  };

  for (const s of SUGGESTIONS) { const c = el("button", "chip", s); c.type = "button"; c.addEventListener("click", () => ask(s)); chips.append(c); }
  addBot({ kind: "greeting", text: "Olá! Posso ajudar com cardápio, opções veganas ou sem glúten, entrega, pagamento e como guardar e esquentar as refeições." });

  const setOpen = (open: boolean) => {
    panel.classList.toggle("open", open); fab.classList.toggle("hidden", open); fab.setAttribute("aria-expanded", String(open));
    if (open) setTimeout(() => input.focus(), 50); else fab.focus();
  };
  fab.addEventListener("click", () => setOpen(!panel.classList.contains("open")));
  close.addEventListener("click", () => setOpen(false));
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
  form.addEventListener("submit", (e) => { e.preventDefault(); ask(input.value); });
  if (startOpen) setOpen(true);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
