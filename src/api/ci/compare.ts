// Deterministic comparison of two extracted documents (the source of truth), optionally explained by
// Claude with page citations. The explanation can only reference the provided pages.
import { authorize, body, checkAiBudget, handle, HttpError, isUuid, json, recordLlmUsage, type Db } from "../../server/agents/http";
import { cite, claudeConfigured, claudeModel, type CiteDoc } from "../../server/agents/claude";
import { compareDocs, serialize, type Comparison } from "../../ci";

export async function loadDoc(db: Db, ws: string, id: string): Promise<CiteDoc & { extraction_status: string }> {
  const d = await db.one<{ id: string; title: string; extraction_status: string }>(`ci_documents?id=eq.${id}&workspace_id=eq.${ws}&select=id,title,extraction_status`);
  const pages = await db.select<{ page: number; text: string }>(`ci_pages?document_id=eq.${id}&workspace_id=eq.${ws}&select=page,text&order=page.asc`);
  return { documentId: d.id, title: d.title, pages, extraction_status: d.extraction_status };
}
export const asText = (d: CiteDoc) => d.pages.map((p) => `[page ${p.page}]\n${p.text}`).join("\n");

async function explain(ctx: { db: Db; ws: string }, A: CiteDoc, B: CiteDoc, result: Comparison, side: string, language?: string) {
  await checkAiBudget(ctx.db, ctx.ws, "contract-intelligence");
  const lang = language === "en" ? "English" : "Brazilian Portuguese";
  const findings = result.findings.map((f, i) => `${i + 1}. [${f.severity}] ${f.title}: ${f.what} (${f.refA ?? "—"} → ${f.refB ?? "—"})`).join("\n");
  const r = await cite(
    `You explain contract changes for a ${side === "supplier" ? "supplier" : "client"} in ${lang}. The numbered findings were produced deterministically and are the source of truth: do not add changes that are not in them and do not contradict them. Support every statement with a citation from the documents. Be concise and practical; you are not giving legal advice.`,
    [{ ...A, title: `Original — ${A.title}` }, { ...B, title: `Revised — ${B.title}` }],
    `Findings:\n${findings || "(no differences found)"}\n\nExplain what changed and why it matters, most important first.`,
  );
  const model = claudeModel();
  await recordLlmUsage(ctx.db, ctx.ws, "contract-intelligence", model, r.usage.input, r.usage.output, "comparison explanation");
  return { explanation: r.text, citations: r.citations, model };
}

/** Two steps so the UI can show real progress: (1) deterministic comparison, stored at once;
 *  (2) optional AI explanation of an existing comparison (`comparisonId` + `explain`). */
export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const b = await body<{ workspaceId?: string; baseId?: string; revisedId?: string; side?: string; explain?: boolean; language?: string; comparisonId?: string }>(req);
    const ctx = await authorize(req, b.workspaceId, "contract-intelligence", true);
    if (b.comparisonId !== undefined) {
      if (!isUuid(b.comparisonId)) throw new HttpError(400, "invalid comparison");
      if (!claudeConfigured()) throw new HttpError(503, "AI is not configured for this environment");
      const c = await ctx.db.one<{ base_document_id: string; revised_document_id: string; side: string; result: Comparison; explanation: string | null; citations: unknown[]; model: string | null }>(
        `ci_comparisons?id=eq.${b.comparisonId}&workspace_id=eq.${ctx.ws}&select=base_document_id,revised_document_id,side,result,explanation,citations,model`);
      if (c.explanation) return json({ id: b.comparisonId, explanation: c.explanation, citations: c.citations, model: c.model });
      const [A, B] = await Promise.all([loadDoc(ctx.db, ctx.ws, c.base_document_id), loadDoc(ctx.db, ctx.ws, c.revised_document_id)]);
      const e = await explain(ctx, A, B, c.result, c.side, b.language);
      await ctx.db.update("ci_comparisons", `id=eq.${b.comparisonId}&workspace_id=eq.${ctx.ws}`, e);
      return json({ id: b.comparisonId, ...e });
    }
    if (!isUuid(b.baseId) || !isUuid(b.revisedId) || b.baseId === b.revisedId) throw new HttpError(400, "choose two different documents");
    const side = b.side === "client" ? "client" : "supplier";
    const [A, B] = await Promise.all([loadDoc(ctx.db, ctx.ws, b.baseId), loadDoc(ctx.db, ctx.ws, b.revisedId)]);
    if (A.extraction_status !== "done" || B.extraction_status !== "done") throw new HttpError(409, "both documents must be fully read first");
    const result = serialize(compareDocs(asText(A), asText(B), { side, nameA: "Original", nameB: "Revised", lang: b.language === "en" ? "en" : "pt" }));
    const e = b.explain && claudeConfigured() ? await explain(ctx, A, B, result, side, b.language) : { explanation: null, citations: [], model: null };
    const [row] = await ctx.db.insert<{ id: string }>("ci_comparisons", { workspace_id: ctx.ws, base_document_id: A.documentId, revised_document_id: B.documentId, side, result, ...e, created_by: ctx.userId });
    return json({ id: row.id, result, ...e });
  });
}
