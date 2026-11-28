// Forma Rights — live app. Protected assets (PDQ-hashed in the browser), candidates from authorized
// discovery or manual intake, matches computed by the database, investigations and AI drafts that a person
// must edit and approve. Nothing is ever sent or reported by the system.
import { useCallback, useEffect, useState } from "react";
import { extOf, hashImage, lang, sha256Hex, tx } from "../../agents/client";
import { Icon } from "../icons";
import { cx } from "../ui";
import { AgentShell, Btn, Card, Head, input, Notice, Pill, useAsync, useBlobUrl, type AgentCtx } from "./shell";

interface Asset { id: string; name: string; kind: string; notes: string | null; created_at: string }
interface AssetImage { id: string; asset_id: string; storage_path: string; pdq_quality: number; width: number | null; height: number | null; embedding_model: string | null }
interface Candidate { id: string; source: string; url: string | null; title: string | null; seller: string | null; price: number | null; currency: string | null; image_url: string | null; storage_path: string | null; pdq: string | null; pdq_quality: number | null; embedding_model: string | null; status: string; created_at: string }
interface Match { asset_id: string; asset_name: string; asset_image_id: string; pdq_distance: number | null; embedding_similarity: number | null; verdict: string }
interface Investigation { id: string; candidate_id: string; asset_id: string | null; notes: string | null; status: string; created_at: string }
interface Draft { id: string; investigation_id: string; body: string; model: string | null; status: string; approved_at: string | null; created_at: string }
interface Run { id: string; provider: string; query: string | null; status: string; results: number; error: string | null; started_at: string }

const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX = 10 * 1024 * 1024;

export function RightsApp({ ws, tab = "" }: { ws: string; tab?: string }) {
  return (
    <AgentShell agent="rights" name="Rights" ws={ws} tab={tab}
      tabs={[["", tx("Ativos", "Assets"), "shield"], ["candidates", tx("Candidatos", "Candidates"), "eye"], ["investigations", tx("Investigações", "Investigations"), "file"]]}>
      {(c) => tab === "candidates" ? <Candidates c={c} /> : tab === "investigations" ? <Investigations c={c} /> : <Assets c={c} />}
    </AgentShell>
  );
}

const canWrite = (c: AgentCtx) => ["owner", "admin", "operator"].includes(c.role);
const verdictTone = (v: string) => (v === "exact_copy" || v === "same_image" ? "bad" : v === "visually_similar" || v === "possible" ? "warn" : "neutral") as "bad" | "warn" | "neutral";
const verdictLabel = (v: string) => ({ exact_copy: tx("Cópia exata", "Exact copy"), same_image: tx("Mesma imagem", "Same image"), visually_similar: tx("Visualmente parecida", "Visually similar"), possible: tx("Possível", "Possible"), different: tx("Diferente", "Different") }[v] ?? v);

function Thumb({ load, k, className }: { load: (() => Promise<Blob>) | null; k: string; className?: string }) {
  const url = useBlobUrl(load, k);
  return <span className={cx("block shrink-0 overflow-hidden rounded-xl bg-[#ecebe3]", className)}>{url ? <img src={url} alt="" className="h-full w-full object-cover" /> : <span className="grid h-full w-full place-items-center text-ink/30"><Icon name="eye" size={18} /></span>}</span>;
}

// ───────────── assets ─────────────
function Assets({ c }: { c: AgentCtx }) {
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [images, setImages] = useState<AssetImage[]>([]);
  const [name, setName] = useState(""); const [kind, setKind] = useState("product");
  const a = useAsync();
  const load = useCallback(async () => {
    const [x, y] = await Promise.all([
      c.client.select<Asset>("rights_assets", "select=id,name,kind,notes,created_at&order=created_at.desc"),
      c.client.select<AssetImage>("rights_asset_images", "select=id,asset_id,storage_path,pdq_quality,width,height,embedding_model&order=created_at.asc"),
    ]);
    setAssets(x); setImages(y);
  }, [c.client]);
  useEffect(() => { load().catch((e) => a.run(() => Promise.reject(e))); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
  const create = () => a.run(async () => { await c.client.insert("rights_assets", { name: name.trim(), kind }); setName(""); await load(); }, tx("Ativo criado", "Asset created"));
  const addImages = (asset: Asset, files: FileList) => a.run(async () => {
    for (const f of Array.from(files)) {
      if (!ACCEPT.includes(f.type)) throw new Error(tx("Use JPG, PNG ou WebP.", "Use JPG, PNG or WebP."));
      if (f.size > MAX) throw new Error(tx("Imagem acima de 10 MB.", "Image over 10 MB."));
      const [h, sha] = await Promise.all([hashImage(f), sha256Hex(f)]);
      const path = await c.client.upload("rights", f, extOf(f));
      await c.client.insert("rights_asset_images", {
        asset_id: asset.id, storage_path: path, sha256: sha, pdq: h.bitstring, pdq_quality: h.pdq.quality, width: h.width, height: h.height,
        pdq_variants: h.variants.map((v) => Array.from(v.bits).join("")),
      });
    }
    await load();
  }, tx("Imagens protegidas e com impressão digital PDQ", "Images stored and PDQ-fingerprinted"));
  return (
    <>
      <Head title={tx("Ativos protegidos", "Protected assets")} sub={tx("Fotos oficiais dos seus produtos e marcas. Cada imagem recebe uma impressão digital PDQ calculada no seu navegador.", "Official photos of your products and brands. Each image gets a PDQ fingerprint computed in your browser.")} />
      {canWrite(c) && (
        <Card className="mt-6 flex flex-wrap items-end gap-3 p-5">
          <label className="min-w-[220px] flex-1"><span className="mb-1.5 block text-[13px] text-ink/60">{tx("Nome do ativo", "Asset name")}</span><input className={input} value={name} onChange={(e) => setName(e.target.value)} data-testid="asset-name" /></label>
          <label><span className="mb-1.5 block text-[13px] text-ink/60">{tx("Tipo", "Type")}</span>
            <select className={input} value={kind} onChange={(e) => setKind(e.target.value)}>{[["product", tx("Produto", "Product")], ["logo", "Logo"], ["artwork", tx("Arte", "Artwork")], ["photo", tx("Foto", "Photo")]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <Btn onClick={create} disabled={a.busy || name.trim().length < 1} data-testid="create-asset"><Icon name="plus" size={16} /> {tx("Criar", "Create")}</Btn>
        </Card>
      )}
      {(a.err || a.msg) && <div className="mt-4"><Notice tone={a.err ? "bad" : "neutral"}>{a.err || a.msg}</Notice></div>}
      <div className="mt-6 grid gap-4 lg:grid-cols-2" data-testid="assets">
        {assets === null ? <p className="text-ink/55">{tx("Carregando…", "Loading…")}</p> : !assets.length ? <Card className="p-8 text-center text-ink/60 lg:col-span-2">{tx("Nenhum ativo ainda. Comece criando um e enviando as fotos oficiais.", "No assets yet. Create one and upload the official photos.")}</Card>
          : assets.map((x) => {
            const imgs = images.filter((i) => i.asset_id === x.id);
            return (
              <Card key={x.id} className="p-5">
                <div className="flex items-center gap-3"><b className="text-[16px] font-medium">{x.name}</b><Pill>{x.kind}</Pill><span className="ml-auto text-[12.5px] text-ink/45">{imgs.length} {tx("imagens", "images")}</span></div>
                <div className="mt-4 flex flex-wrap gap-3">
                  {imgs.map((i) => <AssetImageTile key={i.id} c={c} img={i} onChange={load} />)}
                  {canWrite(c) && (
                    <label className="grid h-24 w-24 cursor-pointer place-items-center rounded-xl border border-dashed border-[#cfccc0] text-[12px] text-ink/55 hover:border-[#3b5a2a]">
                      <span className="text-center"><Icon name="upload" size={18} className="mx-auto" />{tx("Enviar", "Upload")}</span>
                      <input type="file" accept={ACCEPT} multiple className="sr-only" onChange={(e) => e.target.files?.length && addImages(x, e.target.files)} data-testid={`upload-${x.id}`} />
                    </label>
                  )}
                </div>
              </Card>
            );
          })}
      </div>
    </>
  );
}

function AssetImageTile({ c, img, onChange }: { c: AgentCtx; img: AssetImage; onChange: () => void }) {
  const a = useAsync();
  return (
    <div className="w-24">
      <Thumb load={() => c.client.file(img.storage_path)} k={img.id} className="h-24 w-24" />
      <p className="mt-1 text-[11px] text-ink/50" title={tx("Qualidade PDQ (0–100). Abaixo de 50 a comparação é menos confiável.", "PDQ quality (0–100). Below 50, matching is less reliable.")}>PDQ {img.pdq_quality}{img.pdq_quality < 50 ? " ⚠" : ""}</p>
      <div className="flex flex-col gap-0.5">
        {c.providers.googleVision && canWrite(c) && <button className="text-left text-[11.5px] text-[#2f4a22] underline disabled:opacity-40" disabled={a.busy} onClick={() => a.run(async () => { const r = await c.client.post<{ found: number }>("/api/rights/discover", { provider: "google_vision", assetImageId: img.id }); a.setMsg(`${r.found} ${tx("páginas", "pages")}`); })}>{tx("Buscar na web", "Search the web")}</button>}
        {c.providers.embeddings && canWrite(c) && !img.embedding_model && <button className="text-left text-[11.5px] text-[#2f4a22] underline disabled:opacity-40" disabled={a.busy} onClick={() => a.run(async () => { await c.client.post("/api/rights/embed", { target: "asset_image", id: img.id }); onChange(); })}>{tx("Embedding visual", "Visual embedding")}</button>}
        {img.embedding_model && <span className="text-[11px] text-ink/45">✓ embedding</span>}
      </div>
      {(a.err || a.msg) && <p className={cx("text-[11px]", a.err ? "text-[#a33a2c]" : "text-ink/55")}>{a.err || a.msg}</p>}
    </div>
  );
}

// ───────────── candidates ─────────────
function Candidates({ c }: { c: AgentCtx }) {
  const [list, setList] = useState<Candidate[] | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [filter, setFilter] = useState("new");
  const [q, setQ] = useState(""); const [link, setLink] = useState(""); const [title, setTitle] = useState("");
  const a = useAsync();
  const load = useCallback(async () => {
    const [x, r] = await Promise.all([
      c.client.select<Candidate>("rights_candidates", `select=id,source,url,title,seller,price,currency,image_url,storage_path,pdq,pdq_quality,embedding_model,status,created_at&order=created_at.desc&limit=200`),
      c.client.select<Run>("rights_discovery_runs", "select=id,provider,query,status,results,error,started_at&order=started_at.desc&limit=5"),
    ]);
    setList(x); setRuns(r);
  }, [c.client]);
  useEffect(() => { load().catch(() => undefined); }, [load]);
  const searchML = () => a.run(async () => { const r = await c.client.post<{ found: number; newCandidates: number }>("/api/rights/discover", { provider: "mercadolivre", query: q }); await load(); a.setMsg(tx(`${r.found} anúncios encontrados, ${r.newCandidates} novos.`, `${r.found} listings found, ${r.newCandidates} new.`)); });
  const addLink = (file?: File) => a.run(async () => {
    let extra: Record<string, unknown> = {};
    if (file) {
      if (!ACCEPT.includes(file.type) || file.size > MAX) throw new Error(tx("Imagem inválida (JPG/PNG/WebP até 10 MB).", "Invalid image (JPG/PNG/WebP up to 10 MB)."));
      const [h, sha] = await Promise.all([hashImage(file), sha256Hex(file)]);
      extra = { storage_path: await c.client.upload("rights", file, extOf(file)), pdq: h.bitstring, pdq_quality: h.pdq.quality, sha256: sha };
    }
    const url = link.trim();
    if (url && !/^https?:\/\//i.test(url)) throw new Error(tx("O link deve começar com http(s)://", "The link must start with http(s)://"));
    if (!url && !file) throw new Error(tx("Informe um link ou envie um print.", "Add a link or upload a screenshot."));
    await c.client.insert("rights_candidates", { source: file ? "manual_upload" : "manual_link", url: url || null, title: title.trim() || null, ...extra });
    setLink(""); setTitle(""); await load();
  }, tx("Candidato adicionado", "Candidate added"));
  const shown = (list ?? []).filter((x) => filter === "all" || x.status === filter);
  return (
    <>
      <Head title={tx("Candidatos", "Candidates")} sub={tx("Anúncios e páginas que podem estar usando suas imagens. Só fontes autorizadas: API oficial do Mercado Livre, Google Vision e envios manuais.", "Listings and pages that may be using your images. Authorized sources only: Mercado Livre's official API, Google Vision and manual intake.")} />
      {canWrite(c) && (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">Mercado Livre</h2>
            {c.providers.mercadolivre ? (
              <div className="mt-3 flex gap-2"><input className={input} placeholder={tx("Ex.: bolsa linha verão", "e.g. summer line bag")} value={q} onChange={(e) => setQ(e.target.value)} data-testid="ml-query" /><Btn onClick={searchML} disabled={a.busy || q.trim().length < 2} data-testid="ml-search">{tx("Buscar", "Search")}</Btn></div>
            ) : <p className="mt-2 text-[13.5px] text-ink/60">{tx("Ainda não configurado. A equipe Forma conecta o app oficial do Mercado Livre.", "Not configured yet. The Forma team connects the official Mercado Livre app.")}</p>}
            {!c.providers.googleVision && <p className="mt-3 text-[12.5px] text-ink/50">{tx("Busca reversa na web (Google Vision): não configurada.", "Reverse web search (Google Vision): not configured.")}</p>}
          </Card>
          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">{tx("Adicionar manualmente", "Add manually")}</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-2"><input className={input} placeholder="https://…" value={link} onChange={(e) => setLink(e.target.value)} data-testid="manual-link" /><input className={input} placeholder={tx("Título (opcional)", "Title (optional)")} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Btn kind="line" onClick={() => addLink()} disabled={a.busy || !link.trim()} data-testid="add-link">{tx("Adicionar link", "Add link")}</Btn>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#d9d6cb] bg-white px-4 py-2.5 text-[14px] font-medium hover:border-[#3b5a2a]"><Icon name="upload" size={16} /> {tx("Enviar print/foto", "Upload screenshot/photo")}
                <input type="file" accept={ACCEPT} className="sr-only" onChange={(e) => e.target.files?.[0] && addLink(e.target.files[0])} data-testid="add-image" /></label>
            </div>
          </Card>
        </div>
      )}
      {(a.err || a.msg) && <div className="mt-4"><Notice tone={a.err ? "bad" : "neutral"}>{a.err || a.msg}</Notice></div>}
      {runs.length > 0 && <p className="mt-4 text-[12.5px] text-ink/50">{tx("Últimas buscas", "Recent searches")}: {runs.map((r) => `${r.provider}${r.query ? ` “${r.query}”` : ""} · ${r.status === "error" ? `${tx("erro", "error")}: ${r.error}` : `${r.results}`}`).join(" · ")}</p>}
      <div className="mt-6 flex gap-1">{[["new", tx("Novos", "New")], ["investigating", tx("Em investigação", "Investigating")], ["dismissed", tx("Descartados", "Dismissed")], ["all", tx("Todos", "All")]].map(([k, l]) => <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k} className={cx("rounded-full px-3 py-1.5 text-[13px]", filter === k ? "bg-[#1f2c1b] text-white" : "bg-[#f0efe8]")}>{l}</button>)}</div>
      <ul className="mt-3 grid gap-3" data-testid="candidates">
        {list === null ? <li className="text-ink/55">{tx("Carregando…", "Loading…")}</li> : !shown.length ? <li><Card className="p-8 text-center text-ink/60">{tx("Nada aqui.", "Nothing here.")}</Card></li>
          : shown.map((x) => <CandidateRow key={x.id} c={c} cand={x} onChange={load} />)}
      </ul>
    </>
  );
}

function CandidateRow({ c, cand, onChange }: { c: AgentCtx; cand: Candidate; onChange: () => void }) {
  const [matches, setMatches] = useState<Match[] | null>(null);
  const a = useAsync();
  const loadImg = cand.storage_path ? () => c.client.file(cand.storage_path!) : cand.image_url ? () => c.client.candidateImage(cand.id) : null;
  useEffect(() => {
    let alive = true;
    (async () => {
      // Discovered images: hash once from the same-origin proxy, then ask the database for matches.
      if (!cand.pdq && cand.image_url && canWrite(c)) {
        try {
          const blob = await c.client.candidateImage(cand.id);
          const [h, sha] = await Promise.all([hashImage(blob), sha256Hex(blob)]);
          await c.client.post("/api/rights/hash", { candidateId: cand.id, pdq: h.bitstring, quality: h.pdq.quality, sha256: sha });
        } catch { /* image unavailable: matches stay empty */ }
      }
      const m = await c.client.rpc<Match[]>("rights_matches", { p_ws: c.ws, p_candidate: cand.id });
      if (alive) setMatches(m);
    })().catch(() => alive && setMatches([]));
    return () => { alive = false; };
  }, [cand.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const best = matches?.[0];
  const investigate = () => a.run(async () => {
    await c.client.update("rights_candidates", cand.id, { status: "investigating" });
    await c.client.insert("rights_investigations", { candidate_id: cand.id, asset_id: best && best.verdict !== "different" ? best.asset_id : null });
    onChange();
  });
  return (
    <li>
      <Card className="flex flex-wrap items-center gap-4 p-4" >
        <Thumb load={loadImg} k={cand.id} className="h-20 w-20" />
        <div className="min-w-0 flex-1 basis-[240px]">
          <div className="flex flex-wrap items-center gap-2"><b className="truncate text-[14.5px] font-medium">{cand.title || cand.url || tx("Sem título", "Untitled")}</b><Pill>{cand.source.replace("_", " ")}</Pill></div>
          {cand.url && <a href={cand.url} target="_blank" rel="noopener noreferrer nofollow" className="block truncate text-[12.5px] text-[#2f4a22] underline">{cand.url}</a>}
          <p className="text-[12.5px] text-ink/55">{[cand.seller, cand.price != null ? `${cand.currency ?? ""} ${cand.price}` : null].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="min-w-[180px] text-[12.5px]" data-testid="match">
          {matches === null ? <span className="text-ink/45">{tx("Comparando…", "Comparing…")}</span>
            : best ? <><Pill tone={verdictTone(best.verdict)}>{verdictLabel(best.verdict)}</Pill><span className="mt-1 block text-ink/55">{best.asset_name}{best.pdq_distance != null ? ` · PDQ ${best.pdq_distance}/256` : ""}{best.embedding_similarity != null ? ` · sim ${best.embedding_similarity.toFixed(2)}` : ""}</span></>
            : <span className="text-ink/45">{cand.pdq ? tx("Sem ativos para comparar", "No assets to compare") : tx("Sem imagem para comparar", "No image to compare")}</span>}
        </div>
        {canWrite(c) && cand.status === "new" && <div className="flex gap-1"><Btn kind="line" onClick={investigate} disabled={a.busy} data-testid="investigate">{tx("Investigar", "Investigate")}</Btn><Btn kind="ghost" onClick={() => a.run(async () => { await c.client.update("rights_candidates", cand.id, { status: "dismissed" }); onChange(); })}>{tx("Descartar", "Dismiss")}</Btn></div>}
        {cand.status !== "new" && <Pill tone={cand.status === "investigating" ? "warn" : "neutral"}>{cand.status}</Pill>}
        {a.err && <p className="w-full text-[12.5px] text-[#a33a2c]">{a.err}</p>}
      </Card>
    </li>
  );
}

// ───────────── investigations ─────────────
function Investigations({ c }: { c: AgentCtx }) {
  const [list, setList] = useState<Investigation[] | null>(null);
  const [cands, setCands] = useState<Record<string, Candidate>>({});
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const load = useCallback(async () => {
    const [inv, cs, ds] = await Promise.all([
      c.client.select<Investigation>("rights_investigations", "select=id,candidate_id,asset_id,notes,status,created_at&order=created_at.desc"),
      c.client.select<Candidate>("rights_candidates", "status=in.(investigating,confirmed)&select=id,source,url,title,seller,price,currency,image_url,storage_path,pdq,pdq_quality,embedding_model,status,created_at"),
      c.client.select<Draft>("rights_drafts", "select=id,investigation_id,body,model,status,approved_at,created_at&order=created_at.desc"),
    ]);
    setList(inv); setCands(Object.fromEntries(cs.map((x) => [x.id, x]))); setDrafts(ds);
  }, [c.client]);
  useEffect(() => { load().catch(() => undefined); }, [load]);
  return (
    <>
      <Head title={tx("Investigações", "Investigations")} sub={tx("Registre evidências e prepare a notificação. A Forma nunca envia nem denuncia nada: você revisa, aprova e envia pelo canal oficial da plataforma.", "Record evidence and prepare the notice. Forma never sends or reports anything: you review, approve and submit through the platform's official channel.")} />
      <div className="mt-6 grid gap-4" data-testid="investigations">
        {list === null ? <p className="text-ink/55">{tx("Carregando…", "Loading…")}</p> : !list.length ? <Card className="p-8 text-center text-ink/60">{tx("Nenhuma investigação aberta.", "No open investigations.")}</Card>
          : list.map((i) => <InvestigationCard key={i.id} c={c} inv={i} cand={cands[i.candidate_id]} drafts={drafts.filter((d) => d.investigation_id === i.id)} onChange={load} />)}
      </div>
    </>
  );
}

function InvestigationCard({ c, inv, cand, drafts, onChange }: { c: AgentCtx; inv: Investigation; cand?: Candidate; drafts: Draft[]; onChange: () => void }) {
  const [notes, setNotes] = useState(inv.notes ?? "");
  const a = useAsync();
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-3">
        <b className="text-[15px] font-medium">{cand?.title || cand?.url || tx("Candidato", "Candidate")}</b>
        {cand?.url && <a className="text-[12.5px] text-[#2f4a22] underline" href={cand.url} target="_blank" rel="noopener noreferrer nofollow">{tx("abrir anúncio", "open listing")} ↗</a>}
        <span className="ml-auto text-[12px] text-ink/45">{new Date(inv.created_at).toLocaleDateString()}</span>
      </div>
      <label className="mt-3 block"><span className="mb-1 block text-[13px] text-ink/60">{tx("Notas e evidências", "Notes and evidence")}</span>
        <textarea rows={3} className={input + " !h-auto py-2"} value={notes} onChange={(e) => setNotes(e.target.value)} disabled={!canWrite(c)} /></label>
      {canWrite(c) && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Btn kind="line" disabled={a.busy || notes === (inv.notes ?? "")} onClick={() => a.run(async () => { await c.client.update("rights_investigations", inv.id, { notes }); onChange(); }, tx("Notas salvas", "Notes saved"))}>{tx("Salvar notas", "Save notes")}</Btn>
          {c.providers.ai ? <Btn disabled={a.busy} onClick={() => a.run(async () => { await c.client.post("/api/rights/draft", { investigationId: inv.id, language: lang() }); onChange(); })} data-testid="ai-draft"><Icon name="sparkle" size={15} /> {tx("Rascunho com IA", "AI draft")}</Btn>
            : <span className="self-center text-[12.5px] text-ink/50">{tx("IA não configurada: escreva o rascunho manualmente.", "AI not configured: write the draft manually.")}</span>}
          <Btn kind="ghost" disabled={a.busy} onClick={() => a.run(async () => { await c.client.insert("rights_drafts", { investigation_id: inv.id, body: tx("Prezados,\n\n", "Hello,\n\n") }); onChange(); })}>{tx("Rascunho manual", "Manual draft")}</Btn>
        </div>
      )}
      {(a.err || a.msg) && <div className="mt-3"><Notice tone={a.err ? "bad" : "neutral"}>{a.err || a.msg}</Notice></div>}
      {drafts.map((d) => <DraftEditor key={d.id} c={c} d={d} onChange={onChange} />)}
    </Card>
  );
}

function DraftEditor({ c, d, onChange }: { c: AgentCtx; d: Draft; onChange: () => void }) {
  const [body, setBody] = useState(d.body);
  const a = useAsync();
  const locked = d.status !== "draft" || !canWrite(c);
  return (
    <div className="mt-4 rounded-2xl border border-[#e4e1d6] bg-white p-4" data-testid="draft">
      <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
        <Pill tone={d.status === "approved" ? "good" : d.status === "sent_manually" ? "good" : "neutral"}>{d.status}</Pill>
        <span className="text-ink/50">{d.model ? tx(`Gerado por IA (${d.model}) — revise antes de aprovar`, `AI-generated (${d.model}) — review before approving`) : tx("Escrito por uma pessoa", "Written by a person")}</span>
      </div>
      <textarea rows={8} className={input + " mt-2 !h-auto py-2 font-mono !text-[13px]"} value={body} onChange={(e) => setBody(e.target.value)} disabled={locked} />
      {!locked && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Btn kind="line" disabled={a.busy || body === d.body} onClick={() => a.run(async () => { await c.client.update("rights_drafts", d.id, { body }); onChange(); })}>{tx("Salvar", "Save")}</Btn>
          <Btn disabled={a.busy || body !== d.body} title={body !== d.body ? tx("Salve antes de aprovar", "Save before approving") : undefined} onClick={() => a.run(async () => { await c.client.update("rights_drafts", d.id, { status: "approved" }); onChange(); })}>{tx("Aprovar", "Approve")}</Btn>
          <Btn kind="ghost" disabled={a.busy} onClick={() => a.run(async () => { await c.client.update("rights_drafts", d.id, { status: "discarded" }); onChange(); })}>{tx("Descartar", "Discard")}</Btn>
        </div>
      )}
      {d.status === "approved" && canWrite(c) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Btn kind="line" onClick={() => navigator.clipboard?.writeText(d.body)}>{tx("Copiar texto", "Copy text")}</Btn>
          <Btn kind="ghost" disabled={a.busy} onClick={() => a.run(async () => { await c.client.update("rights_drafts", d.id, { status: "sent_manually" }); onChange(); })}>{tx("Marcar como enviado por mim", "Mark as sent by me")}</Btn>
        </div>
      )}
      {a.err && <p className="mt-2 text-[12.5px] text-[#a33a2c]">{a.err}</p>}
    </div>
  );
}
