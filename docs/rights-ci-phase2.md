# Rights + Contract Intelligence — Phase 2 (live agents)

Both agents now run inside app.agentsbyforma.com and open from Forma Workspace (`#/rights/<workspace>`,
`#/ci/<workspace>`). They are **early access**: Forma activates them per customer in Forma Control.
The public demos on agentsbyforma.com stay as they are.

## What is real

| Piece | How |
|---|---|
| Per-customer access | `agent_enabled()` in RLS on every table + private Storage bucket `agent-files/<workspace>/<rights|ci>/…`. Suspending the agent cuts access at once. |
| PDQ | Meta's PDQ algorithm implemented in `src/rights/pdq.ts` (Jarosz filter → 64×64 → 16×16 DCT → median). Computed in the browser; asset images also store the 8 mirrored/rotated variants so flipped copies match. Distance in SQL (`pdq_best`). Not yet checked against Meta's official test vectors. |
| Embeddings | Voyage multimodal (`voyage-multimodal-3`) via `/api/rights/embed`, stored as `real[]`, cosine in SQL. **Off until `VOYAGE_API_KEY` is set** (needs your approval: paid). |
| Discovery | Mercado Livre official API (`ML_CLIENT_ID`, `ML_CLIENT_SECRET`) and Google Cloud Vision Web Detection (`GOOGLE_VISION_API_KEY`). Plus manual links/screenshots (free). No scraping. |
| PDF / OCR | Claude reads PDFs (digital or scanned) in batches of 8 pages, up to 100 pages / 32 MB. TXT is split locally without AI. |
| AI with sources | Claude citations over our extracted pages: every citation maps to document + page + quoted text. Comparison findings stay deterministic; the AI only explains them. |
| Drafts | Claude drafts takedown requests for a person to edit and approve. Nothing is ever sent or reported by the system. |

## Safeguards

- Provider and AI output (discovery results, extracted text, explanations, answers, AI drafts) are written only by
  the server with the service role, after checking access with the user's own token (`agent_access`).
  Users cannot fabricate them (tested in `supabase/tests/rls_test.sql`, section 8f).
- Candidate evidence cannot be edited after the fact; a draft must be approved before it can be marked as sent.
- Budgets per workspace in `organization_agents.limits`: `monthly_ai_usd` (25), `monthly_ai_calls` (300),
  `monthly_discovery_runs` (100). Usage is written to `usage_events` (tokens measured, cost estimated from
  `CLAUDE_USD_PER_MTOK_IN` / `CLAUDE_USD_PER_MTOK_OUT` when set).
- Remote images are fetched only from https, never private addresses, max 8 MB, images only.

## Environment variables (Vercel, server only)

| Variable | For | Required |
|---|---|---|
| `ANTHROPIC_API_KEY` | PDF reading, explanations, questions, drafts | for AI features |
| `CLAUDE_MODEL` | default `claude-sonnet-5-5` | no |
| `CLAUDE_USD_PER_MTOK_IN`, `CLAUDE_USD_PER_MTOK_OUT` | cost estimates in Control | no |
| `ML_CLIENT_ID`, `ML_CLIENT_SECRET`, `ML_SITE` (default `MLB`) | Mercado Livre search | for ML discovery |
| `GOOGLE_VISION_API_KEY`, `GOOGLE_VISION_USD_PER_REQUEST` | web detection | for web discovery |
| `VOYAGE_API_KEY`, `VOYAGE_MODEL`, `VOYAGE_USD_PER_IMAGE` | image embeddings | optional |

## Known limits

- Rule-based findings and their explanations are written in English; the AI explanation follows the user's language.
- The clause parser expects numbered clauses (`4.`, `4.1.`); contracts written as "Cláusula Primeira" are compared as full text.
- PDQ catches copies of the same photo (resized, recompressed, mirrored, rotated 90°). Counterfeits photographed
  separately need embeddings, and a match is never proof of infringement.
- Mercado Livre's API access rules change; the app token flow may need adjusting when the app is created.

## Tests

- `tests/pdq.test.ts` — PDQ properties (resize, brightness, noise, mirror/rotation, quality)
- `tests/agents.test.ts` — providers, citations, transcription parsing, API authorization, budgets (all mocked)
- `tests/agents_e2e.py` — both apps in the browser against a mocked backend; real PDQ in the browser
- `npm run test:rls` — section 8f
