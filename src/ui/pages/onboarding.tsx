import { useMemo, useState } from "react";
import { assembleProposal } from "../../agent/orchestrator";
import { findOpportunities } from "../../domain/opportunities";
import { renderMessage } from "../../domain/templates";
import { logAction, workspaceContext } from "../../demo/state";
import { navigate, useStore } from "../store";
import { Badge, Button, Callout, cx, Field, fmtBRL, fmtInt, inputCls } from "../ui";
import { WhatsAppPreview } from "../whatsapp";
import { useAgent } from "../agent-chat";

const STEPS = ["Negócio", "Objetivos", "Tom de voz", "WhatsApp", "Clientes", "Regras e orçamento", "Primeira campanha"];
const OBJECTIVES = ["Recuperar clientes inativos", "Aumentar a recorrência", "Divulgar o cardápio da semana", "Valorizar os melhores clientes", "Recuperar carrinhos abandonados"];

export function Onboarding() {
  const { state, stats, now, update, toast } = useStore();
  const [step, setStep] = useState(0);
  const [b, setB] = useState(state.business);
  const [budget, setBudget] = useState(state.rules.monthlyBudget);
  const { prepareOpportunity } = useAgent();
  const op = useMemo(() => findOpportunities(state.customers, stats, state.products, { rules: state.rules, suppressed: new Set(state.suppressed), deliveries: state.deliveries, now })[0], [state, stats, now]);
  const pr = useMemo(() => (op ? assembleProposal({ objective: op.objective, rule: op.rule }, workspaceContext(state, stats, now)) : null), [op, state, stats, now]);
  const sample = pr ? state.customers.find((c) => c.id === pr.eligibleIds[0]) : undefined;

  const finish = () => {
    update((s, t) => logAction({ ...s, business: b, rules: { ...s.rules, monthlyBudget: budget }, onboardingDone: true }, "Configuração inicial concluída", undefined, t));
    toast("Tudo pronto");
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-8 flex items-center justify-between">
        <div className="text-[18px] font-extrabold tracking-[-0.06em]">forma<span className="text-muted">.</span></div>
        <a href="#/workspace?demo=1" className="text-[13px] text-ink/55 hover:text-ink">Explorar a demonstração →</a>
      </div>
      <ol className="mb-10 flex gap-1.5" aria-label="Etapas">
        {STEPS.map((s, i) => (
          <li key={s} className="flex-1">
            <button onClick={() => setStep(i)} className="w-full text-left" aria-current={i === step ? "step" : undefined}>
              <div className={cx("h-1 rounded-full", i <= step ? "bg-ink" : "bg-ink/10")} />
              <div className={cx("mt-2 hidden text-[11.5px] sm:block", i === step ? "text-ink" : "text-ink/45")}>{s}</div>
            </button>
          </li>
        ))}
      </ol>
      <div className="eyebrow mb-2">Etapa {step + 1} de {STEPS.length}</div>

      <div className="anim-rise min-h-[360px]" key={step}>
        {step === 0 && (
          <>
            <h1 className="display mb-6 text-[32px]">Conte sobre o seu negócio</h1>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Nome do negócio"><input className={inputCls} value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} /></Field>
              <Field label="Segmento"><input className={inputCls} value={b.industry} onChange={(e) => setB({ ...b, industry: e.target.value })} /></Field>
              <Field label="Cidade"><input className={inputCls} value={b.city} onChange={(e) => setB({ ...b, city: e.target.value })} /></Field>
            </div>
          </>
        )}
        {step === 1 && (
          <>
            <h1 className="display mb-6 text-[32px]">O que você quer melhorar?</h1>
            <div className="grid gap-2 sm:grid-cols-2">
              {OBJECTIVES.map((o) => {
                const on = b.objectives.includes(o);
                return <button key={o} onClick={() => setB({ ...b, objectives: on ? b.objectives.filter((x) => x !== o) : [...b.objectives, o] })} className={cx("rounded-lg border px-4 py-3.5 text-left text-[14px]", on ? "border-ink bg-card" : "border-line hover:border-ink/25")} aria-pressed={on}>{on ? "✓ " : ""}{o}</button>;
              })}
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <h1 className="display mb-6 text-[32px]">Como o seu negócio conversa?</h1>
            <Field label="Tom de voz" hint="O agente segue esse estilo ao sugerir mensagens."><textarea className={inputCls + " !h-32 py-2"} value={b.brandVoice} onChange={(e) => setB({ ...b, brandVoice: e.target.value })} /></Field>
          </>
        )}
        {step === 3 && (
          <>
            <h1 className="display mb-4 text-[32px]">Conecte o WhatsApp do seu negócio</h1>
            <p className="mb-6 text-[14.5px] text-ink/65">A conexão usa o fluxo oficial da Meta. O número, os modelos e a cobrança ficam na sua conta. Nunca pedimos sua senha.</p>
            <div className="flex flex-wrap gap-2"><Button variant="primary" disabled>Conectar com a Meta</Button><Button onClick={() => setStep(4)}>Continuar em modo demonstração</Button></div>
            <div className="mt-6"><Callout>Você pode explorar tudo sem conectar. Nenhuma mensagem real é enviada no modo demonstração.</Callout></div>
          </>
        )}
        {step === 4 && (
          <>
            <h1 className="display mb-4 text-[32px]">Seus clientes</h1>
            <p className="mb-6 text-[14.5px] text-ink/65">A demonstração já tem {fmtInt(state.customers.length)} clientes e {fmtInt(state.orders.length)} pedidos fictícios. Você também pode importar uma planilha (CSV ou Excel).</p>
            <div className="flex flex-wrap gap-2"><Button onClick={() => navigate("/clientes/importar")}>Importar planilha</Button><Button variant="primary" onClick={() => setStep(5)}>Usar dados da demonstração</Button></div>
          </>
        )}
        {step === 5 && (
          <>
            <h1 className="display mb-4 text-[32px]">Regras e orçamento</h1>
            <p className="mb-6 text-[14.5px] text-ink/65">O agente começa no modo <b>assistido</b>: ele prepara campanhas e você aprova. Sem envio às {state.rules.quietHours.start}h–{state.rules.quietHours.end}h nem aos domingos, e no máximo {state.rules.frequencyCap.maxPerWindow} mensagens por cliente a cada {state.rules.frequencyCap.windowDays} dias.</p>
            <Field label="Limite mensal de envio (R$)" hint="Cobrado pela Meta na sua conta. Você pode mudar depois."><input type="number" className={inputCls + " !w-48"} value={budget} onChange={(e) => setBudget(Math.max(0, Number(e.target.value)))} /></Field>
          </>
        )}
        {step === 6 && pr && op && (
          <>
            <h1 className="display mb-2 text-[32px]">Sua primeira campanha recomendada</h1>
            <p className="mb-6 text-[14.5px] text-ink/65">{op.title}. {op.why}</p>
            <div className="grid gap-8 sm:grid-cols-[1fr_300px]">
              <dl className="space-y-3 text-[14px]">
                <div><dt className="text-[12px] text-ink/50">Público</dt><dd className="tnum display text-[28px]">{fmtInt(pr.eligibleIds.length)} clientes</dd></div>
                <div><dt className="text-[12px] text-ink/50">Custo estimado</dt><dd className="tnum">{fmtBRL(pr.estimatedCost)}</dd></div>
                <div><dt className="text-[12px] text-ink/50">Modelo</dt><dd><Badge tone="good">{pr.template.name} · aprovado</Badge></dd></div>
              </dl>
              {sample && <WhatsAppPreview business={b.name} text={renderMessage(pr.messageBody, pr.variables, sample, stats.get(sample.id), { businessName: b.name, products: state.products, coupon: pr.coupon, deliveryDay: "na segunda-feira" })} template={pr.template} />}
            </div>
          </>
        )}
      </div>

      <div className="mt-10 flex justify-between border-t border-line pt-5">
        <Button variant="ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>Voltar</Button>
        {step < STEPS.length - 1 ? (
          <Button variant="primary" onClick={() => setStep(step + 1)}>Continuar</Button>
        ) : (
          <div className="flex gap-2">
            <Button onClick={() => { finish(); navigate("/"); }}>Ir para o painel</Button>
            {op && <Button variant="primary" onClick={() => { finish(); prepareOpportunity(op, true); navigate("/agente"); }}>Revisar esta campanha</Button>}
          </div>
        )}
      </div>
    </div>
  );
}
