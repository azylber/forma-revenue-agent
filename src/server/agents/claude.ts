// Claude API calls for Rights and Contract Intelligence. Server only.
// - readPdf: transcription of a (possibly scanned) PDF in page batches; the PDF block is cached between batches.
// - cite: answers grounded in our extracted pages with Claude's citations (each citation → document + page).
// The model never sends anything and never touches the database; callers store the result.
import { HttpError } from "./http";

type FetchFn = typeof fetch;
import { strictSchema } from "../../agent/strict-schema";
export { strictSchema };
export const claudeModel = () => process.env.CLAUDE_MODEL || "claude-sonnet-5-5";
export const claudeConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

export interface Usage { input: number; output: number }
interface Block { type: string; text?: string; citations?: RawCitation[] }
interface RawCitation { type: string; cited_text: string; document_index: number; document_title?: string; start_block_index?: number; end_block_index?: number }

async function call(body: Record<string, unknown>, f: FetchFn, model = claudeModel()): Promise<{ content: Block[]; usage: Usage; stop: string }> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new HttpError(503, "AI is not configured for this environment");
  const res = await f("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, ...body }),
  });
  if (!res.ok) {
    // Motivo devolvido pela Anthropic (tipo e mensagem; nunca a chave nem o conteúdo enviado).
    let why = "";
    try { const e = (await res.json()) as { error?: { type?: string; message?: string } }; why = [e.error?.type, e.error?.message].filter(Boolean).join(": ").slice(0, 300); } catch { /* sem corpo */ }
    throw new HttpError(502, `AI provider error ${res.status}${why ? ` (${why})` : ""} [model ${model}]`);
  }
  const d = (await res.json()) as { content: Block[]; usage?: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }; stop_reason: string };
  const u = d.usage ?? { input_tokens: 0, output_tokens: 0 };
  return { content: d.content, usage: { input: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), output: u.output_tokens }, stop: d.stop_reason };
}

export const PAGE_BATCH = 8;

/** Transcribes pages [from, to] of a PDF. Returns pages and the total page count reported by the model. */
export async function readPdf(pdf: Uint8Array, from: number, to: number, f: FetchFn = fetch) {
  const { content, usage } = await call({
    max_tokens: 16000,
    system: "You transcribe documents for a contract-comparison tool. Output only the transcription in the requested format. Never summarize, translate, correct or add text. Keep clause numbering exactly as printed.",
    messages: [{
      role: "user",
      content: [
        { type: "document", source: { type: "base64", media_type: "application/pdf", data: Buffer.from(pdf).toString("base64") }, cache_control: { type: "ephemeral" } },
        { type: "text", text: `First line: "TOTAL_PAGES: <number of pages in this PDF>". Then transcribe pages ${from} to ${to} (or until the last page). Before each page write a line "=== PAGE <n> ===". Write [blank] for an empty page and [illegible] for unreadable words.` },
      ],
    }],
  }, f);
  const text = content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
  return { ...parseTranscript(text, from, to), usage };
}

export function parseTranscript(text: string, from: number, to: number) {
  const total = Number(/TOTAL_PAGES:\s*(\d+)/i.exec(text)?.[1] ?? 0);
  const pages: { page: number; text: string }[] = [];
  const re = /^=== PAGE (\d+) ===\s*$/gm;
  const marks = [...text.matchAll(re)];
  marks.forEach((m, i) => {
    const page = Number(m[1]);
    const start = (m.index ?? 0) + m[0].length, end = i + 1 < marks.length ? marks[i + 1].index ?? text.length : text.length;
    if (page >= from && page <= to) pages.push({ page, text: text.slice(start, end).trim() });
  });
  if (!total || !pages.length) throw new HttpError(502, "could not read the PDF (unexpected transcription format)");
  return { total, pages };
}

export interface CiteDoc { title: string; documentId: string; pages: { page: number; text: string }[] }

/** Splits pages into clause-sized blocks so a citation points at the clause, not the whole page.
 *  A new block starts at numbered lines ("4.", "4.1.", "Cláusula 5") and at blank lines. */
export function toBlocks(pages: { page: number; text: string }[]): { page: number; text: string }[] {
  const out: { page: number; text: string }[] = [];
  for (const p of pages) {
    let cur: string[] = [];
    const flush = () => { const t = cur.join("\n").trim(); if (t) out.push({ page: p.page, text: t }); cur = []; };
    for (const line of (p.text || "").split("\n")) {
      if (!line.trim()) { flush(); continue; }
      if (/^\s*(\d{1,2}(\.\d{1,2})*\.?\s|cl[áa]usula\s|art(igo|\.)\s)/i.test(line) && cur.length) flush();
      cur.push(line);
    }
    flush();
    if (!out.some((b) => b.page === p.page)) out.push({ page: p.page, text: "[blank]" });
  }
  return out;
}
export interface Citation { n: number; documentId: string; title: string; page: number; quote: string }

/** Answer grounded in the given pages, with page-level citations. */
export async function cite(system: string, docs: CiteDoc[], prompt: string, f: FetchFn = fetch, maxTokens = 2500) {
  if (!docs.length || docs.every((d) => !d.pages.length)) throw new HttpError(400, "no extracted text to work from");
  const { content, usage, stop } = await call({
    max_tokens: maxTokens,
    system,
    messages: [{
      role: "user",
      content: [
        ...docs.map((d) => ({
          type: "document", title: d.title, citations: { enabled: true },
          source: { type: "content", content: toBlocks(d.pages).map((b) => ({ type: "text", text: b.text })) },
        })),
        { type: "text", text: prompt },
      ],
    }],
  }, f);
  // `truncated`: the answer hit the length limit and stops mid-thought; callers must not present it as complete.
  return { ...assemble(content, docs), usage, truncated: stop === "max_tokens" };
}
/** Drops a trailing unfinished sentence or list item from a cut answer and closes any open bold marker. */
export function trimToComplete(text: string): string {
  const lines = text.trimEnd().split("\n");
  while (lines.length && !/[.!?…)”"\]]\s*(\[\d+\]\s*)*$/.test(lines[lines.length - 1].replace(/\*+$/, "").trim())) {
    const last = lines[lines.length - 1];
    const cut = Math.max(last.lastIndexOf(". "), last.lastIndexOf("? "), last.lastIndexOf("! "));
    if (cut > 0) { lines[lines.length - 1] = last.slice(0, cut + 1); break; }
    lines.pop();
  }
  let out = lines.join("\n").trimEnd();
  if (((out.match(/\*\*/g) ?? []).length) % 2 === 1) out = out.replace(/\*\*(?![\s\S]*\*\*)/, "");
  return out;
}

/** Joins text blocks, numbering citations as [n] and mapping block indexes to page numbers. */
export function assemble(content: Block[], docs: CiteDoc[]) {
  const citations: Citation[] = [];
  let text = "";
  for (const b of content) {
    if (b.type !== "text") continue;
    text += b.text ?? "";
    for (const c of b.citations ?? []) {
      const d = docs[c.document_index];
      if (!d) continue;
      const blocks = toBlocks(d.pages);
      const page = blocks[c.start_block_index ?? 0]?.page ?? d.pages[0]?.page ?? 1;
      const quote = c.cited_text.trim().slice(0, 400);
      let n = citations.findIndex((x) => x.documentId === d.documentId && x.page === page && x.quote === quote) + 1;
      if (!n) { citations.push({ n: citations.length + 1, documentId: d.documentId, title: d.title, page, quote }); n = citations.length; }
      text += ` [${n}]`;
    }
  }
  return { text: text.trim(), citations };
}

/** Free-text generation (enforcement drafts). */
export async function write(system: string, prompt: string, f: FetchFn = fetch) {
  const { content, usage } = await call({ max_tokens: 1500, system, messages: [{ role: "user", content: prompt }] }, f);
  return { text: content.filter((b) => b.type === "text").map((b) => b.text).join("").trim(), usage };
}

/** Lê o JSON devolvido no bloco de texto de uma saída estruturada (tolera cercas ```json e texto em volta). */
export function parseStructured<T>(content: { type: string; text?: string }[]): T {
  const text = content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("").trim();
  if (!text) throw new HttpError(502, "AI returned no structured answer");
  const unfenced = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(unfenced) as T; } catch { /* tenta o maior trecho entre chaves */ }
  const a = unfenced.indexOf("{"), b = unfenced.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(unfenced.slice(a, b + 1)) as T; } catch { /* inválido */ } }
  throw new HttpError(502, `AI returned invalid JSON (${text.length} chars)`);
}

/**
 * One structured turn: a resposta vem sempre num JSON que segue o esquema (saídas estruturadas,
 * output_config.format). Os modelos atuais não aceitam tool_choice forçado.
 */
export async function structuredTurn<T>(input: { system: string; messages: { role: "user" | "assistant"; content: string }[]; tool: { name: string; description: string; input_schema: Record<string, unknown> }; maxTokens?: number; model?: string }, f: FetchFn = fetch): Promise<{ data: T; usage: Usage }> {
  const { content, usage, stop } = await call({
    max_tokens: input.maxTokens ?? 1200,
    system: [{ type: "text", text: `${input.system}\n\nResponda somente com o JSON pedido (${input.tool.description})`, cache_control: { type: "ephemeral" } }],
    messages: input.messages,
    output_config: { format: { type: "json_schema", schema: strictSchema(input.tool.input_schema) } },
  }, f, input.model ?? claudeModel());
  if (stop === "max_tokens") throw new HttpError(502, `AI answer cut at max_tokens (${input.maxTokens ?? 1200})`);
  return { data: parseStructured<T>(content), usage };
}
