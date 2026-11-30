// Review-panel blocks for the MVP signals: violation type (suggested vs. decided), public page reading,
// and open-source CLIP similarity computed in the reviewer's browser.
import { useState } from "react";
import { tx } from "../../agents/client";
import { Icon } from "../icons";
import { cx } from "../ui";
import { assetImage, Badge, btn, canWrite, findingImage, fmtDate, money, Note, REASON_TXT, useAction, useStore, VT, type Enriched } from "./rights-shared";
import { CLIP_MODEL, clipEmbed, cosine } from "./rights-clip";

const LEVEL_TXT = { high: () => tx("sinais fortes", "strong signals"), medium: () => tx("sinais médios", "medium signals"), low: () => tx("sinais fracos", "weak signals") };

export function TypeBox({ r }: { r: Enriched }) {
  const s = useStore(); const a = useAction();
  const f = r.f; const sug = r.sug;
  const set = (v: string) => a.run(async () => { await s.c.client.update("rights_candidates", f.id, { violation_type: v || null }); await s.refresh(); });
  return (
    <div className="rounded-xl border border-r-line bg-r-bg/40 p-3" data-testid="type-box">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11.5px] uppercase tracking-[0.1em] text-r-muted">{tx("Tipo de problema", "Problem type")}</span>
        {r.vt ? <Badge tone={VT[r.vt].tone}><Icon name="checkCircle" size={12} /> {VT[r.vt].short()} · {tx("decidido por uma pessoa", "decided by a person")}</Badge>
          : <Badge tone={VT[sug.type].tone} title={tx("Sugestão automática a partir dos sinais; não é uma conclusão", "Automatic suggestion from signals; not a conclusion")}>{tx("Sugestão", "Suggestion")}: {VT[sug.type].short()}</Badge>}
        <Badge tone="muted">{LEVEL_TXT[sug.level]()}</Badge>
      </div>
      {sug.reasons.length > 0 && <p className="mt-1.5 text-[12.5px] text-r-muted">{tx("Por quê", "Why")}: {sug.reasons.map((x) => REASON_TXT[x]?.() ?? x).join(" · ")}</p>}
      {canWrite(s.c) && (
        <label className="mt-2 flex flex-wrap items-center gap-2 text-[13px]"><span className="text-r-muted">{tx("Definir tipo", "Set type")}</span>
          <select className="h-9 min-w-0 flex-1 rounded-lg border border-r-line bg-r-bg px-2 text-[13px]" value={f.violation_type ?? ""} disabled={a.busy} onChange={(e) => set(e.target.value)} data-testid="set-type">
            <option value="">{tx("— ainda não definido —", "— not set yet —")}</option>
            {(["copyright", "counterfeit", "copycat", "impersonation", "unauthorized_seller"] as const).map((k) => <option key={k} value={k}>{VT[k].label()}</option>)}
          </select></label>
      )}
      <p className="mt-2 text-[11.5px] text-r-muted">{tx("Semelhança visual não é violação. Só uma pessoa confirma o tipo, e nenhuma ação é tomada sem aprovação.", "Visual similarity is not infringement. Only a person confirms the type, and no action is taken without approval.")}</p>
      {a.err && <div className="mt-2"><Note tone="bad">{a.err}</Note></div>}
    </div>
  );
}

export function PageBox({ r }: { r: Enriched }) {
  const s = useStore(); const a = useAction(); const f = r.f; const m = f.page_meta;
  if (!f.url) return null;
  const read = () => a.run(async () => { await s.c.client.post("/api/rights/page", { candidateId: f.id }); await s.refresh(); });
  return (
    <div className="rounded-xl border border-r-line bg-r-bg/40 p-3" data-testid="page-box">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11.5px] uppercase tracking-[0.1em] text-r-muted">{tx("Página pública", "Public page")}</span>
        {canWrite(s.c) && <button className={btn.ghost} disabled={a.busy} onClick={read} data-testid="read-page"><Icon name="globe" size={15} /> {a.busy ? tx("Lendo…", "Reading…") : f.page_checked_at ? tx("Ler de novo", "Read again") : tx("Ler a página", "Read the page")}</button>}
      </div>
      {!f.page_checked_at ? <p className="mt-1 text-[12.5px] text-r-muted">{tx("Lê título, preço, vendedor e imagem da página, sem login e respeitando o robots.txt.", "Reads title, price, seller and image from the page, without login and respecting robots.txt.")}</p>
        : m?.blocked ? <p className="mt-1 text-[13px] text-[#ecc77f]">{m.blocked === "robots" ? tx("O robots.txt deste site não permite leitura automática. Abra a página manualmente.", "This site's robots.txt does not allow automated reading. Open the page manually.") : tx("A página exige login ou verificação (CAPTCHA). Não contornamos isso; abra manualmente.", "The page requires login or verification (CAPTCHA). We don't bypass that; open it manually.")}</p>
        : m?.error ? <p className="mt-1 text-[13px] text-[#f0a38e]">{tx("Não foi possível acessar a página", "Could not reach the page")}: {m.error}</p>
        : <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
          <dt className="text-r-muted">HTTP</dt><dd>{f.http_status ?? "—"}</dd>
          {m?.title && <><dt className="text-r-muted">{tx("Título", "Title")}</dt><dd className="break-words">{m.title}</dd></>}
          {m?.price != null && <><dt className="text-r-muted">{tx("Preço na página", "Price on page")}</dt><dd>{money(m.price, m.currency ?? f.currency)}{r.asset?.official_price ? <span className="text-r-muted"> · {tx("oficial", "official")} {money(r.asset.official_price, r.asset.currency)}</span> : null}</dd></>}
          {m?.seller && <><dt className="text-r-muted">{tx("Vendedor", "Seller")}</dt><dd>{m.seller}</dd></>}
          {m?.brand && <><dt className="text-r-muted">{tx("Marca declarada", "Declared brand")}</dt><dd>{m.brand}</dd></>}
          {m?.availability && <><dt className="text-r-muted">{tx("Disponibilidade", "Availability")}</dt><dd>{m.availability}</dd></>}
          <dt className="text-r-muted">{tx("Lido em", "Read at")}</dt><dd>{fmtDate(f.page_checked_at, true)}</dd>
        </dl>}
      {a.err && <div className="mt-2"><Note tone="bad">{a.err}</Note></div>}
    </div>
  );
}

export function ClipBox({ r }: { r: Enriched }) {
  const s = useStore(); const f = r.f;
  const [state, setState] = useState<"idle" | "loading" | "error">("idle"); const [err, setErr] = useState("");
  const load = findingImage(s.c, f);
  if (!load) return null;
  const run = async () => {
    setState("loading"); setErr("");
    try {
      const assetId = r.asset?.id ?? r.best?.asset_id ?? null;
      const refs = s.images.filter((i) => !assetId || i.asset_id === assetId).slice(0, assetId ? 6 : 40);
      if (!refs.length) throw new Error(tx("Cadastre imagens oficiais primeiro.", "Add official images first."));
      const v = await clipEmbed(`f:${f.id}`, load);
      let best = -1;
      for (const img of refs) best = Math.max(best, cosine(v, await clipEmbed(`a:${img.id}`, assetImage(s.c, img))));
      if (canWrite(s.c)) await s.c.client.update("rights_candidates", f.id, { clip_similarity: Math.round(best * 1000) / 1000, clip_model: CLIP_MODEL });
      await s.refresh(); setState("idle");
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setState("error"); }
  };
  const v = f.clip_similarity;
  return (
    <div className="rounded-xl border border-r-line bg-r-bg/40 p-3" data-testid="clip-box">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11.5px] uppercase tracking-[0.1em] text-r-muted">{tx("Similaridade visual (CLIP, código aberto)", "Visual similarity (CLIP, open source)")}</span>
        <button className={btn.ghost} disabled={state === "loading"} onClick={run} data-testid="run-clip"><Icon name="sparkle" size={15} /> {state === "loading" ? tx("Calculando… (1ª vez baixa o modelo)", "Computing… (first time downloads the model)") : v != null ? tx("Recalcular", "Recompute") : tx("Calcular", "Compute")}</button>
      </div>
      {v != null ? <p className="mt-1 text-[13.5px]"><b className={cx("font-semibold", v >= 0.93 ? "text-[#f0a38e]" : v >= 0.86 ? "text-[#ecc77f]" : "text-r-text")}>{v.toFixed(3)}</b> <span className="text-r-muted">{tx("cosseno (−1 a 1) contra a imagem oficial mais próxima", "cosine (−1 to 1) vs the closest official image")} · {v >= 0.93 ? tx("muito parecida", "very similar") : v >= 0.86 ? tx("parecida", "similar") : tx("pouco parecida", "not very similar")}</span></p>
        : <p className="mt-1 text-[12.5px] text-r-muted">{tx("Compara o que as fotos mostram (objeto, forma, cores), não os pixels. Roda no seu navegador, sem custo.", "Compares what the photos show (object, shape, colours), not pixels. Runs in your browser, at no cost.")}</p>}
      {state === "error" && <div className="mt-2"><Note tone="bad">{tx("CLIP indisponível agora", "CLIP unavailable right now")}: {err}</Note></div>}
    </div>
  );
}
