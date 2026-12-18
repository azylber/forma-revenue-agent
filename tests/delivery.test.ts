import { test } from "node:test";
import assert from "node:assert/strict";
import { distanceKm, quoteDelivery, sameAddress, type DeliveryRule } from "../src/domain/delivery";
import { cleanAddress, geocode as geocodeAny, geocodeGoogle, geocodeOsm as geocode, queriesFor } from "../src/server/geocode";

const RULE: DeliveryRule = { originAddress: "x", tiers: [{ upToKm: 6, fee: 6.9 }, { upToKm: 10, fee: 9.9 }], teamAreas: /niter[oó]i/i };
const O = { lat: -22.9130, lng: -43.2130 };
const north = (km: number) => ({ lat: O.lat + km / 111.195, lng: O.lng });

test("faixas: até 6 km R$ 6,90; de 6 a 10 km R$ 9,90; acima de 10 km a equipe decide", () => {
  assert.ok(Math.abs(distanceKm(O, north(5)) - 5) < 0.01);
  assert.deepEqual(quoteDelivery(RULE, O, north(3.2), "a"), { kind: "fee", fee: 6.9, km: 3.2, address: "a" });
  assert.equal((quoteDelivery(RULE, O, north(6), "a") as { fee: number }).fee, 6.9, "6 km exatos ainda é a primeira faixa");
  assert.equal((quoteDelivery(RULE, O, north(6.1), "a") as { fee: number }).fee, 9.9);
  assert.equal((quoteDelivery(RULE, O, north(10), "a") as { fee: number }).fee, 9.9);
  assert.deepEqual(quoteDelivery(RULE, O, north(10.1), "a"), { kind: "team", reason: "far", km: 10.1, address: "a" });
});
test("sem localização não há chute; Niterói sempre vai para a equipe", () => {
  assert.deepEqual(quoteDelivery(RULE, O, null, "a"), { kind: "team", reason: "not_found", address: "a" });
  assert.deepEqual(quoteDelivery(RULE, null, north(2), "a", "unavailable"), { kind: "team", reason: "unavailable", address: "a" });
  assert.equal(quoteDelivery(RULE, O, north(2), "Rua X, 10, Icaraí, Niterói").kind, "team");
  assert.ok(sameAddress(" Rua  A, 10 ", "rua a, 10") && !sameAddress("Rua A, 10", "Rua A, 12"));
});

test("endereço limpo: sem CEP nem complemento; consultas da mais completa para a mais simples", () => {
  assert.equal(cleanAddress("Rua Barão de Mesquita, 314, apto 302 bloco 2, Tijuca - CEP 20540-006"), "Rua Barão de Mesquita, 314, Tijuca");
  assert.deepEqual(queriesFor("Rua Barão de Mesquita, 314, ap 302, Tijuca"), ["Rua Barão de Mesquita, 314, Tijuca, Rio de Janeiro, RJ", "Rua Barão de Mesquita, 314, Rio de Janeiro, RJ"]);
  assert.deepEqual(queriesFor("oi"), []);
});

const hit = (lat: number, lon: number, road: string | null) => ({ lat: String(lat), lon: String(lon), display_name: `${road}, Rio`, address: road ? { road } : { suburb: "Tijuca" } });
const fake = (answers: (unknown[] | number | Error)[]) => { let i = 0; const seen: string[] = []; return Object.assign((async (u: URL, init: { headers: Record<string, string> }) => { seen.push(`${u.searchParams.get("q")}|${init.headers["User-Agent"]}`); const a = answers[Math.min(i++, answers.length - 1)]; if (a instanceof Error) throw a; return typeof a === "number" ? new Response("x", { status: a }) : new Response(JSON.stringify(a), { status: 200 }); }) as never, { seen }); };

test("localização: só aceita a rua certa, e resultados que não se contradizem", async () => {
  const ok = fake([[hit(-22.925, -43.235, "Rua Barão de Mesquita")]]);
  const r = await geocode("Rua Barão de Mesquita, 314, apto 302, Tijuca", ok);
  assert.deepEqual(r.ok && r.point, { lat: -22.925, lng: -43.235 });
  assert.match((ok as unknown as { seen: string[] }).seen[0], /Tijuca, Rio de Janeiro, RJ\|FormaAgents/);
  // só o bairro, ou outra rua: não vale; tenta a consulta mais simples e, sem achar, diz que não achou
  assert.deepEqual(await geocode("Rua Barão de Mesquita, 314, Tijuca", fake([[hit(-22.92, -43.23, null)], [hit(-22.9, -43.2, "Rua das Flores")]])), { ok: false, why: "not_found" });
  // mesma rua em dois bairros distantes: ambíguo
  assert.deepEqual(await geocode("Rua São João, 10", fake([[hit(-22.90, -43.20, "Rua São João"), hit(-22.98, -43.40, "Rua São João")]])), { ok: false, why: "not_found" });
  // pedaços da mesma rua, perto um do outro: aceita
  assert.equal((await geocode("Rua São João, 10", fake([[hit(-22.900, -43.200, "Rua São João"), hit(-22.902, -43.201, "Rua São João")]]))).ok, true);
});
test("falha do serviço é 'indisponível', não 'endereço não encontrado'", async () => {
  assert.deepEqual(await geocode("Rua A Bela, 10, Tijuca", fake([503])), { ok: false, why: "unavailable" });
  assert.deepEqual(await geocode("Rua A Bela, 10, Tijuca", fake([new Error("timeout")])), { ok: false, why: "unavailable" });
  assert.deepEqual(await geocode("Rua A Bela, 10, Tijuca", fake([503, []])), { ok: false, why: "not_found" });
});

const g = (lat: number, lng: number, road: string | null, type = "street_address", loc = "ROOFTOP") => ({ geometry: { location: { lat, lng }, location_type: loc }, types: [type], formatted_address: `${road}, Rio`, address_components: road ? [{ long_name: road, types: ["route"] }] : [] });
const gfetch = (body: unknown, status = 200) => { const seen: string[] = []; return Object.assign((async (u: URL) => { seen.push(String(u)); return new Response(JSON.stringify(body), { status }); }) as never, { seen }); };

test("Google: aceita ponto em nível de rua, da rua certa e dentro da região; o resto é 'não achei'", async () => {
  const f = gfetch({ status: "OK", results: [g(-22.925, -43.235, "Rua Barão de Mesquita")] });
  assert.deepEqual(await geocodeGoogle("Rua Barão de Mesquita, 314, apto 302, Tijuca", "K", f), { ok: true, point: { lat: -22.925, lng: -43.235 }, label: "Rua Barão de Mesquita, Rio" });
  const url = (f as unknown as { seen: string[] }).seen[0];
  assert.match(url, /maps\.googleapis\.com\/maps\/api\/geocode\/json/); assert.match(url, /components=country%3ABR/); assert.match(url, /key=K/); assert.doesNotMatch(url, /apto|302/);
  const nf = { ok: false, why: "not_found" };
  assert.deepEqual(await geocodeGoogle("Rua Barão de Mesquita, 314", "K", gfetch({ status: "OK", results: [g(-22.92, -43.23, null, "sublocality", "APPROXIMATE")] })), nf, "só o bairro");
  assert.deepEqual(await geocodeGoogle("Rua Barão de Mesquita, 314", "K", gfetch({ status: "OK", results: [g(-22.92, -43.23, "Rua das Flores")] })), nf, "outra rua");
  assert.deepEqual(await geocodeGoogle("Rua Barão de Mesquita, 314", "K", gfetch({ status: "OK", results: [g(-23.55, -46.63, "Rua Barão de Mesquita")] })), nf, "fora da região");
  assert.deepEqual(await geocodeGoogle("Rua São João, 10", "K", gfetch({ status: "OK", results: [g(-22.90, -43.20, "Rua São João", "route", "GEOMETRIC_CENTER"), g(-22.98, -43.40, "Rua São João", "route", "GEOMETRIC_CENTER")] })), nf, "ambíguo");
  assert.deepEqual(await geocodeGoogle("Rua Barão de Mesquita, 314", "K", gfetch({ status: "ZERO_RESULTS", results: [] })), nf);
});
test("chave recusada ou Google fora do ar: cai no OpenStreetMap; sem chave, nem chama o Google", async () => {
  assert.equal(await geocodeGoogle("Rua Barão de Mesquita, 314", "K", gfetch({ status: "REQUEST_DENIED" })), null);
  assert.equal(await geocodeGoogle("Rua Barão de Mesquita, 314", "K", gfetch({}, 500)), null);
  const seen: string[] = [];
  const both = (async (u: URL) => { seen.push(u.hostname); return u.hostname.includes("googleapis") ? new Response(JSON.stringify({ status: "REQUEST_DENIED" }), { status: 200 }) : new Response(JSON.stringify([hit(-22.925, -43.235, "Rua Barão de Mesquita")]), { status: 200 }); }) as never;
  assert.equal((await geocodeAny("Rua Barão de Mesquita, 314, Tijuca", both, { GOOGLE_MAPS_API_KEY: "K" })).ok, true);
  assert.deepEqual(seen, ["maps.googleapis.com", "nominatim.openstreetmap.org"]);
  seen.length = 0;
  await geocodeAny("Rua Barão de Mesquita, 314, Tijuca", both, {});
  assert.deepEqual(seen, ["nominatim.openstreetmap.org"]);
});
