"""Visual smoke test: screenshot every route at desktop + mobile and report console errors.
usage: python3 scripts/smoke.py <outdir>"""
import subprocess, sys, time, json, os
from playwright.sync_api import sync_playwright

root = os.path.join(os.path.dirname(__file__), "..", "dist")
out = sys.argv[1] if len(sys.argv) > 1 else "/tmp/shots"
os.makedirs(out, exist_ok=True)
srv = subprocess.Popen(["python3", "-m", "http.server", "8790"], cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
ROUTES = ["", "agente", "campanhas", "clientes", "clientes/segmentos", "clientes/importar", "conversas", "configuracoes/regras", "configuracoes/whatsapp", "onboarding", "agencia"]
errors = {}
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        for name, vp in [("desk", {"width": 1440, "height": 900}), ("mob", {"width": 390, "height": 844})]:
            ctx = b.new_context(viewport=vp)
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errors.setdefault("pageerror", []).append(str(e)[:300]))
            pg.on("console", lambda m: m.type == "error" and errors.setdefault("console", []).append(m.text[:300]))
            pg.goto("http://localhost:8790/#/")
            pg.wait_for_timeout(1200)
            for r in ROUTES:
                pg.goto(f"http://localhost:8790/#/{r}")
                pg.wait_for_timeout(700)
                ow = pg.evaluate("document.documentElement.scrollWidth > innerWidth + 1")
                if ow: errors.setdefault("overflow", []).append(f"{name}:{r}")
                pg.screenshot(path=f"{out}/{name}-{(r or 'home').replace('/', '_')}.png", full_page=(name == "desk"))
            ctx.close()
        b.close()
finally:
    srv.terminate()
print(json.dumps(errors, indent=1, ensure_ascii=False) if errors else "NO ERRORS")
