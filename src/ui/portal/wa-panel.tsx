// sales. → WhatsApp: conexão do número oficial, modo do atendente (desligado / teste / todos) e as conversas,
// com resposta da equipe e passagem entre agente e equipe. O token nunca volta do servidor.
import { useCallback, useEffect, useMemo, useState } from "react";
import { dateTime, money } from "../../portal/i18n";
import { Icon } from "../icons";
import { cx } from "../ui";
import { usePortal } from "./context";
import { card, L } from "./impact-ui";
import type { PageCtx } from "./workspace-pages";

type Mode = "off" | "test" | "live";
interface Status {
  role: string;
  connection: { status: string; displayPhone?: string | null; verifiedName?: string | null; phoneNumberId?: string | null; wabaId?: string | null; quality?: string | null; lastError?: string | null };
  settings: { mode: Mode; testNumbers: string[]; teamNote: string | null; catalog: boolean; teamPhone?: string | null; teamTemplate?: string | null; teamTemplateStatus?: string | null };
  notifyOwner: boolean;
  illustrative?: boolean;
}
interface Line { name: string; qty: number; total: number }
interface Conv {
  id: string; wa_id: string; contact_name: string | null; status: "bot" | "human" | "closed" | "optout";
  order_data: { lines: Line[]; subtotal: number; freeDelivery: boolean; name?: string; address?: string; payment?: "pix" | "cartao_entrega" | "outro"; notes?: string } | null;
  order_status: "building" | "ready" | "handed_off" | null; handoff_reason: string | null; last_inbound_at: string | null; last_message_at: string;
}
interface Msg { id: number; direction: "in" | "out"; author: "customer" | "agent" | "team" | "system"; body: string | null; kind: string; at: string }

const WINDOW_MS = 24 * 3_600_000 - 5 * 60_000;
const input = "w-full rounded-xl border border-[#d6d8cc] bg-white px-3.5 py-2.5 text-[14.5px] outline-none focus:border-[#3F4CF2]";
const phone = (waId: string) => waId.length >= 12 && waId.startsWith("55") ? `+55 ${waId.slice(2, 4)} ${waId.slice(4, -4)}-${waId.slice(-4)}` : `+${waId}`;

export function WaPanel({ ctx }: { ctx: PageCtx }) {
  const { actions } = usePortal();
  const org = ctx.org.id;
  const call = useCallback(<T,>(action: string, query?: Record<string, string>, post?: Record<string, unknown>) => actions.whatsapp<T>(org, action, query, post), [actions, org]);
  const [st, setSt] = useState<Status | null | undefined>(undefined);
  const [err, setErr] = useState("");
  const load = useCallback(() => call<Status>("status").then(setSt).catch((e) => { setErr(e instanceof Error ? e.message : String(e)); setSt(null); }), [call]);
  useEffect(() => { load(); }, [load]);

  if (st === undefined) return <p className="text-[14px] text-[#5B5B57]" role="status">{L(ctx, "Carregando…", "Loading…")}</p>;
  if (st === null) return <p className={cx(card, "p-6 text-[14.5px]")}>{L(ctx, "Não foi possível carregar o WhatsApp agora.", "Couldn't load WhatsApp right now.")} <span className="text-[#5B5B57]">{err}</span></p>;
  const manage = st.role === "owner" || st.role === "admin";
  const connected = st.connection.status === "conectado";
  return (
    <div className="grid gap-5" data-testid="wa-panel">
      {st.illustrative && <p className="inline-block w-fit rounded-full bg-[#ECEEFF] px-3 py-1 text-[12.5px] text-[#3F4CF2]">{L(ctx, "Demonstração ilustrativa · dados fictícios", "Illustrative demo · fictional data")}</p>}
      <Connection ctx={ctx} st={st} manage={manage} call={call} reload={load} />
      {connected && <Agent ctx={ctx} st={st} manage={manage} call={call} reload={load} />}
      {connected && !st.illustrative && <Facts ctx={ctx} call={call} />}
      {connected && ctx.snap.me.staff && !st.illustrative && <Battery ctx={ctx} call={call} />}
      {connected && <Conversations ctx={ctx} role={st.role} call={call} />}
    </div>
  );
}

type Call = <T>(action: string, query?: Record<string, string>, post?: Record<string, unknown>) => Promise<T>;

interface FactRow { id: string; topic: string; body: string; source: string | null; decided_on: string | null; active: boolean; updated_at: string }
interface FactsData { facts: FactRow[]; rules: { topic: string; body: string }[]; seedable: number; role: string }

/** Fonte única do atendente: tudo o que ele sabe sobre a empresa fica aqui, com de onde veio e quando. Ele lê esta
 *  lista a cada resposta. As regras que o sistema aplica com conta aparecem só para leitura. */
export function Facts({ ctx, call }: { ctx: Pick<PageCtx, "lang">; call: Call }) {
  const [d, setD] = useState<FactsData | null>(null);
  const [edit, setEdit] = useState<Partial<FactRow> | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [off, setOff] = useState(false);
  const load = useCallback(() => call<FactsData>("facts").then(setD).catch(() => setD(null)), [call]);
  useEffect(() => { load(); }, [load]);
  if (!d) return null;
  const manage = d.role === "owner" || d.role === "admin";
  const post = async (body: Record<string, unknown>) => { setBusy(true); setErr(""); try { await call("facts", undefined, body); setEdit(null); await load(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } setBusy(false); };
  const date = (s: string | null) => (s ? new Date(`${s.slice(0, 10)}T12:00:00`).toLocaleDateString(ctx.lang === "en" ? "en-US" : "pt-BR") : "");
  const active = d.facts.filter((f) => f.active), inactive = d.facts.filter((f) => !f.active);
  const form = edit && (
    <div className="mt-3 grid gap-2.5 rounded-xl border border-[#3F4CF2]/40 bg-white p-4" data-testid="fact-form">
      <label className="grid gap-1 text-[13px] text-[#5B5B57]">{L(ctx, "Assunto", "Topic")}<input className={input} value={edit.topic ?? ""} maxLength={80} onChange={(e) => setEdit({ ...edit, topic: e.target.value })} data-testid="fact-topic" /></label>
      <label className="grid gap-1 text-[13px] text-[#5B5B57]">{L(ctx, "O que o atendente deve saber", "What the attendant should know")}<textarea className={cx(input, "min-h-[110px]")} value={edit.body ?? ""} maxLength={1500} onChange={(e) => setEdit({ ...edit, body: e.target.value })} data-testid="fact-body" /></label>
      <label className="grid gap-1 text-[13px] text-[#5B5B57]">{L(ctx, "De onde veio (quem decidiu, quando)", "Where it came from")}<input className={input} value={edit.source ?? ""} maxLength={120} onChange={(e) => setEdit({ ...edit, source: e.target.value })} data-testid="fact-source" /></label>
      <div className="flex flex-wrap gap-2">
        <button className="rounded-full bg-[#0E0F12] px-4 py-2 text-[14px] font-medium text-white disabled:opacity-50" disabled={busy || !(edit.topic ?? "").trim() || (edit.body ?? "").trim().length < 3} onClick={() => post({ id: edit.id, topic: edit.topic, body: edit.body, source: edit.source, active: true })} data-testid="fact-save">{L(ctx, "Salvar", "Save")}</button>
        <button className="rounded-full border border-[#d6d8cc] px-4 py-2 text-[14px]" onClick={() => setEdit(null)}>{L(ctx, "Cancelar", "Cancel")}</button>
      </div>
      {err && <p className="text-[13.5px] text-[#B42318]" role="alert">{err}</p>}
    </div>
  );
  const row = (f: FactRow) => (
    <li key={f.id} className={cx("rounded-xl border border-[#e3e1d6] bg-white p-3.5", !f.active && "opacity-60")} data-testid="fact-row">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><b className="text-[14.5px] font-medium">{f.topic}</b><span className="text-[12.5px] text-[#6B6B66]">{[f.source, date(f.decided_on)].filter(Boolean).join(" · ")}</span>
        {manage && <span className="ml-auto flex gap-3 text-[13px]"><button className="font-medium text-[#3F4CF2] hover:underline" onClick={() => setEdit(f)} data-testid="fact-edit">{L(ctx, "Editar", "Edit")}</button><button className="text-[#5B5B57] hover:underline" disabled={busy} onClick={() => post({ id: f.id, topic: f.topic, body: f.body, source: f.source, active: !f.active })} data-testid="fact-toggle">{f.active ? L(ctx, "Desativar", "Disable") : L(ctx, "Reativar", "Enable")}</button></span>}</div>
      <p className="mt-1.5 whitespace-pre-wrap text-[14px] leading-[1.5] text-[#33332f]">{f.body}</p>
      {edit?.id === f.id && form}
    </li>
  );
  return (
    <section className={cx(card, "p-5 sm:p-6")} data-testid="wa-facts">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h2 className="font-display text-[20px] tracking-[-0.02em]">{L(ctx, "O que o atendente sabe", "What the attendant knows")}</h2>
          <p className="mt-1 max-w-[680px] text-[14px] leading-[1.5] text-[#5B5B57]">{L(ctx, "Esta é a fonte única: o atendente lê esta lista antes de cada resposta. O que não estiver aqui nem no cardápio, ele não afirma. Mudou uma regra da empresa? Mude aqui.", "This is the single source: the attendant reads this list before every reply.")}</p></div>
        {manage && !edit && <button className="rounded-full border border-[#0E0F12] px-4 py-2 text-[14px] font-medium" onClick={() => setEdit({ topic: "", body: "", source: "" })} data-testid="fact-add">{L(ctx, "Adicionar informação", "Add information")}</button>}
      </div>
      {edit && !edit.id && form}
      {!d.facts.length && d.seedable > 0 && manage && <p className="mt-4 text-[14px]">{L(ctx, `A lista ainda não foi gravada: o atendente está usando ${d.seedable} informações de partida.`, `Not saved yet: the attendant is using ${d.seedable} starting facts.`)} <button className="font-medium text-[#3F4CF2] hover:underline" disabled={busy} onClick={() => post({ seed: true })} data-testid="fact-seed">{L(ctx, "Gravar aqui para ver e editar", "Save here to view and edit")}</button></p>}
      {active.length > 0 && <ul className="mt-4 grid gap-2.5">{active.map(row)}</ul>}
      {inactive.length > 0 && <button className="mt-3 text-[13.5px] font-medium text-[#3F4CF2] hover:underline" onClick={() => setOff(!off)}>{off ? L(ctx, "Ocultar desativadas", "Hide disabled") : L(ctx, `Ver ${inactive.length} desativadas`, `See ${inactive.length} disabled`)}</button>}
      {off && <ul className="mt-3 grid gap-2.5">{inactive.map(row)}</ul>}
      {d.rules.length > 0 && <>
        <h3 className="mt-6 text-[15px] font-medium">{L(ctx, "Regras que o sistema aplica", "Rules the system enforces")}</h3>
        <p className="mt-1 text-[13.5px] text-[#5B5B57]">{L(ctx, "Taxas, mínimos e descontos são calculados pelo sistema, não pelo atendente. Para mudar um destes valores, fale com a Forma.", "Fees, minimums and discounts are calculated by the system. To change one, talk to Forma.")}</p>
        <ul className="mt-3 grid gap-2">{d.rules.map((r) => <li key={r.topic} className="rounded-xl bg-[#f3f2ec] p-3.5 text-[14px] leading-[1.5]" data-testid="rule-row"><b className="font-medium">{r.topic}:</b> {r.body}</li>)}</ul>
      </>}
    </section>
  );
}

interface EvalResult { id: string; group: string; ask: string[]; reply: string; ok: boolean; failed: string[]; why: string }
interface EvalRun { id: string; created_at: string; finished_at: string | null; total: number; done: number; passed: number; results: EvalResult[] }

/** Bateria de perguntas (só equipe da Forma): roda perguntas comuns de cliente no atendente real, numa conversa de
 *  mentira, e mostra as respostas que ainda saem erradas. Nada é enviado a clientes. */
export function Battery({ ctx, call }: { ctx: Pick<PageCtx, "lang">; call: Call }) {
  const [info, setInfo] = useState<{ available: number; run: EvalRun | null } | null>(null);
  const [live, setLive] = useState<{ total: number; done: number; passed: number; results: EvalResult[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [all, setAll] = useState(false);
  const load = useCallback(() => call<{ available: number; run: EvalRun | null }>("eval").then(setInfo).catch(() => setInfo({ available: 0, run: null })), [call]);
  useEffect(() => { load(); }, [load]);
  const go = async () => {
    setBusy(true); setErr(""); setLive({ total: info?.available ?? 0, done: 0, passed: 0, results: [] });
    try {
      let run: string | undefined; const results: EvalResult[] = [];
      for (let guard = 0; guard < 40; guard++) {
        const r = await call<{ run: string; total: number; done: number; passed: number; results: EvalResult[] }>("eval", undefined, run ? { run } : {});
        run = r.run; results.push(...r.results);
        setLive({ total: r.total, done: r.done, passed: r.passed, results: [...results] });
        if (r.done >= r.total || !r.results.length) break;
      }
      await load();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  if (!info || !info.available) return null;
  const shown = busy && live ? live : info.run ? { total: info.run.total, done: info.run.done, passed: info.run.passed, results: info.run.results ?? [] } : null;
  const fails = shown?.results.filter((r) => !r.ok) ?? [];
  const oks = shown?.results.filter((r) => r.ok) ?? [];
  const row = (r: EvalResult) => (
    <li key={r.id} className="rounded-xl border border-[#e3e1d6] bg-white p-3.5" data-testid="eval-row" data-ok={r.ok}>
      <p className="text-[12.5px] text-[#5B5B57]">{r.group} · {r.why}</p>
      <p className="mt-1.5 text-[14.5px] font-medium">“{r.ask.join(" → ")}”</p>
      <p className="mt-1.5 whitespace-pre-wrap text-[14px] leading-[1.5] text-[#33332f]">{r.reply || L(ctx, "(sem resposta)", "(no reply)")}</p>
      {!r.ok && <ul className="mt-2 grid gap-0.5 text-[13.5px] text-[#B42318]">{r.failed.map((f, i) => <li key={i}>✕ {f}</li>)}</ul>}
    </li>
  );
  return (
    <section className={cx(card, "p-5 sm:p-6")} data-testid="wa-eval">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[20px] tracking-[-0.02em]">{L(ctx, "Bateria de perguntas", "Question battery")} <span className="ml-1 rounded-full bg-[#ECEEFF] px-2 py-0.5 align-middle text-[11.5px] font-medium text-[#3F4CF2]">Forma</span></h2>
          <p className="mt-1 max-w-[640px] text-[14px] leading-[1.5] text-[#5B5B57]">{L(ctx, `${info.available} perguntas comuns de cliente, respondidas pelo atendente real numa conversa de teste. Nada é enviado a clientes. Rode depois de cada mudança, antes de avisar o cliente.`, `${info.available} common customer questions, answered by the real attendant in a test conversation. Nothing is sent to customers.`)}</p>
        </div>
        <button className="rounded-full bg-[#0E0F12] px-4 py-2.5 text-[14px] font-medium text-white disabled:opacity-50" disabled={busy} onClick={go} data-testid="eval-run">{busy ? L(ctx, `Rodando… ${live?.done ?? 0} de ${live?.total ?? info.available}`, `Running… ${live?.done ?? 0} of ${live?.total ?? info.available}`) : L(ctx, "Rodar bateria", "Run battery")}</button>
      </div>
      {err && <p className="mt-3 text-[14px] text-[#B42318]" role="alert">{err}</p>}
      {shown && shown.done > 0 && (
        <div className="mt-4">
          <p className="text-[15px]" data-testid="eval-summary"><b className={fails.length ? "text-[#B42318]" : "text-[#1F7A4D]"}>{shown.passed} {L(ctx, "de", "of")} {shown.done}</b> {L(ctx, "respostas certas", "correct answers")}{shown.done < shown.total ? ` · ${L(ctx, "rodada incompleta", "incomplete run")} (${shown.done}/${shown.total})` : ""}{!busy && info.run ? ` · ${new Date(info.run.created_at).toLocaleString(ctx.lang === "en" ? "en-US" : "pt-BR", { dateStyle: "short", timeStyle: "short" })}` : ""}</p>
          {fails.length > 0 && <ul className="mt-3 grid gap-2.5">{fails.map(row)}</ul>}
          {oks.length > 0 && <button className="mt-3 text-[13.5px] font-medium text-[#3F4CF2] hover:underline" onClick={() => setAll(!all)} data-testid="eval-all">{all ? L(ctx, "Ocultar as respostas certas", "Hide correct answers") : L(ctx, `Ver as ${oks.length} respostas certas`, `See the ${oks.length} correct answers`)}</button>}
          {all && <ul className="mt-3 grid gap-2.5">{oks.map(row)}</ul>}
        </div>
      )}
    </section>
  );
}

function Connection({ ctx, st, manage, call, reload }: { ctx: PageCtx; st: Status; manage: boolean; call: Call; reload: () => void }) {
  const c = st.connection;
  const connected = c.status === "conectado";
  const [open, setOpen] = useState(!connected);
  const [f, setF] = useState({ phoneNumberId: "", wabaId: c.wabaId ?? "", token: "", pin: "" });
  const [showPin, setShowPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async () => {
    setBusy(true); setMsg(null);
    try { await call("connect", undefined, f); setF({ ...f, token: "", pin: "" }); setShowPin(false); setOpen(false); setMsg({ ok: true, text: L(ctx, "WhatsApp conectado.", "WhatsApp connected.") }); reload(); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
    finally { setBusy(false); }
  };
  return (
    <section className={cx(card, "p-5 sm:p-6")} data-testid="wa-connection">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#ECEEFF] text-[#3F4CF2]"><Icon name="chat" size={20} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="serif text-[20px]">{L(ctx, "Número oficial do WhatsApp", "Official WhatsApp number")}</h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[14px]">
            <span className={cx("h-2 w-2 rounded-full", connected ? "bg-[#5f9a3a]" : c.status === "erro" ? "bg-[#a33a2c]" : "bg-[#c7843b]")} />
            {connected ? <span data-testid="wa-connected">{L(ctx, "Conectado", "Connected")} · <b className="font-medium">{c.displayPhone}</b>{c.verifiedName ? ` · ${c.verifiedName}` : ""}</span> : L(ctx, "Não conectado", "Not connected")}
          </p>
          {c.lastError && <p className="mt-1 text-[13px] text-[#a33a2c]">{c.lastError}</p>}
        </div>
        {manage && connected && !open && <button onClick={() => setOpen(true)} className="min-h-[40px] rounded-full border border-[#d6d8cc] bg-white px-4 text-[13.5px]">{L(ctx, "Trocar token", "Replace token")}</button>}
      </div>
      {msg && <p className={cx("mt-3 text-[13.5px]", msg.ok ? "text-[#3f6b2e]" : "text-[#a33a2c]")} role="status">{msg.text}</p>}
      {open && (manage ? (
        <div className="mt-5 grid gap-3 border-t border-[#ecebe3] pt-5" data-testid="wa-connect-form">
          <p className="text-[13.5px] text-[#4A4A47]">{L(ctx, "O ID da conta do WhatsApp está no endereço da tela business.facebook.com → Configurações → Contas do WhatsApp (o número depois de “selected_asset_id=”). O token é o do usuário do sistema, com whatsapp_business_messaging, whatsapp_business_management e validade “Nunca”. O PIN de 6 dígitos é escolhido por você: ele registra o número na API e protege o número (guarde-o).", "The WhatsApp account ID is in the address of Business settings → WhatsApp accounts (after “selected_asset_id=”). Use a System User token with whatsapp_business_messaging and whatsapp_business_management, expiring “Never”. Choose a 6-digit PIN: it registers the number with the API and protects it (keep it).")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-[13px]">{L(ctx, "ID da conta do WhatsApp", "WhatsApp account ID")}<input className={input} inputMode="numeric" value={f.wabaId} onChange={(e) => setF({ ...f, wabaId: e.target.value.replace(/\D/g, "") })} data-testid="wa-waba" /></label>
            <label className="grid gap-1 text-[13px]">{L(ctx, "PIN de 6 dígitos", "6-digit PIN")}
              <span className="relative block">
                <input className={cx(input, "w-full pr-11")} inputMode="numeric" type={showPin ? "text" : "password"} autoComplete="off" maxLength={6} value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, "").slice(0, 6) })} data-testid="wa-pin" />
                <button type="button" onClick={() => setShowPin(!showPin)} className="absolute right-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-[#5B5B57] hover:bg-[#f0efe8]" aria-label={showPin ? L(ctx, "Esconder PIN", "Hide PIN") : L(ctx, "Mostrar PIN", "Show PIN")} aria-pressed={showPin} data-testid="wa-pin-toggle"><Icon name={showPin ? "eyeOff" : "eye"} size={17} /></button>
              </span>
            </label>
            <label className="grid gap-1 text-[13px] sm:col-span-2">{L(ctx, "Phone Number ID (só se a conta tiver mais de um número)", "Phone Number ID (only if the account has more than one number)")}<input className={input} inputMode="numeric" value={f.phoneNumberId} onChange={(e) => setF({ ...f, phoneNumberId: e.target.value.replace(/\D/g, "") })} data-testid="wa-pnid" /></label>
          </div>
          <label className="grid gap-1 text-[13px]">{L(ctx, "Token do usuário do sistema", "System user token")}<input className={input} type="password" autoComplete="off" spellCheck={false} value={f.token} onChange={(e) => setF({ ...f, token: e.target.value.trim() })} data-testid="wa-token" /></label>
          <p className="flex items-center gap-1.5 text-[12.5px] text-[#5B5B57]"><Icon name="lock" size={13} />{L(ctx, "O token é testado na Meta, guardado criptografado e nunca mais aparece na tela.", "The token is tested with Meta, stored encrypted and never shown again.")}</p>
          <div className="flex flex-wrap gap-2">
            <button disabled={busy || !f.wabaId || !f.token || (f.pin.length > 0 && f.pin.length !== 6)} onClick={submit} className="min-h-[44px] rounded-full bg-[#0E1014] px-5 text-[14px] font-medium text-white disabled:opacity-40" data-testid="wa-connect">{busy ? L(ctx, "Testando…", "Testing…") : L(ctx, "Testar e conectar", "Test and connect")}</button>
            {connected && <button onClick={() => setOpen(false)} className="min-h-[44px] rounded-full px-4 text-[14px] text-[#5B5B57]">{L(ctx, "Cancelar", "Cancel")}</button>}
          </div>
        </div>
      ) : <p className="mt-4 text-[14px] text-[#4A4A47]">{L(ctx, "Quem conecta o número é o dono ou um administrador do workspace.", "An owner or admin connects the number.")}</p>)}
    </section>
  );
}

function Agent({ ctx, st, manage, call, reload }: { ctx: PageCtx; st: Status; manage: boolean; call: Call; reload: () => void }) {
  const [mode, setMode] = useState<Mode>(st.settings.mode);
  const [nums, setNums] = useState(st.settings.testNumbers.join("\n"));
  const [note, setNote] = useState(st.settings.teamNote ?? "");
  const [team, setTeam] = useState(st.settings.teamPhone ?? "");
  const [tpl, setTpl] = useState<{ busy: boolean; err: string }>({ busy: false, err: "" });
  const createTemplate = async () => {
    setTpl({ busy: true, err: "" });
    try { await call("team-template", undefined, {}); setTpl({ busy: false, err: "" }); reload(); }
    catch (e) { setTpl({ busy: false, err: e instanceof Error ? e.message : String(e) }); }
  };
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = mode !== st.settings.mode || nums.trim() !== st.settings.testNumbers.join("\n") || note.trim() !== (st.settings.teamNote ?? "") || team.trim() !== (st.settings.teamPhone ?? "");
  const save = async () => {
    setBusy(true); setMsg(null);
    try { await call("settings", undefined, { mode, testNumbers: nums.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean), teamNote: note, teamPhone: team }); setMsg({ ok: true, text: L(ctx, "Salvo.", "Saved.") }); reload(); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
    finally { setBusy(false); }
  };
  const opts: [Mode, string, string][] = [
    ["off", L(ctx, "Desligado", "Off"), L(ctx, "Ninguém recebe resposta automática.", "No automatic replies.")],
    ["test", L(ctx, "Teste", "Test"), L(ctx, "Só os números de teste abaixo recebem resposta.", "Only the test numbers get replies.")],
    ["live", L(ctx, "Ligado para todos", "On for everyone"), L(ctx, "O agente atende todo cliente que escrever.", "The agent answers every customer.")],
  ];
  return (
    <section className={cx(card, "p-5 sm:p-6")} data-testid="wa-agent">
      <h2 className="serif text-[20px]">{L(ctx, "Atendimento automático", "Automatic replies")}</h2>
      <p className="mt-1 text-[13.5px] text-[#4A4A47]">{L(ctx, "O agente responde com o cardápio e as informações do seu site, monta o pedido com os preços do catálogo, pergunta a forma de pagamento (Pix, cartão na entrega ou outra) e passa para a equipe fechar.", "The agent answers from your menu and site, builds the order with catalog prices, asks for payment (Pix or card on delivery) and hands it to your team.")}</p>
      {!st.settings.catalog && <p className="mt-3 rounded-2xl bg-[#f6ecd9] px-4 py-3 text-[13.5px] text-[#5c4413]">{L(ctx, "Este workspace ainda não tem cardápio sincronizado; o atendimento só liga depois disso.", "No synced menu yet.")}</p>}
      <div role="radiogroup" aria-label={L(ctx, "Modo", "Mode")} className="mt-4 grid gap-2 sm:grid-cols-3">
        {opts.map(([k, label, sub]) => <button key={k} role="radio" aria-checked={mode === k} disabled={!manage} onClick={() => setMode(k)} data-testid={`wa-mode-${k}`}
          className={cx("rounded-2xl border p-4 text-left disabled:cursor-default", mode === k ? "border-[#0E1014] bg-white" : "border-[#e0e2d7]")}>
          <span className="flex items-center gap-2 text-[14.5px] font-medium"><span className={cx("h-3.5 w-3.5 rounded-full border-2", mode === k ? "border-[#0E1014] bg-[#0E1014]" : "border-[#c9cbbf]")} />{label}</span>
          <span className="mt-1 block text-[12.5px] text-[#5B5B57]">{sub}</span></button>)}
      </div>
      {mode === "live" && st.settings.mode !== "live" && <p className="mt-3 rounded-2xl bg-[#f6ecd9] px-4 py-3 text-[13.5px] text-[#5c4413]" data-testid="wa-live-warning">{L(ctx, "Atenção: ao salvar, o agente passa a responder todos os clientes que escreverem para este número.", "Saving turns on replies for every customer.")}</p>}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <label className="grid gap-1 text-[13px]">{L(ctx, "Números de teste (um por linha)", "Test numbers (one per line)")}
          <textarea className={cx(input, "min-h-[92px]")} disabled={!manage} value={nums} onChange={(e) => setNums(e.target.value)} placeholder="(21) 99999-0000" data-testid="wa-test-numbers" /></label>
        <label className="grid gap-1 text-[13px]">{L(ctx, "Recado para o agente (opcional)", "Note for the agent (optional)")}
          <textarea className={cx(input, "min-h-[92px]")} disabled={!manage} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder={L(ctx, "Ex.: nesta semana não entregamos no sábado.", "E.g. no Saturday deliveries this week.")} data-testid="wa-note" /></label>
      </div>
      <div className="mt-4 grid gap-2 rounded-2xl border border-[#e0e2d7] bg-white p-4" data-testid="wa-team">
        <label className="grid gap-1 text-[13px]">{L(ctx, "WhatsApp de quem atende (recebe aviso de pedido fechado e de cliente pedindo uma pessoa)", "Attendant's WhatsApp (gets order and handoff alerts)")}
          <input className={input} disabled={!manage} value={team} onChange={(e) => setTeam(e.target.value)} placeholder="(21) 99999-0000" inputMode="tel" data-testid="wa-team-phone" /></label>
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="text-[#4A4250]">{L(ctx, "Modelo do aviso na Meta:", "Alert template at Meta:")}</span>
          <b className={cx("rounded-full px-2.5 py-0.5 text-[12px] font-medium", st.settings.teamTemplateStatus === "aprovado" ? "bg-[#E6E8FF] text-[#2B35C2]" : st.settings.teamTemplateStatus === "rejeitado" ? "bg-[#f6e4e0] text-[#a33a2c]" : "bg-[#f0efe8] text-[#5B5B57]")} data-testid="wa-team-template">
            {st.settings.teamTemplateStatus === "aprovado" ? L(ctx, "aprovado", "approved") : st.settings.teamTemplateStatus === "pendente" ? L(ctx, "em análise", "in review") : st.settings.teamTemplateStatus === "rejeitado" ? L(ctx, "recusado", "rejected") : L(ctx, "não criado", "not created")}</b>
          {manage && st.settings.teamTemplateStatus !== "aprovado" && st.settings.teamTemplateStatus !== "pendente" && <button disabled={tpl.busy} onClick={createTemplate} className="min-h-[36px] rounded-full border border-[#d6d8cc] px-3.5 text-[13px]" data-testid="wa-create-template">{tpl.busy ? L(ctx, "Enviando…", "Sending…") : L(ctx, "Criar modelo de aviso", "Create alert template")}</button>}
        </div>
        <p className="text-[12.5px] text-[#5B5B57]">{L(ctx, "A Meta só deixa a empresa mandar a primeira mensagem com um modelo aprovado (costuma levar minutos). Até lá, os avisos aparecem só aqui no painel.", "Meta only allows the first message with an approved template (usually minutes). Until then, alerts show only here.")}</p>
        {tpl.err && <p className="text-[13px] text-[#a33a2c]" role="alert">{tpl.err}</p>}
      </div>
      {manage && <div className="mt-4 flex flex-wrap items-center gap-3">
        <button disabled={busy || !dirty} onClick={save} className="min-h-[44px] rounded-full bg-[#0E1014] px-5 text-[14px] font-medium text-white disabled:opacity-40" data-testid="wa-save">{busy ? L(ctx, "Salvando…", "Saving…") : L(ctx, "Salvar", "Save")}</button>
        {msg && <span className={cx("text-[13.5px]", msg.ok ? "text-[#3f6b2e]" : "text-[#a33a2c]")} role="status">{msg.text}</span>}
      </div>}
      {!st.settings.teamPhone && st.notifyOwner && <p className="mt-4 text-[12.5px] text-[#5B5B57]">{L(ctx, "Sem WhatsApp de quem atende, os avisos vão para o dono (copiloto do Revenue).", "Without an attendant number, alerts go to the owner (Revenue copilot).")}</p>}
    </section>
  );
}

const STATUS: Record<Conv["status"], [string, string, string]> = {
  bot: ["Agente", "Agent", "bg-[#E6E8FF] text-[#2B35C2]"], human: ["Equipe", "Team", "bg-[#f6ecd9] text-[#6e5012]"],
  closed: ["Encerrada", "Closed", "bg-[#f0efe8] text-[#5B5B57]"], optout: ["Pediu para parar", "Opted out", "bg-[#f0efe8] text-[#5B5B57]"],
};

function Conversations({ ctx, role, call }: { ctx: PageCtx; role: string; call: Call }) {
  const [list, setList] = useState<Conv[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [only, setOnly] = useState(false);
  const refresh = useCallback(() => call<{ conversations: Conv[] }>("conversations").then((r) => setList(r.conversations)).catch(() => setList((x) => x ?? [])), [call]);
  useEffect(() => { refresh(); const t = setInterval(refresh, 15_000); return () => clearInterval(t); }, [refresh]);
  const shown = useMemo(() => (list ?? []).filter((c) => !only || c.status === "human"), [list, only]);
  const cur = list?.find((c) => c.id === sel) ?? null;
  const waiting = (list ?? []).filter((c) => c.status === "human").length;
  return (
    <section className={cx(card, "overflow-hidden")} data-testid="wa-conversations">
      <div className="flex flex-wrap items-center gap-3 border-b border-[#ecebe3] px-5 py-4">
        <h2 className="serif min-w-0 flex-1 text-[20px]">{L(ctx, "Conversas", "Conversations")}</h2>
        <div className="inline-flex rounded-full border border-[#e0e2d7] bg-white p-1 text-[13px]">
          <button onClick={() => setOnly(false)} aria-pressed={!only} className={cx("min-h-[34px] rounded-full px-3", !only ? "bg-[#0E1014] text-white" : "text-[#5B5B57]")}>{L(ctx, "Todas", "All")}</button>
          <button onClick={() => setOnly(true)} aria-pressed={only} className={cx("min-h-[34px] rounded-full px-3", only ? "bg-[#0E1014] text-white" : "text-[#5B5B57]")} data-testid="wa-filter-team">{L(ctx, "Com a equipe", "With team")}{waiting ? ` · ${waiting}` : ""}</button>
        </div>
      </div>
      {list === null ? <p className="p-5 text-[14px] text-[#5B5B57]">{L(ctx, "Carregando…", "Loading…")}</p>
        : !shown.length ? <p className="p-5 text-[14px] text-[#5B5B57]">{only ? L(ctx, "Nenhuma conversa esperando a equipe.", "Nothing waiting for the team.") : L(ctx, "Nenhuma conversa ainda. Quando alguém escrever para o número, aparece aqui.", "No conversations yet.")}</p>
        : <div className="grid md:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
          <ul className={cx("max-h-[620px] divide-y divide-[#ecebe3] overflow-y-auto md:border-r md:border-[#ecebe3]", cur && "hidden md:block")}>
            {shown.map((c) => <li key={c.id}><button onClick={() => setSel(c.id)} data-testid={`wa-conv-${c.id}`} className={cx("w-full px-5 py-3.5 text-left hover:bg-[#f6f5ef]", sel === c.id && "bg-[#f3f2ec]")}>
              <span className="flex items-center gap-2"><b className="min-w-0 flex-1 truncate text-[14.5px] font-medium">{c.contact_name || phone(c.wa_id)}</b><span className={cx("shrink-0 rounded-full px-2 py-0.5 text-[11.5px]", STATUS[c.status][2])}>{L(ctx, STATUS[c.status][0], STATUS[c.status][1])}</span></span>
              <span className="mt-0.5 block text-[12.5px] text-[#5B5B57]">{c.order_data?.lines?.length ? `${L(ctx, "Pedido", "Order")} ${money(c.order_data.subtotal, ctx.org.currency, ctx.lang, 2)}${c.order_status === "handed_off" ? ` · ${L(ctx, "para a equipe fechar", "for the team to close")}` : ` · ${L(ctx, "montando", "building")}`}` : c.handoff_reason ?? phone(c.wa_id)}</span>
              <span className="block text-[12px] text-[#6B6B66]">{dateTime(c.last_message_at, ctx.lang, ctx.org.timezone)}</span>
            </button></li>)}
          </ul>
          <div className={cx(!cur && "hidden md:block")}>{cur ? <Thread key={cur.id} ctx={ctx} conv={cur} role={role} call={call} back={() => setSel(null)} changed={refresh} /> : <p className="p-6 text-[14px] text-[#5B5B57]">{L(ctx, "Escolha uma conversa.", "Pick a conversation.")}</p>}</div>
        </div>}
    </section>
  );
}

const PAY: Record<string, [string, string]> = { pix: ["Pix", "Pix"], cartao_entrega: ["Na entrega (maquininha)", "On delivery (card)"], outro: ["Outra forma de pagamento", "Other payment"] };

function Thread({ ctx, conv, role, call, back, changed }: { ctx: PageCtx; conv: Conv; role: string; call: Call; back: () => void; changed: () => void }) {
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const operate = ["owner", "admin", "operator"].includes(role);
  const load = useCallback(() => call<{ messages: Msg[] }>("messages", { conv: conv.id }).then((r) => setMsgs(r.messages)).catch(() => setMsgs((x) => x ?? [])), [call, conv.id]);
  useEffect(() => { load(); const t = setInterval(load, 15_000); return () => clearInterval(t); }, [load]);
  const open = !!conv.last_inbound_at && Date.now() - Date.parse(conv.last_inbound_at) < WINDOW_MS;
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); setErr(""); try { await fn(); await load(); changed(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } };
  const send = () => act(async () => { await call("reply", undefined, { conv: conv.id, text }); setText(""); });
  const setStatus = (status: Conv["status"]) => act(() => call("conversation", undefined, { conv: conv.id, status }));
  const o = conv.order_data;
  const who: Record<Msg["author"], string> = { customer: conv.contact_name || L(ctx, "Cliente", "Customer"), agent: L(ctx, "Agente", "Agent"), team: L(ctx, "Equipe", "Team"), system: L(ctx, "Aviso automático", "Automatic notice") };
  return (
    <div className="flex min-h-[420px] flex-col" data-testid="wa-thread">
      <div className="flex flex-wrap items-center gap-2 border-b border-[#ecebe3] px-5 py-3">
        <button onClick={back} className="grid h-9 w-9 place-items-center rounded-full hover:bg-[#f0efe8] md:hidden" aria-label={L(ctx, "Voltar", "Back")}><Icon name="arrowLeft" size={16} /></button>
        <span className="min-w-0 flex-1"><b className="block truncate text-[15px] font-medium">{conv.contact_name || phone(conv.wa_id)}</b><span className="text-[12.5px] text-[#5B5B57]">{phone(conv.wa_id)}</span></span>
        {operate && <span className="flex flex-wrap gap-2">
          {conv.status === "bot" && <button disabled={busy} onClick={() => setStatus("human")} className="min-h-[36px] rounded-full border border-[#d6d8cc] bg-white px-3.5 text-[13px]" data-testid="wa-take">{L(ctx, "Assumir conversa", "Take over")}</button>}
          {conv.status !== "bot" && conv.status !== "optout" && <button disabled={busy} onClick={() => setStatus("bot")} className="min-h-[36px] rounded-full border border-[#d6d8cc] bg-white px-3.5 text-[13px]" data-testid="wa-return">{L(ctx, "Devolver ao agente", "Return to agent")}</button>}
          {conv.status !== "closed" && conv.status !== "optout" && <button disabled={busy} onClick={() => setStatus("closed")} className="min-h-[36px] rounded-full px-3 text-[13px] text-[#5B5B57] hover:bg-[#f0efe8]" data-testid="wa-close">{L(ctx, "Encerrar", "Close")}</button>}
        </span>}
      </div>
      {o?.lines?.length ? <div className="mx-5 mt-4 rounded-2xl border border-[#e0e2d7] bg-white p-4 text-[13.5px]" data-testid="wa-order">
        <div className="flex flex-wrap items-baseline gap-2"><b className="flex-1 text-[14px] font-medium">{conv.order_status === "handed_off" ? L(ctx, "Pedido confirmado pelo cliente — falta a equipe fechar", "Order confirmed by the customer — team to close") : L(ctx, "Pedido em andamento", "Order in progress")}</b><b className="tnum font-medium">{money(o.subtotal, ctx.org.currency, ctx.lang, 2)}</b></div>
        <ul className="mt-2 grid gap-0.5">{o.lines.map((l) => <li key={l.name}>{l.qty}× {l.name} <span className="text-[#5B5B57]">· {money(l.total, ctx.org.currency, ctx.lang, 2)}</span></li>)}</ul>
        <p className="mt-2 text-[12.5px] text-[#4A4A47]">{[o.freeDelivery ? L(ctx, "Entrega grátis", "Free delivery") : L(ctx, "Taxa de entrega a confirmar pelo CEP", "Delivery fee to confirm"), o.name, o.address, o.payment ? L(ctx, PAY[o.payment][0], PAY[o.payment][1]) : null, o.notes].filter(Boolean).join(" · ")}</p>
        {conv.order_status === "handed_off" && <p className="mt-2 text-[12.5px] text-[#5B5B57]">{L(ctx, "Próximos passos da equipe: lançar no sistema, mandar a chave Pix (se for Pix) e combinar o horário da entrega por aqui.", "Team: register the order, send the Pix key if needed and agree the delivery time here.")}</p>}
      </div> : null}
      <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4" style={{ maxHeight: 460 }}>
        {msgs === null ? <p className="text-[14px] text-[#5B5B57]">{L(ctx, "Carregando…", "Loading…")}</p> : msgs.map((m) => (
          <div key={m.id} className={cx("flex", m.direction === "out" ? "justify-end" : "justify-start")}>
            <div className={cx("max-w-[85%] rounded-2xl px-3.5 py-2 text-[14px]", m.direction === "out" ? (m.author === "team" ? "bg-[#0E1014] text-white" : "bg-[#E6E8FF] text-[#16181D]") : "bg-white ring-1 ring-[#e0e2d7]")}>
              <span className={cx("block text-[11.5px]", m.direction === "out" && m.author === "team" ? "text-white/60" : "text-[#6B6B66]")}>{who[m.author]} · {dateTime(m.at, ctx.lang, ctx.org.timezone)}</span>
              <span className="whitespace-pre-wrap break-words">{m.body ?? L(ctx, "(texto apagado pela retenção)", "(removed by retention)")}</span>
            </div>
          </div>))}
      </div>
      {operate && conv.status !== "optout" && <div className="border-t border-[#ecebe3] p-4">
        {open ? <>
          <div className="flex items-end gap-2">
            <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} rows={2} placeholder={L(ctx, "Responder como equipe…", "Reply as the team…")} className={cx(input, "min-h-[48px] flex-1 resize-y")} data-testid="wa-reply" />
            <button disabled={busy || !text.trim()} onClick={send} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#0E1014] text-white disabled:opacity-40" aria-label={L(ctx, "Enviar", "Send")} data-testid="wa-send"><Icon name="send" size={18} /></button>
          </div>
          <p className="mt-1.5 text-[12px] text-[#5B5B57]">{conv.status === "bot" ? L(ctx, "Ao responder, você assume a conversa e o agente para de responder até ser devolvido.", "Replying takes over the conversation.") : L(ctx, "O agente não responde enquanto a conversa estiver com a equipe.", "The agent stays quiet while the team has it.")}</p>
        </> : <p className="text-[13px] text-[#5B5B57]">{L(ctx, "Passaram 24h desde a última mensagem do cliente: a Meta só permite responder depois que ele escrever de novo.", "More than 24h since the customer's last message: Meta only allows a reply after they write again.")}</p>}
        {err && <p className="mt-2 text-[13px] text-[#a33a2c]" role="alert">{err}</p>}
      </div>}
    </div>
  );
}
