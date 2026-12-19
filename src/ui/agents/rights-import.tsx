// Catalog import from the brand's own public store + monitoring coverage of the catalog.
// The server lists products (Shopify / WooCommerce / sitemap JSON-LD / page) and copies each image into the
// workspace's private folder; the browser computes the PDQ fingerprint and records the asset, as with uploads.
import { useEffect, useRef, useState } from "react";
import { emptyReason } from "../../agents/rights-queue";
import { hashImage, tx } from "../../agents/client";
import { Icon } from "../icons";
import { cx } from "../ui";
import { Badge, base, btn, canWrite, field, fmtDate, money, Note, Panel, useAction, useStore, type Asset } from "./rights-shared";

interface Item { name: string; sku?: string; description?: string; price?: number; currency?: string; url?: string; images: string[]; category?: string; brand?: string }
interface Listing { method: string; items: Item[]; logo?: string; brand?: string; notes: string[] }
const METHOD: Record<string, string> = { shopify: "Shopify", woocommerce: "WooCommerce", sitemap: tx("mapa do site (dados estruturados)", "sitemap (structured data)"), page: tx("página informada", "the page you gave"), none: "—" };

const EMPTY: Record<string, () => string> = {
  blocked: () => tx("O site recusou a leitura automática (muitas marcas grandes bloqueiam robôs).", "The site refused automated reading (many large brands block robots)."),
  unreachable: () => tx("O site não respondeu a tempo.", "The site did not answer in time."),
  robots: () => tx("As regras do site não permitem a leitura automática das páginas de produto.", "The site's rules do not allow automated reading of product pages."),
  no_sitemap: () => tx("O site não publica um mapa de produtos que o Ivo consiga ler.", "The site does not publish a product map Ivo can read."),
  unknown: () => tx("As páginas não trazem os dados de produto em um formato que o Ivo consiga ler.", "The pages do not carry product data in a format Ivo can read."),
};

export function Coverage() {
  const s = useStore();
  const live = s.assets.filter((a) => !a.archived_at);
  const withImg = live.filter((a) => s.images.some((i) => i.asset_id === a.id));
  const high = live.filter((a) => a.priority === "high").length;
  const scanned = live.filter((a) => a.last_scanned_at && Date.now() - new Date(a.last_scanned_at).getTime() < 30 * 864e5).length;
  const cell = (n: number | string, l: string) => <div className="min-w-0"><b className="block text-[24px] font-medium tracking-[-0.02em]">{n}</b><span className="text-[12.5px] text-r-muted">{l}</span></div>;
  return (
    <Panel className="mt-5 grid grid-cols-2 gap-4 p-5 sm:grid-cols-4" data-testid="coverage">
      {cell(live.length, tx("ativos no catálogo", "assets in catalog"))}
      {cell(withImg.length, tx("com imagem oficial (monitoráveis)", "with an official image (monitorable)"))}
      {cell(high, tx("marcados como alta prioridade", "marked high priority"))}
      {cell(live.length ? `${scanned}/${withImg.length}` : "—", tx("varridos nos últimos 30 dias", "scanned in the last 30 days"))}
    </Panel>
  );
}

type Prog = { done: number; total: number; failed: number };
/** Imports products one by one: the asset, then up to three images, each fingerprinted here in the browser. */
export async function importItems(s: ReturnType<typeof useStore>, list: Listing, items: Item[], onProg: (p: Prog) => void): Promise<Prog> {
  let done = 0, failed = 0; onProg({ done, total: items.length, failed });
  for (const it of items) {
    try {
      const asset = await s.c.client.insert<Asset>("rights_assets", {
        name: it.name.slice(0, 160), kind: "product", sku: it.sku?.slice(0, 80) ?? null, category: it.category?.slice(0, 80) ?? null, brand: (it.brand ?? list.brand)?.slice(0, 80) ?? null,
        description: it.description?.slice(0, 2000) ?? null, official_price: it.price ?? null, currency: (it.currency ?? "BRL").slice(0, 3).toUpperCase(), source_url: it.url ?? null, official_url: it.url ?? null,
      });
      for (const img of it.images.slice(0, 3)) {
        const got = await s.c.client.post<{ path: string; sha256: string }>("/api/rights/catalog", { imageUrl: img });
        const blob = await s.c.client.file(got.path);
        const h = await hashImage(blob);
        await s.c.client.insert("rights_asset_images", { asset_id: asset.id, storage_path: got.path, sha256: got.sha256, pdq: h.bitstring, pdq_quality: h.pdq.quality, width: h.width, height: h.height, pdq_variants: h.variants.map((x) => Array.from(x.bits).join("")), source_url: img });
      }
    } catch { failed++; }
    done++; onProg({ done, total: items.length, failed });
  }
  return { done, total: items.length, failed };
}

const SYNC_EVERY = 20 * 3600e3; const SYNC_BATCH = 25;
const syncKey = (ws: string) => `forma-rights-sync-${ws}`;
/** Ask for a catalog check on the next screen (used when the official site is saved or changed). */
export const requestSync = (ws: string) => { try { localStorage.removeItem(syncKey(ws)); } catch { /* nothing to clear */ } };
/** Keeps the asset library in step with the official site: when someone who can edit opens Ivo, at most once a
 *  day, it reads the site's catalog and imports the products that are not in the library yet (also the first
 *  time, right after the site is saved). It runs in this browser because image fingerprints are computed here, so
 *  it does not run while nobody has Ivo open. Archived products are not imported again. */
export function CatalogSync({ control = false }: { control?: boolean } = {}) {
  const s = useStore();
  const site = (s.settings.brand?.website ?? "").trim();
  const on = Boolean(site) && s.settings.brand?.auto_sync !== false && canWrite(s.c) && s.loaded;
  const [st, setSt] = useState<{ phase: "reading" | "importing" | "done" | "error"; prog?: Prog; left?: number; read?: number; err?: string } | null>(null);
  const busy = useRef(false);
  const [empty, setEmpty] = useState(() => { try { return localStorage.getItem(`${syncKey(s.c.ws)}-empty`) ?? ""; } catch { return ""; } });
  const go = async (force = false) => {
    if (busy.current) return; 
    try { if (!force && Date.now() - Number(localStorage.getItem(syncKey(s.c.ws)) ?? 0) < SYNC_EVERY) return; } catch { /* no storage: check on every visit */ }
    busy.current = true; setSt({ phase: "reading" });
    try {
      const list = await s.c.client.post<Listing>("/api/rights/catalog", { url: /^https?:\/\//i.test(site) ? site : `https://${site}` });
      const have = new Set(s.assets.map((x) => (x.source_url ?? x.official_url ?? "").toLowerCase()).filter(Boolean));
      const fresh = list.items.filter((x) => x.url && !have.has(x.url.toLowerCase()));
      try { localStorage.setItem(syncKey(s.c.ws), String(Date.now())); } catch { /* fine */ }
      // Nothing readable on the site is said out loud, with the reason, and remembered so the page keeps saying it.
      const why = list.items.length ? "" : emptyReason(list.notes);
      try { if (why) localStorage.setItem(`${syncKey(s.c.ws)}-empty`, why); else localStorage.removeItem(`${syncKey(s.c.ws)}-empty`); } catch { /* fine */ }
      setEmpty(why);
      if (!fresh.length) { setSt(force && list.items.length ? { phase: "done", prog: { done: 0, total: 0, failed: 0 }, left: 0, read: list.items.length } : null); return; }
      // By itself it takes a small batch; when the person asks, it takes everything that is left.
      const batch = force ? fresh : fresh.slice(0, SYNC_BATCH);
      const r = await importItems(s, list, batch, (prog) => setSt({ phase: "importing", prog }));
      await s.refresh();
      setSt({ phase: "done", prog: r, left: fresh.length - batch.length, read: list.items.length });
    } catch (e) { setSt({ phase: "error", err: e instanceof Error ? e.message : String(e) }); }
    finally { busy.current = false; }
  };
  useEffect(() => { if (on) void go(); }, [on, site]); // eslint-disable-line react-hooks/exhaustive-deps
  if (on && !st && control && empty) return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-r-warn/40 bg-r-surface px-4 py-3 text-[13.5px]" role="status" data-testid="catalog-sync-empty">
      <span className="min-w-0 flex-1"><b className="font-medium">{tx(`O Ivo não conseguiu ler nenhum produto em ${site}.`, `Ivo could not read any product on ${site}.`)}</b> {EMPTY[empty]?.() ?? EMPTY.unknown()} <span className="text-r-muted">{tx("Para proteger esta marca, envie as fotos e os logotipos no passo 2 abaixo.", "To protect this brand, send the photos and logos in step 2 below.")}</span></span>
      <button className={btn.line} onClick={() => void go(true)} data-testid="catalog-sync-now"><Icon name="download" size={15} /> {tx("Tentar ler o site de novo", "Try reading the site again")}</button>
    </div>
  );
  if (on && !st && control) return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-r-line bg-r-surface px-4 py-3 text-[13.5px]" data-testid="catalog-sync-idle">
      <span className="min-w-0 flex-1">{tx(`${s.assets.filter((x) => !x.archived_at && (x.source_url ?? x.official_url)).length} produtos importados de ${site}.`, `${s.assets.filter((x) => !x.archived_at && (x.source_url ?? x.official_url)).length} products imported from ${site}.`)} <span className="text-r-muted">{tx("O Ivo confere sozinho uma vez por dia e traz até 25 novos por vez.", "Ivo checks by itself once a day and brings up to 25 new ones at a time.")}</span></span>
      <button className={btn.line} onClick={() => void go(true)} data-testid="catalog-sync-now"><Icon name="download" size={15} /> {tx("Importar tudo o que falta agora", "Import everything that is left now")}</button>
    </div>
  );
  if (!on || !st) return null;
  return (
    <div className="mb-4 rounded-xl border border-r-line bg-r-surface px-4 py-3 text-[13.5px]" role="status" data-testid="catalog-sync">
      {st.phase === "reading" && <p className="text-r-muted">{tx(`Conferindo o catálogo de ${site}…`, `Checking the catalog of ${site}…`)}</p>}
      {st.phase === "importing" && st.prog && <><p>{tx(`Importando produtos novos do site: ${st.prog.done} de ${st.prog.total}`, `Importing new products from the site: ${st.prog.done} of ${st.prog.total}`)}{st.prog.failed ? ` · ${st.prog.failed} ${tx("com erro", "failed")}` : ""}</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-r-bg" role="progressbar" aria-valuemin={0} aria-valuemax={st.prog.total} aria-valuenow={st.prog.done}><div className="h-full bg-r-accent" style={{ width: `${(st.prog.done / Math.max(1, st.prog.total)) * 100}%` }} /></div></>}
      {st.phase === "done" && st.prog && st.prog.total === 0 && <p className="flex items-center gap-3"><span>{tx(`O catálogo está em dia: os ${st.read ?? 0} produtos que o Ivo conseguiu ler no site já estão aqui.`, `The catalog is up to date: the ${st.read ?? 0} products Ivo could read on the site are already here.`)}</span><button className="ml-auto text-r-muted hover:text-r-text" onClick={() => setSt(null)} aria-label={tx("Fechar", "Close")}><Icon name="x" size={15} /></button></p>}
      {st.phase === "done" && st.prog && st.prog.total > 0 && <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><span>{tx(`${st.prog.done - st.prog.failed} produtos novos do site entraram no catálogo${st.prog.failed ? ` (${st.prog.failed} com erro)` : ""}.`, `${st.prog.done - st.prog.failed} new products from the site were added to the catalog${st.prog.failed ? ` (${st.prog.failed} failed)` : ""}.`)}{st.left ? ` ${tx(`Faltam ${st.left}.`, `${st.left} left.`)}` : ""}</span>
        {st.left ? <button className="font-medium text-r-link hover:underline" onClick={() => void go(true)} data-testid="catalog-sync-more">{tx("Importar os próximos", "Import the next ones")}</button> : null}
        <a className="text-r-link hover:underline" href={`${base(s.c.ws)}/ativos`}>{tx("Ver catálogo", "See catalog")}</a><button className="ml-auto text-r-muted hover:text-r-text" onClick={() => setSt(null)} aria-label={tx("Fechar", "Close")}><Icon name="x" size={15} /></button></p>}
      {st.phase === "error" && <p className="flex flex-wrap items-center gap-3 text-r-bad"><span>{tx("Não consegui ler o catálogo do site agora. O catálogo não foi alterado.", "Could not read the site's catalog right now. The catalog was not changed.")} <span className="text-r-muted">{st.err?.slice(0, 140)}</span></span><button className="font-medium underline" onClick={() => void go(true)}>{tx("Tentar de novo", "Try again")}</button></p>}
    </div>
  );
}

export function CatalogImport({ onClose }: { onClose: () => void }) {
  const s = useStore(); const a = useAction();
  const [url, setUrl] = useState(""); const [list, setList] = useState<Listing | null>(null);
  const [pick, setPick] = useState<Set<number>>(new Set()); const [prog, setProg] = useState<{ done: number; total: number; failed: number } | null>(null);
  const existing = new Set(s.assets.map((x) => (x.source_url ?? x.official_url ?? "").toLowerCase()).filter(Boolean));
  const read = () => a.run(async () => {
    const r = await s.c.client.post<Listing>("/api/rights/catalog", { url: /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}` });
    setList(r); setPick(new Set(r.items.map((x, i) => [x, i] as const).filter(([x]) => !existing.has((x.url ?? "").toLowerCase())).map(([, i]) => i)));
  });
  const run = () => a.run(async () => {
    if (!list) return;
    const items = [...pick].sort((x, y) => x - y).map((i) => list.items[i]);
    const r = await importItems(s, list, items, setProg);
    await s.refresh();
    a.setMsg(tx(`${r.done - r.failed} produtos importados${r.failed ? `, ${r.failed} com erro` : ""}.`, `${r.done - r.failed} products imported${r.failed ? `, ${r.failed} failed` : ""}.`));
  });
  const all = list ? pick.size === list.items.length : false;
  return (
    <Panel className="mt-5 p-5" data-testid="catalog-import">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="serif text-[20px]">{tx("Importar catálogo do site da marca", "Import catalog from the brand's site")}</h2>
        <button className={btn.ghost} onClick={onClose} aria-label={tx("Fechar", "Close")}><Icon name="x" size={17} /></button></div>
      <p className="mt-1 text-[13px] text-r-muted">{tx("Lemos as páginas públicas da loja (nomes, SKUs, descrições, preços e imagens), respeitando o robots.txt. Funciona com Shopify, WooCommerce e lojas com dados estruturados de produto.", "We read the store's public pages (names, SKUs, descriptions, prices and images), respecting robots.txt. Works with Shopify, WooCommerce and stores with structured product data.")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <input className={cx(field, "flex-1")} placeholder="https://sualoja.com.br" value={url} onChange={(e) => setUrl(e.target.value)} disabled={a.busy} data-testid="catalog-url" />
        <button className={btn.primary} disabled={a.busy || url.trim().length < 4} onClick={read} data-testid="catalog-read">{a.busy && !prog ? tx("Lendo a loja…", "Reading the store…") : tx("Ler produtos", "Read products")}</button>
      </div>
      {list && <div className="mt-4">
        <p className="text-[13.5px]">{list.items.length ? tx(`${list.items.length} produtos encontrados via ${METHOD[list.method] ?? list.method}.`, `${list.items.length} products found via ${METHOD[list.method] ?? list.method}.`) : tx("Nenhum produto com imagem encontrado nesta loja.", "No products with images found on this store.")}
          {list.notes.some((n) => n.startsWith("robots_blocked")) && <span className="text-r-muted"> {tx("Algumas páginas foram puladas por causa do robots.txt.", "Some pages were skipped because of robots.txt.")}</span>}</p>
        {list.items.length > 0 && <>
          <label className="mt-2 inline-flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-r-accent" checked={all} onChange={() => setPick(all ? new Set() : new Set(list.items.map((_, i) => i)))} /> {tx("Selecionar todos", "Select all")} · {pick.size}</label>
          <ul className="scroll-thin mt-2 grid max-h-[340px] grid-cols-1 gap-1 overflow-y-auto rounded-xl border border-r-line p-1 sm:grid-cols-2">
            {list.items.map((it, i) => <li key={i}><label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-r-elev">
              <input type="checkbox" className="accent-r-accent" checked={pick.has(i)} onChange={() => setPick((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; })} />
              <span className="min-w-0 flex-1 truncate">{it.name}</span>
              <span className="shrink-0 text-[12px] text-r-muted">{[it.sku, it.price != null ? money(it.price, it.currency ?? "BRL") : null, `${it.images.length} img`].filter(Boolean).join(" · ")}</span>
              {existing.has((it.url ?? "").toLowerCase()) && <Badge tone="muted">{tx("já importado", "already imported")}</Badge>}
            </label></li>)}
          </ul>
          {canWrite(s.c) && <button className={cx(btn.primary, "mt-3")} disabled={a.busy || !pick.size} onClick={run} data-testid="catalog-import-go"><Icon name="upload" size={16} /> {tx(`Importar ${pick.size} produtos`, `Import ${pick.size} products`)}</button>}
        </>}
      </div>}
      {prog && <div className="mt-3"><div className="h-2 overflow-hidden rounded-full bg-r-bg" role="progressbar" aria-valuemin={0} aria-valuemax={prog.total} aria-valuenow={prog.done}><div className="h-full bg-r-accent" style={{ width: `${(prog.done / Math.max(1, prog.total)) * 100}%` }} /></div>
        <p className="mt-1 text-[12.5px] text-r-muted">{prog.done}/{prog.total}{prog.failed ? ` · ${prog.failed} ${tx("com erro", "failed")}` : ""}</p></div>}
      {(a.err || a.msg) && <div className="mt-3"><Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note></div>}
    </Panel>
  );
}

/** Monitoring fields of one asset: priority (weekly scans go high → normal → low) and official price. */
export function Monitoring({ asset }: { asset: Asset }) {
  const s = useStore(); const a = useAction(); const w = canWrite(s.c);
  const [price, setPrice] = useState(asset.official_price != null ? String(asset.official_price) : "");
  const save = (p: Record<string, unknown>) => a.run(async () => { await s.c.client.update("rights_assets", asset.id, p); await s.refresh(); }, tx("Salvo", "Saved"));
  return (
    <Panel className="p-5" data-testid="monitoring">
      <h2 className="serif text-[19px]">{tx("Monitoramento", "Monitoring")}</h2>
      <div className="mt-3 grid grid-cols-1 gap-3 text-[13.5px]">
        <label className="grid gap-1"><span className="text-r-muted">{tx("Prioridade nas varreduras semanais", "Priority in weekly scans")}</span>
          <select className={field} value={asset.priority} disabled={!w || a.busy} onChange={(e) => save({ priority: e.target.value })} data-testid="asset-priority">
            <option value="high">{tx("Alta (varrida primeiro)", "High (scanned first)")}</option><option value="normal">{tx("Normal", "Normal")}</option><option value="low">{tx("Baixa", "Low")}</option></select></label>
        <label className="grid gap-1"><span className="text-r-muted">{tx("Preço oficial", "Official price")} ({asset.currency})</span>
          <span className="flex gap-2"><input className={field} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} disabled={!w} placeholder="0,00" />
            {w && <button className={btn.line} disabled={a.busy || price === (asset.official_price != null ? String(asset.official_price) : "")} onClick={() => { const n = Number(price.replace(/\./g, "").replace(",", ".")); save({ official_price: price.trim() && Number.isFinite(n) && n >= 0 ? n : null }); }}>{tx("Salvar", "Save")}</button>}</span>
          <span className="text-[12px] text-r-muted">{tx("Usado para apontar anúncios muito abaixo do preço oficial (sinal de possível falsificação).", "Used to flag listings far below the official price (a possible counterfeit signal).")}</span></label>
        <p className="text-[12.5px] text-r-muted">{tx("Última varredura", "Last scan")}: {asset.last_scanned_at ? fmtDate(asset.last_scanned_at, true) : tx("nunca", "never")}</p>
      </div>
      {(a.err || a.msg) && <div className="mt-2"><Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note></div>}
    </Panel>
  );
}
