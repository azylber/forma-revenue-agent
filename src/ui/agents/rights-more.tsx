// Secondary pages: domains (real aggregation of findings), notices (real drafts), reports (phase 3),
// settings (providers, usage, limits) and help (the documented rules behind classification and priority).
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { tx } from "../../agents/client";
import { Icon } from "../icons";
import { cx } from "../ui";
import { Badge, base, btn, caseId, CLS, Empty, fmtDate, PageHead, Panel, STATUS, Unavailable, useEnriched, useStore } from "./rights-shared";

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
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Unavailable phase={2} title={tx("Inteligência de vendedores e domínios", "Seller and domain intelligence")}>{tx("Histórico por vendedor, vínculo entre anúncios e lista de revendedores autorizados chegam na fase 2. Nada aqui associa domínios ou vendedores diferentes como sendo a mesma entidade.", "Per-seller history, links between listings and an authorized-reseller list arrive in phase 2. Nothing here treats different domains or sellers as the same entity.")}</Unavailable>
        <Unavailable phase={2} title={tx("Vendedores autorizados", "Authorized sellers")}>{tx("Hoje você marca resultados individuais como autorizados na fila de revisão. Uma lista de vendedores autorizados aplicada automaticamente chega na fase 2.", "Today you mark individual results as authorized in the review queue. An automatically applied authorized-seller list arrives in phase 2.")}</Unavailable>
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
      <div className="mt-6"><Unavailable phase={3} title={tx("Envio assistido e acompanhamento de remoções", "Assisted submission and removal tracking")}>{tx("Pacotes de evidências para envio às plataformas e verificação de que o anúncio foi removido chegam na fase 3. Até lá, nenhum anúncio é marcado como removido.", "Evidence packages for platforms and verification that a listing was removed arrive in phase 3. Until then, no listing is marked as removed.")}</Unavailable></div>
    </div>
  );
}

export function Reports() {
  const rows = useEnriched();
  const s = useStore();
  const byCls = (Object.keys(CLS) as (keyof typeof CLS)[]).map((k) => [CLS[k].label(), rows.filter((r) => r.cls === k).length] as const);
  const byStatus = Object.keys(STATUS).map((k) => [STATUS[k].label(), rows.filter((r) => r.f.status === k).length] as const);
  return (
    <div className="mx-auto max-w-5xl" data-testid="reports">
      <PageHead eyebrow={tx("Análise", "Analysis")} title={tx("Relatórios", "Reports")} sub={tx("Contagens atuais dos seus dados. Relatórios periódicos e exportação chegam na fase 3.", "Current counts from your data. Periodic reports and export arrive in phase 3.")} />
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        {[[tx("Por tipo de correspondência", "By match type"), byCls], [tx("Por status de revisão", "By review status"), byStatus]].map(([t, l]) => (
          <Panel key={t as string} className="p-5"><h2 className="serif text-[18px]">{t as string}</h2>
            <dl className="mt-3 grid grid-cols-1 gap-1.5 text-[13.5px]">{(l as readonly (readonly [string, number])[]).map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-r-line/60 pb-1.5"><dt className="text-r-muted">{k}</dt><dd className="font-medium">{s.loaded ? v : "—"}</dd></div>)}</dl></Panel>
        ))}
      </div>
      <div className="mt-6"><Unavailable phase={3} title={tx("Relatórios periódicos e exportação", "Periodic reports and export")}>{tx("Relatórios mensais, exportação em PDF/CSV e pacotes de evidências chegam na fase 3. Nenhuma estimativa de perdas financeiras será apresentada sem dados que a sustentem.", "Monthly reports, PDF/CSV export and evidence packages arrive in phase 3. No estimate of financial losses will be shown without data to support it.")}</Unavailable></div>
    </div>
  );
}

export function Settings() {
  const s = useStore();
  const p = s.c.providers;
  const prov: [string, boolean, string][] = [
    ["Google Cloud Vision", p.googleVision, tx("Detecção na web (páginas, imagens completas, parciais e semelhantes, entidades) e detecção de logotipos.", "Web detection (pages, full, partial and similar images, entities) and logo detection.")],
    [tx("Mercado Livre (API oficial)", "Mercado Livre (official API)"), p.mercadolivre, tx("Busca de anúncios por palavras-chave.", "Listing search by keywords.")],
    [tx("IA (Claude)", "AI (Claude)"), p.ai, tx("Rascunhos de notificação para revisão humana.", "Notice drafts for human review.")],
    [tx("Embeddings visuais", "Visual embeddings"), p.embeddings, tx("Comparação visual adicional (opcional).", "Additional visual comparison (optional).")],
  ];
  return (
    <div className="mx-auto max-w-4xl" data-testid="settings">
      <PageHead eyebrow={tx("Organização", "Organization")} title={tx("Configurações", "Settings")} sub={tx("Provedores conectados, consumo do mês e seu papel neste workspace.", "Connected providers, this month's usage and your role in this workspace.")} />
      <Panel className="mt-6 p-5">
        <h2 className="serif text-[18px]">{tx("Provedores", "Providers")}</h2>
        <ul className="mt-3 grid grid-cols-1 gap-2">{prov.map(([n, ok, d]) => (
          <li key={n} className="flex flex-wrap items-center gap-3 rounded-xl border border-r-line bg-r-bg/50 p-3"><Icon name={ok ? "checkCircle" : "minusCircle"} size={18} className={ok ? "text-r-accent" : "text-r-muted"} />
            <span className="min-w-0 flex-1"><b className="block text-[14px] font-medium">{n}</b><span className="block text-[12.5px] text-r-muted">{d}</span></span>
            <Badge tone={ok ? "good" : "muted"}>{ok ? tx("Conectado", "Connected") : tx("Não configurado", "Not configured")}</Badge></li>))}</ul>
        <p className="mt-3 text-[12.5px] text-r-muted">{tx("As credenciais ficam somente no servidor da Forma e nunca são exibidas no navegador. A equipe Forma conecta novos provedores.", "Credentials live only on Forma's server and are never shown in the browser. The Forma team connects new providers.")}</p>
      </Panel>
      <Panel className="mt-4 p-5" data-testid="usage">
        <h2 className="serif text-[18px]">{tx("Consumo do mês", "This month's usage")}</h2>
        {s.usage ? <div className="mt-3">
          <div className="flex justify-between text-[13.5px]"><span>{tx("Varreduras", "Scans")}</span><b>{s.usage.runs} / {s.usage.run_limit}</b></div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-r-bg" role="progressbar" aria-valuemin={0} aria-valuemax={s.usage.run_limit} aria-valuenow={s.usage.runs}><div className="h-full rounded-full bg-r-accent" style={{ width: `${Math.min(100, (s.usage.runs / Math.max(1, s.usage.run_limit)) * 100)}%` }} /></div>
          <p className="mt-2 text-[12.5px] text-r-muted">{tx(`${s.usage.units} requisições a provedores neste mês. O limite renova no dia 1.`, `${s.usage.units} provider requests this month. The limit resets on the 1st.`)}</p>
        </div> : <p className="mt-2 text-r-muted">—</p>}
      </Panel>
      <Panel className="mt-4 p-5"><h2 className="serif text-[18px]">{tx("Seu acesso", "Your access")}</h2><p className="mt-2 text-[14px]">{tx("Papel", "Role")}: <b>{s.c.role}</b></p>
        <p className="mt-1 text-[12.5px] text-r-muted">{tx("Leitores veem tudo, mas não fazem varreduras nem decisões. Membros e convites são gerenciados no workspace.", "Viewers see everything but cannot scan or decide. Members and invites are managed in the workspace.")}</p>
        <a href={`#/workspace?org=${s.c.ws}`} className={cx(btn.line, "mt-3")}>{tx("Abrir workspace", "Open workspace")}</a></Panel>
      <div className="mt-4"><Unavailable phase={2} title={tx("Monitoramento recorrente", "Recurring monitoring")}>{tx("Varreduras agendadas do catálogo, em segundo plano, chegam na fase 2. Hoje as buscas são feitas sob demanda, uma imagem por vez.", "Scheduled background catalog scans arrive in phase 2. Today searches run on demand, one image at a time.")}</Unavailable></div>
    </div>
  );
}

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
        <H t={tx("O que a Forma não faz", "What Forma does not do")}>
          <p>{tx("Não declara violação com base em semelhança visual, não envia notificações, não marca anúncios como removidos sem verificação, não estima perdas financeiras e não acessa páginas que exigem login ou CAPTCHA.", "It does not declare infringement from visual similarity, send notices, mark listings as removed without verification, estimate financial losses, or access pages behind logins or CAPTCHAs.")}</p>
        </H>
        <H t={tx("Atalhos da fila de revisão", "Review queue shortcuts")}>
          <p><Kbd>J</Kbd>/<Kbd>K</Kbd> {tx("navegar", "move")} · <Kbd>C</Kbd> {tx("confirmar", "confirm")} · <Kbd>D</Kbd> {tx("descartar", "dismiss")} · <Kbd>A</Kbd> {tx("autorizado", "authorized")} · <Kbd>I</Kbd> {tx("investigar", "investigate")} · <Kbd>L</Kbd> {tx("revisar depois", "review later")} · <Kbd>X</Kbd> {tx("selecionar", "select")}</p>
        </H>
      </div>
    </div>
  );
}
const Kbd = ({ children }: { children: ReactNode }) => <kbd className="rounded-md border border-r-line bg-r-bg px-1.5 py-0.5 font-mono text-[12px] text-r-text">{children}</kbd>;
