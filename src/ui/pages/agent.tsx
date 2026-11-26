import { useEffect, useRef, useState } from "react";
import { DemoProvider } from "../../agent/demo-interpreter";
import { handleInstruction } from "../../agent/orchestrator";
import { systemPrompt } from "../../agent/provider";
import { addCampaignFromProposal, applyCampaignAction, logAction, workspaceContext, type ChatEntry } from "../../demo/state";
import { CampaignEditor, type EditorResult } from "../campaign-editor";
import { navigate, useStore } from "../store";
import { Badge, Button, cx, fmtRelative } from "../ui";
import { OpportunityList } from "./overview";

const EXAMPLES = [
  "Quero recuperar clientes que não compram há 30 dias.",
  "Divulgue o novo cardápio para clientes que gostam de frango.",
  "Quero incentivar a segunda compra dos clientes novos.",
  "Quais oportunidades de vendas temos esta semana?",
  "Prepare uma campanha para sexta-feira.",
];

const provider = new DemoProvider();

export function AgentPage() {
  const { state, stats, now, update, toast } = useStore();
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [state.chat.length, thinking]);

  async function send(text: string) {
    const msg = text.trim();
    if (!msg || thinking) return;
    setInput("");
    const userEntry: ChatEntry = { id: `u${Date.now()}`, role: "user", text: msg, at: new Date().toISOString() };
    update((s) => ({ ...s, chat: [...s.chat, userEntry] }));
    setThinking(true);
    const sys = systemPrompt({ businessName: state.business.name, industry: state.business.industry, brandVoice: state.business.brandVoice, today: now.toISOString().slice(0, 10), newMenuItems: state.products.filter((p) => p.isNew).map((p) => p.name) });
    const [reply] = await Promise.all([handleInstruction(msg, provider, sys, workspaceContext(state, stats, new Date())), new Promise((r) => setTimeout(r, 650))]);
    setThinking(false);
    const entry: ChatEntry = {
      id: `a${Date.now()}`, role: "agent", at: new Date().toISOString(), text: reply.text,
      proposal: reply.kind === "proposta" ? reply.proposal : undefined,
      opportunities: reply.kind === "oportunidades" ? reply.opportunities : undefined,
    };
    update((s) => logAction({ ...s, chat: [...s.chat, entry] }, "Instrução ao agente", msg));
  }

  function approve(entryId: string, r: EditorResult) {
    let newId = "";
    update((s, t) => {
      const res = addCampaignFromProposal(s, r.proposal, "agente", t, r.excluded, r.name);
      newId = res.id;
      const st = applyCampaignAction(res.state, res.id, "aprovar", t, "Aprovada no chat");
      return { ...st, chat: st.chat.map((c) => (c.id === entryId ? { ...c, campaignId: res.id } : c)) };
    });
    toast(r.proposal.requiresNewTemplate ? "Aprovada · modelo enviado para a Meta (simulado)" : "Campanha aprovada e agendada");
    setTimeout(() => navigate(`/campanhas/${newId}`), 300);
  }
  function draft(entryId: string, r: EditorResult) {
    update((s, t) => {
      const res = addCampaignFromProposal(s, r.proposal, "agente", t, r.excluded, r.name);
      return { ...res.state, campaigns: res.state.campaigns.map((c) => (c.id === res.id ? { ...c, status: "rascunho" } : c)), chat: res.state.chat.map((c) => (c.id === entryId ? { ...c, campaignId: res.id } : c)) };
    });
    toast("Rascunho salvo em Campanhas");
  }
  function reject(entryId: string) {
    update((s) => logAction({ ...s, chat: s.chat.map((c) => (c.id === entryId ? { ...c, campaignId: "rejeitada" } : c)) }, "Proposta rejeitada"));
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow mb-2">Meu agente</div>
          <h1 className="display text-[30px] sm:text-[38px]">O que vamos vender esta semana?</h1>
          <p className="mt-2 max-w-2xl text-[14.5px] text-ink/60">Peça em linguagem natural. O agente monta a proposta; o público, as regras de consentimento, os custos e os horários são calculados pelo sistema. Nada é enviado sem sua aprovação.</p>
        </div>
        <Badge tone="outline" className="!whitespace-normal">Interpretação local (demo) · conecte OpenAI ou Anthropic em Configurações</Badge>
      </div>

      <div className="space-y-6 pb-44">
        {state.chat.length === 0 && (
          <div className="rounded-lg border border-line bg-card px-6 py-6">
            <p className="text-[14px] text-ink/70">Experimente uma destas instruções:</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {EXAMPLES.map((e) => (
                <button key={e} onClick={() => send(e)} className="rounded-full border border-line px-3 py-1.5 text-left text-[13px] hover:border-ink/30 hover:bg-soft">{e}</button>
              ))}
            </div>
          </div>
        )}
        {state.chat.map((c) => (
          <div key={c.id} className={cx("anim-rise", c.role === "user" && "flex justify-end")}>
            {c.role === "user" ? (
              <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-ink px-4 py-2.5 text-[14px] text-paper">{c.text}</div>
            ) : (
              <div className="w-full">
                <div className="mb-2 flex items-center gap-2 text-[12px] text-ink/45">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-ink text-[10px] font-bold text-paper">f</span>
                  Agente · {fmtRelative(c.at, now)}
                </div>
                <p className="text-[14.5px] leading-relaxed">{c.text}</p>
                {c.opportunities && <div className="mt-4"><OpportunityList ops={c.opportunities} compact /></div>}
                {c.proposal && (
                  <div className="mt-4 rounded-xl border border-line bg-card p-5 sm:p-7">
                    {c.campaignId ? (
                      c.campaignId === "rejeitada" ? (
                        <p className="text-[13.5px] text-ink/55">Proposta rejeitada.</p>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="text-[13.5px]">Proposta convertida em campanha.</p>
                          <Button size="sm" onClick={() => navigate(`/campanhas/${c.campaignId}`)}>Abrir campanha</Button>
                        </div>
                      )
                    ) : (
                      <CampaignEditor initial={c.proposal} onApprove={(r) => approve(c.id, r)} onDraft={(r) => draft(c.id, r)} onReject={() => reject(c.id)} />
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
        {thinking && (
          <div className="flex items-center gap-2 text-[13px] text-ink/50">
            <span className="anim-pulse inline-block h-2 w-2 rounded-full bg-ink" /> Analisando seus clientes…
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 backdrop-blur lg:left-60">
        <form className="mx-auto flex max-w-5xl gap-2 px-4 py-4 sm:px-8 lg:px-12" onSubmit={(e) => { e.preventDefault(); send(input); }}>
          <input
            className="h-12 flex-1 rounded-lg border border-line bg-card px-4 text-[15px] outline-none focus:border-ink/40"
            placeholder="Ex.: Recupere quem não compra há 45 dias, com o cupom VOLTA10"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            aria-label="Instrução para o agente"
          />
          <Button variant="primary" type="submit" disabled={!input.trim() || thinking} className="!h-12 px-5">Enviar</Button>
        </form>
        {state.chat.length > 0 && (
          <div className="scroll-thin mx-auto flex max-w-5xl gap-2 overflow-x-auto px-4 pb-3 sm:px-8 lg:px-12">
            {EXAMPLES.map((e) => (
              <button key={e} onClick={() => send(e)} className="shrink-0 rounded-full border border-line px-2.5 py-1 text-[12px] text-ink/60 hover:border-ink/30">{e}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
