-- Phase 1 core schema. Auth is Clerk (text user ids) via auth.jwt() ->> 'sub'.

create schema if not exists private;

-- Enums -------------------------------------------------------------------
do $$ begin create type public.account_role as enum ('owner', 'member');
exception when duplicate_object then null; end $$;
do $$ begin create type public.invite_status as enum ('pending', 'accepted', 'revoked');
exception when duplicate_object then null; end $$;
do $$ begin create type public.property_type as enum ('long_term_rental', 'short_term_rental', 'personal_holding');
exception when duplicate_object then null; end $$;
do $$ begin create type public.property_status as enum ('active', 'vacant', 'under_renovation', 'sold');
exception when duplicate_object then null; end $$;

-- Trigger function --------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Tables ------------------------------------------------------------------
create table if not exists public.users (
  id text primary key,
  email text,
  full_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.users enable row level security;

create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.accounts enable row level security;

create table if not exists public.accounts_memberships (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  user_id text not null,
  role public.account_role not null default 'member',
  created_at timestamptz not null default now(),
  unique (account_id, user_id)
);
alter table public.accounts_memberships enable row level security;
create index if not exists accounts_memberships_user_id_idx on public.accounts_memberships (user_id);

create table if not exists public.account_invites (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  email text not null check (email = lower(email)),
  role public.account_role not null default 'member',
  token uuid not null unique default gen_random_uuid(),
  status public.invite_status not null default 'pending',
  invited_by text not null,
  accepted_by text,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.account_invites enable row level security;
create unique index if not exists account_invites_pending_unique
  on public.account_invites (account_id, email) where status = 'pending';

create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  address_line1 text not null,
  address_line2 text,
  city text not null,
  state text not null,
  postal_code text not null,
  country text not null default 'US',
  property_type public.property_type not null,
  status public.property_status not null default 'active',
  purchase_price numeric(14,2) check (purchase_price >= 0),
  current_value numeric(14,2) check (current_value >= 0),
  notes text,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.properties enable row level security;
create index if not exists properties_account_id_idx on public.properties (account_id);

-- updated_at triggers -----------------------------------------------------
drop trigger if exists set_updated_at on public.users;
create trigger set_updated_at before update on public.users
  for each row execute function private.set_updated_at();
drop trigger if exists set_updated_at on public.accounts;
create trigger set_updated_at before update on public.accounts
  for each row execute function private.set_updated_at();
drop trigger if exists set_updated_at on public.properties;
create trigger set_updated_at before update on public.properties
  for each row execute function private.set_updated_at();

-- Helpers -----------------------------------------------------------------
create or replace function private.current_user_id()
returns text
language sql stable security definer
set search_path = ''
as $$ select (select auth.jwt() ->> 'sub') $$;

create or replace function private.user_account_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select m.account_id from public.accounts_memberships m
  where m.user_id = (select auth.jwt() ->> 'sub')
$$;

create or replace function private.user_owner_account_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select m.account_id from public.accounts_memberships m
  where m.user_id = (select auth.jwt() ->> 'sub') and m.role = 'owner'
$$;

revoke all on function private.current_user_id() from public, anon;
revoke all on function private.user_account_ids() from public, anon;
revoke all on function private.user_owner_account_ids() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.current_user_id() to authenticated;
grant execute on function private.user_account_ids() to authenticated;
grant execute on function private.user_owner_account_ids() to authenticated;

-- RPCs --------------------------------------------------------------------
create or replace function public.bootstrap_account(p_account_name text, p_email text, p_full_name text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.jwt() ->> 'sub');
  v_account_id uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  insert into public.users (id, email, full_name)
  values (v_uid, p_email, p_full_name)
  on conflict (id) do update
    set email = coalesce(excluded.email, public.users.email),
        full_name = coalesce(excluded.full_name, public.users.full_name);

  select m.account_id into v_account_id
  from public.accounts_memberships m
  where m.user_id = v_uid
  order by m.created_at asc, m.id asc
  limit 1;

  if v_account_id is not null then
    return v_account_id;
  end if;

  insert into public.accounts (name, created_by)
  values (p_account_name, v_uid)
  returning id into v_account_id;

  insert into public.accounts_memberships (account_id, user_id, role)
  values (v_account_id, v_uid, 'owner');

  return v_account_id;
end;
$$;

create or replace function public.accept_invite(p_token uuid)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.jwt() ->> 'sub');
  v_invite public.account_invites%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into v_invite
  from public.account_invites
  where token = p_token and status = 'pending'
  for update;

  if not found then
    raise exception 'invite not found or no longer pending' using errcode = 'P0002';
  end if;

  insert into public.accounts_memberships (account_id, user_id, role)
  values (v_invite.account_id, v_uid, v_invite.role)
  on conflict (account_id, user_id) do nothing;

  update public.account_invites
  set status = 'accepted', accepted_by = v_uid, accepted_at = now()
  where id = v_invite.id;

  return v_invite.account_id;
end;
$$;

revoke all on function public.bootstrap_account(text, text, text) from public, anon;
revoke all on function public.accept_invite(uuid) from public, anon;
grant execute on function public.bootstrap_account(text, text, text) to authenticated;
grant execute on function public.accept_invite(uuid) to authenticated;

-- Grants ------------------------------------------------------------------
revoke all on public.users, public.accounts, public.accounts_memberships,
  public.account_invites, public.properties from anon;
grant select, insert, update, delete on public.users, public.accounts,
  public.accounts_memberships, public.account_invites, public.properties to authenticated;

-- Policies ----------------------------------------------------------------
-- users
drop policy if exists users_select on public.users;
create policy users_select on public.users for select to authenticated
  using (
    id = (select private.current_user_id())
    or id in (
      select m.user_id from public.accounts_memberships m
      where m.account_id in (select private.user_account_ids())
    )
  );
drop policy if exists users_insert on public.users;
create policy users_insert on public.users for insert to authenticated
  with check (id = (select private.current_user_id()));
drop policy if exists users_update on public.users;
create policy users_update on public.users for update to authenticated
  using (id = (select private.current_user_id()))
  with check (id = (select private.current_user_id()));
drop policy if exists users_delete on public.users;
create policy users_delete on public.users for delete to authenticated
  using (false);

-- accounts (no insert policy: creation only via bootstrap_account)
drop policy if exists accounts_select on public.accounts;
create policy accounts_select on public.accounts for select to authenticated
  using (id in (select private.user_account_ids()));
drop policy if exists accounts_update on public.accounts;
create policy accounts_update on public.accounts for update to authenticated
  using (id in (select private.user_owner_account_ids()))
  with check (id in (select private.user_owner_account_ids()));
drop policy if exists accounts_delete on public.accounts;
create policy accounts_delete on public.accounts for delete to authenticated
  using (id in (select private.user_owner_account_ids()));

-- accounts_memberships
drop policy if exists memberships_select on public.accounts_memberships;
create policy memberships_select on public.accounts_memberships for select to authenticated
  using (account_id in (select private.user_account_ids()));
drop policy if exists memberships_insert on public.accounts_memberships;
create policy memberships_insert on public.accounts_memberships for insert to authenticated
  with check (account_id in (select private.user_owner_account_ids()));
drop policy if exists memberships_update on public.accounts_memberships;
create policy memberships_update on public.accounts_memberships for update to authenticated
  using (account_id in (select private.user_owner_account_ids()))
  with check (account_id in (select private.user_owner_account_ids()));
drop policy if exists memberships_delete on public.accounts_memberships;
create policy memberships_delete on public.accounts_memberships for delete to authenticated
  using (
    account_id in (select private.user_owner_account_ids())
    and user_id <> (select private.current_user_id())
  );

-- account_invites
drop policy if exists invites_select on public.account_invites;
create policy invites_select on public.account_invites for select to authenticated
  using (account_id in (select private.user_owner_account_ids()));
drop policy if exists invites_insert on public.account_invites;
create policy invites_insert on public.account_invites for insert to authenticated
  with check (
    account_id in (select private.user_owner_account_ids())
    and invited_by = (select private.current_user_id())
  );
drop policy if exists invites_update on public.account_invites;
create policy invites_update on public.account_invites for update to authenticated
  using (account_id in (select private.user_owner_account_ids()))
  with check (account_id in (select private.user_owner_account_ids()));
drop policy if exists invites_delete on public.account_invites;
create policy invites_delete on public.account_invites for delete to authenticated
  using (account_id in (select private.user_owner_account_ids()));

-- properties
drop policy if exists properties_select on public.properties;
create policy properties_select on public.properties for select to authenticated
  using (account_id in (select private.user_account_ids()));
drop policy if exists properties_insert on public.properties;
create policy properties_insert on public.properties for insert to authenticated
  with check (
    account_id in (select private.user_account_ids())
    and created_by = (select private.current_user_id())
  );
drop policy if exists properties_update on public.properties;
create policy properties_update on public.properties for update to authenticated
  using (account_id in (select private.user_account_ids()))
  with check (account_id in (select private.user_account_ids()));
drop policy if exists properties_delete on public.properties;
create policy properties_delete on public.properties for delete to authenticated
  using (account_id in (select private.user_account_ids()));
