// Taxa de entrega por distância em linha reta a partir do ponto de saída da loja. Puro: a localização do endereço
// vem de fora (src/server/geocode.ts). Sem localização confiável não há chute: a equipe confirma.
export interface Point { lat: number; lng: number }
export interface DeliveryRule {
  /** Endereço de saída (é localizado uma vez); `origin`, se informado, dispensa a localização. */
  originAddress: string; origin?: Point;
  /** Faixas em ordem crescente: até `upToKm`, cobra `fee`. Acima da última faixa, a equipe decide caso a caso. */
  tiers: { upToKm: number; fee: number }[];
  /** Endereços que a equipe sempre confirma (outra cidade com regra própria). */
  teamAreas?: RegExp;
  /** Valor mínimo do pedido dentro das faixas. */
  minOrder?: number;
  /** Acima da última faixa: outra taxa (pode ser zero) e outro pedido mínimo. Sem isto, a equipe decide. */
  beyond?: { fee: number; minOrder: number; /** até onde isso vale; além daqui, a equipe decide */ upToKm?: number };
  /** Como a empresa descreve a região que atende; usado para dizer que um lugar fica fora dela. */
  areaName?: string;
  /** Municípios atendidos, como a empresa publica. Lugar em outro município não é atendido, a qualquer distância. */
  cities?: string[];
  /** Municípios em que a entrega é caso a caso: nem "entregamos" nem "não entregamos"; a equipe confirma. */
  caseCities?: string[];
  /** Aos sábados e domingos só se entrega até esta distância. */
  weekendMaxKm?: number;
}
export type TeamReason = "far" | "not_found" | "unavailable" | "area";
/** Resultado guardado no pedido. `address` é o endereço para o qual a conta foi feita (para não refazer à toa). */
export type DeliveryQuote =
  | { kind: "fee"; fee: number; km: number; address: string; minOrder?: number; beyond?: boolean }
  | { kind: "team"; reason: TeamReason; km?: number; address: string };

const flatName = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** O lugar fica num município atendido? true/false quando dá para saber; null quando o mapa não disse o município. */
export function servedCity(rule: Pick<DeliveryRule, "cities">, placeCities: string[] | undefined): boolean | null {
  if (!rule.cities?.length || !placeCities?.length) return null;
  const ok = new Set(rule.cities.map(flatName));
  return placeCities.some((c) => ok.has(flatName(c)));
}
/**
 * O cliente escreveu um município em que a entrega é caso a caso? Só vale o nome como um trecho inteiro do endereço
 * ("…, Centro, Nova Iguaçu" ou "Mesquita - RJ"), nunca dentro do nome de uma rua ("Rua Barão de Mesquita" é na Tijuca).
 */
export function inCaseCity(rule: Pick<DeliveryRule, "caseCities">, text: string): boolean {
  const names = new Set((rule.caseCities ?? []).map(flatName));
  return text.split(/[,;/\n]|\s[-–]\s/).map((x) => flatName(x).replace(/\b(rj|rio de janeiro|brasil)\b/g, " ").replace(/\s+/g, " ").trim()).some((seg) => names.has(seg));
}
export function distanceKm(a: Point, b: Point): number {
  const R = 6371.0088, rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const maxKm = (rule: DeliveryRule) => Math.max(...rule.tiers.map((t) => t.upToKm));

/** Faixa pela distância. A distância guardada tem uma casa decimal, e é ela que decide a faixa (o que o cliente vê é o que vale). */
export function quoteDelivery(rule: DeliveryRule, origin: Point | null, dest: Point | null, address: string, why: TeamReason = "not_found", /** município do endereço, segundo o mapa */ cities: string[] = []): DeliveryQuote {
  if (rule.teamAreas?.test(address) || inCaseCity(rule, address) || servedCity({ cities: rule.caseCities }, cities)) return { kind: "team", reason: "area", address };
  if (!origin || !dest) return { kind: "team", reason: why, address };
  const km = Math.round(distanceKm(origin, dest) * 10) / 10;
  const tier = [...rule.tiers].sort((a, b) => a.upToKm - b.upToKm).find((t) => km <= t.upToKm);
  if (tier) return { kind: "fee", fee: tier.fee, km, address, ...(rule.minOrder ? { minOrder: rule.minOrder } : {}) };
  if (rule.beyond && (rule.beyond.upToKm == null || km <= rule.beyond.upToKm)) return { kind: "fee", fee: rule.beyond.fee, km, address, minOrder: rule.beyond.minOrder, beyond: true };
  return { kind: "team", reason: "far", km, address };
}
export const sameAddress = (a: string | undefined, b: string | undefined) => (a ?? "").trim().toLowerCase().replace(/\s+/g, " ") === (b ?? "").trim().toLowerCase().replace(/\s+/g, " ");
