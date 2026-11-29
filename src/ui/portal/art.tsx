// Forma signature line artwork, one per agent (same formulas as the marketing site's art.py).
// Decorative only; slow drift stops under prefers-reduced-motion.
import { cx } from "../ui";

const f = (x: number) => Math.round(x * 10) / 10;

function Svg({ vb, children, className, drift = true }: { vb: string; children: React.ReactNode; className?: string; drift?: boolean }) {
  return (
    <svg viewBox={vb} className={cx("pointer-events-none", className)} fill="none" stroke="currentColor" strokeWidth={1} aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid meet">
      <g className={drift ? "sig-drift" : undefined} vectorEffect="non-scaling-stroke">{children}</g>
    </svg>
  );
}

export function Wave({ className, n = 26, w = 600, h = 260 }: { className?: string; n?: number; w?: number; h?: number }) {
  const paths = Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    const d = `M0 ${f(h * (0.98 - 0.3 * t))}C${f(w * 0.34)} ${f(h * (1.1 - 0.05 * t))} ${f(w * 0.58)} ${f(h * (-0.05 + 0.75 * t))} ${w} ${f(h * (0.06 + 0.42 * (1 - t)))}`;
    return <path key={i} d={d} strokeOpacity={f(0.22 + 0.5 * Math.sin(Math.PI * t))} vectorEffect="non-scaling-stroke" />;
  });
  return <Svg vb={`0 0 ${w} ${h}`} className={className}>{paths}</Svg>;
}

function Support({ className }: { className?: string }) {
  return <Svg vb="0 0 300 180" className={className}>{Array.from({ length: 22 }, (_, i) => {
    const a = (2 * Math.PI * i) / 22, cx = 150 + 26 * Math.cos(a), cy = 90 + 12 * Math.sin(a);
    return <ellipse key={i} cx={f(cx)} cy={f(cy)} rx={96} ry={44} transform={`rotate(-14 ${f(cx)} ${f(cy)})`} strokeOpacity={f(0.35 + 0.45 * (0.5 + 0.5 * Math.sin(a)))} vectorEffect="non-scaling-stroke" />;
  })}</Svg>;
}

function Sales({ className }: { className?: string }) {
  return <Svg vb="0 0 300 180" className={className}>{Array.from({ length: 16 }, (_, i) => {
    const t = i / 15;
    return <path key={i} d={`M24 168Q${f(120 + 40 * t)} ${f(40 - 10 * t)} ${f(290 - 10 * t)} ${f(14 + 70 * t)}`} strokeOpacity={f(0.35 + 0.5 * (1 - t))} vectorEffect="non-scaling-stroke" />;
  })}</Svg>;
}

function Knowledge({ className }: { className?: string }) {
  return <Svg vb="0 0 300 180" className={className}>{Array.from({ length: 12 }, (_, i) => {
    const s = 104 - i * 3;
    return <rect key={i} x={f(150 - s / 2)} y={f(90 - s / 2)} width={f(s)} height={f(s)} rx={18} transform={`rotate(${i * 8} 150 90)`} strokeOpacity={f(0.3 + 0.05 * i)} vectorEffect="non-scaling-stroke" />;
  })}</Svg>;
}

function Operations({ className }: { className?: string }) {
  return <Svg vb="0 0 300 180" className={className}>
    {Array.from({ length: 12 }, (_, i) => <ellipse key={i} cx={150} cy={f(58 + i * 7)} rx={92} ry={24} strokeOpacity={f(0.3 + 0.04 * i)} vectorEffect="non-scaling-stroke" />)}
    <path d="M58 58V135M242 58V135" strokeOpacity={0.6} vectorEffect="non-scaling-stroke" />
  </Svg>;
}

function Rights({ className }: { className?: string }) {
  return <Svg vb="0 0 300 180" className={className}>{Array.from({ length: 22 }, (_, i) => {
    const t = i / 21;
    const d = `M10 ${f(150 - 8 * t)}C${f(90)} ${f(150 - 10 * t)} ${f(130 + 20 * t)} ${f(70 + 40 * t)} ${f(200)} ${f(90 - 18 * t + 30 * t * t)}S${f(270)} ${f(40 + 30 * t)} 295 ${f(30 + 24 * t)}`;
    return <path key={i} d={d} strokeOpacity={f(0.2 + 0.55 * Math.sin(Math.PI * t))} vectorEffect="non-scaling-stroke" />;
  })}</Svg>;
}

function Contract({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 300 180" className={cx("pointer-events-none", className)} aria-hidden="true" focusable="false">
      <g className="sig-drift-slow">
        {[0, 1, 2].map((i) => (
          <path key={i} d={`M${120 + i * 26} ${150 - i * 14}L${120 + i * 26} ${70 - i * 14}L${210 + i * 26} ${40 - i * 14}L${210 + i * 26} ${120 - i * 14}Z`}
            fill="currentColor" fillOpacity={0.12 + i * 0.06} stroke="currentColor" strokeOpacity={0.35} strokeWidth={1} />
        ))}
      </g>
    </svg>
  );
}

function SiteArt({ className }: { className?: string }) {
  return <Svg vb="0 0 300 180" className={className}>
    {Array.from({ length: 9 }, (_, i) => <rect key={i} x={f(70 + i * 9)} y={f(30 + i * 6)} width={f(170 - i * 12)} height={f(112 - i * 9)} rx={f(16 - i)} strokeOpacity={f(0.18 + 0.07 * i)} vectorEffect="non-scaling-stroke" />)}
    <path d="M150 128h44l14 12v-12" strokeOpacity={0.7} vectorEffect="non-scaling-stroke" />
  </Svg>;
}

export function AgentArt({ art, className }: { art: string; className?: string }) {
  const C = { wave: Wave, support: Support, sales: Sales, knowledge: Knowledge, operations: Operations, rights: Rights, contract: Contract, site: SiteArt }[art] ?? Wave;
  return <C className={className} />;
}

/** "revenue." — lowercase first word + sage dot, the Forma product wordmark style. */
export function AgentWord({ name, className }: { name: string; className?: string }) {
  return <span className={cx("serif", className)}>{name.split(" ")[0].toLowerCase()}<span className="text-[#8aa070]">.</span></span>;
}
