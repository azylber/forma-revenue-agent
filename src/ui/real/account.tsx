// Real workspaces ("Conta real"): sign-in, workspace list, overview, customers, import and team.
// Data comes from Supabase with the signed-in user's token; RLS isolates each tenant.
// Customer data stays in memory only (never in localStorage) and sending is OFF here: no campaign,
// automation or message can be started from this area.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { parseCsv } from "../../domain/csv";
import { autoMapColumns, buildImport, IMPORT_FIELDS, type ImportField, type ImportPreview } from "../../domain/import";
import { baseHealth } from "../../domain/insights";
import { computeStats, LIFECYCLE_LABEL } from "../../domain/stats";
import type { Customer } from "../../domain/types";
import { readXlsx } from "../../domain/xlsx";
import { Api, ApiError, loadSession, sendLoginLink, signOut, type ImportResult, type Session, type Workspace } from "../../real/supabase";
import { HealthChart } from "../insights";
import { navigate } from "../store";
import { Badge, Button, Callout, cx, Field, fmtBRL, fmtInt, inputCls, Tabs } from "../ui";

const ROLE_LABEL: Record<Workspace["role"], string> = { owner: "Proprietário", admin: "Administrador", operator: "Operador", viewer: "Leitura" };
const CONSENT: Record<Customer["consent"], { label: string; tone: "good" | "neutral" | "bad" }> = {
  opt_in: { label: "Autorizou", tone: "good" }, unknown: { label: "Sem registro", tone: "neutral" }, opt_out: { label: "Descadastrado", tone: "bad" },
};

const friendly = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  if (/only Forma staff/.test(m)) return "Só a equipe da Forma pode criar um espaço de cliente.";
  if (/must sign in once/.test(m)) return "Essa pessoa precisa entrar uma vez com o e-mail dela antes de ser adicionada.";
  if (/only an owner/.test(m)) return "Só um proprietário pode adicionar outro proprietário.";
  if (/not allowed/.test(m)) return "Você não tem permissão para isso neste espaço.";
  if (/rate limit|security purposes/i.test(m)) return "Muitos pedidos de link em pouco tempo. Espere alguns minutos e tente de novo.";
  if (e instanceof ApiError && e.status === 401) return "Sua sessão expirou. Entre de novo.";
  return m;
};

export const maskPhone = (p: string) => p.replace(/^(\+\d{2})(\d{2})(\d+)(\d{4})$/, (_m, c, ddd, mid: string, end) => `${c} ${ddd} ${"•".repeat(mid.length)}-${end}`);

function Frame({ children, email, onSignOut, crumb }: { children: ReactNode; email?: string; onSignOut?: () => void; crumb?: ReactNode }) {
  return (
    <div className="min-h-dvh bg-paper">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 sm:px-6">
          <a href="#/conta" className="text-[15px] font-semibold tracking-tight">Forma</a>
          <span className="text-ink/30">/</span>
          <span className="min-w-0 truncate text-[14px] text-ink/70">{crumb ?? "Conta"}</span>
          <div className="ml-auto flex items-center gap-2 text-[12.5px] text-ink/55">
            {email && <span className="hidden truncate sm:inline">{email}</span>}
            {onSignOut && <Button size="sm" variant="ghost" onClick={onSignOut}>Sair</Button>}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}

function Login({ notice }: { notice?: string }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState(notice ?? "");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setErr("");
    try { await sendLoginLink(email, `${location.origin}/`); setSent(true); } catch (e) { setErr(friendly(e)); } finally { setBusy(false); }
  };
  return (
    <Frame>
      <div className="mx-auto max-w-sm pt-6">
        <h1 className="display text-[28px]">Entrar na sua conta</h1>
        <p className="mt-2 text-[14px] text-ink/60">Enviamos um link de acesso para o seu e-mail. Sem senha.</p>
        {sent ? (
          <div className="mt-6" data-testid="login-sent"><Callout tone="good">Link enviado para <b>{email}</b>. Abra o e-mail neste aparelho e toque em “Entrar”. O link vale por 1 hora.</Callout>
            <Button className="mt-4" variant="ghost" onClick={() => setSent(false)}>Usar outro e-mail</Button></div>
        ) : (
          <form className="mt-6 space-y-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <Field label="E-mail"><input className={inputCls} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@empresa.com.br" /></Field>
            <Button type="submit" variant="primary" disabled={busy || !/\S+@\S+\.\S+/.test(email)} className="w-full">{busy ? "Enviando…" : "Receber link de acesso"}</Button>
          </form>
        )}
        {err && <div className="mt-4"><Callout tone="bad">{err}</Callout></div>}
        <p className="mt-8 text-[12.5px] text-ink/50">Quer só conhecer o produto? <a className="underline" href="#/">Abra a demonstração</a>, que usa dados fictícios.</p>
      </div>
    </Frame>
  );
}

export function RealAccount({ sub }: { sub: string[] }) {
  const [session, setSession] = useState<Session | null>(loadSession);
  const [notice] = useState(() => { const n = sessionStorage.getItem("forma-login-notice") ?? undefined; sessionStorage.removeItem("forma-login-notice"); return n; });
  const api = useMemo(() => (session ? new Api(session, setSession) : null), [session?.refreshToken]); // eslint-disable-line react-hooks/exhaustive-deps
  const out = useCallback(async () => { if (session) await signOut(session); setSession(null); navigate("/conta"); }, [session]);
  if (!session || !api) return <Login notice={notice} />;
  const [wsId, tab = "visao"] = sub;
  return wsId ? <WorkspaceView api={api} wsId={wsId} tab={tab} email={session.email} onSignOut={out} /> : <WorkspaceList api={api} email={session.email} onSignOut={out} />;
}

function WorkspaceList({ api, email, onSignOut }: { api: Api; email?: string; onSignOut: () => void }) {
  const [list, setList] = useState<Workspace[] | null>(null);
  const [staff, setStaff] = useState(false);
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    Promise.all([api.workspaces(), api.isStaff()]).then(([w, s]) => { setList(w); setStaff(s); }).catch((e) => setErr(friendly(e)));
  }, [api]);
  useEffect(load, [load]);
  const create = async () => {
    setErr("");
    try { const id = await api.createWorkspace(name); navigate(`/conta/${id}`); } catch (e) { setErr(friendly(e)); }
  };
  return (
    <Frame email={email} onSignOut={onSignOut}>
      <h1 className="display text-[28px]">Seus espaços</h1>
      {err && <div className="mt-4"><Callout tone="bad">{err}</Callout></div>}
      {!list ? <p className="mt-6 text-ink/50">Carregando…</p> : (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2" data-testid="workspaces">
          {list.map((w) => (
            <li key={w.id}><a href={`#/conta/${w.id}`} className="block rounded-2xl border border-line bg-card p-5 hover:border-brand/50">
              <div className="text-[16px] font-semibold">{w.name}</div>
              <div className="mt-1 text-[12.5px] text-ink/55">{ROLE_LABEL[w.role]} · envio de mensagens {w.real_sending ? "ligado" : "desligado"}</div>
            </a></li>
          ))}
          {!list.length && <li className="text-[14px] text-ink/60">Você ainda não faz parte de nenhum espaço. Peça para quem administra o espaço da sua empresa adicionar o seu e-mail ({email}).</li>}
        </ul>
      )}
      {staff && (
        <form className="mt-10 max-w-md rounded-2xl border border-line bg-card p-5" onSubmit={(e) => { e.preventDefault(); create(); }}>
          <div className="text-[14px] font-semibold">Novo espaço de cliente</div>
          <p className="mt-1 text-[12.5px] text-ink/55">Crie só depois do acordo de tratamento de dados (LGPD) assinado com o cliente. Você entra como proprietário e pode adicionar a equipe dele.</p>
          <div className="mt-3 flex gap-2"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome da empresa" aria-label="Nome da empresa" />
            <Button type="submit" variant="primary" disabled={name.trim().length < 2}>Criar</Button></div>
        </form>
      )}
    </Frame>
  );
}

function WorkspaceView({ api, wsId, tab, email, onSignOut }: { api: Api; wsId: string; tab: string; email?: string; onSignOut: () => void }) {
  const [ws, setWs] = useState<Workspace | null>(null);
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [err, setErr] = useState("");
  const reload = useCallback(() => {
    setErr("");
    api.workspaces().then((l) => {
      const w = l.find((x) => x.id === wsId);
      if (!w) { setErr("Este espaço não existe ou você não tem acesso a ele."); return; }
      setWs(w);
      return api.customers(wsId, setLoaded).then(setCustomers);
    }).catch((e) => setErr(friendly(e)));
  }, [api, wsId]);
  useEffect(reload, [reload]);
  const canWrite = ws && ws.role !== "viewer";
  const canAdmin = ws && (ws.role === "owner" || ws.role === "admin");
  const tabs = [{ id: "visao", label: "Visão geral" }, { id: "clientes", label: "Clientes" }, ...(canWrite ? [{ id: "importar", label: "Importar" }] : []), ...(canAdmin ? [{ id: "equipe", label: "Equipe" }] : [])];
  return (
    <Frame email={email} onSignOut={onSignOut} crumb={ws?.name ?? "…"}>
      {err ? <Callout tone="bad">{err}</Callout> : !ws ? <p className="text-ink/50">Carregando…</p> : (
        <>
          <div className="mb-5 rounded-xl border border-line bg-soft/60 px-4 py-3 text-[13px] text-ink/70" data-testid="sending-off">
            <b>Envio de mensagens desligado.</b> Este espaço usa dados reais só para análise. Campanhas e automações ficam bloqueadas até o WhatsApp oficial estar conectado e os testes de segurança concluídos.
          </div>
          <Tabs value={tab} onChange={(t) => navigate(`/conta/${wsId}${t === "visao" ? "" : `/${t}`}`)} tabs={tabs} />
          <div className="mt-6">
            {!customers ? <p className="text-ink/50">Carregando clientes… {loaded ? fmtInt(loaded) : ""}</p>
              : tab === "clientes" ? <CustomerList customers={customers} />
              : tab === "importar" && canWrite ? <RealImport api={api} wsId={wsId} existing={customers} onDone={reload} />
              : tab === "equipe" && canAdmin ? <Team api={api} ws={ws} />
              : <Overview customers={customers} onImport={canWrite ? () => navigate(`/conta/${wsId}/importar`) : undefined} />}
          </div>
        </>
      )}
    </Frame>
  );
}

function Overview({ customers, onImport }: { customers: Customer[]; onImport?: () => void }) {
  const stats = useMemo(() => computeStats(customers, [], [], new Date()), [customers]);
  const health = useMemo(() => baseHealth(stats.values()), [stats]);
  if (!customers.length) {
    return <div className="max-w-md"><h2 className="display text-[22px]">Nenhum cliente ainda</h2><p className="mt-2 text-[14px] text-ink/60">Importe a planilha de clientes (CSV ou Excel exportado do sistema de vendas) para ver a análise da base.</p>
      {onImport && <Button className="mt-4" variant="primary" onClick={onImport}>Importar planilha</Button>}</div>;
  }
  const optIn = customers.filter((c) => c.consent === "opt_in").length;
  const optOut = customers.filter((c) => c.consent === "opt_out").length;
  const spend = [...stats.values()].reduce((n, s) => n + s.lifetimeSpend, 0);
  const atRisk = [...stats.values()].filter((s) => s.lifecycle === "em_risco" || s.lifecycle === "inativo").length;
  const tiles: [string, string, string?][] = [
    ["Clientes na base", fmtInt(customers.length)],
    ["Autorizaram WhatsApp", fmtInt(optIn), `${fmtInt(customers.length - optIn - optOut)} sem registro · ${fmtInt(optOut)} descadastrados`],
    ["Em risco ou inativos", fmtInt(atRisk), "pela data da última compra"],
    ["Gasto total registrado", fmtBRL(spend, 0), "conforme a planilha importada"],
  ];
  return (
    <div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="real-stats">
        {tiles.map(([k, v, h]) => <div key={k} className="rounded-2xl border border-line bg-card px-4 py-3"><dt className="text-[12px] text-ink/55">{k}</dt><dd className="tnum mt-1 text-[22px] font-semibold">{v}</dd>{h && <dd className="mt-0.5 text-[11.5px] text-ink/50">{h}</dd>}</div>)}
      </dl>
      <div className="mt-4 grid gap-3 lg:grid-cols-2"><HealthChart rows={health} /></div>
      {optIn === 0 && <div className="mt-4"><Callout tone="warn">Nenhum cliente com autorização registrada para receber WhatsApp. A análise funciona, mas campanhas de marketing só podem ir para quem autorizou.</Callout></div>}
    </div>
  );
}

function CustomerList({ customers }: { customers: Customer[] }) {
  const [q, setQ] = useState("");
  const [show, setShow] = useState(false);
  const stats = useMemo(() => computeStats(customers, [], [], new Date()), [customers]);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase(); const d = n.replace(/\D/g, "");
    return customers.filter((c) => !n || c.name.toLowerCase().includes(n) || (d.length >= 4 && c.phone.includes(d)));
  }, [customers, q]);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <input className={inputCls + " max-w-xs"} placeholder="Buscar por nome ou telefone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar clientes" />
        <label className="flex items-center gap-2 text-[13px] text-ink/60"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Mostrar telefones completos</label>
        <span className="ml-auto text-[12.5px] text-ink/50">{fmtInt(list.length)} clientes{list.length > 200 ? " · mostrando 200" : ""}</span>
      </div>
      <div className="mt-4 overflow-x-auto rounded-2xl border border-line bg-card">
        <table className="w-full text-[13px]" data-testid="real-customers">
          <thead><tr className="border-b border-line text-left text-[12px] text-ink/50"><th className="px-3 py-2 font-medium">Nome</th><th className="px-3 py-2 font-medium">Telefone</th><th className="px-3 py-2 font-medium">WhatsApp</th><th className="px-3 py-2 font-medium">Situação</th><th className="px-3 py-2 text-right font-medium">Compras</th><th className="px-3 py-2 text-right font-medium">Gasto</th></tr></thead>
          <tbody>
            {list.slice(0, 200).map((c) => { const s = stats.get(c.id); return (
              <tr key={c.id} className="border-b border-line last:border-0">
                <td className="px-3 py-2">{c.name}</td>
                <td className="tnum whitespace-nowrap px-3 py-2 text-ink/70">{show ? c.phone : maskPhone(c.phone)}</td>
                <td className="px-3 py-2"><Badge tone={CONSENT[c.consent].tone}>{CONSENT[c.consent].label}</Badge></td>
                <td className="whitespace-nowrap px-3 py-2 text-ink/70">{s ? LIFECYCLE_LABEL[s.lifecycle] : "—"}</td>
                <td className="tnum px-3 py-2 text-right">{s ? fmtInt(s.totalPurchases) : "—"}</td>
                <td className="tnum whitespace-nowrap px-3 py-2 text-right">{s ? fmtBRL(s.lifetimeSpend, 0) : "—"}</td>
              </tr>); })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RealImport({ api, wsId, existing, onDone }: { api: Api; wsId: string; existing: Customer[]; onDone: () => void }) {
  const [rows, setRows] = useState<string[][] | null>(null);
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<ImportField[]>([]);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [err, setErr] = useState("");
  const required = IMPORT_FIELDS.filter((f) => f.required).every((f) => mapping.includes(f.field));
  const load = (r: string[][], name: string) => {
    if (r.length < 2) return setErr("A planilha precisa de um cabeçalho e pelo menos uma linha.");
    setErr(""); setRows(r); setFileName(name); setMapping(autoMapColumns(r[0])); setPreview(null); setResult(null);
  };
  const onFile = async (f: File) => {
    try {
      if (/\.xlsx$/i.test(f.name)) load(await readXlsx(await f.arrayBuffer()), f.name);
      else if (/\.(csv|txt)$/i.test(f.name)) load(parseCsv(await f.text()), f.name);
      else setErr("Formato não suportado. Envie .csv ou .xlsx (Excel).");
    } catch (e) { setErr(`Não consegui ler o arquivo: ${(e as Error).message}`); }
  };
  const run = async () => {
    if (!preview) return;
    const all = [...preview.valid, ...preview.updates];
    setProgress(0); setErr("");
    try { const r = await api.importCustomers(wsId, all, setProgress); setResult(r); setRows(null); onDone(); }
    catch (e) { setErr(`A importação parou: ${friendly(e)}. O que já foi enviado ficou salvo; você pode importar o mesmo arquivo de novo sem duplicar ninguém.`); }
    finally { setProgress(null); }
  };
  if (result) {
    return <div className="max-w-xl" data-testid="real-import-done"><h2 className="display text-[22px]">Importação concluída</h2>
      <dl className="mt-4 grid grid-cols-3 gap-3">{([["Novos", result.inserted], ["Atualizados", result.updated], ["Ignorados", result.skipped]] as [string, number][]).map(([k, v]) => <div key={k} className="rounded-xl bg-soft/70 px-4 py-3"><dt className="text-[12px] text-ink/55">{k}</dt><dd className="tnum text-[22px] font-semibold">{fmtInt(v)}</dd></div>)}</dl>
      <p className="mt-3 text-[13px] text-ink/60">Descadastros e autorizações que já existiam foram mantidos. Clientes sem autorização registrada entram na base para análise, mas não recebem marketing.</p>
      <Button className="mt-4" onClick={() => setResult(null)}>Importar outra planilha</Button></div>;
  }
  return (
    <div className="max-w-3xl">
      {!rows ? (
        <div>
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-ink/20 bg-card px-6 py-12 text-center hover:border-brand/50"
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
            <span className="text-[15px] font-medium">Arraste a planilha de clientes ou clique para escolher</span>
            <span className="mt-1 text-[13px] text-ink/55">Excel (.xlsx) ou CSV · nome e telefone são obrigatórios</span>
            <input type="file" accept=".csv,.txt,.xlsx" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          <p className="mt-4 text-[12.5px] text-ink/55">A planilha é lida no seu navegador; só os campos mapeados (nome, telefone, autorização, origem, última compra, total de compras, gasto e tags) são enviados ao banco, por conexão segura. Uma nova importação nunca desfaz um descadastro.</p>
        </div>
      ) : !preview ? (
        <div>
          <h2 className="text-[15px] font-semibold">Colunas de “{fileName}” <span className="font-normal text-ink/50">· {fmtInt(rows.length - 1)} linhas</span></h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {rows[0].map((h, i) => (
              <div key={i} className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2.5">
                <div className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{h || `Coluna ${i + 1}`}</div>
                <select className={inputCls + " !h-9 !w-44"} value={mapping[i]} aria-label={`Campo para ${h}`} onChange={(e) => setMapping(mapping.map((m, j) => (j === i ? (e.target.value as ImportField) : m)))}>
                  {IMPORT_FIELDS.map((f) => <option key={f.field} value={f.field} disabled={f.field !== "ignorar" && mapping.includes(f.field) && mapping[i] !== f.field}>{f.label}{f.required ? " *" : ""}</option>)}
                </select>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[12px] text-ink/50">Para proteger os dados, a pré-visualização mostra só os nomes das colunas. Colunas marcadas como “Ignorar” não saem do seu computador.</p>
          {!required && <div className="mt-3"><Callout tone="warn">Associe as colunas obrigatórias: nome e telefone.</Callout></div>}
          <div className="mt-5 flex gap-2"><Button variant="primary" disabled={!required} onClick={() => setPreview(buildImport(rows, mapping, existing, { now: new Date() }))}>Validar dados</Button><Button variant="ghost" onClick={() => setRows(null)}>Escolher outro arquivo</Button></div>
        </div>
      ) : (
        <div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {([["novos clientes", preview.valid.length], ["já existentes (atualizar)", preview.updates.length], ["duplicados na planilha", preview.duplicatesInFile], ["linhas com erro", preview.issues.filter((i) => i.severity === "erro").length]] as [string, number][]).map(([k, v]) => <div key={k} className="rounded-xl bg-soft/70 px-4 py-3"><div className="tnum text-[22px] font-semibold">{fmtInt(v)}</div><div className="text-[12px] text-ink/55">{k}</div></div>)}
          </div>
          {preview.issues.length > 0 && (
            <div className="mt-4 max-h-64 overflow-y-auto rounded-xl border border-line bg-card text-[13px]">
              {preview.issues.slice(0, 300).map((is, k) => <div key={k} className="flex gap-3 border-b border-line px-3 py-2 last:border-0"><span className="tnum w-16 text-ink/50">linha {is.row}</span><Badge tone={is.severity === "erro" ? "bad" : "warn"}>{is.severity}</Badge><span>{is.message}</span></div>)}
            </div>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Button variant="primary" disabled={progress !== null || !(preview.valid.length + preview.updates.length)} onClick={run}>
              {progress !== null ? `Enviando… ${fmtInt(progress)} de ${fmtInt(preview.valid.length + preview.updates.length)}` : `Importar ${fmtInt(preview.valid.length + preview.updates.length)} clientes`}
            </Button>
            <Button variant="ghost" disabled={progress !== null} onClick={() => setPreview(null)}>Voltar às colunas</Button>
          </div>
        </div>
      )}
      {err && <div className="mt-4"><Callout tone="bad">{err}</Callout></div>}
    </div>
  );
}

function Team({ api, ws }: { api: Api; ws: Workspace }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Workspace["role"]>("admin");
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const add = async () => {
    setMsg(null);
    try { await api.addMember(ws.id, email, role); setMsg({ tone: "good", text: `${email} agora tem acesso como ${ROLE_LABEL[role].toLowerCase()}.` }); setEmail(""); }
    catch (e) { setMsg({ tone: "bad", text: friendly(e) }); }
  };
  return (
    <form className="max-w-lg" onSubmit={(e) => { e.preventDefault(); add(); }}>
      <h2 className="text-[15px] font-semibold">Adicionar pessoa</h2>
      <p className="mt-1 text-[13px] text-ink/60">A pessoa precisa entrar uma vez em app.agentsbyforma.com com o e-mail dela. Depois, adicione aqui.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_180px]">
        <input className={inputCls} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@empresa.com.br" aria-label="E-mail" />
        <select className={inputCls} value={role} onChange={(e) => setRole(e.target.value as Workspace["role"])} aria-label="Papel">
          {(["admin", "operator", "viewer", ...(ws.role === "owner" ? ["owner"] : [])] as Workspace["role"][]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
      </div>
      <ul className="mt-3 space-y-1 text-[12.5px] text-ink/55">
        <li><b>Administrador:</b> vê tudo, importa e adiciona pessoas.</li>
        <li><b>Operador:</b> vê e importa clientes.</li>
        <li><b>Leitura:</b> só visualiza.</li>
      </ul>
      <Button type="submit" variant="primary" className="mt-4" disabled={!/\S+@\S+\.\S+/.test(email)}>Adicionar</Button>
      {msg && <div className={cx("mt-4")}><Callout tone={msg.tone}>{msg.text}</Callout></div>}
    </form>
  );
}
