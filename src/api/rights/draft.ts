// AI draft of an enforcement notice for a person to edit and approve. Never sent or submitted by the system.
import { authorize, body, checkAiBudget, handle, HttpError, isUuid, json, recordLlmUsage } from "../../server/agents/http";
import { claudeModel, write } from "../../server/agents/claude";

interface Inv { id: string; notes: string | null; candidate_id: string; asset_id: string | null }
interface Cand { source: string; url: string | null; title: string | null; seller: string | null; price: number | null; currency: string | null; raw: Record<string, unknown> }

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const b = await body<{ workspaceId?: string; investigationId?: string; language?: string }>(req);
    const ctx = await authorize(req, b.workspaceId, "rights", true);
    if (!isUuid(b.investigationId)) throw new HttpError(400, "invalid investigation");
    await checkAiBudget(ctx.db, ctx.ws, "rights");
    const inv = await ctx.db.one<Inv>(`rights_investigations?id=eq.${b.investigationId}&workspace_id=eq.${ctx.ws}&select=id,notes,candidate_id,asset_id`);
    const cand = await ctx.db.one<Cand>(`rights_candidates?id=eq.${inv.candidate_id}&workspace_id=eq.${ctx.ws}&select=source,url,title,seller,price,currency,raw`);
    const asset = inv.asset_id ? await ctx.db.one<{ name: string; kind: string; notes: string | null }>(`rights_assets?id=eq.${inv.asset_id}&workspace_id=eq.${ctx.ws}&select=name,kind,notes`) : null;
    const ws = await ctx.db.one<{ name: string; legal_name: string | null }>(`workspaces?id=eq.${ctx.ws}&select=name,legal_name`);
    const lang = b.language === "en" ? "English" : "Brazilian Portuguese";
    const facts = [
      `Rights holder: ${ws.legal_name || ws.name}`,
      asset ? `Protected asset: ${asset.name} (${asset.kind})${asset.notes ? ` — ${asset.notes}` : ""}` : "Protected asset: not specified",
      `Listing: ${cand.title ?? "(no title)"} — ${cand.url ?? "(no url)"} — found via ${cand.source}`,
      cand.seller ? `Seller: ${cand.seller}` : "", cand.price != null ? `Price: ${cand.currency ?? ""} ${cand.price}` : "",
      inv.notes ? `Investigator notes: ${inv.notes}` : "Investigator notes: none",
    ].filter(Boolean).join("\n");
    const { text, usage } = await write(
      `You draft notices for a brand-protection team. Write in ${lang}. Use ONLY the facts provided; where something is unknown, leave a bracketed placeholder like [registration number]. Do not assert that infringement is proven: describe it as suspected and based on the evidence listed. Do not threaten, do not invent laws, registrations, dates or evidence. The text will be reviewed and approved by a person before any use.`,
      `Draft a concise takedown request suitable for the marketplace's own reporting form, using these facts:\n${facts}`,
    );
    const [d] = await ctx.db.insert<{ id: string }>("rights_drafts", { workspace_id: ctx.ws, investigation_id: inv.id, channel: "marketplace_report", body: text, model: claudeModel() });
    await recordLlmUsage(ctx.db, ctx.ws, "rights", claudeModel(), usage.input, usage.output, "enforcement draft");
    return json({ id: d.id });
  });
}
