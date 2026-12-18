// Minha marca — the single place to set a brand up: name and official site (the catalog is imported from it),
// reference images dropped in bulk (product and campaign photos, logos), what is being monitored, and the first
// scan. After set-up it stays as the place to add references. Each dropped image becomes one reference of its
// own, fingerprinted here in the browser like every other catalog image.
import { useEffect, useMemo, useRef, useState } from "react";
import { extOf, hashImage, sha256Hex, tx } from "../../agents/client";
import { Icon } from "../icons";
import { cx } from "../ui";
import { ACCEPT, assetImage, Badge, base, btn, canWrite, field, Img, MAX_IMAGE, Note, PageHead, Panel, useAction, useStore } from "./rights-shared";
import { CatalogSync, requestSync } from "./rights-import";
import { cleanProfile } from "../../rights/queries";
import { SIM_MAX, SIM_MIN } from "../../agents/rights-queue";

const BATCH = 60;
type Kind = "photo" | "logo";
const nameOf = (file: string) => file.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) || "Imagem";

export function Brand() {
  const s = useStore();
  const admin = s.c.role === "owner" || s.c.role === "admin";
  const write = canWrite(s.c);
  const [name, setName] = useState(s.settings.brand.name ?? "");
  const [site, setSite] = useState(s.settings.brand.website ?? "");
  // The page can render before the settings arrive: fill the fields when they do, unless the person already typed.
  const typed = useRef(false);
  useEffect(() => { if (typed.current) return; setName(s.settings.brand.name ?? ""); setSite(s.settings.brand.website ?? ""); }, [s.settings.brand.name, s.settings.brand.website]);
  const [kind, setKind] = useState<Kind>("photo");
  const [sim, setSim] = useState(s.settings.min_similarity ?? SIM_MIN);
  useEffect(() => { setSim(s.settings.min_similarity ?? SIM_MIN); }, [s.settings.min_similarity]);
  const [prog, setProg] = useState<{ done: number; total: number; added: number; same: number; bad: string[] } | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const a = useAction(); const up = useAction();
  const active = s.assets.filter((x) => !x.archived_at);
  const first = useMemo(() => new Map(s.images.map((i) => [i.asset_id, i] as const).reverse()), [s.images]);
  const logos = active.filter((x) => x.kind === "logo").length;

  const saveBrand = () => a.run(async () => {
    if (name.trim().length < 2) throw new Error(tx("Informe o nome da marca.", "Enter the brand name."));
    if (!/^(https?:\/\/)?[\w-]+(\.[\w-]+)+/i.test(site.trim())) throw new Error(tx("Informe o site oficial (ex.: https://sualoja.com.br).", "Enter the official website (e.g. https://yourstore.com)."));
    const { updated_at: _u, ...row } = s.settings; void _u;
    await s.c.client.upsert("rights_settings", { ...row, brand: cleanProfile({ ...row.brand, name, website: site }) }, "workspace_id");
    requestSync(s.c.ws);
    await s.refresh();
  }, tx("Marca salva. Conferindo o catálogo do site…", "Brand saved. Checking the site's catalog…"));

  const monitor = (patch: Partial<typeof s.settings>) => a.run(async () => {
    const { updated_at: _u, ...row } = s.settings; void _u;
    await s.c.client.upsert("rights_settings", { ...row, ...patch, brand: cleanProfile(row.brand) }, "workspace_id");
    await s.refresh();
  }, tx("Monitoramento atualizado", "Monitoring updated"));

  /** Every file becomes one reference. A file already in the library (same bytes) is skipped, not duplicated. */
  const add = (files: File[]) => up.run(async () => {
    const list = files.slice(0, BATCH);
    const have = new Set(s.images.map((i) => i.sha256));
    const st = { done: 0, total: list.length, added: 0, same: 0, bad: [] as string[] };
    setProg({ ...st });
    for (const f of list) {
      try {
        if (!ACCEPT.split(",").includes(f.type)) throw new Error(tx("formato não aceito", "format not accepted"));
        if (f.size > MAX_IMAGE) throw new Error(tx("acima de 10 MB", "over 10 MB"));
        const [h, sha] = await Promise.all([hashImage(f), sha256Hex(f)]);
        if (have.has(sha)) st.same++;
        else {
          const path = await s.c.client.upload("rights", f, extOf(f));
          const asset = await s.c.client.insert<{ id: string }>("rights_assets", { name: nameOf(f.name), kind, brand: (s.settings.brand.name || name).trim() || null });
          await s.c.client.insert("rights_asset_images", { asset_id: asset.id, storage_path: path, sha256: sha, pdq: h.bitstring, pdq_quality: h.pdq.quality, width: h.width, height: h.height, pdq_variants: h.variants.map((x) => Array.from(x.bits).join("")) });
          have.add(sha); st.added++;
        }
      } catch (e) { st.bad.push(`${f.name}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 140)); }
      st.done++; setProg({ ...st });
    }
    await s.refresh();
    if (files.length > BATCH) st.bad.push(tx(`Só as primeiras ${BATCH} entraram nesta leva; envie as demais em seguida.`, `Only the first ${BATCH} were taken in this batch; send the rest next.`));
    setProg({ ...st });
  });
  const remove = (id: string) => a.run(async () => { await s.c.client.update("rights_assets", id, { archived_at: new Date().toISOString() }); await s.refresh(); }, tx("Fora do monitoramento. Dá para voltar atrás em Ativos protegidos.", "Out of monitoring. You can bring it back in Protected assets."));

  const H = "text-[19px] font-medium tracking-[-0.02em]";
  const Step = ({ n, done }: { n: number; done: boolean }) => <span className={cx("grid h-7 w-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold", done ? "bg-r-good-soft text-r-good" : "border border-r-line text-r-muted")}>{done ? <Icon name="check" size={15} /> : n}</span>;
  return (
    <div className="mx-auto max-w-[1100px]" data-testid="brand-page">
      <PageHead eyebrow={tx("Configuração", "Set-up")} title={tx("Minha marca", "My brand")} sub={tx("Tudo o que o Ivo usa como referência fica aqui: o site, as fotos e os logotipos. Cada imagem vira uma peça que ele procura na internet.", "Everything Ivo uses as a reference lives here: the site, the photos and the logos. Each image becomes a piece it looks for on the internet.")} />
      {(a.err || a.msg) && <div className="mt-4"><Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note></div>}
      <div className="mt-4"><CatalogSync control /></div>

      <Panel className="p-5 sm:p-6" data-testid="brand-site">
        <div className="flex items-center gap-3"><Step n={1} done={Boolean(s.settings.brand.website)} /><h2 className={H}>{tx("Marca e site oficial", "Brand and official site")}</h2></div>
        <p className="mt-1.5 text-[13.5px] text-r-muted sm:pl-10">{tx("Ao salvar, o Ivo lê o catálogo do site e importa cada produto com as fotos. Depois confere uma vez por dia se há produtos novos.", "On save, Ivo reads the site's catalog and imports each product with its photos. After that it checks once a day for new products.")}</p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] sm:pl-10">
          <label className="grid gap-1 text-[13px]"><span className="text-r-muted">{tx("Nome da marca", "Brand name")}</span><input className={field} maxLength={80} value={name} disabled={!admin} onChange={(e) => { typed.current = true; setName(e.target.value); }} data-testid="bp-name" /></label>
          <label className="grid gap-1 text-[13px]"><span className="text-r-muted">{tx("Site oficial", "Official website")}</span><input className={field} inputMode="url" placeholder="https://" value={site} disabled={!admin} onChange={(e) => { typed.current = true; setSite(e.target.value); }} data-testid="bp-site" /></label>
          {admin && <button className={cx(btn.primary, "self-end")} disabled={a.busy} onClick={saveBrand} data-testid="bp-save">{s.settings.brand.website ? tx("Salvar", "Save") : tx("Salvar e importar", "Save and import")}</button>}
        </div>
        {!admin && <p className="mt-2 text-[12.5px] text-r-muted sm:pl-10">{tx("Só o dono ou um admin da organização altera a marca.", "Only the organization's owner or an admin changes the brand.")}</p>}
        <p className="mt-3 text-[12.5px] text-r-muted sm:pl-10"><a className="text-r-link hover:underline" href={`${base(s.c.ws)}/configuracoes`}>{tx("Outros nomes, palavras protegidas, redes oficiais e revendedores", "Other names, protected keywords, official accounts and resellers")}</a></p>
      </Panel>

      <Panel className="mt-4 p-5 sm:p-6" data-testid="brand-drop">
        <div className="flex items-center gap-3"><Step n={2} done={active.length > 0} /><h2 className={H}>{tx("Fotos e logotipos", "Photos and logos")}</h2></div>
        <p className="mt-1.5 text-[13.5px] text-r-muted sm:pl-10">{tx("Envie de uma vez as fotos de produto, de campanha e os logotipos que não estão no site. Cada arquivo vira uma referência separada.", "Send product photos, campaign photos and logos that are not on the site, all at once. Each file becomes a separate reference.")}</p>
        {write && <div className="mt-4 sm:pl-10">
          <div className="inline-flex rounded-xl border border-r-line p-0.5 text-[13.5px]" role="group" aria-label={tx("O que são estas imagens", "What these images are")}>
            {([["photo", tx("Fotos de produto ou campanha", "Product or campaign photos")], ["logo", tx("Logotipos", "Logos")]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} data-testid={`bp-kind-${k}`} className={cx("h-9 rounded-lg px-3", kind === k ? "bg-r-elev font-medium text-r-text" : "text-r-muted hover:text-r-text")}>{l}</button>)}
          </div>
          <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); const fs = Array.from(e.dataTransfer.files); if (fs.length && !up.busy) add(fs); }}
            className={cx("mt-3 grid place-items-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors", over ? "border-r-accent bg-r-tint" : "border-r-line2 bg-r-bg/50")} data-testid="bp-zone">
            <Icon name="upload" size={22} className="text-r-muted" />
            <p className="mt-2 text-[15px] font-medium">{tx("Arraste as imagens para cá", "Drag the images here")}</p>
            <p className="mt-1 text-[12.5px] text-r-muted">{tx(`JPG, PNG ou WebP, até 10 MB cada, até ${BATCH} por vez.`, `JPG, PNG or WebP, up to 10 MB each, up to ${BATCH} at a time.`)}</p>
            <button type="button" className={cx(btn.line, "mt-3")} disabled={up.busy} onClick={() => input.current?.click()}>{tx("Escolher arquivos", "Choose files")}</button>
            <input ref={input} type="file" accept={ACCEPT} multiple className="sr-only" onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) add(fs); }} data-testid="bp-files" />
          </div>
          {prog && <div className="mt-3 text-[13.5px]" role="status" data-testid="bp-progress">
            {prog.done < prog.total ? <><p>{tx(`Indexando ${prog.done} de ${prog.total}…`, `Indexing ${prog.done} of ${prog.total}…`)}</p><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-r-bg" role="progressbar" aria-valuemin={0} aria-valuemax={prog.total} aria-valuenow={prog.done}><div className="h-full bg-r-accent" style={{ width: `${(prog.done / Math.max(1, prog.total)) * 100}%` }} /></div></>
              : <p>{tx(`${prog.added} ${prog.added === 1 ? "referência nova" : "referências novas"}`, `${prog.added} new ${prog.added === 1 ? "reference" : "references"}`)}{prog.same ? ` · ${tx(`${prog.same} já estavam no acervo`, `${prog.same} already in the library`)}` : ""}{prog.bad.length ? ` · ${tx(`${prog.bad.length} não entraram`, `${prog.bad.length} not added`)}` : ""}</p>}
            {prog.bad.length > 0 && prog.done >= prog.total && <ul className="mt-1 grid gap-0.5 text-[12.5px] text-r-bad">{prog.bad.slice(0, 6).map((x) => <li key={x}>{x}</li>)}</ul>}
          </div>}
          <p className="mt-3 text-[12.5px] text-r-muted">{tx("Catálogo em PDF e posts de redes sociais ainda não são lidos: envie as imagens deles como arquivos.", "PDF catalogs and social posts are not read yet: send their images as files.")}</p>
        </div>}
      </Panel>

      <Panel className="mt-4 p-5 sm:p-6" data-testid="brand-library">
        <div className="flex flex-wrap items-center gap-3"><Step n={3} done={active.length > 0} /><h2 className={cx(H, "min-w-0 flex-1")}>{tx("O que o Ivo está protegendo", "What Ivo is protecting")}</h2>
          <span className="text-[13px] text-r-muted" data-testid="bp-count">{tx(`${active.length} ${active.length === 1 ? "referência" : "referências"}`, `${active.length} ${active.length === 1 ? "reference" : "references"}`)}{logos ? ` · ${logos} ${tx(logos === 1 ? "logotipo" : "logotipos", logos === 1 ? "logo" : "logos")}` : ""}</span>
          <a className={btn.ghost} href={`${base(s.c.ws)}/ativos`}>{tx("Ver tudo", "See all")} <Icon name="arrowRight" size={15} /></a></div>
        {!active.length ? <p className="mt-4 rounded-xl border border-dashed border-r-line px-5 py-8 text-center text-[14px] text-r-muted sm:ml-10">{tx("Nada ainda. Salve o site ou envie imagens para começar.", "Nothing yet. Save the site or send images to start.")}</p> : (
          <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5 sm:pl-10 lg:grid-cols-6">{active.slice(0, 24).map((x) => { const img = first.get(x.id); return (
            <li key={x.id} className="group relative min-w-0" data-testid="bp-item">
              <a href={`${base(s.c.ws)}/ativos/${x.id}`} className="block overflow-hidden rounded-xl border border-r-line bg-r-bg">{img ? <Img load={assetImage(s.c, img)} k={img.id} className="aspect-square w-full" /> : <span className="grid aspect-square place-items-center text-[11px] text-r-muted">{tx("Sem imagem", "No image")}</span>}</a>
              <p className="mt-1 truncate text-[12px]" title={x.name}>{x.kind === "logo" && <Badge tone="info">{tx("Logo", "Logo")}</Badge>} {x.name}</p>
              {write && <button type="button" onClick={() => remove(x.id)} disabled={a.busy} title={tx("Não monitorar", "Do not monitor")} aria-label={tx("Não monitorar", "Do not monitor")} className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-r-surface/90 text-r-muted opacity-0 shadow hover:text-r-bad focus:opacity-100 group-hover:opacity-100" data-testid="bp-remove"><Icon name="x" size={14} /></button>}
            </li>); })}</ul>)}
        {active.length > 24 && <p className="mt-2 text-[12.5px] text-r-muted sm:pl-10">{tx(`Mostrando 24 de ${active.length}.`, `Showing 24 of ${active.length}.`)}</p>}
      </Panel>

      <Panel className="mt-4 p-5 sm:p-6" data-testid="brand-scan">
        <div className="flex items-center gap-3"><Step n={4} done={s.runs.length > 0} /><h2 className={H}>{tx("Procurar na internet", "Search the internet")}</h2></div>
        <div className="mt-3 flex flex-wrap items-center gap-3 sm:pl-10">
          <a href={active.length ? `${base(s.c.ws)}/descobrir` : undefined} aria-disabled={!active.length} className={cx(btn.primary, !active.length && "pointer-events-none opacity-40")} data-testid="bp-scan"><Icon name="scan" size={16} /> {s.runs.length ? tx("Nova varredura", "New scan") : tx("Fazer a primeira varredura", "Run the first scan")}</a>
          {admin && <label className="inline-flex items-center gap-2 text-[14px]"><input type="checkbox" className="h-4 w-4 accent-r-accent" checked={s.settings.weekly_scan} disabled={a.busy} onChange={(e) => monitor({ weekly_scan: e.target.checked })} data-testid="bp-auto" /> {tx("Varrer sozinho", "Scan automatically")}</label>}
          {admin && s.settings.weekly_scan && <select className={cx(field, "h-10 w-auto")} value={s.settings.scan_frequency} disabled={a.busy} onChange={(e) => monitor({ scan_frequency: e.target.value as "weekly" | "daily" })} aria-label={tx("Frequência", "Frequency")} data-testid="bp-frequency"><option value="weekly">{tx("toda semana", "every week")}</option><option value="daily">{tx("todo dia", "every day")}</option></select>}
        </div>
        <div className="mt-4 sm:pl-10" data-testid="bp-sim">
          <label htmlFor="bp-sim-range" className="text-[13.5px] font-medium">{tx("Semelhança mínima da imagem para entrar na fila", "Minimum image similarity to enter the queue")}</label>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <input id="bp-sim-range" type="range" min={SIM_MIN} max={SIM_MAX} step={1} value={sim} disabled={!admin || a.busy} onChange={(e) => setSim(Number(e.target.value))} onPointerUp={() => sim !== s.settings.min_similarity && monitor({ min_similarity: sim })} onKeyUp={() => sim !== s.settings.min_similarity && monitor({ min_similarity: sim })} className="h-2 w-full max-w-[360px] accent-r-accent" data-testid="bp-sim-range" />
            <b className="text-[16px] tabular-nums" data-testid="bp-sim-value">{sim}%</b>
          </div>
          <p className="mt-1.5 text-[12.5px] text-r-muted">{tx("88% ou mais: praticamente a mesma imagem. 75% a 88%: possível edição da sua imagem. 60% a 75%: só parecida, quase sempre outro produto. É semelhança entre imagens, não probabilidade de infração.", "88% or more: practically the same image. 75% to 88%: a possible edit of your image. 60% to 75%: merely similar, almost always another product. It is similarity between images, not a probability of infringement.")}</p>
          <p className="mt-1 text-[12.5px] text-r-muted">{tx("O que fica abaixo do corte sai da fila, mas não é apagado. Dá para testar outros níveis na própria Fila de revisão. Cópias que o Google marca como exatas aparecem sempre. Correspondência parcial ou imagem só parecida que não deu para medir aparece apenas no nível mínimo (60%).", "What falls below the cut leaves the queue but is not deleted. You can try other levels in the Review queue itself. Cropped copies that Google marks as partial, and findings with no image to measure, always show.")}</p>
        </div>
        <p className="mt-2 text-[12.5px] text-r-muted sm:pl-10">{tx("O que for encontrado vai para a Fila de revisão. Nada é denunciado ou enviado sozinho.", "Whatever is found goes to the Review queue. Nothing is reported or sent on its own.")}</p>
      </Panel>
    </div>
  );
}
