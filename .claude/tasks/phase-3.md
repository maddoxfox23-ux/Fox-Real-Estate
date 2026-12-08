# Phase 3 — Short-term Bookings

## Goal
Account members can record bookings for short-term rental properties, see them on a per-property calendar, and track occupancy and booking income. Double-booking is impossible.

## Decisions (from user)
- Manual entry only (no Airbnb/VRBO import, no Stripe).
- A booking records: guest name + contact (email, phone), check-in/check-out dates, nightly rate and total, guest count, notes, and a manual payments log (deposits / amounts received).
- Views: calendar per property, bookings list, dashboard income summary.
- All account members can view and edit. Single currency (USD).

## Scope (in)
1. **Bookings**: property (short-term rentals only), guest name, email, phone, check_in (date), check_out (date, exclusive — checkout day is free for the next check-in), nightly_rate, total (defaults to nights × rate, editable), guest_count, status (`confirmed` | `cancelled`), notes.
2. **Booking payments (manual log)**: booking, amount, paid date, kind (deposit | payment | refund), method, note. Same edit/delete rules and audit trail pattern as rent payments (owner-only delete; audit table).
3. **No double-booking**: database-enforced non-overlap per property for non-cancelled bookings (`btree_gist` EXCLUDE on property_id + daterange(check_in, check_out, '[)')). Clear error message in UI.
4. **Derived**: per booking — nights, total, paid, balance due. Per property/month — nights booked, occupancy %, booking revenue.
5. **Screens**: bookings list (upcoming / past / cancelled filter), add/edit booking, booking detail with payments + "Record payment", per-property month calendar (prev/next month, booked nights shaded, click a booking to open, click an empty day to start a new booking with check-in prefilled), property card links to its calendar, dashboard "Bookings summary" (occupancy this month, revenue this month, upcoming check-ins in next 7 days, outstanding balances).

## Scope (out — later)
iCal import, online payments, guest messaging/emails, cleaning schedules, dynamic pricing, taxes/fees, multi-currency.

## Rules
- Every new table: `account_id`, RLS via `private.user_account_ids()`, composite FK (property_id, account_id) so a booking can't reference another account's property; pgTAP isolation tests.
- Only properties of type `short_term_rental` can have bookings (DB check, like lease check LS001 — use a new error code and a clear UI message).
- Money in whole cents (same as Phase 2; forms take dollars, convert once on the server; reuse lib/validations/money.ts and formatCents).
- Dates are plain `date` values; do no timezone conversion for check-in/out. "Today" for views is computed as in Phase 2.
- New migration only: `supabase/migrations/<timestamp>_phase3_bookings.sql` (idempotent; do not edit applied migrations); hand-update `src/types/supabase.ts`.
- Calendar built by hand with plain Tailwind/CSS grid (no new libraries). Accessible: day cells have accessible names, booked state not conveyed by color alone.
- Active-account cookie scopes everything; reuse getCurrentAccount.

## Agent tasks
- **database-dev**: migration, RLS, overlap constraint, audit table, balance/occupancy SQL (function respecting RLS), pgTAP tests, types.
- **backend-dev**: Zod schemas, server actions for bookings/payments, calendar + summary queries, update api-contract.md.
- **frontend-dev**: all screens above, nav link "Bookings", dashboard summary, property card calendar link.
- **step-checker**: standard checks + isolation + overlap-rule review.

## Acceptance
- `npx tsc --noEmit`, `npm run lint`, `npm run build` pass (lead runs).
- Overlapping bookings on one property are rejected; back-to-back (checkout = next check-in) is allowed.
- $ amounts entered once convert correctly (e.g. $250/night × 3 = $750.00).
