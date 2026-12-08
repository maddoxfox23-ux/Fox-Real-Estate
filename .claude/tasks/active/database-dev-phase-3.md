# database-dev — phase-3

## Goal
Create the Phase 3 schema (bookings, booking payments, payment audit, booking_balances and booking_month_stats functions) as one new idempotent migration with RLS, non-overlap constraint, pgTAP tests and hand-updated types.

## Inputs (read first)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\active\phase-3-interface.md  (AUTHORITATIVE: tables, columns, constraints, SQLSTATEs, RLS, function columns)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-3.md
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\migrations\20261209000001_phase2_tenants_leases.sql (COPY its style + idempotency patterns; the EXCLUDE form `property_id extensions.gist_uuid_ops with =` was accepted by the user's database — reuse it)
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\migrations\20261207000001_phase1_core.sql (helpers private.user_account_ids(), private.user_owner_account_ids(), private.current_user_id(), private.set_updated_at(); property_type enum)
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\tests\02_phase2_tenants_leases.test.sql (JWT simulation + fixture pattern to reuse)
- C:\Users\maddo\Desktop\Claude Real Rstate\src\types\supabase.ts

## Outputs
1. NEW `supabase/migrations/20261210000001_phase3_bookings.sql`
   - Header comment: purpose, money = integer cents, check_out exclusive, "paste into Supabase SQL Editor; safe to re-run", depends on Phase 1 + Phase 2.
   - Fully idempotent: enums via `do $$ ... exception when duplicate_object`, `create table if not exists`, constraints added in DO blocks checking pg_constraint by name (or inline in create table like Phase 2 where safe), `create or replace function`, `drop trigger if exists` + create, `drop policy if exists` + create, `create index if not exists`, `create extension if not exists btree_gist with schema extensions`.
   - Tables, constraints, `bookings_no_overlap` EXCLUDE (`'[)'`, WHERE status <> 'cancelled'), BK001 trigger, edited_at/edited_by BEFORE UPDATE trigger and AFTER UPDATE OR DELETE audit trigger on booking_payments, updated_at triggers, indexes, grants, RLS policies — exactly as in the interface.
   - `public.booking_balances()` and `public.booking_month_stats(p_month date)`: SECURITY INVOKER (do NOT write security definer), `language sql stable`, `set search_path = ''`, columns in the interface order; revoke from public/anon; grant execute to authenticated.
   - Trigger functions: revoke all from public, anon (as Phase 2).
2. NEW `supabase/tests/03_phase3_bookings.test.sql` (pgTAP; same pattern as 02). Must cover at minimum:
   - account A user cannot select/insert/update/delete account B bookings, booking_payments, booking_payment_audit
   - booking in account A referencing account B's property fails (composite FK, 23503)
   - overlapping non-cancelled bookings on one property -> throws 23P01
   - back-to-back booking (B.check_in = A.check_out) succeeds
   - a cancelled booking overlapping a confirmed one is allowed; updating it back to 'confirmed' throws 23P01
   - same dates on a DIFFERENT property succeed
   - booking on a long_term_rental property -> throws BK001
   - check_out <= check_in rejected (23514); guest_count 0 rejected; amount_cents <= 0 rejected
   - member can insert/update booking payments but cannot delete (0 rows); owner can delete; member cannot delete a booking, owner can
   - payment update writes an audit row and sets edited_at; delete writes an audit row
   - booking_balances: total 75000, deposit 20000 + payment 30000 + refund 5000 -> received 50000, refunded 5000, paid 45000, balance_due 30000, nights 3; a cancelled booking -> balance_due 0
   - booking_month_stats worked example from the interface (Dec: nights 2, revenue 50000, days 31; Jan: nights 1, revenue 25000); a short-term property with no bookings returns a row with 0s; long-term properties return no row
3. EDIT `src/types/supabase.ts` (hand-written; match existing style; do not break existing entries): tables bookings, booking_payments, booking_payment_audit (Row/Insert/Update/Relationships incl. the composite FKs), enums booking_status, booking_payment_kind (and Constants if present), functions booking_balances and booking_month_stats as described in the interface.
4. Completion JSON `C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\database-dev-phase-3.json`:
   `{ "agent": "database-dev", "phase": "phase-3", "status": "DONE"|"FAILED", "artifacts": [paths], "sql_file_for_user": "<absolute path>", "tests_run": false, "compiler_verified": false, "deviations": [], "notes": [] }`

## File Scope (may write ONLY these)
- supabase/migrations/20261210000001_phase3_bookings.sql (new)
- supabase/tests/03_phase3_bookings.test.sql (new)
- src/types/supabase.ts
- .claude/tasks/completed/database-dev-phase-3.json
NEVER edit 20261207000001_*, 20261208000001_*, 20261209000001_* migrations, other tests, seed.sql, or any .env* file. Do not run supabase CLI db commands (no Docker / local DB). No git commits. If you lack a shell, say so in notes; never claim anything ran.

## Verification
- Migration exists; contains `enable row level security` for bookings, booking_payments, booking_payment_audit; contains `bookings_no_overlap`, `'[)'`, `gist_uuid_ops`, `BK001`, `booking_balances`, `booking_month_stats`; neither function is `security definer`.
- Every `create policy` preceded by `drop policy if exists`; every constraint/enum addition guarded.
- Test file `plan(N)` equals its assertion count (state the count in notes).
- `src/types/supabase.ts` contains `bookings:`, `booking_payments:`, `booking_payment_audit:`, `booking_balances:`, `booking_month_stats:`, `booking_status:`, `booking_payment_kind:`.
- Completion JSON written.
