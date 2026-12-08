# Phase 1.1 summary — invite hardening + active account switcher

Status: implementation complete; step-checker PASS on static review (round 1). Remediation rounds used: 1 of 3.
IMPORTANT: no agent (including the manager) had a shell. `npx tsc --noEmit`, `npm run lint`, `npm run build` and the pgTAP tests have NOT been run. compiler_verified = false.

## Agents run
database-dev (x3: build, fix1 = Phase 1 test email claim, fix2 = plan count), backend-dev (x2: build, fix1 = contract row), frontend-dev (x1), step-checker (x2: FAIL round 0, PASS round 1). No file overlaps between agents.

## Files written
- database-dev: supabase/migrations/20261208000001_phase1_1_invite_hardening.sql (NEW; user pastes into Supabase SQL Editor), supabase/tests/01_invite_hardening.test.sql (NEW, 12 assertions), supabase/tests/00_rls_isolation.test.sql (user_y JWT now carries email), src/types/supabase.ts (hand-edited: expires_at, sync_user_profile)
- backend-dev: actions/accounts.ts (resolveActiveMembership, listMyAccounts, setActiveAccount, cookie), actions/invites.ts (sync_user_profile -> accept_invite -> setActiveAccount, error mapping, expired-invite auto-revoke, revokeInvite scoped to active account), actions/properties.ts (list/summary scoped to active account), lib/validations/account.ts (setActiveAccountSchema), .claude/tasks/completed/api-contract.md
- frontend-dev: components/nav/account-switcher.tsx (NEW), components/nav/app-nav.tsx, app/(pages)/layout.tsx (async, listMyAccounts, no ensureAccount), app/(pages)/account/page.tsx (expiry / Expired badge)

## Non-blocking findings to watch
- Security limit: without an `email` claim in the Clerk session token, accept_invite falls back to public.users.email, which the user's own session can write. Fix: Clerk Dashboard -> Sessions -> Customize session token -> add "email": "{{user.primary_email_address}}".
- app/(pages)/account/page.tsx uses Date.now() in a server component; possible lint purity warning.
- acceptInvite: if setActiveAccount fails after a successful accept, it is only logged (user may land on their previous account).
- Existing pending invites created before this migration get expires_at = created_at + 14 days (some may already be expired).
- src/types/supabase.ts is still hand-written; regenerate once a CLI link to the hosted project exists.
