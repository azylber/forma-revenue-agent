// Portal data provider. `?demo` in the URL → isolated fictional demo (DemoPortal, browser only).
// Otherwise → the signed-in user's live data (LivePortal, Supabase + RLS). Same Snapshot either way.
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { DemoPortal, type DemoViewer } from "../../portal/demo";
import { LivePortal } from "../../portal/live";
import type { PortalActions, Snapshot } from "../../portal/types";
import { Api, loadSession, type Session } from "../../real/supabase";
import { Entrance, SignInCard, takeNotice } from "./entrance";
import { cx } from "../ui";

interface Ctx { snap: Snapshot; actions: PortalActions; demo?: DemoPortal }
const C = createContext<Ctx | null>(null);
export const usePortal = () => { const c = useContext(C); if (!c) throw new Error("PortalProvider missing"); return c; };

let demoSingleton: DemoPortal | null = null;
export const getDemo = () => (demoSingleton ??= new DemoPortal());

function DemoProvider({ viewer, children }: { viewer: DemoViewer; children: ReactNode }) {
  const demo = getDemo();
  // The URL decides who is looking. Apply it before rendering so a customer never sees another org's data,
  // not even for one frame.
  const key = viewer.kind === "staff" ? "staff" : viewer.orgId;
  const curKey = demo.viewer.kind === "staff" ? "staff" : demo.viewer.orgId;
  if (key !== curKey) demo.applyViewer(viewer);
  useSyncExternalStore((f) => demo.subscribe(f), () => demo.state);
  const snap = useMemo(() => demo.view(), [demo.state, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return <C.Provider value={{ snap, actions: demo, demo }}>{children}</C.Provider>;
}

function LiveProvider({ session, staff, children }: { session: Session; staff: boolean; children: ReactNode }) {
  const [sess, setSess] = useState<Session | null>(session);
  const api = useMemo(() => (sess ? new Api(sess, setSess) : null), [sess?.refreshToken]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = useMemo(() => (api ? new LivePortal(api, () => api.accessToken(), sess?.email ?? "") : null), [api]); // eslint-disable-line react-hooks/exhaustive-deps
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!live) return;
    const off = live.subscribe(() => setSnap(live.state));
    live.load().catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    return off;
  }, [live]);
  if (!sess || !live) return <SignedOut staff={staff} />;
  if (err) return <Centered><p className="text-[15px]">We couldn't load your workspace.</p><p className="mt-1 text-[13px] text-ink/55">{err}</p><button className="mt-4 underline" onClick={() => location.reload()}>Try again</button></Centered>;
  if (!snap) return <Centered><span className="h-5 w-5 animate-spin rounded-full border-2 border-ink/15 border-t-[#2f4a22]" role="status" aria-label="Loading" /></Centered>;
  return <C.Provider value={{ snap, actions: live }}>{children}</C.Provider>;
}

export function Centered({ children }: { children: ReactNode }) {
  return <div className="portal grid min-h-dvh place-items-center bg-[#f8f6f0] px-6 text-center"><div>{children}</div></div>;
}

export function PortalProvider({ query, staff, children }: { query: URLSearchParams; staff: boolean; children: ReactNode }) {
  if (query.has("demo")) {
    const org = query.get("org") ?? "demo-leve";
    return <DemoProvider viewer={staff ? { kind: "staff" } : { kind: "customer", orgId: org }}>{children}</DemoProvider>;
  }
  const session = loadSession();
  if (!session) return <SignedOut staff={staff} />;
  return <LiveProvider session={session} staff={staff}>{children}</LiveProvider>;
}

/** Signed out: customers get the Workspace home (agents locked + sign-in); Control gets a plain sign-in. */
function SignedOut({ staff }: { staff: boolean }) {
  const [notice] = useState(takeNotice);
  if (!staff) return <Entrance />;
  return (
    <div className="portal grid min-h-dvh place-items-center bg-[#1f2c1b] px-4 py-10">
      <div className="w-full max-w-[420px]">
        <p className="serif mb-5 text-center text-[30px] font-semibold tracking-[-0.03em] text-white">forma<span className="text-[#a9bd86]">.</span> <span className="text-white/60">Control</span></p>
        <SignInCard dark initialNotice={notice} />
      </div>
    </div>
  );
}

/** Floating switcher shown only in the demo: jump between the three fictional customers and Forma Control. */
export function DemoBar({ dark }: { dark?: boolean }) {
  const { demo, snap } = usePortal();
  if (!demo) return null;
  const s = demo.state;
  const cur = demo.viewer.kind === "staff" ? "staff" : demo.viewer.orgId;
  const go = (v: string) => { location.hash = v === "staff" ? "#/admin?demo=1" : `#/workspace?demo=1&org=${v}`; };
  return (
    <div className={cx("fixed inset-x-0 bottom-4 z-[70] mx-auto flex w-fit max-w-[calc(100vw-24px)] items-center gap-1 overflow-x-auto rounded-full border p-1 text-[12px] shadow-[0_10px_30px_-12px_rgb(0_0_0/.35)] max-lg:bottom-[76px]", dark ? "border-white/10 bg-[#1b2618] text-white/80" : "border-[#d9d6cb] bg-white/95 text-ink/70 backdrop-blur")} data-testid="demo-bar">
      <span className={cx("shrink-0 rounded-full px-2.5 py-1 font-semibold", dark ? "bg-white/10" : "bg-[#eef0e6] text-[#2f4a22]")} title="Fictional data and simulated integrations">Demo</span>
      {[...s.orgs.map((o) => [o.id, o.name] as const), ["staff", "Forma Control"] as const].map(([id, label]) => (
        <button key={id} onClick={() => go(id)} aria-pressed={cur === id} className={cx("shrink-0 rounded-full px-3 py-1", cur === id ? (dark ? "bg-white text-[#1b2618]" : "bg-[#24331f] text-white") : "hover:bg-black/5")}>{label}</button>
      ))}
      <button onClick={() => { demo.reset(); }} className="shrink-0 rounded-full px-2.5 py-1 opacity-70 hover:opacity-100" title="Restore the original demo data">Reset</button>
      <span className="sr-only">{snap.mode}</span>
    </div>
  );
}
