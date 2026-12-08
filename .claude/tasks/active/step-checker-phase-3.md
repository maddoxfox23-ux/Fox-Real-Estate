# step-checker — phase-3

## Goal
Produce a PASS/FAIL verdict for Phase 3 by statically reviewing all Phase 3 artifacts against the spec, the shared interface, cross-account isolation and the overlap rule.

## Inputs
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-3.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\active\phase-3-interface.md (authoritative contract)
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- Completion JSONs: C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\{database-dev,backend-dev,frontend-dev}-phase-3.json (read `artifacts` + `deviations`)
- Every artifact listed in those JSONs, plus .claude/tasks/completed/api-contract.md
- For reference: supabase/migrations/20261209000001_phase2_tenants_leases.sql (Phase 2 pattern, applied — must be unchanged)

## Checklist (each item: pass / fail with file:line evidence)
DB
1. `supabase/migrations/20261210000001_phase3_bookings.sql` is idempotent (enums guarded, tables if not exists, policies dropped before create, constraints guarded, extension if not exists); applied migrations 20261207000001 / 20261208000001 / 20261209000001 not edited for phase 3.
2. RLS enabled on bookings, booking_payments, booking_payment_audit; policies use private.user_account_ids()/user_owner_account_ids(); bookings + booking_payments delete owners-only; audit select-only; anon revoked; insert checks created_by.
3. Isolation: composite FKs (property, booking) with account_id; security-definer trigger functions have `set search_path = ''` and leak nothing; booking_balances and booking_month_stats are security invoker.
4. OVERLAP RULE: bookings_no_overlap uses `daterange(check_in, check_out, '[)')`, `&&`, `extensions.gist_uuid_ops` on property_id, `WHERE (status <> 'cancelled')`. Reason through: back-to-back allowed, same-day overlap rejected, cancelled ignored, re-confirming an overlapping cancelled booking rejected, check_out > check_in check present. BK001 trigger correct.
5. booking_balances and booking_month_stats math matches the interface; hand-trace the worked example (Dec 30 -> Jan 2, total 75000: Dec 2 nights / 50000, Jan 1 night / 25000) and the balances example.
6. pgTAP `supabase/tests/03_phase3_bookings.test.sql`: plan(N) equals actual assertion count (count them); covers the cases in the database-dev task (cross-account, 23P01, back-to-back, BK001, owner-only delete, audit).
7. src/types/supabase.ts entries match migration columns/nullability/enums/functions.
Backend
8. Every action in the interface exists with matching signature, error strings, revalidation; all call auth(); all scope by active account via getCurrentAccount(); inserts set account_id + created_by; ids validated.
9. Error mapping (23P01, BK001, 23503, 23514, 42501); no raw DB messages returned; no `any`; lib/validations/* client-safe.
10. MONEY: dollars -> cents exactly once (schema only); total = provided total ?? nights × nightly_rate (both cents); "$250 × 3 nights, total blank" -> 75000. Zod v4 transform/refine usage plausible for tsc.
11. Calendar: day generation correct for 28/29/30/31-day months (UTC math, weekday via getUTCDay); night = check_in <= date < check_out; checkout-day marking; prev/next month across year boundary; invalid month falls back; today/isPast. Summary: upcoming window, occupancy formula, sold excluded, outstanding only confirmed. rpc typings (`.eq` after rpc) plausible.
Frontend
12. Every import from @/actions/* and @/lib/validations/* resolves to an actually exported name with compatible types (built in parallel — check carefully: BookingListItem, PropertyCalendar, CalendarDay, BookingSummary shapes; field names nightly_rate/total/guest_count/amount/kind).
13. Forms submit RAW values (no double conversion); preview math display-only; edit defaults `(cents/100).toFixed(2)`.
14. No "use client" file imports @/actions/* or @/lib/supabase/server; no `any`; Next 15 params/searchParams awaited; no Date.now()/new Date() in server-component render; base-ui Select pattern matches lease-form; components/ui additions compile-plausible.
15. Calendar accessibility: each day cell has an accessible name; booked state not color-only; aria-current="date" on today; empty-day link prefills propertyId + checkIn; booked cell links to booking.
16. Screens present: bookings list with 3 filters, new/edit, detail with payments + Record payment, owner-gated deletes, calendar, dashboard summary (occupancy, revenue, upcoming 7-day check-ins, outstanding), property-card calendar link, nav "Bookings". Overlap error shown verbatim end-to-end (DB 23P01 -> action -> form).
General
17. No file written outside its agent's scope; no .env* touched; no new dependencies; no `shadcn` CLI artifacts (components.json unchanged in intent).

You may not have a shell. If you do, you may run read-only commands (`npx tsc --noEmit`, `npm run lint`) and report output; otherwise state clearly that nothing was compiled.

## Outputs
`C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\step-checker-phase-3.json`:
```json
{ "agent": "step-checker", "phase": "phase-3", "round": 0, "verdict": "PASS"|"FAIL",
  "compiler_verified": false,
  "blocking": [{ "id": "B1", "owner": "database-dev|backend-dev|frontend-dev", "file": "...", "line": 0, "issue": "...", "fix": "..." }],
  "non_blocking": [{ "owner": "...", "file": "...", "issue": "..." }],
  "checklist": { "1": "pass|fail: evidence", "...": "..." } }
```
Blocking = would fail tsc/lint/build, breaks isolation/security, violates the interface such that a feature fails, or an acceptance criterion fails. (If a later round, the round number is given in the dispatch prompt; overwrite the file with the new round.)

## File Scope
Read-only, except the single output JSON above.

## Verification
JSON exists, is valid, has verdict and every checklist id 1-17.
