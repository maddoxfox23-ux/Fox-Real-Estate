-- Phase 5a: public listing fields on properties, property_photos, private `listing-photos` bucket,
-- and three narrow anon-callable SECURITY DEFINER functions (public_list_stays, public_get_stay,
-- public_stay_unavailable_dates). Money is integer cents. No payments, holds, Stripe or emails (5b/5c).
-- Paste into the Supabase SQL Editor; safe to re-run (idempotent).
-- Depends on Phases 1-4: private.set_updated_at(), private.current_user_id(), private.user_account_ids(),
-- properties_id_account_id_key, public.bookings (status enum booking_status).
--
-- Photo storage decision: PRIVATE bucket + an anon SELECT policy that only matches objects whose
-- property_photos row belongs to a PUBLISHED property (via a security-definer helper). The server then
-- creates short-lived signed URLs with the anon key. Chosen over a public bucket because unpublishing
-- cuts access immediately (a public-bucket URL keeps working after unpublish), and nothing outside the
-- published set is reachable. Object path: <account_id>/<property_id>/<filename>.
--
-- NOTE: this migration also revokes ALL privileges on every public table from anon (defence in depth:
-- anon must only reach data through the three functions below).

-- Listing columns on properties ---------------------------------------------
alter table public.properties
  add column if not exists slug text,
  add column if not exists title text,
  add column if not exists description text,
  add column if not exists nightly_rate_cents bigint check (nightly_rate_cents > 0),
  add column if not exists cleaning_fee_cents bigint not null default 0 check (cleaning_fee_cents >= 0),
  add column if not exists max_guests smallint check (max_guests between 1 and 50),
  add column if not exists check_in_time time not null default '15:00',
  add column if not exists check_out_time time not null default '11:00',
  add column if not exists tax_percent numeric(5, 2) not null default 0 check (tax_percent between 0 and 100),
  add column if not exists is_published boolean not null default false;

create unique index if not exists properties_slug_key on public.properties (slug);

do $$ begin
  if not exists (select 1 from pg_constraint
                 where conname = 'properties_slug_format' and conrelid = 'public.properties'::regclass) then
    alter table public.properties add constraint properties_slug_format check (
      slug is null or (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 80)
    );
  end if;
  if not exists (select 1 from pg_constraint
                 where conname = 'properties_title_length' and conrelid = 'public.properties'::regclass) then
    alter table public.properties add constraint properties_title_length check (
      title is null or char_length(btrim(title)) between 1 and 200
    );
  end if;
  -- Publishing needs a short-term rental with the required fields filled in.
  if not exists (select 1 from pg_constraint
                 where conname = 'properties_publish_requirements' and conrelid = 'public.properties'::regclass) then
    alter table public.properties add constraint properties_publish_requirements check (
      not is_published or (
        property_type = 'short_term_rental'
        and slug is not null
        and title is not null
        and nightly_rate_cents is not null
        and max_guests is not null
      )
    );
  end if;
end $$;

-- property_photos -----------------------------------------------------------
create table if not exists public.property_photos (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  property_id uuid not null,
  storage_path text not null,
  sort_order integer not null default 0,
  alt_text text check (alt_text is null or char_length(alt_text) <= 300),
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint property_photos_property_id_fkey foreign key (property_id, account_id)
    references public.properties (id, account_id) on delete cascade,
  constraint property_photos_path_scope check (
    storage_path like (account_id::text || '/' || property_id::text || '/%')
  ),
  constraint property_photos_storage_path_key unique (storage_path)
);
alter table public.property_photos enable row level security;
create index if not exists property_photos_account_id_idx on public.property_photos (account_id);
create index if not exists property_photos_property_order_idx on public.property_photos (property_id, sort_order);

drop trigger if exists set_updated_at on public.property_photos;
create trigger set_updated_at before update on public.property_photos
  for each row execute function private.set_updated_at();

-- Grants: nothing for anon; authenticated gets CRUD only (no TRUNCATE / REFERENCES / TRIGGER).
revoke all on all tables in schema public from anon;
revoke all on public.property_photos from public, anon;
revoke all on public.property_photos from authenticated;
grant select, insert, update, delete on public.property_photos to authenticated;

-- Policies (members; delete allowed for members: photos are low-risk and re-uploadable)
drop policy if exists property_photos_select on public.property_photos;
create policy property_photos_select on public.property_photos for select to authenticated
  using (account_id in (select private.user_account_ids()));
drop policy if exists property_photos_insert on public.property_photos;
create policy property_photos_insert on public.property_photos for insert to authenticated
  with check (
    account_id in (select private.user_account_ids())
    and created_by = (select private.current_user_id())
  );
drop policy if exists property_photos_update on public.property_photos;
create policy property_photos_update on public.property_photos for update to authenticated
  using (account_id in (select private.user_account_ids()))
  with check (account_id in (select private.user_account_ids()));
drop policy if exists property_photos_delete on public.property_photos;
create policy property_photos_delete on public.property_photos for delete to authenticated
  using (account_id in (select private.user_account_ids()));

-- Storage: private listing-photos bucket -------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- True only when the object path belongs to a photo of a PUBLISHED property. SECURITY DEFINER so anon
-- needs no table access. Takes plain text; no side effects.
create or replace function private.is_published_photo_path(p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.property_photos ph
    join public.properties p on p.id = ph.property_id and p.account_id = ph.account_id
    where ph.storage_path = p_name
      and p.is_published
  )
$$;

revoke all on function private.is_published_photo_path(text) from public, anon, authenticated;
grant execute on function private.is_published_photo_path(text) to anon, authenticated;
-- RLS policies on storage.objects run as the caller, so anon needs to resolve the private schema.
grant usage on schema private to anon;

-- Members: full control of their account's folder (path segments compared as TEXT).
drop policy if exists listing_photos_select_members on storage.objects;
create policy listing_photos_select_members on storage.objects for select to authenticated
  using (
    bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] in (select private.user_account_ids()::text)
  );
drop policy if exists listing_photos_insert_members on storage.objects;
create policy listing_photos_insert_members on storage.objects for insert to authenticated
  with check (
    bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] in (select private.user_account_ids()::text)
    and exists (
      select 1 from public.properties e
      where e.id::text = (storage.foldername(name))[2]
        and e.account_id::text = (storage.foldername(name))[1]
    )
  );
drop policy if exists listing_photos_update_members on storage.objects;
create policy listing_photos_update_members on storage.objects for update to authenticated
  using (
    bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] in (select private.user_account_ids()::text)
    and exists (
      select 1 from public.properties e
      where e.id::text = (storage.foldername(name))[2]
        and e.account_id::text = (storage.foldername(name))[1]
    )
  )
  with check (
    bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] in (select private.user_account_ids()::text)
    and exists (
      select 1 from public.properties e
      where e.id::text = (storage.foldername(name))[2]
        and e.account_id::text = (storage.foldername(name))[1]
    )
  );
drop policy if exists listing_photos_delete_members on storage.objects;
create policy listing_photos_delete_members on storage.objects for delete to authenticated
  using (
    bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] in (select private.user_account_ids()::text)
  );

-- Public read: only objects of published properties.
drop policy if exists listing_photos_select_public on storage.objects;
create policy listing_photos_select_public on storage.objects for select to anon, authenticated
  using (
    bucket_id = 'listing-photos'
    and private.is_published_photo_path(name)
  );

-- Public functions ----------------------------------------------------------
-- SECURITY DEFINER, search_path empty, schema-qualified. They return ONLY published properties and
-- non-sensitive fields: no account id, property id, street address, guest data or amounts paid.

-- Drop first: CREATE OR REPLACE cannot change a function's return columns on re-run.
drop function if exists public.public_list_stays();
create function public.public_list_stays()
returns table (
  slug text,
  title text,
  city text,
  state text,
  nightly_rate_cents bigint,
  cleaning_fee_cents bigint,
  tax_percent numeric,
  max_guests smallint,
  cover_photo_path text,
  cover_photo_alt text
)
language sql stable security definer
set search_path = ''
as $$
  select
    p.slug,
    p.title,
    p.city,
    p.state,
    p.nightly_rate_cents,
    p.cleaning_fee_cents,
    p.tax_percent,
    p.max_guests,
    c.storage_path,
    c.alt_text
  from public.properties p
  left join lateral (
    select ph.storage_path, ph.alt_text
    from public.property_photos ph
    where ph.property_id = p.id and ph.account_id = p.account_id
    order by ph.sort_order, ph.created_at, ph.id
    limit 1
  ) c on true
  where p.is_published
  order by p.title, p.slug
$$;

drop function if exists public.public_get_stay(text);
create function public.public_get_stay(p_slug text)
returns table (
  slug text,
  title text,
  description text,
  city text,
  state text,
  nightly_rate_cents bigint,
  cleaning_fee_cents bigint,
  tax_percent numeric,
  max_guests smallint,
  check_in_time time,
  check_out_time time,
  photos jsonb
)
language sql stable security definer
set search_path = ''
as $$
  select
    p.slug,
    p.title,
    p.description,
    p.city,
    p.state,
    p.nightly_rate_cents,
    p.cleaning_fee_cents,
    p.tax_percent,
    p.max_guests,
    p.check_in_time,
    p.check_out_time,
    coalesce((
      select jsonb_agg(
        jsonb_build_object('path', ph.storage_path, 'alt_text', ph.alt_text, 'sort_order', ph.sort_order)
        order by ph.sort_order, ph.created_at, ph.id
      )
      from public.property_photos ph
      where ph.property_id = p.id and ph.account_id = p.account_id
    ), '[]'::jsonb)
  from public.properties p
  where p.is_published and p.slug = p_slug
$$;

drop function if exists public.public_stay_unavailable_dates(text, date, date);
create function public.public_stay_unavailable_dates(p_slug text, p_from date, p_to date)
returns table (
  check_in date,
  check_out date
)
language sql stable security definer
set search_path = ''
as $$
  -- check_out is exclusive. Only confirmed and pending-payment bookings block dates (text compare so the
  -- 5b enum value 'pending_payment' needs no change here). Window capped at 2 years.
  select b.check_in, b.check_out
  from public.properties p
  join public.bookings b on b.property_id = p.id and b.account_id = p.account_id
  where p.is_published
    and p.slug = p_slug
    and p_from is not null and p_to is not null
    and p_to > p_from
    and b.status::text in ('confirmed', 'pending_payment')
    and daterange(b.check_in, b.check_out, '[)')
        && daterange(p_from, least(p_to, p_from + 731), '[)')
  order by b.check_in
$$;

revoke all on function public.public_list_stays() from public, anon, authenticated;
revoke all on function public.public_get_stay(text) from public, anon, authenticated;
revoke all on function public.public_stay_unavailable_dates(text, date, date) from public, anon, authenticated;
grant execute on function public.public_list_stays() to anon, authenticated;
grant execute on function public.public_get_stay(text) to anon, authenticated;
grant execute on function public.public_stay_unavailable_dates(text, date, date) to anon, authenticated;
