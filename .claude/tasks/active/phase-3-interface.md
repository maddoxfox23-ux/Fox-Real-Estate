# Phase 3 shared interface (authoritative; written by senior-manager)

database-dev, backend-dev and frontend-dev all build against THIS file. Do not change names, columns,
signatures, routes or error strings. If something here is impossible, implement the closest version and
record it in your completion JSON `deviations` array.

Phase 2 patterns are reused on purpose: copy the style of
`supabase/migrations/20261209000001_phase2_tenants_leases.sql`, `actions/leases.ts`, `actions/payments.ts`,
`lib/validations/{money,lease,payment}.ts`, `components/leases/*`, `components/payments/*`.

## Money (same as Phase 2)
- New money columns are integer cents, `bigint`, names end in `_cents`.
- Forms accept DOLLARS. Zod schemas convert dollars -> cents ONCE, on the server, via `lib/validations/money.ts`
  helpers. Client forms submit RAW form input (`getValues()` / the unparsed values), never the Zod output.
  (Phase 2 bug B1: sending parsed cents to an action that parses again = 100x amounts.)
- UI formats with `formatCents` from `lib/format.ts`. Edit-form defaults: `(cents / 100).toFixed(2)`.
- Acceptance example: nightly rate "250", 3 nights, total left blank -> `total_cents = 75000` -> "$750.00".

## Dates
- `date` columns travel as `"YYYY-MM-DD"` strings. No timezone conversion for check-in/out.
- check_out is EXCLUSIVE: a booking occupies nights `check_in <= night < check_out`. Back-to-back
  (A.check_out = B.check_in) is allowed.
- "Today" = UTC date `new Date().toISOString().slice(0, 10)`, computed ONLY inside server actions (as Phase 2).
  Server components never call `Date.now()` / `new Date()` during render.
- Month strings are `"YYYY-MM"`.

## Database — NEW migration `supabase/migrations/20261210000001_phase3_bookings.sql`
Idempotent, paste-into-SQL-Editor safe. Do not edit 20261207000001 / 20261208000001 / 20261209000001.
`btree_gist` already installed by Phase 2 in schema `extensions`; still include
`create extension if not exists btree_gist with schema extensions;`.

Enums:
- `public.booking_status` = `confirmed | cancelled`
- `public.booking_payment_kind` = `deposit | payment | refund`
- Reuse existing `public.payment_method` (`cash | check | transfer | other`) for booking payment method.

All tables: RLS enabled, `account_id uuid not null references public.accounts(id) on delete cascade`
(except the audit table, which has no FKs), `created_at`/`updated_at timestamptz not null default now()` +
`private.set_updated_at` trigger.

`public.bookings`
| column | type |
|---|---|
| id | uuid pk default gen_random_uuid() |
| account_id | uuid not null |
| property_id | uuid not null; composite FK `(property_id, account_id) -> properties(id, account_id)` ON DELETE RESTRICT (unique `properties_id_account_id_key` already exists from Phase 2) |
| guest_name | text not null, check char_length 1-200 |
| guest_email | text null |
| guest_phone | text null |
| check_in | date not null |
| check_out | date not null; constraint `bookings_checkout_after_checkin` check `check_out > check_in` |
| nightly_rate_cents | bigint not null check > 0 |
| total_cents | bigint not null check >= 0 |
| guest_count | smallint not null default 1 check between 1 and 50 |
| status | booking_status not null default 'confirmed' |
| notes | text null |
| created_by | text not null (Clerk user id) |
| created_at, updated_at | timestamptz |
Unique `bookings_id_account_id_key (id, account_id)`.
Indexes: account_id, (property_id, check_in).
Overlap (guarded DO block on pg_constraint name):
```sql
alter table public.bookings add constraint bookings_no_overlap exclude using gist (
  property_id extensions.gist_uuid_ops with =,
  daterange(check_in, check_out, '[)') with &&
) where (status <> 'cancelled');
```
Violation SQLSTATE `23P01`.
Property-type rule: BEFORE INSERT OR UPDATE trigger `private.enforce_booking_property_type()` (security
definer, `set search_path = ''`, same shape as `private.enforce_lease_property_type`) raises SQLSTATE `BK001`,
message 'property is not a short-term rental', when the property's `property_type <> 'short_term_rental'`.

`public.booking_payments`
| column | type |
|---|---|
| id | uuid pk |
| account_id | uuid not null |
| booking_id | uuid not null; composite FK `(booking_id, account_id) -> bookings(id, account_id)` ON DELETE CASCADE |
| amount_cents | bigint not null check > 0 (refunds are stored positive; `kind` gives the sign) |
| paid_on | date not null |
| kind | booking_payment_kind not null default 'payment' |
| method | payment_method not null |
| note | text null |
| created_by | text not null |
| edited_at | timestamptz null (BEFORE UPDATE trigger sets now()) |
| edited_by | text null (BEFORE UPDATE trigger sets auth.jwt()->>'sub') |
| created_at, updated_at | timestamptz |
Indexes: account_id, (booking_id, paid_on).

`public.booking_payment_audit` (history; no FKs so it survives deletes)
| column | type |
|---|---|
| id | uuid pk |
| account_id | uuid not null |
| payment_id | uuid not null |
| booking_id | uuid not null |
| action | text not null check in ('update','delete') |
| old_row | jsonb not null |
| changed_by | text null |
| changed_at | timestamptz not null default now() |
Written only by AFTER UPDATE OR DELETE trigger `private.booking_payments_audit()` (security definer,
`set search_path = ''`, `to_jsonb(old)`).

RLS (`to authenticated`; anon revoked; via `private.user_account_ids()` / `private.user_owner_account_ids()`;
`drop policy if exists` before every create):
- bookings: select / insert (also `created_by = (select private.current_user_id())`) / update = members;
  delete = **owners only**.
- booking_payments: select / insert (+ created_by check) / update = members; delete = **owners only**.
- booking_payment_audit: select = members; no insert/update/delete policies.
Grants: `grant select, insert, update, delete on bookings, booking_payments to authenticated;`
`grant select on booking_payment_audit to authenticated;` revoke all from anon.

### Function `public.booking_balances()` — SECURITY INVOKER, `language sql stable`, `set search_path = ''`
One row per booking visible to the caller (RLS applies). Columns, in this order:
| column | meaning |
|---|---|
| booking_id uuid, account_id uuid, property_id uuid, status booking_status, check_in date, check_out date | from booking |
| nights integer | `check_out - check_in` |
| total_cents bigint | from booking |
| received_cents bigint | sum(amount) where kind in ('deposit','payment'), 0 if none |
| refunded_cents bigint | sum(amount) where kind = 'refund', 0 if none |
| paid_cents bigint | received_cents - refunded_cents |
| balance_due_cents bigint | `0` if status = 'cancelled', else `greatest(total_cents - paid_cents, 0)` |
Revoke from public, anon; grant execute to authenticated.

### Function `public.booking_month_stats(p_month date)` — SECURITY INVOKER, `language sql stable`, `set search_path = ''`
`p_month` = any date in the month. One row per visible property with `property_type = 'short_term_rental'`
(ANY status; the action filters sold ones), including properties with no bookings (0s). Columns, in order:
| column | meaning |
|---|---|
| property_id uuid, account_id uuid | from property |
| month_start date | `date_trunc('month', p_month)::date` |
| days_in_month integer | `(month_start + interval '1 month')::date - month_start` |
| nights_booked integer | sum over NON-cancelled bookings of overlap nights `greatest(least(check_out, next_month_start) - greatest(check_in, month_start), 0)` |
| revenue_cents bigint | sum over NON-cancelled bookings of `round(total_cents::numeric * overlap_nights / (check_out - check_in))` (revenue prorated by nights falling in the month), 0 if none |
Revoke from public, anon; grant execute to authenticated.

Worked example (must be a pgTAP case): booking 2026-12-30 -> 2027-01-02, rate 25000, total 75000.
Dec: nights_booked 2, revenue_cents 50000, days_in_month 31. Jan: nights_booked 1, revenue_cents 25000.

Types (`src/types/supabase.ts`, hand-edited): Tables `bookings`, `booking_payments`, `booking_payment_audit`
(Row/Insert/Update/Relationships); Enums `booking_status`, `booking_payment_kind` (also in `Constants` if
present); Functions `booking_balances: { Args: Record<PropertyKey, never>; Returns: {...}[] }` (use the same
no-args shape other no-arg functions in the file use, if any) and
`booking_month_stats: { Args: { p_month: string }; Returns: {...}[] }`. bigint/smallint/integer -> number,
date -> string, jsonb -> Json.

## Validation schemas (backend-dev writes; client-safe — no server imports)

### `@/lib/validations/booking`
```ts
export const bookingStatusSchema = z.enum(["confirmed", "cancelled"]);
export type BookingStatus = z.infer<typeof bookingStatusSchema>;
export const BOOKING_STATUS_LABELS: Record<BookingStatus, string>; // "Confirmed", "Cancelled"

export const bookingViewSchema = z.enum(["upcoming", "past", "cancelled"]);
export type BookingView = z.infer<typeof bookingViewSchema>;
export const BOOKING_VIEW_LABELS: Record<BookingView, string>; // "Upcoming", "Past", "Cancelled"

export type Booking = Tables<"bookings">;

/** Nights between two "YYYY-MM-DD" dates (check_out exclusive). null if either is invalid or check_out <= check_in. Pure, client-safe (Date.UTC). */
export function nightsBetween(checkIn: string, checkOut: string): number | null;

export const bookingFormSchema; // fields below
export type BookingFormInput = z.input<typeof bookingFormSchema>;
export type BookingFormValues = z.output<typeof bookingFormSchema>;
```
`bookingFormSchema` fields (input -> output):
- `property_id`: uuid ("Choose a property")
- `guest_name`: trimmed 1-200 ("Guest name is required")
- `guest_email?`: ""/null -> null, else valid email, lowercased ("Enter a valid email")
- `guest_phone?`: optionalTextSchema(40)
- `check_in`: isoDateSchema("Enter the check-in date")
- `check_out`: isoDateSchema("Enter the check-out date"); object-level refine `check_out > check_in`,
  path `["check_out"]`, message "Check-out must be after check-in"
- `nightly_rate`: positiveCentsSchema("Enter the nightly rate") — dollars in, cents out
- `total?`: dollars `string | number | "" | null | undefined` -> `number | null` cents (>= 0);
  ""/null/undefined -> `null` meaning "use nights × nightly rate". (Write a local helper in booking.ts or an
  additive export `optionalNullableCentsSchema` in money.ts; do not change existing money.ts exports.)
- `guest_count?`: `string | number` -> integer 1-50, default 1 ("Guest count must be between 1 and 50")
- `status?`: bookingStatusSchema, default "confirmed"
- `notes?`: optionalTextSchema(5000)
Field names `nightly_rate` / `total` are dollars on INPUT, cents on OUTPUT. The action computes
`total_cents = v.total ?? nights * v.nightly_rate` and maps to `nightly_rate_cents` / `total_cents`.

Result types (type-only exports from `@/lib/validations/booking`):
```ts
export type BookingListItem = Booking & {
  property: { id: string; name: string };   // "Unknown property" fallback
  nights: number;
  paidCents: number;        // received - refunded (from booking_balances)
  balanceDueCents: number;  // 0 for cancelled
};

export type CalendarDay = {
  date: string;        // "YYYY-MM-DD"
  dayOfMonth: number;  // 1-31
  weekday: number;     // 0 = Sunday ... 6 = Saturday
  isToday: boolean;
  isPast: boolean;     // date < today
  night: { bookingId: string; guestName: string; isCheckIn: boolean } | null; // non-cancelled booking with check_in <= date < check_out
  checkOut: { bookingId: string; guestName: string } | null;                 // non-cancelled booking with check_out === date
};

export type PropertyMonthStats = {
  month: string;         // "YYYY-MM"
  daysInMonth: number;
  nightsBooked: number;
  occupancyPct: number;  // Math.round(nightsBooked * 1000 / daysInMonth) / 10  (one decimal)
  revenueCents: number;
};

export type PropertyCalendar = {
  property: { id: string; name: string };
  month: string;      // "YYYY-MM" being shown
  prevMonth: string;  // "YYYY-MM"
  nextMonth: string;  // "YYYY-MM"
  today: string;      // "YYYY-MM-DD" (UTC)
  days: CalendarDay[];          // every day of the month, in order (length 28-31)
  bookings: BookingListItem[];  // non-cancelled bookings overlapping the month, check_in asc
  stats: PropertyMonthStats;
};

export type UpcomingCheckIn = {
  bookingId: string;
  propertyId: string;
  propertyName: string;
  guestName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
};

export type BookingSummary = {
  month: string;                  // current UTC month "YYYY-MM"
  shortTermPropertyCount: number; // short_term_rental properties with status <> 'sold'
  nightsBooked: number;           // sum over those properties this month
  availableNights: number;        // shortTermPropertyCount * daysInMonth
  occupancyPct: number;           // one decimal; 0 when availableNights = 0
  revenueCents: number;           // sum revenue_cents this month (prorated by nights)
  upcomingCheckIns: UpcomingCheckIn[]; // confirmed, today <= check_in <= today + 7 days, check_in asc
  outstandingCents: number;       // sum balance_due_cents of confirmed bookings
  outstandingCount: number;       // confirmed bookings with balance_due_cents > 0
};
```

### `@/lib/validations/booking-payment`
```ts
export const bookingPaymentKindSchema = z.enum(["deposit", "payment", "refund"]);
export type BookingPaymentKind = z.infer<typeof bookingPaymentKindSchema>;
export const BOOKING_PAYMENT_KIND_LABELS: Record<BookingPaymentKind, string>; // "Deposit", "Payment", "Refund"
export const bookingPaymentFormSchema; // amount: positiveCentsSchema("Enter an amount"), paid_on: isoDateSchema("Enter the date paid"),
                                       // kind: bookingPaymentKindSchema (default "payment"), method: paymentMethodSchema (import from @/lib/validations/payment),
                                       // note: optionalTextSchema(1000)
export type BookingPaymentFormInput = z.input<typeof bookingPaymentFormSchema>;
export type BookingPaymentFormValues = z.output<typeof bookingPaymentFormSchema>;
export type BookingPayment = Tables<"booking_payments">;
```
`booking_id` is NOT in the form schema; it is a separate action argument.

## Server actions (backend-dev writes; `"use server"`; return `ActionResult<T>`; Clerk `auth()` first
("Not signed in"); scope every query with `.eq("account_id", current.data.id)` from `getCurrentAccount()`;
inserts set `account_id` + `created_by`; ids validated with `z.uuid()`; never throw for expected failures;
never return raw DB messages; follow-up queries instead of PostgREST embeds for property names)

### `@/actions/bookings`
| action | signature | notes / errors |
|---|---|---|
| listBookings | `(view?: BookingView) => Promise<ActionResult<BookingListItem[]>>` | default/invalid view -> "upcoming". upcoming: status confirmed AND check_out > today, check_in asc. past: confirmed AND check_out <= today, check_in desc. cancelled: status cancelled, check_in desc |
| getBooking | `(id: string) => Promise<ActionResult<BookingListItem>>` | "Booking not found" |
| createBooking | `(input: BookingFormInput) => Promise<ActionResult<Booking>>` | "Please fix the highlighted fields" + fieldErrors; 23P01 -> "These dates overlap another booking for this property. (The check-out day can be the next guest's check-in day.)" + fieldErrors.check_in; BK001 -> "Bookings can only be added to short-term rental properties." + fieldErrors.property_id; 23503 -> "Choose a property from this account." + fieldErrors.property_id; 23514 -> "Please fix the highlighted fields" |
| updateBooking | `(id: string, input: BookingFormInput) => Promise<ActionResult<Booking>>` | same as create + "Booking not found" |
| deleteBooking | `(id: string) => Promise<ActionResult<Booking>>` | owners only: "Only an account owner can delete bookings" (role checked first; also returned when RLS filters the delete). Cascades payments (audited) |
| getPropertyCalendar | `(propertyId: string, month?: string) => Promise<ActionResult<PropertyCalendar>>` | month "YYYY-MM"; missing/invalid -> current UTC month. "Property not found"; non-short-term -> "Calendars are only available for short-term rental properties." Stats from `rpc("booking_month_stats", { p_month: "<month>-01" }).eq("property_id", id)` |
| getBookingSummary | `() => Promise<ActionResult<BookingSummary>>` | see BookingSummary |
Revalidate on booking mutations: `/bookings`, `/bookings/${id}`, `/dashboard`, `/properties/${property_id}/calendar` (old and new property on update).

### `@/actions/booking-payments`
| action | signature | notes / errors |
|---|---|---|
| listBookingPayments | `(bookingId: string) => Promise<ActionResult<BookingPayment[]>>` | paid_on desc, created_at desc; "Booking not found" for bad id |
| createBookingPayment | `(bookingId: string, input: BookingPaymentFormInput) => Promise<ActionResult<BookingPayment>>` | "Booking not found"; validation fieldErrors |
| updateBookingPayment | `(id: string, input: BookingPaymentFormInput) => Promise<ActionResult<BookingPayment>>` | "Payment not found" (edit audited by trigger; edited_at set) |
| deleteBookingPayment | `(id: string) => Promise<ActionResult<BookingPayment>>` | "Only an account owner can delete payments" |
Revalidate: `/bookings/${bookingId}`, `/bookings`, `/dashboard`.

### `@/actions/properties` (existing; edit)
- `deleteProperty`: 23503 -> "This property has leases or bookings. Delete them first."

## Pages / UI (frontend-dev writes; Next 15: `params` and `searchParams` are Promises)
| Route | Content |
|---|---|
| `/bookings` | `?view=upcoming|past|cancelled` (default upcoming) filter tabs (links, `aria-current="page"` on active); table: guest, property, check-in, check-out, nights, total, paid, balance due, status badge; "Add booking"; empty + error states |
| `/bookings/new` | BookingForm; `?propertyId=` and `?checkIn=` prefill (validate shape before using). Property Select = `listProperties()` filtered to `property_type === "short_term_rental"` and `status !== "sold"`; if none, message + link to `/properties/new` |
| `/bookings/[id]` | detail: guest + contact, property (link to its calendar), dates, nights, nightly rate, total, paid, balance due, status, notes; "Edit booking" link; payment history (kind label, refunds shown as negative, "Edited" marker when edited_at set, edit per payment, delete per payment only when role === "owner"); "Record payment" form |
| `/bookings/[id]/edit` | BookingForm -> updateBooking (status Select lets members cancel); delete booking button only for owners |
| `/properties/[id]/calendar` | `?month=YYYY-MM`. Month grid (plain Tailwind CSS grid, 7 columns, weekday headers, leading blank cells from `days[0].weekday`), prev/next month links (`?month=prevMonth/nextMonth`), month title via `formatMonth(month + "-01")`, stats line (nights booked, occupancy %, revenue). Booked night cell = link to `/bookings/<bookingId>` showing guest name text and a visible "Booked"/check-in marker plus a pattern/border (not color alone). Empty night cell = link to `/bookings/new?propertyId=<id>&checkIn=<date>`. Every cell has an accessible name, e.g. "December 12, 2026, booked by Jane Doe, check-in" / "December 13, 2026, available, start a booking". Today marked with `aria-current="date"`. Below the grid: list of the month's bookings |
| `/dashboard` | add `getBookingSummary()` -> bookings summary card(s): occupancy this month, revenue this month, upcoming check-ins (next 7 days, list with links), outstanding balances (amount + count). Keep existing cards |
| property card | for `short_term_rental` properties: "View calendar" link -> `/properties/<id>/calendar` |
| nav | add "Bookings" -> `/bookings` |

BookingForm requirements: RHF + zodResolver(bookingFormSchema) like lease-form; submit RAW values (getValues()) to the
action; live preview "N nights × $rate = $total" computed for DISPLAY ONLY with `nightsBetween` + `dollarsToCents`
+ `formatCents`; `total` field optional with hint "Leave blank to use nights × nightly rate"; in edit mode prefill
total from `total_cents` and offer a "Use nights × rate" button that clears the field; map server `fieldErrors`
to fields; show the overlap / BK001 error verbatim.
