// Language switch shown in the top bar, same look as agentsbyforma.com (PT · EN).
import type { Lang } from "../../portal/types";
import { cx } from "../ui";

const KEY = "forma-portal-lang";
export function readLang(fallback: Lang = "pt-BR"): Lang {
  try { const v = localStorage.getItem(KEY); return v === "en" || v === "pt-BR" ? v : fallback; } catch { return fallback; }
}
export function saveLang(l: Lang) { try { localStorage.setItem(KEY, l); } catch { /* private mode */ } }

export function LangPill({ lang, set, dark, className }: { lang: Lang; set: (l: Lang) => void; dark?: boolean; className?: string }) {
  return (
    <div role="group" aria-label="Idioma / Language" data-testid="lang-pill"
      className={cx("flex gap-0.5 rounded-full p-[3px] font-mono text-[11.5px]", dark ? "border border-white/15 bg-white/[0.07]" : "border border-ink/10 bg-ink/[0.05]", className)}>
      {([["pt-BR", "PT"], ["en", "EN"]] as [Lang, string][]).map(([l, code]) => (
        <button key={l} type="button" onClick={() => set(l)} aria-pressed={lang === l}
          className={cx("min-h-[30px] min-w-[38px] rounded-full px-2 transition-colors", lang === l ? (dark ? "bg-[#F1EEE7] text-[#0E1014]" : "bg-[#0E1014] text-white") : (dark ? "text-white/75" : "text-ink/65"))}>{code}</button>
      ))}
    </div>
  );
}

/** Pages that read the language once at load (the revenue account area): T(pt, en). Switching reloads the page. */
export const IS_EN = readLang() === "en";
export const T = (pt: string, en: string) => (IS_EN ? en : pt);
