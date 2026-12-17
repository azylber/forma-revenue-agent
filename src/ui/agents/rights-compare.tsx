// Side-by-side comparison (reference vs found) with synced zoom and fullscreen; evidence layers; timeline.
import { useEffect, useRef, useState } from "react";
import { tx } from "../../agents/client";
import { Icon } from "../icons";
import { cx } from "../ui";
import { assetImage, btn, CASE_STATUS, CLS, fmtDate, LEVEL, STATUS, embedUrl, FindingImg, Img, isPreview, useStore, type Enriched, type Layer, uploadImage } from "./rights-shared";

export function Compare({ r, compact }: { r: Enriched; compact?: boolean }) {
  const s = useStore();
  const [zoom, setZoom] = useState(1);
  const [full, setFull] = useState(false);
  const a = useRef<HTMLDivElement>(null), b = useRef<HTMLDivElement>(null);
  const lock = useRef(false);
  const sync = (from: HTMLDivElement | null, to: HTMLDivElement | null) => {
    if (!from || !to || lock.current) return;
    lock.current = true; to.scrollLeft = from.scrollLeft; to.scrollTop = from.scrollTop;
    requestAnimationFrame(() => { lock.current = false; });
  };
  useEffect(() => {
    if (!full) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [full]);
  const ref = s.images.find((i) => i.id === r.evidence.originalId);
  const box = (side: "a" | "b") => (
    <figure className="min-w-0">
      <figcaption className="mb-1.5 flex items-center justify-between text-[12px] text-r-muted">
        <span>{side === "a" ? (!ref && r.uploadRef ? tx("Imagem enviada (fora do catálogo)", "Uploaded image (not in the catalog)") : tx("Sua imagem", "Your image")) : !r.f.storage_path && !r.f.image_url && embedUrl(r.f) ? tx("Post original", "Original post") : isPreview(r.f) ? <span data-testid="cover-label" title={tx("A imagem parecida pode aparecer só dentro do vídeo ou post. Abra a página para conferir.", "The matching image may appear only inside the video or post. Open the page to check.")}>{tx("Capa do post", "Post cover")}</span> : tx("Imagem encontrada", "Found image")}</span>
        <span className="truncate pl-2">{side === "a" ? r.best?.asset_name ?? r.asset?.name ?? "" : r.f.domain ?? ""}</span>
      </figcaption>
      <div ref={side === "a" ? a : b} onScroll={() => (side === "a" ? sync(a.current, b.current) : sync(b.current, a.current))}
        className={cx("scroll-thin overflow-auto rounded-xl border border-r-line bg-r-bg", full ? "h-[calc(100dvh-150px)]" : compact ? "h-56" : "h-72 sm:h-80")}>
        <div style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}>
          {side === "a" ? (ref ? <Img load={assetImage(s.c, ref)} k={ref.id} fit="contain" className="h-full w-full !bg-transparent" /> : r.uploadRef ? <Img load={uploadImage(s.c, r.uploadRef)} k={r.uploadRef} fit="contain" className="h-full w-full !bg-transparent" /> : <span className="grid h-full place-items-center p-4 text-center text-[13px] text-r-muted">{tx("Nenhuma imagem do catálogo foi associada a este resultado ainda.", "No catalog image is linked to this result yet.")}</span>)
            : !r.f.storage_path && !r.f.image_url && embedUrl(r.f) ? <iframe src={embedUrl(r.f)!} title={r.f.title ?? tx("Post encontrado", "Found post")} className="h-full w-full border-0 bg-white" loading="lazy" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" data-testid="post-embed" />
            : <FindingImg f={r.f} fit="contain" className="h-full w-full !bg-transparent" emptyLabel={tx("Este post não tem prévia pública. Abra o link para ver a imagem.", "This post has no public preview. Open the link to see the image.")} />}
        </div>
      </div>
    </figure>
  );
  const body = (
    <div data-testid="compare">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <button className={btn.ghost} onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1} aria-label={tx("Diminuir zoom", "Zoom out")}><Icon name="zoomOut" size={16} /></button>
        <span className="w-12 text-center text-[12.5px] text-r-muted" aria-live="polite">{zoom.toFixed(1)}×</span>
        <button className={btn.ghost} onClick={() => setZoom((z) => Math.min(4, z + 0.5))} disabled={zoom >= 4} aria-label={tx("Aumentar zoom", "Zoom in")}><Icon name="zoomIn" size={16} /></button>
        <button className={cx(btn.ghost, "ml-auto")} onClick={() => setFull(!full)} data-testid="fullscreen"><Icon name={full ? "x" : "maximize"} size={16} /> {full ? tx("Fechar", "Close") : tx("Tela cheia", "Fullscreen")}</button>
      </div>
      <div className="grid grid-cols-2 gap-3">{box("a")}{box("b")}</div>
    </div>
  );
  return full ? <div className="fixed inset-0 z-[60] overflow-auto bg-r-bg/97 p-4 sm:p-6" role="dialog" aria-modal="true" aria-label={tx("Comparação em tela cheia", "Fullscreen comparison")}>{body}</div> : body;
}

/** Evidence shown as separate layers, each with its own source; no combined score. */
export function Layers({ r }: { r: Enriched }) {
  return (
    <div data-testid="layers">
      <div className="flex items-center gap-2"><p className="text-[11.5px] uppercase tracking-[0.1em] text-r-muted">{tx("Classificação", "Classification")}</p><b className="text-[13.5px]">{CLS[r.cls].label()}</b></div>
      <dl className="mt-2 grid grid-cols-1 gap-2">
        {r.layers.map((l: Layer) => (
          <div key={l.name} className="rounded-xl border border-r-line bg-r-bg/60 px-3 py-2">
            <dt className="text-[11.5px] uppercase tracking-[0.1em] text-r-muted">{l.name}</dt>
            <dd className="text-[13.5px] text-r-text">{l.value}{l.detail && <span className="block text-[12px] text-r-muted">{l.detail}</span>}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[12px] text-r-muted">{tx("Semelhança visual não prova violação. Confirme o contexto (vendedor, autorização, uso) antes de agir.", "Visual similarity does not prove infringement. Check the context (seller, authorization, use) before acting.")}</p>
    </div>
  );
}

interface Ev { id: number; kind: string; detail: Record<string, unknown>; actor_type: string; at: string }
const EVL: Record<string, () => string> = {
  detected: () => tx("Encontrado", "Found"), review: () => tx("Decisão de revisão", "Review decision"), linked: () => tx("Vinculado a um caso", "Linked to a case"),
  seen_again: () => tx("Encontrado novamente", "Found again"), logo_checked: () => tx("Logotipos verificados", "Logos checked"), case_opened: () => tx("Caso aberto", "Case opened"),
  case_updated: () => tx("Caso atualizado", "Case updated"), notes_saved: () => tx("Notas salvas", "Notes saved"), evidence_added: () => tx("Evidência adicionada", "Evidence added"),
  notice_drafted: () => tx("Rascunho de notificação criado", "Notice draft created"), notice_approved: () => tx("Notificação aprovada", "Notice approved"),
  notice_sent_manually: () => tx("Notificação marcada como enviada por uma pessoa", "Notice marked as sent by a person"), notice_discarded: () => tx("Rascunho descartado", "Draft discarded"),
};
export function Timeline({ filter, refreshKey }: { filter: string; refreshKey?: unknown }) {
  const s = useStore();
  const [ev, setEv] = useState<Ev[] | null>(null);
  useEffect(() => {
    let alive = true;
    s.c.client.select<Ev>("rights_events", `${filter}&select=id,kind,detail,actor_type,at&order=at.desc&limit=100`).then((x) => alive && setEv(x)).catch(() => alive && setEv([]));
    return () => { alive = false; };
  }, [filter, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (ev === null) return <p className="text-[13px] text-r-muted">{tx("Carregando…", "Loading…")}</p>;
  if (!ev.length) return <p className="text-[13px] text-r-muted">{tx("Sem eventos registrados.", "No events recorded.")}</p>;
  return (
    <ol className="relative grid grid-cols-1 gap-3 border-l border-r-line pl-4" data-testid="timeline">
      {ev.map((e) => (
        <li key={e.id} className="relative">
          <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-r-bg bg-r-accent" aria-hidden="true" />
          <p className="text-[13.5px]">{(EVL[e.kind] ?? (() => e.kind))()}{detail(e)}</p>
          <p className="text-[12px] text-r-muted">{fmtDate(e.at, true)} · {e.actor_type === "system" ? tx("sistema", "system") : tx("pessoa", "person")}</p>
        </li>
      ))}
    </ol>
  );
}
function detail(e: Ev) {
  const d = e.detail ?? {};
  const st = (x: unknown) => STATUS[String(x)]?.label() ?? String(x ?? "");
  if (e.kind === "review") return `: ${st(d.from)} → ${st(d.to)}${d.reason ? ` (${String(d.reason)})` : ""}`;
  if (e.kind === "evidence_added") return d.sha256 ? ` · SHA-256 ${String(d.sha256).slice(0, 12)}…` : d.url ? ` · ${String(d.url).slice(0, 60)}` : "";
  if (e.kind === "case_updated") {
    const parts = [d.status ? CASE_STATUS[String(d.status)]?.() : null, d.priority ? `${tx("prioridade", "priority")} ${LEVEL[String(d.priority) as "high"]?.label().toLowerCase() ?? ""}` : null].filter(Boolean);
    return parts.length ? `: ${parts.join(" · ")}` : "";
  }
  return "";
}
