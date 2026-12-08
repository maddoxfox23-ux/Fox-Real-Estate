# Phase 2 — Tenants, Leases, Manual Rent Payments

## Goal
Account members can record tenants and leases for long-term rental properties, and log rent payments by hand. Shows who is renting what, what is owed, and what is overdue.

## Decisions (from user)
- Scope: tenants + leases only (no short-term bookings, no calendars, no Stripe).
- Payments: manual log only. A member records a payment received; no online payments.
- Access: all members of the account can view and edit tenant, lease and payment data.
- Single currency (USD).

## Scope (in)
1. **Tenants**: name, email, phone, notes. Belongs to an account.
2. **Leases**: property, tenant(s) (one primary tenant is enough), start date, end date, monthly rent, due day of month (1-28), security deposit, status (`upcoming` | `active` | `ended`), notes. A property cannot have two overlapping active/upcoming leases (database-enforced).
3. **Rent payments (manual log)**: lease, amount, paid date, period month (first of month), method (cash/check/transfer/other), note. Never edit history silently: edits allowed, delete allowed for owners only.
4. **Derived views**: per lease — rent due for the current month, amount paid this month, outstanding balance, overdue flag (past due day with unpaid balance). Dashboard gets: occupied vs vacant long-term properties, monthly rent roll, overdue count.
5. **Screens**: tenants list + add/edit; leases list + add/edit (pick property and tenant); lease detail with payment history and "Record payment"; property page/card shows current tenant or "Vacant"; dashboard additions above.

## Scope (out — later)
Short-term bookings and calendars, Stripe/online payments, late fees, lease documents/uploads, emails/reminders, multi-currency, expenses.

## Rules
- Every new table: RLS enabled, policies via `private.user_account_ids()`, `account_id` column on every table. A user must never read or write another account's tenants/leases/payments (pgTAP tests prove it).
- Money stored as integer cents or numeric(12,2) — pick one, use it consistently, document it.
- Lease overlap prevention with `btree_gist` + `EXCLUDE USING gist` on (property_id, daterange) for non-ended leases.
- Delivered as a NEW migration (`supabase/migrations/<timestamp>_phase2_tenants_leases.sql`), idempotent, applied by the user via Supabase SQL Editor. Hand-update `src/types/supabase.ts`.
- Active account (cookie `active_account_id`) scopes all lists; new rows go into the active account.

## Agent tasks
- **database-dev**: migration, RLS, overlap constraint, derived-view SQL (view or function), pgTAP tests, hand-written types.
- **backend-dev**: Zod schemas, server actions for tenants/leases/payments, derived data queries, update `api-contract.md`.
- **frontend-dev**: screens listed above, nav links, dashboard additions, shadcn base-ui components, accessible forms.
- **step-checker**: standard checks + cross-account isolation reviewed.

## Acceptance
- `npx tsc --noEmit`, `npm run lint`, `npm run build` pass (lead runs these).
- Overlapping leases on one property are rejected with a clear message.
- Recording a payment updates the lease's balance and the dashboard.
