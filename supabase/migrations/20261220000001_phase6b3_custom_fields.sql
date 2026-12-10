-- Phase 6B-3: custom fields (Dynamics "Customizations: fields"), per account.
-- Safe to re-run (idempotent, additive). Paste the whole file into the Supabase SQL Editor (one run, one transaction).
-- Depends on 20261217000001 (roles, permitted_account_ids, audit_row), 20261218000001 (feature_flags pattern) and
-- 20261219000001 (gate fixes). No existing migration is edited.
--
-- WHAT THIS ADDS
--   1. public.custom_field_defs: one row per custom field per account and record type (entity).
--   2. custom_values jsonb (not null, default '{}') on properties, tenants, leases, bookings, expenses.
--   3. private.validate_custom_values(...) + BEFORE triggers that check every write to custom_values.
--   4. public.list_custom_field_defs(account, entity, include_archived) (invoker, RLS applies).
--
-- NO REAL COLUMNS ARE EVER CREATED for a custom field: values live inside custom_values under the field's key.
--
-- WHO MAY DO WHAT
--   Definitions: members of the account READ; INSERT/UPDATE need admin.update (private.permitted_account_ids,
--   same helper as feature_flags). DELETE is impossible for everyone (no privilege, policy false, guard trigger):
--   fields are archived, never deleted. Every change is audited by the existing private.audit_row (entity
--   'custom_field_defs', record_id = the definition id).
--
-- RULES ENFORCED BY THE DATABASE (SQLSTATE in brackets; message = snake_case name, DETAIL = friendly sentence)
--   Definitions
--     CF010 too_many_fields           more than 40 ACTIVE definitions for one entity in one account
--     CF011 key_already_used          key exists for this account+entity (archived ones count: keys are never reused)
--     CF012 definition_key_fixed      id, account_id, entity and key cannot change after creation
--     CF013 field_type_locked         field_type cannot change once ANY record stores a non-null value for the key
--     CF014 option_removed_or_renamed an option of a choice field can only be archived (flag), never removed or renamed
--     CF015 invalid_options           option list malformed (see "options shape" below)
--     CF016 definitions_cannot_be_deleted
--     23514 (check violation)          key format, label 1-80, help_text <= 200, entity, field_type, options shape
--   Values (on the 5 entity tables)
--     CF001 custom_values_must_be_object
--     CF002 unknown_custom_field       key is not defined for this account + record type
--     CF003 custom_field_archived      new or changed value for an archived field (existing values may stay)
--     CF004 wrong_value_type           JSON type does not match the field type
--     CF005 invalid_value              too long, out of range, bad date, not an active option
--     CF006 required_field_empty
--     CF007 read_only_field            changed by someone without admin.update
--     CF008 custom_values_too_large    more than 16384 bytes of JSON text (CHECK constraint is the backstop)
--
-- JSON VALUE SHAPES PER field_type (a null value or an absent key means "no value")
--   text        JSON string, 0-500 characters
--   long_text   JSON string, 0-4000 characters
--   number      JSON number (any finite number)
--   money_cents JSON number that is a whole number, 0 to 1000000000 (= 10,000,000.00 dollars)
--   date        JSON string 'YYYY-MM-DD' that is a real calendar date
--   boolean     JSON true / false
--   choice      JSON string equal to the value of an ACTIVE (not archived) option
--   options shape (choice only, NULL for every other type): array of 1-50 objects
--     {"value": "^[a-z0-9_]{1,40}$", "label": 1-80 chars, "archived": optional boolean}; no other keys; values unique.
--
-- REQUIRED / READ-ONLY / HIDDEN SEMANTICS
--   * required is enforced on INSERT only for signed-in callers (a JWT is present), and only for fields that are
--     active and visible (a hidden required field could never be filled). Internal callers (no JWT: public checkout,
--     cron, service role, SQL Editor) are never blocked, so a required field cannot break online booking.
--     On UPDATE it is enforced only when the value is explicitly set to null/empty or its key is removed while it had
--     a value, so rows that predate the field keep saving.
--     A required AND read-only field is not demanded from callers who lack admin.update (they could not fill it).
--   * read_only: a value can be set, changed or removed only by callers holding admin.update (or internal callers).
--   * visible is a PRESENTATION flag for the app UI. It is not a security control: anyone who can read the row can
--     read the whole custom_values object.
--
-- PERSONAL DATA
--   custom_values may contain personal data typed by staff. It is audited with the row (audit_log snapshots include
--   custom_values; admin.read only) and is NOT stripped from the audit snapshots. The bookings guest redaction list
--   (guest_name, guest_email, guest_phone, notes) is unchanged. anonymize_old_guest_data does NOT clear
--   bookings.custom_values. Do not store guest personal data in booking custom fields.
--
-- PERFORMANCE
--   ADD COLUMN with a constant default is metadata-only (Postgres 11+): no table rewrite. The CHECK constraint is added
--   NOT VALID and then VALIDATEd (a single scan with a weak lock; all existing rows are '{}').
--   The update trigger only fires when custom_values is in the SET list AND changed. The insert trigger returns
--   immediately for internal callers inserting '{}' (public checkout). Otherwise one indexed lookup of the
--   definitions per statement (unique index on account_id, entity, key).
--
-- REVERT (manual, in this order):
--   drop function public.list_custom_field_defs(uuid, text, boolean);
--   for each of properties, tenants, leases, bookings, expenses:
--     drop trigger custom_values_validate_ins on public.<t>; drop trigger custom_values_validate_upd on public.<t>;
--     alter table public.<t> drop constraint <t>_custom_values_valid; alter table public.<t> drop column custom_values;
--   drop table public.custom_field_defs;
--   drop function private.custom_values_validate(), private.validate_custom_values(uuid, text, jsonb, jsonb, boolean),
--     private.custom_field_defs_guard();
--   Audit rows already written stay (the audit log is append-only).

create schema if not exists private;

-- 1. custom_field_defs ---------------------------------------------------------------------------------------------
create table if not exists public.custom_field_defs (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  entity text not null,
  key text not null,
  label text not null,
  field_type text not null,
  required boolean not null default false,
  visible boolean not null default true,
  read_only boolean not null default false,
  help_text text,
  options jsonb,
  sort_order integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text,
  constraint custom_field_defs_account_entity_key unique (account_id, entity, key),
  constraint custom_field_defs_entity_check
    check (entity in ('properties', 'tenants', 'leases', 'bookings', 'expenses')),
  constraint custom_field_defs_key_format check (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  constraint custom_field_defs_label_length check (char_length(btrim(label)) between 1 and 80),
  constraint custom_field_defs_type_check
    check (field_type in ('text', 'long_text', 'number', 'date', 'boolean', 'choice', 'money_cents')),
  constraint custom_field_defs_help_length check (help_text is null or char_length(help_text) <= 200),
  -- Structure only (built-ins, so no function privileges are needed). The detailed option rules are in the guard trigger.
  constraint custom_field_defs_options_shape check (
    (field_type = 'choice') = (options is not null)
    and (options is null
         or case when jsonb_typeof(options) = 'array'
                 then jsonb_array_length(options) between 1 and 50
                 else false end)
  )
);
alter table public.custom_field_defs enable row level security;

-- 2. Guard trigger for definitions -------------------------------------------------------------------------------------
create or replace function private.custom_field_defs_guard()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.jwt() ->> 'sub');
  v_active integer;
  v_used boolean;
  v_opt jsonb;
begin
  if tg_op = 'DELETE' then
    -- Cascade from a deleted account: nothing left to protect.
    if not exists (select 1 from public.accounts a where a.id = old.account_id) then
      return old;
    end if;
    raise exception 'definitions_cannot_be_deleted' using errcode = 'CF016',
      detail = 'Custom fields are archived, never deleted. Archive the field instead.';
  end if;

  -- A signed-in caller must hold admin.update in the target account. Checked first so that the error codes below
  -- (key already used, too many fields) never reveal anything about another account.
  if tg_op = 'INSERT' and v_uid is not null
     and not private.has_permission(new.account_id, 'admin', 'update') then
    raise exception 'new row violates row-level security policy for table "custom_field_defs"'
      using errcode = '42501';
  end if;

  -- Options: shape rules (choice only).
  if new.field_type = 'choice' then
    if new.options is null or jsonb_typeof(new.options) <> 'array'
       or jsonb_array_length(new.options) not between 1 and 50 then
      raise exception 'invalid_options' using errcode = 'CF015',
        detail = 'A choice field needs between 1 and 50 options.';
    end if;
    for v_opt in select e.value from jsonb_array_elements(new.options) as e loop
      if jsonb_typeof(v_opt) <> 'object' then
        raise exception 'invalid_options' using errcode = 'CF015',
          detail = 'Each option must be an object with a value and a label.';
      end if;
      if jsonb_typeof(v_opt -> 'value') is distinct from 'string'
         or (v_opt ->> 'value') !~ '^[a-z0-9_]{1,40}$' then
        raise exception 'invalid_options' using errcode = 'CF015',
          detail = 'An option value must be 1-40 characters: lowercase letters, digits and underscores.';
      end if;
      if jsonb_typeof(v_opt -> 'label') is distinct from 'string'
         or char_length(btrim(v_opt ->> 'label')) not between 1 and 80 then
        raise exception 'invalid_options' using errcode = 'CF015',
          detail = 'An option label must be 1-80 characters.';
      end if;
      if (v_opt ? 'archived' and jsonb_typeof(v_opt -> 'archived') <> 'boolean')
         or (v_opt - 'value' - 'label' - 'archived') <> '{}'::jsonb then
        raise exception 'invalid_options' using errcode = 'CF015',
          detail = 'An option may only have value, label and an optional true/false archived flag.';
      end if;
    end loop;
    if (select count(distinct e.value ->> 'value') from jsonb_array_elements(new.options) as e)
       <> jsonb_array_length(new.options) then
      raise exception 'invalid_options' using errcode = 'CF015',
        detail = 'Option values must be unique.';
    end if;
  elsif new.options is not null then
    raise exception 'invalid_options' using errcode = 'CF015',
      detail = 'Only choice fields have options.';
  end if;

  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('custom_field_defs:' || new.account_id::text || ':' || new.entity, 0));
    if exists (select 1 from public.custom_field_defs d
               where d.account_id = new.account_id and d.entity = new.entity and d.key = new.key) then
      raise exception 'key_already_used' using errcode = 'CF011',
        detail = 'A field with this key already exists for this record type (archived fields keep their key).';
    end if;
    select count(*) into v_active from public.custom_field_defs d
     where d.account_id = new.account_id and d.entity = new.entity and d.archived_at is null;
    if v_active >= 40 then
      raise exception 'too_many_fields' using errcode = 'CF010',
        detail = 'At most 40 active custom fields are allowed per record type. Archive one first.';
    end if;
    new.archived_at := null;
    new.created_at := now();
    new.updated_at := now();
    new.updated_by := v_uid;
    return new;
  end if;

  -- UPDATE
  if new.id <> old.id or new.account_id <> old.account_id or new.entity <> old.entity or new.key <> old.key then
    raise exception 'definition_key_fixed' using errcode = 'CF012',
      detail = 'The key and record type of a custom field cannot be changed after it is created.';
  end if;
  new.created_at := old.created_at;

  if new.field_type is distinct from old.field_type then
    execute format(
      'select exists (select 1 from public.%I t where t.account_id = $1 and (t.custom_values ->> $2) is not null)',
      old.entity)
      into v_used using old.account_id, old.key;
    if v_used then
      raise exception 'field_type_locked' using errcode = 'CF013',
        detail = 'The type of this field cannot change because records already hold a value for it.';
    end if;
  elsif new.field_type = 'choice' then
    if exists (
      select 1 from jsonb_array_elements(old.options) as oo
      where not exists (
        select 1 from jsonb_array_elements(new.options) as nn where nn.value ->> 'value' = oo.value ->> 'value')
    ) then
      raise exception 'option_removed_or_renamed' using errcode = 'CF014',
        detail = 'Options cannot be removed or renamed. Archive an option instead.';
    end if;
  end if;

  -- Archive stamp: set by the database; an archived field keeps its original archive time.
  if old.archived_at is null and new.archived_at is not null then
    new.archived_at := now();
  elsif old.archived_at is not null and new.archived_at is not null then
    new.archived_at := old.archived_at;
  elsif old.archived_at is not null and new.archived_at is null then
    perform pg_advisory_xact_lock(hashtextextended('custom_field_defs:' || old.account_id::text || ':' || old.entity, 0));
    select count(*) into v_active from public.custom_field_defs d
     where d.account_id = old.account_id and d.entity = old.entity and d.archived_at is null;
    if v_active >= 40 then
      raise exception 'too_many_fields' using errcode = 'CF010',
        detail = 'At most 40 active custom fields are allowed per record type. Archive one first.';
    end if;
  end if;

  -- A no-op update keeps the old stamps (and so is not audited either).
  if (to_jsonb(new) - 'updated_at' - 'updated_by') = (to_jsonb(old) - 'updated_at' - 'updated_by') then
    new.updated_at := old.updated_at;
    new.updated_by := old.updated_by;
    return new;
  end if;
  new.updated_at := now();
  new.updated_by := v_uid;
  return new;
end;
$$;
revoke all on function private.custom_field_defs_guard() from public, anon, authenticated;

drop trigger if exists custom_field_defs_guard on public.custom_field_defs;
create trigger custom_field_defs_guard before insert or update or delete on public.custom_field_defs
  for each row execute function private.custom_field_defs_guard();
drop trigger if exists audit_row on public.custom_field_defs;
create trigger audit_row after insert or update or delete on public.custom_field_defs
  for each row execute function private.audit_row();

-- Grants + RLS (no DELETE for anyone) ---------------------------------------------------------------------------------
revoke all on public.custom_field_defs from public, anon, authenticated;
grant select, insert, update on public.custom_field_defs to authenticated;
revoke delete, truncate on public.custom_field_defs from service_role;

drop policy if exists custom_field_defs_select on public.custom_field_defs;
create policy custom_field_defs_select on public.custom_field_defs for select to authenticated
  using (account_id in (select private.user_account_ids()));
drop policy if exists custom_field_defs_insert on public.custom_field_defs;
create policy custom_field_defs_insert on public.custom_field_defs for insert to authenticated
  with check (account_id in (select private.permitted_account_ids('admin', 'update')));
drop policy if exists custom_field_defs_update on public.custom_field_defs;
create policy custom_field_defs_update on public.custom_field_defs for update to authenticated
  using (account_id in (select private.permitted_account_ids('admin', 'update')))
  with check (account_id in (select private.permitted_account_ids('admin', 'update')));
drop policy if exists custom_field_defs_delete on public.custom_field_defs;
create policy custom_field_defs_delete on public.custom_field_defs for delete to authenticated
  using (false);

-- 3. Value validation ----------------------------------------------------------------------------------------------------
-- p_old = the row's previous custom_values ('{}' for a fresh value set); p_is_insert turns on the required check
-- (for signed-in callers only). Only keys that are new or changed are validated, so old data never blocks an update.
-- Internal callers (no JWT) bypass the read-only rule and the required rule. Raises CF001-CF008; returns nothing.
create or replace function private.validate_custom_values(
  p_account_id uuid,
  p_entity text,
  p_new jsonb,
  p_old jsonb default '{}'::jsonb,
  p_is_insert boolean default false
)
returns void
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.jwt() ->> 'sub');
  v_old jsonb := coalesce(p_old, '{}'::jsonb);
  v_admin boolean;
  v_defs jsonb;
  v_val jsonb;
  r record;
  d jsonb;
  v_type text;
  v_label text;
  v_text text;
  v_num numeric;
  v_date date;
begin
  if p_new is null or jsonb_typeof(p_new) <> 'object' then
    raise exception 'custom_values_must_be_object' using errcode = 'CF001',
      detail = 'Custom field values must be a JSON object of field key to value.';
  end if;
  if octet_length(p_new::text) > 16384 then
    raise exception 'custom_values_too_large' using errcode = 'CF008',
      detail = 'Custom field values are limited to 16 KB per record.';
  end if;
  if jsonb_typeof(v_old) <> 'object' then
    v_old := '{}'::jsonb;
  end if;

  -- One indexed lookup of this account's definitions for the record type.
  select coalesce(jsonb_object_agg(x.key, jsonb_build_object(
           'label', x.label,
           'type', x.field_type,
           'required', x.required,
           'visible', x.visible,
           'read_only', x.read_only,
           'archived', x.archived_at is not null,
           'options', x.options)), '{}'::jsonb)
    into v_defs
    from public.custom_field_defs x
   where x.account_id = p_account_id and x.entity = p_entity;

  -- New or changed keys.
  for r in
    select n.key as k, n.value as nv
      from jsonb_each(p_new) as n
      left join jsonb_each(v_old) as o on o.key = n.key
     where o.key is null or o.value is distinct from n.value
  loop
    d := v_defs -> r.k;
    if d is null then
      raise exception 'unknown_custom_field' using errcode = 'CF002',
        detail = format('There is no custom field "%s" for this record type.', r.k);
    end if;
    v_label := d ->> 'label';
    v_type := d ->> 'type';
    if (d ->> 'archived')::boolean then
      raise exception 'custom_field_archived' using errcode = 'CF003',
        detail = format('The field "%s" is archived and cannot receive new values.', v_label);
    end if;
    if (d ->> 'read_only')::boolean then
      if v_admin is null then
        v_admin := v_uid is null or private.has_permission(p_account_id, 'admin', 'update');
      end if;
      if not v_admin then
        raise exception 'read_only_field' using errcode = 'CF007',
          detail = format('The field "%s" is read-only.', v_label);
      end if;
    end if;

    if r.nv = 'null'::jsonb then
      if (d ->> 'required')::boolean then
        raise exception 'required_field_empty' using errcode = 'CF006',
          detail = format('The field "%s" is required.', v_label);
      end if;
      continue;
    end if;

    if v_type in ('text', 'long_text') then
      if jsonb_typeof(r.nv) <> 'string' then
        raise exception 'wrong_value_type' using errcode = 'CF004',
          detail = format('The field "%s" needs text.', v_label);
      end if;
      v_text := r.nv #>> '{}';
      if char_length(v_text) > (case when v_type = 'text' then 500 else 4000 end) then
        raise exception 'invalid_value' using errcode = 'CF005',
          detail = format('The field "%s" is too long (maximum %s characters).', v_label,
                          case when v_type = 'text' then 500 else 4000 end);
      end if;
      if (d ->> 'required')::boolean and btrim(v_text) = '' then
        raise exception 'required_field_empty' using errcode = 'CF006',
          detail = format('The field "%s" is required.', v_label);
      end if;
    elsif v_type in ('number', 'money_cents') then
      if jsonb_typeof(r.nv) <> 'number' then
        raise exception 'wrong_value_type' using errcode = 'CF004',
          detail = format('The field "%s" needs a number.', v_label);
      end if;
      if v_type = 'money_cents' then
        v_num := (r.nv #>> '{}')::numeric;
        if v_num <> trunc(v_num) or v_num < 0 or v_num > 1000000000 then
          raise exception 'invalid_value' using errcode = 'CF005',
            detail = format('The field "%s" needs whole cents between 0 and 1000000000.', v_label);
        end if;
      end if;
    elsif v_type = 'boolean' then
      if jsonb_typeof(r.nv) <> 'boolean' then
        raise exception 'wrong_value_type' using errcode = 'CF004',
          detail = format('The field "%s" needs true or false.', v_label);
      end if;
    elsif v_type = 'date' then
      if jsonb_typeof(r.nv) <> 'string' then
        raise exception 'wrong_value_type' using errcode = 'CF004',
          detail = format('The field "%s" needs a date text like 2032-02-29.', v_label);
      end if;
      v_text := r.nv #>> '{}';
      v_date := null;
      if v_text ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        begin
          v_date := v_text::date;
        exception when others then
          v_date := null;
        end;
      end if;
      if v_date is null or to_char(v_date, 'YYYY-MM-DD') <> v_text then
        raise exception 'invalid_value' using errcode = 'CF005',
          detail = format('The field "%s" needs a real date written YYYY-MM-DD.', v_label);
      end if;
    elsif v_type = 'choice' then
      if jsonb_typeof(r.nv) <> 'string' then
        raise exception 'wrong_value_type' using errcode = 'CF004',
          detail = format('The field "%s" needs one of its option values.', v_label);
      end if;
      v_text := r.nv #>> '{}';
      if not exists (
        select 1 from jsonb_array_elements(d -> 'options') as o
        where o.value ->> 'value' = v_text and coalesce((o.value ->> 'archived')::boolean, false) = false
      ) then
        raise exception 'invalid_value' using errcode = 'CF005',
          detail = format('"%s" is not an available option for the field "%s".', v_text, v_label);
      end if;
    end if;
  end loop;

  -- Keys that were present before and are now gone (a removal counts as clearing the value).
  for r in
    select o.key as k, o.value as ov
      from jsonb_each(v_old) as o
     where not (p_new ? o.key)
  loop
    d := v_defs -> r.k;
    if d is null or r.ov = 'null'::jsonb then
      continue;
    end if;
    v_label := d ->> 'label';
    if (d ->> 'read_only')::boolean then
      if v_admin is null then
        v_admin := v_uid is null or private.has_permission(p_account_id, 'admin', 'update');
      end if;
      if not v_admin then
        raise exception 'read_only_field' using errcode = 'CF007',
          detail = format('The field "%s" is read-only.', v_label);
      end if;
    end if;
    if (d ->> 'required')::boolean and not (d ->> 'archived')::boolean then
      raise exception 'required_field_empty' using errcode = 'CF006',
        detail = format('The field "%s" is required.', v_label);
    end if;
  end loop;

  -- Required fields on a new record (signed-in callers only; see the header).
  if p_is_insert and v_uid is not null then
    for r in select k.key as k, k.value as dv from jsonb_each(v_defs) as k loop
      d := r.dv;
      if (d ->> 'required')::boolean and not (d ->> 'archived')::boolean and (d ->> 'visible')::boolean then
        if (d ->> 'read_only')::boolean then
          if v_admin is null then
            v_admin := private.has_permission(p_account_id, 'admin', 'update');
          end if;
          if not v_admin then
            continue;
          end if;
        end if;
        v_val := p_new -> r.k;
        if v_val is null or v_val = 'null'::jsonb
           or (jsonb_typeof(v_val) = 'string' and btrim(v_val #>> '{}') = '') then
          raise exception 'required_field_empty' using errcode = 'CF006',
            detail = format('The field "%s" is required.', d ->> 'label');
        end if;
      end if;
    end loop;
  end if;
end;
$$;
revoke all on function private.validate_custom_values(uuid, text, jsonb, jsonb, boolean) from public, anon, authenticated;

-- Trigger wrapper. The record type is the table name. A signed-in caller writing into an account they do not belong
-- to is left alone here (row level security rejects it) so error codes never reveal another account's fields.
create or replace function private.custom_values_validate()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.jwt() ->> 'sub');
begin
  if v_uid is not null
     and not exists (select 1 from private.user_account_ids() as u(id) where u.id = new.account_id) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if v_uid is null and new.custom_values = '{}'::jsonb then
      return new;
    end if;
    perform private.validate_custom_values(new.account_id, tg_table_name::text, new.custom_values, '{}'::jsonb, true);
  else
    perform private.validate_custom_values(new.account_id, tg_table_name::text, new.custom_values, old.custom_values, false);
  end if;
  return new;
end;
$$;
revoke all on function private.custom_values_validate() from public, anon, authenticated;

-- 4. custom_values on the five entity tables ------------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['properties', 'tenants', 'leases', 'bookings', 'expenses']
  loop
    execute format(
      'alter table public.%I add column if not exists custom_values jsonb not null default %L::jsonb', t, '{}');
    if not exists (select 1 from pg_constraint
                   where conname = t || '_custom_values_valid' and conrelid = ('public.' || t)::regclass) then
      execute format(
        'alter table public.%I add constraint %I check (jsonb_typeof(custom_values) = %L and octet_length(custom_values::text) <= 16384) not valid',
        t, t || '_custom_values_valid', 'object');
    end if;
    execute format('alter table public.%I validate constraint %I', t, t || '_custom_values_valid');

    execute format('drop trigger if exists custom_values_validate_ins on public.%I', t);
    execute format(
      'create trigger custom_values_validate_ins before insert on public.%I for each row execute function private.custom_values_validate()', t);
    execute format('drop trigger if exists custom_values_validate_upd on public.%I', t);
    execute format(
      'create trigger custom_values_validate_upd before update of custom_values on public.%I for each row when (old.custom_values is distinct from new.custom_values) execute function private.custom_values_validate()', t);
  end loop;
end $$;

-- 5. list_custom_field_defs ---------------------------------------------------------------------------------------------------
-- Invoker (NOT definer): row level security applies, so a user only gets their own accounts' definitions.
-- Ordered by record type (only matters when p_entity is null), then sort_order. Archived ones only on request.
create or replace function public.list_custom_field_defs(
  p_account_id uuid,
  p_entity text default null,
  p_include_archived boolean default false
)
returns setof public.custom_field_defs
language sql stable
set search_path = ''
as $$
  select d.*
  from public.custom_field_defs d
  where d.account_id = p_account_id
    and (p_entity is null or d.entity = p_entity)
    and (p_include_archived or d.archived_at is null)
  order by d.entity, d.sort_order, d.created_at, d.id
$$;
revoke all on function public.list_custom_field_defs(uuid, text, boolean) from public, anon;
grant execute on function public.list_custom_field_defs(uuid, text, boolean) to authenticated, service_role;
