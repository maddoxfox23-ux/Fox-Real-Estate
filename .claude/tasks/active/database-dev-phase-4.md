# database-dev — phase-4

## Goal
Create the Phase 4 schema (expense categories with standard seed, expenses, expense audit, private `receipts` Storage bucket + storage.objects policies, report_property_pnl and report_expense_categories functions) as one new idempotent migration with RLS, pgTAP tests and hand-updated types.

## Inputs (read first)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\active\phase-4-interface.md  (AUTHORITATIVE: tables, columns, constraints, SQLSTATEs, RLS, bucket, storage policies, function columns, worked example)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-4.md
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\migrations\20261210000001_phase3_bookings.sql and 20261209000001_phase2_tenants_leases.sql (COPY style + idempotency + audit trigger patterns)
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\migrations\20261207000001_phase1_core.sql (private.user_account_ids(), private.user_owner_account_ids(), private.current_user_id(), private.set_updated_at() — check their exact return types and how existing policies call them)
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\tests\03_phase3_bookings.test.sql (JWT simulation + fixture pattern)
- C:\Users\maddo\Desktop\Claude Real Rstate\src\types\supabase.ts

## Outputs
1. NEW `supabase/migrations/20261211000001_phase4_expenses_reports.sql`
   - Fully idempotent and SQL-Editor safe: `create table if not exists`, guarded constraint adds (DO blocks on pg_constraint) or inline constraints, `create unique index if not exists` (partial/expression indexes as specified), `create or replace function`, `drop trigger if exists` + create, `drop policy if exists` + create (including on storage.objects), bucket upsert via `on conflict (id) do update`, standard categories via `insert ... where not exists`.
   - Everything in the interface: tables, composite FK (property_id, account_id) ON DELETE RESTRICT, category FK RESTRICT, receipt_path scope check, EX001 trigger, edited_at/edited_by BEFORE UPDATE trigger, AFTER UPDATE OR DELETE audit trigger, updated_at triggers, indexes, grants, RLS (expense delete owners-only; category update/delete owners-only; standard rows read-only), bucket + the four `receipts_*_members` storage policies.
   - Report functions SECURITY INVOKER (never security definer), `language sql stable`, `set search_path = ''`, columns in interface order, no row multiplication (aggregate per source before combining); revoke from public/anon; grant execute to authenticated.
   - Do not enable/disable RLS on storage.objects or change its owner/grants; only create policies.
2. NEW `supabase/tests/04_phase4_expenses_reports.test.sql` (pgTAP; same pattern as 03). Must cover at minimum:
   - standard categories: 10 rows with account_id null visible to A and B; a member cannot update/delete a standard row (0 rows affected or 42501); cannot insert one with account_id null
   - account A user cannot select/insert/update/delete account B expenses, custom categories, expense_audit
   - expense in A referencing B's property -> 23503; expense in A using B's custom category -> EX001; portfolio-wide (null property) expense succeeds
   - amount_cents <= 0 rejected (23514); receipt_path outside `<account_id>/<id>/` rejected (23514)
   - member can insert/update expenses but cannot delete (0 rows); owner can delete; member cannot delete a custom category, owner can; deleting a used custom category -> 23503
   - expense update writes audit row and sets edited_at; delete writes audit row
   - report worked example from the interface (Jan per-property figures, Jan category rows incl. portfolio-wide Insurance, year 2027 P1 expense 17000 / net 133000); account B sees no rows of A's report data
   - storage: bucket `receipts` exists with public = false, file_size_limit 5242880, the 4 mime types; the 4 policies exist on storage.objects; and, if feasible in pgTAP, as user A an insert into storage.objects with bucket 'receipts' and name '<B account id>/<B expense id>/x.pdf' throws 42501 while '<A account id>/<A expense id>/x.pdf' succeeds, and user B cannot select A's object. If direct storage.objects inserts are not feasible, say so in notes and keep the existence checks.
3. EDIT `src/types/supabase.ts` (hand-written; match existing style; do not break existing entries): tables expense_categories, expenses, expense_audit (Row/Insert/Update/Relationships incl. composite FK + category FK), functions report_property_pnl and report_expense_categories exactly as the interface describes (`property_id: string | null` in report_expense_categories Returns).
4. Completion JSON `C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\database-dev-phase-4.json`:
   `{ "agent": "database-dev", "phase": "phase-4", "status": "DONE"|"FAILED", "artifacts": [paths], "sql_file_for_user": "<absolute path>", "tests_run": false, "compiler_verified": false, "deviations": [], "notes": [] }`

## File Scope (may write ONLY these)
- supabase/migrations/20261211000001_phase4_expenses_reports.sql (new)
- supabase/tests/04_phase4_expenses_reports.test.sql (new)
- src/types/supabase.ts
- .claude/tasks/completed/database-dev-phase-4.json
NEVER edit 20261207000001_*, 20261208000001_*, 20261209000001_*, 20261210000001_* migrations, other tests, seed.sql, or any .env* file. Do not run supabase CLI db commands (no Docker / local DB). No git commits. If you lack a shell, say so in notes; never claim anything ran.

## Verification
- Migration exists; contains `enable row level security` for expense_categories, expenses, expense_audit; contains `EX001`, `expenses_receipt_path_scope`, `storage.buckets`, `receipts_select_members`, `receipts_insert_members`, `receipts_update_members`, `receipts_delete_members`, `report_property_pnl`, `report_expense_categories`; neither report function is `security definer`.
- Every `create policy` preceded by `drop policy if exists`; every constraint addition guarded; bucket insert has `on conflict`.
- Test file `plan(N)` equals its assertion count (state the count in notes).
- `src/types/supabase.ts` contains `expense_categories:`, `expenses:`, `expense_audit:`, `report_property_pnl:`, `report_expense_categories:`.
- Completion JSON written.
