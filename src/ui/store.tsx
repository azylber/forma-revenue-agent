import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Customer, CustomerStats, Order } from "../domain/types";
import { createInitialState, runScheduleCycle, statsFor, type DemoState } from "../demo/state";
import { demoBase } from "../demo/seed";

const KEY = "forma-revenue-agent-demo-v4";

// The demo base (15k customers, 30k+ orders) is regenerated deterministically from the workspace creation time.
// Only what changed on top of it is persisted, so the workspace fits in browser storage.
type Saved = Omit<DemoState, "customers" | "orders"> & { delta: { customers: Customer[]; removed: string[]; orders: Order[] } };

const indexCache = new WeakMap<object, { byId: Map<string, Customer>; orders: Set<Order> }>();
function index(createdAt: string) {
  const base = demoBase(createdAt);
  let ix = indexCache.get(base);
  if (!ix) {
    ix = { byId: new Map(base.customers.map((c) => [c.id, c])), orders: new Set(base.orders) };
    indexCache.set(base, ix);
  }
  return { base, ...ix };
}

export function pack(s: DemoState): Saved {
  const { base, byId, orders } = index(s.createdAt);
  const ids = new Set(s.customers.map((c) => c.id));
  const { customers, orders: os, ...rest } = s;
  return {
    ...rest,
    delta: {
      customers: customers.filter((c) => byId.get(c.id) !== c),
      removed: base.customers.filter((c) => !ids.has(c.id)).map((c) => c.id),
      orders: os.filter((o) => !orders.has(o)),
    },
  };
}

export function unpack(saved: Saved): DemoState {
  const { base } = index(saved.createdAt);
  const removed = new Set(saved.delta.removed);
  const changed = new Map(saved.delta.customers.map((c) => [c.id, c]));
  const customers = base.customers.filter((c) => !removed.has(c.id)).map((c) => changed.get(c.id) ?? c);
  const known = new Set(base.customers.map((c) => c.id));
  for (const c of saved.delta.customers) if (!known.has(c.id)) customers.push(c);
  const orders = [...base.orders.filter((o) => !removed.has(o.customerId)), ...saved.delta.orders];
  const { delta: _d, ...rest } = saved;
  return { ...(rest as Omit<DemoState, "customers" | "orders">), customers, orders };
}

function load(): DemoState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Saved;
      if (s.version === 4 && s.delta) return unpack(s);
    }
  } catch {
    /* storage unavailable or corrupted: start a fresh demo */
  }
  return createInitialState(new Date());
}

interface Store {
  state: DemoState;
  stats: Map<string, CustomerStats>;
  now: Date;
  update: (fn: (s: DemoState, now: Date) => DemoState) => void;
  reset: () => void;
  toast: (msg: string) => void;
  toasts: { id: number; msg: string }[];
  busy: boolean;
  setBusy: (b: boolean) => void;
  panel: boolean;
  setPanel: (b: boolean) => void;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(load);
  const [now, setNow] = useState(() => new Date());
  const [toasts, setToasts] = useState<{ id: number; msg: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  // Scheduler tick: prepares upcoming automation occurrences and runs (simulated) sends that are due.
  useEffect(() => {
    setState((s) => runScheduleCycle(s, now).state);
  }, [now]);
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(pack(state)));
      } catch (e) {
        console.warn("Demo não salvo no navegador:", e);
        /* quota or private mode: keep working in memory */
      }
    }, 300);
    return () => clearTimeout(id);
  }, [state]);

  const stats = useMemo(() => statsFor(state, now), [state.customers, state.orders, state.products, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const update = useCallback((fn: (s: DemoState, now: Date) => DemoState) => setState((s) => fn(s, new Date())), []);
  const reset = useCallback(() => {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    setState(createInitialState(new Date()));
  }, []);
  const toast = useCallback((msg: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);

  const value = useMemo(() => ({ state, stats, now, update, reset, toast, toasts, busy, setBusy, panel, setPanel }), [state, stats, now, update, reset, toast, toasts, busy, panel]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("StoreProvider missing");
  return s;
}

// ── tiny hash router ──
const parseHash = () => {
  const [path, q] = location.hash.replace(/^#\/?/, "").split("?");
  return { parts: (path || "").split("/").filter(Boolean), query: new URLSearchParams(q ?? "") };
};

export function useRoute(): [string[], (to: string) => void, URLSearchParams] {
  const [r, setR] = useState(parseHash);
  useEffect(() => {
    const on = () => {
      setR(parseHash());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const go = useCallback((to: string) => {
    location.hash = to.startsWith("#") ? to : `#${to}`;
  }, []);
  return [r.parts, go, r.query];
}

export function navigate(to: string) {
  location.hash = to.startsWith("#") ? to : `#${to}`;
}
