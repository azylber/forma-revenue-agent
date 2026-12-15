// Esquema JSON no formato das saídas estruturadas da Anthropic (output_config.format).
/**
 * Converte um JSON Schema para o formato aceito pelas saídas estruturadas da Anthropic:
 * objetos com additionalProperties=false, sem limites numéricos/de tamanho (vão para a descrição)
 * e sem enum com null (as opções vão para a descrição; quem chama valida o valor).
 */
export function strictSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strictSchema);
  if (!node || typeof node !== "object") return node;
  const src = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const notes: string[] = [];
  for (const [k, v] of Object.entries(src)) {
    if (["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf", "minLength", "maxLength", "maxItems", "pattern", "format"].includes(k)) { notes.push(`${k}: ${JSON.stringify(v)}`); continue; }
    if (k === "minItems" && typeof v === "number" && v > 1) { notes.push(`minItems: ${v}`); continue; }
    if (k === "enum" && Array.isArray(v) && v.includes(null)) { notes.push(`valores: ${v.map((x) => JSON.stringify(x)).join(", ")}`); continue; }
    if (k === "properties" && v && typeof v === "object") { out[k] = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([pk, pv]) => [pk, strictSchema(pv)])); continue; }
    out[k] = strictSchema(v);
  }
  const isObject = out.type === "object" || (Array.isArray(out.type) && out.type.includes("object")) || "properties" in out;
  if (isObject) out.additionalProperties = false;
  if (notes.length) out.description = [out.description, `(${notes.join("; ")})`].filter(Boolean).join(" ");
  return out;
}

