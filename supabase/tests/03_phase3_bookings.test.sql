begin;
select plan(55);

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
  ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'A1 short', '1 A St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a'),
  ('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'A2 short', '2 A St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a'),
  ('aaaaaaaa-1111-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'A3 long', '3 A St', 'Austin', 'TX', '78701', 'long_term_rental', 'user_a'),
  ('aaaaaaaa-1111-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'A4 short empty', '4 A St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a'),
  ('aaaaaaaa-1111-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'A5 short', '5 A St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a'),
  ('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'B1 short', '1 B St', 'Dallas', 'TX', '75201', 'short_term_rental', 'user_b');
insert into public.bookings (id, account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, status, created_by) values
  ('aaaaaaaa-3333-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Guest A', '2026-12-10', '2026-12-13', 25000, 75000, 'confirmed', 'user_a'),
  ('aaaaaaaa-3333-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002', 'Guest Cancelled', '2026-12-01', '2026-12-05', 10000, 40000, 'cancelled', 'user_a'),
  ('bbbbbbbb-3333-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000001', 'Guest B', '2026-12-10', '2026-12-13', 30000, 90000, 'confirmed', 'user_b');
insert into public.booking_payments (id, account_id, booking_id, amount_cents, paid_on, kind, method, created_by) values
  ('aaaaaaaa-4444-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 20000, '2026-11-20', 'deposit', 'transfer', 'user_a'),
  ('aaaaaaaa-4444-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 30000, '2026-12-10', 'payment', 'cash', 'user_a'),
  ('aaaaaaaa-4444-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 5000, '2026-12-14', 'refund', 'cash', 'user_a'),
  ('bbbbbbbb-4444-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-3333-0000-0000-000000000001', 10000, '2026-11-20', 'deposit', 'cash', 'user_b');
insert into public.booking_payment_audit (id, account_id, payment_id, booking_id, action, old_row, changed_by) values
  ('bbbbbbbb-5555-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-4444-0000-0000-000000000001', 'bbbbbbbb-3333-0000-0000-000000000001', 'update', '{}'::jsonb, 'user_b');

-- user_a (owner of A) ---------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';

-- cross-account reads (3)
select is((select count(*)::int from public.bookings where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'user_a sees no B bookings');
select is((select count(*)::int from public.booking_payments where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'user_a sees no B booking payments');
select is((select count(*)::int from public.booking_payment_audit where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'user_a sees no B audit rows');

-- cross-account inserts (3)
select throws_ok(
  $$insert into public.bookings (account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by)
    values ('bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000001', 'Evil', '2030-01-01', '2030-01-03', 1000, 2000, 'user_a')$$,
  '42501', null, 'user_a cannot insert booking into B');
select throws_ok(
  $$insert into public.booking_payments (account_id, booking_id, amount_cents, paid_on, method, created_by)
    values ('bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-3333-0000-0000-000000000001', 1000, '2026-12-01', 'cash', 'user_a')$$,
  '42501', null, 'user_a cannot insert booking payment into B');
select throws_ok(
  $$insert into public.booking_payment_audit (account_id, payment_id, booking_id, action, old_row)
    values ('aaaaaaaa-0000-0000-0000-000000000001', gen_random_uuid(), gen_random_uuid(), 'update', '{}'::jsonb)$$,
  '42501', null, 'nobody can insert audit rows directly');

-- cross-account updates / deletes (4 + 2)
with u as (update public.bookings set notes = 'hacked' where id = 'bbbbbbbb-3333-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'user_a cannot update B booking') from u;
with d as (delete from public.bookings where id = 'bbbbbbbb-3333-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'user_a cannot delete B booking') from d;
with u as (update public.booking_payments set note = 'hacked' where id = 'bbbbbbbb-4444-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'user_a cannot update B booking payment') from u;
with d as (delete from public.booking_payments where id = 'bbbbbbbb-4444-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'user_a cannot delete B booking payment') from d;
select throws_ok($$update public.booking_payment_audit set changed_by = 'x'$$, '42501', null, 'audit rows cannot be updated');
select throws_ok($$delete from public.booking_payment_audit$$, '42501', null, 'audit rows cannot be deleted');

-- composite FKs (2)
select throws_ok(
  $$insert into public.bookings (account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-1111-0000-0000-000000000001', 'Evil', '2030-01-01', '2030-01-03', 1000, 2000, 'user_a')$$,
  '23503', null, 'booking in A cannot point at B property');
select throws_ok(
  $$insert into public.booking_payments (account_id, booking_id, amount_cents, paid_on, method, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-3333-0000-0000-000000000001', 1000, '2026-12-01', 'cash', 'user_a')$$,
  '23503', null, 'payment in A cannot point at B booking');

-- overlap constraint (5)
select throws_ok(
  $$insert into public.bookings (account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Overlap', '2026-12-12', '2026-12-15', 1000, 3000, 'user_a')$$,
  '23P01', null, 'overlapping booking on the same property is rejected');
select lives_ok(
  $$insert into public.bookings (account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Back to back', '2026-12-13', '2026-12-15', 1000, 2000, 'user_a')$$,
  'back-to-back booking (check_in = previous check_out) is accepted');
select lives_ok(
  $$insert into public.bookings (id, account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, status, created_by)
    values ('aaaaaaaa-3333-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Cancelled overlap', '2026-12-10', '2026-12-13', 1000, 3000, 'cancelled', 'user_a')$$,
  'a cancelled booking may overlap a confirmed one');
select throws_ok(
  $$update public.bookings set status = 'confirmed' where id = 'aaaaaaaa-3333-0000-0000-000000000004'$$,
  '23P01', null, 'un-cancelling an overlapping booking is rejected');
select lives_ok(
  $$insert into public.bookings (account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000005', 'Other property', '2026-12-10', '2026-12-13', 1000, 3000, 'user_a')$$,
  'same dates on a different property are accepted');

-- property type rule (1)
select throws_ok(
  $$insert into public.bookings (account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000003', 'Long term', '2030-01-01', '2030-01-03', 1000, 2000, 'user_a')$$,
  'BK001', null, 'booking on a long-term property is rejected');

-- check constraints (3)
select throws_ok(
  $$insert into public.bookings (account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000004', 'Bad dates', '2030-01-03', '2030-01-03', 1000, 2000, 'user_a')$$,
  '23514', null, 'check_out must be after check_in');
select throws_ok(
  $$insert into public.bookings (account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, guest_count, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000004', 'No guests', '2030-01-01', '2030-01-03', 1000, 2000, 0, 'user_a')$$,
  '23514', null, 'guest_count must be at least 1');
select throws_ok(
  $$insert into public.booking_payments (account_id, booking_id, amount_cents, paid_on, method, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 0, '2026-12-01', 'cash', 'user_a')$$,
  '23514', null, 'payment amount must be positive');

-- booking_balances (8)
select is((select total_cents from public.booking_balances() where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'), 75000::bigint, 'balances: total');
select is((select received_cents from public.booking_balances() where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'), 50000::bigint, 'balances: received = deposit + payment');
select is((select refunded_cents from public.booking_balances() where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'), 5000::bigint, 'balances: refunded');
select is((select paid_cents from public.booking_balances() where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'), 45000::bigint, 'balances: paid = received - refunded');
select is((select balance_due_cents from public.booking_balances() where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'), 30000::bigint, 'balances: balance due');
select is((select nights from public.booking_balances() where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'), 3, 'balances: nights');
select is((select balance_due_cents from public.booking_balances() where booking_id = 'aaaaaaaa-3333-0000-0000-000000000002'), 0::bigint, 'balances: cancelled booking owes nothing');
select is((select count(*)::int from public.booking_balances() where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'balances hide B bookings');

-- booking_month_stats (1 + 9)
select lives_ok(
  $$insert into public.bookings (account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002', 'New Year', '2026-12-30', '2027-01-02', 25000, 75000, 'user_a')$$,
  'month-spanning booking is accepted');
select is((select nights_booked from public.booking_month_stats('2026-12-15') where property_id = 'aaaaaaaa-1111-0000-0000-000000000002'), 2, 'stats Dec: nights booked');
select is((select revenue_cents from public.booking_month_stats('2026-12-15') where property_id = 'aaaaaaaa-1111-0000-0000-000000000002'), 50000::bigint, 'stats Dec: prorated revenue');
select is((select days_in_month from public.booking_month_stats('2026-12-15') where property_id = 'aaaaaaaa-1111-0000-0000-000000000002'), 31, 'stats Dec: days in month');
select is((select nights_booked from public.booking_month_stats('2027-01-20') where property_id = 'aaaaaaaa-1111-0000-0000-000000000002'), 1, 'stats Jan: nights booked');
select is((select revenue_cents from public.booking_month_stats('2027-01-20') where property_id = 'aaaaaaaa-1111-0000-0000-000000000002'), 25000::bigint, 'stats Jan: prorated revenue');
select is((select nights_booked from public.booking_month_stats('2026-12-15') where property_id = 'aaaaaaaa-1111-0000-0000-000000000004'), 0, 'stats: property with no bookings has 0 nights');
select is((select revenue_cents from public.booking_month_stats('2026-12-15') where property_id = 'aaaaaaaa-1111-0000-0000-000000000004'), 0::bigint, 'stats: property with no bookings has 0 revenue');
select is((select count(*)::int from public.booking_month_stats('2026-12-15') where property_id = 'aaaaaaaa-1111-0000-0000-000000000003'), 0, 'stats: long-term property has no row');
select is((select count(*)::int from public.booking_month_stats('2026-12-15') where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'stats hide B properties');

-- user_m (member of A) ------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_m","role":"authenticated"}';

-- member insert/update payment (2), edited marker (2), audit (2)
select lives_ok(
  $$insert into public.booking_payments (id, account_id, booking_id, amount_cents, paid_on, kind, method, created_by)
    values ('aaaaaaaa-4444-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 1000, '2026-12-11', 'payment', 'check', 'user_m')$$,
  'member can insert booking payment');
with u as (update public.booking_payments set amount_cents = 25000 where id = 'aaaaaaaa-4444-0000-0000-000000000001' returning 1) select is(count(*)::int, 1, 'member can update booking payment') from u;
select is((select edited_at is not null from public.booking_payments where id = 'aaaaaaaa-4444-0000-0000-000000000001'), true, 'update sets edited_at');
select is((select edited_by from public.booking_payments where id = 'aaaaaaaa-4444-0000-0000-000000000001'), 'user_m', 'update sets edited_by');
select is((select count(*)::int from public.booking_payment_audit where payment_id = 'aaaaaaaa-4444-0000-0000-000000000001' and action = 'update'), 1, 'update wrote an audit row');
select is((select (old_row ->> 'amount_cents')::bigint from public.booking_payment_audit where payment_id = 'aaaaaaaa-4444-0000-0000-000000000001' and action = 'update'), 20000::bigint, 'audit holds the old amount');

-- member insert/update booking (2)
select lives_ok(
  $$insert into public.bookings (id, account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by)
    values ('aaaaaaaa-3333-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000004', 'Member guest', '2030-01-01', '2030-01-03', 1000, 2000, 'user_m')$$,
  'member can insert booking');
with u as (update public.bookings set notes = 'edited' where id = 'aaaaaaaa-3333-0000-0000-000000000005' returning 1) select is(count(*)::int, 1, 'member can update booking') from u;

-- member cannot delete (2)
with d as (delete from public.booking_payments where id = 'aaaaaaaa-4444-0000-0000-000000000002' returning 1) select is(count(*)::int, 0, 'member cannot delete booking payment') from d;
with d as (delete from public.bookings where id = 'aaaaaaaa-3333-0000-0000-000000000001' returning 1) select is(count(*)::int, 0, 'member cannot delete booking') from d;

-- user_a (owner) deletes (4)
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';

with d as (delete from public.booking_payments where id = 'aaaaaaaa-4444-0000-0000-000000000002' returning 1) select is(count(*)::int, 1, 'owner can delete booking payment') from d;
select is((select count(*)::int from public.booking_payment_audit where payment_id = 'aaaaaaaa-4444-0000-0000-000000000002' and action = 'delete'), 1, 'delete wrote an audit row');
with d as (delete from public.bookings where id = 'aaaaaaaa-3333-0000-0000-000000000001' returning 1) select is(count(*)::int, 1, 'owner can delete booking') from d;
select is((select count(*)::int from public.booking_payment_audit where payment_id = 'aaaaaaaa-4444-0000-0000-000000000003' and action = 'delete'), 1, 'booking delete cascades payments with audit');

select * from finish();
rollback;
