begin;
select plan(49);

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
  ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'A1 long', '1 A St', 'Austin', 'TX', '78701', 'long_term_rental', 'user_a'),
  ('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'A2 long', '2 A St', 'Austin', 'TX', '78701', 'long_term_rental', 'user_a'),
  ('aaaaaaaa-1111-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'A3 short', '3 A St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a'),
  ('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'B1 long', '1 B St', 'Dallas', 'TX', '75201', 'long_term_rental', 'user_b');
insert into public.tenants (id, account_id, full_name, created_by) values
  ('aaaaaaaa-2222-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Tenant A', 'user_a'),
  ('bbbbbbbb-2222-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'Tenant B', 'user_b');
insert into public.leases (id, account_id, property_id, primary_tenant_id, start_date, end_date, monthly_rent_cents, due_day, status, created_by) values
  ('aaaaaaaa-3333-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-2222-0000-0000-000000000001', '2026-10-01', null, 100000, 5, 'active', 'user_a'),
  ('bbbbbbbb-3333-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-2222-0000-0000-000000000001', '2026-10-01', null, 200000, 1, 'active', 'user_b');
insert into public.rent_payments (id, account_id, lease_id, amount_cents, paid_on, period_month, method, created_by) values
  ('aaaaaaaa-4444-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 100000, '2026-10-03', '2026-10-01', 'transfer', 'user_a'),
  ('aaaaaaaa-4444-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 100000, '2026-11-03', '2026-11-01', 'transfer', 'user_a'),
  ('bbbbbbbb-4444-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-3333-0000-0000-000000000001', 200000, '2026-10-01', '2026-10-01', 'cash', 'user_b');
insert into public.rent_payment_audit (id, account_id, payment_id, lease_id, action, old_row, changed_by) values
  ('bbbbbbbb-5555-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-4444-0000-0000-000000000001', 'bbbbbbbb-3333-0000-0000-000000000001', 'update', '{}'::jsonb, 'user_b');

-- user_a (owner of A) ---------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';

-- cross-account reads (4)
select is((select count(*)::int from public.tenants where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'user_a sees no B tenants');
select is((select count(*)::int from public.leases where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'user_a sees no B leases');
select is((select count(*)::int from public.rent_payments where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'user_a sees no B payments');
select is((select count(*)::int from public.rent_payment_audit where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'user_a sees no B audit rows');

-- cross-account inserts (4)
select throws_ok(
  $$insert into public.tenants (account_id, full_name, created_by) values ('bbbbbbbb-0000-0000-0000-000000000002', 'Evil', 'user_a')$$,
  '42501', null, 'user_a cannot insert tenant into B');
select throws_ok(
  $$insert into public.leases (account_id, property_id, primary_tenant_id, start_date, monthly_rent_cents, due_day, created_by)
    values ('bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-2222-0000-0000-000000000001', '2030-01-01', 1000, 1, 'user_a')$$,
  '42501', null, 'user_a cannot insert lease into B');
select throws_ok(
  $$insert into public.rent_payments (account_id, lease_id, amount_cents, paid_on, period_month, method, created_by)
    values ('bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-3333-0000-0000-000000000001', 1000, '2026-12-01', '2026-12-01', 'cash', 'user_a')$$,
  '42501', null, 'user_a cannot insert payment into B');
select throws_ok(
  $$insert into public.rent_payment_audit (account_id, payment_id, lease_id, action, old_row)
    values ('aaaaaaaa-0000-0000-0000-000000000001', gen_random_uuid(), gen_random_uuid(), 'update', '{}'::jsonb)$$,
  '42501', null, 'nobody can insert audit rows directly');

-- cross-account updates / deletes (6 + 2)
with u as (update public.tenants set full_name = 'hacked' where id = 'bbbbbbbb-2222-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'user_a cannot update B tenant') from u;
with d as (delete from public.tenants where id = 'bbbbbbbb-2222-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'user_a cannot delete B tenant') from d;
with u as (update public.leases set notes = 'hacked' where id = 'bbbbbbbb-3333-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'user_a cannot update B lease') from u;
with d as (delete from public.leases where id = 'bbbbbbbb-3333-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'user_a cannot delete B lease') from d;
with u as (update public.rent_payments set note = 'hacked' where id = 'bbbbbbbb-4444-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'user_a cannot update B payment') from u;
with d as (delete from public.rent_payments where id = 'bbbbbbbb-4444-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'user_a cannot delete B payment') from d;
select throws_ok($$update public.rent_payment_audit set changed_by = 'x'$$, '42501', null, 'audit rows cannot be updated');
select throws_ok($$delete from public.rent_payment_audit$$, '42501', null, 'audit rows cannot be deleted');

-- composite FKs (2)
select throws_ok(
  -- finite past range ending before B's lease (2026-10-01) so leases_no_overlap cannot fire first
  $$insert into public.leases (account_id, property_id, primary_tenant_id, start_date, end_date, monthly_rent_cents, due_day, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-1111-0000-0000-000000000001', 'aaaaaaaa-2222-0000-0000-000000000001', '2020-01-01', '2020-12-31', 1000, 1, 'user_a')$$,
  '23503', null, 'lease in A cannot point at B property');
select throws_ok(
  $$insert into public.leases (account_id, property_id, primary_tenant_id, start_date, monthly_rent_cents, due_day, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002', 'bbbbbbbb-2222-0000-0000-000000000001', '2030-01-01', 1000, 1, 'user_a')$$,
  '23503', null, 'lease in A cannot point at B tenant');

-- overlap constraint (5)
select throws_ok(
  $$insert into public.leases (account_id, property_id, primary_tenant_id, start_date, end_date, monthly_rent_cents, due_day, status, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-2222-0000-0000-000000000001', '2027-01-01', '2027-01-31', 1000, 1, 'upcoming', 'user_a')$$,
  '23P01', null, 'overlap with open-ended active lease is rejected');
select lives_ok(
  $$insert into public.leases (account_id, property_id, primary_tenant_id, start_date, end_date, monthly_rent_cents, due_day, status, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-2222-0000-0000-000000000001', '2027-01-01', '2027-01-31', 1000, 1, 'ended', 'user_a')$$,
  'an ended lease may overlap');
select lives_ok(
  $$insert into public.leases (id, account_id, property_id, primary_tenant_id, start_date, end_date, monthly_rent_cents, due_day, status, created_by)
    values ('aaaaaaaa-3333-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-2222-0000-0000-000000000001', '2026-01-01', '2026-06-30', 50000, 1, 'active', 'user_a')$$,
  'first lease on A2 is accepted');
select throws_ok(
  $$insert into public.leases (account_id, property_id, primary_tenant_id, start_date, end_date, monthly_rent_cents, due_day, status, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-2222-0000-0000-000000000001', '2026-06-30', '2026-08-01', 50000, 1, 'upcoming', 'user_a')$$,
  '23P01', null, 'bounded overlap (inclusive end) is rejected');
select lives_ok(
  $$insert into public.leases (account_id, property_id, primary_tenant_id, start_date, end_date, monthly_rent_cents, due_day, status, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-2222-0000-0000-000000000001', '2026-07-01', '2026-08-01', 50000, 1, 'upcoming', 'user_a')$$,
  'adjacent lease is accepted');

-- property type rule (1)
select throws_ok(
  $$insert into public.leases (account_id, property_id, primary_tenant_id, start_date, monthly_rent_cents, due_day, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000003', 'aaaaaaaa-2222-0000-0000-000000000001', '2026-01-01', 1000, 1, 'user_a')$$,
  'LS001', null, 'lease on non long-term property is rejected');

-- payment checks (3)
select throws_ok(
  $$insert into public.rent_payments (account_id, lease_id, amount_cents, paid_on, period_month, method, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 1000, '2026-12-01', '2026-12-15', 'cash', 'user_a')$$,
  '23514', null, 'period_month must be first of month');
select throws_ok(
  $$insert into public.rent_payments (account_id, lease_id, amount_cents, paid_on, period_month, method, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 0, '2026-12-01', '2026-12-01', 'cash', 'user_a')$$,
  '23514', null, 'amount must be positive');
select lives_ok(
  $$insert into public.rent_payments (id, account_id, lease_id, amount_cents, paid_on, period_month, method, created_by)
    values ('aaaaaaaa-4444-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000002', 50000, '2026-02-01', '2026-02-01', 'cash', 'user_a')$$,
  'valid payment is accepted');

-- lease_balances (9)
select is((select rent_due_this_month_cents from public.lease_balances('2026-12-10') where lease_id = 'aaaaaaaa-3333-0000-0000-000000000001'), 100000::bigint, 'rent due this month');
select is((select paid_this_month_cents from public.lease_balances('2026-12-10') where lease_id = 'aaaaaaaa-3333-0000-0000-000000000001'), 0::bigint, 'paid this month');
select is((select outstanding_cents from public.lease_balances('2026-12-10') where lease_id = 'aaaaaaaa-3333-0000-0000-000000000001'), 100000::bigint, 'outstanding');
select is((select past_due_cents from public.lease_balances('2026-12-10') where lease_id = 'aaaaaaaa-3333-0000-0000-000000000001'), 100000::bigint, 'past due after due day');
select is((select is_overdue from public.lease_balances('2026-12-10') where lease_id = 'aaaaaaaa-3333-0000-0000-000000000001'), true, 'overdue after due day');
select is((select past_due_cents from public.lease_balances('2026-12-03') where lease_id = 'aaaaaaaa-3333-0000-0000-000000000001'), 0::bigint, 'nothing past due before due day');
select is((select is_overdue from public.lease_balances('2026-12-03') where lease_id = 'aaaaaaaa-3333-0000-0000-000000000001'), false, 'not overdue before due day');
select is((select next_due_date from public.lease_balances('2026-12-03') where lease_id = 'aaaaaaaa-3333-0000-0000-000000000001'), '2026-12-05'::date, 'next due date');
select is((select count(*)::int from public.lease_balances('2026-12-10') where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'balances hide B leases');

-- user_m (member of A) ------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_m","role":"authenticated"}';

-- member insert/update (2), edited marker (2), audit (3)
select lives_ok(
  $$insert into public.rent_payments (id, account_id, lease_id, amount_cents, paid_on, period_month, method, created_by)
    values ('aaaaaaaa-4444-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 100000, '2026-12-04', '2026-12-01', 'check', 'user_m')$$,
  'member can insert payment');
with u as (update public.rent_payments set amount_cents = 90000 where id = 'aaaaaaaa-4444-0000-0000-000000000001' returning 1) select is(count(*)::int, 1, 'member can update payment') from u;
select is((select edited_at is not null from public.rent_payments where id = 'aaaaaaaa-4444-0000-0000-000000000001'), true, 'update sets edited_at');
select is((select edited_by from public.rent_payments where id = 'aaaaaaaa-4444-0000-0000-000000000001'), 'user_m', 'update sets edited_by');
select is((select count(*)::int from public.rent_payment_audit where payment_id = 'aaaaaaaa-4444-0000-0000-000000000001' and action = 'update'), 1, 'update wrote an audit row');
select is((select (old_row ->> 'amount_cents')::bigint from public.rent_payment_audit where payment_id = 'aaaaaaaa-4444-0000-0000-000000000001' and action = 'update'), 100000::bigint, 'audit holds the old amount');
select is((select changed_by from public.rent_payment_audit where payment_id = 'aaaaaaaa-4444-0000-0000-000000000001' and action = 'update'), 'user_m', 'audit records who changed it');

-- member cannot delete (2)
with d as (delete from public.rent_payments where id = 'aaaaaaaa-4444-0000-0000-000000000002' returning 1) select is(count(*)::int, 0, 'member cannot delete payment') from d;
with d as (delete from public.leases where id = 'aaaaaaaa-3333-0000-0000-000000000002' returning 1) select is(count(*)::int, 0, 'member cannot delete lease') from d;

-- user_a (owner) deletes (4)
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';

with d as (delete from public.rent_payments where id = 'aaaaaaaa-4444-0000-0000-000000000002' returning 1) select is(count(*)::int, 1, 'owner can delete payment') from d;
select is((select count(*)::int from public.rent_payment_audit where payment_id = 'aaaaaaaa-4444-0000-0000-000000000002' and action = 'delete'), 1, 'delete wrote an audit row');
with d as (delete from public.leases where id = 'aaaaaaaa-3333-0000-0000-000000000002' returning 1) select is(count(*)::int, 1, 'owner can delete lease') from d;
select is((select count(*)::int from public.rent_payment_audit where payment_id = 'aaaaaaaa-4444-0000-0000-000000000009' and action = 'delete'), 1, 'lease delete cascades payments with audit');

select * from finish();
rollback;
