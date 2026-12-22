// Página de cardápio da Leve à Mesa (celular, congelados): fotos, filtros e +/−; "Enviar pedido" abre o WhatsApp do atendente com o
// pedido já escrito (código + nome + quantidade). Os preços daqui são só para o cliente acompanhar: quem calcula o
// pedido de verdade é o servidor, a partir do cardápio publicado. Nada é guardado fora da memória da página.
import { menuCodes, priceOrder } from "../domain/wa-order";
import { LEVE_DISCOUNT } from "../domain/leveamesa";
import { buildOrderText, freeDeliveryLeft, menuGroups, matches, type PageProduct, initialCart, initialFilter } from "./logic";

const CATS: Record<string, string> = { pacotes: "Pacotes", frango: "Frango", carnes: "Carnes e peixes", vegetarianos: "Vegetarianos e veganos", cremes_sopas: "Cremes e sopas" }; // pacotes primeiro: é o que a loja quer vender antes
const TAGS: Record<string, string> = { low_carb: "Low carb", vegano: "Vegano", vegetariano: "Vegetariano", sem_gluten: "Sem glúten", sem_lactose: "Sem lactose" };
const FREE_FROM = 200;
const MAIN_WHATSAPP = "5521968757990"; // sem atendente conectado, o pedido vai para o WhatsApp principal da loja

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

let products: PageProduct[] = [];
let to = MAIN_WHATSAPP;
const cart = new Map<string, number>();
const state = { cat: "todos", tags: new Set<string>(), q: "" };

function chips() {
  const cats = ["todos", ...Object.keys(CATS).filter((c) => products.some((p) => p.category === c))];
  $("cats").innerHTML = cats.map((c) => `<button class="chip" data-cat="${c}" aria-pressed="${state.cat === c}">${c === "todos" ? "Todos" : esc(CATS[c])}</button>`).join("");
  const tags = Object.keys(TAGS).filter((t) => products.some((p) => p.tags.includes(t)));
  $("tags").innerHTML = tags.map((t) => `<button class="chip" data-tag="${t}" aria-pressed="${state.tags.has(t)}">${esc(TAGS[t])}</button>`).join("");
}

function stepper(p: PageProduct) {
  const n = cart.get(p.key) ?? 0;
  if (!n) return `<div class="step"><button class="add-first" data-add="${p.key}" aria-label="Adicionar ${esc(p.name)}">Adicionar</button></div>`;
  return `<div class="step"><button data-sub="${p.key}" aria-label="Tirar um">−</button><span class="qty" aria-live="polite">${n}</span><button class="add" data-add="${p.key}" aria-label="Pôr mais um">+</button></div>`;
}

function item(p: PageProduct) {
  const thumb = p.image ? `<img class="thumb" src="${esc(p.image)}" alt="" loading="lazy" decoding="async" />` : `<div class="thumb" aria-hidden="true">${esc(p.name.charAt(0))}</div>`;
  const meta = [p.code ? `<span class="code">${esc(p.code)}</span>` : "", p.weight ? `<span>${esc(p.weight)}</span>` : "", ...p.tags.map((t) => (TAGS[t] ? `<span class="tag">${esc(TAGS[t])}</span>` : ""))].filter(Boolean).join("");
  const price = `${brl(p.price)}${p.was && p.was > p.price ? `<s>${brl(p.was)}</s>` : ""}`;
  return `<article class="item${cart.get(p.key) ? " on" : ""}" data-key="${p.key}">${thumb}<div class="info"><div class="name">${esc(p.name)}</div>${meta ? `<div class="meta">${meta}</div>` : ""}<div class="row"><span class="price">${price}</span>${stepper(p)}</div></div></article>`;
}

function render() {
  const shown = products.filter((p) => matches(p, state));
  if (!shown.length) { $("menu").innerHTML = `<p class="empty">Nenhum prato com esse filtro. Tente outra busca.</p>`; return; }
  $("menu").innerHTML = menuGroups(shown, Object.keys(CATS)).map(([cat, list]) => `<h2 class="cat">${esc(CATS[cat] ?? cat)}</h2><div class="list">${list.map(item).join("")}</div>`).join("");
}

function updateBar() {
  const lines = products.filter((p) => cart.get(p.key)).map((p) => ({ p, qty: cart.get(p.key)! }));
  const count = lines.reduce((n, l) => n + l.qty, 0);
  // A mesma conta do atendente: desconto por quantidade (10 pratos 10%, 15 pratos 15%) e entrega grátis pelo valor
  // já com o desconto. Assim o total daqui é o que aparece depois na conversa.
  const codes = menuCodes(products);
  const priced = priceOrder(products, lines.map((l) => ({ id: codes[products.indexOf(l.p)], qty: l.qty })), FREE_FROM, LEVE_DISCOUNT);
  const total = priced.subtotal;
  const send = $<HTMLAnchorElement>("send");
  if (!count) {
    send.setAttribute("aria-disabled", "true"); send.href = "#";
    $("sendLabel").textContent = "Escolha seus pratos"; $("sendTotal").textContent = ""; $("free").hidden = true;
    return;
  }
  send.removeAttribute("aria-disabled");
  send.href = `https://wa.me/${to}?text=${encodeURIComponent(buildOrderText(lines))}`;
  $("sendLabel").textContent = `Enviar pedido (${count} ${count === 1 ? "item" : "itens"})`;
  $("sendTotal").textContent = brl(total);
  const left = freeDeliveryLeft(total, FREE_FROM);
  $("free").hidden = false;
  const off = priced.discount ? ` · ${priced.discount.pct}% de desconto aplicado` : "";
  $("freeText").textContent = (left > 0 ? `Faltam ${brl(left)} para a entrega grátis` : "Entrega grátis neste pedido 🎉") + off;
  ($("freeFill") as HTMLElement).style.width = `${Math.min(100, (total / FREE_FROM) * 100)}%`;
}

function change(key: string, delta: number) {
  const n = Math.max(0, Math.min(50, (cart.get(key) ?? 0) + delta));
  if (n) cart.set(key, n); else cart.delete(key);
  const p = products.find((x) => x.key === key);
  const el = document.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
  if (p && el) el.outerHTML = item(p);
  updateBar();
}

document.addEventListener("click", (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>("button");
  if (!t) return;
  if (t.dataset.add) change(t.dataset.add, +1);
  else if (t.dataset.sub) change(t.dataset.sub, -1);
  else if (t.dataset.cat) { state.cat = t.dataset.cat; chips(); render(); window.scrollTo({ top: 0 }); }
  else if (t.dataset.tag) { const g = t.dataset.tag; if (state.tags.has(g)) state.tags.delete(g); else state.tags.add(g); chips(); render(); }
});
$<HTMLInputElement>("q").addEventListener("input", (e) => { state.q = (e.target as HTMLInputElement).value; render(); });

async function load() {
  try {
    const r = await fetch("/api/widget/catalog?client=leveamesa", { headers: { accept: "application/json" } });
    if (!r.ok) throw new Error(String(r.status));
    const d = (await r.json()) as { products: Omit<PageProduct, "key">[]; agentWhatsapp?: string | null };
    products = d.products.filter((p) => p && typeof p.name === "string" && p.price > 0).map((p, i) => ({ ...p, key: `k${i}`, tags: Array.isArray(p.tags) ? p.tags : [] }));
    if (d.agentWhatsapp && /^\d{10,15}$/.test(d.agentWhatsapp)) to = d.agentWhatsapp;
    const f = initialFilter(location.search, products.map((p) => p.category ?? ""), products.flatMap((p) => p.tags));
    if (f.cat) state.cat = f.cat;
    if (f.tag) state.tags.add(f.tag);
    // Veio de um cartão do atendente: o prato tocado (e o que já estava no pedido) chega marcado.
    const picked = initialCart(location.search, products);
    for (const it of picked) cart.set(it.key, it.qty);
    chips(); render(); updateBar();
    if (picked.length) {
      const first = products.find((p) => p.key === picked[0].key)!;
      const note = document.createElement("p");
      note.id = "picked"; note.setAttribute("role", "status");
      note.style.cssText = "margin:12px 16px 0;padding:12px 14px;border-radius:14px;background:#EEF7F0;color:#1F5A3A;font-size:14.5px;line-height:1.4";
      note.textContent = `✓ ${first.name} já está no seu pedido${picked.length > 1 ? `, junto com o que você já tinha escolhido` : ""}. Escolha os outros pratos e toque em Enviar pedido.`;
      $("menu").before(note);
      document.querySelector(`[data-key="${first.key}"]`)?.scrollIntoView({ block: "center" });
    }
  } catch {
    $("menu").innerHTML = `<p class="state">Não consegui carregar o cardápio agora. <a href="https://www.leveamesa.com.br" rel="noopener">Veja no site da Leve à Mesa</a>.</p>`;
  }
}
load();
