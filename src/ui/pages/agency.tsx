import { useState } from "react";
import { dashboardMetrics, logAction } from "../../demo/state";
import { navigate, useStore } from "../store";
import { Badge, Button, Callout, cx, fmtBRL, fmtInt, fmtRelative, PageHeader, Section, Toggle } from "../ui";

interface Ws { id: string; name: string; plan: string; mode: string; messages: number; metaCost: number; aiTokens: number; health: "ok" | "atencao" | "erro"; errors: number; paused: boolean; demo: boolean; features: Record<string, boolean>; limit: number }

const ERRORS = [
  { at: -50, ws: "Café Ponto Doce (fictício)", msg: "Meta 131050: cliente bloqueou mensagens de marketing (3 ocorrências)", level: "aviso" },
  { at: -260, ws: "Pet Shop Patas (fictício)", msg: "Token do WhatsApp expirou (Meta 190) — agente pausado automaticamente", level: "erro" },
  { at: -900, ws: "Leve à Mesa (demo)", msg: "Modelo reativacao_cupom_15 rejeitado pela Meta: variável no fim do texto", level: "aviso" },
];

export function AgencyPage() {
  const { state, now, update, toast } = useStore();
  const m = dashboardMetrics(state, now);
  const [ws, setWs] = useState<Ws[]>([
    { id: "w1", name: "Leve à Mesa (demo)", plan: "Piloto", mode: state.rules.executionMode, messages: m.sent, metaCost: m.actualCost, aiTokens: 0, health: "ok", errors: 0, paused: state.rules.emergencyStop, demo: true, features: { inbox: true, automacoes: true, envio_real: false }, limit: 2000 },
    { id: "w2", name: "Café Ponto Doce (fictício)", plan: "Essencial", mode: "assistido", messages: 1240, metaCost: 398.9, aiTokens: 412000, health: "atencao", errors: 3, paused: false, demo: true, features: { inbox: true, automacoes: false, envio_real: false }, limit: 1500 },
    { id: "w3", name: "Pet Shop Patas (fictício)", plan: "Essencial", mode: "manual", messages: 310, metaCost: 99.73, aiTokens: 96000, health: "erro", errors: 1, paused: true, demo: true, features: { inbox: false, automacoes: false, envio_real: false }, limit: 1000 },
  ]);
  const [access, setAccess] = useState<string | null>(null);
  const audit = (action: string, detail: string) => update((s, t) => logAction(s, action, detail, t, "Forma (agência)"));

  return (
    <div>
      <a href="#/" className="mb-6 inline-block text-[13px] text-ink/55 hover:text-ink">← Voltar ao workspace</a>
      <PageHeader
        eyebrow="Forma · administração da agência"
        title="Clientes da agência"
        subtitle="Visão operacional de todos os workspaces: uso, custos, saúde das integrações e erros. Dados dos clientes finais só com autorização do negócio, por tempo limitado e com registro."
        actions={<Button variant="primary" onClick={() => navigate("/onboarding")}>Novo negócio</Button>}
      />
      <Callout>Todos os workspaces desta tela são fictícios. Cada ação aqui fica no registro de auditoria do negócio afetado.</Callout>

      <Section title="Workspaces" className="mt-8">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-[13.5px]">
            <thead>
              <tr className="border-b border-line text-left text-[12px] text-ink/50">
                <th className="py-2.5 pr-4 font-normal">Negócio</th>
                <th className="py-2.5 pr-4 font-normal">Integração</th>
                <th className="py-2.5 pr-4 font-normal">Modo</th>
                <th className="py-2.5 pr-4 text-right font-normal">Mensagens / limite</th>
                <th className="py-2.5 pr-4 text-right font-normal">Custo Meta (cliente)</th>
                <th className="py-2.5 pr-4 text-right font-normal">Tokens IA</th>
                <th className="py-2.5 pr-4 font-normal">Agente</th>
                <th className="py-2.5 font-normal" />
              </tr>
            </thead>
            <tbody>
              {ws.map((w) => (
                <tr key={w.id} className="border-b border-line align-top">
                  <td className="py-3.5 pr-4"><div className="font-medium">{w.name}</div><div className="text-[12px] text-ink/50">{w.plan}</div></td>
                  <td className="py-3.5 pr-4"><Badge tone={w.health === "ok" ? "good" : w.health === "atencao" ? "warn" : "bad"}>{w.health === "ok" ? "saudável" : w.health === "atencao" ? `${w.errors} alertas` : "erro"}</Badge></td>
                  <td className="py-3.5 pr-4">{w.mode}</td>
                  <td className="tnum py-3.5 pr-4 text-right">{fmtInt(w.messages)} / {fmtInt(w.limit)}<div className="ml-auto mt-1 h-1 w-24 overflow-hidden rounded-full bg-ink/8"><div className="h-full bg-ink" style={{ width: `${Math.min(100, (w.messages / w.limit) * 100)}%` }} /></div></td>
                  <td className="tnum py-3.5 pr-4 text-right">{fmtBRL(w.metaCost)}</td>
                  <td className="tnum py-3.5 pr-4 text-right">{fmtInt(w.aiTokens)}</td>
                  <td className="py-3.5 pr-4">
                    <Toggle checked={!w.paused} onChange={(on) => { setWs(ws.map((x) => (x.id === w.id ? { ...x, paused: !on } : x))); audit(on ? "Agência retomou o agente" : "Agência pausou o agente", w.name); toast(on ? "Agente retomado" : "Agente pausado"); }} label={w.paused ? "pausado" : "ativo"} />
                  </td>
                  <td className="py-3.5 text-right"><Button size="sm" onClick={() => setAccess(w.id)}>Gerenciar</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {access && (() => {
        const w = ws.find((x) => x.id === access)!;
        return (
          <Section title={`Gerenciar · ${w.name}`} aside={<button className="hover:text-ink" onClick={() => setAccess(null)}>Fechar</button>}>
            <div className="grid gap-8 md:grid-cols-3">
              <div>
                <h3 className="mb-3 text-[13px] font-semibold">Recursos</h3>
                <div className="space-y-2.5">
                  {Object.entries(w.features).map(([k, v]) => (
                    <Toggle key={k} checked={v} disabled={k === "envio_real"} onChange={(nv) => { setWs(ws.map((x) => (x.id === w.id ? { ...x, features: { ...x.features, [k]: nv } } : x))); audit("Recurso alterado pela agência", `${w.name}: ${k} ${nv ? "ligado" : "desligado"}`); }} label={k === "envio_real" ? "envio real (bloqueado até validação de segurança)" : k} />
                  ))}
                </div>
              </div>
              <div>
                <h3 className="mb-3 text-[13px] font-semibold">Limite de mensagens/mês</h3>
                <input type="number" className="h-9 w-32 rounded-md border border-line bg-card px-3" value={w.limit} onChange={(e) => setWs(ws.map((x) => (x.id === w.id ? { ...x, limit: Math.max(0, Number(e.target.value)) } : x)))} onBlur={() => audit("Limite alterado pela agência", `${w.name}: ${w.limit} mensagens/mês`)} aria-label="Limite mensal" />
              </div>
              <div>
                <h3 className="mb-3 text-[13px] font-semibold">Dados dos clientes finais</h3>
                <p className="mb-3 text-[12.5px] text-ink/60">Sem autorização ativa do negócio. A agência vê apenas métricas agregadas.</p>
                <Button size="sm" onClick={() => { audit("Agência solicitou acesso aos dados", `${w.name} · aguardando autorização do proprietário`); toast("Pedido de acesso enviado ao proprietário"); }}>Solicitar acesso temporário</Button>
              </div>
            </div>
          </Section>
        );
      })()}

      <Section title="Erros e alertas recentes">
        <ul className="divide-y divide-line text-[13px]">
          {ERRORS.map((e, i) => (
            <li key={i} className="grid gap-1 py-3 sm:grid-cols-[110px_220px_1fr]">
              <span className="text-ink/45">{fmtRelative(new Date(now.getTime() + e.at * 60_000).toISOString(), now)}</span>
              <span className="text-ink/60">{e.ws}</span>
              <span className={cx(e.level === "erro" && "text-bad")}>{e.msg}</span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
