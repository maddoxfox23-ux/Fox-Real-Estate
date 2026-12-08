# database-dev — phase-1 remediation round 1

## Goal
Fix step-checker blocking finding B1 so the pgTAP isolation test file is valid Postgres.

## Inputs
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\step-checker-phase-1.json (finding B1)
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\tests\00_rls_isolation.test.sql

## Problem (B1)
Lines ~28-29 put a data-modifying CTE (`with u as (update/delete ... returning 1) select count(*) ...`) inside a scalar subquery passed to `is()`. Postgres rejects this: "WITH clause containing a data-modifying statement must be at the top level".

## Required change
Rewrite both assertions with the WITH at the top level, e.g.:
`with u as (update public.properties set name = 'hacked' where id = '<B property id>' returning 1) select is(count(*)::int, 0, 'user_a cannot update B property') from u;`
and the equivalent for the delete. Keep `plan(20)` consistent with the assertion count. While in the file, scan every other assertion for the same pattern or any other construct that Postgres would reject (data-modifying statements in subqueries, `set local` outside a transaction, etc.) and fix them the same way. Make no other changes.

## Outputs
- `supabase/tests/00_rls_isolation.test.sql` (edited)
- `.claude/tasks/completed/database-dev-phase-1-fix-1.json` with `{ "agent", "phase": "phase-1", "round": 1, "status", "artifacts", "notes" }`

## File Scope
- `supabase/tests/00_rls_isolation.test.sql`
- `.claude/tasks/completed/database-dev-phase-1-fix-1.json`

## Verification
- No `is((with` / `(with ... update|delete|insert` pattern remains inside a subquery anywhere in the file.
- Number of pgTAP assertion calls equals the `plan(N)` value.
- Do NOT run any supabase CLI command (no local DB).
