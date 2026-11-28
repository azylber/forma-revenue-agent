// Minimal DOCX text extractor for the browser demo (no library): reads word/document.xml from the ZIP
// container with the native DecompressionStream and keeps one paragraph per line. Tables, headers and
// page numbers are NOT extracted here — the production pipeline (python-docx / PyMuPDF) handles those.
export async function docxToText(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const dv = new DataView(buf.buffer);
  // End of central directory
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Not a valid DOCX file");
  let p = dv.getUint32(eocd + 16, true);
  const count = dv.getUint16(eocd + 10, true);
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true), extra = dv.getUint16(p + 30, true), comment = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen));
    if (name === "word/document.xml") {
      const lnl = dv.getUint16(local + 26, true), lex = dv.getUint16(local + 28, true);
      const data = buf.subarray(local + 30 + lnl + lex, local + 30 + lnl + lex + csize);
      const xml = method === 0 ? new TextDecoder().decode(data) : await inflate(data);
      return xmlToText(xml);
    }
    p += 46 + nameLen + extra + comment;
  }
  throw new Error("word/document.xml not found");
}

async function inflate(data) {
  const ds = new DecompressionStream("deflate-raw");
  const out = new Blob([data]).stream().pipeThrough(ds);
  return await new Response(out).text();
}

function xmlToText(xml) {
  return xml
    .replace(/<w:tab\/>/g, "\t")
    .replace(/<w:br[^>]*\/>/g, "\n")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&")
    .split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
}

/** Reads a TXT/MD/DOCX file as text. PDFs and scans need the processing service (Phase 2). */
export async function readDocument(file) {
  if (/\.docx$/i.test(file.name)) return { text: await docxToText(file), method: "DOCX paragraphs (browser)" };
  if (/\.(txt|md)$/i.test(file.name) || file.type.startsWith("text/")) return { text: await file.text(), method: "Plain text" };
  if (/\.pdf$/i.test(file.name)) throw new Error("PDF extraction (with page numbers and OCR for scans) runs on the processing service planned for Phase 2. In this demo, use DOCX or TXT.");
  throw new Error("Unsupported file type. Use DOCX or TXT in this demo.");
}
