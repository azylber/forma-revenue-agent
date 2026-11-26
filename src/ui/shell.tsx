import { useState, type ReactNode } from "react";
import { useStore } from "./store";
import { ask, Button, cx } from "./ui";

const NAV = [
  { id: "", label: "Visão geral" },
  { id: "agente", label: "Meu agente" },
  { id: "campanhas", label: "Campanhas" },
  { id: "clientes", label: "Clientes" },
  { id: "conversas", label: "Conversas" },
  { id: "configuracoes", label: "Configurações" },
];

export function Shell({ section, children }: { section: string; children: ReactNode }) {
  const { state, reset, toasts } = useStore();
  const [open, setOpen] = useState(false);
  const unread = state.conversations.reduce((a, c) => a + c.unread, 0);
  const pending = state.campaigns.filter((c) => c.status === "aguardando_aprovacao").length;
  const nav = (
    <nav className="flex flex-col gap-0.5" aria-label="Navegação principal">
      {NAV.map((n) => {
        const active = section === n.id;
        const count = n.id === "conversas" ? unread : n.id === "campanhas" ? pending : 0;
        return (
          <a
            key={n.id}
            href={`#/${n.id}`}
            onClick={() => setOpen(false)}
            aria-current={active ? "page" : undefined}
            className={cx("flex items-center justify-between rounded-md px-3 py-2 text-[14px] transition-colors", active ? "bg-ink text-paper" : "text-ink/70 hover:bg-soft hover:text-ink")}
          >
            {n.label}
            {count > 0 && <span className={cx("tnum rounded-full px-1.5 text-[11px] font-medium", active ? "bg-paper/20" : "bg-ink/8 text-ink")}>{count}</span>}
          </a>
        );
      })}
    </nav>
  );
  const footer = (
    <div className="space-y-3 text-[12.5px]">
      <a href="#/agencia" onClick={() => setOpen(false)} className="block text-ink/55 hover:text-ink">Área da agência Forma →</a>
      <a href="#/onboarding" onClick={() => setOpen(false)} className="block text-ink/55 hover:text-ink">Configuração inicial →</a>
      <div className="flex items-center gap-1.5 text-[11px] text-ink/40">
        feito por <span className="font-extrabold tracking-[-0.06em] text-ink/70">forma<span className="text-muted">.</span></span>
      </div>
    </div>
  );
  return (
    <div className="min-h-screen">
      <div className="sticky top-0 z-40 flex items-center justify-center gap-3 bg-ink px-4 py-1.5 text-[12px] text-paper/85" role="status">
        <span className="anim-pulse inline-block h-1.5 w-1.5 rounded-full bg-[#e9c46a]" />
        <span><b className="font-semibold text-paper">Modo demonstração</b> · dados fictícios · nenhuma mensagem real é enviada e nada é cobrado</span>
        <button className="hidden underline-offset-2 hover:underline sm:inline" onClick={async () => (await ask("Recriar a demonstração do zero? As alterações feitas serão perdidas.")) && reset()}>Reiniciar demo</button>
      </div>
      <div className="mx-auto flex max-w-[1440px]">
        <aside className="sticky top-[30px] hidden h-[calc(100vh-30px)] w-60 shrink-0 flex-col justify-between border-r border-line px-4 py-6 lg:flex">
          <div>
            <div className="mb-8 px-3">
              <div className="text-[15px] font-semibold tracking-tight">{state.business.name}</div>
              <div className="mt-0.5 text-[12px] text-ink/50">Agente de receita</div>
            </div>
            {nav}
          </div>
          <div className="px-3">{footer}</div>
        </aside>
        <div className="min-w-0 flex-1">
          <header className="sticky top-[30px] z-30 flex items-center justify-between border-b border-line bg-paper/90 px-4 py-3 backdrop-blur lg:hidden">
            <div className="text-[15px] font-semibold tracking-tight">{state.business.name}</div>
            <Button size="sm" variant="secondary" onClick={() => setOpen(true)} aria-label="Abrir menu">Menu</Button>
          </header>
          {open && (
            <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
              <button className="absolute inset-0 bg-ink/20" aria-hidden="true" tabIndex={-1} onClick={() => setOpen(false)} />
              <div className="anim-rise absolute right-0 top-0 flex h-full w-72 flex-col justify-between bg-paper px-4 py-6 shadow-2xl">
                <div>
                  <div className="mb-6 flex items-center justify-between px-3">
                    <span className="text-[15px] font-semibold">{state.business.name}</span>
                    <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Fechar</Button>
                  </div>
                  {nav}
                </div>
                <div className="px-3">
                  {footer}
                  <button className="mt-4 text-[12.5px] text-ink/55 underline" onClick={async () => (await ask("Recriar a demonstração do zero?")) && reset()}>Reiniciar demo</button>
                </div>
              </div>
            </div>
          )}
          <main className="px-4 py-8 sm:px-8 lg:px-12 lg:py-10">{children}</main>
        </div>
      </div>
      <div className="pointer-events-none fixed top-12 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="anim-rise rounded-md bg-ink px-4 py-2.5 text-[13px] text-paper shadow-lg">{t.msg}</div>
        ))}
      </div>
    </div>
  );
}
