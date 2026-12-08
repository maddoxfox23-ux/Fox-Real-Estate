# Phase 2 summary — tenants, leases, manual rent payments

Status: implementation complete; step-checker PASS on static review (round 1). Remediation rounds used: 1 of 3.
IMPORTANT: no agent (including the manager) had a shell. `npx tsc --noEmit`, `npm run lint`, `npm run build` and the pgTAP tests have NOT been run. compiler_verified = false. The migration has not been applied anywhere.

User action: paste `supabase/migrations/20261209000001_phase2_tenants_leases.sql` into the Supabase SQL Editor and run it (re-runnable).

## Agents run
database-dev (x1), backend-dev (x1), frontend-dev (x2: build + fix1), step-checker (x2: FAIL round 0, PASS round 1). backend-dev and frontend-dev ran in parallel against `.claude/tasks/active/phase-2-interface.md`. No file overlaps between agents.

## Decisions
- Money in new tables = integer cents (`bigint`, `*_cents`). Forms take dollars; Zod converts once on the server.
- "Today" for balances = UTC date computed in server actions.
- Leases + payments delete: owners only. Payment edits/deletes are recorded in `rent_payment_audit` (trigger), and edited payments show an "Edited" marker.
- Overlap: `leases_no_overlap` EXCLUDE (btree_gist) on non-ended leases; leases only on long_term_rental properties (LS001).
- Outstanding balance is cumulative from lease start (no proration); overdue = unpaid amount for months whose due day has passed.

## Files written
- database-dev: supabase/migrations/20261209000001_phase2_tenants_leases.sql (NEW), supabase/tests/02_phase2_tenants_leases.test.sql (NEW, plan 49), src/types/supabase.ts (hand-edited)
- backend-dev: lib/validations/{money,tenant,lease,payment}.ts (NEW), actions/{tenants,leases,payments}.ts (NEW), actions/properties.ts (deleteProperty 23503 mapping), .claude/tasks/completed/api-contract.md (Phase 2 section)
- frontend-dev: app/(pages)/tenants/{page,new/page,[id]/edit/page}.tsx, app/(pages)/leases/{page,new/page,[id]/page,[id]/edit/page}.tsx, app/(pages)/dashboard/page.tsx, components/tenants/{tenant-form,delete-tenant-button}.tsx, components/leases/{lease-form,lease-status-badge,lease-balance,delete-lease-button}.tsx, components/payments/{payment-form,payment-history,delete-payment-button}.tsx, components/dashboard/rent-summary.tsx, components/properties/property-card.tsx, components/nav/app-nav.tsx, components/ui/{form-field,error-card}.tsx (NEW), lib/format.ts

## Remediation log
- Round 0 B1 (fixed): lease/payment forms sent Zod output (cents) to actions that re-parse as dollars -> 100x amounts. Fix: forms send `getValues()` raw input.
- Round 0 B2 (dismissed): concern that `extensions.gist_uuid_ops` needs PG18. btree_gist has supported uuid since PG10; Supabase is PG15/17. Watch item until the migration is applied.

## Non-blocking findings to watch
- Lease status is set by hand (upcoming/active/ended); occupancy and rent roll use status 'active' plus dates. A lease that has passed its end date stays "active" until edited.
- Lease detail/edit pages show 404 on any getLease failure (including transient errors).
- No UI to view the payment audit history (data is recorded).
- UTC "today": near midnight, overdue flags may flip a few hours early/late for US users.
- Hand-written types; tsc risk spots: Zod v4 `ctx.issues.push` in transforms, `.rpc("lease_balances").eq(...)` typing, `Button size="sm"` + destructive variant.
- If the migration errors on the EXCLUDE line, replace `property_id extensions.gist_uuid_ops with =` with `(property_id::text) with =`.
