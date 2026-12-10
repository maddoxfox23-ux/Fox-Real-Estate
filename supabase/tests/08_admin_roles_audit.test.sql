begin;
select plan(146);

-- Phase 6B-1: roles, permissions, platform admin, audit log, admin RPCs.
-- Fixture ids: A = aaaaaaaa-0000-0000-0000-000000000001, B = bbbbbbbb-0000-0000-0000-000000000002.
-- Custom roles in A: Admin-lite (...9999...01, admin read+update, properties read), Temp role (...02),
-- Temp role 2 (...03), Unused role (...04). The test creates 'Adm made' (...05) as user_adm.

-- Fixtures (as postgres: no JWT, so the guard triggers treat this as trusted system work) -----------------
insert into public.accounts (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Account A', 'user_a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Account B', 'user_b');
-- Plan tiers: this file is not about plan limits, so its accounts get everything (rolled back at the end).
insert into public.account_subscriptions (account_id, plan, status, comped)
  select id, 'portfolio', 'active', true from public.accounts on conflict (account_id) do nothing;
insert into public.users (id, email, full_name) values
  ('user_a', 'a@example.com', 'Ann Owner'),
  ('user_m', 'm@example.com', 'Max Member');
insert into public.accounts_memberships (account_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_m', 'member'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_v', 'member'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_adm', 'member'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_t', 'member'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'user_b', 'owner');
insert into public.account_roles (id, account_id, name, description) values
  ('aaaaaaaa-9999-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Admin-lite', 'test admin'),
  ('aaaaaaaa-9999-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Temp role', null),
  ('aaaaaaaa-9999-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'Temp role 2', null),
  ('aaaaaaaa-9999-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'Unused role', null);
-- account_id omitted on purpose: a trigger fills it from the role.
insert into public.role_permissions (role_id, entity, can_read, can_update) values
  ('aaaaaaaa-9999-0000-0000-000000000001', 'admin', true, true),
  ('aaaaaaaa-9999-0000-0000-000000000001', 'properties', true, false);
update public.accounts_memberships m
   set role_id = (select r.id from public.account_roles r
                  where r.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and r.name = 'Viewer')
 where m.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and m.user_id = 'user_v';
update public.accounts_memberships m set role_id = 'aaaaaaaa-9999-0000-0000-000000000001'
 where m.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and m.user_id = 'user_adm';
update public.accounts_memberships m set role_id = 'aaaaaaaa-9999-0000-0000-000000000002'
 where m.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and m.user_id = 'user_t';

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
                             nightly_rate_cents, total_cents, notes, created_by) values
  ('aaaaaaaa-3333-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002',
   'Ann Guest', 'guest@example.com', '555-0101', '2032-06-10', '2032-06-14', 25000, 100000, 'likes quiet', 'user_a');
insert into public.expenses (id, account_id, category_id, amount_cents, expense_date, created_by) values
  ('aaaaaaaa-5555-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
   (select c.id from public.expense_categories c where c.account_id is null and c.name = 'Other'), 1000, '2032-01-05', 'user_a'),
  ('aaaaaaaa-5555-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001',
   (select c.id from public.expense_categories c where c.account_id is null and c.name = 'Other'), 2000, '2032-01-06', 'user_a');

create temp table ids as
  select
    (select r.id from public.account_roles r where r.account_id = 'bbbbbbbb-0000-0000-0000-000000000002' and r.name = 'Owner') as b_owner,
    (select r.id from public.account_roles r where r.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and r.name = 'Owner') as a_owner,
    (select r.id from public.account_roles r where r.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and r.name = 'Viewer') as a_viewer,
    (select r.id from public.account_roles r where r.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and r.name = 'Manager') as a_manager,
    (select r.id from public.account_roles r where r.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and r.name = 'Member') as a_member;
grant all on ids to public;

-- Seeding, backfill and lockdown (14) ----------------------------------------------------------------------
select is((select count(*)::int from public.account_roles
           where account_id in ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002') and is_system),
          10, '1 each new account automatically gets the five system roles');
select is((select array_agg(name order by name) from public.account_roles
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and is_system),
          array['Bookkeeper', 'Manager', 'Member', 'Owner', 'Viewer']::text[], '2 the system roles are Owner, Member, Manager, Bookkeeper, Viewer');
select is((select count(*)::int from public.role_permissions rp join public.account_roles r on r.id = rp.role_id
           where r.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and r.is_system),
          40, '3 five system roles x eight entities = 40 permission rows');
select is((select count(*)::int from public.role_permissions rp join public.account_roles r on r.id = rp.role_id
           where r.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and r.name = 'Owner'
             and rp.can_create and rp.can_read and rp.can_update and rp.can_delete),
          8, '4 Owner can do everything on all eight entities, including admin');
select is((select string_agg(rp.entity::text || ':'
                    || case when rp.can_create then 'C' else '-' end || case when rp.can_read then 'R' else '-' end
                    || case when rp.can_update then 'U' else '-' end || case when rp.can_delete then 'D' else '-' end,
                  ',' order by rp.entity::text collate "C")
           from public.role_permissions rp join public.account_roles r on r.id = rp.role_id
           where r.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and r.name = 'Member'),
          'admin:----,bookings:CRU-,expenses:CRU-,leases:CRU-,properties:CRUD,reports:-R--,settings:CRU-,tenants:CRUD',
          '5 Member matrix equals what members can do today (delete only on properties and tenants)');
select is((select count(*)::int from public.accounts_memberships where role_id is null),
          0, '6 no membership is left without a role');
select is((select string_agg(m.user_id || '=' || r.name, ',' order by m.user_id collate "C")
           from public.accounts_memberships m join public.account_roles r on r.id = m.role_id
           where m.account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          'user_a=Owner,user_adm=Admin-lite,user_m=Member,user_t=Temp role,user_v=Viewer',
          '7 owner->Owner and member->Member by default; explicit roles are kept');
select is((select string_agg(m.user_id || '=' || m.role::text, ',' order by m.user_id collate "C")
           from public.accounts_memberships m where m.account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          'user_a=owner,user_adm=member,user_m=member,user_t=member,user_v=member',
          '8 the legacy owner/member column stays in sync with the role');
select is((select rp.account_id from public.role_permissions rp
           where rp.role_id = 'aaaaaaaa-9999-0000-0000-000000000001' and rp.entity = 'admin'),
          'aaaaaaaa-0000-0000-0000-000000000001'::uuid, '9 a permission row without account_id gets it from its role');
select is((select count(*)::int from pg_class
           where oid in ('public.account_roles'::regclass, 'public.role_permissions'::regclass,
                         'public.audit_log'::regclass, 'private.platform_admins'::regclass) and relrowsecurity),
          4, '10 RLS is enabled on all four new tables');
select is((select count(*)::int
           from unnest(array['insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p(priv)
           where has_table_privilege('authenticated', 'public.audit_log', p.priv)),
          0, '11 authenticated has no write, truncate, references or trigger privilege on audit_log');
select ok(has_table_privilege('authenticated', 'public.audit_log', 'select'), '12 authenticated can read audit_log (RLS limits to admins)');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'audit_log' and cmd <> 'SELECT'),
          0, '13 audit_log has no insert, update or delete policy');
select is((select count(*)::int
           from unnest(array['public.account_roles', 'public.role_permissions', 'public.audit_log']) t(tbl)
           cross join unnest(array['select', 'insert', 'update', 'delete']) p(priv)
           where has_table_privilege('anon', t.tbl, p.priv)),
          0, '14 anon has no privilege on the new public tables');

-- Platform admin cannot be added from the app (6) -----------------------------------------------------------
select is((select count(*)::int
           from unnest(array['select', 'insert', 'update', 'delete']) p(priv)
           cross join unnest(array['anon', 'authenticated', 'service_role']) r(rolname)
           where has_table_privilege(r.rolname, 'private.platform_admins', p.priv)),
          0, '15 no API role has any privilege on private.platform_admins');
select is((select count(*)::int
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'private')
             and p.prosrc ilike '%platform_admins%'
             and p.proname <> 'is_platform_admin'
             and (has_function_privilege('authenticated', p.oid, 'execute')
                  or has_function_privilege('anon', p.oid, 'execute')
                  or has_function_privilege('service_role', p.oid, 'execute'))),
          0, '16 no callable function other than is_platform_admin() touches platform_admins');
select is(has_function_privilege('anon', 'private.is_platform_admin()', 'execute'), false, '17 anon cannot call is_platform_admin()');

set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select throws_ok($$insert into private.platform_admins (user_id) values ('user_a')$$, '42501', null,
  '18 a signed-in owner cannot make themselves platform admin');
select throws_ok($$select * from private.platform_admins$$, '42501', null, '19 a signed-in user cannot even read the platform admin list');
select is((select private.is_platform_admin()), false, '20 an account owner is not a platform admin');
reset role;
insert into private.platform_admins (user_id) values ('user_pa');

-- Owner: unchanged access (13) ------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select lives_ok($$insert into public.properties (id, account_id, name, address_line1, city, state, postal_code, property_type, created_by)
  values ('aaaaaaaa-1111-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'Owner New', 'x', 'x', 'x', 'x', 'long_term_rental', 'user_a')$$,
  '21 owner can insert a property');
with u as (update public.tenants set notes = 'owner note' where id = 'aaaaaaaa-2222-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 1, '22 owner can update a tenant') from u;
with d as (delete from public.expenses where id = 'aaaaaaaa-5555-0000-0000-000000000002' returning 1)
  select is(count(*)::int, 1, '23 owner can still delete an expense (owner-only today)') from d;
with u as (update public.booking_settings set notify_owner_on_booking = false
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 1, '24 owner can update account settings') from u;
select ok((select count(*) from public.audit_log where account_id = 'aaaaaaaa-0000-0000-0000-000000000001') > 0,
  '25 owner can read the audit log of their account');
select is((select private.has_permission('aaaaaaaa-0000-0000-0000-000000000001', 'admin', 'update')), true,
  '26 owner has admin.update');
select is((select private.has_permission('aaaaaaaa-0000-0000-0000-000000000001', 'bogus', 'read')), false,
  '27 an unknown entity is denied even for an owner');
select is((select private.has_permission('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'purge')), false,
  '28 an unknown action is denied even for an owner');
select is((select private.has_permission('bbbbbbbb-0000-0000-0000-000000000002', 'properties', 'read')), false,
  '29 owner of A has no permission in account B');
select throws_ok($$update public.accounts_memberships set role = 'member'
  where user_id = 'user_a' and account_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'AR002', null,
  '30 an owner cannot change their own role');
select is((select count(*)::int from public.account_roles where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          9, '31 owner sees all nine roles of their account');
select is((select count(*)::int from public.admin_list_members('aaaaaaaa-0000-0000-0000-000000000001')),
          5, '32 admin_list_members returns the five members');
select is((select l.email || '/' || l.role_name || '/' || l.is_self::text
           from public.admin_list_members('aaaaaaaa-0000-0000-0000-000000000001') l where l.user_id = 'user_a'),
          'a@example.com/Owner/true', '33 admin_list_members shows stored email, role name and is_self');
select throws_ok($$select public.admin_set_member_role('aaaaaaaa-0000-0000-0000-000000000001', 'user_m', (select b_owner from ids))$$,
  'AR005', null, '34 a role from another account cannot be assigned');
select lives_ok($$select public.admin_set_member_role('aaaaaaaa-0000-0000-0000-000000000001', 'user_m', (select a_manager from ids))$$,
  '35 owner can assign the Manager role');
select is((select l.role_name || '/' || l.role
           from public.admin_list_members('aaaaaaaa-0000-0000-0000-000000000001') l where l.user_id = 'user_m'),
          'Manager/member', '36 Manager maps to the legacy member role');
select lives_ok($$select public.admin_set_member_role('aaaaaaaa-0000-0000-0000-000000000001', 'user_m', (select a_owner from ids))$$,
  '37 owner can promote another member to Owner');
select is((select l.role from public.admin_list_members('aaaaaaaa-0000-0000-0000-000000000001') l where l.user_id = 'user_m'),
          'owner', '38 the Owner role sets the legacy role to owner (owner-only policies keep working)');
select lives_ok($$select public.admin_set_member_role('aaaaaaaa-0000-0000-0000-000000000001', 'user_m', (select a_member from ids))$$,
  '39 and can demote them again while another Owner remains');

-- Member: parity with today (12) -----------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_m","role":"authenticated"}';
select lives_ok($$insert into public.properties (id, account_id, name, address_line1, city, state, postal_code, property_type, created_by)
  values ('aaaaaaaa-1111-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'Member New', 'x', 'x', 'x', 'x', 'long_term_rental', 'user_m')$$,
  '40 member can insert a property');
with d as (delete from public.properties where id = 'aaaaaaaa-1111-0000-0000-000000000004' returning 1)
  select is(count(*)::int, 1, '41 member can delete a property (as today)') from d;
select lives_ok($$insert into public.tenants (id, account_id, full_name, created_by)
  values ('aaaaaaaa-2222-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Member Tenant', 'user_m')$$,
  '42 member can insert a tenant');
with u as (update public.leases set notes = 'member note' where id = 'aaaaaaaa-4444-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 1, '43 member can update a lease') from u;
with d as (delete from public.leases where id = 'aaaaaaaa-4444-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '44 member cannot delete a lease (owner-only, as today)') from d;
select lives_ok($$insert into public.expenses (id, account_id, category_id, amount_cents, expense_date, created_by)
  values ('aaaaaaaa-5555-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001',
          (select c.id from public.expense_categories c where c.account_id is null and c.name = 'Other'), 500, '2032-01-07', 'user_m')$$,
  '45 member can insert an expense');
with d as (delete from public.expenses where id = 'aaaaaaaa-5555-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '46 member cannot delete an expense (owner-only, as today)') from d;
with u as (update public.booking_settings set notify_owner_on_booking = true
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 1, '47 member can update account settings (as today)') from u;
select lives_ok($$insert into public.rent_payments (account_id, lease_id, amount_cents, paid_on, period_month, method, created_by)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-4444-0000-0000-000000000001', 1000, '2032-01-02', '2032-01-01', 'cash', 'user_m')$$,
  '48 member can record a rent payment');
select is((select count(*)::int from public.audit_log), 0, '49 member cannot read the audit log');
select throws_ok($$insert into public.account_roles (account_id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Hack')$$,
  '42501', null, '50 member cannot create a role');
with u as (update public.account_roles set description = 'x'
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and name = 'Viewer' returning 1)
  select is(count(*)::int, 0, '51 member cannot edit a role') from u;
with u as (update public.role_permissions set can_delete = true
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '52 member cannot edit role permissions') from u;
select throws_ok($$select public.admin_set_member_role('aaaaaaaa-0000-0000-0000-000000000001', 'user_m', (select a_owner from ids))$$,
  '42501', null, '53 member cannot self-promote through the RPC');
with u as (update public.accounts_memberships set role = 'owner'
           where user_id = 'user_m' and account_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '54 member cannot self-promote by updating the legacy role') from u;
with u as (update public.accounts_memberships set role_id = (select a_owner from ids)
           where user_id = 'user_m' and account_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '55 member cannot self-promote by updating role_id') from u;
select throws_ok($$select * from public.admin_list_members('aaaaaaaa-0000-0000-0000-000000000001')$$,
  '42501', null, '56 member cannot list members through the admin RPC');
select is((select count(*)::int from public.account_roles where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          9, '57 member can read their account roles');
select is((select private.has_permission('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'delete')::text || '/'
                  || private.has_permission('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'update')::text),
          'false/true', '58 member: leases.delete is false, leases.update is true');

-- Viewer (13) -------------------------------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_v","role":"authenticated"}';
select ok((select count(*) from public.properties) > 0 and (select count(*) from public.tenants) > 0
          and (select count(*) from public.leases) > 0 and (select count(*) from public.bookings) > 0
          and (select count(*) from public.expenses) > 0, '59 viewer can read all five entities');
select throws_ok($$insert into public.properties (account_id, name, address_line1, city, state, postal_code, property_type, created_by)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'V New', 'x', 'x', 'x', 'x', 'long_term_rental', 'user_v')$$,
  '42501', null, '60 viewer cannot insert a property');
with u as (update public.properties set name = 'viewer edit' where id = 'aaaaaaaa-1111-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '61 viewer cannot update a property') from u;
with d as (delete from public.properties where id = 'aaaaaaaa-1111-0000-0000-000000000003' returning 1)
  select is(count(*)::int, 0, '62 viewer cannot delete a property') from d;
select throws_ok($$insert into public.tenants (account_id, full_name, created_by)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'V Tenant', 'user_v')$$, '42501', null, '63 viewer cannot insert a tenant');
select throws_ok($$insert into public.expenses (account_id, category_id, amount_cents, expense_date, created_by)
  values ('aaaaaaaa-0000-0000-0000-000000000001',
          (select c.id from public.expense_categories c where c.account_id is null and c.name = 'Other'), 100, '2032-02-01', 'user_v')$$,
  '42501', null, '64 viewer cannot insert an expense');
select throws_ok($$insert into public.bookings (account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002', 'V Guest', '2032-07-01', '2032-07-03', 10000, 20000, 'user_v')$$,
  '42501', null, '65 viewer cannot insert a booking');
with u as (update public.leases set notes = 'viewer edit' where id = 'aaaaaaaa-4444-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '66 viewer cannot update a lease') from u;
select throws_ok($$insert into public.rent_payments (account_id, lease_id, amount_cents, paid_on, period_month, method, created_by)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-4444-0000-0000-000000000001', 1000, '2032-01-03', '2032-01-01', 'cash', 'user_v')$$,
  '42501', null, '67 viewer cannot record a rent payment');
with u as (update public.booking_settings set notify_owner_on_booking = false
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '68 viewer cannot update account settings') from u;
select is((select count(*)::int from public.booking_settings where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          1, '69 viewer can read account settings');
select is((select private.has_permission('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'create')::text || '/'
                  || private.has_permission('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'read')::text),
          'false/true', '70 viewer: properties.create is false, properties.read is true');
select is((select count(*)::int from public.audit_log), 0, '71 viewer cannot read the audit log');

-- Admin-lite: a non-owner with admin read+update (14) -------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_adm","role":"authenticated"}';
select ok((select count(*) from public.audit_log where account_id = 'aaaaaaaa-0000-0000-0000-000000000001') > 0,
  '72 a role with admin.read can read the audit log');
select lives_ok($$insert into public.account_roles (id, account_id, name) values
  ('aaaaaaaa-9999-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'Adm made')$$,
  '73 a role with admin.update can create a custom role');
select throws_ok($$select public.admin_set_member_role('aaaaaaaa-0000-0000-0000-000000000001', 'user_m', (select a_owner from ids))$$,
  'AR003', null, '74 a non-owner admin cannot hand out the Owner role');
select throws_ok($$select public.admin_set_member_role('aaaaaaaa-0000-0000-0000-000000000001', 'user_adm', (select a_viewer from ids))$$,
  'AR002', null, '75 an admin cannot change their own role');
select lives_ok($$select public.admin_set_member_role('aaaaaaaa-0000-0000-0000-000000000001', 'user_t', 'aaaaaaaa-9999-0000-0000-000000000003')$$,
  '76 an admin can move a member between roles that do not exceed the admin');
select throws_ok($$select public.admin_set_member_role('aaaaaaaa-0000-0000-0000-000000000001', 'user_a', 'aaaaaaaa-9999-0000-0000-000000000003')$$,
  'AR003', null, '77 a non-owner admin cannot demote an Owner');
select throws_ok($$insert into public.role_permissions (role_id, entity, can_delete)
  values ('aaaaaaaa-9999-0000-0000-000000000001', 'tenants', true)$$,
  'AR002', null, '78 an admin cannot add permissions to their own role');
select throws_ok($$insert into public.role_permissions (role_id, entity, can_delete)
  values ('aaaaaaaa-9999-0000-0000-000000000003', 'leases', true)$$,
  'AR003', null, '79 an admin cannot grant a permission they do not hold themselves');
select throws_ok($$update public.role_permissions set can_read = false
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and role_id = (select a_owner from ids)$$,
  'AR004', null, '80 nobody but the system can change the Owner role permissions');
select lives_ok($$insert into public.role_permissions (role_id, entity, can_read)
  values ('aaaaaaaa-9999-0000-0000-000000000003', 'properties', true)$$,
  '81 an admin can grant a permission they do hold, on another role');
with d as (delete from public.account_roles where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and name = 'Viewer' returning 1)
  select is(count(*)::int, 0, '82 system roles cannot be deleted through the API') from d;
with d as (delete from public.account_roles where id = 'aaaaaaaa-9999-0000-0000-000000000004' returning 1)
  select is(count(*)::int, 1, '83 an unused custom role can be deleted') from d;
select throws_ok($$delete from public.account_roles where id = 'aaaaaaaa-9999-0000-0000-000000000003'$$,
  'AR004', null, '84 a role that members still have cannot be deleted');
select throws_ok($$insert into public.account_roles (account_id, name, is_system)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'Sneaky', true)$$, 'AR004', null, '85 a client cannot create a system role');
with u as (update public.accounts_memberships set role = 'owner'
           where user_id = 'user_adm' and account_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '86 a non-owner admin cannot promote themselves through the table') from u;

-- Audit rows: insert, update, delete with the right actor (10) -----------------------------------------------
reset role;
select is((select a.actor_user_id || '/' || a.action || '/' || a.entity
           from public.audit_log a where a.record_id = 'aaaaaaaa-1111-0000-0000-000000000003' and a.action = 'insert'),
          'user_a/insert/properties', '87 an insert is audited with the signed-in user as actor');
select is((select a.account_id from public.audit_log a
           where a.record_id = 'aaaaaaaa-1111-0000-0000-000000000003' and a.action = 'insert'),
          'aaaaaaaa-0000-0000-0000-000000000001'::uuid, '88 the audit row carries the account id');
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
with u as (update public.properties set name = 'Owner Renamed' where id = 'aaaaaaaa-1111-0000-0000-000000000003' returning 1)
  select is(count(*)::int, 1, '89 owner renames the property') from u;
with d as (delete from public.properties where id = 'aaaaaaaa-1111-0000-0000-000000000003' returning 1)
  select is(count(*)::int, 1, '90 owner deletes the property') from d;
reset role;
select is((select a.actor_user_id || '/' || (a.old_data ->> 'name') || '>' || (a.new_data ->> 'name')
           from public.audit_log a where a.record_id = 'aaaaaaaa-1111-0000-0000-000000000003' and a.action = 'update'),
          'user_a/Owner New>Owner Renamed', '91 an update is audited with old and new values');
select is((select a.actor_user_id || '/' || (a.old_data ->> 'name') || '/' || (a.new_data is null)::text
           from public.audit_log a where a.record_id = 'aaaaaaaa-1111-0000-0000-000000000003' and a.action = 'delete'),
          'user_a/Owner Renamed/true', '92 a delete is audited with the old values and no new values');
select is((select count(*)::int from public.audit_log a
           where a.entity = 'properties' and a.record_id = 'aaaaaaaa-1111-0000-0000-000000000001'
             and a.action = 'insert' and a.actor_user_id is null),
          1, '93 changes made without a JWT (system work) are audited with no actor');
select is((select jsonb_exists(a.new_data, 'guest_email')::text || '/' || jsonb_exists(a.new_data, 'guest_name')::text || '/'
                  || jsonb_exists(a.new_data, 'notes')::text || '/' || jsonb_exists(a.new_data, 'check_in')::text
           from public.audit_log a where a.entity = 'bookings'
             and a.record_id = 'aaaaaaaa-3333-0000-0000-000000000001' and a.action = 'insert'),
          'false/false/false/true', '94 guest personal data is not copied into the audit log');
select is((select count(*)::int from public.audit_log a
           where a.entity = 'accounts_memberships' and a.action = 'update' and a.actor_user_id = 'user_adm'
             and a.new_data ->> 'user_id' = 'user_t'), 1, '95 a member role change is audited with the admin as actor');
select is((select count(*)::int from public.audit_log a
           where a.entity = 'account_roles' and a.action = 'insert' and a.actor_user_id = 'user_adm'
             and a.new_data ->> 'name' = 'Adm made'), 1, '96 creating a role is audited');
select is((select count(*)::int from public.audit_log a
           where a.entity in ('account_roles', 'role_permissions') and a.account_id = 'bbbbbbbb-0000-0000-0000-000000000002'),
          0, '97 seeding the default roles of a new account is not logged');
select ok((select count(*) from public.audit_log a
           where a.entity = 'role_permissions' and a.record_id like '%:admin'
             and a.account_id = 'aaaaaaaa-0000-0000-0000-000000000001') >= 1,
  '98 permission changes are audited with record_id role_id:entity');
select is((select count(*)::int from public.audit_log a
           where a.entity = 'role_permissions' and a.actor_user_id = 'user_adm' and a.action = 'insert'),
          1, '99 only the successful permission grant was logged (refused ones left no row)');

-- audit_log is immutable (6) ----------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select throws_ok($$update public.audit_log set action = 'delete'$$, '42501', null, '100 owner cannot update audit rows');
select throws_ok($$delete from public.audit_log$$, '42501', null, '101 owner cannot delete audit rows');
select throws_ok($$insert into public.audit_log (account_id, entity, action) values ('aaaaaaaa-0000-0000-0000-000000000001', 'x', 'insert')$$,
  '42501', null, '102 owner cannot insert audit rows');
reset role;
select throws_ok($$update public.audit_log set action = 'delete'$$, 'AU001', null, '103 even the database owner cannot update audit rows');
select throws_ok($$delete from public.audit_log$$, 'AU001', null, '104 even the database owner cannot delete audit rows');
select throws_ok($$truncate public.audit_log$$, 'AU001', null, '105 even the database owner cannot truncate the audit log');

-- Last owner and system roles (9) -----------------------------------------------------------------------------
-- These run as postgres with NO signed-in user. `reset role` does not clear request.jwt.claims, so clear it.
set local request.jwt.claims = '{}';
select throws_ok($$delete from public.accounts_memberships
  where user_id = 'user_b' and account_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, 'AR001', null,
  '106 the last Owner cannot be removed');
select throws_ok($$update public.accounts_memberships set role = 'member'
  where user_id = 'user_b' and account_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, 'AR001', null,
  '107 the last Owner cannot be demoted');
select lives_ok($$insert into public.accounts_memberships (account_id, user_id, role)
  values ('bbbbbbbb-0000-0000-0000-000000000002', 'user_b2', 'owner')$$, '108 an account can have a second Owner');
select lives_ok($$delete from public.accounts_memberships
  where user_id = 'user_b2' and account_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$,
  '109 with two Owners, one can be removed');
select throws_ok($$delete from public.account_roles where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and name = 'Viewer'$$,
  'AR004', null, '110 a system role cannot be deleted');
select throws_ok($$update public.account_roles set name = 'Boss'
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and name = 'Owner'$$, 'AR004', null,
  '111 a system role cannot be renamed');
update public.accounts_memberships set created_at = created_at
  where user_id = 'user_v' and account_id = 'aaaaaaaa-0000-0000-0000-000000000001';
select is((select r.name from public.accounts_memberships m join public.account_roles r on r.id = m.role_id
           where m.user_id = 'user_v' and m.account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          'Viewer', '112 an unrelated membership update keeps the explicit role');
insert into public.accounts (id, name, created_by) values ('cccccccc-0000-0000-0000-000000000003', 'Account C', 'user_c');
insert into public.accounts_memberships (account_id, user_id, role) values ('cccccccc-0000-0000-0000-000000000003', 'user_c', 'owner');
select lives_ok($$delete from public.accounts where id = 'cccccccc-0000-0000-0000-000000000003'$$,
  '113 deleting an account still works (sole Owner and roles cascade away)');
set constraints all immediate;
select is((select count(*)::int from public.accounts_memberships where account_id = 'cccccccc-0000-0000-0000-000000000003')
          + (select count(*)::int from public.account_roles where account_id = 'cccccccc-0000-0000-0000-000000000003')
          + (select count(*)::int from public.role_permissions where account_id = 'cccccccc-0000-0000-0000-000000000003'),
          0, '114 nothing of the deleted account is left, and the deferred role foreign key is satisfied');

-- Cross-account isolation (9) ----------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
select is((select count(*)::int from public.account_roles where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          0, '115 user B sees none of account A''s roles');
select is((select count(*)::int from public.role_permissions where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          0, '116 user B sees none of account A''s permissions');
select is((select count(*)::int from public.audit_log where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          0, '117 user B sees none of account A''s audit rows');
select ok((select count(*) from public.audit_log where account_id = 'bbbbbbbb-0000-0000-0000-000000000002') > 0,
  '118 user B sees their own account''s audit rows');
select is((select count(*)::int from public.account_roles where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'),
          5, '119 user B sees their own five roles');
select throws_ok($$insert into public.account_roles (account_id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Evil')$$,
  '42501', null, '120 user B cannot create a role in account A');
select throws_ok($$select * from public.admin_list_members('aaaaaaaa-0000-0000-0000-000000000001')$$,
  '42501', null, '121 user B cannot list account A''s members');
select throws_ok($$select public.admin_set_member_role('aaaaaaaa-0000-0000-0000-000000000001', 'user_m', (select a_viewer from ids))$$,
  '42501', null, '122 user B cannot set roles in account A');
with u as (update public.role_permissions set can_read = false where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '123 user B cannot edit account A''s permissions') from u;
select is((select private.has_permission('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'read')), false,
  '124 user B has no permission in account A');

-- Platform admin (7) ---------------------------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_pa","role":"authenticated"}';
select is((select private.is_platform_admin()), true, '125 the inserted platform admin is recognised');
select ok((select count(*) from public.audit_log where account_id = 'aaaaaaaa-0000-0000-0000-000000000001') > 0,
  '126 platform admin can read any account''s audit log');
select is((select count(*)::int from public.admin_list_members('aaaaaaaa-0000-0000-0000-000000000001')),
          5, '127 platform admin can list any account''s members');
select lives_ok($$select public.admin_set_member_role('aaaaaaaa-0000-0000-0000-000000000001', 'user_t', (select a_manager from ids))$$,
  '128 platform admin can set a role in any account');
select is((select l.role_name from public.admin_list_members('aaaaaaaa-0000-0000-0000-000000000001') l where l.user_id = 'user_t'),
          'Manager', '129 and the change is visible');
select is((select count(*)::int from public.properties where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
          0, '130 platform admin does not get business data (restrictive policies never widen)');
select throws_ok($$insert into private.platform_admins (user_id) values ('user_other')$$, '42501', null,
  '131 platform admin cannot add another platform admin from the app');

-- New accounts and invites (5) -------------------------------------------------------------------------------------
reset role;
create temp table t_boot (id uuid);
grant all on t_boot to public;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_x","role":"authenticated"}';
insert into t_boot (id) values (public.bootstrap_account('X Account', 'x@example.com', 'User X'));
select is((select private.has_permission((select t.id from t_boot t), 'admin', 'update')), true,
  '132 the creator of a new account has admin.update through the Owner role');
reset role;
select is((select count(*)::int from public.account_roles where account_id = (select t.id from t_boot t) and is_system),
          5, '133 bootstrap_account gives the new account its five roles');
select is((select r.name from public.accounts_memberships m join public.account_roles r on r.id = m.role_id where m.user_id = 'user_x'),
          'Owner', '134 and its creator holds the Owner role');
insert into public.account_invites (account_id, email, role, token, invited_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'i@example.com', 'member', 'cccccccc-0000-0000-0000-000000000001', 'user_a');
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_i","role":"authenticated","email":"i@example.com"}';
select is(public.accept_invite('cccccccc-0000-0000-0000-000000000001'), 'aaaaaaaa-0000-0000-0000-000000000001'::uuid,
  '135 accepting an invite still works');
reset role;
select is((select r.name from public.accounts_memberships m join public.account_roles r on r.id = m.role_id where m.user_id = 'user_i'),
          'Member', '136 and the invited member gets the Member role');

-- my_permissions / am_platform_admin (10) -------------------------------------------------------------------------
select is(has_function_privilege('anon', 'public.my_permissions(uuid)', 'execute')::text || '/'
          || has_function_privilege('anon', 'public.am_platform_admin()', 'execute')::text,
          'false/false', '137 anon cannot execute my_permissions or am_platform_admin');
select is(has_function_privilege('authenticated', 'public.my_permissions(uuid)', 'execute')::text || '/'
          || has_function_privilege('authenticated', 'public.am_platform_admin()', 'execute')::text,
          'true/true', '138 authenticated can execute both');
select is((select p.pronargs::text || '/' || p.proargnames[1] from pg_proc p
           where p.oid = 'public.my_permissions(uuid)'::regprocedure)
          || ',' || (select p.pronargs::text from pg_proc p where p.oid = 'public.am_platform_admin()'::regprocedure),
          '1/p_account_id,0', '139 neither function accepts a user id (only the account id)');
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
select is((select count(*)::int from public.my_permissions('aaaaaaaa-0000-0000-0000-000000000001')),
          0, '140 a non-member gets no rows for another account');
select is((select string_agg(p.entity || ':'
                  || case when p.can_create then 'C' else '-' end || case when p.can_read then 'R' else '-' end
                  || case when p.can_update then 'U' else '-' end || case when p.can_delete then 'D' else '-' end,
                ',' order by p.entity collate "C")
           from public.my_permissions('bbbbbbbb-0000-0000-0000-000000000002') p),
          'admin:CRUD,bookings:CRUD,expenses:CRUD,leases:CRUD,properties:CRUD,reports:CRUD,settings:CRUD,tenants:CRUD',
          '141 an Owner gets all four flags true on all eight entities');
set local request.jwt.claims = '{"sub":"user_v","role":"authenticated"}';
select is((select string_agg(p.entity || ':'
                  || case when p.can_create then 'C' else '-' end || case when p.can_read then 'R' else '-' end
                  || case when p.can_update then 'U' else '-' end || case when p.can_delete then 'D' else '-' end,
                ',' order by p.entity collate "C")
           from public.my_permissions('aaaaaaaa-0000-0000-0000-000000000001') p),
          'admin:----,bookings:-R--,expenses:-R--,leases:-R--,properties:-R--,reports:-R--,settings:-R--,tenants:-R--',
          '142 a Viewer gets read-only rows, and nothing on admin');
select is((select public.am_platform_admin()), false, '143 a non-admin gets false from am_platform_admin');
set local request.jwt.claims = '{"sub":"user_pa","role":"authenticated"}';
select is((select public.am_platform_admin()), true, '144 a platform admin gets true from am_platform_admin');
select is((select count(*)::int from public.my_permissions('aaaaaaaa-0000-0000-0000-000000000001')),
          0, '145 a platform admin who is not a member gets no permission rows (no extra business rights)');
reset role;
set local request.jwt.claims = '{}';
select is((select count(*)::int from public.my_permissions('aaaaaaaa-0000-0000-0000-000000000001')),
          0, '146 with no signed-in user there are no rows');

select * from finish();
rollback;
