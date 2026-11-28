"""Local QA for the Forma website (Playwright + Chrome).
usage: python3 scripts/test_site.py [shots_dir]"""
import os, re, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else "/tmp/site-shots"
os.makedirs(SHOTS, exist_ok=True)
PORT = 4377
srv = subprocess.Popen([sys.executable, os.path.join(ROOT, "scripts/serve.py"), str(PORT)])
time.sleep(1)
B = f"http://127.0.0.1:{PORT}"
PRODUCTS = ["revenue", "support", "sales", "knowledge", "operations"]
SPECIALIZED = ["rights", "contract-intelligence"]
PAGES = ["/", "/about"] + [f"/products/{p}" for p in PRODUCTS + SPECIALIZED]
res, errors, external = [], [], []

def check(name, ok):
    res.append((name, bool(ok)))
    print(("PASS " if ok else "FAIL ") + name)

try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
        pg.on("request", lambda r: r.url.startswith("http") and not r.url.startswith(B) and external.append(r.url))

        # ── Homepage
        pg.goto(B + "/"); pg.wait_for_timeout(600)
        orig = open(os.path.join(ROOT, "_original/forma-human-v2.html")).read()
        paths_orig = re.findall(r'<path d="([^"]+)"', re.search(r'<svg viewBox="0 0 800 600".*?</svg>', orig, re.S).group(0))
        paths_now = pg.eval_on_selector_all(".hero-art svg path", "els => els.map(e => e.getAttribute('d'))")
        check("hero keeps the original Human V2 line geometry", paths_now == paths_orig and len(paths_now) > 10)
        anim = pg.evaluate("getComputedStyle(document.querySelector('.hero-art .art')).animationName")
        check("hero keeps the original drift animation", anim == "drift")
        check("hero copy", pg.locator("h1").inner_text().replace("\n", " ") == "Make work more human." and pg.get_by_text("Intelligent agents. Real work. Better business.").is_visible())
        check("hero CTA leads to the agents", pg.get_by_role("link", name=re.compile("Meet your workforce")).get_attribute("href") == "#products")
        check("four main sections", pg.locator("main > section").count() == 4)
        feat = pg.locator("a.feature")
        check("Revenue featured full-width above the other four", feat.count() == 1 and feat.bounding_box()["width"] > 1100 and feat.bounding_box()["y"] < pg.locator(".grid4").bounding_box()["y"])
        check("featured card links to Revenue", feat.get_attribute("href") == "/products/revenue")
        pg.wait_for_timeout(2500)
        check("featured mini demo labelled illustrative", "illustrative product preview" in feat.inner_text().lower() and "248 customers" in feat.inner_text())
        cards = pg.locator(".grid4 a.card")
        check("2-column grid of six compact cards (incl. Rights and Contract Intelligence)", cards.count() == 6 and len({round(cards.nth(i).bounding_box()["x"]) for i in range(6)}) == 2)
        for name, tag in [("Support", "Always available. Always helpful."), ("Sales", "Turn conversations into customers."), ("Knowledge", "Your company’s knowledge, unlocked."), ("Operations", "Less busywork. More impact.")]:
            c = pg.locator(".grid4 a.card", has_text=name)
            check(f"card {name}: tagline, art, In development", tag in c.inner_text() and c.locator("svg.sig").count() == 1 and "in development" in c.inner_text().lower())
        check("Revenue marked Early access only", feat.get_by_text(re.compile("Early access", re.I)).count() >= 1 and pg.get_by_text("Available", exact=True).count() == 0)
        pg.locator("#platform").scroll_into_view_if_needed(); pg.wait_for_timeout(3800)
        check("platform network: Forma + five agents", pg.locator(".net .node").count() == 5 and pg.locator(".net-core").count() == 1)
        check("platform copy", pg.get_by_text("One agent. Or an entire workforce.").is_visible() and pg.get_by_text("Built around your business. Designed to grow with you.").is_visible())
        check("contact section", pg.get_by_text("Let’s get to work.").first.is_visible() and pg.get_by_text("Tell us what you’d like to automate.").first.is_visible())
        check("old Capabilities section removed", pg.get_by_text("Work, reimagined.").count() == 0)
        pg.screenshot(path=f"{SHOTS}/home.png", full_page=True)

        # Navigation
        pg.get_by_role("button", name="Products").click(); pg.wait_for_timeout(250)
        dd = pg.locator("#products-menu")
        check("Products dropdown: five agents + two specialized products", dd.is_visible() and dd.locator("a").count() == 7)
        check("dropdown aria-expanded", pg.get_by_role("button", name="Products").get_attribute("aria-expanded") == "true")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(250)
        check("Escape closes dropdown", not dd.is_visible())
        check("About link", pg.get_by_role("link", name="About", exact=True).first.get_attribute("href") == "/about")
        pg.locator(".site-head").get_by_role("button", name=re.compile("Let’s talk")).click(); pg.wait_for_timeout(250)
        dlg = pg.locator("dialog#contact")
        check("Let’s talk opens the contact dialog", dlg.is_visible())
        dlg.get_by_label("Name").fill("Test"); dlg.get_by_label("Work email").fill("t@example.com"); dlg.get_by_label(re.compile("automate")).fill("Hello")
        dlg.get_by_role("button", name=re.compile("Send")).click(); pg.wait_for_timeout(200)
        check("contact form keeps demo behaviour (nothing sent)", "Demo only" in dlg.locator("#contact-note").inner_text())
        pg.keyboard.press("Escape")

        # ── Product pages
        for pid in PRODUCTS:
            pg.goto(B + f"/products/{pid}"); pg.wait_for_timeout(500)
            name = pid.capitalize()
            check(f"{pid}: four main sections max", pg.locator("main > section").count() <= 4)
            demo = pg.locator("#demo")
            box = demo.bounding_box()
            check(f"{pid}: demo visible on load (above the fold)", box["y"] < 900 and demo.is_visible())
            check(f"{pid}: name + status", pg.locator(".p-name").inner_text() == f"{name}." and pg.locator(".badge").inner_text().lower() == ("early access" if pid == "revenue" else "in development"))
            check(f"{pid}: three benefits", pg.locator(".benefits li").count() == 3)
            check(f"{pid}: compact workflow 3–4 steps", 3 <= pg.locator(".wf-steps li").count() <= 4)
            pg.wait_for_timeout(int(demo.get_attribute("data-duration")) + 700)
            check(f"{pid}: demo completes its sequence", "is-playing" not in (demo.get_attribute("class") or ""))
            pg.evaluate("window.scrollTo(0, 2000)"); pg.wait_for_timeout(300)
            pg.get_by_role("link", name="See it in action").click(); pg.wait_for_timeout(700)
            check(f"{pid}: See it in action restarts and focuses the demo", "is-playing" in demo.get_attribute("class") and demo.bounding_box()["y"] > -10)
            acts = demo.locator("[data-action]")
            if acts.count():
                pg.wait_for_timeout(int(demo.get_attribute("data-duration")) + 500)
                acts.first.click(); pg.wait_for_timeout(150)
                check(f"{pid}: demo action is interactive and sends nothing", re.search("demo|nothing", acts.first.inner_text(), re.I))
            demo.locator("[data-replay]").click(); pg.wait_for_timeout(200)
            check(f"{pid}: replay works", "is-playing" in demo.get_attribute("class"))
            pg.locator(".p-actions [data-contact]").click(); pg.wait_for_timeout(200)
            check(f"{pid}: early-access CTA opens dialog with product", pg.locator("dialog#contact").is_visible() and pg.locator("dialog#contact input[name=product]").input_value() == name)
            pg.keyboard.press("Escape")
            check(f"{pid}: fictional-data label", demo.get_by_text(re.compile("fictional", re.I)).count() >= 1)
            pg.wait_for_timeout(int(demo.get_attribute("data-duration")) + 500)
            pg.screenshot(path=f"{SHOTS}/{pid}.png", full_page=True)
        pg.goto(B + "/products/revenue")
        t = pg.locator("#demo").inner_text()
        for k in ["248", "BACK15", "15%", "Estimated sending cost", "Tomorrow, 10:00 AM", "Review campaign", "bulk campaign", "approval"]:
            check(f"revenue demo shows {k}", k in t)
        check("revenue copy", pg.get_by_text("Ready to grow your revenue?").is_visible())

        # ── Reduced motion: still, readable final state
        rm = b.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce").new_page()
        for pid in PRODUCTS:
            rm.goto(B + f"/products/{pid}"); rm.wait_for_timeout(300)
            hidden = rm.evaluate("[...document.querySelectorAll('#demo [data-at]')].filter(e => getComputedStyle(e).opacity === '0').length")
            check(f"{pid}: reduced motion shows the complete demo", hidden == 0)
        rm.goto(B + "/"); rm.wait_for_timeout(300)
        check("reduced motion stops the hero animation", rm.evaluate("getComputedStyle(document.querySelector('.hero-art .art')).animationName") == "none")
        rm.close()

        # ── Mobile 375 / 390 / 430
        for w in (375, 390, 430):
            m = b.new_context(viewport={"width": w, "height": 844}, device_scale_factor=2).new_page()
            m.on("pageerror", lambda e: errors.append(f"{w}: {e}"))
            for path in PAGES:
                m.goto(B + path); m.wait_for_timeout(350)
                check(f"{w}px {path}: no horizontal scroll", m.evaluate("document.documentElement.scrollWidth <= innerWidth"))
                small = m.evaluate("[...document.querySelectorAll('main p, main b, main span, main a, main button')].filter(e => e.offsetParent && e.textContent.trim() && parseFloat(getComputedStyle(e).fontSize) < 10.5).length")
                check(f"{w}px {path}: no tiny text", small == 0)
                if path.startswith("/products"):
                    demo_sel = "[data-preview]" if path.split("/")[-1] in SPECIALIZED else "#demo"
                    check(f"{w}px {path}: headline and demo near the top", m.locator(demo_sel).bounding_box()["y"] < (900 if demo_sel != "#demo" else 700))
                    bt = m.locator(".p-actions .btn").first
                    check(f"{w}px {path}: CTA fully visible", bt.evaluate("e => e.scrollWidth <= e.clientWidth + 1"))
            m.goto(B + "/"); m.wait_for_timeout(300)
            check(f"{w}px: Revenue featured before compact grid", m.locator("a.feature").bounding_box()["y"] < m.locator(".grid4").bounding_box()["y"])
            m.get_by_role("button", name="Products").click(); m.wait_for_timeout(250)
            check(f"{w}px: Products menu usable", m.locator("#products-menu").is_visible() and m.locator("#products-menu").bounding_box()["width"] <= w)
            if w == 390:
                m.keyboard.press("Escape"); m.screenshot(path=f"{SHOTS}/home-390.png", full_page=True)
                m.goto(B + "/products/revenue"); m.wait_for_timeout(11000); m.screenshot(path=f"{SHOTS}/revenue-390.png", full_page=True)
            m.close()

        # ── SEO
        for path in PAGES:
            pg.goto(B + path)
            check(f"{path}: title, description, canonical, og", pg.title() and pg.locator("meta[name=description]").get_attribute("content") and pg.locator("link[rel=canonical]").count() == 1 and pg.locator("meta[property='og:title']").count() == 1)
            check(f"{path}: one h1", pg.locator("h1").count() == 1)
        b.close()
finally:
    srv.terminate()

check("no JS errors", not errors)
check("no external network requests", not external)
if errors: print(errors[:5])
if external: print(external[:5])
failed = [n for n, ok in res if not ok]
print(f"\n{len(res) - len(failed)}/{len(res)} checks passed")
sys.exit(1 if failed else 0)
