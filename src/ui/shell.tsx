import { useEffect, useRef, useState, type ReactNode } from "react";
import { AgentMark } from "./agent-art";
import { AgentPanel } from "./agent-chat";
import { Icon, type IconName } from "./icons";
import { navigate, useStore } from "./store";
import { ask, Button, cx, IconButton } from "./ui";

const NAV: { id: string; label: string; icon: IconName }[] = [
  { id: "", label: "Visão geral", icon: "home" },
  { id: "agente", label: "Meu agente", icon: "sparkle" },
  { id: "campanhas", label: "Campanhas", icon: "send" },
  { id: "automacoes", label: "Automações", icon: "repeat" },
  { id: "clientes", label: "Clientes", icon: "users" },
  { id: "conversas", label: "Conversas", icon: "chat" },
  { id: "configuracoes", label: "Configurações", icon: "settings" },
];

export const initials = (name: string) => name.split(/\s+/).filter((w) => w.length > 2 || /^[A-Z]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || name.slice(0, 2).toUpperCase();

export function BusinessLogo({ size = 36 }: { size?: number }) {
  const { state } = useStore();
  const b = state.business;
  return b.logo ? (
    <img src={b.logo} alt="" className="shrink-0 rounded-lg object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="inline-flex shrink-0 items-center justify-center rounded-lg bg-brand text-[12px] font-semibold text-white" style={{ width: size, height: size }} aria-hidden="true">{initials(b.name)}</span>
  );
}

function useAttention() {
  const { state } = useStore();
  const approvals = state.campaigns.filter((c) => c.status === "aguardando_aprovacao");
  const meta = state.campaigns.filter((c) => c.status === "aguardando_meta");
  const escalated = state.conversations.filter((c) => c.escalated);
  const unread = state.conversations.reduce((a, c) => a + (c.unread ? 1 : 0), 0);
  const items: { id: string; text: string; href: string; tone?: "bad" }[] = [];
  if (state.rules.emergencyStop) items.push({ id: "stop", text: "Parada de emergência ativa: nenhum envio acontece", href: "#/configuracoes/envio", tone: "bad" });
  for (const c of approvals.slice(0, 4)) items.push({ id: c.id, text: `“${c.name}” aguarda sua aprovação`, href: `#/campanhas/${c.id}` });
  if (approvals.length > 4) items.push({ id: "more", text: `+${approvals.length - 4} campanhas aguardando aprovação`, href: "#/campanhas" });
  for (const c of meta.slice(0, 2)) items.push({ id: c.id, text: `“${c.name}” aguarda aprovação da Meta`, href: `#/campanhas/${c.id}` });
  if (escalated.length) items.push({ id: "esc", text: `${escalated.length} conversa${escalated.length > 1 ? "s precisam" : " precisa"} de atenção`, href: "#/conversas" });
  return { items, count: approvals.length + escalated.length + (state.rules.emergencyStop ? 1 : 0), unread, approvals: approvals.length };
}

function Popover({ open, onClose, children, className }: { open: boolean; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const on = (e: MouseEvent) => { if (!ref.current?.parentElement?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", on);
    window.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", on); window.removeEventListener("keydown", key); };
  }, [open, onClose]);
  if (!open) return null;
  return <div ref={ref} className={cx("anim-rise absolute z-50 rounded-2xl border border-line bg-card p-1.5 shadow-2xl", className)}>{children}</div>;
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const { items, count } = useAttention();
  return (
    <div className="relative">
      <IconButton icon="bell" label={`Notificações${count ? ` (${count})` : ""}`} badge={count} onClick={() => setOpen((o) => !o)} />
      <Popover open={open} onClose={() => setOpen(false)} className="right-0 top-11 w-[min(340px,calc(100vw-24px))]">
        <div className="px-3 pb-1.5 pt-2 text-[12.5px] font-semibold">Precisa da sua atenção</div>
        {items.length ? (
          <ul>
            {items.map((i) => (
              <li key={i.id}>
                <a href={i.href} onClick={() => setOpen(false)} className={cx("flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-[13px] hover:bg-soft", i.tone === "bad" && "text-bad")}>
                  <span className={cx("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", i.tone === "bad" ? "bg-bad" : "bg-brand")} />
                  {i.text}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-3 py-3 text-[13px] text-ink/55">Nada pendente. Seu agente está cuidando do resto.</p>
        )}
      </Popover>
    </div>
  );
}

export function DemoPill({ className }: { className?: string }) {
  const { reset } = useStore();
  const [open, setOpen] = useState(false);
  return (
    <div className={cx("relative", className)}>
      <button onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-2.5 py-1 text-[12px] font-medium text-ink/65 hover:border-ink/25" aria-label="Sobre o modo demonstração">
        <span className="h-1.5 w-1.5 rounded-full bg-[#d4a531]" /> Demo <Icon name="info" size={13} />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} className="bottom-9 left-0 w-[min(320px,calc(100vw-24px))] p-4 max-lg:bottom-auto max-lg:left-auto max-lg:right-0 max-lg:top-9">
        <div className="text-[13.5px] font-semibold">Modo demonstração</div>
        <ul className="mt-2 space-y-1.5 text-[12.5px] leading-relaxed text-ink/65">
          <li>Clientes, pedidos e conversas são fictícios.</li>
          <li>O agente usa um interpretador local, sem IA externa conectada.</li>
          <li>Envios, entregas, respostas e receita são <b className="font-medium text-ink">simulados</b>. Nenhuma mensagem real é enviada e nada é cobrado.</li>
          <li>Regras de consentimento, limites e orçamento funcionam como no produto real.</li>
        </ul>
        <button className="mt-3 text-[12.5px] font-medium text-ink/70 underline underline-offset-2 hover:text-ink" onClick={async () => { setOpen(false); if (await ask("Recriar a demonstração do zero? As alterações feitas serão perdidas.", "Reiniciar demo")) reset(); }}>
          Reiniciar demonstração
        </button>
      </Popover>
    </div>
  );
}

function WorkspaceSwitcher() {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-card px-2.5 py-2 text-left hover:border-ink/20" aria-label="Trocar de negócio">
        <BusinessLogo size={32} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold">{state.business.name}</span>
          <span className="block truncate text-[11.5px] text-ink/50">Demonstração · {state.business.industry}</span>
        </span>
        <Icon name="chevronDown" size={15} className="text-ink/45" />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} className="left-0 right-0 top-14">
        <div className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13px]"><Icon name="check" size={15} className="text-brand" /> {state.business.name}</div>
        <a href="#/configuracoes/negocio" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-[13px] text-ink/70 hover:bg-soft">Personalizar este negócio</a>
        <a href="#/onboarding" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-[13px] text-ink/70 hover:bg-soft">Configurar um novo negócio</a>
        <div className="my-1 border-t border-line" />
        <a href="#/conta" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium hover:bg-soft"><Icon name="shield" size={15} className="text-brand" /> Entrar na conta real</a>
        <p className="px-3 pb-1.5 text-[11.5px] text-ink/45">Este espaço é uma demonstração com dados fictícios.</p>
      </Popover>
    </div>
  );
}

export function Shell({ section, title, children, hideNewCampaign }: { section: string; title: string; children: ReactNode; hideNewCampaign?: boolean }) {
  const { state, toasts, panel, setPanel } = useStore();
  const { unread, approvals } = useAttention();
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [section]);
  const brand = state.business.brandColor;
  useEffect(() => { document.documentElement.style.setProperty("--brand", brand); }, [brand]);
  const count = (id: string) => (id === "conversas" ? unread : id === "campanhas" ? approvals : 0);

  return (
    <div className="min-h-dvh" style={{ ["--brand" as string]: brand }}>
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[80] focus:rounded-md focus:bg-card focus:px-3 focus:py-2">Pular para o conteúdo</a>
      <div className="mx-auto flex max-w-[1480px]">
        <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-r border-line px-4 pb-5 pt-6 lg:flex">
          <a href="#/" className="mb-6 px-2 text-[26px] font-extrabold tracking-[-0.06em]" aria-label="forma. — início">forma<span className="text-sage">.</span></a>
          <WorkspaceSwitcher />
          <nav className="mt-6 flex flex-col gap-0.5" aria-label="Navegação principal">
            {NAV.map((n) => {
              const active = section === n.id;
              const c = count(n.id);
              return (
                <a key={n.id} href={`#/${n.id}`} aria-current={active ? "page" : undefined} className={cx("flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] transition-colors", active ? "bg-soft font-medium text-ink" : "text-ink/65 hover:bg-soft/70 hover:text-ink")}>
                  <Icon name={n.icon} size={18} className={active ? "text-brand" : undefined} />
                  <span className="flex-1">{n.label}</span>
                  {c > 0 && <span className="tnum rounded-full bg-sage-soft px-1.5 text-[11px] font-semibold text-brand">{c}</span>}
                </a>
              );
            })}
          </nav>
          <div className="mt-auto">
            <DemoPill />
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-paper/90 px-4 backdrop-blur sm:h-16 sm:px-8 lg:border-0 lg:bg-paper/80 lg:px-10">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="lg:hidden"><BusinessLogo size={28} /></span>
              <h1 className="truncate text-[17px] font-semibold tracking-[-0.01em] sm:text-[19px]">{title}</h1>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <DemoPill className="lg:hidden" />
              {!hideNewCampaign && <span className="hidden sm:block"><Button variant="primary" size="sm" icon="plus" onClick={() => navigate("/campanhas/nova")}>Nova campanha</Button></span>}
              <Notifications />
              <a href="#/configuracoes" className="hidden h-9 w-9 items-center justify-center rounded-full bg-soft text-[12px] font-semibold text-ink/70 sm:inline-flex" aria-label={`Conta de ${state.business.ownerName}`}>{initials(state.business.name)}</a>
            </div>
          </header>
          <main id="conteudo" className="px-4 pb-28 pt-5 sm:px-8 sm:pt-6 lg:px-10 lg:pb-16">{children}</main>
        </div>
      </div>

      {/* Persistent agent control (desktop). On mobile the agent lives in the bottom bar. */}
      {section !== "agente" && (
        <button onClick={() => setPanel(true)} className="fixed bottom-6 right-6 z-40 hidden items-center gap-2.5 rounded-full border border-line bg-card py-2 pl-2 pr-4 text-[13.5px] font-medium shadow-[0_8px_30px_rgb(0_0_0/.08)] transition-transform hover:-translate-y-0.5 lg:inline-flex" aria-label="Falar com o agente">
          <AgentMark size={30} /> Pergunte ao agente
        </button>
      )}
      <AgentPanel open={panel} onClose={() => setPanel(false)} />

      {/* Mobile bottom navigation */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 backdrop-blur lg:hidden" aria-label="Navegação">
        <div className="mx-auto grid max-w-md grid-cols-5 items-end px-2 pt-1.5">
          {([["", "Início", "home"], ["agente", "Agente", "sparkle"]] as const).map(([id, label, icon]) => (
            <a key={id} href={`#/${id}`} aria-current={section === id ? "page" : undefined} className={cx("flex flex-col items-center gap-0.5 py-1.5 text-[11px]", section === id ? "font-semibold text-brand" : "text-ink/55")}>
              <Icon name={icon} size={22} /> {label}
            </a>
          ))}
          <a href="#/campanhas/nova" className="flex flex-col items-center gap-0.5 pb-1.5 text-[11px] text-ink/60" aria-label="Nova campanha">
            <span className="-mt-4 flex h-12 w-12 items-center justify-center rounded-full bg-brand text-white shadow-lg"><Icon name="plus" size={24} /></span>
            Nova
          </a>
          <a href="#/conversas" aria-current={section === "conversas" ? "page" : undefined} className={cx("relative flex flex-col items-center gap-0.5 py-1.5 text-[11px]", section === "conversas" ? "font-semibold text-brand" : "text-ink/55")}>
            <Icon name="chat" size={22} /> Conversas
            {unread > 0 && <span className="tnum absolute right-[22%] top-0.5 min-w-4 rounded-full bg-brand px-1 text-[10px] font-semibold leading-4 text-white">{unread}</span>}
          </a>
          <button onClick={() => setMore(true)} className={cx("flex flex-col items-center gap-0.5 py-1.5 text-[11px]", ["campanhas", "automacoes", "clientes", "configuracoes"].includes(section) ? "font-semibold text-brand" : "text-ink/55")} aria-label="Mais opções">
            <Icon name="menu" size={22} /> Mais
          </button>
        </div>
      </nav>
      {more && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Mais opções">
          <button className="absolute inset-0 bg-ink/25" aria-hidden="true" tabIndex={-1} onClick={() => setMore(false)} />
          <div className="anim-sheet pb-safe absolute inset-x-0 bottom-0 rounded-t-2xl bg-paper px-4 pb-6 pt-3">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-ink/15" />
            <div className="mb-3"><WorkspaceSwitcher /></div>
            <div className="grid grid-cols-2 gap-2">
              {NAV.filter((n) => ["campanhas", "automacoes", "clientes", "configuracoes"].includes(n.id)).map((n) => (
                <a key={n.id} href={`#/${n.id}`} onClick={() => setMore(false)} className={cx("flex items-center gap-2.5 rounded-xl border px-3.5 py-3.5 text-[14px]", section === n.id ? "border-brand/40 bg-sage-soft font-medium" : "border-line bg-card")}>
                  <Icon name={n.icon} size={19} className="text-brand" /> {n.label}
                  {count(n.id) > 0 && <span className="tnum ml-auto rounded-full bg-sage-soft px-1.5 text-[11px] font-semibold text-brand">{count(n.id)}</span>}
                </a>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="pointer-events-none fixed left-1/2 top-16 z-[60] flex -translate-x-1/2 flex-col items-center gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="anim-rise rounded-xl bg-ink px-4 py-2.5 text-[13px] text-paper shadow-lg">{t.msg}</div>
        ))}
      </div>
    </div>
  );
}
