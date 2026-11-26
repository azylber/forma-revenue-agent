import { useState } from "react";
import { cx, fmtBRL, fmtInt, fmtPct } from "./ui";

export function RevenueChart({ weeks }: { weeks: { label: string; total: number; attributed: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...weeks.map((w) => w.total), 1);
  const nice = Math.ceil(max / 10000) * 10000;
  const h = 180;
  const active = hover ?? weeks.length - 1;
  const w = weeks[active];
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <div>
          <span className="text-[12.5px] text-ink/55">Semana até {w.label}</span>
          <div className="tnum display text-[22px]">{fmtBRL(w.total, 0)}</div>
        </div>
        <div className="text-[13px] text-ink/60">
          <span className="mr-1.5 inline-block h-2 w-2 rounded-sm bg-good align-middle" />
          Atribuída a campanhas: <span className="tnum font-medium text-ink">{fmtBRL(w.attributed, 0)}</span>
        </div>
        <div className="text-[13px] text-ink/60">
          <span className="mr-1.5 inline-block h-2 w-2 rounded-sm bg-ink/15 align-middle" />
          Demais vendas
        </div>
      </div>
      <div className="relative" style={{ height: h + 24 }} onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((f) => (
          <div key={f} className="absolute left-0 right-0 border-t border-line" style={{ top: h - f * h }}>
            <span className="tnum absolute -top-2 right-0 bg-paper pl-1 text-[10.5px] text-ink/40">{f ? `${fmtInt((nice * f) / 1000)} mil` : ""}</span>
          </div>
        ))}
        <div className="absolute inset-x-0 top-0 flex items-end gap-[6px] pr-10" style={{ height: h }}>
          {weeks.map((wk, i) => (
            <button
              key={wk.label}
              className="group relative flex h-full flex-1 flex-col justify-end outline-none"
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              aria-label={`Semana até ${wk.label}: ${fmtBRL(wk.total, 0)}, atribuída ${fmtBRL(wk.attributed, 0)}`}
            >
              <div className={cx("anim-grow flex w-full flex-col justify-end overflow-hidden rounded-t-[3px] transition-colors", i === active ? "bg-ink/25" : "bg-ink/12 group-hover:bg-ink/20")} style={{ height: `${(wk.total / nice) * 100}%`, animationDelay: `${i * 30}ms` }}>
                <div className="w-full bg-good" style={{ height: `${wk.total ? (wk.attributed / wk.total) * 100 : 0}%` }} />
              </div>
            </button>
          ))}
        </div>
        <div className="absolute inset-x-0 flex gap-[6px] pr-10" style={{ top: h + 6 }}>
          {weeks.map((wk, i) => (
            <div key={wk.label} className={cx("tnum min-w-0 flex-1 overflow-hidden text-center text-[10.5px]", i === active ? "text-ink" : "text-ink/40", i % 2 && "max-sm:invisible")}>{wk.label}</div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const top = steps[0]?.value || 1;
  return (
    <div className="space-y-2.5">
      {steps.map((s, i) => (
        <div key={s.label} className="grid grid-cols-[110px_1fr_auto] items-center gap-3 text-[13px]">
          <span className="text-ink/60">{s.label}</span>
          <div className="h-6 overflow-hidden rounded bg-ink/5">
            <div className="anim-fill flex h-full items-center rounded bg-ink/80" style={{ width: `${Math.max(2, (s.value / top) * 100)}%`, opacity: 1 - i * 0.12, animationDelay: `${i * 60}ms` }} />
          </div>
          <span className="tnum w-24 text-right">
            {fmtInt(s.value)} <span className="text-ink/40">{i > 0 ? fmtPct(s.value / top, 0) : ""}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
