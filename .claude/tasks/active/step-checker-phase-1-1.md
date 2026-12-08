# step-checker — phase-1-1

## Goal
Produce a PASS/FAIL verdict for Phase 1.1 (invite hardening + active account switcher) by static review, plus shell checks if a shell is available.

## Inputs
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-1-1.md (spec + acceptance)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\active\{database-dev,backend-dev,frontend-dev}-phase-1-1.md and database-dev-phase-1-1-fix1.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\{database-dev,backend-dev,frontend-dev}-phase-1-1.json (artifacts lists)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\api-contract.md
- All artifact files listed in those JSONs.

## Checklist (each item: pass/fail + file:line evidence)
DB
1. New migration `supabase/migrations/20261208000001_phase1_1_invite_hardening.sql` is idempotent (add column if not exists, create or replace, guarded backfill before set not null), has no drop table / policy changes / service_role.
2. Phase 1 migration `20261207000001_phase1_core.sql` still defines the original accept_invite (i.e. was not edited — compare against spec: it filtered `status = 'pending'`).
3. accept_invite check order and SQLSTATEs match the spec table (P0002, IV003, IV002, IV004, IV001); JWT email claim preferred over public.users.email; comparison is lowercase.
4. sync_user_profile writes only public.users (no accounts / memberships); granted to authenticated only.
5. pgTAP 01_invite_hardening.test.sql covers: matching email accepted, other email rejected (IV001), expired (IV002), revoked (IV003). plan(N) equals assertion count. 00_rls_isolation.test.sql plan count still matches and the accept case has a matching email.
6. src/types/supabase.ts has expires_at (Row required, Insert/Update optional) and sync_user_profile.
Server
7. Cookie `active_account_id` is set only in a server action, httpOnly, sameSite lax, path /; never honored without an accounts_memberships lookup on (user_id, account_id); fallback to earliest membership.
8. listProperties and getPortfolioSummary filter by active account; createProperty uses active; get/update/delete NOT restricted to active account.
9. acceptInvite calls sync_user_profile before accept_invite, maps IV001/IV002/IV003+P0002/IV004 to the exact strings in the spec, then switches the active account.
10. "use server" files export only async functions (no exported consts/types that are values).
11. No `any`, no service-role key, no `.env*` reads, no imports of actions/ or server client into "use client" files.
UI
12. components/nav/account-switcher.tsx: "use client", no `@/actions` import, null when accounts.length <= 1, trigger aria-label includes account name, uses only exports that actually exist in components/ui/dropdown-menu.tsx (verify each imported name and prop against that file).
13. app/(pages)/layout.tsx calls listMyAccounts, passes setActiveAccount as a prop, does NOT call ensureAccount.
14. Account page shows expiry / "Expired" for pending invites past expires_at.
15. api-contract.md documents listMyAccounts, setActiveAccount, invite error strings, expires_at.
Type-risk scan (static): flag likely tsc errors (base-ui Menu radio group prop names/types, cookies() await, Zod v4 z.uuid usage, supabase rpc typing for void Returns).

Shell (only if you have one): `npx tsc --noEmit`, `npm run lint` from C:\Users\maddo\Desktop\Claude Real Rstate. If you have no shell, record `shell_available: false` and do not claim they ran.

## Output
`.claude/tasks/completed/step-checker-phase-1-1.json`:
`{ "agent": "step-checker", "phase": "phase-1-1", "verdict": "PASS"|"FAIL", "shell_available": bool, "commands_run": [], "checks": [{ "id", "result", "evidence" }], "blocking": [{ "owner_agent", "file", "issue" }], "non_blocking": [...] }`
(If you cannot write files, return the JSON in your reply and the lead will record it.)

## File Scope
Read-only, except the output JSON above.

## Verification
JSON exists with a verdict; every blocking finding names an owner agent and a file.
