begin;
select plan(83);

-- Fixtures (as postgres, bypassing RLS)
insert into public.accounts (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Account A', 'user_a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Account B', 'user_b');
-- Plan tiers: this file is not about plan limits, so its accounts get everything (rolled back at the end).
insert into public.account_subscriptions (account_id, plan, status, comped)
  select id, 'portfolio', 'active', true from public.accounts on conflict (account_id) do nothing;
insert into public.accounts_memberships (account_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_a', 'owner'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'user_b', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_m', 'member');
insert into public.properties (id, account_id, name, address_line1, city, state, postal_code, property_type, created_by) values
  ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'P1 long', '1 A St', 'Austin', 'TX', '78701', 'long_term_rental', 'user_a'),
  ('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'P2 short', '2 A St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a'),
  ('aaaaaaaa-1111-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'P3 idle', '3 A St', 'Austin', 'TX', '78701', 'personal_holding', 'user_a'),
  ('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'PB short', '1 B St', 'Dallas', 'TX', '75201', 'short_term_rental', 'user_b');
insert into public.tenants (id, account_id, full_name, created_by) values
  ('aaaaaaaa-2222-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Tenant A', 'user_a');
insert into public.leases (id, account_id, property_id, primary_tenant_id, start_date, monthly_rent_cents, due_day, status, created_by) values
  ('aaaaaaaa-2222-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-2222-0000-0000-000000000001', '2026-01-01', 150000, 1, 'active', 'user_a');
insert into public.rent_payments (account_id, lease_id, amount_cents, paid_on, period_month, method, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-2222-0000-0000-000000000002', 150000, '2027-01-05', '2027-01-01', 'transfer', 'user_a');
insert into public.bookings (id, account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by) values
  ('aaaaaaaa-3333-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002', 'Guest A', '2027-01-10', '2027-01-15', 10000, 50000, 'user_a');
insert into public.booking_payments (account_id, booking_id, amount_cents, paid_on, kind, method, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 20000, '2027-01-02', 'deposit', 'cash', 'user_a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 30000, '2027-01-10', 'payment', 'cash', 'user_a'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 5000, '2027-01-20', 'refund', 'cash', 'user_a');
insert into public.expense_categories (id, account_id, name, created_by) values
  ('aaaaaaaa-7777-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'A custom unused', 'user_a'),
  ('aaaaaaaa-7777-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'A custom used', 'user_a'),
  ('bbbbbbbb-7777-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'B custom', 'user_b');
insert into public.expenses (id, account_id, property_id, category_id, amount_cents, expense_date, created_by) values
  ('aaaaaaaa-6666-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', (select id from public.expense_categories where account_id is null and name = 'Repairs & maintenance'), 12000, '2027-01-10', 'user_a'),
  ('aaaaaaaa-6666-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002', (select id from public.expense_categories where account_id is null and name = 'Cleaning'), 8000, '2027-01-12', 'user_a'),
  ('aaaaaaaa-6666-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', null, (select id from public.expense_categories where account_id is null and name = 'Insurance'), 30000, '2027-01-15', 'user_a'),
  ('aaaaaaaa-6666-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', (select id from public.expense_categories where account_id is null and name = 'Repairs & maintenance'), 5000, '2027-02-03', 'user_a'),
  ('aaaaaaaa-6666-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-7777-0000-0000-000000000002', 1000, '2026-03-01', 'user_a'),
  ('bbbbbbbb-6666-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-7777-0000-0000-000000000001', 7000, '2027-01-11', 'user_b');
insert into public.expense_audit (id, account_id, expense_id, action, old_row, changed_by) values
  ('bbbbbbbb-8888-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-6666-0000-0000-000000000001', 'update', '{}'::jsonb, 'user_b');
insert into storage.objects (bucket_id, name) values
  ('receipts', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-6666-0000-0000-000000000001/seed.pdf'),
  ('receipts', 'bbbbbbbb-0000-0000-0000-000000000002/bbbbbbbb-6666-0000-0000-000000000001/seed.pdf');

-- user_a (owner of A) ---------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';

-- standard categories (6)
select is((select count(*)::int from public.expense_categories where account_id is null), 10, 'user_a sees the 10 standard categories');
select is((select name from public.expense_categories where account_id is null order by sort_order desc limit 1), 'Other', 'Other is the last standard category');
with u as (update public.expense_categories set name = 'Hacked' where account_id is null returning 1) select is(count(*)::int, 0, 'owner cannot update standard categories') from u;
with d as (delete from public.expense_categories where account_id is null returning 1) select is(count(*)::int, 0, 'owner cannot delete standard categories') from d;
select throws_ok(
  $$insert into public.expense_categories (account_id, name, created_by) values (null, 'Global evil', 'user_a')$$,
  '42501', null, 'user_a cannot insert a standard category');
select throws_ok(
  $$insert into public.expense_categories (account_id, name, created_by) values ('bbbbbbbb-0000-0000-0000-000000000002', 'Evil', 'user_a')$$,
  '42501', null, 'user_a cannot insert a category into B');

-- cross-account reads (4)
select is((select count(*)::int from public.expense_categories where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'user_a sees no B custom categories');
select is((select count(*)::int from public.expenses where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'user_a sees no B expenses');
select is((select count(*)::int from public.expense_audit where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'user_a sees no B audit rows');
select is((select count(*)::int from public.expense_categories where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 2, 'user_a sees own custom categories');

-- cross-account writes (6)
select throws_ok(
  $$insert into public.expenses (account_id, property_id, category_id, amount_cents, expense_date, created_by)
    values ('bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-7777-0000-0000-000000000001', 1000, '2027-03-01', 'user_a')$$,
  '42501', null, 'user_a cannot insert an expense into B');
with u as (update public.expenses set vendor = 'hacked' where id = 'bbbbbbbb-6666-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'user_a cannot update B expense') from u;
with d as (delete from public.expenses where id = 'bbbbbbbb-6666-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'user_a cannot delete B expense') from d;
with u as (update public.expense_categories set name = 'Hacked' where id = 'bbbbbbbb-7777-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'user_a cannot update B category') from u;
with d as (delete from public.expense_categories where id = 'bbbbbbbb-7777-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'user_a cannot delete B category') from d;
select throws_ok(
  $$insert into public.expense_audit (account_id, expense_id, action, old_row)
    values ('aaaaaaaa-0000-0000-0000-000000000001', gen_random_uuid(), 'update', '{}'::jsonb)$$,
  '42501', null, 'nobody can insert audit rows directly');

-- audit immutability (2)
select throws_ok($$update public.expense_audit set changed_by = 'x'$$, '42501', null, 'audit rows cannot be updated');
select throws_ok($$delete from public.expense_audit$$, '42501', null, 'audit rows cannot be deleted');

-- composite FK / category scope / checks (6)
select throws_ok(
  $$insert into public.expenses (account_id, property_id, category_id, amount_cents, expense_date, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-1111-0000-0000-000000000001', (select id from public.expense_categories where account_id is null and name = 'Other'), 1000, '2027-03-01', 'user_a')$$,
  '23503', null, 'expense in A cannot point at B property');
select throws_ok(
  $$insert into public.expenses (account_id, property_id, category_id, amount_cents, expense_date, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'bbbbbbbb-7777-0000-0000-000000000001', 1000, '2027-03-01', 'user_a')$$,
  'EX001', null, 'expense in A cannot use B custom category');
select lives_ok(
  $$insert into public.expenses (account_id, property_id, category_id, amount_cents, expense_date, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', null, (select id from public.expense_categories where account_id is null and name = 'Other'), 2500, '2026-06-01', 'user_a')$$,
  'portfolio-wide expense (null property) is accepted');
select throws_ok(
  $$insert into public.expenses (account_id, property_id, category_id, amount_cents, expense_date, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', null, (select id from public.expense_categories where account_id is null and name = 'Other'), 0, '2026-06-01', 'user_a')$$,
  '23514', null, 'amount must be positive');
select throws_ok(
  $$insert into public.expenses (account_id, property_id, category_id, amount_cents, expense_date, receipt_path, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', null, (select id from public.expense_categories where account_id is null and name = 'Other'), 100, '2026-06-01', 'bbbbbbbb-0000-0000-0000-000000000002/x/receipt.pdf', 'user_a')$$,
  '23514', null, 'receipt_path outside <account_id>/<id>/ is rejected');
select lives_ok(
  $$insert into public.expenses (id, account_id, property_id, category_id, amount_cents, expense_date, receipt_path, created_by)
    values ('aaaaaaaa-6666-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001', null, (select id from public.expense_categories where account_id is null and name = 'Other'), 100, '2026-06-02',
            'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-6666-0000-0000-000000000009/receipt.pdf', 'user_a')$$,
  'receipt_path inside <account_id>/<id>/ is accepted');

-- report worked example (A) (17)
select is((select rent_income_cents from public.report_property_pnl('2027-01-01', '2027-01-31') where property_id = 'aaaaaaaa-1111-0000-0000-000000000001'), 150000::bigint, 'Jan P1 rent income');
select is((select booking_income_cents from public.report_property_pnl('2027-01-01', '2027-01-31') where property_id = 'aaaaaaaa-1111-0000-0000-000000000001'), 0::bigint, 'Jan P1 booking income');
select is((select income_cents from public.report_property_pnl('2027-01-01', '2027-01-31') where property_id = 'aaaaaaaa-1111-0000-0000-000000000001'), 150000::bigint, 'Jan P1 income');
select is((select expense_cents from public.report_property_pnl('2027-01-01', '2027-01-31') where property_id = 'aaaaaaaa-1111-0000-0000-000000000001'), 12000::bigint, 'Jan P1 expenses');
select is((select net_cents from public.report_property_pnl('2027-01-01', '2027-01-31') where property_id = 'aaaaaaaa-1111-0000-0000-000000000001'), 138000::bigint, 'Jan P1 net');
select is((select rent_income_cents from public.report_property_pnl('2027-01-01', '2027-01-31') where property_id = 'aaaaaaaa-1111-0000-0000-000000000002'), 0::bigint, 'Jan P2 rent income');
select is((select booking_income_cents from public.report_property_pnl('2027-01-01', '2027-01-31') where property_id = 'aaaaaaaa-1111-0000-0000-000000000002'), 45000::bigint, 'Jan P2 booking income (deposit + payment - refund)');
select is((select expense_cents from public.report_property_pnl('2027-01-01', '2027-01-31') where property_id = 'aaaaaaaa-1111-0000-0000-000000000002'), 8000::bigint, 'Jan P2 expenses');
select is((select net_cents from public.report_property_pnl('2027-01-01', '2027-01-31') where property_id = 'aaaaaaaa-1111-0000-0000-000000000002'), 37000::bigint, 'Jan P2 net');
select is((select count(*)::int from public.report_expense_categories('2027-01-01', '2027-01-31')), 3, 'Jan has 3 category rows');
select is((select expense_cents from public.report_expense_categories('2027-01-01', '2027-01-31') where property_id is null), 30000::bigint, 'Jan portfolio-wide Insurance amount');
select is((select expense_count from public.report_expense_categories('2027-01-01', '2027-01-31') where property_id is null), 1, 'Jan portfolio-wide Insurance count');
select is((select sum(income_cents)::bigint from public.report_property_pnl('2027-01-01', '2027-01-31')), 195000::bigint, 'Jan portfolio income');
select is((select sum(expense_cents)::bigint from public.report_expense_categories('2027-01-01', '2027-01-31')), 50000::bigint, 'Jan portfolio expenses (incl. portfolio-wide)');
select is((select sum(net_cents)::bigint from public.report_property_pnl('2027-01-01', '2027-01-31'))
        - (select sum(expense_cents)::bigint from public.report_expense_categories('2027-01-01', '2027-01-31') where property_id is null), 145000::bigint, 'Jan portfolio net');
select is((select expense_cents from public.report_property_pnl('2027-01-01', '2027-12-31') where property_id = 'aaaaaaaa-1111-0000-0000-000000000001'), 17000::bigint, 'Year P1 expenses');
select is((select net_cents from public.report_property_pnl('2027-01-01', '2027-12-31') where property_id = 'aaaaaaaa-1111-0000-0000-000000000001'), 133000::bigint, 'Year P1 net');

-- report extras (4)
select is((select sum(net_cents)::bigint from public.report_property_pnl('2027-01-01', '2027-12-31'))
        - (select sum(expense_cents)::bigint from public.report_expense_categories('2027-01-01', '2027-12-31') where property_id is null), 140000::bigint, 'Year portfolio net');
select is((select net_cents from public.report_property_pnl('2027-01-01', '2027-01-31') where property_id = 'aaaaaaaa-1111-0000-0000-000000000003'), 0::bigint, 'property with no activity still has a zero row');
select is((select count(*)::int from public.report_property_pnl('2027-01-01', '2027-01-31') where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'pnl hides B properties from A');
select is((select count(*)::int from public.report_expense_categories('2027-01-01', '2027-01-31') where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'category report hides B rows from A');

-- storage: bucket and policies (7)
-- storage.buckets is not visible to the authenticated role, so read it as the privileged session role.
reset role;
select is((select public from storage.buckets where id = 'receipts'), false, 'receipts bucket is private');
select is((select file_size_limit from storage.buckets where id = 'receipts'), 5242880::bigint, 'receipts bucket size limit is 5 MB');
select is((select array(select unnest(allowed_mime_types) order by 1) from storage.buckets where id = 'receipts'),
          array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']::text[], 'receipts bucket mime types');
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'receipts_select_members'), 1, 'policy receipts_select_members exists');
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'receipts_insert_members'), 1, 'policy receipts_insert_members exists');
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'receipts_update_members'), 1, 'policy receipts_update_members exists');
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'receipts_delete_members'), 1, 'policy receipts_delete_members exists');

-- storage objects as user_a (5)
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values ('receipts', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-6666-0000-0000-000000000002/x.pdf')$$,
  'user_a can upload to own account/expense path');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('receipts', 'bbbbbbbb-0000-0000-0000-000000000002/bbbbbbbb-6666-0000-0000-000000000001/x.pdf')$$,
  '42501', null, 'user_a cannot upload into account B path');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('receipts', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-6666-0000-0000-0000000000ff/x.pdf')$$,
  '42501', null, 'user_a cannot upload for a nonexistent expense');
select is((select count(*)::int from storage.objects where bucket_id = 'receipts' and name like 'aaaaaaaa-0000-0000-0000-000000000001/%'), 2, 'user_a sees own receipt objects');
select is((select count(*)::int from storage.objects where bucket_id = 'receipts' and name like 'bbbbbbbb-0000-0000-0000-000000000002/%'), 0, 'user_a sees no B receipt objects');

-- user_m (member of A) ------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_m","role":"authenticated"}';

-- member writes (11)
select lives_ok(
  $$insert into public.expenses (id, account_id, property_id, category_id, amount_cents, expense_date, created_by)
    values ('aaaaaaaa-6666-0000-0000-000000000008', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', (select id from public.expense_categories where account_id is null and name = 'Supplies'), 4000, '2026-07-01', 'user_m')$$,
  'member can insert expense');
with u as (update public.expenses set amount_cents = 4500 where id = 'aaaaaaaa-6666-0000-0000-000000000008' returning 1) select is(count(*)::int, 1, 'member can update expense') from u;
select is((select edited_at is not null from public.expenses where id = 'aaaaaaaa-6666-0000-0000-000000000008'), true, 'update sets edited_at');
select is((select edited_by from public.expenses where id = 'aaaaaaaa-6666-0000-0000-000000000008'), 'user_m', 'update sets edited_by');
select is((select count(*)::int from public.expense_audit where expense_id = 'aaaaaaaa-6666-0000-0000-000000000008' and action = 'update'), 1, 'update wrote an audit row');
select is((select (old_row ->> 'amount_cents')::bigint from public.expense_audit where expense_id = 'aaaaaaaa-6666-0000-0000-000000000008' and action = 'update'), 4000::bigint, 'audit holds the old amount');
with d as (delete from public.expenses where id = 'aaaaaaaa-6666-0000-0000-000000000008' returning 1) select is(count(*)::int, 0, 'member cannot delete expense') from d;
select lives_ok(
  $$insert into public.expense_categories (id, account_id, name, created_by)
    values ('aaaaaaaa-7777-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'Member category', 'user_m')$$,
  'member can create a custom category');
with u as (update public.expense_categories set name = 'Renamed' where id = 'aaaaaaaa-7777-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'member cannot update a custom category') from u;
with d as (delete from public.expense_categories where id = 'aaaaaaaa-7777-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'member cannot delete a custom category') from d;
select is((select count(*)::int from public.expense_categories where account_id is null), 10, 'member sees the standard categories');

-- user_a (owner) deletes (7)
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';

with d as (delete from public.expenses where id = 'aaaaaaaa-6666-0000-0000-000000000008' returning 1) select is(count(*)::int, 1, 'owner can delete expense') from d;
select is((select count(*)::int from public.expense_audit where expense_id = 'aaaaaaaa-6666-0000-0000-000000000008' and action = 'delete'), 1, 'delete wrote an audit row');
with u as (update public.expense_categories set name = 'Renamed' where id = 'aaaaaaaa-7777-0000-0000-000000000001' returning 1) select is(count(*)::int, 1, 'owner can update a custom category') from u;
with d as (delete from public.expense_categories where id = 'aaaaaaaa-7777-0000-0000-000000000001' returning 1) select is(count(*)::int, 1, 'owner can delete an unused custom category') from d;
select throws_ok(
  $$delete from public.expense_categories where id = 'aaaaaaaa-7777-0000-0000-000000000002'$$,
  '23503', null, 'deleting a used custom category is rejected');
select throws_ok(
  $$delete from public.properties where id = 'aaaaaaaa-1111-0000-0000-000000000001'$$,
  '23503', null, 'deleting a property with expenses is rejected');
select is((select count(*)::int from public.expenses where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 7, 'owner sees all A expenses');

-- user_b (owner of B) ---------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';

-- (7)
select is((select count(*)::int from public.expense_categories where account_id is null), 10, 'user_b sees the 10 standard categories');
select is((select count(*)::int from public.expense_categories where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 0, 'user_b sees no A custom categories');
select is((select count(*)::int from public.expenses where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 0, 'user_b sees no A expenses');
select is((select count(*)::int from public.expense_audit where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 0, 'user_b sees no A audit rows');
select is((select count(*)::int from storage.objects where bucket_id = 'receipts' and name like 'aaaaaaaa-0000-0000-0000-000000000001/%'), 0, 'user_b sees no A receipt objects');
select is((select count(*)::int from storage.objects where bucket_id = 'receipts' and name like 'bbbbbbbb-0000-0000-0000-000000000002/%'), 1, 'user_b sees own receipt object');
select is((select count(*)::int from public.report_property_pnl('2027-01-01', '2027-01-31') where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 0, 'user_b sees no A report rows');

-- TRUNCATE privilege revoked from client roles (1)
select throws_ok($$truncate public.properties$$, '42501', null, 'authenticated cannot truncate tables');

select * from finish();
rollback;
