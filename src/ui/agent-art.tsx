// The Forma agent, drawn in the same flowing line language as the Human V2 hero.
// Decorative only; motion is slow and stops when the user prefers reduced motion.
import { cx } from "./ui";

const curves = (from: number, to: number) => {
  const out: string[] = [];
  for (let i = from; i < to; i++) {
    const y0 = 400 + i * 6.5, y3 = 150 + i * 14, c1 = 470 + i * 7, c2 = 150 + i * 13;
    out.push(`M 30 ${y0} C 250 ${c1}, 470 ${c2}, 770 ${y3 - 60}`);
  }
  return out;
};
const GROUPS = [curves(0, 8), curves(8, 16), curves(16, 24)];

export function AgentFlow({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 800 600" className={cx("agent-flow pointer-events-none", className)} aria-hidden="true" focusable="false" preserveAspectRatio="xMaxYMid slice">
      <defs>
        <linearGradient id="agent-flow-g" x1="0" x2="1">
          <stop stopColor="var(--color-sage)" stopOpacity="0" />
          <stop offset=".55" stopColor="var(--color-sage)" stopOpacity=".55" />
          <stop offset="1" stopColor="var(--color-brand)" stopOpacity=".25" />
        </linearGradient>
      </defs>
      {GROUPS.map((g, k) => (
        <g key={k}>
          {g.map((d, i) => <path key={i} d={d} fill="none" stroke="url(#agent-flow-g)" strokeWidth={1.4} />)}
        </g>
      ))}
    </svg>
  );
}

/** Small agent mark: concentric orbits, used as the agent's avatar. */
export function AgentMark({ size = 28, active = true, className }: { size?: number; active?: boolean; className?: string }) {
  return (
    <span className={cx("relative inline-flex shrink-0 items-center justify-center rounded-full bg-sage-soft text-brand", className)} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 40 40" width={size * 0.8} height={size * 0.8} className={active ? "agent-breathe" : undefined}>
        {[0, 1, 2, 3, 4].map((i) => (
          <ellipse key={i} cx="20" cy="20" rx={15 - i * 1.4} ry={6 + i * 1.6} transform={`rotate(${i * 36} 20 20)`} fill="none" stroke="currentColor" strokeOpacity={0.35 + i * 0.12} strokeWidth="1.2" />
        ))}
        <circle cx="20" cy="20" r="2.2" fill="currentColor" />
      </svg>
    </span>
  );
}
