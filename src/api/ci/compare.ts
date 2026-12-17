// Deterministic comparison of two extracted documents (the source of truth), optionally explained by
// Claude with page citations. The explanation can only reference the provided pages.
import { authorize, body, checkAiBudget, handle, HttpError, isUuid, json, recordLlmUsage, type Db } from "../../server/agents/http";
import { claudeConfigured, claudeModel, structuredTurn, type CiteDoc } from "../../server/agents/claude";
import { acceptAi, acceptNegotiation, aiRequest, analyze, compareDocs, findingsFor, negotiable, negotiationRequest, serialize, withKeys, type AiReading, type Channel, type Comparison, type NegotiationDraft, type Side } from "../../ci";

export async function loadDoc(db: Db, ws: string, id: string): Promise<CiteDoc & { extraction_status: string }> {
  const d = await db.one<{ id: string; title: string; extraction_status: string }>(`ci_documents?id=eq.${id}&workspace_id=eq.${ws}&select=id,title,extraction_status`);
  const pages = await db.select<{ page: number; text: string }>(`ci_pages?document_id=eq.${id}&workspace_id=eq.${ws}&select=page,text&order=page.asc`);
  return { documentId: d.id, title: d.title, pages, extraction_status: d.extraction_status };
}
export const asText = (d: CiteDoc) => d.pages.map((p) => `[page ${p.page}]\n${p.text}`).join("\n");

const FOCUS = ["pagamentos", "multas", "responsabilidades", "reajustes", "rescisao", "prazos", "confidencialidade"];
const asSide = (v: unknown): Side => (v === "client" || v === "neutral" ? v : "supplier");
type Stored = { v?: number; explanation: string; citations: unknown[]; model: string; at?: string; reading?: AiReading };

/** AI reading of the changed clauses for one perspective, as a structured answer (never free text). The findings
 *  come from the deterministic comparison; the answer is shape-checked here and validated against the contract
 *  text every time it is shown (src/ci/analysis.ts). An incomplete answer is retried once with more room and,
 *  if still incomplete, refused: nothing partial is stored. */
export async function explain(ctx: { db: Db; ws: string }, result: Comparison, side: Side, language?: string, concerns?: string | null, focus: string[] = [], f: typeof fetch = fetch): Promise<Stored> {
  await checkAiBudget(ctx.db, ctx.ws, "contract-intelligence");
  const lang = language === "en" ? "en" : "pt";
  const req = aiRequest(withKeys(findingsFor(result.pairs, side, lang)), side, lang, { concerns, focus });
  const model = claudeModel();
  if (!req.expected.length) return { v: 2, explanation: "", citations: [], model, reading: { v: 2, summary: "", top: [], items: [], model } };
  let why = "";
  for (const maxTokens of [6000, 14000]) {
    try {
      const r = await structuredTurn<unknown>({ system: req.system, messages: [{ role: "user", content: req.user }], tool: { name: "contract_reading", description: "one item per change and a short summary", input_schema: req.schema as unknown as Record<string, unknown> }, maxTokens }, f);
      await recordLlmUsage(ctx.db, ctx.ws, "contract-intelligence", model, r.usage.input, r.usage.output, "comparison reading");
      const reading = acceptAi(r.data, req.expected, model);
      return { v: 2, explanation: reading.summary, citations: [], model, reading };
    } catch (e) { why = e instanceof Error ? e.message : String(e); if (e instanceof HttpError && e.status !== 502) throw e; }
  }
  throw new HttpError(502, `${lang === "pt" ? "A análise da IA veio incompleta e não foi salva. Tente novamente." : "The AI analysis came back incomplete and was not saved. Please try again."} (${why.slice(0, 160)})`);
}

/** Draft of a negotiation message from chosen points of one analysis. The points are recomputed here from the stored
 *  comparison (the browser only says which ones); the draft is checked against the contract text, retried once,
 *  and refused if still unusable. Nothing is sent and nothing is stored: the person copies and sends it. */
export async function negotiate(ctx: { db: Db; ws: string }, result: Comparison, side: Side, reading: AiReading | null, keys: string[], o: { language?: string; tone?: string; channel?: string; contract?: string | null }, f: typeof fetch = fetch): Promise<NegotiationDraft & { model: string; points: string[] }> {
  const lang = o.language === "en" ? "en" : "pt";
  const all = negotiable(analyze(result.pairs, side, lang, reading).findings);
  const points = all.filter((x) => keys.includes(x.key)).slice(0, 12);
  if (!points.length) throw new HttpError(400, lang === "pt" ? "Escolha pelo menos um ponto para negociar." : "Choose at least one point to negotiate.");
  await checkAiBudget(ctx.db, ctx.ws, "contract-intelligence");
  const channel: Channel = o.channel === "whatsapp" ? "whatsapp" : "email";
  const req = negotiationRequest(points, side, lang, { tone: o.tone === "firm" ? "firm" : "friendly", channel, contract: o.contract ?? null });
  const model = claudeModel();
  let why = "";
  for (const maxTokens of [2500, 6000]) {
    try {
      const r = await structuredTurn<unknown>({ system: req.system, messages: [{ role: "user", content: why ? `${req.user}\n\nYour previous draft was refused: ${why}. Write it again following the rules.` : req.user }], tool: { name: "negotiation_draft", description: "subject and message", input_schema: req.schema as unknown as Record<string, unknown> }, maxTokens }, f);
      await recordLlmUsage(ctx.db, ctx.ws, "contract-intelligence", model, r.usage.input, r.usage.output, "negotiation draft");
      return { ...acceptNegotiation(r.data, points, channel), model, points: points.map((x) => x.key) };
    } catch (e) { why = e instanceof Error ? e.message : String(e); if (e instanceof HttpError && e.status !== 502) throw e; }
  }
  throw new HttpError(502, `${lang === "pt" ? "O rascunho da IA não passou na conferência com o contrato e não foi mostrado. Tente novamente." : "The AI draft did not pass the check against the contract and was not shown. Please try again."} (${why.slice(0, 160)})`);
}

/** Two steps so the UI can show real progress: (1) deterministic comparison, stored at once;
 *  (2) optional AI explanation of an existing comparison (`comparisonId` + `explain`). */
export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const b = await body<{ workspaceId?: string; baseId?: string; revisedId?: string; side?: string; explain?: boolean; refresh?: boolean; recompute?: boolean; language?: string; comparisonId?: string; concerns?: string; focus?: string[]; negotiate?: { keys?: string[]; tone?: string; channel?: string; contract?: string } }>(req);
    const ctx = await authorize(req, b.workspaceId, "contract-intelligence", true);
    if (b.comparisonId !== undefined) {
      // Existing analysis: change the perspective (interpretation only) and/or add the AI analysis for it.
      if (!isUuid(b.comparisonId)) throw new HttpError(400, "invalid comparison");
      type Row = { base_document_id: string; revised_document_id: string; side: Side; result: Comparison; explanation: string | null; citations: unknown[]; model: string | null; concerns: string | null; focus: string[]; explanations: Record<string, Stored> };
      const c = await ctx.db.one<Row>(`ci_comparisons?id=eq.${b.comparisonId}&workspace_id=eq.${ctx.ws}&select=base_document_id,revised_document_id,side,result,explanation,citations,model,concerns,focus,explanations`);
      const side = b.side === undefined ? c.side : asSide(b.side);
      if (b.recompute) {
        // Same pages, current comparison rules. The earlier analysis is kept as it is: this creates a new one.
        const [A, B] = await Promise.all([loadDoc(ctx.db, ctx.ws, c.base_document_id), loadDoc(ctx.db, ctx.ws, c.revised_document_id)]);
        if (A.extraction_status !== "done" || B.extraction_status !== "done") throw new HttpError(409, "both documents must be fully read first");
        const result = serialize(compareDocs(asText(A), asText(B), { side, nameA: "Original", nameB: "Revised", lang: b.language === "en" ? "en" : "pt" }));
        const [row] = await ctx.db.insert<{ id: string }>("ci_comparisons", { workspace_id: ctx.ws, base_document_id: A.documentId, revised_document_id: B.documentId, side, result, explanation: null, citations: [], model: null, concerns: c.concerns, focus: c.focus ?? [], explanations: {}, created_by: ctx.userId });
        return json({ id: row.id, result, recomputed: true });
      }
      if (b.negotiate) {
        if (!claudeConfigured()) throw new HttpError(503, "AI is not configured for this environment");
        const keys = (Array.isArray(b.negotiate.keys) ? b.negotiate.keys : []).filter((x): x is string => typeof x === "string").slice(0, 40);
        const stored = c.explanations?.[side];
        return json(await negotiate(ctx, c.result, side, stored?.v === 2 ? stored.reading ?? null : null, keys, { language: b.language, tone: b.negotiate.tone, channel: b.negotiate.channel, contract: typeof b.negotiate.contract === "string" ? b.negotiate.contract.slice(0, 160) : null }));
      }
      const explanations = { ...(c.explanations ?? {}) };
      if (!explanations[side] && c.explanation && side === c.side) explanations[side] = { explanation: c.explanation, citations: c.citations, model: c.model ?? "" };
      // A summary written before structured answers (no `v`) can be replaced on request; a current one is kept.
      if (b.explain && (!explanations[side] || (b.refresh && explanations[side].v !== 2))) {
        if (!claudeConfigured()) throw new HttpError(503, "AI is not configured for this environment");
        const e = await explain(ctx, c.result, side, b.language, c.concerns, c.focus ?? []);
        explanations[side] = { ...e, at: new Date().toISOString() };
      }
      await ctx.db.update("ci_comparisons", `id=eq.${b.comparisonId}&workspace_id=eq.${ctx.ws}`, { side, explanations });
      const cur = explanations[side];
      return json({ id: b.comparisonId, side, explanation: cur?.explanation ?? null, citations: cur?.citations ?? [], model: cur?.model ?? null, explanations });
    }
    if (!isUuid(b.baseId) || !isUuid(b.revisedId) || b.baseId === b.revisedId) throw new HttpError(400, "choose two different documents");
    const side = asSide(b.side);
    const concerns = typeof b.concerns === "string" && b.concerns.trim() ? b.concerns.trim().slice(0, 1000) : null;
    const focus = (Array.isArray(b.focus) ? b.focus : []).filter((x): x is string => FOCUS.includes(x as string)).slice(0, 7);
    const [A, B] = await Promise.all([loadDoc(ctx.db, ctx.ws, b.baseId), loadDoc(ctx.db, ctx.ws, b.revisedId)]);
    if (A.extraction_status !== "done" || B.extraction_status !== "done") throw new HttpError(409, "both documents must be fully read first");
    const result = serialize(compareDocs(asText(A), asText(B), { side, nameA: "Original", nameB: "Revised", lang: b.language === "en" ? "en" : "pt" }));
    const e = b.explain && claudeConfigured() ? await explain(ctx, result, side, b.language, concerns, focus) : null;
    const explanations = e ? { [side]: { ...e, at: new Date().toISOString() } } : {};
    const flat = { explanation: e?.explanation || null, citations: [], model: e?.model ?? null };
    const [row] = await ctx.db.insert<{ id: string }>("ci_comparisons", { workspace_id: ctx.ws, base_document_id: A.documentId, revised_document_id: B.documentId, side, result, ...flat, concerns, focus, explanations, created_by: ctx.userId });
    return json({ id: row.id, result, ...flat, explanations });
  });
}
