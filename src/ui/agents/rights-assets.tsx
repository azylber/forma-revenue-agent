// Ativos protegidos — the catalog. Each image gets a PDQ fingerprint computed in the browser (shown here only as
// "indexed"; the raw hash stays out of the main UX). Grid and table views, bulk archive, detail panel.
import { useMemo, useState, type ReactNode } from "react";
import { extOf, hashImage, sha256Hex, tx } from "../../agents/client";
import { CatalogImport, CatalogSync, Coverage, Monitoring } from "./rights-import";
import { Icon } from "../icons";
import { cx } from "../ui";
import {
  ACCEPT, assetImage, Badge, base, btn, canWrite, Empty, field, fmtDate, Img, kindLabel, MAX_IMAGE, Note, PageHead, Panel, Seg, Unavailable, useAction, useEnriched, useStore,
  type Asset, type AssetImage,
} from "./rights-shared";

type View = "grid" | "table";
function assetStatus(a: Asset, imgs: AssetImage[]) {
  if (a.archived_at) return { label: tx("Arquivado", "Archived"), tone: "muted" as const };
  if (!imgs.length) return { label: tx("Aguardando indexação", "Awaiting indexing"), tone: "warn" as const };
  return { label: tx("Indexado", "Indexed"), tone: "good" as const };
}

export function Assets({ openId }: { openId?: string }) {
  const s = useStore();
  const rows = useEnriched();
  const [view, setView] = useState<View>(() => (localStorage.getItem("rights-assets-view") as View) || "grid");
  const [q, setQ] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const a = useAction();
  const imgsOf = (id: string) => s.images.filter((i) => i.asset_id === id);
  const findingsOf = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) { const id = r.f.asset_id ?? r.best?.asset_id; if (id && !["dismissed", "authorized"].includes(r.f.status)) m.set(id, (m.get(id) ?? 0) + 1); }
    return m;
  }, [rows]);
  const list = s.assets.filter((x) => (showArchived || !x.archived_at) && (!q || [x.name, x.brand, x.sku, x.category].some((v) => v?.toLowerCase().includes(q.toLowerCase()))));
  const open = openId ? s.assets.find((x) => x.id === openId) : null;
  const setV = (v: View) => { setView(v); try { localStorage.setItem("rights-assets-view", v); } catch { /* private mode */ } };
  const toggle = (id: string) => setSel((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const bulk = (archived: boolean) => a.run(async () => { await s.c.client.updateIn("rights_assets", [...sel], { archived_at: archived ? new Date().toISOString() : null }); setSel(new Set()); await s.refresh(); },
    archived ? tx("Ativos arquivados", "Assets archived") : tx("Ativos restaurados", "Assets restored"));

  if (open) return <AssetDetail asset={open} imgs={imgsOf(open.id)} findings={findingsOf.get(open.id) ?? 0} />;
  return (
    <div className="mx-auto max-w-6xl" data-testid="assets-page">
      <PageHead eyebrow={tx("Catálogo", "Catalog")} title={tx("Ativos protegidos", "Protected assets")} sub={tx("Produtos, logotipos e imagens oficiais que a Forma compara com o que aparece na internet.", "Official products, logos and images that Forma compares with what appears online.")}
        action={canWrite(s.c) && <><button className={btn.line} onClick={() => setImporting(!importing)} data-testid="open-import"><Icon name="download" size={17} /> {tx("Importar catálogo", "Import catalog")}</button><button className={btn.primary} onClick={() => setAdding(!adding)} data-testid="add-asset"><Icon name="plus" size={17} /> {tx("Novo ativo", "New asset")}</button></>} />
      {importing && <CatalogImport onClose={() => setImporting(false)} />}
      {adding && <NewAsset onDone={() => setAdding(false)} />}
      <Coverage />
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <label className="relative min-w-[200px] flex-1"><span className="sr-only">{tx("Buscar ativos", "Search assets")}</span>
          <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-r-muted" />
          <input className={cx(field, "pl-9")} placeholder={tx("Buscar por nome, marca, SKU ou categoria", "Search by name, brand, SKU or category")} value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <label className="inline-flex h-10 items-center gap-2 text-[13.5px] text-r-muted"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="accent-r-accent" /> {tx("Mostrar arquivados", "Show archived")}</label>
        <Seg label={tx("Visualização", "View")} value={view} onChange={setV} options={[["grid", tx("Grade", "Grid"), "grid"], ["table", tx("Tabela", "Table"), "list"]]} />
      </div>
      {sel.size > 0 && canWrite(s.c) && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-r-accent/40 bg-r-elev px-3 py-2" data-testid="bulk">
          <b className="text-[13.5px]">{sel.size} {tx("selecionados", "selected")}</b>
          <button className={btn.ghost} onClick={() => bulk(true)} disabled={a.busy}>{tx("Arquivar", "Archive")}</button>
          <button className={btn.ghost} onClick={() => bulk(false)} disabled={a.busy}>{tx("Restaurar", "Restore")}</button>
          <button className={cx(btn.ghost, "ml-auto")} onClick={() => setSel(new Set())}>{tx("Limpar seleção", "Clear selection")}</button>
        </div>
      )}
      {(a.err || a.msg) && <div className="mt-3"><Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note></div>}
      <div className="mt-4"><CatalogSync /></div>
      <div className="mt-4" data-testid="assets">
        {!s.loaded ? <p className="text-r-muted">{tx("Carregando…", "Loading…")}</p>
          : !list.length ? <Panel><Empty icon="shield" title={q ? tx("Nenhum ativo encontrado", "No assets found") : tx("Seu catálogo está vazio", "Your catalog is empty")}
              action={!q && canWrite(s.c) ? <button className={btn.primary} onClick={() => setAdding(true)}><Icon name="plus" size={16} /> {tx("Adicionar primeiro ativo", "Add first asset")}</button> : undefined}>
              {!q && tx("Cadastre um produto ou logotipo e envie as fotos oficiais. Elas são a referência para todas as comparações.", "Add a product or logo and upload the official photos. They are the reference for every comparison.")}</Empty></Panel>
          : view === "grid" ? (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {list.map((x) => {
                const imgs = imgsOf(x.id); const st = assetStatus(x, imgs);
                return (
                  <li key={x.id} className="relative">
                    <a href={`${base(s.c.ws)}/ativos/${x.id}`} className="block overflow-hidden rounded-2xl border border-r-line bg-r-surface transition hover:border-r-accent/50" data-testid="asset-card">
                      {imgs[0] ? <Img load={assetImage(s.c, imgs[0])} k={imgs[0].id} className="aspect-[4/3] w-full" /> : <span className="grid aspect-[4/3] place-items-center bg-r-elev text-r-muted"><Icon name="image" size={26} /></span>}
                      <span className="block p-3.5">
                        <b className="block truncate text-[15px] font-medium">{x.name}</b>
                        <span className="block truncate text-[12.5px] text-r-muted">{[kindLabel(x.kind), x.brand, x.sku].filter(Boolean).join(" · ")}</span>
                        <span className="mt-2.5 flex flex-wrap items-center gap-1.5"><Badge tone={st.tone}>{st.label}</Badge><span className="text-[12px] text-r-muted">{imgs.length} {tx("imagens", "images")} · {findingsOf.get(x.id) ?? 0} {tx("ocorrências", "findings")}</span></span>
                      </span>
                    </a>
                    {canWrite(s.c) && <input type="checkbox" aria-label={tx(`Selecionar ${x.name}`, `Select ${x.name}`)} checked={sel.has(x.id)} onChange={() => toggle(x.id)} className="absolute left-3 top-3 h-5 w-5 accent-r-accent" />}
                  </li>
                );
              })}
            </ul>
          ) : (
            <Panel className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-[13.5px]">
                <thead className="border-b border-r-line text-[12px] uppercase tracking-[0.08em] text-r-muted"><tr>
                  {canWrite(s.c) && <th className="w-10 px-4 py-3"><span className="sr-only">{tx("Selecionar", "Select")}</span></th>}
                  <th className="px-3 py-3 font-medium">{tx("Ativo", "Asset")}</th><th className="px-3 py-3 font-medium">{tx("Marca", "Brand")}</th><th className="px-3 py-3 font-medium">SKU</th>
                  <th className="px-3 py-3 font-medium">{tx("Status", "Status")}</th><th className="px-3 py-3 font-medium">{tx("Imagens", "Images")}</th><th className="px-3 py-3 font-medium">{tx("Ocorrências", "Findings")}</th><th className="px-3 py-3 font-medium">{tx("Criado", "Created")}</th>
                </tr></thead>
                <tbody className="divide-y divide-r-line">
                  {list.map((x) => { const imgs = imgsOf(x.id); const st = assetStatus(x, imgs); return (
                    <tr key={x.id} className="hover:bg-r-elev/40">
                      {canWrite(s.c) && <td className="px-4 py-2.5"><input type="checkbox" aria-label={tx(`Selecionar ${x.name}`, `Select ${x.name}`)} checked={sel.has(x.id)} onChange={() => toggle(x.id)} className="h-4 w-4 accent-r-accent" /></td>}
                      <td className="px-3 py-2.5"><a href={`${base(s.c.ws)}/ativos/${x.id}`} className="flex items-center gap-3 font-medium hover:text-r-accent">
                        {imgs[0] ? <Img load={assetImage(s.c, imgs[0])} k={imgs[0].id} className="h-9 w-9 shrink-0 rounded-lg" /> : <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-r-elev text-r-muted"><Icon name="image" size={15} /></span>}
                        <span className="truncate">{x.name}</span></a></td>
                      <td className="px-3 py-2.5 text-r-muted">{x.brand ?? "—"}</td><td className="px-3 py-2.5 text-r-muted">{x.sku ?? "—"}</td>
                      <td className="px-3 py-2.5"><Badge tone={st.tone}>{st.label}</Badge></td><td className="px-3 py-2.5">{imgs.length}</td><td className="px-3 py-2.5">{findingsOf.get(x.id) ?? 0}</td>
                      <td className="px-3 py-2.5 text-r-muted">{fmtDate(x.created_at)}</td>
                    </tr>); })}
                </tbody>
              </table>
            </Panel>
          )}
      </div>
    </div>
  );
}

function NewAsset({ onDone }: { onDone: () => void }) {
  const s = useStore();
  const [v, setV] = useState({ name: "", kind: "product", brand: "", sku: "", category: "", official_url: "" });
  const a = useAction();
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  const save = () => a.run(async () => {
    if (v.official_url && !/^https?:\/\//i.test(v.official_url)) throw new Error(tx("O link oficial deve começar com http(s)://", "The official link must start with http(s)://"));
    const row = await s.c.client.insert<{ id: string }>("rights_assets", { name: v.name.trim(), kind: v.kind, brand: v.brand.trim() || null, sku: v.sku.trim() || null, category: v.category.trim() || null, official_url: v.official_url.trim() || null });
    await s.refresh(); onDone();
    location.hash = `${base(s.c.ws)}/ativos/${row.id}`;
  });
  return (
    <Panel className="mt-5 p-5" data-testid="new-asset">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <L label={tx("Nome do ativo *", "Asset name *")}><input className={field} value={v.name} onChange={set("name")} data-testid="asset-name" autoFocus /></L>
        <L label={tx("Tipo", "Type")}><select className={field} value={v.kind} onChange={set("kind")}>{["product", "logo", "artwork", "photo"].map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}</select></L>
        <L label={tx("Marca", "Brand")}><input className={field} value={v.brand} onChange={set("brand")} data-testid="asset-brand" /></L>
        <L label="SKU"><input className={field} value={v.sku} onChange={set("sku")} /></L>
        <L label={tx("Categoria", "Category")}><input className={field} value={v.category} onChange={set("category")} /></L>
        <L label={tx("Link oficial", "Official link")}><input className={field} value={v.official_url} onChange={set("official_url")} placeholder="https://" /></L>
      </div>
      {a.err && <div className="mt-3"><Note tone="bad">{a.err}</Note></div>}
      <div className="mt-4 flex gap-2"><button className={btn.primary} onClick={save} disabled={a.busy || !v.name.trim()} data-testid="create-asset">{tx("Criar ativo", "Create asset")}</button><button className={btn.ghost} onClick={onDone}>{tx("Cancelar", "Cancel")}</button></div>
    </Panel>
  );
}
const L = ({ label, children }: { label: string; children: ReactNode }) => <label className="block"><span className="mb-1.5 block text-[12.5px] text-r-muted">{label}</span>{children}</label>;

function AssetDetail({ asset, imgs, findings }: { asset: Asset; imgs: AssetImage[]; findings: number }) {
  const s = useStore();
  const a = useAction();
  const [v, setV] = useState({ name: asset.name, brand: asset.brand ?? "", sku: asset.sku ?? "", category: asset.category ?? "", official_url: asset.official_url ?? "", notes: asset.notes ?? "" });
  const dirty = v.name !== asset.name || v.brand !== (asset.brand ?? "") || v.sku !== (asset.sku ?? "") || v.category !== (asset.category ?? "") || v.official_url !== (asset.official_url ?? "") || v.notes !== (asset.notes ?? "");
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  const b = base(s.c.ws);
  const st = assetStatus(asset, imgs);
  const upload = (files: FileList) => a.run(async () => {
    for (const f of Array.from(files)) {
      if (!ACCEPT.includes(f.type)) throw new Error(tx("Use JPG, PNG ou WebP.", "Use JPG, PNG or WebP."));
      if (f.size > MAX_IMAGE) throw new Error(tx("Imagem acima de 10 MB.", "Image over 10 MB."));
      const [h, sha] = await Promise.all([hashImage(f), sha256Hex(f)]);
      const path = await s.c.client.upload("rights", f, extOf(f));
      await s.c.client.insert("rights_asset_images", { asset_id: asset.id, storage_path: path, sha256: sha, pdq: h.bitstring, pdq_quality: h.pdq.quality, width: h.width, height: h.height, pdq_variants: h.variants.map((x) => Array.from(x.bits).join("")) });
    }
    await s.refresh();
  }, tx("Imagens indexadas", "Images indexed"));
  const save = () => a.run(async () => {
    if (v.official_url && !/^https?:\/\//i.test(v.official_url)) throw new Error(tx("O link oficial deve começar com http(s)://", "The official link must start with http(s)://"));
    await s.c.client.update("rights_assets", asset.id, { name: v.name.trim(), brand: v.brand.trim() || null, sku: v.sku.trim() || null, category: v.category.trim() || null, official_url: v.official_url.trim() || null, notes: v.notes.trim() || null });
    await s.refresh();
  }, tx("Alterações salvas", "Changes saved"));
  return (
    <div className="mx-auto max-w-5xl" data-testid="asset-detail">
      <a href={`${b}/ativos`} className={btn.ghost}><Icon name="arrowLeft" size={16} /> {tx("Ativos protegidos", "Protected assets")}</a>
      <div className="mt-3"><PageHead title={asset.name} sub={[kindLabel(asset.kind), asset.brand, asset.sku].filter(Boolean).join(" · ")}
        action={<>
          <Badge tone={st.tone}>{st.label}</Badge>
          {findings > 0 && <a className={btn.line} href={`${b}/revisao`}>{findings} {tx("ocorrências", "findings")}</a>}
          {canWrite(s.c) && <button className={btn.ghost} disabled={a.busy} onClick={() => a.run(async () => { await s.c.client.update("rights_assets", asset.id, { archived_at: asset.archived_at ? null : new Date().toISOString() }); await s.refresh(); })}>{asset.archived_at ? tx("Restaurar", "Restore") : tx("Arquivar", "Archive")}</button>}
        </>} /></div>
      {(a.err || a.msg) && <div className="mt-4"><Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note></div>}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel className="p-5">
          <h2 className="serif text-[19px]">{tx("Imagens oficiais", "Official images")}</h2>
          <p className="mt-1 text-[13px] text-r-muted">{tx("Cada imagem recebe uma impressão digital visual (PDQ) calculada no seu navegador. Imagens nítidas e sem bordas dão comparações melhores.", "Each image gets a visual fingerprint (PDQ) computed in your browser. Sharp images without borders compare better.")}</p>
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="asset-images">
            {imgs.map((i) => (
              <li key={i.id} className="overflow-hidden rounded-xl border border-r-line bg-r-bg">
                <Img load={assetImage(s.c, i)} k={i.id} className="aspect-square w-full" />
                <div className="flex flex-wrap items-center gap-1.5 p-2 text-[12px]">
                  {i.pdq_quality < 50 ? <Badge tone="warn" title={tx("Qualidade do PDQ abaixo de 50: comparações menos confiáveis.", "PDQ quality below 50: less reliable comparisons.")}>{tx("Qualidade baixa", "Low quality")}</Badge> : <Badge tone="good">{tx("Indexada", "Indexed")}</Badge>}
                  {s.c.providers.googleVision && canWrite(s.c) && <a href={`${b}/descobrir/${i.id}`} className="ml-auto text-r-accent hover:underline" data-testid="search-web">{tx("Buscar na web", "Search the web")}</a>}
                </div>
              </li>
            ))}
            {canWrite(s.c) && (
              <li><label className="grid aspect-square cursor-pointer place-items-center rounded-xl border border-dashed border-r-line text-center text-[13px] text-r-muted hover:border-r-accent hover:text-r-text">
                <span><Icon name="upload" size={20} className="mx-auto mb-1" />{a.busy ? tx("Indexando…", "Indexing…") : tx("Enviar imagens", "Upload images")}<small className="block text-[11.5px]">JPG · PNG · WebP · 10 MB</small></span>
                <input type="file" accept={ACCEPT} multiple className="sr-only" onChange={(e) => e.target.files?.length && upload(e.target.files)} data-testid="upload-images" disabled={a.busy} />
              </label></li>
            )}
          </ul>
        </Panel>
        <div className="grid min-w-0 grid-cols-1 gap-6 content-start"><Monitoring asset={asset} />
        <Panel className="p-5">
          <h2 className="serif text-[19px]">{tx("Detalhes", "Details")}</h2>
          <div className="mt-4 grid grid-cols-1 gap-3">
            <L label={tx("Nome", "Name")}><input className={field} value={v.name} onChange={set("name")} disabled={!canWrite(s.c)} /></L>
            <div className="grid grid-cols-2 gap-3"><L label={tx("Marca", "Brand")}><input className={field} value={v.brand} onChange={set("brand")} disabled={!canWrite(s.c)} /></L><L label="SKU"><input className={field} value={v.sku} onChange={set("sku")} disabled={!canWrite(s.c)} /></L></div>
            <L label={tx("Categoria", "Category")}><input className={field} value={v.category} onChange={set("category")} disabled={!canWrite(s.c)} /></L>
            <L label={tx("Link oficial", "Official link")}><input className={field} value={v.official_url} onChange={set("official_url")} disabled={!canWrite(s.c)} placeholder="https://" /></L>
            <L label={tx("Observações", "Notes")}><textarea rows={3} className={cx(field, "!h-auto py-2")} value={v.notes} onChange={set("notes")} disabled={!canWrite(s.c)} /></L>
            {canWrite(s.c) && <button className={btn.primary} onClick={save} disabled={a.busy || !dirty || !v.name.trim()}>{tx("Salvar alterações", "Save changes")}</button>}
            <p className="text-[12px] text-r-muted">{tx("Criado em", "Created on")} {fmtDate(asset.created_at)}</p>
          </div>
        </Panel></div>
      </div>
    </div>
  );
}
