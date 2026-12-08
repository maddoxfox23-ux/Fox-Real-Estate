# database-dev — phase-1-1 fix 1

## Goal
Update supabase/tests/00_rls_isolation.test.sql so its accept_invite case passes under the Phase 1.1 email-matching accept_invite.

## Inputs
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\tests\00_rls_isolation.test.sql
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\migrations\20261208000001_phase1_1_invite_hardening.sql

## Outputs
- Edit 00_rls_isolation.test.sql: ensure the invitee (user_y) has a public.users row whose email equals the invite email (lowercase), inserted in the superuser fixture section BEFORE the accept_invite call (or include an `email` claim in that JWT matching the invite). Keep the plan count consistent with the number of assertions. Do not weaken any isolation assertion.
- Update .claude/tasks/completed/database-dev-phase-1-1.json: add the file to `artifacts` and note the fix.

## File Scope
- supabase/tests/00_rls_isolation.test.sql
- .claude/tasks/completed/database-dev-phase-1-1.json

## Verification
- Static: the invite email in the fixture equals the users.email (or JWT email claim) of the accepting user; plan(N) equals the assertion count. No shell expected; do not claim tests ran.
