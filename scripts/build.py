"""Build the whole Forma site.

  python3 scripts/build.py <formspree_id or -> <site_url>

- index.html: original Human V2 page + additive edits (build_index.py) + Products nav link,
  "Our products" showcase and platform section. The hero is never touched.
- products/<id>.html: one reusable template rendered for each product in site_data.py.
- assets/base.css: the original Human V2 stylesheet, extracted verbatim, for the product pages.
"""
import html, pathlib, re, sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import build_index as base  # noqa: E402  (runs the original-page transformations)
from previews import PREVIEWS, DEMOS  # noqa: E402
from site_data import PRODUCTS, STATUS_LABEL  # noqa: E402

ROOT = base.ROOT
SITE = base.SITE
SITE_URL = base.SITE_URL or SITE
src = base.src
e = html.escape


def rep(old: str, new: str, count: int = 1) -> None:
    global src
    n = src.count(old)
    assert n == count, f"expected {count}x {old!r}, found {n}"
    src = src.replace(old, new)


def badge(p) -> str:
    return f'<span class="pf-badge is-{p["status"]}">{STATUS_LABEL[p["status"]]}</span>'


# ───────────────────────── homepage ─────────────────────────
rep("</style></head>", '</style><link rel="stylesheet" href="/assets/forma.css"></head>')
rep('<nav aria-label="Primary"><a href="#agents">', '<nav aria-label="Primary"><a href="#products">Products</a><a href="#agents">')
rep('<textarea required name="message"', '<input type="hidden" name="product" value=""><textarea required name="message"')

rows = []
for i, p in enumerate(PRODUCTS, 1):
    rows.append(f"""<article class="pf-row" id="product-{p['id']}" aria-labelledby="pf-{p['id']}">
<div class="pf-copy"><div class="pf-meta"><span>{i:02d}</span>{badge(p)}</div>
<div class="pf-name">{e(p['name'])}</div><h3 id="pf-{p['id']}">{e(p['headline'])}</h3><p>{e(p['description'])}</p>
<ul class="pf-caps" aria-label="Capabilities">{''.join(f'<li>{e(c)}</li>' for c, _ in p['capabilities'])}</ul>
<a class="pf-link" href="/products/{p['id']}">Explore the {e(p['short'])} Agent →</a></div>
<div class="pf-art" aria-hidden="true" data-art="{p['id']}" data-suffix="-home"></div></article>""")

products_section = f"""<section id="products" aria-labelledby="products-title"><div class="pf-intro"><div><div class="eyebrow">Our products</div><h2 id="products-title">Meet your new workforce.</h2></div><p>Intelligent agents built to deliver real business outcomes.</p></div>
{''.join(rows)}</section>
<section id="platform" aria-labelledby="platform-title"><div class="eyebrow">One platform</div><h2 id="platform-title">Start with one agent.<br>Grow into a workforce.</h2>
<div class="pf-platform">
<div><span class="num">01</span><h3>Start with one</h3><p>Begin with the agent that solves your most pressing problem. No large migration, no long implementation.</p></div>
<div><span class="num">02</span><h3>Add as you grow</h3><p>Add new agents as your needs evolve. Each one is configured around your workflows, your rules and your approval process.</p></div>
<div><span class="num">03</span><h3>Built to work together</h3><p>All agents are designed to share the same infrastructure: customer records, company knowledge, permissions and audit trails.</p></div>
</div>
<p class="pf-note">Availability — Early Access: we are onboarding a limited number of businesses. In Development: being built now; product pages use illustrative interfaces and fictional demo data.</p></section>"""
rep('<section id="agents">', products_section + '<section id="agents">')
rep("</body></html>", '<script src="/assets/art.js" defer></script><script src="/assets/forma.js" defer></script></body></html>')
src = src.replace(SITE, SITE_URL)
(ROOT / "index.html").write_text(src)

# ───────────────────────── shared pieces for product pages ─────────────────────────
original = (ROOT / "_original/forma-human-v2.html").read_text()
base_css = re.search(r"<style>(.*?)</style>", original, re.S).group(1).strip()
a11y_css = re.search(r"</style><style>(.*?)</style>", src, re.S).group(1)
(ROOT / "assets/base.css").write_text("/* Forma Human V2 — original stylesheet (verbatim). Do not edit; extend in forma.css. */\n" + base_css + "\n" + a11y_css + "\n")

dialog = re.search(r"<dialog.*?</dialog>", src, re.S).group(0)
form_js = base.form_js
footer = re.search(r"<footer>.*?</footer>", src, re.S).group(0)
pause_hero = ""


def header(active: str) -> str:
    nav = (f'<header><a class="logo" href="/" aria-label="Forma — home">forma<span style="color:var(--accent)">.</span></a>'
           f'<nav aria-label="Primary"><a href="/#products">Products</a><a href="/#agents">Capabilities</a><a href="/#approach">Approach</a>'
           f'<button type="button" class="cta" aria-haspopup="dialog" aria-label="Request a demo" data-open-dialog data-product="{e(active)}">Request a demo <span aria-hidden="true">↗</span></button></nav></header>')
    switch = '<nav class="pp-switch" aria-label="Products">' + "".join(
        f'<a href="/products/{p["id"]}"{" aria-current=page" if p["id"] == active else ""}>{e(p["short"])}</a>' for p in PRODUCTS) + "</nav>"
    return nav + switch


def page(p, idx: int) -> str:
    prev_p, next_p = PRODUCTS[idx - 1], PRODUCTS[(idx + 1) % len(PRODUCTS)]
    title = f"{p['name']} — {p['headline']}"
    url = f"{SITE_URL}/products/{p['id']}"
    caps = "".join(f'<div class="line"><span>{i:02d}</span><b>{e(c)}</b><span>{e(d)}</span></div>' for i, (c, d) in enumerate(p["capabilities"], 1))
    steps = "".join(f'<div class="pp-step"><b>{e(t)}</b><p>{e(d)}</p></div>' for t, d in p["steps"])
    status_note = {
        "available": "Available now.",
        "early_access": "Early Access: we are onboarding a limited number of businesses and shaping the product with them.",
        "in_development": "In Development: this product is being built. The interface and demo above are illustrative and use fictional data.",
    }[p["status"]]
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(p['description'])}">
<link rel="canonical" href="{url}">
<meta name="theme-color" content="#f8f7f4"><meta name="color-scheme" content="light">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="icon" href="/favicon.ico" sizes="32x32"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="website"><meta property="og:site_name" content="Forma"><meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(p['description'])}">
<meta property="og:url" content="{url}"><meta property="og:image" content="{SITE_URL}/og-image.png"><meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/assets/base.css"><link rel="stylesheet" href="/assets/forma.css"></head><body>
<a class="skip" href="#main">Skip to content</a>{header(p['id'])}
<main id="main" tabindex="-1">
<div class="hero split pp-hero"><div class="copy"><div class="pf-meta"><span>{idx + 1:02d} / {e(p['name'])}</span>{badge(p)}</div>
<h1>{e(p['headline'])}</h1><p>{e(p['description'])}</p>
<div class="pp-actions"><button type="button" class="cta" aria-haspopup="dialog" data-open-dialog data-product="{e(p['name'])}">Request a demo <span aria-hidden="true">↗</span></button><a class="btn-ghost" href="#demo">Try the demo ↓</a></div></div>
<div class="pp-art" aria-hidden="true" data-art="{p['id']}"></div></div>
<section id="capabilities"><div class="eyebrow">01 / Capabilities</div><h2>What it does.</h2>{caps}</section>
<section id="how"><div class="eyebrow">02 / How it works</div><h2>From signal to outcome.</h2><div class="pp-steps">{steps}</div></section>
<section id="interface"><div class="eyebrow">03 / Interface</div><h2>Built for the people who run the business.</h2>
<div class="pp-label">Illustrative interface · fictional data</div>{PREVIEWS[p['id']]}</section>
<section id="demo"><div class="eyebrow">04 / Try it</div><h2>A quick demonstration.</h2>
<p style="margin:-10px 0 26px">This demo runs entirely in your browser on fictional data. It is isolated from any production system, sends no messages and processes no real customer data.</p>
<div class="pp-frame"><div class="pp-bar"><b>{e(p['name'])} · demo</b><span>Fictional data · nothing is sent</span></div>{DEMOS[p['id']]}</div></section>
<section class="pp-cta" id="request"><div class="eyebrow">{STATUS_LABEL[p['status']]}</div><h2>See it with your own workflow.</h2>
<p>{e(status_note)} Tell us about your business and we’ll show you how the {e(p['short'])} Agent would work for you.</p>
<button type="button" class="cta" aria-haspopup="dialog" data-open-dialog data-product="{e(p['name'])}">Request a demo <span aria-hidden="true">↗</span></button></section>
</main>
<nav class="pp-pager" aria-label="More products"><a href="/products/{prev_p['id']}"><small>Previous</small>{e(prev_p['name'])}</a><a href="/products/{next_p['id']}"><small>Next</small>{e(next_p['name'])}</a></nav>
{footer}{dialog}{form_js}<script src="/assets/art.js" defer></script><script src="/assets/forma.js" defer></script></body></html>"""


(ROOT / "products").mkdir(exist_ok=True)
for i, p in enumerate(PRODUCTS):
    (ROOT / "products" / f"{p['id']}.html").write_text(page(p, i))

# ───────────────────────── robots + sitemap ─────────────────────────
(ROOT / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {SITE_URL}/sitemap.xml\n")
urls = [f"{SITE_URL}/"] + [f"{SITE_URL}/products/{p['id']}" for p in PRODUCTS]
(ROOT / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                                  + "".join(f"  <url><loc>{u}</loc></url>\n" for u in urls) + "</urlset>\n")
print("built index.html +", len(PRODUCTS), "product pages")
