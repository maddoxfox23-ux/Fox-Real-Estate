# Phase 4 — Expenses & Reports

## Goal
Account members can log expenses (optionally with a receipt file), then see profit & loss per property, a portfolio summary, a dashboard income-vs-expenses view, and export reports to CSV.

## Decisions (from user)
- Expense fields: amount, date, category, vendor, property (or "portfolio-wide / general"), notes, optional receipt file.
- Categories: a standard set plus the ability to add custom categories as they come up. Standard set: Repairs & maintenance, Utilities, Property taxes, Insurance, Mortgage/interest, HOA fees, Property management, Cleaning, Supplies, Other.
- Reports: profit & loss per property (by month or year), portfolio summary (totals + expense breakdown by category), CSV export, dashboard income vs expenses (this month and year-to-date).
- All account members can view and edit. Single currency (USD). Money in whole cents (forms take dollars, convert once on the server; reuse lib/validations/money.ts and formatCents).

## Scope (in)
1. **Expense categories**: standard defaults available to every account (read-only, cannot be deleted) + custom per-account categories (owners and members can add; only owners can delete a custom category, and only if unused — otherwise archive/hide it).
2. **Expenses**: account_id, property_id (nullable = portfolio-wide), category_id, amount_cents (> 0), expense_date, vendor, notes, receipt_path (nullable). Edit allowed; delete owner-only; changes audited like rent/booking payments (audit table).
3. **Receipts**: upload one file per expense (PDF/JPG/PNG/WEBP, max 5 MB) to a PRIVATE Supabase Storage bucket `receipts`, path `<account_id>/<expense_id>/<filename>`. Storage RLS policies (in the migration SQL on storage.objects) restrict read/write/delete to members of that account using `private.user_account_ids()` and the path's first segment. Viewing uses short-lived signed URLs created server-side. Upload goes through a server action (FormData) with the user's Clerk-token Supabase client; validate type and size server-side. Removing/replacing a receipt deletes the old object.
4. **Income (cash basis)**: rent_payments by paid_date + booking_payments (deposit/payment minus refunds) by paid date, attributed to the lease's/booking's property. Expenses by expense_date.
5. **Reports** (SQL functions respecting RLS; account-scoped):
   - P&L per property for a period (month or year): income by source (rent, bookings), expenses by category, net.
   - Portfolio summary for a period: totals, per-property net table, expense breakdown by category, portfolio-wide (property-less) expenses shown separately.
   - Dashboard: this-month and year-to-date income, expenses, net.
6. **CSV export**: download for P&L and portfolio summary and the raw expense list (date range filter). Generated server-side via a route handler (GET) that authenticates with Clerk and reads through RLS; proper CSV escaping and a guard against spreadsheet formula injection (prefix cells starting with = + - @ with a single quote).
7. **Screens**: Expenses list (filters: property, category, date range) + add/edit expense (with receipt upload and category "add new"), Reports page (period picker, property picker, P&L and portfolio tabs, export buttons), dashboard "Income vs expenses" card, nav links "Expenses" and "Reports".

## Scope (out — later)
Bank imports, recurring expenses, budgets, tax forms, multi-currency, accrual accounting, charts library (use simple tables/CSS bars).

## Rules
- Every new table: account_id, RLS via `private.user_account_ids()`, composite FK (property_id, account_id) so an expense can't reference another account's property; pgTAP isolation tests including storage path isolation where testable.
- New idempotent migration only: `supabase/migrations/<timestamp>_phase4_expenses_reports.sql` (do not edit applied migrations 20261207000001, 20261208000001, 20261209000001, 20261210000001); hand-update `src/types/supabase.ts`. The migration also creates the `receipts` bucket (private, 5 MB limit, allowed mime types) and its storage policies — idempotently.
- No new libraries. No service-role key anywhere. Never read/write .env* files.
- Server-side double-conversion pitfall: dollars → cents exactly once, on the server.
- Active-account cookie scopes everything; reuse getCurrentAccount.

## Agent tasks
- **database-dev**: migration (categories, expenses, audit, bucket + storage policies, report functions), pgTAP tests, types.
- **backend-dev**: Zod schemas, server actions (categories, expenses, receipt upload/remove/signed URL), report queries, CSV route handler(s), update api-contract.md.
- **frontend-dev**: screens above, nav, dashboard card, accessible forms and tables.
- **step-checker**: standard checks + isolation + CSV injection guard + storage policy review + upload validation.

## Acceptance
- `npx tsc --noEmit`, `npm run lint`, `npm run build` pass (lead runs).
- $ entered once converts correctly. A receipt uploads, shows via signed link, and cannot be reached by another account.
- P&L for a property equals rent + booking income minus expenses for the period; portfolio summary totals match the sum of properties plus portfolio-wide expenses.
- CSV opens in a spreadsheet with correct columns and no formula execution.
