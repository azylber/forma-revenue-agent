"""E2E of the customer entrance (signed out #/workspace, #/admin, agent links) and the password flows:
sign in, create account, forgot password, set password after a recovery/invite link. Supabase Auth is mocked.
usage: python3 tests/entrance_e2e.py"""
import base64, json, os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(__file__), "..", "dist")
PORT = 8797
srv = subprocess.Popen(["python3", "-m", "http.server", str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
B = f"http://localhost:{PORT}/"
ok = True

def check(n, c):
    global ok
    print(("PASS " if c else "FAIL ") + n)
    ok &= bool(c)

def jwt(email):
    enc = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")
    return f"{enc({'alg':'HS256'})}.{enc({'email': email, 'exp': 9999999999})}.sig"

try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        for vp, name in [({"width": 390, "height": 844}, "mob"), ({"width": 1366, "height": 900}, "desk")]:
            pg = b.new_page(viewport=vp)
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            calls = {"token": [], "signup": [], "recover": [], "user": []}

            def fulfil(kind, status, body):
                def h(route):
                    calls[kind].append(route.request)
                    s, bd = (status(len(calls[kind])) if callable(status) else status), body
                    route.fulfill(status=s, content_type="application/json", body=json.dumps(bd(len(calls[kind])) if callable(bd) else bd))
                return h
            pg.route("**/auth/v1/token?grant_type=password", fulfil("token", 400, {"error": "invalid_grant", "error_description": "Invalid login credentials"}))
            pg.route("**/auth/v1/signup**", fulfil("signup", 200, {"id": "u1", "email": "pai@seg.com.br"}))
            pg.route("**/auth/v1/recover**", fulfil("recover", lambda n: 200 if n == 1 else 429, lambda n: {} if n == 1 else {"msg": "For security purposes, you can only request this after 42 seconds."}))
            pg.route("**/auth/v1/user", fulfil("user", 200, {"id": "u1"}))

            pg.goto(B); pg.wait_for_timeout(900)
            check(f"{name}: bare address lands on #/workspace", pg.url.endswith("#/workspace"))
            check(f"{name}: entrance shown", pg.locator("[data-testid=entrance]").count() == 1)
            check(f"{name}: 7 locked agents, none clickable", pg.locator("[data-testid^=entrance-card-]").count() == 7 and pg.locator("[data-testid=entrance] main a[href*='open']").count() == 0)
            check(f"{name}: password field present", pg.locator("#entrance-password").count() == 1)
            pg.fill("#entrance-email", "pai@seg.com.br"); pg.fill("#entrance-password", "errada123"); pg.click("[data-testid=sign-in-card] button[type=submit]"); pg.wait_for_timeout(500)
            check(f"{name}: password grant called", len(calls["token"]) == 1 and json.loads(calls["token"][0].post_data)["password"] == "errada123")
            check(f"{name}: wrong password message", "E-mail ou senha incorretos" in pg.locator("[data-testid=login-error]").inner_text())
            pg.screenshot(path=f"/tmp/entrance_{name}.png")
            # create account
            pg.click("text=Criar conta >> nth=0"); pg.wait_for_timeout(200)
            check(f"{name}: create mode", pg.locator("[data-mode=criar]").count() == 1)
            pg.fill("#entrance-email", "pai@seg.com.br"); pg.fill("#entrance-password", "segredo123"); pg.fill("#entrance-password2", "segredo124")
            check(f"{name}: mismatched passwords block submit", pg.locator("[data-testid=sign-in-card] button[type=submit]").is_disabled())
            pg.fill("#entrance-password2", "segredo123"); pg.click("[data-testid=sign-in-card] button[type=submit]"); pg.wait_for_timeout(500)
            check(f"{name}: signup → confirm e-mail", len(calls["signup"]) == 1 and pg.locator("[data-testid=login-sent]").count() == 1)
            pg.click("text=Voltar para entrar"); pg.click("text=Esqueci minha senha"); pg.wait_for_timeout(200)
            pg.fill("#entrance-email", "pai@seg.com.br"); pg.click("[data-testid=sign-in-card] button[type=submit]"); pg.wait_for_timeout(500)
            check(f"{name}: forgot → link sent", len(calls["recover"]) == 1 and "redirect_to=http%3A%2F%2Flocalhost" in calls["recover"][0].url and pg.locator("[data-testid=login-sent]").count() == 1)
            pg.click("text=Voltar para entrar"); pg.click("text=Esqueci minha senha"); pg.fill("#entrance-email", "pai@seg.com.br"); pg.click("[data-testid=sign-in-card] button[type=submit]"); pg.wait_for_timeout(500)
            check(f"{name}: rate limit message in PT", "espere 42 segundos" in pg.locator("[data-testid=login-error]").inner_text())
            check(f"{name}: no overflow", pg.evaluate("document.documentElement.scrollWidth") <= vp["width"])
            # expired link → Control sign-in with notice
            pg.evaluate("localStorage.setItem('forma-return-to','#/admin')")
            pg.goto("about:blank"); pg.goto(B + "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"); pg.wait_for_timeout(1200)
            check(f"{name}: expired link returns to Control sign-in", "#/admin" in pg.url)
            t = pg.locator("[data-testid=login-error]")
            check(f"{name}: expired-link notice shown", t.count() == 1 and "não vale mais" in t.inner_text())
            pg.goto(B + "#/ci/abc"); pg.wait_for_timeout(800)
            check(f"{name}: agent link signed out shows entrance", pg.locator("[data-testid=entrance]").count() == 1)
            # recovery / invite link → set password → back to where they were going
            pg.evaluate("localStorage.setItem('forma-return-to','#/ci/abc')")
            pg.goto("about:blank"); pg.goto(B + f"#access_token={jwt('pai@seg.com.br')}&refresh_token=r1&expires_in=3600&token_type=bearer&type=invite"); pg.wait_for_timeout(1200)
            check(f"{name}: invite link opens set-password", pg.locator("[data-testid=set-password]").count() == 1 and "#/senha" in pg.url)
            check(f"{name}: shows the e-mail", "pai@seg.com.br" in pg.locator("[data-testid=set-password]").inner_text())
            pg.screenshot(path=f"/tmp/setpw_{name}.png")
            pg.goto(B + "#/workspace"); pg.wait_for_timeout(600)
            check(f"{name}: cannot skip set-password", pg.locator("[data-testid=set-password]").count() == 1)
            pg.fill("#new-password", "segredo123"); pg.fill("#new-password2", "segredo123"); pg.click("text=Salvar e continuar"); pg.wait_for_timeout(1500)
            check(f"{name}: PUT /user with password", len(calls["user"]) >= 1 and any(r.method == "PUT" and json.loads(r.post_data)["password"] == "segredo123" for r in calls["user"]))
            check(f"{name}: continues to the agent", "#/ci/abc" in pg.url and pg.locator("[data-testid=set-password]").count() == 0)
            check(f"{name}: no page errors", not errs)
            pg.close()
        b.close()
finally:
    srv.kill()
print("ALL OK" if ok else "SOME FAILED")
sys.exit(0 if ok else 1)
