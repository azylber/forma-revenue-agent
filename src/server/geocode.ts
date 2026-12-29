// Localiza um endereço (latitude e longitude). Com a chave GOOGLE_MAPS_API_KEY usa o Google (acha o número da casa);
// sem ela, ou se o Google falhar, usa o Nominatim, o buscador do OpenStreetMap: gratuito, sem chave, para volume
// baixo (um pedido por vez, com identificação do aplicativo, como a política de uso pede).
// É conservador: só devolve um ponto quando achou a RUA certa e os resultados não se contradizem. Em qualquer
// outra situação devolve "não achei" (a equipe confirma a taxa), e falha de rede é dita como falha, não como "não achei".
import type { Point } from "../domain/delivery";

type FetchFn = typeof fetch;
export type GeoResult = { ok: true; point: Point; label: string; /** município do endereço, quando o mapa informa */ cities?: string[] } | { ok: false; why: "not_found" | "unavailable" };
/** Região metropolitana do Rio (esquerda, cima, direita, baixo). Fora dela, não achou. */
const RIO_BOX = "-43.80,-22.70,-42.95,-23.10";
const UA = "FormaAgents/1.0 (https://app.agentsbyforma.com)";
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const STREET_WORDS = new Set(["rua", "r", "avenida", "av", "travessa", "tv", "estrada", "estr", "praca", "pca", "largo", "alameda", "al", "ladeira", "rodovia", "beco", "de", "da", "do", "das", "dos", "e"]);
const tokens = (s: string) => norm(s).replace(/[^a-z0-9]+/g, " ").split(" ").filter((t) => t.length >= 3 && !STREET_WORDS.has(t) && !/^\d+$/.test(t));

/** Tira o que atrapalha a busca: CEP e complemento (apto, bloco, casa, sala, fundos, cobertura, andar). */
export function cleanAddress(raw: string): string {
  return raw.replace(/\bcep:?\s*/gi, " ").replace(/\b\d{5}-?\d{3}\b/g, " ")
    .replace(/\b(?:apartamento|apto|apt|ap|bloco|bl|casa|cs|sala|sl|cobertura|cob|loja|lj|andar|fundos|frente|sobrado)\b\.?\s*(?:n[ºo°.]?\s*)?[\w-]{0,6}/gi, " ")
    .replace(/\s*[-–]\s*/g, ", ").replace(/\s*,(\s*,)+/g, ",").replace(/\s+/g, " ").replace(/^[\s,]+|[\s,]+$/g, "").trim();
}
/** Consultas a tentar, da mais completa para a mais simples (rua e número). */
export function queriesFor(raw: string): string[] {
  const a = cleanAddress(raw); if (a.length < 5) return [];
  const city = /rio de janeiro|niter[oó]i|\brj\b/i.test(a) ? "" : ", Rio de Janeiro, RJ";
  // Rua e número, mesmo quando depois do número vem texto solto ("211 laranja", bairro digitado pela metade).
  const street = /^(.*?\d+[a-z]?)(?=[\s,]|$)/i.exec(a)?.[1];
  // Só a rua: o mapa gratuito muitas vezes não tem o número da casa, e a rua já basta para a distância.
  const road = street?.replace(/[\s,]*\d+[a-z]?$/i, "").trim();
  return [...new Set([`${a}${city}`, street && street !== a ? `${street}, Rio de Janeiro, RJ` : "", road && road.length >= 5 ? `${road}, Rio de Janeiro, RJ` : ""].filter(Boolean) as string[])];
}

interface Hit { lat: string; lon: string; display_name?: string; address?: { road?: string; pedestrian?: string; house_number?: string; city?: string; town?: string; municipality?: string; village?: string } }
async function search(q: string, f: FetchFn): Promise<Hit[] | null> {
  const u = new URL("https://nominatim.openstreetmap.org/search");
  u.searchParams.set("q", q); u.searchParams.set("format", "jsonv2"); u.searchParams.set("addressdetails", "1"); u.searchParams.set("limit", "4");
  u.searchParams.set("countrycodes", "br"); u.searchParams.set("viewbox", RIO_BOX); u.searchParams.set("bounded", "1"); u.searchParams.set("accept-language", "pt-BR");
  try {
    const r = await f(u, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(3500) });
    if (!r.ok) return null;
    const j = await r.json();
    return Array.isArray(j) ? (j as Hit[]) : null;
  } catch { return null; }
}

// ───────────── Google (principal, quando há chave) ─────────────
interface GHit { geometry?: { location?: { lat: number; lng: number }; location_type?: string }; types?: string[]; formatted_address?: string; address_components?: { long_name: string; types: string[] }[] }
const G_STREET = new Set(["street_address", "premise", "subpremise", "route", "intersection", "establishment", "point_of_interest"]);
const inBox = (p: Point) => p.lng >= -43.80 && p.lng <= -42.95 && p.lat <= -22.70 && p.lat >= -23.10;
/** Localização pelo Google (Geocoding API, chave GOOGLE_MAPS_API_KEY no servidor). Devolve null quando o serviço
 *  não respondeu ou recusou a chave, para o chamador cair no OpenStreetMap; "não achei" é resposta, não falha. */
export async function geocodeGoogle(address: string, key: string, f: FetchFn = fetch): Promise<GeoResult | null> {
  const a = cleanAddress(address); const want = tokens(a.split(",")[0] ?? "");
  if (a.length < 5 || !want.length) return { ok: false, why: "not_found" };
  const u = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  u.searchParams.set("address", /rio de janeiro|niter[oó]i|\brj\b/i.test(a) ? a : `${a}, Rio de Janeiro, RJ`);
  u.searchParams.set("components", "country:BR"); u.searchParams.set("region", "br"); u.searchParams.set("language", "pt-BR");
  u.searchParams.set("bounds", "-23.10,-43.80|-22.70,-42.95"); u.searchParams.set("key", key);
  let j: { status?: string; results?: GHit[] };
  try { const r = await f(u, { signal: AbortSignal.timeout(3500) }); if (!r.ok) return null; j = await r.json(); } catch { return null; }
  if (j.status === "ZERO_RESULTS") return { ok: false, why: "not_found" };
  if (j.status !== "OK" || !Array.isArray(j.results)) { console.error("[geocode] google", j.status ?? "sem status"); return null; }
  // Só vale ponto em nível de rua ou melhor, dentro da região atendida, e da rua que a pessoa escreveu.
  const good = j.results.filter((h) => {
    const p = h.geometry?.location; const road = h.address_components?.find((c) => c.types.includes("route"))?.long_name;
    return !!p && inBox(p) && h.geometry?.location_type !== "APPROXIMATE" && (h.types ?? []).some((t) => G_STREET.has(t)) && !!road && tokens(road).some((t) => want.includes(t));
  });
  if (!good.length) return { ok: false, why: "not_found" };
  const first = good[0].geometry!.location!;
  if (good.some((h) => Math.hypot((h.geometry!.location!.lat - first.lat) * 111, (h.geometry!.location!.lng - first.lng) * 102) > 1.2)) return { ok: false, why: "not_found" };
  return { ok: true, point: { lat: first.lat, lng: first.lng }, label: (good[0].formatted_address ?? "").slice(0, 200),
    cities: (good[0].address_components ?? []).filter((c) => c.types.includes("administrative_area_level_2") || c.types.includes("locality")).map((c) => c.long_name) };
}

/** Localiza um endereço: Google quando há chave; OpenStreetMap sem chave ou quando o Google não respondeu. */
export async function geocode(address: string, f: FetchFn = fetch, env: Record<string, string | undefined> = process.env): Promise<GeoResult> {
  const key = env.GOOGLE_MAPS_API_KEY;
  if (key) { const g = await geocodeGoogle(address, key, f); if (g) return g; }
  return geocodeOsm(address, f);
}

export async function geocodeOsm(address: string, f: FetchFn = fetch): Promise<GeoResult> {
  const want = tokens(cleanAddress(address).split(",")[0] ?? "");
  const qs = queriesFor(address);
  if (!qs.length || !want.length) return { ok: false, why: "not_found" };
  let failed = 0;
  for (const q of qs) {
    const hits = await search(q, f);
    if (!hits) { failed++; continue; }
    // Só vale resultado em nível de rua, e da rua que a pessoa escreveu.
    const good = hits.filter((h) => { const road = h.address?.road ?? h.address?.pedestrian; return !!road && tokens(road).some((t) => want.includes(t)); })
      .map((h) => ({ lat: Number(h.lat), lng: Number(h.lon), label: h.display_name ?? "", cities: [h.address?.city, h.address?.town, h.address?.municipality, h.address?.village].filter((x): x is string => !!x && !/regi[aã]o/i.test(x)) })).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    if (!good.length) continue;
    // Ruas de mesmo nome em bairros diferentes: se os resultados ficam longe um do outro, não dá para saber qual é.
    const spread = Math.max(...good.map((p) => Math.hypot((p.lat - good[0].lat) * 111, (p.lng - good[0].lng) * 102)));
    if (spread > 1.2) continue;
    return { ok: true, point: { lat: good[0].lat, lng: good[0].lng }, label: good[0].label.slice(0, 200), cities: good[0].cities };
  }
  return { ok: false, why: failed === qs.length ? "unavailable" : "not_found" };
}

// ───────────── Bairro ou CEP (consulta "vocês entregam em…?") ─────────────
// Aqui o ponto é aproximado de propósito: o centro do bairro, ou a rua do CEP sem número. Serve para dizer se a
// região é atendida e a faixa provável; a taxa do pedido continua saindo do endereço completo.
export type AreaResult = { ok: true; point: Point; label: string; kind: "cep" | "bairro"; /** nome do lugar achado, quando o cliente usou apelido ou parte do nome */ name?: string; /** município do lugar, quando o mapa informa */ cities?: string[]; /** achado fora da região de busca do Rio (vale quando o município não veio) */ outside?: boolean } | { ok: false; why: "not_found" | "unavailable" };
/** Como o carioca chama os bairros. */
const NICK: Record<string, string> = { barra: "Barra da Tijuca", recreio: "Recreio dos Bandeirantes", copa: "Copacabana", jpa: "Jacarepaguá", ilha: "Ilha do Governador", "sao cristovao": "São Cristóvão", "vila da penha": "Vila da Penha", pechincha: "Pechincha", freguesia: "Freguesia (Jacarepaguá)" };
const CEP = /\b(\d{5})-?(\d{3})\b/;
const AREA_TYPES = new Set(["suburb", "neighbourhood", "quarter", "city_district", "borough", "city", "town", "municipality", "village", "residential", "administrative"]);
const G_AREA = new Set(["sublocality", "sublocality_level_1", "neighborhood", "locality", "administrative_area_level_2", "postal_code"]);

/** Rua e bairro de um CEP, pelo ViaCEP (gratuito, sem chave). null = serviço fora; false = CEP não existe.
 *  O serviço às vezes falha numa chamada e responde na seguinte: tenta duas vezes e registra o motivo da falha. */
export async function cepAddress(cep: string, f: FetchFn = fetch): Promise<{ street: string; district: string; city: string; uf: string } | null | false> {
  for (let i = 0; i < 2; i++) {
    try {
      const r = await f(`https://viacep.com.br/ws/${cep.replace(/\D/g, "")}/json/`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(3000) });
      if (r.status === 400) return false;
      if (!r.ok) { console.error("[geocode] viacep", r.status, `tentativa ${i + 1}`); continue; }
      const j = (await r.json()) as Record<string, unknown>;
      if (!j || j.erro === true || j.erro === "true") return false;
      const s = (k: string) => (typeof j[k] === "string" ? (j[k] as string).trim() : "");
      if (!s("localidade")) return false;
      return { street: s("logradouro"), district: s("bairro"), city: s("localidade"), uf: s("uf") };
    } catch (e) { console.error("[geocode] viacep", e instanceof Error ? e.name : "erro", `tentativa ${i + 1}`); }
  }
  return null;
}

async function areaOsm(name: string, city: string, f: FetchFn, anywhere = false): Promise<AreaResult> {
  const u = new URL("https://nominatim.openstreetmap.org/search");
  u.searchParams.set("q", `${name}, ${city}`); u.searchParams.set("format", "jsonv2"); u.searchParams.set("limit", "5"); u.searchParams.set("addressdetails", "1");
  u.searchParams.set("countrycodes", "br"); u.searchParams.set("accept-language", "pt-BR");
  if (!anywhere) { u.searchParams.set("viewbox", RIO_BOX); u.searchParams.set("bounded", "1"); }
  let hits: { lat: string; lon: string; name?: string; display_name?: string; addresstype?: string; type?: string; address?: { city?: string; town?: string; village?: string; municipality?: string } }[];
  try {
    const r = await f(u, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(3500) });
    if (!r.ok) return { ok: false, why: "unavailable" };
    const j = await r.json(); if (!Array.isArray(j)) return { ok: false, why: "unavailable" };
    hits = j;
  } catch { return { ok: false, why: "unavailable" }; }
  const flat = (x: string) => norm(x).replace(/[^a-z0-9]+/g, " ").trim();
  const want = flat(name);
  const nameOf = (h: (typeof hits)[number]) => h.name ?? h.display_name?.split(",")[0] ?? "";
  // Rua não é bairro: "Itaipava" não pode virar a "Rua Itaipava" do Rio (em 24/12 a bateria mostrou "Entregamos sim em
  // Rua Itaipava" para quem perguntou da cidade). Só vale rua se o cliente escreveu a palavra.
  const STREET = /^(rua|r|avenida|av|travessa|tv|estrada|estr|alameda|rodovia|rod|ladeira|beco|largo|pra[cç]a|viela|via|servid[aã]o|caminho)\b/i;
  const areas = hits.filter((h) => AREA_TYPES.has(h.addresstype ?? h.type ?? "") && (!STREET.test(flat(nameOf(h))) || STREET.test(want)));
  // O nome exato vale primeiro; depois, um bairro cujo nome contém o que foi dito ("Barra" → "Barra da Tijuca").
  const hit = areas.find((h) => flat(nameOf(h)) === want) ?? areas.find((h) => ` ${flat(nameOf(h))} `.includes(` ${want} `));
  const p = hit ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lng) || (!anywhere && !inBox(p))) return { ok: false, why: "not_found" };
  return { ok: true, point: p, label: (hit!.display_name ?? name).slice(0, 200), kind: "bairro", ...(flat(nameOf(hit!)) !== want ? { name: nameOf(hit!).slice(0, 80) } : {}), ...(inBox(p) ? {} : { outside: true }),
    // O município pode vir em campos diferentes conforme o lugar: guarda todos os candidatos.
    cities: [hit!.address?.city, hit!.address?.town, hit!.address?.municipality, hit!.address?.village].filter((x): x is string => !!x && !/regi[aã]o/i.test(x)) };
}
async function areaGoogle(q: string, key: string, f: FetchFn): Promise<AreaResult | null> {
  const u = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  u.searchParams.set("address", q); u.searchParams.set("components", "country:BR"); u.searchParams.set("region", "br"); u.searchParams.set("language", "pt-BR");
  u.searchParams.set("bounds", "-23.10,-43.80|-22.70,-42.95"); u.searchParams.set("key", key);
  let j: { status?: string; results?: GHit[] };
  try { const r = await f(u, { signal: AbortSignal.timeout(3500) }); if (!r.ok) return null; j = await r.json(); } catch { return null; }
  if (j.status === "ZERO_RESULTS") return { ok: false, why: "not_found" };
  if (j.status !== "OK" || !Array.isArray(j.results)) { console.error("[geocode] google area", j.status ?? "sem status"); return null; }
  const areas = j.results.filter((h) => !!h.geometry?.location && (h.types ?? []).some((t) => G_AREA.has(t)));
  const hit = areas.find((h) => inBox(h.geometry!.location!)) ?? areas[0];
  if (!hit) return { ok: false, why: "not_found" };
  const p = hit.geometry!.location!;
  const cities = (hit.address_components ?? []).filter((c) => c.types.includes("administrative_area_level_2") || c.types.includes("locality")).map((c) => c.long_name);
  return { ok: true, point: { lat: p.lat, lng: p.lng }, label: (hit.formatted_address ?? q).slice(0, 200), kind: (hit.types ?? []).includes("postal_code") ? "cep" : "bairro", cities, ...(inBox(p) ? {} : { outside: true }) };
}

/** Localiza um bairro ("Tijuca", "Icaraí, Niterói") ou um CEP. Um endereço com rua vai por `geocode`. */
export async function geocodeArea(place: string, f: FetchFn = fetch, env: Record<string, string | undefined> = process.env): Promise<AreaResult> {
  const key = env.GOOGLE_MAPS_API_KEY;
  const cep = CEP.exec(place);
  if (cep) {
    const code = `${cep[1]}-${cep[2]}`;
    const a = await cepAddress(code, f);
    if (a === false) return { ok: false, why: "not_found" };
    if (a) {
      const label = [a.street, a.district, a.city].filter(Boolean).join(", ");
      // Com a rua do CEP dá para localizar melhor; se a rua não for achada, vale o centro do bairro.
      if (a.street) { const g = await geocode(`${a.street}, ${a.district}, ${a.city}, ${a.uf}`, f, env); if (g.ok) return { ok: true, point: g.point, label, kind: "cep" }; }
      if (a.district) { const r = (key ? await areaGoogle(`${a.district}, ${a.city}, ${a.uf}`, key, f) : null) ?? await areaOsm(a.district, `${a.city}, ${a.uf}`, f); return r.ok ? { ...r, label, kind: "cep" } : r; }
      return { ok: false, why: "not_found" };
    }
    if (key) { const g = await areaGoogle(`${code}, Brasil`, key, f); if (g) return g.ok ? { ...g, kind: "cep" } : g; }
    return { ok: false, why: "unavailable" };
  }
  const name = place.replace(/\s+/g, " ").replace(/^[\s,]+|[\s,.?!]+$/g, "").replace(/^(?:cidade|bairro|munic[ií]pio|regi[aã]o|distrito)(?:\s+d[eoa]s?)?\s+/i, "").trim();
  if (name.length < 3 || name.length > 80) return { ok: false, why: "not_found" };
  const [said, ...rest] = name.split(",").map((x) => x.trim()).filter(Boolean);
  const nick = rest.length ? undefined : NICK[norm(said).replace(/[^a-z0-9]+/g, " ").trim()];
  const first = nick ?? said;
  const city = rest.join(", ") || "Rio de Janeiro, RJ";
  const prefixed = /^\s*(?:cidade|bairro|munic[ií]pio|regi[aã]o|distrito)\b/i.test(place);
  const named = <T extends AreaResult>(r: T): T => (r.ok && !r.name && (nick || prefixed) ? { ...r, name: nick ?? first } : r);
  if (key) { const g = await areaGoogle(`${first}, ${city}`, key, f); if (g) return named(g); }
  const r = named(await areaOsm(first.replace(/\s*\(.*\)$/, ""), city, f));
  if (r.ok || r.why === "unavailable") return r;
  // "Niterói" ou "Duque de Caxias" sozinhos são cidades, não bairros do Rio.
  const near = rest.length ? r : named(await areaOsm(first, "RJ", f));
  if (near.ok || near.why === "unavailable") return near;
  // Nada na região atendida: procura no estado e depois no país, para dizer que é outra cidade em vez de "não achei".
  const st = named(await areaOsm(first, rest.length ? `${rest.join(", ")}, Brasil` : "Rio de Janeiro, Brasil", f, true));
  if (st.ok || st.why === "unavailable") return st;
  return named(await areaOsm(first, "Brasil", f, true));
}
