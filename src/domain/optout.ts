// Opt-out detection shared by the webhook handler (server) and the demo inbox (browser).
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim();
const OPT_OUT_EXACT = new Set(["sair", "parar", "pare", "stop", "cancelar", "descadastrar", "remover", "parar promocoes", "nao quero", "nao quero mais", "chega", "unsubscribe"]);
const OPT_OUT_PHRASES = [/nao (quero|desejo) (mais )?receber/, /parar de receber/, /(me )?(tira|tire|remova|remove) (da|dessa|desta) lista/, /para de (me )?mandar/, /nao me mand(e|a) mais/];

/** Conservative opt-out detection: exact keywords or explicit phrases. False negatives go to a human; false positives just suppress. */
export function isOptOut(text: string): boolean {
  const n = norm(text);
  return OPT_OUT_EXACT.has(n) || OPT_OUT_PHRASES.some((r) => r.test(n));
}

