"""Forma Rights (Phase 1) against a mocked Supabase and mocked server functions (fictional data).
Real in the browser: PDQ hashing of uploaded and proxied images, uploads, the UI flows and layouts.
The mock reproduces rights_best_matches / rights_matches (Hamming distance incl. mirrored variants).
usage: python3 tests/rights_e2e.py [screenshot_dir]"""
import base64, io, json, os, re, subprocess, sys, time, uuid
from PIL import Image, ImageDraw, ImageFilter, ImageOps
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dist")
SHOTS = sys.argv[1] if len(sys.argv) > 1 else "/tmp/rights"
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(["python3", "-m", "http.server", "4199"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
BASE = "http://localhost:4199"
SB = "https://fhpldqsybyvmlvrxdaxg.supabase.co"
WS = "11111111-2222-3333-4444-555555555555"
OTHER = "99999999-2222-3333-4444-555555555555"
ME = "aaaaaaaa-0000-0000-0000-000000000001"
fails = []
def ok(cond, msg):
    print(("ok - " if cond else "FAIL - ") + msg)
    if not cond: fails.append(msg)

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
open("/tmp/rights_original.jpg", "wb").write(jpg(ORIGINAL))
open("/tmp/rights_evidence.png", "wb").write((lambda b: (ORIGINAL.resize((200, 150)).save(b, "PNG"), b.getvalue())[1])(io.BytesIO()))
REMOTE = {"https://loja-exemplo.test/img/bolsa.jpg": jpg(ImageOps.mirror(ORIGINAL).resize((500, 375)), 70),
          "https://blog-exemplo.test/foto.jpg": jpg(photo(99)),
          "https://cdn-exemplo.test/parecida.jpg": jpg(photo(5))}

catalog_calls = []
agency = []  # what Forma staff see; a client gets an empty list
db = {t: [] for t in ["rights_assets", "rights_asset_images", "rights_candidates", "rights_discovery_runs", "rights_investigations", "rights_drafts", "rights_evidence", "rights_events", "rights_settings", "rights_authorized"]}
storage, log, discover_calls = {}, [], []
def J(route, body, status=200): return route.fulfill(status=status, body=json.dumps(body), content_type="application/json")
def now(): return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
D_RISK = lambda pg: pg.get_attribute("[data-testid=detail]", "data-risk")
def dist(a, b): return sum(1 for x, y in zip(a, b) if x != y)
def event(kind, cand=None, inv=None, detail=None):
    db["rights_events"].append({"id": len(db["rights_events"]) + 1, "workspace_id": WS, "candidate_id": cand, "investigation_id": inv, "kind": kind, "detail": detail or {}, "actor_type": "user", "at": now()})

def matches(c):
    out = []
    for i in db["rights_asset_images"]:
        a = next(x for x in db["rights_assets"] if x["id"] == i["asset_id"])
        d = min(dist(c["pdq"], v) for v in (i.get("pdq_variants") or [i["pdq"]]))
        q = min(c.get("pdq_quality") or 0, i["pdq_quality"])
        v = "exact_copy" if c.get("sha256") == i["sha256"] else "same_image" if d <= 31 and q >= 50 else "possible" if d <= 63 else "different"
        out.append({"candidate_id": c["id"], "asset_id": a["id"], "asset_name": a["name"], "asset_image_id": i["id"], "pdq_distance": d, "verdict": v})
    return sorted(out, key=lambda m: (m["verdict"] != "exact_copy", m["pdq_distance"]))

def supabase(route, request):
    url, m = request.url, request.method
    log.append((m, url))
    if "/rpc/" in url:
        p = json.loads(request.post_data or "{}")
        if p.get("p_ws") not in (WS, None): return J(route, {"message": "agent not enabled for this workspace"}, 400)
        if "open_agent" in url: return J(route, f"#/rights/{WS}")
        if "agent_access" in url: return J(route, "owner")
        if "workspace_logo" in url: return J(route, None)
        if "rights_agency_overview" in url: return J(route, agency)
        if "is_agency_staff" in url: return J(route, bool(agency))
        if "rights_best_matches" in url: return J(route, [matches(c)[0] for c in db["rights_candidates"] if c.get("pdq") and db["rights_asset_images"]])
        if "rights_usage" in url: return J(route, [{"runs": len(db["rights_discovery_runs"]), "units": sum(r["units"] for r in db["rights_discovery_runs"]), "run_limit": 100}])
        if "rights_spend" in url: return J(route, [{"spent_usd": 0.0035 * len(db["rights_discovery_runs"]), "measured_usd": 0, "estimated_usd": 0.0035 * len(db["rights_discovery_runs"]), "budget_usd": 30, "runs": len(db["rights_discovery_runs"]), "cached_runs": 0}])
        if "rights_provider_stats" in url:
            gv = [c for c in db["rights_candidates"] if c["source"] == "google_vision"]
            return J(route, [{"provider": "google_vision", "findings": len(gv), "unique_findings": len(gv), "overlap": 0, "confirmed": sum(c["status"] in ("confirmed", "investigating") for c in gv), "dismissed": sum(c["status"] in ("dismissed", "authorized") for c in gv), "decided": sum(c["status"] in ("confirmed", "investigating", "dismissed", "authorized") for c in gv), "precision_pct": None, "cost_usd": 0.0035, "cost_per_confirmed": None}] if gv else [])
        if "rights_reviewers" in url: return J(route, [{"user_id": ME, "name": "Dona do Ateliê", "is_me": True}, {"user_id": "bbbbbbbb-0000-0000-0000-000000000002", "name": "Analista", "is_me": False}])
    if url.endswith("/rpc/my_workspaces"): return J(route, [{"id": WS, "name": "Ateliê Teste", "role": "owner", "is_demo": False, "real_sending": False}])
    if "/storage/v1/object/" in url:
        path = url.split("/agent-files/", 1)[1]
        if m == "POST":
            ok(path.startswith(f"{WS}/rights/"), f"upload stays under the workspace folder")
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
            return J(route, rows)
        if m == "POST" and t == "rights_settings":
            db[t] = [{**(db[t][0] if db[t] else {}), **json.loads(request.post_data), "updated_at": now()}]; return route.fulfill(status=201, body="")
        if m == "POST":
            row = {"id": str(uuid.uuid4()), "created_at": now(), **json.loads(request.post_data)}
            if t == "rights_assets": row.setdefault("archived_at", None); row.setdefault("notes", None)
            if t == "rights_candidates": row.update(status="new", match_type="manual")
            if t == "rights_investigations":
                row.update(case_number=len(db[t]) + 1, status="open", notes=None, updated_at=now(), assigned_to=ME); row.setdefault("priority", "medium")
                event("case_opened", row["candidate_id"], row["id"], {"priority": row["priority"]})
            if t == "rights_drafts": row.setdefault("model", None); row.update(status="draft", approved_at=None)
            if t == "rights_assets": row.setdefault("priority", "normal"); row.setdefault("currency", "BRL"); row.setdefault("last_scanned_at", None)
            if t == "rights_investigations": row.update(enforcement_status="none", platform=None, filed_at=None, resolved_at=None, removal_check=None)
            if t == "rights_evidence":
                if row["kind"] in ("screenshot", "file"): ok(re.fullmatch(r"[0-9a-f]{64}", row.get("sha256") or "") is not None, "evidence file recorded with its SHA-256")
                event("evidence_added", None, row["investigation_id"], {"kind": row["kind"], "sha256": row.get("sha256")})
            db[t].append(row); return J(route, [row], 201)
        if m == "PATCH":
            one = re.search(r"[?&]id=eq\.([0-9a-f-]+)", url); many = re.search(r"[?&]id=in\.\(([^)]+)\)", url)
            ids = [one.group(1)] if one else many.group(1).split(",")
            patch = json.loads(request.post_data)
            for r in db[t]:
                if r["id"] in ids:
                    if t == "rights_candidates" and ("status" in patch or "review_reason" in patch):
                        event("review", r["id"], patch.get("investigation_id"), {"from": r["status"], "to": patch.get("status", r["status"]), "reason": patch.get("review_reason")})
                        r.update(reviewed_at=now())
                    if t == "rights_investigations": r["updated_at"] = now(); event("case_updated", None, r["id"], patch)
                    r.update(patch)
            return route.fulfill(status=204, body="")
    return J(route, {}, 404)

def vision_run(body):
    rid = str(uuid.uuid4())
    found = [("https://loja-exemplo.test/produto/1", "Bolsa estampada — Loja Exemplo", "https://loja-exemplo.test/img/bolsa.jpg", "full"),
             ("https://blog-exemplo.test/post", "Post de blog", "https://blog-exemplo.test/foto.jpg", "partial"),
             ("https://cdn-exemplo.test/parecida.jpg", None, "https://cdn-exemplo.test/parecida.jpg", "similar")]
    new = 0
    for u, title, img, match in found:
        known = next((c for c in db["rights_candidates"] if c["url"] == u), None)
        if known: known["last_seen_at"] = now(); continue
        new += 1
        img_row = next(i for i in db["rights_asset_images"] if i["id"] == body["assetImageId"])
        cid = str(uuid.uuid4())
        db["rights_candidates"].append({"id": cid, "source": "google_vision", "url": u, "domain": re.sub(r"^https?://(www\.)?([^/]+).*", r"\2", u), "title": title, "seller": None, "price": None, "currency": None,
            "image_url": img, "storage_path": None, "pdq": None, "pdq_quality": None, "status": "new", "match_type": match, "asset_id": img_row["asset_id"], "asset_image_id": img_row["id"],
            "review_reason": None, "reviewed_at": None, "investigation_id": None, "logo": None, "last_seen_at": now(), "discovery_run_id": rid, "raw": {"match": match, "kind": "image" if match == "similar" else "page"}, "created_at": now()})
        event("detected", cid, None, {"source": "google_vision", "match": match})
    db["rights_discovery_runs"].insert(0, {"id": rid, "provider": "google_vision", "source_kind": "asset_image", "query": None, "asset_id": None, "asset_image_id": body["assetImageId"], "status": "done", "results": 3, "units": 2, "error": None,
        "summary": {"counts": {"pages": 2, "full": 0, "partial": 0, "similar": 1}, "entities": [{"description": "Bolsa", "score": 0.8}], "bestGuess": ["bolsa estampada"], "logos": [], "newFindings": new, "seenAgain": 3 - new}, "started_at": now()})
    return {"runId": rid, "found": 3, "newCandidates": new, "seenAgain": 3 - new, "units": 2}

def api(route, request):
    url = request.url
    log.append((request.method, url))
    if "/api/agents/status" in url: return J(route, {"ai": True, "embeddings": False, "mercadolivre": False, "googleVision": True})
    if not request.headers.get("authorization", "").startswith("Bearer "): return J(route, {"error": "unauthorized"}, 401)
    if "/api/rights/image" in url:
        cid = re.search(r"id=([0-9a-f-]+)", url).group(1)
        c = next(x for x in db["rights_candidates"] if x["id"] == cid)
        if not c.get("image_url") or c["image_url"] not in REMOTE: return J(route, {"error": "no preview"}, 404)
        return route.fulfill(status=200, body=REMOTE[c["image_url"]], content_type="image/jpeg")
    body = json.loads(request.post_data or "{}")
    if body.get("workspaceId") != WS: return J(route, {"error": "agent not enabled for this workspace"}, 403)
    if "/api/rights/catalog" in url:
        catalog_calls.append(body)
        return J(route, {"method": "shopify", "brand": "Ateliê Teste", "notes": [], "items": [{"name": "Produto novo do site", "url": "https://atelie-teste.test/products/novo", "images": [], "price": 99}, {"name": "Já existe", "url": (db["rights_assets"][0].get("source_url") or "https://atelie-teste.test/products/antigo"), "images": []}]})
    if "/api/rights/discover" in url:
        discover_calls.append(body)
        return J(route, vision_run(body))
    if "/api/rights/hash" in url:
        ok(re.fullmatch(r"[01]{256}", body["pdq"]) is not None, "browser hashed a found image (PDQ)")
        for r in db["rights_candidates"]:
            if r["id"] == body["candidateId"] and not r["pdq"]: r.update(pdq=body["pdq"], pdq_quality=body["quality"], sha256=body["sha256"])
        return J(route, {"ok": True})
    if "/api/rights/logo" in url:
        c = next(x for x in db["rights_candidates"] if x["id"] == body["candidateId"])
        c["logo"] = {"logos": [{"description": "Ateliê", "score": 0.71}], "checked_at": now()}; event("logo_checked", c["id"])
        db["rights_discovery_runs"].insert(0, {"id": str(uuid.uuid4()), "provider": "google_vision", "source_kind": "logo_check", "query": None, "asset_id": None, "asset_image_id": None, "status": "done", "results": 1, "units": 1, "error": None, "summary": {}, "started_at": now()})
        return J(route, {"logos": c["logo"]["logos"]})
    if "/api/rights/preserve" in url:
        inv = next(x for x in db["rights_investigations"] if x["id"] == body["investigationId"])
        c = next(x for x in db["rights_candidates"] if x["id"] == inv["candidate_id"])
        path = f"{WS}/rights/evidence-test.jpg"; storage[path] = (REMOTE[c["image_url"]], "image/jpeg")
        for row in [{"kind": "file", "storage_path": path, "sha256": "e" * 64, "mime": "image/jpeg", "bytes": 100, "url": c["image_url"], "note": "Imagem capturada pelo servidor"}, {"kind": "link", "url": c["url"], "note": "Página registrada", "storage_path": None, "sha256": None}]:
            db["rights_evidence"].append({"id": str(uuid.uuid4()), "investigation_id": inv["id"], "created_at": now(), **row}); event("evidence_added", None, inv["id"], {"kind": row["kind"]})
        return J(route, {"saved": 2})
    if "/api/rights/page" in url:
        cid = body.get("candidateId") or next(x for x in db["rights_investigations"] if x["id"] == body["investigationId"])["candidate_id"]
        c = next(x for x in db["rights_candidates"] if x["id"] == cid)
        c.update(page_meta={"title": c["title"] or "Página", "price": 89.9, "currency": "BRL", "seller": "Loja Exemplo"}, page_checked_at=now(), http_status=200)
        if body.get("investigationId"):
            for x in db["rights_investigations"]:
                if x["id"] == body["investigationId"]: x["removal_check"] = {"at": now(), "status": 200, "result": "online"}
        return J(route, {"status": 200, "result": "online"})
    if "/api/rights/draft" in url:
        ok(body.get("platform") in ("website", "mercadolivre", "shopee", "amazon", "magalu", "instagram", "facebook", "tiktok", "google", "other"), "notice draft asks for a specific platform")
        db["rights_drafts"].append({"id": str(uuid.uuid4()), "investigation_id": body["investigationId"], "body": "Prezados, solicitamos a análise do anúncio [link], suspeito de usar a imagem protegida [ativo].", "model": "claude-test", "status": "draft", "approved_at": None, "created_at": now()})
        return J(route, {"id": "d"})
    return J(route, {"error": "nope"}, 404)

tok = "x." + base64.urlsafe_b64encode(json.dumps({"email": "dono@atelie.test"}).encode()).decode().rstrip("=") + ".y"
SESSION = json.dumps({"accessToken": tok, "refreshToken": "r", "expiresAt": int(time.time() * 1000) + 3_600_000, "email": "dono@atelie.test"})
def overflow(pg): return pg.evaluate("document.documentElement.scrollWidth") > pg.evaluate("innerWidth") + 1

with sync_playwright() as p:
    br = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for name, vp in [("desk", {"width": 1440, "height": 900}), ("mob", {"width": 390, "height": 844})]:
        for t in db: db[t].clear()
        storage.clear(); log.clear(); discover_calls.clear()
        ctx = br.new_context(viewport=vp)
        ctx.route(f"{SB}/**", supabase); ctx.route(f"{BASE}/api/**", api)
        ctx.add_init_script(f"localStorage.setItem('forma-session-v1', {json.dumps(SESSION)}); localStorage.setItem('forma-portal-lang','pt-BR');")
        pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        R = f"{BASE}/#/rights/{WS}"
        pg.goto(f"{BASE}/#/rights/{OTHER}"); pg.wait_for_selector("[data-testid=denied]", timeout=8000)
        ok(True, f"{name}: Rights rejected for a workspace without the agent")

        # Overview of a new customer: onboarding, zero metrics, no fabricated activity
        pg.goto(R); pg.wait_for_selector("[data-testid=overview]", timeout=8000); pg.wait_for_timeout(500)
        ov = pg.inner_text("[data-testid=overview]")
        ok("Proteja sua marca" in ov and "na internet." in ov and "Ivo" in ov and pg.locator("[data-testid=new-scan]").count() == 1 and pg.locator("[data-testid=overview][data-mode=first]").count() == 1, f"{name}: first access introduces Ivo, with the CTA")
        ok(pg.locator("[data-testid=onboarding] li").count() == 4 and "Importe seu catálogo" in ov, f"{name}: onboarding checklist for a new customer")
        ok(all(t.strip().startswith("0") for t in pg.locator("[data-testid=metric]").all_inner_texts()[:4]), f"{name}: metrics start at zero (real data)")
        ok(pg.locator("[data-testid=recent-findings], [data-testid=recent-runs]").count() == 0 and "%" not in ov, f"{name}: no fabricated monitoring activity or percentages")
        if name == "desk":
            nav = pg.inner_text("aside nav")
            ok(all(x in nav for x in ["Visão geral", "Descobrir", "Ativos protegidos", "Fila de revisão", "Investigações", "Vendedores e domínios", "Notificações e remoções", "Relatórios"]), "sidebar sections")
            ok("Ateliê Teste" in pg.inner_text("[data-testid=org-name]"), "organization shown in the sidebar")
            ok(pg.get_attribute("[data-testid=org-card]", "href") == f"#/workspace?org={WS}", "organization card links to the organization page")
            ok(pg.get_attribute("[data-testid=brand-org]", "href") == f"#/workspace?org={WS}", "logo links to the organization page")
            pg.screenshot(path=f"{SHOTS}/overview-empty.png", full_page=True)

        # Assets: create + upload → indexed
        pg.goto(f"{R}/ativos"); pg.wait_for_selector("[data-testid=assets-page]")
        pg.click("[data-testid=add-asset]"); pg.fill("[data-testid=asset-name]", "Bolsa Linha Verão")
        pg.fill("[data-testid=asset-brand]", "Ateliê")
        pg.click("[data-testid=create-asset]"); pg.wait_for_selector("[data-testid=asset-detail]", timeout=5000)
        ok(db["rights_assets"][0]["brand"] == "Ateliê", f"{name}: asset created with brand")
        pg.set_input_files("[data-testid=upload-images]", "/tmp/rights_original.jpg"); pg.wait_for_timeout(1800)
        img = db["rights_asset_images"][0] if db["rights_asset_images"] else {}
        ok(len(img.get("pdq", "")) == 256 and len(img.get("pdq_variants", [])) == 8, f"{name}: image indexed with PDQ in the browser")
        det = pg.inner_text("[data-testid=asset-detail]")
        ok("Indexado" in det and img.get("pdq", "x") not in det, f"{name}: status 'Indexado', raw PDQ not shown")
        if name == "desk": pg.screenshot(path=f"{SHOTS}/asset-detail.png", full_page=True)
        pg.goto(f"{R}/ativos"); pg.wait_for_timeout(500)
        ok(pg.locator("[data-testid=asset-card]").count() == 1, f"{name}: catalog grid")
        pg.click("[aria-label='Visualização'] >> text=Tabela"); pg.wait_for_timeout(200)
        ok(pg.locator("[data-testid=assets] table tbody tr").count() == 1, f"{name}: catalog table view")
        ok(pg.locator("[data-testid=unavailable]").count() == 0 and pg.locator("[data-testid=open-import]").count() == 1 and pg.locator("[data-testid=coverage]").count() == 1, f"{name}: catalog import and monitoring coverage are available")
        if name == "desk": pg.screenshot(path=f"{SHOTS}/assets-table.png", full_page=True)

        # Discover: methods enabled only with a provider; cost stated; real call
        pg.goto(f"{R}/ativos/{db['rights_assets'][0]['id']}"); pg.wait_for_selector("[data-testid=search-web]")
        pg.click("[data-testid=search-web]"); pg.wait_for_selector("[data-testid=discover]")
        ok(pg.locator("[data-testid=method-keywords]").is_disabled() and pg.locator("[data-testid=method-marketplace]").is_disabled() and pg.locator("[data-testid=method-brand]").is_disabled(), f"{name}: methods without a working provider are disabled")
        ok(not pg.locator("[data-testid=method-catalog]").is_disabled() and not pg.locator("[data-testid=method-upload]").is_disabled(), f"{name}: Vision-backed methods enabled")
        ok("1 requisição" in pg.inner_text("[data-testid=search-form]") and "50 resultados" in pg.inner_text("[data-testid=limits]"), f"{name}: request cost and provider limitations stated")
        pg.click("[data-testid=run-search]"); pg.wait_for_timeout(2500)
        ok(pg.locator("[data-testid=scope]").count() == 0, f"{name}: no per-search strictness switch; the similarity cut decides what shows")
        ok(len(discover_calls) == 1 and discover_calls[0].get("assetImageId") == img.get("id") and discover_calls[0]["provider"] == "google_vision", f"{name}: one controlled Vision search for the chosen image")
        pg.wait_for_timeout(1500)
        ok(pg.locator("[data-testid=dsim-cut]").count() == 1 and pg.inner_text("[data-testid=dsim-value]") == "60%" and "Semelhança" in pg.inner_text("[data-testid=result-card] >> nth=0"), f"{name}: search results carry the similarity % and the same 60-100% cut as the queue")
        if pg.locator("[data-testid=dsim-show]").count(): 
            ok(pg.locator("[data-testid=result-card]").count() == 1, f"{name}: a result under the cut is hidden from the search results, and said so ({pg.inner_text('[data-testid=dsim-hidden]')})")
            pg.fill("[data-testid=dsim-range]", "100"); pg.wait_for_timeout(300)
            ok(pg.locator("[data-testid=result-card]").count() >= 1 and all("semelhante" not in t.lower() for t in pg.locator("[data-testid=result-card]").all_inner_texts()), f"{name}: at 100% the merely similar ones are gone; Google's exact matches stay")
            pg.fill("[data-testid=dsim-range]", "60"); pg.click("[data-testid=dsim-show]"); pg.wait_for_timeout(300)
        ok(pg.locator("[data-testid=result-card]").count() == 3, f"{name}: results shown as cards")
        ok("Sua imagem" in pg.inner_text("[data-testid=results]") and "Encontrada" in pg.inner_text("[data-testid=results]"), f"{name}: reference vs discovered image")
        ok("bolsa estampada" in pg.inner_text("[data-testid=run-summary]"), f"{name}: Vision entities / best guess shown")
        if name == "desk": pg.screenshot(path=f"{SHOTS}/discover.png", full_page=True)
        pg.click("[data-testid=run-search]"); pg.wait_for_timeout(1500)
        ok("3 já conhecidos" in pg.inner_text("[data-testid=search-form]") and len(db["rights_candidates"]) == 3, f"{name}: repeated search deduplicates (seen again)")
        full = next(c for c in db["rights_candidates"] if c["match_type"] == "full")

        # Review queue
        pg.goto(f"{R}/revisao"); pg.wait_for_selector("[data-testid=queue]", timeout=6000); pg.wait_for_timeout(1200)
        ok(pg.locator("[data-testid=queue-row]").count() == 1 and "2 abaixo do corte, fora da fila" in pg.inner_text("[data-testid=sim-hidden]"), f"{name}: unrelated 'partial' and 'visually similar' images are under the 60% floor and out of the queue, and the screen says so")
        pg.click("[data-testid=sim-show]"); pg.wait_for_timeout(300)
        ok(pg.locator("[data-testid=queue-row]").count() == 3, f"{name}: three results awaiting review")
        ok(full.get("pdq") is not None, f"{name}: found image hashed for the database comparison")
        q = pg.inner_text("[data-testid=queue]")
        ok("Correspondência exata" in q and "Correspondência parcial" in q and "Visualmente semelhante" in q, f"{name}: similarity classes")
        pg.locator("[data-testid=queue-row]").first.click(); pg.wait_for_selector("[data-testid=detail]")
        d = pg.inner_text("[data-testid=detail]")
        ok("/256 bits" not in d and pg.locator("[data-testid=type-box]").count() == 0, f"{name}: technical layers start folded away")
        found = pg.inner_text("[data-testid=ivo-found]"); rec = pg.inner_text("[data-testid=ivo-rec]")
        ok("mesma do seu catálogo" in found and "Está em loja-exemplo.test" in found, f"{name}: what Ivo found is said in plain sentences")
        ok(pg.get_attribute("[data-testid=ivo-rec]", "data-action") in ("confirm", "investigate") and "sugestão" in rec.lower(), f"{name}: Ivo recommends an action for an exact match, as a suggestion")
        order = pg.evaluate("""['compare','ivo-found','ivo-rec','tech-toggle','actions'].map(t => document.querySelector(`[data-testid=detail] [data-testid=${t}]`).getBoundingClientRect().top)""")
        order = order[:4]  # the decision bar stays pinned to the bottom of the panel
        ok(pg.locator("[data-testid=detail] [data-testid=actions]").count() == 1, f"{name}: the decision bar is always there")
        ok(D_RISK(pg) == "50" and pg.get_attribute("[data-testid=detail]", "data-category") == "image_theft" and "Risco" not in pg.inner_text("[data-testid=detail-facts]") and "Correspondência exata" in pg.inner_text("[data-testid=detail-facts]"), f"{name}: the header says match level, place and date; the score only orders the queue ({D_RISK(pg)})")
        if pg.locator("[data-testid=more-actions]").count() == 0: pg.click("[data-testid=more-toggle]")
        ok([pg.locator(f"[data-testid=actions] > div >> nth=0").locator("button").nth(i).inner_text().strip() for i in range(3)] == ["Solicitar remoção", "Uso autorizado", "Não é meu produto"], f"{name}: three main decisions, the rest under 'Mais'")
        ok(order == sorted(order), f"{name}: panel order is images, what was found, recommendation, details, decision {order}")
        ok(pg.locator("[data-testid=detail-pos]").inner_text().strip().startswith("1 de 3"), f"{name}: position in the queue is shown")
        if name == "mob": pg.screenshot(path=f"{SHOTS}/review-mobile-panel.png")
        pg.click("[data-testid=tech-toggle]"); pg.wait_for_selector("[data-testid=tech]")
        d = pg.inner_text("[data-testid=detail]")
        ok("/256 bits" in d and "Google Vision" in d and re.search(r"Semelhança \d+%", pg.inner_text("[data-testid=detail-sim]")), f"{name}: separate evidence layers, PDQ in bits, and the image similarity as a percentage")
        ok("não prova violação" in d, f"{name}: similarity is not presented as infringement")
        rb = pg.inner_text("[data-testid=risk-box]")
        ok("50/100" in rb and "Imagem idêntica" in rb and "+50" in rb and "não é probabilidade" in rb, f"{name}: the score explains which signals added points, and is not a probability")
        if name == "desk":
            pg.screenshot(path=f"{SHOTS}/review.png", full_page=True)
            # Theme: light by default, dark by choice, remembered
            bg = lambda: pg.evaluate("getComputedStyle(document.querySelector('[data-testid=detail]')).backgroundColor")
            ok(pg.evaluate("document.documentElement.dataset.theme") is None and bg() == "rgb(255, 255, 255)", f"light theme by default {bg()}")
            pg.click("[data-testid=theme-dark]"); pg.wait_for_timeout(200)
            ok(pg.evaluate("document.documentElement.dataset.theme") == "dark" and bg() == "rgb(23, 25, 30)" and pg.evaluate("localStorage.getItem('forma-theme')") == "dark", f"dark theme by choice, remembered {bg()}")
            pg.screenshot(path=f"{SHOTS}/review-dark.png", full_page=True)
            pg.click("[data-testid=theme-light]"); pg.wait_for_timeout(200)
            ok(pg.evaluate("document.documentElement.dataset.theme") is None, "back to light")
            pg.click("[data-testid=detail] [data-testid=fullscreen]"); pg.wait_for_timeout(300)
            ok(pg.locator("[role=dialog][aria-modal=true]").count() == 1, "comparison opens fullscreen")
            pg.screenshot(path=f"{SHOTS}/compare-fullscreen.png")
            pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
        ok(pg.locator("[data-testid=type-box]").count() == 1 and "Sugestão" in pg.inner_text("[data-testid=type-box]"), f"{name}: suggested violation type shown as a suggestion")
        pg.select_option("[data-testid=set-type]", "copyright"); pg.wait_for_timeout(500)
        ok(any(c.get("violation_type") == "copyright" for c in db["rights_candidates"]), f"{name}: a person sets the violation type")
        # Logo detection as a separate signal
        pg.click("[data-testid=logo-check]"); pg.wait_for_timeout(1200)
        ok("Ateliê (0.71)" in pg.inner_text("[data-testid=layers]"), f"{name}: logo detection shown as its own layer")
        # Keyboard: dismiss the partial one with a reason
        part = next(c for c in db["rights_candidates"] if c["match_type"] == "partial")
        if name == "mob": pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
        pg.locator("[data-testid=queue-row]", has_text="Post de blog").click(); pg.wait_for_timeout(300)
        if name == "desk":
            pg.keyboard.press("d"); pg.wait_for_selector("[data-testid=reason-box]")
        else:
            pg.click("[data-testid=act-dismiss]")
        pg.select_option("[data-testid=reason]", label="Imagem diferente"); pg.click("[data-testid=reason-save]"); pg.wait_for_timeout(900)
        ok(part["status"] == "dismissed" and part["review_reason"] == "Imagem diferente", f"{name}: dismissed with a reason")
        ok(pg.locator("[data-testid=undo]").count() == 1 and "Descartado" in pg.inner_text("[data-testid=undo]"), f"{name}: the decision is acknowledged with an undo")
        ok(pg.locator("[data-testid=detail]").count() == 1 and "Post de blog" not in pg.inner_text("[data-testid=detail] h2"), f"{name}: the panel moves on to the next result by itself")
        ok(pg.locator("[data-testid=type-box]").count() == 1, f"{name}: technical details stay open while moving through the queue")
        if name == "mob": pg.keyboard.press("Escape"); pg.goto(f"{R}/revisao"); pg.wait_for_selector("[data-testid=queue]"); pg.wait_for_timeout(600)
        # Bulk: review later
        pg.locator("[data-testid=queue] input[type=checkbox]").last.check(); pg.wait_for_selector("[data-testid=bulk]")
        pg.click("[data-testid=bulk] >> text=Revisar depois"); pg.wait_for_timeout(900)
        sim = next(c for c in db["rights_candidates"] if c["match_type"] == "similar")
        ok(sim["status"] == "later", f"{name}: bulk 'review later'")
        # Filters, list, selection and panel stay in sync
        if name == "desk":
            pg.goto(f"{R}/revisao"); pg.wait_for_selector("[data-testid=queue]"); pg.wait_for_timeout(700)
            ok("Tênis" in pg.inner_text("[data-testid=detail] h2") or pg.locator("[data-testid=detail]").count() == 1, "desk: first valid result is selected on arrival")
            first_title = pg.inner_text("[data-testid=detail] h2")
            pg.click("[data-testid=tab-closed]"); pg.wait_for_timeout(400)
            ok("Post de blog" in pg.inner_text("[data-testid=detail] h2") and pg.locator("[data-testid=queue-row]").count() == 1, "desk: changing tab moves the panel to a result of that tab")
            pg.click("[data-testid=tab-confirmed]"); pg.wait_for_timeout(400)
            ok(pg.locator("[data-testid=detail]").count() == 0 and "Selecione um resultado" in pg.inner_text("[data-testid=review]"), "desk: panel is cleared when the filtered list is empty")
            pg.keyboard.press("d"); pg.wait_for_timeout(200)
            ok(pg.locator("[data-testid=reason-box]").count() == 0 and part["status"] == "dismissed" and full["status"] == "new", "desk: no action can reach a result that is not on screen")
            pg.click("[data-testid=tab-new]"); pg.wait_for_timeout(400)
            ok(pg.inner_text("[data-testid=detail] h2") == first_title, "desk: back to the first tab, a valid result is selected again")
            pg.fill("[data-testid=review] input[placeholder]", "zzz-nada"); pg.wait_for_timeout(300)
            ok(pg.locator("[data-testid=detail]").count() == 0, "desk: search with no results clears the panel")
            pg.fill("[data-testid=review] input[placeholder]", ""); pg.wait_for_timeout(300)
            # Undo: the last decision goes back to what it was, and the panel returns to that result
            pg.locator("[data-testid=queue-row]").first.click(); pg.wait_for_timeout(200)
            pg.keyboard.press("l"); pg.wait_for_selector("[data-testid=undo]"); pg.wait_for_timeout(600)
            ok(full["status"] == "later" and pg.locator("[data-testid=queue-row]").count() == 0, "desk: 'later' with the keyboard empties the queue")
            pg.keyboard.press("z"); pg.wait_for_timeout(1000)
            ok(full["status"] == "new" and full["review_reason"] is None and pg.locator("[data-testid=undo]").count() == 0, "desk: undo restores the previous decision")
            ok(pg.inner_text("[data-testid=detail] h2") == first_title and pg.locator("[data-testid=tab-new]").get_attribute("aria-selected") == "true", "desk: after undo the panel is back on that result")
            # Filters are folded away, and say how many are on
            ok(pg.locator("[data-testid=filters]").count() == 0, "desk: filters start folded")
            pg.click("[data-testid=filters-toggle]"); pg.select_option("[data-testid=filter-level]", "low"); pg.wait_for_timeout(300)
            ok(pg.locator("[data-testid=queue-row]").count() == 0 and "1" in pg.inner_text("[data-testid=filters-toggle]"), "desk: priority filter applies and is counted")
            pg.click("[data-testid=filters-clear]"); pg.wait_for_timeout(300)
            ok(pg.locator("[data-testid=queue-row]").count() == 1, "desk: clearing filters brings the list back")
            # Repeats: the same image file on another page is one row; the decision covers one site by default
            twin = {**full, "id": str(uuid.uuid4()), "url": "https://outra-loja.test/produto/9", "domain": "outra-loja.test", "title": "Bolsa em outra loja", "created_at": now()}
            same = {**full, "id": str(uuid.uuid4()), "url": full["url"] + "?utm_source=x", "title": "Mesma página de novo", "image_url": None, "storage_path": None, "pdq": None, "created_at": now()}
            db["rights_candidates"] += [twin, same]
            pg.reload(); pg.wait_for_selector("[data-testid=queue]", timeout=8000); pg.wait_for_timeout(900)
            ok(pg.locator("[data-testid=queue-row]").count() == 2 and "×2" in pg.inner_text("[data-testid=queue]"), f"desk: the same image on two pages is one row {pg.locator('[data-testid=queue-row]').count()}")
            ok("3 ocorrências em 2 linhas" in pg.inner_text("[data-testid=queue-count]"), "desk: the count says findings and rows")
            pg.locator("[data-testid=queue-row]", has_text="Bolsa").first.click(); pg.wait_for_selector("[data-testid=group-box]")
            ok(pg.locator("[data-testid=group-item]").count() == 2 and "2 páginas de 2 sites" in pg.inner_text("[data-testid=ivo-found]"), "desk: the panel lists the repeats and says where they are")
            pg.screenshot(path=f"{SHOTS}/review-group.png", full_page=True)
            pg.click("[data-testid=act-dismiss]"); pg.wait_for_selector("[data-testid=apply-group]")
            ok(not pg.locator("[data-testid=apply-group]").is_checked() and "sites diferentes" in pg.inner_text("[data-testid=reason-box]"), "desk: repeats on different sites are not decided together by default")
            pg.check("[data-testid=apply-group]"); pg.click("[data-testid=reason-save]"); pg.wait_for_timeout(900)
            ok(twin["status"] == "dismissed" and full["status"] == "dismissed", "desk: the decision covers the whole group when asked")
            pg.keyboard.press("z"); pg.wait_for_timeout(1000)
            ok(twin["status"] == "new" and full["status"] == "new", "desk: undo restores every finding of the group")
            pg.click("[data-testid=filters-toggle]") if pg.locator("[data-testid=filters]").count() == 0 else None
            pg.uncheck("[data-testid=group-toggle]"); pg.wait_for_timeout(300)
            ok(pg.locator("[data-testid=queue-row]").count() == 3, "desk: grouping can be turned off")
            db["rights_candidates"].remove(twin); db["rights_candidates"].remove(same)
        if name == "desk":
            nm = {**full, "id": str(uuid.uuid4()), "url": "https://nada-a-ver.test/x", "domain": "nada-a-ver.test", "title": "Produto de outra marca", "image_url": None, "storage_path": None, "status": "new", "investigation_id": None, "created_at": now()}
            db["rights_candidates"].append(nm)
            pg.goto(f"{R}/revisao/{nm['id']}"); pg.reload(); pg.wait_for_selector("[data-testid=act-notmine]", timeout=8000); pg.wait_for_timeout(400)
            pg.click("[data-testid=act-notmine]"); pg.wait_for_timeout(900)
            ok(nm["status"] == "dismissed" and nm["review_reason"] == "Não é meu produto" and pg.locator("[data-testid=undo]").count() == 1, f"desk: 'not my product' is one click, with a reason and an undo ({nm['status']}, {nm['review_reason']})")
            db["rights_candidates"].remove(nm)
        # Similarity cut: a percentage per finding, a slider from 60% to 100%, nothing deleted
        if name == "desk":
            img0 = db["rights_asset_images"][0]
            p70 = "".join(("1" if ch == "0" else "0") if i < 77 else ch for i, ch in enumerate(img0["pdq"]))
            alike = {**full, "id": str(uuid.uuid4()), "url": "https://parecida.test/x", "domain": "parecida.test", "title": "Produto só parecido", "image_url": "https://parecida.test/foto.jpg", "match_type": "similar", "asset_image_id": None, "pdq": p70, "sha256": None, "status": "new", "investigation_id": None, "created_at": now()}
            db["rights_candidates"].append(alike)
            pg.goto(f"{R}/revisao"); pg.reload(); pg.wait_for_selector("[data-testid=sim-cut]", timeout=8000); pg.wait_for_timeout(700)
            row = pg.locator("[data-testid=queue-row]", has_text="Produto só parecido")
            ok(pg.inner_text("[data-testid=sim-value]") == "60%" and row.count() == 1 and "70%" in row.inner_text(), f"desk: each finding shows its similarity; the cut starts at the brand's level ({row.inner_text() if row.count() else '-'})")
            pg.fill("[data-testid=sim-range]", "80"); pg.wait_for_timeout(300)
            ok(pg.locator("[data-testid=queue-row]", has_text="Produto só parecido").count() == 0 and "1 abaixo do corte" in pg.inner_text("[data-testid=sim-hidden]"), f"desk: raising the cut takes the merely similar one out of the queue, and says so ({pg.inner_text('[data-testid=sim-hidden]')})")
            ok(alike["status"] == "new" and pg.locator("[data-testid=queue-row]").count() >= 1, "desk: nothing is deleted or decided by the cut; exact and partial matches stay")
            pg.click("[data-testid=tab-all]"); pg.wait_for_timeout(300)
            ok(pg.locator("[data-testid=queue-row]", has_text="Produto só parecido").count() == 1, "desk: what is below the cut is still in 'Todas'")
            pg.click("[data-testid=tab-new]"); pg.click("[data-testid=sim-save]"); pg.wait_for_timeout(700)
            ok(db["rights_settings"] and db["rights_settings"][0].get("min_similarity") == 80, "desk: the level can be saved as the brand's default")
            db["rights_settings"].clear(); db["rights_candidates"].remove(alike)
        if name == "desk":
            pg.goto(f"{R}/marca"); pg.reload(); pg.wait_for_selector("[data-testid=bp-sim-range]", timeout=8000); pg.wait_for_timeout(600)
            ok(pg.get_attribute("[data-testid=bp-sim-range]", "min") == "60" and pg.get_attribute("[data-testid=bp-sim-range]", "max") == "100" and pg.inner_text("[data-testid=bp-sim-value]") == "60%" and pg.locator("[data-testid=bp-scope]").count() == 0, "desk: Minha marca has the 60-100% similarity slider in place of the two-option switch")
            pg.goto(f"{R}/revisao"); pg.wait_for_selector("[data-testid=queue]", timeout=8000); pg.wait_for_timeout(500)
        # Removal request and allowlist (desk): the brand asks, a case is created, nothing is sent; authorizing can cover future uses
        if name == "desk":
            mk = lambda t, u, d: {**full, "id": str(uuid.uuid4()), "url": u, "domain": d, "title": t, "image_url": full["image_url"], "status": "new", "investigation_id": None, "created_at": now()}
            td = mk("Anúncio para remover", "https://copiador.test/oferta/1", "copiador.test"); rs = mk("Loja parceira", "https://parceiro.test/produto/2", "parceiro.test"); mp = {**mk("Anúncio no marketplace", "https://www.shopee.com.br/produto/3", "shopee.com.br"), "seller": "Loja da Ana"}
            db["rights_candidates"] += [td, rs, mp]; n_inv = len(db["rights_investigations"])
            pg.goto(f"{R}/revisao/{td['id']}"); pg.reload(); pg.wait_for_selector("[data-testid=act-takedown]", timeout=8000)
            pg.click("[data-testid=act-takedown]"); pg.wait_for_selector("[data-testid=takedown-box]")
            ok(pg.locator("[data-testid=takedown-go]").is_disabled() and "Nada é enviado automaticamente" in pg.inner_text("[data-testid=takedown-box]"), "desk: a removal request needs the authorization statement, and says nothing is sent")
            pg.check("[data-testid=takedown-owns]"); pg.click("[data-testid=takedown-go]"); pg.wait_for_timeout(1200)
            made = [i for i in db["rights_investigations"] if i["candidate_id"] == td["id"]]
            ok(len(db["rights_investigations"]) == n_inv + 1 and len(made) == 1 and td["status"] == "investigating" and td["investigation_id"] == made[0]["id"], "desk: approving a removal creates one case and links the finding")
            ok("Remoção solicitada pela marca" in (made[0].get("notes") or "") and made[0].get("platform") == "website", f"desk: the case records the request and the platform {made[0].get('platform')}")
            pg.goto(f"{R}/revisao/{rs['id']}"); pg.wait_for_selector("[data-testid=act-authorized]", timeout=8000); pg.wait_for_timeout(400)
            pg.click("[data-testid=act-authorized]"); pg.check("[data-testid=allow-future]"); pg.click("[data-testid=reason-save]"); pg.wait_for_timeout(1000)
            ok(rs["status"] == "authorized" and any(a["kind"] == "domain" and a["value"] == "parceiro.test" for a in db["rights_authorized"]), "desk: authorizing with future uses adds the store's domain to the allowlist")
            pg.goto(f"{R}/revisao/{mp['id']}"); pg.wait_for_selector("[data-testid=act-authorized]", timeout=8000); pg.wait_for_timeout(400)
            pg.click("[data-testid=act-authorized]"); box = pg.inner_text("[data-testid=reason-box]")
            ok("Loja da Ana" in box and "nunca é liberado inteiro" in box, "desk: on a marketplace only the seller can be authorized")
            pg.check("[data-testid=allow-future]"); pg.click("[data-testid=reason-save]"); pg.wait_for_timeout(1000)
            ok(any(a["kind"] == "seller" and a["value"] == "loja da ana" for a in db["rights_authorized"]) and not any(a["value"] == "shopee.com.br" for a in db["rights_authorized"]), "desk: the marketplace itself is never added to the allowlist")
            for x in (td, rs, mp): db["rights_candidates"].remove(x)
            db["rights_investigations"].remove(made[0]); db["rights_authorized"][:] = [a for a in db["rights_authorized"] if a["value"] not in ("parceiro.test", "loja da ana")]
        if name == "desk":
            ok(pg.locator("[data-testid=client-switch]").count() == 0, "desk: a client does not get a client switcher")
            agency[:] = [{"workspace_id": WS, "name": "Ateliê Teste", "brand": None, "pending": 2}, {"workspace_id": "99999999-2222-3333-4444-555555555555", "name": "Outra Marca", "brand": "Outra", "pending": 5}]
            pg.goto(f"{R}/revisao"); pg.reload(); pg.wait_for_selector("[data-testid=client-switch]", timeout=8000)
            ok(pg.locator("[data-testid=client-switch] option").count() == 2 and "Outra · 5" in pg.inner_text("[data-testid=client-switch]"), "desk: Forma staff can switch client from inside Ivo, with what is waiting in each")
            pg.select_option("[data-testid=client-switch] select", "99999999-2222-3333-4444-555555555555"); pg.wait_for_timeout(300)
            ok(pg.evaluate("location.hash") == "#/rights/99999999-2222-3333-4444-555555555555/revisao", f"desk: switching keeps the same screen {pg.evaluate('location.hash')}")
            pg.goto(f"{R}/revisao"); pg.reload(); pg.wait_for_selector("[data-testid=to-control]", timeout=8000)
            ok(pg.get_attribute("[data-testid=to-control]", "href") == "#/admin", "desk: Forma staff have a link back to Control inside the agent")
            agency[:] = []
            pg.reload(); pg.wait_for_selector("[data-testid=back-workspace]", timeout=8000); pg.wait_for_timeout(600)
            ok(pg.locator("[data-testid=to-control]").count() == 0, "desk: a customer never sees the Control link")
        # Minha marca: one place for the site, bulk references (photos and logos), what is protected and the scan
        if name == "desk":
            pg.goto(f"{R}/marca"); pg.wait_for_selector("[data-testid=brand-page]", timeout=8000); pg.wait_for_timeout(500)
            page_txt = pg.inner_text("[data-testid=brand-page]")
            ok(all(pg.locator(f"[data-testid={t}]").count() == 1 for t in ["brand-site", "brand-drop", "brand-library", "brand-scan"]) and "Arraste as imagens" in page_txt, "desk: brand set-up has site, bulk references, library and scan in one place")
            ok(pg.locator("nav a", has_text="Minha marca").count() >= 1, "desk: 'Minha marca' is in the sidebar")
            if db["rights_settings"] and db["rights_settings"][0].get("brand", {}).get("website"):
                pg.reload(); pg.wait_for_selector("[data-testid=brand-page]", timeout=8000); pg.wait_for_timeout(900)
                ok(pg.input_value("[data-testid=bp-site]") == db["rights_settings"][0]["brand"]["website"], f"desk: opening the page directly shows the saved brand and site ({pg.input_value('[data-testid=bp-site]')})")
            if db["rights_settings"]:
                db["rights_settings"][0]["brand"] = {**db["rights_settings"][0].get("brand", {}), "website": "https://atelie-teste.test", "auto_sync": True}
                pg.reload(); pg.wait_for_selector("[data-testid=catalog-sync-now]", timeout=8000)
                ok("produtos importados de" in pg.inner_text("[data-testid=catalog-sync-idle]"), "desk: Minha marca always says how many products came from the site, with a way to import the rest")
                before = len(catalog_calls); n0 = len(db["rights_assets"])
                pg.click("[data-testid=catalog-sync-now]"); pg.wait_for_timeout(1800)
                ok(len(catalog_calls) == before + 1 and pg.locator("[data-testid=catalog-sync]").count() == 1, f"desk: the site can be re-read on demand, with the result said on screen ({pg.inner_text('[data-testid=catalog-sync]')[:80]})")
                del db["rights_assets"][n0:]; db["rights_settings"][0]["brand"]["auto_sync"] = False
                pg.reload(); pg.wait_for_selector("[data-testid=brand-page]", timeout=8000); pg.wait_for_timeout(600)
            n_a, n_i = len(db["rights_assets"]), len(db["rights_asset_images"])
            pg.click("[data-testid=bp-kind-logo]")
            pg.set_input_files("[data-testid=bp-files]", ["/tmp/rights_evidence.png", "/tmp/rights_original.jpg"]); pg.wait_for_timeout(3500)
            prog = pg.inner_text("[data-testid=bp-progress]")
            new = db["rights_assets"][n_a:]
            ok(len(new) == 1 and new[0]["kind"] == "logo" and new[0]["name"] == "rights evidence" and len(db["rights_asset_images"]) == n_i + 1, f"desk: each new file becomes one reference of the chosen kind {[(x['name'], x['kind']) for x in new]}")
            ok("1 referência nova" in prog and "1 já estavam no acervo" in prog, f"desk: a file already in the library is skipped, and that is said ({prog})")
            pg.locator("[data-testid=bp-item]", has_text="rights evidence").hover(); pg.locator("[data-testid=bp-item]", has_text="rights evidence").locator("[data-testid=bp-remove]").click(); pg.wait_for_timeout(700)
            ok(new[0].get("archived_at") and pg.locator("[data-testid=bp-item]", has_text="rights evidence").count() == 0, "desk: a reference can be taken out of monitoring from the same page")
            db["rights_assets"].remove(new[0]); db["rights_asset_images"][:] = db["rights_asset_images"][:n_i]
            pg.screenshot(path=f"{SHOTS}/brand.png", full_page=True)
        # A one-off upload of something that is not in the catalog: the nearest catalog image is NOT shown as "yours"
        if name == "desk":
            img0 = db["rights_asset_images"][0]
            up = {**db["rights_discovery_runs"][0], "id": str(uuid.uuid4()), "asset_image_id": None, "asset_id": None, "source_kind": "upload", "summary": {"upload_path": img0["storage_path"]}}
            far = "".join("1" if ch == "0" else "0" for ch in img0["pdq"])
            odd = {**full, "id": str(uuid.uuid4()), "url": "https://outra-marca.test/camisa", "domain": "outra-marca.test", "title": "Camisa de outra marca", "asset_image_id": None, "asset_id": None, "match_type": "similar", "pdq": far, "sha256": None, "status": "new", "investigation_id": None, "discovery_run_id": up["id"], "created_at": now()}
            db["rights_discovery_runs"].append(up); db["rights_candidates"].append(odd)
            pg.goto(f"{R}/revisao/{odd['id']}"); pg.reload(); pg.wait_for_selector("[data-testid=detail]", timeout=8000); pg.wait_for_timeout(600)
            det = pg.inner_text("[data-testid=detail]")
            ok("Imagem enviada (fora do catálogo)" in det and "Evidência incompleta" in det and pg.get_attribute("[data-testid=ivo-rec]", "data-action") == "check", "desk: an unrelated catalog image is never shown as the original of an uploaded search")
            db["rights_candidates"].remove(odd); db["rights_discovery_runs"].remove(up)
        # A finding without images: incomplete evidence, image copy cannot be confirmed, original can be linked by hand
        bare = {"id": str(uuid.uuid4()), "source": "google_vision", "url": "https://rede-social.test/p/abc", "domain": "rede-social.test", "title": "Post sem imagem", "seller": None, "price": None, "currency": None,
                "image_url": None, "storage_path": None, "pdq": None, "pdq_quality": None, "status": "new", "match_type": "partial", "asset_id": None, "asset_image_id": None, "violation_type": "copyright",
                "review_reason": None, "reviewed_at": None, "investigation_id": None, "logo": None, "last_seen_at": now(), "discovery_run_id": None, "raw": {"match": "partial", "kind": "page"}, "created_at": now()}
        db["rights_candidates"].append(bare)
        pg.goto(f"{R}/revisao/{bare['id']}"); pg.reload(); pg.wait_for_selector("[data-testid=evidence-box]", timeout=8000)
        ok("Faltam a imagem original e a imagem encontrada" in pg.inner_text("[data-testid=evidence-box]"), f"{name}: incomplete evidence is stated, with what is missing")
        ok(pg.get_attribute("[data-testid=detail]", "data-priority") != "high" and pg.get_attribute("[data-testid=ivo-rec]", "data-action") == "check", f"{name}: a finding without images is never high priority, and Ivo says to check first")
        pg.click("[data-testid=act-confirm]"); pg.wait_for_selector("[data-testid=reason-box]")
        ok(pg.locator("[data-testid=confirm-blocked]").count() == 1 and pg.locator("[data-testid=reason-save]").is_disabled(), f"{name}: image copy cannot be confirmed without both images")
        pg.select_option("[data-testid=confirm-type]", "impersonation"); pg.wait_for_timeout(200)
        ok(pg.locator("[data-testid=confirm-blocked]").count() == 0 and not pg.locator("[data-testid=reason-save]").is_disabled(), f"{name}: other problem types (brand use) remain available")
        pg.click("[data-testid=reason-box] >> text=Cancelar"); pg.wait_for_timeout(200)
        pg.select_option("[data-testid=evidence-asset]", index=1); pg.wait_for_selector("[data-testid=evidence-image]")
        pg.locator("[data-testid=evidence-image]").first.click(); pg.click("[data-testid=evidence-link]"); pg.wait_for_timeout(900)
        ok(bare["asset_image_id"] in [i["id"] for i in db["rights_asset_images"]] and bare["asset_id"], f"{name}: original image linked by hand and recorded")
        ok("sem a imagem em si" in pg.inner_text("[data-testid=evidence-box]"), f"{name}: still incomplete while the found image is missing, and says so")
        db["rights_candidates"].remove(bare)
        if name == "mob": pg.keyboard.press("Escape")
        # Investigate the exact match
        pg.goto(f"{R}/revisao/{full['id']}"); pg.wait_for_selector("[data-testid=act-investigate]", timeout=6000)
        links = pg.locator("[data-testid=source-links] a")
        hrefs = [links.nth(i).get_attribute("href") for i in range(links.count())]
        ok(full["url"] in hrefs and (full["image_url"] in hrefs or full["image_url"] == full["url"]), f"{name}: page link and matched-image link both offered")
        ok(pg.locator("[data-testid=detail] [data-testid=site-warning]").count() == 1 and "não baixe nada" in pg.inner_text("[data-testid=detail] [data-testid=site-warning]"), f"{name}: an unknown site carries a caution next to its link")
        pg.click("[data-testid=act-investigate]"); pg.click("[data-testid=investigate-go]"); pg.wait_for_selector("[data-testid=case]", timeout=6000); pg.wait_for_timeout(700)
        inv = db["rights_investigations"][0]
        ok(full["status"] == "investigating" and full["investigation_id"] == inv["id"], f"{name}: finding linked to the new case")
        ok(pg.inner_text("[data-testid=case-id]") == "RC-0001", f"{name}: case ID")
        pg.select_option("[data-testid=case-priority]", "high"); pg.wait_for_timeout(400)
        pg.select_option("[data-testid=case-status]", "in_review"); pg.wait_for_timeout(400)
        ok(inv["priority"] == "high" and inv["status"] == "in_review", f"{name}: case priority and status")
        ok(pg.locator("[data-testid=case-reviewer] option").count() == 3, f"{name}: reviewers are workspace members")
        pg.click("[data-testid=preserve]"); pg.wait_for_timeout(900)
        ok(len(db["rights_evidence"]) == 2 and "e" * 64 in pg.inner_text("[data-testid=evidence]"), f"{name}: evidence preserved with hash and timestamp")
        pg.set_input_files("[data-testid=evidence-file]", "/tmp/rights_evidence.png"); pg.wait_for_timeout(1000)
        ok(len(db["rights_evidence"]) == 3, f"{name}: screenshot uploaded as evidence")
        pg.fill("[data-testid=case-notes]", "Anúncio ainda ativo em 28/11."); pg.click("[data-testid=save-notes]"); pg.wait_for_timeout(500)
        ok(inv["notes"] == "Anúncio ainda ativo em 28/11.", f"{name}: case notes saved")
        pg.click("[data-testid=ai-draft]"); pg.wait_for_timeout(700)
        ok("Gerado por IA" in pg.inner_text("[data-testid=draft]"), f"{name}: AI draft labelled")
        pg.locator("[data-testid=draft] textarea").fill("Prezados, solicitamos a análise do anúncio loja-exemplo.test/produto/1.")
        pg.locator("[data-testid=draft] button", has_text="Salvar").click(); pg.wait_for_timeout(500)
        pg.locator("[data-testid=draft] button", has_text="Aprovar").click(); pg.wait_for_timeout(500)
        ok(db["rights_drafts"][0]["status"] == "approved", f"{name}: notice approved by a person, not sent {db['rights_drafts'][0]['status'], db['rights_drafts'][0]['body'][-50:], [u for _, u in log if 'rights_drafts' in u][-4:]}")
        pg.wait_for_timeout(700)
        ok(inv.get("enforcement_status") == "approved", f"{name}: case moves to 'approved' after a person approves the notice ({inv.get('enforcement_status')})")
        pg.click("[data-testid=mark-filed]"); pg.wait_for_timeout(500)
        ok(inv.get("enforcement_status") == "filed", f"{name}: a person records the filing")
        pg.click("[data-testid=recheck]"); pg.wait_for_timeout(700)
        ok("página ainda no ar" in pg.inner_text("[data-testid=removal-check]"), f"{name}: server page check shown separately")
        tl = pg.inner_text("[data-testid=timeline]")
        ok("Caso aberto" in tl and "Evidência adicionada" in tl, f"{name}: case timeline")
        ok(pg.locator("[data-testid=compare]").count() >= 1, f"{name}: side-by-side comparison in the case")
        if name == "desk": pg.screenshot(path=f"{SHOTS}/case.png", full_page=True)
        ok(not any(re.search(r"/api/.*(send|report|submit)", u) for _, u in log), f"{name}: nothing sent or reported")

        # Overview with data; later phases clearly unavailable
        pg.goto(R); pg.wait_for_timeout(900)
        mt = pg.locator("[data-testid=metric]").all_inner_texts()
        ok(len(mt) == 4 and mt[1].strip().startswith("1") and all(("agora" in x or "desde o início" in x) for x in mt), f"{name}: four indicators with real data, each saying if it is current or cumulative ({[x.split(chr(10))[0] for x in mt]})")
        ov = pg.inner_text("[data-testid=overview]")
        ok(pg.locator("[data-testid=overview][data-mode=recurring]").count() == 1 and pg.locator("[data-testid=onboarding], [data-testid=agent-hero-rights], [data-testid=other-agents]").count() == 0, f"{name}: returning customer gets the operational home, no hero, checklist or other-agent ads")
        ok(pg.locator("[data-testid=ivo-summary]").count() == 1 and pg.locator("[data-testid=new-scan]").count() == 1 and "Monitoramento" in ov and "Atividade recente" in ov, f"{name}: Ivo says what he did, with monitoring status and recent activity")
        ok("US$" not in ov and "Varreduras no mês" not in ov, f"{name}: credits and limits live in settings, not on the home")
        ch = pg.inner_text("[data-testid=charts]")
        ok(pg.locator("[data-testid=chart-weeks]").count() == 1 and pg.locator("[data-testid=chart-platforms] li").count() >= 1 and "por semana" in ch.lower() and pg.locator("[data-testid=removal-rate]").count() == 1, f"{name}: charts come from the records")
        ok(pg.title().startswith("Visão geral · Ivo · "), f"{name}: browser tab names the page and the agent ({pg.title()})")
        if name == "desk": pg.screenshot(path=f"{SHOTS}/overview.png", full_page=True)
        for path, tid in [("/vendedores", "sellers"), ("/notificacoes", "notices-page"), ("/relatorios", "reports"), ("/configuracoes", "settings"), ("/ajuda", "help")]:
            pg.goto(f"{R}{path}"); pg.wait_for_selector(f"[data-testid={tid}]", timeout=5000)
        pg.goto(f"{R}/relatorios"); pg.wait_for_timeout(300)
        wk = pg.inner_text("[data-testid=weekly-report]")
        ok(pg.locator("[data-testid=weekly-number]").count() == 6 and "Novas ocorrências detectadas" in wk and "Cobertura" in wk, f"{name}: weekly report from the records")
        ok("E-mail: não configurado" in wk and "Slack: não configurado" in wk and "nada é enviado sozinho" in wk, f"{name}: delivery channels say they are not connected")
        rep = pg.inner_text("[data-testid=reports]")
        ok("Estimativa" in rep and "Premissa: 1 unidade por anúncio" in rep and "confirmadas pelo servidor" in rep, f"{name}: reports separate verified facts from the labelled estimate")
        pg.goto(f"{R}/configuracoes"); pg.wait_for_selector("[data-testid=save-settings]")
        if not pg.locator("[data-testid=weekly]").is_checked(): pg.click("[data-testid=weekly]")
        if name == "desk":
            db["rights_assets"][0]["source_url"] = "https://atelie-teste.test/products/antigo"
            pg.reload(); pg.wait_for_selector("[data-testid=save-settings]"); pg.wait_for_timeout(500)
            if not pg.locator("[data-testid=weekly]").is_checked(): pg.click("[data-testid=weekly]")
            pg.fill("[data-testid=brand-name]", "Ateliê Teste"); pg.click("[data-testid=save-settings]"); pg.wait_for_timeout(400)
            ok("Informe o site oficial" in pg.inner_text("[data-testid=settings]") and not db["rights_settings"], "desk: the official site is required with the brand name")
            pg.fill("[data-testid=brand-website]", "https://atelie-teste.test"); pg.fill("[data-testid=brand-alt_names]", "Atelie T, AT")
            ok(pg.input_value("[data-testid=weight-image-exact]") == "50" and pg.input_value("[data-testid=weight-clone-domain]") == "15", "desk: risk weights start at the defaults")
            pg.fill("[data-testid=weight-image-exact]", "70")
        pg.fill("[data-testid=budget-input]", "25"); pg.click("[data-testid=save-settings]"); pg.wait_for_timeout(500)
        if name == "desk":
            st = db["rights_settings"][0]
            ok(st["brand"]["website"] == "https://atelie-teste.test" and st["brand"]["alt_names"] == ["Atelie T", "AT"] and st["risk_weights"]["image"]["exact"] == 70, f"desk: brand profile and weights saved {st.get('brand')}")
            n_assets = len(db["rights_assets"])
            pg.goto(f"{R}"); pg.wait_for_selector("[data-testid=catalog-sync]", timeout=8000); pg.wait_for_timeout(1500)
            ok(len(catalog_calls) == 1 and catalog_calls[0].get("url") == "https://atelie-teste.test", f"desk: saving the official site triggers one catalog read {catalog_calls}")
            ok(len(db["rights_assets"]) == n_assets + 1 and db["rights_assets"][-1]["name"] == "Produto novo do site" and "1 produtos novos" in pg.inner_text("[data-testid=catalog-sync]"), f"desk: only the product that was not in the library is imported")
            pg.reload(); pg.wait_for_selector("[data-testid=overview]", timeout=8000); pg.wait_for_timeout(900)
            ok(len(catalog_calls) == 1 and pg.locator("[data-testid=catalog-sync]").count() == 0, "desk: the site is not read again on the same day")
            pg.goto(f"{R}/revisao/{full['id']}"); pg.wait_for_selector("[data-testid=detail]", timeout=8000); pg.wait_for_timeout(400)
            ok(D_RISK(pg) in ("70", "90"), f"desk: a changed weight changes the score without code {D_RISK(pg)}")
            db["rights_assets"].pop(); st["risk_weights"] = {}; st["brand"] = {**st["brand"], "auto_sync": False}
            pg.goto(f"{R}/configuracoes"); pg.reload(); pg.wait_for_selector("[data-testid=save-settings]")
        ok(db["rights_settings"] and db["rights_settings"][0].get("weekly_scan") is True and float(db["rights_settings"][0].get("monthly_budget_usd")) == 25, f"{name}: weekly scan and budget saved ({db['rights_settings'][:1]})")
        pg.goto(f"{R}/vendedores"); pg.wait_for_selector("[data-testid=auth-value]")
        pg.fill("[data-testid=auth-value]", f"revenda-{name}.test"); pg.click("[data-testid=auth-add]"); pg.wait_for_timeout(500)
        ok(any(x.get("value") == f"revenda-{name}.test" for x in db["rights_authorized"]), f"{name}: authorized domain added")
        pg.goto(f"{R}/vendedores"); pg.wait_for_timeout(300)
        ok("loja-exemplo.test" in pg.inner_text("[data-testid=sellers]"), f"{name}: domains aggregated from real findings")

        # Layout: no horizontal overflow on any page
        if name == "desk":
            bad = []
            pages = ["", "/descobrir", "/ativos", f"/ativos/{db['rights_assets'][0]['id']}", "/revisao", f"/revisao/{full['id']}", "/casos", f"/casos/{inv['id']}", "/vendedores", "/notificacoes", "/relatorios", "/configuracoes", "/ajuda"]
            for w in [320, 375, 390, 430, 768, 1024, 1440]:
                pg.set_viewport_size({"width": w, "height": 900})
                for path in pages:
                    pg.goto(f"{R}{path}"); pg.wait_for_timeout(350)
                    if overflow(pg): bad.append((w, path, pg.evaluate("""[...document.querySelectorAll('main *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(-3).map(e => e.tagName + '.' + String(e.className).slice(0, 80) + ' ' + Math.round(e.getBoundingClientRect().right))""")))
                if w in (390, 768): pg.screenshot(path=f"{SHOTS}/case-{w}.png", full_page=True)
            pg.set_viewport_size(vp)
            ok(not bad, f"no horizontal overflow at 320–1440px on every Rights page {bad[:6]}")
        else:
            for path in ["", "/revisao", f"/casos/{inv['id']}", "/ativos", "/descobrir"]:
                pg.goto(f"{R}{path}"); pg.wait_for_timeout(500)
                ok(not overflow(pg), f"mob: {path or '/'} has no horizontal overflow")
            pg.goto(f"{R}/revisao"); pg.wait_for_timeout(500); pg.screenshot(path=f"{SHOTS}/review-mobile.png", full_page=True)
            pg.click("[data-testid=menu]"); pg.wait_for_timeout(200); pg.screenshot(path=f"{SHOTS}/menu-mobile.png")
        ok(not errs, f"{name}: no page errors {errs[:2]}")
        external = [u for _, u in log if not u.startswith(SB) and not u.startswith(BASE)]
        ok(not external, f"{name}: browser only talks to Supabase and our own API")
        ctx.close()
    br.close()
srv.terminate()
print(f"\n{'ALL RIGHTS CHECKS PASSED' if not fails else f'{len(fails)} FAILED'}")
sys.exit(1 if fails else 0)
