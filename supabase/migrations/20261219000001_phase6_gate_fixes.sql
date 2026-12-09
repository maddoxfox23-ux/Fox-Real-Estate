-- Phase 6 gate fixes (step-checker findings H1, M1, L1, L2). Safe to re-run (create or replace + revoke only).
-- Depends on 20261217000001 (6B-1) and 20261218000001 (6B-2). Neither applied migration is edited.
--
-- H1  role_permissions_guard: an UPDATE can no longer change role_id, entity or account_id (permission keys are fixed;
--     changing a grant means updating only the can_* flags). Closes the "move a row to dodge the above-your-own check" hole.
-- M1  memberships_role_guard: the account row is locked (FOR UPDATE) before the last-owner count, so two concurrent
--     demotions/removals in one account run one after the other and cannot leave zero Owners.
-- L1  private.is_counts_object: execute revoked from public, anon, authenticated (and service_role). The only user is the
--     job_runs CHECK, which is evaluated when public.record_job_run (SECURITY DEFINER, runs as the table owner) inserts;
--     the table owner keeps execute, and no API role has any insert privilege on job_runs.
-- L2  account_roles_guard: only an Owner (or internal/no-JWT work) can edit the system Owner role's description.
--     A platform admin who is not an Owner of that account is treated as a non-owner here.
--
-- INSERT/DELETE review for H1 (no change needed, verified by tests 11-13 of 10_gate_fixes):
--   * insert of a row for the Owner role -> refused (owner_role_fixed, AR004) for every signed-in caller;
--   * insert for an entity/flag above the caller's own rights -> refused (AR003), because inserts start from "no flags held";
--   * delete of an Owner row -> refused (AR004); deleting a custom role's row only lowers rights and stays allowed.
--
-- REVERT: re-run the function definitions from 20261217000001 (role_permissions_guard, memberships_role_guard,
--   account_roles_guard); for L1: grant execute on function private.is_counts_object(jsonb) to public;

-- H1 ---------------------------------------------------------------------------------------------------------------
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

  -- Permission keys are immutable: a signed-in caller may only change the can_* flags of an existing row.
  if tg_op = 'UPDATE' and (
       new.role_id is distinct from old.role_id
       or new.entity is distinct from old.entity
       or new.account_id is distinct from old.account_id) then
    raise exception 'permission_key_fixed' using errcode = 'AR004',
      detail = 'A permission cannot be moved to another role, entity or account. Change only its allow flags.';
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

-- M1 ---------------------------------------------------------------------------------------------------------------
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
    if old.role = 'owner' then
      -- Serialize concurrent last-owner checks in this account (each statement re-reads after the lock is granted).
      perform 1 from public.accounts a where a.id = old.account_id for update;
      if not exists (
           select 1 from public.accounts_memberships m
           where m.account_id = old.account_id and m.role = 'owner' and m.id <> old.id) then
        raise exception 'last_owner' using errcode = 'AR001',
          detail = 'An account must keep at least one Owner.';
      end if;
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

    if old.role = 'owner' and new.role <> 'owner' then
      -- Serialize concurrent last-owner checks in this account (each statement re-reads after the lock is granted).
      perform 1 from public.accounts a where a.id = old.account_id for update;
      if not exists (
           select 1 from public.accounts_memberships m
           where m.account_id = old.account_id and m.role = 'owner' and m.id <> old.id) then
        raise exception 'last_owner' using errcode = 'AR001',
          detail = 'An account must keep at least one Owner.';
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.memberships_role_guard() from public, anon, authenticated;

-- L2 ---------------------------------------------------------------------------------------------------------------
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
    -- Only an Owner of the account (or internal work: no JWT, or called from another trigger) may reword the Owner role.
    if old.is_system and old.name = 'Owner'
       and new.description is distinct from old.description
       and v_uid is not null and pg_trigger_depth() <= 1
       and not exists (select 1 from public.accounts_memberships m
                       where m.account_id = old.account_id and m.user_id = v_uid and m.role = 'owner') then
      raise exception 'owner_role_fixed' using errcode = 'AR004',
        detail = 'Only an Owner can edit the Owner role.';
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

-- L1 ---------------------------------------------------------------------------------------------------------------
revoke all on function private.is_counts_object(jsonb) from public, anon, authenticated, service_role;
