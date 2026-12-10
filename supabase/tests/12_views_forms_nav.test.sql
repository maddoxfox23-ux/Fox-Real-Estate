begin;
select plan(108);

-- Phase 6B-4: saved_views, form_layouts, nav_settings (RLS, shape rules, one default, limits, menu lock-out, audit, cascades).
-- Accounts: A = aaaaaaaa-0000-0000-0000-000000000001, B = bbbbbbbb-0000-0000-0000-000000000002.
-- Users: user_a owner of A; user_m plain member; user_s member with role Sales (S); user_adm role with admin read+update;
-- user_ar role with admin read only; user_b owner of B; user_x belongs to nothing.
-- Roles of A: ...9999...01 Admin-lite, 02 Sales, 03 Unused (no members), 04 Auditor. Role of B: bbbbbbbb-9999...01.
-- Views (A, properties): V1 ...7777...01 everyone default, 02 Sales default, 03 Member role, 04 Unused role. VB in B.
-- Layouts (A, tenants): everyone, Sales, Unused. Menu settings: one row for A and one for B.

-- Fixtures (as postgres, no JWT: internal work) ------------------------------------------------------------------
insert into public.accounts (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Account A', 'user_a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Account B', 'user_b');
-- Plan tiers: this file is not about plan limits, so its accounts get everything (rolled back at the end).
insert into public.account_subscriptions (account_id, plan, status, comped)
  select id, 'portfolio', 'active', true from public.accounts on conflict (account_id) do nothing;
insert into public.accounts_memberships (account_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_m', 'member'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_s', 'member'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_adm', 'member'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_ar', 'member'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'user_b', 'owner');
insert into public.account_roles (id, account_id, name) values
  ('aaaaaaaa-9999-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Admin-lite'),
  ('aaaaaaaa-9999-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Sales'),
  ('aaaaaaaa-9999-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'Unused'),
  ('aaaaaaaa-9999-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'Auditor'),
  ('bbbbbbbb-9999-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'B role');
insert into public.role_permissions (role_id, entity, can_read, can_update) values
  ('aaaaaaaa-9999-0000-0000-000000000001', 'admin', true, true),
  ('aaaaaaaa-9999-0000-0000-000000000004', 'admin', true, false);
update public.accounts_memberships set role_id = 'aaaaaaaa-9999-0000-0000-000000000001' where user_id = 'user_adm';
update public.accounts_memberships set role_id = 'aaaaaaaa-9999-0000-0000-000000000002' where user_id = 'user_s';
update public.accounts_memberships set role_id = 'aaaaaaaa-9999-0000-0000-000000000004' where user_id = 'user_ar';

insert into public.saved_views (id, account_id, entity, name, columns, role_id, is_default) values
  ('aaaaaaaa-7777-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'All', '["name","city"]', null, true),
  ('aaaaaaaa-7777-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'Sales view', '["name"]', 'aaaaaaaa-9999-0000-0000-000000000002', true),
  ('aaaaaaaa-7777-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'Member view', '["name"]',
   (select id from public.account_roles where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and name = 'Member'), false),
  ('aaaaaaaa-7777-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'Unused view', '["name"]', 'aaaaaaaa-9999-0000-0000-000000000003', false),
  ('bbbbbbbb-7777-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'properties', 'B view', '["name"]', null, true),
  ('bbbbbbbb-7777-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'properties', 'B role view', '["name"]', 'bbbbbbbb-9999-0000-0000-000000000001', false);
insert into public.form_layouts (account_id, entity, role_id, layout) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', null, '{"sections":[{"title":"Main","fields":["full_name"]}],"hidden":[]}'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'aaaaaaaa-9999-0000-0000-000000000002', '{"sections":[],"hidden":["notes"]}'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'aaaaaaaa-9999-0000-0000-000000000003', '{"sections":[],"hidden":[]}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'tenants', null, '{"sections":[],"hidden":[]}');
insert into public.nav_settings (account_id, items) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '[{"key":"dashboard","hidden":false},{"key":"reports","hidden":true,"label":"Numbers"}]'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '[{"key":"dashboard","hidden":false}]');

-- Structure ------------------------------------------------------------------------------------------------------------
select is((select count(*)::int from pg_class where oid in ('public.saved_views'::regclass, 'public.form_layouts'::regclass,
  'public.nav_settings'::regclass) and relrowsecurity), 3, '1 row level security is on for all three tables');
select is((select count(*)::int from pg_policies where schemaname = 'public'
  and tablename in ('saved_views', 'form_layouts', 'nav_settings')), 12, '2 each table has four policies');
select is((select count(*)::int from unnest(array['saved_views', 'form_layouts', 'nav_settings']) as t
  where has_table_privilege('anon', 'public.' || t, 'SELECT')), 0, '3 anon has no access');
select is((select count(*)::int from pg_trigger where tgname = 'audit_row' and not tgisinternal and tgrelid in
  ('public.saved_views'::regclass, 'public.form_layouts'::regclass, 'public.nav_settings'::regclass)), 3,
  '4 all three use the existing audit function');
select is(has_function_privilege('anon', 'private.user_role_ids()', 'execute'), false, '5 anon cannot execute user_role_ids');
select is(has_function_privilege('authenticated', 'private.is_view_key_list(jsonb)', 'execute'), false,
  '6 the key-list helper is internal');
select is((select count(*)::int from public.nav_settings where id = account_id
  and account_id in ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002')), 2, '7 nav_settings.id repeats account_id');

-- Read access ------------------------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select is((select count(*)::int from public.saved_views), 4, '8 the owner sees every view of A and none of B');
select is((select count(*)::int from public.form_layouts), 3, '9 the owner sees every layout of A and none of B');
select is((select count(*)::int from public.nav_settings), 1, '10 the owner sees only A''s menu settings');
set local request.jwt.claims = '{"sub":"user_m","role":"authenticated"}';
select is((select string_agg(name, ',' order by name) from public.saved_views), 'All,Member view',
  '11 a member sees views for everyone and for the Member role only');
select is((select count(*)::int from public.form_layouts), 1, '12 a member sees only the layout for everyone');
select is((select count(*)::int from public.nav_settings), 1, '13 a member reads the menu settings');
set local request.jwt.claims = '{"sub":"user_s","role":"authenticated"}';
select is((select string_agg(name, ',' order by name) from public.saved_views), 'All,Sales view',
  '14 a role member sees that role''s view and the view for everyone');
select is((select count(*)::int from public.form_layouts), 2, '15 and the layouts for everyone and for the role');
set local request.jwt.claims = '{"sub":"user_adm","role":"authenticated"}';
select is((select count(*)::int from public.saved_views), 4, '16 a holder of admin.update sees every view');
set local request.jwt.claims = '{"sub":"user_ar","role":"authenticated"}';
select is((select count(*)::int from public.saved_views), 4, '17 a holder of admin.read sees every view');
set local request.jwt.claims = '{"sub":"user_x","role":"authenticated"}';
select is((select (select count(*) from public.saved_views) + (select count(*) from public.form_layouts)
  + (select count(*) from public.nav_settings))::int, 0, '18 a user in no account sees nothing');

-- Write access ------------------------------------------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"user_m","role":"authenticated"}';
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'Mine', '["full_name"]')$$, '42501', null, '19 a member cannot create a view');
select throws_ok($$insert into public.form_layouts (account_id, entity, layout)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', '{"sections":[],"hidden":[]}')$$, '42501', null, '20 or a layout');
select throws_ok($$insert into public.nav_settings (account_id, items)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '[]') on conflict (account_id) do update set items = excluded.items$$,
  '42501', null, '21 or save the menu');
with u as (update public.saved_views set name = 'Hacked' returning 1) select is(count(*)::int, 0, '22 a member updates no view') from u;
with u as (delete from public.saved_views returning 1) select is(count(*)::int, 0, '23 deletes no view') from u;
with u as (delete from public.form_layouts returning 1) select is(count(*)::int, 0, '24 deletes no layout') from u;
with u as (delete from public.nav_settings returning 1) select is(count(*)::int, 0, '25 deletes no menu settings') from u;
set local request.jwt.claims = '{"sub":"user_ar","role":"authenticated"}';
with u as (update public.nav_settings set items = '[]' returning 1) select is(count(*)::int, 0, '26 admin.read alone cannot write') from u;
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'All', '["name"]')$$, '42501', null,
  '27 the owner of B gets a plain permission error in A (does not reveal the name exists)');
with u as (update public.saved_views set name = 'Hacked' where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '28 the owner of B cannot update A''s views') from u;
with u as (delete from public.form_layouts where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '29 or delete A''s layouts') from u;
set local request.jwt.claims = '{"sub":"user_adm","role":"authenticated"}';
select lives_ok($$insert into public.saved_views (id, account_id, entity, name, columns, sort, filter)
  values ('aaaaaaaa-7777-0000-0000-000000000010', 'aaaaaaaa-0000-0000-0000-000000000001', 'tenants', '  Padded  ',
          '["full_name","custom.tnote"]', '{"key":"custom.tnote","dir":"desc"}', '{"status":["a","b"],"from":"2033-01-01","n":1,"x":null}')$$,
  '30 a holder of admin.update creates a view with sort, filter and a custom column');
select is((select name || '|' || updated_by from public.saved_views where id = 'aaaaaaaa-7777-0000-0000-000000000010'),
  'Padded|user_adm', '31 the name is trimmed and updated_by is set by the database');
select lives_ok($$update public.saved_views set updated_by = 'spoof', name = 'Renamed' where id = 'aaaaaaaa-7777-0000-0000-000000000010'$$,
  '32 it can be renamed');
select is((select updated_by from public.saved_views where id = 'aaaaaaaa-7777-0000-0000-000000000010'), 'user_adm',
  '33 a client cannot spoof updated_by');
with u as (delete from public.saved_views where id = 'aaaaaaaa-7777-0000-0000-000000000010' returning 1)
  select is(count(*)::int, 1, '34 and deleted') from u;

-- saved_views shape rules (as the owner of A) --------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', '   ', '["a"]')$$, 'VW001', null, '35 a blank name is refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', repeat('n', 61), '["a"]')$$, 'VW001', null, '36 a 61-character name is refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', '[]')$$, 'VW002', null, '37 no columns is refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', '{"a":1}')$$, 'VW002', null, '38 columns must be a list');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', '["Bad Key"]')$$, 'VW002', null, '39 a bad column key is refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', '[1]')$$, 'VW002', null, '40 a non-text column is refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', '["a","a"]')$$, 'VW002', null, '41 a repeated column is refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns)
  select 'aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', jsonb_agg('c' || g) from generate_series(1, 21) g$$,
  'VW002', null, '42 21 columns are refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns, sort)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', '["a"]', '{"key":"a","dir":"up"}')$$, 'VW003', null, '43 a bad sort direction is refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns, sort)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', '["a"]', '{"key":"a"}')$$, 'VW003', null, '44 sort needs a direction');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns, sort)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', '["a"]', '{"key":"a","dir":"asc","z":1}')$$, 'VW003', null, '45 an unknown sort key is refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns, sort)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', '["a"]', '"a"')$$, 'VW003', null, '46 a text sort is refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns, filter)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', '["a"]', '[1]')$$, 'VW004', null, '47 a list filter is refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns, filter)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', '["a"]', '{"a":{"b":1}}')$$, 'VW004', null, '48 a nested object is refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns, filter)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', '["a"]', '{"a":[[1]]}')$$, 'VW004', null, '49 a nested list is refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns, filter)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', '["a"]', '{"Bad Key":1}')$$, 'VW004', null, '50 a bad filter key is refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns, filter)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', '["a"]', jsonb_build_object('a', repeat('x', 2100)))$$,
  'VW013', null, '51 a filter over 2 KB is refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'reports', 'x', '["a"]')$$, '23514', null, '52 an unknown record type is refused');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns, role_id)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'x', '["a"]', 'bbbbbbbb-9999-0000-0000-000000000001')$$,
  'VW005', null, '53 another account''s role is refused');
select throws_ok($$update public.saved_views set entity = 'tenants' where id = 'aaaaaaaa-7777-0000-0000-000000000001'$$,
  'VW009', null, '54 the record type of a view cannot change');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'all', '["a"]')$$, 'VW006', null,
  '55 a name is unique per record type, ignoring case');

-- One default --------------------------------------------------------------------------------------------------------------
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns, is_default)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'Second', '["a"]', true)$$, 'VW007', null,
  '56 a second default for everyone is refused');
select throws_ok($$update public.saved_views set is_default = true, role_id = 'aaaaaaaa-9999-0000-0000-000000000002'
  where id = 'aaaaaaaa-7777-0000-0000-000000000004'$$, 'VW007', null, '57 a second default for a role is refused');
select lives_ok($$update public.saved_views set is_default = true where id = 'aaaaaaaa-7777-0000-0000-000000000004'$$,
  '58 each role can have its own default');
select lives_ok($$update public.saved_views set is_default = false where id = 'aaaaaaaa-7777-0000-0000-000000000001'$$,
  '59 the default can be removed');
select lives_ok($$update public.saved_views set is_default = true where id = 'aaaaaaaa-7777-0000-0000-000000000001'$$,
  '60 and set again');
select is((select count(*)::int from pg_indexes where schemaname = 'public'
  and indexname in ('saved_views_default_everyone_key', 'saved_views_default_role_key')), 2, '61 partial unique indexes back the rule');

-- Limit of 20 views per record type ----------------------------------------------------------------------------------------
select lives_ok($$insert into public.saved_views (account_id, entity, name, columns)
  select 'aaaaaaaa-0000-0000-0000-000000000001', 'expenses', 'View ' || g, '["a"]' from generate_series(1, 20) g$$,
  '62 20 views are allowed');
select throws_ok($$insert into public.saved_views (account_id, entity, name, columns)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'expenses', 'One more', '["a"]')$$, 'VW008', null, '63 the 21st is refused');
select lives_ok($$insert into public.saved_views (id, account_id, entity, name, columns)
  select id, account_id, entity, name, '["b"]' from public.saved_views where entity = 'expenses' and name = 'View 1'
  on conflict (id) do update set columns = excluded.columns$$, '64 upserting an existing view still works at the limit');
select lives_ok($$insert into public.saved_views (account_id, entity, name, columns)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'bookings', 'Other type', '["a"]')$$, '65 the limit is per record type');

-- form_layouts ----------------------------------------------------------------------------------------------------------------
select lives_ok($$insert into public.form_layouts (account_id, entity, layout)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases',
  '{"sections":[{"title":"","fields":["start_date","custom.lease_note"]},{"title":"Money","fields":["monthly_rent_cents"]}],"hidden":["due_day"]}')$$,
  '66 a valid layout is saved');
select throws_ok($$insert into public.form_layouts (account_id, entity, layout)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', '{"sections":[],"hidden":[]}')$$, '23505', null,
  '67 only one layout for everyone per record type');
select lives_ok($$insert into public.form_layouts (account_id, entity, role_id, layout)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', null, '{"sections":[],"hidden":["phone"]}')
  on conflict (account_id, entity, role_id) do update set layout = excluded.layout$$, '68 upsert replaces the layout for everyone');
select throws_ok($$insert into public.form_layouts (account_id, entity, layout)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'bookings', '[]')$$, 'VW010', null, '69 a layout must be an object');
select throws_ok($$insert into public.form_layouts (account_id, entity, layout)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'bookings', '{"sections":[]}')$$, 'VW010', null, '70 the hidden list is required');
select throws_ok($$insert into public.form_layouts (account_id, entity, layout)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'bookings', '{"sections":[],"hidden":[],"x":1}')$$, 'VW010', null, '71 unknown keys are refused');
select throws_ok($$insert into public.form_layouts (account_id, entity, layout)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'bookings', '{"sections":[{"title":"a","fields":[],"x":1}],"hidden":[]}')$$,
  'VW010', null, '72 unknown section keys are refused');
select throws_ok($$insert into public.form_layouts (account_id, entity, layout)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'bookings', jsonb_build_object('hidden', '[]'::jsonb,
  'sections', jsonb_build_array(jsonb_build_object('title', repeat('t', 61), 'fields', '[]'::jsonb))))$$,
  'VW010', null, '73 a 61-character section title is refused');
select throws_ok($$insert into public.form_layouts (account_id, entity, layout)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'bookings', '{"sections":["a"],"hidden":[]}')$$, 'VW010', null, '74 a section must be an object');
select throws_ok($$insert into public.form_layouts (account_id, entity, layout)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'bookings', '{"sections":[],"hidden":["Bad"]}')$$, 'VW010', null, '75 a bad field key is refused');
select throws_ok($$insert into public.form_layouts (account_id, entity, layout)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'bookings',
  '{"sections":[{"title":"a","fields":["x"]},{"title":"b","fields":["x"]}],"hidden":[]}')$$, 'VW010', null,
  '76 a field cannot be in two sections');
select throws_ok($$insert into public.form_layouts (account_id, entity, layout)
  select 'aaaaaaaa-0000-0000-0000-000000000001', 'bookings',
  jsonb_build_object('sections', '[]'::jsonb, 'hidden', jsonb_agg('f' || g || repeat('a', 30))) from generate_series(1, 300) g$$,
  'VW013', null, '77 a layout over 8 KB is refused');
select throws_ok($$insert into public.form_layouts (account_id, entity, role_id, layout)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'bookings', 'bbbbbbbb-9999-0000-0000-000000000001', '{"sections":[],"hidden":[]}')$$,
  'VW005', null, '78 another account''s role is refused');
select throws_ok($$update public.form_layouts set entity = 'bookings' where entity = 'leases'$$, 'VW009', null,
  '79 the record type of a layout cannot change');

-- nav_settings ----------------------------------------------------------------------------------------------------------------
select throws_ok($$update public.nav_settings set items = '[{"key":"dashboard","hidden":true}]'$$, 'VW012', null,
  '80 the dashboard cannot be hidden');
select throws_ok($$update public.nav_settings set items = '[{"key":"account","hidden":true}]'$$, 'VW012', null,
  '81 the account page cannot be hidden');
select throws_ok($$update public.nav_settings set items = '[{"key":"admin","hidden":false}]'$$, 'VW011', null,
  '82 the Admin link is not configurable');
select throws_ok($$update public.nav_settings set items = '{}'$$, 'VW011', null, '83 items must be a list');
select throws_ok($$update public.nav_settings set items = '["tenants"]'$$, 'VW011', null, '84 each item must be an object');
select throws_ok($$update public.nav_settings set items = '[{"key":"tenants"}]'$$, 'VW011', null, '85 hidden is required');
select throws_ok($$update public.nav_settings set items = '[{"key":"tenants","hidden":"yes"}]'$$, 'VW011', null, '86 hidden must be true or false');
select throws_ok($$update public.nav_settings set items = '[{"key":"tenants","hidden":false,"href":"/x"}]'$$, 'VW011', null,
  '87 unknown keys are refused');
select throws_ok($$update public.nav_settings set items = '[{"key":"tenants","hidden":false,"label":" "}]'$$, 'VW011', null,
  '88 a blank label is refused');
select throws_ok($$update public.nav_settings set items = jsonb_build_array(jsonb_build_object('key', 'tenants', 'hidden', false, 'label', repeat('l', 31)))$$,
  'VW011', null, '89 a 31-character label is refused');
select throws_ok($$update public.nav_settings set items = '[{"key":"tenants","hidden":false},{"key":"tenants","hidden":true}]'$$,
  'VW011', null, '90 a repeated item is refused');
select throws_ok($$update public.nav_settings set items = jsonb_build_array(jsonb_build_object('key', 'tenants', 'hidden', false, 'label', repeat('l', 5000)))$$,
  'VW013', null, '91 settings over 4 KB are refused');
select lives_ok($$insert into public.nav_settings (account_id, items) values ('aaaaaaaa-0000-0000-0000-000000000001',
  '[{"key":"account","hidden":false,"label":"Me"},{"key":"properties","hidden":true},{"key":"dashboard","hidden":false}]')
  on conflict (account_id) do update set items = excluded.items$$, '92 a valid menu is saved by upsert');
select is((select updated_by || '|' || (items -> 0 ->> 'key') from public.nav_settings), 'user_a|account',
  '93 order is kept and updated_by is set');

reset role;
set local request.jwt.claims = '{}';
select throws_ok($$update public.nav_settings set items = '[{"key":"dashboard","hidden":true}]'$$, 'VW012', null,
  '94 internal callers cannot hide the dashboard either');
select ok((select count(*) from pg_constraint where conname = 'nav_settings_no_lockout') = 1, '95 a CHECK backs the lock-out rule');

-- Audit ---------------------------------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
insert into public.saved_views (id, account_id, entity, name, columns)
  values ('aaaaaaaa-7777-0000-0000-000000000020', 'aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'Audited', '["a"]');
update public.saved_views set columns = '["b"]' where id = 'aaaaaaaa-7777-0000-0000-000000000020';
update public.saved_views set columns = '["b"]' where id = 'aaaaaaaa-7777-0000-0000-000000000020';
delete from public.saved_views where id = 'aaaaaaaa-7777-0000-0000-000000000020';
select is((select string_agg(action, ',' order by action) from public.audit_log
  where entity = 'saved_views' and record_id = 'aaaaaaaa-7777-0000-0000-000000000020' and actor_user_id = 'user_a'),
  'delete,insert,update', '96 insert, update and delete of a view are audited once each (a no-op update is not)');
select ok(exists (select 1 from public.audit_log where entity = 'form_layouts' and actor_user_id = 'user_a' and action = 'update'
  and record_id in (select id::text from public.form_layouts)), '97 layout changes are audited with the layout id');
select is((select count(*)::int from public.audit_log where entity = 'nav_settings' and actor_user_id = 'user_a'
  and action = 'update' and record_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 1,
  '98 menu changes are audited with the account id');
update public.nav_settings set items = items;
select is((select count(*)::int from public.audit_log where entity = 'nav_settings' and actor_user_id = 'user_a'), 1,
  '99 a no-op menu save is not audited');

-- Deleting a role ----------------------------------------------------------------------------------------------------------------
select lives_ok($$delete from public.account_roles where id = 'aaaaaaaa-9999-0000-0000-000000000003'$$,
  '100 a role without members can be deleted even though it has a view and a layout');
select is((select (select count(*) from public.saved_views where role_id = 'aaaaaaaa-9999-0000-0000-000000000003'
    or id = 'aaaaaaaa-7777-0000-0000-000000000004')
  + (select count(*) from public.form_layouts where role_id = 'aaaaaaaa-9999-0000-0000-000000000003'))::int, 0,
  '101 its view and layout are deleted with it, not turned into everyone rows');
select ok(exists (select 1 from public.audit_log where entity = 'saved_views' and action = 'delete'
  and record_id = 'aaaaaaaa-7777-0000-0000-000000000004' and actor_user_id = 'user_a'), '102 and that deletion is audited');
select ok(exists (select 1 from public.saved_views where id = 'aaaaaaaa-7777-0000-0000-000000000001'),
  '103 views for everyone are untouched');

-- Admin delete (reset to standard) ----------------------------------------------------------------------------------------------
with u as (delete from public.form_layouts where entity = 'leases' returning 1)
  select is(count(*)::int, 1, '104 an admin can delete a layout') from u;
with u as (delete from public.nav_settings returning 1) select is(count(*)::int, 1, '105 and reset the menu') from u;
reset role;
set local request.jwt.claims = '{}';

-- Account deletion --------------------------------------------------------------------------------------------------------------
select lives_ok($$delete from public.accounts where id = 'bbbbbbbb-0000-0000-0000-000000000002'$$,
  '106 an account with views, role views, layouts and menu settings can be deleted');
select lives_ok($$set constraints all immediate$$, '107 and no deferred constraint is left broken');
select is((select (select count(*) from public.saved_views where account_id = 'bbbbbbbb-0000-0000-0000-000000000002')
  + (select count(*) from public.form_layouts where account_id = 'bbbbbbbb-0000-0000-0000-000000000002')
  + (select count(*) from public.nav_settings where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'))::int, 0,
  '108 all its settings are gone');

select * from finish();
rollback;
