# Forma Rights — brand-protection MVP

What runs where, what it costs, and which credentials it needs. Nothing here sends, reports or submits anything:
people review, decide and file through each platform's own channel.

## Detection pipeline

| Step | How | Cost |
|---|---|---|
| Catalog import | Server reads the brand's public store: Shopify `products.json`, WooCommerce Store API, sitemap product pages (JSON-LD / Open Graph) or the given page. robots.txt respected. Images copied to the workspace's private folder; the browser computes PDQ. | US$ 0 |
| Reverse image search | Google Cloud Vision **Web Detection** (primary). Catalog images: 1 unit (no logo detection on our own image). One-off/URL images: 2 units (web + logo). | ~US$ 3.50 / 1,000 units after Google's free tier |
| Marketplace search (optional) | Apify actors, configured per marketplace. Real cost read back from Apify (`usageTotalUsd`). | Apify free monthly credit |
| Mercado Livre (optional) | Official API, keyword search. | US$ 0 |
| Image matching / dedup | PDQ perceptual hash (open source, browser) compared in the database; **CLIP ViT-B/32** (open source, transformers.js, in the reviewer's browser, loaded from jsDelivr/Hugging Face on first use). | US$ 0 |
| Page reading | Server fetch of the public page (no browser): title, price, seller, image, availability, HTTP status. No login, no CAPTCHA bypass, robots.txt respected. | US$ 0 |
| Removal check | Server re-fetches a filed case's page; 404/410 recorded as "page gone". A person still records the outcome. | US$ 0 |

Not included: full-page screenshots (Playwright needs a browser host; Vercel functions don't ship one). Evidence today =
the found image (stored, SHA-256) + page URL + page metadata + timestamps + manual screenshots uploaded by a person.

## Classification (suggestion only)

`src/rights/classify.ts` suggests one of: copyright (copied image), suspected counterfeit, product/design copycat,
brand impersonation, potentially unauthorized seller — or "unclear". Inputs are observable signals (Vision match type,
PDQ verdict, CLIP cosine, marketplace domain, price vs. official price, brand name in domain/title/seller, logo on the
found image, repeat domain). The score orders the queue; it is not a probability. A person sets the type.

## Cost control

- Monthly budget per workspace (`rights_settings.monthly_budget_usd`, default **US$ 30**) checked before every paid call.
- Cache per image SHA-256 / query for `cache_days` (default 7): the same image is not paid for twice.
- Weekly scans (daily cron at 07:00 UTC; each workspace on its weekday) take `images_per_scan` products: high priority
  first, then products linked to repeat offenders, then the least recently scanned.
- Every run records `cost_usd` and whether it was measured (provider-reported) or estimated (list price).
- Expected operating cost with defaults: 20 products/week ≈ 86 Vision units/month ≈ US$ 0.30 after the free tier, plus
  Apify within its free credit. Raising `images_per_scan` to 200 ≈ US$ 3/month.

## Credentials (Vercel → forma-revenue-agent → Environment Variables, Production)

| Variable | Needed for | Status |
|---|---|---|
| `GOOGLE_VISION_API_KEY` | Web Detection, Logo Detection | configured |
| `GOOGLE_VISION_USD_PER_UNIT` | Optional. Price used for estimates (default 0.0035). | optional |
| `APIFY_TOKEN` | Apify runs | **to add** (Apify → Settings → Integrations → API token) |
| `APIFY_ACTORS` | Which actor per marketplace, JSON. `{query}` and `{max}` are replaced. Example: `{"mercadolivre":{"actor":"<user>~<actor>","input":{"search":"{query}","maxItems":"{max}"}},"shopee":{"actor":"<user>~<actor>","input":{"keyword":"{query}","maxItems":"{max}"}}}` — copy each actor's input field names from its Apify page. | **to add** |
| `APIFY_EST_USD_PER_RUN` | Optional. Budget reservation per Apify run before the real cost is known (default 0.10). | optional |
| `ML_CLIENT_ID`, `ML_CLIENT_SECRET` | Mercado Livre official API | not configured |
| `CRON_SECRET` | Recommended. Protects `/api/rights/cron` and `/api/widget/refresh`. Without it, the weekly cron still only runs each workspace's weekly quota once. | recommended |

## Analytics

`rights_provider_stats(ws)`: findings per provider, unique vs. overlapping URLs, decided, precision
(confirmed ÷ decided), cost and cost per confirmed violation. Shown in Reports and Scan settings.
