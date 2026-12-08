# Phase 3 summary — short-term bookings

Status: implementation complete; step-checker PASS on static review (round 0). Remediation rounds used: 0 of 3.
IMPORTANT: no agent (including the manager) had a shell. `npx tsc --noEmit`, `npm run lint`, `npm run build` and the pgTAP tests have NOT been run. compiler_verified = false. The migration has not been applied anywhere. Step-checker had no write tool; its verdict JSON was transcribed by the manager.

User action: paste `supabase/migrations/20261210000001_phase3_bookings.sql` into the Supabase SQL Editor and run it (re-runnable). Requires Phase 2 migration applied first.

## Agents run
database-dev (x1), backend-dev (x1) + frontend-dev (x1) in parallel against `.claude/tasks/active/phase-3-interface.md`, step-checker (x1, PASS). No deviations reported. No file overlaps between agents.

## Decisions
- check_out exclusive; `bookings_no_overlap` EXCLUDE `(property_id extensions.gist_uuid_ops with =, daterange(check_in, check_out, '[)') with &&) where status <> 'cancelled'` -> 23P01.
- Bookings only on short_term_rental properties (BK001).
- Money integer cents; total = entered total, or nights x nightly rate when blank (computed in the action from schema-converted cents).
- Booking payments: kind deposit/payment/refund (refunds stored positive, subtracted); edits audited in `booking_payment_audit`; deletes owners-only. Booking delete owners-only; members can cancel via status.
- Monthly revenue prorated by nights falling in the month (`booking_month_stats`). Occupancy % = nights booked / days in month, one decimal.
- "Today" = UTC date in actions.

## Files written
- database-dev: supabase/migrations/20261210000001_phase3_bookings.sql (NEW), supabase/tests/03_phase3_bookings.test.sql (NEW, plan 55), src/types/supabase.ts (hand-edited)
- backend-dev: lib/validations/{booking,booking-payment}.ts (NEW), lib/validations/money.ts (additive `optionalNullableCentsSchema`), actions/{bookings,booking-payments}.ts (NEW), actions/properties.ts (deleteProperty 23503 message), .claude/tasks/completed/api-contract.md (Phase 3 section)
- frontend-dev: app/(pages)/bookings/{page,new/page,[id]/page,[id]/edit/page}.tsx, app/(pages)/properties/[id]/calendar/page.tsx, app/(pages)/dashboard/page.tsx, components/bookings/{booking-form,booking-status-badge,delete-booking-button,booking-view-tabs,booking-calendar}.tsx, components/booking-payments/{booking-payment-form,booking-payment-history,delete-booking-payment-button}.tsx, components/dashboard/bookings-summary.tsx, components/properties/property-card.tsx, components/nav/app-nav.tsx

## Non-blocking findings to watch
- Dashboard upcoming check-ins include sold properties (cosmetic).
- BK001 trigger fires on any booking UPDATE (even cancelling) if the property's type was later changed away from short-term rental. Same latent issue exists for leases/LS001.
- Edit booking keeps the old total when dates change unless "Use nights x rate" is clicked (by design).
- Booking payment form defaults paid_on to the browser's local date (server uses UTC elsewhere).
- tsc risk spots: `useWatch` tuple form in booking-form.tsx, z.input types for total/guest_count/kind in defaultValues, `.rpc("booking_balances")` with no-args typing (`Record<PropertyKey, never>`) followed by `.eq()`.
- Applied migrations were not diffed (no git/shell); agents report not touching them.
- No UI for viewing booking payment audit history (data is recorded).
