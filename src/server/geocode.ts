// Localiza um endereço (latitude e longitude). Com a chave GOOGLE_MAPS_API_KEY usa o Google (acha o número da casa);
// sem ela, ou se o Google falhar, usa o Nominatim, o buscador do OpenStreetMap: gratuito, sem chave, para volume
// baixo (um pedido por vez, com identificação do aplicativo, como a política de uso pede).
// É conservador: só devolve um ponto quando achou a RUA certa e os resultados não se contradizem. Em qualquer
// outra situação devolve "não achei" (a equipe confirma a taxa), e falha de rede é dita como falha, não como "não achei".
import type { Point } from "../domain/delivery";

type FetchFn = typeof fetch;
export type GeoResult = { ok: true; point: Point; label: string } | { ok: false; why: "not_found" | "unavailable" };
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
  const street = /^(.*?\d+[a-z]?)(?=\s*(?:,|$))/i.exec(a)?.[1];
  return [...new Set([`${a}${city}`, street && street !== a ? `${street}, Rio de Janeiro, RJ` : ""].filter(Boolean) as string[])];
}

interface Hit { lat: string; lon: string; display_name?: string; address?: { road?: string; pedestrian?: string; house_number?: string } }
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
  return { ok: true, point: { lat: first.lat, lng: first.lng }, label: (good[0].formatted_address ?? "").slice(0, 200) };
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
      .map((h) => ({ lat: Number(h.lat), lng: Number(h.lon), label: h.display_name ?? "" })).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    if (!good.length) continue;
    // Ruas de mesmo nome em bairros diferentes: se os resultados ficam longe um do outro, não dá para saber qual é.
    const spread = Math.max(...good.map((p) => Math.hypot((p.lat - good[0].lat) * 111, (p.lng - good[0].lng) * 102)));
    if (spread > 1.2) continue;
    return { ok: true, point: { lat: good[0].lat, lng: good[0].lng }, label: good[0].label.slice(0, 200) };
  }
  return { ok: false, why: failed === qs.length ? "unavailable" : "not_found" };
}
