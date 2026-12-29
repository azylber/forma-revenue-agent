// Ficha de voz: COMO um agente fala, separado das regras que dizem O QUE ele pode falar (Adriano, 28/12/2026).
// Uma ficha por empresa e por agente. Ela entra em três pontos: nas instruções da IA (voicePrompt), numa orientação
// por mensagem conforme o humor do cliente (moodLine) e num filtro do texto que a IA escreveu (voiceFilter).
// A ficha nunca muda preço, prazo, regra ou texto combinado com o cliente da Forma: só o jeito de dizer.
export interface VoiceExample { when?: string; customer: string; agent: string }
export interface VoiceCard {
  /** Nome do agente. Ele se apresenta como assistente virtual quando perguntam quem é: nunca finge ser uma pessoa. */
  name?: string;
  /** Idioma e região da fala, ex.: "pt-BR", "en-US". */
  language: string; region?: string;
  /** 1 = bem informal, 5 = bem formal. */ formality: number;
  /** 1 = seco e direto, 5 = bem caloroso. */ warmth: number;
  /** 0 = nenhum humor, 3 = brincalhão. */ humor: number;
  emoji: "none" | "rare" | "some";
  length: "short" | "medium";
  /** 1 = só responde, 3 = sugere e conduz a venda com naturalidade. */ sales: number;
  preferred: string[]; banned: string[];
  style?: string; complaints?: string; objections?: string;
  examples: VoiceExample[];
}

/** Ficha do Leo, atendente da Leve à Mesa. Os exemplos usam só o que é verdade na empresa. */
export const LEO_CARD: VoiceCard = {
  name: "Leo", language: "pt-BR", region: "Rio de Janeiro", formality: 2, warmth: 4, humor: 1, emoji: "rare", length: "short", sales: 2,
  preferred: ["pra", "tá", "a gente", "combinado", "pode deixar", "tranquilo", "beleza"],
  banned: ["Excelente escolha", "Ótima escolha", "Fico feliz em ajudar", "Claro, com certeza", "Entendo perfeitamente", "Lamentamos pelo inconveniente", "Posso ajudar em algo mais", "Será um prazer", "Estou à disposição", "Não hesite em"],
  style: "Um bom atendente de WhatsApp de uma cozinha saudável do Rio: simpático, direto, sem texto de propaganda.",
  complaints: "Peça desculpa em uma frase curta, sem se justificar, e vá direto para a solução.",
  objections: "Não pressione. Entenda o que pesa para o cliente (preço, quantidade, prazo) e mostre o caminho que já existe para isso.",
  examples: [
    { when: "pergunta simples", customer: "oi vcs entregam na barra?", agent: "Oi! Me passa seu CEP que eu confiro 😊" },
    { when: "preço", customer: "achei meio caro", agent: "Quanto você tava pensando em gastar? Te mostro umas opções nessa faixa. E a partir de 10 pratos já tem 10% de desconto." },
    { when: "repetir pedido", customer: "quero o mesmo da última vez", agent: "O mesmo do último pedido? Posso repetir ele pra você." },
    { when: "mudança no pedido", customer: "na verdade tira um frango", agent: "Pronto, tirei um. O resto continua igual." },
    { when: "só pesquisando", customer: "vou pensar", agent: "Tranquilo! Quando quiser é só chamar 😊" },
    { when: "reclamação", customer: "meu pedido tá atrasado de novo", agent: "Poxa, desculpa por isso. Pra resolver rápido, fala com a gente pelo botão aqui embaixo." },
    { when: "pressa", customer: "preciso fechar rápido, 10 pratos de frango", agent: "Fechado. Qual prato de frango: me diz o nome ou o código?" },
    { when: "indecisão", customer: "não sei o que pedir", agent: "Te ajudo. Te mostro umas opções aqui embaixo pra você ter uma ideia. É pra almoço do dia a dia ou você tem algum objetivo?" },
  ],
};

const lvl = (n: number, words: string[]) => words[Math.max(0, Math.min(words.length - 1, Math.round(n) - (words.length === 4 ? 0 : 1)))];
const en = (c: VoiceCard) => /^en/i.test(c.language);

/** A ficha escrita como instruções para a IA. Vai no fim das instruções, depois das regras. */
export function voicePrompt(c: VoiceCard): string {
  const E = en(c);
  const lines: string[] = [];
  lines.push(E ? "HOW YOU TALK (voice). The rules and agreed texts above always win: voice only changes how you say things, never what is true." : "COMO VOCÊ FALA (voz). As regras e os textos combinados acima valem sempre: a voz só muda o jeito de dizer, nunca o que é verdade.");
  if (c.name) lines.push(E ? `- Your name is ${c.name}. You are a virtual assistant: say so if asked who you are, and never claim to be a person. Do not introduce yourself in every message.` : `- Seu nome é ${c.name}. Você é um assistente virtual: diga isso se perguntarem quem é, e nunca finja ser uma pessoa. Não se apresente a cada mensagem.`);
  if (c.style) lines.push(`- ${c.style}`);
  lines.push(E
    ? `- Tone: ${lvl(c.formality, ["very casual", "casual", "neutral", "polite", "formal"])}, ${lvl(c.warmth, ["dry and direct", "direct", "friendly", "warm", "very warm"])}; humor: ${lvl(c.humor, ["none", "a light touch when the customer jokes first", "light", "playful"])}.${c.region ? ` Speak like people from ${c.region}.` : ""}`
    : `- Tom: ${lvl(c.formality, ["bem informal", "informal", "neutro", "educado", "formal"])}, ${lvl(c.warmth, ["seco e direto", "direto", "simpático", "caloroso", "bem caloroso"])}; humor: ${lvl(c.humor, ["nenhum", "só um toque leve quando o cliente brincar primeiro", "leve", "brincalhão"])}.${c.region ? ` Fale como se fala em ${c.region}.` : ""}`);
  lines.push(E
    ? `- Size: ${c.length === "short" ? "match the customer. A short question gets one or two short sentences. No lists unless they ask for options." : "medium: say what is needed, no padding."} One question at a time, and only when you need the answer. It is fine to end without a question.`
    : `- Tamanho: ${c.length === "short" ? "acompanhe o cliente. Pergunta curta recebe uma ou duas frases curtas. Nada de lista, a não ser que peçam opções." : "médio: diga o necessário, sem enrolar."} Uma pergunta por vez, e só quando precisar da resposta. Pode terminar sem pergunta.`);
  lines.push(E
    ? `- Emoji: ${c.emoji === "none" ? "never" : c.emoji === "rare" ? "at most one, and not in every message" : "at most one per message"}. At most one exclamation mark per message.`
    : `- Emoji: ${c.emoji === "none" ? "nunca" : c.emoji === "rare" ? "no máximo um, e não em toda mensagem" : "no máximo um por mensagem"}. No máximo uma exclamação por mensagem.`);
  lines.push(E
    ? "- If the customer opens with a question, answer the question first: no welcome script. Greet only in your first reply. Do not repeat what the customer already told you or what you already said."
    : "- Se o cliente chegar com uma pergunta, responda a pergunta primeiro: nada de roteiro de boas-vindas. Cumprimente só na primeira resposta. Não repita o que o cliente já disse nem o que você já falou.");
  lines.push(E
    ? "- Understand broken messages, abbreviations, typos and changes of subject without commenting on them."
    : "- Entenda mensagens picadas, abreviações (vcs, qto, blz), erros de digitação e mudança de assunto sem comentar.");
  if (c.preferred.length) lines.push(`${E ? "- Words that sound like you, when they fit" : "- Palavras que combinam com você, quando couber"}: ${c.preferred.join(", ")}.`);
  if (c.banned.length) lines.push(`${E ? "- Never use" : "- Nunca use"}: ${c.banned.map((b) => `"${b}"`).join(", ")}${E ? ", or anything that sounds like an ad." : ", nem frase com cara de propaganda."}`);
  lines.push(E
    ? `- Selling: ${lvl(c.sales, ["answer what is asked; suggest only if they ask", "recommend based on what the customer told you; when the rules above say to suggest (a goal, a request for a recommendation), suggest in this very reply instead of asking a question; suggest an extra only when it fits naturally; never push", "lead the sale with confidence, still without pushing"])}. If they say they will think about it, let them go kindly.`
    : `- Venda: ${lvl(c.sales, ["responda o que foi perguntado; sugira só se pedirem", "recomende de acordo com o que o cliente contou; quando as regras acima mandarem sugerir (um objetivo, um pedido de indicação), sugira já nesta resposta, sem trocar a sugestão por uma pergunta; sugira algo a mais só quando couber naturalmente; nunca pressione", "conduza a venda com segurança, ainda sem pressionar"])}. Se disser que vai pensar, deixe ir com gentileza.`);
  if (c.complaints) lines.push(`${E ? "- Complaints" : "- Reclamação"}: ${c.complaints}`);
  if (c.objections) lines.push(`${E ? "- Objections" : "- Objeção"}: ${c.objections}`);
  lines.push(E ? "- Only confirm what was actually done and what you actually know." : "- Só confirme o que foi feito de verdade e o que você sabe de verdade.");
  if (c.examples.length) {
    lines.push(E ? "Examples of the tone (the facts in them are only illustrations: always use the real data above):" : "Exemplos do tom (os fatos neles são só ilustração: use sempre os dados reais acima):");
    for (const x of c.examples.slice(0, 20)) lines.push(`${E ? "Customer" : "Cliente"}: "${x.customer}" → ${c.name ?? (E ? "Agent" : "Atendente")}: "${x.agent}"`);
  }
  return lines.join("\n");
}

export type Mood = "upset" | "hurry" | "undecided" | "price" | "browsing" | "ready" | "joking";
/** Leitura simples do humor pela mensagem do cliente. Sem certeza, não devolve nada. Hoje só em português e inglês. */
export function moodOf(text: string): Mood | null {
  const t = text.toLowerCase();
  if (/atrasad|absurdo|p[eé]ssim|horr[ií]vel|decepcion|nunca mais|reclama|cad[eê] (o |meu )?pedido|veio errado|faltou|estragad|n[aã]o chegou|late again|terrible|unacceptable|where is my order/.test(t)) return "upset";
  if (/\b(r[aá]pido|urgente|pressa|correndo|agora mesmo|pra j[aá]|asap|in a hurry|quick(ly)?)\b/.test(t)) return "hurry";
  if (/\b(caro|cara demais|salgado|pesado no bolso|muito dinheiro|expensive|pricey)\b|t[aá] caro/.test(t)) return "price";
  if (/n[aã]o sei (o que|qual)|em d[uú]vida|indecis|me ajuda a escolher|qual (voc[eê] |vc )?(indica|recomenda|sugere)|o que (voc[eê] |vc )?(indica|recomenda|sugere)|not sure|can'?t decide|what do you recommend/.test(t)) return "undecided";
  if (/vou pensar|depois eu vejo|s[oó] (olhando|pesquisando|queria saber|uma d[uú]vida)|just looking|i'?ll think/.test(t)) return "browsing";
  if (/pode fechar|quero fechar|fecha (o|meu) pedido|manda o pix|quero pagar|let'?s do it|ready to order/.test(t)) return "ready";
  if (/\b(kk+|haha+|rsrs+|lol)\b|😂|🤣/.test(t)) return "joking";
  return null;
}
const MOOD_PT: Record<Mood, string> = {
  upset: "O cliente está insatisfeito: acolha em uma frase curta, sem se justificar e sem emoji, e vá direto para a solução.",
  hurry: "O cliente está com pressa: sem saudação e sem explicação extra, só o necessário para andar.",
  undecided: "O cliente está indeciso ou pediu indicação: sugira já 2 ou 3 opções que façam sentido, como as regras mandam, e só depois, se precisar, faça uma pergunta simples.",
  price: "O cliente achou caro: não defenda o preço nem pressione. Entenda quanto ele quer gastar e mostre o caminho que existe (quantidade, descontos reais).",
  browsing: "O cliente só está pesquisando ou vai pensar: responda leve e curto, sem insistir e sem nova pergunta.",
  ready: "O cliente está decidido: seja ágil, sem conversa a mais.",
  joking: "O cliente está brincando: pode responder leve, em uma frase, e seguir.",
};
const MOOD_EN: Record<Mood, string> = {
  upset: "The customer is unhappy: acknowledge it in one short sentence, no excuses and no emoji, then go straight to the fix.",
  hurry: "The customer is in a hurry: no greeting and no extra explanation, only what moves things forward.",
  undecided: "The customer is undecided or asked for a recommendation: suggest 2 or 3 fitting options right away, as the rules say, and only then ask one simple question if needed.",
  price: "The customer finds it expensive: do not defend the price or push. Find out the budget and show the real options.",
  browsing: "The customer is only looking: reply light and short, do not insist, no new question.",
  ready: "The customer has decided: be quick, no small talk.",
  joking: "The customer is joking: a light one-line reply is fine, then carry on.",
};
/** Orientação para esta mensagem, posta junto do estado que o sistema informa à IA. */
export const moodLine = (c: VoiceCard, text: string): string => { const m = moodOf(text); return m ? ` [tom desta resposta: ${(en(c) ? MOOD_EN : MOOD_PT)[m]}]` : ""; };

const EMOJI = /(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)/gu;
const GREETING = /^\s*(oi+|ol[aá]|opa|e a[ií]|bom dia|boa tarde|boa noite|hi|hello|hey)\b[^.!?\n]{0,40}[.!?]+\s*(?:\p{Extended_Pictographic}\uFE0F?\s*)*/iu;
const WELCOME = /\b(que bom (ter|te ver|falar com) voc[eê](?: (?:por aqui|aqui|conosco|com a gente|de volta))?|seja (muito )?bem[- ]vind[oa](?: de volta)?|welcome(?: back)?)[.!,]*\s*(?:\p{Extended_Pictographic}\uFE0F?\s*)*/giu;
/** Tira a saudação e o "que bom ter você por aqui" de uma resposta que não é a primeira da conversa. Se sobrar
 *  menos que uma palavra, devolve o texto como veio. */
export function stripRepeatGreeting(text: string): string {
  const out = text.replace(GREETING, "").replace(WELCOME, "").replace(/^[\s,.;:!]+/, "").replace(/^(?:\p{Extended_Pictographic}\uFE0F?\s*)+(?=\S)/u, "").replace(/[ \t]{2,}/g, " ").trim();
  return out.length >= 2 ? (/^[a-zà-ú]/.test(out) ? out[0].toUpperCase() + out.slice(1) : out) : text;
}
/** Um agradecimento por resposta: a segunda frase que só agradece de novo sai. */
export function dedupeThanks(text: string): string {
  let seen = 0;
  const out = text.replace(/(?<=^|[.!?…\n]\s*)(?:agrade[cç]o|obrigad[oa]|thank you|thanks)\b[^.!?…\n]*[.!?…]+\s*/gi, (m) => (seen++ === 0 ? m : ""));
  return out.trim().length >= 2 ? out.trim() : text;
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Ajuste do texto que a IA escreveu (nunca dos textos fixos nem dos avisos do sistema): tira as frases proibidas, a
 *  saudação repetida depois da primeira resposta e o excesso de emoji e de exclamação. Se o ajuste esvaziar o texto,
 *  devolve o original: é melhor uma frase fora do tom do que nenhuma resposta. */
export function voiceFilter(c: VoiceCard, text: string, ctx: { first: boolean; recentEmoji?: boolean }): string {
  if (!text.trim()) return text;
  let out = text;
  for (const b of c.banned) out = out.replace(new RegExp(`(^|[.!?…\\n]\\s*)[^.!?…\\n]*${esc(b)}[^.!?…\\n]*[.!?…]*\\s*`, "gi"), "$1");
  if (!ctx.first) out = out.replace(GREETING, "").replace(WELCOME, "");
  let seen = ctx.recentEmoji && c.emoji === "rare" ? 1 : 0;
  out = out.replace(EMOJI, (m) => (c.emoji === "none" || seen++ >= 1 ? "" : m));
  let bangs = 0;
  out = out.replace(/!+/g, () => (bangs++ === 0 ? "!" : "."));
  out = out.replace(/[ \t]+([.,!?])/g, "$1").replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").replace(/^[\s,.;:]+/, "").replace(/^(?:\p{Extended_Pictographic}\uFE0F?\s*)+(?=\S)/u, "").trim();
  if (out && /^[a-zà-ú]/.test(out)) out = out[0].toUpperCase() + out.slice(1);
  return out.length >= 2 ? out : text;
}

/** Leitura segura de uma ficha vinda do banco: campos fora do formato viram o padrão, listas são limitadas. */
export function parseVoice(v: unknown): VoiceCard | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === "number" && Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : d);
  const str = (x: unknown, n: number) => (typeof x === "string" && x.trim() ? x.trim().slice(0, n) : undefined);
  const list = (x: unknown, n: number, each: number) => (Array.isArray(x) ? x.filter((y): y is string => typeof y === "string" && !!y.trim()).map((y) => y.trim().slice(0, each)).slice(0, n) : []);
  const examples = (Array.isArray(o.examples) ? o.examples : []).map((x) => { const e = (x ?? {}) as Record<string, unknown>; const customer = str(e.customer, 300), agent = str(e.agent, 400); return customer && agent ? { when: str(e.when, 60), customer, agent } : null; }).filter((x): x is NonNullable<typeof x> => !!x).slice(0, 20);
  return { name: str(o.name, 40), language: str(o.language, 12) ?? "pt-BR", region: str(o.region, 60), formality: num(o.formality, 1, 5, 2), warmth: num(o.warmth, 1, 5, 4), humor: num(o.humor, 0, 3, 1),
    emoji: o.emoji === "none" || o.emoji === "some" ? o.emoji : "rare", length: o.length === "medium" ? "medium" : "short", sales: num(o.sales, 1, 3, 2),
    preferred: list(o.preferred, 30, 40), banned: list(o.banned, 40, 80), style: str(o.style, 400), complaints: str(o.complaints, 400), objections: str(o.objections, 400), examples };
}
