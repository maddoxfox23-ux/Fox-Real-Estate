# database-dev — phase-1-1

## Goal
Create an idempotent migration that adds invite expiry, a `sync_user_profile` RPC, and an email-matching `accept_invite`, plus pgTAP tests and hand-updated types.

## Inputs (read first)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-1-1.md (spec; the SQLSTATE table is the contract)
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\migrations\20261207000001_phase1_core.sql (READ ONLY — do not edit)
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\tests\00_rls_isolation.test.sql (follow its JWT-simulation style)
- C:\Users\maddo\Desktop\Claude Real Rstate\src\types\supabase.ts

## Outputs
1. `supabase/migrations/20261208000001_phase1_1_invite_hardening.sql` (NEW). Requirements:
   - Idempotent: safe to paste into the Supabase SQL Editor twice. Use `add column if not exists`, `create or replace function`, guarded backfill (`update ... where expires_at is null` BEFORE `set not null`). Wrap in `begin; ... commit;` is optional — the SQL Editor runs it as one script.
   - `alter table public.account_invites add column if not exists expires_at timestamptz default (now() + interval '14 days');` then backfill `created_at + interval '14 days'` where null, then `alter column expires_at set default (now() + interval '14 days')` and `set not null`.
   - `public.sync_user_profile(p_email text, p_full_name text) returns void`, `language plpgsql security definer set search_path = ''`. Raise errcode 28000 if `auth.jwt()->>'sub'` is null. Upsert into public.users (id, email = nullif(lower(trim(p_email)), ''), full_name = nullif(trim(p_full_name), '')) on conflict (id) do update set email = coalesce(excluded.email, public.users.email), full_name = coalesce(excluded.full_name, public.users.full_name). Must NOT touch accounts or memberships. `revoke all ... from public, anon; grant execute ... to authenticated;`
   - `create or replace function public.accept_invite(p_token uuid) returns uuid` (same signature, security definer, `search_path = ''`). Email resolution: `nullif(lower(trim(auth.jwt() ->> 'email')), '')`, else `lower(u.email)` from public.users where id = sub. Lock the invite row by token (no status filter) `for update`. Checks in this exact order with `raise exception '<message>' using errcode = '<code>'`:
     - sub null -> 28000 'not authenticated'
     - not found -> P0002 'invite_not_found'
     - status in ('revoked','accepted') -> IV003 'invite_not_valid'
     - expires_at <= now() -> IV002 'invite_expired'
     - caller email null -> IV004 'caller_email_unknown'
     - caller email <> invite.email -> IV001 'invite_email_mismatch'
     Then insert membership on conflict do nothing, update invite to accepted (accepted_by, accepted_at), return account_id. Re-issue the revoke/grant statements for accept_invite.
   - Header comment explaining: JWT `email` claim is authoritative if present; otherwise public.users.email (user-writable — see spec "Known limit").
2. `supabase/tests/01_invite_hardening.test.sql` (NEW) pgTAP, `begin; select plan(N); ... select * from finish(); rollback;`. Must include at minimum:
   - matching email accepted (invite email lowercase, caller users.email mixed case) -> returns account_id and membership exists
   - other email rejected -> `throws_ok(..., 'IV001', ...)`
   - expired rejected (expires_at set in the past) -> IV002
   - revoked rejected -> IV003
   - JWT email claim takes precedence over users.email (claim matches, users row differs -> accepted)
   - sync_user_profile creates zero accounts/memberships for a new user
   Fixtures inserted as postgres/superuser, then `set local role authenticated` + `set local request.jwt.claims` per case, mirroring 00_rls_isolation.test.sql.
3. `src/types/supabase.ts` (EDIT by hand): add `expires_at: string` to account_invites Row, `expires_at?: string` to Insert/Update; add Functions entry `sync_user_profile: { Args: { p_email: string; p_full_name: string }; Returns: undefined }`. Keep the header comment noting it is hand-written. Keep everything else unchanged.
4. Completion JSON at `.claude/tasks/completed/database-dev-phase-1-1.json`:
   `{ "agent": "database-dev", "phase": "phase-1-1", "status": "DONE"|"BLOCKED", "artifacts": [paths], "shell_available": bool, "commands_run": [..], "notes": "..." }`

## File Scope (may write ONLY)
- supabase/migrations/20261208000001_phase1_1_invite_hardening.sql
- supabase/tests/01_invite_hardening.test.sql
- src/types/supabase.ts
- .claude/tasks/completed/database-dev-phase-1-1.json

## Constraints
- Do NOT edit 20261207000001_phase1_core.sql or seed.sql.
- No supabase CLI db commands (no Docker / local DB). Do not read/write any .env* file.
- If you have no shell, say so in the JSON (`shell_available: false`, `commands_run: []`). Do not claim tests ran.

## Verification
- Migration file exists, contains `add column if not exists expires_at`, `create or replace function public.accept_invite`, `create or replace function public.sync_user_profile`, and the error codes IV001, IV002, IV003, IV004, P0002.
- Migration contains no `drop table`, no edits to existing policies, and no reference to service_role.
- Test file contains `throws_ok` for IV001, IV002, IV003 and a success case.
- `src/types/supabase.ts` contains `expires_at` and `sync_user_profile`.
