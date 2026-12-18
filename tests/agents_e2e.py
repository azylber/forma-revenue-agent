"""Contract Intelligence app (and the Rights access check; the Rights app itself is covered by rights_e2e.py) against a mocked Supabase and mocked server functions (fictional data).
Real in the browser: PDQ hashing of uploaded and proxied images, uploads, RLS-shaped requests, the UI flows.
The mock reproduces rights_matches (Hamming distance incl. mirrored variants) so matching is checked end to end.
usage: python3 tests/agents_e2e.py [screenshot_dir]"""
import base64, io, json, os, re, subprocess, sys, time, uuid
from PIL import Image, ImageDraw, ImageFilter, ImageOps
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dist")
SHOTS = sys.argv[1] if len(sys.argv) > 1 else "/tmp/agents"
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(["python3", "-m", "http.server", "4198"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
BASE = "http://localhost:4198"
SB = "https://fhpldqsybyvmlvrxdaxg.supabase.co"
WS = "11111111-2222-3333-4444-555555555555"
OTHER = "99999999-2222-3333-4444-555555555555"
fails = []
def ok(cond, msg):
    print(("ok - " if cond else "FAIL - ") + msg)
    if not cond: fails.append(msg)

# ───────────── fixtures ─────────────
def photo(seed):
    import random
    r = random.Random(seed)
    im = Image.new("RGB", (640, 480), (200, 190, 170))
    d = ImageDraw.Draw(im)
    for _ in range(30):
        x, y, s = r.randint(0, 640), r.randint(0, 480), r.randint(20, 160)
        d.ellipse([x, y, x + s, y + s * r.uniform(0.5, 1.5)], fill=(r.randint(0, 255), r.randint(0, 255), r.randint(0, 255)))
    for _ in range(8):
        x, y = r.randint(0, 600), r.randint(0, 440)
        d.rectangle([x, y, x + r.randint(20, 200), y + r.randint(20, 200)], outline=(0, 0, 0), width=r.randint(2, 8))
    return im.filter(ImageFilter.GaussianBlur(1.2))
def jpg(im, q=90):
    b = io.BytesIO(); im.save(b, "JPEG", quality=q); return b.getvalue()
ORIGINAL = photo(7)
FILES = {"/tmp/agents_original.jpg": jpg(ORIGINAL), "/tmp/agents_copy.png": None, "/tmp/agents_other.jpg": jpg(photo(99))}
b = io.BytesIO(); ORIGINAL.resize((400, 300)).save(b, "PNG"); FILES["/tmp/agents_copy.png"] = b.getvalue()
for k, v in FILES.items(): open(k, "wb").write(v)
MIRRORED = jpg(ImageOps.mirror(ORIGINAL).resize((500, 375)), 70)   # what the "marketplace" serves
SAMPLES = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures", "ci_samples.ts")).read()
V1 = re.search(r"CONTRACT_V1 = `(.*?)`;", SAMPLES, re.S).group(1)
V2 = re.search(r"CONTRACT_V2 = `(.*?)`;", SAMPLES, re.S).group(1)
open("/tmp/contrato_v1.txt", "w").write(V1); open("/tmp/contrato_v2.txt", "w").write(V2)

# ───────────── mocked backend ─────────────
db = {t: [] for t in ["rights_assets", "rights_asset_images", "rights_candidates", "rights_discovery_runs", "rights_investigations", "rights_drafts", "ci_documents", "ci_pages", "ci_comparisons", "ci_questions"]}
storage, log, held = {}, [], []
negotiated = []
def release_explain():
    while held:
        route, body = held.pop(0)
        row = next(r for r in db["ci_comparisons"] if r["id"] == body["comparisonId"])
        side = body.get("side") or row["side"]
        # Structured reading: one item for the payment change, quoted from the contract text itself.
        reading = {"v": 2, "summary": "O prazo de pagamento dobrou e a garantia foi retirada.", "top": ["4.1>4.1"], "model": "claude-test",
                   "items": [{"id": "4.1>4.1", "category": "payment", "effect": "favorable" if side == "client" else "unfavorable", "headline": "Prazo de pagamento passou de 30 para 60 dias", "impact": "O dinheiro muda de mãos 30 dias mais tarde.", "action": "Negociar o prazo original.", "quote": "O pagamento será feito em 60 (sessenta) dias"}]}
        row["explanations"][side] = {"v": 2, "explanation": reading["summary"], "citations": [], "model": "claude-test", "reading": reading}
        row["side"] = side
        J(route, {"id": row["id"], "side": side, "explanations": row["explanations"], **row["explanations"][side]})
def J(route, body, status=200): return route.fulfill(status=status, body=json.dumps(body), content_type="application/json")
def now(): return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
def bits_dist(a, b): return sum(1 for x, y in zip(a, b) if x != y)

def matches(cand_id):
    c = next(x for x in db["rights_candidates"] if x["id"] == cand_id)
    out = []
    for i in db["rights_asset_images"]:
        a = next(x for x in db["rights_assets"] if x["id"] == i["asset_id"])
        d = min(bits_dist(c["pdq"], v) for v in (i.get("pdq_variants") or [i["pdq"]])) if c.get("pdq") else None
        exact = c.get("sha256") and c["sha256"] == i["sha256"]
        q = min(c.get("pdq_quality") or 0, i["pdq_quality"])
        verdict = "exact_copy" if exact else "same_image" if d is not None and d <= 31 and q >= 50 else "possible" if d is not None and d <= 63 else "different"
        out.append({"asset_id": a["id"], "asset_name": a["name"], "asset_image_id": i["id"], "pdq_distance": d, "embedding_similarity": None, "verdict": verdict})
    return sorted(out, key=lambda m: (m["verdict"] != "exact_copy", m["pdq_distance"] if m["pdq_distance"] is not None else 999))

def supabase(route, request):
    url, m = request.url, request.method
    log.append((m, url))
    if "/rpc/open_agent" in url or "/rpc/agent_access" in url:
        p = json.loads(request.post_data)
        if p["p_ws"] != WS: return J(route, {"message": "agent not enabled for this workspace"}, 400)
        return J(route, f"#/{p['p_agent']}/{WS}" if "open_agent" in url else "owner")
    if "/rpc/is_agency_staff" in url: return J(route, False)
    if "/rpc/workspace_logo" in url: return J(route, LOGO)
    if url.endswith("/rpc/my_workspaces"): return J(route, [{"id": WS, "name": "Ateliê Teste", "role": "owner", "is_demo": False, "real_sending": False}])
    if "/rpc/rights_matches" in url: return J(route, matches(json.loads(request.post_data)["p_candidate"]))
    if "/storage/v1/object/" in url:
        path = url.split("/agent-files/", 1)[1]
        if m == "POST":
            ok(path.startswith(f"{WS}/"), f"upload stays under the workspace folder ({path.split('/')[1]})")
            storage[path] = (request.post_data_buffer, request.headers.get("content-type")); return J(route, {"Key": path})
        data, ct = storage[path]; return route.fulfill(status=200, body=data, content_type=ct)
    mt = re.search(r"/rest/v1/(\w+)", url)
    if mt:
        t = mt.group(1)
        if m == "GET":
            assert f"workspace_id=eq.{WS}" in url, url
            rows = list(db[t])
            for col, val in re.findall(r"[?&](\w+)=eq\.([^&]+)", url):
                if col != "workspace_id": rows = [r for r in rows if str(r.get(col)) == val]
            st = re.search(r"status=in\.\(([^)]+)\)", url)
            if st: rows = [r for r in rows if r["status"] in st.group(1).split(",")]
            return J(route, rows)
        if m == "POST":
            row = json.loads(request.post_data)
            row = {"id": str(uuid.uuid4()), "created_at": now(), "status": "draft" if t == "rights_drafts" else "new" if t == "rights_candidates" else "open" if t == "rights_investigations" else None, **row}
            if t == "rights_candidates": row["status"] = "new"
            if t == "ci_documents": row.update(extraction_status="pending", extraction_method=None, pages=None, extraction_error=None)
            if t == "rights_drafts": row.setdefault("model", None)
            db[t].append(row); return J(route, [row], 201)
        if m == "PATCH":
            rid = re.search(r"id=eq\.([0-9a-f-]+)", url).group(1)
            for r in db[t]:
                if r["id"] == rid: r.update(json.loads(request.post_data))
            return route.fulfill(status=204, body="")
    return J(route, {}, 404)

def api(route, request):
    url = request.url
    log.append((request.method, url))
    auth = request.headers.get("authorization", "")
    if "/api/agents/status" in url: return J(route, {"ai": True, "embeddings": False, "mercadolivre": True, "googleVision": False})
    if not auth.startswith("Bearer "): return J(route, {"error": "unauthorized"}, 401)
    if "/api/rights/image" in url: return route.fulfill(status=200, body=MIRRORED, content_type="image/jpeg")
    body = json.loads(request.post_data or "{}")
    if body.get("workspaceId") not in (WS, None): return J(route, {"error": "agent not enabled for this workspace"}, 403)
    if "/api/rights/discover" in url:
        rid = str(uuid.uuid4())
        db["rights_discovery_runs"].append({"id": rid, "provider": "mercadolivre", "query": body["query"], "status": "done", "results": 1, "error": None, "started_at": now()})
        db["rights_candidates"].append({"id": str(uuid.uuid4()), "source": "mercadolivre", "url": "https://produto.mercadolivre.com.br/MLB-999", "title": "Bolsa estampa (anúncio de teste)", "seller": "loja_teste",
                                        "price": 59.9, "currency": "BRL", "image_url": "https://http2.mlstatic.com/test.jpg", "storage_path": None, "pdq": None, "pdq_quality": None, "embedding_model": None, "status": "new", "created_at": now()})
        return J(route, {"runId": rid, "found": 1, "newCandidates": 1})
    if "/api/rights/hash" in url:
        ok(re.fullmatch(r"[01]{256}", body["pdq"]) is not None and re.fullmatch(r"[0-9a-f]{64}", body["sha256"]) is not None, "browser hashed the discovered image (PDQ + SHA-256)")
        for r in db["rights_candidates"]:
            if r["id"] == body["candidateId"] and not r["pdq"]: r.update(pdq=body["pdq"], pdq_quality=body["quality"], sha256=body["sha256"])
        return J(route, {"ok": True})
    if "/api/rights/draft" in url:
        db["rights_drafts"].append({"id": str(uuid.uuid4()), "investigation_id": body["investigationId"], "body": "Prezados, solicitamos a remoção do anúncio [link], suspeito de usar a imagem protegida [ativo].", "model": "claude-test", "status": "draft", "approved_at": None, "created_at": now()})
        return J(route, {"id": "d"})
    if "/api/ci/extract" in url:
        d = next(x for x in db["ci_documents"] if x["id"] == body["documentId"])
        text = storage[d["storage_path"]][0].decode()
        parts = re.split(r"^\[page \d+\]\s*$", text, flags=re.M)
        pages = [p.strip() for p in parts if p.strip()]
        for i, p in enumerate(pages): db["ci_pages"].append({"document_id": d["id"], "page": i + 1, "text": p, "method": "plain_text", "workspace_id": WS})
        d.update(extraction_status="done", extraction_method="plain_text", pages=len(pages))
        return J(route, {"done": True, "pages": len(pages)})
    if "/api/ci/compare" in url and body.get("comparisonId"):
        row = next(r for r in db["ci_comparisons"] if r["id"] == body["comparisonId"])
        if body.get("negotiate"):
            negotiated.append(body["negotiate"])
            return J(route, {"subject": "Ajustes na nova versão do contrato", "message": "Olá,\n\nRevisamos a nova versão e gostaríamos de manter o prazo de pagamento da cláusula 4.1.\n\n[seu nome]", "model": "claude-test", "points": body["negotiate"]["keys"]})
        if not body.get("explain"):
            row["side"] = body.get("side", row["side"]); return J(route, {"id": row["id"], "side": row["side"], "explanations": row["explanations"]})
        if row["explanations"].get(body.get("side") or row["side"]): return J(route, {"id": row["id"], "explanations": row["explanations"]})
        held.append((route, body)); return  # answered later by the test, so the progress UI can be checked
    if "/api/ci/compare" in url:
        ok(body.get("explain") is False, "deterministic comparison requested first, without AI")
        res = {"stats": {"added": 1, "removed": 1, "modified": 4, "moved": 1, "same": 9, "uncertain": 0}, "warnings": [], "pairs": [
                   {"kind": "modified", "uncertain": False, "a": {"num": "4.1", "heading": "Pagamento", "text": "O pagamento será feito em 30 (trinta) dias.", "page": 3}, "b": {"num": "4.1", "heading": "Pagamento", "text": "O pagamento será feito em 60 (sessenta) dias.", "page": 3},
                    "ops": [{"t": "eq", "s": "O pagamento será feito em "}, {"t": "del", "s": "30 (trinta)"}, {"t": "ins", "s": "60 (sessenta)"}, {"t": "eq", "s": " dias."}]},
                   {"kind": "removed", "uncertain": False, "a": {"num": "5.1", "heading": "Garantia", "text": "A Contratada garante os serviços por 12 meses.", "page": 4}, "b": None, "ops": None}],
               "findings": [{"id": "f1", "kind": "modified", "severity": "high", "title": "Payment term extended", "what": "Payment deadline from 30 to 60 days (+30 days).", "impact": "You receive payment 30 days later.", "topic": "payment", "refA": "Original §4.1 · p. 3", "refB": "Revised §4.1 · p. 3", "original": "", "revised": "", "icon": "scale"}]}
        cits = [{"n": 1, "documentId": body["revisedId"], "title": "Revised — contrato_v2", "page": 3, "quote": "within 60 (sixty) days"}]
        ok(body.get("side") in ("supplier", "client", "neutral"), "perspective chosen explicitly")
        row = {"id": str(uuid.uuid4()), "base_document_id": body["baseId"], "revised_document_id": body["revisedId"], "side": body["side"], "result": res, "explanation": None, "citations": [], "model": None, "created_at": now(),
               "concerns": body.get("concerns"), "focus": body.get("focus", []), "explanations": {}}
        db["ci_comparisons"].append(row)
        return J(route, {"id": row["id"], "result": res, "explanation": None, "citations": [], "model": None})
    if "/api/ci/ask" in url:
        row = {"id": str(uuid.uuid4()), "question": body["question"], "answer": "Within 60 days of the invoice [1].", "citations": [{"n": 1, "documentId": body["documentIds"][0], "title": "contrato_v2", "page": 3, "quote": "within 60 (sixty) days"}], "model": "claude-test", "created_at": now(), "document_ids": body["documentIds"]}
        db["ci_questions"].append(row); return J(route, {"id": row["id"], "answer": row["answer"], "citations": row["citations"]})
    return J(route, {"error": "nope"}, 404)

_b = io.BytesIO(); Image.new("RGB", (300, 100), (40, 90, 160)).save(_b, "PNG")
LOGO = "data:image/png;base64," + base64.b64encode(_b.getvalue()).decode()
tok = "x." + base64.urlsafe_b64encode(json.dumps({"email": "dono@atelie.test"}).encode()).decode().rstrip("=") + ".y"
SESSION = json.dumps({"accessToken": tok, "refreshToken": "r", "expiresAt": int(time.time() * 1000) + 3_600_000, "email": "dono@atelie.test"})

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for name, vp in [("desk", {"width": 1366, "height": 900}), ("mob", {"width": 390, "height": 844})]:
        for t in db: db[t].clear()
        storage.clear(); log.clear()
        ctx = br.new_context(viewport=vp)
        ctx.route(f"{SB}/**", supabase); ctx.route(f"{BASE}/api/**", api)
        ctx.add_init_script(f"localStorage.setItem('forma-session-v1', {json.dumps(SESSION)}); localStorage.setItem('forma-portal-lang','pt-BR');")
        pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        # Denied for a workspace without the agent
        pg.goto(f"{BASE}/#/rights/{OTHER}"); pg.wait_for_selector("[data-testid=denied]", timeout=8000)
        ok(pg.locator("[data-testid=denied]").count() == 1, f"{name}: Rights rejected for a workspace without the agent")
        # Contract Intelligence — review workspace
        pg.goto(f"{BASE}/#/ci/{WS}"); pg.wait_for_timeout(900)
        ok(pg.locator("[data-testid=ci-new]").count() == 1 and "Revise seus contratos" in pg.inner_text("h1") and pg.locator("[data-testid=agent-hero-contract-intelligence]").count() == 1, f"{name}: CI opens on the new-analysis screen")
        brand = "[data-testid=brand-org]" if pg.locator("[data-testid=brand-org]").is_visible() else "[data-testid=brand-org-mobile]"
        ok(pg.get_attribute(brand, "href") == f"#/workspace?org={WS}", f"{name}: CI logo links back to the organization workspace")
        ok(pg.locator("[data-testid=mode-single]").is_disabled() and "Em breve" in pg.inner_text("[data-testid=mode-single]"), f"{name}: single-document mode disabled until implemented")
        pg.click("[data-testid=start]"); pg.wait_for_timeout(300)
        ok(len(db["ci_documents"]) == 0 and pg.locator("[role=alert]").count() >= 2, f"{name}: start asks for both documents and the party, sends nothing")
        pg.set_input_files("[data-testid=file-a]", "/tmp/contrato_v1.txt"); pg.wait_for_timeout(300)
        pg.set_input_files("[data-testid=file-b]", "/tmp/contrato_v2.txt"); pg.wait_for_timeout(300)
        ok(pg.locator("[data-ready=true]").count() == 2 and len(db["ci_documents"]) == 0, f"{name}: files staged locally (nothing uploaded before starting)")
        ok("TXT" in pg.inner_text("[data-testid=slot-a]") and pg.locator("[data-testid=remove-a]").count() == 1, f"{name}: slot shows file, size and remove")
        pg.click("[data-testid=side-client]"); pg.click("[data-testid=focus-pagamentos]"); pg.fill("[data-testid=concerns]", "Verifique o prazo de pagamento")
        if name == "desk":
            pg.screenshot(path=f"{SHOTS}/ci-new.png", full_page=True)
            bad = []
            for w in [320, 375, 390, 430, 768, 1024, 1440]:
                pg.set_viewport_size({"width": w, "height": 900}); pg.wait_for_timeout(200)
                if pg.evaluate("document.documentElement.scrollWidth") > w + 1: bad.append(w)
                b = pg.locator("[data-testid=start]").bounding_box()
                if b["height"] < 44: bad.append(("start", w))
            pg.set_viewport_size(vp); pg.wait_for_timeout(200)
            ok(not bad, f"new-analysis screen fits 320–1440px with large touch targets {bad}")
        if name == "mob": ok(pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "mob: CI start has no horizontal overflow")
        pg.click("[data-testid=start]"); pg.wait_for_timeout(1800)
        ok(pg.locator("[data-testid=ci-processing]").count() == 1 and pg.locator("[data-testid=step-ai][data-state=active]").count() == 1, f"{name}: processing shows real stages, waiting on the AI step")
        ok(pg.locator("[data-testid=step-prep][data-state=done]").count() == 1 and pg.locator("[data-testid=step-cmp][data-state=done]").count() == 1, f"{name}: upload, reading and comparison done")
        ok(len(db["ci_documents"]) == 2 and all(d["extraction_status"] == "done" for d in db["ci_documents"]) and all(d["storage_path"].startswith(f"{WS}/ci/") for d in db["ci_documents"]), f"{name}: contracts stored privately and read")
        cmp = db["ci_comparisons"][0]
        ok(cmp["side"] == "client" and cmp["focus"] == ["pagamentos"] and cmp["concerns"] == "Verifique o prazo de pagamento", f"{name}: perspective, focus and concerns saved")
        if name == "desk": pg.screenshot(path=f"{SHOTS}/ci-processing.png")
        release_explain(); pg.wait_for_timeout(1500)
        ok("/analise/" in pg.url and pg.locator("[data-testid=ci-analysis]").count() == 1, f"{name}: opens the analysis when done")
        ok("Comparação de versões" in pg.inner_text("[data-testid=analysis-title]"), f"{name}: analysis title")
        if name == "desk":
            bad = []
            for w in [320, 375, 390, 430, 768, 1024, 1440]:
                pg.set_viewport_size({"width": w, "height": 900}); pg.wait_for_timeout(250)
                for t in ["overview", "changes", "negotiate", "obligations", "documents"]:
                    pg.click(f"[data-testid=tab-{t}]"); pg.wait_for_timeout(120)
                    if pg.evaluate("document.documentElement.scrollWidth") > w + 1: bad.append((w, t))
                pg.screenshot(path=f"{SHOTS}/ci-analysis-{w}.png")
            pg.click("[data-testid=tab-overview]"); pg.set_viewport_size(vp); pg.wait_for_timeout(200)
            ok(not bad, f"no horizontal overflow on any analysis tab at 320–1440px {bad}")
        sm = pg.inner_text("[data-testid=summary]")
        ok("O prazo de pagamento dobrou" in sm and "IA conferida com o texto" in sm and "p. 3" in sm, f"{name}: executive summary from the validated AI reading, with clause and page")
        ok("Prazo de pagamento passou de 30 para 60 dias" in sm, f"{name}: summary lists the same findings as the tabs")
        ok("Prazo de pagamento passou de 30 para 60 dias" in pg.inner_text("[data-testid=overview]"), f"{name}: key findings with result-first titles")
        cnt = pg.inner_text("[data-testid=counts]")
        ok("Podem prejudicar" in cnt and "Alterações favoráveis" in cnt and "2 relevantes e 0 editoriais" in cnt, f"{name}: overview counts from the single analysis")
        ok(pg.inner_text("[data-testid=tab-changes]").strip().endswith("2"), f"{name}: tab counter equals the summary counter")
        ok([pg.inner_text(f"[data-testid=tab-{t}]").split("\n")[0].strip() for t in ["overview", "changes", "negotiate", "obligations", "documents"]] == ["Resumo", "Todas as alterações", "Pontos para negociar", "Obrigações e prazos", "Documentos"], f"{name}: the five tabs, in order")
        nums = pg.inner_text("[data-testid=numbers]")
        ok(pg.locator("[data-testid=number-row]:visible").count() >= 1 and "Prazo de pagamento" in nums and "30" in nums and "60" in nums and "Nada é calculado" in nums, f"{name}: numbers that changed, before and after, as written")
        ok("Analisar como" in pg.inner_text("[data-testid=ci-analysis]") and pg.locator("[data-testid=analysis-docs]").count() == 1, f"{name}: header says what is compared and for whom")
        if name == "desk":
            pg.screenshot(path=f"{SHOTS}/ci-overview.png", full_page=True)
            pg.click("[data-testid=theme-dark]"); pg.wait_for_timeout(200)
            ok(pg.evaluate("getComputedStyle(document.querySelector('[data-testid=ci-app]')).backgroundColor") == "rgb(14, 16, 20)", "Clara: dark theme by choice")
            pg.screenshot(path=f"{SHOTS}/ci-overview-dark.png", full_page=True)
            pg.click("[data-testid=theme-light]"); pg.wait_for_timeout(200)
            ok(pg.evaluate("getComputedStyle(document.querySelector('[data-testid=ci-app]')).backgroundColor") == "rgb(248, 246, 240)", "Clara: light theme by default")
        # As the client: longer payment term is favourable, warranty removal is a risk
        pg.click("[data-testid=tab-changes]"); pg.wait_for_timeout(300)
        txt = pg.inner_text("[data-testid=changes]")
        ok("Favorável" in txt and "Risco alto" in txt, f"{name}: client perspective classification")
        ok(pg.locator("[data-testid=finding-detail] mark").count() >= 1 and "Mudança objetiva" in txt and ("interpretação por regras" in txt or "leitura da IA conferida" in txt), f"{name}: finding shows highlighted text, objective change and labelled interpretation")
        if name == "desk": pg.screenshot(path=f"{SHOTS}/ci-changes.png")
        objective = pg.locator("[data-testid=finding-detail]").inner_text().split("Mudança objetiva")[1].split("\n")[1]
        pg.select_option("[data-testid=perspective]", "supplier"); pg.wait_for_timeout(500)
        txt2 = pg.inner_text("[data-testid=changes]")
        ok("Risco alto" in txt2 and objective in txt2 and "fornecedor" in txt2.lower(), f"{name}: switching to supplier changes interpretation, not the objective change")
        ok(db["ci_comparisons"][0]["side"] == "supplier" and not held, f"{name}: perspective saved without re-uploading or re-running AI")
        pg.click("[data-testid=tab-overview]"); pg.wait_for_timeout(200)
        ok(pg.locator("[data-testid=explain]").count() == 1, f"{name}: AI summary for the new perspective is offered, not invented")
        pg.click("[data-testid=tab-negotiate]"); pg.wait_for_timeout(200)
        neg = pg.inner_text("[data-testid=negotiate]")
        ok("O que pedir" in neg and "Por que importa" in neg, f"{name}: negotiation points say why it matters and what to ask for")
        ok(pg.locator("[data-testid=negotiate-point]").count() == int(pg.inner_text("[data-testid=tab-negotiate]").split()[-1]), f"{name}: the tab counter equals the points listed")
        ok(pg.locator("[data-testid=negotiate-draft]").count() == 0 and "não envia nada" in pg.inner_text("[data-testid=negotiate-assistant]"), f"{name}: the assistant offers a draft and says it sends nothing")
        pg.select_option("[data-testid=negotiate-channel]", "whatsapp"); pg.select_option("[data-testid=negotiate-tone]", "firm")
        pg.click("[data-testid=negotiate-write]"); pg.wait_for_selector("[data-testid=negotiate-draft]", timeout=5000)
        ok(negotiated[-1]["keys"] == ["4.1>4.1"] and negotiated[-1]["tone"] == "firm" and negotiated[-1]["channel"] == "whatsapp", f"{name}: only the ticked points, tone and channel are sent {negotiated[-1]}")
        ok("cláusula 4.1" in pg.input_value("[data-testid=negotiate-text]") and "Não fica salvo" in pg.inner_text("[data-testid=negotiate-draft]"), f"{name}: the draft is shown editable, labelled as an AI draft that is not saved")
        if name == "desk": pg.screenshot(path=f"{SHOTS}/ci-negotiate.png", full_page=True)
        pg.uncheck("[data-testid=negotiate-pick]"); pg.wait_for_timeout(150)
        ok(pg.locator("[data-testid=negotiate-write]").is_disabled(), f"{name}: no draft without at least one point")
        pg.click("[data-testid=tab-obligations]"); pg.wait_for_timeout(300)
        ok(pg.locator("[data-testid=obligations]").count() == 1, f"{name}: obligations tab")
        if name == "desk": pg.screenshot(path=f"{SHOTS}/ci-obligations.png")
        pg.click("[data-testid=tab-documents]"); pg.wait_for_timeout(400)
        ok(pg.locator("[data-testid=documents] [data-row]").count() >= 1, f"{name}: aligned clauses")
        pg.fill("[data-testid=doc-search]", "zzzz-not-there"); pg.wait_for_timeout(200)
        ok("Nenhuma cláusula" in pg.inner_text("[data-testid=documents]"), f"{name}: search filters clauses")
        pg.fill("[data-testid=doc-search]", "")
        if name == "desk": pg.screenshot(path=f"{SHOTS}/ci-documents.png")
        if name == "mob":
            ok(pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "mob: CI analysis has no horizontal overflow")
            pg.screenshot(path=f"{SHOTS}/ci-analysis-mobile.png", full_page=True)
        with pg.expect_popup() as pop: pg.click("[data-testid=export-pdf]")
        rep = pop.value; rep.wait_for_timeout(500); body = rep.inner_text("body")
        ok("Resumo executivo" in body and "Obrigações e prazos" in body and "Fornecedor / Prestador" in body and "Não é aconselhamento jurídico" in body, f"{name}: PDF report (print view) with summary, perspective, obligations and disclaimer")
        rep.close()
        pg.click("[data-testid=open-ask]"); pg.wait_for_timeout(300)
        ok("Pergunte sobre este contrato." in pg.inner_text("[data-testid=ask]") and pg.locator("[data-testid=suggestion]").count() == 5, f"{name}: Ask Forma with suggestions")
        pg.fill("[data-testid=question]", "Qual o prazo de pagamento?"); pg.click("[data-testid=ask-send]"); pg.wait_for_timeout(900)
        ok("p. 3" in pg.inner_text("[data-testid=thread]"), f"{name}: answer with source")
        ok(db["ci_questions"][-1]["document_ids"] == [cmp["base_document_id"], cmp["revised_document_id"]], f"{name}: question scoped to the two documents")
        pg.keyboard.press("Escape")
        pg.goto(f"{BASE}/#/ci/{WS}/historico"); pg.wait_for_timeout(800)
        ok(pg.locator("[data-testid=history-row]:visible").count() == 1 and "Fornecedor" in pg.inner_text("[data-testid=history]"), f"{name}: history lists the analysis with perspective")
        if name == "desk": pg.screenshot(path=f"{SHOTS}/ci-history.png")
        pg.goto(f"{BASE}/#/ci/{WS}/contratos"); pg.wait_for_timeout(800)
        ok(pg.locator("[data-testid=contract]").count() == 1 and "2 versões" in pg.inner_text("[data-testid=contracts]"), f"{name}: compared versions grouped as one contract")
        pg.click("text=Ver texto >> nth=0"); pg.wait_for_timeout(400)
        ok(pg.locator("[data-testid=pages]").count() == 1, f"{name}: extracted pages visible in Meus contratos")
        if name == "mob":
            ok(pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "mob: no horizontal overflow")
            pg.screenshot(path=f"{SHOTS}/ci-ask-mobile.png", full_page=True)
        ok(not errs, f"{name}: no page errors {errs[:2]}")
        external = [u for _, u in log if not u.startswith(SB) and not u.startswith(BASE)]
        ok(not external, f"{name}: browser only talks to Supabase and our own API")
        ctx.close()
    br.close()
srv.terminate()
print(f"\n{'ALL AGENT CHECKS PASSED' if not fails else f'{len(fails)} FAILED'}")
sys.exit(1 if fails else 0)
