// Fictional demo workspace for "Leve à Mesa". Every person, phone number, order and metric here is invented.
// Phone numbers use the unallocated 9-0xxx mobile range so they can never reach a real person.
import { addDays, isoDay } from "../domain/dates";
import { defaultTemplates } from "../domain/catalog";
import { hashString, mulberry32, pick } from "../domain/rng";
import type { Customer, MessageTemplate, Order, Product, ProductCategory } from "../domain/types";

export const DEMO_BUSINESS = { name: "Leve à Mesa", industry: "Delivery de refeições saudáveis", city: "Florianópolis" };

export const DEMO_PRODUCTS: Product[] = [
  { id: "p01", name: "Frango grelhado com legumes assados", category: "frango", price: 26.9 },
  { id: "p02", name: "Escondidinho de frango com mandioquinha", category: "frango", price: 27.9 },
  { id: "p03", name: "Frango ao curry com arroz de coco", category: "frango", price: 29.9, isNew: true },
  { id: "p04", name: "Carne de panela com purê de abóbora", category: "carne", price: 31.9 },
  { id: "p05", name: "Picadinho com arroz integral", category: "carne", price: 29.9 },
  { id: "p06", name: "Almôndegas ao sugo com espaguete de abobrinha", category: "carne", price: 30.9 },
  { id: "p07", name: "Tilápia com crosta de ervas", category: "peixe", price: 32.9 },
  { id: "p08", name: "Salmão com quinoa e brócolis", category: "peixe", price: 39.9, isNew: true },
  { id: "p09", name: "Moqueca de banana-da-terra", category: "vegetariano", price: 27.9 },
  { id: "p10", name: "Lasanha de berinjela", category: "vegetariano", price: 28.9 },
  { id: "p11", name: "Grão-de-bico ao curry", category: "vegetariano", price: 25.9 },
  { id: "p12", name: "Penne integral à bolonhesa", category: "massas", price: 27.9 },
  { id: "p13", name: "Nhoque de batata-doce ao sugo", category: "massas", price: 28.9 },
  { id: "p14", name: "Caldo verde", category: "sopas", price: 22.9 },
  { id: "p15", name: "Sopa de legumes com frango", category: "sopas", price: 21.9 },
];

const FIRST = ["Ana", "Beatriz", "Camila", "Daniela", "Eduarda", "Fernanda", "Gabriela", "Helena", "Isabela", "Juliana", "Larissa", "Mariana", "Natália", "Patrícia", "Renata", "Sofia", "Tatiane", "Vanessa", "Yasmin", "Luíza", "Carolina", "Priscila", "Aline", "Bruna", "Letícia", "André", "Bruno", "Carlos", "Diego", "Eduardo", "Felipe", "Gustavo", "Henrique", "Igor", "João", "Lucas", "Marcelo", "Nicolas", "Otávio", "Pedro", "Rafael", "Rodrigo", "Thiago", "Vinícius", "Leonardo", "Mateus", "Gabriel", "Caio", "Fábio", "Ricardo"];
const LAST = ["Silva", "Santos", "Oliveira", "Souza", "Rodrigues", "Ferreira", "Alves", "Pereira", "Lima", "Gomes", "Costa", "Ribeiro", "Martins", "Carvalho", "Almeida", "Lopes", "Soares", "Fernandes", "Vieira", "Barbosa", "Rocha", "Dias", "Nascimento", "Andrade", "Moreira", "Nunes", "Marques", "Machado", "Mendes", "Freitas", "Cardoso", "Ramos", "Teixeira", "Correia", "Pinto", "Schmidt", "Becker", "Koch", "Müller", "Vargas"];
const DDDS = [48, 48, 48, 48, 47, 11, 21, 41];
const CATS: ProductCategory[] = ["frango", "carne", "peixe", "vegetariano", "massas", "sopas"];

type Archetype = "fiel" | "regular" | "ocasional" | "unica" | "sumiu" | "recente" | "sem_compra";

export interface DemoData {
  customers: Customer[];
  orders: Order[];
  products: Product[];
  templates: MessageTemplate[];
}

/** Default demo scale: ~3.4k customers with full order history in the last ~13 months (the export from the
 *  sales system, e.g. Consumer) plus ~11.9k older customers that only exist as imported aggregates. */
export const DEMO_SCALE = { recent: 3400, historical: 11900 };

const baseCache = new Map<string, DemoData>();
/** Deterministic base dataset for a workspace created at `createdAtIso`. Cached so the store can persist
 *  only what changed on top of it (15k customers do not fit in browser storage). */
export function demoBase(createdAtIso: string): DemoData {
  const hit = baseCache.get(createdAtIso);
  if (hit) return hit;
  const data = generateDemoData(new Date(createdAtIso));
  baseCache.set(createdAtIso, data);
  // Keep at most a couple of bases (e.g. a reset, or React's double-invoked initializer in development).
  while (baseCache.size > 2) baseCache.delete(baseCache.keys().next().value!);
  return data;
}

export function generateDemoData(now: Date, count = DEMO_SCALE.recent, seed = 20261126, historical = count === DEMO_SCALE.recent ? DEMO_SCALE.historical : 0): DemoData {
  const rand = mulberry32(seed);
  const customers: Customer[] = [];
  const orders: Order[] = [];
  const usedPhones = new Set<string>();

  for (let i = 0; i < count; i++) {
    const name = `${pick(rand, FIRST)} ${pick(rand, LAST)}`;
    let phone = "";
    do {
      phone = `+55${pick(rand, DDDS)}90${String(Math.floor(rand() * 1e7)).padStart(7, "0")}`;
    } while (usedPhones.has(phone));
    usedPhones.add(phone);

    const r = rand();
    const archetype: Archetype =
      r < 0.12 ? "fiel" : r < 0.32 ? "regular" : r < 0.52 ? "ocasional" : r < 0.7 ? "unica" : r < 0.88 ? "sumiu" : r < 0.96 ? "recente" : "sem_compra";

    const consentRoll = rand();
    const consent = consentRoll < 0.76 ? "opt_in" : consentRoll < 0.93 ? "unknown" : "opt_out";
    const srcRoll = rand();
    const consentSource = consent === "opt_in" ? (srcRoll < 0.6 ? "checkout_site" : srcRoll < 0.85 ? "whatsapp" : "balcao") : "desconhecida";

    const fav1 = pick(rand, CATS);
    const fav2 = rand() < 0.6 ? pick(rand, CATS) : fav1;
    const signupAgo =
      archetype === "recente" ? 3 + Math.floor(rand() * 24)
      : archetype === "unica" ? 16 + Math.floor(rand() * 200)
      : 60 + Math.floor(rand() * 340);
    const createdAt = isoDay(addDays(now, -signupAgo));
    const tags: string[] = [];
    if (archetype === "fiel" && rand() < 0.6) tags.push("assinante");
    if (rand() < 0.06) tags.push("empresa");
    if (rand() < 0.1) tags.push("indicacao");

    const id = `c${String(i + 1).padStart(4, "0")}`;
    customers.push({
      id, name, phone, consent, consentSource, tags, createdAt,
      consentAt: consent === "opt_in" ? createdAt : undefined,
      optOutAt: consent === "opt_out" ? isoDay(addDays(now, -Math.floor(rand() * 90))) : undefined,
    });

    // Order history by archetype
    const interval: Record<Archetype, [number, number]> = {
      fiel: [6, 10], regular: [12, 20], ocasional: [25, 45], unica: [0, 0], sumiu: [14, 30], recente: [7, 14], sem_compra: [0, 0],
    };
    if (archetype === "sem_compra") continue;
    let day = signupAgo;
    const stopAgo = archetype === "sumiu" ? 31 + Math.floor(rand() * 110) : archetype === "unica" ? signupAgo : 0;
    let n = 0;
    while (day >= stopAgo && day >= 0) {
      const favCat = rand() < 0.7 ? fav1 : rand() < 0.7 ? fav2 : pick(rand, CATS);
      const pool = DEMO_PRODUCTS.filter((p) => p.category === favCat && !p.isNew);
      const items: Order["items"] = [];
      const kit = rand() < 0.55 ? 5 : rand() < 0.8 ? 10 : 7;
      let remaining = kit;
      while (remaining > 0) {
        const p = rand() < 0.75 ? pick(rand, pool) : pick(rand, DEMO_PRODUCTS.filter((x) => !x.isNew));
        const q = Math.min(remaining, 1 + Math.floor(rand() * 3));
        const ex = items.find((it) => it.productId === p.id);
        if (ex) ex.qty += q;
        else items.push({ productId: p.id, qty: q });
        remaining -= q;
      }
      const subtotal = items.reduce((s, it) => s + DEMO_PRODUCTS.find((p) => p.id === it.productId)!.price * it.qty, 0);
      const total = Math.round((subtotal + 9.9) * 100) / 100; // delivery fee
      orders.push({ id: `o${id}_${n}`, customerId: id, date: isoDay(addDays(now, -day)), total, items });
      n++;
      if (archetype === "unica") break;
      const [a, b] = interval[archetype];
      day -= a + Math.floor(rand() * (b - a + 1));
    }
    if (archetype === "recente" && rand() < 0.5 && n > 1) {
      // keep some recents as single-purchase new customers
      orders.splice(orders.length - (n - 1), n - 1);
    }
  }
  // Older customers: only aggregates from the sales-system export (no order lines), most without a
  // recorded marketing consent. Never assume an old customer agreed to receive campaigns.
  for (let i = 0; i < historical; i++) {
    const name = `${pick(rand, FIRST)} ${pick(rand, LAST)}`;
    let phone = "";
    do {
      phone = `+55${pick(rand, DDDS)}90${String(Math.floor(rand() * 1e7)).padStart(7, "0")}`;
    } while (usedPhones.has(phone));
    usedPhones.add(phone);
    const lastAgo = 125 + Math.floor(Math.pow(rand(), 0.8) * 1600);
    const total = rand() < 0.45 ? 1 : 1 + Math.floor(Math.pow(rand(), 2) * 14);
    const ticket = 150 + rand() * 170;
    const consentRoll = rand();
    const consent = consentRoll < 0.3 ? "opt_in" : consentRoll < 0.92 ? "unknown" : "opt_out";
    const createdAt = isoDay(addDays(now, -(lastAgo + Math.floor(rand() * 400))));
    const id = `h${String(i + 1).padStart(5, "0")}`;
    customers.push({
      id, name, phone, consent, tags: rand() < 0.04 ? ["empresa"] : [], createdAt,
      consentSource: consent === "opt_in" ? (rand() < 0.7 ? "checkout_site" : "balcao") : "desconhecida",
      consentAt: consent === "opt_in" ? createdAt : undefined,
      optOutAt: consent === "opt_out" ? isoDay(addDays(now, -(30 + Math.floor(rand() * 600)))) : undefined,
      importedStats: { lastPurchase: isoDay(addDays(now, -lastAgo)), totalPurchases: total, lifetimeSpend: Math.round(total * ticket * 100) / 100 },
    });
  }
  // tag a handful of open carts (would come from the online store integration)
  customers.filter((c, i) => c.id.startsWith("c") && hashString(String(i)) % 37 === 0).forEach((c) => c.tags.push("carrinho_aberto"));

  return { customers, orders, products: DEMO_PRODUCTS, templates: defaultTemplates(DEMO_BUSINESS.name) };
}
