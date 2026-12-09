-- Phase 6B-1: roles, permissions, platform admin, audit log, admin RPCs.
-- Safe to re-run (idempotent). Paste the whole file into the Supabase SQL Editor (one run, one transaction).
-- Depends on Phases 1-5c (20261207000001 ... 20261216000001). No existing migration is edited.
--
-- PLATFORM ADMIN (the owner only). There is NO app path that can add one: no policy, no grant, no function.
-- Run this by hand in the SQL Editor, replacing the placeholder with the owner's Clerk user id (user_...):
--   insert into private.platform_admins (user_id) values ('user_REPLACE_WITH_CLERK_USER_ID') on conflict do nothing;
--
-- WHAT THIS ADDS
--   public.admin_entity (enum), public.account_roles, public.role_permissions, accounts_memberships.role_id,
--   private.platform_admins, private.is_platform_admin(), private.permitted_account_ids(), private.has_permission(),
--   public.audit_log (append-only), RESTRICTIVE policies on the entity tables, public.admin_list_members(),
--   public.admin_set_member_role(), public.my_permissions(), public.am_platform_admin().
--
-- HOW TODAY'S BEHAVIOUR IS KEPT
--   * The legacy accounts_memberships.role (owner|member) stays and stays in sync with role_id: assigning the system
--     Owner role sets role = 'owner', any other role sets role = 'member'. So every existing owner-only policy
--     (invites, account update, lease/booking/expense deletes, ...) behaves exactly as before.
--   * Enforcement on the entity tables is RESTRICTIVE only (ANDed with the existing permissive policies), so it can
--     only narrow access. The default Owner and Member roles allow exactly what owners and members can do today.
--   * Rows are never created by the app for roles/permissions except through RLS-checked writes (admin permission).
--
-- ERROR CODES raised by the guards (SQLSTATE):
--   AR001 last_owner            AR002 cannot change own role / own role's permissions
--   AR003 above your own permissions   AR004 system role is fixed / role in use
--   AR005 role or member not found     AU001 audit_log is append-only     42501 permission denied
--
-- REVERT (manual, in this order):
--   drop table public.audit_log; drop function public.admin_list_members(uuid), public.admin_set_member_role(uuid,text,uuid),
--   public.my_permissions(uuid), public.am_platform_admin();
--   drop the policies named *_rbac_* ; drop triggers memberships_role_guard / audit_row on the 8 tables;
--   alter table public.accounts_memberships drop column role_id; drop table public.role_permissions, public.account_roles;
--   drop table private.platform_admins; drop type public.admin_entity; (then the private.* functions listed above).

create schema if not exists private;

-- Enum -----------------------------------------------------------------------
do $$ begin
  create type public.admin_entity as enum
    ('properties', 'tenants', 'leases', 'bookings', 'expenses', 'reports', 'settings', 'admin');
exception when duplicate_object then null; end $$;

-- Platform admin (SQL Editor insert only) ------------------------------------
create table if not exists private.platform_admins (
  user_id text primary key,
  created_at timestamptz not null default now()
);
alter table private.platform_admins enable row level security;
-- No policy and no privilege for any API role. Only the table owner (SQL Editor) can write or read it directly.
revoke all on private.platform_admins from public, anon, authenticated, service_role;

create or replace function private.is_platform_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.platform_admins p
    where p.user_id = (select auth.jwt() ->> 'sub')
  )
$$;
revoke all on function private.is_platform_admin() from public, anon;
grant execute on function private.is_platform_admin() to authenticated;

-- account_roles / role_permissions -------------------------------------------
create table if not exists public.account_roles (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  description text check (description is null or char_length(description) <= 300),
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  constraint account_roles_account_name_key unique (account_id, name),
  constraint account_roles_id_account_id_key unique (id, account_id)
);
alter table public.account_roles enable row level security;
create index if not exists account_roles_account_id_idx on public.account_roles (account_id);

create table if not exists public.role_permissions (
  role_id uuid not null,
  account_id uuid not null,
  entity public.admin_entity not null,
  can_create boolean not null default false,
  can_read boolean not null default false,
  can_update boolean not null default false,
  can_delete boolean not null default false,
  primary key (role_id, entity),
  constraint role_permissions_role_fkey foreign key (role_id, account_id)
    references public.account_roles (id, account_id) on delete cascade
);
alter table public.role_permissions enable row level security;
create index if not exists role_permissions_account_id_idx on public.role_permissions (account_id);

-- Role on the EXISTING membership table (accounts_memberships) ----------------
alter table public.accounts_memberships add column if not exists role_id uuid;
create index if not exists accounts_memberships_role_id_idx on public.accounts_memberships (role_id);

-- Composite FK keeps a member's role inside the same account. DEFERRED so that deleting an account (which cascades to
-- both memberships and roles in no guaranteed order) never trips it; deleting a role that is in use is refused by
-- the account_roles guard trigger below.
do $$ begin
  if not exists (select 1 from pg_constraint
                 where conname = 'accounts_memberships_role_fkey'
                   and conrelid = 'public.accounts_memberships'::regclass) then
    alter table public.accounts_memberships
      add constraint accounts_memberships_role_fkey foreign key (role_id, account_id)
      references public.account_roles (id, account_id) deferrable initially deferred;
  end if;
end $$;

-- Permission lookup ------------------------------------------------------------
-- Accounts in which the CURRENT user may do p_action ('create'|'read'|'update'|'delete') on p_entity.
-- Owners (legacy role = 'owner', kept in sync with the system Owner role) are always allowed for a valid entity.
-- A member whose role_id is still null falls back to the account's system Member role (fail-safe, not fail-open).
-- Unknown entity or action returns no rows, even for owners. Used as `account_id in (select private.permitted_account_ids(..))`
-- so it is evaluated once per query, not once per row.
create or replace function private.permitted_account_ids(p_entity text, p_action text)
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select m.account_id
  from public.accounts_memberships m
  where m.user_id = (select auth.jwt() ->> 'sub')
    and p_entity = any (enum_range(null::public.admin_entity)::text[])
    and p_action in ('create', 'read', 'update', 'delete')
    and (
      m.role = 'owner'
      or exists (
        select 1
        from public.role_permissions rp
        where rp.account_id = m.account_id
          and rp.role_id = coalesce(
                m.role_id,
                (select r2.id from public.account_roles r2
                  where r2.account_id = m.account_id and r2.is_system and r2.name = 'Member'))
          and rp.entity::text = p_entity
          and case p_action
                when 'create' then rp.can_create
                when 'read' then rp.can_read
                when 'update' then rp.can_update
                else rp.can_delete
              end
      )
    )
$$;

create or replace function private.has_permission(p_account_id uuid, p_entity text, p_action text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.permitted_account_ids(p_entity, p_action) as a(account_id)
    where a.account_id = p_account_id
  )
$$;

revoke all on function private.permitted_account_ids(text, text) from public, anon;
revoke all on function private.has_permission(uuid, text, text) from public, anon;
grant execute on function private.permitted_account_ids(text, text) to authenticated;
grant execute on function private.has_permission(uuid, text, text) to authenticated;

-- Can the current user hand out / take away p_role_id in p_account_id?
--   internal callers (no JWT: SQL Editor, service role, migrations) and the platform admin: yes.
--   otherwise needs admin.update in the account, and
--     an account Owner may manage any role;
--     anyone else may never touch the Owner role and may only manage roles whose every permission they hold themselves.
create or replace function private.caller_can_manage_role(p_account_id uuid, p_role_id uuid)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.jwt() ->> 'sub');
begin
  if v_uid is null then
    return true;
  end if;
  if (select private.is_platform_admin()) then
    return true;
  end if;
  if not private.has_permission(p_account_id, 'admin', 'update') then
    return false;
  end if;
  if exists (select 1 from public.accounts_memberships m
             where m.account_id = p_account_id and m.user_id = v_uid and m.role = 'owner') then
    return true;
  end if;
  if exists (select 1 from public.account_roles r
             where r.id = p_role_id and r.account_id = p_account_id and r.is_system and r.name = 'Owner') then
    return false;
  end if;
  return not exists (
    select 1
    from public.role_permissions rp
    where rp.role_id = p_role_id and rp.account_id = p_account_id
      and (
        (rp.can_create and not private.has_permission(p_account_id, rp.entity::text, 'create'))
        or (rp.can_read and not private.has_permission(p_account_id, rp.entity::text, 'read'))
        or (rp.can_update and not private.has_permission(p_account_id, rp.entity::text, 'update'))
        or (rp.can_delete and not private.has_permission(p_account_id, rp.entity::text, 'delete'))
      )
  );
end;
$$;
revoke all on function private.caller_can_manage_role(uuid, uuid) from public, anon, authenticated;

-- Default system roles -------------------------------------------------------------
-- Owner = everything. Member = exactly what members can do today (see the migration notes in the JSON report).
-- Manager / Bookkeeper / Viewer are starting templates; admins may edit their permissions (not Owner's).
create or replace function private.seed_account_roles(p_account_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.account_roles (account_id, name, description, is_system)
  values
    (p_account_id, 'Owner', 'Full access, including administration.', true),
    (p_account_id, 'Member', 'Day-to-day work: same access members have always had.', true),
    (p_account_id, 'Manager', 'Runs the portfolio; cannot administer roles or delete properties.', true),
    (p_account_id, 'Bookkeeper', 'Manages expenses; read-only elsewhere.', true),
    (p_account_id, 'Viewer', 'Read-only.', true)
  on conflict (account_id, name) do nothing;

  insert into public.role_permissions (role_id, account_id, entity, can_create, can_read, can_update, can_delete)
  select r.id, r.account_id, v.entity::public.admin_entity, v.c, v.rd, v.u, v.d
  from public.account_roles r
  join (values
    ('Owner', 'properties', true, true, true, true),
    ('Owner', 'tenants', true, true, true, true),
    ('Owner', 'leases', true, true, true, true),
    ('Owner', 'bookings', true, true, true, true),
    ('Owner', 'expenses', true, true, true, true),
    ('Owner', 'reports', true, true, true, true),
    ('Owner', 'settings', true, true, true, true),
    ('Owner', 'admin', true, true, true, true),

    ('Member', 'properties', true, true, true, true),
    ('Member', 'tenants', true, true, true, true),
    ('Member', 'leases', true, true, true, false),
    ('Member', 'bookings', true, true, true, false),
    ('Member', 'expenses', true, true, true, false),
    ('Member', 'reports', false, true, false, false),
    ('Member', 'settings', true, true, true, false),
    ('Member', 'admin', false, false, false, false),

    ('Manager', 'properties', true, true, true, false),
    ('Manager', 'tenants', true, true, true, true),
    ('Manager', 'leases', true, true, true, true),
    ('Manager', 'bookings', true, true, true, true),
    ('Manager', 'expenses', true, true, true, true),
    ('Manager', 'reports', false, true, false, false),
    ('Manager', 'settings', true, true, true, false),
    ('Manager', 'admin', false, false, false, false),

    ('Bookkeeper', 'properties', false, true, false, false),
    ('Bookkeeper', 'tenants', false, true, false, false),
    ('Bookkeeper', 'leases', false, true, false, false),
    ('Bookkeeper', 'bookings', false, true, false, false),
    ('Bookkeeper', 'expenses', true, true, true, true),
    ('Bookkeeper', 'reports', false, true, false, false),
    ('Bookkeeper', 'settings', false, true, false, false),
    ('Bookkeeper', 'admin', false, false, false, false),

    ('Viewer', 'properties', false, true, false, false),
    ('Viewer', 'tenants', false, true, false, false),
    ('Viewer', 'leases', false, true, false, false),
    ('Viewer', 'bookings', false, true, false, false),
    ('Viewer', 'expenses', false, true, false, false),
    ('Viewer', 'reports', false, true, false, false),
    ('Viewer', 'settings', false, true, false, false),
    ('Viewer', 'admin', false, false, false, false)
  ) as v (role_name, entity, c, rd, u, d) on v.role_name = r.name
  where r.account_id = p_account_id and r.is_system
  on conflict (role_id, entity) do nothing;
end;
$$;
revoke all on function private.seed_account_roles(uuid) from public, anon, authenticated;

create or replace function private.create_default_account_roles()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.seed_account_roles(new.id);
  return new;
end;
$$;
revoke all on function private.create_default_account_roles() from public, anon, authenticated;

-- Backfill: existing accounts get the roles, existing members get their matching role ---------------
do $$
declare
  a record;
begin
  for a in select id from public.accounts loop
    perform private.seed_account_roles(a.id);
  end loop;
end $$;

update public.accounts_memberships m
   set role_id = r.id
  from public.account_roles r
 where r.account_id = m.account_id
   and r.is_system
   and r.name = case when m.role = 'owner' then 'Owner' else 'Member' end
   and m.role_id is null;

-- Guard triggers ------------------------------------------------------------------------------------
-- Pass-through rules shared by the guards: a call with no JWT (SQL Editor, service role, migrations) or made from
-- inside another trigger (pg_trigger_depth() > 1, e.g. the account-creation seed) is trusted; direct client writes
-- (depth 1, with a JWT) are fully checked.

-- accounts_memberships: keeps role/role_id in sync, blocks self-role-changes and escalation, protects the last Owner.
create or replace function private.memberships_role_guard()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.jwt() ->> 'sub');
  v_account uuid;
  v_owner_role uuid;
  v_member_role uuid;
  v_old_role uuid;
begin
  if tg_op = 'DELETE' then
    v_account := old.account_id;
  else
    v_account := new.account_id;
  end if;

  -- The account itself is being deleted (cascade): nothing left to protect.
  if not exists (select 1 from public.accounts a where a.id = v_account) then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op = 'DELETE' then
    if old.role = 'owner' and not exists (
         select 1 from public.accounts_memberships m
         where m.account_id = old.account_id and m.role = 'owner' and m.id <> old.id) then
      raise exception 'last_owner' using errcode = 'AR001',
        detail = 'An account must keep at least one Owner.';
    end if;
    return old;
  end if;

  select r.id into v_owner_role from public.account_roles r
   where r.account_id = new.account_id and r.is_system and r.name = 'Owner';
  select r.id into v_member_role from public.account_roles r
   where r.account_id = new.account_id and r.is_system and r.name = 'Member';

  if tg_op = 'INSERT' then
    if new.role_id is null then
      -- accept_invite / bootstrap_account path: derive the role from the legacy column.
      if new.role = 'owner' then new.role_id := v_owner_role; else new.role_id := v_member_role; end if;
    else
      if v_uid is not null and v_uid = new.user_id then
        raise exception 'cannot_set_own_role' using errcode = 'AR002';
      end if;
      if not private.caller_can_manage_role(new.account_id, new.role_id) then
        raise exception 'role_above_your_permissions' using errcode = 'AR003';
      end if;
      if new.role_id = v_owner_role then
        new.role := 'owner'::public.account_role;
      else
        new.role := 'member'::public.account_role;
      end if;
    end if;
    return new;
  end if;

  -- UPDATE
  if new.role is distinct from old.role or new.role_id is distinct from old.role_id then
    if old.role_id is not null then
      v_old_role := old.role_id;
    elsif old.role = 'owner' then
      v_old_role := v_owner_role;
    else
      v_old_role := v_member_role;
    end if;

    if new.role_id is distinct from old.role_id then
      -- role_id wins; the legacy column follows it.
      if new.role_id is null then
        if new.role = 'owner' then new.role_id := v_owner_role; else new.role_id := v_member_role; end if;
      end if;
      if new.role_id = v_owner_role then
        new.role := 'owner'::public.account_role;
      else
        new.role := 'member'::public.account_role;
      end if;
    else
      -- only the legacy column changed: role_id follows it.
      if new.role = 'owner' then new.role_id := v_owner_role; else new.role_id := v_member_role; end if;
    end if;

    -- Same effective role as before (e.g. the backfill filling role_id): nothing to check.
    if new.role_id is not distinct from v_old_role then
      return new;
    end if;

    if v_uid is not null then
      if v_uid = old.user_id then
        raise exception 'cannot_change_own_role' using errcode = 'AR002';
      end if;
      if not private.caller_can_manage_role(old.account_id, v_old_role)
         or not private.caller_can_manage_role(old.account_id, new.role_id) then
        raise exception 'role_above_your_permissions' using errcode = 'AR003';
      end if;
    end if;

    if old.role = 'owner' and new.role <> 'owner' and not exists (
         select 1 from public.accounts_memberships m
         where m.account_id = old.account_id and m.role = 'owner' and m.id <> old.id) then
      raise exception 'last_owner' using errcode = 'AR001',
        detail = 'An account must keep at least one Owner.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.memberships_role_guard() from public, anon, authenticated;

-- account_roles: system roles are fixed; roles in use cannot be deleted.
create or replace function private.account_roles_guard()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.jwt() ->> 'sub');
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.accounts a where a.id = old.account_id) then
      return old;
    end if;
    if old.is_system then
      raise exception 'system_role_fixed' using errcode = 'AR004';
    end if;
    if exists (select 1 from public.accounts_memberships m where m.role_id = old.id) then
      raise exception 'role_in_use' using errcode = 'AR004';
    end if;
    return old;
  elsif tg_op = 'UPDATE' then
    if new.account_id <> old.account_id or new.is_system <> old.is_system then
      raise exception 'role_account_and_system_flag_fixed' using errcode = 'AR004';
    end if;
    if old.is_system and new.name <> old.name then
      raise exception 'system_role_fixed' using errcode = 'AR004';
    end if;
    return new;
  else
    if new.is_system and v_uid is not null and pg_trigger_depth() <= 1 then
      raise exception 'system_role_fixed' using errcode = 'AR004';
    end if;
    return new;
  end if;
end;
$$;
revoke all on function private.account_roles_guard() from public, anon, authenticated;

-- role_permissions: Owner is fixed; nobody edits their own role; nobody grants above what they hold.
create or replace function private.role_permissions_guard()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.jwt() ->> 'sub');
  v_role_id uuid;
  v_role public.account_roles%rowtype;
  v_oc boolean := false;
  v_or boolean := false;
  v_ou boolean := false;
  v_od boolean := false;
begin
  if tg_op = 'DELETE' then
    v_role_id := old.role_id;
  else
    v_role_id := new.role_id;
    if new.account_id is null then
      select r.account_id into new.account_id from public.account_roles r where r.id = v_role_id;
    end if;
  end if;

  if v_uid is null or pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  select r.* into v_role from public.account_roles r where r.id = v_role_id;
  if not found then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if v_role.is_system and v_role.name = 'Owner' then
    raise exception 'owner_role_fixed' using errcode = 'AR004';
  end if;

  if (select private.is_platform_admin()) then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if exists (select 1 from public.accounts_memberships m
             where m.account_id = v_role.account_id and m.user_id = v_uid and m.role_id = v_role.id) then
    raise exception 'cannot_change_own_role_permissions' using errcode = 'AR002';
  end if;

  if tg_op <> 'DELETE' then
    if tg_op = 'UPDATE' then
      v_oc := old.can_create; v_or := old.can_read; v_ou := old.can_update; v_od := old.can_delete;
    end if;
    if (new.can_create and not v_oc and not private.has_permission(v_role.account_id, new.entity::text, 'create'))
       or (new.can_read and not v_or and not private.has_permission(v_role.account_id, new.entity::text, 'read'))
       or (new.can_update and not v_ou and not private.has_permission(v_role.account_id, new.entity::text, 'update'))
       or (new.can_delete and not v_od and not private.has_permission(v_role.account_id, new.entity::text, 'delete')) then
      raise exception 'permission_above_your_own' using errcode = 'AR003';
    end if;
    return new;
  end if;
  return old;
end;
$$;
revoke all on function private.role_permissions_guard() from public, anon, authenticated;

drop trigger if exists create_default_account_roles on public.accounts;
create trigger create_default_account_roles after insert on public.accounts
  for each row execute function private.create_default_account_roles();

drop trigger if exists memberships_role_guard on public.accounts_memberships;
create trigger memberships_role_guard before insert or update or delete on public.accounts_memberships
  for each row execute function private.memberships_role_guard();

drop trigger if exists account_roles_guard on public.account_roles;
create trigger account_roles_guard before insert or update or delete on public.account_roles
  for each row execute function private.account_roles_guard();

drop trigger if exists role_permissions_guard on public.role_permissions;
create trigger role_permissions_guard before insert or update or delete on public.role_permissions
  for each row execute function private.role_permissions_guard();

-- Grants + RLS for the two role tables --------------------------------------------------------------
revoke all on public.account_roles, public.role_permissions from public, anon;
grant select, insert, update, delete on public.account_roles, public.role_permissions to authenticated;
revoke truncate, references, trigger on public.account_roles, public.role_permissions from anon, authenticated;

-- Members read their account's roles; writes need admin.update (or platform admin). System roles cannot be
-- inserted or deleted through the API (the guard triggers also enforce this).
drop policy if exists account_roles_select on public.account_roles;
create policy account_roles_select on public.account_roles for select to authenticated
  using (account_id in (select private.user_account_ids()) or (select private.is_platform_admin()));
drop policy if exists account_roles_insert on public.account_roles;
create policy account_roles_insert on public.account_roles for insert to authenticated
  with check (
    not is_system
    and (account_id in (select private.permitted_account_ids('admin', 'update')) or (select private.is_platform_admin()))
  );
drop policy if exists account_roles_update on public.account_roles;
create policy account_roles_update on public.account_roles for update to authenticated
  using (account_id in (select private.permitted_account_ids('admin', 'update')) or (select private.is_platform_admin()))
  with check (account_id in (select private.permitted_account_ids('admin', 'update')) or (select private.is_platform_admin()));
drop policy if exists account_roles_delete on public.account_roles;
create policy account_roles_delete on public.account_roles for delete to authenticated
  using (
    not is_system
    and (account_id in (select private.permitted_account_ids('admin', 'update')) or (select private.is_platform_admin()))
  );

drop policy if exists role_permissions_select on public.role_permissions;
create policy role_permissions_select on public.role_permissions for select to authenticated
  using (account_id in (select private.user_account_ids()) or (select private.is_platform_admin()));
drop policy if exists role_permissions_insert on public.role_permissions;
create policy role_permissions_insert on public.role_permissions for insert to authenticated
  with check (account_id in (select private.permitted_account_ids('admin', 'update')) or (select private.is_platform_admin()));
drop policy if exists role_permissions_update on public.role_permissions;
create policy role_permissions_update on public.role_permissions for update to authenticated
  using (account_id in (select private.permitted_account_ids('admin', 'update')) or (select private.is_platform_admin()))
  with check (account_id in (select private.permitted_account_ids('admin', 'update')) or (select private.is_platform_admin()));
drop policy if exists role_permissions_delete on public.role_permissions;
create policy role_permissions_delete on public.role_permissions for delete to authenticated
  using (account_id in (select private.permitted_account_ids('admin', 'update')) or (select private.is_platform_admin()));

-- RESTRICTIVE enforcement on the existing entity tables ------------------------------------------------
-- Each policy ANDs with the existing permissive ones, so it can only narrow access.
-- Entity mapping: properties(+property_photos) -> properties; tenants -> tenants; leases(+rent_payments) -> leases;
-- bookings(+booking_payments) -> bookings; expenses -> expenses; booking_settings and property_booking_settings -> settings.
-- Payment rows use the same action on their parent entity (recording a rent payment needs leases.create, etc.).
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('properties', 'properties'),
      ('property_photos', 'properties'),
      ('tenants', 'tenants'),
      ('leases', 'leases'),
      ('rent_payments', 'leases'),
      ('bookings', 'bookings'),
      ('booking_payments', 'bookings'),
      ('expenses', 'expenses'),
      ('booking_settings', 'settings'),
      ('property_booking_settings', 'settings')
    ) as v (tbl, ent)
  loop
    execute format('drop policy if exists %I on public.%I', t.tbl || '_rbac_select', t.tbl);
    execute format(
      'create policy %I on public.%I as restrictive for select to authenticated using (account_id in (select private.permitted_account_ids(%L, %L)))',
      t.tbl || '_rbac_select', t.tbl, t.ent, 'read');
    execute format('drop policy if exists %I on public.%I', t.tbl || '_rbac_insert', t.tbl);
    execute format(
      'create policy %I on public.%I as restrictive for insert to authenticated with check (account_id in (select private.permitted_account_ids(%L, %L)))',
      t.tbl || '_rbac_insert', t.tbl, t.ent, 'create');
    execute format('drop policy if exists %I on public.%I', t.tbl || '_rbac_update', t.tbl);
    execute format(
      'create policy %I on public.%I as restrictive for update to authenticated using (account_id in (select private.permitted_account_ids(%L, %L))) with check (account_id in (select private.permitted_account_ids(%L, %L)))',
      t.tbl || '_rbac_update', t.tbl, t.ent, 'update', t.ent, 'update');
    execute format('drop policy if exists %I on public.%I', t.tbl || '_rbac_delete', t.tbl);
    execute format(
      'create policy %I on public.%I as restrictive for delete to authenticated using (account_id in (select private.permitted_account_ids(%L, %L)))',
      t.tbl || '_rbac_delete', t.tbl, t.ent, 'delete');
  end loop;
end $$;

-- expense_categories: standard rows (account_id null) must stay readable by everyone, so only writes are restricted.
drop policy if exists expense_categories_rbac_insert on public.expense_categories;
create policy expense_categories_rbac_insert on public.expense_categories as restrictive for insert to authenticated
  with check (account_id in (select private.permitted_account_ids('expenses', 'create')));
drop policy if exists expense_categories_rbac_update on public.expense_categories;
create policy expense_categories_rbac_update on public.expense_categories as restrictive for update to authenticated
  using (account_id in (select private.permitted_account_ids('expenses', 'update')))
  with check (account_id in (select private.permitted_account_ids('expenses', 'update')));
drop policy if exists expense_categories_rbac_delete on public.expense_categories;
create policy expense_categories_rbac_delete on public.expense_categories as restrictive for delete to authenticated
  using (account_id in (select private.permitted_account_ids('expenses', 'delete')));

-- audit_log (append-only) --------------------------------------------------------------------------------
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  actor_user_id text,
  entity text not null,
  record_id text,
  action text not null check (action in ('insert', 'update', 'delete')),
  old_data jsonb,
  new_data jsonb,
  changed_at timestamptz not null default now()
);
alter table public.audit_log enable row level security;
-- No FK on purpose: history must survive account deletes.
create index if not exists audit_log_account_changed_idx on public.audit_log (account_id, changed_at desc);
create index if not exists audit_log_entity_record_idx on public.audit_log (entity, record_id);

-- Clients can only read. Rows are written by the SECURITY DEFINER trigger below.
revoke all on public.audit_log from public, anon, authenticated;
grant select on public.audit_log to authenticated;

-- Admins of the account (admin.read) and the platform admin can read. No INSERT/UPDATE/DELETE policy exists.
drop policy if exists audit_log_select on public.audit_log;
create policy audit_log_select on public.audit_log for select to authenticated
  using (account_id in (select private.permitted_account_ids('admin', 'read')) or (select private.is_platform_admin()));

-- Even the table owner / service role cannot change or remove audit rows (drop this trigger by hand for a retention purge).
create or replace function private.audit_log_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only' using errcode = 'AU001';
end;
$$;
revoke all on function private.audit_log_immutable() from public, anon, authenticated;

drop trigger if exists audit_log_no_change on public.audit_log;
create trigger audit_log_no_change before update or delete on public.audit_log
  for each row execute function private.audit_log_immutable();
drop trigger if exists audit_log_no_truncate on public.audit_log;
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function private.audit_log_immutable();

-- Generic row audit. Actor = JWT sub (null for system work: public checkout, cron, SQL Editor).
-- Sensitive data: none of the audited tables hold secrets, keys or tokens. They DO hold personal data:
--   bookings: guest_name, guest_email, guest_phone and notes are REMOVED from both snapshots, because guest data is
--   anonymized after the retention period (anonymize_old_guest_data) and the audit log must not outlive that promise.
--   tenants: email/phone/notes are kept (admin-only readable); no retention rule exists for tenants.
-- Seeding of default roles (trigger depth > 1) is not logged for account_roles / role_permissions.
create or replace function private.audit_row()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_src jsonb;
  v_action text;
  v_record text;
  v_redact text[] := array['guest_name', 'guest_email', 'guest_phone', 'notes'];
begin
  if tg_table_name in ('account_roles', 'role_permissions') and pg_trigger_depth() > 1 then
    return null;
  end if;

  if tg_op = 'INSERT' then
    v_action := 'insert';
    v_new := to_jsonb(new);
  elsif tg_op = 'UPDATE' then
    v_action := 'update';
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    if v_old = v_new then
      return null;
    end if;
  else
    v_action := 'delete';
    v_old := to_jsonb(old);
  end if;

  if tg_table_name = 'bookings' then
    v_old := v_old - v_redact;
    v_new := v_new - v_redact;
  end if;

  v_src := coalesce(v_new, v_old);
  if tg_table_name = 'role_permissions' then
    v_record := (v_src ->> 'role_id') || ':' || (v_src ->> 'entity');
  else
    v_record := v_src ->> 'id';
  end if;

  insert into public.audit_log (account_id, actor_user_id, entity, record_id, action, old_data, new_data)
  values ((v_src ->> 'account_id')::uuid, (select auth.jwt() ->> 'sub'), tg_table_name, v_record, v_action, v_old, v_new);
  return null;
end;
$$;
revoke all on function private.audit_row() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['properties', 'tenants', 'leases', 'bookings', 'expenses',
                           'account_roles', 'role_permissions', 'accounts_memberships']
  loop
    execute format('drop trigger if exists audit_row on public.%I', t);
    execute format(
      'create trigger audit_row after insert or update or delete on public.%I for each row execute function private.audit_row()', t);
  end loop;
end $$;

-- RPCs ----------------------------------------------------------------------------------------------------
-- admin_list_members: members of an account with their role. Needs admin.read in that account, or platform admin.
drop function if exists public.admin_list_members(uuid);
create function public.admin_list_members(p_account_id uuid)
returns table (
  user_id text,
  email text,
  full_name text,
  role text,
  role_id uuid,
  role_name text,
  joined_at timestamptz,
  is_self boolean
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid text := (select auth.jwt() ->> 'sub');
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not (private.has_permission(p_account_id, 'admin', 'read') or (select private.is_platform_admin())) then
    raise exception 'permission_denied' using errcode = '42501';
  end if;
  return query
  select m.user_id, u.email, u.full_name, m.role::text, m.role_id, r.name, m.created_at, (m.user_id = v_uid)
  from public.accounts_memberships m
  left join public.users u on u.id = m.user_id
  left join public.account_roles r on r.id = m.role_id and r.account_id = m.account_id
  where m.account_id = p_account_id
  order by m.created_at, m.id;
end;
$$;

-- admin_set_member_role: needs admin.update (or platform admin). The membership guard trigger then refuses
-- changing your own role, granting a role above your own permissions, touching the Owner role unless you are an
-- Owner, and removing the last Owner.
drop function if exists public.admin_set_member_role(uuid, text, uuid);
create function public.admin_set_member_role(p_account_id uuid, p_user_id text, p_role_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.jwt() ->> 'sub');
  v_rows integer;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not (private.has_permission(p_account_id, 'admin', 'update') or (select private.is_platform_admin())) then
    raise exception 'permission_denied' using errcode = '42501';
  end if;
  if not exists (select 1 from public.account_roles r where r.id = p_role_id and r.account_id = p_account_id) then
    raise exception 'role_not_found' using errcode = 'AR005';
  end if;

  update public.accounts_memberships m
     set role_id = p_role_id
   where m.account_id = p_account_id and m.user_id = p_user_id;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'member_not_found' using errcode = 'AR005';
  end if;
end;
$$;

-- my_permissions: the CALLER's permission rows in one account, for server-side requireAdmin().
-- The user comes only from the JWT; there is no user id parameter. Not a member (or no JWT) = no rows.
-- Owner (legacy role = 'owner', same rule as permitted_account_ids) = all four flags true for every entity.
-- A member with no role_id yet falls back to the account's system Member role. Platform admin gets nothing extra here.
drop function if exists public.my_permissions(uuid);
create function public.my_permissions(p_account_id uuid)
returns table (entity text, can_create boolean, can_read boolean, can_update boolean, can_delete boolean)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid text := (select auth.jwt() ->> 'sub');
begin
  return query
  select x.entity, x.can_create, x.can_read, x.can_update, x.can_delete
  from (
    select e.v::text as entity, true as can_create, true as can_read, true as can_update, true as can_delete
    from public.accounts_memberships m
    cross join unnest(enum_range(null::public.admin_entity)) as e(v)
    where m.account_id = p_account_id and m.user_id = v_uid and m.role = 'owner'
    union all
    select rp.entity::text, rp.can_create, rp.can_read, rp.can_update, rp.can_delete
    from public.accounts_memberships m
    join public.role_permissions rp
      on rp.account_id = m.account_id
     and rp.role_id = coalesce(
           m.role_id,
           (select r2.id from public.account_roles r2
             where r2.account_id = m.account_id and r2.is_system and r2.name = 'Member'))
    where m.account_id = p_account_id and m.user_id = v_uid and m.role <> 'owner'
  ) x
  order by x.entity;
end;
$$;

-- am_platform_admin: is the CALLER a platform admin? Derived from the JWT only; no parameters.
create or replace function public.am_platform_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_platform_admin()
$$;

revoke all on function public.my_permissions(uuid) from public, anon;
revoke all on function public.am_platform_admin() from public, anon;
grant execute on function public.my_permissions(uuid) to authenticated;
grant execute on function public.am_platform_admin() to authenticated;

revoke all on function public.admin_list_members(uuid) from public, anon;
revoke all on function public.admin_set_member_role(uuid, text, uuid) from public, anon;
grant execute on function public.admin_list_members(uuid) to authenticated;
grant execute on function public.admin_set_member_role(uuid, text, uuid) to authenticated;
