import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./icons";
import { STATUS_LABEL } from "../domain/campaigns";
import type { CampaignStatus } from "../domain/types";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
/** Browser tab title: "Fila de revisão · Ivo · Enseg · Forma". Empty parts are skipped. */
export function useTitle(parts: (string | null | undefined | false)[]) {
  const title = [...parts.filter(Boolean), "Forma"].join(" · ");
  useEffect(() => { document.title = title; }, [title]);
}

// ───────────── theme of the agent apps: light by default, dark by choice, remembered on this device ─────────────
export type Theme = "light" | "dark";
const THEME_KEY = "forma-theme";
export function storedTheme(): Theme { try { return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light"; } catch { return "light"; } }
export function applyTheme(t: Theme) { if (t === "dark") document.documentElement.dataset.theme = "dark"; else delete document.documentElement.dataset.theme; }
export function ThemeToggle({ className }: { className?: string }) {
  const [t, setT] = useState<Theme>(storedTheme);
  const set = (n: Theme) => { setT(n); applyTheme(n); try { localStorage.setItem(THEME_KEY, n); } catch { /* private mode: the choice lasts for this visit */ } };
  return (
    <div role="group" aria-label="Tema" className={cx("flex items-center gap-2 px-3 text-[13px] text-r-muted", className)} data-testid="theme-toggle">
      <span className="flex-1">Tema</span>
      <span className="inline-flex rounded-lg border border-r-line p-0.5">
        {(["light", "dark"] as const).map((k) => <button key={k} type="button" aria-pressed={t === k} onClick={() => set(k)} data-testid={`theme-${k}`} className={cx("h-7 rounded-md px-2.5", t === k ? "bg-r-elev font-medium text-r-text" : "hover:text-r-text")}>{k === "light" ? "Claro" : "Escuro"}</button>)}
      </span>
    </div>
  );
}

export const fmtInt = (n: number) => Math.round(n).toLocaleString("pt-BR");
export const fmtPct = (n: number, d = 1) => `${(n * 100).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
export const fmtBRL = (n: number, d = 2) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: d, maximumFractionDigits: d });
export function fmtRelative(iso: string, now: Date) {
  const m = Math.round((now.getTime() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "agora";
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "ontem" : `há ${d} dias`;
}

type BtnProps = { children: ReactNode; onClick?: () => void; variant?: "primary" | "secondary" | "ghost" | "danger" | "dark"; size?: "sm" | "md" | "lg"; disabled?: boolean; type?: "button" | "submit"; title?: string; className?: string; "aria-label"?: string; icon?: IconName; iconRight?: IconName };
export function Button({ children, onClick, variant = "secondary", size = "md", disabled, type = "button", title, className, icon, iconRight, ...rest }: BtnProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={rest["aria-label"]}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-[background-color,border-color,transform] active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100 whitespace-nowrap",
        size === "sm" ? "h-8 px-3 text-[13px]" : size === "lg" ? "h-12 px-5 text-[15px]" : "h-10 px-4 text-[14px]",
        variant === "primary" && "bg-brand text-white shadow-[0_1px_0_rgb(0_0_0/.08)] hover:bg-brand/90",
        variant === "dark" && "bg-ink text-paper hover:bg-ink/85",
        variant === "secondary" && "border border-ink/12 bg-card text-ink hover:border-ink/30",
        variant === "ghost" && "text-ink/70 hover:bg-soft hover:text-ink",
        variant === "danger" && "border border-bad/30 bg-bad-soft text-bad hover:border-bad/60",
        className,
      )}
    >
      {icon && <Icon name={icon} size={size === "sm" ? 15 : 17} />}
      {children}
      {iconRight && <Icon name={iconRight} size={size === "sm" ? 15 : 17} />}
    </button>
  );
}

export function IconButton({ icon, label, onClick, className, size = 36, badge }: { icon: IconName; label: string; onClick?: () => void; className?: string; size?: number; badge?: number }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={cx("relative inline-flex shrink-0 items-center justify-center rounded-full text-ink/70 transition-colors hover:bg-soft hover:text-ink", className)} style={{ width: size, height: size }}>
      <Icon name={icon} size={19} />
      {!!badge && <span className="tnum absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-brand px-1 text-[10px] font-semibold leading-4 text-white">{badge}</span>}
    </button>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "good" | "warn" | "bad" | "ink" | "outline" | "sage"; className?: string }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap",
        tone === "neutral" && "bg-soft text-ink/70",
        tone === "good" && "bg-good-soft text-good",
        tone === "warn" && "bg-warn-soft text-warn",
        tone === "bad" && "bg-bad-soft text-bad",
        tone === "ink" && "bg-ink text-paper",
        tone === "outline" && "border border-line text-ink/70",
        tone === "sage" && "bg-sage-soft text-brand",
        className,
      )}
    >
      {children}
    </span>
  );
}

export const STATUS_TONE: Record<CampaignStatus, "neutral" | "good" | "warn" | "bad" | "ink" | "outline" | "sage"> = {
  rascunho: "outline", aguardando_aprovacao: "warn", aguardando_meta: "warn", agendada: "sage", em_andamento: "ink",
  pausada: "outline", concluida: "good", falhou: "bad", cancelada: "outline",
};
export function StatusBadge({ status }: { status: CampaignStatus }) {
  return (
    <Badge tone={STATUS_TONE[status]}>
      {status === "em_andamento" && <span className="anim-pulse inline-block h-1.5 w-1.5 rounded-full bg-paper" />}
      {STATUS_LABEL[status]}
    </Badge>
  );
}

export function SimTag({ className }: { className?: string }) {
  return <span className={cx("rounded border border-dashed border-muted/50 px-1 py-px text-[10px] font-medium text-muted", className)} title="Dado simulado no modo demonstração: nenhuma mensagem real foi enviada">simulado</span>;
}

export function PageHeader({ eyebrow, title, subtitle, actions, back }: { eyebrow?: string; title?: string; subtitle?: ReactNode; actions?: ReactNode; back?: string }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="anim-rise min-w-0">
        {back && <a href={back} className="mb-3 inline-flex items-center gap-1 text-[13px] text-ink/55 hover:text-ink"><Icon name="arrowLeft" size={15} /> Voltar</a>}
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        {title && <h2 className="display text-[24px] sm:text-[28px]">{title}</h2>}
        {subtitle && <p className={cx("max-w-2xl text-[14px] leading-relaxed text-ink/58", title && "mt-1.5")}>{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className, tone, ...rest }: { children: ReactNode; className?: string; tone?: "sage"; "data-testid"?: string }) {
  return <div data-testid={rest["data-testid"]} className={cx("rounded-2xl border", tone === "sage" ? "border-sage-line bg-sage-soft/70" : "border-line bg-card", className)}>{children}</div>;
}

/** Small popover menu (pause, edit, duplicate…). */
export function Menu({ items, label = "Mais ações" }: { items: { label: string; icon?: IconName; onClick: () => void; danger?: boolean }[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const on = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", on);
    window.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", on); window.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <IconButton icon="more" label={label} onClick={() => setOpen((o) => !o)} size={32} />
      {open && (
        <div role="menu" className="anim-rise absolute right-0 top-9 z-30 min-w-44 overflow-hidden rounded-xl border border-line bg-card py-1 shadow-xl">
          {items.map((it) => (
            <button key={it.label} role="menuitem" onClick={() => { setOpen(false); it.onClick(); }} className={cx("flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13.5px] hover:bg-soft", it.danger && "text-bad")}>
              {it.icon && <Icon name={it.icon} size={16} />} {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Segmented<T extends string>({ options, value, onChange, label }: { options: { id: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-line bg-card p-0.5">
      {options.map((o) => (
        <button key={o.id} role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)} className={cx("rounded-md px-2.5 py-1 text-[12.5px] transition-colors", value === o.id ? "bg-soft font-medium text-ink" : "text-ink/55 hover:text-ink")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Section({ title, aside, children, className, id }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cx("mb-10", className)}>
      {(title || aside) && (
        <div className="mb-4 flex items-baseline justify-between gap-4 border-b border-line pb-3">
          <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
          {aside && <div className="text-[13px] text-ink/55">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, sim, tone }: { label: string; value: ReactNode; hint?: ReactNode; sim?: boolean; tone?: "good" }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-[12.5px] text-ink/55">
        {label} {sim && <SimTag />}
      </div>
      <div className={cx("tnum display mt-1.5 text-[26px] sm:text-[28px]", tone === "good" && "text-good")}>{value}</div>
      {hint && <div className="mt-1 text-[12px] text-ink/50">{hint}</div>}
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled, id }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean; id?: string }) {
  return (
    <label className={cx("flex w-fit cursor-pointer select-none items-center gap-2.5", disabled && "cursor-not-allowed opacity-50")}>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx("relative h-5 w-9 shrink-0 rounded-full transition-colors", checked ? "bg-brand" : "bg-ink/15")}
      >
        <span className={cx("absolute left-0 top-0.5 h-4 w-4 rounded-full bg-paper shadow-sm transition-transform", checked ? "translate-x-[18px]" : "translate-x-0.5")} />
      </button>
      {label && <span className="text-[13.5px]">{label}</span>}
    </label>
  );
}

export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12.5px] font-medium text-ink/70">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[12px] text-ink/50">{hint}</span>}
    </label>
  );
}

export const inputCls = "h-10 w-full rounded-lg border border-ink/12 bg-card px-3 text-[14px] outline-none transition-colors focus:border-brand/60 disabled:opacity-60";

export function Drawer({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", on);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", on);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-end sm:items-stretch" role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined}>
      <button className="absolute inset-0 bg-ink/25" aria-hidden="true" tabIndex={-1} onClick={onClose} />
      <div className={cx("anim-sheet relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-paper shadow-2xl sm:h-full sm:max-h-none sm:rounded-none", wide ? "sm:max-w-3xl" : "sm:max-w-lg")}>
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0 truncate text-[15px] font-semibold">{title}</div>
          <IconButton icon="x" label="Fechar" onClick={onClose} />
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto px-5 py-5 pb-safe sm:px-6 sm:py-6">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="no-scrollbar -mx-1 mb-6 flex gap-1 overflow-x-auto border-b border-line px-1" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cx("-mb-px whitespace-nowrap border-b-2 px-3 pb-2.5 pt-1 text-[13.5px] transition-colors", value === t.id ? "border-brand font-medium text-ink" : "border-transparent text-ink/55 hover:text-ink")}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line px-6 py-12 text-center">
      <div className="text-[15px] font-medium">{title}</div>
      {children && <div className="mx-auto mt-2 max-w-md text-[13.5px] text-ink/55">{children}</div>}
    </div>
  );
}

export function Callout({ tone = "neutral", children }: { tone?: "neutral" | "warn" | "bad" | "good"; children: ReactNode }) {
  return (
    <div
      className={cx(
        "rounded-md px-3.5 py-2.5 text-[13px] leading-relaxed",
        tone === "neutral" && "bg-soft text-ink/75",
        tone === "warn" && "bg-warn-soft text-warn",
        tone === "bad" && "bg-bad-soft text-bad",
        tone === "good" && "bg-good-soft text-good",
      )}
    >
      {children}
    </div>
  );
}

export function Bar({ value, max, className }: { value: number; max: number; className?: string }) {
  return (
    <div className={cx("h-1.5 w-full overflow-hidden rounded-full bg-ink/8", className)}>
      <div className="anim-fill h-full rounded-full bg-brand" style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} />
    </div>
  );
}

/** In-page confirmation. Browser confirm() is blocked in sandboxed frames (e.g. claude.ai pages). */
export function ask(message: string, okLabel = "Confirmar"): Promise<boolean> {
  return new Promise((resolve) => {
    const prev = document.activeElement as HTMLElement | null;
    const wrap = document.createElement("div");
    wrap.className = "fixed inset-0 z-[70] flex items-center justify-center bg-ink/25 p-4";
    wrap.setAttribute("role", "alertdialog");
    wrap.setAttribute("aria-modal", "true");
    const box = document.createElement("div");
    box.className = "anim-rise w-full max-w-sm rounded-2xl bg-paper p-6 shadow-2xl";
    const p = document.createElement("p");
    p.className = "text-[14.5px] leading-relaxed";
    p.textContent = message;
    const row = document.createElement("div");
    row.className = "mt-5 flex justify-end gap-2";
    const mk = (label: string, primary: boolean) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.className = primary
        ? "inline-flex h-10 items-center rounded-lg bg-brand px-4 text-[14px] font-medium text-white hover:bg-brand/90"
        : "inline-flex h-10 items-center rounded-lg border border-line bg-card px-4 text-[14px] font-medium hover:border-ink/25";
      return b;
    };
    const cancel = mk("Cancelar", false);
    const ok = mk(okLabel, true);
    const done = (v: boolean) => { wrap.remove(); window.removeEventListener("keydown", onKey); prev?.focus(); resolve(v); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") done(false); };
    cancel.onclick = () => done(false);
    ok.onclick = () => done(true);
    wrap.onclick = (e) => { if (e.target === wrap) done(false); };
    window.addEventListener("keydown", onKey);
    row.append(cancel, ok);
    box.append(p, row);
    wrap.append(box);
    document.body.append(wrap);
    ok.focus();
  });
}
