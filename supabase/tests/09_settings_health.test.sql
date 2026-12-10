begin;
select plan(98);

-- Phase 6B-2: audit of settings/payments, feature_flags, job_runs, admin_system_health.
-- Fixture ids: A = aaaaaaaa-0000-0000-0000-000000000001, B = bbbbbbbb-0000-0000-0000-000000000002.
-- Users: user_a owner of A, user_m plain member (Member role), user_adm member with a role holding admin read+update,
-- user_b owner of B, user_pa platform admin (member of nothing).
-- Property A2 (...1111...02) is the short-term rental. Bookings in A: S staff confirmed (...3333...01),
-- P public confirmed (...02), H public hold running (...03), HX public hold expired (...04). BB is B's booking.
-- job_runs fixtures use times in 2095 and 2100 so they are always the newest rows.

-- Fixtures (as postgres: no JWT, so everything below is system work) ----------------------------------------
insert into public.accounts (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Account A', 'user_a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Account B', 'user_b');
-- Plan tiers: this file is not about plan limits, so its accounts get everything (rolled back at the end).
insert into public.account_subscriptions (account_id, plan, status, comped)
  select id, 'portfolio', 'active', true from public.accounts on conflict (account_id) do nothing;
insert into public.users (id, email, full_name) values
  ('user_a', 'a@example.com', 'Ann Owner');
insert into public.accounts_memberships (account_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_m', 'member'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_adm', 'member'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'user_b', 'owner');
insert into public.account_roles (id, account_id, name, description) values
  ('aaaaaaaa-9999-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Admin-lite', 'test admin');
insert into public.role_permissions (role_id, entity, can_read, can_update) values
  ('aaaaaaaa-9999-0000-0000-000000000001', 'admin', true, true);
update public.accounts_memberships m set role_id = 'aaaaaaaa-9999-0000-0000-000000000001'
 where m.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and m.user_id = 'user_adm';
insert into private.platform_admins (user_id) values ('user_pa');

insert into public.properties (id, account_id, name, address_line1, city, state, postal_code, property_type, created_by) values
  ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Prop A1', '1 A St', 'Austin', 'TX', '78701', 'long_term_rental', 'user_a'),
  ('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Prop A2 STR', '2 A St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a'),
  ('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'Prop B1', '1 B St', 'Dallas', 'TX', '75201', 'short_term_rental', 'user_b');
insert into public.tenants (id, account_id, full_name, created_by) values
  ('aaaaaaaa-2222-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Tina Tenant', 'user_a');
insert into public.leases (id, account_id, property_id, primary_tenant_id, start_date, monthly_rent_cents, due_day, created_by) values
  ('aaaaaaaa-4444-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001',
   'aaaaaaaa-2222-0000-0000-000000000001', '2032-01-01', 100000, 1, 'user_a');
insert into public.bookings (id, account_id, property_id, guest_name, guest_email, guest_phone, check_in, check_out,
                             nightly_rate_cents, total_cents, notes, created_by, source, status, hold_expires_at, created_at) values
  ('aaaaaaaa-3333-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002',
   'Ann Guest', 'guest@example.com', '555-0101', '2032-06-10', '2032-06-14', 25000, 100000, 'likes quiet', 'user_a', 'staff', 'confirmed', null, now()),
  ('aaaaaaaa-3333-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002',
   'Pat Public', 'p@example.com', null, '2032-08-01', '2032-08-03', 25000, 50000, null, 'system:public', 'public', 'confirmed', null, now()),
  ('aaaaaaaa-3333-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002',
   'Hold Guest', 'h@example.com', null, '2032-09-01', '2032-09-03', 25000, 50000, null, 'system:public', 'public', 'pending_payment', now() + interval '1 hour', now()),
  ('aaaaaaaa-3333-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002',
   'Old Hold', 'o@example.com', null, '2032-10-01', '2032-10-03', 25000, 50000, null, 'system:public', 'public', 'pending_payment', now() - interval '1 hour', now() - interval '2 hours'),
  ('bbbbbbbb-3333-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000001',
   'B Guest', null, null, '2032-06-10', '2032-06-14', 25000, 100000, null, 'user_b', 'staff', 'confirmed', null, now());

-- Email log: A has 1 sending, 1 recent failure, 1 old failure, 1 sent. B has 1 recent failure.
insert into public.booking_emails (account_id, booking_id, email_type, status, sent_at, updated_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 'confirmation', 'sending', null, now()),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 'pre_arrival', 'failed', null, now()),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 'checkin_instructions', 'failed', null, now() - interval '10 days'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001', 'thank_you', 'sent', now(), now()),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-3333-0000-0000-000000000001', 'confirmation', 'failed', null, now());

-- Stripe events: e1 belongs to a booking of A, e2 to a booking of B, e3 has no booking (newest overall).
insert into public.stripe_events (event_id, type, received_at, booking_id) values
  ('evt_6b2_1', 'checkout.session.completed', '2099-01-01 00:00+00', 'aaaaaaaa-3333-0000-0000-000000000001'),
  ('evt_6b2_2', 'charge.refunded', '2099-06-01 00:00+00', 'bbbbbbbb-3333-0000-0000-000000000001'),
  ('evt_6b2_3', 'ignored.event', '2099-12-01 00:00+00', null);

create temp table t_h (who text, h jsonb);
grant all on t_h to public;

-- Audit triggers -----------------------------------------------------------------------------------------------
select is((select count(*)::int from pg_trigger
           where tgname = 'audit_row' and not tgisinternal
             and tgrelid in ('public.booking_settings'::regclass, 'public.property_booking_settings'::regclass,
                             'public.rent_payments'::regclass, 'public.booking_payments'::regclass,
                             'public.feature_flags'::regclass)),
          5, '1 the audit trigger is on booking_settings, property_booking_settings, rent_payments, booking_payments and feature_flags');
select is((select count(*)::int from public.audit_log a
           where a.entity = 'property_booking_settings' and a.action = 'insert'
             and a.record_id = 'aaaaaaaa-1111-0000-0000-000000000002'
             and a.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and a.actor_user_id is null),
          1, '2 the automatically created property settings row is audited (system work: no actor, property id as record id)');
select is((select count(*)::int from public.audit_log a
           where a.entity = 'booking_settings' and a.action = 'insert'
             and a.record_id = 'aaaaaaaa-0000-0000-0000-000000000001'
             and a.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and a.actor_user_id is null),
          1, '3 the automatically created account settings row is audited (account id as record id)');

set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
with u as (update public.booking_settings set stays_indexable = true
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 1, '4 owner updates account settings') from u;
with u as (update public.property_booking_settings set full_refund_days = 10, checkin_instructions = 'Door code 1234'
           where property_id = 'aaaaaaaa-1111-0000-0000-000000000002' returning 1)
  select is(count(*)::int, 1, '5 owner updates property settings') from u;
select lives_ok($$insert into public.rent_payments (id, account_id, lease_id, amount_cents, paid_on, period_month, method, created_by)
  values ('aaaaaaaa-6666-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-4444-0000-0000-000000000001',
          1000, '2032-01-02', '2032-01-01', 'cash', 'user_a')$$, '6 owner records a rent payment');
with u as (update public.rent_payments set amount_cents = 1500 where id = 'aaaaaaaa-6666-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 1, '7 owner edits the rent payment') from u;
with d as (delete from public.rent_payments where id = 'aaaaaaaa-6666-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 1, '8 owner deletes the rent payment') from d;
select lives_ok($$insert into public.booking_payments (id, account_id, booking_id, amount_cents, paid_on, kind, method, note, created_by, stripe_payment_intent_id)
  values ('aaaaaaaa-7777-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-3333-0000-0000-000000000001',
          10000, '2032-06-01', 'payment', 'cash', 'Paid by Ann Guest', 'user_a', 'pi_6b2_1')$$, '9 owner records a booking payment');
reset role;

select is((select a.actor_user_id || '/' || (a.old_data ->> 'stays_indexable') || '/' || (a.new_data ->> 'stays_indexable')
           from public.audit_log a
           where a.entity = 'booking_settings' and a.action = 'update' and a.actor_user_id = 'user_a'
             and a.account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          'user_a/false/true', '10 a settings change is audited with actor, entity, account and old/new values');
select is((select a.actor_user_id || '/' || (a.old_data ->> 'full_refund_days') || '/' || (a.new_data ->> 'full_refund_days')
           from public.audit_log a
           where a.entity = 'property_booking_settings' and a.action = 'update' and a.actor_user_id = 'user_a'
             and a.record_id = 'aaaaaaaa-1111-0000-0000-000000000002'
             and a.account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          'user_a/7/10', '11 a property settings change is audited (property id as record id)');
select is((select count(*)::int from public.audit_log a
           where a.entity = 'property_booking_settings'
             and (jsonb_exists(a.old_data, 'checkin_instructions') or jsonb_exists(a.new_data, 'checkin_instructions'))),
          0, '12 check-in instructions (door codes) are never copied into the audit log');
select is((select a.actor_user_id || '/' || a.account_id::text from public.audit_log a
           where a.entity = 'rent_payments' and a.action = 'insert' and a.record_id = 'aaaaaaaa-6666-0000-0000-000000000001'),
          'user_a/aaaaaaaa-0000-0000-0000-000000000001', '13 a rent payment insert is audited with actor and account');
select is((select (a.old_data ->> 'amount_cents') || '>' || (a.new_data ->> 'amount_cents') from public.audit_log a
           where a.entity = 'rent_payments' and a.action = 'update' and a.record_id = 'aaaaaaaa-6666-0000-0000-000000000001'),
          '1000>1500', '14 a rent payment edit is audited with old and new amount');
select is((select (a.old_data is not null and a.new_data is null) from public.audit_log a
           where a.entity = 'rent_payments' and a.action = 'delete' and a.record_id = 'aaaaaaaa-6666-0000-0000-000000000001'),
          true, '15 a rent payment delete is audited with the old values only');
select is((select a.actor_user_id || '/' || (a.new_data ->> 'stripe_payment_intent_id') || '/' || (a.new_data ->> 'amount_cents')
           from public.audit_log a
           where a.entity = 'booking_payments' and a.action = 'insert' and a.record_id = 'aaaaaaaa-7777-0000-0000-000000000001'),
          'user_a/pi_6b2_1/10000', '16 a booking payment insert is audited and keeps the Stripe id');
select is((select jsonb_exists(a.new_data, 'note') from public.audit_log a
           where a.entity = 'booking_payments' and a.action = 'insert' and a.record_id = 'aaaaaaaa-7777-0000-0000-000000000001'),
          false, '17 the free-text payment note is not copied into the audit log');

-- System changes: no JWT, and the service role (JWT without a user).
set local request.jwt.claims = '{"role":"service_role"}';
update public.booking_settings set stays_indexable = false where account_id = 'aaaaaaaa-0000-0000-0000-000000000001';
select is((select count(*)::int from public.audit_log a
           where a.entity = 'booking_settings' and a.action = 'update' and a.actor_user_id is null
             and a.account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          1, '18 a settings change without a signed-in user is audited with no actor (shown as System)');
create temp table t_ref (result text, booking_id uuid, refunded_cents bigint, refundable_cents bigint);
grant all on t_ref to public;
set local role service_role;
insert into t_ref select * from public.record_booking_refund('aaaaaaaa-3333-0000-0000-000000000001', 500, 're_6b2_1', 'test');
reset role;
select is((select result from t_ref), 'recorded', '19 the service role refund path still works with the audit trigger');
select is((select count(*)::int from public.audit_log a
           where a.entity = 'booking_payments' and a.action = 'insert' and a.actor_user_id is null
             and a.new_data ->> 'stripe_refund_id' = 're_6b2_1' and a.new_data ->> 'kind' = 'refund'
             and a.account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          1, '20 a refund written by the service role is audited with no actor and the right account');
select is((select jsonb_exists(a.new_data, 'note') from public.audit_log a
           where a.entity = 'booking_payments' and a.new_data ->> 'stripe_refund_id' = 're_6b2_1'),
          false, '21 the refund note is not copied into the audit log either');
select is((select string_agg(distinct a.account_id::text, ',') from public.audit_log a
           where a.entity = 'booking_settings' and a.record_id = 'bbbbbbbb-0000-0000-0000-000000000002'),
          'bbbbbbbb-0000-0000-0000-000000000002', '22 account B settings audit rows carry account B');

set local role authenticated;
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
select is((select count(*)::int from public.audit_log a
           where a.account_id = 'aaaaaaaa-0000-0000-0000-000000000001'
             and a.entity in ('booking_settings', 'property_booking_settings', 'rent_payments', 'booking_payments', 'feature_flags')),
          0, '23 user B sees none of account A''s settings or payment audit rows');
select ok((select count(*) from public.audit_log a
           where a.account_id = 'bbbbbbbb-0000-0000-0000-000000000002' and a.entity = 'booking_settings') > 0,
  '24 user B sees their own settings audit rows');
set local request.jwt.claims = '{"sub":"user_m","role":"authenticated"}';
select is((select count(*)::int from public.audit_log a
           where a.entity in ('booking_settings', 'property_booking_settings', 'rent_payments', 'booking_payments', 'feature_flags')),
          0, '25 a plain member cannot read the audit log');
reset role;

-- feature_flags ---------------------------------------------------------------------------------------------------------
select is((select count(*)::int from pg_class
           where oid in ('public.feature_flags'::regclass, 'public.job_runs'::regclass) and relrowsecurity),
          2, '26 RLS is enabled on feature_flags and job_runs');
select is((select count(*)::int
           from unnest(array['public.feature_flags', 'public.job_runs']) t(tbl)
           cross join unnest(array['select', 'insert', 'update', 'delete']) p(priv)
           where has_table_privilege('anon', t.tbl, p.priv)),
          0, '27 anon has no privilege on feature_flags or job_runs');
select is((select count(*)::int
           from unnest(array['truncate', 'references', 'trigger']) p(priv)
           where has_table_privilege('authenticated', 'public.feature_flags', p.priv)),
          0, '28 authenticated cannot truncate or alter feature_flags');

set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select lives_ok($$insert into public.feature_flags (account_id, key, enabled)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'checkout_v2', true)$$, '29 an owner can create a flag');
select is((select f.updated_by from public.feature_flags f
           where f.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and f.key = 'checkout_v2'),
          'user_a', '30 updated_by is set from the signed-in user');
select throws_ok($$insert into public.feature_flags (account_id, key, enabled)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'Bad-Key', true)$$, '23514', null, '31 a key with capitals or dashes is refused');
select throws_ok($$insert into public.feature_flags (account_id, key, enabled)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '1abc', true)$$, '23514', null, '32 a key must start with a letter');
select throws_ok($$insert into public.feature_flags (account_id, key, enabled)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'a', true)$$, '23514', null, '33 a one-character key is refused');
select throws_ok($$insert into public.feature_flags (account_id, key, enabled)
  values ('aaaaaaaa-0000-0000-0000-000000000001', repeat('a', 50), true)$$, '23514', null, '34 a 50-character key is refused');
select lives_ok($$insert into public.feature_flags (account_id, key, enabled)
  values ('aaaaaaaa-0000-0000-0000-000000000001', repeat('a', 49), false)$$, '35 a 49-character key is allowed');

set local request.jwt.claims = '{"sub":"user_m","role":"authenticated"}';
select is((select f.enabled from public.feature_flags f
           where f.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and f.key = 'checkout_v2'),
          true, '36 a plain member can read their account''s flags');
select is((select public.feature_flag('aaaaaaaa-0000-0000-0000-000000000001', 'checkout_v2')), true,
  '37 feature_flag() returns the stored value');
select is((select public.feature_flag('aaaaaaaa-0000-0000-0000-000000000001', 'missing_flag')), false,
  '38 feature_flag() returns false for a flag that does not exist');
select throws_ok($$insert into public.feature_flags (account_id, key, enabled)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'member_flag', true)$$, '42501', null,
  '39 a plain member cannot create a flag');
with u as (update public.feature_flags set enabled = false where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '40 a plain member cannot change a flag') from u;
with d as (delete from public.feature_flags where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '41 a plain member cannot delete a flag') from d;
with u as (update public.booking_settings set notify_owner_on_booking = true
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 1, '42 (by contrast) the same member can edit booking settings: flags need admin.update, not settings.update') from u;

set local request.jwt.claims = '{"sub":"user_adm","role":"authenticated"}';
select lives_ok($$insert into public.feature_flags (account_id, key, enabled, updated_by)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'adm_flag', true, 'user_spoof')$$, '43 a role with admin.update can create a flag');
select is((select f.updated_by from public.feature_flags f
           where f.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and f.key = 'adm_flag'),
          'user_adm', '44 updated_by cannot be spoofed by the client');
with u as (update public.feature_flags set enabled = false
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'adm_flag' returning 1)
  select is(count(*)::int, 1, '45 a role with admin.update can change a flag') from u;
with d as (delete from public.feature_flags
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'adm_flag' returning 1)
  select is(count(*)::int, 1, '46 a role with admin.update can delete a flag') from d;

set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
select is((select count(*)::int from public.feature_flags where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          0, '47 user B sees none of account A''s flags');
select throws_ok($$insert into public.feature_flags (account_id, key, enabled)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'evil_flag', true)$$, '42501', null, '48 user B cannot create a flag in account A');
with u as (update public.feature_flags set enabled = false where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '49 user B cannot change account A''s flags') from u;
select lives_ok($$insert into public.feature_flags (account_id, key, enabled)
  values ('bbbbbbbb-0000-0000-0000-000000000002', 'b_flag', true)$$, '50 user B can create a flag in their own account');
select is((select public.feature_flag('aaaaaaaa-0000-0000-0000-000000000001', 'checkout_v2')), false,
  '51 feature_flag() cannot read another account''s flag');

set local request.jwt.claims = '{"sub":"user_pa","role":"authenticated"}';
select is((select count(*)::int from public.feature_flags where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          0, '52 a platform admin who is not a member does not read an account''s flags');
reset role;

select is((select a.actor_user_id || '/' || a.record_id from public.audit_log a
           where a.entity = 'feature_flags' and a.action = 'insert'
             and a.record_id = 'aaaaaaaa-0000-0000-0000-000000000001:checkout_v2'),
          'user_a/aaaaaaaa-0000-0000-0000-000000000001:checkout_v2', '53 flag changes are audited (record id account:key)');
select is(has_function_privilege('anon', 'public.feature_flag(uuid, text)', 'execute')::text || '/'
          || has_function_privilege('authenticated', 'public.feature_flag(uuid, text)', 'execute')::text,
          'false/true', '54 anon cannot call feature_flag(), authenticated can');

-- job_runs -----------------------------------------------------------------------------------------------------------------
select is((select count(*)::int
           from unnest(array['anon', 'authenticated', 'service_role']) r(rolname)
           cross join unnest(array['select', 'insert', 'update', 'delete']) p(priv)
           where has_table_privilege(r.rolname, 'public.job_runs', p.priv)),
          0, '55 no API role has any direct privilege on job_runs');
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select throws_ok($$select * from public.job_runs$$, '42501', null, '56 a signed-in owner cannot read job_runs');
select throws_ok($$insert into public.job_runs (job, started_at, ok) values ('maintenance', now(), true)$$, '42501', null,
  '57 a signed-in owner cannot write job_runs');
reset role;
set local role anon;
select throws_ok($$select * from public.job_runs$$, '42501', null, '58 anon cannot read job_runs');
reset role;
select is(has_function_privilege('anon', 'public.record_job_run(text, timestamptz, timestamptz, boolean, jsonb, text)', 'execute')::text || '/'
          || has_function_privilege('authenticated', 'public.record_job_run(text, timestamptz, timestamptz, boolean, jsonb, text)', 'execute')::text || '/'
          || has_function_privilege('service_role', 'public.record_job_run(text, timestamptz, timestamptz, boolean, jsonb, text)', 'execute')::text,
          'false/false/true', '59 record_job_run can be executed by the service role only');
set local role authenticated;
select throws_ok($$select public.record_job_run('maintenance', now(), now(), true, '{}', null)$$, '42501', null,
  '60 a signed-in user cannot call record_job_run');
reset role;

set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
select lives_ok($$select public.record_job_run('expire-holds', '2095-01-01 00:00:00+00', '2095-01-01 00:00:05+00', true, '{"expired": 3}', null)$$,
  '61 the service role can record a successful run');
select lives_ok($$select public.record_job_run('expire-holds', '2095-02-01 00:00:00+00', '2095-02-01 00:00:05+00', false, '{}', 'boom')$$,
  '62 the service role can record a failed run');
select lives_ok($$select public.record_job_run('send-emails', '2095-03-01 00:00:00+00', '2095-03-01 00:00:05+00', true, '{"sent": 2, "failed": 0}', null)$$,
  '63 the service role can record an email run');
select lives_ok($$select public.record_job_run('maintenance', '2095-04-01 00:00:00+00', '2095-04-01 00:00:05+00', false, null, repeat('x', 600))$$,
  '64 a null summary and a very long error are accepted');
select throws_ok($$select public.record_job_run('cron-x', now(), now(), true, '{}', null)$$, '22023', null,
  '65 an unknown job name is refused');
select throws_ok($$select public.record_job_run('maintenance', now(), now(), true, '{"who": "a@b.co"}', null)$$, '22023', null,
  '66 a summary with text values (possible personal data) is refused');
select throws_ok($$select public.record_job_run('maintenance', now(), now(), true, '[1,2]', null)$$, '22023', null,
  '67 a summary that is not an object is refused');
select throws_ok($$select public.record_job_run('maintenance', now(), now(), null, '{}', null)$$, '22023', null,
  '68 a missing ok flag is refused');
select lives_ok($$select public.record_job_run('stripe-webhook', '2095-05-01 00:00:10+00', '2095-05-01 00:00:05+00', true, '{"events": 1}', null)$$,
  '69 a start time after the finish time is accepted (and clamped)');
reset role;
set local request.jwt.claims = '{}';

select is((select char_length(r.error) from public.job_runs r
           where r.job = 'maintenance' and r.finished_at = '2095-04-01 00:00:05+00'),
          500, '70 the error text is truncated to 500 characters');
select is((select r.summary ->> 'expired' from public.job_runs r
           where r.job = 'expire-holds' and r.finished_at = '2095-01-01 00:00:05+00'),
          '3', '71 the counts summary is stored');
select is((select r.started_at <= r.finished_at from public.job_runs r
           where r.job = 'stripe-webhook' and r.finished_at = '2095-05-01 00:00:05+00'),
          true, '72 a start after the finish was clamped to the finish');

-- admin_system_health --------------------------------------------------------------------------------------------------------
select is(has_function_privilege('anon', 'public.admin_system_health(uuid)', 'execute')::text || '/'
          || has_function_privilege('authenticated', 'public.admin_system_health(uuid)', 'execute')::text,
          'false/true', '73 anon cannot call admin_system_health, authenticated can');
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_m","role":"authenticated"}';
select throws_ok($$select public.admin_system_health('aaaaaaaa-0000-0000-0000-000000000001')$$, '42501', null,
  '74 a plain member cannot open the health page');
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
select throws_ok($$select public.admin_system_health('aaaaaaaa-0000-0000-0000-000000000001')$$, '42501', null,
  '75 an admin of another account cannot read this account''s health');
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok($$select public.admin_system_health('aaaaaaaa-0000-0000-0000-000000000001')$$, '42501', null,
  '76 a call with no signed-in user is refused');

set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
insert into t_h select 'owner_a', public.admin_system_health('aaaaaaaa-0000-0000-0000-000000000001');
set local request.jwt.claims = '{"sub":"user_adm","role":"authenticated"}';
insert into t_h select 'adm_a', public.admin_system_health('aaaaaaaa-0000-0000-0000-000000000001');
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
insert into t_h select 'b_b', public.admin_system_health('bbbbbbbb-0000-0000-0000-000000000002');
set local request.jwt.claims = '{"sub":"user_pa","role":"authenticated"}';
insert into t_h select 'pa_a', public.admin_system_health('aaaaaaaa-0000-0000-0000-000000000001');
reset role;
set local request.jwt.claims = '{}';

select is((select array_agg(k order by k collate "C") from t_h, jsonb_object_keys(t_h.h) k where who = 'owner_a'),
          array['db', 'emails', 'holds', 'jobs', 'lastStripeEvent']::text[], '77 the health result has the five agreed top-level keys');
select is((select array_agg(k order by k collate "C") from t_h, jsonb_object_keys(t_h.h -> 'emails') k where who = 'owner_a'),
          array['failedLast7Days', 'lastSentAt', 'pending']::text[], '78 emails has pending, failedLast7Days and lastSentAt');
select is((select array_agg(k order by k collate "C") from t_h, jsonb_object_keys(t_h.h -> 'holds') k where who = 'owner_a'),
          array['activePendingPayments']::text[], '79 holds has activePendingPayments');
select is((select h ->> 'db' from t_h where who = 'owner_a'), 'ok', '80 db is ok');
select is((select (h -> 'jobs') = 'null'::jsonb from t_h where who = 'owner_a'),
          true, '81 an account admin who is not a platform admin gets jobs = null');
select is((select (h -> 'jobs') = 'null'::jsonb from t_h where who = 'adm_a'),
          true, '82 a role with admin.read but no platform admin also gets jobs = null');
select is((select h -> 'emails' ->> 'failedLast7Days' from t_h where who = 'owner_a'),
          '1', '83 only A''s recent failed email counts (older failures and B''s are excluded)');
select is((select (h -> 'emails' ->> 'pending')::int from t_h where who = 'owner_a'),
          (select (select count(*)::int from public.booking_emails e
                   where e.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and e.status = 'sending')
                + (select count(*)::int from private.due_email_candidates(now()) c
                   join public.bookings b on b.id = c.booking_id
                   where b.account_id = 'aaaaaaaa-0000-0000-0000-000000000001')),
          '84 pending = emails being sent + emails due but not yet claimed');
select ok((select count(*) from private.due_email_candidates(now()) c
           join public.bookings b on b.id = c.booking_id
           where b.account_id = 'aaaaaaaa-0000-0000-0000-000000000001') >= 1,
  '85 the fixture really has due-but-unclaimed emails, so the pending count above exercised that part');
select is((select (h -> 'emails' ->> 'lastSentAt') is not null from t_h where who = 'owner_a'),
          true, '86 lastSentAt is filled when an email was sent');
select is((select h -> 'holds' ->> 'activePendingPayments' from t_h where who = 'owner_a'),
          '1', '87 only unexpired pending-payment holds are counted');
select is((select (h -> 'lastStripeEvent' ->> 'type') || '/' || (h -> 'lastStripeEvent' ->> 'scope') from t_h where who = 'owner_a'),
          'checkout.session.completed/account', '88 an account admin sees the newest Stripe event linked to their own bookings');
select is((select (h -> 'lastStripeEvent' ->> 'type') from t_h where who = 'adm_a'),
          'checkout.session.completed', '89 a role with admin.read sees the same account-scoped Stripe event');
select is((select (h -> 'emails' ->> 'failedLast7Days') || '/' || (h -> 'holds' ->> 'activePendingPayments') || '/'
                  || (h -> 'lastStripeEvent' ->> 'type') || '/' || (h -> 'lastStripeEvent' ->> 'scope')
           from t_h where who = 'b_b'),
          '1/0/charge.refunded/account', '90 account B sees only its own counts and Stripe event');
select is((select array_agg(k order by k collate "C") from t_h, jsonb_object_keys(t_h.h -> 'jobs') k where who = 'pa_a'),
          array['expire-holds', 'maintenance', 'send-emails', 'stripe-webhook']::text[], '91 a platform admin gets all four jobs');
select is((select ((j ->> 'finishedAt')::timestamptz = '2095-02-01 00:00:05+00')
                  and (j ->> 'ok') = 'false' and (j ->> 'error') = 'boom'
                  and ((j ->> 'lastSuccessAt')::timestamptz = '2095-01-01 00:00:05+00')
           from (select h -> 'jobs' -> 'expire-holds' as j from t_h where who = 'pa_a') x),
          true, '92 a job shows its last run, its error and the last time it succeeded');
select is((select ((j ->> 'ok') = 'true') and (j ->> 'error') is null
                  and (j ->> 'finishedAt')::timestamptz = (j ->> 'lastSuccessAt')::timestamptz
           from (select h -> 'jobs' -> 'send-emails' as j from t_h where who = 'pa_a') x),
          true, '93 a job whose last run succeeded has no error and lastSuccessAt equals finishedAt');
select is((select (h -> 'lastStripeEvent' ->> 'type') || '/' || (h -> 'lastStripeEvent' ->> 'scope') from t_h where who = 'pa_a'),
          'ignored.event/global', '94 a platform admin sees the newest Stripe event overall, including ones with no booking');
select is((select h -> 'emails' ->> 'failedLast7Days' from t_h where who = 'pa_a'),
          '1', '95 a platform admin''s email and hold counts are still scoped to the requested account');
select is((select count(*)::int from t_h where h::text ~ '@'), 0, '96 no email address appears anywhere in the health output');

-- Retention: only the newest 200 runs per job are kept ------------------------------------------------------------------------------
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
select lives_ok($$select public.record_job_run('send-emails', timestamptz '2100-01-01 00:00+00' + g * interval '1 minute',
                                              timestamptz '2100-01-01 00:00+00' + g * interval '1 minute', true, '{"n": 1}', null)
                   from generate_series(1, 205) g$$,
  '97 205 more runs of one job can be recorded');
reset role;
set local request.jwt.claims = '{}';
select is((select count(*)::int || '/' || min(r.started_at)::text from public.job_runs r where r.job = 'send-emails'),
          '200/' || ('2100-01-01 00:06+00'::timestamptz)::text, '98 only the newest 200 runs of the job are kept');

select * from finish();
rollback;
