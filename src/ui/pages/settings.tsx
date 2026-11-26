import { useState } from "react";
import { META_RATES_BRL, RATE_CARD_NOTE } from "../../domain/costs";
import { committedThisMonth, logAction, setRules } from "../../demo/state";
import { formatPhone, normalizeBrazilPhone } from "../../domain/phone";
import type { ExecutionMode, SendingRules } from "../../domain/types";
import { navigate, useStore } from "../store";
import { ask, Badge, Button, Callout, cx, fmtBRL, fmtRelative, Field, inputCls, PageHeader, Section, Tabs, Toggle } from "../ui";

type Tab = "negocio" | "envio" | "equipe" | "privacidade" | "avancado";

export function SettingsPage({ tab }: { tab?: string }) {
  const { state } = useStore();
  const t = (["negocio", "envio", "equipe", "privacidade", "avancado"].includes(tab ?? "") ? tab : "negocio") as Tab;
  // Demo user is the owner. Technical integrations are only shown to owners and administrators.
  const isAdmin = ["owner", "admin"].includes(state.team[0]?.role ?? "");
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader subtitle="Seu negócio, os limites do agente e quem tem acesso." />
      <Tabs
        value={t}
        onChange={(v) => navigate(`/configuracoes/${v}`)}
        tabs={[
          { id: "negocio", label: "Negócio" },
          { id: "envio", label: "Envio e limites" },
          { id: "equipe", label: "Equipe" },
          { id: "privacidade", label: "Privacidade" },
          ...(isAdmin ? [{ id: "avancado" as Tab, label: "Integrações técnicas" }] : []),
        ]}
      />
      {t === "negocio" && <Business />}
      {t === "envio" && <Rules />}
      {t === "equipe" && <Team />}
      {t === "privacidade" && <Privacy />}
      {t === "avancado" && isAdmin && <Advanced />}
    </div>
  );
}

function Advanced() {
  return (
    <>
      <Callout>Área para administradores. O dia a dia do negócio não depende destas configurações: campanhas, automações e conversas funcionam sem mexer aqui.</Callout>
      <h2 className="mb-4 mt-8 text-[16px] font-semibold">WhatsApp Business</h2>
      <WhatsApp />
      <h2 className="mb-4 mt-4 text-[16px] font-semibold">Inteligência artificial</h2>
      <AI />
      <Section title="Acesso da agência Forma">
        <p className="mb-3 text-[13.5px] text-ink/60">Suporte da agência com acesso temporário, autorizado por você e registrado na auditoria.</p>
        <Button onClick={() => navigate("/agencia")}>Abrir área da agência</Button>
      </Section>
    </>
  );
}

const MODES: { id: ExecutionMode; title: string; text: string }[] = [
  { id: "manual", title: "Manual", text: "O agente só cria campanhas quando você pede." },
  { id: "assistido", title: "Assistido (recomendado)", text: "O agente encontra oportunidades e prepara campanhas para sua aprovação. Nada é enviado sem você." },
  { id: "automatico", title: "Automático", text: "O agente envia sozinho apenas as automações que você autorizar, dentro dos limites de orçamento e frequência." },
];

function Rules() {
  const { state, now, update, toast } = useStore();
  const r = state.rules;
  const set = (patch: Partial<SendingRules>, what: string) => update((s, t) => setRules(s, { ...s.rules, ...patch }, t, what));
  const committed = committedThisMonth(state, now);
  return (
    <>
      <div className={cx("mb-10 flex flex-col gap-4 rounded-xl border p-5 sm:flex-row sm:items-center sm:justify-between", r.emergencyStop ? "border-bad/40 bg-bad-soft" : "border-line bg-card")}>
        <div>
          <div className="text-[15px] font-semibold">{r.emergencyStop ? "Parada de emergência ATIVA" : "Parada de emergência"}</div>
          <p className="mt-1 text-[13px] text-ink/60">Interrompe imediatamente todos os envios e automações deste negócio. Campanhas agendadas ficam paradas até você reativar.</p>
        </div>
        <Button variant={r.emergencyStop ? "primary" : "danger"} onClick={async () => { if (r.emergencyStop || (await ask("Parar todos os envios agora?", "Parar envios"))) { set({ emergencyStop: !r.emergencyStop }, r.emergencyStop ? "Parada de emergência desativada" : "Parada de emergência ATIVADA"); toast(r.emergencyStop ? "Envios liberados" : "Todos os envios foram parados"); } }}>
          {r.emergencyStop ? "Reativar envios" : "Parar todos os envios"}
        </Button>
      </div>

      <Section title="Modo de execução">
        <div className="grid gap-2 md:grid-cols-3">
          {MODES.map((m) => (
            <button key={m.id} onClick={() => set({ executionMode: m.id }, `Modo de execução: ${m.id}`)} className={cx("rounded-lg border p-4 text-left transition-colors", r.executionMode === m.id ? "border-ink bg-card" : "border-line hover:border-ink/25")} aria-pressed={r.executionMode === m.id}>
              <div className="flex items-center gap-2 text-[14px] font-medium"><span className={cx("h-3 w-3 rounded-full border", r.executionMode === m.id ? "border-ink bg-ink" : "border-ink/30")} />{m.title}</div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink/60">{m.text}</p>
            </button>
          ))}
        </div>
        {r.executionMode === "automatico" && <div className="mt-3"><Callout tone="warn">No modo automático, apenas as automações marcadas como “autorizada para envio automático” são enviadas sem aprovação. As demais continuam vindo para você aprovar.</Callout></div>}
      </Section>

      <Section title="Orçamento de envio" aside={<span title={RATE_CARD_NOTE}>Marketing: {fmtBRL(META_RATES_BRL.marketing, 4)} por mensagem entregue</span>}>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Limite mensal (R$)" hint={`Comprometido este mês: ${fmtBRL(committed)}`}>
            <input type="number" min={0} className={inputCls} value={r.monthlyBudget} onChange={(e) => set({ monthlyBudget: Math.max(0, Number(e.target.value)) }, `Limite mensal: R$ ${e.target.value}`)} />
          </Field>
          <Field label="Limite por campanha (R$)">
            <input type="number" min={0} className={inputCls} value={r.perCampaignBudget} onChange={(e) => set({ perCampaignBudget: Math.max(0, Number(e.target.value)) }, `Limite por campanha: R$ ${e.target.value}`)} />
          </Field>
          <div className="self-end"><div className="h-1.5 overflow-hidden rounded-full bg-ink/8"><div className="h-full bg-ink" style={{ width: `${Math.min(100, (committed / Math.max(1, r.monthlyBudget)) * 100)}%` }} /></div><p className="mt-1.5 text-[12px] text-ink/50">{Math.round((committed / Math.max(1, r.monthlyBudget)) * 100)}% do limite mensal</p></div>
        </div>
        <p className="mt-3 text-[12.5px] text-ink/50">As mensagens são cobradas pela Meta diretamente na conta do WhatsApp Business de {state.business.name}.</p>
      </Section>

      <Section title="Proteções de envio">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Horário de silêncio" hint="Nenhuma mensagem de marketing é enviada neste intervalo.">
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-ink/60">das</span>
              <select className={inputCls + " !w-24"} value={r.quietHours.start} onChange={(e) => set({ quietHours: { ...r.quietHours, start: Number(e.target.value) } }, `Silêncio começa às ${e.target.value}h`)}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}h</option>)}</select>
              <span className="text-[13px] text-ink/60">às</span>
              <select className={inputCls + " !w-24"} value={r.quietHours.end} onChange={(e) => set({ quietHours: { ...r.quietHours, end: Number(e.target.value) } }, `Silêncio termina às ${e.target.value}h`)}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}h</option>)}</select>
            </div>
          </Field>
          <Field label="Limite de frequência por cliente">
            <div className="flex items-center gap-2 text-[13px] text-ink/60">
              no máximo
              <input type="number" min={1} max={14} className={inputCls + " !w-16"} value={r.frequencyCap.maxPerWindow} onChange={(e) => set({ frequencyCap: { ...r.frequencyCap, maxPerWindow: Math.min(14, Math.max(1, Number(e.target.value))) } }, `Frequência: ${e.target.value} mensagens`)} />
              mensagens a cada
              <input type="number" min={1} max={60} className={inputCls + " !w-16"} value={r.frequencyCap.windowDays} onChange={(e) => set({ frequencyCap: { ...r.frequencyCap, windowDays: Math.min(60, Math.max(1, Number(e.target.value))) } }, `Janela de frequência: ${e.target.value} dias`)} />
              dias
            </div>
          </Field>
        </div>
        <div className="mt-5 space-y-3">
          <Toggle checked={r.allowSunday} onChange={(v) => set({ allowSunday: v }, v ? "Envios aos domingos permitidos" : "Envios aos domingos bloqueados")} label="Permitir envios aos domingos" />
          <Toggle checked disabled onChange={() => {}} label={<>Validar consentimento antes de cada envio <span className="text-ink/45">(sempre ativo)</span></>} />
          <Toggle checked disabled onChange={() => {}} label={<>Respeitar opt-out e lista de supressão <span className="text-ink/45">(sempre ativo · {state.suppressed.length} números)</span></>} />
          <Toggle checked={r.autonomousReplies} onChange={async (v) => { if (!v || (await ask("Permitir que o agente responda clientes sozinho quando tiver alta confiança? Reclamações e pedidos continuam indo para humanos."))) set({ autonomousReplies: v }, v ? "Respostas automáticas LIGADAS" : "Respostas automáticas desligadas"); }} label="Respostas automáticas na caixa de conversas" />
        </div>
      </Section>

      <Section title="Números autorizados para teste">
        <TestNumbers />
      </Section>
      <p className="text-[13px] text-ink/55">As campanhas recorrentes da semana ficam em <a href="#/automacoes" className="font-medium text-brand underline-offset-2 hover:underline">Automações</a>.</p>
    </>
  );
}

function TestNumbers() {
  const { state, update, toast } = useStore();
  const [phone, setPhone] = useState("");
  const [label, setLabel] = useState("");
  const add = () => {
    const n = normalizeBrazilPhone(phone);
    if (!n.ok) return toast("Telefone inválido");
    update((s, t) => logAction({ ...s, testNumbers: [...s.testNumbers.filter((x) => x.phone !== n.e164), { phone: n.e164, label: label.trim() || "Equipe" }] }, "Número de teste autorizado", n.e164, t));
    setPhone(""); setLabel("");
  };
  return (
    <div>
      <ul className="mb-3 divide-y divide-line rounded-xl border border-line bg-card">
        {state.testNumbers.map((t) => (
          <li key={t.phone} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13.5px]">
            <span>{t.label} · <span className="tnum text-ink/60">{formatPhone(t.phone)}</span></span>
            <button className="text-[12.5px] text-ink/55 underline" onClick={() => update((s, tt) => logAction({ ...s, testNumbers: s.testNumbers.filter((x) => x.phone !== t.phone) }, "Número de teste removido", t.phone, tt))}>Remover</button>
          </li>
        ))}
        {!state.testNumbers.length && <li className="px-4 py-3 text-[13px] text-ink/50">Nenhum número cadastrado.</li>}
      </ul>
      <div className="flex flex-wrap gap-2">
        <input className={inputCls + " !w-48"} placeholder="(48) 99999-0000" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Telefone de teste" />
        <input className={inputCls + " !w-40"} placeholder="Nome" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Nome do número" />
        <Button onClick={add} disabled={!phone.trim()}>Adicionar</Button>
      </div>
      <p className="mt-2 text-[12px] text-ink/45">Mensagens de teste só vão para estes números, nunca para clientes.</p>
    </div>
  );
}

const BRAND_COLORS = ["#33503a", "#2f4b6e", "#6b3f5a", "#7a4a1f", "#1b1d1a", "#4f6f52"];

function Business() {
  const { state, update, toast } = useStore();
  const [b, setB] = useState(state.business);
  const onLogo = (f: File) => {
    if (!/^image\//.test(f.type)) return toast("Envie uma imagem (PNG ou JPG).");
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = c.height = 96;
      const ctx = c.getContext("2d")!;
      const side = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 96, 96);
      setB((x) => ({ ...x, logo: c.toDataURL("image/png") }));
    };
    img.src = URL.createObjectURL(f);
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        {b.logo ? <img src={b.logo} alt="Logo" className="h-16 w-16 rounded-xl object-cover" /> : <span className="flex h-16 w-16 items-center justify-center rounded-xl text-[18px] font-semibold text-white" style={{ background: b.brandColor }}>{b.name.split(/\s+/).filter((w) => w.length > 2).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>}
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex h-10 cursor-pointer items-center rounded-lg border border-ink/12 bg-card px-4 text-[14px] font-medium hover:border-ink/30">Enviar logo<input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && onLogo(e.target.files[0])} /></label>
          {b.logo && <Button variant="ghost" onClick={() => setB({ ...b, logo: undefined })}>Remover</Button>}
        </div>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Nome do negócio"><input className={inputCls} value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} /></Field>
        <Field label="Tipo de negócio"><input className={inputCls} value={b.industry} onChange={(e) => setB({ ...b, industry: e.target.value })} placeholder="Restaurante, clínica, academia, loja…" /></Field>
        <Field label="Cidade"><input className={inputCls} value={b.city} onChange={(e) => setB({ ...b, city: e.target.value })} /></Field>
        <Field label="Seu nome" hint="Usado na saudação do agente."><input className={inputCls} value={b.ownerName} onChange={(e) => setB({ ...b, ownerName: e.target.value })} /></Field>
        <Field label="Sistema de vendas" hint="De onde vêm as planilhas de clientes e compras."><input className={inputCls} value={b.salesSystem} onChange={(e) => setB({ ...b, salesSystem: e.target.value })} /></Field>
        <Field label="Cor da marca">
          <div className="flex flex-wrap items-center gap-2">
            {BRAND_COLORS.map((c) => <button key={c} onClick={() => setB({ ...b, brandColor: c })} aria-label={`Cor ${c}`} aria-pressed={b.brandColor === c} className={cx("h-8 w-8 rounded-full ring-offset-2 ring-offset-paper", b.brandColor === c && "ring-2 ring-ink/40")} style={{ background: c }} />)}
            <input type="color" value={b.brandColor} onChange={(e) => setB({ ...b, brandColor: e.target.value })} className="h-8 w-10 cursor-pointer rounded border border-line bg-card" aria-label="Escolher outra cor" />
          </div>
        </Field>
      </div>
      <Field label="Objetivos" hint="Um por linha. O agente prioriza oportunidades alinhadas a eles.">
        <textarea className={inputCls + " !h-24 py-2"} value={b.objectives.join("\n")} onChange={(e) => setB({ ...b, objectives: e.target.value.split("\n") })} />
      </Field>
      <Field label="Tom de voz" hint="Usado pela IA ao sugerir textos. Mensagens sempre passam por suas regras e pela aprovação da Meta.">
        <textarea className={inputCls + " !h-24 py-2"} value={b.brandVoice} onChange={(e) => setB({ ...b, brandVoice: e.target.value })} />
      </Field>
      <Button variant="primary" onClick={() => { update((s) => logAction({ ...s, business: { ...b, name: b.name.trim() || s.business.name, objectives: b.objectives.filter((o) => o.trim()) } }, "Dados do negócio atualizados")); toast("Salvo"); }}>Salvar</Button>
    </div>
  );
}

function WhatsApp() {
  const { state } = useStore();
  return (
    <>
      <div className="mb-8 flex flex-col gap-4 rounded-xl border border-line bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[15px] font-semibold"><span className="h-2 w-2 rounded-full bg-warn" />Modo demonstração · WhatsApp não conectado</div>
          <p className="mt-1 max-w-xl text-[13px] text-ink/60">Na versão real, você conecta a conta do WhatsApp Business do seu negócio pelo fluxo oficial da Meta (Cadastro Incorporado). O número, os modelos e a cobrança ficam no seu nome. Nunca pedimos sua senha do Facebook.</p>
        </div>
        <Button variant="primary" disabled title="Disponível após ativar o envio real">Conectar com a Meta</Button>
      </div>
      <Section title="Credenciais (guardadas criptografadas no servidor)">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="ID da conta WhatsApp Business (WABA)"><input className={inputCls} disabled placeholder="preenchido pela conexão com a Meta" /></Field>
          <Field label="ID do número de telefone"><input className={inputCls} disabled placeholder="preenchido pela conexão com a Meta" /></Field>
          <Field label="Token de acesso" hint="Nunca é exibido nem enviado ao navegador."><input className={inputCls} disabled value="••••••••••••" readOnly /></Field>
          <Field label="Webhook" hint="Assinatura X-Hub-Signature-256 validada em cada evento."><input className={inputCls} disabled value="https://<seu-domínio>/api/webhooks/whatsapp" readOnly /></Field>
        </div>
      </Section>
      <Section title="Modelos de mensagem" aside="Sincronizados com a Meta (simulado)">
        <ul className="divide-y divide-line border-b border-line">
          {state.templates.map((t) => (
            <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 py-3.5">
              <div className="min-w-0 max-w-2xl">
                <div className="font-mono text-[12.5px]">{t.name}</div>
                <p className="mt-1 text-[12.5px] text-ink/60">{t.body}</p>
              </div>
              <div className="flex gap-1.5"><Badge tone="outline">{t.category}</Badge><Badge tone={t.status === "aprovado" ? "good" : t.status === "rejeitado" ? "bad" : t.status === "pendente" ? "warn" : "outline"}>{t.status === "aprovado" ? "aprovado" : t.status === "pendente" ? "em análise" : t.status === "rejeitado" ? "rejeitado" : "não enviado"}</Badge></div>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

function AI() {
  const { state, update, toast } = useStore();
  return (
    <>
      <Callout>Em demonstração, as instruções são interpretadas por um interpretador local, sem custo e sem enviar dados a terceiros. Em produção, cada negócio usa a própria chave da OpenAI ou da Anthropic e paga o próprio consumo. A chave fica criptografada no servidor.</Callout>
      <Section title="Provedor" className="mt-8">
        <div className="grid gap-2 sm:grid-cols-3">
          {([["demo", "Interpretador local (demo)"], ["openai", "OpenAI"], ["anthropic", "Anthropic"]] as const).map(([id, label]) => (
            <button key={id} onClick={() => { if (id !== "demo") return toast("Conectar um provedor real requer o servidor de produção"); update((s) => ({ ...s, aiProvider: id })); }} className={cx("rounded-lg border p-4 text-left text-[14px]", state.aiProvider === id ? "border-brand bg-card" : "border-line hover:border-ink/25")}>
              {label}
              {id !== "demo" && <div className="mt-1 text-[12px] text-ink/50">Chave própria · cobrança no seu cartão</div>}
            </button>
          ))}
        </div>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <Field label="Chave de API" hint="Guardada com AES-256-GCM. Só o servidor descriptografa."><input className={inputCls} disabled placeholder="sk-…" /></Field>
          <Field label="Limite mensal de tokens"><input className={inputCls} disabled value="2.000.000" readOnly /></Field>
        </div>
      </Section>
      <Section title="O que a IA faz e não faz">
        <ul className="grid gap-2 text-[13.5px] sm:grid-cols-2">
          <li>✓ Interpreta suas instruções</li><li>✓ Sugere textos e respostas</li><li>✓ Resume resultados</li><li>✓ Ajuda a priorizar oportunidades</li>
          <li className="text-ink/60">✗ Não envia mensagens</li><li className="text-ink/60">✗ Não consulta o banco de dados livremente</li><li className="text-ink/60">✗ Não decide quem recebe (regras determinísticas)</li><li className="text-ink/60">✗ Não usa dados sensíveis ou de saúde</li>
        </ul>
      </Section>
      <Section title="Uso este mês">
        <p className="text-[13.5px] text-ink/60">{state.threads.reduce((n, t) => n + t.entries.filter((c) => c.role === "user").length, 0)} instruções processadas · 0 tokens cobrados (modo demonstração)</p>
      </Section>
    </>
  );
}

function Team() {
  const { state } = useStore();
  const ROLE = { owner: "Proprietário", admin: "Administrador", operator: "Operador", viewer: "Leitura" };
  return (
    <>
      <ul className="divide-y divide-line border-b border-line">
        {state.team.map((m) => (
          <li key={m.id} className="flex items-center justify-between py-3.5">
            <div><div className="text-[14px] font-medium">{m.name}</div><div className="text-[12.5px] text-ink/50">{m.email}</div></div>
            <Badge tone={m.role === "owner" ? "ink" : "outline"}>{ROLE[m.role]}</Badge>
          </li>
        ))}
      </ul>
      <Section title="Permissões" className="mt-8">
        <table className="w-full text-[13px]">
          <thead><tr className="text-left text-[12px] text-ink/50"><th className="py-2 font-normal" /><th className="font-normal">Proprietário</th><th className="font-normal">Admin</th><th className="font-normal">Operador</th><th className="font-normal">Leitura</th></tr></thead>
          <tbody className="[&_td]:border-t [&_td]:border-line [&_td]:py-2">
            {[["Ver painel e clientes", 1, 1, 1, 1], ["Criar e editar campanhas", 1, 1, 1, 0], ["Aprovar campanhas", 1, 1, 0, 0], ["Orçamento, regras e parada de emergência", 1, 1, 0, 0], ["Autorizar envio automático", 1, 0, 0, 0], ["Conexões e chaves", 1, 1, 0, 0], ["Exportar e excluir dados (LGPD)", 1, 1, 0, 0], ["Liberar acesso da agência", 1, 1, 0, 0]].map(([l, ...v]) => (
              <tr key={l as string}><td>{l}</td>{v.map((x, i) => <td key={i}>{x ? "✓" : "—"}</td>)}</tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-[12px] text-ink/45">As permissões são garantidas no banco de dados (Row Level Security), não só na interface.</p>
      </Section>
    </>
  );
}

function Privacy() {
  const { state, now } = useStore();
  return (
    <>
      <Section title="LGPD">
        <ul className="space-y-2.5 text-[13.5px] text-ink/75">
          <li><b className="font-medium text-ink">Minimização:</b> guardamos nome, telefone, consentimento e histórico de pedidos. Nada de dados de saúde, documentos ou dados sensíveis.</li>
          <li><b className="font-medium text-ink">Consentimento:</b> cada mudança fica registrada com data e origem. Quem pede para sair nunca é reativado por importação.</li>
          <li><b className="font-medium text-ink">Retenção:</b> mensagens de conversa são apagadas após 730 dias (ajustável).</li>
          <li><b className="font-medium text-ink">Direitos do titular:</b> exporte ou exclua os dados de um cliente no perfil dele, em Clientes.</li>
          <li><b className="font-medium text-ink">Agência:</b> a equipe Forma só acessa dados de clientes com sua autorização, por tempo limitado, e cada acesso é registrado abaixo.</li>
        </ul>
      </Section>
      <Section title="Registro de auditoria" aside={`${state.audit.length} eventos`}>
        <ul className="divide-y divide-line text-[13px]">
          {state.audit.slice(0, 80).map((a, i) => (
            <li key={i} className="grid gap-1 py-2.5 sm:grid-cols-[130px_160px_1fr]">
              <span className="text-ink/45">{fmtRelative(a.at, now)}</span>
              <span className="text-ink/60">{a.actor}</span>
              <span><b className="font-medium">{a.action}</b>{a.detail ? <span className="text-ink/60"> · {a.detail}</span> : null}</span>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
