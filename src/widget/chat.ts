// Embeddable site assistant. One script tag:
//   <script src="https://app.agentsbyforma.com/chat-widget.js" defer></script>
// Optional: data-open="true" (start open), data-color="#2e7d52".
// Optional: data-label="Fazer pedido" (button text).
// Runs in a Shadow DOM so it never inherits or breaks the host site's styles. No cookies and no personal data:
// it only sends anonymous counters (chat opened, item added, order opened in WhatsApp…), never what was typed.
import { addItem, hints, itemCount, orderLink, parseOrder, setQty, subtotal, type Cart } from "./cart";
import { answer, norm, type Answer } from "./engine";
import { applyCatalog, BUSINESS } from "./kb-leveamesa";
import { buildPlan, GOALS, PLAN_DISCLAIMER, planCount, RESTRICTIONS, SIZES, type Goal, type Restriction } from "./planner";

const script = document.currentScript as HTMLScriptElement | null;
const color = script?.dataset.color || "#2e7d52";
const startOpen = script?.dataset.open === "true";
const label = (script?.dataset.label || "Fazer pedido").slice(0, 24);

// Anonymous funnel events: each step counted once per page visit. The visit id is random, lives only in this page's
// memory (no cookie, nothing stored on the device) and isn't linked to anyone. Never sends what was typed or contact
// data; for orders it sends dish ids and quantities only, and the server prices them from the menu it recorded.
type Step = "loaded" | "chat_open" | "first_message" | "item_added" | "order_built" | "order_whatsapp" | "question_whatsapp";
const visit = (() => { try { const a = new Uint8Array(10); crypto.getRandomValues(a); return [...a].map((b) => b.toString(16).padStart(2, "0")).join(""); } catch { return ""; } })();
const counted = new Set<string>();
// Dishes are identified by their page on the business site (same in the live and the bundled menu).
const slug = (url: string) => url.replace(/^https?:\/\/[^/]+\//, "").replace(/[/?#].*$/, "").slice(0, 160);
const lines = (c: Cart) => c.map((l) => ({ id: slug(l.product.url), qty: l.qty })).sort((a, b) => a.id.localeCompare(b.id));
function track(step: Step, cart?: Cart) {
  const items = cart ? lines(cart) : undefined;
  const key = step === "order_whatsapp" || step === "order_built" ? `${step}:${JSON.stringify(items)}` : step;
  if (counted.has(key) || !visit) return;
  counted.add(key);
  if (!script?.src) return;
  try {
    const body = JSON.stringify({ client: "leveamesa", event: step, visit, ...(items?.length ? { items } : {}) });
    const url = new URL("/api/widget/event", script.src).toString();
    if (!navigator.sendBeacon?.(url, new Blob([body], { type: "text/plain" }))) fetch(url, { method: "POST", body, keepalive: true, credentials: "omit", mode: "no-cors" }).catch(() => undefined);
  } catch { /* counting must never break the chat */ }
}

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
.items li { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: center; }
.add { border: 1px solid ${color}; background: #fff; color: ${color}; border-radius: 999px; padding: 5px 10px; font-size: 12.5px; font-weight: 600; cursor: pointer; white-space: nowrap; }
.add.in { background: ${color}; color: #fff; }
.bar { display: none; align-items: center; gap: 10px; margin: 0 12px 10px; padding: 10px 12px; border-radius: 12px; background: #1b1d1a; color: #fff; font-size: 13.5px; }
.bar.show { display: flex; }
.bar b { font-weight: 600; }
.bar button { margin-left: auto; border: 0; border-radius: 999px; background: #fff; color: #1b1d1a; padding: 6px 12px; font-size: 13px; font-weight: 600; cursor: pointer; }
.sheet { display: none; flex: 1; overflow-y: auto; padding: 14px; flex-direction: column; gap: 10px; }
.sheet.show { display: flex; }
.sheet h3 { margin: 0; font-size: 16px; }
.sheet > * { flex: none; }
.line { display: grid; grid-template-columns: 1fr auto; gap: 6px 10px; padding: 10px 0; border-bottom: 1px solid rgba(27,29,26,.08); font-size: 13.5px; }
.line small { color: #5b5a54; }
.qty { display: inline-flex; align-items: center; gap: 2px; grid-row: span 2; align-self: center; }
.qty button { width: 32px; height: 32px; border: 1px solid rgba(27,29,26,.16); background: #fff; border-radius: 50%; font-size: 17px; cursor: pointer; color: #1b1d1a; }
.qty span { min-width: 26px; text-align: center; font-weight: 600; }
.total { display: flex; justify-content: space-between; font-size: 15px; font-weight: 600; padding-top: 4px; }
.hint { padding: 9px 11px; border-radius: 10px; background: #ebf0e7; color: #33503a; font-size: 12.5px; line-height: 1.4; }
.sheet label { font-size: 12.5px; color: #5b5a54; }
.sheet input { width: 100%; margin-top: 4px; }
.cta { display: flex; justify-content: center; align-items: center; height: 46px; border-radius: 12px; background: #1f8a4c; color: #fff; font-weight: 700; font-size: 15px; text-decoration: none; }
.cta[aria-disabled="true"] { opacity: .4; pointer-events: none; }
.ghost { border: 0; background: transparent; color: #5b5a54; font-size: 13.5px; cursor: pointer; padding: 6px; }
.fine { color: #77756d; font-size: 11.5px; line-height: 1.4; }
.opts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.opt { border: 1px solid ${color}; background: #fff; color: ${color}; border-radius: 999px; padding: 7px 12px; font-size: 13px; font-weight: 600; cursor: pointer; }
.opt[aria-pressed="true"] { background: ${color}; color: #fff; }
.opt.go { background: ${color}; color: #fff; }
.opt:disabled { opacity: .45; cursor: default; }
.step { display: block; color: #5b5a54; font-size: 12px; margin-bottom: 2px; }
.plan li { display: block; }
.plan li b { font-weight: 600; }
.plan .tot { margin-top: 8px; font-weight: 600; }
.fine.in { margin: 8px 0 0; }
.note { padding: 0 14px 10px; background: #fff; color: #77756d; font-size: 11px; line-height: 1.4; }
.typing { display: inline-flex; gap: 4px; } .typing i { width: 6px; height: 6px; border-radius: 50%; background: #9b9a93; animation: b 1s infinite; } .typing i:nth-child(2){animation-delay:.15s} .typing i:nth-child(3){animation-delay:.3s}
@keyframes b { 50% { opacity: .25; } }
@media (prefers-reduced-motion: reduce) { .typing i { animation: none; } }
`;

const ICON_CHAT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 5.5h15v10h-8l-4.5 4v-4h-2.5z"/></svg>`;
const SUGGESTIONS = ["Fazer um pedido", "Monte meu cardápio", "Pacotes com desconto", "Opções veganas", "Vocês entregam em Niterói?", "Como esquentar?"];
// Shown once the customer has something in the order, so the chat never ends in a dead end: keep shopping, try again, or start over.
const NEXT = ["Adicionar mais pratos", "Pacotes com desconto", "Monte meu cardápio", "Começar de novo"];
// After any answer with an empty order, so there is always a way forward.
const AFTER = ["Fazer um pedido", "Pacotes com desconto", "Monte meu cardápio", "Começar de novo"];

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

  const fab = el("button", "fab"); fab.type = "button"; fab.setAttribute("aria-label", `${label} — abrir o assistente da Leve à Mesa`); fab.setAttribute("aria-expanded", "false");
  fab.innerHTML = `${ICON_CHAT}<span></span>`; fab.querySelector("span")!.textContent = label;

  const panel = el("div", "panel"); panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Assistente da Leve à Mesa");
  const head = el("div", "head");
  head.append(el("div", "avatar", "L"));
  const title = el("div"); title.append(el("b", undefined, "Assistente Leve à Mesa"), el("small", undefined, "Tire suas dúvidas e monte seu pedido"));
  const close = el("button", "x", "×"); close.type = "button"; close.setAttribute("aria-label", "Fechar");
  head.append(title, close);

  const log = el("div", "log"); log.setAttribute("aria-live", "polite");
  const chips = el("div", "chips");
  const form = el("form");
  const input = el("input"); input.placeholder = "Escreva sua dúvida…"; input.setAttribute("aria-label", "Sua dúvida"); input.maxLength = 300; input.autocomplete = "off";
  const send = el("button", "send", "Enviar"); send.type = "submit";
  form.append(input, send);
  const noteText = () => `Respostas automáticas com base no site (${BUSINESS.sourceDate}). A conversa não é salva; não envie dados pessoais por aqui.`;
  const note = el("div", "note", noteText());
  // Latest menu checked by the server today; the bundled copy is the fallback if this fails.
  if (script?.src) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000);
    fetch(new URL("/api/widget/catalog?client=leveamesa", script.src).toString(), { signal: ctl.signal, credentials: "omit" })
      .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && applyCatalog(d)) note.textContent = noteText(); })
      .catch(() => undefined).finally(() => clearTimeout(t));
  }
  const bar = el("div", "bar"); bar.setAttribute("aria-live", "polite");
  const sheet = el("div", "sheet"); sheet.setAttribute("aria-label", "Seu pedido");
  panel.append(head, log, sheet, chips, bar, form, note);
  root.append(fab, panel);

  let cart: Cart = [];
  let cep = "";
  const painters: (() => void)[] = [];
  let restart = () => {};
  const setChips = (list: string[]) => {
    chips.replaceChildren();
    for (const s of list) {
      const c = el("button", "chip", s); c.type = "button";
      c.addEventListener("click", () => (s === "Começar de novo" ? restart() : ask(s === "Adicionar mais pratos" ? "Fazer um pedido" : s)));
      chips.append(c);
    }
    chips.style.display = "";
  };
  const scroll = () => { log.scrollTop = log.scrollHeight; };
  const refresh = () => {
    painters.forEach((f) => f());
    const n = itemCount(cart);
    bar.classList.toggle("show", n > 0 && !sheet.classList.contains("show"));
    bar.replaceChildren();
    if (n) {
      const t = el("span"); t.append(el("b", undefined, `${n} ${n === 1 ? "item" : "itens"}`), document.createTextNode(` · ${brl(subtotal(cart))}`));
      const b = el("button", undefined, "Ver pedido"); b.type = "button"; b.addEventListener("click", () => showSheet(true));
      bar.append(t, b);
    }
    if (sheet.classList.contains("show")) renderSheet();
  };
  const showSheet = (on: boolean) => {
    sheet.classList.toggle("show", on); log.style.display = on ? "none" : ""; chips.style.display = "none"; form.style.display = on ? "none" : "";
    if (on) { renderSheet(); if (cart.length) track("order_built", cart); }
    refresh();
    if (!on) { setChips(cart.length ? NEXT : AFTER); scroll(); }
  };
  const renderSheet = () => {
    sheet.replaceChildren();
    sheet.append(el("h3", undefined, "Seu pedido"));
    if (!cart.length) {
      sheet.append(el("p", "fine", "Seu pedido está vazio. Volte ao chat e toque em “+ Adicionar” nos pratos."));
    }
    for (const l of cart) {
      const row = el("div", "line");
      const name = el("div", undefined, l.product.name);
      const q = el("div", "qty");
      const minus = el("button", undefined, "−"); minus.type = "button"; minus.setAttribute("aria-label", `Remover um ${l.product.name}`);
      const plus = el("button", undefined, "+"); plus.type = "button"; plus.setAttribute("aria-label", `Adicionar um ${l.product.name}`);
      minus.addEventListener("click", () => { cart = setQty(cart, l.product, l.qty - 1); refresh(); });
      plus.addEventListener("click", () => { cart = setQty(cart, l.product, l.qty + 1); refresh(); });
      q.append(minus, el("span", undefined, String(l.qty)), plus);
      row.append(name, q, el("small", undefined, `${brl(l.product.price)} cada · ${brl(l.product.price * l.qty)}`));
      sheet.append(row);
    }
    if (cart.length) {
      const tot = el("div", "total"); tot.append(el("span", undefined, "Subtotal"), el("span", undefined, brl(subtotal(cart))));
      sheet.append(tot);
      for (const h of hints(cart)) sheet.append(el("div", "hint", h));
      const lab = el("label", undefined, "CEP de entrega (opcional)");
      const cepIn = el("input"); cepIn.inputMode = "numeric"; cepIn.maxLength = 9; cepIn.placeholder = "00000-000"; cepIn.value = cep; cepIn.autocomplete = "postal-code";
      lab.append(cepIn); sheet.append(lab);
      const cta = el("a", "cta", `Enviar pedido (${brl(subtotal(cart))}) no WhatsApp`); cta.target = "_blank"; cta.rel = "noopener"; cta.href = orderLink(cart, cep);
      cta.addEventListener("click", () => track("order_whatsapp", cart));
      cepIn.addEventListener("input", () => { cep = cepIn.value; cta.href = orderLink(cart, cep); });
      sheet.append(cta);
      sheet.append(el("p", "fine", "O pedido abre no WhatsApp da Leve à Mesa já escrito. A equipe confirma horário de entrega, taxa (conforme o CEP) e forma de pagamento. Preços conforme o site em " + BUSINESS.sourceDate + "."));
    }
    const back = el("button", "ghost", "← Continuar escolhendo"); back.type = "button"; back.addEventListener("click", () => showSheet(false));
    sheet.append(back);
    if (cart.length) { const clear = el("button", "ghost", "Esvaziar pedido"); clear.type = "button"; clear.addEventListener("click", () => { cart = []; refresh(); }); sheet.append(clear); }
  };
  const addMe = (t: string) => { log.append(el("div", "msg me", t)); scroll(); };
  const addBot = (a: Answer, question?: string) => {
    const m = el("div", "msg bot");
    m.append(document.createTextNode(a.text));
    if (a.products?.length) {
      const ul = el("ul", "items");
      for (const p of a.products) {
        const li = el("li");
        const info = el("div", undefined, p.name);
        info.append(el("span", undefined, `${brl(p.price)}${p.was ? ` (de ${brl(p.was)})` : ""}${p.weight ? ` · ${p.weight}` : ""}`));
        const btn = el("button", "add"); btn.type = "button";
        const paint = () => { const n = cart.find((l) => l.product.name === p.name)?.qty ?? 0; btn.textContent = n ? `✓ ${n} no pedido` : "+ Adicionar"; btn.classList.toggle("in", n > 0); btn.setAttribute("aria-label", n ? `${n} ${p.name} no pedido. Adicionar mais um` : `Adicionar ${p.name} ao pedido`); };
        paint(); painters.push(paint);
        btn.addEventListener("click", () => { cart = addItem(cart, p); track("item_added"); refresh(); setChips(NEXT); });
        li.append(info, btn);
        ul.append(li);
      }
      m.append(ul);
    }
    if (a.link) { const l = el("a", "link", `${a.link.label} →`); l.href = a.link.url; l.target = "_blank"; l.rel = "noopener"; m.append(el("br"), l); }
    if (a.handoff) { const w = el("a", "wa", "Falar com a equipe no WhatsApp"); w.href = waLink(question); w.target = "_blank"; w.rel = "noopener"; w.addEventListener("click", () => track("question_whatsapp")); m.append(el("br"), w); }
    log.append(m); scroll();
  };
  // Quick-reply message: buttons are disabled once answered so the history stays readable.
  const choose = (text: string, step: string, options: { label: string; on: () => void }[]) => {
    const m = el("div", "msg bot");
    m.append(el("span", "step", step), document.createTextNode(text));
    const box = el("div", "opts");
    for (const o of options) {
      const b = el("button", "opt", o.label); b.type = "button";
      b.addEventListener("click", () => { box.querySelectorAll("button").forEach((x) => { (x as HTMLButtonElement).disabled = true; }); addMe(o.label); o.on(); });
      box.append(b);
    }
    m.append(box); log.append(m); scroll();
  };
  const startPlanner = () => {
    track("first_message");
    choose("Vou montar uma seleção para a sua semana com os pratos do cardápio. Qual é o seu objetivo?", "Pergunta 1 de 3",
      GOALS.map((g) => ({ label: g.label, on: () => askSize(g.id) })));
  };
  const askSize = (goal: Goal) => choose("Quantas refeições por semana?", "Pergunta 2 de 3",
    SIZES.map((z) => ({ label: z.label, on: () => askRestrictions(goal, z.n) })));
  const askRestrictions = (goal: Goal, meals: number) => {
    const m = el("div", "msg bot");
    m.append(el("span", "step", "Pergunta 3 de 3"), document.createTextNode("Alguma restrição? Pode marcar mais de uma."));
    const box = el("div", "opts");
    const picked = new Set<Restriction>();
    for (const r of RESTRICTIONS) {
      const b = el("button", "opt", r.label); b.type = "button"; b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", () => { picked.has(r.id) ? picked.delete(r.id) : picked.add(r.id); b.setAttribute("aria-pressed", String(picked.has(r.id))); go.textContent = picked.size ? "Continuar" : "Nenhuma, continuar"; });
      box.append(b);
    }
    const go = el("button", "opt go", "Nenhuma, continuar"); go.type = "button";
    go.addEventListener("click", () => {
      box.querySelectorAll("button").forEach((x) => { (x as HTMLButtonElement).disabled = true; });
      const list = RESTRICTIONS.filter((r) => picked.has(r.id));
      addMe(list.length ? list.map((r) => r.label).join(", ") : "Nenhuma restrição");
      showPlan(goal, meals, list.map((r) => r.id));
    });
    box.append(go); m.append(box); log.append(m); scroll();
  };
  const showPlan = (goal: Goal, meals: number, restrictions: Restriction[]) => {
    const plan = buildPlan(goal, meals, restrictions);
    const m = el("div", "msg bot");
    if (!plan.length) {
      m.append(document.createTextNode("Não encontrei pratos no cardápio do site que atendam a todas essas restrições juntas. A equipe pode ajudar a montar algo para você."));
      const w = el("a", "wa", "Falar com a equipe no WhatsApp"); w.href = waLink("quero montar um cardápio com restrições"); w.target = "_blank"; w.rel = "noopener"; w.addEventListener("click", () => track("question_whatsapp"));
      m.append(el("br"), w); log.append(m); scroll(); return;
    }
    const total = plan.reduce((n, l) => n + l.product.price * l.qty, 0);
    const n = planCount(plan);
    m.append(document.createTextNode(n < meals
      ? `Montei ${n} refeições: o cardápio tem poucos pratos com essas restrições, e eu não repito o mesmo prato mais de 3 vezes.`
      : `Sua semana com ${n} refeições:`));
    const ul = el("ul", "items plan");
    for (const l of plan) {
      const li = el("li"); li.append(el("b", undefined, `${l.qty}x `), document.createTextNode(l.product.name));
      li.append(el("span", undefined, `${l.why} · ${brl(l.product.price * l.qty)}`));
      ul.append(li);
    }
    m.append(ul, el("div", "tot", `Total: ${brl(total)}${total >= 150 ? " · frete grátis" : ""}`));
    const box = el("div", "opts");
    const add = el("button", "opt go", "Colocar tudo no pedido"); add.type = "button";
    add.addEventListener("click", () => { for (const l of plan) cart = addItem(cart, l.product, l.qty); track("item_added"); add.disabled = true; add.textContent = "✓ No pedido"; showSheet(true); });
    const again = el("button", "opt", "Refazer"); again.type = "button";
    again.addEventListener("click", () => { addMe("Refazer"); startPlanner(); });
    box.append(add, again);
    m.append(box, el("p", "fine in", PLAN_DISCLAIMER));
    log.append(m); scroll();
  };

  const ask = (q: string) => {
    const text = q.trim(); if (!text) return;
    addMe(text); input.value = ""; track("first_message");
    const t = el("div", "msg bot"); t.innerHTML = `<span class="typing" aria-label="digitando"><i></i><i></i><i></i></span>`; log.append(t); scroll();
    setTimeout(() => {
      try { reply(); } finally { if (!sheet.classList.contains("show")) setChips(itemCount(cart) ? NEXT : AFTER); }
    }, 450);
    const reply = () => {
      t.remove();
      const nq = norm(text);
      if (/\b(ver|meu|fechar|finalizar|revisar) (o )?(pedido|carrinho)\b|^(carrinho|finalizar)$/.test(nq)) { showSheet(true); return; }
      const lines = parseOrder(text);
      if (lines.length) {
        for (const l of lines) cart = addItem(cart, l.product, l.qty);
        if (lines.length) track("item_added");
        refresh();
        addBot({ kind: "product", text: `Adicionei: ${lines.map((l) => `${l.qty}x ${l.product.name}`).join("; ")}. Subtotal: ${brl(subtotal(cart))}. Quer mais alguma coisa? Quando terminar, toque em “Ver pedido”.` });
        return;
      }
      if (/\b(mont(e|a|ar) (meu|o|um) cardapio|cardapio (personalizado|da semana|pra semana|para a semana)|plano de refeic|montar (minha|a) semana)/.test(nq)) { startPlanner(); return; }
      if (/^fazer (um )?pedido$/.test(nq)) {
        addBot({ kind: "faq", text: "Vamos lá! Me diga o que você quer — por exemplo “quero 2 sopas detox e 1 strogonoff de cogumelos” — ou peça para ver opções: “pratos veganos”, “sopas”, “pacotes”." });
        return;
      }
      const a = answer(text);
      addBot(a, text);
      if (a.kind === "health") choose("Se quiser, monto uma seleção da semana com refeições mais leves ou com mais proteína, a partir do cardápio.", "Sugestão", [{ label: "Monte meu cardápio", on: startPlanner }]);
    };
  };

  const GREETING = "Olá! Vamos montar seu pedido? Diga os pratos (ex.: “quero 2 sopas detox”), peça sugestões ou toque em “Monte meu cardápio”. Também respondo sobre entrega, pagamento e como esquentar.";
  // Start over: clears the conversation, keeps the order (it can be emptied in “Ver pedido”).
  restart = () => {
    log.replaceChildren(); painters.length = 0;
    const n = itemCount(cart);
    addBot({ kind: "greeting", text: n ? `Vamos recomeçar. Seu pedido com ${n} ${n === 1 ? "item" : "itens"} continua guardado em “Ver pedido”. Diga os pratos, peça sugestões ou toque em “Monte meu cardápio”.` : GREETING });
    setChips(SUGGESTIONS); refresh();
  };
  setChips(SUGGESTIONS);
  addBot({ kind: "greeting", text: GREETING });

  const setOpen = (open: boolean) => {
    panel.classList.toggle("open", open); fab.classList.toggle("hidden", open); fab.setAttribute("aria-expanded", String(open));
    if (open) track("chat_open");
    if (open) setTimeout(() => input.focus(), 50); else fab.focus();
  };
  fab.addEventListener("click", () => setOpen(!panel.classList.contains("open")));
  close.addEventListener("click", () => setOpen(false));
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
  form.addEventListener("submit", (e) => { e.preventDefault(); ask(input.value); });
  if (startOpen) setOpen(true);
  track("loaded");
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
