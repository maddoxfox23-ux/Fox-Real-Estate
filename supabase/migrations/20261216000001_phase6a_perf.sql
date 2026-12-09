-- Phase 6A batch 1: additive performance indexes (finding F15).
-- Indexes only: no data changes, no drops, no policy or function changes. Safe to re-run (idempotent).
-- Paste into the Supabase SQL Editor. Revert (each independent):
--   drop index if exists public.bookings_account_status_checkin_idx;
--   drop index if exists public.rent_payments_lease_paid_on_idx;
--   drop index if exists public.expenses_property_date_idx;
-- Depends on Phase 2 (rent_payments), Phase 3 (bookings), Phase 4 (expenses).

-- Serves: bookings list and summary queries that filter one account by status and a check_in /
-- check_out date window (listBookings, getBookingSummary upcoming bookings).
-- Existing bookings indexes are (account_id) and (property_id, check_in); neither covers status.
create index if not exists bookings_account_status_checkin_idx
  on public.bookings (account_id, status, check_in);

-- Serves: report_property_pnl(), which sums rent_payments for a lease where paid_on is between
-- p_from and p_to. Existing rent_payments indexes are (account_id) and (lease_id, period_month);
-- neither has paid_on.
create index if not exists rent_payments_lease_paid_on_idx
  on public.rent_payments (lease_id, paid_on);

-- Serves: report_property_pnl() and expense lists, which filter expenses by property_id and an
-- expense_date range. Existing expenses indexes are (account_id), (account_id, expense_date) and
-- (property_id); none combines property_id with expense_date.
create index if not exists expenses_property_date_idx
  on public.expenses (property_id, expense_date);
