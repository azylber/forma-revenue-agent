# Forma — website

Static, framework-free site. Pages: `/`, `/about`, `/products/{revenue,support,sales,knowledge,operations}`,
`/products/{rights,contract-intelligence}` and the interactive demos `/demo/rights`, `/demo/contract-intelligence`.

```bash
python3 scripts/build.py <formspree_id or -> https://forma-ai-studio-five.vercel.app   # generate pages
python3 scripts/serve.py 4300                                                        # preview (mimics Vercel cleanUrls)
python3 scripts/test_site.py /tmp/site-shots                                         # QA: 214 checks, desktop + 375/390/430
python3 scripts/test_demos.py                                                        # demo flows: 86 checks, desktop + 390 (server on :4300)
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

## Specialized products — Phase 1 (interactive demos)

Marketing pages come from `SPECIALIZED` in `scripts/site_data.py` (hero with a live, scaled demo preview,
three benefits, how the agent works, book a demo). Demos are separate static apps (vanilla ES modules, no
build step, no new libraries) and never load anything remote.

| | Rights (`assets/rights`, dark) | Contract Intelligence (`assets/ci`, warm editorial) |
|---|---|---|
| **Functional in the browser** | 64-bit aHash (unchanged from the prototype), dHash and SHA-256 computed on real pixels (`assets/apps/match.js`); upload of protected assets with ingestion progress; local "check an image" matching; zoom, pan, overlay with opacity, fullscreen, synced zoom; case actions (approve for enforcement, dismiss, request evidence, reviewer, notes, authorize seller); editable takedown drafts; evidence package export | Deterministic comparison: clause parsing, alignment (numbering + similarity, moved/renumbered), word-level diff, number/date/percent/money detection (`engine.js`); TXT and DOCX reading in the browser (`docx.js`); findings linked to both documents; 3 view modes; resizable canvas; tender requirement checks (`tender.js`); report exports |
| **Simulated, labeled in the UI** | Discovery scans and sources, the seeded investigation cases, "AI investigation summary" and assessments (written for the fictional cases) | Answers to questions are rule-based lookups over the findings ("rule-based", not live AI); impact wording for the sample documents |
| **Planned (Phase 2)** | PDQ + visual embeddings (pgvector), one authorized discovery provider, persistent cases, workspace entitlements | PDF extraction + OCR, server-side processing worker, AI interpretation with source references, persistent cases |

- Data is fictional: brand "Halden Audio", sellers and marketplaces on `.example` domains, sample contracts/tender.
- Rights sample photos are crops of the approved design mockup supplied by Forma (`assets/rights/img`);
  replace with owned/licensed product photography before any public launch.
- Fonts: DM Sans and Gelasio (both SIL OFL, licences in `assets/fonts`), self-hosted.
- Environment variables: none for Phase 1. Demos are framed only by the site itself (`/demo/*` sends
  `X-Frame-Options: SAMEORIGIN` + `frame-ancestors 'self'`; every other path stays `DENY`).
- Status shown on the site: "In development" — nothing implies these products run in production.
