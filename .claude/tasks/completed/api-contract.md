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
- `deleteProperty`: 23503 => "This property has leases or bookings. Delete them first." (Phase 3 updated; was "This property has leases. Delete its leases first.") Phase 4 update: 23503 => "This property has leases, bookings or expenses. Delete them first."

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

---

# Phase 4: expenses & reports

Server Actions plus four GET route handlers (receipt redirect and CSV exports). Same conventions as Phases 2-3 (Clerk `auth()` first, `account_id` scoping via `getCurrentAccount()`, inserts set `account_id` + `created_by`, ids validated with `z.uuid()`, no raw DB messages, follow-up queries instead of embeds). Authoritative detail: `.claude/tasks/active/phase-4-interface.md`. No service-role key anywhere; Storage uses the same Clerk-token client.

## Conventions
- Money: `amount` is DOLLARS on schema input and integer CENTS on output (`positiveCentsSchema`). Clients submit RAW form values; conversion happens once, in `expenseFormSchema`. Actions store `amount_cents: v.amount`.
- Dates `"YYYY-MM-DD"`. Today = UTC, computed only in actions/route handlers. Report period: `"YYYY-MM"` or `"YYYY"` (2000-2100); invalid/missing => current UTC month. Cash basis: rent by `paid_on`, booking payments by `paid_on` (refunds subtract), expenses by `expense_date`.
- Standard expense categories are global rows (`account_id` null, read-only). Custom categories belong to one account.
- `property_id` on an expense is optional; null = portfolio-wide. Sentinel in forms/filters: `PORTFOLIO_WIDE = "portfolio"`.

## Validation / shared modules (client-safe)
### `@/lib/validations/expense`
`Expense`, `ExpenseCategory`, `PORTFOLIO_WIDE`, `PORTFOLIO_WIDE_LABEL`, `expenseFormSchema` (`property_id?` ""/null/undefined/"portfolio" -> null else uuid "Choose a property"; `category_id` uuid "Choose a category"; `amount` "Enter an amount"; `expense_date` "Enter the expense date"; `vendor?` <=200; `notes?` <=5000), `ExpenseFormInput`, `ExpenseFormValues`, `categoryFormSchema` (`name` 1-80), `CategoryFormInput`, `ExpenseFilterInput`, `ExpenseFilters`, `parseExpenseFilters` (pure; invalid values dropped; from/to swapped if reversed), `RECEIPT_MAX_BYTES` (5 MB), `RECEIPT_ALLOWED_TYPES`, `RECEIPT_ACCEPT`, `checkReceiptFile` ("Choose a file" / "Receipts must be a PDF, JPG, PNG or WEBP file" / "Receipts must be 5 MB or smaller"), `ExpenseCategoryItem`, `ExpenseListItem`.
### `@/lib/validations/report`
`ReportPeriod`, `resolvePeriod(input, todayUtc)` (pure, UTC), `CategoryAmount`, `PnlFigures`, `PropertyPnl`, `PortfolioPropertyRow`, `PortfolioReport`, `IncomeExpenseSummary`.
### `@/lib/reports/csv` (pure)
`CsvRaw`, `CsvCell`, `centsToDecimal` (integer math), `moneyCell`, `guardCell`, `toCsv`, plus `asciiSlug` (filename helper).

## Server Actions
### `@/actions/expense-categories` (revalidates `/expenses`, `/expenses/categories`)
| Action | Signature | Errors |
|---|---|---|
| `listExpenseCategories` | `(opts?: { includeArchived?: boolean }) => ActionResult<ExpenseCategoryItem[]>` (standard by sort_order, then this account's custom by name; archived excluded by default) | |
| `createExpenseCategory` | `(input: CategoryFormInput) => ActionResult<ExpenseCategoryItem>` (members) | validation "Please fix the highlighted fields"; "A category with this name already exists" (+ fieldErrors.name; case-insensitive vs standard and own custom; also 23505) |
| `setExpenseCategoryArchived` | `(id, archived) => ActionResult<ExpenseCategoryItem>` | owners only "Only an account owner can change categories" (checked first); "Standard categories can't be changed"; "Category not found" |
| `deleteExpenseCategory` | `(id) => ActionResult<ExpenseCategoryItem>` | owners only "Only an account owner can delete categories"; "Standard categories can't be deleted"; 23503 "This category is used by expenses. Archive it instead."; "Category not found" |

### `@/actions/expenses` (mutations revalidate `/expenses`, `/expenses/${id}/edit`, `/reports`, `/dashboard`)
| Action | Signature | Errors |
|---|---|---|
| `listExpenses` | `(filters?: ExpenseFilterInput) => ActionResult<ExpenseListItem[]>` (expense_date desc, created_at desc; paged by 1000 up to 20000 rows) | |
| `getExpense` | `(id) => ActionResult<ExpenseListItem>` | "Expense not found" |
| `createExpense` | `(input: ExpenseFormInput) => ActionResult<Expense>` | "Please fix the highlighted fields" + fieldErrors; archived category: fieldErrors.category_id "This category is archived. Choose another one."; foreign/unknown category (also EX001): fieldErrors.category_id "Choose a category from this account."; 23503 "Choose a property and category from this account."; 23514 "Please fix the highlighted fields" |
| `updateExpense` | `(id, input) => ActionResult<Expense>` | same as create (archived check only when the category changes) + "Expense not found". Edits audited by DB trigger (`edited_at`/`edited_by`) |
| `deleteExpense` | `(id) => ActionResult<Expense>` | owners only "Only an account owner can delete expenses" (role first; also when RLS filters the delete). Receipt object removed afterwards (failures logged only) |
| `uploadReceipt` | `(expenseId, formData: FormData) => ActionResult<Expense>` (field `"file"`) | "Expense not found"; "Choose a file"; "Receipts must be a PDF, JPG, PNG or WEBP file"; "Receipts must be 5 MB or smaller"; "The file does not look like a valid PDF or image"; "We couldn't upload the receipt. Please try again." |
| `removeReceipt` | `(expenseId) => ActionResult<Expense>` | "Expense not found"; "This expense has no receipt" |

Upload rules: `instanceof File`; 0 < size <= 5 MB; declared type in the allow-list AND magic bytes match (PDF `%PDF-`, JPEG `FF D8 FF`, PNG 8-byte signature, WEBP `RIFF....WEBP`). Filename: basename only, `[^A-Za-z0-9._-]` -> `_`, repeats collapsed, max 100 chars, extension forced from the type, fallback `receipt.<ext>`. Object path `<account_id>/<expense_id>/<safeName>` in the private `receipts` bucket, upload `upsert: true`; if the DB update fails the new object is removed; a previous object at a different path is removed after success. Server Action body limit raised in `next.config.ts`: `experimental.serverActions.bodySizeLimit = "6mb"` (default is 1 MB).

### `@/actions/reports`
| Action | Signature | Notes |
|---|---|---|
| `getPropertyPnl` | `(propertyId, period?) => ActionResult<PropertyPnl>` | "Property not found". RPCs `report_property_pnl` / `report_expense_categories` filtered by `account_id` + `property_id`; category names via follow-up query |
| `getPortfolioReport` | `(period?) => ActionResult<PortfolioReport>` | Properties name asc; sold properties only when any figure is non-zero |
| `getIncomeExpenseSummary` | `() => ActionResult<IncomeExpenseSummary>` | This UTC month (whole month) and Jan 1..today; both include portfolio-wide expenses |

Totals invariant: `totals.netCents === sum(properties[].netCents) - portfolioWideExpenseCents`; `totals.expenseCents = sum(properties[].expenseCents) + portfolioWideExpenseCents`; `totals.incomeCents = sum(properties[].incomeCents)`.

## Route handlers (GET only; `dynamic = "force-dynamic"`; `Cache-Control: no-store`)
Every handler calls Clerk `auth()` first (401 text/plain "Not signed in"), then the actions above so RLS and active-account scoping apply. Failures are text/plain with the friendly message (400, or 404 for not-found).
| Route | Query | Response |
|---|---|---|
| `GET /api/expenses/[id]/receipt` | none | 302 to a 60-second signed URL; 404 "Receipt not found" |
| `GET /api/reports/expenses` | `property`, `category`, `from`, `to` | CSV `expenses-<from\|all>-to-<to\|all>.csv`; columns Date, Property ("Portfolio-wide" when none), Category, Vendor, Amount (USD), Notes, Receipt (Yes/No) |
| `GET /api/reports/pnl` | `propertyId` (required), `period` | CSV `pnl-<property-slug>-<period>.csv`; columns Property, Period (label), Section, Item, Amount (USD); rows Income/Rent, Income/Bookings, Income/Total income, Expenses/<category>..., Expenses/Total expenses, Net/Net profit. Missing propertyId 400, unknown property 404 |
| `GET /api/reports/portfolio` | `period` | CSV `portfolio-<period>.csv`; columns Section, Name, Rent income (USD), Booking income (USD), Total income (USD), Expenses (USD), Net (USD); rows: "Property" per property, "Portfolio-wide" ("Portfolio-wide expenses": Expenses and Net = -expenses), "Total", then "Expense category" rows (Expenses only) |

CSV format: `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="..."` (ASCII), UTF-8 BOM, CRLF line endings, RFC 4180 quoting, money as plain decimals (`1250.50`, `-12.00`) via integer math. Formula-injection guard: every plain string cell starting with `=`, `+`, `-`, `@`, TAB or CR is prefixed with `'` (all user text: vendor, notes, property and category names); numbers and `moneyCell` values are never guarded.

Middleware: the existing matcher already includes `"/(api|trpc)(.*)"`, so Clerk `auth()` works in route handlers; unchanged.

---

# Phase 5a: public browsing + publish

Server Actions only (no new route handlers). No service-role key. Listing fields live as columns on `properties` (slug, title, description, nightly_rate_cents, cleaning_fee_cents, max_guests, check_in_time, check_out_time, tax_percent, is_published); photos in `property_photos` + private bucket `listing-photos` (`<account_id>/<property_id>/<random>.<ext>`).

## Middleware
Public: `/`, `/sign-in(.*)`, `/sign-up(.*)`, `/stays`, `/stays/(.*)`. Everything else stays protected.

## Shared modules
- `@/lib/supabase/public` `createSupabasePublicClient()` (server; anon key, no cookies, no Clerk token, no auth()).
- `@/lib/validations/listing` (client-safe): `slugify(name)`, `listingFormSchema` / `ListingFormInput` / `ListingFormValues`, `photoUpdateSchema` / `PhotoUpdateInput`, `checkListingPhoto(file)`, `LISTING_PHOTO_MAX_BYTES`, `LISTING_PHOTO_ALLOWED_TYPES`, `LISTING_PHOTO_ACCEPT`, `LISTING_SLUG_MESSAGE`, types `PublicStaySummary`, `PublicStay`, `UnavailableRange`, `OwnerListing`, `OwnerListingPhoto`.
- `listingFormSchema` input fields: `slug` (3-80, lowercase letters/digits/single hyphens; trimmed + lowercased), `title` (1-200), `description?` (<=10000), `nightlyRate` (dollars, > 0), `cleaningFee?` (dollars, default 0), `maxGuests` (1-50 whole), `checkInTime?` / `checkOutTime?` ("HH:MM", defaults 15:00 / 11:00), `taxPercent?` (0-100, <= 2 decimals, default 0). Dollars -> cents happens once, in the schema.

## Public actions: `@/actions/public-stays` (no auth, never throw)
| Action | Signature | Notes |
|---|---|---|
| `listStays` | `() => ActionResult<PublicStaySummary[]>` | Published listings only, ordered title, slug. `coverPhotoUrl` is a ~1h signed URL or null |
| `getStay` | `(slug) => ActionResult<PublicStay \| null>` | `null` (ok:true) when not found / unpublished / malformed slug. `photos` ordered, signed ~1h. `checkInTime`/`checkOutTime` are "HH:MM" |
| `getStayUnavailableDates` | `(slug, from, to) => ActionResult<{checkIn,checkOut}[]>` | `check-out` exclusive. Errors: "Enter valid dates", "The end date must be after the start date", "Choose a shorter date range (2 years at most)" (window <= 731 days). Unknown slug => empty list |

Signed URLs expire; do not cache pages/URLs longer than ~1h (render per request).

## Owner actions: `@/actions/listings` (Clerk auth first, active account, RLS)
| Action | Signature | Errors |
|---|---|---|
| `getListing` | `(propertyId) => ActionResult<OwnerListing>` | "Property not found". `nightlyRate`/`cleaningFee` in DOLLARS (0 when unset), `slug`/`title`/`description`/`maxGuests` null when unset, times "HH:MM", photos ordered with signed `url` ("" if signing failed) |
| `saveListing` | `(propertyId, input: ListingFormInput \| FormData) => ActionResult<{slug}>` | "Please fix the highlighted fields" + fieldErrors keyed by field name (`slug`, `title`, `nightlyRate`, `maxGuests`, ...); duplicate slug (23505): "That web address is already taken" (+ fieldErrors.slug); "Property not found" |
| `setPublished` | `(propertyId, published: boolean) => ActionResult<null>` | "Only short-term rentals can be published"; "Fill in these before publishing: web address, title, nightly rate, maximum guests."; 23514 fallback message. Unpublishing always allowed |
| `uploadListingPhoto` | `(propertyId, formData{file, altText?}) => ActionResult<OwnerListingPhoto>` | "Choose a file"; "Photos must be a JPG, PNG or WEBP file"; "Photos must be 5 MB or smaller"; "The file does not look like a valid JPG, PNG or WEBP image" (magic bytes); "We couldn't upload the photo. Please try again."; "Property not found". New photo gets last sort order |
| `deleteListingPhoto` | `(photoId) => ActionResult<null>` | Removes storage object, then row. "Photo not found" |
| `updateListingPhoto` | `(photoId, { altText?, sortOrder? }) => ActionResult<OwnerListingPhoto>` | altText <= 300 (""/null clears), "Photo not found" |
| `reorderListingPhotos` | `(propertyId, orderedPhotoIds: string[]) => ActionResult<null>` | Sets sort_order = index. Ids must belong to the property (not necessarily all of them). "Photo not found" |

Mutations revalidate `/properties/<id>/listing`, `/stays`, `/stays/<slug>`.

---

# Phase 5b: Stripe checkout

Service-role key is now used, confined to `lib/supabase/admin.ts` (server-only), imported ONLY by `actions/public-checkout.ts`, `app/api/stripe/webhook/route.ts`, `app/api/cron/expire-holds/route.ts`, and used ONLY to call the six service-role RPCs. Stripe client: `lib/stripe/client.ts` (`getStripe()`, server-only). Never import either from `"use client"` files.

## Middleware
Also public (they authenticate themselves): `/api/stripe/webhook`, `/api/cron/(.*)`.

## Client-safe module: `@/lib/validations/checkout`
- `checkoutSchema`: `slug` (lowercase slug), `checkIn`, `checkOut` ("YYYY-MM-DD", checkOut > checkIn), `guests` (JS **number**, int 1-50), `name` (trimmed 1-200), `email` (trimmed, lowercased, valid, <=254), `phone?` (<=40), `website?` (honeypot; render a hidden field, leave empty). `CheckoutInput` (= z.input), `CheckoutValues`.
- `nightsBetween(checkIn, checkOut): number` (0 if invalid). Note: different from the staff `nightsBetween` in `lib/validations/booking` (that one returns `number | null`).
- `computeQuote({ nightlyRateCents, cleaningFeeCents, taxPercent, nights }): { subtotalCents, taxCents, totalCents }`. Same formula as the DB (subtotal = nights x rate + cleaning; tax = round(subtotal x pct / 100), half away from zero). Display only; the DB hold is authoritative and the guest is charged the DB total.
- `BookingConfirmation`: `{ status: 'confirmed'|'pending_payment'|'expired'|'cancelled'; propertyTitle; city; state; checkIn; checkOut (exclusive); nights; guests; nightlyRateCents; cleaningFeeCents; taxCents; totalCents; checkInTime "HH:MM"; checkOutTime "HH:MM"; guestFirstName }`. Also `BookingConfirmationStatus`.

## Server Actions: `@/actions/public-checkout` (no sign-in, never throw)
| Action | Signature | Returns / errors |
|---|---|---|
| `createCheckout` | `(input: CheckoutInput) => ActionResult<{ url: string }>` | Redirect the browser to `url` (Stripe Checkout). Validation: "Please fix the highlighted fields" + `fieldErrors` keyed by field (`checkIn`, `checkOut`, `guests`, `name`, `email`, `phone`, `slug`). Honeypot filled: generic "Something went wrong. Please try again." Hold errors (show `error` verbatim): "Those dates were just taken. Please pick different dates." (dates_unavailable); "Too many attempts. Please try again later." (rate_limited); "Check-in can't be in the past. Please pick later dates." ; "That's more nights than we can book online (60 at most). Please choose a shorter stay."; "That's more guests than this stay allows. Please reduce the number of guests."; "This stay isn't available for booking."; "Check-out must be after check-in."; "Please check your details and try again."; Stripe failure: "We couldn't start the payment. Please try again." (hold released); otherwise generic. |
| `getBookingConfirmation` | `(bookingId: string, sessionId: string) => ActionResult<BookingConfirmation \| null>` | `null` (ok) when ids malformed, Stripe session not found, session `metadata.booking_id` differs, or no such public booking. Display only: the booking is confirmed solely by the webhook, so poll/refresh while `status === 'pending_payment'` ("Processing..."). |

Flow: Zod -> honeypot -> hold via DB (hold 32 min) -> Stripe Checkout Session (mode payment, usd, line items: "<title>: N nights" qty N x rate, "Cleaning fee" if > 0, "Taxes" if > 0, summing exactly to total; `expires_at` = now + 31 min, inside the 32 min hold; idempotency key `checkout-<bookingId>`; `client_reference_id` and `metadata.booking_id` = booking id) -> `attach_checkout_session`.
- success_url: `${NEXT_PUBLIC_SITE_URL}/stays/confirmation?booking=<bookingId>&session_id={CHECKOUT_SESSION_ID}`
- cancel_url: `${NEXT_PUBLIC_SITE_URL}/stays/<slug>`
- The frontend must create `/stays/confirmation` (reads `booking` + `session_id` search params).

## Route handlers
### POST /api/stripe/webhook
**Auth**: Stripe signature (`STRIPE_WEBHOOK_SECRET`) on the raw body. Node runtime.
**Handles**: `checkout.session.completed` (only when `payment_status === 'paid'`) -> RPC `confirm_booking_payment`; `checkout.session.expired` -> RPC `release_booking_hold` (by session id); all other events ignored (200).
**Responses**: 200 `{received:true}` for confirmed / already_confirmed / duplicate_event / needs_refund (full Stripe refund, idempotency key `refund-<eventId>`) / ignored events; 400 bad or missing signature; 500 when booking not found yet (Stripe retries) or on unexpected errors.
### GET /api/cron/expire-holds
**Auth**: `Authorization: Bearer ${CRON_SECRET}` (constant-time compare), else 401.
**Response**: `{ expired: number }`. Run hourly (Vercel Cron) or by hand.

## Staff calendar change
`getPropertyCalendar` now also returns `pending_payment` online holds whose `hold_expires_at` is still in the future (in `bookings`, `status === 'pending_payment'`) and sets `CalendarDay.night.pending = true` for them so the UI can label them "Awaiting payment". Stats, balances, lists, summary, reports remain confirmed-only.

---

# Phase 5c: guest emails, cancellation refunds, retention

Email is sent with Resend's HTTP API (no library). Env: `RESEND_API_KEY`, `EMAIL_FROM` (`onboarding@resend.dev` only delivers to your own Resend address until a domain is verified). All new server files are server-only; never import them from `"use client"` files. Only the types/schemas/constants in `lib/validations/*` are client-safe.

## Client-safe: `@/lib/validations/booking-settings`
- `EMAIL_PLACEHOLDERS`: `["guest_first_name","property_title","check_in","check_out","check_in_time","check_out_time","nights","total"]` (use as `{{name}}` in override text; unknown ones stay as typed; overrides are plain text, line breaks kept).
- `TIMEZONE_OPTIONS: {value,label}[]`.
- `propertyBookingSettingsSchema`, `accountBookingSettingsSchema`; types `PropertyBookingSettings`/`PropertyBookingSettingsInput`, `AccountBookingSettings`/`AccountBookingSettingsInput`.
- `PropertyBookingSettings`: `{ timezone, checkinInstructions: string|null, preArrivalEnabled, checkinInstructionsEnabled, thankYouEnabled, preArrivalDaysBefore (0-60), preArrivalSendHour (0-23), checkinInstructionsDaysBefore (0-30), checkinInstructionsSendHour, thankYouDaysAfter (0-30), thankYouSendHour, templates: { confirmation, preArrival, checkinInstructions, thankYou, cancellation: string|null }, fullRefundDays (0-365), partialRefundDays (0-365, <= fullRefundDays), partialRefundPercent (0-100) }`. Numbers must be JS numbers. Blank text -> null; max 4000 chars each.
- `AccountBookingSettings`: `{ notifyOwnerOnBooking: boolean, ownerNotificationEmail: string|null, guestDataRetentionMonths: 1-120 }`.
- `fieldErrors` keys are the camelCase names above; nested ones are dotted, e.g. `templates.confirmation`. Partial > full gives `partialRefundDays: ["Partial refund days cannot exceed full refund days"]`.

## Client-safe: `@/lib/validations/booking-cancellation`
`CancellationChoice = 'policy'|'full'|'none'`, `CancellationPreview`, `CancelBookingResult { refundedCents: number; warning?: string }`, `BookingEmailLogEntry { emailType; status: 'sending'|'sent'|'failed'|'skipped'; sentAt: string|null; attempts: number }`.

## Server Actions: `@/actions/booking-settings` (signed-in staff, active account, RLS client)
| Action | Signature | Notes |
|---|---|---|
| `getPropertyBookingSettings` | `(propertyId) => ActionResult<PropertyBookingSettings>` | "Property not found" |
| `savePropertyBookingSettings` | `(propertyId, input) => ActionResult<PropertyBookingSettings>` | "Please fix the highlighted fields" + `fieldErrors` |
| `getAccountBookingSettings` | `() => ActionResult<AccountBookingSettings>` | Defaults (true, null, 24) if no row |
| `saveAccountBookingSettings` | `(input) => ActionResult<AccountBookingSettings>` | |

## Server Actions: `@/actions/booking-cancellation` (signed-in staff)
| Action | Signature | Notes |
|---|---|---|
| `getCancellationPreview` | `(bookingId) => ActionResult<CancellationPreview>` | `isOnline` = booking came from public checkout. Non-online: money fields are 0 (no refund possible). `policyRefundCents` = refund the policy allows if cancelled today (property time zone); `refundableCents` = received minus already refunded. |
| `cancelBookingWithRefund` | `(bookingId, 'policy'\|'full'\|'none') => ActionResult<{ refundedCents: number; warning?: string }>` | Cancels first, then refunds online bookings via Stripe (idempotency key `cancel-<id>-<cents>`) and records it. If `warning` is set the booking IS cancelled but the owner must finish the refund in Stripe (show the warning). Safe to call again on an already-cancelled online booking to retry the refund. Only confirmed (or already cancelled) bookings: "Only confirmed bookings can be cancelled." |
| `getBookingEmailLog` | `(bookingId) => ActionResult<BookingEmailLogEntry[]>` | Oldest first. |

The cancellation email is sent by the cron after the refund is recorded (or 10 minutes later if none).

## Route handlers
### GET /api/cron/send-emails
**Auth**: `Authorization: Bearer ${CRON_SECRET}`, else 401. **Response**: `{ claimed, sent, failed, skipped }`. Run every 5-15 minutes. If Resend env is missing it sends nothing and returns zeros (logged).
### GET /api/cron/maintenance
**Auth**: same. **Response**: `{ expired: number|null, anonymized: number|null }` (null if that step failed; 500 only if both failed). Runs `expire_stale_holds` and `anonymize_old_guest_data(null)`. Run daily.
### POST /api/stripe/webhook (changed)
After a booking is newly confirmed it best-effort sends up to 5 due emails; failures never change the 200.

---

# 6B-1 admin

Server Actions in `@/actions/admin` (all return `ActionResult<T>`). Types and constants for client components: `@/lib/validations/admin-types` (no zod). Schemas: `@/lib/validations/admin` (re-exports the types).

## Server-only helpers (never import from "use client")
- `@/lib/auth/require-admin`: `requireAdmin(opts?: { action?: "read"|"update" }) => Promise<AdminAccess>` (pages/layouts; redirects to `/sign-in` when signed out, `/dashboard` when lacking admin.read, or admin.update if `action: "update"`); `assertAdmin(action) => ActionResult<AdminAccess>` (actions; error "Forbidden"); `getMyAdminAccess() => { canAccessAdmin: boolean }` (gear icon). `AdminAccess = { userId, accountId, isPlatformAdmin, canRead, canUpdate, permissions: RolePermission[] }`. canRead = admin.read OR platform admin; canUpdate = admin.update only (a platform admin who is not an admin of the account is read-only).
- `@/lib/auth/permissions`: `hasPermission(accountId, entity, action)` (fails closed), `fetchMyPermissions(accountId)`.
- `@/lib/auth/reverification`: `requireRecentAuth()`.

## Common errors
"Not signed in", "No account found", "Forbidden" (no admin permission), "Please fix the highlighted fields" + `fieldErrors`, "Role not found", "Member not found", `"reverification_required"` (exact string, constant `REVERIFICATION_REQUIRED`; writes only, returned after validation and before any database call), generic "Something went wrong. Please try again."
Database codes are mapped to: AR001 "An account must keep at least one Owner."; AR002 "You can't change your own role or the permissions of your own role."; AR003 "You can't give out a role or permission that is above your own access."; AR004 "This role is still assigned to members. Move them to another role first." / "The Owner role is fixed and can't be changed." / "Built-in roles can't be renamed or deleted."; AR005 "Role not found" / "Member not found"; 42501 "You don't have permission to do that"; 23505 "A role with this name already exists." (+ `fieldErrors.name`).

## Actions (read = needs admin.read; write = needs admin.update + recent password re-entry)
| Action | Signature | Notes |
|---|---|---|
| `listRoles` | `() => ActionResult<RoleSummary[]>` | read. System roles first (Owner, Member, Manager, Bookkeeper, Viewer), then custom by name. `memberCount` counts members with no role yet under Member |
| `getRole` | `(id) => ActionResult<RoleDetail>` | read. `permissions` always 8 entries in `ADMIN_ENTITIES` order |
| `createRole` | `(input: { name, description?, copyFromRoleId? }) => ActionResult<{ id }>` | write. name 1-60, description <= 300. Copy fails (and the new role is removed) if the source has access the editor lacks (AR003) |
| `updateRole` | `(id, { name, description? }) => ActionResult<{ id }>` | write. System roles cannot be renamed (`fieldErrors.name`); description can change |
| `deleteRole` | `(id) => ActionResult<{ id }>` | write. Blocked for system roles and roles with members |
| `setRolePermissions` | `(roleId, permissions: RolePermission[]) => ActionResult<{ id }>` | write. Entities not listed are untouched; no duplicates. Owner role refused. Only changed rows are written, in separate statements: on failure the message ends "Some changes may have been saved. Reload to see the current permissions." |
| `listMembers` | `() => ActionResult<AdminMember[]>` | read. RPC `admin_list_members`. NOTE: different from `@/actions/accounts` `listMembers` |
| `setMemberRole` | `(userId, roleId) => ActionResult<{ userId, roleId }>` | write. RPC `admin_set_member_role` |
| `listAuditLog` | `(filters?: AuditFilters) => ActionResult<{ rows: AuditRow[]; total; page; pageSize }>` | read. Newest first, always the active account. Filters: entity (table name e.g. `properties`, `account_roles`, `accounts_memberships`), action (`insert`/`update`/`delete`), actorUserId, dateFrom/dateTo (YYYY-MM-DD, inclusive, UTC), page (>=1, default 1), pageSize (1-100, default 25). Blank strings/null mean "no filter". A page past the end returns page 1 (read `page` from the result) |
| `getAdminOverview` | `() => ActionResult<AdminOverview>` | read. `{ memberCount, roleCount, auditEventsLast7Days, isPlatformAdmin, recentAudit (5) }` |

Revalidates `/admin`, `/admin/roles`, `/admin/roles/<id>`, `/admin/members`, `/admin/audit` (and `/account` for member role changes).

## Reports permission (changed, no behavior change for default roles)
`getPropertyPnl`, `getPortfolioReport`, `getIncomeExpenseSummary` and `GET /api/reports/expenses|pnl|portfolio` now require `reports.read`. Denied: actions return `{ ok: false, error: REPORTS_FORBIDDEN }` ("You don't have permission to view reports"); routes return 403 text/plain with the same message.

---

# 6B-2 settings hub and health

Server Actions in `@/actions/admin-settings` (all `ActionResult<T>`, all call `assertAdmin` first). Client-safe types/constants: `@/lib/validations/admin-settings-types` (no zod; re-exported by `@/lib/validations/admin-settings`). Flag registry: `@/lib/validations/feature-flags` (client-safe). Server-only: `@/lib/auth/feature-flags` (`isFeatureEnabled`), `@/lib/auth/job-runs` (`recordJobRun`).

## Actions
| Action | Signature | Notes |
|---|---|---|
| `getSystemHealth` | `() => ActionResult<SystemHealth>` | read (admin.read or platform admin). RPC `admin_system_health(active account)` with the user-JWT client. `SystemHealth = AdminSystemHealth & { config: Record<string, boolean> \| null }`. `config` = presence booleans for `CONFIG_KEYS` (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, RESEND_API_KEY, EMAIL_FROM, CRON_SECRET, SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SITE_URL); ONLY for platform admins, else `null` (also `jobs` is null for non-platform admins, `lastStripeEvent.scope` is `'account'` for them). Values are never returned. Errors: "Forbidden", 42501 "You don't have permission to do that", generic. |
| `getSettingsOverview` | `() => ActionResult<SettingsOverview>` | read. `{ canUpdate, account: { notifyOwnerOnBooking, ownerNotificationEmail: string\|null, guestDataRetentionMonths }, properties: PropertyGuestSettingsStatus[] }`. Properties include sold ones; `name` = title or name; link each to `/properties/<propertyId>/guest-settings`. `hasCheckinInstructions` is a boolean (text never returned). Settings fields are null when `hasSettings` is false. |
| `saveAdminAccountSettings` | `(input: AccountBookingSettingsInput) => ActionResult<AccountSettingsSummary>` | write (admin.update) + `requireRecentAuth()`. Thin wrapper: validates with `accountBookingSettingsSchema`, then calls the existing `saveAccountBookingSettings` (RLS still needs settings.update). Errors: "Forbidden", "Please fix the highlighted fields" + `fieldErrors` (`ownerNotificationEmail`, `guestDataRetentionMonths`), `"reverification_required"`, "You don't have permission to do that", generic. |
| `listFeatureFlags` | `() => ActionResult<FeatureFlagRow[]>` | read. Registry merged with stored rows. `[]` while the registry is empty: the frontend must hide the Feature flags section when the array is empty. `FeatureFlagRow = { key, label, description, default, enabled (effective), isSet, updatedAt }`. |
| `setFeatureFlag` | `(key: string, enabled: boolean) => ActionResult<FeatureFlagRow>` | write (admin.update) + `requireRecentAuth()`. Only registry keys: otherwise "Unknown feature flag" (always, while the registry is empty). Upserts via the user client (RLS: admin.update). |

`"reverification_required"` follows the 6B-1 convention (after permission and validation, before any database call). Database errors map: 42501 "You don't have permission to do that"; 28000 "Not signed in"; 23514 "Some values are out of range. Please check them and try again."; other generic "Something went wrong. Please try again.".
Revalidates `/admin`, `/admin/settings`, `/admin/audit` (and `/account` for account settings).

## Existing account-level settings found (all in `booking_settings`)
Only three: `notifyOwnerOnBooking`, `ownerNotificationEmail`, `guestDataRetentionMonths` (1-120). Per property (`property_booking_settings`, edited on the guest-settings page, NOT in the hub): time zone, email toggles and schedules, templates, check-in instructions, refund policy. No hold-minutes or stays_indexable setting exists in the code read (the hold is a fixed 32 minutes in the database).

## Job run recording (cron and webhook)
`recordJobRun(job, startedAt, { ok, summary?, error? })` calls RPC `record_job_run` with the **service-role client** (`lib/supabase/admin.ts`; allowed, confined use, now listed in its doc comment). It never throws; on failure it logs a short label and the route behaves exactly as before.
| Job | Recorded | summary (numbers only) | error labels |
|---|---|---|---|
| `expire-holds` | after the RPC | `{ expired }` | "expire_stale_holds failed", "Unexpected error" |
| `send-emails` | after `sendDueEmails(25)` | `{ claimed, sent, failed, skipped }` (ok = the job ran; failed emails are counted, not a failed run) | "send_due_emails failed" |
| `maintenance` | after both steps | `{ expired?, anonymized? }` (a failed step is omitted) | "<step> failed" (ok false if either step failed, even though the HTTP status is still 200 unless both failed) |
| `stripe-webhook` | every signature-verified event, after processing | `{ events: 1, http_status }` | "Processing failed (HTTP <status>)" (ok = status < 400) |
Unauthorized cron calls and bad webhook signatures are not recorded.

## Feature flag helper (server-only)
`isFeatureEnabled(accountId, key) => Promise<boolean>` in `@/lib/auth/feature-flags`: unknown key false; default-false flags use RPC `feature_flag`, default-true flags read the table (the RPC cannot express a default of true); any error returns the registry default. `FEATURE_FLAGS` is empty today (no flag is honored by any code).

---

# 6B-3 custom fields

Needs migration `20261220000001_phase6b3_custom_fields.sql`. Client-safe types: `@/lib/validations/custom-fields-types` (no zod): `CustomEntity`, `CustomFieldType`, `CustomValue`, `CustomValues`, `CustomFieldOption`, `CustomFieldDef`, `CustomFieldInput`, `WithCustomValues<T> = T & { customValues?: CustomValues }`. Zod: `@/lib/validations/custom-fields`. Server-only: `@/lib/supabase/custom-fields`. Custom values and definitions are staff-only (never on public pages or in emails).

## Definition actions (`@/actions/custom-fields`, all `ActionResult<T>`)
| Action | Signature | Notes |
|---|---|---|
| `listCustomFieldDefs` | `(entity?: CustomEntity, includeArchived?: boolean) => CustomFieldDef[]` | any member of the active account. Ordered by entity, sortOrder. `helpText` "" when none; `options` [] unless choice. Includes hidden (`visible: false`) fields |
| `createCustomField` | `(input: CustomFieldInput) => { id }` | write. Appended at the end. Options ignored unless `fieldType` is "choice" |
| `updateCustomField` | `(id, input: Omit<CustomFieldInput,'entity'\|'key'>) => { id }` | write. Send the full options array (retire with `archived: true`) |
| `archiveCustomField` / `restoreCustomField` | `(id) => { id }` | write |
| `reorderCustomFields` | `(entity, orderedIds: string[]) => { entity }` | write. Active fields not listed follow the listed ones |

write = `assertAdmin('update')`, then Zod, then `requireRecentAuth()` (`"reverification_required"`). Errors: "Not signed in", "No account found", "Forbidden", "Please fix the highlighted fields" + `fieldErrors` (`entity`, `key`, `label`, `fieldType`, `required`, `visible`, `readOnly`, `helpText`, `options`, `orderedIds`), "Custom field not found", generic. Database: CF010 40-field limit (no fieldErrors); CF011/23505 and CF012 `key`; CF013 `fieldType`; CF014/CF015 `options`; CF016; 23514 by constraint; 42501.
Revalidates `/admin` (layout) and `/<entity>` (layout).

## Record values
| Entity | Create / update (input = `WithCustomValues<...FormInput>`) | Returns `customValues: CustomValues` |
|---|---|---|
| properties | `createProperty(input)`, `updateProperty(id, input)` | `getProperty(id)` => `Property & { customValues }` |
| tenants | `createTenant(input)`, `updateTenant(id, input)` | `getTenant(id)` => `Tenant & { customValues }` |
| leases | `createLease(input)`, `updateLease(id, input)` | `getLease(id)` => `LeaseListItem & { customValues }` |
| bookings | `createBooking(input)`, `updateBooking(id, input)` | `getBooking(id)` => `BookingListItem & { customValues }` |
| expenses | `createExpense(input)`, `updateExpense(id, input)` | `getExpense(id)` => `ExpenseListItem & { customValues }` |

List, create, update and delete results do not have `customValues` (their rows carry the raw `custom_values` column). `customValues` holds every stored value, including hidden and archived fields; filter by definitions when displaying.

Rules:
- Omitted on update: stored values untouched. Sent: merged key by key into what is stored; keys not sent are kept. Unchanged values are always accepted (so echoing the stored object is fine, including archived fields/options).
- Shapes: text <= 500, long_text <= 4000 (both trimmed), number = finite number, money_cents = integer 0..1000000000, date = "YYYY-MM-DD", boolean, choice = a non-archived option value. Strings are not converted to numbers/booleans.
- Empty = `null` or "". No stored value: key not written. Existing value: set to null (archived field: key removed).
- Required: on create (active, visible fields; read-only ones only for admins); on update only when clearing an existing value. Read-only: only admin.update may change.
- When creating with `customValues` omitted, the database still enforces required fields.

Errors: `fieldErrors["customValues.<key>"]` (or `fieldErrors.customValues` when no single field applies). Server checks return `error: "Please fix the highlighted fields"`; database CF001-CF008 return the database's friendly sentence as `error` and under the same key.

## GET /api/reports/expenses (changed)
One extra column after "Receipt" per active, visible expense field (header = label). Money as the Amount column, choice = option label, yes/no = "Yes"/"No", empty = blank; text and headers pass the formula guard. Unchanged with no fields. 500 if the definitions cannot be loaded.

# 6B-4 saved views, form layouts, menu settings

Needs migration `20261221000001_phase6b4_views_forms_nav.sql`. Presentation only, never security. Client-safe (no zod): `@/lib/validations/view-types`, `@/lib/validations/view-catalog`. Zod and read parsers (server side only): `@/lib/validations/views`.

## Types (`view-types`)
- `ListEntity` = "tenants" | "leases" | "bookings" | "expenses" (no list views for properties)
- `SavedView` = `{ id, entity: ListEntity, name, columns: string[], sort: { key, dir: "asc"|"desc" } | null, roleId: string | null, isDefault }` (`roleId` null = everyone)
- `SavedViewInput` = `SavedView` with `id?` (omit to create). `ListViews` = `{ views: SavedView[], defaultViewId: string | null }`
- `FormLayout` = `{ sections: { title: string, fields: string[] }[], hidden: string[] }`
- `NavItemSetting` = `{ key: NavItemKey, label?: string, hidden: boolean }`
- Constants: `VIEW_NAME_MAX` 60, `VIEW_COLUMNS_MAX` 20, `SECTION_TITLE_MAX` 60, `NAV_LABEL_MAX` 30
- Custom field keys are `custom.<key>` in columns, sort, sections and hidden. The stored view `filter` is unused; page filters are unchanged.

## Actions (`@/actions/views`, all `ActionResult<T>`)
| Action | Data | Who |
|---|---|---|
| `getListViews(entity: ListEntity)` | `ListViews` (everyone + own role; own-role default beats everyone default; null = built-in list) | member |
| `getEffectiveFormLayout(entity: CustomEntity)` | `FormLayout \| null` (own role, else everyone; whole layout, not merged) | member |
| `getNavSettings()` | `NavItemSetting[] \| null` | member |
| `listAllViews(entity)` | `SavedView[]` (every role, by name) | admin.read |
| `getFormLayoutFor(entity, roleId \| null)` | `FormLayout \| null` (exactly that row, no fallback) | admin.read |
| `saveView(input: SavedViewInput)` | `{ id }` | write |
| `deleteView(id)` | `{ id }` | write |
| `saveFormLayout(entity, roleId \| null, layout)` | `{ entity, roleId }` | write |
| `resetFormLayout(entity, roleId \| null)` | `{ entity, roleId }` | write |
| `saveNavSettings(items: NavItemSetting[])` | `NavItemSetting[]` (as stored) | write |
| `resetNavSettings()` | `null` | write |

Member reads always return `ok: true`; any problem gives empty / null (standard screen). Stale or unknown stored keys are dropped on every read; alwaysVisible columns are re-added.

write = `assertAdmin('update')`, Zod, `requireRecentAuth()` (`"reverification_required"`, use `useReverifiedAction`). Errors: "Not signed in", "No account found", "Forbidden", "Unknown record type", "Unknown role", "View not found", "Please fix the highlighted fields" + `fieldErrors` (`name`, `columns`, `sort`, `roleId`, `isDefault`; layouts: `sections`, `hidden`, `layout`), menu: the message itself plus `fieldErrors.items`; limits (20 views per list, size) as `error`; generic.
Saving a view with `isDefault: true` clears the previous default of the same list and audience. Revalidates `/admin` + `/<entity>` (layout); menu: `/` (layout).

Save rules: columns 1-20 unique, from the catalog or active AND visible custom fields, must include the alwaysVisible column. Sort key = a sortable column or such a custom field. Layout sections: active custom fields only, each in one section, max 20 sections, title may be "". Hidden: non-required standard fields and non-required active custom fields. Menu: unique keys; dashboard and account never hidden; blank or standard label is dropped.

## LIST_COLUMNS (`key,label,sortable,alwaysVisible`; array order = built-in default)
All sortable except `receipt`. The Actions/Edit column is not in the catalog and stays last.
| Entity | key (alwaysVisible *) -> row value |
|---|---|
| tenants | name* `full_name`, email, phone |
| leases | property* `property.name`, tenant `tenant.full_name`, rent `monthly_rent_cents`, status (badge + overdue), paid_due `balance.paidThisMonthCents` / `rentDueThisMonthCents` (sort by paid), outstanding `balance.outstandingCents` |
| bookings | guest* `guest_name` (detail link), property `property.name`, check_in, check_out, nights, total `total_cents`, paid `paidCents`, balance_due `balanceDueCents`, status |
| expenses | date* `expense_date`, vendor, category `category.name`, property `property?.name` ("Portfolio-wide"), amount `amount_cents`, receipt `receiptFileName` |

UI notes: sorting is done on the returned rows (list actions unchanged); `sort: null` keeps today's order. Custom column values come from each row's raw `custom_values`, labels from `listCustomFieldDefs`. The expenses total footer uses hard-coded colSpans: compute them from the shown columns (handle `amount` hidden).

## FORM_FIELDS (`key,label,required`; required = cannot be hidden)
| Entity | Required (locked) | Hideable |
|---|---|---|
| properties | name, property_type, status, address_line1, city, state, postal_code | address_line2, country, purchase_price, current_value, notes |
| tenants | full_name | email, phone, notes |
| leases | property_id, primary_tenant_id, start_date, status, monthly_rent, due_day | end_date, security_deposit, notes |
| bookings | property_id, guest_name, check_in, check_out, nightly_rate, total, status | guest_email, guest_phone, guest_count, notes |
| expenses | property_id, category_id, amount, expense_date | vendor, notes |

UI notes: hide by not rendering only; keep `defaultValues` and do not use `shouldUnregister`, so stored values survive an edit. A hidden custom field is not rendered, validated or sent. Always show required fields. Custom fields not in any section go in "Additional details" (definition order); skip empty sections; an empty section title can fall back to "Additional details". The expense receipt and new-category inputs are not configurable.

## NAV_ITEMS (`key,label,canHide`; route `/<key>`)
dashboard (no), tenants, leases, bookings, expenses, reports, account (no). Others yes. No "properties" item (not in today's sidebar); Admin link not configurable. Render stored items in stored order (hidden ones omitted, `label` overrides); insert any item missing from the list after its predecessor in `NAV_ITEMS`.

## Audit
The server audit filter accepts any table name (no change). UI: add `saved_views` ("Saved views"), `form_layouts` ("Form layouts"), `nav_settings` ("Menu settings") to `components/admin/admin-shared.tsx`.

## Compliance fixes
- `getStayCancellationPolicy(slug)` in `@/actions/public-stays` (no sign-in, never throws): `ActionResult<CancellationPolicy | null>`; `null` for a malformed slug or when the database returns no row. `CancellationPolicy = { fullRefundDays, partialRefundDays, partialRefundPercent }` (type in `@/lib/validations/listing`).
- `describeCancellationPolicy(policy): string` in `@/lib/validations/cancellation-text` (zod-free, client-safe; same wording as guest emails).
- `createCheckout` input requires `acceptedTerms: boolean` (must be `true`); otherwise `fieldErrors.acceptedTerms` = "Please confirm you are 18 or older and accept the terms."
- Public routes added: `/privacy`, `/terms`, `/refunds`, `/cookies`.
- Optional env `EMAIL_REPLY_TO`: sent as Resend `reply_to`.

## Billing

Paid plans (Stripe test mode). Database: `account_subscriptions` (migration `20261224000001_plan_tiers.sql`).

### `@/lib/validations/billing` (client-safe)
- `PLAN_IDS`, `PlanId = "starter"|"pro"|"portfolio"`, `BILLING_INTERVALS`, `BillingInterval = "month"|"year"`
- `PLANS: Record<PlanId, Plan>`; `Plan = { id, name, monthlyPrice, yearlyMonthlyPrice, popular, limits: PlanLimits, features: readonly string[] }` (dollars per month); `PlanLimits = { properties: number|null; users: number|null }` (null = unlimited)
- `PlanFeature = "reports"|"listings"|"scheduledEmails"|"customRoles"|"auditLog"|"customFields"|"formLayouts"`, `FEATURE_MIN_PLAN`, `planHasFeature(plan, feature): boolean`
- `effectivePlan(row | null): PlanId`, `planLimitMessage(error): string|null`, `PRICE_LOOKUP_KEYS`
- `subscriptionCheckoutSchema` `{ plan: "pro"|"portfolio", interval: BillingInterval }`; type `SubscriptionCheckoutInput`
- `REPORTS_UPGRADE` = "Profit reports and CSV export need the Pro or Portfolio plan."
- `AUDIT_UPGRADE` = "The audit log needs the Portfolio plan."
- type `BillingOverview = { plan: PlanId; comped: boolean; status: string|null; interval: BillingInterval|null; currentPeriodEnd: string|null; cancelAtPeriodEnd: boolean; canManage: boolean; hasBillingAccount: boolean; usage: { properties: number; users: number }; limits: PlanLimits }`
  - `plan` is the effective plan. `status` is the raw Stripe string (null = never subscribed; `past_due` still has access). Non-owners' `usage.users` omits pending invites.

### `@/actions/billing`
| Action | Signature | Errors |
|---|---|---|
| `getBillingOverview` | `() => Promise<ActionResult<BillingOverview>>` | "Not signed in", "No account found", generic |
| `startSubscriptionCheckout` | `(input: SubscriptionCheckoutInput) => Promise<ActionResult<{ url: string }>>` | "Not signed in", "Choose a plan", "Only an account owner can manage billing", "This account has complimentary access, so there is nothing to buy.", generic |
| `openBillingPortal` | `() => Promise<ActionResult<{ url: string }>>` | "Not signed in", "Only an account owner can manage billing", "There is no billing history for this account yet.", generic |

On success do `window.location.assign(url)`. An already-subscribed account gets a portal URL from `startSubscriptionCheckout` (plan changes and cancellation happen there). Hide buy buttons when `comped` or `!canManage`.
Page to build: `/billing` (protected). Stripe returns to `/billing?checkout=success`, `/billing?checkout=cancelled`, or `/billing` (from the portal). After success the plan can lag a few seconds until the webhook arrives.

### How gated pages know
- Reports: `getPortfolioReport` / `getPropertyPnl` return `{ ok: false, error: REPORTS_UPGRADE }`; compare with the constant and show an upgrade card linking to `/billing`. The three `/api/reports/*` CSV routes return 403 with that text. The expenses page should hide its export link unless `planHasFeature(overview.plan, "reports")`. `getIncomeExpenseSummary` (dashboard) is not gated.
- Audit log: `listAuditLog` returns `{ ok: false, error: AUDIT_UPGRADE }`. `AdminOverview` has `auditLocked: boolean` (then `recentAudit` is `[]` and the count 0).
- Other limits are enforced by the database; the existing actions (`createProperty`, `createInvite`, `acceptInvite`, `setPublished`, role, custom field and form layout writes) return the limit sentence as `error`. Show it as-is. To disable controls in advance use `getBillingOverview` with `planHasFeature`, or `usage` against `limits`.
