# Forma — website

Static, framework-free site. Pages: `/`, `/about`, `/products/{revenue,support,sales,knowledge,operations}`.

```bash
python3 scripts/build.py <formspree_id or -> https://forma-ai-studio-five.vercel.app   # generate pages
python3 scripts/serve.py 4300                                                        # preview (mimics Vercel cleanUrls)
python3 scripts/test_site.py /tmp/site-shots                                         # QA: 186 checks, desktop + 375/390/430
```

- `scripts/site_data.py` — the five agents: copy, availability, benefits, workflow. Never mark a product
  `available` before it runs in production.
- `scripts/build.py` — shared components: header with Products dropdown, product card, product hero,
  benefits, workflow, availability badge, CTA, contact dialog, footer.
- `scripts/demos.py` — interactive demonstrations (fictional data, browser-only). The HTML is the finished
  state; `assets/site.js` plays it as a sequence (`data-at`, `data-until`, `data-active`, `data-done`,
  `data-count`, `data-action`). Without JavaScript or with reduced motion the still is complete.
- `scripts/art.py` — signature line artwork per agent and the icon set.
- The homepage hero reuses the original Human V2 artwork from `_original/forma-human-v2.html`
  (same paths and drift animation, tinted sage/olive). The test suite checks the geometry is unchanged.
- `assets/fonts/dmsans-var.woff` — DM Sans (SIL OFL, licence alongside), subset to Latin, self-hosted.
- Contact: without a Formspree ID the dialog shows “Demo only — no message was sent.”; with an ID it posts
  to Formspree (honeypot included). Every CTA opens it with the product preselected.

Previous version: git tag `v1-portfolio`.
