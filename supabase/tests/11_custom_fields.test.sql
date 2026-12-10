begin;
select plan(179);

-- Phase 6B-3: custom fields (custom_field_defs, custom_values on 5 tables, validation triggers, list RPC, public exposure).
-- Fixture ids: A = aaaaaaaa-0000-0000-0000-000000000001, B = bbbbbbbb-0000-0000-0000-000000000002.
-- Users: user_a owner of A; user_m plain member (Member role: properties/tenants CRUD, leases/bookings/expenses CRU, no admin);
-- user_adm member with a role holding admin read+update only; user_b owner of B; user_x belongs to nothing.
-- Properties: P1 ...1111...01 (long), P2 ...02 (short), P3 ...03, PUB ...04 (published, slug cf-test-stay), PB (account B).
-- T1 tenant ...2222...01, L1 lease ...4444...01, BK1 staff booking ...3333...01, BKP public booking ...02, E1 expense ...6666...01.
-- Fields (account A, properties): text_f 10, long_f 20, num_f 30, money_f 40, date_f 50, bool_f 60, choice_f 70 (red, blue, old),
-- arch_f 80 (archived, P1 keeps a value), ro_f 90 (read-only), unused_f 100. Others: tnote (tenants), lease_note (leases),
-- bnote (bookings), enote (expenses). Account B: b_only (properties).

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
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_adm', 'member'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'user_b', 'owner');
insert into public.account_roles (id, account_id, name, description) values
  ('aaaaaaaa-9999-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Admin-lite', 'admin only');
insert into public.role_permissions (role_id, entity, can_read, can_update) values
  ('aaaaaaaa-9999-0000-0000-000000000001', 'admin', true, true);
update public.accounts_memberships m set role_id = 'aaaaaaaa-9999-0000-0000-000000000001'
 where m.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and m.user_id = 'user_adm';

insert into public.custom_field_defs (account_id, entity, key, label, field_type, sort_order, read_only) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'text_f', 'Text F', 'text', 10, false),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'long_f', 'Long F', 'long_text', 20, false),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'num_f', 'Num F', 'number', 30, false),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'money_f', 'Money F', 'money_cents', 40, false),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'date_f', 'Date F', 'date', 50, false),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'bool_f', 'Bool F', 'boolean', 60, false),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'arch_f', 'Arch F', 'text', 80, false),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'ro_f', 'Read only F', 'text', 90, true),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'unused_f', 'Unused F', 'number', 100, false),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'tnote', 'Tenant note', 'text', 0, false),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'lease_note', 'Lease note', 'text', 0, false),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'bookings', 'bnote', 'Booking note', 'text', 0, false),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'expenses', 'enote', 'Expense note', 'text', 0, false),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'properties', 'b_only', 'B only', 'text', 0, false);
insert into public.custom_field_defs (account_id, entity, key, label, field_type, sort_order, options) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'choice_f', 'Choice F', 'choice', 70,
   '[{"value":"red","label":"Red"},{"value":"blue","label":"Blue"},{"value":"old","label":"Old"}]'::jsonb);

insert into public.properties (id, account_id, name, address_line1, city, state, postal_code, property_type, created_by, custom_values) values
  ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'P1 long', '1 A St', 'Austin', 'TX', '78701', 'long_term_rental', 'user_a', '{"arch_f":"keep","text_f":"seed"}'),
  ('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'P2 short', '2 A St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a', '{}'),
  ('aaaaaaaa-1111-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'P3 short', '3 A St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a', '{"choice_f":"old"}'),
  ('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'PB short', '1 B St', 'Dallas', 'TX', '75201', 'short_term_rental', 'user_b', '{}');
insert into public.properties (id, account_id, name, address_line1, city, state, postal_code, property_type, created_by,
                               slug, title, nightly_rate_cents, max_guests, is_published, custom_values) values
  ('aaaaaaaa-1111-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'PUB short', '4 A St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a',
   'cf-test-stay', 'CF Test Stay', 20000, 4, true, '{"text_f":"SECRETPROP"}');
insert into public.tenants (id, account_id, full_name, created_by) values
  ('aaaaaaaa-2222-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Tenant A', 'user_a');
insert into public.leases (id, account_id, property_id, primary_tenant_id, start_date, monthly_rent_cents, due_day, created_by) values
  ('aaaaaaaa-4444-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001',
   'aaaaaaaa-2222-0000-0000-000000000001', '2033-01-01', 100000, 1, 'user_a');
insert into public.bookings (id, account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by) values
  ('aaaaaaaa-3333-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002',
   'Guest A', '2033-06-10', '2033-06-14', 25000, 100000, 'user_a');
insert into public.bookings (id, account_id, property_id, guest_name, guest_email, check_in, check_out, nightly_rate_cents, total_cents,
                             created_by, source, status, custom_values) values
  ('aaaaaaaa-3333-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000004',
   'Pat Public', 'p@example.com', '2033-09-01', '2033-09-03', 20000, 40000, 'system:public', 'public', 'confirmed', '{"bnote":"SECRETBOOK"}');
insert into public.expenses (id, account_id, property_id, category_id, amount_cents, expense_date, created_by) values
  ('aaaaaaaa-6666-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', null,
   (select id from public.expense_categories where account_id is null and name = 'Cleaning'), 8000, '2033-01-12', 'user_a');

-- Archive the arch_f field (P1 keeps its value) and archive the 'old' option (P3 keeps its value).
update public.custom_field_defs set archived_at = now()
 where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'arch_f';
update public.custom_field_defs
   set options = '[{"value":"red","label":"Red"},{"value":"blue","label":"Blue"},{"value":"old","label":"Old","archived":true}]'::jsonb
 where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'choice_f';

create temp table claimed (t text);
grant all on claimed to public;
create temp table c1 (n int, ts timestamptz);
grant all on c1 to public;

-- Structure (15) ------------------------------------------------------------------------------------------------------
select is((select c.relrowsecurity from pg_class c where c.oid = 'public.custom_field_defs'::regclass), true,
  '1 row level security is on for custom_field_defs');
select is(has_table_privilege('authenticated', 'public.custom_field_defs', 'DELETE'), false,
  '2 authenticated has no DELETE privilege');
select is((select count(*)::int from unnest(array['SELECT', 'INSERT', 'UPDATE']) as p
           where has_table_privilege('authenticated', 'public.custom_field_defs', p)), 3,
  '3 authenticated can select, insert and update');
select is(has_table_privilege('anon', 'public.custom_field_defs', 'SELECT'), false, '4 anon has no access');
select is(has_table_privilege('service_role', 'public.custom_field_defs', 'DELETE'), false,
  '5 service_role has no DELETE privilege either');
select is((select count(*)::int from information_schema.columns
           where table_schema = 'public' and column_name = 'custom_values' and is_nullable = 'NO'
             and column_default like '%{}%'
             and table_name in ('properties', 'tenants', 'leases', 'bookings', 'expenses')), 5,
  '6 custom_values is not null with default {} on all 5 tables');
select is((select count(*)::int from pg_constraint
           where conname in ('properties_custom_values_valid', 'tenants_custom_values_valid', 'leases_custom_values_valid',
                             'bookings_custom_values_valid', 'expenses_custom_values_valid') and convalidated), 5,
  '7 the object + size CHECK exists and is validated on all 5 tables');
select ok((select pg_get_constraintdef(oid) from pg_constraint where conname = 'properties_custom_values_valid') like '%16384%',
  '8 the CHECK caps the JSON text at 16384 bytes');
select is((select count(*)::int from pg_trigger where tgname = 'custom_values_validate_ins' and not tgisinternal), 5,
  '9 the insert validation trigger is on all 5 tables');
select is((select count(*)::int from pg_trigger where tgname = 'custom_values_validate_upd' and not tgisinternal), 5,
  '10 the update validation trigger is on all 5 tables');
select is((select count(*)::int from pg_trigger
           where tgname = 'audit_row' and not tgisinternal and tgrelid = 'public.custom_field_defs'::regclass), 1,
  '11 definitions are audited by the existing audit trigger function');
select is(has_function_privilege('anon', 'private.validate_custom_values(uuid,text,jsonb,jsonb,boolean)', 'execute'), false,
  '12 anon cannot execute validate_custom_values');
select is(has_function_privilege('authenticated', 'private.validate_custom_values(uuid,text,jsonb,jsonb,boolean)', 'execute'), false,
  '13 authenticated cannot execute validate_custom_values');
select is(has_function_privilege('anon', 'public.list_custom_field_defs(uuid,text,boolean)', 'execute'), false,
  '14 anon cannot execute list_custom_field_defs');
select is(has_function_privilege('authenticated', 'public.list_custom_field_defs(uuid,text,boolean)', 'execute'), true,
  '15 authenticated can execute list_custom_field_defs');

-- Definitions: row level security (18) ------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select is((select count(*)::int from public.custom_field_defs where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 14,
  '16 the owner of A sees all 14 definitions of A');
select is((select count(*)::int from public.custom_field_defs where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0,
  '17 the owner of A sees none of B''s');
select lives_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'owner_added', 'Owner added', 'text')$$,
  '18 the owner creates a definition');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('bbbbbbbb-0000-0000-0000-000000000002', 'tenants', 'evil_a', 'Evil', 'text')$$, '42501', null,
  '19 the owner of A cannot create a definition in B');

set local request.jwt.claims = '{"sub":"user_m","role":"authenticated"}';
select is((select count(*)::int from public.custom_field_defs where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 15,
  '20 a plain member reads the definitions of A');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'member_added', 'Member', 'text')$$, '42501', null,
  '21 a member without admin.update cannot create a definition');
with u as (update public.custom_field_defs set label = 'Hacked'
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'text_f' returning 1)
  select is(count(*)::int, 0, '22 a member without admin.update cannot update a definition') from u;
select throws_ok($$delete from public.custom_field_defs where key = 'text_f'$$, '42501', null,
  '23 a member cannot delete a definition');

set local request.jwt.claims = '{"sub":"user_adm","role":"authenticated"}';
select lives_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'bookings', 'adm_added', 'Adm added', 'text')$$,
  '24 a member holding admin.update creates a definition');
with u as (update public.custom_field_defs set label = 'Renamed'
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'adm_added' returning 1)
  select is(count(*)::int, 1, '25 and updates it') from u;
select throws_ok($$delete from public.custom_field_defs where key = 'adm_added'$$, '42501', null,
  '26 even with admin.update nobody can delete a definition');

set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
select is((select count(*)::int from public.custom_field_defs where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 0,
  '27 the owner of B sees none of A''s definitions');
with u as (update public.custom_field_defs set label = 'Hacked'
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'text_f' returning 1)
  select is(count(*)::int, 0, '28 the owner of B cannot update A''s definitions') from u;
select lives_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('bbbbbbbb-0000-0000-0000-000000000002', 'properties', 'text_f', 'B text', 'text')$$,
  '29 the same key can exist in another account');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'text_f', 'Probe', 'text')$$, '42501', null,
  '30 inserting into A as B is a plain permission error (does not reveal that the key exists in A)');

set local request.jwt.claims = '{"sub":"user_x","role":"authenticated"}';
select is((select count(*)::int from public.custom_field_defs), 0, '31 a user in no account sees no definitions');

reset role;
set local request.jwt.claims = '{}';
select throws_ok($$delete from public.custom_field_defs where account_id = 'bbbbbbbb-0000-0000-0000-000000000002' and key = 'b_only'$$,
  'CF016', null, '32 even internal callers cannot delete a definition');
set local role service_role;
select throws_ok($$delete from public.custom_field_defs where key = 'b_only'$$, '42501', null,
  '33 the service role has no DELETE privilege on definitions');
reset role;

-- Key format and immutability (17), as the owner of A ----------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'a', 'L', 'text')$$, '23514', null, '34 a 1-character key is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'Abc', 'L', 'text')$$, '23514', null, '35 an uppercase key is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', '1abc', 'L', 'text')$$, '23514', null, '36 a key starting with a digit is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'my-key', 'L', 'text')$$, '23514', null, '37 a key with a dash is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'a' || repeat('b', 41), 'L', 'text')$$, '23514', null,
  '38 a 42-character key is refused');
select lives_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'a' || repeat('b', 40), 'L', 'text')$$,
  '39 a 41-character key is allowed');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'blank_label', '   ', 'text')$$, '23514', null,
  '40 a blank label is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'long_label', repeat('x', 81), 'text')$$, '23514', null,
  '41 an 81-character label is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type, help_text)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'help_long', 'L', 'text', repeat('h', 201))$$, '23514', null,
  '42 help text over 200 characters is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'bad_type', 'L', 'text2')$$, '23514', null,
  '43 an unknown field type is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'reports', 'bad_entity', 'L', 'text')$$, '23514', null,
  '44 an unknown record type is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'text_f', 'Dup', 'text')$$, 'CF011', null,
  '45 a duplicate key for the same account and record type is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'arch_f', 'Reuse', 'text')$$, 'CF011', null,
  '46 the key of an archived field cannot be reused');
select throws_ok($$update public.custom_field_defs set key = 'renamed'
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'text_f'$$, 'CF012', null, '47 a key cannot be changed');
select throws_ok($$update public.custom_field_defs set entity = 'tenants'
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'text_f'$$, 'CF012', null, '48 the record type cannot be changed');
select throws_ok($$update public.custom_field_defs set account_id = 'bbbbbbbb-0000-0000-0000-000000000002'
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'text_f'$$, 'CF012', null, '49 the account cannot be changed');
select lives_ok($$update public.custom_field_defs set help_text = repeat('h', 200)
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and entity = 'properties' and key = 'long_f'$$,
  '50 200-character help text is allowed');

-- Field type is locked once a value exists (10) -------------------------------------------------------------------------
select throws_ok($$update public.custom_field_defs set field_type = 'long_text'
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'text_f'$$, 'CF013', null,
  '51 the type of a field with stored values cannot change');
select lives_ok($$update public.custom_field_defs set field_type = 'boolean'
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'unused_f'$$,
  '52 the type of a field nobody has used can change');
select is((select field_type from public.custom_field_defs where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'unused_f'),
  'boolean', '53 and the change is stored');
select throws_ok($$update public.custom_field_defs set field_type = 'text', options = null
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'choice_f'$$, 'CF013', null,
  '54 a choice field whose option is stored cannot change type');
select lives_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'properties', 'nullval_f', 'Null val', 'text')$$,
  '55 the owner creates the nullval_f field');
select lives_ok($$update public.properties set custom_values = '{"nullval_f":null}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$,
  '56 a null value is stored for it');
select lives_ok($$update public.custom_field_defs set field_type = 'number'
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'nullval_f'$$,
  '57 a null value does not lock the type');
select lives_ok($$update public.custom_field_defs set archived_at = now()
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'nullval_f'$$,
  '58 a field can be archived');
select is((select archived_at is not null from public.custom_field_defs
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'nullval_f'), true, '59 and the archive time is stamped');
select lives_ok($$update public.custom_field_defs set archived_at = null
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'nullval_f'$$,
  '60 an archived field can be restored');

-- Limit of 40 active fields per record type (7) ------------------------------------------------------------------------
select lives_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  select 'aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'bulk_' || g::text, 'Bulk ' || g::text, 'text'
  from generate_series(1, 39) as g$$, '61 the owner fills the lease fields up to 40');
select is((select count(*)::int from public.custom_field_defs
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and entity = 'leases' and archived_at is null), 40,
  '62 there are 40 active lease fields');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'one_too_many', 'Too many', 'text')$$, 'CF010', null,
  '63 the 41st active field is refused');

set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
select lives_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('bbbbbbbb-0000-0000-0000-000000000002', 'leases', 'lease_note', 'B lease note', 'text')$$,
  '64 the limit is per account (B is unaffected)');

set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select lives_ok($$update public.custom_field_defs set archived_at = now()
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and entity = 'leases' and key = 'bulk_1'$$,
  '65 archiving a field frees a slot');
select lives_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leases', 'after_free', 'After free', 'text')$$,
  '66 and a new field fits again');
select throws_ok($$update public.custom_field_defs set archived_at = null
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and entity = 'leases' and key = 'bulk_1'$$, 'CF010', null,
  '67 restoring an archived field is refused when 40 are active');

-- Options (15) --------------------------------------------------------------------------------------------------------------
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'c_nullopt', 'L', 'choice')$$, 'CF015', null,
  '68 a choice field without options is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type, options)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'c_object', 'L', 'choice', '{"a":1}')$$, 'CF015', null,
  '69 options that are not an array are refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type, options)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'c_empty', 'L', 'choice', '[]')$$, 'CF015', null,
  '70 an empty option list is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type, options)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'c_many', 'L', 'choice',
          (select jsonb_agg(jsonb_build_object('value', 'v' || g::text, 'label', 'L' || g::text)) from generate_series(1, 51) as g))$$,
  'CF015', null, '71 more than 50 options are refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type, options)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'c_badval', 'L', 'choice', '[{"value":"Red","label":"Red"}]')$$, 'CF015', null,
  '72 an option value with uppercase letters is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type, options)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'c_dup', 'L', 'choice', '[{"value":"a","label":"A"},{"value":"a","label":"B"}]')$$,
  'CF015', null, '73 duplicate option values are refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type, options)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'c_nolabel', 'L', 'choice', '[{"value":"a"}]')$$, 'CF015', null,
  '74 an option without a label is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type, options)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'c_extra', 'L', 'choice', '[{"value":"a","label":"A","x":1}]')$$, 'CF015', null,
  '75 an option with an extra key is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type, options)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'c_flag', 'L', 'choice', '[{"value":"a","label":"A","archived":"yes"}]')$$, 'CF015', null,
  '76 a non-boolean archived flag is refused');
select throws_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type, options)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'not_choice', 'L', 'text', '[{"value":"a","label":"A"}]')$$, 'CF015', null,
  '77 options on a non-choice field are refused');
select lives_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type, options)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'opt_ok', 'Opt ok', 'choice',
          '[{"value":"a","label":"A"},{"value":"b","label":"B","archived":true}]')$$,
  '78 a valid choice field with an archived option is accepted');
select throws_ok($$update public.custom_field_defs set options = '[{"value":"a","label":"A"}]'
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'opt_ok'$$, 'CF014', null,
  '79 an option cannot be removed');
select throws_ok($$update public.custom_field_defs set options = '[{"value":"a2","label":"A"},{"value":"b","label":"B","archived":true}]'
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'opt_ok'$$, 'CF014', null,
  '80 an option value cannot be renamed');
select lives_ok($$update public.custom_field_defs
  set options = '[{"value":"a","label":"A!","archived":true},{"value":"b","label":"B"},{"value":"c","label":"C"}]'
  where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'opt_ok'$$,
  '81 options can be archived, restored, relabelled and added');
select is((select jsonb_array_length(options) from public.custom_field_defs
           where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'opt_ok'), 3, '82 and the new list is stored');

-- Value validation (as the owner, on P2 = ...1111...02) (43) -----------------------------------------------------------------
select lives_ok($$update public.properties set custom_values =
  '{"text_f":"hello","long_f":"long text","num_f":12.5,"money_f":1999,"date_f":"2032-02-29","bool_f":true,"choice_f":"red"}'
  where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, '83 valid values of every type are accepted');
select is((select custom_values ->> 'money_f' from public.properties where id = 'aaaaaaaa-1111-0000-0000-000000000002'), '1999',
  '84 and are stored');
select lives_ok($$update public.properties set custom_values = '{"text_f":null}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$,
  '85 a null value clears an optional field');
select throws_ok($$update public.properties set custom_values = '{"text_f":5}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF004', null,
  '86 text needs a JSON string');
select throws_ok($$update public.properties set custom_values = jsonb_build_object('text_f', repeat('x', 501))
  where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF005', null, '87 text over 500 characters is refused');
select lives_ok($$update public.properties set custom_values = jsonb_build_object('text_f', repeat('x', 500))
  where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, '88 text of exactly 500 characters is accepted');
select throws_ok($$update public.properties set custom_values = jsonb_build_object('long_f', repeat('x', 4001))
  where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF005', null, '89 long text over 4000 characters is refused');
select lives_ok($$update public.properties set custom_values = jsonb_build_object('long_f', repeat('x', 4000))
  where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, '90 long text of exactly 4000 characters is accepted');
select throws_ok($$update public.properties set custom_values = '{"num_f":"12"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF004', null,
  '91 a number needs a JSON number');
select throws_ok($$update public.properties set custom_values = '{"money_f":-1}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF005', null,
  '92 negative money is refused');
select throws_ok($$update public.properties set custom_values = '{"money_f":10.5}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF005', null,
  '93 fractional cents are refused');
select throws_ok($$update public.properties set custom_values = '{"money_f":"5"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF004', null,
  '94 money as a string is refused');
select throws_ok($$update public.properties set custom_values = '{"money_f":1000000001}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF005', null,
  '95 money above 1000000000 cents is refused');
select lives_ok($$update public.properties set custom_values = '{"money_f":1000000000}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$,
  '96 money of exactly 1000000000 cents is accepted');
select lives_ok($$update public.properties set custom_values = '{"money_f":0}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$,
  '97 zero cents is accepted');
select throws_ok($$update public.properties set custom_values = '{"date_f":"2031-02-29"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF005', null,
  '98 a date that does not exist is refused');
select throws_ok($$update public.properties set custom_values = '{"date_f":"02/03/2032"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF005', null,
  '99 a date not written YYYY-MM-DD is refused');
select throws_ok($$update public.properties set custom_values = '{"date_f":20320229}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF004', null,
  '100 a date given as a number is refused');
select throws_ok($$update public.properties set custom_values = '{"bool_f":"true"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF004', null,
  '101 a boolean given as a string is refused');
select throws_ok($$update public.properties set custom_values = '{"choice_f":"green"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF005', null,
  '102 a choice that is not an option is refused');
select throws_ok($$update public.properties set custom_values = '{"choice_f":"old"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF005', null,
  '103 a newly chosen archived option is refused');
select throws_ok($$update public.properties set custom_values = '{"choice_f":5}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF004', null,
  '104 a choice given as a number is refused');
select lives_ok($$update public.properties set custom_values = '{"choice_f":"old","text_f":"x"}' where id = 'aaaaaaaa-1111-0000-0000-000000000003'$$,
  '105 an existing archived option value may stay while other values change');
select throws_ok($$update public.properties set custom_values = '{"nope":"x"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF002', null,
  '106 an unknown key is refused');
select throws_ok($$update public.properties set custom_values = '{"tnote":"x"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF002', null,
  '107 a key defined for another record type is refused');
select throws_ok($$update public.properties set custom_values = '{"b_only":"x"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF002', null,
  '108 a key defined only in another account is refused');
select throws_ok($$update public.properties set custom_values = '{"arch_f":"new"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF003', null,
  '109 a new value for an archived field is refused');
select lives_ok($$update public.properties set custom_values = '{"arch_f":"keep","text_f":"seed2"}' where id = 'aaaaaaaa-1111-0000-0000-000000000001'$$,
  '110 an existing value of an archived field may stay');
select throws_ok($$update public.properties set custom_values = '{"arch_f":"changed","text_f":"seed2"}' where id = 'aaaaaaaa-1111-0000-0000-000000000001'$$, 'CF003', null,
  '111 an existing value of an archived field cannot be changed');
select lives_ok($$update public.properties set custom_values = '{"text_f":"seed2"}' where id = 'aaaaaaaa-1111-0000-0000-000000000001'$$,
  '112 an existing value of an archived field can be removed');
select throws_ok($$update public.properties set custom_values = '[]' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF001', null,
  '113 an array instead of an object is refused');
select throws_ok($$update public.properties set custom_values = '"x"' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF001', null,
  '114 a scalar instead of an object is refused');
select throws_ok($$update public.properties set custom_values = null where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF001', null,
  '115 a null instead of an object is refused');
select throws_ok($$update public.properties set custom_values = jsonb_build_object('text_f', repeat('x', 17000))
  where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF008', null, '116 more than 16 KB of values is refused');
select lives_ok($$update public.properties set notes = 'a note' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$,
  '117 an update that does not touch custom_values is unaffected');
select lives_ok($$update public.tenants set custom_values = '{"tnote":"hi"}' where id = 'aaaaaaaa-2222-0000-0000-000000000001'$$,
  '118 tenants accept valid values');
select lives_ok($$update public.leases set custom_values = '{"lease_note":"x"}' where id = 'aaaaaaaa-4444-0000-0000-000000000001'$$,
  '119 leases accept valid values');
select lives_ok($$update public.bookings set custom_values = '{"bnote":"x"}' where id = 'aaaaaaaa-3333-0000-0000-000000000001'$$,
  '120 bookings accept valid values');
select lives_ok($$update public.expenses set custom_values = '{"enote":"x"}' where id = 'aaaaaaaa-6666-0000-0000-000000000001'$$,
  '121 expenses accept valid values');
select throws_ok($$update public.tenants set custom_values = '{"nope":"x"}' where id = 'aaaaaaaa-2222-0000-0000-000000000001'$$, 'CF002', null,
  '122 tenants refuse unknown keys');
select throws_ok($$update public.leases set custom_values = '{"nope":"x"}' where id = 'aaaaaaaa-4444-0000-0000-000000000001'$$, 'CF002', null,
  '123 leases refuse unknown keys');
select throws_ok($$update public.bookings set custom_values = '{"nope":"x"}' where id = 'aaaaaaaa-3333-0000-0000-000000000001'$$, 'CF002', null,
  '124 bookings refuse unknown keys');
select throws_ok($$update public.expenses set custom_values = '{"nope":"x"}' where id = 'aaaaaaaa-6666-0000-0000-000000000001'$$, 'CF002', null,
  '125 expenses refuse unknown keys');

-- Required fields (12) ----------------------------------------------------------------------------------------------------
reset role;
set local request.jwt.claims = '{}';
insert into public.custom_field_defs (account_id, entity, key, label, field_type, required, visible) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'expenses', 'ticket_no', 'Ticket no', 'text', true, true),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'expenses', 'hidden_req', 'Hidden required', 'text', true, false);
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select throws_ok($$insert into public.expenses (id, account_id, property_id, category_id, amount_cents, expense_date, created_by)
  values ('aaaaaaaa-6666-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', null,
          (select id from public.expense_categories where account_id is null and name = 'Cleaning'), 1000, '2033-01-13', 'user_a')$$,
  'CF006', null, '126 a signed-in insert without a required field is refused');
select throws_ok($$insert into public.expenses (id, account_id, property_id, category_id, amount_cents, expense_date, created_by, custom_values)
  values ('aaaaaaaa-6666-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', null,
          (select id from public.expense_categories where account_id is null and name = 'Cleaning'), 1000, '2033-01-13', 'user_a',
          '{"ticket_no":""}')$$,
  'CF006', null, '127 a blank required text is refused');
select lives_ok($$insert into public.expenses (id, account_id, property_id, category_id, amount_cents, expense_date, created_by, custom_values)
  values ('aaaaaaaa-6666-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', null,
          (select id from public.expense_categories where account_id is null and name = 'Cleaning'), 1000, '2033-01-13', 'user_a',
          '{"ticket_no":"T-1"}')$$,
  '128 with the required field filled the insert works (a hidden required field is not demanded)');
reset role;
set local request.jwt.claims = '{}';
select lives_ok($$insert into public.expenses (id, account_id, property_id, category_id, amount_cents, expense_date, created_by)
  values ('aaaaaaaa-6666-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', null,
          (select id from public.expense_categories where account_id is null and name = 'Cleaning'), 1000, '2033-01-14', 'system:test')$$,
  '129 an internal insert (no signed-in user) is never blocked by a required field');
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select lives_ok($$update public.expenses set notes = 'old row' where id = 'aaaaaaaa-6666-0000-0000-000000000001'$$,
  '130 an old row that predates the required field still saves');
select lives_ok($$update public.expenses set custom_values = '{"enote":"x2"}' where id = 'aaaaaaaa-6666-0000-0000-000000000001'$$,
  '131 and so does a custom value change on it (required is not enforced on update)');
select throws_ok($$update public.expenses set custom_values = '{"ticket_no":null}' where id = 'aaaaaaaa-6666-0000-0000-000000000002'$$, 'CF006', null,
  '132 explicitly nulling a required value is refused');
select throws_ok($$update public.expenses set custom_values = '{}' where id = 'aaaaaaaa-6666-0000-0000-000000000002'$$, 'CF006', null,
  '133 removing a required value is refused');

reset role;
set local request.jwt.claims = '{}';
insert into public.custom_field_defs (account_id, entity, key, label, field_type, required, read_only) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'req_ro', 'Required read-only', 'text', true, true);
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_m","role":"authenticated"}';
select lives_ok($$insert into public.tenants (account_id, full_name, created_by)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'Member tenant', 'user_m')$$,
  '134 a required read-only field is not demanded from someone who could not fill it');
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select throws_ok($$insert into public.tenants (account_id, full_name, created_by)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'Admin tenant', 'user_a')$$, 'CF006', null,
  '135 but it is demanded from an admin');

reset role;
set local request.jwt.claims = '{}';
insert into public.custom_field_defs (account_id, entity, key, label, field_type, required) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'bookings', 'bk_req', 'Booking required', 'text', true);
select lives_ok($$insert into public.bookings (id, account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by)
  values ('aaaaaaaa-3333-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002',
          'Online guest', '2033-07-01', '2033-07-03', 25000, 50000, 'system:public_checkout')$$,
  '136 an internal booking insert (like online checkout) works even with a required booking field');
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select throws_ok($$insert into public.bookings (id, account_id, property_id, guest_name, check_in, check_out, nightly_rate_cents, total_cents, created_by)
  values ('aaaaaaaa-3333-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002',
          'Staff guest', '2033-08-01', '2033-08-03', 25000, 50000, 'user_a')$$, 'CF006', null,
  '137 a staff booking without it is refused');

-- Read-only fields (8) -----------------------------------------------------------------------------------------------------
select lives_ok($$update public.properties set custom_values = '{"ro_f":"locked","text_f":"t"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$,
  '138 an admin sets a read-only field');
set local request.jwt.claims = '{"sub":"user_m","role":"authenticated"}';
select throws_ok($$update public.properties set custom_values = '{"ro_f":"hacked","text_f":"t"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF007', null,
  '139 a member without admin.update cannot change a read-only field');
select throws_ok($$update public.properties set custom_values = '{"text_f":"t"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$, 'CF007', null,
  '140 nor remove it');
select lives_ok($$update public.properties set custom_values = '{"ro_f":"locked","text_f":"t2"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$,
  '141 but can change other fields while leaving it as it is');
select throws_ok($$insert into public.properties (account_id, name, address_line1, city, state, postal_code, property_type, created_by, custom_values)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'CF ro prop', '9 A St', 'Austin', 'TX', '78701', 'long_term_rental', 'user_m', '{"ro_f":"x"}')$$,
  'CF007', null, '142 nor set it on a new record');
select lives_ok($$insert into public.properties (account_id, name, address_line1, city, state, postal_code, property_type, created_by)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'CF member prop', '8 A St', 'Austin', 'TX', '78701', 'long_term_rental', 'user_m')$$,
  '143 a member still creates records that have no custom values');
select is((select custom_values::text from public.properties where name = 'CF member prop'), '{}',
  '144 and the default is an empty object');
reset role;
set local request.jwt.claims = '{}';
select lives_ok($$update public.properties set custom_values = '{"ro_f":"system","text_f":"t2"}' where id = 'aaaaaaaa-1111-0000-0000-000000000002'$$,
  '145 internal work (no signed-in user) can change a read-only field');

-- Audit (11) ----------------------------------------------------------------------------------------------------------------
select is((select count(*)::int from public.audit_log a
           where a.entity = 'custom_field_defs' and a.action = 'insert' and a.actor_user_id = 'user_a'
             and a.record_id = (select d.id::text from public.custom_field_defs d
                                where d.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and d.key = 'owner_added')), 1,
  '146 creating a definition is audited with the actor');
select is((select count(*)::int from public.audit_log a
           where a.entity = 'custom_field_defs' and a.action = 'update' and a.actor_user_id = 'user_adm'
             and a.new_data ->> 'label' = 'Renamed' and a.old_data ->> 'label' = 'Adm added'), 1,
  '147 changing a definition is audited with old and new values');
select is((select count(*)::int from public.audit_log a
           where a.entity = 'custom_field_defs' and a.action = 'update'
             and a.record_id = (select d.id::text from public.custom_field_defs d
                                where d.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and d.key = 'nullval_f')
             and a.old_data ->> 'archived_at' is null and a.new_data ->> 'archived_at' is not null), 1,
  '148 archiving a definition is audited');
insert into c1
  select (select count(*)::int from public.audit_log a where a.entity = 'custom_field_defs'),
         (select d.updated_at from public.custom_field_defs d
           where d.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and d.key = 'owner_added');
update public.custom_field_defs set label = label
 where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'owner_added';
select is((select count(*)::int from public.audit_log a where a.entity = 'custom_field_defs'), (select n from c1),
  '149 an update that changes nothing is not audited');
select is((select d.updated_at from public.custom_field_defs d
           where d.account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and d.key = 'owner_added'), (select ts from c1),
  '150 and does not move updated_at');
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select lives_ok($$insert into public.custom_field_defs (account_id, entity, key, label, field_type, updated_by)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'tenants', 'spoof_t', 'Spoof', 'text', 'evil')$$,
  '151 a client can send updated_by');
reset role;
set local request.jwt.claims = '{}';
select is((select updated_by from public.custom_field_defs where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and key = 'spoof_t'),
  'user_a', '152 but the database stores the real signed-in user instead');
select is((select count(*)::int from public.audit_log a
           where a.entity = 'properties' and a.record_id = 'aaaaaaaa-1111-0000-0000-000000000002' and a.actor_user_id = 'user_a'
             and a.new_data -> 'custom_values' ->> 'text_f' = 'hello'), 1,
  '153 a custom value change is audited (the snapshot includes custom_values)');
select is((select count(*)::int from public.audit_log a
           where a.entity = 'bookings' and a.record_id = 'aaaaaaaa-3333-0000-0000-000000000001' and a.action = 'update'
             and a.new_data -> 'custom_values' ->> 'bnote' = 'x'
             and (a.old_data ? 'custom_values') and not (a.new_data ? 'guest_name')), 1,
  '154 booking snapshots include custom_values and still omit guest_name (redaction unchanged)');
select is((select count(*)::int from public.audit_log a
           where a.entity = 'tenants' and a.record_id = 'aaaaaaaa-2222-0000-0000-000000000001' and a.action = 'update'
             and a.new_data -> 'custom_values' ->> 'tnote' = 'hi'), 1,
  '155 tenant snapshots include custom_values');
select is((select count(*)::int from public.audit_log a
           where a.entity = 'properties' and a.action = 'insert' and a.new_data ->> 'name' = 'CF member prop'
             and (a.new_data ? 'custom_values')), 1,
  '156 insert snapshots include custom_values');

-- Public exposure (15) -------------------------------------------------------------------------------------------------------
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and p.proname in ('public_list_stays', 'public_get_stay', 'public_stay_unavailable_dates', 'get_booking_for_confirmation',
                               'create_public_booking_hold', 'confirm_booking_payment', 'claim_due_emails',
                               'get_booking_refund_context', 'record_booking_refund', 'compute_refund_cents')), 10,
  '157 all 10 guest-facing and email functions were checked');
select is((with f as materialized (
             select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public'
               and p.proname in ('public_list_stays', 'public_get_stay', 'public_stay_unavailable_dates', 'get_booking_for_confirmation',
                                 'create_public_booking_hold', 'confirm_booking_payment', 'claim_due_emails',
                                 'get_booking_refund_context', 'record_booking_refund', 'compute_refund_cents'))
           select count(*)::int from f where strpos(lower(pg_get_functiondef(f.oid)), 'custom_') > 0), 0,
  '158 none of their source code mentions custom values or fields');
select is((with f as materialized (
             select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public'
               and p.proname in ('public_list_stays', 'public_get_stay', 'public_stay_unavailable_dates', 'get_booking_for_confirmation',
                                 'create_public_booking_hold', 'confirm_booking_payment', 'claim_due_emails',
                                 'get_booking_refund_context', 'record_booking_refund', 'compute_refund_cents'))
           select count(*)::int from f where lower(pg_get_function_result(f.oid)) like '%custom%'), 0,
  '159 and none returns a custom column');
set local role anon;
set local request.jwt.claims = '{}';
select is((select count(*)::int from public.public_get_stay('cf-test-stay')), 1, '160 the published property is returned to anon');
select is((select count(*)::int from public.public_get_stay('cf-test-stay') s
           where to_jsonb(s)::text ilike '%secretprop%' or to_jsonb(s)::text ilike '%custom%'), 0,
  '161 public_get_stay does not return custom values');
select ok((select count(*) from public.public_list_stays()) >= 1, '162 the listing returns the published property');
select is((select count(*)::int from public.public_list_stays() s
           where to_jsonb(s)::text ilike '%secretprop%' or to_jsonb(s)::text ilike '%custom%'), 0,
  '163 public_list_stays does not return custom values');
select is((select count(*)::int from public.public_stay_unavailable_dates('cf-test-stay', '2033-08-01', '2033-10-01')), 1,
  '164 the booked dates are returned to anon');
select is((select count(*)::int from public.public_stay_unavailable_dates('cf-test-stay', '2033-08-01', '2033-10-01') s
           where to_jsonb(s)::text ilike '%secretbook%' or to_jsonb(s)::text ilike '%custom%'), 0,
  '165 and only as dates, with no custom values');
select throws_ok($$select custom_values from public.properties$$, '42501', null, '166 anon cannot read custom_values directly');
select throws_ok($$select * from public.custom_field_defs$$, '42501', null, '167 anon cannot read definitions');
reset role;
set local request.jwt.claims = '{}';
set local role service_role;
select is((select count(*)::int from public.get_booking_for_confirmation('aaaaaaaa-3333-0000-0000-000000000002'::uuid)), 1,
  '168 the confirmation page getter returns the public booking');
select is((select count(*)::int from public.get_booking_for_confirmation('aaaaaaaa-3333-0000-0000-000000000002'::uuid) g
           where to_jsonb(g)::text ilike '%secretbook%' or to_jsonb(g)::text ilike '%custom%'), 0,
  '169 and does not return custom values');
insert into claimed select to_jsonb(c)::text from public.claim_due_emails(50) c;
select ok((select count(*) from claimed) >= 1, '170 the email claim returned at least one email');
select is((select count(*)::int from claimed where t ilike '%secretbook%' or t ilike '%secretprop%' or t ilike '%custom%'), 0,
  '171 and no email data carries custom values');
reset role;

-- list_custom_field_defs (5) -----------------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
select is((select count(*)::int from public.list_custom_field_defs('aaaaaaaa-0000-0000-0000-000000000001', 'properties')),
  (select count(*)::int from public.custom_field_defs
    where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and entity = 'properties' and archived_at is null),
  '172 the list leaves out archived fields by default');
select is((select count(*)::int from public.list_custom_field_defs('aaaaaaaa-0000-0000-0000-000000000001', 'properties', true)),
  (select count(*)::int from public.custom_field_defs
    where account_id = 'aaaaaaaa-0000-0000-0000-000000000001' and entity = 'properties'),
  '173 and includes them on request');
select ok((select coalesce(bool_and(x.so >= x.prev_so or x.prev_so is null), false)
           from (select f.sort_order as so, lag(f.sort_order) over () as prev_so
                 from public.list_custom_field_defs('aaaaaaaa-0000-0000-0000-000000000001', 'properties', true) f) x),
  '174 the list is ordered by sort_order');
select is((select count(distinct f.entity)::int from public.list_custom_field_defs('aaaaaaaa-0000-0000-0000-000000000001') f), 5,
  '175 without an entity it returns all five record types');
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';
select is((select count(*)::bigint from public.list_custom_field_defs('aaaaaaaa-0000-0000-0000-000000000001', null, true)), 0::bigint,
  '176 another account gets nothing (row level security applies)');
reset role;
set local request.jwt.claims = '{}';

-- No behaviour change and account deletion (3) ----------------------------------------------------------------------------------
select is((select count(*)::int from pg_trigger t
           where t.tgname = 'custom_values_validate_upd' and not t.tgisinternal
             and pg_get_triggerdef(t.oid) ilike '%UPDATE OF custom_values%'
             and pg_get_triggerdef(t.oid) ilike '%IS DISTINCT FROM%'), 5,
  '177 the update trigger fires only when custom_values is set and changed (ordinary updates never run it)');
select lives_ok($$delete from public.accounts where id = 'bbbbbbbb-0000-0000-0000-000000000002'$$,
  '178 deleting an account that has definitions still works (cascade)');
select is((select count(*)::int from public.custom_field_defs where account_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0,
  '179 and its definitions are gone');

select * from finish();
rollback;
