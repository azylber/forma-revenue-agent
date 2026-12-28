// Descobrir — on-demand searches through authorized providers only. Methods without a working provider are shown
// as unavailable with the reason. Every search states its cost in provider requests before it runs.
import { similarityPct } from "../../agents/rights-queue";
import { CHANNEL_INFO } from "../../rights/channels-info";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { extOf, tx } from "../../agents/client";
import { Icon, type IconName } from "../icons";
import { cx } from "../ui";
import {
  ACCEPT, assetImage, Badge, base, btn, canWrite, CLS, Empty, ExtLink, field, FindingImg, fmtDate, Img, MAX_IMAGE, money, Note, PageHead, Panel, Seg, STATUS, useAction, useEnriched, useStore,
  type Enriched, type Run, uploadImage, useMeasure, sourceLabel, useRefBits, bitDistance,
} from "./rights-shared";
import { RunRow } from "./rights-overview";
import { brandQueries } from "../../rights/queries";
import { passesCut, SIM_MAX, SIM_MIN, simBand } from "../../agents/rights-queue";

type Method = "catalog" | "batch" | "upload" | "image_url" | "marketplace" | "brand" | "channels" | "keywords";
interface DiscoverResult { refPath?: string; /** Other searches made in the same click (Google Lens, other marketplaces), shown together with the first. */ alsoRunIds?: string[]; runId: string; found: number; newCandidates: number; seenAgain: number; units: number; cached?: boolean; costUsd?: number; summary?: { leftOutSimilar?: number; scope?: string; bestGuess?: string[]; entities?: { description: string }[] } }

export function Discover({ imageId }: { imageId?: string }) {
  const s = useStore();
  const p = s.c.providers;
  const [method, setMethod] = useState<Method>(p.googleVision ? "catalog" : p.mercadolivre ? "keywords" : "catalog");
  const [runId, setRunId] = useState<string | null>(null);
  const [paired, setPaired] = useState<{ main: string; also: string[] } | null>(null);
  const methods: { id: Method; icon: IconName; title: string; sub: string; ok: boolean; why?: string }[] = [
    { id: "catalog", icon: "shield", title: tx("Produto do catálogo", "Catalog product"), sub: tx("Busca na web uma imagem oficial já cadastrada.", "Searches the web for an official image you already added."), ok: p.googleVision, why: tx("Google Vision não configurado", "Google Vision not configured") },
    { id: "batch", icon: "layers", title: tx("Catálogo por prioridade", "Catalog by priority"), sub: tx("Varre agora os produtos mais importantes, como a varredura semanal.", "Scans the most important products now, like the weekly scan."), ok: p.googleVision && s.settings.use_google_vision, why: tx("Google Vision não configurado", "Google Vision not configured") },
    { id: "upload", icon: "upload", title: tx("Enviar imagem", "Upload image"), sub: tx("Busca uma imagem avulsa, sem cadastrá-la no catálogo.", "Searches a one-off image without adding it to the catalog."), ok: p.googleVision, why: tx("Google Vision não configurado", "Google Vision not configured") },
    { id: "image_url", icon: "image", title: tx("URL de imagem", "Image URL"), sub: tx("Busca uma imagem pública pelo endereço (https).", "Searches a public image by its address (https)."), ok: p.googleVision, why: tx("Google Vision não configurado", "Google Vision not configured") },
    { id: "keywords", icon: "search", title: tx("Palavras-chave", "Keywords"), sub: tx("Busca anúncios pela API oficial do Mercado Livre.", "Searches listings through Mercado Livre's official API."), ok: p.mercadolivre, why: tx("Mercado Livre não conectado", "Mercado Livre not connected") },
    { id: "marketplace", icon: "store", title: tx("Marketplaces (Apify)", "Marketplaces (Apify)"), sub: tx("Busca anúncios em marketplaces por palavras-chave, com robôs do Apify.", "Searches marketplace listings by keywords, with Apify actors."), ok: Boolean(p.apify && (p.apifyMarketplaces?.length ?? 0) > 0 && s.settings.use_apify), why: !p.apify || !(p.apifyMarketplaces?.length) ? tx("Apify não configurado", "Apify not configured") : tx("Desligado nas configurações", "Turned off in settings") },
    { id: "channels", icon: "store", title: tx("Marketplaces e anúncios", "Marketplaces and ads"), sub: tx("Busca por palavra-chave no Google Shopping, anúncios da Meta, Amazon, TikTok Shop, Shopee, Mercado Livre, AliExpress, Temu, Shein e Alibaba.", "Keyword search on Google Shopping, Meta ads, Amazon, TikTok Shop, Shopee, Mercado Livre, AliExpress, Temu, Shein and Alibaba."), ok: Boolean(p.channels && (s.settings.channels ?? []).length > 0), why: p.channels ? tx("Ligue as fontes em Configurações", "Turn the sources on in Settings") : tx("treg não configurado", "treg not configured") },
    { id: "brand", icon: "tag", title: tx("Marca na web", "Brand on the web"), sub: tx("Busca páginas que usam o nome da marca: outlets, promoções, lojas que se dizem oficiais.", "Searches pages that use the brand name: outlets, promotions, stores claiming to be official."), ok: Boolean(p.webSearch), why: tx("Busca na web não configurada (chave do provedor)", "Web search not configured (provider key)") },
  ];
  useEffect(() => { if (imageId) setMethod("catalog"); }, [imageId]);
  const shownRun = runId ?? s.runs.find((r) => r.source_kind !== "logo_check" && r.status === "done")?.id ?? null;
  return (
    <div className="mx-auto max-w-6xl" data-testid="discover">
      <PageHead eyebrow={tx("Descoberta", "Discovery")} title={tx("Descobrir", "Discover")} sub={tx("Encontre onde suas imagens e produtos aparecem. Cada busca é feita sob demanda e registrada.", "Find where your images and products appear. Each search runs on demand and is recorded.")} />
      <div className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-label={tx("Método de descoberta", "Discovery method")}>
        {methods.map((m) => (
          <button key={m.id} role="radio" aria-checked={method === m.id} disabled={!m.ok} onClick={() => setMethod(m.id)} data-testid={`method-${m.id}`}
            className={cx("flex items-start gap-3 rounded-2xl border p-4 text-left transition", method === m.id && m.ok ? "border-r-accent bg-r-elev" : "border-r-line bg-r-surface", m.ok ? "hover:border-r-accent/60" : "cursor-not-allowed opacity-60")}>
            <span className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-xl border", m.ok ? "border-r-accent/40 text-r-accent" : "border-r-line text-r-muted")}><Icon name={m.icon} size={18} /></span>
            <span className="min-w-0"><b className="block text-[14.5px] font-medium">{m.title}</b><span className="block text-[12.5px] text-r-muted">{m.sub}</span>
              {!m.ok && <span className="mt-1.5 block"><Badge tone="muted">{m.why}</Badge></span>}</span>
          </button>
        ))}
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel className="p-5" data-testid="search-form">
          {!canWrite(s.c) ? <Note>{tx("Seu papel neste workspace é somente leitura.", "Your role in this workspace is read-only.")}</Note>
            : methods.find((m) => m.id === method)?.ok ? <SearchForm method={method} imageId={imageId} onDone={(r) => { setRunId(r.runId); setPaired(r.alsoRunIds?.length ? { main: r.runId, also: r.alsoRunIds } : null); }} />
            : <Note>{tx("Escolha um método disponível.", "Choose an available method.")}</Note>}
        </Panel>
        <Limits />
      </div>
      <Results runId={shownRun} also={paired && paired.main === shownRun ? paired.also : undefined} onPick={setRunId} />
    </div>
  );
}

function Budget() {
  const s = useStore(); const b = s.spend!;
  const pct = Math.min(100, (b.spent_usd / Math.max(0.01, b.budget_usd)) * 100);
  return (
    <div className="mt-3" data-testid="budget">
      <div className="flex justify-between text-[13px]"><span>{tx("Gasto com provedores no mês", "Provider spend this month")}</span><b>US$ {b.spent_usd.toFixed(2)} / {b.budget_usd.toFixed(2)}</b></div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-r-bg" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}><div className={cx("h-full rounded-full", pct >= 90 ? "bg-r-bad" : "bg-r-accent")} style={{ width: `${pct}%` }} /></div>
      <p className="mt-1 text-[11.5px] text-r-muted">{tx(`US$ ${b.measured_usd.toFixed(2)} informados pelo provedor · US$ ${b.estimated_usd.toFixed(2)} estimados pelo preço de tabela · ${b.cached_runs} varreduras vieram do cache.`, `US$ ${b.measured_usd.toFixed(2)} reported by the provider · US$ ${b.estimated_usd.toFixed(2)} estimated from list price · ${b.cached_runs} scans came from cache.`)}</p>
    </div>
  );
}

function Limits() {
  const s = useStore();
  const u = s.usage;
  return (
    <Panel className="p-5" data-testid="limits">
      <h2 className="serif text-[18px]">{tx("Consumo e limites", "Usage and limits")}</h2>
      <p className="mt-2 text-[13.5px]">{u ? tx(`${u.runs} de ${u.run_limit} varreduras usadas neste mês (${u.units} requisições ao provedor).`, `${u.runs} of ${u.run_limit} scans used this month (${u.units} provider requests).`) : "—"}</p>
      {s.spend && <Budget />}
      <ul className="mt-3 grid grid-cols-1 gap-2 text-[12.5px] text-r-muted">
        <li>• {tx("Imagem do catálogo: 1 requisição (detecção na web). Imagem avulsa ou por URL: 2 (web + logotipo). A mesma imagem não é cobrada de novo enquanto o resultado estiver em cache.", "Catalog image: 1 request (web detection). One-off or URL image: 2 (web + logo). The same image isn't charged again while its result is cached.")}</li>
        <li>• {tx("O Google só encontra páginas que ele indexou. Páginas privadas, que exigem login, ou publicadas há pouco podem não aparecer.", "Google only finds pages it has indexed. Private, login-only or recently published pages may not appear.")}</li>
        <li>• {tx("Até 50 resultados por busca. Ausência de resultados não significa que não haja uso indevido.", "Up to 50 results per search. No results does not mean there is no misuse.")}</li>
        <li>• {tx("Resultados são pistas para revisão humana, não conclusões.", "Results are leads for human review, not conclusions.")}</li>
      </ul>
    </Panel>
  );
}

/** Plain words for the failures of a search by image address. Anything else is shown as it came. */
function imageError(m: string): string {
  const code = /image fetch failed \((\d+)\)/.exec(m)?.[1];
  if (code === "403" || code === "401") return tx("O site recusou o acesso a esse endereço (erro " + code + "). Confira se é o endereço da foto, não o da página do produto. Se for, salve a foto e use \"Enviar imagem\".", "The site refused access to this address (error " + code + "). Check that it is the picture's address, not the product page's. If it is, save the picture and use \"Upload image\".");
  if (code === "404") return tx("Esse endereço não existe mais (erro 404).", "This address no longer exists (error 404).");
  if (code) return tx(`Não foi possível abrir a imagem nesse endereço (erro ${code}). Salve a foto e use "Enviar imagem".`, `Could not open the image at this address (error ${code}). Save the picture and use "Upload image".`);
  if (/not a supported image/.test(m)) return tx("Esse endereço é de uma página, não de uma foto. Clique com o botão direito na foto e escolha \"Copiar endereço da imagem\".", "This address is a page, not a picture. Right-click the picture and choose \"Copy image address\".");
  if (/image too large/.test(m)) return tx("A imagem passa de 8 MB.", "The image is over 8 MB.");
  if (/image url not allowed|invalid image url/.test(m)) return tx("Use um endereço público que comece com https://.", "Use a public address that starts with https://.");
  return m;
}

function SearchForm({ method, imageId, onDone }: { method: Method; imageId?: string; onDone: (r: DiscoverResult) => void }) {
  const s = useStore();
  const a = useAction();
  const assets = s.assets.filter((x) => !x.archived_at && s.images.some((i) => i.asset_id === x.id));
  const pre = imageId ? s.images.find((i) => i.id === imageId) : undefined;
  const [assetId, setAssetId] = useState(pre?.asset_id ?? assets[0]?.id ?? "");
  const [img, setImg] = useState(pre?.id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const lensOn = Boolean(s.c.providers.googleLens && s.settings.use_google_lens);
  // With Google Lens on, one search runs both engines on the same image unless the person picks one (Adriano, 28/12/2026).
  const [engine, setEngine] = useState<"both" | "google_vision" | "google_lens">("both");
  const eng = lensOn ? engine : "google_vision";
  const engines: ("google_vision" | "google_lens")[] = eng === "both" ? ["google_vision", "google_lens"] : [eng];
  const onChannels = CHANNEL_INFO.filter((c) => (s.settings.channels ?? []).includes(c.id));
  const [picked, setPicked] = useState<string[] | null>(null);
  const chosen = onChannels.filter((c) => (picked ?? onChannels.map((x) => x.id)).includes(c.id));
  // Full search (Adriano, 28/12/2026): the image goes through the image engines and, in the same click, the product's
  // words go through the marketplaces and ad sources. Everything lands in one list, ordered by similarity and risk.
  const [withChannels, setWithChannels] = useState(true);
  const [words, setWords] = useState<string | null>(null);
  const brandName = (s.settings.brand?.name || s.assets.find((x) => x.brand)?.brand || "").trim();
  const full = (method === "catalog" || method === "upload" || method === "image_url") && withChannels && chosen.length > 0;
  /** Catalog sweep: every product instead of the first ones by priority, and the same full search per product. */
  const [whole, setWhole] = useState(false);
  const fullBatch = method === "batch" && withChannels && chosen.length > 0;
  const scansImg = method === "catalog" || method === "batch" || method === "upload" || method === "image_url" ? engines.length : 1;
  const scans = method === "channels" ? chosen.length : scansImg + (full || fullBatch ? chosen.length : 0);
  const [url, setUrl] = useState(""); const [q, setQ] = useState("");
  useEffect(() => { if (pre) { setAssetId(pre.asset_id); setImg(pre.id); } }, [pre?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const imgs = s.images.filter((i) => i.asset_id === assetId);
  const assetName = (s.assets.find((x) => x.id === assetId)?.name ?? "").trim();
  // Brand + product name, without saying the brand twice when the product's name already starts with it.
  const autoWords = method !== "catalog" ? "" : brandName && !assetName.toLowerCase().startsWith(brandName.toLowerCase()) ? `${brandName} ${assetName}`.trim() : assetName;
  useEffect(() => { if (!imgs.some((i) => i.id === img)) setImg(imgs[0]?.id ?? ""); setWords(null); }, [assetId]); // eslint-disable-line react-hooks/exhaustive-deps
  const suggested = brandQueries({ ...s.settings.brand, name: s.settings.brand?.name || s.assets.find((x) => x.brand)?.brand || s.c.wsName || "" }, s.assets.filter((x) => !x.archived_at).slice(0, 6).map((x) => x.name), 10);
  const byImage = method === "catalog" || method === "batch" || method === "upload" || method === "image_url";
  const unitsBase = method === "keywords" || method === "brand" || method === "catalog" || method === "marketplace" || (byImage && eng === "google_lens") ? 1 : byImage && eng === "both" ? (method === "catalog" || method === "batch" ? 2 : 3) : 2;
  const units = method === "channels" ? chosen.length : unitsBase + (full || fullBatch ? chosen.length : 0);
  const [market, setMarket] = useState(s.settings.apify_marketplaces[0] ?? s.c.providers.apifyMarketplaces?.[0] ?? "");
  const [prog, setProg] = useState<{ done: number; total: number; found: number; fresh: number; errors: string[] } | null>(null);
  const queue = s.assets.filter((x) => !x.archived_at).sort((x, y) => (x.priority === "high" ? 0 : x.priority === "normal" ? 1 : 2) - (y.priority === "high" ? 0 : y.priority === "normal" ? 1 : 2) || (x.last_scanned_at ?? "").localeCompare(y.last_scanned_at ?? "")).map((x) => s.images.find((i) => i.asset_id === x.id)).filter((i): i is NonNullable<typeof i> => !!i).slice(0, whole ? 5000 : s.settings.images_per_scan);
  const ready = method === "channels" ? q.trim().length >= 2 && chosen.length > 0 : method === "batch" ? queue.length > 0 : method === "marketplace" ? q.trim().length >= 2 && Boolean(market) : method === "catalog" ? Boolean(img) : method === "upload" ? Boolean(file) : method === "image_url" ? /^https:\/\/\S+$/i.test(url.trim()) : q.trim().length >= 2;
  const over = s.usage ? s.usage.runs >= s.usage.run_limit : false;
  const batch = () => a.run(async () => {
    const st = { done: 0, total: queue.length, found: 0, fresh: 0, errors: [] as string[] }; setProg({ ...st });
    let last: DiscoverResult | null = null; const ids: string[] = [];
    for (const i of queue) {
      let stop = false; let first: DiscoverResult | null = null;
      for (const provider of engines) {
        try { const r = await s.c.client.post<DiscoverResult>("/api/rights/discover", { provider, assetImageId: i.id }); st.found += r.found; st.fresh += r.newCandidates; ids.push(r.runId); last = first ? { ...first, alsoRunIds: [r.runId] } : r; first = first ?? r; }
        catch (e) { const m = e instanceof Error ? e.message : String(e); st.errors.push(m); if (/budget|limit/i.test(m)) { stop = true; break; } }
      }
      if (stop) { st.done++; setProg({ ...st }); break; }
      if (fullBatch) {
        const name = (s.assets.find((x) => x.id === i.asset_id)?.name ?? "").trim();
        const w = (brandName && !name.toLowerCase().startsWith(brandName.toLowerCase()) ? `${brandName} ${name}` : name).trim().slice(0, 120);
        if (w.length >= 2) for (const c of chosen) {
          try { const r = await s.c.client.post<DiscoverResult>("/api/rights/discover", { provider: c.id, query: w, assetImageId: i.id }); st.found += r.found; st.fresh += r.newCandidates; ids.push(r.runId); }
          catch (e) { const m = e instanceof Error ? e.message : String(e); st.errors.push(`${c.label}: ${m}`); if (/budget|monthly/i.test(m)) { stop = true; break; } }
        }
        if (stop) { st.done++; setProg({ ...st }); break; }
      }
      st.done++; setProg({ ...st });
    }
    await s.refresh(); if (last && ids.length) onDone({ ...last, runId: ids[0], alsoRunIds: ids.slice(1) });
    a.setMsg(tx(`${st.done} produtos varridos · ${st.found} resultados · ${st.fresh} novos.`, `${st.done} products scanned · ${st.found} results · ${st.fresh} new.`));
  });
  // One paid search per chosen source, one after the other. A source that fails is reported by name and the others go on.
  const sweep = () => a.run(async () => {
    const st = { done: 0, total: chosen.length, found: 0, fresh: 0, errors: [] as string[] }; setProg({ ...st });
    const ok: DiscoverResult[] = [];
    for (const c of chosen) {
      try { const r = await s.c.client.post<DiscoverResult>("/api/rights/discover", { provider: c.id, query: q.trim() }); ok.push(r); st.found += r.found; st.fresh += r.newCandidates; }
      catch (e) { const m = e instanceof Error ? e.message : String(e); st.errors.push(`${c.label}: ${m}`); if (/budget|monthly/i.test(m)) { st.done++; setProg({ ...st }); break; } }
      st.done++; setProg({ ...st });
    }
    await s.refresh();
    if (ok.length) onDone({ ...ok[0], alsoRunIds: ok.slice(1).map((r) => r.runId) });
    if (!ok.length) throw new Error(st.errors.join(" · "));
    a.setMsg(tx(`${ok.length} de ${chosen.length} fontes responderam · ${st.found} resultados · ${st.fresh} novos.${st.errors.length ? ` Falharam: ${st.errors.join(" · ")}` : ""}`, `${ok.length} of ${chosen.length} sources answered · ${st.found} results · ${st.fresh} new.${st.errors.length ? ` Failed: ${st.errors.join(" · ")}` : ""}`));
  });
  const go = () => method === "channels" ? sweep() : method === "batch" ? batch() : a.run(async () => {
    let payload: Record<string, unknown>;
    if (method === "catalog") payload = { assetImageId: img };
    else if (method === "upload") {
      if (!file || !ACCEPT.includes(file.type) || file.size > MAX_IMAGE) throw new Error(tx("Use JPG, PNG ou WebP de até 10 MB.", "Use JPG, PNG or WebP up to 10 MB."));
      payload = { uploadPath: await s.c.client.upload("rights", file, extOf(file)) };
    } else if (method === "image_url") payload = { imageUrl: url.trim() };
    else if (method === "marketplace") payload = { provider: "apify", query: q.trim(), marketplace: market };
    else if (method === "brand") payload = { provider: "web_search", query: q.trim() };
    else payload = { provider: "mercadolivre", query: q.trim() };
    let r: DiscoverResult; let lensError = "";
    if (!payload.provider) {
      // Image search: one call per engine on the same image. If the second fails, the first one's results stay.
      try { r = await s.c.client.post<DiscoverResult>("/api/rights/discover", { ...payload, provider: engines[0] }); }
      catch (e) { throw new Error(imageError(e instanceof Error ? e.message : String(e))); }
      if (engines[1]) {
        try { const r2 = await s.c.client.post<DiscoverResult>("/api/rights/discover", { ...payload, provider: engines[1], ...(r.refPath && !payload.assetImageId ? { refUploadPath: r.refPath } : {}) }); r = { ...r, alsoRunIds: [r2.runId], found: r.found + r2.found, newCandidates: r.newCandidates + r2.newCandidates, seenAgain: r.seenAgain + r2.seenAgain, cached: Boolean(r.cached && r2.cached) }; }
        catch (e) { lensError = imageError(e instanceof Error ? e.message : String(e)); }
      }
    } else r = await s.c.client.post<DiscoverResult>("/api/rights/discover", payload);
    const chErrors: string[] = []; let chDone = 0; let usedWords = "";
    if (full) {
      // Words: what the person typed; else brand + product name (catalog); else what Google Vision sees in the picture.
      // For a one-off picture the words come from the picture itself. The company's brand is added only when Google
      // sees that brand in it: a picture of another brand must not be searched under this company's name.
      const guess = (r.summary?.bestGuess?.[0] ?? "").trim();
      const seenInPicture = [guess, ...(r.summary?.entities ?? []).map((e) => e.description)].join(" ").toLowerCase();
      const fromPicture = brandName && seenInPicture.includes(brandName.toLowerCase()) && !guess.toLowerCase().includes(brandName.toLowerCase()) ? `${brandName} ${guess}` : guess;
      usedWords = ((words ?? autoWords).trim() || fromPicture.trim()).slice(0, 120);
      if (usedWords.length >= 2) for (const c of chosen) {
        try { const rc = await s.c.client.post<DiscoverResult>("/api/rights/discover", { provider: c.id, query: usedWords, ...(payload.assetImageId ? { assetImageId: payload.assetImageId } : r.refPath ? { refUploadPath: r.refPath } : {}) }); chDone++; r = { ...r, alsoRunIds: [...(r.alsoRunIds ?? []), rc.runId], found: r.found + rc.found, newCandidates: r.newCandidates + rc.newCandidates, seenAgain: r.seenAgain + rc.seenAgain, cached: Boolean(r.cached && rc.cached) }; }
        catch (e) { const m = e instanceof Error ? e.message : String(e); chErrors.push(`${c.label}: ${m}`); if (/budget|monthly/i.test(m)) break; }
      }
    }
    await s.refresh();
    onDone(r);
    const lo = r.summary?.leftOutSimilar ?? 0;
    a.setMsg(tx(`${r.found} resultados · ${r.newCandidates} novos · ${r.seenAgain} já conhecidos${lo ? ` · ${lo} só parecidos não foram para a fila` : ""}${r.cached ? " · do cache, sem custo" : ""}.${lensError ? ` O Google Lens falhou: ${lensError}` : ""}${full ? (usedWords.length >= 2 ? ` Marketplaces e anúncios: ${chDone} de ${chosen.length} fontes responderam para "${usedWords}".${chErrors.length ? ` Falharam: ${chErrors.join(" · ")}` : ""}` : " Marketplaces e anúncios não rodaram: faltaram as palavras do produto.") : ""}`, `${r.found} results · ${r.newCandidates} new · ${r.seenAgain} already known${lo ? ` · ${lo} merely similar were not queued` : ""}${r.cached ? " · from cache, no cost" : ""}.${lensError ? ` Google Lens failed: ${lensError}` : ""}${full ? (usedWords.length >= 2 ? ` Marketplaces and ads: ${chDone} of ${chosen.length} sources answered for "${usedWords}".${chErrors.length ? ` Failed: ${chErrors.join(" · ")}` : ""}` : " Marketplaces and ads did not run: the product's words were missing.") : ""}`));
  });
  return (
    <div>
      {lensOn && byImage && (
        <label className="mb-4 block"><span className="mb-1.5 block text-[12.5px] text-r-muted">{tx("Buscar com", "Search with")}</span>
          <select className={field} value={eng} onChange={(e) => setEngine(e.target.value === "google_lens" ? "google_lens" : e.target.value === "google_vision" ? "google_vision" : "both")} data-testid="pick-engine">
            <option value="both">{tx("Os dois: Google Vision + Google Lens (cerca de US$ 0,01 por imagem, conta 2 varreduras)", "Both: Google Vision + Google Lens (about US$ 0.01 per image, counts 2 scans)")}</option>
            <option value="google_vision">{tx("Só Google Vision", "Google Vision only")}</option>
            <option value="google_lens">{tx("Só Google Lens (cerca de US$ 0,003 por imagem, JPG ou PNG)", "Google Lens only (about US$ 0.003 per image, JPG or PNG)")}</option>
          </select></label>
      )}
      {method === "catalog" && (!assets.length
        ? <Empty icon="shield" title={tx("Nenhum ativo com imagem", "No asset with images")} action={<a className={btn.line} href={`${base(s.c.ws)}/ativos`}>{tx("Ir para ativos", "Go to assets")}</a>}>{tx("Cadastre um ativo e envie ao menos uma imagem oficial.", "Add an asset and upload at least one official image.")}</Empty>
        : <>
          <label className="block"><span className="mb-1.5 block text-[12.5px] text-r-muted">{tx("Ativo", "Asset")}</span>
            <select className={field} value={assetId} onChange={(e) => setAssetId(e.target.value)} data-testid="pick-asset">{assets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <p className="mb-1.5 mt-4 text-[12.5px] text-r-muted">{tx("Imagem de referência", "Reference image")}</p>
          <div className="flex flex-wrap gap-2">
            {imgs.map((i) => (
              <button key={i.id} onClick={() => setImg(i.id)} aria-pressed={img === i.id} className={cx("overflow-hidden rounded-xl border-2", img === i.id ? "border-r-accent" : "border-transparent opacity-70 hover:opacity-100")} data-testid="pick-image">
                <Img load={assetImage(s.c, i)} k={i.id} className="h-20 w-20" />
              </button>
            ))}
          </div>
        </>)}
      {method === "batch" && <div data-testid="batch">
        <p className="text-[13.5px]">{queue.length ? tx(`Vai varrer ${queue.length} produtos (prioridade alta primeiro, depois os varridos há mais tempo). Resultados em cache não são cobrados de novo.`, `Will scan ${queue.length} products (high priority first, then the least recently scanned). Cached results are not charged again.`) : tx("Nenhum produto com imagem oficial.", "No product with an official image.")}</p>
        <label className="mt-3 flex items-center gap-2 text-[13.5px]"><input type="checkbox" className="accent-r-accent" checked={whole} onChange={(e) => setWhole(e.target.checked)} data-testid="batch-whole" />{tx(`Catálogo inteiro (${s.assets.filter((x) => !x.archived_at && s.images.some((i) => i.asset_id === x.id)).length} produtos), não só os ${s.settings.images_per_scan} primeiros`, `Whole catalog (${s.assets.filter((x) => !x.archived_at && s.images.some((i) => i.asset_id === x.id)).length} products), not only the first ${s.settings.images_per_scan}`)}</label>
        {prog && <div className="mt-3"><div className="h-2 overflow-hidden rounded-full bg-r-bg" role="progressbar" aria-valuemin={0} aria-valuemax={prog.total} aria-valuenow={prog.done}><div className="h-full bg-r-accent" style={{ width: `${(prog.done / Math.max(1, prog.total)) * 100}%` }} /></div>
          <p className="mt-1 text-[12.5px] text-r-muted">{prog.done}/{prog.total} · {prog.found} {tx("resultados", "results")} · {prog.fresh} {tx("novos", "new")}{prog.errors.length ? ` · ${prog.errors.length} ${tx("erros", "errors")}: ${prog.errors[prog.errors.length - 1]}` : ""}</p></div>}
      </div>}
      {method === "marketplace" && <div className="grid grid-cols-1 gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
        <label className="block"><span className="mb-1.5 block text-[12.5px] text-r-muted">{tx("Marketplace", "Marketplace")}</span><select className={field} value={market} onChange={(e) => setMarket(e.target.value)}>{(s.c.providers.apifyMarketplaces ?? []).map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
        <label className="block"><span className="mb-1.5 block text-[12.5px] text-r-muted">{tx("Palavras-chave", "Keywords")}</span><input className={field} placeholder={tx("Ex.: nome da marca + produto", "e.g. brand name + product")} value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>}
      {method === "upload" && (
        <label className="grid cursor-pointer place-items-center rounded-2xl border border-dashed border-r-line px-4 py-10 text-center text-[14px] text-r-muted hover:border-r-accent">
          <span><Icon name="upload" size={22} className="mx-auto mb-2" />{file ? file.name : tx("Escolha uma imagem (JPG, PNG ou WebP, até 10 MB)", "Choose an image (JPG, PNG or WebP, up to 10 MB)")}</span>
          <input type="file" accept={ACCEPT} className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} data-testid="discover-file" />
        </label>
      )}
      {method === "image_url" && <label className="block"><span className="mb-1.5 block text-[12.5px] text-r-muted">{tx("Endereço da imagem", "Image address")}</span><input className={field} placeholder="https://…/imagem.jpg" value={url} onChange={(e) => setUrl(e.target.value)} data-testid="discover-url" />
        <span className="mt-1.5 block text-[12.5px] text-r-muted">{tx("Cole o endereço da foto em si, não o da página do produto: clique com o botão direito na foto e escolha \"Copiar endereço da imagem\". Se o site recusar o acesso, salve a foto e use \"Enviar imagem\".", "Paste the address of the picture itself, not of the product page: right-click the picture and choose \"Copy image address\". If the site refuses access, save the picture and use \"Upload image\".")}</span></label>}
      {method === "brand" && <div data-testid="brand-search">
        <label className="block"><span className="mb-1.5 block text-[12.5px] text-r-muted">{tx("O que buscar na web", "What to search on the web")}</span><input className={field} placeholder={tx("Ex.: minha marca outlet", "e.g. my brand outlet")} value={q} onChange={(e) => setQ(e.target.value)} data-testid="web-query" /></label>
        {suggested.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{suggested.map((x) => <button key={x} type="button" onClick={() => setQ(x)} className="rounded-full border border-r-line px-2.5 py-1 text-[12.5px] text-r-muted hover:border-r-accent/60 hover:text-r-text" data-testid="web-suggestion">{x}</button>)}</div>}
        <p className="mt-2 text-[12.5px] text-r-muted">{tx("Sugestões montadas com o nome da marca e dos produtos do catálogo. Cada busca é uma requisição paga ao provedor; se ela falhar, aparece como erro, nunca como “nada encontrado”.", "Suggestions built from the brand name and the catalog's product names. Each search is one paid request to the provider; if it fails it shows as an error, never as “nothing found”.")}</p>
      </div>}
      {method === "channels" && <div data-testid="channels-search">
        <label className="block"><span className="mb-1.5 block text-[12.5px] text-r-muted">{tx("O que buscar", "What to search for")}</span><input className={field} placeholder={tx("Ex.: nome da marca + produto", "e.g. brand name + product")} value={q} onChange={(e) => setQ(e.target.value)} data-testid="channels-query" /></label>
        {suggested.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{suggested.map((x) => x.replace(/\s+-site:\S+/g, "").trim()).filter((x, i, l) => x && l.indexOf(x) === i).map((x) => <button key={x} type="button" onClick={() => setQ(x)} className="rounded-full border border-r-line px-2.5 py-1 text-[12.5px] text-r-muted hover:border-r-accent/60 hover:text-r-text" data-testid="channels-suggestion">{x}</button>)}</div>}
        <p className="mb-1.5 mt-4 text-[12.5px] text-r-muted">{tx("Onde buscar", "Where to search")}</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">{onChannels.map((c) => <label key={c.id} className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-r-accent" checked={chosen.some((x) => x.id === c.id)} onChange={(e) => setPicked(e.target.checked ? [...chosen.map((x) => x.id), c.id] : chosen.map((x) => x.id).filter((x) => x !== c.id))} data-testid={`pick-channel-${c.id}`} />{c.label}{c.viaGoogle ? <span className="text-r-muted">{tx(" (pelo Google)", " (through Google)")}</span> : null}</label>)}</div>
        <p className="mt-2 text-[12.5px] text-r-muted">{tx(`Cada fonte marcada é uma busca paga (cerca de US$ ${chosen.reduce((n, c) => n + c.estUsd, 0).toFixed(3)} no total). As marcadas "pelo Google" enxergam só o que o Google indexou naquele site. Fonte que falhar aparece como erro, nunca como "nada encontrado".`, `Each checked source is one paid search (about US$ ${chosen.reduce((n, c) => n + c.estUsd, 0).toFixed(3)} in total). Those marked "through Google" only see what Google indexed on that site. A source that fails shows as an error, never as "nothing found".`)}</p>
      </div>}
      {method === "keywords" && <label className="block"><span className="mb-1.5 block text-[12.5px] text-r-muted">{tx("Palavras-chave", "Keywords")}</span><input className={field} placeholder={tx("Ex.: bolsa linha verão", "e.g. summer line bag")} value={q} onChange={(e) => setQ(e.target.value)} data-testid="ml-query" /></label>}
      {(method === "catalog" || method === "batch" || method === "upload" || method === "image_url") && onChannels.length > 0 && (
        <div className="mt-5 rounded-xl border border-r-line bg-r-bg/50 p-3" data-testid="full-search">
          <label className="flex items-center gap-2 text-[13.5px] font-medium"><input type="checkbox" className="accent-r-accent" checked={withChannels} onChange={(e) => setWithChannels(e.target.checked)} data-testid="full-toggle" />{tx("Buscar também em marketplaces e anúncios, pelo nome do produto", "Also search marketplaces and ads, by the product's name")}</label>
          {withChannels && <>
            {method === "batch" ? <p className="mt-2 text-[12.5px] text-r-muted">{tx("Para cada produto, as palavras são a marca mais o nome do produto.", "For each product, the words are the brand plus the product's name.")}</p> : <label className="mt-3 block"><span className="mb-1.5 block text-[12.5px] text-r-muted">{tx("Palavras do produto", "Product words")}</span><input className={field} placeholder={method === "catalog" ? "" : tx("Em branco: uso o que o Google Vision reconhecer na foto", "Blank: I use what Google Vision recognises in the picture")} value={words ?? autoWords} onChange={(e) => setWords(e.target.value)} data-testid="full-words" /></label>}
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">{onChannels.map((c) => <label key={c.id} className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-r-accent" checked={chosen.some((x) => x.id === c.id)} onChange={(e) => setPicked(e.target.checked ? [...chosen.map((x) => x.id), c.id] : chosen.map((x) => x.id).filter((x) => x !== c.id))} />{c.label}{c.viaGoogle ? <span className="text-r-muted">{tx(" (pelo Google)", " (through Google)")}</span> : null}</label>)}</div>
            <p className="mt-2 text-[12.5px] text-r-muted">{tx(`Cada fonte marcada é uma busca paga a mais${method === "batch" ? " por produto" : ""} (cerca de US$ ${chosen.reduce((n, c) => n + c.estUsd, 0).toFixed(3)}${method === "batch" ? `, ou US$ ${(queue.length * (chosen.reduce((n, c) => n + c.estUsd, 0) + 0.0065)).toFixed(2)} para os ${queue.length} produtos com imagem` : ""}). Os resultados de todas as fontes aparecem juntos, do mais parecido e arriscado para o menos.`, `Each checked source is one more paid search (about US$ ${chosen.reduce((n, c) => n + c.estUsd, 0).toFixed(3)}). Results from every source show together, from most similar and risky to least.`)}</p>
          </>}
        </div>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-r-line pt-4">
        <button className={btn.primary} disabled={a.busy || !ready || over} onClick={go} data-testid="run-search">{a.busy ? tx("Buscando…", "Searching…") : <><Icon name="scan" size={16} /> {tx("Buscar", "Search")}</>}</button>
        <span className="text-[12.5px] text-r-muted">{over ? tx("Limite mensal atingido.", "Monthly limit reached.") : tx(`Usa ${units} ${units === 1 ? "requisição" : "requisições"} do provedor e ${scans} ${scans === 1 ? "varredura" : "varreduras"} do limite mensal${method === "batch" ? " por produto" : ""}.`, `Uses ${units} provider ${units === 1 ? "request" : "requests"} and ${scans} ${scans === 1 ? "scan" : "scans"} from the monthly limit${method === "batch" ? " per product" : ""}.`)}</span>
      </div>
      {(a.err || a.msg) && <div className="mt-3"><Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note></div>}
    </div>
  );
}

type View = "grid" | "list";
function Results({ runId, also, onPick }: { runId: string | null; also?: string[]; onPick: (id: string) => void }) {
  const s = useStore();
  const rows = useEnriched();
  const [view, setView] = useState<View>("grid");
  const [type, setType] = useState("all"); const [status, setStatus] = useState("all");
  const runs = s.runs.filter((r) => r.source_kind !== "logo_check");
  const run = runs.find((r) => r.id === runId);
  // Same similarity cut as the review queue: it starts at the brand's level and can be tried per search.
  const [cut, setCut] = useState<number | null>(null); const [below, setBelow] = useState(false);
  const min = cut ?? s.settings.min_similarity ?? SIM_MIN;
  const cutAct = useAction();
  const saveCut = () => cutAct.run(async () => { const { updated_at: _u, ...row } = s.settings; void _u; await s.c.client.upsert("rights_settings", { ...row, min_similarity: min }, "workspace_id"); await s.refresh(); setCut(null); }, tx("Corte salvo como padrão desta marca", "Cut saved as this brand's default"));
  // "My image is always my image" (Adriano, 28/12/2026): each result is shown beside, and measured against, the image
  // its search was about, not whichever catalog image happens to look closest.
  const runById = useMemo(() => new Map(runs.map((r) => [r.id, r])), [runs]);
  const refOf = (r: Enriched): { key: string; load: () => Promise<Blob> } | null => {
    const rn = runById.get(r.f.discovery_run_id ?? "");
    const up = typeof rn?.summary?.upload_path === "string" ? rn.summary.upload_path : null;
    if (up) return { key: `u:${up}`, load: uploadImage(s.c, up) };
    const img = s.images.find((i) => i.id === (rn?.asset_image_id ?? r.f.asset_image_id));
    return img ? { key: `a:${img.id}`, load: assetImage(s.c, img) } : null;
  };
  const shown = useMemo(() => rows.filter((r) => r.f.discovery_run_id === runId || (!!also && !!r.f.discovery_run_id && also.includes(r.f.discovery_run_id))), [rows, runId, also]);
  const bits = useRefBits(useMemo(() => { const m = new Map<string, { key: string; load: () => Promise<Blob> }>(); for (const r of shown) { const x = refOf(r); if (x) m.set(x.key, x); } return [...m.values()]; }, [shown])); // eslint-disable-line react-hooks/exhaustive-deps
  const measured = shown.map((r) => { const x = refOf(r); if (!x) return r; const b = bits.get(x.key); const d = b && r.f.pdq ? bitDistance(b, r.f.pdq) : null; return { ...r, ref: x, sim: similarityPct(d) }; });
  const inRun = useMemo(() => measured.filter((r) => (type === "all" || r.cls === type) && (status === "all" || r.f.status === status)), [measured.map((r) => `${r.f.id}:${r.sim}`).join(","), type, status]); // eslint-disable-line react-hooks/exhaustive-deps
  // One list for every source, most similar first; without a measured similarity, the riskiest first.
  const list = useMemo(() => inRun.filter((r) => below || passesCut({ sim: r.sim, match_type: r.f.match_type }, min)).sort((x, y) => (y.sim ?? -1) - (x.sim ?? -1) || y.risk.score - x.risk.score), [inRun, below, min]);
  const pending = useMeasure(useMemo(() => inRun.map((r) => r.f), [inRun]));
  const hidden = inRun.length - inRun.filter((r) => passesCut({ sim: r.sim, match_type: r.f.match_type }, min)).length;
  if (!runs.length) return null;
  return (
    <section className="mt-8" data-testid="results">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 max-w-full"><h2 className="serif text-[23px]">{tx("Resultados", "Results")}</h2>
          <label className="mt-1 flex min-w-0 flex-wrap items-center gap-2 text-[13px] text-r-muted">{tx("Varredura:", "Scan:")}
            <select className="min-w-0 max-w-full rounded-lg border border-r-line bg-r-bg px-2 py-1 text-r-text" value={runId ?? ""} onChange={(e) => onPick(e.target.value)} data-testid="pick-run">
              {runs.map((r) => <option key={r.id} value={r.id}>{fmtDate(r.started_at, true)} · {sourceLabel(r.provider)} · {r.status === "error" ? tx("erro", "error") : `${r.results} ${tx("resultados", "results")}`}</option>)}
            </select></label></div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="h-9 rounded-xl border border-r-line bg-r-bg px-2 text-[13px]" value={type} onChange={(e) => setType(e.target.value)} aria-label={tx("Tipo de correspondência", "Match type")}>
            <option value="all">{tx("Todos os tipos", "All types")}</option>{(Object.keys(CLS) as (keyof typeof CLS)[]).map((k) => <option key={k} value={k}>{CLS[k].label()}</option>)}</select>
          <select className="h-9 rounded-xl border border-r-line bg-r-bg px-2 text-[13px]" value={status} onChange={(e) => setStatus(e.target.value)} aria-label={tx("Status de revisão", "Review status")}>
            <option value="all">{tx("Todos os status", "All statuses")}</option>{Object.keys(STATUS).map((k) => <option key={k} value={k}>{STATUS[k].label()}</option>)}</select>
          <Seg label={tx("Visualização", "View")} value={view} onChange={setView} options={[["grid", tx("Grade", "Grid"), "grid"], ["list", tx("Lista", "List"), "list"]]} />
        </div>
      </div>
      {run && <RunSummary run={run} />}
      {also && also.length > 0 && <p className="mt-2 text-[13px] text-r-muted" data-testid="paired-run">{tx("Mostrando junto as outras buscas feitas no mesmo clique: ", "Also showing the other searches made in the same click: ")}{runs.filter((r) => also.includes(r.id)).map((r) => `${sourceLabel(r.provider)} (${r.status === "error" ? tx("erro", "error") : r.results})`).join(" · ")}</p>}
      {inRun.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-r-line bg-r-surface px-4 py-2.5" data-testid="dsim-cut">
          <label htmlFor="dsim-range" className="text-[13.5px] font-medium">{tx("Semelhança mínima da imagem", "Minimum image similarity")}</label>
          <input id="dsim-range" type="range" min={SIM_MIN} max={SIM_MAX} step={1} value={min} onChange={(e) => { setCut(Number(e.target.value)); setBelow(false); }} className="h-2 min-w-[160px] flex-1 accent-r-accent sm:max-w-[320px]" data-testid="dsim-range" />
          <b className="w-12 text-[15px] tabular-nums" data-testid="dsim-value">{min}%</b>
          <span className="text-[12.5px] text-r-muted">{simBand(min) === "same" ? tx("só o que é praticamente a mesma imagem", "only what is practically the same image") : simBand(min) === "edited" ? tx("mesma imagem e possíveis edições", "same image and possible edits") : tx("inclui imagens só parecidas", "includes merely similar images")}</span>
          <span className="text-[12.5px] text-r-muted" data-testid="dsim-hidden">{hidden > 0 ? (below ? tx(`mostrando também ${hidden} abaixo do corte`, `also showing ${hidden} below the cut`) : tx(`${hidden} de ${inRun.length} abaixo do corte, ocultos`, `${hidden} of ${inRun.length} below the cut, hidden`)) : tx("nada abaixo do corte", "nothing below the cut")}</span>
          {pending > 0 && <span className="text-[12.5px] text-r-muted" data-testid="dsim-pending">{tx(`medindo ${pending} imagens…`, `measuring ${pending} images…`)}</span>}
          {hidden > 0 && <button className="text-[12.5px] font-medium text-r-link hover:underline" onClick={() => setBelow(!below)} data-testid="dsim-show">{below ? tx("Ocultar", "Hide") : tx("Mostrar", "Show")}</button>}
          {cut !== null && cut !== s.settings.min_similarity && (s.c.role === "owner" || s.c.role === "admin") && <button className={btn.ghost} disabled={cutAct.busy} onClick={saveCut} data-testid="dsim-save">{tx("Salvar como padrão", "Save as default")}</button>}
          {cutAct.msg && <span className="text-[12.5px] text-r-good">{cutAct.msg}</span>}
        </div>
      )}
      {!list.length ? <Panel className="mt-4"><Empty icon="search" title={hidden > 0 ? tx(`Nenhum resultado com ${min}% ou mais de semelhança`, `No results at ${min}% similarity or more`) : tx("Nenhum resultado com estes filtros", "No results with these filters")}>{hidden > 0 ? tx(`${hidden} resultados ficaram abaixo do corte. Baixe o nível ou clique em Mostrar para vê-los.`, `${hidden} results fell below the cut. Lower the level or click Show to see them.`) : run?.status === "error" ? run.error : run && (run.summary as { seenAgain?: number }).seenAgain ? tx("Os resultados desta varredura já estavam na sua fila (marcados como encontrados novamente).", "This scan's results were already in your queue (marked as found again).") : undefined}</Empty></Panel>
        : view === "grid" ? <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map((r) => <ResultCard key={r.f.id} r={r} />)}</ul>
        : <Panel className="mt-4"><ul className="divide-y divide-r-line">{list.map((r) => <ResultLine key={r.f.id} r={r} />)}</ul></Panel>}
    </section>
  );
}

function RunSummary({ run }: { run: Run }) {
  const sm = run.summary as { entities?: { description: string; score: number }[]; bestGuess?: string[]; logos?: { description: string; score: number }[]; counts?: { pages: number; full: number; partial: number; similar: number }; leftOutSimilar?: number };
  if (run.provider !== "google_vision" || !sm.counts) return <ul className="mt-3"><RunRow r={run} /></ul>;
  return (
    <Panel className="mt-4 grid grid-cols-1 gap-4 p-4 text-[13px] md:grid-cols-3" data-testid="run-summary">
      <Fact title={tx("O que o Google Vision encontrou", "What Google Vision found")}>
        {tx(`${sm.counts.pages} páginas · ${sm.counts.full} imagens completas · ${sm.counts.partial} parciais · ${sm.counts.similar} semelhantes${sm.leftOutSimilar ? ` (${sm.leftOutSimilar} não foram para a revisão: busca só de cópias)` : ""}`, `${sm.counts.pages} pages · ${sm.counts.full} full images · ${sm.counts.partial} partial · ${sm.counts.similar} similar`)}
      </Fact>
      <Fact title={tx("Entidades e melhor palpite", "Entities and best guess")}>
        {[...(sm.bestGuess ?? []), ...(sm.entities ?? []).map((e) => e.description)].slice(0, 8).join(" · ") || "—"}
      </Fact>
      <Fact title={tx("Logotipos na imagem de referência", "Logos in the reference image")}>
        {sm.logos?.length ? sm.logos.map((l) => `${l.description} (${l.score.toFixed(2)})`).join(", ") : tx("Nenhum reconhecido", "None recognised")}
      </Fact>
    </Panel>
  );
}
const Fact = ({ title, children }: { title: string; children: ReactNode }) => <div className="min-w-0"><p className="text-[11.5px] uppercase tracking-[0.1em] text-r-muted">{title}</p><p className="mt-1 break-words text-r-text">{children}</p></div>;

function RefImg({ r, className }: { r: Enriched & { ref?: { key: string; load: () => Promise<Blob> } }; className?: string }) {
  const s = useStore();
  if (r.ref) return <Img load={r.ref.load} k={r.ref.key} className={className} />;
  const img = s.images.find((i) => i.id === r.evidence.originalId);
  if (!img && r.uploadRef) return <Img load={uploadImage(s.c, r.uploadRef)} k={r.uploadRef} className={className} />;
  return img ? <Img load={assetImage(s.c, img)} k={img.id} className={className} /> : <span className={cx("grid place-items-center bg-r-elev text-center text-[11px] text-r-muted", className)}>{tx("Sem referência", "No reference")}</span>;
}

const SimBadge = ({ sim }: { sim: number | null }) => <span data-testid="card-sim"><Badge tone={sim == null ? "muted" : sim >= 88 ? "bad" : sim >= 75 ? "warn" : "muted"} title={tx("Semelhança entre a imagem encontrada e a mais próxima do seu catálogo. Não é probabilidade de infração.", "Similarity between the found image and the closest one in your catalog. Not a probability of infringement.")}>{sim == null ? tx("Semelhança: sem medida", "Similarity: not measured") : tx(`Semelhança ${sim}%`, `Similarity ${sim}%`)}</Badge></span>;

function ResultCard({ r }: { r: Enriched & { ref?: { key: string; load: () => Promise<Blob> } } }) {
  const s = useStore();
  const f = r.f;
  return (
    <li className="overflow-hidden rounded-2xl border border-r-line bg-r-surface" data-testid="result-card">
      <div className="grid grid-cols-2 gap-px bg-r-line">
        <figure className="bg-r-bg"><RefImg r={r} className="aspect-square w-full" /><figcaption className="px-2 py-1 text-[11px] text-r-muted">{r.uploadRef ? tx("Imagem enviada", "Uploaded image") : tx("Sua imagem", "Your image")}</figcaption></figure>
        <figure className="bg-r-bg"><FindingImg f={f} className="aspect-square w-full" /><figcaption className="px-2 py-1 text-[11px] text-r-muted">{tx("Encontrada", "Found")}</figcaption></figure>
      </div>
      <div className="p-3.5">
        <div className="flex flex-wrap gap-1.5"><Badge tone={CLS[r.cls].tone}>{CLS[r.cls].label()}</Badge><SimBadge sim={r.sim} /><Badge tone={STATUS[f.status]?.tone}>{STATUS[f.status]?.label() ?? f.status}</Badge></div>
        <b className="mt-2 block truncate text-[14px] font-medium">{f.title || f.domain || tx("Sem título", "Untitled")}</b>
        {f.url && <ExtLink href={f.url} className="max-w-full text-[12.5px]">{f.domain ?? f.url}</ExtLink>}
        <p className="mt-1 text-[12px] text-r-muted">{[f.seller, f.price != null ? money(f.price, f.currency) : null, fmtDate(f.created_at)].filter(Boolean).join(" · ")}</p>
        <a href={`${base(s.c.ws)}/revisao/${f.id}`} className={cx(btn.line, "mt-3 w-full")}>{tx("Revisar", "Review")}</a>
      </div>
    </li>
  );
}
function ResultLine({ r }: { r: Enriched & { ref?: { key: string; load: () => Promise<Blob> } } }) {
  const s = useStore();
  const f = r.f;
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <RefImg r={r} className="h-12 w-12 shrink-0 rounded-lg" /><Icon name="arrowRight" size={14} className="text-r-muted" /><FindingImg f={f} className="h-12 w-12 shrink-0 rounded-lg" />
      <span className="min-w-0 flex-1 basis-[200px]"><b className="block truncate text-[14px] font-medium">{f.title || f.domain || f.url}</b>
        {f.url && <ExtLink href={f.url} className="max-w-full text-[12.5px]">{f.url}</ExtLink>}</span>
      <Badge tone={CLS[r.cls].tone}>{CLS[r.cls].label()}</Badge><SimBadge sim={r.sim} /><Badge tone={STATUS[f.status]?.tone}>{STATUS[f.status]?.label() ?? f.status}</Badge>
      <a href={`${base(s.c.ws)}/revisao/${f.id}`} className={btn.ghost}>{tx("Revisar", "Review")} <Icon name="chevronRight" size={15} /></a>
    </li>
  );
}
