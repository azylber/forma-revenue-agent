// Catalog import from the brand's own public store + monitoring coverage of the catalog.
// The server lists products (Shopify / WooCommerce / sitemap JSON-LD / page) and copies each image into the
// workspace's private folder; the browser computes the PDQ fingerprint and records the asset, as with uploads.
import { useState } from "react";
import { hashImage, tx } from "../../agents/client";
import { Icon } from "../icons";
import { cx } from "../ui";
import { Badge, btn, canWrite, field, fmtDate, money, Note, Panel, useAction, useStore, type Asset } from "./rights-shared";

interface Item { name: string; sku?: string; description?: string; price?: number; currency?: string; url?: string; images: string[]; category?: string; brand?: string }
interface Listing { method: string; items: Item[]; logo?: string; brand?: string; notes: string[] }
const METHOD: Record<string, string> = { shopify: "Shopify", woocommerce: "WooCommerce", sitemap: tx("mapa do site (dados estruturados)", "sitemap (structured data)"), page: tx("página informada", "the page you gave"), none: "—" };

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
    let done = 0, failed = 0; setProg({ done, total: items.length, failed });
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
      done++; setProg({ done, total: items.length, failed });
    }
    await s.refresh();
    a.setMsg(tx(`${done - failed} produtos importados${failed ? `, ${failed} com erro` : ""}.`, `${done - failed} products imported${failed ? `, ${failed} failed` : ""}.`));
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
          <label className="mt-2 inline-flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-[#C3C9FF]" checked={all} onChange={() => setPick(all ? new Set() : new Set(list.items.map((_, i) => i)))} /> {tx("Selecionar todos", "Select all")} · {pick.size}</label>
          <ul className="scroll-thin mt-2 grid max-h-[340px] grid-cols-1 gap-1 overflow-y-auto rounded-xl border border-r-line p-1 sm:grid-cols-2">
            {list.items.map((it, i) => <li key={i}><label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-r-elev">
              <input type="checkbox" className="accent-[#C3C9FF]" checked={pick.has(i)} onChange={() => setPick((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; })} />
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
