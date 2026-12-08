-- Phase 2: tenants, leases, rent payments, payment audit, lease_balances().
-- Money is stored as integer cents (bigint columns ending in _cents).
-- Paste into the Supabase SQL Editor; safe to re-run (idempotent).
-- Depends on Phase 1 (20261207000001): private.set_updated_at(), private.current_user_id(),
-- private.user_account_ids(), private.user_owner_account_ids().

-- Extensions ----------------------------------------------------------------
-- btree_gist lives in the "extensions" schema (Supabase convention). The EXCLUDE constraint below
-- qualifies the uuid opclass as extensions.gist_uuid_ops so it resolves regardless of search_path.
-- (If btree_gist was previously installed in another schema, adjust the opclass qualifier.)
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

-- Enums ---------------------------------------------------------------------
do $$ begin create type public.lease_status as enum ('upcoming', 'active', 'ended');
exception when duplicate_object then null; end $$;
do $$ begin create type public.payment_method as enum ('cash', 'check', 'transfer', 'other');
exception when duplicate_object then null; end $$;

-- Composite-FK support on properties (Phase 1 file is not edited) -----------
do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'properties_id_account_id_key'
      and conrelid = 'public.properties'::regclass
  ) then
    alter table public.properties
      add constraint properties_id_account_id_key unique (id, account_id);
  end if;
end $$;

-- Tables --------------------------------------------------------------------
create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 1 and 200),
  email text,
  phone text,
  notes text,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tenants_id_account_id_key unique (id, account_id)
);
alter table public.tenants enable row level security;
create index if not exists tenants_account_id_idx on public.tenants (account_id);

create table if not exists public.leases (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  property_id uuid not null,
  primary_tenant_id uuid not null,
  start_date date not null,
  end_date date,
  monthly_rent_cents bigint not null check (monthly_rent_cents > 0),
  due_day smallint not null check (due_day between 1 and 28),
  security_deposit_cents bigint not null default 0 check (security_deposit_cents >= 0),
  status public.lease_status not null default 'upcoming',
  notes text,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint leases_end_after_start check (end_date is null or end_date >= start_date),
  constraint leases_id_account_id_key unique (id, account_id),
  constraint leases_property_id_fkey foreign key (property_id, account_id)
    references public.properties (id, account_id) on delete restrict,
  constraint leases_primary_tenant_id_fkey foreign key (primary_tenant_id, account_id)
    references public.tenants (id, account_id) on delete restrict
);
alter table public.leases enable row level security;
create index if not exists leases_account_id_idx on public.leases (account_id);
create index if not exists leases_property_id_idx on public.leases (property_id);
create index if not exists leases_primary_tenant_id_idx on public.leases (primary_tenant_id);

-- No two non-ended leases may overlap on one property (end_date null = open-ended).
do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'leases_no_overlap'
      and conrelid = 'public.leases'::regclass
  ) then
    alter table public.leases
      add constraint leases_no_overlap exclude using gist (
        property_id extensions.gist_uuid_ops with =,
        daterange(start_date, end_date, '[]') with &&
      ) where (status <> 'ended');
  end if;
end $$;

create table if not exists public.rent_payments (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  lease_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  paid_on date not null,
  period_month date not null check (period_month = date_trunc('month', period_month)::date),
  method public.payment_method not null,
  note text,
  created_by text not null,
  edited_at timestamptz,
  edited_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rent_payments_lease_id_fkey foreign key (lease_id, account_id)
    references public.leases (id, account_id) on delete cascade
);
alter table public.rent_payments enable row level security;
create index if not exists rent_payments_account_id_idx on public.rent_payments (account_id);
create index if not exists rent_payments_lease_period_idx on public.rent_payments (lease_id, period_month);

-- History table. No FKs on purpose so history survives payment/lease/account deletes.
create table if not exists public.rent_payment_audit (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  payment_id uuid not null,
  lease_id uuid not null,
  action text not null check (action in ('update', 'delete')),
  old_row jsonb not null,
  changed_by text,
  changed_at timestamptz not null default now()
);
alter table public.rent_payment_audit enable row level security;
create index if not exists rent_payment_audit_account_id_idx on public.rent_payment_audit (account_id);
create index if not exists rent_payment_audit_payment_id_idx on public.rent_payment_audit (payment_id);

-- Trigger functions ---------------------------------------------------------
-- Leases only on long_term_rental properties. SECURITY DEFINER so the lookup is not RLS-filtered;
-- an unknown property is left to the composite FK to reject.
create or replace function private.enforce_lease_property_type()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_type public.property_type;
begin
  select p.property_type into v_type from public.properties p where p.id = new.property_id;
  if found and v_type <> 'long_term_rental' then
    raise exception 'property is not a long-term rental' using errcode = 'LS001';
  end if;
  return new;
end;
$$;

create or replace function private.rent_payments_mark_edited()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.edited_at = now();
  new.edited_by = (select auth.jwt() ->> 'sub');
  return new;
end;
$$;

create or replace function private.rent_payments_audit()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.rent_payment_audit (account_id, payment_id, lease_id, action, old_row, changed_by)
  values (
    old.account_id, old.id, old.lease_id,
    case tg_op when 'UPDATE' then 'update' else 'delete' end,
    to_jsonb(old),
    (select auth.jwt() ->> 'sub')
  );
  return null;
end;
$$;

revoke all on function private.enforce_lease_property_type() from public, anon;
revoke all on function private.rent_payments_mark_edited() from public, anon;
revoke all on function private.rent_payments_audit() from public, anon;

-- Triggers ------------------------------------------------------------------
drop trigger if exists set_updated_at on public.tenants;
create trigger set_updated_at before update on public.tenants
  for each row execute function private.set_updated_at();
drop trigger if exists set_updated_at on public.leases;
create trigger set_updated_at before update on public.leases
  for each row execute function private.set_updated_at();
drop trigger if exists set_updated_at on public.rent_payments;
create trigger set_updated_at before update on public.rent_payments
  for each row execute function private.set_updated_at();

drop trigger if exists enforce_lease_property_type on public.leases;
create trigger enforce_lease_property_type before insert or update on public.leases
  for each row execute function private.enforce_lease_property_type();

drop trigger if exists rent_payments_mark_edited on public.rent_payments;
create trigger rent_payments_mark_edited before update on public.rent_payments
  for each row execute function private.rent_payments_mark_edited();

drop trigger if exists rent_payments_audit on public.rent_payments;
create trigger rent_payments_audit after update or delete on public.rent_payments
  for each row execute function private.rent_payments_audit();

-- Grants --------------------------------------------------------------------
revoke all on public.tenants, public.leases, public.rent_payments, public.rent_payment_audit from anon;
grant select, insert, update, delete on public.tenants, public.leases, public.rent_payments to authenticated;
grant select on public.rent_payment_audit to authenticated;

-- Policies ------------------------------------------------------------------
-- tenants
drop policy if exists tenants_select on public.tenants;
create policy tenants_select on public.tenants for select to authenticated
  using (account_id in (select private.user_account_ids()));
drop policy if exists tenants_insert on public.tenants;
create policy tenants_insert on public.tenants for insert to authenticated
  with check (
    account_id in (select private.user_account_ids())
    and created_by = (select private.current_user_id())
  );
drop policy if exists tenants_update on public.tenants;
create policy tenants_update on public.tenants for update to authenticated
  using (account_id in (select private.user_account_ids()))
  with check (account_id in (select private.user_account_ids()));
drop policy if exists tenants_delete on public.tenants;
create policy tenants_delete on public.tenants for delete to authenticated
  using (account_id in (select private.user_account_ids()));

-- leases (delete: owners only)
drop policy if exists leases_select on public.leases;
create policy leases_select on public.leases for select to authenticated
  using (account_id in (select private.user_account_ids()));
drop policy if exists leases_insert on public.leases;
create policy leases_insert on public.leases for insert to authenticated
  with check (
    account_id in (select private.user_account_ids())
    and created_by = (select private.current_user_id())
  );
drop policy if exists leases_update on public.leases;
create policy leases_update on public.leases for update to authenticated
  using (account_id in (select private.user_account_ids()))
  with check (account_id in (select private.user_account_ids()));
drop policy if exists leases_delete on public.leases;
create policy leases_delete on public.leases for delete to authenticated
  using (account_id in (select private.user_owner_account_ids()));

-- rent_payments (delete: owners only)
drop policy if exists rent_payments_select on public.rent_payments;
create policy rent_payments_select on public.rent_payments for select to authenticated
  using (account_id in (select private.user_account_ids()));
drop policy if exists rent_payments_insert on public.rent_payments;
create policy rent_payments_insert on public.rent_payments for insert to authenticated
  with check (
    account_id in (select private.user_account_ids())
    and created_by = (select private.current_user_id())
  );
drop policy if exists rent_payments_update on public.rent_payments;
create policy rent_payments_update on public.rent_payments for update to authenticated
  using (account_id in (select private.user_account_ids()))
  with check (account_id in (select private.user_account_ids()));
drop policy if exists rent_payments_delete on public.rent_payments;
create policy rent_payments_delete on public.rent_payments for delete to authenticated
  using (account_id in (select private.user_owner_account_ids()));

-- rent_payment_audit (read-only for members; written only by trigger)
drop policy if exists rent_payment_audit_select on public.rent_payment_audit;
create policy rent_payment_audit_select on public.rent_payment_audit for select to authenticated
  using (account_id in (select private.user_account_ids()));

-- lease_balances ------------------------------------------------------------
-- SECURITY INVOKER (default): RLS applies, so callers only see their own accounts' leases.
-- Months M run from the start month through least(current month, end month); no proration.
create or replace function public.lease_balances(p_as_of date)
returns table (
  lease_id uuid,
  account_id uuid,
  property_id uuid,
  primary_tenant_id uuid,
  status public.lease_status,
  monthly_rent_cents bigint,
  due_day smallint,
  period_month date,
  rent_due_this_month_cents bigint,
  paid_this_month_cents bigint,
  billed_to_date_cents bigint,
  paid_to_date_cents bigint,
  outstanding_cents bigint,
  past_due_cents bigint,
  is_overdue boolean,
  next_due_date date
)
language sql stable
set search_path = ''
as $$
  select
    l.id,
    l.account_id,
    l.property_id,
    l.primary_tenant_id,
    l.status,
    l.monthly_rent_cents,
    l.due_day,
    p.pm,
    case when covers.yes then l.monthly_rent_cents else 0::bigint end,
    pay.paid_month,
    l.monthly_rent_cents * b.months_billed,
    pay.paid_to_date,
    greatest(l.monthly_rent_cents * b.months_billed - pay.paid_to_date, 0::bigint),
    greatest(l.monthly_rent_cents * b.months_due - pay.paid_to_date, 0::bigint),
    (l.monthly_rent_cents * b.months_due - pay.paid_to_date) > 0,
    case when covers.yes then p.pm + (l.due_day::int - 1) else null end
  from public.leases l
  cross join lateral (select date_trunc('month', p_as_of)::date as pm) p
  cross join lateral (
    select (
      l.start_date < (p.pm + interval '1 month')::date
      and (l.end_date is null or l.end_date >= p.pm)
    ) as yes
  ) covers
  cross join lateral (
    select
      count(*)::bigint as months_billed,
      (count(*) filter (where (m::date + (l.due_day::int - 1)) < p_as_of))::bigint as months_due
    from generate_series(
      date_trunc('month', l.start_date::timestamp),
      least(p.pm::timestamp, date_trunc('month', coalesce(l.end_date, p.pm)::timestamp)),
      interval '1 month'
    ) as m
  ) b
  cross join lateral (
    select
      coalesce(sum(rp.amount_cents) filter (where rp.period_month = p.pm), 0)::bigint as paid_month,
      coalesce(sum(rp.amount_cents) filter (where rp.period_month <= p.pm), 0)::bigint as paid_to_date
    from public.rent_payments rp
    where rp.lease_id = l.id
  ) pay
$$;

revoke all on function public.lease_balances(date) from public, anon;
grant execute on function public.lease_balances(date) to authenticated;
