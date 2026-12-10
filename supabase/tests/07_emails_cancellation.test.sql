begin;
select plan(109);

-- NOTE: fixtures use fixed far-future dates in 2032 and p_now values in 2032 for the email timeline.
-- The anonymize tests use 2020/2024 dates (always older than the retention). If you ever run this after
-- 2031, bump the 2032 dates and p_now values by the same number of years.

-- Fixtures (as postgres, bypassing RLS) ------------------------------------------------------------
insert into public.accounts (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Account A', 'user_a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Account B', 'user_b');
-- Plan tiers: this file is not about plan limits, so its accounts get everything (rolled back at the end).
insert into public.account_subscriptions (account_id, plan, status, comped)
  select id, 'portfolio', 'active', true from public.accounts on conflict (account_id) do nothing;
insert into public.accounts_memberships (account_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_m', 'member'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'user_b', 'owner');
insert into public.properties (id, account_id, name, address_line1, city, state, postal_code, property_type, created_by, title) values
  ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'PA1', '1 Secret St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a', 'Sunny Cabin'),
  ('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'PA2 NZ', '2 Secret St', 'Queenstown', 'TX', '78701', 'short_term_rental', 'user_a', 'NZ Hut'),
  ('aaaaaaaa-1111-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'PA3 off', '3 Secret St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a', 'Quiet Loft'),
  ('aaaaaaaa-1111-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'PA4 refunds', '4 Secret St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a', 'Refund House'),
  ('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'PB1', '1 B St', 'Dallas', 'TX', '75201', 'short_term_rental', 'user_b', 'B Beach House');

update public.property_booking_settings set timezone = 'Pacific/Auckland'
  where property_id = 'aaaaaaaa-1111-0000-0000-000000000002';
update public.property_booking_settings
  set pre_arrival_enabled = false, checkin_instructions_enabled = false, thank_you_enabled = false
  where property_id = 'aaaaaaaa-1111-0000-0000-000000000003';
update public.property_booking_settings
  set checkin_instructions = 'Door code 1234', checkin_instructions_template = 'Hi {{first_name}}'
  where property_id = 'aaaaaaaa-1111-0000-0000-000000000001';
update public.booking_settings set owner_notification_email = 'owner@example.com'
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.booking_settings set notify_owner_on_booking = false, guest_data_retention_months = 120
  where account_id = 'bbbbbbbb-0000-0000-0000-000000000002';

insert into public.bookings (id, account_id, property_id, guest_name, guest_email, guest_phone, check_in, check_out,
                             nightly_rate_cents, total_cents, status, source, notes, created_by, created_at, cancelled_at, hold_expires_at) values
  ('aaaaaaaa-3333-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Ann Guest', 'g1@example.com', '555-0101', '2032-06-10', '2032-06-14', 25000, 100000, 'confirmed', 'public', null, 'user_a', default, default, default),
  ('aaaaaaaa-3333-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002', 'Bob Guest', 'g2@example.com', null, '2032-07-10', '2032-07-12', 25000, 50000, 'confirmed', 'public', null, 'user_a', default, default, default),
  ('aaaaaaaa-3333-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000003', 'Cy Guest', 'g3@example.com', null, '2032-08-10', '2032-08-12', 25000, 50000, 'confirmed', 'public', null, 'user_a', default, default, default),
  ('aaaaaaaa-3333-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Di Guest', 'g4@example.com', null, '2032-10-01', '2032-10-03', 10000, 20000, 'cancelled', 'public', null, 'user_a', default, '2032-05-01T00:00:00Z', default),
  ('aaaaaaaa-3333-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Ed Guest', 'g5@example.com', null, '2032-11-01', '2032-11-03', 10000, 20000, 'expired', 'public', null, 'user_a', default, default, default),
  ('aaaaaaaa-3333-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Flo Guest', 'g6@example.com', null, '2032-11-10', '2032-11-12', 10000, 20000, 'pending_payment', 'public', null, 'user_a', default, default, '2032-11-01T00:00:00Z'),
  ('aaaaaaaa-3333-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Old Guest', 'old@example.com', '555-0107', '2020-03-01', '2020-03-03', 35000, 70000, 'confirmed', 'public', 'allergic to nuts', 'user_a', default, default, default),
  ('aaaaaaaa-3333-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Mid Guest', 'mid@example.com', null, '2024-01-01', '2024-01-03', 10000, 20000, 'confirmed', 'public', null, 'user_a', default, default, default),
  ('aaaaaaaa-3333-0000-0000-000000000010', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000004', 'Gus Guest', 'g10@example.com', null, '2032-09-20', '2032-09-22', 50000, 100001, 'confirmed', 'public', null, 'user_a', default, default, default),
  ('aaaaaaaa-3333-0000-0000-000000000011', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Hal Guest', 'g11@example.com', null, '2032-12-01', '2032-12-03', 15000, 30000, 'cancelled', 'public', null, 'user_a', default, '2032-05-02T00:00:00Z', default),
  ('aaaaaaaa-3333-0000-0000-000000000013', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Ivy Guest', 'g13@example.com', null, '2032-07-20', '2032-07-22', 10000, 20000, 'confirmed', 'public', null, 'user_a', '2032-07-15T00:00:00Z', default, default),
  ('bbbbbbbb-3333-0000-0000-000000000009', 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000001', 'Bee Mid', 'beemid@example.com', null, '2024-01-01', '2024-01-03', 10000, 20000, 'confirmed', 'public', null, 'user_b', default, default, default),
  ('bbbbbbbb-3333-0000-0000-000000000012', 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000001', 'Kim Guest', 'g12@example.com', null, '2032-06-10', '2032-06-12', 20000, 40000, 'confirmed', 'public', null, 'user_b', default, default, default);
-- Booking 14 is made while property 4 has equal full and partial days (a booking keeps the rules it was made under).
update public.property_booking_settings set full_refund_days = 3, partial_refund_days = 3
  where property_id = 'aaaaaaaa-1111-0000-0000-000000000004';
insert into public.bookings (id, account_id, property_id, guest_name, guest_email, guest_phone, check_in, check_out,
                             nightly_rate_cents, total_cents, status, source, notes, created_by, created_at, cancelled_at, hold_expires_at) values
  ('aaaaaaaa-3333-0000-0000-000000000014', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000004', 'Jo Guest', 'g14@example.com', null, '2032-09-25', '2032-09-27', 5000, 10000, 'confirmed', 'public', null, 'user_a', default, default, default);
update public.property_booking_settings set full_refund_days = 7, partial_refund_days = 2
  where property_id = 'aaaaaaaa-1111-0000-0000-000000000004';
update public.bookings set stripe_payment_intent_id = 'pi_bk10' where id = 'aaaaaaaa-3333-0000-0000-000000000010';
insert into public.booking_payments (account_id, booking_id, amount_cents, paid_on, kind, method, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000004', 20000, '2032-04-01', 'payment', 'other', 'system:stripe'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000010', 100001, '2032-04-01', 'payment', 'other', 'system:stripe'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000011', 30000, '2032-04-01', 'payment', 'other', 'system:stripe'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000014', 10000, '2032-04-01', 'payment', 'other', 'system:stripe');

-- Privileges and lockdown (11) ----------------------------------------------------------------------
select is((select count(*)::int
           from pg_proc p cross join (values ('anon'), ('authenticated')) r(rolname)
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('claim_due_emails', 'mark_email_result', 'compute_refund_cents',
                               'record_booking_refund', 'get_booking_refund_context', 'anonymize_old_guest_data')
             and has_function_privilege(r.rolname, p.oid, 'execute')),
          0, '1 anon and authenticated can execute none of the six service-role functions');
select is((select count(*)::int
           from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('claim_due_emails', 'mark_email_result', 'compute_refund_cents',
                               'record_booking_refund', 'get_booking_refund_context', 'anonymize_old_guest_data')
             and has_function_privilege('service_role', p.oid, 'execute')),
          6, '2 service_role can execute all six');
select is((select count(*)::int from pg_class
           where oid in ('public.booking_emails'::regclass, 'public.booking_settings'::regclass,
                         'public.property_booking_settings'::regclass) and relrowsecurity),
          3, '3 RLS is enabled on the three new tables');
select is((select count(*)::int
           from unnest(array['insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p(priv)
           where has_table_privilege('authenticated', 'public.booking_emails', p.priv)),
          0, '4 authenticated has no write, truncate, references or trigger privilege on booking_emails');
select is((select count(*)::int
           from unnest(array['public.booking_settings', 'public.property_booking_settings']) t(tbl)
           cross join unnest(array['delete', 'truncate', 'references', 'trigger']) p(priv)
           where has_table_privilege('authenticated', t.tbl, p.priv)),
          0, '5 authenticated has no delete, truncate, references or trigger privilege on the settings tables');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$select * from public.booking_emails$$, '42501', null, '6 anon cannot read booking_emails');
select throws_ok($$select * from public.booking_settings$$, '42501', null, '7 anon cannot read booking_settings');
select throws_ok($$select * from public.property_booking_settings$$, '42501', null, '8 anon cannot read property_booking_settings');
select throws_ok($$select * from public.claim_due_emails()$$, '42501', null, '9 anon cannot call claim_due_emails');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
select throws_ok($$select * from public.record_booking_refund('aaaaaaaa-3333-0000-0000-000000000010', 100, 're_x')$$,
  '42501', null, '10 authenticated cannot call record_booking_refund');
select throws_ok($$select public.anonymize_old_guest_data(1)$$, '42501', null, '11 authenticated cannot call anonymize_old_guest_data');
reset role;

-- Defaults and constraints (12) ------------------------------------------------------------------------
select is((select s.timezone || '/' || s.pre_arrival_days_before || '/' || s.checkin_instructions_days_before || '/'
                  || s.checkin_instructions_send_hour || '/' || s.thank_you_days_after || '/' || s.thank_you_send_hour || '/'
                  || s.full_refund_days || '/' || s.partial_refund_days || '/' || s.partial_refund_percent
           from public.property_booking_settings s where s.property_id = 'aaaaaaaa-1111-0000-0000-000000000004'),
          'America/New_York/7/1/10/1/10/7/2/50', '12 property settings are created with the decided defaults');
select is((select s.notify_owner_on_booking::text || '/' || s.guest_data_retention_months || '/' || s.stays_indexable::text
           from public.booking_settings s where s.account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          'true/24/false', '13 account settings are created with the decided defaults');
select throws_ok($$update public.property_booking_settings set timezone = 'Mars/Base' where property_id = 'aaaaaaaa-1111-0000-0000-000000000004'$$,
  '23514', null, '14 an unknown timezone is rejected');
select throws_ok($$update public.property_booking_settings set full_refund_days = 1, partial_refund_days = 2 where property_id = 'aaaaaaaa-1111-0000-0000-000000000004'$$,
  '23514', null, '15 partial_refund_days above full_refund_days is rejected');
select throws_ok($$update public.property_booking_settings set partial_refund_percent = 101 where property_id = 'aaaaaaaa-1111-0000-0000-000000000004'$$,
  '23514', null, '16 a refund percent above 100 is rejected');
select throws_ok($$update public.property_booking_settings set full_refund_days = -1 where property_id = 'aaaaaaaa-1111-0000-0000-000000000004'$$,
  '23514', null, '17 negative days are rejected');
select throws_ok($$update public.booking_settings set guest_data_retention_months = 0 where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$,
  '23514', null, '18 retention under one month is rejected');
select throws_ok($$update public.property_booking_settings set checkin_instructions = repeat('x', 4001) where property_id = 'aaaaaaaa-1111-0000-0000-000000000004'$$,
  '23514', null, '19 check-in instructions over 4000 characters are rejected');
select throws_ok($$update public.property_booking_settings set thank_you_template = repeat('x', 4001) where property_id = 'aaaaaaaa-1111-0000-0000-000000000004'$$,
  '23514', null, '20 a template over 4000 characters is rejected');
select lives_ok($$insert into public.booking_emails (account_id, booking_id, email_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000007', 'thank_you')$$,
  '21 a log row can be written by the owner role');
select throws_ok($$insert into public.booking_emails (account_id, booking_id, email_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000007', 'thank_you')$$,
  '23505', null, '22 a second log row for the same booking and type is rejected');
select throws_ok($$insert into public.booking_emails (account_id, booking_id, email_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000007', 'bogus')$$,
  '23514', null, '23 an unknown email type is rejected');
update public.booking_emails set last_error = 'failed for old@example.com'
  where booking_id = 'aaaaaaaa-3333-0000-0000-000000000007';
select is((select cancelled_at from public.bookings where id = 'aaaaaaaa-3333-0000-0000-000000000004'),
          '2032-05-01T00:00:00Z'::timestamptz, '24 an explicit cancelled_at is kept');

-- Email timeline (service_role) -----------------------------------------------------------------------------
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';

create temp table c1 as select * from public.claim_due_emails(100, '2032-06-01T00:00:00Z');
select is((select array_agg(email_type order by email_type) from c1 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'),
          array['confirmation', 'owner_new_booking']::text[], '25 a confirmed online booking gets confirmation + owner emails');
select is((select to_email from c1 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001' and email_type = 'owner_new_booking'),
          'owner@example.com', '26 the owner email goes to the owner address');
select is((select to_email || '/' || guest_first_name || '/' || property_title || '/' || nights || '/' || total_cents || '/' || full_refund_days
           from c1 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001' and email_type = 'confirmation'),
          'g1@example.com/Ann/Sunny Cabin/4/100000/7', '27 the confirmation row has what is needed to render it');
select is((select array_agg(email_type order by email_type) from c1 where booking_id = 'bbbbbbbb-3333-0000-0000-000000000012'),
          array['confirmation']::text[], '28 owner emails are skipped when the account turns them off');
select is((select count(*)::int from c1 where booking_id in
            ('aaaaaaaa-3333-0000-0000-000000000004', 'aaaaaaaa-3333-0000-0000-000000000005', 'aaaaaaaa-3333-0000-0000-000000000006')),
          0, '29 cancelled (a month ago), expired and pending bookings get nothing');
select is((select count(*)::int from c1 where booking_id in
            ('aaaaaaaa-3333-0000-0000-000000000007', 'aaaaaaaa-3333-0000-0000-000000000009', 'bbbbbbbb-3333-0000-0000-000000000009')),
          0, '30 long-finished stays get nothing');

create temp table c2 as select * from public.claim_due_emails(100, '2032-06-01T00:00:00Z');
select is((select count(*)::int from c2 where booking_id in
            ('aaaaaaaa-3333-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000002',
             'aaaaaaaa-3333-0000-0000-000000000003', 'bbbbbbbb-3333-0000-0000-000000000012')),
          0, '31 claiming twice returns nothing the second time');
reset role;
select is((select count(*)::int from public.booking_emails
           where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001' and status = 'sending' and attempts = 1),
          2, '32 claimed emails are logged as sending, attempt 1');
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';

-- Property A1 is New York time: pre-arrival 2032-06-03 10:00 EDT = 14:00Z
create temp table c3 as select * from public.claim_due_emails(100, '2032-06-03T13:59:00Z');
create temp table c4 as select * from public.claim_due_emails(100, '2032-06-03T14:00:00Z');
select is((select count(*)::int from c3 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'),
          0, '33 pre-arrival is not due one minute early');
select is((select array_agg(email_type) from c4 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'),
          array['pre_arrival']::text[], '34 pre-arrival is due at 10:00 property time, 7 days before');
create temp table c5 as select * from public.claim_due_emails(100, '2032-06-09T13:59:00Z');
create temp table c6 as select * from public.claim_due_emails(100, '2032-06-09T14:00:00Z');
select is((select count(*)::int from c5 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'),
          0, '35 check-in instructions are not due one minute early');
select is((select array_agg(email_type) from c6 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'),
          array['checkin_instructions']::text[], '36 check-in instructions are due 1 day before at 10:00');
select is((select checkin_instructions || '|' || template_text from c6
           where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001' and email_type = 'checkin_instructions'),
          'Door code 1234|Hi {{first_name}}', '37 instructions text and the template override come back with the row');
create temp table c7 as select * from public.claim_due_emails(100, '2032-06-15T13:59:00Z');
create temp table c8 as select * from public.claim_due_emails(100, '2032-06-15T14:00:00Z');
select is((select count(*)::int from c7 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'),
          0, '38 thank-you is not due one minute early');
select is((select array_agg(email_type) from c8 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'),
          array['thank_you']::text[], '39 thank-you is due 1 day after check-out at 10:00');

-- Property A2 is Pacific/Auckland (UTC+12 in July): instructions 2032-07-09 10:00 NZST = 2032-07-08 22:00Z
create temp table c10 as select * from public.claim_due_emails(100, '2032-07-08T21:59:00Z');
create temp table c11 as select * from public.claim_due_emails(100, '2032-07-08T22:00:00Z');
select is((select count(*)::int from c10 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000002' and email_type = 'checkin_instructions'),
          0, '40 the property timezone is used: not due at 21:59Z for Auckland');
select is((select count(*)::int from c11 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000002' and email_type = 'checkin_instructions'),
          1, '41 the property timezone is used: due at 22:00Z for Auckland');

-- Property A3 has all three optional emails switched off
create temp table c12 as select * from public.claim_due_emails(100, '2032-08-10T00:00:00Z');
create temp table c13 as select * from public.claim_due_emails(100, '2032-08-13T15:00:00Z');
select is((select count(*)::int from c12 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000003'), 0, '42 switched-off emails are not sent (before check-in)');
select is((select count(*)::int from c13 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000003'), 0, '43 switched-off thank-you is not sent');
reset role;
update public.property_booking_settings set thank_you_enabled = true where property_id = 'aaaaaaaa-1111-0000-0000-000000000003';
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
create temp table c14 as select * from public.claim_due_emails(100, '2032-08-13T15:00:00Z');
select is((select count(*)::int from c14 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000003' and email_type = 'thank_you'),
          1, '44 switching the thank-you back on makes it due');
reset role;
select is((select array_agg(email_type order by email_type) from public.booking_emails where booking_id = 'aaaaaaaa-3333-0000-0000-000000000003'),
          array['confirmation', 'owner_new_booking', 'thank_you']::text[], '45 the log for the switched-off property holds only what was sent');
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';

-- A booking made after the reminder time never gets a stale pre-arrival
create temp table c15 as select * from public.claim_due_emails(100, '2032-07-16T00:00:00Z');
select is((select count(*)::int from c15 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000013'), 0, '46 a late booking gets no stale pre-arrival');
reset role;
select is((select array_agg(email_type order by email_type) from public.booking_emails where booking_id = 'aaaaaaaa-3333-0000-0000-000000000013'),
          array['confirmation', 'owner_new_booking']::text[], '47 a late booking only has its confirmation emails');
select is((select count(*)::int from public.booking_emails
           where booking_id in ('aaaaaaaa-3333-0000-0000-000000000005', 'aaaaaaaa-3333-0000-0000-000000000006')),
          0, '48 expired and pending bookings never reach the log');
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';

-- Cancellation emails
create temp table c16 as select * from public.claim_due_emails(100, '2032-05-01T00:05:00Z');
create temp table c17 as select * from public.claim_due_emails(100, '2032-05-01T00:11:00Z');
select is((select count(*)::int from c16 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000004'),
          0, '49 a cancellation email waits 10 minutes for the refund to be recorded');
select is((select array_agg(email_type) from c17 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000004'),
          array['cancellation']::text[], '50 then the cancellation email is claimed');
create temp table rf11 as select * from public.record_booking_refund('aaaaaaaa-3333-0000-0000-000000000011', 10000, 're_bk11', 'guest cancelled');
create temp table c18 as select * from public.claim_due_emails(100, '2032-05-02T00:01:00Z');
select is((select refunded_cents || '/' || paid_cents from c18
           where booking_id = 'aaaaaaaa-3333-0000-0000-000000000011' and email_type = 'cancellation'),
          '10000/30000', '51 a recorded refund makes the cancellation email due at once and states the refund');

-- Results and retries ---------------------------------------------------------------------------------------------
select is((select public.mark_email_result('aaaaaaaa-3333-0000-0000-000000000001', 'pre_arrival', true, 'prov_1', null)),
          true, '52 a successful send is recorded');
reset role;
select is((select status || '/' || provider_id || '/' || (sent_at is not null)::text from public.booking_emails
           where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001' and email_type = 'pre_arrival'),
          'sent/prov_1/true', '53 the row is sent with its provider id and time');
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
select is((select public.mark_email_result('aaaaaaaa-3333-0000-0000-000000000001', 'pre_arrival', false, null, 'late')),
          false, '54 a sent email cannot be changed afterwards');
select is((select public.mark_email_result('aaaaaaaa-3333-0000-0000-000000000001', 'checkin_instructions', false, null, 'smtp down')),
          true, '55 a failure is recorded');
select is((select public.mark_email_result('aaaaaaaa-3333-0000-0000-000000000001', 'thank_you', null, null, 'guest opted out')),
          true, '56 an email can be marked skipped');
reset role;
select is((select string_agg(email_type || '=' || status, ',' order by email_type) from public.booking_emails
           where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'),
          'checkin_instructions=failed,confirmation=sending,owner_new_booking=sending,pre_arrival=sent,thank_you=skipped',
          '57 the log shows each email in its state');
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
create temp table c20 as select * from public.claim_due_emails(100, '2032-06-15T14:00:00Z');
select is((select count(*)::int from c20 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'),
          0, '58 nothing is retried before 15 minutes have passed');
reset role;
update public.booking_emails set claimed_at = now() - interval '20 minutes'
  where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001' and email_type in ('checkin_instructions', 'pre_arrival', 'thank_you');
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
create temp table c21 as select * from public.claim_due_emails(100, '2032-06-15T14:00:00Z');
select is((select array_agg(email_type || '/' || attempts) from c21 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'),
          array['checkin_instructions/2']::text[], '59 only the failed email is retried (sent and skipped never are), attempt 2');
reset role;
update public.booking_emails set claimed_at = now() - interval '20 minutes'
  where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001' and email_type = 'confirmation';
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
create temp table c22 as select * from public.claim_due_emails(100, '2032-06-15T14:00:00Z');
select is((select array_agg(email_type || '/' || attempts) from c22 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'),
          array['confirmation/2']::text[], '60 a stale sending email (crashed sender) becomes claimable again');
reset role;
update public.booking_emails set claimed_at = now() - interval '20 minutes', attempts = 5
  where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001' and email_type = 'confirmation';
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
create temp table c23 as select * from public.claim_due_emails(100, '2032-06-15T14:00:00Z');
select is((select count(*)::int from c23 where booking_id = 'aaaaaaaa-3333-0000-0000-000000000001'),
          0, '61 after 5 attempts an email is not retried again');

-- Refund math (policy 7 / 2 / 50 percent; paid 100001 so 50% is 50000.5 and rounds up) -------------------------------
select is((select public.compute_refund_cents('aaaaaaaa-3333-0000-0000-000000000010', '2032-09-13')), 100001::bigint, '62 7 days before check-in: full refund');
select is((select public.compute_refund_cents('aaaaaaaa-3333-0000-0000-000000000010', '2032-09-14')), 50001::bigint, '63 6 days before: partial, rounded half up');
select is((select public.compute_refund_cents('aaaaaaaa-3333-0000-0000-000000000010', '2032-09-18')), 50001::bigint, '64 2 days before: still partial');
select is((select public.compute_refund_cents('aaaaaaaa-3333-0000-0000-000000000010', '2032-09-19')), 0::bigint, '65 1 day before: no refund');
select is((select public.compute_refund_cents('aaaaaaaa-3333-0000-0000-000000000010', '2032-09-21')), 0::bigint, '66 after check-in: no refund');
select is((select public.compute_refund_cents('aaaaaaaa-3333-0000-0000-0000000000ff', '2032-09-13')), 0::bigint, '67 an unknown booking refunds 0');
select is((select public.compute_refund_cents('aaaaaaaa-3333-0000-0000-000000000010')), 100001::bigint, '68 the default date is today, far before a 2032 check-in');
select is((select paid_cents || '/' || refunded_cents || '/' || refundable_cents || '/' || stripe_payment_intent_id
           from public.get_booking_refund_context('aaaaaaaa-3333-0000-0000-000000000010')),
          '100001/0/100001/pi_bk10', '69 refund context before any refund');
select is((select count(*)::int from public.get_booking_refund_context('aaaaaaaa-3333-0000-0000-0000000000ff')), 0, '70 refund context for an unknown booking is empty');

select is((select result from public.record_booking_refund('aaaaaaaa-3333-0000-0000-000000000010', 30000, 're_bk10_a', 'guest cancelled')),
          'recorded', '71 a refund is recorded');
select is((select result from public.record_booking_refund('aaaaaaaa-3333-0000-0000-000000000010', 30000, 're_bk10_a', 'guest cancelled')),
          'duplicate', '72 recording the same Stripe refund again changes nothing');
select is((select refunded_cents || '/' || refundable_cents from public.record_booking_refund('aaaaaaaa-3333-0000-0000-000000000010', 30000, 're_bk10_a')),
          '30000/70001', '73 the duplicate reports the current totals');
reset role;
select is((select count(*)::int from public.booking_payments where booking_id = 'aaaaaaaa-3333-0000-0000-000000000010' and kind = 'refund'),
          1, '74 only one refund row exists');
select is((select kind || '/' || method || '/' || amount_cents || '/' || stripe_refund_id || '/' || stripe_payment_intent_id
           from public.booking_payments where booking_id = 'aaaaaaaa-3333-0000-0000-000000000010' and kind = 'refund'),
          'refund/other/30000/re_bk10_a/pi_bk10', '75 the refund row carries the Stripe ids');
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
select is((select paid_cents || '/' || refunded_cents || '/' || refundable_cents from public.get_booking_refund_context('aaaaaaaa-3333-0000-0000-000000000010')),
          '100001/30000/70001', '76 refund context after a refund');
select is((select public.compute_refund_cents('aaaaaaaa-3333-0000-0000-000000000010', '2032-09-13')), 70001::bigint, '77 a full refund is limited to what is still refundable');
select is((select public.compute_refund_cents('aaaaaaaa-3333-0000-0000-000000000010', '2032-09-14')), 20001::bigint, '78 a partial refund subtracts what was already refunded');
select is((select result from public.record_booking_refund('aaaaaaaa-3333-0000-0000-000000000010', 70002, 're_bk10_x')), 'exceeds_refundable', '79 a refund above the refundable amount is refused');
select is((select result from public.record_booking_refund('aaaaaaaa-3333-0000-0000-000000000010', 0, 're_bk10_y')), 'invalid_input', '80 a zero amount is invalid');
select is((select result from public.record_booking_refund('aaaaaaaa-3333-0000-0000-000000000010', 100, '  ')), 'invalid_input', '81 a blank Stripe refund id is invalid');
select is((select result from public.record_booking_refund('aaaaaaaa-3333-0000-0000-0000000000ff', 100, 're_nf')), 'not_found', '82 an unknown booking is not_found');
select is((select result from public.record_booking_refund('aaaaaaaa-3333-0000-0000-000000000011', 100, 're_bk10_a')), 'invalid_input', '83 a Stripe refund id already used by another booking is refused');
select is((select result || '/' || refundable_cents from public.record_booking_refund('aaaaaaaa-3333-0000-0000-000000000010', 70001, 're_bk10_b')),
          'recorded/0', '84 the full remaining amount can be refunded');
select is((select public.compute_refund_cents('aaaaaaaa-3333-0000-0000-000000000010', '2032-09-13')), 0::bigint, '85 nothing is left to refund afterwards');

select is((select public.compute_refund_cents('aaaaaaaa-3333-0000-0000-000000000014', '2032-09-22')), 10000::bigint, '86 with equal full and partial days, 3 days before is a full refund');
select is((select public.compute_refund_cents('aaaaaaaa-3333-0000-0000-000000000014', '2032-09-23')), 0::bigint, '87 and 2 days before is nothing');

-- Staff cancel is a plain status update and does not refund ----------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select lives_ok($$update public.bookings set status = 'cancelled' where id = 'aaaaaaaa-3333-0000-0000-000000000014'$$,
  '88 staff can cancel a booking by updating its status');
reset role;
select is((select (b.cancelled_at is not null)::text || '/' || (select count(*) from public.booking_payments bp
                                                                where bp.booking_id = b.id and bp.kind = 'refund')
           from public.bookings b where b.id = 'aaaaaaaa-3333-0000-0000-000000000014'),
          'true/0', '89 cancelling stamps cancelled_at and creates no refund');

-- Anonymize ----------------------------------------------------------------------------------------------------------------
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
create temp table an1 as select public.anonymize_old_guest_data() as n;
select ok((select n from an1) >= 2, '90 retention from each account setting anonymizes the old bookings of account A');
reset role;
select is((select guest_name || '/' || coalesce(guest_email, 'null') || '/' || coalesce(guest_phone, 'null') || '/' || coalesce(notes, 'null')
                  || '/' || (anonymized_at is not null)::text || '/' || total_cents || '/' || check_in
           from public.bookings where id = 'aaaaaaaa-3333-0000-0000-000000000007'),
          'Former guest/null/null/null/true/70000/2020-03-01', '91 personal data is blanked, amounts and dates are kept');
select is((select guest_name from public.bookings where id = 'bbbbbbbb-3333-0000-0000-000000000009'),
          'Bee Mid', '92 account B keeps its guest (its own 120-month retention)');
select is((select guest_name || '/' || guest_email from public.bookings where id = 'aaaaaaaa-3333-0000-0000-000000000001'),
          'Ann Guest/g1@example.com', '93 recent bookings are untouched');
select is((select last_error from public.booking_emails where booking_id = 'aaaaaaaa-3333-0000-0000-000000000007'),
          null, '94 error text on the email log is cleared too');
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
create temp table an2 as select public.anonymize_old_guest_data(24) as n;
create temp table an3 as select public.anonymize_old_guest_data(24) as n;
create temp table an4 as select public.anonymize_old_guest_data(0) as n;
select ok((select n from an2) >= 1, '95 an explicit month count overrides the account setting');
select is((select n from an3), 0, '96 running it again changes nothing');
select is((select n from an4), 0, '97 a month count under 1 does nothing');
reset role;
select is((select guest_name from public.bookings where id = 'bbbbbbbb-3333-0000-0000-000000000009'),
          'Former guest', '98 account B is anonymized once the override applies');

-- RLS isolation ---------------------------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
select is((select count(*)::int from public.booking_emails where account_id = 'aaaaaaaa-0000-0000-0000-000000000001')
          + (select count(*)::int from public.booking_settings where account_id = 'aaaaaaaa-0000-0000-0000-000000000001')
          + (select count(*)::int from public.property_booking_settings where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          0, '99 another account sees none of this account''s email log or settings');
select throws_ok($$insert into public.booking_settings (account_id) values ('aaaaaaaa-0000-0000-0000-000000000001')$$,
  '42501', null, '100 another account cannot create settings for this account');
select lives_ok($$update public.booking_settings set owner_notification_email = 'hacker@example.com'
                  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$,
  '101 another account updating this account''s booking settings is silently a no-op');
select lives_ok($$update public.property_booking_settings set checkin_instructions = 'hacked'
                  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$,
  '102 another account updating this account''s property settings is silently a no-op');
reset role;
select is((select a.owner_notification_email || '|' || s.checkin_instructions
           from public.booking_settings a, public.property_booking_settings s
           where a.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and s.property_id = 'aaaaaaaa-1111-0000-0000-000000000001'),
          'owner@example.com|Door code 1234', '103 neither value changed');

set local role authenticated;
set local request.jwt.claims = '{"sub":"user_m","role":"authenticated"}';
select lives_ok($$update public.property_booking_settings set checkin_instructions = 'member edit'
                  where property_id = 'aaaaaaaa-1111-0000-0000-000000000001'$$,
  '104 a member of the account can edit property settings');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select lives_ok($$update public.booking_settings set owner_notification_email = 'new-owner@example.com'
                  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$,
  '105 staff can edit their account settings');
select ok((select count(*) from public.booking_emails) > 0, '106 staff can read the email log of their account');
select throws_ok($$insert into public.booking_emails (account_id, booking_id, email_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000013', 'cancellation')$$,
  '42501', null, '107 staff cannot write to the email log');
select throws_ok($$delete from public.booking_settings where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$,
  '42501', null, '108 staff cannot delete account settings');
reset role;
select is((select a.owner_notification_email || '|' || s.checkin_instructions
           from public.booking_settings a, public.property_booking_settings s
           where a.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and s.property_id = 'aaaaaaaa-1111-0000-0000-000000000001'),
          'new-owner@example.com|member edit', '109 staff edits were saved');
select * from finish();
rollback;
