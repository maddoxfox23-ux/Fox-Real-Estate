# backend-dev — phase-2

## Goal
Implement Phase 2 Zod schemas and server actions for tenants, leases, rent payments and derived rent data, exactly per the shared interface, and extend api-contract.md.

## Inputs (read first)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\active\phase-2-interface.md  (AUTHORITATIVE: names, signatures, error strings, types)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-2.md
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\api-contract.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\database-dev-phase-2.json (any deviations)
- C:\Users\maddo\Desktop\Claude Real Rstate\src\types\supabase.ts (updated by database-dev)
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\migrations\20261209000001_phase2_tenants_leases.sql
- C:\Users\maddo\Desktop\Claude Real Rstate\actions\accounts.ts (reuse getCurrentAccount; do not duplicate cookie logic)
- C:\Users\maddo\Desktop\Claude Real Rstate\actions\properties.ts, lib\validations\property.ts, lib\validations\result.ts, lib\supabase\server.ts (follow patterns: friendlyError, fieldErrors from Zod issues, try/catch)

## Outputs
- NEW `lib/validations/tenant.ts`, `lib/validations/lease.ts`, `lib/validations/payment.ts` — client-safe (no server imports, no "use server"); type-only import of `Tables` from `@/src/types/supabase`. Exports exactly as in the interface (schemas, label maps, input/output types, LeaseBalance, LeaseListItem, PropertyOccupancy, RentSummary, RentPayment).
  Put a small shared dollars->cents Zod helper in one of these files (or `lib/validations/money.ts`, new) — reject NaN, negatives, more than 2 decimals; output `Math.round(n * 100)`.
- NEW `actions/tenants.ts`, `actions/leases.ts`, `actions/payments.ts` ("use server") with the exact signatures, error strings and revalidation listed in the interface.
  - Scope every query with `.eq("account_id", current.data.id)` from `getCurrentAccount()`; insert `account_id` = active account and `created_by` = Clerk userId.
  - Validate ids with `z.uuid()`; invalid id -> the "... not found" error.
  - `as_of` = `new Date().toISOString().slice(0, 10)` computed inside actions only.
  - Balances: call `supabase.rpc("lease_balances", { p_as_of })` filtered `.eq("account_id", ...)` (and `.eq("lease_id", id)` for getLease); map snake_case rows to `LeaseBalance`.
  - Lease list joins: either PostgREST embedded selects (`property:properties(id,name), tenant:tenants(id,full_name)` — note composite FKs may make the embed ambiguous; if so use explicit `!fk_name` or two follow-up queries) — must be type-safe without `any` or unchecked casts that hide errors.
  - Map DB errors: 23P01, LS001, 23503, 42501 as specified; never return raw DB messages; log with `console.error("[actions/<file>:<fn>]", error)`.
  - deleteLease / deletePayment: check `current.data.role === "owner"` first, return the owners-only message otherwise; if delete returns 0 rows, return the not-found / owners-only message.
- EDIT `actions/properties.ts`: in `deleteProperty`, map 23503 -> "This property has leases. Delete its leases first." No other behavior changes.
- EDIT `.claude/tasks/completed/api-contract.md`: append a "Phase 2" section documenting the schemas, types, actions, error strings, revalidation, money (cents) and UTC as_of conventions. Keep Phase 1 content intact.
- Completion JSON `C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\backend-dev-phase-2.json`:
  `{ "agent": "backend-dev", "phase": "phase-2", "status": "DONE"|"FAILED", "artifacts": [paths], "compiler_verified": false, "deviations": [], "notes": [] }`

## File Scope (may write ONLY these)
- lib/validations/tenant.ts, lib/validations/lease.ts, lib/validations/payment.ts, lib/validations/money.ts (optional) — new
- actions/tenants.ts, actions/leases.ts, actions/payments.ts — new
- actions/properties.ts — deleteProperty error mapping only
- .claude/tasks/completed/api-contract.md, .claude/tasks/completed/backend-dev-phase-2.json
Do NOT touch app/, components/, lib/format.ts, lib/utils*, supabase/, src/types/, middleware.ts (all Phase 2 routes are already protected by the catch-all), any .env*. No new libraries. No `any`. No service-role key.
frontend-dev is working in parallel against the interface file: do not rename anything.
If you lack a shell, say so; do not claim tsc/lint passed.

## Verification
- All listed files exist; every exported action name/signature in the interface is present with the exact error strings (grep-able).
- No `any`, no `"use server"` in lib/validations/*, no server imports in lib/validations/*.
- Every action calls `auth()` and returns "Not signed in" when no user.
- api-contract.md contains a "Phase 2" heading listing every action.
- Completion JSON written.
