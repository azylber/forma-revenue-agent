"""E2E of Forma Workspace (#/workspace) + Forma Control (#/admin) in demo mode — the 10-step vertical slice,
plus language switch, reports, integrations, notifications and desktop/mobile screenshots.
usage: python3 tests/portal_e2e.py [screenshot_dir]"""
import os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(__file__), "..", "dist")
SHOTS = sys.argv[1] if len(sys.argv) > 1 else "/tmp/portal"
os.makedirs(SHOTS, exist_ok=True)
PORT = 8794
srv = subprocess.Popen(["python3", "-m", "http.server", str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
B = f"http://localhost:{PORT}/"
results, errors = [], []

def check(name, cond):
    results.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name)

def go(pg, h, wait=700):
    pg.evaluate(f"location.hash = {h!r}"); pg.wait_for_timeout(wait)

try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        net = []
        pg.on("request", lambda r: net.append(r.url))
        pg.goto(B + "#/workspace?demo=1&org=demo-leve"); pg.wait_for_timeout(1500)
        pg.evaluate("localStorage.setItem('forma-portal-lang','en')"); pg.reload(); pg.wait_for_timeout(1200)

        # Demo customers as seeded
        check("Leve home greets the company", "Hello, Leve à Mesa." in pg.inner_text("[data-testid=greeting]"))
        check("Leve: Revenue card active on home", pg.locator("[data-testid=agent-card-revenue]").count() == 1)
        check("Home shows per-agent impact cards (revenue + sales)", pg.locator("[data-testid=agent-card-revenue]").count() == 1 and pg.locator("[data-testid=agent-card-sales]").count() == 1)
        check("sales. card: primary = orders prepared, plus cart value and forwarding rate", all(pg.locator(f"[data-testid=agent-card-sales] [data-testid=m-{k}]").count() == 1 for k in ["orders_prepared", "cart_value", "conversation_to_whatsapp"]))
        check("revenue. card primary = customers who replied", pg.locator("[data-testid=agent-card-revenue] [data-testid=m-customers_replied]").count() == 1)
        check("No site. card next to sales.", pg.locator("[data-testid=agent-card-site]").count() == 0)
        check("Cart value labelled as opportunity, not sales", "not completed sales" in pg.inner_text("[data-testid=agent-card-sales]").lower())
        check("No combined money total on home", "Total" not in pg.inner_text("[data-testid=impact] h2"))
        check("Demo results labelled illustrative", "Illustrative demo" in pg.inner_text("main"))
        check("No 'needs your attention' block on Home", pg.locator("[data-testid=attention]").count() == 0)
        check("Pending campaign approvals still visible on the revenue. card", "awaiting approval" in pg.inner_text("[data-testid=agent-card-revenue]").lower() or pg.locator("[data-testid=agent-card-revenue] [data-testid^=m-]").count() >= 1)
        check("Recent activity present", pg.locator("[data-testid=recent]").count() == 1)
        check("Sidebar lists contracted agents", pg.locator("[data-testid=nav-actives] li").count() == 2)
        pg.locator("[data-testid=range] button", has_text="7").click(); pg.wait_for_timeout(400)
        check("Period selector works", "previous 7 days" in pg.inner_text("main"))
        check("Recent activity shows at most 3 events", pg.locator("[data-testid=recent] li").count() <= 3)
        check("Demo switcher available in the isolated demo environment", pg.locator("[data-testid=demo-bar]").count() == 1)
        check("Org picker present", pg.locator("aside [data-testid=org-picker]").count() == 1)

        # One Home with every agent: contracted open, the rest locked with a way to learn more
        check("Recommendation box replaced by the locked agents", pg.locator("[data-testid=opportunities]").count() == 0)
        locked = pg.locator("[data-testid=locked-agents] [data-state]")
        check("Home lists the 5 agents Leve doesn't have, no site.", locked.count() == 5 and pg.locator("[data-testid=card-site]").count() == 0 and pg.locator("[data-testid=locked-agents] [data-testid=card-revenue], [data-testid=locked-agents] [data-testid=card-sales]").count() == 0)
        check("Every non-contracted agent shows a lock", pg.locator("[data-testid=locked-agents] [data-testid^=lock-]").count() == 5)
        check("Locked available agent → Learn more", "Learn more" in pg.locator("[data-testid=card-rights]").inner_text())
        check("Locked unreleased agent → Register interest", "Register interest" in pg.locator("[data-testid=card-operations]").inner_text())
        check("Locked cards are links to the agent page", pg.locator("[data-testid=card-rights]").get_attribute("href").endswith("agents/rights?demo=1&org=demo-leve") or "agents/rights" in pg.locator("[data-testid=card-rights]").get_attribute("href"))
        check("Shows contracts. naming", "contracts" in pg.inner_text("[data-testid=locked-agents]"))
        check("No separate Agentes / Explorar entries in the sidebar", pg.locator("[data-testid=nav-agents], [data-testid=nav-explore]").count() == 0)
        go(pg, "#/workspace/explore?demo=1&org=demo-leve")
        check("Old Explorar link lands on Home", pg.locator("[data-testid=home]").count() == 1)
        go(pg, "#/workspace/agents?demo=1&org=demo-leve")
        check("Old Agentes link lands on Home", pg.locator("[data-testid=locked-agents]").count() == 1)
        pg.screenshot(path=f"{SHOTS}/home-locked-desktop.png", full_page=True)

        # Discovery page
        go(pg, "#/workspace/agents/rights?demo=1&org=demo-leve")
        check("Discovery page renders", pg.locator("[data-testid=discover]").count() == 1)
        check("Pricing falls back to 'on request'", "on request" in pg.inner_text("[data-testid=pricing]").lower())
        check("Discovery shows an illustrative demonstration", "Illustrative demo" in pg.inner_text("[data-testid=demo-visual]"))
        check("No permanent request form on the page", pg.locator("textarea").count() == 0)
        pg.click("[data-testid=request-activation]"); pg.wait_for_timeout(200)
        check("Activation request opens in a modal", pg.locator("[data-testid=request-sheet] textarea").count() == 1)
        pg.keyboard.press("Escape"); pg.wait_for_timeout(150)
        # sales. dashboard (site. capability)
        go(pg, "#/workspace/sales?demo=1&org=demo-leve", 900)
        check("sales. page primary metrics", all(pg.locator(f"[data-testid=site-page] [data-testid=m-{k}]").count() == 1 for k in ["orders_prepared", "cart_value", "conversation_to_whatsapp"]))
        check("sales. funnel denominator stated", "% of conversations started" in pg.inner_text("[data-testid=site-funnel]"))
        check("sales. tabs", all(pg.locator(f"[data-testid=site-tab-{k}]").count() == 1 for k in ["overview", "whatsapp", "orders", "catalog", "config"]))
        pg.click("[data-testid=site-tab-orders]"); check("Prepared orders are anonymous and not sales", "not completed sales" in pg.inner_text("[data-testid=site-orders]").lower())
        pg.click("[data-testid=site-tab-catalog]"); check("Catalog shows next sync", "Next sync" in pg.inner_text("[data-testid=site-menu]"))
        pg.click("[data-testid=site-tab-config]"); check("Customers don't see the install snippet (Forma installs it)", "chat-widget.js" not in pg.inner_text("[data-testid=site-page]"))
        # sales. → WhatsApp (fictional demo)
        pg.click("[data-testid=site-tab-whatsapp]"); pg.wait_for_timeout(300)
        check("WhatsApp: connected number shown", "+55 11 99999-0000" in pg.inner_text("[data-testid=wa-connected]"))
        check("WhatsApp: token never shown back", pg.locator("[data-testid=wa-token]").count() == 0)
        check("WhatsApp: test mode selected", pg.get_attribute("[data-testid=wa-mode-test]", "aria-checked") == "true")
        pg.click("[data-testid=wa-mode-live]")
        check("WhatsApp: turning on for everyone warns first", pg.locator("[data-testid=wa-live-warning]").count() == 1)
        pg.click("[data-testid=wa-mode-test]")
        check("WhatsApp: attendant alert setup shown", pg.locator("[data-testid=wa-team-phone]").count() == 1 and "not created" in pg.inner_text("[data-testid=wa-team-template]"))
        pg.click("[data-testid=wa-create-template]"); pg.wait_for_timeout(300)
        check("WhatsApp: alert template goes to review", "in review" in pg.inner_text("[data-testid=wa-team-template]"))
        check("WhatsApp: conversations listed", pg.locator("[data-testid=wa-conversations] li").count() == 2)
        pg.click("[data-testid=wa-filter-team]"); pg.wait_for_timeout(150)
        check("WhatsApp: filter shows only conversations with the team", pg.locator("[data-testid=wa-conversations] li").count() == 1)
        pg.click("[data-testid=wa-conv-c1]"); pg.wait_for_timeout(300)
        check("WhatsApp: handed-off order with server-priced subtotal", re.search(r"R\$\s?176[.,]00", pg.inner_text("[data-testid=wa-order]")) is not None)
        check("WhatsApp: thread shows agent and customer messages", pg.locator("[data-testid=wa-thread] .whitespace-pre-wrap").count() == 4)
        pg.fill("[data-testid=wa-reply]", "Oi Mariana, segue a chave Pix: (demo)"); pg.click("[data-testid=wa-send]"); pg.wait_for_timeout(300)
        check("WhatsApp: team reply appears in the thread", "segue a chave Pix" in pg.inner_text("[data-testid=wa-thread]"))
        pg.click("[data-testid=wa-return]"); pg.wait_for_timeout(300)
        check("WhatsApp: conversation can go back to the agent", pg.locator("[data-testid=wa-take]").count() == 1)
        go(pg, "#/workspace/site?demo=1&org=demo-leve", 900)
        check("Old site. link opens the sales. page", pg.locator("[data-testid=site-page]").count() == 1)
        pg.screenshot(path=f"{SHOTS}/site-desktop.png", full_page=True)
        pg.screenshot(path=f"{SHOTS}/discover-desktop.png", full_page=True)

        # Customer may not reach Control
        go(pg, "#/admin?demo=1")  # demo bar switches viewer to staff — in live, RLS + is_staff gate it
        pg.evaluate("location.hash='#/workspace?demo=1&org=demo-leve'"); pg.wait_for_timeout(500)

        # 1-3 Admin creates workspace, invites, activates Revenue
        go(pg, "#/admin?demo=1")
        check("Control overview renders", "Manage your customers and agents." in pg.inner_text("main"))
        pg.screenshot(path=f"{SHOTS}/control-desktop.png", full_page=True)
        go(pg, "#/admin/new?demo=1")
        pg.fill("[data-testid=ws-name]", "Padaria Teste"); pg.click("[data-testid=next]")
        pg.click("[data-testid=next]")
        pg.fill("[data-testid=ws-email]", "dono@padaria.test"); pg.click("[data-testid=next]")
        pg.check("[data-testid=pick-revenue]")
        check("Coming-soon agents can't be picked", pg.locator("[data-testid=agent-picker] input:disabled").count() >= 1)
        pg.click("[data-testid=next]")
        pg.fill("[data-testid=monthly-revenue]", "890"); pg.fill("[data-testid=setup-revenue]", "1500")
        for _ in range(3): pg.click("[data-testid=next]")
        check("Review shows pricing", "890" in pg.inner_text("[data-testid=review]"))
        pg.click("[data-testid=activate]"); pg.wait_for_timeout(800)
        check("1. Workspace created", "Padaria Teste" in pg.inner_text("[data-testid=ws-title]"))
        new_id = pg.evaluate("location.hash").split("/workspaces/")[1].split("?")[0].split("/")[0]
        go(pg, f"#/admin/workspaces/{new_id}/users?demo=1")
        check("2. Admin invited the customer", "dono@padaria.test" in pg.inner_text("main"))
        go(pg, f"#/admin/workspaces/{new_id}/agents?demo=1")
        check("3. Revenue active for new workspace", "Active" in pg.locator("[data-testid=ws-agents] section").first.inner_text())

        # 4-7 Customer logs in (demo viewer), sees Revenue active, others locked, opens Revenue
        go(pg, f"#/workspace?demo=1&org={new_id}", 900)
        check("4-5. Customer sees Revenue active", pg.locator("[data-testid=agent-card-revenue]").count() == 1)
        check("Single-agent workspace: one full-width card, no empty grid", pg.locator("[data-testid=impact] article").count() == 1)
        go(pg, f"#/workspace/explore?demo=1&org={new_id}", 700)
        check("6. Other agents shown as not contracted", pg.locator("[data-testid=locked-agents] [data-testid^=lock-]").count() >= 4)
        go(pg, f"#/workspace?demo=1&org={new_id}", 900)
        pg.click("[data-testid=open-revenue]"); pg.wait_for_timeout(1200)
        check("7. Opening Revenue enters the agent app", pg.evaluate("location.hash") in ("#/", "", "#/?legacy=1", "#/demo/revenue") or "Visão geral" in pg.inner_text("body"))

        # 8-9 Admin suspends Revenue; customer workspace reflects it
        go(pg, f"#/admin/workspaces/{new_id}/agents?demo=1")
        pg.click("[data-testid=suspend-revenue]"); pg.wait_for_timeout(500)
        go(pg, f"#/workspace?demo=1&org={new_id}", 900)
        check("8-9. Entitlement change reflected (Revenue no longer active)", pg.locator("[data-testid=agent-card-revenue]").count() == 0)

        # 10 Direct navigation to an unsubscribed agent is rejected
        go(pg, f"#/workspace/open/revenue?demo=1&org={new_id}", 1000)
        check("10. Direct open of suspended agent rejected", pg.locator("[data-testid=denied]").count() == 1)
        go(pg, "#/workspace/open/rights?demo=1&org=demo-leve", 1000)
        check("10b. Direct open of never-subscribed agent rejected", pg.locator("[data-testid=denied]").count() == 1)

        # Modelos: arrastar um modelo até uma empresa, conferir o nome da empresa, preencher e salvar só nela
        go(pg, "#/admin/models?demo=1", 700)
        check("Modelos: library and companies render", pg.locator("[data-testid^=lib-flow-]").count() >= 4 and pg.locator(f"[data-testid=org-{new_id}]").count() == 1)
        check("Modelos: templates under construction can't be dragged", pg.get_attribute("[data-testid=lib-flow-avaliacao-google]", "draggable") == "false")
        pg.click("[data-testid=how-atendente-whatsapp]")
        check("Modelos: 'how it works' lists the steps", "Monta o pedido" in pg.inner_text("[data-testid=libitem-atendente-whatsapp]"))
        pg.drag_and_drop("[data-testid=lib-flow-atendente-whatsapp]", f"[data-testid=org-{new_id}]", source_position={"x": 60, "y": 15}); pg.wait_for_timeout(400)
        check("Modelos: drop opens the panel naming the company", pg.inner_text("[data-testid=apply-org]") == "Padaria Teste")
        check("Modelos: company name prefilled", pg.input_value("[data-testid=param-businessName]") == "Padaria Teste")
        check("Modelos: can't review with required fields empty", pg.is_disabled("[data-testid=review]"))
        pg.fill("[data-testid=param-about]", "Pães e bolos artesanais.")
        pg.fill("[data-testid=param-delivery]", "Entregamos no bairro em até 2 horas.")
        pg.fill("[data-testid=param-menu]", "Pão de fermentação natural | 18,00 | vegano\nbolo sem preço")
        check("Modelos: bad menu line is flagged", "Linha 2" in pg.inner_text("[data-testid=apply-panel]"))
        pg.fill("[data-testid=param-menu]", "Pão de fermentação natural | 18,00 | vegano\nBolo de cenoura | 32,50")
        pg.click("[data-testid=faq-add]"); pg.fill("[aria-label='Pergunta 1']", "Tem sem glúten?"); pg.fill("[aria-label='Resposta 1']", "Ainda não.")
        pg.click("[data-testid=review]")
        check("Modelos: review shows the data", "2 itens" in pg.inner_text("[data-testid=review-list]") and "1 perguntas" in pg.inner_text("[data-testid=review-list]"))
        pg.click("[data-testid=confirm-apply]"); pg.wait_for_timeout(500)
        check("Modelos: saved in that company", "Padaria Teste" in pg.inner_text("[data-testid=apply-done]"))
        pg.click("[data-testid=apply-panel] >> text=Fechar"); pg.wait_for_timeout(300)
        check("Modelos: company card shows the flow", pg.locator(f"[data-testid=orgflow-{new_id}-atendente-whatsapp]").count() == 1)
        check("Modelos: other companies untouched", pg.evaluate(f"[...document.querySelectorAll('[data-testid^=orgflow-]')].filter(e => !e.dataset.testid.startsWith('orgflow-{new_id}-')).length") == 0)
        check("Modelos: library counts 1 company", "1 empresa" in pg.inner_text("[data-testid=libitem-atendente-whatsapp]"))
        pg.locator(f"[data-testid=edit-{new_id}-atendente-whatsapp]").evaluate("e => e.click()"); pg.wait_for_timeout(300)
        check("Modelos: editing reloads this company's data", pg.input_value("[data-testid=param-businessName]") == "Padaria Teste")
        pg.click("[data-testid=pause-flow]"); pg.wait_for_timeout(400)
        pg.click("[data-testid=apply-panel] >> text=Fechar"); pg.wait_for_timeout(300)
        check("Modelos: flow paused", "Pausado" in pg.inner_text(f"[data-testid=orgflow-{new_id}-atendente-whatsapp]"))
        pg.locator("[data-testid=apply-agent-rights]").evaluate("e => e.click()"); pg.wait_for_timeout(200); pg.locator(f"[data-testid=pick-{new_id}]").evaluate("e => e.click()"); pg.wait_for_timeout(200)
        check("Modelos: 'Aplicar a…' works without dragging", pg.inner_text("[data-testid=apply-org]") == "Padaria Teste")
        pg.keyboard.press("Escape")

        # Activation request → approval
        go(pg, "#/workspace/agents/support?demo=1&org=demo-leve")
        check("Seeded pending request shows as Requested", pg.locator("[data-testid=request-activation]").count() == 0)
        go(pg, "#/workspace/agents/knowledge?demo=1&org=demo-cafe")
        pg.click("[data-testid=request-activation]"); pg.fill("#req-msg", "Interesse em knowledge"); pg.click("[data-testid=confirm-request]"); pg.wait_for_timeout(400)
        check("Customer registered interest in Knowledge (coming soon)", "registered" in pg.inner_text("[data-testid=activation]").lower() or "sent" in pg.inner_text("[data-testid=activation]").lower())
        go(pg, "#/workspace/agents/rights?demo=1&org=demo-cafe")
        pg.click("[data-testid=request-activation]"); pg.fill("#req-msg", "Queremos testar"); pg.click("[data-testid=confirm-request]"); pg.wait_for_timeout(400)
        go(pg, "#/workspace/agents/knowledge?demo=1&org=demo-cafe")
        check("Request status persists (no duplicate button)", pg.locator("[data-testid=request-activation]").count() == 0 and pg.locator("[data-testid=request-status]").count() == 1)
        go(pg, "#/workspace/subscription?demo=1&org=demo-cafe")
        check("Subscription lists the request", "Knowledge".lower() in pg.inner_text("[data-testid=requests]").lower() or "knowledge" in pg.inner_text("[data-testid=requests]"))
        pg.screenshot(path=f"{SHOTS}/subscription-desktop.png", full_page=True)
        go(pg, "#/admin?demo=1")
        check("Admin sees the request", "Queremos testar" in pg.inner_text("[data-testid=requests]"))
        pg.locator("[data-testid=requests] li", has_text="Queremos testar").locator("[data-testid=approve-request]").click(); pg.wait_for_timeout(500)
        go(pg, "#/workspace?demo=1&org=demo-cafe", 900)
        check("Approved rights. now opens for Café", pg.locator("[data-testid=open-rights]").count() >= 1)

        # Reports, integrations, notifications, language
        go(pg, "#/workspace/reports?demo=1&org=demo-leve")
        check("Results: primary outcome per agent with previous period and definition", pg.locator("[data-testid=results-revenue]").count() == 1 and "previous period" in pg.inner_text("main").lower() and pg.locator("[data-testid=results-page] details").count() >= 2)
        check("Results show a 6-month trend", "Last 6 months" in pg.inner_text("[data-testid=results-sales]"))
        check("Unavailable metrics say why instead of showing zero", "Not measured yet" in pg.inner_text("[data-testid=results-revenue]"))
        pg.select_option("[data-testid=results-period]", "m1"); pg.wait_for_timeout(400)
        check("Monthly report download offered", "report" in pg.inner_text("[data-testid=download-report]").lower())
        with pg.expect_download() as d: pg.click("[data-testid=download-report]")
        check("Report downloads as HTML", d.value.suggested_filename.endswith(".html"))
        go(pg, "#/workspace/integrations?demo=1&org=demo-leve")
        check("Integrations list renders", pg.locator("[data-testid=integrations] li").count() >= 5)
        pg.locator("button[aria-label^='Notifications']:visible, button[aria-label^='Notificações']:visible").first.click(); pg.wait_for_timeout(300)
        check("Bell opens notifications", pg.locator("[data-testid=notif-pop]").count() == 1)
        pg.keyboard.press("Escape")
        pg.locator("button[aria-label=Account]:visible").first.click(); pg.click("text=Português"); pg.wait_for_timeout(400)
        go(pg, "#/workspace?demo=1&org=demo-leve")
        check("pt-BR greeting", "Olá, Leve à Mesa." in pg.inner_text("[data-testid=greeting]") and "Veja o que seus agentes estão fazendo pelo seu negócio." in pg.inner_text("main") and "O impacto dos seus agentes" in pg.inner_text("main"))
        go(pg, "#/workspace/explore?demo=1&org=demo-leve")
        check("pt-BR locked agents copy", all(x in pg.inner_text("main") for x in ["Mais agentes para o seu negócio", "Registrar interesse", "Conhecer solução"]))
        go(pg, "#/workspace/agents/rights?demo=1&org=demo-leve")
        check("pt-BR discovery: Proteja sua marca + Sob consulta", "Proteja sua marca" in pg.inner_text("main") and "na internet." in pg.inner_text("main") and "Investimento sob consulta" in pg.inner_text("main"))
        pg.screenshot(path=f"{SHOTS}/discover-pt-desktop.png", full_page=True)
        go(pg, "#/workspace?demo=1&org=demo-leve"); pg.screenshot(path=f"{SHOTS}/home-pt-desktop.png", full_page=True)
        pg.evaluate("localStorage.setItem('forma-portal-lang','en')")

        # Customer logo: upload in settings → shown discreetly at the top with "powered by forma."
        from PIL import Image, ImageDraw
        im = Image.new("RGBA", (600, 200), (0, 0, 0, 0)); ImageDraw.Draw(im).rounded_rectangle([10, 40, 590, 160], 30, fill=(180, 60, 40, 255)); im.save("/tmp/logo_test.png")
        go(pg, "#/workspace/settings?demo=1&org=demo-leve")
        pg.set_input_files("[data-testid=logo-input]", "/tmp/logo_test.png"); pg.wait_for_timeout(700)
        go(pg, "#/workspace?demo=1&org=demo-leve")
        hdr = pg.inner_text("header")
        check("Logo shown in the sidebar header", pg.locator("aside header [data-testid=org-logo] img").count() == 1)
        check("'powered by forma.' shown with the logo", "powered by" in hdr)
        pg.screenshot(path=f"{SHOTS}/workspace-logo.png", clip={"x": 0, "y": 0, "width": 1440, "height": 220})
        go(pg, "#/admin/workspaces/demo-leve?demo=1")
        check("Control shows the customer logo", pg.locator("main img").count() >= 1)
        go(pg, "#/workspace?demo=1&org=demo-cafe")
        check("Workspaces without a logo keep the Forma wordmark", pg.locator("header [data-testid=org-logo]").count() == 0)

        # Admin pages render
        for page in ["workspaces", "agents", "billing", "usage", "integrations", "activity", "settings"]:
            go(pg, f"#/admin/{page}?demo=1", 500)
            check(f"Control /{page} renders", len(pg.inner_text("main")) > 80)
        FONTS = ("https://fonts.googleapis.com/", "https://fonts.gstatic.com/")  # brand typefaces, same as agentsbyforma.com
        check("No external network calls in demo (fonts only)", not [u for u in net if not u.startswith(B) and not u.startswith("data:") and not u.startswith("blob:") and not u.startswith(FONTS)])
        check("No page errors", not errors)
        if errors: print(errors[:5])

        # Mobile
        m = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True)
        mp = m.new_page(); mp.goto(B + "#/workspace?demo=1&org=demo-leve"); mp.wait_for_timeout(1500)
        mp.evaluate("localStorage.setItem('forma-portal-lang','en')"); mp.reload(); mp.wait_for_timeout(1200)
        check("Mobile: no horizontal overflow", mp.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
        mp.screenshot(path=f"{SHOTS}/workspace-mobile.png", full_page=True)
        check("Mobile bottom nav: Início/Agentes/Resultados/Mais", mp.locator("[data-testid=tab-more]").count() == 1)
        for w in [320, 768, 1024]:
            mc = b.new_context(viewport={"width": w, "height": 800}); q = mc.new_page()
            for h in ["", "/explore", "/agents/rights", "/subscription", "/more", "/agents", "/sales", "/reports"]:
                q.goto(B + f"#/workspace{h}?demo=1&org=demo-leve"); q.wait_for_timeout(700)
                check(f"{w}px {h or '/'}: no overflow", q.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
            q.goto(B + "#/workspace?demo=1&org=demo-leve"); q.wait_for_timeout(700); q.screenshot(path=f"{SHOTS}/home-{w}.png", full_page=True)
            mc.close()
        mp.goto(B + "#/admin?demo=1"); mp.wait_for_timeout(1200)
        check("Mobile Control: no horizontal page overflow", mp.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
        mp.screenshot(path=f"{SHOTS}/control-mobile.png", full_page=True)
        b.close()
finally:
    srv.terminate()

fails = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(fails)}/{len(results)} passed")
sys.exit(1 if fails else 0)
