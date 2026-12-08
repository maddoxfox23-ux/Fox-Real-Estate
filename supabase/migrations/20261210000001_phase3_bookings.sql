-- Phase 3: short-term rental bookings, booking payments, payment audit,
-- booking_balances() and booking_month_stats().
-- Money is stored as integer cents (bigint columns ending in _cents).
-- check_out is EXCLUSIVE: a booking occupies nights check_in <= night < check_out,
-- so back-to-back bookings (A.check_out = B.check_in) are allowed.
-- Paste into the Supabase SQL Editor; safe to re-run (idempotent).
-- Depends on Phase 1 (20261207000001): private.set_updated_at(), private.current_user_id(),
-- private.user_account_ids(), private.user_owner_account_ids(), public.property_type.
-- Depends on Phase 2 (20261209000001): public.payment_method, properties_id_account_id_key.

-- Extensions ----------------------------------------------------------------
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

-- Enums ---------------------------------------------------------------------
do $$ begin create type public.booking_status as enum ('confirmed', 'cancelled');
exception when duplicate_object then null; end $$;
do $$ begin create type public.booking_payment_kind as enum ('deposit', 'payment', 'refund');
exception when duplicate_object then null; end $$;

-- Tables --------------------------------------------------------------------
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  property_id uuid not null,
  guest_name text not null check (char_length(guest_name) between 1 and 200),
  guest_email text,
  guest_phone text,
  check_in date not null,
  check_out date not null,
  nightly_rate_cents bigint not null check (nightly_rate_cents > 0),
  total_cents bigint not null check (total_cents >= 0),
  guest_count smallint not null default 1 check (guest_count between 1 and 50),
  status public.booking_status not null default 'confirmed',
  notes text,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookings_checkout_after_checkin check (check_out > check_in),
  constraint bookings_id_account_id_key unique (id, account_id),
  constraint bookings_property_id_fkey foreign key (property_id, account_id)
    references public.properties (id, account_id) on delete restrict
);
alter table public.bookings enable row level security;
create index if not exists bookings_account_id_idx on public.bookings (account_id);
create index if not exists bookings_property_checkin_idx on public.bookings (property_id, check_in);

-- No two non-cancelled bookings may overlap on one property (check_out exclusive).
do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'bookings_no_overlap'
      and conrelid = 'public.bookings'::regclass
  ) then
    alter table public.bookings
      add constraint bookings_no_overlap exclude using gist (
        property_id extensions.gist_uuid_ops with =,
        daterange(check_in, check_out, '[)') with &&
      ) where (status <> 'cancelled');
  end if;
end $$;

create table if not exists public.booking_payments (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  booking_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  paid_on date not null,
  kind public.booking_payment_kind not null default 'payment',
  method public.payment_method not null,
  note text,
  created_by text not null,
  edited_at timestamptz,
  edited_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint booking_payments_booking_id_fkey foreign key (booking_id, account_id)
    references public.bookings (id, account_id) on delete cascade
);
alter table public.booking_payments enable row level security;
create index if not exists booking_payments_account_id_idx on public.booking_payments (account_id);
create index if not exists booking_payments_booking_paid_idx on public.booking_payments (booking_id, paid_on);

-- History table. No FKs on purpose so history survives payment/booking/account deletes.
create table if not exists public.booking_payment_audit (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  payment_id uuid not null,
  booking_id uuid not null,
  action text not null check (action in ('update', 'delete')),
  old_row jsonb not null,
  changed_by text,
  changed_at timestamptz not null default now()
);
alter table public.booking_payment_audit enable row level security;
create index if not exists booking_payment_audit_account_id_idx on public.booking_payment_audit (account_id);
create index if not exists booking_payment_audit_payment_id_idx on public.booking_payment_audit (payment_id);

-- Trigger functions ---------------------------------------------------------
-- Bookings only on short_term_rental properties. SECURITY DEFINER so the lookup is not
-- RLS-filtered; an unknown property is left to the composite FK to reject.
create or replace function private.enforce_booking_property_type()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_type public.property_type;
begin
  select p.property_type into v_type from public.properties p where p.id = new.property_id;
  if found and v_type <> 'short_term_rental' then
    raise exception 'property is not a short-term rental' using errcode = 'BK001';
  end if;
  return new;
end;
$$;

create or replace function private.booking_payments_mark_edited()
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

create or replace function private.booking_payments_audit()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.booking_payment_audit (account_id, payment_id, booking_id, action, old_row, changed_by)
  values (
    old.account_id, old.id, old.booking_id,
    case tg_op when 'UPDATE' then 'update' else 'delete' end,
    to_jsonb(old),
    (select auth.jwt() ->> 'sub')
  );
  return null;
end;
$$;

revoke all on function private.enforce_booking_property_type() from public, anon;
revoke all on function private.booking_payments_mark_edited() from public, anon;
revoke all on function private.booking_payments_audit() from public, anon;

-- Triggers ------------------------------------------------------------------
drop trigger if exists set_updated_at on public.bookings;
create trigger set_updated_at before update on public.bookings
  for each row execute function private.set_updated_at();
drop trigger if exists set_updated_at on public.booking_payments;
create trigger set_updated_at before update on public.booking_payments
  for each row execute function private.set_updated_at();

drop trigger if exists enforce_booking_property_type on public.bookings;
create trigger enforce_booking_property_type before insert or update on public.bookings
  for each row execute function private.enforce_booking_property_type();

drop trigger if exists booking_payments_mark_edited on public.booking_payments;
create trigger booking_payments_mark_edited before update on public.booking_payments
  for each row execute function private.booking_payments_mark_edited();

drop trigger if exists booking_payments_audit on public.booking_payments;
create trigger booking_payments_audit after update or delete on public.booking_payments
  for each row execute function private.booking_payments_audit();

-- Grants --------------------------------------------------------------------
revoke all on public.bookings, public.booking_payments, public.booking_payment_audit from anon;
grant select, insert, update, delete on public.bookings, public.booking_payments to authenticated;
grant select on public.booking_payment_audit to authenticated;

-- Policies ------------------------------------------------------------------
-- bookings (delete: owners only)
drop policy if exists bookings_select on public.bookings;
create policy bookings_select on public.bookings for select to authenticated
  using (account_id in (select private.user_account_ids()));
drop policy if exists bookings_insert on public.bookings;
create policy bookings_insert on public.bookings for insert to authenticated
  with check (
    account_id in (select private.user_account_ids())
    and created_by = (select private.current_user_id())
  );
drop policy if exists bookings_update on public.bookings;
create policy bookings_update on public.bookings for update to authenticated
  using (account_id in (select private.user_account_ids()))
  with check (account_id in (select private.user_account_ids()));
drop policy if exists bookings_delete on public.bookings;
create policy bookings_delete on public.bookings for delete to authenticated
  using (account_id in (select private.user_owner_account_ids()));

-- booking_payments (delete: owners only)
drop policy if exists booking_payments_select on public.booking_payments;
create policy booking_payments_select on public.booking_payments for select to authenticated
  using (account_id in (select private.user_account_ids()));
drop policy if exists booking_payments_insert on public.booking_payments;
create policy booking_payments_insert on public.booking_payments for insert to authenticated
  with check (
    account_id in (select private.user_account_ids())
    and created_by = (select private.current_user_id())
  );
drop policy if exists booking_payments_update on public.booking_payments;
create policy booking_payments_update on public.booking_payments for update to authenticated
  using (account_id in (select private.user_account_ids()))
  with check (account_id in (select private.user_account_ids()));
drop policy if exists booking_payments_delete on public.booking_payments;
create policy booking_payments_delete on public.booking_payments for delete to authenticated
  using (account_id in (select private.user_owner_account_ids()));

-- booking_payment_audit (read-only for members; written only by trigger)
drop policy if exists booking_payment_audit_select on public.booking_payment_audit;
create policy booking_payment_audit_select on public.booking_payment_audit for select to authenticated
  using (account_id in (select private.user_account_ids()));

-- booking_balances ----------------------------------------------------------
-- SECURITY INVOKER (default): RLS applies, so callers only see their own accounts' bookings.
create or replace function public.booking_balances()
returns table (
  booking_id uuid,
  account_id uuid,
  property_id uuid,
  status public.booking_status,
  check_in date,
  check_out date,
  nights integer,
  total_cents bigint,
  received_cents bigint,
  refunded_cents bigint,
  paid_cents bigint,
  balance_due_cents bigint
)
language sql stable
set search_path = ''
as $$
  select
    b.id,
    b.account_id,
    b.property_id,
    b.status,
    b.check_in,
    b.check_out,
    (b.check_out - b.check_in)::integer,
    b.total_cents,
    pay.received,
    pay.refunded,
    pay.received - pay.refunded,
    case
      when b.status = 'cancelled' then 0::bigint
      else greatest(b.total_cents - (pay.received - pay.refunded), 0::bigint)
    end
  from public.bookings b
  cross join lateral (
    select
      coalesce(sum(bp.amount_cents) filter (where bp.kind in ('deposit', 'payment')), 0)::bigint as received,
      coalesce(sum(bp.amount_cents) filter (where bp.kind = 'refund'), 0)::bigint as refunded
    from public.booking_payments bp
    where bp.booking_id = b.id
  ) pay
$$;

revoke all on function public.booking_balances() from public, anon;
grant execute on function public.booking_balances() to authenticated;

-- booking_month_stats -------------------------------------------------------
-- SECURITY INVOKER. p_month = any date in the month. One row per visible short-term property
-- (including those with no bookings). Non-cancelled bookings are prorated by nights in the month.
create or replace function public.booking_month_stats(p_month date)
returns table (
  property_id uuid,
  account_id uuid,
  month_start date,
  days_in_month integer,
  nights_booked integer,
  revenue_cents bigint
)
language sql stable
set search_path = ''
as $$
  select
    p.id,
    p.account_id,
    m.ms,
    (m.me - m.ms)::integer,
    s.nights,
    s.revenue
  from public.properties p
  cross join lateral (
    select
      date_trunc('month', p_month)::date as ms,
      (date_trunc('month', p_month) + interval '1 month')::date as me
  ) m
  cross join lateral (
    select
      coalesce(sum(x.n), 0)::integer as nights,
      coalesce(sum(round(x.total_cents::numeric * x.n / x.len)), 0)::bigint as revenue
    from (
      select
        greatest(least(b.check_out, m.me) - greatest(b.check_in, m.ms), 0) as n,
        b.total_cents,
        (b.check_out - b.check_in) as len
      from public.bookings b
      where b.property_id = p.id
        and b.status <> 'cancelled'
    ) x
  ) s
  where p.property_type = 'short_term_rental'
$$;

revoke all on function public.booking_month_stats(date) from public, anon;
grant execute on function public.booking_month_stats(date) to authenticated;
