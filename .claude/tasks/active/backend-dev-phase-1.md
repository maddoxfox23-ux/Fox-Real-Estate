# backend-dev — phase-1

## Goal
Build the Clerk-authenticated server layer for Phase 1 (middleware, Supabase server client using the Clerk session token, Zod schemas, server actions for account bootstrap, invites and property CRUD) and publish the API contract.

## Environment constraints (override your agent defaults)
- Next.js 15 App Router is scaffolded. Path alias `@/*` -> project root. DB types: `import type { Database } from "@/src/types/supabase"` (hand-written by database-dev; do not edit it).
- Clerk `@clerk/nextjs` v7: use `clerkMiddleware`, `createRouteMatcher`, `auth()` from `@clerk/nextjs/server` (`await auth()`), `currentUser()`.
- Supabase: Clerk third-party auth. Create the client with `createClient<Database>(url, anonKey, { accessToken: async () => (await auth()).getToken() })` from `@supabase/supabase-js`. Do NOT use Supabase Auth, cookies-based session, or the service-role key anywhere in this phase.
- Env var names (from `env.example`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL`. Never read/write `.env*` files.
- Zod is **v4** (`import { z } from "zod"`; use `z.email()`, `error:` param instead of `message:` where appropriate). No `any`.
- No new libraries. No git commits.

## Inputs
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-1.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\database-dev-phase-1.json
- C:\Users\maddo\Desktop\Claude Real Rstate\src\types\supabase.ts
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\migrations\ (all phase-1 files: tables, RPCs `bootstrap_account`, `accept_invite`, RLS)
- C:\Users\maddo\Desktop\Claude Real Rstate\env.example

## Outputs
1. `middleware.ts` (project root): `clerkMiddleware` that calls `auth.protect()` for every route except public ones: `/`, `/sign-in(.*)`, `/sign-up(.*)`. Standard Next.js matcher excluding `_next` and static files, and including `/(api|trpc)(.*)`.
2. `lib/supabase/server.ts`: `import "server-only"` is NOT available as a dependency — instead keep the file free of client code and export `async function createSupabaseServerClient()` returning `SupabaseClient<Database>` configured with the Clerk `accessToken` callback. Throw a clear error if env vars are missing.
3. `lib/validations/property.ts`: `propertyTypeSchema` (enum of the 3 types), `propertyStatusSchema` (4 statuses), `propertyFormSchema` (name 1-200, address_line1 required, address_line2 optional, city/state/postal_code required, country default "US", property_type, status default "active", purchase_price and current_value optional non-negative numbers (accept numeric strings via `z.coerce` or preprocess; empty string -> null), notes optional max 5000), exported `PropertyFormInput` (`z.input`) and `PropertyFormValues` (`z.output`) types. Also export display label maps `PROPERTY_TYPE_LABELS`, `PROPERTY_STATUS_LABELS` (plain objects; must be importable from client components — no server imports in this file).
4. `lib/validations/account.ts`: `accountNameSchema`, `inviteSchema` ({ email: z.email() lowercased/trimmed, role: "owner" | "member" default "member" }), `acceptInviteSchema` ({ token: z.uuid() }), with inferred types. Client-safe.
5. `lib/validations/result.ts` (client-safe): `export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string; fieldErrors?: Record<string, string[]> }`.
6. `actions/accounts.ts` (`"use server"`):
   - `ensureAccount(): Promise<ActionResult<{ accountId: string }>>` — uses `currentUser()` for email/full name, calls RPC `bootstrap_account` (default account name `"<First name>'s Portfolio"` or `"My Portfolio"`). Idempotent; safe to call on every dashboard render.
   - `getCurrentAccount(): Promise<ActionResult<{ id: string; name: string; role: "owner" | "member" }>>` — earliest membership of the caller.
   - `renameAccount(input: { name: string }): Promise<ActionResult<{ id: string; name: string }>>` (owner only via RLS), calls `revalidatePath("/dashboard")`.
   - `listMembers(): Promise<ActionResult<Array<{ userId: string; role: "owner"|"member"; email: string | null; fullName: string | null }>>>` for the current account.
7. `actions/invites.ts` (`"use server"`): `createInvite(input)`, `listInvites()`, `revokeInvite(inviteId: string)`, `acceptInvite(input: { token: string })` (calls RPC `accept_invite`), all returning `ActionResult<...>`; invites are records only (no email sending). `createInvite` returns the invite including `token` so the UI can show a shareable link `/invite/<token>`. Revalidate `/account` after mutations.
8. `actions/properties.ts` (`"use server"`):
   - `listProperties(): Promise<ActionResult<Property[]>>` — all properties visible to the caller (RLS), ordered by `created_at desc`.
   - `getProperty(id: string): Promise<ActionResult<Property>>` (error "Property not found" if no row).
   - `getPortfolioSummary(): Promise<ActionResult<{ totalCurrentValue: number; totalPurchasePrice: number; propertyCount: number; countByType: Record<PropertyType, number> }>>` — sold properties excluded from totals and counts (document this).
   - `createProperty(input: PropertyFormInput)`, `updateProperty(id: string, input: PropertyFormInput)`, `deleteProperty(id: string)` — validate with `propertyFormSchema.safeParse`; return `fieldErrors` from `z.flattenError` / `error.flatten().fieldErrors` on failure; `createProperty` sets `account_id` from `getCurrentAccount()` and `created_by` from `auth().userId`; all revalidate `/dashboard`; return the row.
   - `Property` and `PropertyType` types come from `Tables<"properties">` / `Enums<"property_type">`.
   - Every action first checks `const { userId } = await auth()`; if null returns `{ ok: false, error: "Not signed in" }`. Supabase errors are mapped to a friendly message (never leak raw SQL).
9. `C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\api-contract.md` — the contract frontend-dev builds against: for each exported action/type/schema list import path, exact signature, input fields, return shape, error cases, revalidated paths, and which routes are public vs protected. Also list the routes the frontend must create: `/sign-in/[[...sign-in]]`, `/sign-up/[[...sign-up]]`, `/dashboard`, `/properties/new`, `/properties/[id]/edit`, `/account` (members + invites, owner only actions), `/invite/[token]` (accept).

No `app/api/` route handlers are needed in this phase (no webhooks; user sync happens in `ensureAccount`). Do not create any.

## File Scope (write only here)
- `middleware.ts`
- `lib/supabase/server.ts`
- `lib/validations/`
- `actions/`
- `.claude/tasks/completed/api-contract.md`
- `.claude/tasks/completed/backend-dev-phase-1.json`

Do NOT touch `app/`, `components/`, `supabase/`, `src/types/`.

## Verification
- `npx tsc --noEmit` passes from the project root (frontend files may not exist yet; your files must type-check).
- `npm run lint` reports no errors in your files.
- Grep self-check: no `SUPABASE_SERVICE_ROLE_KEY`, no `any`, no `auth.uid` in your files; every file in `actions/` starts with `"use server"`; nothing in `lib/validations/` imports from `actions/`, `lib/supabase/`, or `@clerk/nextjs/server`.

## Completion report
Write `C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\backend-dev-phase-1.json`:
```json
{ "agent": "backend-dev", "phase": "phase-1", "status": "DONE" | "BLOCKED",
  "artifacts": ["<every file path written>"],
  "verification": { "tsc": "pass|fail", "lint": "pass|fail" },
  "notes": ["..."] }
```
