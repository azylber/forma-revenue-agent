// Brazilian phone normalization to E.164 (+55 DDD NUMBER).
// Deterministic; used by imports, webhooks (wa_id matching) and eligibility.

const VALID_DDD = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48, 49,
  51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 92,
  93, 94, 95, 96, 97, 98, 99,
]);

export type PhoneResult =
  | { ok: true; e164: string; kind: "celular" | "fixo"; corrected: boolean; warning?: string }
  | { ok: false; error: string };

export function normalizeBrazilPhone(raw: string | number | null | undefined): PhoneResult {
  if (raw === null || raw === undefined || String(raw).trim() === "") return { ok: false, error: "Telefone vazio" };
  const original = String(raw).trim();
  if (original.startsWith("+") && !original.startsWith("+55")) {
    return { ok: false, error: "Número internacional fora do Brasil" };
  }
  let d = original.replace(/\D/g, "");
  let corrected = false;

  // 0 + carrier code (2 digits) + DDD + number, e.g. 0 21 11 987654321
  if (d.startsWith("0") && !d.startsWith("055") && (d.length === 13 || d.length === 14)) {
    d = d.slice(3); // 0 + carrier code + DDD + number
    corrected = true;
  } else if (d.startsWith("0") && !d.startsWith("055") && (d.length === 11 || d.length === 12)) {
    d = d.slice(1); // trunk prefix
    corrected = true;
  }
  if (d.startsWith("055")) d = d.slice(1);
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) d = d.slice(2);

  if (d.length !== 10 && d.length !== 11) return { ok: false, error: "Quantidade de dígitos inválida" };

  const ddd = Number(d.slice(0, 2));
  if (!VALID_DDD.has(ddd)) return { ok: false, error: `DDD ${d.slice(0, 2)} inválido` };
  let local = d.slice(2);

  if (local.length === 8) {
    const first = Number(local[0]);
    if (first >= 6) {
      // old 8-digit mobile format: add the mandatory 9
      local = "9" + local;
      corrected = true;
    } else if (first >= 2 && first <= 5) {
      return { ok: true, e164: `+55${ddd}${local}`, kind: "fixo", corrected, warning: "Telefone fixo — pode não ter WhatsApp" };
    } else {
      return { ok: false, error: "Número local inválido" };
    }
  }
  if (local.length !== 9 || local[0] !== "9") return { ok: false, error: "Celular deve começar com 9" };
  if (/^(\d)\1+$/.test(local)) return { ok: false, error: "Número com dígitos repetidos" };
  return { ok: true, e164: `+55${ddd}${local}`, kind: "celular", corrected };
}

/** WhatsApp `wa_id` for Brazil omits the leading +. */
export function toWaId(e164: string): string {
  return e164.replace(/^\+/, "");
}

/** Pretty format for UI: +55 (11) 98765-4321 */
export function formatPhone(e164: string): string {
  const m = /^\+55(\d{2})(\d{4,5})(\d{4})$/.exec(e164);
  return m ? `+55 (${m[1]}) ${m[2]}-${m[3]}` : e164;
}
