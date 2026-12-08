# database-dev — phase-1

## Goal
Create the Phase 1 Postgres schema (users, accounts, memberships, invites, properties) with RLS keyed to Clerk user ids, pgTAP isolation tests, and a hand-written `src/types/supabase.ts` that matches the schema exactly.

## Environment constraints (override your agent defaults)
- NO Docker, NO local Supabase. Do NOT run `supabase start`, `supabase db reset`, `supabase test db`, `supabase gen types`, `supabase link`, or `supabase db push`.
- Never read or write `.env*` files (except `env.example`, which you do not need).
- Config is `supabase/config.jsonc`; do not edit it.
- Auth is **Clerk** via Supabase third-party auth. User ids are **text** (e.g. `user_2abc...`). Never reference `auth.users` or `auth.uid()`. Identify the caller with `(auth.jwt() ->> 'sub')`.
- No git commits.

## Inputs
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-1.md
- C:\Users\maddo\Desktop\Claude Real Rstate\tsconfig.json (path alias `@/*` -> project root, so types import as `@/src/types/supabase`)

## Outputs
1. `supabase/migrations/20261207000001_phase1_core.sql` (single migration, or split into 2-3 ordered files with the same date prefix) containing:
   - `create schema if not exists private;`
   - Enums (public): `account_role` = (`owner`,`member`); `invite_status` = (`pending`,`accepted`,`revoked`); `property_type` = (`long_term_rental`,`short_term_rental`,`personal_holding`); `property_status` = (`active`,`vacant`,`under_renovation`,`sold`).
   - `public.users`: `id text primary key` (Clerk user id), `email text`, `full_name text`, `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`.
   - `public.accounts`: `id uuid pk default gen_random_uuid()`, `name text not null check (char_length(name) between 1 and 120)`, `created_by text not null`, `created_at`, `updated_at`.
   - `public.accounts_memberships`: `id uuid pk`, `account_id uuid not null references accounts on delete cascade`, `user_id text not null`, `role account_role not null default 'member'`, `created_at`; `unique (account_id, user_id)`; index on `user_id`.
   - `public.account_invites`: `id uuid pk`, `account_id uuid not null references accounts on delete cascade`, `email text not null` (store lowercased; check `email = lower(email)`), `role account_role not null default 'member'`, `token uuid not null unique default gen_random_uuid()`, `status invite_status not null default 'pending'`, `invited_by text not null`, `accepted_by text null`, `accepted_at timestamptz null`, `created_at`; partial unique index on `(account_id, email) where status = 'pending'`.
   - `public.properties`: `id uuid pk`, `account_id uuid not null references accounts on delete cascade`, `name text not null check (char_length(name) between 1 and 200)`, `address_line1 text not null`, `address_line2 text null`, `city text not null`, `state text not null`, `postal_code text not null`, `country text not null default 'US'`, `property_type property_type not null`, `status property_status not null default 'active'`, `purchase_price numeric(14,2) null check (purchase_price >= 0)`, `current_value numeric(14,2) null check (current_value >= 0)`, `notes text null`, `created_by text not null`, `created_at`, `updated_at`; index on `account_id`.
   - `updated_at` trigger function `private.set_updated_at()` applied to users, accounts, properties.
   - Helpers (all `language sql stable security definer set search_path = ''`, fully schema-qualified):
     - `private.current_user_id() returns text` -> `(select auth.jwt() ->> 'sub')`
     - `private.user_account_ids() returns setof uuid` -> account_ids from `public.accounts_memberships` where `user_id = auth.jwt() ->> 'sub'`
     - `private.user_owner_account_ids() returns setof uuid` -> same, filtered to `role = 'owner'`
     - `grant usage on schema private to authenticated; grant execute on those functions to authenticated;` revoke from `anon`/`public`.
   - RPCs (`plpgsql security definer set search_path = ''`, `grant execute ... to authenticated`, revoke from anon/public):
     - `public.bootstrap_account(p_account_name text, p_email text, p_full_name text) returns uuid` — raises if jwt sub is null; upserts `public.users` row for the caller; if caller already has any membership returns the earliest-created membership's account_id; otherwise inserts an account (`created_by` = caller) plus an `owner` membership and returns the new account id. Idempotent.
     - `public.accept_invite(p_token uuid) returns uuid` — raises if jwt sub is null or no `pending` invite with that token; inserts membership (role from invite) with `on conflict (account_id, user_id) do nothing`; sets invite `status='accepted', accepted_by, accepted_at=now()`; returns account_id.
   - RLS **enabled on every table** (`users`, `accounts`, `accounts_memberships`, `account_invites`, `properties`). All policies `to authenticated`, and use `(select private.user_account_ids())` / `(select private.user_owner_account_ids())` / `(select private.current_user_id())` wrappers:
     - users: select/update where `id = current_user_id()`; select also allowed for users sharing an account (`id in (select user_id from accounts_memberships where account_id in (select private.user_account_ids()))` — this subquery is fine because memberships select policy is itself based on the definer helper). Insert where `id = current_user_id()`.
     - accounts: select where `id in user_account_ids()`; update/delete where `id in user_owner_account_ids()`; NO insert policy (creation only via `bootstrap_account`).
     - accounts_memberships: select where `account_id in user_account_ids()`; insert/update/delete where `account_id in user_owner_account_ids()`; additionally the owner cannot delete their own owner row (use `user_id <> current_user_id()` in delete policy).
     - account_invites: select/insert/update/delete where `account_id in user_owner_account_ids()`; insert `with check` also requires `invited_by = current_user_id()`.
     - properties: select/insert/update/delete where `account_id in user_account_ids()`; insert `with check` also requires `created_by = current_user_id()`.
   - `grant select, insert, update, delete on` the five tables `to authenticated`; nothing to `anon`.
2. `supabase/seed.sql` — optional; if written, only harmless demo data and safe with no JWT (may be empty with a comment).
3. `supabase/tests/00_rls_isolation.test.sql` (pgTAP, `begin; select plan(N); ... select * from finish(); rollback;`) that:
   - creates two accounts A and B with owners `user_a`, `user_b` and a member `user_m` of A, and inserts one property in each, while running as `postgres` (bypassing RLS);
   - impersonates users via `set local role authenticated; set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';` (reset role between users);
   - asserts: user_a sees exactly 1 property (A's) and 0 of B's; user_b sees only B's; user_m (member of A) sees A's property; `user_x` (no membership) sees 0 properties, 0 accounts, 0 memberships; user_a cannot insert a property into account B (`throws_ok` with 42501 or `is` row count 0 for update/delete); user_m cannot read or create invites for A; user_a can create an invite for A; `bootstrap_account` for `user_x` creates an account and owner membership and is idempotent on second call; `accept_invite` by token adds the member.
4. `src/types/supabase.ts` — **hand-written** to match the schema exactly in the standard `supabase gen types typescript` shape (`export type Json`, `export type Database = { public: { Tables: { <t>: { Row; Insert; Update; Relationships } }, Views, Functions: { bootstrap_account: { Args; Returns }, accept_invite: {...} }, Enums: {...}, CompositeTypes } }` plus the standard `Tables<>`, `TablesInsert<>`, `TablesUpdate<>`, `Enums<>` helper types and `Constants` export). Numeric columns map to `number`. First line comment: `// HAND-WRITTEN to mirror supabase/migrations (no local DB available). Regenerate with: npx supabase gen types typescript --project-id <id> --schema public > src/types/supabase.ts`. No `any`.

## File Scope (write only here)
- `supabase/migrations/`
- `supabase/seed.sql`
- `supabase/tests/`
- `src/types/supabase.ts`
- `.claude/tasks/completed/database-dev-phase-1.json`

## Verification
- `npx tsc --noEmit` passes (run it from `C:\Users\maddo\Desktop\Claude Real Rstate`).
- Static self-check: every `create table` in the migration has a matching `alter table ... enable row level security`; no occurrence of `auth.uid()` or `auth.users`; every security definer function has `set search_path = ''`.
- Every table/column/enum/function in the migration appears in `src/types/supabase.ts` with matching nullability.

## Completion report
Write `C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\database-dev-phase-1.json`:
```json
{ "agent": "database-dev", "phase": "phase-1", "status": "DONE" | "BLOCKED",
  "artifacts": ["<every file path written>"],
  "verification": { "tsc": "pass|fail", "rls_static_check": "pass|fail" },
  "notes": ["types are hand-written", "user must enable Clerk third-party auth in Supabase", "..."] }
```
