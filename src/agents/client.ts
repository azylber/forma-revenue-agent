// Browser client for the Rights and Contract Intelligence apps. Reads and user writes go straight to Supabase
// with the user's token (RLS decides); provider/AI work goes through our server functions.
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, ApiError } from "../real/supabase";
import { lumaFromRgba, pdqDihedral, bitsToString, type Pdq } from "../rights/pdq";

export interface Providers { ai: boolean; embeddings: boolean; mercadolivre: boolean; googleVision: boolean; apify?: boolean; apifyMarketplaces?: string[]; webSearch?: boolean; googleLens?: boolean; channels?: boolean }

export class AgentClient {
  constructor(readonly ws: string, private token: () => Promise<string>, private f: typeof fetch = fetch.bind(globalThis)) {}
  private async h(extra: Record<string, string> = {}) { return { apikey: SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${await this.token()}`, ...extra }; }
  private async ok(r: Response) {
    if (r.ok) return r;
    let m = `HTTP ${r.status}`;
    try { const j = await r.json(); m = j.error || j.message || m; } catch { /* not json */ }
    throw new ApiError(m, r.status);
  }
  async select<T>(table: string, query: string): Promise<T[]> {
    const r = await this.ok(await this.f(`${SUPABASE_URL}/rest/v1/${table}?workspace_id=eq.${this.ws}&${query}`, { headers: await this.h() }));
    return (await r.json()) as T[];
  }
  async insert<T>(table: string, row: Record<string, unknown>): Promise<T> {
    const r = await this.ok(await this.f(`${SUPABASE_URL}/rest/v1/${table}`, { method: "POST", headers: await this.h({ "content-type": "application/json", prefer: "return=representation" }), body: JSON.stringify({ workspace_id: this.ws, ...row }) }));
    return ((await r.json()) as T[])[0];
  }
  /** Insert-or-update on a conflict target (needs both insert and update permission under RLS). */
  async upsert(table: string, row: Record<string, unknown>, onConflict: string) {
    await this.ok(await this.f(`${SUPABASE_URL}/rest/v1/${table}?on_conflict=${onConflict}`, { method: "POST", headers: await this.h({ "content-type": "application/json", prefer: "resolution=merge-duplicates,return=minimal" }), body: JSON.stringify({ workspace_id: this.ws, ...row }) }));
  }
  async update(table: string, id: string, patch: Record<string, unknown>) {
    await this.ok(await this.f(`${SUPABASE_URL}/rest/v1/${table}?id=eq.${id}&workspace_id=eq.${this.ws}`, { method: "PATCH", headers: await this.h({ "content-type": "application/json", prefer: "return=minimal" }), body: JSON.stringify(patch) }));
  }
  async updateIn(table: string, ids: string[], patch: Record<string, unknown>) {
    if (!ids.length) return;
    await this.ok(await this.f(`${SUPABASE_URL}/rest/v1/${table}?id=in.(${ids.join(",")})&workspace_id=eq.${this.ws}`, { method: "PATCH", headers: await this.h({ "content-type": "application/json", prefer: "return=minimal" }), body: JSON.stringify(patch) }));
  }
  async remove(table: string, id: string) {
    await this.ok(await this.f(`${SUPABASE_URL}/rest/v1/${table}?id=eq.${id}&workspace_id=eq.${this.ws}`, { method: "DELETE", headers: await this.h({ prefer: "return=minimal" }) }));
  }
  async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const r = await this.ok(await this.f(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: await this.h({ "content-type": "application/json" }), body: JSON.stringify(args) }));
    return (await r.json()) as T;
  }
  /** Upload to the private bucket under <workspace>/<folder>/<random>.<ext>. */
  async upload(folder: "rights" | "ci", file: Blob, ext: string): Promise<string> {
    const path = `${this.ws}/${folder}/${crypto.randomUUID()}.${ext}`;
    await this.ok(await this.f(`${SUPABASE_URL}/storage/v1/object/agent-files/${path}`, { method: "POST", headers: await this.h({ "content-type": file.type || "application/octet-stream", "x-upsert": "false" }), body: file }));
    return path;
  }
  async file(path: string): Promise<Blob> {
    const r = await this.ok(await this.f(`${SUPABASE_URL}/storage/v1/object/authenticated/agent-files/${path}`, { headers: await this.h() }));
    return r.blob();
  }
  async post<T>(endpoint: string, body: Record<string, unknown>): Promise<T> {
    const r = await this.ok(await this.f(endpoint, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${await this.token()}` }, body: JSON.stringify({ workspaceId: this.ws, ...body }) }));
    return (await r.json()) as T;
  }
  async candidateImage(id: string): Promise<Blob> {
    const r = await this.ok(await this.f(`/api/rights/image?ws=${this.ws}&id=${id}`, { headers: { authorization: `Bearer ${await this.token()}` } }));
    return r.blob();
  }
  /** The picture a one-off search was made with, for a search that only kept its address. */
  async runImage(id: string): Promise<Blob> {
    const r = await this.ok(await this.f(`/api/rights/image?ws=${this.ws}&run=${id}`, { headers: { authorization: `Bearer ${await this.token()}` } }));
    return r.blob();
  }
  async providers(): Promise<Providers> {
    try { const r = await this.f("/api/agents/status"); return r.ok ? ((await r.json()) as Providers) : NONE; } catch { return NONE; }
  }
}
const NONE: Providers = { ai: false, embeddings: false, mercadolivre: false, googleVision: false };

// ───────────── browser-side hashing ─────────────
export async function sha256Hex(blob: Blob): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface ImageHash { pdq: Pdq; variants: Pdq[]; bitstring: string; width: number; height: number }

/** Decodes an image, downsizes to ≤512 px (as the PDQ reference tools do) and hashes it. */
export async function hashImage(blob: Blob): Promise<ImageHash> {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  const luma = lumaFromRgba(ctx.getImageData(0, 0, w, h).data, w, h);
  const variants = pdqDihedral(luma, w, h);
  const out = { pdq: variants[0], variants, bitstring: bitsToString(variants[0].bits), width: bmp.width, height: bmp.height };
  bmp.close();
  return out;
}

export const extOf = (f: File | Blob) => ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf", "text/plain": "txt" } as Record<string, string>)[f.type] ?? "bin";

// ───────────── tiny bilingual helper ─────────────
export const lang = (): "pt-BR" | "en" => { try { return localStorage.getItem("forma-portal-lang") === "en" ? "en" : "pt-BR"; } catch { return "pt-BR"; } };
export const tx = (pt: string, en: string) => (lang() === "en" ? en : pt);
