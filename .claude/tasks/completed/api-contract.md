# API Contract (Phase 1)

No `app/api/` route handlers exist in Phase 1. All server logic is Server Actions. Auth is Clerk; Supabase is accessed with the Clerk session token (RLS as the signed-in user). No service-role key.

## Conventions
```ts
// lib/validations/result.ts (client-safe)
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };
```
- Every action first checks Clerk `auth()`; unauthenticated => `{ ok: false, error: "Not signed in" }`.
- Actions never throw for expected failures; check `result.ok`.
- DB types: `import type { Tables, Enums } from "@/src/types/supabase"`.
  - `Property = Tables<"properties">`, `PropertyType = Enums<"property_type">`, `Invite = Tables<"account_invites">`.
- Numeric columns (`purchase_price`, `current_value`) arrive as `number | null`.

## Route protection (middleware.ts)
- Public: `/`, `/sign-in(.*)`, `/sign-up(.*)`.
- Protected (`auth.protect()`): everything else, including `/dashboard`, `/properties/*`, `/account`, `/invite/[token]`.
- Env: `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL`. Invite page is protected, so an unauthenticated visitor is redirected to sign-in and returned afterwards.

## Pages the frontend must create
| Route | Purpose |
|---|---|
| `/sign-in/[[...sign-in]]` | Clerk `<SignIn />` |
| `/sign-up/[[...sign-up]]` | Clerk `<SignUp />` |
| `/dashboard` | Call `ensureAccount()` first on every render, then `getPortfolioSummary()`, `listProperties()`, `getCurrentAccount()` |
| `/properties/new` | Property form -> `createProperty` |
| `/properties/[id]/edit` | `getProperty(id)` -> form -> `updateProperty`; delete button -> `deleteProperty` |
| `/account` | Members (`listMembers`), invites (`listInvites`, `createInvite`, `revokeInvite`), rename (`renameAccount`). Mutating controls only when `role === "owner"` |
| `/invite/[token]` | Calls `acceptInvite({ token })` (via button or on load), then redirect to `/dashboard` |

Shareable invite link: `/invite/<invite.token>` (no email is sent).

## Validation schemas (client-safe, no server imports)

### `@/lib/validations/property`
- `propertyTypeSchema` = enum `long_term_rental | short_term_rental | personal_holding`
- `propertyStatusSchema` = enum `active | vacant | under_renovation | sold`
- `PROPERTY_TYPE_LABELS: Record<PropertyType, string>` ("Long-term rental", "Short-term rental", "Personal holding")
- `PROPERTY_STATUS_LABELS: Record<PropertyStatus, string>` ("Active", "Vacant", "Under renovation", "Sold")
- `propertyFormSchema`; `PropertyFormInput = z.input`, `PropertyFormValues = z.output`
  - Input fields: `name` (1-200), `address_line1`, `address_line2?` (<=200, ""/null -> null), `city`, `state`, `postal_code`, `country?` (default "US"), `property_type`, `status?` (default "active"), `purchase_price?`, `current_value?` (number | numeric string | "" | null | undefined; ""/null => null; must be >= 0), `notes?` (<=5000, ""/null -> null).

### `@/lib/validations/account`
- `accountNameSchema` (string, trimmed, 1-120)
- `accountRoleSchema`, type `AccountRole = "owner" | "member"`
- `inviteSchema` `{ email: string (trimmed, lowercased, valid email), role: "owner" | "member" (default "member") }`; types `InviteInput`, `InviteValues`
- `acceptInviteSchema` `{ token: uuid }`; type `AcceptInviteInput`

## Server Actions

### `@/actions/accounts`
| Action | Signature | Returns / errors | Revalidates |
|---|---|---|---|
| `ensureAccount` | `() => Promise<ActionResult<{ accountId: string }>>` | Idempotent (RPC `bootstrap_account`); upserts the `users` row and creates "<First>'s Portfolio" / "My Portfolio" with caller as owner if no membership exists. Errors: Not signed in, generic | none |
| `getCurrentAccount` | `() => Promise<ActionResult<{ id; name; role: "owner"\|"member" }>>` | Earliest membership. Errors: Not signed in, "No account found" (call `ensureAccount` first) | none |
| `renameAccount` | `(input: { name: string }) => Promise<ActionResult<{ id; name }>>` | Errors: validation (`fieldErrors.name`), "Only an owner can rename the account" | `/dashboard` |
| `listMembers` | `() => Promise<ActionResult<Array<{ userId; role; email: string\|null; fullName: string\|null }>>>` | Members of current account, oldest first | none |

### `@/actions/invites`
| Action | Signature | Returns / errors | Revalidates |
|---|---|---|---|
| `createInvite` | `(input: InviteInput) => Promise<ActionResult<Invite>>` | Full invite row incl. `token`. Errors: validation (`fieldErrors.email`/`role`), "Only an account owner can manage invites", "A pending invite for this email already exists" | `/account` |
| `listInvites` | `() => Promise<ActionResult<Invite[]>>` | All invites for current account, newest first (owners only; members get an empty list via RLS) | none |
| `revokeInvite` | `(inviteId: string) => Promise<ActionResult<Invite>>` | Errors: "Invite not found or already used" | `/account` |
| `acceptInvite` | `(input: { token: string }) => Promise<ActionResult<{ accountId: string }>>` | RPC `accept_invite`. Errors: "Invalid invite link", "Invite not found or no longer valid" | `/account`, `/dashboard` |

Note: a user accepting an invite who already has their own account gets a second membership; `getCurrentAccount` always returns the earliest membership (their own account), so the invited account will not be the active one in Phase 1. Frontend should message accordingly or this should be revisited in a later phase (account switching).

### `@/actions/properties`
| Action | Signature | Returns / errors | Revalidates |
|---|---|---|---|
| `listProperties` | `() => Promise<ActionResult<Property[]>>` | RLS-visible, `created_at desc` | none |
| `getProperty` | `(id: string) => Promise<ActionResult<Property>>` | Error "Property not found" | none |
| `getPortfolioSummary` | `() => Promise<ActionResult<{ totalCurrentValue: number; totalPurchasePrice: number; propertyCount: number; countByType: Record<PropertyType, number> }>>` | **Properties with status `sold` are excluded from all figures.** Null values count as 0 | none |
| `createProperty` | `(input: PropertyFormInput) => Promise<ActionResult<Property>>` | `account_id` from current account, `created_by` from Clerk. Errors: "Please fix the highlighted fields" + `fieldErrors` keyed by field name, "No account found" | `/dashboard` |
| `updateProperty` | `(id: string, input: PropertyFormInput) => Promise<ActionResult<Property>>` | Errors: validation as above, "Property not found" | `/dashboard` |
| `deleteProperty` | `(id: string) => Promise<ActionResult<Property>>` | Returns deleted row. Error "Property not found" | `/dashboard` |

Raw database errors are never returned; they are logged server-side and mapped to friendly messages.
