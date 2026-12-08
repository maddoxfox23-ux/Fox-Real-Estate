# frontend-dev — phase-1-1

## Goal
Add an accessible account switcher to the nav, show invite expiry on the account page, and surface the new invite errors.

## Inputs (read first)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-1-1.md (spec)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\active\backend-dev-phase-1-1.md (exact action names/signatures being built in parallel — build against these)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\api-contract.md
- C:\Users\maddo\Desktop\Claude Real Rstate\app\(pages)\layout.tsx, components\nav\app-nav.tsx, components\ui\dropdown-menu.tsx (base-ui Menu), components\account\accept-invite-button.tsx, app\(pages)\account\page.tsx, app\(pages)\invite\[token]\page.tsx, app\(pages)\dashboard\page.tsx

## Contract you build against (from backend task)
- `listMyAccounts(): Promise<ActionResult<Array<{ id: string; name: string; role: "owner" | "member"; isActive: boolean }>>>` in `@/actions/accounts`
- `setActiveAccount(input: { accountId: string }): Promise<ActionResult<{ accountId: string }>>` in `@/actions/accounts`
- `acceptInvite` unchanged signature; error strings now: "This invite was sent to a different email address", "This invite has expired", "This invite is no longer valid", "We could not confirm your email address. Please sign out and back in, then try again."
- `Invite` (Tables<"account_invites">) now has `expires_at: string`.

## Outputs
1. `components/nav/account-switcher.tsx` (NEW, "use client"): props `{ accounts: Array<{ id; name; role; isActive }>; action: (input: { accountId: string }) => Promise<ActionResult<{ accountId: string }>> }`. Do NOT import from `@/actions` (CLAUDE.md rule) — action arrives as a prop. Uses `DropdownMenu`/`DropdownMenuTrigger`/`DropdownMenuContent` and a radio group or items from `@/components/ui/dropdown-menu` (check which exports exist; use only existing ones). Trigger shows the active account name with `aria-label={`Switch account, current: ${name}`}`; items list account names with active one indicated (checked state / `aria-checked` via radio item if available). On select: `useTransition`, call action, toast error on failure, `router.refresh()` on success. Renders `null` when `accounts.length <= 1`.
2. `components/nav/app-nav.tsx` (edit): accept optional props `accounts` and `switchAccountAction`; render `<AccountSwitcher>` near the brand/UserButton. Keep existing links and a11y.
3. `app/(pages)/layout.tsx` (edit): make it `async`; call `listMyAccounts()` (server component may import actions); pass `accounts` (empty array on error) and `setActiveAccount` to AppNav. MUST NOT call `ensureAccount` (would create an account for a brand-new invitee before they accept).
4. `app/(pages)/account/page.tsx` and/or the invites list component (edit): show "Expires <date>" for pending invites and an "Expired" label when `status === "pending" && new Date(expires_at) <= now`; hide the copy-link button for expired invites.
5. `components/account/accept-invite-button.tsx` (edit only if needed): continues to render `result.error` in the `role="alert"` box; after success push to `/dashboard` and refresh (active account is now switched server-side). Toast "You have joined the portfolio".
6. Dashboard: no change needed beyond confirming it still calls ensureAccount -> summary/list (they are now scoped server-side). Optionally show the active account name as the heading subtitle via `getCurrentAccount()` if already fetched.
7. Completion JSON `.claude/tasks/completed/frontend-dev-phase-1-1.json`: `{ "agent", "phase": "phase-1-1", "status", "artifacts": [paths], "shell_available", "commands_run", "notes" }`

## File Scope (may write ONLY)
- components/nav/account-switcher.tsx, components/nav/app-nav.tsx
- app/(pages)/layout.tsx, app/(pages)/account/page.tsx, app/(pages)/dashboard/page.tsx
- components/account/*.tsx
- .claude/tasks/completed/frontend-dev-phase-1-1.json
Do NOT touch actions/, lib/validations/, lib/supabase/, supabase/, src/types/, components/ui/ (do not run shadcn init or add components).

## Constraints
- No `any`. No new libraries. Accessible names on trigger and menu. Base-ui Menu API (not Radix): check the actual exports and prop names in components/ui/dropdown-menu.tsx (e.g. `render` prop instead of `asChild`).
- If you have no shell, say so; do not claim tsc/lint passed.

## Verification
- account-switcher.tsx exists, has no import from `@/actions`, returns null when `accounts.length <= 1`, trigger has an aria-label containing the account name.
- layout.tsx imports `listMyAccounts` and `setActiveAccount`, does not reference `ensureAccount`.
- Account page references `expires_at`.
- `npx tsc --noEmit` and `npm run lint` clean (lead runs if no shell).
