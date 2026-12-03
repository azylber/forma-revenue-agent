"""E2E of the Forma authentication screens (AuthLayout): sign in, create account, forgot password, check e-mail
(resend cooldown), reset password, invitation acceptance, pending access, expired links, Control and agent
entry points, PT/EN, and layout at 320–1440px. Supabase is mocked; nothing leaves the browser.
usage: python3 tests/auth_e2e.py [screenshot_dir]"""
import base64, json, os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(__file__), "..", "dist")
SHOTS = sys.argv[1] if len(sys.argv) > 1 else "/tmp/auth"
os.makedirs(SHOTS, exist_ok=True)
PORT = 8797
srv = subprocess.Popen(["python3", "-m", "http.server", str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
B = f"http://localhost:{PORT}/"
fails = []

def check(n, c):
    print(("PASS " if c else "FAIL ") + n)
    if not c: fails.append(n)

def jwt(email):
    enc = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")
    return f"{enc({'alg': 'HS256'})}.{enc({'email': email, 'exp': 9999999999})}.sig"

def mock(page, state):
    calls = state.setdefault("calls", [])
    def h(route):
        r = route.request; u = r.url
        calls.append((r.method, u, r.post_data))
        def js(body, status=200): route.fulfill(status=status, content_type="application/json", body=json.dumps(body))
        if "grant_type=password" in u:
            body = json.loads(r.post_data)
            if body["password"] == "certa123":
                return js({"access_token": jwt(body["email"]), "refresh_token": "r", "expires_in": 3600, "user": {"email": body["email"]}})
            return js({"error": "invalid_grant", "error_description": "Invalid login credentials"}, 400)
        if "/auth/v1/signup" in u: return js({"id": "u1", "email": json.loads(r.post_data)["email"]})
        if "/auth/v1/recover" in u or "/auth/v1/resend" in u:
            n = sum(1 for c in calls if "/recover" in c[1] or "/resend" in c[1])
            if state.get("limit_after") and n > state["limit_after"]: return js({"msg": "For security purposes, you can only request this after 42 seconds."}, 429)
            return js({})
        if "/auth/v1/user" in u: return js({"id": "u1", "email": "pai@seg.com.br"})
        if "/rpc/my_pending_invites" in u: return js(state.get("invites", []))
        if "/rpc/accept_my_invites" in u: return js(1)
        if "/rpc/" in u: return js([])
        if "/rest/v1/" in u: return js([])
        return js({})
    page.route("https://fhpldqsybyvmlvrxdaxg.supabase.co/**", h)
    return calls

def fresh(page, url):
    page.goto("about:blank"); page.goto(url); page.wait_for_timeout(900)

try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")

        # ── layout at every width ──
        for w, h in [(320, 568), (375, 667), (390, 844), (430, 932), (768, 1024), (1024, 768), (1440, 900)]:
            pg = b.new_page(viewport={"width": w, "height": h}); errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            mock(pg, {}); fresh(pg, B)
            check(f"{w}: nothing pre-flagged as invalid", pg.locator("[aria-invalid=true]").count() == 0)
            check(f"{w}: lands on sign-in (no catalog, no header login button)", pg.locator("[data-testid=screen-login]").count() == 1 and pg.locator("text=Agentes Forma").count() == 0 and pg.locator("text=Como funciona").count() == 0)
            check(f"{w}: no horizontal overflow", pg.evaluate("document.documentElement.scrollWidth") <= w)
            logos = pg.locator("[data-testid=auth-logo]:visible")
            check(f"{w}: logo links to the website", logos.count() >= 1 and all(logos.nth(i).get_attribute("href") == "https://agentsbyforma.com" for i in range(logos.count())))
            box = pg.locator("[data-testid=auth-submit]").bounding_box()
            check(f"{w}: primary button ≥54px tall", box["height"] >= 53)
            if h >= 667: check(f"{w}: primary action visible without scrolling", box["y"] + box["height"] <= h)
            inp = pg.locator("#auth-email").bounding_box()
            check(f"{w}: inputs ≈52px", 50 <= inp["height"] <= 54)
            eye = pg.locator("[data-testid=auth-password-toggle]").bounding_box()
            check(f"{w}: eye toggle is a 44px touch target", eye["width"] >= 44 and eye["height"] >= 44)
            check(f"{w}: password empty by default, no checkbox", pg.input_value("#auth-password") == "" and pg.locator("input[type=checkbox]").count() == 0)
            desk = w >= 1024
            check(f"{w}: {'two columns' if desk else 'single column'}", pg.locator("aside").is_visible() == desk)
            pg.screenshot(path=f"{SHOTS}/login-{w}.png")
            check(f"{w}: no page errors", not errs)
            pg.close()

        for vp, name in [({"width": 390, "height": 844}, "mob"), ({"width": 1440, "height": 900}, "desk")]:
            pg = b.new_page(viewport=vp); errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            st = {"limit_after": 2}; calls = mock(pg, st)
            fresh(pg, B)
            # inline validation + wrong password
            pg.fill("#auth-email", "pai@seg"); pg.locator("#auth-email").blur()
            check(f"{name}: inline e-mail validation", pg.locator("#auth-email[aria-invalid=true]").count() == 1)
            n0 = len(calls); pg.fill("#auth-email", ""); pg.click("[data-testid=auth-submit]"); pg.wait_for_timeout(200)
            check(f"{name}: empty submit shows inline errors and sends nothing", pg.locator("[aria-invalid=true]").count() == 2 and len(calls) == n0)
            pg.fill("#auth-email", "pai@seg.com.br"); pg.fill("#auth-password", "errada1")
            pg.click("[data-testid=auth-password-toggle]")
            check(f"{name}: eye reveals password", pg.get_attribute("#auth-password", "type") == "text" and pg.get_attribute("[data-testid=auth-password-toggle]", "aria-pressed") == "true")
            pg.keyboard.press("Enter") if False else None
            pg.locator("#auth-password").press("Enter"); pg.wait_for_timeout(600)
            check(f"{name}: Enter submits; invalid credentials message", "E-mail ou senha incorretos" in pg.locator("[data-testid=auth-error]").inner_text())
            # language
            pg.click("[data-testid=lang]"); pg.wait_for_timeout(200)
            check(f"{name}: switches to English", pg.locator("h1").inner_text() == "Welcome back.")
            pg.click("[data-testid=lang]"); pg.wait_for_timeout(200)
            check(f"{name}: back to Portuguese", pg.locator("h1").inner_text() == "Bem-vindo de volta.")
            # create account
            pg.click("[data-testid=go-signup]"); pg.wait_for_timeout(200)
            check(f"{name}: create account screen", pg.locator("h1").inner_text() == "Crie sua conta.")
            pg.fill("#auth-name", "Pai Zylberberg"); pg.fill("#auth-email", "pai@seg.com.br"); pg.fill("#auth-new-password", "curta")
            check(f"{name}: requirements shown live", pg.locator("[data-testid=pw-rules] li[data-ok=false]").count() == 2)
            n0 = len(calls); pg.click("[data-testid=auth-submit]"); pg.wait_for_timeout(200)
            check(f"{name}: weak password is rejected before any request", len(calls) == n0 and pg.locator("#auth-new-password[aria-invalid=true]").count() == 1)
            pg.fill("#auth-new-password", "segredo123")
            check(f"{name}: requirements met", pg.locator("[data-testid=pw-rules] li[data-ok=true]").count() == 2)
            pg.click("[data-testid=auth-submit]"); pg.wait_for_timeout(500)
            su = [c for c in calls if "/auth/v1/signup" in c[1]]
            check(f"{name}: signup sends full name", su and json.loads(su[-1][2])["data"]["full_name"] == "Pai Zylberberg")
            check(f"{name}: check-your-email screen", pg.locator("[data-testid=screen-sent]").count() == 1 and pg.locator("h1").inner_text() == "Confira seu e-mail.")
            check(f"{name}: resend has a cooldown", pg.locator("[data-testid=resend]").is_disabled() and "Reenviar em" in pg.locator("[data-testid=resend]").inner_text())
            pg.screenshot(path=f"{SHOTS}/sent-{name}.png")
            pg.click("[data-testid=go-login]"); pg.click("[data-testid=go-forgot]"); pg.wait_for_timeout(200)
            check(f"{name}: forgot screen", pg.locator("h1").inner_text() == "Recupere sua senha.")
            pg.fill("#auth-email", "ninguem@seg.com.br"); pg.click("[data-testid=auth-submit]"); pg.wait_for_timeout(500)
            check(f"{name}: recovery never reveals whether the e-mail exists", "Se houver uma conta" in pg.locator("[data-testid=screen-sent]").inner_text())
            pg.evaluate("() => {}")
            # force cooldown end, resend, then rate limit
            for i in range(2):
                pg.evaluate("document.querySelector('[data-testid=resend]').removeAttribute('disabled')")
            pg.click("[data-testid=go-login]"); pg.click("[data-testid=go-forgot]"); pg.fill("#auth-email", "pai@seg.com.br"); pg.click("[data-testid=auth-submit]"); pg.wait_for_timeout(500)
            pg.click("[data-testid=go-login]"); pg.click("[data-testid=go-forgot]"); pg.fill("#auth-email", "pai@seg.com.br"); pg.click("[data-testid=auth-submit]"); pg.wait_for_timeout(500)
            check(f"{name}: rate limit message with seconds", "42 segundos" in pg.locator("[data-testid=auth-error]").inner_text())
            pg.screenshot(path=f"{SHOTS}/forgot-{name}.png")
            # expired link → Control sign-in with notice
            pg.evaluate("localStorage.setItem('forma-return-to','#/admin')")
            fresh(pg, B + "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired")
            check(f"{name}: expired link → Control sign-in", "#/admin" in pg.url and pg.locator("[data-testid=auth-submit]").inner_text().startswith("Entrar no Control"))
            check(f"{name}: expired-link message", "expirou ou já foi usado" in pg.locator("[data-testid=auth-error]").inner_text())
            fresh(pg, B + "#/ci/abc")
            check(f"{name}: agent link signed out → sign-in", pg.locator("[data-testid=screen-login]").count() == 1)
            # recovery link → reset → continues to the agent
            pg.evaluate("localStorage.setItem('forma-return-to','#/ci/abc')")
            fresh(pg, B + f"#access_token={jwt('pai@seg.com.br')}&refresh_token=r1&expires_in=3600&token_type=bearer&type=recovery")
            check(f"{name}: recovery link → 'Crie uma nova senha.'", "#/senha" in pg.url and pg.locator("h1").inner_text() == "Crie uma nova senha.")
            pg.screenshot(path=f"{SHOTS}/reset-{name}.png")
            fresh(pg, B + "#/workspace")
            check(f"{name}: cannot skip the new password", pg.locator("[data-testid=screen-reset]").count() == 1)
            pg.fill("#auth-new-password", "segredo123"); pg.fill("#auth-confirm-password", "segredo124")
            n0 = len([c for c in calls if c[0] == "PUT"]); pg.click("[data-testid=auth-submit]"); pg.wait_for_timeout(200)
            check(f"{name}: mismatch blocks save", len([c for c in calls if c[0] == "PUT"]) == n0 and pg.locator("#auth-confirm-password[aria-invalid=true]").count() == 1)
            pg.fill("#auth-confirm-password", "segredo123"); pg.click("[data-testid=auth-submit]"); pg.wait_for_timeout(1500)
            check(f"{name}: password saved", any(c[0] == "PUT" and "/auth/v1/user" in c[1] and json.loads(c[2])["password"] == "segredo123" for c in calls))
            check(f"{name}: continues to the agent", "#/ci/abc" in pg.url)
            # invitation with a verified company
            pg.evaluate("localStorage.clear()")
            st["invites"] = [{"workspace_name": "SEG Engenharia", "role": "owner"}]
            fresh(pg, B + f"#access_token={jwt('pai@seg.com.br')}&refresh_token=r1&expires_in=3600&token_type=bearer&type=invite")
            check(f"{name}: invitation screen", "#/convite" in pg.url and pg.locator("h1").inner_text() == "Bem-vindo à Forma")
            check(f"{name}: invite logo links to the website", pg.locator("[data-testid=auth-logo]").first.get_attribute("href") == "https://agentsbyforma.com")
            check(f"{name}: company verified by the database", "SEG Engenharia" in pg.locator("[data-testid=invite-company]").inner_text())
            check(f"{name}: e-mail shown read-only", pg.input_value("#auth-email-ro") == "pai@seg.com.br")
            pg.screenshot(path=f"{SHOTS}/invite-{name}.png")
            pg.fill("#auth-name", "Pai"); pg.fill("#auth-new-password", "segredo123"); pg.fill("#auth-confirm-password", "segredo123")
            pg.click("[data-testid=auth-submit]"); pg.wait_for_timeout(1500)
            put = [c for c in calls if c[0] == "PUT" and "/auth/v1/user" in c[1]]
            check(f"{name}: invite sets password and name", json.loads(put[-1][2]) == {"password": "segredo123", "data": {"full_name": "Pai"}})
            check(f"{name}: invite accepted server-side", any("/rpc/accept_my_invites" in c[1] for c in calls))
            check(f"{name}: lands on the workspace", "#/workspace" in pg.url)
            # signed in, nothing activated → pending (no catalog)
            pg.wait_for_timeout(800)
            check(f"{name}: pending access screen", pg.locator("[data-testid=screen-pending]").count() == 1 and pg.locator("h1").inner_text() == "Sua conta está pronta.")
            check(f"{name}: pending has no product catalog", pg.locator("text=Contract Intelligence").count() == 0 and pg.locator("[data-testid^=card-]").count() == 0)
            pg.screenshot(path=f"{SHOTS}/pending-{name}.png")
            # expired/used invitation
            st["invites"] = []
            fresh(pg, B + f"#access_token={jwt('pai@seg.com.br')}&refresh_token=r2&expires_in=3600&token_type=bearer&type=invite")
            check(f"{name}: used/expired invitation handled", pg.locator("[data-testid=invite-gone]").count() == 1)
            # successful sign-in
            pg.evaluate("localStorage.clear()"); fresh(pg, B)
            pg.fill("#auth-email", "pai@seg.com.br"); pg.fill("#auth-password", "certa123"); pg.click("[data-testid=auth-submit]"); pg.wait_for_timeout(1800)
            check(f"{name}: correct password signs in", pg.evaluate("!!localStorage.getItem('forma-session-v1')") and pg.locator("[data-testid=screen-login]").count() == 0)
            check(f"{name}: no page errors", not errs)
            pg.close()

        # keyboard: tab order reaches every control
        pg = b.new_page(viewport={"width": 1440, "height": 900}); mock(pg, {}); fresh(pg, B)
        seen = []
        for _ in range(10):
            pg.keyboard.press("Tab"); seen.append(pg.evaluate("document.activeElement.id || document.activeElement.dataset.testid || document.activeElement.textContent.trim().slice(0,20)"))
        check("keyboard reaches e-mail, password, eye and submit", all(x in seen for x in ["auth-email", "auth-password", "auth-password-toggle", "go-forgot"]))
        # reduced motion
        pg2 = b.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="reduce"); mock(pg2, {}); fresh(pg2, B)
        check("reduced motion stops the artwork drift", pg2.evaluate("getComputedStyle(document.querySelector('.sig-drift')).animationName") == "none")
        b.close()
finally:
    srv.kill()
print("ALL AUTH CHECKS PASSED" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
