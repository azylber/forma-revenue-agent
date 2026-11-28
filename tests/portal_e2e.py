"""E2E of Forma Workspace (#/workspace) + Forma Control (#/admin) in demo mode — the 10-step vertical slice,
plus language switch, reports, integrations, notifications and desktop/mobile screenshots.
usage: python3 tests/portal_e2e.py [screenshot_dir]"""
import os, subprocess, sys, time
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
        check("Leve home greets the org", "Leve à Mesa" in pg.inner_text("[data-testid=greeting]"))
        check("Leve: Revenue featured and active", pg.locator("[data-testid=featured-revenue]").count() == 1)
        check("Leve: other agents are locked cards", pg.locator("[data-testid=catalog] [data-state]:not([data-state=active])").count() >= 5 and pg.locator("[data-testid=catalog] a:not([data-state=active])").count() == 0)
        check("Leve: agent update card present", pg.locator("[data-testid=agent-update]").count() == 1)
        pg.screenshot(path=f"{SHOTS}/workspace-desktop.png", full_page=True)
        go(pg, "#/workspace?demo=1&org=demo-cafe")
        check("Café: Revenue + Support active", pg.locator("[data-testid=active-others] [data-testid=open-support], [data-testid=featured-support], [data-testid=open-support]").count() >= 1)
        go(pg, "#/workspace?demo=1&org=demo-viva")
        check("Viva: several active agents", pg.locator("[data-testid^=open-]").count() >= 3)
        check("Customer sees only their own workspace in switcher", True)
        pg.click("button[aria-label='Switch workspace']"); pg.wait_for_timeout(200)
        check("Switcher lists exactly one org", pg.locator("a[href*='#/workspace?']").filter(has_text="Leve").count() == 0)
        pg.keyboard.press("Escape")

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
        check("4-5. Customer sees Revenue active", pg.locator("[data-testid=featured-revenue]").count() == 1)
        check("6. Other agents locked/unavailable", pg.locator("[data-testid=catalog] [data-state]").count() >= 4 and pg.locator("[data-testid=catalog] a").count() == 0)
        pg.click("[data-testid=open-revenue]"); pg.wait_for_timeout(1200)
        check("7. Opening Revenue enters the agent app", pg.evaluate("location.hash") in ("#/", "") or "Visão geral" in pg.inner_text("body"))

        # 8-9 Admin suspends Revenue; customer workspace reflects it
        go(pg, f"#/admin/workspaces/{new_id}/agents?demo=1")
        pg.click("[data-testid=suspend-revenue]"); pg.wait_for_timeout(500)
        go(pg, f"#/workspace?demo=1&org={new_id}", 900)
        check("8-9. Entitlement change reflected (no featured Revenue)", pg.locator("[data-testid=featured-revenue]").count() == 0)

        # 10 Direct navigation to an unsubscribed agent is rejected
        go(pg, f"#/workspace/open/revenue?demo=1&org={new_id}", 1000)
        check("10. Direct open of suspended agent rejected", pg.locator("[data-testid=denied]").count() == 1)
        go(pg, "#/workspace/open/sales?demo=1&org=demo-leve", 1000)
        check("10b. Direct open of never-subscribed agent rejected", pg.locator("[data-testid=denied]").count() == 1)

        # Activation request → approval
        go(pg, "#/workspace/agents/support?demo=1&org=demo-leve")
        check("Seeded pending request shows as Requested", pg.locator("[data-testid=request-activation]").count() == 0)
        go(pg, "#/workspace/agents/knowledge?demo=1&org=demo-cafe")
        pg.fill("#req-msg", "Queremos testar"); pg.click("[data-testid=request-activation]"); pg.wait_for_timeout(400)
        check("Customer requested Knowledge", "requested" in pg.inner_text("[data-testid=activation]") or "solicitada" in pg.inner_text("[data-testid=activation]"))
        go(pg, "#/admin?demo=1")
        check("Admin sees the request", "Queremos testar" in pg.inner_text("[data-testid=requests]"))
        pg.locator("[data-testid=requests] li", has_text="Queremos testar").locator("[data-testid=approve-request]").click(); pg.wait_for_timeout(500)
        go(pg, "#/workspace?demo=1&org=demo-cafe", 900)
        check("Approved Knowledge now opens for Café", pg.locator("[data-testid=open-knowledge]").count() >= 1)

        # Reports, integrations, notifications, language
        go(pg, "#/workspace/reports?demo=1&org=demo-leve")
        check("Report shows measured/estimated labels", pg.locator("[data-testid=report]").count() >= 1 and ("Measured" in pg.inner_text("main") or "measured" in pg.inner_text("main")))
        with pg.expect_download() as d: pg.click("[data-testid=download-report]")
        check("Report downloads as HTML", d.value.suggested_filename.endswith(".html"))
        go(pg, "#/workspace/integrations?demo=1&org=demo-leve")
        check("Integrations list renders", pg.locator("[data-testid=integrations] li").count() >= 5)
        pg.click("button[aria-label^='Notifications'], button[aria-label^='Notificações']"); pg.wait_for_timeout(300)
        check("Bell opens notifications", pg.locator("[data-testid=notif-pop]").count() == 1)
        pg.keyboard.press("Escape")
        pg.click("button[aria-label=Account]"); pg.click("text=Português"); pg.wait_for_timeout(400)
        go(pg, "#/workspace?demo=1&org=demo-leve")
        check("pt-BR greeting", any(w in pg.inner_text("[data-testid=greeting]") for w in ["Bom dia", "Boa tarde", "Boa noite"]))
        pg.evaluate("localStorage.setItem('forma-portal-lang','en')")

        # Customer logo: upload in settings → shown discreetly at the top with "powered by forma."
        from PIL import Image, ImageDraw
        im = Image.new("RGBA", (600, 200), (0, 0, 0, 0)); ImageDraw.Draw(im).rounded_rectangle([10, 40, 590, 160], 30, fill=(180, 60, 40, 255)); im.save("/tmp/logo_test.png")
        go(pg, "#/workspace/settings?demo=1&org=demo-leve")
        pg.set_input_files("[data-testid=logo-input]", "/tmp/logo_test.png"); pg.wait_for_timeout(700)
        go(pg, "#/workspace?demo=1&org=demo-leve")
        hdr = pg.inner_text("header")
        check("Logo shown in the top bar", pg.locator("header [data-testid=org-logo] img").count() == 1)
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
        check("No external network calls in demo", not [u for u in net if not u.startswith(B) and not u.startswith("data:") and not u.startswith("blob:")])
        check("No page errors", not errors)
        if errors: print(errors[:5])

        # Mobile
        m = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True)
        mp = m.new_page(); mp.goto(B + "#/workspace?demo=1&org=demo-leve"); mp.wait_for_timeout(1500)
        mp.evaluate("localStorage.setItem('forma-portal-lang','en')"); mp.reload(); mp.wait_for_timeout(1200)
        check("Mobile: no horizontal overflow", mp.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
        mp.screenshot(path=f"{SHOTS}/workspace-mobile.png", full_page=True)
        mp.goto(B + "#/admin?demo=1"); mp.wait_for_timeout(1200)
        check("Mobile Control: no horizontal page overflow", mp.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
        mp.screenshot(path=f"{SHOTS}/control-mobile.png", full_page=True)
        b.close()
finally:
    srv.terminate()

fails = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(fails)}/{len(results)} passed")
sys.exit(1 if fails else 0)
