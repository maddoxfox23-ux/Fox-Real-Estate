begin;
select plan(22);

-- Refund rules are copied onto each booking when it is created; terms acceptance is recorded for online checkout.

-- Fixtures (as postgres, bypassing RLS). A settings row is created automatically with each property.
insert into public.accounts (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Account A', 'user_a');
-- Plan tiers: this file is not about plan limits, so its accounts get everything (rolled back at the end).
insert into public.account_subscriptions (account_id, plan, status, comped)
  select id, 'portfolio', 'active', true from public.accounts on conflict (account_id) do nothing;
insert into public.accounts_memberships (account_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_a', 'owner');
insert into public.properties (id, account_id, name, address_line1, city, state, postal_code, property_type, created_by,
                               slug, title, nightly_rate_cents, max_guests, is_published) values
  ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'First', '1 St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a',
   'snapshot-first', 'First', 15000, 4, true),
  ('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Second', '2 St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a',
   'snapshot-second', 'Second', 15000, 4, true),
  ('aaaaaaaa-1111-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'No settings', '3 St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a',
   'snapshot-none', 'No settings', 15000, 4, true);
update public.property_booking_settings set full_refund_days = 10, partial_refund_days = 5, partial_refund_percent = 40
  where property_id = 'aaaaaaaa-1111-0000-0000-000000000001';
update public.property_booking_settings set full_refund_days = 60, partial_refund_days = 30, partial_refund_percent = 10
  where property_id = 'aaaaaaaa-1111-0000-0000-000000000002';
delete from public.property_booking_settings where property_id = 'aaaaaaaa-1111-0000-0000-000000000003';

create temp table holds (tag text, booking_id uuid, error_code text, total_cents bigint);
grant all on holds to public;

-- Who may call the checkout hold function (it is what records acceptance)
select is(has_function_privilege('anon', 'public.create_public_booking_hold(text, date, date, integer, text, text, text, integer, text)', 'execute')
          or has_function_privilege('authenticated', 'public.create_public_booking_hold(text, date, date, integer, text, text, text, integer, text)', 'execute'),
          false, '1 anon and signed-in users cannot call the hold function directly');

-- Manual booking by a signed-in user who tries to supply their own values
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select lives_ok($$insert into public.bookings (id, account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by,
                    policy_full_refund_days, policy_partial_refund_days, policy_partial_refund_percent, terms_accepted_at)
  values ('aaaaaaaa-3333-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Manual',
          '2032-01-10', '2032-01-12', 15000, 30000, 'user_a', 365, 0, 100, now())$$, '2 a manual booking can be created');
select is((select policy_full_refund_days || '/' || policy_partial_refund_days || '/' || policy_partial_refund_percent
           from public.bookings where id = 'aaaaaaaa-3333-0000-0000-000000000001'),
          '10/5/40', '3 it gets the property rules, not the supplied values');
select is((select terms_accepted_at from public.bookings where id = 'aaaaaaaa-3333-0000-0000-000000000001'),
          null, '4 a manual booking has no terms acceptance');
select throws_ok($$insert into public.bookings (account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, source, created_by)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Fake', '2032-02-10', '2032-02-12', 15000, 30000,
          'public', 'system:public_checkout')$$, '42501', null, '5 a user cannot pose as the public checkout');
insert into public.bookings (id, account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, source, created_by, terms_accepted_at)
  values ('aaaaaaaa-3333-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Marked public',
          '2032-03-10', '2032-03-12', 15000, 30000, 'public', 'user_a', now());
select is((select terms_accepted_at from public.bookings where id = 'aaaaaaaa-3333-0000-0000-000000000002'),
          null, '6 marking a hand-made booking as public does not record acceptance');
insert into public.bookings (id, account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by)
  values ('aaaaaaaa-3333-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000003', 'Defaults',
          '2032-01-10', '2032-01-12', 15000, 30000, 'user_a');
select is((select policy_full_refund_days || '/' || policy_partial_refund_days || '/' || policy_partial_refund_percent
           from public.bookings where id = 'aaaaaaaa-3333-0000-0000-000000000003'),
          '7/2/50', '7 a property without a settings row gives the standard rules');

-- Online checkout: hold, then payment
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
insert into holds select 'first', booking_id, error_code, total_cents
  from public.create_public_booking_hold('snapshot-first', '2032-09-20', '2032-09-23', 2, 'Gus Guest', 'gus14@example.com');
select is((select error_code from holds where tag = 'first'), null, '8 the public hold is created');
select is((select result from holds h, public.confirm_booking_payment('evt_14', 'cs_14', 'pi_14', h.total_cents,
            'checkout.session.completed', h.booking_id) where h.tag = 'first'),
          'confirmed', '9 the hold is paid and confirmed');
reset role;
select is((select b.terms_accepted_at from public.bookings b join holds h on h.booking_id = b.id where h.tag = 'first'),
          now(), '10 the public hold records when the terms were accepted');
select is((select b.policy_full_refund_days || '/' || b.policy_partial_refund_days || '/' || b.policy_partial_refund_percent
           from public.bookings b join holds h on h.booking_id = b.id where h.tag = 'first'),
          '10/5/40', '11 the public booking gets the property rules');

-- Nobody can change the snapshot afterwards
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select lives_ok($$update public.bookings set policy_full_refund_days = 0, policy_partial_refund_days = 0, policy_partial_refund_percent = 0,
                    terms_accepted_at = case when terms_accepted_at is null then now() end
                  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, '12 an update naming the columns does not fail');
select is((select count(*)::int from public.bookings
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and policy_full_refund_days = 0), 0,
          '13 the saved rules are unchanged');
select is((select array_agg(guest_name order by guest_name) from public.bookings
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and terms_accepted_at is not null),
          array['Gus Guest']::text[], '14 acceptance can be neither added nor removed');
update public.bookings set property_id = 'aaaaaaaa-1111-0000-0000-000000000002'
  where id in (select booking_id from holds where tag = 'first');
select is((select b.property_id::text || ' ' || b.policy_full_refund_days || '/' || b.policy_partial_refund_days || '/' || b.policy_partial_refund_percent
           from public.bookings b join holds h on h.booking_id = b.id where h.tag = 'first'),
          'aaaaaaaa-1111-0000-0000-000000000002 10/5/40', '15 moving a booking to another property keeps its original rules');
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$update public.bookings set policy_full_refund_days = 0$$, '42501', null, '16 anon cannot touch bookings');

-- The owner changes the rules after the booking was made
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
update public.property_booking_settings set full_refund_days = 90, partial_refund_days = 90, partial_refund_percent = 0
  where property_id in ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002');

set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
select is((select public.compute_refund_cents(booking_id, '2032-09-10') from holds where tag = 'first'), 45000::bigint,
          '17 10 days before: still a full refund under the rules at booking');
select is((select public.compute_refund_cents(booking_id, '2032-09-14') from holds where tag = 'first'), 18000::bigint,
          '18 6 days before: still 40 percent');
select is((select public.compute_refund_cents(booking_id, '2032-09-16') from holds where tag = 'first'), 0::bigint,
          '19 4 days before: nothing');
select is((select e.full_refund_days || '/' || e.partial_refund_days || '/' || e.partial_refund_percent
           from public.claim_due_emails(200) e join holds h on h.booking_id = e.booking_id
           where h.tag = 'first' and e.email_type = 'confirmation'),
          '10/5/40', '20 email policy text uses the rules at booking');
insert into holds select 'later', booking_id, error_code, total_cents
  from public.create_public_booking_hold('snapshot-first', '2032-10-20', '2032-10-23', 2, 'Hal Guest', 'hal14@example.com');
reset role;
select is((select b.policy_full_refund_days || '/' || b.policy_partial_refund_days || '/' || b.policy_partial_refund_percent
           from public.bookings b join holds h on h.booking_id = b.id where h.tag = 'later'),
          '90/90/0', '21 a new booking gets the new rules');

select is((select count(*)::int from pg_trigger where tgrelid = 'public.bookings'::regclass and not tgisinternal and tgenabled = 'D'),
          0, '22 no booking trigger was left disabled by the backfill');

select * from finish();
rollback;
