begin;
select plan(20);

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
  ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Prop A', '1 A St', 'Austin', 'TX', '78701', 'long_term_rental', 'user_a'),
  ('bbbbbbbb-1111-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'Prop B', '2 B St', 'Dallas', 'TX', '75201', 'short_term_rental', 'user_b');
insert into public.account_invites (account_id, email, role, token, invited_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'y@example.com', 'member', 'cccccccc-0000-0000-0000-000000000009', 'user_a');

-- user_a
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';

select is((select count(*)::int from public.properties), 1, 'user_a sees exactly 1 property');
select is((select count(*)::int from public.properties where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0, 'user_a sees none of B');
select throws_ok(
  $$insert into public.properties (account_id, name, address_line1, city, state, postal_code, property_type, created_by)
    values ('bbbbbbbb-0000-0000-0000-000000000002', 'Evil', 'x', 'x', 'x', 'x', 'long_term_rental', 'user_a')$$,
  '42501', null, 'user_a cannot insert property into B');
with u as (update public.properties set name = 'hacked' where id = 'bbbbbbbb-1111-0000-0000-000000000002' returning 1) select is(count(*)::int, 0, 'user_a cannot update B property') from u;
with d as (delete from public.properties where id = 'bbbbbbbb-1111-0000-0000-000000000002' returning 1) select is(count(*)::int, 0, 'user_a cannot delete B property') from d;
select lives_ok(
  $$insert into public.account_invites (account_id, email, invited_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'new@example.com', 'user_a')$$,
  'user_a can create invite for A');

-- user_b
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';

select is((select count(*)::int from public.properties), 1, 'user_b sees exactly 1 property');
select is((select name from public.properties limit 1), 'Prop B', 'user_b sees only B property');

-- user_m (member of A)
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_m","role":"authenticated"}';

select is((select count(*)::int from public.properties where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 1, 'user_m sees A property');
select is((select count(*)::int from public.account_invites), 0, 'user_m cannot read invites');
select throws_ok(
  $$insert into public.account_invites (account_id, email, invited_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'z@example.com', 'user_m')$$,
  '42501', null, 'user_m cannot create invite');

-- user_x (no membership)
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_x","role":"authenticated"}';

select is((select count(*)::int from public.properties), 0, 'user_x sees 0 properties');
select is((select count(*)::int from public.accounts), 0, 'user_x sees 0 accounts');
select is((select count(*)::int from public.accounts_memberships), 0, 'user_x sees 0 memberships');

create temp table t_boot (first_id uuid, second_id uuid);
grant all on t_boot to authenticated;
insert into t_boot (first_id) values (public.bootstrap_account('X Account', 'x@example.com', 'User X'));
update t_boot set second_id = public.bootstrap_account('Another', 'x@example.com', 'User X');

select isnt((select first_id from t_boot), null, 'bootstrap_account returns an account id');
select is((select count(*)::int from public.accounts_memberships where role = 'owner' and user_id = 'user_x'), 1, 'bootstrap creates owner membership');
select is((select second_id from t_boot), (select first_id from t_boot), 'bootstrap_account is idempotent (same id)');
select is((select count(*)::int from public.accounts), 1, 'bootstrap did not create a second account');

-- accept_invite by user_y
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_y","role":"authenticated","email":"y@example.com"}';

select is(public.accept_invite('cccccccc-0000-0000-0000-000000000009'), 'aaaaaaaa-0000-0000-0000-000000000001'::uuid, 'accept_invite returns account id');

reset role;
select is((select count(*)::int from public.accounts_memberships where user_id = 'user_y' and account_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 1, 'accept_invite added the member');

select * from finish();
rollback;
