// Google Lens through treg: reverse image search that returns pages showing the same or a visually similar picture.
// It complements Google Vision (Adriano, 28/12/2026). Lens needs an address it can open, so a catalog image goes as
// a temporary signed link (15 minutes) and nothing else about the workspace is sent. Paid per call (US$ 0.003 listed,
// charged even when nothing is found); the real cost comes back in a header. A failed call is an error, never
// "zero results". Results are external data: only address, title, source name and thumbnail are kept.
import { HttpError } from "../agents/http";
import type { Found } from "../agents/providers";
import { tregRows } from "./websearch";

type FetchFn = typeof fetch;
export const lensReady = () => Boolean(process.env.TREG_TOKEN);
export const lensUnitUsd = () => { const v = Number(process.env.LENS_USD_PER_IMAGE); return Number.isFinite(v) && v >= 0 ? v : 0.003; };
const text = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/<[^>]+>/g, "").slice(0, n) : undefined);

export async function lensSearch(imageUrl: string, f: FetchFn = fetch, opts: { tag?: string; country?: string } = {}): Promise<{ found: Found[]; costUsd: number | null; shape: string }> {
  const key = process.env.TREG_TOKEN;
  if (!key) throw new HttpError(503, "Google Lens is not configured (TREG_TOKEN)");
  if (!/^https:\/\/\S+$/i.test(imageUrl)) throw new HttpError(400, "Google Lens needs a public https image address");
  const headers: Record<string, string> = { "content-type": "application/json", "X-Treg-Token": key, "X-Treg-Route-Max-Cost": "0.02" };
  if (opts.tag && /^[A-Za-z0-9._:-]{1,128}$/.test(opts.tag)) headers["X-Treg-Meta"] = `workspace=${opts.tag}`;
  let r: Response;
  try { r = await f("https://treg.to/call/serper.google.serp.lens", { method: "POST", headers, body: JSON.stringify({ url: imageUrl, gl: (opts.country ?? "br").toLowerCase(), hl: "pt-br" }), signal: AbortSignal.timeout(40000) }); }
  catch (e) { throw new HttpError(502, `Google Lens failed: ${e instanceof Error ? e.message.slice(0, 120) : "network error"}`); }
  const code = r.headers.get("x-treg-error-code") ?? "";
  if (r.status === 401 || (r.status === 403 && !code)) throw new HttpError(503, "Google Lens key was refused by the provider");
  if (r.status === 402 || code === "funds_required") throw new HttpError(503, `Google Lens provider has no balance or the call is above the cost cap (${code || "402"})`);
  if (r.status === 429) throw new HttpError(429, `Google Lens provider limit reached (${code || "429"})`);
  if (!r.ok) throw new HttpError(502, `Google Lens failed: HTTP ${r.status}${code ? ` ${code}` : ""}`);
  const data = await r.json().catch(() => null);
  if (!data || typeof data !== "object") throw new HttpError(502, "Google Lens returned an unreadable answer");
  const { rows, shape } = tregRows(data);
  if (!rows.length && !Object.keys(data as object).some((k) => /organic|result|output|searchParameters/i.test(k))) throw new HttpError(502, "Google Lens answered in a format we could not read");
  const micro = Number(r.headers.get("x-treg-cost-micro"));
  const found: Found[] = [];
  for (const x of rows) {
    const url = typeof x.link === "string" ? x.link : typeof x.url === "string" ? x.url : "";
    if (!/^https?:\/\//i.test(url)) continue;
    const img = [x.imageUrl, x.thumbnailUrl, x.thumbnail, x.image].find((v) => typeof v === "string" && /^https:\/\//.test(v)) as string | undefined;
    // Lens ranks by visual likeness and does not say "same picture": every hit is recorded as "similar" and the
    // image fingerprint (PDQ) is what measures how close it really is.
    found.push({ url: url.slice(0, 600), title: text(x.title, 300), seller: text(x.source, 120), imageUrl: img?.slice(0, 600), raw: { match: "similar", kind: "lens", site: text(x.source, 120) } });
  }
  return { found, costUsd: r.headers.has("x-treg-cost-micro") && Number.isFinite(micro) ? micro / 1e6 : null, shape: shape || Object.keys(data as object).slice(0, 6).join(",") };
}
