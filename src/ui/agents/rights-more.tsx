// Secondary pages: domains (real aggregation of findings), notices (real drafts), reports (phase 3),
// settings (providers, usage, limits) and help (the documented rules behind classification and priority).
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { tx } from "../../agents/client";
import { Icon } from "../icons";
import { cx } from "../ui";
import { Badge, base, btn, caseId, CLS, Empty, fmtDate, PageHead, Panel, STATUS, Unavailable, useEnriched, useStore } from "./rights-shared";
import { AuthorizedList, EnforcementSummary, RepeatOffenders } from "./rights-reports";

export function Sellers() {
  const s = useStore();
  const rows = useEnriched();
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const m = new Map<string, { domain: string; total: number; pending: number; confirmed: number; authorized: number; sellers: Set<string>; last: string }>();
    for (const r of rows) {
      if (!r.f.domain) continue;
      const x = m.get(r.f.domain) ?? { domain: r.f.domain, total: 0, pending: 0, confirmed: 0, authorized: 0, sellers: new Set<string>(), last: r.f.created_at };
      x.total++; if (r.f.status === "new" || r.f.status === "later") x.pending++; if (r.f.status === "confirmed" || r.f.status === "investigating") x.confirmed++; if (r.f.status === "authorized") x.authorized++;
      if (r.f.seller) x.sellers.add(r.f.seller); if (r.f.created_at > x.last) x.last = r.f.created_at;
      m.set(r.f.domain, x);
    }
    return [...m.values()].filter((x) => !q || x.domain.includes(q.toLowerCase())).sort((a, b) => b.confirmed - a.confirmed || b.total - a.total);
  }, [rows, q]);
  return (
    <div className="mx-auto max-w-6xl" data-testid="sellers">
      <PageHead eyebrow={tx("Origem", "Origin")} title={tx("Vendedores e domínios", "Sellers and domains")} sub={tx("Onde seus resultados aparecem, agrupado pelo domínio informado por cada fonte.", "Where your results appear, grouped by the domain each source reported.")} />
      <input className="mt-5 h-10 w-full max-w-sm rounded-xl border border-r-line bg-r-bg px-3 text-[14px] outline-none focus:border-r-accent" placeholder={tx("Filtrar domínio", "Filter domain")} value={q} onChange={(e) => setQ(e.target.value)} />
      <Panel className="mt-4 overflow-x-auto">
        {!list.length ? <Empty icon="store" title={tx("Nenhum domínio ainda", "No domains yet")}>{tx("Domínios aparecem aqui depois das varreduras.", "Domains appear here after scans.")}</Empty> : (
          <table className="w-full min-w-[640px] text-left text-[13.5px]">
            <thead className="border-b border-r-line text-[12px] uppercase tracking-[0.08em] text-r-muted"><tr>
              <th className="px-4 py-3 font-medium">{tx("Domínio", "Domain")}</th><th className="px-3 py-3 font-medium">{tx("Resultados", "Results")}</th><th className="px-3 py-3 font-medium">{tx("Pendentes", "Pending")}</th>
              <th className="px-3 py-3 font-medium">{tx("Confirmados", "Confirmed")}</th><th className="px-3 py-3 font-medium">{tx("Autorizados", "Authorized")}</th><th className="px-3 py-3 font-medium">{tx("Vendedores informados", "Sellers reported")}</th><th className="px-3 py-3 font-medium">{tx("Último", "Latest")}</th></tr></thead>
            <tbody className="divide-y divide-r-line">{list.map((x) => (
              <tr key={x.domain}><td className="px-4 py-2.5 font-medium">{x.domain}</td><td className="px-3 py-2.5">{x.total}</td><td className="px-3 py-2.5">{x.pending}</td><td className="px-3 py-2.5">{x.confirmed}</td><td className="px-3 py-2.5">{x.authorized}</td>
                <td className="max-w-[220px] truncate px-3 py-2.5 text-r-muted">{[...x.sellers].join(", ") || "—"}</td><td className="px-3 py-2.5 text-r-muted">{fmtDate(x.last)}</td></tr>))}</tbody>
          </table>
        )}
      </Panel>
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <RepeatOffenders />
        <AuthorizedList />
      </div>
    </div>
  );
}

interface DraftRow { id: string; investigation_id: string; status: string; model: string | null; created_at: string; approved_at: string | null }
export function Notices() {
  const s = useStore();
  const [list, setList] = useState<DraftRow[] | null>(null);
  useEffect(() => { s.c.client.select<DraftRow>("rights_drafts", "select=id,investigation_id,status,model,created_at,approved_at&order=created_at.desc").then(setList).catch(() => setList([])); }, [s.c]);
  const label = (x: string) => ({ draft: tx("Rascunho", "Draft"), approved: tx("Aprovado, aguardando envio por você", "Approved, awaiting your submission"), sent_manually: tx("Enviado por uma pessoa", "Sent by a person"), discarded: tx("Descartado", "Discarded") }[x] ?? x);
  return (
    <div className="mx-auto max-w-5xl" data-testid="notices-page">
      <PageHead eyebrow={tx("Ações", "Actions")} title={tx("Notificações e remoções", "Notices and removals")} sub={tx("Rascunhos de notificação criados nos seus casos. A Forma não envia nada: o envio é feito por você, no canal oficial da plataforma.", "Notice drafts created in your cases. Forma sends nothing: you submit through the platform's official channel.")} />
      <Panel className="mt-6">
        {list === null ? <p className="p-6 text-r-muted">{tx("Carregando…", "Loading…")}</p> : !list.length ? <Empty icon="mail" title={tx("Nenhuma notificação ainda", "No notices yet")}>{tx("Crie um rascunho dentro de uma investigação.", "Create a draft inside an investigation.")}</Empty> : (
          <ul className="divide-y divide-r-line">{list.map((d) => { const c = s.cases.find((x) => x.id === d.investigation_id); return (
            <li key={d.id}><a href={`${base(s.c.ws)}/casos/${d.investigation_id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-r-elev/40">
              <span className="text-[12.5px] font-semibold text-r-accent">{c ? caseId(c.case_number) : "—"}</span>
              <span className="min-w-0 flex-1 truncate text-[14px]">{c?.title ?? ""}</span>
              <Badge tone={d.status === "sent_manually" || d.status === "approved" ? "good" : "muted"}>{label(d.status)}</Badge>
              <span className="text-[12px] text-r-muted">{d.model ? tx("IA", "AI") : tx("Manual", "Manual")} · {fmtDate(d.created_at)}</span>
            </a></li>); })}</ul>
        )}
      </Panel>
      <div className="mt-6"><EnforcementSummary /></div>
    </div>
  );
}

export { Reports, Settings } from "./rights-reports";

export function Help() {
  const H = ({ t, children }: { t: string; children: ReactNode }) => <Panel className="p-5"><h2 className="serif text-[18px]">{t}</h2><div className="mt-2 grid grid-cols-1 gap-2 text-[14px] leading-relaxed text-r-muted">{children}</div></Panel>;
  return (
    <div className="mx-auto max-w-4xl" data-testid="help">
      <PageHead eyebrow={tx("Como funciona", "How it works")} title={tx("Ajuda", "Help")} />
      <div className="mt-6 grid grid-cols-1 gap-4">
        <H t={tx("Como as correspondências são classificadas", "How matches are classified")}>
          <p><b className="text-r-text">{CLS.exact.label()}</b> — {tx("arquivo idêntico (SHA-256), distância PDQ até 31 bits em imagens com qualidade ≥ 50, ou “imagem completa” segundo o Google Vision.", "identical file (SHA-256), PDQ distance up to 31 bits on images with quality ≥ 50, or a Google Vision “full matching image”.")}</p>
          <p><b className="text-r-text">{CLS.partial.label()}</b> — {tx("“imagem parcial” segundo o Google Vision (recorte ou montagem), ou distância PDQ de 32 a 63 bits.", "Google Vision “partial matching image” (crop or composite), or PDQ distance 32–63 bits.")}</p>
          <p><b className="text-r-text">{CLS.similar.label()}</b> — {tx("o Google Vision considera a imagem parecida, sem ser a mesma.", "Google Vision considers the image alike without being the same.")}</p>
          <p><b className="text-r-text">{CLS.brand.label()}</b> — {tx("sem correspondência de imagem, mas a detecção de logotipos reconheceu um logotipo com o nome da sua marca.", "no image match, but logo detection recognised a logo with your brand's name.")}</p>
          <p><b className="text-r-text">{CLS.insufficient.label()}</b> — {tx("nenhum dos sinais acima (por exemplo, sem imagem para comparar).", "none of the signals above (for example, no image to compare).")}</p>
          <p>{tx("A distância PDQ é mostrada em bits (de 0 a 256). Não convertemos distâncias em porcentagens.", "PDQ distance is shown in bits (0–256). We do not convert distances into percentages.")}</p>
        </H>
        <H t={tx("Prioridade", "Priority")}>
          <p>{tx("Pontos: exata 3 · parcial ou marca 2 · semelhante 1; +1 se o anúncio tem preço; +1 se o domínio tem 3 ou mais resultados; +1 se foi encontrado de novo em outra varredura. 4 ou mais = alta, 2–3 = média, abaixo = baixa. Serve para ordenar a fila, não é uma probabilidade.", "Points: exact 3 · partial or brand 2 · similar 1; +1 if the listing has a price; +1 if the domain has 3 or more results; +1 if found again in a later scan. 4 or more = high, 2–3 = medium, below = low. It orders the queue; it is not a probability.")}</p>
        </H>
        <H t={tx("Tipos de problema", "Problem types")}>
          <p>{tx("A Forma sugere um tipo a partir de sinais observáveis e uma pessoa confirma: imagem copiada (mesma imagem fora de marketplace), possível falsificação (imagem igual em marketplace com preço muito abaixo do oficial), cópia de design (só parecida), uso da marca (nome ou logotipo da marca em domínio que não é seu) e possível vendedor não autorizado (sua imagem ou marca em marketplace com preço normal).", "Forma suggests a type from observable signals and a person confirms: copied image (same image outside marketplaces), possible counterfeit (same image on a marketplace far below the official price), design copy (only similar), impersonation (brand name or logo on a domain that isn't yours) and potentially unauthorized seller (your image or brand on a marketplace at a normal price).")}</p>
          <p>{tx("A força dos sinais (fracos, médios, fortes) só ordena a fila. Não é probabilidade de violação.", "Signal strength (weak, medium, strong) only orders the queue. It is not a probability of infringement.")}</p>
        </H>
        <H t={tx("O que a Forma não faz", "What Forma does not do")}>
          <p>{tx("Não declara violação com base em semelhança visual, não envia notificações, não marca anúncios como removidos sem uma pessoa registrar (e mostra separadamente quando o servidor verificou a página fora do ar), não apresenta estimativas como fato e não acessa páginas que exigem login ou CAPTCHA.", "It does not declare infringement from visual similarity, send notices, mark listings as removed unless a person records it (and shows separately when the server verified the page is down), present estimates as fact, or access pages that require login or CAPTCHA.")}</p>
        </H>
        <H t={tx("Atalhos da fila de revisão", "Review queue shortcuts")}>
          <p><Kbd>J</Kbd>/<Kbd>K</Kbd> {tx("navegar", "move")} · <Kbd>C</Kbd> {tx("confirmar", "confirm")} · <Kbd>D</Kbd> {tx("descartar", "dismiss")} · <Kbd>A</Kbd> {tx("autorizado", "authorized")} · <Kbd>I</Kbd> {tx("investigar", "investigate")} · <Kbd>L</Kbd> {tx("revisar depois", "review later")} · <Kbd>X</Kbd> {tx("selecionar", "select")} · <Kbd>Z</Kbd> {tx("desfazer a última decisão", "undo the last decision")}</p>
        </H>
      </div>
    </div>
  );
}
const Kbd = ({ children }: { children: ReactNode }) => <kbd className="rounded-md border border-r-line bg-r-bg px-1.5 py-0.5 font-mono text-[12px] text-r-text">{children}</kbd>;
