-- Phase 4: expense categories (standard + custom), expenses, expense audit, private `receipts`
-- Storage bucket + storage.objects policies, report_property_pnl() and report_expense_categories().
-- Money is stored as integer cents (bigint columns ending in _cents).
-- Paste into the Supabase SQL Editor; safe to re-run (idempotent).
-- Depends on Phases 1-3: private.set_updated_at(), private.current_user_id(),
-- private.user_account_ids(), private.user_owner_account_ids(), properties_id_account_id_key,
-- public.leases, public.rent_payments, public.bookings, public.booking_payments.
-- This migration also creates the private `receipts` Storage bucket (object path:
-- <account_id>/<expense_id>/<filename>) and its four policies on storage.objects.
-- It does not change RLS settings, owner or grants of storage.objects.

-- Tables --------------------------------------------------------------------
-- Standard categories are GLOBAL rows (account_id is null): readable by every authenticated user,
-- never editable/deletable through the API. Custom categories carry an account_id.
-- (Deliberate exception to "every table has a non-null account_id": shared read-only reference data.)
create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.accounts (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  sort_order smallint not null default 100,
  archived_at timestamptz,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.expense_categories enable row level security;
create index if not exists expense_categories_account_id_idx on public.expense_categories (account_id);
create unique index if not exists expense_categories_custom_name_key
  on public.expense_categories (account_id, lower(name)) where account_id is not null;
create unique index if not exists expense_categories_standard_name_key
  on public.expense_categories (lower(name)) where account_id is null;

-- Standard category seed (idempotent).
insert into public.expense_categories (account_id, name, sort_order)
select null, v.name, v.sort_order
from (values
  ('Repairs & maintenance', 10),
  ('Utilities', 20),
  ('Property taxes', 30),
  ('Insurance', 40),
  ('Mortgage/interest', 50),
  ('HOA fees', 60),
  ('Property management', 70),
  ('Cleaning', 80),
  ('Supplies', 90),
  ('Other', 1000)
) as v (name, sort_order)
where not exists (
  select 1 from public.expense_categories c
  where c.account_id is null and lower(c.name) = lower(v.name)
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  property_id uuid,
  category_id uuid not null references public.expense_categories (id) on delete restrict,
  amount_cents bigint not null check (amount_cents > 0),
  expense_date date not null,
  vendor text,
  notes text,
  receipt_path text,
  created_by text not null,
  edited_at timestamptz,
  edited_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint expenses_id_account_id_key unique (id, account_id),
  -- MATCH SIMPLE: a null property_id (portfolio-wide expense) skips the check.
  constraint expenses_property_id_fkey foreign key (property_id, account_id)
    references public.properties (id, account_id) on delete restrict,
  constraint expenses_receipt_path_scope check (
    receipt_path is null or receipt_path like (account_id::text || '/' || id::text || '/%')
  )
);
alter table public.expenses enable row level security;
create index if not exists expenses_account_id_idx on public.expenses (account_id);
create index if not exists expenses_account_date_idx on public.expenses (account_id, expense_date);
create index if not exists expenses_property_id_idx on public.expenses (property_id);
create index if not exists expenses_category_id_idx on public.expenses (category_id);

-- History table. No FKs on purpose so history survives expense/account deletes.
create table if not exists public.expense_audit (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  expense_id uuid not null,
  action text not null check (action in ('update', 'delete')),
  old_row jsonb not null,
  changed_by text,
  changed_at timestamptz not null default now()
);
alter table public.expense_audit enable row level security;
create index if not exists expense_audit_account_id_idx on public.expense_audit (account_id);
create index if not exists expense_audit_expense_id_idx on public.expense_audit (expense_id);

-- Trigger functions ---------------------------------------------------------
-- A custom category must belong to the expense's account. SECURITY DEFINER so the lookup is not
-- RLS-filtered; an unknown category id is left to the category FK to reject.
create or replace function private.enforce_expense_category()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_account uuid;
begin
  select c.account_id into v_account from public.expense_categories c where c.id = new.category_id;
  if found and v_account is not null and v_account <> new.account_id then
    raise exception 'category belongs to another account' using errcode = 'EX001';
  end if;
  return new;
end;
$$;

create or replace function private.expenses_mark_edited()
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

create or replace function private.expenses_audit()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.expense_audit (account_id, expense_id, action, old_row, changed_by)
  values (
    old.account_id, old.id,
    case tg_op when 'UPDATE' then 'update' else 'delete' end,
    to_jsonb(old),
    (select auth.jwt() ->> 'sub')
  );
  return null;
end;
$$;

revoke all on function private.enforce_expense_category() from public, anon;
revoke all on function private.expenses_mark_edited() from public, anon;
revoke all on function private.expenses_audit() from public, anon;

-- Triggers ------------------------------------------------------------------
drop trigger if exists set_updated_at on public.expense_categories;
create trigger set_updated_at before update on public.expense_categories
  for each row execute function private.set_updated_at();
drop trigger if exists set_updated_at on public.expenses;
create trigger set_updated_at before update on public.expenses
  for each row execute function private.set_updated_at();

drop trigger if exists enforce_expense_category on public.expenses;
create trigger enforce_expense_category before insert or update on public.expenses
  for each row execute function private.enforce_expense_category();

drop trigger if exists expenses_mark_edited on public.expenses;
create trigger expenses_mark_edited before update on public.expenses
  for each row execute function private.expenses_mark_edited();

drop trigger if exists expenses_audit on public.expenses;
create trigger expenses_audit after update or delete on public.expenses
  for each row execute function private.expenses_audit();

-- Grants --------------------------------------------------------------------
revoke all on public.expense_categories, public.expenses, public.expense_audit from anon;
grant select, insert, update, delete on public.expense_categories, public.expenses to authenticated;
grant select on public.expense_audit to authenticated;

-- Policies ------------------------------------------------------------------
-- expense_categories: standard rows (account_id null) are readable by all, writable by nobody.
drop policy if exists expense_categories_select on public.expense_categories;
create policy expense_categories_select on public.expense_categories for select to authenticated
  using (account_id is null or account_id in (select private.user_account_ids()));
drop policy if exists expense_categories_insert on public.expense_categories;
create policy expense_categories_insert on public.expense_categories for insert to authenticated
  with check (
    account_id in (select private.user_account_ids())
    and created_by = (select private.current_user_id())
  );
drop policy if exists expense_categories_update on public.expense_categories;
create policy expense_categories_update on public.expense_categories for update to authenticated
  using (account_id in (select private.user_owner_account_ids()))
  with check (account_id in (select private.user_owner_account_ids()));
drop policy if exists expense_categories_delete on public.expense_categories;
create policy expense_categories_delete on public.expense_categories for delete to authenticated
  using (account_id in (select private.user_owner_account_ids()));

-- expenses (delete: owners only)
drop policy if exists expenses_select on public.expenses;
create policy expenses_select on public.expenses for select to authenticated
  using (account_id in (select private.user_account_ids()));
drop policy if exists expenses_insert on public.expenses;
create policy expenses_insert on public.expenses for insert to authenticated
  with check (
    account_id in (select private.user_account_ids())
    and created_by = (select private.current_user_id())
  );
drop policy if exists expenses_update on public.expenses;
create policy expenses_update on public.expenses for update to authenticated
  using (account_id in (select private.user_account_ids()))
  with check (account_id in (select private.user_account_ids()));
drop policy if exists expenses_delete on public.expenses;
create policy expenses_delete on public.expenses for delete to authenticated
  using (account_id in (select private.user_owner_account_ids()));

-- expense_audit (read-only for members; written only by trigger)
drop policy if exists expense_audit_select on public.expense_audit;
create policy expense_audit_select on public.expense_audit for select to authenticated
  using (account_id in (select private.user_account_ids()));

-- Storage: private receipts bucket -----------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Object path: <account_id>/<expense_id>/<filename>. Path segments are compared as TEXT
-- (never cast to uuid, so a malformed path can't raise a cast error).
drop policy if exists receipts_select_members on storage.objects;
create policy receipts_select_members on storage.objects for select to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] in (select private.user_account_ids()::text)
  );
drop policy if exists receipts_insert_members on storage.objects;
create policy receipts_insert_members on storage.objects for insert to authenticated
  with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] in (select private.user_account_ids()::text)
    and exists (
      select 1 from public.expenses e
      where e.id::text = (storage.foldername(name))[2]
        and e.account_id::text = (storage.foldername(name))[1]
    )
  );
drop policy if exists receipts_update_members on storage.objects;
create policy receipts_update_members on storage.objects for update to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] in (select private.user_account_ids()::text)
    and exists (
      select 1 from public.expenses e
      where e.id::text = (storage.foldername(name))[2]
        and e.account_id::text = (storage.foldername(name))[1]
    )
  )
  with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] in (select private.user_account_ids()::text)
    and exists (
      select 1 from public.expenses e
      where e.id::text = (storage.foldername(name))[2]
        and e.account_id::text = (storage.foldername(name))[1]
    )
  );
drop policy if exists receipts_delete_members on storage.objects;
create policy receipts_delete_members on storage.objects for delete to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] in (select private.user_account_ids()::text)
  );

-- report_property_pnl -------------------------------------------------------
-- SECURITY INVOKER: RLS applies. One row per visible property (any status). Cash basis:
-- rent by rent_payments.paid_on; bookings by booking_payments.paid_on (refunds subtract);
-- expenses by expense_date. Each source is aggregated in its own lateral subquery so rows never multiply.
create or replace function public.report_property_pnl(p_from date, p_to date)
returns table (
  property_id uuid,
  account_id uuid,
  rent_income_cents bigint,
  booking_income_cents bigint,
  income_cents bigint,
  expense_cents bigint,
  net_cents bigint
)
language sql stable
set search_path = ''
as $$
  select
    p.id,
    p.account_id,
    r.rent,
    b.booking,
    r.rent + b.booking,
    e.expense,
    r.rent + b.booking - e.expense
  from public.properties p
  cross join lateral (
    select coalesce(sum(rp.amount_cents), 0)::bigint as rent
    from public.rent_payments rp
    join public.leases l on l.id = rp.lease_id and l.account_id = rp.account_id
    where l.property_id = p.id
      and rp.paid_on between p_from and p_to
  ) r
  cross join lateral (
    select coalesce(sum(
      case when bp.kind = 'refund' then -bp.amount_cents else bp.amount_cents end
    ), 0)::bigint as booking
    from public.booking_payments bp
    join public.bookings bk on bk.id = bp.booking_id and bk.account_id = bp.account_id
    where bk.property_id = p.id
      and bp.paid_on between p_from and p_to
  ) b
  cross join lateral (
    select coalesce(sum(x.amount_cents), 0)::bigint as expense
    from public.expenses x
    where x.property_id = p.id
      and x.expense_date between p_from and p_to
  ) e
$$;

revoke all on function public.report_property_pnl(date, date) from public, anon;
grant execute on function public.report_property_pnl(date, date) to authenticated;

-- report_expense_categories -------------------------------------------------
-- SECURITY INVOKER. Expenses in range grouped by (account, property, category);
-- property_id null = portfolio-wide.
create or replace function public.report_expense_categories(p_from date, p_to date)
returns table (
  account_id uuid,
  property_id uuid,
  category_id uuid,
  expense_cents bigint,
  expense_count integer
)
language sql stable
set search_path = ''
as $$
  select
    x.account_id,
    x.property_id,
    x.category_id,
    sum(x.amount_cents)::bigint,
    count(*)::integer
  from public.expenses x
  where x.expense_date between p_from and p_to
  group by x.account_id, x.property_id, x.category_id
$$;

revoke all on function public.report_expense_categories(date, date) from public, anon;
grant execute on function public.report_expense_categories(date, date) to authenticated;
