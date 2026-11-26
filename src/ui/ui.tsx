import { useEffect, type ReactNode } from "react";
import { STATUS_LABEL } from "../domain/campaigns";
import type { CampaignStatus } from "../domain/types";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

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

type BtnProps = { children: ReactNode; onClick?: () => void; variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md"; disabled?: boolean; type?: "button" | "submit"; title?: string; className?: string; "aria-label"?: string };
export function Button({ children, onClick, variant = "secondary", size = "md", disabled, type = "button", title, className, ...rest }: BtnProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={rest["aria-label"]}
      className={cx(
        "inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap",
        size === "sm" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-[14px]",
        variant === "primary" && "bg-ink text-paper hover:bg-ink/85",
        variant === "secondary" && "border border-line bg-card text-ink hover:border-ink/25",
        variant === "ghost" && "text-ink/70 hover:bg-soft hover:text-ink",
        variant === "danger" && "border border-bad/30 bg-bad-soft text-bad hover:border-bad/60",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "good" | "warn" | "bad" | "ink" | "outline"; className?: string }) {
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
        className,
      )}
    >
      {children}
    </span>
  );
}

export const STATUS_TONE: Record<CampaignStatus, "neutral" | "good" | "warn" | "bad" | "ink" | "outline"> = {
  rascunho: "outline", aguardando_aprovacao: "warn", aguardando_meta: "warn", agendada: "neutral", em_andamento: "ink",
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
  return <span className={cx("eyebrow !text-[9.5px] rounded border border-dashed border-muted/50 px-1 py-px", className)} title="Dado simulado no modo demonstração">simulado</span>;
}

export function PageHeader({ eyebrow, title, subtitle, actions }: { eyebrow?: string; title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="anim-rise">
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        <h1 className="display text-[30px] sm:text-[38px]">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink/60">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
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
        className={cx("relative h-5 w-9 shrink-0 rounded-full transition-colors", checked ? "bg-ink" : "bg-ink/15")}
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

export const inputCls = "h-10 w-full rounded-md border border-line bg-card px-3 text-[14px] outline-none transition-colors focus:border-ink/40 disabled:opacity-60";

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
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <button className="absolute inset-0 bg-ink/20" aria-hidden="true" tabIndex={-1} onClick={onClose} />
      <div className={cx("anim-rise relative flex h-full w-full flex-col bg-paper shadow-2xl", wide ? "max-w-3xl" : "max-w-lg")}>
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div className="text-[15px] font-semibold">{title}</div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Fechar">Fechar</Button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto px-6 py-6">{children}</div>
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="scroll-thin -mx-1 mb-6 flex gap-1 overflow-x-auto border-b border-line px-1" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cx("-mb-px whitespace-nowrap border-b-2 px-3 pb-2.5 pt-1 text-[13.5px] transition-colors", value === t.id ? "border-ink font-medium text-ink" : "border-transparent text-ink/55 hover:text-ink")}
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
      <div className="anim-fill h-full rounded-full bg-ink" style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} />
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
    box.className = "anim-rise w-full max-w-sm rounded-xl bg-paper p-6 shadow-2xl";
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
        ? "inline-flex h-10 items-center rounded-md bg-ink px-4 text-[14px] font-medium text-paper hover:bg-ink/85"
        : "inline-flex h-10 items-center rounded-md border border-line bg-card px-4 text-[14px] font-medium hover:border-ink/25";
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
