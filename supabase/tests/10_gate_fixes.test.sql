begin;
select plan(30);

-- Phase 6 gate fixes (H1, M1, L1, L2). Fixture ids: A = a1a1a1a1-0000-0000-0000-000000000001, B = b1b1b1b1-0000-0000-0000-000000000002.
-- Users in A: user_o (Owner), user_o2 (no membership yet), user_adm (AdminLite: admin read+update, properties read).
-- Custom roles in A: AdminLite (...9999...01), Target (...02: properties read), Empty (...03), Custom2 (...04).

insert into public.accounts (id, name, created_by) values
  ('a1a1a1a1-0000-0000-0000-000000000001', 'Account A', 'user_o'),
  ('b1b1b1b1-0000-0000-0000-000000000002', 'Account B', 'user_b');
-- Plan tiers: this file is not about plan limits, so its accounts get everything (rolled back at the end).
insert into public.account_subscriptions (account_id, plan, status, comped)
  select id, 'portfolio', 'active', true from public.accounts on conflict (account_id) do nothing;
insert into public.accounts_memberships (account_id, user_id, role) values
  ('a1a1a1a1-0000-0000-0000-000000000001', 'user_o', 'owner'),
  ('a1a1a1a1-0000-0000-0000-000000000001', 'user_adm', 'member'),
  ('b1b1b1b1-0000-0000-0000-000000000002', 'user_b', 'owner');
insert into public.account_roles (id, account_id, name, description) values
  ('a1a1a1a1-9999-0000-0000-000000000001', 'a1a1a1a1-0000-0000-0000-000000000001', 'AdminLite', 'admin lite'),
  ('a1a1a1a1-9999-0000-0000-000000000002', 'a1a1a1a1-0000-0000-0000-000000000001', 'Target', 'target'),
  ('a1a1a1a1-9999-0000-0000-000000000003', 'a1a1a1a1-0000-0000-0000-000000000001', 'Empty', null),
  ('a1a1a1a1-9999-0000-0000-000000000004', 'a1a1a1a1-0000-0000-0000-000000000001', 'Custom2', 'custom two');
insert into public.role_permissions (role_id, entity, can_read, can_update) values
  ('a1a1a1a1-9999-0000-0000-000000000001', 'admin', true, true),
  ('a1a1a1a1-9999-0000-0000-000000000001', 'properties', true, false),
  ('a1a1a1a1-9999-0000-0000-000000000002', 'properties', true, false);
update public.accounts_memberships m set role_id = 'a1a1a1a1-9999-0000-0000-000000000001'
 where m.account_id = 'a1a1a1a1-0000-0000-0000-000000000001' and m.user_id = 'user_adm';

create temp table ids as
  select (select r.id from public.account_roles r
          where r.account_id = 'a1a1a1a1-0000-0000-0000-000000000001' and r.name = 'Owner') as a_owner;
grant all on ids to public;

-- L1: is_counts_object is no longer callable by API roles (4) ------------------------------------------------
select is(has_function_privilege('anon', 'private.is_counts_object(jsonb)', 'execute'), false,
  '1 anon cannot execute is_counts_object');
select is(has_function_privilege('authenticated', 'private.is_counts_object(jsonb)', 'execute'), false,
  '2 authenticated cannot execute is_counts_object');
select is((select count(*)::int from pg_proc p, aclexplode(p.proacl) a
           where p.oid = 'private.is_counts_object(jsonb)'::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE'),
          0, '3 PUBLIC has no execute grant on is_counts_object');
set local role service_role;
select lives_ok($$select public.record_job_run('maintenance', null, null, true, '{"n": 1}'::jsonb)$$,
  '4 record_job_run still works (the job_runs CHECK runs inside the definer function)');
reset role;

-- H1: a non-owner with admin.update (13) ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_adm","role":"authenticated"}';
select throws_ok($$update public.role_permissions set entity = 'admin'
  where role_id = 'a1a1a1a1-9999-0000-0000-000000000002' and entity = 'properties'$$, 'AR004', null,
  '5 changing the entity of a permission row is refused');
select throws_ok($$update public.role_permissions set role_id = 'a1a1a1a1-9999-0000-0000-000000000003'
  where role_id = 'a1a1a1a1-9999-0000-0000-000000000002' and entity = 'properties'$$, 'AR004', null,
  '6 moving a permission row to another role is refused');
select throws_ok($$update public.role_permissions set role_id = 'a1a1a1a1-9999-0000-0000-000000000003'
  where role_id = (select a_owner from ids) and entity = 'tenants'$$, 'AR004', null,
  '7 moving a row away from the Owner role is refused');
select throws_ok($$update public.role_permissions set account_id = 'b1b1b1b1-0000-0000-0000-000000000002'
  where role_id = 'a1a1a1a1-9999-0000-0000-000000000002' and entity = 'properties'$$, 'AR004', null,
  '8 changing the account of a permission row is refused');
with u as (update public.role_permissions set can_read = false
           where role_id = 'a1a1a1a1-9999-0000-0000-000000000002' and entity = 'properties' returning 1)
  select is(count(*)::int, 1, '9 a flag-only update (lowering a right) is still allowed') from u;
select is((select count(*)::int from public.role_permissions
           where role_id = 'a1a1a1a1-9999-0000-0000-000000000002' and entity = 'properties'), 1,
  '10 the Target properties row is still where it was');
select is((select count(*)::int from public.role_permissions
           where role_id = 'a1a1a1a1-9999-0000-0000-000000000002' and entity = 'admin'), 0,
  '11 no admin row appeared on Target');
select throws_ok($$insert into public.role_permissions (role_id, entity, can_read)
  values ((select a_owner from ids), 'admin', true)$$, 'AR004', null,
  '12 inserting a row for the Owner role is refused');
select throws_ok($$insert into public.role_permissions (role_id, entity, can_delete)
  values ('a1a1a1a1-9999-0000-0000-000000000002', 'leases', true)$$, 'AR003', null,
  '13 inserting a right above the caller''s own is refused');
select throws_ok($$delete from public.role_permissions
  where role_id = (select a_owner from ids) and entity = 'tenants'$$, 'AR004', null,
  '14 deleting an Owner permission row is refused');
select lives_ok($$update public.role_permissions set can_read = true
  where role_id = 'a1a1a1a1-9999-0000-0000-000000000002' and entity = 'properties'$$,
  '15 raising a flag the caller holds is still allowed');

-- L2: Owner role description (3) -----------------------------------------------------------------------------
select throws_ok($$update public.account_roles set description = 'pwned'
  where account_id = 'a1a1a1a1-0000-0000-0000-000000000001' and name = 'Owner'$$, 'AR004', null,
  '16 a non-owner admin cannot edit the Owner role description');
select throws_ok($$update public.account_roles set name = 'Boss'
  where account_id = 'a1a1a1a1-0000-0000-0000-000000000001' and name = 'Owner'$$, 'AR004', null,
  '17 a non-owner admin cannot rename the Owner role');
select lives_ok($$update public.account_roles set description = 'edited by admin'
  where id = 'a1a1a1a1-9999-0000-0000-000000000004'$$,
  '18 a non-owner admin can still edit a custom role description');

-- Owner: not blocked, not bypassing (6) ----------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_o","role":"authenticated"}';
select throws_ok($$update public.role_permissions set entity = 'admin'
  where role_id = 'a1a1a1a1-9999-0000-0000-000000000002' and entity = 'properties'$$, 'AR004', null,
  '19 an Owner cannot change a permission key either');
select throws_ok($$update public.role_permissions set role_id = 'a1a1a1a1-9999-0000-0000-000000000003'
  where role_id = (select a_owner from ids) and entity = 'tenants'$$, 'AR004', null,
  '20 an Owner cannot move a row away from the Owner role');
select lives_ok($$update public.role_permissions set can_update = true
  where role_id = 'a1a1a1a1-9999-0000-0000-000000000002' and entity = 'properties'$$,
  '21 an Owner can still change flags on a custom role');
select lives_ok($$update public.account_roles set description = 'edited by owner'
  where id = 'a1a1a1a1-9999-0000-0000-000000000004'$$,
  '22 an Owner can edit a custom role');
select lives_ok($$update public.account_roles set description = 'Owner edited text'
  where account_id = 'a1a1a1a1-0000-0000-0000-000000000001' and name = 'Owner'$$,
  '23 an Owner can edit the Owner role description');
select is((select description from public.account_roles
           where account_id = 'a1a1a1a1-0000-0000-0000-000000000001' and name = 'Owner'),
          'Owner edited text', '24 and the change is stored');

-- Internal caller (1) ----------------------------------------------------------------------------------------
reset role;
set local request.jwt.claims = '{}';
select lives_ok($$update public.account_roles set description = 'Full access, including administration.'
  where account_id = 'a1a1a1a1-0000-0000-0000-000000000001' and name = 'Owner'$$,
  '25 internal work (no signed-in user) can still edit the Owner role description');

-- M1: lock present and last-owner protection intact (5) -------------------------------------------------------
select ok(pg_get_functiondef('private.memberships_role_guard()'::regprocedure) ilike '%from public.accounts a where a.id = old.account_id for update%',
  '26 the guard locks the account row');
select is((length(pg_get_functiondef('private.memberships_role_guard()'::regprocedure))
           - length(replace(lower(pg_get_functiondef('private.memberships_role_guard()'::regprocedure)), 'for update', '')))
          / length('for update'), 2,
  '27 the lock appears in both last-owner branches (delete and demote)');
select throws_ok($$delete from public.accounts_memberships
  where user_id = 'user_b' and account_id = 'b1b1b1b1-0000-0000-0000-000000000002'$$, 'AR001', null,
  '28 the last Owner still cannot be removed');
select throws_ok($$update public.accounts_memberships set role = 'member'
  where user_id = 'user_b' and account_id = 'b1b1b1b1-0000-0000-0000-000000000002'$$, 'AR001', null,
  '29 the last Owner still cannot be demoted');
insert into public.accounts_memberships (account_id, user_id, role) values ('b1b1b1b1-0000-0000-0000-000000000002', 'user_b2', 'owner');
select lives_ok($$update public.accounts_memberships set role = 'member'
  where user_id = 'user_b2' and account_id = 'b1b1b1b1-0000-0000-0000-000000000002'$$,
  '30 with two Owners, one can be demoted');

select * from finish();
rollback;
