"""Build the Forma site from the untouched original design by additive, asserted edits only.
The original <style> block and hero markup stay byte-identical; new rules live in assets/forma.css.

usage: python3 scripts/build.py <formspree_id or -> <site_url>
"""
import pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
src = (ROOT / "_original/forma-human-v2.html").read_text()
SITE = "__SITE_URL__"  # replaced with the real Vercel URL at deploy time

def rep(old, new, count=1):
    global src
    n = src.count(old)
    assert n == count, f"expected {count}x {old!r}, found {n}"
    src = src.replace(old, new)

TITLE = "Forma — Independent AI studio | AI agents for real work"
DESC = ("Forma is an independent AI studio. We build AI agents that execute real work. "
        "More revenue, fewer manual tasks, better operations.")

head_extra = f"""<meta name="description" content="{DESC}">
<link rel="canonical" href="{SITE}/">
<meta name="theme-color" content="#f8f7f4">
<meta name="color-scheme" content="light">
<meta name="robots" content="index,follow">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Forma">
<meta property="og:title" content="Forma — Make work more human.">
<meta property="og:description" content="{DESC}">
<meta property="og:url" content="{SITE}/">
<meta property="og:image" content="{SITE}/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Forma — Make work more human.">
<meta property="og:locale" content="en_US">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Forma — Make work more human.">
<meta name="twitter:description" content="{DESC}">
<meta name="twitter:image" content="{SITE}/og-image.png">
<script type="application/ld+json">{{"@context":"https://schema.org","@type":"Organization","name":"Forma","url":"{SITE}/","logo":"{SITE}/apple-touch-icon.png","description":"{DESC}"}}</script>
"""

# 1. head: proper <head>, new title, metadata
rep('<html lang="en"><meta charset="utf-8">', '<html lang="en"><head><meta charset="utf-8">')
rep('<title>Forma — Human</title>', f'<title>{TITLE}</title>\n{head_extra}')

# 2. additive CSS only (skip link, keyboard focus ring, reduced motion for smooth scroll)
extra_css = ("<style>.skip{position:absolute;left:-9999px;top:8px;z-index:10;background:var(--fg);color:var(--bg);"
             "padding:10px 16px;border-radius:5px;font-size:13px}.skip:focus{left:6vw}"
             ":focus-visible{outline:2px solid var(--accent);outline-offset:3px}main:focus{outline:none}"
             "@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}</style></head><body>")
rep(' </style><header>', ' </style>' + extra_css + '<a class="skip" href="#main">Skip to content</a><header>')

# 3. semantics / a11y attributes (no visual change)
rep('<a class="logo" href="#">', '<a class="logo" href="#" aria-label="Forma — back to top">')
rep('<nav>', '<nav aria-label="Primary">')
rep('<main>', '<main id="main" tabindex="-1">')
rep("<button class=\"cta\" onclick=\"document.querySelector('dialog').showModal()\">",
    "<button type=\"button\" class=\"cta\" aria-haspopup=\"dialog\" onclick=\"document.querySelector('dialog').showModal()\">", 3)
# aria-labels so screen readers skip the decorative ↗ (wrapping glyphs in spans shifted anti-aliasing)
for label in ["Let's talk", "Build your AI workforce", "Start a conversation"]:
    rep(f'onclick="document.querySelector(\'dialog\').showModal()">{label} ↗',
        f'aria-label="{label}" onclick="document.querySelector(\'dialog\').showModal()">{label} ↗')
rep('<button class="cta">Send inquiry ↗', '<button class="cta" aria-label="Send inquiry">Send inquiry ↗')
rep('<div class="visual"><svg ', '<div class="visual" aria-hidden="true"><svg focusable="false" ')
rep('<dialog>', '<dialog aria-labelledby="dlg-title">')
rep('<h2 style="font-size:35px">', '<h2 id="dlg-title" style="font-size:35px">')
rep('<input required placeholder="Your name" aria-label="Your name">',
    '<input required name="name" autocomplete="name" placeholder="Your name" aria-label="Your name">')
rep('<input required type="email" placeholder="Work email" aria-label="Work email">',
    '<input required type="email" name="email" autocomplete="email" placeholder="Work email" aria-label="Work email">')
rep('<textarea required placeholder', '<textarea required name="message" placeholder')

# 3b. contact form -> Formspree (works without JS too; honeypot is display:none so nothing visible changes)
FORMSPREE = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] != "-" else None
SITE_URL = sys.argv[2] if len(sys.argv) > 2 else None
form_js = ""
if FORMSPREE:
  rep("""<form onsubmit="event.preventDefault();document.getElementById('note').textContent='Demo only — no message was sent.'">""",
    f'<form id="contact" action="https://formspree.io/f/{FORMSPREE}" method="POST">'
    '<input type="hidden" name="_subject" value="New inquiry — forma website">'
    '<input type="text" name="_gotcha" tabindex="-1" autocomplete="off" aria-hidden="true" style="display:none">')
  form_js = ("<script>(()=>{const f=document.getElementById('contact'),n=document.getElementById('note');if(!f||!window.fetch)return;"
             "f.addEventListener('submit',async e=>{e.preventDefault();const b=f.querySelector('button.cta');b.disabled=true;"
             "n.textContent='Sending…';try{const r=await fetch(f.action,{method:'POST',body:new FormData(f),headers:{Accept:'application/json'}});"
             "if(!r.ok)throw 0;f.reset();n.textContent='Thank you. We’ll be in touch shortly.'}catch(_){"
             "n.textContent='Something went wrong. Please try again.'}b.disabled=false})})()</script>")

# 4. perf: pause the infinite hero animation while it is off-screen (invisible to the visitor)
script = ("<script>(()=>{const a=document.querySelector('.art'),v=document.querySelector('.visual');"
          "if(!a||!v||!('IntersectionObserver'in window))return;new IntersectionObserver(e=>{"
          "a.style.animationPlayState=e[0].isIntersecting?'running':'paused'}).observe(v)})()</script>")
rep('</dialog></html>', '</dialog>' + script + form_js + '</body></html>')

# (written by build.py)
