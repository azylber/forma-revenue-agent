"""Build the agentsbyforma.com site from the design components in v2/src.

python3 v2/build.py            -> writes pages into the site root (index.html, agents/*.html, ...) and assets/v2/
Each page is pre-rendered (Portuguese, the components' default) so it reads without JavaScript, then hydrated.
"""
import json, os, re, shutil, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from dc2react import compile_dc

SUPABASE_URL = "https://fhpldqsybyvmlvrxdaxg.supabase.co"
SUPABASE_KEY = "sb_publishable_BjgLxOhiY-Ff64AHPLpbjA_1fIueW2H"  # publishable key, safe in the browser
SITE = "https://agentsbyforma.com"

PAGES = {  # component -> (url path, output file, description)
    "Main": ("/", "index.html", "Agentes de IA que fazem o trabalho repetitivo da sua empresa, e pedem seu ok antes do que importa."),
    "Agentes": ("/agents", "agents.html", "Conheça Vera, Leo, Ivo, Clara e Nina: cada agente é contratado à parte."),
    "Vera": ("/agents/vera", "agents/vera.html", "Vera (revenue.) traz clientes de volta com campanhas que você aprova."),
    "Leo": ("/agents/leo", "agents/leo.html", "Leo (sales.) atende no seu site e entrega o pedido pronto no seu WhatsApp."),
    "Ivo": ("/agents/ivo", "agents/ivo.html", "Ivo (rights.) procura cópias das suas fotos e prepara notificações com o seu ok."),
    "Clara": ("/agents/clara", "agents/clara.html", "Clara (contracts.) compara contratos e aponta o que mudou."),
    "Nina": ("/agents/nina", "agents/nina.html", "Nina (support.) — em breve."),
    "Ella": ("/agents/ella", "agents/ella.html", "Ella (knowledge.) — em breve."),
    "Adrian": ("/agents/adrian", "agents/adrian.html", "Adrian (operations.) — em breve."),
    "Produto": ("/product", "product.html", "Como a Forma funciona: agentes, aprovações e histórico de tudo."),
    "Integracoes": ("/integrations", "integrations.html", "Integrações da Forma."),
    "Precos": ("/pricing", "pricing.html", "Pague por agente, não por pacote."),
    "Contato": ("/contact", "contact.html", "Fale com a Forma."),
    "Cadastro": ("/signup", "signup.html", "Comece com a Forma."),
    "Sobre": ("/about", "about.html", "Sobre a Forma."),
}
LINKS = {k + ".dc.html": v[0] for k, v in PAGES.items()}
BLOBS = {
    "/_blob/a2d7850fd50356c9b1b19f99d013f293": "hero-woman.webp",
    "/_blob/a3a2f77aa2cffacba084f36208e07f33": "agent-vera.webp",
    "/_blob/69fc3f678d9f8db62d0d73267ea6183a": "agent-leo.webp",
    "/_blob/19075be5eca19806eae055c431cf64aa": "agent-clara.webp",
    "/_blob/73fb15cdd416faad93be8c640fcfa1e9": "agent-ivo.webp",
    "/_blob/5dc0cbfec7aba9c414095c0f93d15c35": "agent-nina.webp",
}
IMG_SRC = {"hero-woman.webp": "hero-woman.webp", "agent-vera.webp": "agent-vera2.webp", "agent-leo.webp": "agent-leo2.webp",
           "agent-clara.webp": "agent-clara2.webp", "agent-ivo.webp": "agent-ivo2.webp", "agent-nina.webp": "agent-nina2.webp",
           "agent-ella.webp": "agent-ella.webp", "agent-adrian.webp": "agent-adrian.webp",
           "team-1.webp": "team-1.webp", "team-2.webp": "team-2.webp", "team-3.webp": "team-3.webp",
           "product-hero.webp": "product-hero.webp", "product-campaign.webp": "product-campaign.webp"}
ASSET_DIR = "/home/claude/design-sample/assets"


def rep(s, a, b, count=1):
    if a not in s:
        raise SystemExit(f"patch anchor not found: {a[:80]!r}")
    return s.replace(a, b) if count == 0 else s.replace(a, b, count)


def patch(name, s):
    # links and images
    for k, v in sorted(LINKS.items(), key=lambda kv: -len(kv[0])):
        s = s.replace(k, v)
    for k, v in BLOBS.items():
        s = s.replace(k, "/assets/v2/" + v)
    # Footer: privacy page; no terms page yet
    s = s.replace('<a href="#">{{t.fPriv}}</a><a href="#">{{t.fTerms}}</a>', '<a href="/privacy">{{t.fPriv}}</a>')
    honest = {
        "pt": "Usamos estes dados só para responder ao seu pedido. Veja a Privacidade.",
        "en": "We only use this to reply to your request. See Privacy.",
        "es": "Usamos estos datos solo para responder a tu pedido. Mira la Privacidad.",
    }
    if name == "Main":
        a = s.index('<p style="margin:12px 0 0;color:rgba(241,238,231,.65);line-height:1.5">{{t.newsP}}</p>')
        b = s.index('</button>\n      </div>', a) + len('</button>\n      </div>')
        s = s[:a] + s[b:]  # no newsletter yet: nothing to subscribe to
        s = rep(s, '<a href="/signup" data-cursor="{{t.curHand}}"', '<a href="/contact" onClick="{{goTask}}" data-cursor="{{t.curHand}}"')
        s = rep(s, "subscribe: () => this.setState({ subscribed: true }),",
                "goTask: (e) => { const v = ((document.getElementById('task') || {}).value || '').trim(); if (v) { e.preventDefault(); location.href = '/contact?m=' + encodeURIComponent(v.slice(0, 500)); } },")
    if name == "Contato":
        s = rep(s, "this.pickLang(l, false);", "this.pickLang(l, false); try { const m = new URLSearchParams(location.search).get('m'); if (m) this.setState({ f: { ...this.state.f, msg: m.slice(0, 2000) } }); } catch (e) {}")
    if name == "Contato":
        s = rep(s, "sent: false, f: {", "sent: false, sending: false, err: '', hp: '', f: {")
        s = rep(s, "send: () => { if (!blocked) this.setState({ sent: true }); },",
                "send: () => { if (blocked || st.sending) return; this.setState({ sending: true, err: '' }); "
                "window.formaSubmit({ kind: 'contact', name: f.name, email: f.email, topic: st.topic, message: f.msg, lang: L, consent: true, hp: st.hp })"
                ".then(() => this.setState({ sent: true, sending: false }))"
                ".catch(() => this.setState({ sending: false, err: tr('Não conseguimos enviar agora. Tente de novo em instantes.', 'We could not send it right now. Please try again shortly.', 'No pudimos enviarlo ahora. Inténtalo de nuevo en un momento.') })); },"
                " err: st.err, setHp: (e) => this.setState({ hp: e.target.value }),")
        s = rep(s, "blocked = !(f.name.trim()", "blocked = st.sending || !(f.name.trim()")
        s = rep(s, '<button onClick="{{send}}" disabled="{{blocked}}" style="{{sendStyle}}">{{t.send}}</button>',
                '<input type="text" tabindex="-1" autocomplete="off" aria-hidden="true" value="{{hp}}" onInput="{{setHp}}" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">'
                '<button onClick="{{send}}" disabled="{{blocked}}" style="{{sendStyle}}">{{t.send}}</button>'
                '<sc-if value="{{err}}"><p role="alert" style="margin:0;color:#B3261E;font-size:14px">{{err}}</p></sc-if>')
    if name == "Cadastro":
        s = rep(s, "at: 1, f: {", "at: 1, sending: false, err: '', hp: '', f: {")
        s = rep(s, "segment: 'food'", "segment: 'services'")
        s = rep(s, "segments: [['food', tr('Alimentação', 'Food', 'Alimentación')], ['retail', tr('Varejo', 'Retail', 'Comercio')], ['services', tr('Serviços', 'Services', 'Servicios')],",
                "segments: [['services', tr('Serviços', 'Services', 'Servicios')], ['retail', tr('Varejo', 'Retail', 'Comercio')], ['food', tr('Alimentação', 'Food', 'Alimentación')],")
        s = rep(s, "nextFn: () => { if (!blocked) this.setState({ at: at + 1 }); },",
                "nextFn: () => { if (blocked || st.sending) return; if (at < 3) { this.setState({ at: at + 1 }); return; } this.setState({ sending: true, err: '' }); "
                "window.formaSubmit({ kind: 'signup', name: f.name, email: f.email, whatsapp: f.wa, company: f.company, segment: f.segment, website: f.site, agents: chosen, lang: L, consent: f.consent, hp: st.hp })"
                ".then(() => this.setState({ at: 4, sending: false }))"
                ".catch(() => this.setState({ sending: false, err: tr('Não conseguimos enviar agora. Tente de novo em instantes.', 'We could not send it right now. Please try again shortly.', 'No pudimos enviarlo ahora. Inténtalo de nuevo en un momento.') })); },"
                " err: st.err, setHp: (e) => this.setState({ hp: e.target.value }),")
        s = rep(s, "const blocked = at === 1", "const blocked = st.sending ? true : at === 1")
        s = rep(s, '<button onClick="{{nextFn}}" disabled="{{blocked}}" style="{{nextStyle}}">{{nextLabel}}</button>\n      </div></sc-if>',
                '<button onClick="{{nextFn}}" disabled="{{blocked}}" style="{{nextStyle}}">{{nextLabel}}</button>\n      </div>'
                '<input type="text" tabindex="-1" autocomplete="off" aria-hidden="true" value="{{hp}}" onInput="{{setHp}}" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">'
                '<sc-if value="{{err}}"><p role="alert" style="margin:12px 0 0;color:#B3261E;font-size:14px">{{err}}</p></sc-if></sc-if>')
    if name in ("Contato", "Cadastro"):
        for old, l in (("Demonstração: nada é enviado nesta página.", "pt"), ("Demo: nothing is sent from this page.", "en"), ("Demostración: nada se envía desde esta página.", "es")):
            s = rep(s, old, honest[l])
    return s


PRIVACY = {
    "title": "Privacidade · Forma",
    "body": """<h1>Privacidade</h1>
<p>Este site não usa cookies de rastreamento nem ferramentas de publicidade. Guardamos no seu navegador apenas o idioma que você escolheu.</p>
<h2>Formulários</h2>
<p>Quando você envia o formulário de contato ou de cadastro, recebemos o que você escreveu (nome, e-mail e, se informar, WhatsApp, empresa, site e mensagem). Usamos esses dados só para responder ao seu pedido e preparar uma proposta. Não vendemos nem compartilhamos com terceiros para marketing.</p>
<p>Os dados ficam em um banco de dados com acesso restrito à equipe da Forma. Você pode pedir para ver, corrigir ou apagar seus dados a qualquer momento pelo e-mail abaixo.</p>
<h2>Clientes</h2>
<p>Os dados das empresas que usam a Forma ficam separados por empresa e só são acessados pela própria empresa e, quando ela autoriza, pela equipe de suporte da Forma.</p>
<h2>Atendimento por WhatsApp</h2>
<p>Algumas empresas clientes usam a Forma para atender pelo WhatsApp com um assistente automático. Quando você conversa com uma dessas empresas, recebemos as mensagens que você envia, seu número e o nome do seu perfil no WhatsApp. Esses dados são tratados em nome da empresa com quem você está falando, que é a responsável por eles.</p>
<p>Usamos as mensagens só para responder você, registrar pedidos e ajudar a equipe da empresa no atendimento. Para gerar as respostas, o texto da conversa é processado por provedores de inteligência artificial contratados pela Forma, que não usam esses dados para treinar modelos. As mensagens trafegam pela plataforma oficial do WhatsApp (Meta).</p>
<p>Não vendemos esses dados nem os usamos para publicidade. Você pode pedir para não receber mais mensagens respondendo "parar" ou "sair", e pode pedir à empresa, ou a nós pelo e-mail abaixo, para ver, corrigir ou apagar seus dados.</p>
<h2>Contato</h2>
<p><a href="mailto:zylberberg.a@gmail.com">zylberberg.a@gmail.com</a></p>
<p class="small">Atualizado em dezembro de 2026.</p>""",
}


MNAV_CSS = """
.mnav-btn{display:none}
@media (max-width:860px){
  #root nav:not([aria-label]){flex-wrap:nowrap!important;min-height:46px}
  #root nav:not([aria-label])>div{display:none!important}
  .mnav-btn{display:grid;place-items:center;position:fixed;top:16px;right:16px;z-index:80;width:48px;height:48px;border-radius:50%;border:1px solid rgba(255,255,255,.16);background:rgba(14,16,20,.72);color:#F1EEE7;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);cursor:pointer}
  html.nav-open{overflow:hidden}
  html.nav-open #root nav:not([aria-label]){position:fixed!important;inset:0;z-index:70;margin:0!important;background:#0E1014!important;color:#F1EEE7!important;flex-direction:column!important;align-items:flex-start!important;justify-content:flex-start!important;gap:34px!important;padding:26px 24px 40px!important;overflow:auto}
  html.nav-open #root nav:not([aria-label])>a{color:#F1EEE7!important}
  html.nav-open #root nav:not([aria-label])>div{display:flex!important;flex-direction:column!important;align-items:flex-start!important;width:100%;gap:6px!important;padding:0!important;background:none!important;border:0!important;backdrop-filter:none!important}
  html.nav-open #root nav:not([aria-label])>div:first-of-type>a{font-size:30px!important;font-weight:500;letter-spacing:-.03em;padding:8px 0!important;background:none!important;color:#F1EEE7!important;border-radius:0!important}
  html.nav-open #root nav:not([aria-label])>div:last-of-type{gap:22px!important;font-size:18px!important;padding-top:24px!important;border-top:1px solid rgba(255,255,255,.12)!important}
  html.nav-open #root nav:not([aria-label])>div:last-of-type>a:not([href*="Contato"]):not([href*="contact"]){color:#F1EEE7!important}
}
"""

def head(title, desc, path, css, fonts):
    url = SITE + (path if path != "/" else "")
    return f"""<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{url}">
<meta property="og:title" content="{title}"><meta property="og:description" content="{desc}"><meta property="og:url" content="{url}"><meta property="og:image" content="{SITE}/og-image.png"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="icon" href="/favicon.ico" sizes="any"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
{fonts}
<style>{css}{MNAV_CSS}</style>
</head>
"""


def main():
    out_assets = os.path.join(ROOT, "assets", "v2")
    gen = os.path.join(HERE, "gen")
    shutil.rmtree(gen, ignore_errors=True); os.makedirs(gen); os.makedirs(out_assets, exist_ok=True)
    for dst, src in IMG_SRC.items():
        shutil.copyfile(os.path.join(ASSET_DIR, src), os.path.join(out_assets, dst))
    meta = {}
    for name in PAGES:
        src = patch(name, open(os.path.join(HERE, "src", name + ".dc.html")).read())
        helmet = src[src.index("<helmet>") + 8:src.index("</helmet>")]
        fonts = "\n".join(re.findall(r"<link[^>]+>", helmet))
        js, css = compile_dc(src, name)
        open(os.path.join(gen, name + ".js"), "w").write(js)
        open(os.path.join(gen, name + ".entry.js"), "w").write(
            f'import {{ hydrateRoot }} from "react-dom/client";\nimport {{ h }} from "../rt.js";\nimport C from "./{name}.js";\nimport "../client.js";\n'
            f'hydrateRoot(document.getElementById("root"), h(C, null));\n')
        meta[name] = {"css": css, "fonts": fonts, "title": re.search(r"<title>(.*?)</title>", src).group(1)}
    # client helpers (form submission)
    open(os.path.join(HERE, "client.js"), "w").write(
        "window.formaSubmit = async (p) => {\n"
        f"  const r = await fetch('{SUPABASE_URL}/rest/v1/rpc/submit_prospect', {{ method: 'POST', headers: {{ 'content-type': 'application/json', apikey: '{SUPABASE_KEY}', authorization: 'Bearer {SUPABASE_KEY}' }}, body: JSON.stringify({{ p }}) }});\n"
        "  if (!r.ok) throw new Error('submit failed ' + r.status);\n  return r.json();\n};\n")
    # server render script
    ssr = ["import { renderToString } from 'react-dom/server';", "import { h } from '../rt.js';", "import fs from 'fs';", "const out = {};"]
    for name in PAGES:
        ssr.append(f"import P_{name} from './{name}.js'; out[{json.dumps(name)}] = renderToString(h(P_{name}, null));")
    ssr.append(f"fs.writeFileSync({json.dumps(os.path.join(gen, 'ssr.json'))}, JSON.stringify(out));")
    open(os.path.join(gen, "ssr.entry.js"), "w").write("\n".join(ssr))
    esb = os.path.join(HERE, "node_modules", ".bin", "esbuild")
    subprocess.run([esb, os.path.join(gen, "ssr.entry.js"), "--bundle", "--platform=node", "--format=cjs", "--log-level=warning",
                    "--outfile=" + os.path.join(gen, "ssr.cjs")], check=True, cwd=HERE)
    subprocess.run(["node", os.path.join(gen, "ssr.cjs")], check=True, cwd=HERE)
    html = json.load(open(os.path.join(gen, "ssr.json")))
    entries = [os.path.join(gen, n + ".entry.js") for n in PAGES]
    subprocess.run([esb, *entries, "--bundle", "--minify", "--format=esm", "--splitting", "--log-level=warning",
                    "--define:process.env.NODE_ENV=\"production\"", "--entry-names=[name]", "--chunk-names=chunk-[hash]",
                    "--outdir=" + out_assets], check=True, cwd=HERE)
    for name, (path, out, desc) in PAGES.items():
        m = meta[name]
        page = head(m["title"], desc, path, m["css"], m["fonts"]) + \
            f'<body><div id="root">{html[name]}</div><script type="module" src="/assets/v2/{name}.entry.js"></script><script src="/assets/v2/mnav.js" defer></script></body>\n</html>\n'
        fp = os.path.join(ROOT, out); os.makedirs(os.path.dirname(fp), exist_ok=True); open(fp, "w").write(page)
    # privacy page (static)
    css0 = meta["Sobre"]["css"]
    priv = head(PRIVACY["title"], "Como a Forma trata os seus dados.", "/privacy", css0 + "\n.legal{max-width:720px;margin:0 auto;padding:64px 24px 96px;font-family:'Host Grotesk',system-ui,sans-serif;color:#F1EEE7;line-height:1.6}.legal h1{font-size:48px;font-weight:500;letter-spacing:-.03em;margin:0 0 24px}.legal h2{font-size:22px;font-weight:500;margin:32px 0 8px}.legal p{color:rgba(241,238,231,.8)}.legal a{text-decoration:underline}.legal .small{font-size:13px;color:rgba(241,238,231,.5)}.legal .home{display:inline-block;margin-bottom:40px;font-size:22px;font-weight:600;text-decoration:none}", meta["Sobre"]["fonts"]) + \
        f'<body><main class="legal"><a class="home" href="/">forma<span style="color:#C3C9FF">.</span></a>{PRIVACY["body"]}</main></body>\n</html>\n'
    open(os.path.join(ROOT, "privacy.html"), "w").write(priv)
    print("built", len(PAGES) + 1, "pages")


if __name__ == "__main__":
    main()
