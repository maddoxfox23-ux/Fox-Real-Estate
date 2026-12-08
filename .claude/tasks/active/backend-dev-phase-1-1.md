# backend-dev — phase-1-1

## Goal
Implement the server side of invite hardening and the active-account cookie, and update the API contract.

## Inputs (read first)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-1-1.md (spec)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\api-contract.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\database-dev-phase-1-1.json
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\migrations\20261208000001_phase1_1_invite_hardening.sql
- C:\Users\maddo\Desktop\Claude Real Rstate\src\types\supabase.ts
- C:\Users\maddo\Desktop\Claude Real Rstate\actions\accounts.ts, actions\invites.ts, actions\properties.ts, lib\validations\account.ts

## Outputs (exact contract — frontend-dev builds against these names in parallel)

### lib/validations/account.ts (edit)
- Add `setActiveAccountSchema = z.object({ accountId: z.uuid() })` (Zod v4) and `type SetActiveAccountInput = z.input<typeof setActiveAccountSchema>`.
- Export `ACTIVE_ACCOUNT_COOKIE = "active_account_id"` is NOT allowed here if it is server-only — put the constant in actions/accounts.ts as a non-exported const instead (a "use server" file may only export async functions).

### actions/accounts.ts (edit)
- Non-exported helper `resolveActiveMembership(supabase, userId)`: reads `(await cookies()).get("active_account_id")?.value`; if it is a valid uuid, query `accounts_memberships` `.select("account_id, role").eq("user_id", userId).eq("account_id", cookieValue).maybeSingle()`; if found use it; otherwise fall back to earliest membership (existing order: created_at asc, id asc). Never honor the cookie without the membership row.
- `getCurrentAccount()` — same signature and return shape as Phase 1, now uses the helper.
- NEW `listMyAccounts(): Promise<ActionResult<Array<{ id: string; name: string; role: "owner" | "member"; isActive: boolean }>>>` — all memberships of `userId` joined to account names (two queries or embedded select), ordered by membership created_at asc; `isActive` true for exactly the resolved active account. Empty array (ok: true) when the user has no memberships.
- NEW `setActiveAccount(input: SetActiveAccountInput): Promise<ActionResult<{ accountId: string }>>` — validate with schema ("Invalid account"), verify membership (else "You are not a member of that account"), then `(await cookies()).set("active_account_id", id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 })`, then `revalidatePath("/", "layout")`.
- Optionally export a non-action internal setter? NO — keep the cookie write in a non-exported helper `writeActiveAccountCookie(accountId)` inside accounts.ts and have acceptInvite call `setActiveAccount({ accountId })` (exported action; membership exists by then).
- `ensureAccount` unchanged except: pass `null`-safe values (keep current behavior; do not change RPC args).

### actions/invites.ts (edit)
- `acceptInvite(input)` same signature. Flow: auth -> validate -> `const user = await currentUser()`; email = primary email ?? first email; fullName = user.fullName -> `rpc("sync_user_profile", { p_email: email ?? "", p_full_name: fullName ?? "" })` (on error: log, return generic) -> `rpc("accept_invite", { p_token })` -> on success `await setActiveAccount({ accountId: data })` (if it fails, still return ok) -> `revalidatePath("/", "layout")` -> `{ ok: true, data: { accountId } }`.
- Error mapping by `error.code` (exact strings, UI shows them verbatim):
  - "IV001" -> "This invite was sent to a different email address"
  - "IV002" -> "This invite has expired"
  - "IV003", "P0002" -> "This invite is no longer valid"
  - "IV004" -> "We could not confirm your email address. Please sign out and back in, then try again."
  - other -> existing generic message. Keep "Invalid invite link" for schema failure.
- `createInvite`: before the insert, `update account_invites set status = 'revoked' where account_id = current and email = parsed email and status = 'pending' and expires_at <= now()` (supabase-js: `.update({ status: "revoked" }).eq(...).eq(...).eq("status","pending").lte("expires_at", new Date().toISOString())`). Ignore zero-row result.
- `revokeInvite`: additionally constrain `.eq("account_id", current.data.id)` using getCurrentAccount (active account).

### actions/properties.ts (edit)
- `listProperties()` and `getPortfolioSummary()`: call `getCurrentAccount()`; if not ok return it; add `.eq("account_id", current.data.id)`.
- `createProperty`: unchanged logic (already uses getCurrentAccount -> now the active account).
- `getProperty`, `updateProperty`, `deleteProperty`: unchanged (any account the user belongs to, via RLS).

### .claude/tasks/completed/api-contract.md (edit)
Update for Phase 1.1: new actions `listMyAccounts`, `setActiveAccount` with signatures above; `getCurrentAccount` now returns the active account; invite error strings; `Invite` now includes `expires_at: string`; listProperties/getPortfolioSummary scoped to active account; remove the Phase 1 "invited account will not be active" note; note that `app/(pages)/layout.tsx` must not call `ensureAccount`.

### Completion JSON
`.claude/tasks/completed/backend-dev-phase-1-1.json`: `{ "agent", "phase": "phase-1-1", "status", "artifacts": [paths], "shell_available", "commands_run", "notes" }`

## File Scope (may write ONLY)
- actions/accounts.ts, actions/invites.ts, actions/properties.ts
- lib/validations/account.ts
- .claude/tasks/completed/api-contract.md
- .claude/tasks/completed/backend-dev-phase-1-1.json
Do NOT touch app/, components/, supabase/, src/types/, middleware.ts, lib/supabase/server.ts (unless a compile error there blocks you — then report instead of editing).

## Constraints
- No `any`. No service-role key. No .env* access. `cookies()` from `next/headers` is async in Next 15 (`await cookies()`).
- A "use server" file may only export async functions; constants/types stay non-exported or go in lib/validations.
- If you have no shell, say so; do not claim tsc passed.

## Verification
- `grep "active_account_id" actions/accounts.ts` present; cookie set with `httpOnly: true`.
- `getCurrentAccount` queries accounts_memberships with both `user_id` and the cookie account id before honoring it.
- invites.ts contains the four exact UI error strings and calls `sync_user_profile` before `accept_invite`.
- properties.ts listProperties and getPortfolioSummary contain `.eq("account_id"`.
- `npx tsc --noEmit` clean (lead runs if no shell).
