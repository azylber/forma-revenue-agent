// Reads an uploaded contract into page texts, one batch per call (the browser calls until done).
// Plain-text files are split locally; PDFs (digital or scanned) are transcribed by Claude.
import { assertPath, authorize, body, checkAiBudget, handle, HttpError, isUuid, json, recordLlmUsage } from "../../server/agents/http";
import { claudeModel, PAGE_BATCH, readPdf } from "../../server/agents/claude";

interface Doc { id: string; storage_path: string; mime: string; pages: number | null; extraction_status: string }

export const splitPlainText = (text: string) => {
  const parts = text.replace(/\r/g, "").split(/\f|^\[page \d+\]\s*$/im).map((t) => t.trim());
  const pages = parts.filter((t, i) => t || i > 0);
  return (pages.length ? pages : [text.trim()]).map((t, i) => ({ page: i + 1, text: t || "[blank]" }));
};

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const b = await body<{ workspaceId?: string; documentId?: string }>(req);
    const ctx = await authorize(req, b.workspaceId, "contract-intelligence", true);
    if (!isUuid(b.documentId)) throw new HttpError(400, "invalid document");
    const doc = await ctx.db.one<Doc>(`ci_documents?id=eq.${b.documentId}&workspace_id=eq.${ctx.ws}&select=id,storage_path,mime,pages,extraction_status`);
    assertPath(doc.storage_path, ctx.ws, "ci");
    if (doc.extraction_status === "done") return json({ done: true, pages: doc.pages });
    const file = await ctx.db.download(doc.storage_path);
    if (doc.mime === "text/plain") {
      const pages = splitPlainText(new TextDecoder().decode(file.bytes));
      await ctx.db.remove("ci_pages", `document_id=eq.${doc.id}`);
      await ctx.db.insert("ci_pages", pages.map((p) => ({ document_id: doc.id, workspace_id: ctx.ws, page: p.page, text: p.text, method: "plain_text" })));
      await ctx.db.update("ci_documents", `id=eq.${doc.id}`, { extraction_status: "done", extraction_method: "plain_text", pages: pages.length, extraction_error: null });
      return json({ done: true, pages: pages.length });
    }
    if (file.bytes.slice(0, 5).toString() !== "37,80,68,70,45") throw new HttpError(415, "not a PDF file");
    await checkAiBudget(ctx.db, ctx.ws, "contract-intelligence");
    const have = await ctx.db.select<{ page: number }>(`ci_pages?document_id=eq.${doc.id}&select=page&order=page.desc&limit=1`);
    const from = (have[0]?.page ?? 0) + 1, to = from + PAGE_BATCH - 1;
    await ctx.db.update("ci_documents", `id=eq.${doc.id}`, { extraction_status: "running" });
    try {
      const r = await readPdf(file.bytes, from, to);
      if (r.total > 100) throw new HttpError(413, "PDFs over 100 pages are not supported yet");
      if (r.pages.length) await ctx.db.insert("ci_pages", r.pages.map((p) => ({ document_id: doc.id, workspace_id: ctx.ws, page: p.page, text: p.text, method: "claude_ocr" })), { upsert: "document_id,page" });
      await recordLlmUsage(ctx.db, ctx.ws, "contract-intelligence", claudeModel(), r.usage.input, r.usage.output, `pdf pages ${from}-${Math.min(to, r.total)}`);
      const last = Math.max(...r.pages.map((p) => p.page));
      const done = last >= r.total;
      await ctx.db.update("ci_documents", `id=eq.${doc.id}`, { extraction_status: done ? "done" : "running", extraction_method: "claude_ocr", pages: r.total, extraction_error: null });
      return json({ done, pages: r.total, read: last });
    } catch (e) {
      await ctx.db.update("ci_documents", `id=eq.${doc.id}`, { extraction_status: "error", extraction_error: e instanceof Error ? e.message.slice(0, 300) : "error" });
      throw e;
    }
  });
}
