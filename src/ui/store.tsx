import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CustomerStats } from "../domain/types";
import { createInitialState, statsFor, type DemoState } from "../demo/state";

const KEY = "forma-revenue-agent-demo-v3";

function load(): DemoState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as DemoState;
      if (s.version === 3) return s;
    }
  } catch {
    /* storage unavailable: fall back to in-memory */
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
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(load);
  const [now, setNow] = useState(() => new Date());
  const [toasts, setToasts] = useState<{ id: number; msg: string }[]>([]);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(state));
      } catch {
        /* quota or private mode: keep working in memory */
      }
    }, 150);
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

  const value = useMemo(() => ({ state, stats, now, update, reset, toast, toasts }), [state, stats, now, update, reset, toast, toasts]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("StoreProvider missing");
  return s;
}

// ── tiny hash router ──
export function useRoute(): [string[], (to: string) => void] {
  const parse = () => (location.hash.replace(/^#\/?/, "").split("?")[0] || "").split("/").filter(Boolean);
  const [parts, setParts] = useState<string[]>(parse);
  useEffect(() => {
    const on = () => {
      setParts(parse());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const go = useCallback((to: string) => {
    location.hash = to.startsWith("#") ? to : `#${to}`;
  }, []);
  return [parts, go];
}

export function navigate(to: string) {
  location.hash = to.startsWith("#") ? to : `#${to}`;
}
