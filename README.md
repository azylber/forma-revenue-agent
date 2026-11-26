# Forma Revenue Agent

A multi-tenant, AI-assisted WhatsApp **revenue agent** for small businesses, built by Forma.
It analyzes customer and order data, finds sales opportunities, proposes campaigns, prepares
personalized WhatsApp messages, and measures what they brought in. The business owner approves
everything in plain Portuguese; nothing technical is required.

First pilot: **Leve à Mesa** (healthy meal delivery). Nothing here is specific to food: the
industry only shows up in the demo data and the template copy.

> **Status: Phase 1 (functional demo + core architecture).**
> The demo runs entirely in the browser with fictional data. It never calls Meta and never sends a
> real message. Real sending is blocked twice: the `ENABLE_REAL_SENDING` env flag and a per-workspace
> `real_sending` feature flag enforced by a database trigger.

---

## 1. What's in the box

| Area | State | Where |
|---|---|---|
| Demo app (pt-BR): Visão geral, Meu agente, Campanhas (+ 3-step Nova campanha), Automações, Clientes, Conversas, Configurações, onboarding, agency area (by URL, admins) | ✅ working, browser-tested desktop + mobile | `src/ui` |
| Weekly automations: Sunday–Thursday style recurring campaigns, idempotent preparation 3 days ahead, owner-authorized automatic mode, overlap analysis, natural-language rules | ✅ unit-tested + RLS-tested | `src/domain/schedule.ts`, `supabase/migrations/20261127*` |
| Deterministic core: phone normalization, CSV/XLSX import, RFM + lifecycle, segments, eligibility (consent, opt-out, suppression, frequency caps, quiet hours), budgets, campaign state machine, idempotent delivery planning, attribution, opportunities, automation rules engine | ✅ unit-tested | `src/domain` |
| Agent: provider abstraction (OpenAI / Anthropic / offline), zod-validated structured intent, controlled functions that build proposals | ✅ unit-tested (providers with mocked HTTP) | `src/agent` |
| WhatsApp Cloud API client, webhook signature validation, parsing, status merging, opt-out detection, 24h window, error classification, retries/backoff, token bucket, crash-safe sending worker | ✅ unit-tested, **not yet wired to live routes** | `src/server` |
| Secrets encryption (AES-256-GCM, tenant-bound) | ✅ unit-tested | `src/server/crypto.ts` |
| Supabase schema: tenancy, roles, RLS, consent ledger, sticky opt-out, append-only audit, agency access grants, LGPD export/delete/retention, durable job queue | ✅ 47 checks on real Postgres 16 | `supabase/` |
| Next.js app, Supabase Auth UI, live API routes, cron/worker deployment | ⏳ Phase 2 (see §8) | — |

### Why the demo isn't Next.js yet
This was built in an environment without package-registry access, so Next.js and the Supabase SDK
could not be installed or tested there. Everything was structured so the move is mechanical:
`src/domain`, `src/agent` and `src/server` have no framework imports and move as-is into
`lib/`; `src/ui` components move into `app/` routes; the pure actions in `src/demo/state.ts` map
1:1 to server actions / route handlers backed by Supabase.

## 2. Architecture

```
            ┌──────────── Browser (pt-BR UI) ─────────────┐
            │ Overview · Agent chat · Campaigns · Clients  │
            │ Inbox · Settings · Onboarding · Agency       │
            └───────────────┬──────────────────────────────┘
                            │ (Phase 2: server actions / route handlers, Supabase Auth JWT)
┌───────────────────────────▼───────────────────────────────────────────────┐
│ Server (Vercel)                                                            │
│  agent/orchestrator ── provider.interpret()  →  zod AgentIntent (only)     │
│        │                                                                   │
│        └─► deterministic functions: segments → eligibility → template      │
│            → schedule (quiet hours) → cost → budget  ⇒  CampaignProposal   │
│  Approval (owner/admin) ─► job_queue ─► sending worker (idempotent)        │
│  /api/webhooks/whatsapp: signature check → dedupe → statuses / replies /   │
│                          opt-outs / template approvals                     │
└───────────────┬───────────────────────────────┬────────────────────────────┘
                │ RLS-scoped queries            │ Graph API (per-tenant WABA)
        ┌───────▼────────┐               ┌──────▼──────────────┐
        │ Supabase (PG)  │               │ Meta WhatsApp Cloud │
        └────────────────┘               └─────────────────────┘
```

**Rules of the road**
- **The model can only fill a schema.** `AgentIntent` (zod, `.strict()`) is the single output an LLM
  may produce: objective, audience hints, schedule hints, coupon, optional draft. Unknown fields,
  SQL, "send now" flags, malformed JSON → rejected, nothing runs (tested).
- **Deterministic where it matters.** Audiences, eligibility, consent, caps, quiet hours, cost and
  budget are code. Personalization is template variables (`{{1}}`, `{{2}}`), not an LLM call per
  message.
- **Model drafts are filtered**: no links, phone numbers, unknown variables, or health/body claims;
  failing drafts fall back to the approved template.
- **Edited text ⇒ new Meta template.** If the message differs from an approved template, the
  campaign goes to *Aguardando aprovação da Meta* before it can be scheduled.
- **Idempotency.** One delivery per `campaign_id + customer_id` (unique key in the DB and in code);
  `wamid` is unique; webhooks are deduped by event key; the worker re-checks consent, emergency stop
  and budget at send time and survives crashes without double-sending (tested).
- **Tenant isolation is in the database.** Every tenant table has RLS through `is_member()` /
  `has_role()`. Approving campaigns, budgets, emergency stop and secrets are owner/admin only;
  authorizing automatic mode is owner only. Secrets live in a column that client roles cannot select.
- **Agency access is explicit.** Forma staff see workspace metadata only. Customer data requires a
  time-boxed (≤30 days) grant from the business owner, is read only through
  `agency_read_customers()`, and every access is written to the append-only audit log.

### Campaign states
`rascunho → aguardando_aprovacao → (aguardando_meta) → agendada → em_andamento → concluida`
with `pausada`, `falhou`, `cancelada`. Transitions are defined once in
`src/domain/campaigns.ts` and enforced again by the `guard_campaign` trigger.

### Execution modes
- **Manual**: the agent only acts when asked.
- **Assisted (default)**: scheduled analysis prepares campaigns *for approval*.
- **Automatic**: only rules the owner explicitly authorized, within per-run, per-campaign and monthly
  budgets, never during an emergency stop. Anything else falls back to approval.

### Product experience (v2 refinement)
- **Visão geral** answers four questions in order: what the agent did (greeting + status + activity),
  what needs attention (approvals, escalations), how the business is doing (4 metrics with a shared
  date range; comparisons only shown when both periods have enough campaigns), what to do next
  (one featured opportunity + a compact list, the command bar, *Nova campanha* and *Calendário*).
- **Meu agente**: threads with history, voice input (Web Speech API, falls back to typing),
  structured cards instead of long text: interactive campaign proposals, weekly plan, results
  summary, opportunity list. Follow-ups such as “Muda para 20% e manda amanhã” become an
  `ajustar_proposta` intent that updates the open proposal in place; the chat never creates a
  campaign — only *Revisar envio → Aprovar* does, after an explicit confirmation.
- **Nova campanha** (no AI required): Público → Mensagem → Revisão e envio, with audience counts and
  exclusions, approved templates, variables, image/video and link buttons (both flagged as needing
  Meta approval), optional copy suggestions, realistic preview, send now/schedule, frequency and
  overlap warnings, test messages to authorized numbers, duplication.
- **Automações**: weekly calendar (default), monthly calendar and list; click a day to create or edit;
  pause, edit, duplicate, delete; drafts awaiting approval; overlap and budget projections.
- **Clientes**: overview + six actionable segments, custom and natural-language segments, list with
  filters, import in four steps with history. Imports never lose existing consent or opt-out records.
- **Configurações**: everyday business settings (name, logo, brand color, sending limits, team,
  privacy) separated from *Integrações técnicas* (WhatsApp/WABA, AI provider, agency access),
  shown only to owners/admins.
- **Mobile**: bottom navigation (Início, Agente, +Nova, Conversas, Mais), sheets instead of side
  drawers, no horizontal scroll (checked by the E2E suite on every route).
- **Workspace customization**: business name, logo, brand color, owner name, sales system, segments,
  templates, rules and integrations live in workspace state. Leve à Mesa is only the demo data.
  Known limitation: product categories (`frango`, `carne`…) are still a food-specific enum in
  `src/domain/types.ts`; Phase 2 should turn them into per-workspace catalog categories.

### Demo data scale
15,300 fictional customers: ~3,400 with full order history (3,000+ bought this year) and ~11,900
older customers that only exist as aggregates from a sales-system export. About 40% have recorded
marketing consent — consent is never assumed. The base is regenerated deterministically from the
workspace creation time and only changes on top of it are stored in the browser.

## 3. Repository layout

```
src/domain      deterministic business logic (shared by server and UI)
src/agent       LLM provider abstraction, schema, demo interpreter, orchestrator
src/server      WhatsApp Cloud API client, webhooks, sending worker, crypto
src/demo        fictional Leve à Mesa dataset and demo state/actions
src/ui          React UI (pt-BR), Tailwind v4
supabase/       migrations + RLS test suite
tests/          unit tests (node:test) and browser E2E (Playwright)
scripts/        offline build (esbuild + Tailwind compiler), smoke screenshots
```

## 4. Running locally

Requirements: Node 22+. Python 3 + Playwright + Chrome only for the E2E suite; Postgres 15+ only for
the RLS suite.

```bash
npm ci
npm run preview          # builds and serves the demo at http://localhost:4173
```

The demo stores its state in `localStorage` (only the changes on top of the deterministic base).
**Demo → Reiniciar demonstração** (bottom of the sidebar, or the *Demo* pill on mobile) recreates it.

## 5. Tests

```bash
npm test                 # strict typecheck + 36 unit tests (domain, agent, server, schedule, demo state)
PGHOST=localhost PGUSER=postgres npm run test:rls   # 53 RLS / safeguard checks on a scratch DB
npm run test:e2e         # 142 browser checks: full product, desktop + mobile
```

The E2E run covers: homepage hierarchy; agent proposal, follow-up updating the same proposal,
edit, review, test message, confirmation, approval and simulated send; weekly plan and summary
cards; thread history; the persistent agent panel; the 3-step manual flow (send now, Meta-approval
path, duplication); weekly/monthly/list automations, natural-language creation, edit, pause,
duplicate, owner authorization for automatic mode; segments, natural-language segments, customer
filtering, Consumer-style import with history; inbox filters, editable suggestions, human vs
automated labels; business vs technical settings, brand color, emergency stop; **no external
network requests**; no horizontal overflow on 13 mobile routes.

Note: `@types/react` was not available offline, so `src/ui` is bundled by esbuild without a strict
JSX typecheck (`tsconfig.ui.json` runs it with JSX-typing errors filtered). Install `@types/react`
in Phase 2 and add `src/ui` to `npm run typecheck`.

## 6. Deployment (Vercel)

The demo is a static build (`npm run build` → `dist/`), configured in `vercel.json` with security
headers and a strict CSP. Use a **new, separate Vercel project**; nothing here touches other
projects. Not deployed yet: deploying needs the owner's authorization.

## 7. Environment variables

Not needed for the demo. For production see `.env.example`:

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | client (RLS-scoped) access |
| `SUPABASE_SERVICE_ROLE_KEY` | worker / webhooks only, never shipped to the browser |
| `CREDENTIALS_ENCRYPTION_KEY` | 32-byte base64 key for AES-256-GCM secrets |
| `META_APP_ID`, `META_APP_SECRET`, `META_EMBEDDED_SIGNUP_CONFIG_ID` | Forma's Meta app; businesses connect their own WABA via Embedded Signup (no passwords shared) |
| `META_WEBHOOK_VERIFY_TOKEN` | webhook GET handshake |
| `META_GRAPH_VERSION` | Graph API version (default `v23.0`; check the latest supported version) |
| `ENABLE_REAL_SENDING` | global kill switch (default `false`) |
| `SENTRY_DSN` | error monitoring |

Per-business AI keys (OpenAI or Anthropic) are entered in the app, encrypted with
`CREDENTIALS_ENCRYPTION_KEY`, and usage is recorded in `ai_usage` so each business pays for its own
consumption.

## 8. Remaining production requirements (Phase 2 → 3)

**Must be done before any real message is sent**
1. Port UI to Next.js App Router; Supabase Auth (magic link) and workspace switcher.
2. Route handlers: `/api/agent` (server-side provider call with decrypted BYOK key + usage limits),
   `/api/campaigns/*` (approve/pause/cancel through RLS), `/api/webhooks/whatsapp`
   (raw-body signature check → `webhook_events` dedupe → apply events).
3. Worker: Vercel Cron or a queue consumer calling `claim_jobs()` + `runSendBatch()`; plus a
   Postgres-backed `SendRepo` implementation and a suppression check that also matches hashed phones
   (`sha256:` entries left by LGPD erasure).
4. Meta Embedded Signup flow, phone number registration, template sync job, quality-rating and
   messaging-tier monitoring.
5. Penetration-style tests for RLS through the real Supabase API (JWT per role), rate limiting
   per workspace, Sentry, structured logs for campaign execution.
6. Legal: privacy policy and LGPD-compliant consent text for each business's opt-in points;
   DPA between Forma and each business.
7. Enable `real_sending` for one workspace with a tiny audience of internal numbers first.

**Phase 3**: inbox AI replies with confidence gating (autonomous mode stays off by default), CRM /
e-commerce integrations (orders, abandoned carts), multi-touch attribution, automated weekly
summaries.

## 9. External service costs (verify before go-live)

| Service | Who pays | Cost model |
|---|---|---|
| Meta WhatsApp Cloud API | the business, on its own WABA | Per **delivered** template message. Brazil BRL rate card (from Jul 2026): marketing ≈ R$ 0,3217, utility/authentication ≈ R$ 0,0350. Service-message pricing is changing in 2026; check Meta's current rate card. Rates live in `src/domain/costs.ts`. |
| OpenAI / Anthropic | the business (BYOK) | Per token. The agent only calls the model to interpret instructions and draft text, not once per message. |
| Supabase | Forma | Pro plan $25/month per organization + compute per project (≈$10/project, first offset by credit) + usage. |
| Vercel | Forma | Pro $20/user/month + usage. The demo alone fits the Hobby plan, but commercial use requires Pro. |

The demo itself has no running cost and makes no external calls.

## 10. Privacy & LGPD

Data minimization (name, phone, consent, orders; no sensitive or health data, and no health-based
segmentation); a consent ledger with source and timestamp; opt-out is sticky (imports can't revert
it); suppression list; export and erasure functions (`lgpd_export_customer`,
`lgpd_delete_customer`); retention job (`apply_retention`); audited agency access. All demo
people, phone numbers (unallocated `9 0xxx` range), orders and metrics are fictional.
