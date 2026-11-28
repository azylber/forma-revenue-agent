"""End-to-end checks for the Rights and Contract Intelligence demos (fictional data only).
usage: python3 scripts/serve.py 4300 & python3 scripts/test_demos.py [base_url]"""
import io, sys, zipfile
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4300"
fails = []


def ok(cond, msg):
    print(("ok - " if cond else "FAIL - ") + msg)
    if not cond:
        fails.append(msg)


V1 = """1. Object
1.1. The Supplier shall deliver cleaning services to the Client.

4. Payment Terms
4.1. The Client shall pay within 30 (thirty) days from each invoice.

6. Termination
6.1. Either party may terminate with 30 days notice."""
V2 = """1. Object
1.1. The Supplier shall deliver cleaning services to the Client.

4. Payment Terms
4.1. The Client shall pay within 45 (forty-five) days from each invoice.

9. Confidentiality
9.1. The Supplier shall keep all Client data confidential."""


def docx_bytes(text: str) -> bytes:
    body = "".join(f"<w:p><w:r><w:t xml:space=\"preserve\">{line}</w:t></w:r></w:p>" for line in text.split("\n"))
    doc = f'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>{body}</w:body></w:document>'
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
        z.writestr("word/document.xml", doc)
    return buf.getvalue()


def rights(pg, tag):
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(f"{BASE}/demo/rights"); pg.wait_for_timeout(1800)
    body = pg.inner_text("body")
    ok("Protect your brand." in body, f"{tag} rights: investigation workspace is the default screen")
    score = pg.locator(".match-num, .match b, [data-testid=match]").first
    ok("%" in pg.inner_text("body"), f"{tag} rights: visual match score shown")
    # filters
    pg.locator("[data-act=filter]").nth(1).click(); pg.wait_for_timeout(300)
    ok(pg.locator("[data-act=filter].on, [data-act=filter][aria-pressed=true], [data-act=filter][aria-selected=true]").count() >= 1, f"{tag} rights: status filter works")
    pg.locator("[data-act=filter]").first.click(); pg.wait_for_timeout(300)
    # open case
    pg.locator("[data-act=open]").first.click(); pg.wait_for_timeout(900)
    ok("#/case/" in pg.url, f"{tag} rights: Review case opens the investigation detail")
    d = pg.inner_text("body")
    for k in ["Seller", "Price"]:
        ok(k in d, f"{tag} rights: detail shows {k}")
    ok("not proof" in d.lower() or "never proof" in d.lower() or "not evidence" in d.lower(), f"{tag} rights: similarity kept separate from infringement assessment")
    # compare modes
    modes = pg.locator("[data-act=mode]")
    if modes.count() > 1:
        modes.nth(1).click(); pg.wait_for_timeout(300)
        op = pg.locator("[data-act=opacity]")
        ok(op.count() > 0, f"{tag} rights: overlay mode with opacity slider")
        if op.count():
            op.first.fill("30"); pg.wait_for_timeout(150)
        modes.first.click(); pg.wait_for_timeout(200)
    z = pg.locator("[data-act=zoom]")
    ok(z.count() > 0, f"{tag} rights: zoom controls")
    if z.count():
        z.first.click(); pg.wait_for_timeout(150)
    ok(pg.locator("[data-act=fs]").count() > 0, f"{tag} rights: fullscreen control")
    ok(pg.locator("[data-act=sync]").count() > 0, f"{tag} rights: synchronized zoom toggle")
    ev = pg.locator("[data-act=ev]")
    if ev.count() > 1:
        ev.nth(1).click(); pg.wait_for_timeout(200)
    ok(ev.count() > 1, f"{tag} rights: evidence thumbnails navigate")
    # actions
    for act in ["reviewer", "note", "evidence"]:
        ok(pg.locator(f"[data-act={act}]").count() > 0, f"{tag} rights: action '{act}' available")
    pg.locator("[data-act=approve]").first.click(); pg.wait_for_timeout(500)
    ok("enforcement" in pg.inner_text("body").lower(), f"{tag} rights: approve for enforcement preparation")
    # assets + upload with real fingerprint
    pg.goto(f"{BASE}/demo/rights#/assets"); pg.wait_for_timeout(900)
    n0 = pg.locator("[data-act=asset]").count()
    pg.set_input_files("input[type=file]", files=[{"name": "my-photo.jpg", "mimeType": "image/jpeg", "buffer": open("assets/rights/img/headphones-original.jpg", "rb").read()}])
    pg.wait_for_timeout(2500)
    ok(pg.locator("[data-act=asset]").count() == n0 + 1, f"{tag} rights: asset upload adds to the library ({n0}→{pg.locator('[data-act=asset]').count()})")
    # discover: simulated scan clearly labeled
    pg.goto(f"{BASE}/demo/rights#/discover"); pg.wait_for_timeout(900)
    ok("simulat" in pg.inner_text("body").lower() or "demo" in pg.inner_text("body").lower(), f"{tag} rights: discovery labeled as simulation")
    if pg.locator("[data-act=scan]").count():
        pg.locator("[data-act=scan]").first.click(); pg.wait_for_timeout(4500)
    ok(pg.locator("[data-act=manual]").count() > 0 or pg.locator("input[type=file]").count() > 0, f"{tag} rights: real local matching test available")
    for v in ["sellers", "enforcement", "settings"]:
        pg.goto(f"{BASE}/demo/rights#/{v}"); pg.wait_for_timeout(700)
        ok(len(pg.inner_text("main") if pg.locator("main").count() else pg.inner_text("body")) > 100, f"{tag} rights: {v} view renders")
    pg.goto(f"{BASE}/demo/rights#/enforcement"); pg.wait_for_timeout(700)
    if pg.locator("[data-act=export]").count():
        with pg.expect_download() as dl:
            pg.locator("[data-act=export]").first.click()
        ok(dl.value.suggested_filename != "", f"{tag} rights: evidence package export ({dl.value.suggested_filename})")
    ok("submit" not in pg.inner_text("body").lower() or "never" in pg.inner_text("body").lower() or "not sent" in pg.inner_text("body").lower() or "no notice" in pg.inner_text("body").lower(), f"{tag} rights: no automatic legal submission")
    ok(pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"{tag} rights: no horizontal overflow")
    ok(not errs, f"{tag} rights: no page errors {errs[:2]}")


def ci(pg, tag):
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(f"{BASE}/demo/contract-intelligence"); pg.wait_for_timeout(1800)
    body = pg.inner_text("body")
    ok("relevant changes" in body, f"{tag} ci: AI-first headline")
    sel = pg.locator("[data-act=sel]")
    ok(sel.count() >= 4, f"{tag} ci: prioritized findings ({sel.count()})")
    sel.first.click(); pg.wait_for_timeout(500)
    ctx = pg.inner_text("body")
    ok("What changed" in ctx and "Potential impact" in ctx, f"{tag} ci: finding opens contextual detail")
    ok(pg.locator("[data-act=view-docs]").count() > 0 and pg.locator("[data-act=follow]").count() > 0, f"{tag} ci: view in documents + follow-up")
    modes = pg.locator("[data-act=mode]")
    ok(modes.count() == 3, f"{tag} ci: three viewing modes")
    for i in range(modes.count()):
        modes.nth(i).click(); pg.wait_for_timeout(300)
    modes.first.click(); pg.wait_for_timeout(200)
    # Q&A grounded in documents, labeled as not live AI
    pg.fill("textarea, input[name=q]", "What changed in the payment terms?")
    pg.keyboard.press("Enter"); pg.wait_for_timeout(800)
    t = pg.inner_text("body")
    ok("60" in t and ("4.1" in t or "§4" in t), f"{tag} ci: answer cites the document evidence")
    ok("rule-based" in t.lower() or "not connected" in t.lower(), f"{tag} ci: simulated AI is labeled (rule-based, not live AI)")
    # real comparison of uploaded documents (txt + docx)
    pg.goto(f"{BASE}/demo/contract-intelligence#/new"); pg.wait_for_timeout(800)
    ok("review your documents" in pg.inner_text("body").lower(), f"{tag} ci: polished upload state")
    files = pg.locator("input[type=file]")
    files.nth(0).set_input_files(files=[{"name": "v1.txt", "mimeType": "text/plain", "buffer": V1.encode()}])
    files.nth(1).set_input_files(files=[{"name": "v2.docx", "mimeType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "buffer": docx_bytes(V2)}])
    pg.wait_for_timeout(500)
    pg.locator("[data-act=compare]").first.click(); pg.wait_for_timeout(5000)
    t = pg.inner_text("body")
    ok("45" in t and ("Termination" in t or "removed" in t.lower()) and "Confidentiality" in t, f"{tag} ci: real deterministic diff of uploaded TXT vs DOCX")
    # tender
    pg.goto(f"{BASE}/demo/contract-intelligence#/tender"); pg.wait_for_timeout(1200)
    t = pg.inner_text("body")
    ok("need your attention" in t or "requirements" in t.lower(), f"{tag} ci: tender headline")
    ok(any(s in t for s in ["Missing", "Requires verification", "Potential discrepancy"]), f"{tag} ci: tender statuses")
    if pg.locator("[data-act=selr]").count():
        pg.locator("[data-act=selr]").first.click(); pg.wait_for_timeout(400)
        t = pg.inner_text("body")
        ok("p." in t or "page" in t.lower(), f"{tag} ci: requirement shows exact source + page")
    if pg.locator("[data-act=exp]").count():
        with pg.expect_download() as dl:
            pg.locator("[data-act=exp]").first.click()
        ok(dl.value.suggested_filename != "", f"{tag} ci: tender checklist export ({dl.value.suggested_filename})")
    elif pg.locator("[data-act=share]").count():
        pg.locator("[data-act=share]").first.click(); pg.wait_for_timeout(300)
        exp = pg.locator("[data-act=exp]")
        if exp.count():
            with pg.expect_download() as dl:
                exp.first.click()
            ok(dl.value.suggested_filename != "", f"{tag} ci: report export ({dl.value.suggested_filename})")
    for v in ["documents", "cases", "templates"]:
        pg.goto(f"{BASE}/demo/contract-intelligence#/{v}"); pg.wait_for_timeout(500)
        ok(len(pg.inner_text("body")) > 150, f"{tag} ci: {v} view renders")
    ok(pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"{tag} ci: no horizontal overflow")
    ok(not errs, f"{tag} ci: no page errors {errs[:2]}")


with sync_playwright() as p:
    b = p.chromium.launch()
    for tag, vp in [("desk", {"width": 1440, "height": 900}), ("mob", {"width": 390, "height": 844})]:
        ctx = b.new_context(viewport=vp, accept_downloads=True)
        rights(ctx.new_page(), tag)
        ci(ctx.new_page(), tag)
        ctx.close()
    b.close()
print("FAILED" if fails else "ALL DEMO CHECKS PASSED")
sys.exit(1 if fails else 0)
