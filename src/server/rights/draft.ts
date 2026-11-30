// AI draft of an enforcement notice for a person to edit and approve. Never sent or submitted by the system.
import { authorize, body, checkAiBudget, handle, HttpError, isUuid, json, recordLlmUsage } from "../agents/http";
import { claudeModel, write } from "../agents/claude";

const PLATFORMS: Record<string, string> = {
  mercadolivre: "Mercado Livre's Brand Protection Program (BPP) report form", shopee: "Shopee's intellectual-property report form", amazon: "Amazon's Report Infringement form",
  magalu: "Magalu's marketplace IP report channel", instagram: "Instagram's intellectual-property report form", facebook: "Facebook's intellectual-property report form",
  tiktok: "TikTok's intellectual-property report form", google: "Google's legal removal request", website: "an e-mail to the website owner or its hosting provider", other: "the platform's own reporting channel",
};
const HINT: Record<string, string> = {
  mercadolivre: "Structure it as the fields that form asks for: listing link, rights violated, description of the issue.",
  amazon: "Structure it by: listing (ASIN or link), type of IP concern, description.",
  website: "Write it as a short, polite e-mail with a subject line.",
};
const TYPES: Record<string, string> = { copyright: "copyright infringement (copied images)", counterfeit: "suspected counterfeit product", copycat: "product/design copy", impersonation: "brand impersonation", unauthorized_seller: "potentially unauthorized seller" };
interface Inv { id: string; notes: string | null; candidate_id: string; asset_id: string | null }
interface Cand { source: string; url: string | null; title: string | null; seller: string | null; price: number | null; currency: string | null; raw: Record<string, unknown> }

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const b = await body<{ workspaceId?: string; investigationId?: string; language?: string; platform?: string }>(req);
    const ctx = await authorize(req, b.workspaceId, "rights", true);
    if (!isUuid(b.investigationId)) throw new HttpError(400, "invalid investigation");
    await checkAiBudget(ctx.db, ctx.ws, "rights");
    const inv = await ctx.db.one<Inv & { platform: string | null }>(`rights_investigations?id=eq.${b.investigationId}&workspace_id=eq.${ctx.ws}&select=id,notes,candidate_id,asset_id,platform`);
    const platform = PLATFORMS[b.platform ?? inv.platform ?? ""] ? (b.platform ?? inv.platform)! : "website";
    const cand = await ctx.db.one<Cand & { violation_type: string | null }>(`rights_candidates?id=eq.${inv.candidate_id}&workspace_id=eq.${ctx.ws}&select=source,url,title,seller,price,currency,raw,violation_type`);
    const evidence = await ctx.db.select<{ kind: string; url: string | null; sha256: string | null; created_at: string }>(`rights_evidence?investigation_id=eq.${inv.id}&workspace_id=eq.${ctx.ws}&select=kind,url,sha256,created_at&order=created_at.asc&limit=20`);
    const asset = inv.asset_id ? await ctx.db.one<{ name: string; kind: string; notes: string | null }>(`rights_assets?id=eq.${inv.asset_id}&workspace_id=eq.${ctx.ws}&select=name,kind,notes`) : null;
    const ws = await ctx.db.one<{ name: string; legal_name: string | null }>(`workspaces?id=eq.${ctx.ws}&select=name,legal_name`);
    const lang = b.language === "en" ? "English" : "Brazilian Portuguese";
    const facts = [
      `Rights holder: ${ws.legal_name || ws.name}`,
      asset ? `Protected asset: ${asset.name} (${asset.kind})${asset.notes ? ` — ${asset.notes}` : ""}` : "Protected asset: not specified",
      `Listing: ${cand.title ?? "(no title)"} — ${cand.url ?? "(no url)"} — found via ${cand.source}`,
      cand.seller ? `Seller: ${cand.seller}` : "", cand.price != null ? `Price: ${cand.currency ?? ""} ${cand.price}` : "",
      `Type confirmed by a person: ${cand.violation_type ? TYPES[cand.violation_type] : "not set — describe it as a suspected issue"}`,
      evidence.length ? `Evidence on file: ${evidence.map((e) => `${e.kind}${e.url ? ` ${e.url}` : ""}${e.sha256 ? ` (SHA-256 ${e.sha256.slice(0, 16)}…)` : ""} at ${e.created_at}`).join("; ")}` : "Evidence on file: none yet",
      inv.notes ? `Investigator notes: ${inv.notes}` : "Investigator notes: none",
    ].filter(Boolean).join("\n");
    const { text, usage } = await write(
      `You draft notices for a brand-protection team. Write in ${lang}. Use ONLY the facts provided; where something is unknown, leave a bracketed placeholder like [registration number]. Do not assert that infringement is proven: describe it as suspected and based on the evidence listed. Do not threaten, do not invent laws, registrations, dates or evidence. The text will be reviewed and approved by a person before any use.`,
      `Draft a concise takedown request for ${PLATFORMS[platform]}. ${HINT[platform] ?? ""} Use these facts:\n${facts}`,
    );
    const [d] = await ctx.db.insert<{ id: string }>("rights_drafts", { workspace_id: ctx.ws, investigation_id: inv.id, channel: platform === "website" ? "email" : "marketplace_report", platform, body: text, model: claudeModel() });
    await recordLlmUsage(ctx.db, ctx.ws, "rights", claudeModel(), usage.input, usage.output, "enforcement draft");
    return json({ id: d.id });
  });
}
