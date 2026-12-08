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
- `setActiveAccountSchema` `{ accountId: uuid }`; type `SetActiveAccountInput`

## Server Actions

### `@/actions/accounts`
| Action | Signature | Returns / errors | Revalidates |
|---|---|---|---|
| `ensureAccount` | `() => Promise<ActionResult<{ accountId: string }>>` | Idempotent (RPC `bootstrap_account`); upserts the `users` row and creates "<First>'s Portfolio" / "My Portfolio" with caller as owner if no membership exists. Errors: Not signed in, generic | none |
| `getCurrentAccount` | `() => Promise<ActionResult<{ id; name; role: "owner"\|"member" }>>` | The ACTIVE account: the `active_account_id` cookie if the user has a membership in it, otherwise the earliest membership. Errors: Not signed in, "No account found" (call `ensureAccount` first) | none |
| `listMyAccounts` | `() => Promise<ActionResult<Array<{ id: string; name: string; role: "owner"\|"member"; isActive: boolean }>>>` | All the user's accounts, oldest membership first; exactly one `isActive`. Empty array if none | none |
| `setActiveAccount` | `(input: { accountId: string }) => Promise<ActionResult<{ accountId: string }>>` | Sets httpOnly cookie `active_account_id` (1 year). Errors: "Invalid account", "You are not a member of that account" | `/` (layout) |
| `renameAccount` | `(input: { name: string }) => Promise<ActionResult<{ id; name }>>` | Errors: validation (`fieldErrors.name`), "Only an owner can rename the account" | `/dashboard` |
| `listMembers` | `() => Promise<ActionResult<Array<{ userId; role; email: string\|null; fullName: string\|null }>>>` | Members of current account, oldest first | none |

### `@/actions/invites`
| Action | Signature | Returns / errors | Revalidates |
|---|---|---|---|
| `createInvite` | `(input: InviteInput) => Promise<ActionResult<Invite>>` | Full invite row incl. `token`. Errors: validation (`fieldErrors.email`/`role`), "Only an account owner can manage invites", "A pending invite for this email already exists" | `/account` |
| `listInvites` | `() => Promise<ActionResult<Invite[]>>` | All invites for current account, newest first (owners only; members get an empty list via RLS) | none |
| `revokeInvite` | `(inviteId: string) => Promise<ActionResult<Invite>>` | Errors: "Invite not found or already used" | `/account` |
| `acceptInvite` | `(input: { token: string }) => Promise<ActionResult<{ accountId: string }>>` | Flow: RPC `sync_user_profile` -> RPC `accept_invite` -> `setActiveAccount`. Errors: "Invalid invite link", "This invite was sent to a different email address", "This invite has expired", "This invite is no longer valid", "We could not confirm your email address. Please sign out and back in, then try again.", otherwise "Something went wrong. Please try again." | `/` (layout) via `revalidatePath("/", "layout")` |

Phase 1.1 invite changes:
- `Invite` (`Tables<"account_invites">`) now includes `expires_at: string`.
- `acceptInvite` first syncs the Clerk email/name via RPC `sync_user_profile`, then RPC `accept_invite`, then calls `setActiveAccount` so the invited account becomes active. Error strings (show verbatim):
  - "Invalid invite link" (bad token format)
  - "This invite was sent to a different email address" (IV001)
  - "This invite has expired" (IV002)
  - "This invite is no longer valid" (IV003 / P0002)
  - "We could not confirm your email address. Please sign out and back in, then try again." (IV004)
  - otherwise "Something went wrong. Please try again."
  - Revalidates `/` (layout).
- `createInvite` first revokes any expired pending invite for the same email in the active account.
- `revokeInvite` is constrained to the active account.
- `app/(pages)/layout.tsx` must NOT call `ensureAccount`; call it only from `/dashboard` (or onboarding), otherwise invitees would get a stray personal account.

### `@/actions/properties`
| Action | Signature | Returns / errors | Revalidates |
|---|---|---|---|
| `listProperties` | `() => Promise<ActionResult<Property[]>>` | Scoped to the active account, `created_at desc`. Errors: "No account found" | none |
| `getProperty` | `(id: string) => Promise<ActionResult<Property>>` | Error "Property not found" | none |
| `getPortfolioSummary` | `() => Promise<ActionResult<{ totalCurrentValue: number; totalPurchasePrice: number; propertyCount: number; countByType: Record<PropertyType, number> }>>` | Scoped to the active account. **Properties with status `sold` are excluded from all figures.** Null values count as 0 | none |
| `createProperty` | `(input: PropertyFormInput) => Promise<ActionResult<Property>>` | `account_id` from current account, `created_by` from Clerk. Errors: "Please fix the highlighted fields" + `fieldErrors` keyed by field name, "No account found" | `/dashboard` |
| `updateProperty` | `(id: string, input: PropertyFormInput) => Promise<ActionResult<Property>>` | Errors: validation as above, "Property not found" | `/dashboard` |
| `deleteProperty` | `(id: string) => Promise<ActionResult<Property>>` | Returns deleted row. Error "Property not found" | `/dashboard` |

Raw database errors are never returned; they are logged server-side and mapped to friendly messages.

---

# Phase 2: tenants, leases, rent payments

Still all Server Actions (no `app/api/` routes). Every action calls Clerk `auth()` first ("Not signed in"), scopes every query with `.eq("account_id", <active account>)` from `getCurrentAccount()`, inserts `account_id` + `created_by` (Clerk userId), validates ids with `z.uuid()` (invalid id => the "... not found" error) and never returns raw DB messages.

## Conventions
- Money: Phase 2 amounts are integer cents (`*_cents`, bigint -> JS number). Forms submit dollars; schemas convert via `Math.round(x * 100)`. Rejects NaN, negatives, more than 2 decimals. Field names `monthly_rent`, `security_deposit`, `amount` are dollars on INPUT and cents on OUTPUT of the schema; actions map to `*_cents` columns.
- Dates: `"YYYY-MM-DD"` strings. `as_of` = UTC date `new Date().toISOString().slice(0, 10)`, computed only inside actions (UTC, not the user's time zone).
- Balances come from RPC `lease_balances(p_as_of)` filtered by `account_id` (and `lease_id` in `getLease`), mapped from snake_case to `LeaseBalance`.
- Lease list joins use follow-up queries (properties, tenants) instead of PostgREST embeds (composite FKs make embeds ambiguous). Missing joins fall back to "Unknown property" / "Unknown tenant".
- Shared helpers (client-safe) live in `lib/validations/money.ts`: `dollarsToCents`, `positiveCentsSchema`, `optionalCentsSchema`, `isoDateSchema`, `optionalIsoDateSchema`, `optionalTextSchema`, `fieldErrorsFromIssues`.

## Validation schemas
### `@/lib/validations/tenant`
- `tenantFormSchema` (`full_name` 1-200 "Name is required"; `email?` ""/null -> null, valid, lowercased; `phone?` <=40; `notes?` <=5000); `TenantFormInput`, `TenantFormValues`.
### `@/lib/validations/lease`
- `leaseStatusSchema`, `LeaseStatus`, `LEASE_STATUS_LABELS`
- `leaseFormSchema` (`property_id`, `primary_tenant_id`, `start_date`, `end_date?`, `monthly_rent`, `due_day` 1-28, `security_deposit?`, `status?` default "upcoming", `notes?`; end >= start refine on `end_date`); `LeaseFormInput`, `LeaseFormValues`
- Types: `LeaseBalance`, `LeaseListItem`, `PropertyOccupancy`, `RentSummary` (as in phase-2-interface.md)
### `@/lib/validations/payment`
- `paymentMethodSchema`, `PaymentMethod`, `PAYMENT_METHOD_LABELS`
- `paymentFormSchema` (`amount`, `paid_on`, `period_month` "YYYY-MM" or "YYYY-MM-DD" -> "YYYY-MM-01", `method`, `note?` <=1000); `PaymentFormInput`, `PaymentFormValues`; `RentPayment = Tables<"rent_payments">`

## Server Actions
### `@/actions/tenants` (revalidates `/tenants`, `/leases`)
| Action | Signature | Errors |
|---|---|---|
| `listTenants` | `() => ActionResult<Tenant[]>` (full_name asc) | |
| `getTenant` | `(id) => ActionResult<Tenant>` | "Tenant not found" |
| `createTenant` | `(input: TenantFormInput) => ActionResult<Tenant>` | "Please fix the highlighted fields" + fieldErrors |
| `updateTenant` | `(id, input) => ActionResult<Tenant>` | validation, "Tenant not found" |
| `deleteTenant` | `(id) => ActionResult<Tenant>` | 23503 "This tenant is on a lease. Delete or reassign the lease first.", "Tenant not found" |

### `@/actions/leases` (mutations revalidate `/leases`, `/leases/${id}`, `/dashboard`)
| Action | Signature | Errors |
|---|---|---|
| `listLeases` | `() => ActionResult<LeaseListItem[]>` (status active, upcoming, ended; then start_date desc) | |
| `getLease` | `(id) => ActionResult<LeaseListItem>` | "Lease not found" |
| `createLease` | `(input: LeaseFormInput) => ActionResult<Lease>` | validation; 23P01 "This property already has an active or upcoming lease that overlaps these dates." (+ fieldErrors.start_date); LS001 "Leases can only be added to long-term rental properties." (+ fieldErrors.property_id); 23503 "Choose a property and tenant from this account." |
| `updateLease` | `(id, input) => ActionResult<Lease>` | same as create + "Lease not found" |
| `deleteLease` | `(id) => ActionResult<Lease>` | owners only: "Only an account owner can delete leases" (role checked first; also returned when RLS filters out the delete). Cascades to payments (audited) |
| `getPropertyOccupancy` | `() => ActionResult<PropertyOccupancy>` (keyed by property id; leases with status 'active' covering as_of) | |
| `getRentSummary` | `() => ActionResult<RentSummary>` | |

### `@/actions/payments` (revalidates `/leases/${leaseId}`, `/leases`, `/dashboard`)
| Action | Signature | Errors |
|---|---|---|
| `listPayments` | `(leaseId) => ActionResult<RentPayment[]>` (period_month desc, paid_on desc) | "Lease not found" |
| `createPayment` | `(leaseId, input: PaymentFormInput) => ActionResult<RentPayment>` | "Lease not found", validation |
| `updatePayment` | `(id, input) => ActionResult<RentPayment>` | "Payment not found", validation. Edits are audited by a DB trigger (`edited_at`/`edited_by` set) |
| `deletePayment` | `(id) => ActionResult<RentPayment>` | "Only an account owner can delete payments" (invalid id: "Payment not found") |

### `@/actions/properties` (change)
- `deleteProperty`: 23503 => "This property has leases or bookings. Delete them first." (Phase 3 updated; was "This property has leases. Delete its leases first.")

---

# Phase 3: bookings

Still all Server Actions. Same conventions as Phase 2 (Clerk `auth()` first, `account_id` scoping via `getCurrentAccount()`, inserts set `account_id` + `created_by`, ids validated with `z.uuid()`, no raw DB messages). Authoritative detail: `.claude/tasks/active/phase-3-interface.md`.

## Conventions
- Money: `nightly_rate`, `total` (booking) and `amount` (booking payment) are DOLLARS on schema input and integer CENTS on output. Clients submit RAW form values; conversion happens once, in the schema. Actions store `nightly_rate_cents`, `total_cents`, `amount_cents`.
- `total` blank/null/undefined => `null` => the action stores `total_cents = nights * nightly_rate_cents`. Helper: `optionalNullableCentsSchema` (additive in `lib/validations/money.ts`).
- Dates: `"YYYY-MM-DD"`; `check_out` is EXCLUSIVE (back-to-back stays allowed). Months: `"YYYY-MM"`. Today = UTC date computed inside actions only.
- Refunds are stored as positive `amount_cents` with `kind = 'refund'`.
- Balances: RPC `booking_balances()` (no args) filtered by `account_id` (+ `booking_id` / `property_id`). Month stats: RPC `booking_month_stats({ p_month: "YYYY-MM-01" })`.
- Joins (property name) via follow-up queries; fallback "Unknown property".

## Validation schemas
### `@/lib/validations/booking`
`bookingStatusSchema`, `BookingStatus`, `BOOKING_STATUS_LABELS`, `bookingViewSchema`, `BookingView`, `BOOKING_VIEW_LABELS`, `Booking`, `nightsBetween(checkIn, checkOut): number | null` (pure, UTC math), `bookingFormSchema` (`property_id`, `guest_name`, `guest_email?`, `guest_phone?`, `check_in`, `check_out` (refine > check_in, path `check_out`), `nightly_rate`, `total?`, `guest_count?` default 1 (1-50), `status?` default "confirmed", `notes?`), `BookingFormInput`, `BookingFormValues`; types `BookingListItem`, `CalendarDay`, `PropertyMonthStats`, `PropertyCalendar`, `UpcomingCheckIn`, `BookingSummary`.
### `@/lib/validations/booking-payment`
`bookingPaymentKindSchema`, `BookingPaymentKind`, `BOOKING_PAYMENT_KIND_LABELS`, `bookingPaymentFormSchema` (`amount`, `paid_on`, `kind` default "payment", `method`, `note?`), `BookingPaymentFormInput`, `BookingPaymentFormValues`, `BookingPayment`.

## Server Actions
### `@/actions/bookings` (mutations revalidate `/bookings`, `/bookings/${id}`, `/dashboard`, `/properties/${property_id}/calendar` for old and new property)
| Action | Signature | Errors |
|---|---|---|
| `listBookings` | `(view?: BookingView) => ActionResult<BookingListItem[]>` (default/invalid view = upcoming; upcoming: confirmed, check_out > today, check_in asc; past: confirmed, check_out <= today, check_in desc; cancelled: check_in desc) | |
| `getBooking` | `(id) => ActionResult<BookingListItem>` | "Booking not found" |
| `createBooking` | `(input: BookingFormInput) => ActionResult<Booking>` | "Please fix the highlighted fields" + fieldErrors; 23P01 "These dates overlap another booking for this property. (The check-out day can be the next guest's check-in day.)" (+ fieldErrors.check_in); BK001 "Bookings can only be added to short-term rental properties." (+ fieldErrors.property_id); 23503 "Choose a property from this account." (+ fieldErrors.property_id); 23514 "Please fix the highlighted fields" |
| `updateBooking` | `(id, input) => ActionResult<Booking>` | same as create + "Booking not found" |
| `deleteBooking` | `(id) => ActionResult<Booking>` | owners only: "Only an account owner can delete bookings" (role checked first; also when RLS filters the delete). Cascades payments (audited) |
| `getPropertyCalendar` | `(propertyId, month?) => ActionResult<PropertyCalendar>` (invalid month => current UTC month; bookings = confirmed overlapping the month) | "Property not found"; "Calendars are only available for short-term rental properties." |
| `getBookingSummary` | `() => ActionResult<BookingSummary>` (short-term, non-sold properties; current UTC month; check-ins within 7 days; outstanding = confirmed bookings with balance due) | |

### `@/actions/booking-payments` (revalidates `/bookings/${bookingId}`, `/bookings`, `/dashboard`)
| Action | Signature | Errors |
|---|---|---|
| `listBookingPayments` | `(bookingId) => ActionResult<BookingPayment[]>` (paid_on desc, created_at desc) | "Booking not found" |
| `createBookingPayment` | `(bookingId, input: BookingPaymentFormInput) => ActionResult<BookingPayment>` | "Booking not found", validation |
| `updateBookingPayment` | `(id, input) => ActionResult<BookingPayment>` | "Payment not found", validation. Edits audited by DB trigger (`edited_at`/`edited_by`) |
| `deleteBookingPayment` | `(id) => ActionResult<BookingPayment>` | "Only an account owner can delete payments" (invalid id: "Payment not found") |
