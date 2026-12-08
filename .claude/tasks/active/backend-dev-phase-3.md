# backend-dev — phase-3

## Goal
Implement the Phase 3 Zod schemas and server actions (bookings, booking payments, calendar, bookings summary) exactly as specified in the shared interface, and append a Phase 3 section to the API contract.

## Inputs (read first)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\active\phase-3-interface.md  (AUTHORITATIVE: names, signatures, types, error strings, revalidation)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-3.md
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\api-contract.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\database-dev-phase-3.json (deviations!)
- C:\Users\maddo\Desktop\Claude Real Rstate\src\types\supabase.ts (updated by database-dev for phase 3)
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\migrations\20261210000001_phase3_bookings.sql
- Patterns to copy: actions/leases.ts, actions/payments.ts, actions/accounts.ts (getCurrentAccount), actions/properties.ts, lib/validations/{money,lease,payment,result}.ts, lib/supabase/server.ts

## Outputs
1. NEW `lib/validations/booking.ts` and NEW `lib/validations/booking-payment.ts` — every export listed in the interface, client-safe (no server imports, type-only import of Tables). `nightsBetween` pure (Date.UTC math, no `new Date()` of local strings).
   - Optional nullable total: local helper or ADDITIVE export in `lib/validations/money.ts` (do not change existing exports).
   - Zod v4 pitfalls: in transforms use `ctx.issues.push({ code: "custom", message, input })` exactly like money.ts; object refine with `path: ["check_out"]`; keep `z.input`/`z.output` types correct so a form can pass raw string values.
2. NEW `actions/bookings.ts`: listBookings, getBooking, createBooking, updateBooking, deleteBooking, getPropertyCalendar, getBookingSummary.
   - total: `total_cents = v.total ?? nights * v.nightly_rate` where both are already cents from the schema. Convert dollars -> cents ONLY via the schema, exactly once.
   - Balances via `supabase.rpc("booking_balances").eq("account_id", ...)` (add `.in("booking_id", ids)` / `.eq("booking_id", id)` where useful). Stats via `rpc("booking_month_stats", { p_month })`.
   - Today = `new Date().toISOString().slice(0, 10)` inside actions only. Build calendar days with UTC date math (Date.UTC / getUTCDay). Validate `month` with `/^\d{4}-(0[1-9]|1[0-2])$/`.
   - Error mapping per interface (23P01, BK001, 23503, 23514, 42501); log raw errors server-side only.
3. NEW `actions/booking-payments.ts`: listBookingPayments, createBookingPayment, updateBookingPayment, deleteBookingPayment (mirror actions/payments.ts).
4. EDIT `actions/properties.ts`: deleteProperty 23503 message -> "This property has leases or bookings. Delete them first." (no other changes).
5. EDIT `.claude/tasks/completed/api-contract.md`: APPEND a "# Phase 3: bookings" section (conventions, schemas, actions table, error strings). Do not rewrite earlier sections except the deleteProperty message line.
6. Completion JSON `C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\backend-dev-phase-3.json`:
   `{ "agent": "backend-dev", "phase": "phase-3", "status": "DONE"|"FAILED", "artifacts": [paths], "compiler_verified": false, "deviations": [], "notes": [] }`

NOTE: frontend-dev is building the UI IN PARALLEL against the interface file. Any deviation from the interface breaks it — if one is unavoidable, record it in `deviations` precisely.

## File Scope (may write ONLY these)
- lib/validations/booking.ts (new), lib/validations/booking-payment.ts (new), lib/validations/money.ts (additive only)
- actions/bookings.ts (new), actions/booking-payments.ts (new), actions/properties.ts (one message)
- .claude/tasks/completed/api-contract.md, .claude/tasks/completed/backend-dev-phase-3.json
Do NOT touch app/, components/, lib/format.ts, supabase/, src/types/, middleware.ts, lib/supabase/, any .env*. No service-role key. No new npm packages. No git commits. If you lack a shell, say so; never claim tsc/lint/build passed.

## Verification
- All listed files exist; every name in the interface's "Validation schemas" and "Server actions" sections is exported with the stated signature.
- Every action calls `auth()` first and scopes by `.eq("account_id", current.data.id)`; inserts set account_id + created_by.
- No `any`; no raw `error.message` returned to callers; lib/validations/* has no server imports.
- grep: "These dates overlap another booking", "Bookings can only be added to short-term rental properties.", "Only an account owner can delete bookings", "Calendars are only available for short-term rental properties." present in actions/bookings.ts.
- Completion JSON written.
