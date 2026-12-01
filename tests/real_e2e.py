"""Real-account UI flow against a mocked Supabase (fictional data only).
Checks: sign-in link screen, session from the e-mail link, workspace list, import in chunks,
overview/customers, masked phones, no customer data in localStorage, sending-off banner."""
import json, re, sys
from playwright.sync_api import sync_playwright

import os, subprocess, time
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dist")
srv = subprocess.Popen(["python3", "-m", "http.server", "4197"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
BASE = "http://localhost:4197"
SB = "https://fhpldqsybyvmlvrxdaxg.supabase.co"
db = {"customers": [], "imports": 0, "otp": None, "orders": {}}
WS = {"id": "11111111-2222-3333-4444-555555555555", "name": "Leve à Mesa (teste)", "role": "owner", "is_demo": False, "real_sending": False}
fails = []
def ok(cond, msg):
    print(("ok - " if cond else "FAIL - ") + msg)
    if not cond: fails.append(msg)

def handle(route, request):
    url = request.url
    if "/auth/v1/token?grant_type=password" in url:
        db["otp"] = json.loads(request.post_data)["email"]
        tok = "x." + __import__("base64").urlsafe_b64encode(json.dumps({"email": db["otp"]}).encode()).decode().rstrip("=") + ".y"
        return route.fulfill(status=200, body=json.dumps({"access_token": tok, "refresh_token": "r0", "expires_in": 3600, "user": {"email": db["otp"]}}), content_type="application/json")
    if url.endswith("/rpc/my_workspaces"):
        return route.fulfill(status=200, body=json.dumps([WS]), content_type="application/json")
    if url.endswith("/rpc/get_copilot_settings"):
        return route.fulfill(status=200, body=json.dumps(db.get("copilot") or {"enabled": False, "owner_name": None, "owner_phone": None, "digest": "diario", "approvals": True, "notice_template": None, "last_inbound_at": None, "whatsapp": False, "sent_7d": 0}), content_type="application/json")
    if url.endswith("/rpc/set_copilot_settings"):
        p = json.loads(request.post_data)["p"]
        db["copilot_saved"] = p
        db["copilot"] = {"enabled": p.get("enabled", False), "owner_name": p.get("owner_name"), "owner_phone": p.get("owner_phone"), "digest": p["digest"], "approvals": p["approvals"], "notice_template": p.get("notice_template") or None, "last_inbound_at": None, "whatsapp": False, "sent_7d": 0}
        return route.fulfill(status=200, body=json.dumps(db["copilot"]), content_type="application/json")
    if url.endswith("/rpc/is_agency_staff"):
        return route.fulfill(status=200, body="true", content_type="application/json")
    if url.endswith("/rpc/import_customers"):
        body = json.loads(request.post_data)
        db["imports"] += 1
        ins = 0
        for r in body["p_rows"]:
            if not any(c["phone_e164"] == r["phone"] for c in db["customers"]):
                ins += 1
                db["customers"].append({"id": f"c{len(db['customers'])}", "name": r["name"], "phone_e164": r["phone"], "consent": r["consent"], "consent_source": r["consent_source"],
                                        "consent_at": None, "opt_out_at": None, "tags": r["tags"], "imported_stats": r["stats"], "created_at": "2026-11-27T00:00:00Z"})
        return route.fulfill(status=200, body=json.dumps({"inserted": ins, "updated": len(body["p_rows"]) - ins, "skipped": 0}), content_type="application/json")
    if url.endswith("/rpc/import_orders"):
        body = json.loads(request.post_data)
        ins = 0
        for r in body["p_rows"]:
            if r["external_id"] not in db["orders"]: ins += 1
            db["orders"][r["external_id"]] = r
        rem = sum(1 for c in body["p_cancelled"] if db["orders"].pop(c, None))
        return route.fulfill(status=200, body=json.dumps({"inserted": ins, "updated": len(body["p_rows"]) - ins, "skipped": 0, "removed": rem}), content_type="application/json")
    if "/rest/v1/orders" in url:
        a, b = map(int, request.headers["range"].split("-"))
        rows = [{"id": k, "customer_id": v["customer_id"], "ordered_at": v["ordered_at"], "total": v["total"]} for k, v in db["orders"].items()]
        return route.fulfill(status=200, body=json.dumps(rows[a:b + 1]), content_type="application/json")
    if "/rest/v1/customers" in url:
        assert f"workspace_id=eq.{WS['id']}" in url
        a, b = map(int, request.headers["range"].split("-"))
        return route.fulfill(status=200, body=json.dumps(db["customers"][a:b + 1]), content_type="application/json")
    return route.fulfill(status=404, body="{}")

CSV = "Cliente;Telefone Celular;Aceita receber WhatsApp;Origem;Data Última Compra;Qtde Pedidos;Valor Total Compras\n" + "\n".join(
    f"Pessoa Teste {i};(21) 9{8000_0000 + i};{'sim' if i % 3 else ''};site;{(i % 28) + 1:02d}/{(i % 11) + 1:02d}/2026;{i % 7 + 1};{100 + i},00" for i in range(1, 1201))

ORDERS = "Código;Data Abertura;Status;Colaborador;Cliente;Tipo;Data Fechamento;Origem;Total;Total Recebido;Abrir\n" + "\n".join(
    f"{1000 + i};{(i % 27) + 1:02d}/{(i % 6) + 6:02d}/2026 12:00;{'Cancelado' if i == 7 else 'Finalizado'};Ana;Pessoa Teste {i};Entrega;;Site;{80 + i},00;{80 + i},00;abrir" for i in range(1, 1201)) + "\n9999;01/11/2026;Finalizado;Ana;Fulano Sem Cadastro;;;;50,00;;"

with sync_playwright() as p:
    b = p.chromium.launch()
    for name, vp in [("desk", {"width": 1280, "height": 900}), ("mob", {"width": 390, "height": 844})]:
        db.update(customers=[], imports=0, otp=None, orders={}, copilot=None, copilot_saved=None)
        ctx = b.new_context(viewport=vp)
        ctx.route(f"{SB}/**", handle)
        pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{BASE}/#/conta"); pg.wait_for_timeout(500)
        pg.screenshot(path=f"/tmp/real-login-{name}.png")
        pg.fill("#auth-email", "adriano@agentsbyforma.com"); pg.fill("#auth-password", "segredo123"); pg.click("[data-testid=auth-submit]"); pg.wait_for_selector("[data-testid=workspaces] a", timeout=8000)
        ok(db["otp"] == "adriano@agentsbyforma.com" and pg.locator("[data-testid=workspaces] a").count() == 1, f"{name}: password sign-in opens the account")
        tok = "x." + __import__("base64").urlsafe_b64encode(json.dumps({"email": "adriano@agentsbyforma.com"}).encode()).decode().rstrip("=") + ".y"
        pg.goto(f"{BASE}/#access_token={tok}&refresh_token=r1&expires_in=3600&type=magiclink"); pg.wait_for_selector("[data-testid=workspaces] a", timeout=8000)
        ok(pg.evaluate("location.hash") == "#/conta", f"{name}: tokens removed from the URL after sign-in")
        ok(pg.locator("[data-testid=workspaces] a").count() == 1, f"{name}: workspace list shows the tenant")
        pg.screenshot(path=f"/tmp/real-list-{name}.png")
        pg.click(f"text={WS['name']}"); pg.wait_for_timeout(500)
        ok("envio" in pg.inner_text("body").lower() and "desligado" in pg.inner_text("body").lower(), f"{name}: sending-off notice visible")
        pg.screenshot(path=f"/tmp/real-empty-{name}.png", full_page=True)
        ok(pg.locator("[data-testid=revenue-setup] li").count() == 3, f"{name}: empty overview explains the three steps")
        pg.goto(f"{BASE}/#/conta/{WS['id']}/importar"); pg.wait_for_timeout(500)
        pg.set_input_files("input[type=file]", files=[{"name": "clientes.csv", "mimeType": "text/csv", "buffer": CSV.encode()}]); pg.wait_for_timeout(400)
        pg.click("text=Validar dados"); pg.wait_for_timeout(500)
        pg.click("button:has-text('Importar 1.200 clientes')"); pg.wait_for_timeout(1500)
        ok(pg.locator("[data-testid=real-import-done]").count() == 1 and db["imports"] == 3, f"{name}: 1200 rows imported in 3 chunks")
        ok(len(db["customers"]) == 1200, f"{name}: all customers stored")
        pg.click("text=Importar outra"); pg.wait_for_timeout(300)
        pg.click("[role=tab]:has-text('Relatório de pedidos')"); pg.wait_for_timeout(300)
        pg.set_input_files("input[type=file]", files=[{"name": "vendas.csv", "mimeType": "text/csv", "buffer": ORDERS.encode()}]); pg.wait_for_timeout(400)
        pg.click("text=Validar pedidos"); pg.wait_for_timeout(500)
        prev = pg.locator("[data-testid=orders-preview]").inner_text()
        ok("1.199" in prev, f"{name}: orders linked by name (1.199 linked, cancelled and unknown left out)")
        pg.screenshot(path=f"/tmp/real-orders-preview-{name}.png")
        pg.click("button:has-text('Importar 1.199 pedidos')"); pg.wait_for_timeout(1500)
        ok(pg.locator("[data-testid=orders-import-done]").count() == 1 and len(db["orders"]) == 1199, f"{name}: orders imported")
        pg.click("text=Ver a análise"); pg.wait_for_timeout(600)
        ok("Receita por mês" in pg.inner_text("body"), f"{name}: monthly revenue chart appears")
        ok("1.200" in pg.locator("[data-testid=real-stats]").inner_text(), f"{name}: overview counts 1.200 customers")
        ok(pg.locator("[data-testid=slipping] li").count() == 5 and pg.locator("[data-testid=top-buyers] li").count() == 5, f"{name}: named lists of who is slipping away and who buys most")
        ok("Pessoa Teste 1200" in pg.locator("[data-testid=top-buyers]").inner_text(), f"{name}: top buyer is the biggest spender")
        pg.screenshot(path=f"/tmp/real-overview-{name}.png", full_page=True)
        pg.goto(f"{BASE}/#/conta/{WS['id']}/clientes"); pg.wait_for_timeout(500)
        cell = pg.locator("[data-testid=real-customers] tbody tr").first.locator("td").nth(0).inner_text()
        ok("•" in cell, f"{name}: phones masked by default ({cell})")
        pg.screenshot(path=f"/tmp/real-customers-{name}.png")
        pg.goto(f"{BASE}/#/conta/{WS['id']}/copiloto"); pg.wait_for_selector("[data-testid=copilot]", timeout=8000)
        body = pg.inner_text("[data-testid=copilot]")
        ok("ainda não está conectado" in body, f"{name}: copilot explains WhatsApp is not connected yet")
        pg.fill("[data-testid=copilot-phone]", "(48) 3333-0000"); pg.wait_for_timeout(100)
        ok("celular" in pg.inner_text("[data-testid=copilot]").lower(), f"{name}: landline rejected for the owner phone")
        pg.fill("[data-testid=copilot-phone]", "(48) 99999-0000"); pg.check("[data-testid=copilot-enabled]")
        pg.check("[data-testid=digest-alertas]"); pg.click("button:has-text('Salvar')"); pg.wait_for_timeout(500)
        saved = db.get("copilot_saved") or {}
        ok(saved.get("owner_phone") == "+5548999990000" and saved.get("enabled") is True and saved.get("digest") == "alertas", f"{name}: owner saves phone, turns on and picks alerts ({saved})")
        ok("Salvo" in pg.inner_text("[data-testid=copilot]"), f"{name}: save confirmed")
        ok(pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"{name}: copilot screen has no horizontal overflow")
        pg.screenshot(path=f"/tmp/real-copilot-{name}.png", full_page=True)
        store = pg.evaluate("JSON.stringify(Object.assign({}, localStorage))")
        leaks = [k for k, v in json.loads(store).items() if "Pessoa Teste" in v or "+552198" in v]
        ok(not leaks, f"{name}: no customer data in localStorage {leaks}")
        ok(pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"{name}: no horizontal overflow")
        ok(not errs, f"{name}: no page errors {errs}")
        pg.click("[aria-label='Sua conta']"); pg.click("text=Sair"); pg.wait_for_timeout(400)
        ok("forma-session" not in pg.evaluate("Object.keys(localStorage).join(',')"), f"{name}: sign-out clears the session")
        ctx.close()
    b.close()
srv.terminate()
print("FAILED" if fails else "ALL REAL-ACCOUNT CHECKS PASSED")
sys.exit(1 if fails else 0)
