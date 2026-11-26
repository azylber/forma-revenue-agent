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
