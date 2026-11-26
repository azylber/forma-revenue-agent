"""Local QA for the Forma site (Playwright + Chrome).
- Hero below the header is pixel-identical to the original Human V2 at several sizes/animation phases
- Every page: no JS errors, no horizontal overflow (desktop + mobile), no external network requests
- Each product demo runs end to end on fictional data
- Reduced motion disables artwork animation; dialog opens from every "Request a demo"
usage: python3 scripts/test_site.py [shots_dir]"""
import os, subprocess, sys, time
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else "/tmp/site-shots"
os.makedirs(SHOTS, exist_ok=True)
PORT = 4377
srv = subprocess.Popen([sys.executable, os.path.join(ROOT, "scripts/serve.py"), str(PORT)])
time.sleep(1)
B = f"http://127.0.0.1:{PORT}"
PAGES = ["/", "/products/revenue", "/products/support", "/products/sales", "/products/knowledge", "/products/operations"]
FREEZE = "document.getAnimations().forEach(a=>{a.pause();a.currentTime=%d})"
res, errors, external = [], [], []

def check(name, ok):
    res.append((name, bool(ok)))
    print(("PASS " if ok else "FAIL ") + name)

try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")

        # 1. hero preservation (region between header and end of hero)
        for (w, h) in [(1440, 900), (820, 1180), (390, 844)]:
            for t in (0, 6000):
                imgs = []
                for path in ("/_original/forma-human-v2.html", "/"):
                    pg = b.new_page(viewport={"width": w, "height": h})
                    pg.goto(B + path); pg.wait_for_timeout(200); pg.evaluate(FREEZE % t)
                    box = pg.evaluate("(()=>{const h=document.querySelector('header').getBoundingClientRect(),x=document.querySelector('.hero').getBoundingClientRect();return [Math.ceil(h.bottom), Math.floor(x.bottom)]})()")
                    f = f"{SHOTS}/hero-{w}-{t}-{len(imgs)}.png"
                    pg.screenshot(path=f, clip={"x": 0, "y": box[0], "width": w, "height": box[1] - box[0]}); imgs.append(f); pg.close()
                a, c = Image.open(imgs[0]).convert("RGB"), Image.open(imgs[1]).convert("RGB")
                check(f"hero identical to original @{w}px t={t}ms", a.size == c.size and not ImageChops.difference(a, c).getbbox())

        # 2. every page, desktop + mobile
        for name, vp in [("desk", {"width": 1440, "height": 900}), ("mob", {"width": 390, "height": 844})]:
            ctx = b.new_context(viewport=vp)
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errors.append(str(e)))
            pg.on("request", lambda r: (not r.url.startswith(B)) and external.append(r.url))
            for path in PAGES:
                pg.goto(B + path); pg.wait_for_timeout(500)
                check(f"{name} {path}: no horizontal overflow", not pg.evaluate("document.documentElement.scrollWidth > innerWidth + 1"))
                pg.screenshot(path=f"{SHOTS}/{name}{path.replace('/', '_') or '_home'}.png", full_page=True)
            ctx.close()

        pg = b.new_page(viewport={"width": 1440, "height": 900})
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("request", lambda r: (not r.url.startswith(B)) and external.append(r.url))

        # 3. home: products section, nav, links, statuses
        pg.goto(B + "/"); pg.wait_for_timeout(300)
        check("nav has Products link", pg.locator("header nav a", has_text="Products").count() == 1)
        check("products section copy", "Meet your new workforce." in pg.inner_text("#products") and "Intelligent agents built to deliver real business outcomes." in pg.inner_text("#products"))
        check("five products listed", pg.locator(".pf-row").count() == 5)
        statuses = pg.locator(".pf-row .pf-badge").all_inner_texts()
        check("no product marked Available", "Available" not in statuses and len(statuses) == 5)
        check("platform message (start with one, shared infrastructure)", "Start with one agent." in pg.inner_text("#platform") and "same infrastructure" in pg.inner_text("#platform"))
        hrefs = pg.eval_on_selector_all(".pf-link", "els=>els.map(e=>e.getAttribute('href'))")
        check("product links", hrefs == ["/products/revenue", "/products/support", "/products/sales", "/products/knowledge", "/products/operations"])
        for h in hrefs:
            check(f"{h} responds 200", pg.request.get(B + h).status == 200)
        check("original sections still present", pg.locator("#agents").count() == 1 and pg.locator("#approach").count() == 1)

        # 4. product pages: structure + request a demo opens the existing dialog with product context
        for path in PAGES[1:]:
            pg.goto(B + path); pg.wait_for_timeout(300)
            for sec in ["#capabilities", "#how", "#interface", "#demo", "#request"]:
                if pg.locator(sec).count() != 1: check(f"{path} has {sec}", False)
            check(f"{path}: all sections present", all(pg.locator(s).count() == 1 for s in ["#capabilities", "#how", "#interface", "#demo", "#request"]))
            check(f"{path}: demo labelled fictional", "Fictional data" in pg.inner_text("#demo"))
            pg.locator("#request button.cta").click()
            check(f"{path}: Request a demo opens dialog with product", pg.evaluate("document.querySelector('dialog').open") and pg.input_value("dialog input[name=product]").startswith("Forma "))
            pg.keyboard.press("Escape")

        # 5. demos end to end
        pg.goto(B + "/products/revenue"); pg.wait_for_timeout(300)
        d = pg.locator("[data-demo=revenue]")
        d.get_by_role("button", name="No order in 60+ days").click()
        check("revenue: segment filter", d.locator("tbody tr").count() == 2)
        d.get_by_role("button", name="No order in 30+ days").click()
        d.get_by_role("button", name="Prepare WhatsApp campaign").click(); pg.wait_for_timeout(800)
        check("revenue: excluded non-consented customer", "6 of 7 customers can be contacted" in d.inner_text())
        check("revenue: personalized WhatsApp preview", "Hi Lina!" in d.inner_text())
        d.get_by_role("button", name="Approve (simulated)").click()
        check("revenue: approval is simulated, nothing sent", "Nothing was sent" in d.inner_text())

        pg.goto(B + "/products/support"); pg.wait_for_timeout(300)
        d = pg.locator("[data-demo=support]")
        d.get_by_role("button", name="Can I return a damaged piece?").click(); pg.wait_for_timeout(700)
        check("support: grounded answer with source", "Source: Returns policy" in d.inner_text())
        d.locator("input").fill("Do you sell gift cards?"); d.locator("input").press("Enter"); pg.wait_for_timeout(700)
        check("support: unknown question escalates instead of guessing", "Escalated to human" in d.inner_text())

        pg.goto(B + "/products/sales"); pg.wait_for_timeout(700)
        d = pg.locator("[data-demo=sales]")
        for opt in ["Solar for my business", "Large (300 m²+)", "Within 1 month", "Above $15k"]:
            d.get_by_role("button", name=opt).click(); pg.wait_for_timeout(600)
        pg.wait_for_timeout(500)
        txt = d.inner_text()
        check("sales: lead profile with score and next step", "lead profile" in txt.lower() and "Hot" in txt and "Hand off to sales" in txt)

        pg.goto(B + "/products/knowledge"); pg.wait_for_timeout(300)
        d = pg.locator("[data-demo=knowledge]")
        d.get_by_role("button", name="What is the hotel limit for travel?").click(); pg.wait_for_timeout(700)
        check("knowledge: answer with numbered citations", d.locator(".chat sup").count() >= 2 and "Travel & Expenses Policy" in d.inner_text())
        d.get_by_role("button", name="What are the salary bands?").click(); pg.wait_for_timeout(700)
        check("knowledge: role-based restriction respected", "Access restricted" in d.inner_text())

        pg.goto(B + "/products/operations"); pg.wait_for_timeout(300)
        d = pg.locator("[data-demo=operations]")
        d.get_by_role("button", name="Extract data").click(); pg.wait_for_timeout(3000)
        check("operations: fields extracted", d.locator(".field").count() == 8 and "$1,284.85" in d.inner_text())
        d.get_by_role("button", name="Prepare report").click(); pg.wait_for_timeout(300)
        check("operations: sensitive action waits for approval", "Waiting for human approval" in d.inner_text())
        d.get_by_role("button", name="Approve (simulated)").click()
        check("operations: approval simulated, no payment", "no payment made" in d.inner_text())

        # 6. reduced motion
        ctx = b.new_context(reduced_motion="reduce"); rp = ctx.new_page()
        rp.goto(B + "/"); rp.wait_for_timeout(300)
        check("reduced motion: artwork animation off", rp.evaluate("[...document.querySelectorAll('.fart')].every(e=>getComputedStyle(e).animationName==='none')"))
        check("reduced motion: hero animation off", rp.evaluate("getComputedStyle(document.querySelector('.art')).animationName") == "none")
        ctx.close()
        b.close()
finally:
    srv.terminate()

check("no JS errors", not errors)
check("no external network requests", not external)
if errors: print(errors[:3])
if external: print(external[:3])
failed = [n for n, ok in res if not ok]
print(f"\n{len(res) - len(failed)}/{len(res)} checks passed")
sys.exit(1 if failed else 0)
