# Phase 2 shared interface (authoritative; written by senior-manager)

database-dev, backend-dev and frontend-dev all build against THIS file. Do not change names, columns,
signatures or error strings. If something here is impossible, implement the closest version and record
the deviation in your completion JSON `deviations` array.

## Money convention (decided)
- All NEW Phase 2 money columns are **integer cents** stored as `bigint`, column names end in `_cents`.
- Phase 1 `properties.purchase_price/current_value` stay `numeric(14,2)` (applied migration, not touched).
- Forms accept dollars (e.g. "1250" or "1250.50"); Zod schemas convert to integer cents (Math.round(x*100)).
- UI formats cents with a helper `formatCents(cents: number): string` -> "$1,250.00" (frontend adds it to `lib/format.ts`).
- Supabase returns `bigint` as JS `number` (typed `number` in src/types/supabase.ts). Fine for amounts < 2^53.

## Dates
- `date` columns travel as `"YYYY-MM-DD"` strings.
- "Today" (`as_of`) is computed in server actions as the UTC date `new Date().toISOString().slice(0, 10)`
  (documented limit: UTC, not the user's local time zone). Server components must not compute dates; they
  get them from actions.

## Database (migration `supabase/migrations/20261209000001_phase2_tenants_leases.sql`)

Enums:
- `public.lease_status` = `upcoming | active | ended`
- `public.payment_method` = `cash | check | transfer | other`

Tables (all: RLS enabled, `account_id uuid not null references accounts on delete cascade`, `created_at`, `updated_at` + `private.set_updated_at` trigger):

`public.tenants`
| column | type |
|---|---|
| id | uuid pk default gen_random_uuid() |
| account_id | uuid not null |
| full_name | text not null, 1-200 chars |
| email | text null |
| phone | text null |
| notes | text null |
| created_by | text not null (Clerk user id) |
| created_at, updated_at | timestamptz not null default now() |
Unique `(id, account_id)` (for composite FKs).

`public.leases`
| column | type |
|---|---|
| id | uuid pk |
| account_id | uuid not null |
| property_id | uuid not null; composite FK `(property_id, account_id) -> properties(id, account_id)` ON DELETE RESTRICT (adds unique `(id, account_id)` on properties, idempotently) |
| primary_tenant_id | uuid not null; composite FK `(primary_tenant_id, account_id) -> tenants(id, account_id)` ON DELETE RESTRICT |
| start_date | date not null |
| end_date | date null (null = open-ended / month-to-month); check `end_date is null or end_date >= start_date` |
| monthly_rent_cents | bigint not null check > 0 |
| due_day | smallint not null check between 1 and 28 |
| security_deposit_cents | bigint not null default 0 check >= 0 |
| status | lease_status not null default 'upcoming' |
| notes | text null |
| created_by | text not null |
| created_at, updated_at | timestamptz |
Unique `(id, account_id)`.
Overlap: `create extension if not exists btree_gist with schema extensions;` and constraint
`leases_no_overlap EXCLUDE USING gist (property_id WITH =, daterange(start_date, end_date, '[]') WITH &&) WHERE (status <> 'ended')`
(added idempotently via DO block checking pg_constraint). Violation SQLSTATE = `23P01`.
Property-type rule: BEFORE INSERT OR UPDATE trigger raises SQLSTATE `LS001` if the property's `property_type <> 'long_term_rental'`.

`public.rent_payments`
| column | type |
|---|---|
| id | uuid pk |
| account_id | uuid not null |
| lease_id | uuid not null; composite FK `(lease_id, account_id) -> leases(id, account_id)` ON DELETE CASCADE |
| amount_cents | bigint not null check > 0 |
| paid_on | date not null |
| period_month | date not null check `period_month = date_trunc('month', period_month)::date` (first of month) |
| method | payment_method not null |
| note | text null |
| created_by | text not null |
| edited_at | timestamptz null (set by trigger on UPDATE) |
| edited_by | text null (set by trigger on UPDATE from JWT sub) |
| created_at, updated_at | timestamptz |

`public.rent_payment_audit` (history; "never edit silently")
| column | type |
|---|---|
| id | uuid pk |
| account_id | uuid not null (no FK to payment/lease, so history survives deletes; FK to accounts on delete cascade is fine) |
| payment_id | uuid not null |
| lease_id | uuid not null |
| action | text not null check in ('update','delete') |
| old_row | jsonb not null |
| changed_by | text null |
| changed_at | timestamptz not null default now() |
Written only by an AFTER UPDATE OR DELETE trigger on rent_payments (security definer, `set search_path = ''`).

RLS (all via `private.user_account_ids()` / `private.user_owner_account_ids()`, `to authenticated`, anon revoked):
- tenants, leases: select/insert/update for members; insert also requires `created_by = private.current_user_id()`.
  tenants delete: members. leases delete: **owners only**.
- rent_payments: select/insert/update for members (insert requires created_by = current user); delete **owners only**.
- rent_payment_audit: select for members; no insert/update/delete policies (trigger only).

Derived function (security INVOKER so RLS applies; `language sql stable`; `set search_path = ''`):
`public.lease_balances(p_as_of date) returns table (...)` — one row per lease visible to the caller:
| column | meaning |
|---|---|
| lease_id uuid, account_id uuid, property_id uuid, primary_tenant_id uuid, status lease_status | from lease |
| monthly_rent_cents bigint, due_day smallint | from lease |
| period_month date | `date_trunc('month', p_as_of)::date` |
| rent_due_this_month_cents bigint | monthly_rent if the lease covers the current period month (start_date <= last day of month AND (end_date is null OR end_date >= period_month)), else 0 |
| paid_this_month_cents bigint | sum(amount_cents) of payments with period_month = current period |
| billed_to_date_cents bigint | monthly_rent × number of months M from date_trunc('month', start_date) through least(current period, date_trunc('month', end_date)) (0 if start is after current period). No proration. |
| paid_to_date_cents bigint | sum of all payments with period_month <= current period |
| outstanding_cents bigint | greatest(billed_to_date - paid_to_date, 0) |
| past_due_cents bigint | greatest(monthly_rent × (count of those months M whose due date `M + (due_day - 1)` < p_as_of) - paid_to_date, 0) |
| is_overdue boolean | past_due_cents > 0 |
| next_due_date date | the due date in the current period month if the lease covers it, else null |
Grant execute to authenticated only.

## Validation schemas (backend-dev writes; client-safe, no server imports)

`@/lib/validations/tenant`
- `tenantFormSchema`: `full_name` (trim, 1-200, msg "Name is required"), `email?` (""/null -> null, else valid email, lowercased), `phone?` (""/null -> null, <=40), `notes?` (""/null -> null, <=5000)
- `TenantFormInput = z.input<...>`, `TenantFormValues = z.output<...>`

`@/lib/validations/lease`
- `leaseStatusSchema` = enum `upcoming | active | ended`; `LEASE_STATUS_LABELS: Record<LeaseStatus, string>` ("Upcoming","Active","Ended"); type `LeaseStatus`
- `leaseFormSchema` fields (input -> output):
  - `property_id` uuid ("Choose a property"), `primary_tenant_id` uuid ("Choose a tenant")
  - `start_date` "YYYY-MM-DD" required; `end_date?` ""/null -> null, else "YYYY-MM-DD"; refine end >= start (path `end_date`, "End date must be on or after the start date")
  - `monthly_rent`: dollars as `string | number` -> output integer cents (> 0) ("Enter the monthly rent")
  - `due_day`: `string | number` -> integer 1-28 ("Due day must be between 1 and 28")
  - `security_deposit?`: dollars `string | number | "" | null | undefined` -> integer cents, default 0, >= 0
  - `status?` default "upcoming"; `notes?` ""/null -> null, <=5000
  - NOTE: field names stay `monthly_rent` / `security_deposit` in both input (dollars) and output (cents). The action maps them to `monthly_rent_cents` / `security_deposit_cents`.
- `LeaseFormInput`, `LeaseFormValues`
- Shared result types (type-only exports):
```ts
export type LeaseBalance = {
  periodMonth: string;              // "YYYY-MM-01"
  rentDueThisMonthCents: number;
  paidThisMonthCents: number;
  outstandingCents: number;
  pastDueCents: number;
  isOverdue: boolean;
  nextDueDate: string | null;
};
export type LeaseListItem = Tables<"leases"> & {
  property: { id: string; name: string };
  tenant: { id: string; full_name: string };
  balance: LeaseBalance | null;     // null only if the balance query returned no row
};
export type PropertyOccupancy = Record<string, { leaseId: string; tenantName: string; monthlyRentCents: number }>;
export type RentSummary = {
  longTermPropertyCount: number;   // long_term_rental properties not 'sold'
  occupiedCount: number;           // of those, with a lease status 'active' covering as_of
  vacantCount: number;             // longTermPropertyCount - occupiedCount
  monthlyRentRollCents: number;    // sum monthly_rent_cents of those active covering leases
  overdueCount: number;            // active leases with isOverdue
  outstandingCents: number;        // sum outstanding of active leases
};
```

`@/lib/validations/payment`
- `paymentMethodSchema` = enum `cash | check | transfer | other`; `PAYMENT_METHOD_LABELS` ("Cash","Check","Bank transfer","Other"); type `PaymentMethod`
- `paymentFormSchema`: `amount` dollars -> cents (> 0, "Enter an amount"), `paid_on` "YYYY-MM-DD" required, `period_month` accepts "YYYY-MM" (from `<input type="month">`) or "YYYY-MM-DD" -> output "YYYY-MM-01", `method` enum ("Choose a method"), `note?` ""/null -> null, <=1000
  (lease_id is NOT in the form schema; it is a separate action argument)
- `PaymentFormInput`, `PaymentFormValues`
- `RentPayment = Tables<"rent_payments">` re-export type

## Server actions (backend-dev writes; all return `ActionResult<T>` from `@/lib/validations/result`; all scope to the active account via `getCurrentAccount()`; never throw for expected failures)

`@/actions/tenants`
| action | signature | notes / errors |
|---|---|---|
| listTenants | `() => Promise<ActionResult<Tables<"tenants">[]>>` | active account, full_name asc |
| getTenant | `(id: string) => Promise<ActionResult<Tables<"tenants">>>` | "Tenant not found" |
| createTenant | `(input: TenantFormInput) => Promise<ActionResult<Tables<"tenants">>>` | "Please fix the highlighted fields" + fieldErrors |
| updateTenant | `(id: string, input: TenantFormInput) => Promise<ActionResult<Tables<"tenants">>>` | "Tenant not found" |
| deleteTenant | `(id: string) => Promise<ActionResult<Tables<"tenants">>>` | 23503 -> "This tenant is on a lease. Delete or reassign the lease first." |
Revalidate: `/tenants`, `/leases`.

`@/actions/leases`
| action | signature | notes / errors |
|---|---|---|
| listLeases | `() => Promise<ActionResult<LeaseListItem[]>>` | active account; order: status (active, upcoming, ended) then start_date desc |
| getLease | `(id: string) => Promise<ActionResult<LeaseListItem>>` | "Lease not found" |
| createLease | `(input: LeaseFormInput) => Promise<ActionResult<Tables<"leases">>>` | fieldErrors; 23P01 -> "This property already has an active or upcoming lease that overlaps these dates." (also fieldErrors.start_date); LS001 -> "Leases can only be added to long-term rental properties." (fieldErrors.property_id); 23503 -> "Choose a property and tenant from this account." |
| updateLease | `(id: string, input: LeaseFormInput) => Promise<ActionResult<Tables<"leases">>>` | same errors + "Lease not found" |
| deleteLease | `(id: string) => Promise<ActionResult<Tables<"leases">>>` | owners only: "Only an account owner can delete leases" (check role first; RLS also enforces). Deletes its payments (cascade; audited) |
| getPropertyOccupancy | `() => Promise<ActionResult<PropertyOccupancy>>` | keyed by property id; only leases with status 'active' covering as_of |
| getRentSummary | `() => Promise<ActionResult<RentSummary>>` | see RentSummary |
Revalidate on mutations: `/leases`, `/leases/${id}`, `/dashboard`.

`@/actions/payments`
| action | signature | notes / errors |
|---|---|---|
| listPayments | `(leaseId: string) => Promise<ActionResult<RentPayment[]>>` | period_month desc, paid_on desc |
| createPayment | `(leaseId: string, input: PaymentFormInput) => Promise<ActionResult<RentPayment>>` | "Lease not found"; fieldErrors |
| updatePayment | `(id: string, input: PaymentFormInput) => Promise<ActionResult<RentPayment>>` | "Payment not found" (edit is recorded in history automatically) |
| deletePayment | `(id: string) => Promise<ActionResult<RentPayment>>` | "Only an account owner can delete payments" |
Revalidate: `/leases/${leaseId}`, `/leases`, `/dashboard`.

`@/actions/properties` (existing) — `deleteProperty`: map 23503 -> "This property has leases. Delete its leases first."

## Pages / UI (frontend-dev writes)
| Route | Content |
|---|---|
| `/tenants` | list (name, email, phone), "Add tenant", edit links; empty state |
| `/tenants/new` | TenantForm -> createTenant -> `/tenants` |
| `/tenants/[id]/edit` | TenantForm -> updateTenant; delete button -> deleteTenant |
| `/leases` | list: property, tenant, rent, status badge, this-month paid/due, outstanding, "Overdue" badge; "Add lease" |
| `/leases/new` | LeaseForm (property Select limited to long_term_rental non-sold properties from listProperties; tenant Select from listTenants; links to add tenant if none). Optional `?propertyId=` prefill |
| `/leases/[id]` | lease detail, balance figures, payment history table ("Edited" marker when edited_at set), "Record payment" form, edit per payment, delete per payment only when role === "owner" |
| `/leases/[id]/edit` | LeaseForm -> updateLease; delete lease button only for owners |
| `/dashboard` | add RentSummary cards (occupied / vacant long-term, monthly rent roll, overdue count, outstanding); PropertyCard shows "Tenant: <name>" or "Vacant" for long_term_rental properties (from getPropertyOccupancy) |
| nav | add "Tenants" and "Leases" links |
