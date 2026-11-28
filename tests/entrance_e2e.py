import subprocess, time, json, sys
from playwright.sync_api import sync_playwright
import os
ROOT=sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(__file__),"..","dist"); PORT=8797
srv=subprocess.Popen(["python3","-m","http.server",str(PORT)],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
B=f"http://localhost:{PORT}/"
ok=True
def check(n,c):
    global ok; print(("PASS " if c else "FAIL ")+n); ok&=bool(c)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for vp,name in [({"width":390,"height":844},"mob"),({"width":1366,"height":900},"desk")]:
      pg=b.new_page(viewport=vp); errs=[]; pg.on("pageerror",lambda e: errs.append(str(e)))
      calls=[]
      def otp(route):
          calls.append(route.request.url)
          route.fulfill(status=429 if len(calls)>1 else 200, content_type="application/json", body=json.dumps({"code":429,"error_code":"over_email_send_rate_limit","msg":"For security purposes, you can only request this after 42 seconds."} if len(calls)>1 else {}))
      pg.route("**/auth/v1/otp**", otp)
      pg.goto(B); pg.wait_for_timeout(900)
      check(f"{name}: bare address lands on #/workspace", pg.url.endswith("#/workspace"))
      check(f"{name}: entrance shown (not bare login)", pg.locator("[data-testid=entrance]").count()==1)
      check(f"{name}: 7 locked agents", pg.locator("[data-testid^=entrance-card-]").count()==7)
      check(f"{name}: locked cards are not links", pg.locator("[data-testid=entrance] main a[href*='open']").count()==0)
      pg.fill("#entrance-email","pai@seg.com.br"); pg.click("text=Receber link de acesso"); pg.wait_for_timeout(500)
      check(f"{name}: sent state", pg.locator("[data-testid=login-sent]").count()==1)
      check(f"{name}: redirect back to app root", "redirect_to=http%3A%2F%2Flocalhost" in calls[0])
      pg.click("text=Usar outro e-mail ou reenviar"); pg.fill("#entrance-email","pai@seg.com.br"); pg.click("text=Receber link de acesso"); pg.wait_for_timeout(500)
      check(f"{name}: rate limit message in PT", "espere 42 segundos" in pg.locator("[data-testid=login-error]").inner_text())
      pg.screenshot(path=f"/tmp/entrance_{name}.png", full_page=False)
      sw=pg.evaluate("document.documentElement.scrollWidth"); check(f"{name}: no overflow", sw<=vp["width"])
      # expired link
      pg.evaluate("localStorage.setItem('forma-return-to','#/admin')")
      pg.goto("about:blank"); pg.goto(B+"#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"); pg.wait_for_timeout(1200)
      check(f"{name}: expired link returns to Control sign-in", "#/admin" in pg.url)
      t=pg.locator("[data-testid=login-error]")
      check(f"{name}: expired-link notice shown", t.count()==1 and "não vale mais" in t.inner_text())
      pg.screenshot(path=f"/tmp/admin_{name}.png")
      pg.goto(B+"#/ci/abc"); pg.wait_for_timeout(800)
      check(f"{name}: agent link signed out shows entrance", pg.locator("[data-testid=entrance]").count()==1)
      check(f"{name}: no page errors", not errs)
      pg.close()
    b.close()
finally:
  srv.kill()
print("ALL OK" if ok else "SOME FAILED")
