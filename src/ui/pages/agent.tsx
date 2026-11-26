import { useState } from "react";
import { AgentMark } from "../agent-art";
import { Conversation, ThreadList } from "../agent-chat";
import { useStore } from "../store";
import { Badge, Button, Drawer } from "../ui";

export function AgentPage() {
  const { state } = useStore();
  const [history, setHistory] = useState(false);
  const mode = state.rules.executionMode === "automatico" ? "automático" : state.rules.executionMode === "manual" ? "manual" : "assistido";
  return (
    <div className="mx-auto flex max-w-[1200px] gap-8">
      <aside className="sticky top-20 hidden h-[calc(100dvh-7rem)] w-60 shrink-0 overflow-y-auto xl:block" aria-label="Histórico de conversas">
        <ThreadList />
      </aside>
      <div className="flex min-h-[calc(100dvh-9rem)] min-w-0 flex-1 flex-col">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <AgentMark size={38} />
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold">Seu agente de receita</div>
            <div className="text-[12.5px] text-ink/55"><span className="hidden sm:inline">Converse, peça campanhas, análises e recomendações · </span>modo {mode}</div>
          </div>
          <span className="hidden sm:block"><Badge tone="outline">Interpretação local (demo)</Badge></span>
          <Button size="sm" icon="history" className="xl:hidden" onClick={() => setHistory(true)}>Histórico</Button>
        </div>
        <Conversation />
      </div>
      <Drawer open={history} onClose={() => setHistory(false)} title="Conversas">
        <ThreadList onPick={() => setHistory(false)} />
      </Drawer>
    </div>
  );
}
