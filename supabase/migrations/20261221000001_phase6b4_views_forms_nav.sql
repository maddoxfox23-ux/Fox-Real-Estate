-- Phase 6B-4: saved list views, form layouts and menu (sitemap) settings, per account.
-- Safe to re-run (idempotent, additive). Paste the whole file into the Supabase SQL Editor (one run, one transaction).
-- Depends on 20261217000001 (roles, permitted_account_ids, has_permission, audit_row). No existing migration is edited,
-- and no existing table, policy, trigger or function is changed. Business rules (field_rules) are NOT part of this release.
--
-- WHAT THIS ADDS
--   public.saved_views, public.form_layouts, public.nav_settings, private.user_role_ids(),
--   private.is_view_key_list(jsonb) and one guard trigger function per table.
--
-- ALL THREE ARE PRESENTATION SETTINGS, NOT SECURITY.
--   A hidden column, field or menu item is only hidden on screen. Anyone who may read a record can still read all of it,
--   and every route stays protected by row level security and permissions exactly as before.
--   A form layout must never hide a REQUIRED field from a form. The database does not know which built-in fields are
--   required, so the app enforces this (required fields are always shown, whatever the layout says).
--
-- WHO MAY DO WHAT
--   Read: members of the account get the rows for everyone (role_id null) and for their own role; holders of admin.read
--         or admin.update get every row of the account. nav_settings has no role: every member reads it.
--   Insert/update/delete: admin.update (private.permitted_account_ids, same helper as feature_flags/custom_field_defs).
--   Platform admin gets no special access (business configuration). anon has nothing.
--   Every change is audited by the existing private.audit_row (entity = table name).
--
-- DELETING A ROLE: saved views and form layouts made for that role are deleted with it (cascade). "Set null" was rejected
--   because it would silently show a role-only view to everyone, and could collide with the existing "everyone" layout,
--   default or name and so BLOCK the role deletion. These rows are settings, not data, the deletions are audited, and a
--   role that still has members cannot be deleted at all (unchanged 6B-1 rule).
--
-- ERROR CODES (SQLSTATE; message = snake_case name, DETAIL = friendly sentence)
--   VW001 invalid_name              VW002 invalid_columns            VW003 invalid_sort
--   VW004 invalid_filter            VW005 role_not_in_account        VW006 name_already_used
--   VW007 default_already_set       VW008 too_many_views             VW009 identity_fixed
--   VW010 invalid_layout            VW011 invalid_nav_items          VW012 nav_item_cannot_be_hidden
--   VW013 settings_too_large
--   42501 not allowed; 23514 unknown entity; 23505 a second layout for the same account + entity + role.
--
-- SIZE LIMITS are measured on Postgres' JSON text (octet_length(x::text)), which is slightly longer than JSON.stringify.
--
-- REVERT (manual, in this order; deletes all saved views, layouts and menu settings):
--   drop table public.saved_views, public.form_layouts, public.nav_settings;
--   drop function private.saved_views_guard(), private.form_layouts_guard(), private.nav_settings_guard(),
--     private.is_view_key_list(jsonb), private.user_role_ids();
--   Audit rows already written stay (the audit log is append-only).

create schema if not exists private;

-- Helpers ------------------------------------------------------------------------------------------------------------
-- The role ids of the CURRENT user (one per membership). A member with no role_id yet counts as the system Member role
-- (same fallback as private.permitted_account_ids).
create or replace function private.user_role_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
           m.role_id,
           (select r.id from public.account_roles r
             where r.account_id = m.account_id and r.is_system and r.name = 'Member'))
  from public.accounts_memberships m
  where m.user_id = (select auth.jwt() ->> 'sub')
$$;
revoke all on function private.user_role_ids() from public, anon;
grant execute on function private.user_role_ids() to authenticated;

-- True when p is a JSON array of distinct column/field keys. 'custom.<key>' names a custom field. Used only by the
-- guard triggers (security definer), so no API role needs execute.
create or replace function private.is_view_key_list(p jsonb)
returns boolean
language plpgsql immutable
set search_path = ''
as $$
begin
  if p is null or jsonb_typeof(p) <> 'array' then
    return false;
  end if;
  if exists (select 1 from jsonb_array_elements(p) as e
             where jsonb_typeof(e.value) <> 'string'
                or (e.value #>> '{}') !~ '^(custom\.)?[a-z][a-z0-9_]{0,40}$') then
    return false;
  end if;
  return (select count(*) = count(distinct e.value) from jsonb_array_elements(p) as e);
end;
$$;
revoke all on function private.is_view_key_list(jsonb) from public, anon, authenticated;

-- Tables -------------------------------------------------------------------------------------------------------------
-- The composite foreign key (role_id, account_id) makes a role of another account impossible. A null role_id skips it.
create table if not exists public.saved_views (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  entity text not null,
  name text not null,
  columns jsonb not null,
  sort jsonb,
  filter jsonb not null default '{}'::jsonb,
  role_id uuid,
  is_default boolean not null default false,
  updated_by text,
  updated_at timestamptz not null default now(),
  constraint saved_views_role_fkey foreign key (role_id, account_id)
    references public.account_roles (id, account_id) on delete cascade,
  constraint saved_views_entity_check
    check (entity in ('properties', 'tenants', 'leases', 'bookings', 'expenses')),
  constraint saved_views_name_length check (char_length(btrim(name)) between 1 and 60),
  constraint saved_views_columns_shape check (
    case when jsonb_typeof(columns) = 'array' then jsonb_array_length(columns) between 1 and 20 else false end),
  constraint saved_views_sort_shape check (sort is null or jsonb_typeof(sort) = 'object'),
  constraint saved_views_filter_shape check (jsonb_typeof(filter) = 'object' and octet_length(filter::text) <= 2048)
);
alter table public.saved_views enable row level security;
-- Names are unique per account + entity, ignoring upper/lower case.
create unique index if not exists saved_views_name_key on public.saved_views (account_id, entity, lower(name));
create unique index if not exists saved_views_default_everyone_key on public.saved_views (account_id, entity)
  where is_default and role_id is null;
create unique index if not exists saved_views_default_role_key on public.saved_views (account_id, entity, role_id)
  where is_default and role_id is not null;
create index if not exists saved_views_role_idx on public.saved_views (role_id, account_id);

create table if not exists public.form_layouts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  entity text not null,
  role_id uuid,
  layout jsonb not null,
  updated_by text,
  updated_at timestamptz not null default now(),
  constraint form_layouts_account_entity_role_key unique nulls not distinct (account_id, entity, role_id),
  constraint form_layouts_role_fkey foreign key (role_id, account_id)
    references public.account_roles (id, account_id) on delete cascade,
  constraint form_layouts_entity_check
    check (entity in ('properties', 'tenants', 'leases', 'bookings', 'expenses')),
  constraint form_layouts_layout_shape check (jsonb_typeof(layout) = 'object' and octet_length(layout::text) <= 8192)
);
alter table public.form_layouts enable row level security;
create index if not exists form_layouts_role_idx on public.form_layouts (role_id, account_id);

-- id repeats account_id only so that the existing audit function records which row changed (it reads 'id').
create table if not exists public.nav_settings (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  id uuid generated always as (account_id) stored,
  items jsonb not null,
  updated_by text,
  updated_at timestamptz not null default now(),
  constraint nav_settings_items_shape check (jsonb_typeof(items) = 'array' and octet_length(items::text) <= 4096),
  -- Lock-out protection (backstop for the guard trigger).
  constraint nav_settings_no_lockout check (
    not jsonb_path_exists(items, '$[*] ? ((@.key == "dashboard" || @.key == "account") && @.hidden == true)'))
);
alter table public.nav_settings enable row level security;

-- Guard: saved_views ---------------------------------------------------------------------------------------------------
create or replace function private.saved_views_guard()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.jwt() ->> 'sub');
begin
  -- Permission first, so the errors below never reveal anything about another account.
  if tg_op = 'INSERT' and v_uid is not null
     and not private.has_permission(new.account_id, 'admin', 'update') then
    raise exception 'new row violates row-level security policy for table "saved_views"' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.id <> old.id or new.account_id <> old.account_id or new.entity <> old.entity) then
    raise exception 'identity_fixed' using errcode = 'VW009',
      detail = 'A saved view cannot be moved to another account or record type.';
  end if;

  if new.name is null or char_length(btrim(new.name)) not between 1 and 60 then
    raise exception 'invalid_name' using errcode = 'VW001', detail = 'A view name needs 1 to 60 characters.';
  end if;
  new.name := btrim(new.name);

  if not private.is_view_key_list(new.columns) then
    raise exception 'invalid_columns' using errcode = 'VW002',
      detail = 'Columns must be a list of different column keys.';
  end if;
  if jsonb_array_length(new.columns) not between 1 and 20 then
    raise exception 'invalid_columns' using errcode = 'VW002', detail = 'A view needs between 1 and 20 columns.';
  end if;

  if new.sort = 'null'::jsonb then
    new.sort := null;
  end if;
  if new.sort is not null then
    if jsonb_typeof(new.sort) <> 'object' then
      raise exception 'invalid_sort' using errcode = 'VW003', detail = 'Sort must be a column key and a direction.';
    end if;
    if (new.sort - 'key' - 'dir') <> '{}'::jsonb
       or jsonb_typeof(new.sort -> 'key') is distinct from 'string'
       or jsonb_typeof(new.sort -> 'dir') is distinct from 'string'
       or (new.sort ->> 'key') !~ '^(custom\.)?[a-z][a-z0-9_]{0,40}$'
       or (new.sort ->> 'dir') not in ('asc', 'desc') then
      raise exception 'invalid_sort' using errcode = 'VW003',
        detail = 'Sort must be exactly a column key and a direction of asc or desc.';
    end if;
  end if;

  if new.filter is null or new.filter = 'null'::jsonb then
    new.filter := '{}'::jsonb;
  end if;
  if jsonb_typeof(new.filter) <> 'object' then
    raise exception 'invalid_filter' using errcode = 'VW004', detail = 'A filter must be a set of key and value pairs.';
  end if;
  if octet_length(new.filter::text) > 2048 then
    raise exception 'settings_too_large' using errcode = 'VW013', detail = 'A view filter is limited to 2 KB.';
  end if;
  -- Each value is a plain value or a list of plain values (no nesting).
  if exists (
    select 1 from jsonb_each(new.filter) as f
    where f.key !~ '^(custom\.)?[a-z][a-z0-9_]{0,40}$'
       or jsonb_typeof(f.value) = 'object'
       or exists (
            select 1
            from jsonb_array_elements(case when jsonb_typeof(f.value) = 'array' then f.value else '[]'::jsonb end) as a
            where jsonb_typeof(a.value) in ('object', 'array'))
  ) then
    raise exception 'invalid_filter' using errcode = 'VW004',
      detail = 'Filter keys must be column keys and values must be plain values or lists of plain values.';
  end if;

  if new.role_id is not null and not exists (
       select 1 from public.account_roles r where r.id = new.role_id and r.account_id = new.account_id) then
    raise exception 'role_not_in_account' using errcode = 'VW005', detail = 'That role does not exist in this account.';
  end if;

  -- One writer at a time per account + record type, so the checks below cannot race.
  perform pg_advisory_xact_lock(hashtextextended('saved_views:' || new.account_id::text || ':' || new.entity, 0));

  if exists (select 1 from public.saved_views v
             where v.account_id = new.account_id and v.entity = new.entity
               and lower(v.name) = lower(new.name) and v.id <> new.id) then
    raise exception 'name_already_used' using errcode = 'VW006',
      detail = 'Another view of this record type already has that name.';
  end if;
  if new.is_default and exists (
       select 1 from public.saved_views v
       where v.account_id = new.account_id and v.entity = new.entity
         and v.role_id is not distinct from new.role_id and v.is_default and v.id <> new.id) then
    raise exception 'default_already_set' using errcode = 'VW007',
      detail = 'There is already a default view here. Remove that default first.';
  end if;
  if tg_op = 'INSERT' and (
       select count(*) from public.saved_views v
       where v.account_id = new.account_id and v.entity = new.entity and v.id <> new.id) >= 20 then
    raise exception 'too_many_views' using errcode = 'VW008',
      detail = 'At most 20 views are allowed per record type. Delete one first.';
  end if;

  -- A no-op update keeps the old stamps (and so is not audited either).
  if tg_op = 'UPDATE'
     and (to_jsonb(new) - 'updated_at' - 'updated_by') = (to_jsonb(old) - 'updated_at' - 'updated_by') then
    new.updated_at := old.updated_at;
    new.updated_by := old.updated_by;
    return new;
  end if;
  new.updated_at := now();
  new.updated_by := v_uid;
  return new;
end;
$$;
revoke all on function private.saved_views_guard() from public, anon, authenticated;

-- Guard: form_layouts --------------------------------------------------------------------------------------------------
-- Duplicate (account, entity, role) is left to the unique constraint (23505) so that upsert keeps working.
create or replace function private.form_layouts_guard()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.jwt() ->> 'sub');
  v_section jsonb;
begin
  if tg_op = 'INSERT' and v_uid is not null
     and not private.has_permission(new.account_id, 'admin', 'update') then
    raise exception 'new row violates row-level security policy for table "form_layouts"' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.id <> old.id or new.account_id <> old.account_id or new.entity <> old.entity) then
    raise exception 'identity_fixed' using errcode = 'VW009',
      detail = 'A form layout cannot be moved to another account or record type.';
  end if;

  if new.layout is null or jsonb_typeof(new.layout) <> 'object' then
    raise exception 'invalid_layout' using errcode = 'VW010', detail = 'A layout needs sections and a hidden list.';
  end if;
  if octet_length(new.layout::text) > 8192 then
    raise exception 'settings_too_large' using errcode = 'VW013', detail = 'A form layout is limited to 8 KB.';
  end if;
  if (new.layout - 'sections' - 'hidden') <> '{}'::jsonb
     or jsonb_typeof(new.layout -> 'sections') is distinct from 'array'
     or not private.is_view_key_list(new.layout -> 'hidden') then
    raise exception 'invalid_layout' using errcode = 'VW010',
      detail = 'A layout needs exactly a list of sections and a list of different hidden field keys.';
  end if;
  for v_section in select e.value from jsonb_array_elements(new.layout -> 'sections') as e loop
    if jsonb_typeof(v_section) <> 'object' then
      raise exception 'invalid_layout' using errcode = 'VW010', detail = 'Each section needs a title and fields.';
    end if;
    if (v_section - 'title' - 'fields') <> '{}'::jsonb
       or jsonb_typeof(v_section -> 'title') is distinct from 'string'
       or char_length(v_section ->> 'title') > 60
       or not private.is_view_key_list(v_section -> 'fields') then
      raise exception 'invalid_layout' using errcode = 'VW010',
        detail = 'Each section needs exactly a title (60 characters at most) and a list of different field keys.';
    end if;
  end loop;
  if (select count(*) <> count(distinct f.value)
        from jsonb_array_elements(new.layout -> 'sections') as s
       cross join lateral jsonb_array_elements(s.value -> 'fields') as f) then
    raise exception 'invalid_layout' using errcode = 'VW010', detail = 'A field can appear in only one section.';
  end if;

  if new.role_id is not null and not exists (
       select 1 from public.account_roles r where r.id = new.role_id and r.account_id = new.account_id) then
    raise exception 'role_not_in_account' using errcode = 'VW005', detail = 'That role does not exist in this account.';
  end if;

  if tg_op = 'UPDATE'
     and (to_jsonb(new) - 'updated_at' - 'updated_by') = (to_jsonb(old) - 'updated_at' - 'updated_by') then
    new.updated_at := old.updated_at;
    new.updated_by := old.updated_by;
    return new;
  end if;
  new.updated_at := now();
  new.updated_by := v_uid;
  return new;
end;
$$;
revoke all on function private.form_layouts_guard() from public, anon, authenticated;

-- Guard: nav_settings --------------------------------------------------------------------------------------------------
-- The Admin link is not a valid key, so it can never be configured.
create or replace function private.nav_settings_guard()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.jwt() ->> 'sub');
  v_item jsonb;
begin
  if tg_op = 'INSERT' and v_uid is not null
     and not private.has_permission(new.account_id, 'admin', 'update') then
    raise exception 'new row violates row-level security policy for table "nav_settings"' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.account_id <> old.account_id then
    raise exception 'identity_fixed' using errcode = 'VW009',
      detail = 'Menu settings cannot be moved to another account.';
  end if;

  if new.items is null or jsonb_typeof(new.items) <> 'array' then
    raise exception 'invalid_nav_items' using errcode = 'VW011', detail = 'Menu settings must be a list of menu items.';
  end if;
  if octet_length(new.items::text) > 4096 then
    raise exception 'settings_too_large' using errcode = 'VW013', detail = 'Menu settings are limited to 4 KB.';
  end if;
  for v_item in select e.value from jsonb_array_elements(new.items) as e loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'invalid_nav_items' using errcode = 'VW011', detail = 'Each menu item needs a key and hidden.';
    end if;
    if (v_item - 'key' - 'label' - 'hidden') <> '{}'::jsonb
       or jsonb_typeof(v_item -> 'key') is distinct from 'string'
       or (v_item ->> 'key') not in
          ('dashboard', 'properties', 'tenants', 'leases', 'bookings', 'expenses', 'reports', 'account')
       or jsonb_typeof(v_item -> 'hidden') is distinct from 'boolean' then
      raise exception 'invalid_nav_items' using errcode = 'VW011',
        detail = 'Each menu item needs a known key, hidden true or false, and optionally a label.';
    end if;
    if v_item ? 'label' and (
         jsonb_typeof(v_item -> 'label') <> 'string'
         or btrim(v_item ->> 'label') = ''
         or char_length(v_item ->> 'label') > 30) then
      raise exception 'invalid_nav_items' using errcode = 'VW011',
        detail = 'A menu label needs 1 to 30 characters. Leave it out to keep the standard name.';
    end if;
    if (v_item ->> 'key') in ('dashboard', 'account') and (v_item -> 'hidden') = 'true'::jsonb then
      raise exception 'nav_item_cannot_be_hidden' using errcode = 'VW012',
        detail = 'Dashboard and Account cannot be hidden.';
    end if;
  end loop;
  if (select count(*) <> count(distinct e.value ->> 'key') from jsonb_array_elements(new.items) as e) then
    raise exception 'invalid_nav_items' using errcode = 'VW011', detail = 'Each menu item can appear only once.';
  end if;

  -- 'id' is generated and not yet computed in a BEFORE trigger, so it is left out of the comparison.
  if tg_op = 'UPDATE'
     and (to_jsonb(new) - 'id' - 'updated_at' - 'updated_by') = (to_jsonb(old) - 'id' - 'updated_at' - 'updated_by') then
    new.updated_at := old.updated_at;
    new.updated_by := old.updated_by;
    return new;
  end if;
  new.updated_at := now();
  new.updated_by := v_uid;
  return new;
end;
$$;
revoke all on function private.nav_settings_guard() from public, anon, authenticated;

-- Triggers, grants -------------------------------------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['saved_views', 'form_layouts', 'nav_settings']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_guard', t);
    execute format(
      'create trigger %I before insert or update on public.%I for each row execute function private.%I()',
      t || '_guard', t, t || '_guard');
    execute format('drop trigger if exists audit_row on public.%I', t);
    execute format(
      'create trigger audit_row after insert or update or delete on public.%I for each row execute function private.audit_row()', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);

    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (account_id in (select private.permitted_account_ids(%L, %L)))',
      t || '_insert', t, 'admin', 'update');
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (account_id in (select private.permitted_account_ids(%L, %L))) with check (account_id in (select private.permitted_account_ids(%L, %L)))',
      t || '_update', t, 'admin', 'update', 'admin', 'update');
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (account_id in (select private.permitted_account_ids(%L, %L)))',
      t || '_delete', t, 'admin', 'update');
  end loop;
end $$;

-- Read policies ----------------------------------------------------------------------------------------------------------
drop policy if exists saved_views_select on public.saved_views;
create policy saved_views_select on public.saved_views for select to authenticated
  using (
    account_id in (select private.user_account_ids())
    and (
      role_id is null
      or role_id in (select private.user_role_ids())
      or account_id in (select private.permitted_account_ids('admin', 'read'))
      or account_id in (select private.permitted_account_ids('admin', 'update'))
    )
  );

drop policy if exists form_layouts_select on public.form_layouts;
create policy form_layouts_select on public.form_layouts for select to authenticated
  using (
    account_id in (select private.user_account_ids())
    and (
      role_id is null
      or role_id in (select private.user_role_ids())
      or account_id in (select private.permitted_account_ids('admin', 'read'))
      or account_id in (select private.permitted_account_ids('admin', 'update'))
    )
  );

drop policy if exists nav_settings_select on public.nav_settings;
create policy nav_settings_select on public.nav_settings for select to authenticated
  using (account_id in (select private.user_account_ids()));
