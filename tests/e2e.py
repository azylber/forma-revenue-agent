"""End-to-end browser test of the demo workflow (Playwright + Chrome).
Identify opportunity -> Create campaign -> Edit audience -> Preview WhatsApp -> Approve -> Simulate send -> View results,
plus every example agent instruction, Meta template approval, CSV import, inbox opt-out and emergency stop.
usage: python3 tests/e2e.py [screenshot_dir]"""
import os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright, expect

ROOT = os.path.join(os.path.dirname(__file__), "..", "dist")
SHOTS = sys.argv[1] if len(sys.argv) > 1 else "/tmp/e2e"
os.makedirs(SHOTS, exist_ok=True)
PORT = 8792
srv = subprocess.Popen(["python3", "-m", "http.server", str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
BASE = f"http://localhost:{PORT}/#/"
results, errors = [], []

def check(name, cond):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name)

try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("dialog", lambda d: (errors.append("native dialog used: " + d.message), d.dismiss()))
        network = []
        pg.on("request", lambda r: network.append(r.url))

        # ── 1. Opportunity -> campaign
        pg.goto(BASE); pg.wait_for_timeout(1000)
        check("demo banner visible", pg.get_by_text("Modo demonstração").first.is_visible())
        check("opportunities section is first section", pg.locator("section").first.inner_text().startswith("Oportunidades identificadas pelo agente"))
        ops = pg.locator("#oportunidades li")
        check("at least 3 opportunities", ops.count() >= 3)
        target = ops.filter(has_text="não compram há 30 dias")
        target.get_by_role("button", name="Preparar campanha").click()
        pg.wait_for_url("**/#/agente"); pg.wait_for_timeout(600)
        editor = pg.locator("div.rounded-xl.border").last
        n_before = int(editor.locator(".display.text-\\[32px\\]").first.inner_text().replace(".", ""))
        check("proposal shows eligible audience", n_before > 0)
        check("exclusions explained", editor.get_by_text("Sem consentimento para marketing").count() > 0)
        check("approved template badge", editor.get_by_text("Modelo aprovado").count() > 0)
        check("WhatsApp preview rendered", pg.get_by_label("Pré-visualização no WhatsApp").count() > 0)
        preview_text = pg.get_by_label("Pré-visualização no WhatsApp").last.inner_text()
        check("preview personalized (no raw placeholders)", "{{" not in preview_text and "Oi, " in preview_text)

        # ── 2. Edit audience: add criterion (gasto total >= 500) and remove one customer manually
        editor.get_by_role("button", name="+ critério").click()
        editor.get_by_role("button", name="Gasto total (R$)").click()
        pg.wait_for_timeout(300)
        n_after = int(editor.locator(".display.text-\\[32px\\]").first.inner_text().replace(".", ""))
        check("adding a criterion narrows the audience", 0 < n_after < n_before)
        editor.get_by_text("Ver e ajustar clientes").click()
        drawer = pg.get_by_role("dialog")
        first_box = drawer.locator("input[type=checkbox]:not([disabled])").first
        first_box.uncheck()
        drawer.get_by_role("button", name="Fechar").first.click()
        pg.wait_for_timeout(300)
        n_manual = int(editor.locator(".display.text-\\[32px\\]").first.inner_text().replace(".", ""))
        check("manual removal reduces audience by one", n_manual == n_after - 1)
        check("manual removal listed as exclusion", editor.get_by_text("Removido manualmente da campanha").count() > 0)
        pg.screenshot(path=f"{SHOTS}/01-proposal.png", full_page=True)

        # ── 3. Approve -> scheduled -> simulate send -> results
        editor.get_by_role("button", name="Aprovar e agendar").click()
        pg.wait_for_url("**/#/campanhas/*"); pg.wait_for_timeout(500)
        check("campaign scheduled after approval", pg.get_by_text("Agendada").first.is_visible())
        pg.get_by_role("button", name="Simular envio agora").click()
        check("progress shown while sending", pg.get_by_text("Enviando (simulação)").is_visible())
        pg.get_by_text("Resultados").first.wait_for(timeout=10000)
        pg.wait_for_timeout(400)
        check("campaign concluded", pg.get_by_text("Concluída").first.is_visible())
        check("funnel with conversions", pg.get_by_text("Compraram").count() > 0)
        check("results labelled simulated", pg.get_by_text("simulado").count() > 0)
        check("estimated vs actual cost shown", pg.get_by_text("Custo real × estimado").count() > 0)
        pg.screenshot(path=f"{SHOTS}/02-results.png", full_page=True)

        # ── 4. Agent: every example instruction
        pg.goto(BASE + "agente"); pg.wait_for_timeout(400)
        box = pg.get_by_label("Instrução para o agente")
        for instr, expect_text in [
            ("Quero recuperar clientes que não compram há 30 dias.", "Preparei uma proposta"),
            ("Divulgue o novo cardápio para clientes que gostam de frango.", "Preparei uma proposta"),
            ("Quero incentivar a segunda compra dos clientes novos.", "Preparei uma proposta"),
            ("Quais oportunidades de vendas temos esta semana?", "Encontrei"),
            ("Prepare uma campanha para sexta-feira.", "Preparei uma proposta"),
            ("oi", "Qual é o objetivo"),
        ]:
            before = pg.get_by_text(expect_text).count()
            box.fill(instr); box.press("Enter")
            pg.wait_for_timeout(1100)
            check(f"agent answers: {instr[:45]}", pg.get_by_text(expect_text).count() > before)
        check("friday proposal scheduled on a Friday", pg.get_by_text("sexta-feira,").count() > 0)
        pg.screenshot(path=f"{SHOTS}/03-agent.png", full_page=True)

        # ── 5. Edited message requires Meta approval, then simulated Meta approval schedules it
        box.fill("Recuperar inativos com 15% de desconto"); box.press("Enter"); pg.wait_for_timeout(1100)
        last = pg.locator("div.rounded-xl.border").last
        check("15% discount flagged as new template", last.get_by_text("Novo modelo · requer aprovação da Meta").count() > 0)
        last.get_by_role("button", name="Aprovar e enviar modelo à Meta").click()
        pg.wait_for_url("**/#/campanhas/*"); pg.wait_for_timeout(500)
        check("status awaiting Meta", pg.get_by_text("Aguardando aprovação da Meta").first.is_visible())
        pg.get_by_role("button", name="Simular aprovação da Meta").click(); pg.wait_for_timeout(300)
        check("Meta approval schedules campaign", pg.get_by_text("Agendada").first.is_visible())
        pg.get_by_role("button", name="Pausar").click(); pg.wait_for_timeout(200)
        check("pause works", pg.get_by_text("Pausada").first.is_visible())
        pg.get_by_role("button", name="Cancelar campanha").click()
        pg.get_by_role("alertdialog").get_by_role("button", name="Cancelar campanha").click(); pg.wait_for_timeout(200)
        check("cancel works", pg.get_by_text("Cancelada").first.is_visible())

        # ── 6. Import with validation
        pg.goto(BASE + "clientes/importar"); pg.wait_for_timeout(300)
        pg.get_by_role("button", name="Usar planilha de exemplo").click(); pg.wait_for_timeout(300)
        check("columns auto-mapped", pg.locator("select").nth(1).input_value() == "telefone")
        check("duplicate detected", pg.get_by_text("Duplicado na planilha").count() == 1)
        check("invalid phone reported", pg.get_by_text("Telefone inválido").count() >= 1)
        check("landline warned", pg.get_by_text("Telefone fixo").count() == 1)
        total_before = pg.evaluate("JSON.parse(localStorage.getItem('forma-revenue-agent-demo-v3')).customers.length")
        pg.get_by_role("button", name="Importar").last.click(); pg.wait_for_timeout(500)
        total_after = pg.evaluate("JSON.parse(localStorage.getItem('forma-revenue-agent-demo-v3')).customers.length")
        check("valid rows imported", total_after - total_before == 6)
        pg.screenshot(path=f"{SHOTS}/04-import.png", full_page=True)

        # ── 7. Inbox: escalated conversation and 24h window
        pg.goto(BASE + "conversas"); pg.wait_for_timeout(400)
        pg.get_by_role("button", name="Escaladas").click()
        pg.locator("ul li button").first.click(); pg.wait_for_timeout(300)
        check("escalation banner", pg.get_by_text("Escalada para atendimento humano").is_visible())
        check("low-confidence suggestion", pg.get_by_text("baixa confiança").count() > 0)
        pg.get_by_role("button", name="Todas").click()
        check("opt-out reply handled", pg.evaluate("JSON.parse(localStorage.getItem('forma-revenue-agent-demo-v3')).conversations.some(c => c.messages.some(m => m.text === 'SAIR'))"))
        pg.screenshot(path=f"{SHOTS}/05-inbox.png", full_page=True)

        # ── 8. Emergency stop blocks approvals
        pg.goto(BASE + "configuracoes/regras"); pg.wait_for_timeout(300)
        check("assisted mode is default", pg.locator("button[aria-pressed=true]", has_text="Assistido").count() == 1)
        pg.get_by_role("button", name="Parar todos os envios").click()
        check("in-page confirmation shown (no browser dialog)", pg.get_by_role("alertdialog").is_visible())
        pg.get_by_role("alertdialog").get_by_role("button", name="Parar envios").click(); pg.wait_for_timeout(300)
        check("emergency stop active", pg.get_by_text("Parada de emergência ATIVA").is_visible())
        pg.goto(BASE + "agente"); pg.wait_for_timeout(300)
        box = pg.get_by_label("Instrução para o agente")
        box.fill("Quero recuperar clientes que não compram há 60 dias"); box.press("Enter"); pg.wait_for_timeout(1100)
        check("approve disabled during emergency stop", pg.get_by_role("button", name="Aprovar e agendar").last.is_disabled())
        pg.goto(BASE + "configuracoes/regras"); pg.wait_for_timeout(300)
        pg.get_by_role("button", name="Reativar envios").click()
        pg.get_by_role("button", name="Executar análise agora").click(); pg.wait_for_timeout(500)
        check("automation prepares campaigns for approval (assisted)", pg.evaluate("JSON.parse(localStorage.getItem('forma-revenue-agent-demo-v3')).campaigns.some(c => c.createdBy === 'automacao' && c.status === 'aguardando_aprovacao')"))

        # ── 9. Audit trail + no external traffic
        pg.goto(BASE + "configuracoes/privacidade"); pg.wait_for_timeout(300)
        check("audit log records actions", pg.get_by_text("Parada de emergência ATIVADA").count() > 0)
        external = [u for u in network if not u.startswith(f"http://localhost:{PORT}") and not u.startswith("blob:") and not u.startswith("data:")]
        check("no external network requests (nothing really sent)", len(external) == 0)

        # ── 10. Mobile layout
        m = b.new_context(viewport={"width": 390, "height": 844}).new_page()
        m.goto(BASE); m.wait_for_timeout(800)
        for r in ["", "agente", "campanhas", "clientes", "conversas", "configuracoes/regras", "agencia", "onboarding"]:
            m.goto(BASE + r); m.wait_for_timeout(400)
            check(f"mobile no horizontal overflow: /{r}", not m.evaluate("document.documentElement.scrollWidth > innerWidth + 1"))
        m.goto(BASE); m.get_by_role("button", name="Abrir menu").click()
        check("mobile menu opens", m.get_by_role("link", name="Campanhas").is_visible())
        m.screenshot(path=f"{SHOTS}/06-mobile-menu.png")
        b.close()
finally:
    srv.terminate()

check("no uncaught page errors", not errors)
if errors: print(errors[:5])
failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
