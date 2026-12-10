begin;
select plan(60);

-- Fixtures (as postgres, bypassing RLS). Dates are in 2031 (must stay in the future).
insert into public.accounts (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Account A', 'user_a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Account B', 'user_b');
-- Plan tiers: this file is not about plan limits, so its accounts get everything (rolled back at the end).
insert into public.account_subscriptions (account_id, plan, status, comped)
  select id, 'portfolio', 'active', true from public.accounts on conflict (account_id) do nothing;
insert into public.accounts_memberships (account_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_a', 'owner'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'user_b', 'owner');
insert into public.properties (id, account_id, name, address_line1, city, state, postal_code, property_type, created_by,
                               slug, title, description, nightly_rate_cents, cleaning_fee_cents, max_guests, tax_percent, is_published) values
  ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'PA published', '1 Secret St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a',
   'sunny-cabin', 'Sunny Cabin', 'A lovely cabin', 15000, 5000, 4, 8.5, true),
  ('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'PA hidden', '2 Secret St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a',
   'hidden-cabin', 'Hidden Cabin', 'Not public yet', 12000, 3000, 2, 0, false),
  ('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'PB published', '1 B St', 'Dallas', 'TX', '75201', 'short_term_rental', 'user_b',
   'b-beach', 'B Beach House', 'B description', 20000, 0, 6, 0, true);

-- Privileges and table lockdown (4) -----------------------------------------------------
select is((select count(*)::int
           from pg_proc p cross join (values ('anon'), ('authenticated')) r(rolname)
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('create_public_booking_hold', 'attach_checkout_session', 'confirm_booking_payment',
                               'release_booking_hold', 'expire_stale_holds', 'get_booking_for_confirmation')
             and has_function_privilege(r.rolname, p.oid, 'execute')),
          0, '1 anon and authenticated can execute none of the six service-role functions');
select is((select count(*)::int
           from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('create_public_booking_hold', 'attach_checkout_session', 'confirm_booking_payment',
                               'release_booking_hold', 'expire_stale_holds', 'get_booking_for_confirmation')
             and has_function_privilege('service_role', p.oid, 'execute')),
          6, '2 service_role can execute all six');
select is((select count(*)::int from pg_class
           where oid in ('public.stripe_events'::regclass, 'public.rate_limits'::regclass) and relrowsecurity),
          2, '3 RLS is enabled on stripe_events and rate_limits');
select is((select count(*)::int from pg_policies
           where schemaname = 'public' and tablename in ('stripe_events', 'rate_limits')),
          0, '4 stripe_events and rate_limits have no policies');

-- anon (3) --------------------------------------------------------------------------------
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok(
  $$select * from public.create_public_booking_hold('sunny-cabin', '2031-09-01', '2031-09-03', 2, 'A', 'a@example.com')$$,
  '42501', null, '5 anon cannot call create_public_booking_hold');
select throws_ok($$select * from public.stripe_events$$, '42501', null, '6 anon cannot read stripe_events');
select throws_ok($$select * from public.rate_limits$$, '42501', null, '7 anon cannot read rate_limits');

-- authenticated (3) -------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
select throws_ok(
  $$select * from public.confirm_booking_payment('evt_x', 'cs_x', 'pi_x', 100)$$,
  '42501', null, '8 authenticated cannot call confirm_booking_payment');
select throws_ok($$select * from public.stripe_events$$, '42501', null, '9 authenticated cannot read stripe_events');
select throws_ok($$insert into public.stripe_events (event_id, type) values ('evt_y', 'x')$$,
  '42501', null, '10 authenticated cannot write stripe_events');

-- service_role: hold creation (14) -------------------------------------------------------
reset role;
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';

create temp table h1 as select * from public.create_public_booking_hold('sunny-cabin', '2031-03-10', '2031-03-13', 2, 'Guest One', 'Guest.One@Example.com', '555-0100');
create temp table h2 as select * from public.create_public_booking_hold('sunny-cabin', '2031-03-12', '2031-03-14', 2, 'Guest Two', 'two@example.com');
create temp table h3 as select * from public.create_public_booking_hold('sunny-cabin', '2031-03-13', '2031-03-15', 1, 'Guest Three', 'three@example.com');
create temp table h4 as select * from public.create_public_booking_hold('hidden-cabin', '2031-03-10', '2031-03-12', 1, 'Guest', 'g4@example.com');
create temp table h5 as select * from public.create_public_booking_hold('sunny-cabin', '2031-07-10', '2031-07-12', 5, 'Guest', 'g5@example.com');
create temp table h6 as select * from public.create_public_booking_hold('sunny-cabin', '2020-01-10', '2020-01-12', 1, 'Guest', 'g6@example.com');
create temp table h7 as select * from public.create_public_booking_hold('sunny-cabin', '2031-10-01', '2031-12-02', 1, 'Guest', 'g7@example.com');
create temp table h8 as select * from public.create_public_booking_hold('sunny-cabin', '2031-07-10', '2031-07-12', 1, 'Guest', 'not-an-email');
create temp table h9 as select * from public.create_public_booking_hold('no-such-stay', '2031-07-10', '2031-07-12', 1, 'Guest', 'g9@example.com');
create temp table h10 as select * from public.create_public_booking_hold('sunny-cabin', '2031-07-10', '2031-07-10', 1, 'Guest', 'g10@example.com');

select is((select error_code from h1), null, '11 valid hold succeeds');
select is((select (nights, subtotal_cents, tax_cents, total_cents)::text from h1),
          '(3,50000,4250,54250)', '12 totals: 3 x 150.00 + 50.00 cleaning = 500.00, 8.5% tax = 42.50, total 542.50');
select is((select hold_expires_at between now() + interval '29 minutes' and now() + interval '31 minutes' from h1),
          true, '13 default hold lasts 30 minutes');
select is((select b.status::text || '/' || b.source || '/' || b.total_cents || '/' || b.guest_email
           from public.bookings b where b.id = (select booking_id from h1)),
          'pending_payment/public/54250/guest.one@example.com', '14 stored booking is a pending public booking with the computed total');
select is((select error_code from h2), 'dates_unavailable', '15 an overlapping hold is rejected');
select is((select error_code from h3), null, '16 back-to-back dates (check-out = next check-in) are allowed');
select is((select error_code from h4), 'not_found', '17 an unpublished property is rejected');
select is((select error_code from h5), 'too_many_guests', '18 more guests than max_guests is rejected');
select is((select error_code from h6), 'dates_in_past', '19 past dates are rejected');
select is((select error_code from h7), 'too_many_nights', '20 a stay over 60 nights is rejected');
select is((select error_code from h8), 'invalid_input', '21 a malformed email is rejected');
select is((select error_code from h9), 'not_found', '22 an unknown slug is rejected');
select is((select error_code from h10), 'invalid_dates', '23 a zero-night stay is rejected');
select is((select count(*)::int from public.bookings b where b.guest_email in ('two@example.com', 'g4@example.com', 'g5@example.com')),
          0, '24 failed attempts leave no booking behind');

-- service_role: rate limits (3) ------------------------------------------------------------
create temp table rl1 as
  select n, r.error_code from generate_series(1, 6) n
  cross join lateral public.create_public_booking_hold('sunny-cabin', '2031-03-11', '2031-03-12', 1 + (n - n), 'Loop', 'loop@example.com') r;
create temp table rl2 as
  select n, r.error_code from generate_series(1, 4) n
  cross join lateral public.create_public_booking_hold('sunny-cabin', date '2031-04-01' + (n - 1) * 3, date '2031-04-02' + (n - 1) * 3, 1, 'Multi', 'multi@example.com') r;
create temp table rl3 as
  select n, r.error_code from generate_series(1, 11) n
  cross join lateral public.create_public_booking_hold('sunny-cabin', '2031-03-11', '2031-03-12', 1, 'Ip', 'ip' || n || '@example.com', null, 30, 'iphash1') r;

select is((select count(*) filter (where error_code = 'rate_limited')::text || '/' || count(*) filter (where error_code = 'dates_unavailable')::text from rl1),
          '1/5', '25 the 6th attempt per email in an hour is rate limited');
select is((select count(*) filter (where error_code is null)::text || '/' || count(*) filter (where error_code = 'rate_limited')::text from rl2),
          '3/1', '26 a 4th live hold for one email is rate limited');
select is((select count(*) filter (where error_code = 'rate_limited')::text || '/' || count(*) filter (where error_code = 'dates_unavailable')::text from rl3),
          '1/10', '27 the 11th attempt per ip hash in an hour is rate limited');

-- service_role: sessions and payment confirmation (14) ----------------------------------------
select is((select public.attach_checkout_session((select booking_id from h1), 'cs_h1')), true, '28 a session can be attached to a pending hold');
select is((select public.attach_checkout_session((select booking_id from h1), 'cs_other')), false, '29 a second, different session cannot replace it');
create temp table c3 as select public.attach_checkout_session((select booking_id from h3), 'cs_h3') as attached;

create temp table cf1 as select * from public.confirm_booking_payment('evt_1', 'cs_h1', 'pi_1', 54250);
select is((select result from cf1), 'confirmed', '30 payment for a live hold confirms the booking');
select is((select result from public.confirm_booking_payment('evt_1', 'cs_h1', 'pi_1', 54250)), 'duplicate_event', '31 replaying the same event is a no-op');
select is((select result from public.confirm_booking_payment('evt_1b', 'cs_h1', 'pi_1', 54250)), 'already_confirmed', '32 a new event for the same payment is a no-op');
select is((select result || '/' || reason from public.confirm_booking_payment('evt_3', 'cs_h3', 'pi_3', 100)),
          'needs_refund/amount_mismatch', '33 a wrong amount is not confirmed and needs a refund');
select is((select result from public.confirm_booking_payment('evt_nf', 'cs_nope', 'pi_nf', 100)), 'not_found', '34 an unknown session returns not_found');
select is((select result from public.confirm_booking_payment('', 'cs_h1', 'pi_1', 100)), 'invalid_input', '35 a blank event id is invalid input');

reset role;
select is((select b.status::text from public.bookings b where b.id = (select booking_id from h1)), 'confirmed', '36 booking is confirmed');
select is((select count(*)::int from public.booking_payments bp
           where bp.booking_id = (select booking_id from h1)),
          1, '37 replays did not add payments');
select is((select bp.amount_cents::text || '/' || bp.kind::text || '/' || bp.stripe_payment_intent_id
           from public.booking_payments bp where bp.booking_id = (select booking_id from h1)),
          '54250/payment/pi_1', '38 one payment row of the full amount, linked to the Stripe payment');
select is((select count(*)::int from public.stripe_events where event_id = 'evt_1' and processed_at is not null and type = 'checkout.session.completed'),
          1, '39 the event is in the ledger once, marked processed');
select is((select count(*)::int from public.stripe_events where event_id = 'evt_nf'),
          0, '40 not_found leaves no ledger row so Stripe can retry');
select is((select b.status::text from public.bookings b where b.id = (select booking_id from h3)), 'pending_payment', '41 amount mismatch leaves the hold untouched');

-- Expiry (9) ------------------------------------------------------------------------------------
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
create temp table hx as select * from public.create_public_booking_hold('sunny-cabin', '2031-05-10', '2031-05-12', 2, 'Guest X', 'exp@example.com');
create temp table ax as select public.attach_checkout_session((select booking_id from hx), 'cs_exp') as attached;

reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*)::int from public.public_stay_unavailable_dates('sunny-cabin', '2031-05-01', '2031-06-01')), 1, '42 a live pending hold blocks the public dates');
select is((select count(*)::int from public.public_stay_unavailable_dates('sunny-cabin', '2031-03-01', '2031-04-01')), 2, '43 confirmed + pending holds are the only blockers in March');

reset role;
update public.bookings set hold_expires_at = now() - interval '1 minute' where id = (select booking_id from hx);
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*)::int from public.public_stay_unavailable_dates('sunny-cabin', '2031-05-01', '2031-06-01')), 0, '44 a hold past its time no longer blocks public dates');

reset role;
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
select is((select public.expire_stale_holds()), 1, '45 expire_stale_holds expires exactly the lapsed hold');
create temp table hx2 as select * from public.create_public_booking_hold('sunny-cabin', '2031-05-10', '2031-05-12', 2, 'Guest Y', 'new@example.com');
select is((select error_code from hx2), null, '46 the freed dates can be held by someone else');
select is((select result || '/' || reason from public.confirm_booking_payment('evt_late', 'cs_exp', 'pi_late', (select total_cents from hx))),
          'needs_refund/dates_unavailable', '47 a late payment on re-taken dates needs a refund');

create temp table hy as select * from public.create_public_booking_hold('sunny-cabin', '2031-06-01', '2031-06-03', 2, 'Guest Z', 'late@example.com');
create temp table ay as select public.attach_checkout_session((select booking_id from hy), 'cs_late') as attached;
create temp table ry as select public.release_booking_hold(p_booking_id => (select booking_id from hy)) as released;
select is((select result from public.confirm_booking_payment('evt_late2', 'cs_late', 'pi_late2', (select total_cents from hy))),
          'confirmed', '48 a late payment on dates that are still free confirms the booking');
select is((select public.release_booking_hold(p_booking_id => (select booking_id from hy))), false, '49 a confirmed booking cannot be released');

reset role;
select is((select b.status::text from public.bookings b where b.id = (select booking_id from hx)), 'expired', '50 the refunded-late booking stays expired');

-- Public dates and staff overlap rules (5) --------------------------------------------------------
insert into public.bookings (id, account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, status, created_by) values
  ('aaaaaaaa-3333-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Old hold', '2031-08-01', '2031-08-03', 15000, 30000, 'expired', 'user_a');
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*)::int from public.public_stay_unavailable_dates('sunny-cabin', '2031-08-01', '2031-09-01')), 0, '51 an expired booking never blocks public dates');
reset role;
select lives_ok(
  $$insert into public.bookings (account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, status, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Staff guest', '2031-08-01', '2031-08-03', 15000, 30000, 'confirmed', 'user_a')$$,
  '52 a booking can be made over an expired one');
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select throws_ok(
  $$insert into public.bookings (account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, status, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Staff guest', '2031-03-14', '2031-03-16', 15000, 30000, 'confirmed', 'user_a')$$,
  '23P01', null, '53 staff cannot book over a pending hold');
select ok((select count(*) from public.bookings where source = 'public') >= 4, '54 staff of the account can see the direct bookings');
reset role;
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
select is((select count(*)::int from public.bookings b where b.source = 'public' and b.status = 'expired' and b.id = (select booking_id from hx)), 1, '55 the expired hold is still on record');

-- get_booking_for_confirmation (4) -------------------------------------------------------------------
select is((select property_title || '/' || status from public.get_booking_for_confirmation((select booking_id from h1))),
          'Sunny Cabin/confirmed', '56 confirmation lookup returns title and status');
select is((select count(*)::int from public.get_booking_for_confirmation((select booking_id from h1), 'GUEST.one@example.com ')), 1, '57 matching email (any case) returns the booking');
select is((select count(*)::int from public.get_booking_for_confirmation((select booking_id from h1), 'someone@else.com')), 0, '58 a different email returns nothing');
reset role;
select is((select count(*)::int
           from pg_proc p cross join lateral unnest(p.proargnames) as n(name)
           where p.pronamespace = 'public'::regnamespace and p.proname = 'get_booking_for_confirmation'
             and n.name ~* '(account|email|phone|stripe|created_by|payment|session|notes|address)'),
          1, '59 confirmation lookup exposes no PII or ids (only the optional p_email filter argument)');

-- Cross-account isolation (1) -------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
select is((select count(*)::int from public.bookings where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          0, '60 another account cannot see the direct bookings');

select * from finish();
rollback;
