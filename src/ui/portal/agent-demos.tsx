// Public interactive demos (fictional data) for revenue., rights. and contracts., in the current look.
// Nothing here talks to the server: every number, name and document is invented and labeled as such.
import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "../icons";
import { cx } from "../ui";
import { AgentHero, PERSONAS } from "./personas";
import { IS_EN, LangPill, T, readLang, saveLang } from "./lang-pill";

export const DEMO_IDS = ["revenue", "rights", "contract-intelligence"] as const;
const card = "rounded-[22px] border border-[#0E1014]/[0.07] bg-white";
const pill = "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-medium";
const btnDark = "inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[#0E1014] px-5 text-[14.5px] font-medium text-white transition hover:bg-[#2a2d35] disabled:opacity-50";
const btnLine = "inline-flex min-h-[46px] items-center gap-2 rounded-full border border-[#0E1014]/20 px-5 text-[14.5px] font-medium transition hover:bg-[#0E1014]/[0.04]";
const goto = (id: string) => () => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

function Frame({ children }: { children: ReactNode }) {
  const back = () => { if (history.length > 1) history.back(); else location.hash = "#/workspace"; };
  return (
    <div className="min-h-screen bg-[#F6F4EE] text-[#0E1014]" data-testid="agent-demo">
      <header className="sticky top-0 z-20 border-b border-[#0E1014]/[0.06] bg-[#F6F4EE]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <button onClick={back} className="inline-flex min-h-[40px] items-center gap-1.5 text-[14px] text-[#5B5B57] hover:text-[#0E1014]"><Icon name="arrowLeft" size={16} /> {T("Voltar", "Back")}</button>
          <span className="text-[22px] font-medium tracking-[-0.03em]">forma<span className="text-[#3F4CF2]">.</span></span>
          <span className={cx(pill, "bg-[#FFF1D6] text-[#7a5a17]")} data-testid="demo-flag"><Icon name="info" size={13} /> {T("Demonstração · dados fictícios", "Demo · fictional data")}</span>
          <LangPill className="ml-auto" lang={readLang()} set={(l) => { saveLang(l); location.reload(); }} />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6">{children}</main>
    </div>
  );
}

function H2({ n, children, sub }: { n: number; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-4 mt-12 flex flex-wrap items-end justify-between gap-2">
      <h2 className="text-[26px] font-medium tracking-[-0.03em] sm:text-[30px]"><span className="mr-2 font-mono text-[13px] text-[#6B6B66]">0{n}</span>{children}</h2>
      {sub && <p className="max-w-md text-[14px] text-[#5B5B57]">{sub}</p>}
    </div>
  );
}

function Kpi({ icon, value, label, color }: { icon: IconName; value: string; label: string; color: string }) {
  return (
    <div className={cx(card, "p-5")}>
      <Icon name={icon} size={19} style={{ color }} />
      <div className="mt-3 text-[34px] font-medium leading-none tracking-[-0.03em]">{value}</div>
      <div className="mt-1.5 text-[13.5px] text-[#5B5B57]">{label}</div>
    </div>
  );
}

function Done({ children }: { children: ReactNode }) {
  return <p className="mt-3 flex items-start gap-2 rounded-2xl bg-[#E8F3EA] px-4 py-3 text-[14px] text-[#24573A]" role="status"><Icon name="checkCircle" size={17} className="mt-0.5 shrink-0" />{children}</p>;
}

// ───────────── revenue. (Vera) ─────────────
function RevenueDemo() {
  const v = PERSONAS.revenue;
  const segs = [
    { id: "vip", name: T("Clientes que mais compram, sumindo", "Top buyers slipping away"), n: 42, d: T("Gastaram mais e não compram há 45+ dias", "Spent the most, no purchase in 45+ days") },
    { id: "second", name: T("Compraram só uma vez", "Bought only once"), n: 318, d: T("Primeira compra há 20 a 60 dias", "First purchase 20 to 60 days ago") },
    { id: "lapsed", name: T("Inativos há mais de 90 dias", "Inactive for 90+ days"), n: 186, d: T("Já foram frequentes", "Used to be regulars") },
  ];
  const msgs: Record<string, string> = {
    vip: T("Oi, {nome}! Faz tempo que você não aparece por aqui 💛 Separamos o cardápio novo da semana pra você. Quer que eu reserve seus favoritos?", "Hi {name}! It's been a while 💛 We set aside this week's new menu for you. Want me to save your favorites?"),
    second: T("Oi, {nome}! Gostou do seu primeiro pedido? Essa semana tem pratos novos — responde aqui que eu te mando as opções.", "Hi {name}! Did you enjoy your first order? There are new dishes this week — reply and I'll send you the options."),
    lapsed: T("Oi, {nome}! Sentimos sua falta. O cardápio mudou bastante desde o seu último pedido. Quer dar uma olhada?", "Hi {name}! We missed you. The menu has changed a lot since your last order. Want a look?"),
  };
  const [seg, setSeg] = useState("vip");
  const [st, setSt] = useState<"draft" | "approved">("draft");
  const s = segs.find((x) => x.id === seg)!;
  return (
    <>
      <AgentHero id="revenue" en={IS_EN} status={T("Demonstração", "Demo")} statusTone="soon">
        <button onClick={goto("d-base")} className={btnDark}>{T("Ver a base", "See the base")} <Icon name="arrowRight" size={15} /></button>
        <button onClick={goto("d-camp")} className={btnLine}>{T("Ver uma campanha", "See a campaign")}</button>
      </AgentHero>

      <section id="d-base" className="scroll-mt-20">
        <H2 n={1} sub={T("A Vera lê a planilha de clientes e pedidos e separa quem está sumindo.", "Vera reads your customer and order spreadsheet and finds who is slipping away.")}>{T("Sua base, organizada", "Your base, organized")}</H2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi icon="users" value="1.240" label={T("clientes na base", "customers in base")} color={v.color} />
          <Kpi icon="clock" value="186" label={T("inativos há 90+ dias", "inactive 90+ days")} color={v.color} />
          <Kpi icon="star" value="42" label={T("dos que mais compram, sumindo", "top buyers slipping")} color={v.color} />
          <Kpi icon="repeat" value="318" label={T("compraram só uma vez", "bought only once")} color={v.color} />
        </div>
      </section>

      <section id="d-camp" className="scroll-mt-20">
        <H2 n={2} sub={T("Escolha um grupo: a Vera prepara a mensagem. Nada sai sem a sua aprovação.", "Pick a group: Vera drafts the message. Nothing goes out without your approval.")}>{T("Uma campanha pronta para revisar", "A campaign ready to review")}</H2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div className="grid content-start gap-2" role="radiogroup" aria-label={T("Grupos", "Groups")}>
            {segs.map((x) => (
              <button key={x.id} role="radio" aria-checked={seg === x.id} onClick={() => { setSeg(x.id); setSt("draft"); }}
                className={cx("flex items-center gap-4 rounded-[20px] border p-4 text-left transition", seg === x.id ? "border-transparent bg-[#0E1014] text-white" : "border-[#0E1014]/[0.08] bg-white hover:border-[#0E1014]/20")}>
                <span className="text-[28px] font-medium tracking-[-0.03em]" style={{ color: seg === x.id ? "#C9B6EA" : v.color }}>{x.n}</span>
                <span className="min-w-0"><b className="block text-[15px] font-medium">{x.name}</b><span className={cx("text-[13px]", seg === x.id ? "text-white/70" : "text-[#5B5B57]")}>{x.d}</span></span>
              </button>
            ))}
          </div>
          <div className={cx(card, "p-5 sm:p-6")} data-testid="demo-campaign">
            <div className="flex flex-wrap items-center gap-2"><span className={cx(pill, st === "draft" ? "bg-[#FFF1D6] text-[#7a5a17]" : "bg-[#E8F3EA] text-[#24573A]")}><Icon name={st === "draft" ? "clock" : "check"} size={13} />{st === "draft" ? T("Aguardando sua aprovação", "Awaiting your approval") : T("Aprovada", "Approved")}</span><span className="text-[13px] text-[#5B5B57]">{s.n} {T("clientes", "customers")} · WhatsApp</span></div>
            <div className="mt-4 rounded-[18px] bg-[#EFEAE2] p-4">
              <p className="max-w-[88%] rounded-2xl rounded-tl-md bg-white px-4 py-3 text-[14.5px] leading-relaxed shadow-sm">{msgs[seg]}</p>
              <p className="mt-2 text-[11.5px] text-[#6B6B66]">{T("Prévia · {nome} vira o nome de cada cliente", "Preview · {name} becomes each customer's name")}</p>
            </div>
            <ul className="mt-4 grid gap-1.5 text-[13.5px] text-[#3b3b38]">
              <li className="flex gap-2"><Icon name="shield" size={15} className="mt-0.5 shrink-0" style={{ color: v.color }} />{T("Quem pediu para não receber fica de fora", "Anyone who opted out is left out")}</li>
              <li className="flex gap-2"><Icon name="calendar" size={15} className="mt-0.5 shrink-0" style={{ color: v.color }} />{T("Envio sugerido: terça, 10h", "Suggested send: Tuesday, 10am")}</li>
            </ul>
            {st === "draft" ? <div className="mt-5 flex flex-wrap gap-2"><button onClick={() => setSt("approved")} className={btnDark} data-testid="demo-approve"><Icon name="check" size={16} /> {T("Aprovar envio", "Approve send")}</button><button className={btnLine} onClick={goto("d-camp")}>{T("Editar mensagem", "Edit message")}</button></div>
              : <Done>{T("Na demonstração nada é enviado. No uso real, a mensagem sai pelo WhatsApp oficial só depois deste clique.", "In the demo nothing is sent. In real use, the message goes out over the official WhatsApp only after this click.")}</Done>}
          </div>
        </div>
      </section>

      <section>
        <H2 n={3} sub={T("Mostramos respostas e pedidos depois da campanha. Isso não prova que a campanha causou a compra.", "We show replies and orders after the campaign. That doesn't prove the campaign caused the purchase.")}>{T("O que você acompanha depois", "What you follow afterwards")}</H2>
        <div className="grid gap-3 sm:grid-cols-3">
          {[["chat", T("Respostas", "Replies"), T("quem respondeu à mensagem", "who replied to the message")], ["bag", T("Pedidos depois", "Orders after"), T("pedidos dos contatados nos dias seguintes", "orders from contacted customers in the following days")], ["minusCircle", T("Descadastros", "Opt-outs"), T("quem pediu para não receber mais", "who asked to stop receiving")]].map(([ic, a, b]) => (
            <div key={a} className={cx(card, "p-5")}><Icon name={ic as IconName} size={19} style={{ color: v.color }} /><b className="mt-3 block text-[16px] font-medium">{a}</b><span className="text-[13.5px] text-[#5B5B57]">{b}</span></div>
          ))}
        </div>
      </section>
    </>
  );
}

// ───────────── rights. (Ivo) ─────────────
type Fstate = "new" | "confirmed" | "dismissed" | "authorized";
function Product({ tint, stamp }: { tint: string; stamp?: boolean }) {
  return (
    <svg viewBox="0 0 160 110" className="h-full w-full" aria-hidden="true">
      <rect width="160" height="110" rx="10" fill={tint} />
      <ellipse cx="80" cy="92" rx="52" ry="7" fill="#0E1014" opacity=".08" />
      <path d="M34 82c6-20 24-34 48-36 16-1 26-10 36-18l14 5-5 26c11 3 15 10 13 23H34z" fill="#fff" stroke="#0E1014" strokeOpacity=".25" />
      <path d="M40 88h100" stroke="#0E1014" strokeOpacity=".3" strokeWidth="5" strokeLinecap="round" />
      {stamp && <><rect x="98" y="10" width="52" height="18" rx="9" fill="#C2412D" /><text x="124" y="23" textAnchor="middle" fontSize="10" fill="#fff" fontFamily="sans-serif" fontWeight="700">-60%</text></>}
    </svg>
  );
}
function RightsDemo() {
  const p = PERSONAS.rights;
  const base = [
    { id: "a", site: "loja-ofertas-exemplo.com", where: T("Loja online", "Online store"), level: T("Muito parecida", "Very similar"), tint: "#F3E9DA", stamp: true },
    { id: "b", site: "marketplace · vendedor_x", where: T("Anúncio em marketplace", "Marketplace listing"), level: T("Muito parecida", "Very similar"), tint: "#E7EEF7" },
    { id: "c", site: "instagram.com/@exemplo", where: T("Perfil em rede social", "Social profile"), level: T("Parecida", "Similar"), tint: "#EFE8F4" },
    { id: "d", site: "revenda-parceira.com.br", where: T("Revendedor", "Reseller"), level: T("Parecida", "Similar"), tint: "#E9F1E4" },
  ];
  const [st, setSt] = useState<Record<string, Fstate>>({});
  const [sel, setSel] = useState("a");
  const [sent, setSent] = useState(false);
  const f = base.find((x) => x.id === sel)!;
  const conf = base.filter((x) => st[x.id] === "confirmed");
  const label: Record<Fstate, [string, string]> = { new: [T("Para revisar", "To review"), "bg-[#FFF1D6] text-[#7a5a17]"], confirmed: [T("Confirmada", "Confirmed"), "bg-[#FBE3DE] text-[#8E2F20]"], dismissed: [T("Descartada", "Dismissed"), "bg-[#ECEBE6] text-[#5B5B57]"], authorized: [T("Autorizada", "Authorized"), "bg-[#E8F3EA] text-[#24573A]"] };
  const set = (s: Fstate) => setSt({ ...st, [sel]: s });
  return (
    <>
      <AgentHero id="rights" en={IS_EN} status={T("Demonstração", "Demo")} statusTone="soon">
        <button onClick={goto("d-find")} className={btnDark}><Icon name="scan" size={16} /> {T("Ver ocorrências", "See findings")} <Icon name="arrowRight" size={15} /></button>
        <button onClick={goto("d-notice")} className={btnLine}>{T("Ver uma notificação", "See a notice")}</button>
      </AgentHero>

      <section id="d-find" className="scroll-mt-20">
        <H2 n={1} sub={T("O Ivo compara as fotos oficiais com imagens encontradas na internet. Você decide o que é problema.", "Ivo compares your official photos with images found online. You decide what's a problem.")}>{T("Ocorrências encontradas", "Findings")}</H2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <ul className="grid min-w-0 content-start gap-2">
            {base.map((x) => { const s = st[x.id] ?? "new"; return (
              <li key={x.id} className="min-w-0"><button onClick={() => setSel(x.id)} aria-pressed={sel === x.id} className={cx("flex w-full items-center gap-3 rounded-[20px] border p-3 text-left transition", sel === x.id ? "border-[#0E1014] bg-white" : "border-[#0E1014]/[0.08] bg-white/70 hover:bg-white")}>
                <span className="h-14 w-20 shrink-0 overflow-hidden rounded-xl"><Product tint={x.tint} stamp={x.stamp} /></span>
                <span className="min-w-0 flex-1"><b className="block truncate text-[14.5px] font-medium">{x.site}</b><span className="text-[12.5px] text-[#5B5B57]">{x.where}</span></span>
                <span className={cx(pill, "shrink-0 !px-2.5 !py-0.5 text-[11.5px]", label[s][1])}>{label[s][0]}</span>
              </button></li>); })}
          </ul>
          <div className={cx(card, "p-5 sm:p-6")} data-testid="demo-finding">
            <div className="grid grid-cols-2 gap-3">
              <figure><div className="aspect-[16/11] overflow-hidden rounded-2xl ring-1 ring-[#0E1014]/10"><Product tint="#F4F1EA" /></div><figcaption className="mt-1.5 text-[12.5px] text-[#5B5B57]">{T("Sua foto oficial", "Your official photo")}</figcaption></figure>
              <figure><div className="aspect-[16/11] overflow-hidden rounded-2xl" style={{ boxShadow: `0 0 0 2px ${p.color}` }}><Product tint={f.tint} stamp={f.stamp} /></div><figcaption className="mt-1.5 text-[12.5px] text-[#5B5B57]">{T("Encontrada em", "Found at")} {f.site}</figcaption></figure>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-[14px]">
              <dt className="text-[#6B6B66]">{T("Semelhança visual", "Visual similarity")}</dt><dd className="font-medium">{f.level}</dd>
              <dt className="text-[#6B6B66]">{T("Onde", "Where")}</dt><dd>{f.where}</dd>
              <dt className="text-[#6B6B66]">{T("Registro", "Evidence")}</dt><dd>{T("Captura da página e data salvas", "Page capture and date saved")}</dd>
            </dl>
            <div className="mt-5 flex flex-wrap gap-2">
              <button onClick={() => set("confirmed")} className={btnDark} data-testid="demo-confirm"><Icon name="flag" size={15} /> {T("Confirmar uso indevido", "Confirm misuse")}</button>
              <button onClick={() => set("authorized")} className={btnLine}>{T("É autorizado", "It's authorized")}</button>
              <button onClick={() => set("dismissed")} className={btnLine}>{T("Descartar", "Dismiss")}</button>
            </div>
          </div>
        </div>
      </section>

      <section id="d-notice" className="scroll-mt-20">
        <H2 n={2} sub={T("Para cada caso confirmado, o Ivo prepara a notificação. Ela só sai com a sua aprovação.", "For each confirmed case Ivo drafts a notice. It only goes out with your approval.")}>{T("Notificação pronta para revisar", "A notice ready to review")}</H2>
        <div className={cx(card, "p-5 sm:p-6")}>
          {conf.length === 0 ? <p className="text-[14.5px] text-[#5B5B57]">{T("Confirme uma ocorrência acima para ver a notificação que o Ivo prepara.", "Confirm a finding above to see the notice Ivo drafts.")}</p> : (
            <>
              <div className="text-[13px] text-[#6B6B66]">{T("Para", "To")}: {conf[0].site} · {T("Assunto: Uso não autorizado de imagens", "Subject: Unauthorized use of images")}</div>
              <div className="mt-3 rounded-2xl bg-[#F6F4EE] p-4 text-[14.5px] leading-relaxed">
                <p>{T("Prezados,", "Hello,")}</p>
                <p className="mt-2">{T("Identificamos em sua página o uso de fotografias de produtos da Marca Exemplo, sem autorização. As imagens e a data da captura seguem em anexo.", "We found product photos belonging to Example Brand used on your page without authorization. The images and the capture date are attached.")}</p>
                <p className="mt-2">{T("Solicitamos a remoção das imagens em até 5 dias úteis.", "We ask that the images be removed within 5 business days.")}</p>
              </div>
              {!sent ? <div className="mt-4 flex flex-wrap gap-2"><button onClick={() => setSent(true)} className={btnDark}><Icon name="mail" size={15} /> {T("Aprovar notificação", "Approve notice")}</button><span className="self-center text-[13px] text-[#5B5B57]">{conf.length > 1 ? `+${conf.length - 1} ${T("outras prontas", "more ready")}` : ""}</span></div>
                : <Done>{T("Na demonstração nada é enviado. No uso real, a notificação só sai depois da sua aprovação.", "In the demo nothing is sent. In real use, the notice only goes out after your approval.")}</Done>}
            </>
          )}
        </div>
      </section>
    </>
  );
}

// ───────────── contracts. (Clara) ─────────────
function ContractsDemo() {
  const c = PERSONAS["contract-intelligence"];
  const [side, setSide] = useState<"buyer" | "seller">("buyer");
  const changes = [
    { id: "pay", ic: "coins" as IconName, title: T("Prazo de pagamento", "Payment terms"), sec: "§4.1", a: T("A Contratante pagará em até 30 dias.", "The Client shall pay within 30 days."), b: T("A Contratante pagará em até 60 dias.", "The Client shall pay within 60 days."), good: "buyer" as const,
      why: [T("Você paga 30 dias depois. Bom para o seu caixa.", "You pay 30 days later. Good for your cash."), T("Você recebe 30 dias depois. Pese o impacto no caixa.", "You get paid 30 days later. Weigh the cash impact.")] },
    { id: "fine", ic: "alert" as IconName, title: T("Multa por atraso", "Late penalty"), sec: "§7.2", a: T("Multa de 2% sobre o valor em atraso.", "2% penalty on the overdue amount."), b: T("Multa de 10% sobre o valor em atraso.", "10% penalty on the overdue amount."), good: "seller" as const,
      why: [T("A multa se atrasar ficou 5 vezes maior.", "The penalty if you're late is now 5 times higher."), T("Mais proteção se o cliente atrasar.", "More protection if the client pays late.")] },
    { id: "idx", ic: "percent" as IconName, title: T("Reajuste anual", "Annual adjustment"), sec: "§5.3", a: T("Reajuste pelo IGP-M.", "Adjusted by IGP-M."), b: T("Reajuste pelo IPCA.", "Adjusted by IPCA."), good: null,
      why: [T("Mudou o índice. Confira qual tem subido mais.", "The index changed. Check which has been rising faster."), T("Mudou o índice. Confira qual tem subido mais.", "The index changed. Check which has been rising faster.")] },
    { id: "term", ic: "calendar" as IconName, title: T("Rescisão", "Termination"), sec: "§9.1", a: T("Aviso prévio de 30 dias.", "30 days' notice."), b: T("Aviso prévio de 90 dias.", "90 days' notice."), good: null,
      why: [T("Sair do contrato ficou mais demorado para os dois lados.", "Leaving the contract now takes longer for both sides."), T("Sair do contrato ficou mais demorado para os dois lados.", "Leaving the contract now takes longer for both sides.")] },
  ];
  const [sel, setSel] = useState("pay");
  const ch = changes.find((x) => x.id === sel)!;
  const tone = (g: "buyer" | "seller" | null) => (g === null ? ["bg-[#FFF1D6] text-[#7a5a17]", T("Atenção", "Attention")] : g === side ? ["bg-[#E8F3EA] text-[#24573A]", T("A seu favor", "In your favor")] : ["bg-[#FBE3DE] text-[#8E2F20]", T("Contra você", "Against you")]);
  const idx = side === "buyer" ? 0 : 1;
  return (
    <>
      <AgentHero id="contract-intelligence" en={IS_EN} status={T("Demonstração", "Demo")} statusTone="soon">
        <button onClick={goto("d-cmp")} className={btnDark}>{T("Ver a comparação", "See the comparison")} <Icon name="arrowRight" size={15} /></button>
      </AgentHero>

      <section id="d-cmp" className="scroll-mt-20">
        <H2 n={1} sub={T("Duas versões de um contrato de fornecimento (fictício). Escolha de que lado você está.", "Two versions of a (fictional) supply contract. Pick which side you're on.")}>{T("O que mudou entre as versões", "What changed between versions")}</H2>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div role="radiogroup" aria-label={T("Seu lado", "Your side")} className="inline-flex rounded-full border border-[#0E1014]/10 bg-white p-1">
            {([["buyer", T("Sou quem contrata", "I'm the client")], ["seller", T("Sou o fornecedor", "I'm the supplier")]] as const).map(([k, l]) => <button key={k} role="radio" aria-checked={side === k} onClick={() => setSide(k)} className={cx("min-h-[40px] rounded-full px-4 text-[14px]", side === k ? "bg-[#0E1014] font-medium text-white" : "text-[#5B5B57]")}>{l}</button>)}
          </div>
          <span className="flex items-center gap-2 text-[13px] text-[#5B5B57]"><Icon name="file" size={15} /> {T("Contrato v1.pdf → Contrato v2.pdf", "Contract v1.pdf → Contract v2.pdf")}</span>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <ul className="grid min-w-0 content-start gap-2">
            {changes.map((x) => { const [cls, lab] = tone(x.good); return (
              <li key={x.id} className="min-w-0"><button onClick={() => setSel(x.id)} aria-pressed={sel === x.id} className={cx("flex w-full items-center gap-3 rounded-[20px] border p-4 text-left transition", sel === x.id ? "border-[#0E1014] bg-white" : "border-[#0E1014]/[0.08] bg-white/70 hover:bg-white")}>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ background: c.soft, color: c.color }}><Icon name={x.ic} size={18} /></span>
                <span className="min-w-0 flex-1"><b className="block text-[15px] font-medium">{x.title}</b><span className="font-mono text-[11.5px] text-[#6B6B66]">{x.sec}</span></span>
                <span className={cx(pill, "shrink-0 !px-2.5 !py-0.5 text-[11.5px]", cls)}>{lab}</span>
              </button></li>); })}
          </ul>
          <div className={cx(card, "p-5 sm:p-6")} data-testid="demo-change">
            <div className="flex items-center gap-2"><b className="text-[18px] font-medium">{ch.title}</b><span className="font-mono text-[12px] text-[#6B6B66]">{ch.sec}</span></div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-[#FBEDEA] p-4"><span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#8E2F20]">{T("Versão 1", "Version 1")}</span><p className="mt-1.5 text-[14.5px] leading-relaxed">{ch.a}</p></div>
              <div className="rounded-2xl bg-[#EAF3EC] p-4"><span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#24573A]">{T("Versão 2", "Version 2")}</span><p className="mt-1.5 text-[14.5px] leading-relaxed">{ch.b}</p></div>
            </div>
            <div className="mt-4 flex gap-3 rounded-2xl p-4" style={{ background: c.soft }}>
              <img src={c.img} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" style={{ objectPosition: "50% 20%" }} />
              <div><b className="text-[13px] font-semibold" style={{ color: "#3F5E32" }}>{T("Sugestão da Clara", "Clara's take")}</b><p className="mt-0.5 text-[14.5px] leading-relaxed">{ch.why[idx]}</p></div>
            </div>
            <p className="mt-3 text-[12px] text-[#6B6B66]">{T("A Clara aponta o que mudou; não substitui a revisão de um advogado.", "Clara points out what changed; it doesn't replace a lawyer's review.")}</p>
          </div>
        </div>
      </section>
    </>
  );
}

export function AgentDemo({ id }: { id: string }) {
  const body = id === "revenue" ? <RevenueDemo /> : id === "rights" ? <RightsDemo /> : id === "contract-intelligence" ? <ContractsDemo /> : null;
  if (!body) { location.replace(`${location.pathname}#/workspace`); return null; }
  return <Frame>{body}</Frame>;
}
