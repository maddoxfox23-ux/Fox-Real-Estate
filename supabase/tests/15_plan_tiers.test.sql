begin;
select plan(40);

-- Plan tiers: who can write subscriptions, limits, feature gates, downgrade behaviour.
-- A = starter (no subscription row), B = becomes pro, C = comped portfolio.

-- Fixtures (as postgres, bypassing RLS)
insert into public.accounts (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Account A', 'user_a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Account B', 'user_b'),
  ('cccccccc-0000-0000-0000-000000000003', 'Account C', 'user_c');
insert into public.accounts_memberships (account_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_a', 'owner'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'user_b', 'owner'),
  ('cccccccc-0000-0000-0000-000000000003', 'user_c', 'owner');
insert into public.account_subscriptions (account_id, plan, status, comped) values
  ('bbbbbbbb-0000-0000-0000-000000000002', 'pro', 'active', false),
  ('cccccccc-0000-0000-0000-000000000003', 'portfolio', 'canceled', true);

-- Table access and effective plan
select ok((select relrowsecurity from pg_class where oid = 'public.account_subscriptions'::regclass), '1 RLS is on');
select is((select count(*)::int
           from unnest(array['insert', 'update', 'delete', 'truncate']) p(priv)
           cross join unnest(array['anon', 'authenticated']) r(rolname)
           where has_table_privilege(r.rolname, 'public.account_subscriptions', p.priv)),
          0, '2 anon and signed-in users have no write privilege');
select is(private.effective_plan('aaaaaaaa-0000-0000-0000-000000000001') || '/'
          || private.effective_plan('bbbbbbbb-0000-0000-0000-000000000002') || '/'
          || private.effective_plan('cccccccc-0000-0000-0000-000000000003'),
          'starter/pro/portfolio', '3 no row is starter; comped keeps its plan whatever the status');

set local role authenticated;
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
select is((select array_agg(plan) from public.account_subscriptions), array['pro'], '4 a member sees only their own subscription');
select throws_ok($$update public.account_subscriptions set plan = 'portfolio'$$, '42501', null, '5 a member cannot upgrade themselves');

-- Starter limits (user_a)
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select lives_ok($$insert into public.properties (id, account_id, name, address_line1, city, state, postal_code, property_type, created_by) values
  ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'One', '1 St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a'),
  ('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Two', '2 St', 'Austin', 'TX', '78701', 'long_term_rental', 'user_a')$$,
  '6 starter can add two properties');
select throws_ok($$insert into public.properties (account_id, name, address_line1, city, state, postal_code, property_type, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Three', '3 St', 'Austin', 'TX', '78701', 'long_term_rental', 'user_a')$$,
  'PL001', 'PLAN_LIMIT: The Starter plan allows up to 2 properties. Upgrade your plan to add more.', '7 but not a third');
select throws_ok($$insert into public.account_invites (account_id, email, invited_by)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'x@example.com', 'user_a')$$,
  'PL002', 'PLAN_LIMIT: The Starter plan allows up to 1 user, counting pending invites. Upgrade your plan to add more people.',
  '8 starter cannot invite a second user');
select throws_ok($$update public.properties set slug = 'plan-a', title = 'A', nightly_rate_cents = 100, max_guests = 2, is_published = true
  where id = 'aaaaaaaa-1111-0000-0000-000000000001'$$, 'PL003', null, '9 starter cannot publish a listing');
select throws_ok($$insert into public.account_roles (account_id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Custom')$$,
  'PL004', null, '10 starter cannot create a custom role');
select lives_ok($$update public.role_permissions set can_delete = true
  where entity = 'properties' and role_id = (select id from public.account_roles
    where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and name = 'Viewer')$$,
  '11 system role permissions can still be edited');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'gate_code', 'Gate code', 'text')$$,
  'PL005', null, '12 starter cannot create a custom field');
select throws_ok($$insert into public.form_layouts (account_id, entity, layout)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', '{"sections":[],"hidden":[]}')$$,
  'PL006', null, '13 starter cannot save a form layout');
select throws_ok($$insert into public.properties (account_id, name, address_line1, city, state, postal_code, property_type, created_by) values
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Evil', 'x', 'x', 'x', 'x', 'long_term_rental', 'user_a')$$,
  '42501', null, '14 an outsider still gets the usual permission error, not a plan error');

-- Pro limits (user_b)
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
select lives_ok($$insert into public.properties (account_id, name, address_line1, city, state, postal_code, property_type, created_by)
  select 'bbbbbbbb-0000-0000-0000-000000000002', 'P' || n, 'x', 'x', 'x', 'x', 'long_term_rental', 'user_b'
  from generate_series(1, 14) n$$, '15 pro can add 14 properties');
select lives_ok($$insert into public.properties (id, account_id, name, address_line1, city, state, postal_code, property_type, created_by,
    slug, title, nightly_rate_cents, max_guests, is_published) values
  ('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'Stay', 'x', 'x', 'x', 'x', 'short_term_rental', 'user_b',
   'plan-b-stay', 'Stay', 10000, 2, true)$$, '16 and a 15th, published');
select throws_ok($$insert into public.properties (account_id, name, address_line1, city, state, postal_code, property_type, created_by) values
  ('bbbbbbbb-0000-0000-0000-000000000002', 'P16', 'x', 'x', 'x', 'x', 'long_term_rental', 'user_b')$$,
  'PL001', null, '17 but not a 16th');
select lives_ok($$insert into public.account_invites (account_id, email, token, invited_by) values
  ('bbbbbbbb-0000-0000-0000-000000000002', 'one@example.com', 'dddddddd-0000-0000-0000-000000000001', 'user_b'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'two@example.com', 'dddddddd-0000-0000-0000-000000000002', 'user_b')$$,
  '18 pro can invite two people');
select throws_ok($$insert into public.account_invites (account_id, email, invited_by)
  values ('bbbbbbbb-0000-0000-0000-000000000002', 'three@example.com', 'user_b')$$,
  'PL002', null, '19 pending invites count toward the three users');
select lives_ok($$insert into public.account_invites (account_id, email, invited_by, expires_at)
  values ('bbbbbbbb-0000-0000-0000-000000000002', 'old@example.com', 'user_b', now() - interval '1 day')$$,
  '20 an expired invite does not count');
select throws_ok($$update public.account_invites set expires_at = now() + interval '1 day' where email = 'old@example.com'$$,
  'PL002', null, '21 and cannot be revived over the limit');
select throws_ok($$insert into public.account_roles (account_id, name) values ('bbbbbbbb-0000-0000-0000-000000000002', 'Custom')$$,
  'PL004', null, '22 pro cannot create custom roles');

set local request.jwt.claims = '{"sub":"user_one","role":"authenticated","email":"one@example.com"}';
select lives_ok($$select public.accept_invite('dddddddd-0000-0000-0000-000000000001')$$,
  '23 accepting an invite on a full account works (not counted twice)');

-- Portfolio (user_c): then downgrade
set local request.jwt.claims = '{"sub":"user_c","role":"authenticated"}';
select lives_ok($$insert into public.account_roles (id, account_id, name)
  values ('cccccccc-9999-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000003', 'Custom')$$,
  '24 portfolio can create a custom role');
select lives_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('cccccccc-0000-0000-0000-000000000003', 'properties', 'gate_code', 'Gate code', 'text')$$,
  '25 and a custom field');
select lives_ok($$insert into public.form_layouts (account_id, entity, layout)
  values ('cccccccc-0000-0000-0000-000000000003', 'properties', '{"sections":[],"hidden":[]}')$$,
  '26 and a form layout');
select lives_ok($$insert into public.properties (account_id, name, address_line1, city, state, postal_code, property_type, created_by)
  select 'cccccccc-0000-0000-0000-000000000003', 'C' || n, 'x', 'x', 'x', 'x', 'long_term_rental', 'user_c'
  from generate_series(1, 16) n$$, '27 and more than 15 properties');

reset role;
-- A paid public booking on B's listing, for the email checks
insert into public.bookings (id, account_id, property_id, guest_name, guest_email, check_in, check_out, nightly_rate_cents,
                             total_cents, status, source, created_by) values
  ('bbbbbbbb-3333-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000001',
   'Gus Guest', 'gus15@example.com', '2032-06-10', '2032-06-14', 10000, 40000, 'confirmed', 'public', 'system:public_checkout');
select ok(exists (select 1 from private.due_email_candidates('2032-06-09T20:00:00Z')
                  where booking_id = 'bbbbbbbb-3333-0000-0000-000000000001' and email_type = 'checkin_instructions'),
          '28 pro gets scheduled guest emails');

update public.account_subscriptions set status = 'past_due' where account_id = 'bbbbbbbb-0000-0000-0000-000000000002';
select is((select is_published from public.properties where id = 'bbbbbbbb-1111-0000-0000-000000000001'), true,
          '29 past_due keeps the listing published');
update public.account_subscriptions set status = 'canceled' where account_id = 'bbbbbbbb-0000-0000-0000-000000000002';
select is((select is_published from public.properties where id = 'bbbbbbbb-1111-0000-0000-000000000001'), false,
          '30 cancelling unpublishes the listing');
select is((select count(*)::int from public.properties where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 15,
          '31 no property is removed');
select is((select array_agg(email_type order by email_type) from private.due_email_candidates('2032-06-09T20:00:00Z')
           where booking_id = 'bbbbbbbb-3333-0000-0000-000000000001' and email_type <> 'owner_new_booking'),
          array['confirmation'], '32 starter still sends the confirmation but no scheduled email');
select lives_ok($$update public.properties set name = 'Renamed' where id = 'bbbbbbbb-1111-0000-0000-000000000001'$$,
          '33 existing data over the limit can still be edited');

update public.account_subscriptions set comped = false where account_id = 'cccccccc-0000-0000-0000-000000000003';
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_c","role":"authenticated"}';
select throws_ok($$update public.account_roles set description = 'x' where id = 'cccccccc-9999-0000-0000-000000000001'$$,
  'PL004', null, '34 after a downgrade a custom role cannot be edited');
select throws_ok($$insert into public.role_permissions (role_id, account_id, entity, can_read)
  values ('cccccccc-9999-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000003', 'properties', true)$$,
  'PL004', null, '35 nor its permissions');
select throws_ok($$update public.custom_field_defs set label = 'New' where account_id = 'cccccccc-0000-0000-0000-000000000003'$$,
  'PL005', null, '36 nor a custom field');
select lives_ok($$update public.custom_field_defs set archived_at = now() where account_id = 'cccccccc-0000-0000-0000-000000000003'$$,
  '37 but a custom field can still be archived');
select throws_ok($$update public.form_layouts set layout = '{"sections":[],"hidden":["notes"]}'
  where account_id = 'cccccccc-0000-0000-0000-000000000003'$$, 'PL006', null, '38 nor a form layout edited');
select lives_ok($$delete from public.account_roles where id = 'cccccccc-9999-0000-0000-000000000001'$$,
  '39 a custom role can still be deleted');

reset role;
select lives_ok($$delete from public.accounts where id = 'cccccccc-0000-0000-0000-000000000003'$$,
  '40 deleting an account with a subscription still works');

select * from finish();
rollback;
