# Phase 1.1 — Invite hardening + active account switcher

Follow-up to Phase 1. Fixes two known limits from `.claude/tasks/completed/phase-1-summary.md`.

## FIX 1 — Invite email must match; invites expire

### Database (new migration, never edit 20261207000001_phase1_core.sql)
File: `supabase/migrations/20261208000001_phase1_1_invite_hardening.sql` — idempotent, pasted by the user into the Supabase SQL Editor.
- `public.account_invites.expires_at timestamptz` — `add column if not exists`, default `now() + interval '14 days'`; backfill existing rows to `created_at + interval '14 days'`; then `set not null`.
- New RPC `public.sync_user_profile(p_email text, p_full_name text) returns void` (security definer, `search_path = ''`): upserts `public.users (id = auth.jwt()->>'sub', email = lower(trim(p_email)), full_name)`. Creates NO account and NO membership. Raises 28000 if unauthenticated. Grant to authenticated only.
- `public.accept_invite(p_token uuid) returns uuid` via `create or replace`. Caller email resolution:
  1. `lower(auth.jwt() ->> 'email')` if non-empty (signed by Clerk; authoritative when present),
  2. else `lower(public.users.email)` where `id = auth.jwt() ->> 'sub'`,
  3. else raise `IV004` "caller_email_unknown".
  Check order (row locked `for update`), each with a distinct SQLSTATE:
  | Condition | SQLSTATE | message |
  |---|---|---|
  | not authenticated | 28000 | not authenticated |
  | token not found | P0002 | invite_not_found |
  | status = revoked or accepted | IV003 | invite_not_valid |
  | expires_at <= now() | IV002 | invite_expired |
  | caller email unknown | IV004 | caller_email_unknown |
  | caller email <> invite email | IV001 | invite_email_mismatch |
  On success: insert membership (on conflict do nothing), mark accepted, return account_id.
- pgTAP: `supabase/tests/01_invite_hardening.test.sql` — matching email accepted (case-insensitive), other email rejected (IV001), expired rejected (IV002), revoked rejected (IV003), plus: sync_user_profile creates no account/membership.
- Hand-update `src/types/supabase.ts` (expires_at on Row/Insert/Update; `sync_user_profile` in Functions).

### Server
- `acceptInvite`: `currentUser()` -> `rpc('sync_user_profile')` -> `rpc('accept_invite')` -> set active-account cookie to the joined account. Error map:
  - IV001 -> "This invite was sent to a different email address"
  - IV002 -> "This invite has expired"
  - IV003, P0002 -> "This invite is no longer valid"
  - IV004 -> "We could not confirm your email address. Please sign out and back in, then try again."
- `createInvite`: before insert, revoke any expired pending invite for the same (account, email) so it does not block re-inviting.

### UI
- Invite page shows these errors verbatim (already renders `result.error`). Account page shows invite expiry and an "Expired" label for pending invites past `expires_at`.

## FIX 2 — Active account switcher
- httpOnly cookie `active_account_id` (sameSite lax, path /, secure in production, 1 year), set ONLY by server action `setActiveAccount`, which validates membership via `accounts_memberships` first.
- `getCurrentAccount()` reads the cookie, validates membership (query `accounts_memberships` for `user_id = userId and account_id = cookie`), falls back to earliest membership if missing/invalid. Never trusts the cookie without the check.
- New `listMyAccounts()` -> `{ id, name, role, isActive }[]`.
- `listProperties()` and `getPortfolioSummary()` filter `account_id = active`. `createProperty` uses active. get/update/delete unchanged (RLS: any member account).
- Nav: `AccountSwitcher` (shadcn base-ui dropdown-menu) showing the active account name, hidden when the user has 0 or 1 accounts, accessible names. `app/(pages)/layout.tsx` becomes an async server component fetching `listMyAccounts()` and passing data + `setActiveAccount` as props (no action imports in "use client" files). The layout must NOT call `ensureAccount` (would create an account for a brand-new invitee before they accept).

## Out of scope
Email sending, rename-account UI, Clerk dashboard configuration (documented for the user only).

## Acceptance
- `npx tsc --noEmit`, `npm run lint`, `npm run build` pass (lead runs; agents may lack a shell).
- pgTAP file covers the 4 required cases (cannot run here: no Docker / local Supabase).
- No service-role key; no edits to the Phase 1 migration; no `.env*` access.

## Known limit (documented, not fixed)
Without an `email` claim in the Clerk session token, the fallback `public.users.email` is written by the user's own session (bootstrap_account / sync_user_profile / users_update policy), so a determined user holding a leaked invite token could call the RPC directly with a spoofed email. Recommended: in Clerk Dashboard -> Sessions -> Customize session token, add `"email": "{{user.primary_email_address}}"`; the DB then uses the signed claim automatically.
