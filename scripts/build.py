"""Build the Forma website (static, framework-free).

  python3 scripts/build.py <formspree_id or -> <site_url>

Pages: / (home), /about, /products/{revenue,support,sales,knowledge,operations}.
Shared components live in this file (header, product card, product hero, benefits, workflow,
availability badge, CTA, contact dialog); demos in demos.py; artwork and icons in art.py.
The homepage hero keeps the original Human V2 animated line artwork (same paths, same drift
animation), extracted from _original/forma-human-v2.html at build time.
"""
import html, pathlib, re, sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from art import SIGNATURE, icon, sprite, wave_slot as wave  # noqa: E402
from demos import DEMOS, MINI, network  # noqa: E402
from site_data import PRODUCTS, SPECIALIZED, STATUS_LABEL  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
FORMSPREE = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] != "-" else None
SITE = (sys.argv[2] if len(sys.argv) > 2 else "https://forma-ai-studio-five.vercel.app").rstrip("/")
e = html.escape
BY_ID = {p["id"]: p for p in PRODUCTS}

# Original Human V2 hero artwork: same geometry and animation, tinted to the sage/olive palette.
ORIGINAL = (ROOT / "_original/forma-human-v2.html").read_text()
HERO_SVG = re.search(r'<svg viewBox="0 0 800 600".*?</svg>', ORIGINAL, re.S).group(0)
HERO_SVG = HERO_SVG.replace("#77736c", "#7d9168").replace('stop-color="#161616"', 'stop-color="#3b4a2c"')
HERO_SVG = HERO_SVG.replace("<svg ", '<svg focusable="false" aria-hidden="true" preserveAspectRatio="xMidYMid meet" ', 1)
assert 'class="art"' in HERO_SVG


# ───────────────────────── components ─────────────────────────
def arrow_label(text: str) -> str:
    return f'{e(text)} <span class="ar" aria-hidden="true">↗</span>'


def badge(p) -> str:
    return f'<span class="badge is-{p["status"]}">{STATUS_LABEL[p["status"]]}</span>'


def cta(label: str, product: str = "", kind: str = "dark", size: str = "") -> str:
    return (f'<button type="button" class="btn btn-{kind} {size}" data-contact data-product="{e(product)}" aria-haspopup="dialog">{arrow_label(label)}</button>')


def header(active: str = "") -> str:
    items = "".join(
        f'<li><a href="/products/{p["id"]}"{" aria-current=page" if p["id"] == active else ""}>'
        f'<span class="dd-art" aria-hidden="true">{SIGNATURE[p["id"]]()}</span><span><b>{e(p["name"])}</b><small>{e(p["tagline"])}</small></span>'
        f'<em class="dd-status is-{p["status"]}">{STATUS_LABEL[p["status"]]}</em></a></li>' for p in PRODUCTS)
    items += '<li class="dd-sep" role="presentation"><span>Specialized</span></li>' + "".join(
        f'<li><a href="/products/{p["id"]}"{" aria-current=page" if p["id"] == active else ""}>'
        f'<span class="dd-art dd-icon" aria-hidden="true">{icon(p["icon"], 22)}</span><span><b>{e(p["name"])}</b><small>{e(p["tagline"])}</small></span>'
        f'<em class="dd-status is-{p["status"]}">{STATUS_LABEL[p["status"]]}</em></a></li>' for p in SPECIALIZED)
    return f"""<header class="site-head"><div class="wrap head-row">
<a class="logo" href="/" aria-label="Forma — home">forma<span>.</span></a>
<nav aria-label="Primary"><ul class="nav">
<li class="has-dd"><button type="button" class="nav-link" aria-expanded="false" aria-controls="products-menu" data-dd>Products {icon("chevron", 16)}</button>
<ul class="dd" id="products-menu">{items}</ul></li>
<li class="nav-about"><a class="nav-link{" is-on" if active == "about" else ""}" href="/about">About</a></li>
<li><a class="nav-link" href="/login">Log in</a></li>
<li>{cta("Let’s talk", "", "dark", "btn-sm")}</li></ul></nav></div></header>"""


def footer() -> str:
    links = "".join(f'<a href="/products/{p["id"]}">{e(p["name"])}</a>' for p in PRODUCTS + SPECIALIZED)
    return f"""<footer class="site-foot"><div class="wrap foot-row"><a class="logo logo-sm" href="/">forma<span>.</span></a>
<nav aria-label="Footer">{links}<a href="/about">About</a><a href="/login">Customer login</a></nav><span>Independent AI studio · Forma is a product of SQUAD TECHNOLOGY LTDA · CNPJ 58.049.058/0001-00</span></div></footer>"""


def contact_dialog() -> str:
    if FORMSPREE:
        form_open = (f'<form id="contact-form" action="https://formspree.io/f/{FORMSPREE}" method="POST">'
                     '<input type="hidden" name="_subject" value="New inquiry — forma website">'
                     '<input type="text" name="_gotcha" tabindex="-1" autocomplete="off" aria-hidden="true" style="display:none">')
    else:
        form_open = '<form id="contact-form" data-demo-form>'
    return f"""<dialog id="contact" aria-labelledby="contact-title"><div class="dlg">
<button type="button" class="dlg-x" data-close aria-label="Close">×</button>
<h2 id="contact-title">Let’s talk.</h2><p class="dlg-sub" id="contact-sub">Tell us what you’d like to automate.</p>
{form_open}<input type="hidden" name="product" value="">
<label><span>Name</span><input required name="name" autocomplete="name"></label>
<label><span>Work email</span><input required type="email" name="email" autocomplete="email"></label>
<label><span>What would you like to automate?</span><textarea required name="message" rows="4"></textarea></label>
<button class="btn btn-dark btn-block" type="submit">{arrow_label("Send")}</button><p class="dlg-note" id="contact-note" role="status"></p></form></div></dialog>"""


def head(title: str, desc: str, path: str, extra: str = "") -> str:
    url = f"{SITE}{path}"
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(title)}</title><meta name="description" content="{e(desc)}"><link rel="canonical" href="{url}">
<meta name="theme-color" content="#f7f5f0"><meta name="color-scheme" content="light"><meta name="robots" content="index,follow">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="icon" href="/favicon.ico" sizes="32x32"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="website"><meta property="og:site_name" content="Forma"><meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{url}"><meta property="og:image" content="{SITE}/og-image.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:locale" content="en_US">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="{e(title)}"><meta name="twitter:description" content="{e(desc)}"><meta name="twitter:image" content="{SITE}/og-image.png">
<link rel="preload" href="/assets/fonts/dmsans-var.woff" as="font" type="font/woff" crossorigin><link rel="stylesheet" href="/assets/site.css">{extra}
<script>document.documentElement.classList.add('js')</script></head><body>
<a class="skip" href="#main">Skip to content</a>"""


def tail() -> str:
    return f'{footer()}{contact_dialog()}<script src="/assets/site.js" defer></script></body></html>'


def product_card(p, i: int) -> str:
    return (f'<a class="card" href="/products/{p["id"]}" aria-label="{e(p["name"])} — {e(p["tagline"])} ({STATUS_LABEL[p["status"]]})">'
            f'<div class="card-copy"><h3>{e(p["name"])}.</h3><p>{e(p["tagline"])}</p>'
            f'<span class="card-foot">{icon("arrow", 20)}<small>{STATUS_LABEL[p["status"]]}</small></span></div>'
            f'<span class="card-art" aria-hidden="true">{SIGNATURE[p["id"]]()}</span></a>')


def benefits(p) -> str:
    return '<ul class="benefits" aria-label="Benefits">' + "".join(f'<li>{icon(ic, 30)}<b>{e(t)}</b></li>' for ic, t in p["benefits"]) + "</ul>"


def workflow(steps, title: str = "How it works") -> str:
    items = "".join(f'<li><span class="wf-ic">{icon(ic, 20)}</span><span class="wf-n">{i}</span><span class="wf-t">{e(t)}</span></li>' for i, (ic, t) in enumerate(steps, 1))
    return f'<div class="wf"><h2 class="wf-title">{e(title)}</h2><ol class="wf-steps n{len(steps)}">{items}</ol></div>'


def final_cta(headline: str, sub: str, label: str, product: str) -> str:
    return (f'<section class="final" aria-labelledby="final-title"><div class="wrap final-in"><span class="final-art" aria-hidden="true">{wave(26, 600, 220, "ornament")}</span>'
            f'<h2 id="final-title">{e(headline)}</h2><p>{e(sub)}</p>{cta(label, product)}</div></section>')


# ───────────────────────── homepage ─────────────────────────
rev = BY_ID["revenue"]
others = [p for p in PRODUCTS if p["id"] != "revenue"]
home = head("Forma — Make work more human.", "Forma is an independent AI studio building intelligent agents for real work: revenue, support, sales, knowledge, operations, brand protection and contract intelligence.", "/",
            f'<script type="application/ld+json">{{"@context":"https://schema.org","@type":"Organization","name":"Forma","url":"{SITE}/","logo":"{SITE}/apple-touch-icon.png"}}</script>')
home += header() + f"""<main id="main" tabindex="-1">
<section class="hero" aria-labelledby="hero-title"><div class="wrap hero-in">
<div class="hero-copy"><div class="eyebrow">Independent AI studio</div><h1 id="hero-title">Make work<br>more human.</h1>
<p class="lead">Intelligent agents. Real work. Better business.</p><a class="btn btn-dark" href="#products">{arrow_label("Meet your workforce")}</a></div>
<div class="visual hero-art" aria-hidden="true">{HERO_SVG}</div></div></section>

<section class="sec" id="products" aria-labelledby="products-title"><span id="agents"></span><div class="wrap">
<div class="eyebrow">Our agents</div><h2 id="products-title">Meet your new workforce.</h2>
<a class="feature" href="/products/revenue" aria-label="Revenue — {e(rev["tagline"])} (Early access)">
<div class="feature-copy"><div class="eyebrow eyebrow-accent">01 / {STATUS_LABEL[rev["status"]]}</div><h3>Revenue.</h3><p>{e(rev["tagline"])}</p><span class="card-foot">{icon("arrow", 22)}</span>
<span class="feature-art" aria-hidden="true">{wave(26, 600, 220, "revenue")}</span></div>
{MINI}</a>
<div class="grid4">{''.join(product_card(p, i) for i, p in enumerate(others + SPECIALIZED, 2))}</div></div></section>

<section class="sec" id="platform" aria-labelledby="platform-title"><span id="approach"></span><div class="wrap">
<div class="eyebrow">One intelligent platform</div><h2 id="platform-title">One agent. Or an entire workforce.</h2>
{network(PRODUCTS)}
<p class="center-note">Built around your business. Designed to grow with you.</p>
<p class="center-fine">Start with Revenue today. Add agents as they launch.</p></div></section>

<section class="sec contact" id="contact-section" aria-labelledby="contact-title-home"><span class="contact-art" aria-hidden="true">{wave(26, 600, 220, "ornament")}</span><div class="wrap center">
<h2 id="contact-title-home">Let’s get to work.</h2><p>Tell us what you’d like to automate.</p>{cta("Let’s talk")}</div></section>
</main>""" + tail()
(ROOT / "index.html").write_text(home)


# ───────────────────────── product pages ─────────────────────────
def product_page(p) -> str:
    out = head(f"Forma {p['name']} — {p['headline']}", p["meta"], f"/products/{p['id']}")
    out += header(p["id"]) + f"""<main id="main" tabindex="-1">
<section class="p-hero" aria-labelledby="p-title"><span class="p-hero-art" aria-hidden="true">{wave(26, 600, 220, "ornament")}</span><div class="wrap p-hero-in">
<div class="p-copy">{badge(p)}<h1 id="p-title"><span class="p-name">{e(p['name'])}.</span><span class="p-head">{e(p['headline'])}</span></h1>
<div class="p-actions">{cta(p['cta'], p['name'])}<a class="btn btn-line" href="#demo" data-play>See it in action</a></div></div>
<div class="p-demo">{DEMOS[p['id']]}</div></div></section>
<section class="wrap p-benefits" aria-label="Benefits">{benefits(p)}</section>
<section class="wrap p-how" aria-label="How it works">{workflow(p['steps'])}</section>
{final_cta(p['final'][0], p['final'][1], p['cta'], p['name'])}
</main>""" + tail()
    return out


(ROOT / "products").mkdir(exist_ok=True)
for p in PRODUCTS:
    (ROOT / "products" / f"{p['id']}.html").write_text(product_page(p))

# ───────────────────────── specialized products ─────────────────────────
def specialized_page(p) -> str:
    out = head(f"Forma {p['name']} — {p['headline']}", p["meta"], f"/products/{p['id']}")
    out += header(p["id"]) + f"""<main id="main" tabindex="-1" class="sp sp-{p['id']}">
<section class="sp-hero" aria-labelledby="p-title"><div class="wrap">
<div class="sp-copy">{badge(p)}<span class="sp-name">Forma {e(p['name'])}</span><h1 id="p-title">{e(p['headline'])}</h1><p class="lead">{e(p['sub'])}</p>
<div class="p-actions">{cta("Book a demo", p['name'])}<a class="btn btn-line" href="{p['demo']}">Open the interactive demo</a></div></div>
<figure class="sp-preview" data-preview><div class="sp-frame"><iframe src="{p['demo']}" title="Interactive demo of Forma {e(p['name'])} with fictional data" loading="lazy" tabindex="-1"></iframe></div>
<figcaption>Live interactive demo · fictional data · <a href="{p['demo']}">open full screen</a></figcaption></figure></div></section>
<section class="wrap p-benefits" aria-label="Benefits">{benefits(p)}</section>
<section class="wrap p-how" aria-label="How the agent works">{workflow(p['steps'], "How the agent works")}<p class="sp-note">{e(p['how_note'])}</p></section>
{final_cta(p['final'][0], p['final'][1], "Book a demo", p['name'])}
</main>""" + tail()
    return out


for p in SPECIALIZED:
    (ROOT / "products" / f"{p['id']}.html").write_text(specialized_page(p))

# ───────────────────────── about ─────────────────────────
about = head("About Forma — Independent AI studio", "Forma is an independent AI studio. We build AI agents that do real work, designed around each business and measured by results.", "/about")
about += header("about") + f"""<main id="main" tabindex="-1">
<section class="p-hero about-hero" aria-labelledby="a-title"><span class="p-hero-art" aria-hidden="true">{wave(26, 600, 220, "ornament")}</span><div class="wrap">
<div class="eyebrow">About</div><h1 id="a-title" class="about-h">An independent AI studio.<br><span>Human-led. AI-powered.</span></h1>
<p class="lead about-lead">We build agents that do real work for small and growing businesses: fewer manual tasks, more revenue, better operations. People stay in control of every decision that matters.</p></div></section>
<section class="wrap p-how" aria-label="Our approach">{workflow([("search", "Discover the workflow"), ("sparkle", "Build the agent"), ("chart", "Measure the impact")], "Our approach")}</section>
<section class="wrap p-benefits" aria-label="Principles"><ul class="benefits">
<li>{icon("shield", 30)}<b>Your data stays yours</b></li><li>{icon("user", 30)}<b>A person approves what matters</b></li><li>{icon("chart", 30)}<b>Results you can measure</b></li></ul></section>
{final_cta("Let’s get to work.", "Tell us what you’d like to automate.", "Let’s talk", "")}
</main>""" + tail()
(ROOT / "about.html").write_text(about)

(ROOT / "assets/icons.svg").write_text(sprite())

# ───────────────────────── robots + sitemap ─────────────────────────
(ROOT / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {SITE}/sitemap.xml\n")
urls = [f"{SITE}/", f"{SITE}/about"] + [f"{SITE}/products/{p['id']}" for p in PRODUCTS + SPECIALIZED]
(ROOT / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                                  + "".join(f"  <url><loc>{u}</loc></url>\n" for u in urls) + "</urlset>\n")
print("built: index, about,", len(PRODUCTS) + len(SPECIALIZED), "product pages", "(Formspree on)" if FORMSPREE else "(form in demo mode)")
