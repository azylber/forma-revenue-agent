import { test } from "node:test";
import assert from "node:assert/strict";
import { distanceKm, inCaseCity, quoteDelivery, sameAddress, type DeliveryRule } from "../src/domain/delivery";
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
  assert.deepEqual(queriesFor("Rua Barão de Mesquita, 314, ap 302, Tijuca"), ["Rua Barão de Mesquita, 314, Tijuca, Rio de Janeiro, RJ", "Rua Barão de Mesquita, 314, Rio de Janeiro, RJ", "Rua Barão de Mesquita, Rio de Janeiro, RJ"]);
  // texto solto depois do número (caso de 21/12: "211 apto 607 laranja") não impede achar a rua
  assert.deepEqual(queriesFor("Rua General Cristóvão Barcelos, 211 apto 607 laranja"), ["Rua General Cristóvão Barcelos, 211 laranja, Rio de Janeiro, RJ", "Rua General Cristóvão Barcelos, 211, Rio de Janeiro, RJ", "Rua General Cristóvão Barcelos, Rio de Janeiro, RJ"]);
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
  assert.deepEqual(await geocodeGoogle("Rua Barão de Mesquita, 314, apto 302, Tijuca", "K", f), { ok: true, point: { lat: -22.925, lng: -43.235 }, label: "Rua Barão de Mesquita, Rio", cities: [] });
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

// ───────────── "Vocês entregam em…?": bairro, CEP, taxa provável ─────────────
import { cepAddress, geocodeArea } from "../src/server/geocode";
import { carouselIntro, firstOrderCoupon, neutral, pixPending, placeAnswer, systemPrompt } from "../src/server/wa-agent";

const net = (routes: Record<string, unknown>) => (async (u: URL | string) => {
  const url = String(u); const k = Object.keys(routes).find((x) => url.includes(x));
  const v = k ? routes[k] : 404;
  return typeof v === "number" ? { ok: false, status: v, json: async () => ({}) } : { ok: true, status: 200, json: async () => v };
}) as unknown as typeof fetch;
const TIJUCA = { lat: "-22.9320", lon: "-43.2410", name: "Tijuca", display_name: "Tijuca, Rio de Janeiro", addresstype: "suburb" };

test("bairro: só vale o bairro com o nome pedido, dentro da região; rua de mesmo nome não serve", async () => {
  const r = await geocodeArea("Tijuca", net({ "nominatim": [{ ...TIJUCA, name: "Rua Tijuca", addresstype: "road" }, TIJUCA] }), {});
  assert.ok(r.ok && r.kind === "bairro" && r.point.lat === -22.932);
  const other = await geocodeArea("Tijuca", net({ "nominatim": [{ ...TIJUCA, name: "Barra da Tijuca" }] }), {});
  assert.ok(other.ok && other.name === "Barra da Tijuca", "sem o bairro exato, vale o que contém o nome, e a resposta diz qual foi");
  assert.deepEqual(await geocodeArea("Tijuca", net({ "nominatim": [{ ...TIJUCA, name: "Méier" }] }), {}), { ok: false, why: "not_found" });
  assert.deepEqual(await geocodeArea("Tijuca", net({ "nominatim": 503 }), {}), { ok: false, why: "unavailable" });
});
test("CEP: o ViaCEP dá a rua e o bairro; CEP que não existe é 'não achei', serviço fora é 'indisponível'", async () => {
  assert.deepEqual(await cepAddress("20270-003", net({ viacep: { logradouro: "Rua do Matoso", bairro: "Praça da Bandeira", localidade: "Rio de Janeiro", uf: "RJ" } })), { street: "Rua do Matoso", district: "Praça da Bandeira", city: "Rio de Janeiro", uf: "RJ" });
  assert.equal(await cepAddress("00000-000", net({ viacep: { erro: "true" } })), false);
  assert.equal(await cepAddress("20270-003", net({ viacep: 500 })), null);
  const r = await geocodeArea("meu cep é 20540006", net({ viacep: { logradouro: "", bairro: "Tijuca", localidade: "Rio de Janeiro", uf: "RJ" }, nominatim: [TIJUCA] }), {});
  assert.ok(r.ok && r.kind === "cep" && /Tijuca/.test(r.label));
  assert.deepEqual(await geocodeArea("20540-006", net({ viacep: 500 }), {}), { ok: false, why: "unavailable" });
});

test("CEP: o ViaCEP que falha numa chamada e responde na seguinte ainda dá o endereço (bateria de 29/12/2026)", async () => {
  let n = 0; const ok = { logradouro: "Rua Visconde de Pirajá", bairro: "Ipanema", localidade: "Rio de Janeiro", uf: "RJ" };
  const flaky = (async () => (++n === 1 ? { ok: false, status: 503, json: async () => ({}) } : { ok: true, status: 200, json: async () => ok })) as unknown as typeof fetch;
  assert.deepEqual(await cepAddress("22410-003", flaky), { street: "Rua Visconde de Pirajá", district: "Ipanema", city: "Rio de Janeiro", uf: "RJ" });
  assert.equal(n, 2);
  let m = 0; const thrown = (async () => { if (++m === 1) throw new Error("timeout"); return { ok: true, status: 200, json: async () => ok }; }) as unknown as typeof fetch;
  assert.ok(await cepAddress("22410-003", thrown));
  let k = 0; const down = (async () => { k++; return { ok: false, status: 503, json: async () => ({}) }; }) as unknown as typeof fetch;
  assert.equal(await cepAddress("22410-003", down), null); assert.equal(k, 2, "duas tentativas e só");
  let z = 0; const none = (async () => { z++; return { ok: true, status: 200, json: async () => ({ erro: "true" }) }; }) as unknown as typeof fetch;
  assert.equal(await cepAddress("00000-000", none), false); assert.equal(z, 1, "CEP que não existe não é tentado de novo");
});

const LAM = { catalogClient: "leveamesa", flow: null } as const;
const repoAt = (origin: { lat: number; lng: number }, area: Awaited<ReturnType<typeof geocodeArea>>, street?: { lat: number; lng: number }) => ({
  locate: async (a: string) => (/matoso/i.test(a) ? { ok: true as const, point: origin, label: "" } : street ? { ok: true as const, point: street, label: "" } : { ok: false as const, why: "not_found" as const }),
  locateArea: async () => area,
});
test("resposta de área: dentro da faixa diz a taxa e avisa que é aproximado; longe ou Niterói vai para a equipe; sem achar, pede a rua", async () => {
  const near = await placeAnswer("Tijuca", LAM, repoAt(O, { ok: true, point: north(3.2), label: "Tijuca", kind: "bairro" }));
  assert.match(near!, /^Entregamos sim em \*Tijuca\*! A taxa de entrega é de R\$\s?6,90 \(grátis em pedidos a partir de R\$\s?200,00\)\. E o pedido mínimo é de R\$\s?35,00\. Com o endereço completo eu confirmo o valor certinho\./);
  const second = await placeAnswer("22041-001", LAM, repoAt(O, { ok: true, point: north(8), label: "Rua Tonelero, Copacabana, Rio de Janeiro", kind: "cep" }));
  assert.match(second!, /Entregamos sim em \*22041-001 \(Rua Tonelero, Copacabana, Rio de Janeiro\)\*!.*R\$\s?9,90/);
  const far = await placeAnswer("Santa Cruz", LAM, repoAt(O, { ok: true, point: north(48.9), label: "Santa Cruz", kind: "bairro" }));
  assert.match(far!, /^Para \*Santa Cruz\* quem vê a entrega é a nossa equipe, caso a caso\. Quer que eu te passe o contato da nossa equipe\?$/);
  const mid = await placeAnswer("Jacarepaguá", LAM, repoAt(O, { ok: true, point: north(15), label: "Jacarepaguá", kind: "bairro" }));
  assert.match(mid!, /^Entregamos sim em \*Jacarepaguá\*! Para essa região o pedido mínimo é de R\$\s?300,00, e a entrega não tem taxa\. Só um detalhe: aos fins de semana a área de entrega é reduzida e não chega até aí, então para lá a entrega é de segunda a sexta\./);
  assert.match(near!, /E o pedido mínimo é de R\$\s?35,00\./);
  assert.ok(!/fins de semana/.test(near!), "dentro de 10 km o fim de semana não muda nada");
  assert.match((await placeAnswer("Icaraí, Niterói", LAM, repoAt(O, { ok: false, why: "not_found" })))!, /pedido mínimo e o prazo são diferentes, então quem confirma a entrega e a taxa é a nossa equipe/);
  assert.match((await placeAnswer("Xyzlândia", LAM, repoAt(O, { ok: false, why: "not_found" })))!, /Não achei \*Xyzlândia\* aqui no mapa/);
  assert.match((await placeAnswer("Tijuca", LAM, repoAt(O, { ok: false, why: "unavailable" })))!, /Não consegui consultar a distância agora/);
  // endereço com rua e número: conta exata, sem "cerca de"
  const exact = await placeAnswer("Rua Barão de Mesquita, 314, Tijuca", LAM, repoAt(O, { ok: false, why: "not_found" }, north(2.5)));
  assert.match(exact!, /^Entregamos sim em /); assert.ok(!/cerca de|valor certinho/.test(exact!));
  assert.ok(![near, second, far, mid, exact].some((t) => /📍|Olha só/.test(t!)), "resposta com jeito de gente, sem marcador de robô");
  assert.equal(await placeAnswer("Tijuca", { catalogClient: null, flow: null }, repoAt(O, { ok: false, why: "not_found" })), null, "empresa sem regra de entrega: o sistema não responde");
});

test("Pix que não vai na hora é explicado; cupom de primeira compra não vale para quem já pediu", () => {
  const base = { lines: [{ id: "F1", name: "x", qty: 1, unit: 250, total: 250 }], subtotal: 250, freeDelivery: true, payment: "pix" as const };
  assert.match(pixPending({ ...base, delivery: { kind: "team", reason: "far", km: 48.9, address: "a" } }, LAM)!, /quem envia é a nossa equipe.*entrega para este endereço ainda precisa ser confirmada/);
  assert.match(pixPending({ ...base, notes: "cupom PEDIDO1" }, LAM)!, /depois de conferir o cupom/);
  assert.equal(pixPending({ ...base, delivery: { kind: "fee", fee: 6.9, km: 3, address: "a" } }, LAM), null, "total final: o código vai na hora");
  assert.equal(pixPending({ ...base, payment: "cartao_entrega" }, LAM), null);
  assert.equal(firstOrderCoupon({ lastOrder: null }), true);
  assert.equal(firstOrderCoupon({ lastOrder: { ...base } }), false);
});

test("pacote montado oferece também 15 pratos; a fala da marca não usa gênero", () => {
  const p10 = { meals: 10, each: 2, total: 270, pct: 10 }, p15 = { meals: 15, each: 3, total: 382.5, pct: 15 };
  const t = carouselIntro("Separei estes pra você 👇", { layout: true, count: 5, packs: [p10, p15] });
  assert.match(t, /📦 \*10 refeições — R\$\s?270,00\*\n2 unidades de cada um dos 5 pratos sugeridos\.\nR\$\s?27,00 por refeição · \*10% OFF\*\n\n📦 \*15 refeições — R\$\s?382,50\*\n3 unidades de cada um dos 5 pratos sugeridos\.\nR\$\s?25,50 por refeição · \*15% OFF\*/);
  assert.ok(!/15 refeições/.test(carouselIntro("Oi 👇", { layout: true, count: 5, packs: [p10] })));
  assert.equal(neutral("Obrigado, Vinicius! Anotei."), "Agradeço, Vinicius! Anotei.");
  assert.equal(neutral("Muito obrigada! Seja bem-vinda."), "Agradeço! Que bom ter você por aqui.");
  assert.equal(neutral("Fico feliz em ajudar."), "Fico feliz em ajudar.");
});

test("instruções da Leve à Mesa: horários e janelas, todos os vales, troco, contaminação cruzada, área e cupom", () => {
  const p = systemPrompt([], { catalogClient: "leveamesa", teamNote: null, flow: null });
  for (const re of [/segunda a quinta, das 9h às 22h; sexta, das 9h às 17h; sábado e domingo, das 11h às 17h/, /área de entrega é reduzida\./, /Pedido mínimo: R\$ 35 .* de 10 a 20 km o pedido mínimo é R\$ 300 e não há taxa de entrega; acima de 20 km a equipe avalia/, /por aqui você vende só os congelados/, /9h às 12h; 12h às 16h; 16h às 18h; 18h às 22h/, /TODOS os vales-refeição e vales-alimentação/, /Green Card/, /levamos troco, sim.*troco por Pix/i, /contaminação cruzada/, /check_place/, /PEDIDO1 vale só para a primeira compra/, /15 refeições = 3 unidades de cada/, /nunca escreva só "2 de cada" ou "3 de cada"/, /Congelados são o padrão/, /Nunca prometa disponibilidade nem entrega imediata/, /peça primeiro o CEP com o endereço completo/, /FORA do horário: diga que agora estamos fechados/, /hoje não entregamos mais, porque já estamos fora do horário de atendimento/, /"O de sempre" e "Quero variar"/])
    assert.match(p, re);
  assert.ok(!/horário exato de entrega\), não diga/.test(p), "o atendente não empurra mais o horário de entrega para a equipe");
  const other = systemPrompt([], { catalogClient: null, teamNote: null, flow: null });
  assert.ok(!/Green Card|contaminação cruzada/.test(other), "fatos da Leve à Mesa não vazam para outras empresas");
});

test("apelido de bairro: 'Barra' é a Barra da Tijuca, e a resposta diz o nome certo; o palpite do atendente sobre entrega sai", async () => {
  const BARRA = { lat: "-23.0004", lon: "-43.3659", name: "Barra da Tijuca", display_name: "Barra da Tijuca, Rio de Janeiro", addresstype: "suburb" };
  const asked: string[] = [];
  const f = (async (u: URL | string) => { asked.push(String(u)); return { ok: true, status: 200, json: async () => [BARRA] }; }) as unknown as typeof fetch;
  const r = await geocodeArea("Barra", f, {});
  assert.ok(r.ok && r.name === "Barra da Tijuca");
  assert.match(decodeURIComponent(asked[0]), /q=Barra\+da\+Tijuca|q=Barra da Tijuca/);
  // sem apelido cadastrado: vale o bairro cujo nome contém o que foi dito
  const part = await geocodeArea("Guaratiba", (async () => ({ ok: true, status: 200, json: async () => [{ ...BARRA, name: "Barra de Guaratiba" }] })) as unknown as typeof fetch, {});
  assert.ok(part.ok && part.name === "Barra de Guaratiba");
  const ans = await placeAnswer("Barra", LAM, repoAt(O, { ok: true, point: north(19.6), label: "Barra da Tijuca, Rio", kind: "bairro", name: "Barra da Tijuca" }));
  assert.match(ans!, /^Entregamos sim em \*Barra da Tijuca\*! Para essa região o pedido mínimo é de R\$\s?300,00, e a entrega não tem taxa\. Só um detalhe: aos fins de semana a área de entrega é reduzida/);
  const { withoutDeliveryTalk } = await import("../src/server/wa-agent");
  assert.equal(withoutDeliveryTalk("Olha só 😊 Pelo que tenho aqui, a Barra fica para a equipe confirmar. Hoje é sábado, e aos sábados só entregamos até 10 km da nossa cozinha. Se quiser, já me passa a rua e o número da Barra que eu verifico a distância pra você."), "");
  assert.equal(withoutDeliveryTalk("Olha só 😊"), "", "frase de ligação solta não é jeito de gente falar");
  assert.equal(withoutDeliveryTalk("Temos sim opções veganas! A entrega eu vejo já."), "Temos sim opções veganas!");
});

test("de 10 a 20 km: sem taxa e pedido mínimo de R$ 300; acima de 20 km a equipe decide", async () => {
  const { LEVE_DELIVERY } = await import("../src/server/wa-agent");
  assert.deepEqual(quoteDelivery(LEVE_DELIVERY, O, north(20), "a"), { kind: "fee", fee: 0, km: 20, address: "a", minOrder: 300, beyond: true });
  assert.deepEqual(quoteDelivery(LEVE_DELIVERY, O, north(20.1), "a"), { kind: "team", reason: "far", km: 20.1, address: "a" });
  assert.deepEqual(quoteDelivery(LEVE_DELIVERY, O, north(10), "a"), { kind: "fee", fee: 9.9, km: 10, address: "a", minOrder: 35 });
});

test("outra cidade: 'Cidade Itaipava' é achada fora da região e a resposta é que não entregamos lá", async () => {
  const ITAIPAVA = { lat: "-22.3836", lon: "-43.1326", name: "Itaipava", display_name: "Itaipava, Petrópolis, Rio de Janeiro", addresstype: "suburb" };
  const asked: string[] = [];
  const f = (async (u: URL | string) => { const url = decodeURIComponent(String(u)); asked.push(url); return { ok: true, status: 200, json: async () => (url.includes("bounded=1") ? [] : [ITAIPAVA]) }; }) as unknown as typeof fetch;
  const r = await geocodeArea("Cidade Itaipava", f, {});
  assert.ok(r.ok && r.outside === true && r.kind === "bairro" && r.name === "Itaipava", "a resposta usa o nome do lugar, sem a palavra 'cidade'");
  assert.ok(asked.every((u) => !/q=Cidade/.test(u)), "a palavra 'cidade' não entra na busca");
  assert.ok(asked.slice(0, 2).every((u) => u.includes("bounded=1")) && !asked.at(-1)!.includes("bounded=1"), "primeiro a região atendida, depois fora dela");
  const again = await geocodeArea("Cidade Itaipava, Petrópolis, RJ", f, {});
  assert.ok(again.ok && again.outside === true);
  const ans = await placeAnswer("Cidade Itaipava", LAM, repoAt(O, { ok: true, point: { lat: -22.3836, lng: -43.1326 }, label: "Itaipava, Petrópolis", kind: "bairro", name: "Itaipava", outside: true }));
  assert.match(ans!, /^\*Itaipava\* fica fora da nossa área de entrega, que é a cidade do Rio de Janeiro e Niterói\. Infelizmente por lá a gente não entrega\.$/);
  // dentro da região continua igual
  const tij = await geocodeArea("Tijuca", net({ nominatim: [TIJUCA] }), {});
  assert.ok(tij.ok && !tij.outside);
});

test("fora é o que está fora do que o site publica: município decide, não a distância nem um retângulo no mapa", async () => {
  const { servedCity } = await import("../src/domain/delivery");
  const { LEVE_DELIVERY } = await import("../src/server/wa-agent");
  assert.equal(servedCity(LEVE_DELIVERY, ["Rio de Janeiro"]), true);
  assert.equal(servedCity(LEVE_DELIVERY, ["niteroi"]), true);
  assert.equal(servedCity(LEVE_DELIVERY, ["São João de Meriti"]), false, "Baixada saiu da área garantida");
  assert.equal(servedCity({ cities: LEVE_DELIVERY.caseCities }, ["São João de Meriti"]), true, "e passou a ser caso a caso");
  assert.equal(servedCity(LEVE_DELIVERY, ["Petrópolis", "Itaipava"]), false);
  assert.equal(servedCity(LEVE_DELIVERY, ["São Gonçalo"]), false);
  assert.equal(servedCity(LEVE_DELIVERY, []), null, "sem município informado não dá para afirmar");
  // Baixada Fluminense (Vinicius, 22/12): caso a caso, com a equipe; nem "entregamos", nem "não entregamos"
  const mage = await placeAnswer("Magé", LAM, repoAt(O, { ok: true, point: north(30), label: "Magé", kind: "bairro", cities: ["Magé"], outside: true }));
  assert.equal(mage, "Em *Magé* a entrega é caso a caso: quem confirma se dá para entregar é a nossa equipe. Quer que eu te passe o contato da nossa equipe?");
  // bairro da Baixada dito sem o município: vale o município que o mapa informa
  const jp = await placeAnswer("Jardim Primavera", LAM, repoAt(O, { ok: true, point: north(14), label: "Jardim Primavera", kind: "bairro", cities: ["Duque de Caxias"] }));
  assert.match(jp!, /^Em \*Jardim Primavera\* a entrega é caso a caso/);
  // rua do Rio com nome de município da Baixada não é confundida
  assert.equal(inCaseCity(LEVE_DELIVERY, "Rua Barão de Mesquita, 314, Tijuca"), false);
  assert.equal(inCaseCity(LEVE_DELIVERY, "Avenida Nova Iguaçu, 10, Bangu, Rio de Janeiro"), false);
  assert.equal(inCaseCity(LEVE_DELIVERY, "Rua A, 10, Centro, Nova Iguaçu"), true);
  assert.equal(inCaseCity(LEVE_DELIVERY, "Rua A, 10 - Mesquita - RJ"), true);
  assert.equal(quoteDelivery(LEVE_DELIVERY, O, north(3), "Rua Barão de Mesquita, 314, Tijuca", "not_found", ["Rio de Janeiro"]).kind, "fee");
  assert.deepEqual(quoteDelivery(LEVE_DELIVERY, O, north(14), "Rua A, 10, Jardim Primavera", "not_found", ["Duque de Caxias"]), { kind: "team", reason: "area", address: "Rua A, 10, Jardim Primavera" }, "pedido para a Baixada: a equipe confirma, sem taxa automática");
  assert.equal(quoteDelivery(LEVE_DELIVERY, O, north(14), "Rua A, 10, Centro, Nova Iguaçu").kind, "team");
  // CEP que o mapa não reconhece vai para a equipe
  const cep = await placeAnswer("99999-999", LAM, repoAt(O, { ok: false, why: "not_found" }));
  assert.equal(cep, "Não consegui localizar o CEP *99999-999* por aqui, então quem confirma a entrega para esse endereço é a nossa equipe. Quer que eu te passe o contato da nossa equipe?");
  // São Gonçalo fica perto, mas não está no que o site publica
  const sg = await placeAnswer("São Gonçalo", LAM, repoAt(O, { ok: true, point: north(15), label: "São Gonçalo", kind: "bairro", cities: ["São Gonçalo"] }));
  assert.match(sg!, /^\*São Gonçalo\* fica fora da nossa área de entrega, que é a cidade do Rio de Janeiro e Niterói\. Infelizmente por lá a gente não entrega\.$/);
  // bairro do Rio continua normal
  assert.match((await placeAnswer("Tijuca", LAM, repoAt(O, { ok: true, point: north(3), label: "Tijuca", kind: "bairro", cities: ["Rio de Janeiro"] })))!, /^Entregamos sim em \*Tijuca\*!/);
});
