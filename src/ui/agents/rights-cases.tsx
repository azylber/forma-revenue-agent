// Investigações — case list and the investigation workspace: case fields, findings, side-by-side comparison,
// evidence layers, preserved evidence (with SHA-256 and timestamps), notes, notice drafts and the timeline.
// Notices are drafts for a person to approve and submit through the platform's official channel; never sent here.
import { useCallback, useEffect, useMemo, useState } from "react";
import { extOf, lang, sha256Hex, tx } from "../../agents/client";
import { Icon } from "../icons";
import { cx } from "../ui";
import {
  Badge, base, btn, canWrite, CASE_STATUS, caseId, CLS, Empty, ExtLink, field, FindingImg, fmtDate, LEVEL, Note, PageHead, Panel, STATUS, useAction, useEnriched, useStore,
  type Case, type Level,
} from "./rights-shared";
import { Compare, Layers, Timeline } from "./rights-compare";
import { Enforcement } from "./rights-enforce";
import { guessPlatform } from "./rights-shared";
import { PageBox, TypeBox } from "./rights-signals";

interface Reviewer { user_id: string; name: string; is_me: boolean }
function useReviewers() {
  const s = useStore();
  const [list, setList] = useState<Reviewer[]>([]);
  useEffect(() => { s.c.client.rpc<Reviewer[]>("rights_reviewers", { p_ws: s.c.ws }).then(setList).catch(() => setList([])); }, [s.c]);
  return list;
}

export function Cases() {
  const s = useStore();
  const rows = useEnriched();
  const people = useReviewers();
  const [status, setStatus] = useState("active");
  const list = s.cases.filter((c) => status === "all" || (status === "active" ? c.status !== "closed" : c.status === status));
  const findingsOf = (c: Case) => rows.filter((r) => r.f.id === c.candidate_id || r.f.investigation_id === c.id);
  return (
    <div className="mx-auto max-w-6xl" data-testid="cases">
      <PageHead eyebrow={tx("Casos", "Cases")} title={tx("Investigações", "Investigations")} sub={tx("Reúna evidências, decida o próximo passo e registre tudo com data e autor.", "Gather evidence, decide the next step and record everything with date and author.")} />
      <div className="mt-5 flex flex-wrap gap-1" role="tablist">
        {[["active", tx("Ativos", "Active")], ["open", CASE_STATUS.open()], ["in_review", CASE_STATUS.in_review()], ["waiting", CASE_STATUS.waiting()], ["closed", CASE_STATUS.closed()], ["all", tx("Todos", "All")]].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={status === k} onClick={() => setStatus(k)} className={cx("h-9 rounded-full px-3.5 text-[13.5px]", status === k ? "bg-r-accent font-semibold text-[#0B0C10]" : "border border-r-line text-r-muted hover:text-r-text")}>{l}</button>
        ))}
      </div>
      <div className="mt-4">
        {!s.loaded ? <p className="text-r-muted">{tx("Carregando…", "Loading…")}</p> : !list.length ? (
          <Panel><Empty icon="folder" title={tx("Nenhuma investigação aqui", "No investigations here")} action={<a href={`${base(s.c.ws)}/revisao`} className={btn.line}>{tx("Ir para a fila de revisão", "Go to the review queue")}</a>}>
            {tx("Abra um caso a partir de um resultado na fila de revisão.", "Open a case from a result in the review queue.")}</Empty></Panel>
        ) : (
          <ul className="grid grid-cols-1 gap-3">
            {list.map((c) => {
              const fs = findingsOf(c);
              const who = people.find((p) => p.user_id === c.assigned_to);
              return (
                <li key={c.id} className="min-w-0">
                  <a href={`${base(s.c.ws)}/casos/${c.id}`} className="flex flex-wrap items-center gap-4 rounded-2xl border border-r-line bg-r-surface p-4 transition hover:border-r-accent/50" data-testid="case-row">
                    <div className="flex -space-x-3">{fs.slice(0, 3).map((r) => <FindingImg key={r.f.id} f={r.f} className="h-12 w-12 rounded-xl border-2 border-r-surface" />)}</div>
                    <span className="min-w-0 flex-1 basis-[220px]">
                      <span className="text-[12px] font-semibold tracking-[0.06em] text-r-accent">{caseId(c.case_number)}</span>
                      <b className="block truncate text-[15px] font-medium">{c.title || tx("Sem título", "Untitled")}</b>
                      <span className="block truncate text-[12.5px] text-r-muted">{fs.length} {tx(fs.length === 1 ? "ocorrência" : "ocorrências", fs.length === 1 ? "finding" : "findings")} · {[...new Set(fs.map((r) => r.f.domain).filter(Boolean))].slice(0, 2).join(", ") || "—"} · {who?.name ?? tx("Sem responsável", "Unassigned")}</span>
                    </span>
                    <Badge tone={LEVEL[c.priority as Level]?.tone ?? "muted"}>{LEVEL[c.priority as Level]?.label() ?? c.priority}</Badge>
                    <Badge tone={c.status === "closed" ? "muted" : "accent"}>{CASE_STATUS[c.status]?.() ?? c.status}</Badge>
                    <span className="text-[12px] text-r-muted">{tx("Atualizado", "Updated")} {fmtDate(c.updated_at)}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

interface Evidence { id: string; kind: string; storage_path: string | null; url: string | null; sha256: string | null; mime: string | null; bytes: number | null; note: string | null; created_at: string }
interface Draft { id: string; body: string; model: string | null; status: string; approved_at: string | null; created_at: string }

export function CaseView({ id }: { id: string }) {
  const s = useStore();
  const rows = useEnriched();
  const people = useReviewers();
  const c = s.cases.find((x) => x.id === id);
  const findings = useMemo(() => rows.filter((r) => c && (r.f.id === c.candidate_id || r.f.investigation_id === c.id)), [rows, c]);
  const [sel, setSel] = useState<string | null>(null);
  const cur = findings.find((r) => r.f.id === sel) ?? findings[0];
  const [ev, setEv] = useState<Evidence[]>([]); const [drafts, setDrafts] = useState<Draft[]>([]);
  const [tick, setTick] = useState(0);
  const loadSide = useCallback(async () => {
    const [e, d] = await Promise.all([
      s.c.client.select<Evidence>("rights_evidence", `investigation_id=eq.${id}&select=id,kind,storage_path,url,sha256,mime,bytes,note,created_at&order=created_at.desc`),
      s.c.client.select<Draft>("rights_drafts", `investigation_id=eq.${id}&select=id,body,model,status,approved_at,created_at&order=created_at.desc`),
    ]);
    setEv(e); setDrafts(d); setTick((t) => t + 1);
  }, [s.c, id]);
  useEffect(() => { loadSide().catch(() => undefined); }, [loadSide]);
  const a = useAction();
  const w = canWrite(s.c);
  if (!s.loaded) return <p className="text-r-muted">{tx("Carregando…", "Loading…")}</p>;
  if (!c) return <Panel className="mx-auto max-w-xl"><Empty icon="folder" title={tx("Caso não encontrado", "Case not found")} action={<a href={`${base(s.c.ws)}/casos`} className={btn.line}>{tx("Ver investigações", "See investigations")}</a>} /></Panel>;
  const patch = (p: Partial<Case>) => a.run(async () => { await s.c.client.update("rights_investigations", c.id, p as Record<string, unknown>); await s.refresh(); setTick((t) => t + 1); });
  const domains = [...new Set(findings.map((r) => r.f.domain).filter(Boolean))] as string[];
  const sellers = [...new Set(findings.map((r) => r.f.seller).filter(Boolean))] as string[];
  return (
    <div className="mx-auto max-w-[1400px]" data-testid="case">
      <a href={`${base(s.c.ws)}/casos`} className={btn.ghost}><Icon name="arrowLeft" size={16} /> {tx("Investigações", "Investigations")}</a>
      <div className="mt-3 flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1 basis-[320px]">
          <p className="text-[13px] font-semibold tracking-[0.08em] text-r-accent" data-testid="case-id">{caseId(c.case_number)}</p>
          <Title c={c} onSave={(title) => patch({ title })} disabled={!w} />
          <p className="mt-1 text-[13px] text-r-muted">{tx("Aberto em", "Opened on")} {fmtDate(c.created_at, true)} · {tx("atualizado", "updated")} {fmtDate(c.updated_at, true)}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Sel label={tx("Status", "Status")} value={c.status} disabled={!w || a.busy} onChange={(v) => patch({ status: v })} options={Object.keys(CASE_STATUS).map((k) => [k, CASE_STATUS[k]()])} testid="case-status" />
          <Sel label={tx("Prioridade", "Priority")} value={c.priority} disabled={!w || a.busy} onChange={(v) => patch({ priority: v })} options={(["high", "medium", "low"] as Level[]).map((k) => [k, LEVEL[k].label()])} testid="case-priority" />
          <Sel label={tx("Responsável", "Reviewer")} value={c.assigned_to ?? ""} disabled={!w || a.busy} onChange={(v) => patch({ assigned_to: v || null })} options={[["", tx("Sem responsável", "Unassigned")], ...people.map((p) => [p.user_id, p.is_me ? `${p.name} (${tx("você", "you")})` : p.name] as [string, string])]} testid="case-reviewer" />
        </div>
      </div>
      {(a.err || a.msg) && <div className="mt-3"><Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note></div>}

      <div className="mt-6 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <div className="grid grid-cols-1 min-w-0 gap-5">
          <Panel className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="serif text-[19px]">{tx("Comparação", "Comparison")}</h2>
              {cur?.f.url && <ExtLink href={cur.f.url} className="text-[13px]">{tx("Abrir fonte", "Open source")}</ExtLink>}</div>
            {findings.length > 1 && (
              <div className="scroll-thin mt-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={tx("Ocorrências do caso", "Case findings")}>
                {findings.map((r) => <button key={r.f.id} role="tab" aria-selected={cur?.f.id === r.f.id} onClick={() => setSel(r.f.id)} className={cx("shrink-0 overflow-hidden rounded-xl border-2", cur?.f.id === r.f.id ? "border-r-accent" : "border-transparent opacity-70")}><FindingImg f={r.f} className="h-14 w-14" /></button>)}
              </div>
            )}
            {cur ? <div className="mt-3 grid grid-cols-1 gap-3"><Compare r={cur} /><TypeBox r={cur} /><PageBox r={cur} /></div> : <p className="mt-3 text-r-muted">{tx("Sem ocorrências vinculadas.", "No linked findings.")}</p>}
          </Panel>
          {cur && <Panel className="p-4 sm:p-5"><h2 className="serif mb-3 text-[19px]">{tx("Camadas de evidência", "Evidence layers")}</h2><Layers r={cur} /></Panel>}
          <EvidencePanel caseId={c.id} ev={ev} reload={loadSide} canPreserve={Boolean(findings.find((r) => r.f.id === c.candidate_id)?.f.image_url || findings[0]?.f.url)} />
          <Enforcement c={c} main={findings.find((r) => r.f.id === c.candidate_id)?.f} approvedDraft={drafts.some((d) => d.status === "approved" || d.status === "sent_manually")} hasDraft={drafts.some((d) => d.status !== "discarded")} />
          <Notices caseId={c.id} drafts={drafts} reload={loadSide} platform={c.platform ?? guessPlatform(findings[0]?.f.domain ?? null, findings[0]?.f.source ?? "")} />
        </div>
        <div className="grid grid-cols-1 min-w-0 content-start gap-5">
          <Panel className="p-4 sm:p-5" data-testid="case-findings">
            <h2 className="serif text-[19px]">{tx("Ocorrências", "Findings")} <span className="text-[14px] text-r-muted">{findings.length}</span></h2>
            <ul className="mt-3 grid grid-cols-1 gap-2">
              {findings.map((r) => (
                <li key={r.f.id} className="flex items-center gap-3 rounded-xl border border-r-line bg-r-bg/50 p-2.5">
                  <FindingImg f={r.f} className="h-11 w-11 shrink-0 rounded-lg" />
                  <span className="min-w-0 flex-1"><b className="block truncate text-[13.5px] font-medium">{r.f.title || r.f.domain || r.f.url}</b>
                    <span className="mt-0.5 flex flex-wrap gap-1"><Badge tone={CLS[r.cls].tone}>{CLS[r.cls].label()}</Badge><Badge tone={STATUS[r.f.status]?.tone}>{STATUS[r.f.status]?.label()}</Badge></span></span>
                  <a href={`${base(s.c.ws)}/revisao/${r.f.id}`} className={btn.ghost} aria-label={tx("Abrir na fila", "Open in queue")}><Icon name="chevronRight" size={16} /></a>
                </li>
              ))}
            </ul>
            <dl className="mt-4 grid grid-cols-1 gap-2 text-[13px]">
              <div><dt className="text-[11.5px] uppercase tracking-[0.08em] text-r-muted">{tx("Produto protegido", "Protected product")}</dt><dd>{s.assets.find((x) => x.id === (c.asset_id ?? cur?.best?.asset_id))?.name ?? tx("Não vinculado", "Not linked")}</dd></div>
              <div><dt className="text-[11.5px] uppercase tracking-[0.08em] text-r-muted">{tx("Domínios", "Domains")}</dt><dd className="break-words">{domains.join(", ") || "—"}</dd></div>
              <div><dt className="text-[11.5px] uppercase tracking-[0.08em] text-r-muted">{tx("Vendedores informados", "Sellers reported")}</dt><dd className="break-words">{sellers.join(", ") || tx("Não informado pela fonte", "Not provided by the source")}</dd></div>
            </dl>
            <p className="mt-3 text-[12px] text-r-muted">{tx("Domínios ou vendedores diferentes não são tratados como a mesma entidade sem evidência.", "Different domains or sellers are not treated as the same entity without evidence.")}</p>
          </Panel>
          <CaseNotes c={c} onSaved={() => { s.refresh(); setTick((t) => t + 1); }} />
          <Panel className="p-4 sm:p-5"><h2 className="serif mb-3 text-[19px]">{tx("Linha do tempo", "Timeline")}</h2><Timeline filter={`investigation_id=eq.${c.id}`} refreshKey={`${tick}${c.updated_at}`} /></Panel>
        </div>
      </div>
    </div>
  );
}

function Title({ c, onSave, disabled }: { c: Case; onSave: (t: string) => void; disabled: boolean }) {
  const [v, setV] = useState(c.title ?? "");
  const [edit, setEdit] = useState(false);
  if (!edit) return <h1 className="serif mt-1 flex items-start gap-2 text-[28px] leading-tight sm:text-[32px]"><span className="min-w-0 break-words">{c.title || tx("Sem título", "Untitled")}</span>{!disabled && <button className={btn.ghost} onClick={() => setEdit(true)} aria-label={tx("Editar título", "Edit title")}><Icon name="edit" size={16} /></button>}</h1>;
  return <div className="mt-1 flex gap-2"><input className={field} value={v} onChange={(e) => setV(e.target.value.slice(0, 160))} autoFocus /><button className={btn.primary} onClick={() => { onSave(v.trim()); setEdit(false); }} disabled={!v.trim()}>{tx("Salvar", "Save")}</button></div>;
}
function Sel({ label, value, onChange, options, disabled, testid }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; disabled?: boolean; testid?: string }) {
  return <label className="block min-w-[130px]"><span className="mb-1 block text-[11.5px] uppercase tracking-[0.08em] text-r-muted">{label}</span>
    <select className={cx(field, "h-9 text-[13.5px]")} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} data-testid={testid}>{options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>;
}

function CaseNotes({ c, onSaved }: { c: Case; onSaved: () => void }) {
  const s = useStore();
  const [notes, setNotes] = useState(c.notes ?? "");
  const a = useAction();
  return (
    <Panel className="p-4 sm:p-5">
      <h2 className="serif text-[19px]">{tx("Notas do caso", "Case notes")}</h2>
      <textarea rows={5} className={cx(field, "mt-3 !h-auto py-2")} value={notes} onChange={(e) => setNotes(e.target.value)} disabled={!canWrite(s.c)} placeholder={tx("O que você verificou, com quem falou, próximos passos…", "What you checked, who you spoke to, next steps…")} data-testid="case-notes" />
      {canWrite(s.c) && <button className={cx(btn.line, "mt-2")} disabled={a.busy || notes === (c.notes ?? "")} onClick={() => a.run(async () => { await s.c.client.update("rights_investigations", c.id, { notes }); onSaved(); }, tx("Notas salvas", "Notes saved"))} data-testid="save-notes">{tx("Salvar notas", "Save notes")}</button>}
      {(a.err || a.msg) && <div className="mt-2"><Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note></div>}
    </Panel>
  );
}

const EV_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
function EvidencePanel({ caseId: cid, ev, reload, canPreserve }: { caseId: string; ev: Evidence[]; reload: () => Promise<void>; canPreserve: boolean }) {
  const s = useStore();
  const a = useAction();
  const [link, setLink] = useState(""); const [note, setNote] = useState("");
  const w = canWrite(s.c);
  const add = (row: Record<string, unknown>, ok: string) => a.run(async () => { await s.c.client.insert("rights_evidence", { investigation_id: cid, ...row }); await reload(); }, ok);
  const upload = (f: File) => a.run(async () => {
    if (!EV_ACCEPT.split(",").includes(f.type) || f.size > 10 * 1024 * 1024) throw new Error(tx("Use JPG, PNG, WebP ou PDF de até 10 MB.", "Use JPG, PNG, WebP or PDF up to 10 MB."));
    const sha = await sha256Hex(f);
    const path = await s.c.client.upload("rights", f, extOf(f));
    await s.c.client.insert("rights_evidence", { investigation_id: cid, kind: f.type === "application/pdf" ? "file" : "screenshot", storage_path: path, sha256: sha, mime: f.type, bytes: f.size, note: f.name.slice(0, 200) });
    await reload();
  }, tx("Evidência registrada", "Evidence recorded"));
  const open = (e: Evidence) => a.run(async () => { const b = await s.c.client.file(e.storage_path!); const u = URL.createObjectURL(b); window.open(u, "_blank", "noopener"); setTimeout(() => URL.revokeObjectURL(u), 60_000); });
  return (
    <Panel className="p-4 sm:p-5" data-testid="evidence">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="serif text-[19px]">{tx("Evidências preservadas", "Preserved evidence")}</h2>
        {w && canPreserve && <button className={btn.primary} disabled={a.busy} onClick={() => a.run(async () => { const r = await s.c.client.post<{ saved: number }>("/api/rights/preserve", { investigationId: cid }); await s.c.client.post("/api/rights/page", { investigationId: cid }).catch(() => undefined); await s.refresh(); await reload(); a.setMsg(tx(`${r.saved} itens preservados`, `${r.saved} items preserved`)); })} data-testid="preserve"><Icon name="download" size={16} /> {tx("Preservar imagem e página", "Preserve image and page")}</button>}
      </div>
      <p className="mt-1 text-[12.5px] text-r-muted">{tx("Cada arquivo fica guardado no armazenamento privado da organização com sua impressão SHA-256 e a data de registro. Evidências não podem ser editadas nem apagadas por usuários.", "Each file is kept in the organization's private storage with its SHA-256 fingerprint and recording time. Evidence cannot be edited or deleted by users.")}</p>
      {(a.err || a.msg) && <div className="mt-3"><Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note></div>}
      {ev.length ? (
        <ul className="mt-3 grid grid-cols-1 gap-2">
          {ev.map((e) => (
            <li key={e.id} className="rounded-xl border border-r-line bg-r-bg/50 p-3 text-[13px]">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="muted"><Icon name={e.kind === "link" ? "link" : e.kind === "note" ? "edit" : "file"} size={12} /> {({ screenshot: tx("Captura", "Screenshot"), file: tx("Arquivo", "File"), link: "Link", note: tx("Nota", "Note") } as Record<string, string>)[e.kind]}</Badge>
                <span className="text-r-muted">{fmtDate(e.created_at, true)}</span>
                {e.storage_path && <button className={cx(btn.ghost, "ml-auto h-8")} onClick={() => open(e)}>{tx("Abrir", "Open")}</button>}
              </div>
              {e.url && <ExtLink href={e.url} className="mt-1 max-w-full text-[12.5px]">{e.url}</ExtLink>}
              {e.note && <p className="mt-1 break-words">{e.note}</p>}
              {e.sha256 && <p className="mt-1 break-all font-mono text-[11.5px] text-r-muted" title="SHA-256"><Icon name="hash" size={12} className="mr-1 inline" />{e.sha256}</p>}
            </li>
          ))}
        </ul>
      ) : <p className="mt-3 text-[13px] text-r-muted">{tx("Nenhuma evidência registrada ainda.", "No evidence recorded yet.")}</p>}
      {w && (
        <div className="mt-4 grid grid-cols-1 gap-2 border-t border-r-line pt-4">
          <div className="flex flex-wrap gap-2">
            <label className={cx(btn.line, "cursor-pointer")}><Icon name="upload" size={16} /> {tx("Enviar captura ou PDF", "Upload screenshot or PDF")}<input type="file" accept={EV_ACCEPT} className="sr-only" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} data-testid="evidence-file" /></label>
          </div>
          <div className="flex gap-2"><input className={field} placeholder="https://…" value={link} onChange={(e) => setLink(e.target.value)} aria-label={tx("Link", "Link")} />
            <button className={btn.line} disabled={a.busy || !/^https?:\/\/\S+$/i.test(link.trim())} onClick={() => { add({ kind: "link", url: link.trim() }, tx("Link registrado", "Link recorded")); setLink(""); }}>{tx("Adicionar link", "Add link")}</button></div>
          <div className="flex gap-2"><input className={field} placeholder={tx("Observação com data (ex.: anúncio ainda ativo)", "Dated note (e.g. listing still live)")} value={note} onChange={(e) => setNote(e.target.value.slice(0, 2000))} aria-label={tx("Nota", "Note")} />
            <button className={btn.line} disabled={a.busy || !note.trim()} onClick={() => { add({ kind: "note", note: note.trim() }, tx("Nota registrada", "Note recorded")); setNote(""); }}>{tx("Registrar", "Record")}</button></div>
        </div>
      )}
    </Panel>
  );
}

function Notices({ caseId: cid, drafts, reload, platform }: { caseId: string; drafts: Draft[]; reload: () => Promise<void>; platform: string }) {
  const s = useStore();
  const a = useAction();
  const w = canWrite(s.c);
  return (
    <Panel className="p-4 sm:p-5" data-testid="notices">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="serif text-[19px]">{tx("Notificação", "Notice")}</h2>
        {w && <div className="flex flex-wrap gap-2">
          {s.c.providers.ai ? <button className={btn.line} disabled={a.busy} onClick={() => a.run(async () => { await s.c.client.post("/api/rights/draft", { investigationId: cid, language: lang(), platform }); await reload(); })} data-testid="ai-draft"><Icon name="sparkle" size={15} /> {tx("Rascunho com IA", "AI draft")}</button>
            : <span className="self-center text-[12.5px] text-r-muted">{tx("IA não configurada", "AI not configured")}</span>}
          <button className={btn.ghost} disabled={a.busy} onClick={() => a.run(async () => { await s.c.client.insert("rights_drafts", { investigation_id: cid, body: tx("Prezados,\n\n", "Hello,\n\n") }); await reload(); })}>{tx("Rascunho manual", "Manual draft")}</button>
        </div>}
      </div>
      <p className="mt-1 text-[12.5px] text-r-muted">{tx("A Forma nunca envia notificações. Você revisa, aprova e envia pelo canal oficial da plataforma. A remoção só deve ser registrada depois de verificada.", "Forma never sends notices. You review, approve and submit through the platform's official channel. Removal should only be recorded once verified.")}</p>
      {a.err && <div className="mt-2"><Note tone="bad">{a.err}</Note></div>}
      {drafts.map((d) => <DraftEditor key={d.id} d={d} reload={reload} />)}
    </Panel>
  );
}

function DraftEditor({ d, reload }: { d: Draft; reload: () => Promise<void> }) {
  const s = useStore();
  const [body, setBody] = useState(d.body);
  const a = useAction();
  const locked = d.status !== "draft" || !canWrite(s.c);
  const st = { draft: tx("Rascunho", "Draft"), approved: tx("Aprovado", "Approved"), sent_manually: tx("Enviado por uma pessoa", "Sent by a person"), discarded: tx("Descartado", "Discarded") }[d.status] ?? d.status;
  const set = (status: string) => a.run(async () => { await s.c.client.update("rights_drafts", d.id, { status }); await reload(); });
  return (
    <div className="mt-4 rounded-xl border border-r-line bg-r-bg/50 p-3" data-testid="draft">
      <div className="flex flex-wrap items-center gap-2 text-[12.5px]"><Badge tone={d.status === "approved" || d.status === "sent_manually" ? "good" : "muted"}>{st}</Badge>
        <span className="text-r-muted">{d.model ? tx(`Gerado por IA (${d.model}) — revise antes de aprovar`, `AI-generated (${d.model}) — review before approving`) : tx("Escrito por uma pessoa", "Written by a person")}</span></div>
      <textarea rows={8} className={cx(field, "mt-2 !h-auto py-2 font-mono !text-[13px]")} value={body} onChange={(e) => setBody(e.target.value)} disabled={locked} />
      {!locked && <div className="mt-2 flex flex-wrap gap-2">
        <button className={btn.line} disabled={a.busy || body === d.body} onClick={() => a.run(async () => { await s.c.client.update("rights_drafts", d.id, { body }); await reload(); })}>{tx("Salvar", "Save")}</button>
        <button className={btn.primary} disabled={a.busy || body !== d.body} title={body !== d.body ? tx("Salve antes de aprovar", "Save before approving") : undefined} onClick={() => set("approved")}>{tx("Aprovar", "Approve")}</button>
        <button className={btn.ghost} disabled={a.busy} onClick={() => set("discarded")}>{tx("Descartar", "Discard")}</button>
      </div>}
      {d.status === "approved" && canWrite(s.c) && <div className="mt-2 flex flex-wrap gap-2">
        <button className={btn.line} onClick={() => navigator.clipboard?.writeText(d.body)}>{tx("Copiar texto", "Copy text")}</button>
        <button className={btn.ghost} disabled={a.busy} onClick={() => set("sent_manually")}>{tx("Marcar como enviado por mim", "Mark as sent by me")}</button>
      </div>}
      {a.err && <p className="mt-2 text-[12.5px] text-[#f0a38e]">{a.err}</p>}
    </div>
  );
}
