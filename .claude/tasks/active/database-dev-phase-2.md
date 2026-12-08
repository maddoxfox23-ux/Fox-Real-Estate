# database-dev — phase-2

## Goal
Create the Phase 2 schema (tenants, leases, rent payments, payment audit, lease_balances function) as one new idempotent migration with RLS, overlap constraint, pgTAP tests and hand-updated types.

## Inputs (read first)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\active\phase-2-interface.md  (AUTHORITATIVE: exact tables, columns, constraints, SQLSTATEs, RLS, function columns)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-2.md
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\migrations\20261207000001_phase1_core.sql (helpers, style, idempotency patterns)
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\migrations\20261208000001_phase1_1_invite_hardening.sql
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\tests\00_rls_isolation.test.sql (JWT simulation pattern to reuse)
- C:\Users\maddo\Desktop\Claude Real Rstate\src\types\supabase.ts

## Outputs
1. NEW `supabase/migrations/20261209000001_phase2_tenants_leases.sql`
   - Header comment: what it does, money = integer cents (bigint `_cents`), "paste into Supabase SQL Editor; safe to re-run".
   - Fully idempotent / re-runnable: enums via `do $$ ... exception when duplicate_object`, `create table if not exists`, constraints added in DO blocks checking `pg_constraint` by name, `create or replace function`, `drop trigger if exists` + create, `drop policy if exists` + create, `create index if not exists`.
   - `create extension if not exists btree_gist with schema extensions;` then the `leases_no_overlap` EXCLUDE constraint exactly as in the interface (WHERE status <> 'ended'). Make sure the uuid `=` gist opclass resolves with the extension in the `extensions` schema (qualify the opclass, e.g. `property_id extensions.gist_uuid_ops WITH =`, if needed — state your choice in a comment).
   - Unique `(id, account_id)` on properties (added idempotently via DO block; do not edit the Phase 1 file), tenants, leases; composite FKs as specified (RESTRICT for property/tenant, CASCADE for payments -> lease).
   - Trigger `private.enforce_lease_property_type()` raising SQLSTATE 'LS001' (message 'property is not a long-term rental').
   - Triggers on rent_payments: BEFORE UPDATE sets edited_at = now(), edited_by = auth.jwt()->>'sub'; AFTER UPDATE OR DELETE inserts into rent_payment_audit (security definer, `set search_path = ''`, old row as `to_jsonb(old)`).
   - updated_at triggers via existing `private.set_updated_at()`.
   - Indexes on account_id, leases(property_id), leases(primary_tenant_id), rent_payments(lease_id, period_month).
   - Grants: revoke all from anon; grant select/insert/update/delete on tenants, leases, rent_payments and select on rent_payment_audit to authenticated.
   - RLS policies exactly as in the interface (leases delete + rent_payments delete = owners only).
   - `public.lease_balances(p_as_of date)` security invoker, stable, `set search_path = ''`, all columns from the interface in that order; revoke from public/anon, grant execute to authenticated.
2. NEW `supabase/tests/02_phase2_tenants_leases.test.sql` (pgTAP; same JWT-claim pattern as 00_rls_isolation). Must cover at minimum:
   - user in account A cannot select/insert/update/delete account B tenants, leases, rent_payments, rent_payment_audit
   - inserting a lease in account A that points at account B's property or tenant fails (composite FK)
   - overlapping non-ended leases on one property -> throws 23P01; an 'ended' lease overlapping is allowed; open-ended (null end_date) overlap detected
   - lease on a non-long_term_rental property -> throws LS001
   - member can insert/update payments but cannot delete (0 rows / denied); owner can delete
   - payment update writes an audit row and sets edited_at; delete writes an audit row
   - lease_balances with a fixed p_as_of returns expected rent_due_this_month, paid_this_month, outstanding, past_due, is_overdue for a simple case (e.g. rent 100000 cents, due_day 5, start 2026-10-01, as_of 2026-12-10, payments for Oct and Nov only -> outstanding 100000, is_overdue true; as_of 2026-12-03 -> past_due 0, is_overdue false)
   - period_month not first-of-month is rejected; amount <= 0 rejected
3. EDIT `src/types/supabase.ts` (hand-written, match existing style): add Row/Insert/Update/Relationships for tenants, leases, rent_payments, rent_payment_audit; enums lease_status, payment_method (also in Constants if that object exists); Functions.lease_balances `{ Args: { p_as_of: string }; Returns: { ...all columns... }[] }`. bigint/smallint -> number, date -> string, jsonb -> Json. Do not break existing entries.
4. Completion JSON `C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\database-dev-phase-2.json`:
   `{ "agent": "database-dev", "phase": "phase-2", "status": "DONE"|"FAILED", "artifacts": [paths], "sql_file_for_user": "<path>", "tests_run": false, "compiler_verified": false, "deviations": [], "notes": [] }`

## File Scope (may write ONLY these)
- supabase/migrations/20261209000001_phase2_tenants_leases.sql (new)
- supabase/tests/02_phase2_tenants_leases.test.sql (new)
- src/types/supabase.ts
- .claude/tasks/completed/database-dev-phase-2.json
NEVER edit 20261207000001_* or 20261208000001_* migrations, seed.sql (leave it), or any .env* file. Do not run supabase CLI db commands (no Docker/local DB). If you lack a shell, say so; do not claim anything ran.

## Verification
- Migration file exists, contains `enable row level security` for tenants, leases, rent_payments, rent_payment_audit; contains `leases_no_overlap`, `btree_gist`, `LS001`, `lease_balances`, `security_invoker`/`security invoker` semantics (function NOT security definer).
- Every `create policy` preceded by `drop policy if exists`; every constraint addition guarded.
- Test file has a `plan(N)` matching its assertion count.
- `src/types/supabase.ts` contains `tenants:`, `leases:`, `rent_payments:`, `rent_payment_audit:`, `lease_balances:`, `lease_status:`, `payment_method:`.
- Completion JSON written.
