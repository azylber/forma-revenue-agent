// Enforcement tracking on a case: platform, approval → filing (done by a person, on the platform) → outcome.
// "Removed" is only recorded when a person says so; the server's page check is shown next to it as an
// independent observation (HTTP 404/410 = page gone). Nothing is submitted by Forma.
import { useEffect } from "react";
import { tx } from "../../agents/client";
import { Icon } from "../icons";
import { cx } from "../ui";
import { Badge, btn, canWrite, ENF, fmtDate, guessPlatform, Note, Panel, PLATFORMS, useAction, useStore, type Case, type Finding } from "./rights-shared";

const STEPS = ["drafted", "approved", "filed", "result"] as const;
export function Enforcement({ c, main, approvedDraft, hasDraft }: { c: Case; main: Finding | undefined; approvedDraft: boolean; hasDraft: boolean }) {
  const s = useStore(); const a = useAction(); const w = canWrite(s.c);
  const platform = c.platform ?? guessPlatform(main?.domain ?? null, main?.source ?? "");
  const patch = (p: Record<string, unknown>) => a.run(async () => { await s.c.client.update("rights_investigations", c.id, p); await s.refresh(); });
  // Keep the case status in step with the notice drafts (a person approved the text in the notice panel).
  useEffect(() => {
    if (!w) return;
    if (approvedDraft && (c.enforcement_status === "none" || c.enforcement_status === "drafted")) patch({ enforcement_status: "approved", platform });
    else if (hasDraft && c.enforcement_status === "none") patch({ enforcement_status: "drafted", platform });
  }, [approvedDraft, hasDraft, c.enforcement_status]); // eslint-disable-line react-hooks/exhaustive-deps
  const recheck = () => a.run(async () => { await s.c.client.post("/api/rights/page", { investigationId: c.id }); await s.refresh(); });
  const rc = c.removal_check;
  const st = c.enforcement_status;
  const reached = (k: (typeof STEPS)[number]) => {
    const order = ["none", "drafted", "approved", "filed"];
    return k === "result" ? ["removed", "rejected", "no_response"].includes(st) : order.indexOf(st) >= order.indexOf(k) || ["removed", "rejected", "no_response"].includes(st);
  };
  const RES: Record<string, () => string> = { gone: () => tx("página não existe mais (HTTP 404/410)", "page no longer exists (HTTP 404/410)"), online: () => tx("página ainda no ar", "page still online"), unavailable: () => tx("página no ar, produto indisponível", "page online, product unavailable"), blocked: () => tx("página exige login/verificação", "page requires login/verification"), unreachable: () => tx("não foi possível acessar", "could not be reached"), robots_disallowed: () => tx("robots.txt não permite verificar", "robots.txt does not allow checking") };
  return (
    <Panel className="p-4 sm:p-5" data-testid="enforcement">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="serif text-[19px]">{tx("Ação na plataforma", "Platform action")}</h2>
        <Badge tone={ENF[st]?.tone}>{ENF[st]?.label() ?? st}</Badge>
      </div>
      <ol className="mt-3 grid grid-cols-4 gap-1.5 text-[11.5px]" aria-label={tx("Etapas", "Steps")}>
        {STEPS.map((k, i) => <li key={k} className={cx("rounded-lg border px-2 py-1.5 text-center", reached(k) ? "border-r-accent/50 bg-r-accent/10 text-r-accent" : "border-r-line text-r-muted")}>{i + 1}. {[tx("Rascunho", "Draft"), tx("Aprovada", "Approved"), tx("Enviada", "Filed"), tx("Resultado", "Outcome")][i]}</li>)}
      </ol>
      <label className="mt-3 flex flex-wrap items-center gap-2 text-[13px]"><span className="text-r-muted">{tx("Plataforma", "Platform")}</span>
        <select className="h-9 rounded-lg border border-r-line bg-r-bg px-2 text-[13px]" value={platform} disabled={!w || a.busy} onChange={(e) => patch({ platform: e.target.value })} data-testid="platform">
          {PLATFORMS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      {c.filed_at && <p className="mt-2 text-[12.5px] text-r-muted">{tx("Enviada em", "Filed on")} {fmtDate(c.filed_at, true)}{c.resolved_at ? ` · ${tx("resultado em", "outcome on")} ${fmtDate(c.resolved_at, true)}` : ""}</p>}
      {w && <div className="mt-3 flex flex-wrap gap-2">
        {(st === "none" || st === "drafted") && <p className="text-[12.5px] text-r-muted">{tx("Crie e aprove a notificação abaixo. Depois você a envia pelo canal oficial da plataforma.", "Create and approve the notice below. Then you submit it through the platform's official channel.")}</p>}
        {st === "approved" && <button className={btn.primary} disabled={a.busy} onClick={() => patch({ enforcement_status: "filed", platform })} data-testid="mark-filed"><Icon name="send" size={15} /> {tx("Enviei na plataforma", "I filed it on the platform")}</button>}
        {st === "filed" && <>
          <button className={btn.line} disabled={a.busy || !main?.url} onClick={recheck} data-testid="recheck"><Icon name="scan" size={15} /> {tx("Verificar se saiu do ar", "Check if it's down")}</button>
          <button className={btn.line} disabled={a.busy} onClick={() => { if (rc?.result === "gone" || confirm(tx("O servidor não confirmou a remoção. Você verificou manualmente que o anúncio saiu do ar?", "The server has not confirmed removal. Did you verify manually that the listing is down?"))) patch({ enforcement_status: "removed" }); }} data-testid="mark-removed"><Icon name="checkCircle" size={15} /> {tx("Removido", "Removed")}</button>
          <button className={btn.ghost} disabled={a.busy} onClick={() => patch({ enforcement_status: "rejected" })}>{tx("Recusada", "Rejected")}</button>
          <button className={btn.ghost} disabled={a.busy} onClick={() => patch({ enforcement_status: "no_response" })}>{tx("Sem resposta", "No response")}</button>
        </>}
        {["removed", "rejected", "no_response"].includes(st) && <button className={btn.ghost} disabled={a.busy} onClick={() => patch({ enforcement_status: "filed" })}>{tx("Reabrir acompanhamento", "Reopen tracking")}</button>}
      </div>}
      {rc && <p className="mt-3 rounded-xl border border-r-line bg-r-bg/50 px-3 py-2 text-[12.5px]" data-testid="removal-check">
        <b className="font-medium">{tx("Verificação do servidor", "Server check")}:</b> {RES[rc.result]?.() ?? rc.result}{rc.status ? ` · HTTP ${rc.status}` : ""} · {fmtDate(rc.at, true)}
        {st === "removed" && rc.result !== "gone" && <span className="block text-[#ecc77f]">{tx("Remoção registrada por uma pessoa, não confirmada pelo servidor.", "Removal recorded by a person, not confirmed by the server.")}</span>}
      </p>}
      {(a.err || a.msg) && <div className="mt-2"><Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note></div>}
    </Panel>
  );
}
