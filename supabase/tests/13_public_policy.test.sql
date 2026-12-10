begin;
select plan(15);

-- public_stay_cancellation_policy: the refund rules of a published listing, for guests before they pay.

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
  ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Standard', '1 St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a',
   'policy-standard', 'Standard', 15000, 4, true),
  ('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Custom', '2 St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a',
   'policy-custom', 'Custom', 15000, 4, true),
  ('aaaaaaaa-1111-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'No settings', '3 St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a',
   'policy-no-settings', 'No settings', 15000, 4, true),
  ('aaaaaaaa-1111-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'Hidden', '4 St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a',
   'policy-hidden', 'Hidden', 15000, 4, false);
update public.property_booking_settings
  set full_refund_days = 30, partial_refund_days = 14, partial_refund_percent = 25
  where property_id in ('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-1111-0000-0000-000000000004');
delete from public.property_booking_settings where property_id = 'aaaaaaaa-1111-0000-0000-000000000003';

-- Structure and grants
select is(pg_get_function_result('public.public_stay_cancellation_policy(text)'::regprocedure),
  'TABLE(full_refund_days integer, partial_refund_days integer, partial_refund_percent integer)',
  '1 returns only the three policy columns');
select ok((select prosecdef and provolatile = 's' and proconfig = array['search_path=""']
           from pg_proc where oid = 'public.public_stay_cancellation_policy(text)'::regprocedure),
  '2 security definer, stable, empty search_path');
select is((select count(*)::int from pg_proc p cross join lateral aclexplode(p.proacl) a
           where p.oid = 'public.public_stay_cancellation_policy(text)'::regprocedure and a.grantee = 0), 0,
  '3 no execute grant to public');
select is(has_function_privilege('anon', 'public.public_stay_cancellation_policy(text)', 'execute'), true,
  '4 anon can execute');
select is(has_function_privilege('authenticated', 'public.public_stay_cancellation_policy(text)', 'execute'), true,
  '5 authenticated can execute');
select is(has_function_privilege('service_role', 'public.public_stay_cancellation_policy(text)', 'execute'), false,
  '6 service_role has no execute grant');

-- As a signed-out guest
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select is((select count(*)::int from public.public_stay_cancellation_policy('policy-standard')), 1,
  '7 a published listing returns one row');
select results_eq($$select * from public.public_stay_cancellation_policy('policy-standard')$$,
  $$values (7, 2, 50)$$, '8 an untouched listing has the standard policy');
select results_eq($$select * from public.public_stay_cancellation_policy('policy-custom')$$,
  $$values (30, 14, 25)$$, '9 custom values are returned');
select results_eq($$select * from public.public_stay_cancellation_policy('policy-no-settings')$$,
  $$values (7, 2, 50)$$, '10 a listing without a settings row gets the refund calculation defaults');
select is((select count(*)::int from public.public_stay_cancellation_policy('policy-hidden')), 0,
  '11 an unpublished listing returns nothing');
select is((select count(*)::int from public.public_stay_cancellation_policy('does-not-exist')), 0,
  '12 an unknown slug returns nothing');
select is((select count(*)::int from public.public_stay_cancellation_policy(null)), 0,
  '13 a null slug returns nothing');
select throws_ok($$select * from public.property_booking_settings$$, '42501', null,
  '14 anon still cannot read the settings table');

-- A signed-in user with no membership sees the same public answer
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_x","role":"authenticated"}';
select results_eq($$select * from public.public_stay_cancellation_policy('policy-custom')$$,
  $$values (30, 14, 25)$$, '15 a signed-in non-member gets the public policy');

select * from finish();
rollback;
