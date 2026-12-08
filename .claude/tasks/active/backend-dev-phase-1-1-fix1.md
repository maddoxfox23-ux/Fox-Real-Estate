# backend-dev — phase-1-1 fix 1 (remediation round 1, non-blocking)

## Goal
Update the stale acceptInvite row in the API contract to match Phase 1.1 behavior.

## Inputs
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\api-contract.md (acceptInvite row near line 71)
- C:\Users\maddo\Desktop\Claude Real Rstate\actions\invites.ts

## Outputs
- In the `@/actions/invites` table, the acceptInvite row must list: flow (sync_user_profile -> accept_invite -> setActiveAccount), the errors "Invalid invite link", "This invite was sent to a different email address", "This invite has expired", "This invite is no longer valid", "We could not confirm your email address. Please sign out and back in, then try again.", and the actual revalidate targets used in actions/invites.ts. Remove any leftover Phase 1 "Invite not found or no longer valid" text for acceptInvite.
- Append a `fix1` note to .claude/tasks/completed/backend-dev-phase-1-1.json.

## File Scope
- .claude/tasks/completed/api-contract.md
- .claude/tasks/completed/backend-dev-phase-1-1.json
Do not edit any .ts file.

## Verification
api-contract.md acceptInvite row contains "This invite has expired" and no longer contains "Invite not found or no longer valid" for acceptInvite.
