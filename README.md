# Forma — landing page

Static, dependency-free landing page for Forma (independent AI studio). Deployed on Vercel.

- `index.html` — production page. Visual design is identical to the original; only metadata,
  accessibility attributes, a skip link, keyboard focus styles, reduced-motion handling and an
  off-screen animation pause were added.
- `_original/forma-human-v2.html` — untouched original design (backup; not deployed).
- `favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, `og-image.png` — icons and social preview.
- `vercel.json` — clean URLs, security and cache headers.

No build step. Preview locally with any static server, e.g. `python3 -m http.server`.

The site URL in `index.html`, `robots.txt` and `sitemap.xml` (`__SITE_URL__` before first deploy)
should match the production domain. Update it if you add a custom domain.

## Status / next steps

- Live: https://forma-ai-studio-five.vercel.app (Vercel project `forma-ai-studio`, team "AZ's projects").
- The live deploy was uploaded directly (not from Git). Until the repo is connected, the live site
  uses the 180px icon as its social preview; `index.html` in this repo already points to the full
  1200×630 `og-image.png`, which goes live on the first Git-based deploy.
- Contact form: still demo-only. To connect Formspree, the form `action` becomes
  `https://formspree.io/f/<FORM_ID>` (see `tools/build.py` in the Claude session for the exact markup).

### Push to GitHub and connect Vercel
```bash
gh repo create forma-site --private --source=. --remote=origin --push
```
Then in Vercel: Project `forma-ai-studio` → Settings → Git → Connect `forma-site`.
