# Forma Workspace & Forma Control

Two portals in the same app as Revenue:

| Route | Who | What |
|---|---|---|
| `#/workspace` | Customers (workspace members) | Home, active agents, locked catalog, agent pages, reports, integrations, notifications, settings |
| `#/admin` | Forma staff only (`agency_staff`) | Overview, workspaces, onboarding wizard, entitlements & pricing, agent registry, billing, usage & costs, integrations, activity log |

Add `?demo=1` to either route for the isolated demo (fictional data, browser-only, no network, no messages).
`&org=demo-leve | demo-cafe | demo-viva` picks the demo customer. The floating bar switches between them and Control.

## Roles

- **Forma super admin** = `agency_staff.role = 'admin'`: everything, including the agent registry.
- **Forma operator** = `agency_staff.role = 'support'`: workspaces, entitlements, pricing, billing, usage.
- **Customer administrator** = workspace `owner` / `admin`: people, activation requests.
- **Customer member** = `operator` / `viewer`: uses active agents.

Forma staff never read customer personal data from Control: only metadata, entitlements, pricing, usage and billing.

## Security model

- Entitlements live in `organization_agents`. `agent_enabled(ws, agent)` is used in RLS on every Revenue table,
  so a suspended or never-subscribed agent returns no data even if someone calls the API directly.
- `open_agent()` rejects opening an agent that isn't active; the UI's lock icons are only visual.
- Every `admin_*` function checks `is_agency_admin()`; customers get "not allowed".
- Coming-soon agents cannot be activated; agents added to the registry start as *not operational*.
- Invites go through `/api/admin/invite` (server-side, service role never reaches the browser).
- All admin actions are written to the audit log.

## Onboarding a customer (live)

1. Control → **Add workspace**: company, locale, administrator e-mail, agents, custom pricing, limits, integrations.
2. The administrator receives an e-mail invite and lands in their workspace on first sign-in.
3. Activate / pause / suspend agents and edit pricing in the workspace's **Subscribed agents** tab.
4. Record implementation fees, monthly fees and payments in **Billing** (manual — no payment provider).
5. Costs: LLM/WhatsApp are *measured*; storage/processing allocations are *estimated*; customer-paid costs are tracked separately.
   Margins need a manual USD→BRL rate (Control → Settings).

## Status

| Area | State |
|---|---|
| Portals UI (EN / pt-BR, desktop & mobile) | Functional |
| Demo mode (3 fictional customers) | Functional, simulated integrations |
| Database: entitlements, RLS, admin functions, audit | Written and tested locally (`npm run test:rls`); **not yet applied to Supabase** |
| Invite e-mails | Functional once migration is applied |
| Reports | Demo reports; live monthly reports need a generation job (not built) |
| Integrations other than CSV/Consumer file import | Registry and status only; no live connector |
| Billing | Manual records only, by design |
| Support, Sales, Knowledge, Operations agents | Not available in production (coming soon) |

## Tests

- `npx tsx --test tests/portal.test.ts` — entitlements, isolation, ranking, costs, i18n
- `python3 tests/portal_e2e.py` — 10-step vertical slice + reports, integrations, notifications, language, mobile
- `npm run test:rls` — database policies and admin functions (104 checks)
