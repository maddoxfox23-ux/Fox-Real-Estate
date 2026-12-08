# Phase 4 shared interface (authoritative; written by senior-manager)

database-dev, backend-dev and frontend-dev all build against THIS file. Do not change names, columns,
signatures, routes or error strings. If something here is impossible, implement the closest version and
record it in your completion JSON `deviations` array.

Phase 2/3 patterns are reused on purpose: copy the style of
`supabase/migrations/20261210000001_phase3_bookings.sql` (and 20261209000001), `actions/booking-payments.ts`,
`actions/bookings.ts`, `actions/payments.ts`, `lib/validations/{money,booking,booking-payment}.ts`,
`components/booking-payments/*`, `components/bookings/*`, `components/ui/{form-field,error-card}.tsx`,
`components/dashboard/bookings-summary.tsx`, `lib/format.ts` (formatCents, formatDate, formatMonth).

## Money (same as Phase 2/3)
- Integer cents, `bigint`, column names end in `_cents`. Forms accept DOLLARS; the Zod schema converts dollars ->
  cents ONCE, on the server (`positiveCentsSchema` from `lib/validations/money.ts`). Client forms submit RAW form
  input (`getValues()`), never the Zod output. UI formats with `formatCents`. Edit defaults `(cents / 100).toFixed(2)`.
- Acceptance: amount "1,250.50" -> `amount_cents = 125050` -> "$1,250.50".

## Dates and periods
- `date` columns travel as `"YYYY-MM-DD"`. "Today" = UTC `new Date().toISOString().slice(0, 10)`, computed ONLY in
  server actions / route handlers. Server components never call `Date.now()` / `new Date()` during render.
- Report period string: `"YYYY-MM"` (a month) or `"YYYY"` (a calendar year). Inclusive date range `from..to`.
- Cash basis: rent income = `rent_payments.amount_cents` by `paid_on`, attributed to the lease's property.
  Booking income = `booking_payments` by `paid_on`: `deposit`/`payment` add, `refund` subtracts (any booking
  status), attributed to the booking's property. Expenses by `expense_date`.

## Database — NEW migration `supabase/migrations/20261211000001_phase4_expenses_reports.sql`
Idempotent, paste-into-SQL-Editor safe (runs as a privileged role there). Do not edit 20261207000001 /
20261208000001 / 20261209000001 / 20261210000001. Header comment: purpose, money = cents, "paste into Supabase SQL
Editor; safe to re-run", depends on Phases 1-3, and that it creates the private `receipts` Storage bucket.

### `public.expense_categories`
Standard categories are GLOBAL rows (`account_id is null`), readable by every authenticated user, never
editable/deletable by users. Custom categories have `account_id` set. (Deliberate exception to "every table has
a non-null account_id": standard rows are shared, read-only reference data.)
| column | type |
|---|---|
| id | uuid pk default gen_random_uuid() |
| account_id | uuid NULL references public.accounts(id) on delete cascade (null = standard) |
| name | text not null check char_length(btrim(name)) between 1 and 80 |
| sort_order | smallint not null default 100 |
| archived_at | timestamptz null |
| created_by | text null (null for standard rows) |
| created_at, updated_at | timestamptz not null default now() (+ private.set_updated_at trigger) |
Unique indexes: `expense_categories_custom_name_key` on `(account_id, lower(name)) where account_id is not null`;
`expense_categories_standard_name_key` on `(lower(name)) where account_id is null`. Index on account_id.
Seed the standard set idempotently (`insert ... select ... where not exists (... account_id is null and lower(name) = lower(...))`),
sort_order 10,20,...: Repairs & maintenance, Utilities, Property taxes, Insurance, Mortgage/interest, HOA fees,
Property management, Cleaning, Supplies, Other (Other = 1000, i.e. last).
RLS: select = `account_id is null or account_id in (select private.user_account_ids())` (use the helper exactly as
existing policies do); insert = members: `account_id in user_account_ids()` AND `created_by = (select private.current_user_id())`
(so account_id null is impossible via the API); update = OWNERS of that account (`account_id in user_owner_account_ids()`,
using + with check); delete = OWNERS. Grants: select, insert, update, delete to authenticated; revoke all from anon.

### `public.expenses`
| column | type |
|---|---|
| id | uuid pk default gen_random_uuid() |
| account_id | uuid not null references public.accounts(id) on delete cascade |
| property_id | uuid NULL (null = portfolio-wide / general); composite FK `expenses_property_id_fkey (property_id, account_id) -> properties(id, account_id)` ON DELETE RESTRICT (MATCH SIMPLE: null property skips the check) |
| category_id | uuid not null references public.expense_categories(id) ON DELETE RESTRICT |
| amount_cents | bigint not null check > 0 |
| expense_date | date not null |
| vendor | text null |
| notes | text null |
| receipt_path | text null; constraint `expenses_receipt_path_scope` check `receipt_path is null or receipt_path like (account_id::text || '/' || id::text || '/%')` |
| created_by | text not null |
| edited_at | timestamptz null (BEFORE UPDATE trigger sets now()) |
| edited_by | text null (BEFORE UPDATE trigger sets auth.jwt()->>'sub') |
| created_at, updated_at | timestamptz |
Unique `expenses_id_account_id_key (id, account_id)`. Indexes: account_id, (account_id, expense_date), property_id, category_id.
Category scope trigger: BEFORE INSERT OR UPDATE `private.enforce_expense_category()` (security definer,
`set search_path = ''`): looks up the category; if found and `category.account_id is not null and category.account_id <> new.account_id`
raise SQLSTATE `EX001`, message 'category belongs to another account'. (Unknown id -> FK 23503.)

### `public.expense_audit` (history; no FKs)
`id uuid pk, account_id uuid not null, expense_id uuid not null, action text not null check in ('update','delete'),
old_row jsonb not null, changed_by text null, changed_at timestamptz not null default now()`. Indexes account_id, expense_id.
Written only by AFTER UPDATE OR DELETE trigger `private.expenses_audit()` (security definer, `set search_path = ''`, `to_jsonb(old)`).

RLS expenses: select / insert (+ created_by check) / update = members; delete = **owners only**.
expense_audit: select = members; no write policies. Grants like Phase 3; revoke from anon.
Trigger functions: revoke all from public, anon.

### Storage bucket `receipts` (in the same migration)
```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880,
        array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
```
Object path: `<account_id>/<expense_id>/<filename>`. Policies on `storage.objects` (`drop policy if exists` first,
`to authenticated`), names exactly:
- `receipts_select_members` (select): `bucket_id = 'receipts' and (storage.foldername(name))[1] in (select a::text from private.user_account_ids() a)` (adapt the subquery to the helper's actual return shape; compare as TEXT, never cast the path segment to uuid)
- `receipts_insert_members` (insert, with check): same account condition AND `exists (select 1 from public.expenses e where e.id::text = (storage.foldername(name))[2] and e.account_id::text = (storage.foldername(name))[1])`
- `receipts_update_members` (update): using + with check = the insert condition
- `receipts_delete_members` (delete): same account condition as select
No anon access. Do not alter storage.objects RLS settings or grants beyond these policies.

### Report functions — SECURITY INVOKER, `language sql stable`, `set search_path = ''`; revoke from public, anon; grant execute to authenticated
`public.report_property_pnl(p_from date, p_to date)` — one row per visible property (ANY status, including properties with no activity). Columns in order:
| column | meaning |
|---|---|
| property_id uuid, account_id uuid | from property |
| rent_income_cents bigint | sum rent_payments.amount_cents with paid_on between p_from and p_to, for leases on this property; 0 if none |
| booking_income_cents bigint | sum booking_payments (deposit/payment +, refund -) with paid_on in range, for bookings on this property; 0 if none |
| income_cents bigint | rent + booking |
| expense_cents bigint | sum expenses.amount_cents with this property_id and expense_date in range; 0 if none |
| net_cents bigint | income - expense |
Use per-property subqueries (lateral or grouped CTEs), NOT a multi-way join that multiplies rows.

`public.report_expense_categories(p_from date, p_to date)` — expenses in range grouped by (account_id, property_id, category_id). Columns in order:
`account_id uuid, property_id uuid (NULL = portfolio-wide), category_id uuid, expense_cents bigint, expense_count integer`.

Worked example (must be a pgTAP case). Account A: P1 long_term_rental with an active lease; P2 short_term_rental with a booking.
Jan 2027: rent payment 150000 paid 2027-01-05 (P1); booking payments on P2: deposit 20000 + payment 30000 + refund 5000, all paid in Jan;
expenses: P1 Repairs 12000 (2027-01-10), P2 Cleaning 8000 (2027-01-12), portfolio-wide Insurance 30000 (2027-01-15); P1 Repairs 5000 on 2027-02-03.
`report_property_pnl('2027-01-01','2027-01-31')`: P1 rent 150000, booking 0, income 150000, expense 12000, net 138000; P2 rent 0, booking 45000, expense 8000, net 37000.
`report_expense_categories` Jan: 3 rows incl. (property_id null, Insurance, 30000, 1). Portfolio Jan: income 195000, expenses 50000, net 145000.
Year 2027 (`'2027-01-01','2027-12-31'`): P1 expense 17000, net 133000; portfolio net 140000.

Types (`src/types/supabase.ts`, hand-edited, existing style): Tables `expense_categories`, `expenses`, `expense_audit`
(Row/Insert/Update/Relationships incl. composite FK + category FK); Functions
`report_property_pnl: { Args: { p_from: string; p_to: string }; Returns: {...}[] }` and
`report_expense_categories: { Args: { p_from: string; p_to: string }; Returns: { account_id: string; property_id: string | null; category_id: string; expense_cents: number; expense_count: number }[] }`.
No new enums.

## Validation / shared modules (backend-dev writes; client-safe — no server imports, type-only `Tables` import)

### `@/lib/validations/expense`
```ts
export type Expense = Tables<"expenses">;
export type ExpenseCategory = Tables<"expense_categories">;

export const PORTFOLIO_WIDE = "portfolio";            // sentinel used by selects/filters for "portfolio-wide / general"
export const PORTFOLIO_WIDE_LABEL = "Portfolio-wide (general)";

export const expenseFormSchema; // fields below
export type ExpenseFormInput = z.input<typeof expenseFormSchema>;
export type ExpenseFormValues = z.output<typeof expenseFormSchema>;
```
`expenseFormSchema` fields (input -> output):
- `property_id?`: `string | null | undefined`; `""`, null, undefined, `"portfolio"` -> `null`; otherwise must be a uuid ("Choose a property") -> string
- `category_id`: uuid ("Choose a category")
- `amount`: positiveCentsSchema("Enter an amount") — dollars in, cents out (action stores `amount_cents`)
- `expense_date`: isoDateSchema("Enter the expense date")
- `vendor?`: optionalTextSchema(200)
- `notes?`: optionalTextSchema(5000)
The receipt file is NOT in this schema.

```ts
export const categoryFormSchema; // { name: string trimmed 1-80 } messages "Category name is required" / "Must be 80 characters or fewer"
export type CategoryFormInput = z.input<typeof categoryFormSchema>;

export type ExpenseFilterInput = { property?: string; category?: string; from?: string; to?: string };
export type ExpenseFilters = { property: string; category: string; from: string | null; to: string | null };
/** Pure. INVALID VALUES ARE DROPPED (never an error): property "all" (default) | "portfolio" | uuid;
 *  category "all" (default) | uuid; from/to valid "YYYY-MM-DD" else null; if both set and from > to, swap. */
export function parseExpenseFilters(input: ExpenseFilterInput | undefined): ExpenseFilters;

export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
export const RECEIPT_ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
export const RECEIPT_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";
/** Client-side pre-check for UX only (server re-validates). Returns an error message or null. */
export function checkReceiptFile(file: { size: number; type: string }): string | null;
// messages: "Choose a file" (size 0), "Receipts must be a PDF, JPG, PNG or WEBP file", "Receipts must be 5 MB or smaller"

export type ExpenseCategoryItem = {
  id: string; name: string; isDefault: boolean; archived: boolean; sortOrder: number;
};
export type ExpenseListItem = Expense & {
  property: { id: string; name: string } | null;  // null = portfolio-wide; "Unknown property" fallback when id set but not found
  category: { id: string; name: string };          // "Unknown category" fallback
  receiptFileName: string | null;                  // last path segment of receipt_path
};
```

### `@/lib/validations/report`
```ts
export type ReportPeriod = {
  kind: "month" | "year";
  value: string;       // "YYYY-MM" or "YYYY"
  from: string;        // "YYYY-MM-DD" first day
  to: string;          // "YYYY-MM-DD" last day (inclusive)
  label: string;       // "January 2027" or "2027"
  prev: string;        // previous period value, same kind
  next: string;        // next period value, same kind
};
/** Pure. Valid "YYYY-MM" (01-12) or "YYYY" (2000-2100); otherwise the CURRENT UTC MONTH derived from todayUtc ("YYYY-MM-DD"). */
export function resolvePeriod(input: string | null | undefined, todayUtc: string): ReportPeriod;

export type CategoryAmount = { categoryId: string; categoryName: string; amountCents: number; count: number }; // sorted amount desc, then name
export type PnlFigures = {
  rentIncomeCents: number; bookingIncomeCents: number; incomeCents: number; expenseCents: number; netCents: number;
};
export type PropertyPnl = PnlFigures & {
  property: { id: string; name: string };
  period: ReportPeriod;
  expensesByCategory: CategoryAmount[];
};
export type PortfolioPropertyRow = PnlFigures & { propertyId: string; propertyName: string };
export type PortfolioReport = {
  period: ReportPeriod;
  properties: PortfolioPropertyRow[];       // name asc; sold properties only if any figure is non-zero
  portfolioWideExpenseCents: number;        // expenses with property_id null
  portfolioWideByCategory: CategoryAmount[];
  expensesByCategory: CategoryAmount[];     // ALL expenses in period (property + portfolio-wide)
  totals: PnlFigures;                       // income = sum of property rows; expenseCents = sum property expenses + portfolioWideExpenseCents; net = income - expense
};
export type IncomeExpenseSummary = {
  month: string;  // "YYYY-MM" current UTC month
  year: string;   // "YYYY"
  thisMonth: { incomeCents: number; expenseCents: number; netCents: number };  // whole current month (incl. portfolio-wide expenses)
  yearToDate: { incomeCents: number; expenseCents: number; netCents: number }; // Jan 1 .. today (UTC), incl. portfolio-wide
};
```

## Server actions (backend-dev writes; `"use server"`; return `ActionResult<T>`; Clerk `auth()` first ("Not signed in");
scope every query with `.eq("account_id", current.data.id)` from `getCurrentAccount()`; inserts set account_id + created_by;
ids validated with `z.uuid()` (invalid id => the "... not found" error); never throw for expected failures; never return raw
DB messages; follow-up queries instead of PostgREST embeds)

### `@/actions/expense-categories`
| action | signature | notes / errors |
|---|---|---|
| listExpenseCategories | `(opts?: { includeArchived?: boolean }) => Promise<ActionResult<ExpenseCategoryItem[]>>` | standard (`account_id is null`) + active account's custom ONLY (filter `.or("account_id.is.null,account_id.eq.<id>")`). Order: standard by sort_order, then custom by name. Archived excluded unless includeArchived |
| createExpenseCategory | `(input: CategoryFormInput) => Promise<ActionResult<ExpenseCategoryItem>>` | members OK. Case-insensitive clash with a standard or this account's custom name, or 23505 -> "A category with this name already exists" + fieldErrors.name; validation -> "Please fix the highlighted fields" |
| setExpenseCategoryArchived | `(id: string, archived: boolean) => Promise<ActionResult<ExpenseCategoryItem>>` | owners only: "Only an account owner can change categories" (role checked first); standard -> "Standard categories can't be changed"; "Category not found" |
| deleteExpenseCategory | `(id: string) => Promise<ActionResult<ExpenseCategoryItem>>` | owners only: "Only an account owner can delete categories"; standard -> "Standard categories can't be deleted"; 23503 -> "This category is used by expenses. Archive it instead."; "Category not found" |
Revalidate: `/expenses`, `/expenses/categories`.

### `@/actions/expenses`
| action | signature | notes / errors |
|---|---|---|
| listExpenses | `(filters?: ExpenseFilterInput) => Promise<ActionResult<ExpenseListItem[]>>` | `parseExpenseFilters`; property "portfolio" -> `property_id is null`; order expense_date desc, created_at desc. Fetch in pages of 1000 with `.range()` (PostgREST max_rows) up to 20000 rows |
| getExpense | `(id: string) => Promise<ActionResult<ExpenseListItem>>` | "Expense not found" |
| createExpense | `(input: ExpenseFormInput) => Promise<ActionResult<Expense>>` | "Please fix the highlighted fields" + fieldErrors; archived category -> fieldErrors.category_id "This category is archived. Choose another one."; category not standard/not this account's -> fieldErrors.category_id "Choose a category from this account." (EX001 maps to the same); 23503 -> "Choose a property and category from this account."; 23514 -> "Please fix the highlighted fields" |
| updateExpense | `(id: string, input: ExpenseFormInput) => Promise<ActionResult<Expense>>` | same as create (archived check only when the category CHANGES) + "Expense not found". Edits audited by trigger |
| deleteExpense | `(id: string) => Promise<ActionResult<Expense>>` | owners only: "Only an account owner can delete expenses" (role checked first; also when RLS filters the delete). After the row is deleted, remove its receipt object (log failures, don't fail the action) |
| uploadReceipt | `(expenseId: string, formData: FormData) => Promise<ActionResult<Expense>>` | field name `"file"`. Errors: "Expense not found"; "Choose a file"; "Receipts must be a PDF, JPG, PNG or WEBP file"; "Receipts must be 5 MB or smaller"; "The file does not look like a valid PDF or image"; "We couldn't upload the receipt. Please try again." Server validation: `instanceof File`, 0 < size <= RECEIPT_MAX_BYTES, `type` in RECEIPT_ALLOWED_TYPES, AND magic-byte sniff matches the declared type (PDF `%PDF-`, JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WEBP `RIFF....WEBP`). Sanitise filename: basename only, `[^A-Za-z0-9._-]` -> `_`, collapse repeats, max 100 chars, extension forced to match the type (`.pdf/.jpg/.png/.webp`), fallback `receipt.<ext>`. Path `${accountId}/${expenseId}/${safeName}`; upload with `{ contentType, upsert: true }`; then update `receipt_path`; if the update fails remove the new object; if an OLD path existed and differs, remove it after success |
| removeReceipt | `(expenseId: string) => Promise<ActionResult<Expense>>` | "Expense not found"; "This expense has no receipt". Set receipt_path null, then remove the object (log failure) |
Revalidate on mutations: `/expenses`, `/expenses/${id}/edit`, `/reports`, `/dashboard`.
Storage access uses the SAME `lib/supabase/server.ts` client (Clerk token) — `supabase.storage.from("receipts")`. Never service role.

### `@/actions/reports`
| action | signature | notes |
|---|---|---|
| getPropertyPnl | `(propertyId: string, period?: string) => Promise<ActionResult<PropertyPnl>>` | "Property not found". `resolvePeriod(period, todayUtc)`; `rpc("report_property_pnl", { p_from, p_to }).eq("account_id", acc).eq("property_id", id)`; categories via `rpc("report_expense_categories", ...).eq("account_id", acc).eq("property_id", id)` + category names follow-up query |
| getPortfolioReport | `(period?: string) => Promise<ActionResult<PortfolioReport>>` | as type comments; portfolio-wide rows = property_id null (filter in JS or `.is("property_id", null)`) |
| getIncomeExpenseSummary | `() => Promise<ActionResult<IncomeExpenseSummary>>` | month = month start..month end; YTD = Jan 1..today |
Invariant (state in api-contract): `totals.netCents === sum(properties.netCents) - portfolioWideExpenseCents`.

### `@/actions/properties` (existing; edit)
- `deleteProperty`: 23503 -> "This property has leases, bookings or expenses. Delete them first."

## Route handlers (backend-dev; `app/api/**/route.ts`, `export const dynamic = "force-dynamic"`, GET only)
All: Clerk `auth()` -> 401 "Not signed in" (text/plain); reuse the actions above (call them as plain async functions)
so RLS + active-account scoping apply; failures -> 400/404 text/plain with the friendly error; `Cache-Control: no-store`.
| route | query | response |
|---|---|---|
| `GET /api/expenses/[id]/receipt` | — | 302 redirect to a signed URL (`createSignedUrl(path, 60)`) for that expense's receipt; 404 "Receipt not found" |
| `GET /api/reports/expenses` | `property`, `category`, `from`, `to` (same as listExpenses filters) | CSV `expenses-<from|all>-to-<to|all>.csv`; columns: Date, Property, Category, Vendor, Amount (USD), Notes, Receipt (Yes/No) |
| `GET /api/reports/pnl` | `propertyId` (required), `period` | CSV `pnl-<property-slug>-<period.value>.csv`; columns: Property, Period, Section, Item, Amount (USD). Rows: Income/Rent, Income/Bookings, Income/Total income, Expenses/<category> per category, Expenses/Total expenses, Net/Net profit |
| `GET /api/reports/portfolio` | `period` | CSV `portfolio-<period.value>.csv`; columns: Section, Name, Rent income (USD), Booking income (USD), Total income (USD), Expenses (USD), Net (USD). Rows: Section "Property" per property; Section "Portfolio-wide" (Name "Portfolio-wide expenses", only Expenses and Net = -expenses filled); Section "Total"; then Section "Expense category" rows (Name = category, Expenses = amount, other money cells empty) |
Headers: `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="..."` (filename ASCII-safe).
Middleware: confirm `middleware.ts` matcher covers `/api/(.*)` so Clerk `auth()` works in route handlers (the standard
Clerk matcher does). Edit middleware.ts ONLY if it does not.

### `@/lib/reports/csv` (backend-dev; pure, no secrets)
```ts
/** A trusted pre-formatted value (our own money/number output) that bypasses the formula guard. */
export type CsvRaw = { raw: string };
export type CsvCell = string | number | CsvRaw | null | undefined;
/** Integer cents -> "1250.50" / "-12.00" using integer math (no float drift). */
export function centsToDecimal(cents: number): string;
/** Convenience: money cell = { raw: centsToDecimal(cents) }. */
export function moneyCell(cents: number): CsvRaw;
/** Formula-injection guard for TEXT: if the string starts with = + - @ TAB(\t) or CR(\r), prefix a single quote ('). */
export function guardCell(value: string): string;
/** RFC 4180 rows. string -> guardCell then quote if it contains , " CR or LF (quotes doubled);
 *  number / CsvRaw -> emitted unguarded (quoted only if needed); null/undefined -> empty.
 *  CRLF line endings; output starts with a UTF-8 BOM "﻿". */
export function toCsv(header: string[], rows: CsvCell[][]): string;
```
Every user-entered string (vendor, notes, property/category names) is a plain `string` cell and therefore guarded.
A negative net `-12.00` is a `moneyCell` and stays numeric in the spreadsheet, while a vendor `=HYPERLINK("x")`
is exported as `'=HYPERLINK(""x"")` inside quotes.

## Upload size limit
Receipt upload is a Server Action receiving FormData. Next.js default server action body limit is 1 MB, so
backend-dev sets in `next.config.ts` (the only change to that file):
```ts
experimental: { serverActions: { bodySizeLimit: "6mb" } }
```

## Pages / UI (frontend-dev; Next 15: `params` and `searchParams` are Promises)
| Route | Content |
|---|---|
| `/expenses` | Filters (GET form or client component updating the URL): property Select (All / Portfolio-wide (general) / each property), category Select (All / each, incl. archived), from + to date inputs; "Apply" + "Clear". Table: date, vendor, category, property ("Portfolio-wide" when null), amount (right aligned, formatCents), receipt link "Receipt" -> `/api/expenses/<id>/receipt` (`target="_blank" rel="noopener noreferrer"`, accessible name includes the file name), Edit link. Footer: count + total of listed amounts. Buttons: "Add expense" (`/expenses/new`), "Export CSV" (plain `<a href="/api/reports/expenses?<current filters>">`), "Manage categories" (`/expenses/categories`). Empty + error states |
| `/expenses/new` | ExpenseForm (create). Optional `?propertyId=` prefill (validate uuid shape) |
| `/expenses/[id]/edit` | ExpenseForm (edit) incl. receipt section: current file name + "View receipt" link, "Replace" (file input) and "Remove receipt" (calls removeReceipt, confirm). "Edited" marker if edited_at. Delete expense button only when role === "owner" (confirm), then redirect to /expenses |
| `/expenses/categories` | Standard categories (read-only, "Standard" badge), custom categories with archive/unarchive + delete (owners only; show action errors verbatim), "Add category" form (all members) |
| `/reports` | `?tab=pnl|portfolio` (default portfolio), `?period=YYYY-MM|YYYY` (default: action resolves current month), `?propertyId=` (P&L tab; default = first non-sold property from listProperties, else first property; none -> message + link to /properties/new). Tabs = links with `aria-current="page"`. Period picker (client component): Month/Year toggle + `<input type="month">` or year number input -> navigates with the new `period`; prev/next links using `period.prev/next`; heading shows `period.label`. P&L tab: property Select, income table (Rent, Bookings, Total income), expenses-by-category table, net (show "Profit"/"Loss" as text, not color alone); "Export CSV" `<a href="/api/reports/pnl?propertyId=..&period=..">`. Portfolio tab: totals (income, expenses, net), per-property table (rent, bookings, income, expenses, net) + "Portfolio-wide expenses" row + Total row, expense breakdown by category with simple CSS bars (div width % of largest; bars `aria-hidden`, amounts as text); "Export CSV" `<a href="/api/reports/portfolio?period=..">` |
| `/dashboard` | add `getIncomeExpenseSummary()` to the Promise.all -> "Income vs expenses" card (`components/dashboard/income-expense-card.tsx`): this month and year-to-date rows (income, expenses, net) + simple CSS bars; link "View reports" -> /reports. Keep existing cards |
| nav | add "Expenses" -> `/expenses` and "Reports" -> `/reports` (before "Account") |

ExpenseForm requirements: RHF + zodResolver(expenseFormSchema) like booking-payment-form; submit RAW values (`getValues()`)
to `createExpense`/`updateExpense` (passed as props from the server page); property Select items = PORTFOLIO_WIDE first
(label PORTFOLIO_WIDE_LABEL) + properties; category Select = non-archived categories (+ the current one in edit mode even
if archived); inline "Add new category" (small text input + button calling the `createExpenseCategory` prop; on success add
to items and select it; show error verbatim); receipt `<input type="file" accept={RECEIPT_ACCEPT}>` outside RHF, pre-checked
with `checkReceiptFile`. Flow: save expense -> if a file was chosen, `const fd = new FormData(); fd.append("file", file);
await uploadReceipt(expense.id, fd)`; if upload fails, toast "Expense saved, but the receipt was not uploaded: <error>"
and navigate to `/expenses/<id>/edit`; else navigate to `/expenses`. Map server fieldErrors to fields; show errors verbatim.
