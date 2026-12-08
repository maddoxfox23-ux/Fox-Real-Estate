# database-dev — phase-1-1 fix 2 (remediation round 1)

## Goal
Correct the pgTAP plan count in supabase/tests/01_invite_hardening.test.sql.

## Inputs
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\tests\01_invite_hardening.test.sql
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\step-checker-phase-1-1.json (blocking finding)

## Outputs
- Line 2: `select plan(13);` -> `select plan(12);` (the file has exactly 12 assertions: lines 30,33,38,44,47,53,59,65,71,80,81,89). Change nothing else.
- Update .claude/tasks/completed/database-dev-phase-1-1.json notes: correct the assertion count to 12 and add a `fix2` note.

## File Scope
- supabase/tests/01_invite_hardening.test.sql
- .claude/tasks/completed/database-dev-phase-1-1.json

## Verification
`select plan(12);` present; assertion count (is/throws_ok/ok calls) equals 12.
