-- Phase 5b (part 2 of 2): Stripe checkout data layer.
-- Run AFTER 20261214000001_phase5b_booking_status_values.sql (separate transaction, see that file).
-- Safe to re-run (idempotent). Money is integer cents. Price is ALWAYS computed here from the property
-- row (rate x nights + cleaning fee + flat tax_percent); no amount ever comes from the browser.
--
-- Service-role-only functions (EXECUTE revoked from public, anon, authenticated; granted to service_role):
--   create_public_booking_hold, attach_checkout_session, confirm_booking_payment,
--   release_booking_hold, expire_stale_holds, get_booking_for_confirmation
-- All are SECURITY DEFINER with an empty search_path and schema-qualified references. They are meant to
-- be called only from server-only code (lib/supabase/admin.ts) with the service-role key.
--
-- Online payments reuse public.booking_payments (kind 'payment', method 'other', created_by
-- 'system:stripe') plus a stripe_payment_intent_id column. Refund records are 5c.

-- bookings: new columns ------------------------------------------------------
alter table public.bookings
  add column if not exists source text not null default 'staff',
  add column if not exists hold_expires_at timestamptz,
  add column if not exists stripe_checkout_session_id text,
  add column if not exists stripe_payment_intent_id text,
  add column if not exists cleaning_fee_cents bigint not null default 0,
  add column if not exists tax_cents bigint not null default 0;

do $$ begin
  if not exists (select 1 from pg_constraint
                 where conname = 'bookings_source_check' and conrelid = 'public.bookings'::regclass) then
    alter table public.bookings add constraint bookings_source_check check (source in ('staff', 'public'));
  end if;
  if not exists (select 1 from pg_constraint
                 where conname = 'bookings_fees_nonnegative' and conrelid = 'public.bookings'::regclass) then
    alter table public.bookings add constraint bookings_fees_nonnegative
      check (cleaning_fee_cents >= 0 and tax_cents >= 0);
  end if;
  -- A pending booking must say when its hold ends.
  if not exists (select 1 from pg_constraint
                 where conname = 'bookings_hold_required' and conrelid = 'public.bookings'::regclass) then
    alter table public.bookings add constraint bookings_hold_required
      check (status <> 'pending_payment' or hold_expires_at is not null);
  end if;
end $$;

create unique index if not exists bookings_stripe_session_key
  on public.bookings (stripe_checkout_session_id) where stripe_checkout_session_id is not null;
create unique index if not exists bookings_stripe_payment_intent_key
  on public.bookings (stripe_payment_intent_id) where stripe_payment_intent_id is not null;
create index if not exists bookings_pending_hold_idx
  on public.bookings (hold_expires_at) where status = 'pending_payment';

-- Overlap rule: confirmed + pending_payment (and any other non-cancelled status) block dates;
-- cancelled and expired do not. Replace the Phase 3 constraint only if it does not yet exclude 'expired'.
do $$ begin
  if exists (select 1 from pg_constraint
             where conname = 'bookings_no_overlap' and conrelid = 'public.bookings'::regclass
               and pg_get_constraintdef(oid) not like '%expired%') then
    alter table public.bookings drop constraint bookings_no_overlap;
  end if;
  if not exists (select 1 from pg_constraint
                 where conname = 'bookings_no_overlap' and conrelid = 'public.bookings'::regclass) then
    alter table public.bookings
      add constraint bookings_no_overlap exclude using gist (
        property_id extensions.gist_uuid_ops with =,
        daterange(check_in, check_out, '[)') with &&
      ) where (status <> 'cancelled' and status <> 'expired');
  end if;
end $$;

-- booking_payments: link to the Stripe payment ---------------------------------
alter table public.booking_payments
  add column if not exists stripe_payment_intent_id text;
create unique index if not exists booking_payments_stripe_pi_key
  on public.booking_payments (stripe_payment_intent_id)
  where stripe_payment_intent_id is not null and kind = 'payment';

-- stripe_events: webhook idempotency ledger --------------------------------------
create table if not exists public.stripe_events (
  event_id text primary key,
  type text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  result text,
  reason text,
  booking_id uuid
);
alter table public.stripe_events enable row level security;

-- rate_limits: hourly counters used by create_public_booking_hold -----------------
create table if not exists public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);
alter table public.rate_limits enable row level security;

-- No policies on purpose: nobody reaches these tables directly. Only the definer functions below touch them.
revoke all on public.stripe_events from public, anon, authenticated, service_role;
revoke all on public.rate_limits from public, anon, authenticated, service_role;

-- Public availability: confirmed + live pending holds block dates -----------------
-- A pending hold whose hold_expires_at has passed no longer blocks (it is freed before the next hold is
-- created, and by expire_stale_holds). 'expired' and 'cancelled' never block. Same signature/columns as 5a.
create or replace function public.public_stay_unavailable_dates(p_slug text, p_from date, p_to date)
returns table (
  check_in date,
  check_out date
)
language sql stable security definer
set search_path = ''
as $$
  select b.check_in, b.check_out
  from public.properties p
  join public.bookings b on b.property_id = p.id and b.account_id = p.account_id
  where p.is_published
    and p.slug = p_slug
    and p_from is not null and p_to is not null
    and p_to > p_from
    and (
      b.status = 'confirmed'
      or (b.status = 'pending_payment' and b.hold_expires_at > now())
    )
    and daterange(b.check_in, b.check_out, '[)')
        && daterange(p_from, least(p_to, p_from + 731), '[)')
  order by b.check_in
$$;
revoke all on function public.public_stay_unavailable_dates(text, date, date) from public, anon, authenticated;
grant execute on function public.public_stay_unavailable_dates(text, date, date) to anon, authenticated;

-- Staff reports: holds / expired bookings are not income, occupancy or money owed ------------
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
      when b.status in ('cancelled', 'expired', 'pending_payment') then 0::bigint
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
        and b.status = 'confirmed'
    ) x
  ) s
  where p.property_type = 'short_term_rental'
$$;
revoke all on function public.booking_month_stats(date) from public, anon;
grant execute on function public.booking_month_stats(date) to authenticated;

-- create_public_booking_hold ---------------------------------------------------------
-- Always returns exactly one row. error_code is NULL on success; on failure only error_code is set.
-- error_code: invalid_input | invalid_dates | dates_in_past | too_many_nights | not_found |
--             too_many_guests | rate_limited | dates_unavailable
-- Limits (constants): 5 hold attempts per email per hour, 10 per ip_hash per hour, 3 live holds per email,
-- stays of 1-60 nights. Attempts count even when the dates turn out to be taken.
drop function if exists public.create_public_booking_hold(text, date, date, integer, text, text, text, integer, text);
create function public.create_public_booking_hold(
  p_slug text,
  p_check_in date,
  p_check_out date,
  p_guests integer,
  p_name text,
  p_email text,
  p_phone text default null,
  p_hold_minutes integer default 30,
  p_ip_hash text default null
)
returns table (
  booking_id uuid,
  error_code text,
  property_title text,
  nights integer,
  nightly_rate_cents bigint,
  cleaning_fee_cents bigint,
  subtotal_cents bigint,
  tax_cents bigint,
  total_cents bigint,
  hold_expires_at timestamptz
)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  c_max_nights constant integer := 60;
  c_email_per_hour constant integer := 5;
  c_ip_per_hour constant integer := 10;
  c_active_per_email constant integer := 3;
  v_name text := btrim(coalesce(p_name, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_minutes integer := greatest(30, least(120, coalesce(p_hold_minutes, 30)));
  v_nights integer;
  v_prop record;
  v_window timestamptz := date_trunc('hour', now());
  v_hits integer;
  v_active integer;
  v_sub bigint;
  v_tax bigint;
  v_total bigint;
  v_id uuid;
  v_expires timestamptz;
begin
  if p_slug is null or p_check_in is null or p_check_out is null or p_guests is null or p_guests < 1
     or char_length(v_name) not between 1 and 200 or v_name ~ '[[:cntrl:]]'
     or char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     or (v_phone is not null and (char_length(v_phone) > 40 or v_phone ~ '[[:cntrl:]]'))
     or (p_ip_hash is not null and char_length(p_ip_hash) > 128) then
    error_code := 'invalid_input'; return next; return;
  end if;

  v_nights := p_check_out - p_check_in;
  if v_nights < 1 then
    error_code := 'invalid_dates'; return next; return;
  end if;
  if p_check_in < (now() at time zone 'utc')::date then
    error_code := 'dates_in_past'; return next; return;
  end if;
  if v_nights > c_max_nights then
    error_code := 'too_many_nights'; return next; return;
  end if;

  select p.id, p.account_id, p.title, p.nightly_rate_cents as rate, p.cleaning_fee_cents as cleaning,
         p.tax_percent as tax_pct, p.max_guests
    into v_prop
  from public.properties p
  where p.is_published and p.property_type = 'short_term_rental' and p.slug = p_slug;
  if not found then
    error_code := 'not_found'; return next; return;
  end if;
  if p_guests > v_prop.max_guests then
    error_code := 'too_many_guests'; return next; return;
  end if;

  -- Rate limits (counters survive because we return normally instead of raising).
  insert into public.rate_limits as rl (key, window_start, hits)
  values ('email:' || md5(v_email), v_window, 1)
  on conflict (key, window_start) do update set hits = rl.hits + 1
  returning rl.hits into v_hits;
  if v_hits > c_email_per_hour then
    error_code := 'rate_limited'; return next; return;
  end if;
  if p_ip_hash is not null then
    insert into public.rate_limits as rl (key, window_start, hits)
    values ('ip:' || p_ip_hash, v_window, 1)
    on conflict (key, window_start) do update set hits = rl.hits + 1
    returning rl.hits into v_hits;
    if v_hits > c_ip_per_hour then
      error_code := 'rate_limited'; return next; return;
    end if;
  end if;

  -- One hold creation per property at a time; free this property's stale holds first.
  perform pg_advisory_xact_lock(hashtextextended('hold:' || v_prop.id::text, 0));
  update public.bookings b
     set status = 'expired'
   where b.property_id = v_prop.id
     and b.status = 'pending_payment'
     and b.hold_expires_at <= now();

  select count(*)::integer into v_active
  from public.bookings b
  where b.source = 'public'
    and b.status = 'pending_payment'
    and b.hold_expires_at > now()
    and lower(b.guest_email) = v_email;
  if v_active >= c_active_per_email then
    error_code := 'rate_limited'; return next; return;
  end if;

  v_sub := v_nights::bigint * v_prop.rate + v_prop.cleaning;
  v_tax := round(v_sub::numeric * v_prop.tax_pct / 100)::bigint;
  v_total := v_sub + v_tax;
  v_expires := now() + make_interval(mins => v_minutes);

  begin
    insert into public.bookings as nb (
      account_id, property_id, guest_name, guest_email, guest_phone, check_in, check_out,
      nightly_rate_cents, cleaning_fee_cents, tax_cents, total_cents, guest_count,
      status, source, hold_expires_at, created_by
    ) values (
      v_prop.account_id, v_prop.id, v_name, v_email, v_phone, p_check_in, p_check_out,
      v_prop.rate, v_prop.cleaning, v_tax, v_total, p_guests::smallint,
      'pending_payment', 'public', v_expires, 'system:public_checkout'
    )
    returning nb.id into v_id;
  exception when exclusion_violation then
    error_code := 'dates_unavailable'; return next; return;
  end;

  booking_id := v_id;
  error_code := null;
  property_title := v_prop.title;
  nights := v_nights;
  nightly_rate_cents := v_prop.rate;
  cleaning_fee_cents := v_prop.cleaning;
  subtotal_cents := v_sub;
  tax_cents := v_tax;
  total_cents := v_total;
  hold_expires_at := v_expires;
  return next;
  return;
end;
$$;

-- attach_checkout_session ----------------------------------------------------------------
-- true when the session id is now stored on a live pending_payment public booking; false otherwise
-- (booking missing / no longer pending / already has a different session). A session id already used by
-- another booking raises 23505.
drop function if exists public.attach_checkout_session(uuid, text);
create function public.attach_checkout_session(p_booking_id uuid, p_session_id text)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_rows integer;
begin
  if p_booking_id is null or coalesce(btrim(p_session_id), '') = '' then
    return false;
  end if;
  update public.bookings b
     set stripe_checkout_session_id = p_session_id
   where b.id = p_booking_id
     and b.source = 'public'
     and b.status = 'pending_payment'
     and (b.stripe_checkout_session_id is null or b.stripe_checkout_session_id = p_session_id);
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

-- confirm_booking_payment ----------------------------------------------------------------
-- Idempotent webhook handler for checkout.session.completed. Returns one row.
-- result: confirmed | already_confirmed | duplicate_event | needs_refund | not_found | invalid_input
-- reason (needs_refund only): dates_unavailable | amount_mismatch | booking_cancelled | duplicate_payment
-- not_found: nothing is recorded (the event row is removed) so the backend should answer Stripe with a 5xx
-- and let it retry. needs_refund: the booking is NOT confirmed; the backend must refund p_payment_intent_id.
-- A booking whose hold passed but was not yet swept (or was swept but the dates are still free) is confirmed.
drop function if exists public.confirm_booking_payment(text, text, text, bigint, text, uuid);
create function public.confirm_booking_payment(
  p_event_id text,
  p_session_id text,
  p_payment_intent_id text,
  p_amount_cents bigint,
  p_event_type text default 'checkout.session.completed',
  p_booking_id uuid default null
)
returns table (
  result text,
  reason text,
  booking_id uuid,
  guest_email text
)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_ins integer;
  v_b public.bookings%rowtype;
  v_found boolean;
  v_result text;
  v_reason text;
begin
  if coalesce(btrim(p_event_id), '') = '' or coalesce(btrim(p_payment_intent_id), '') = ''
     or p_amount_cents is null or p_amount_cents <= 0
     or (coalesce(btrim(p_session_id), '') = '' and p_booking_id is null) then
    result := 'invalid_input'; return next; return;
  end if;

  insert into public.stripe_events as se (event_id, type)
  values (p_event_id, coalesce(nullif(btrim(p_event_type), ''), 'unknown'))
  on conflict (event_id) do nothing;
  get diagnostics v_ins = row_count;

  select b.* into v_b
  from public.bookings b
  where p_session_id is not null and b.stripe_checkout_session_id = p_session_id
  for update;
  v_found := found;
  if not v_found and p_booking_id is not null then
    select b.* into v_b
    from public.bookings b
    where b.id = p_booking_id
      and (b.stripe_checkout_session_id is null or b.stripe_checkout_session_id = p_session_id)
    for update;
    v_found := found;
  end if;

  if v_ins = 0 then
    result := 'duplicate_event';
    if v_found then booking_id := v_b.id; guest_email := v_b.guest_email; end if;
    return next; return;
  end if;

  if not v_found then
    delete from public.stripe_events se where se.event_id = p_event_id;
    result := 'not_found'; return next; return;
  end if;

  if v_b.status = 'confirmed' then
    if v_b.stripe_payment_intent_id is not distinct from p_payment_intent_id then
      v_result := 'already_confirmed';
    else
      v_result := 'needs_refund'; v_reason := 'duplicate_payment';
    end if;
  elsif v_b.status = 'cancelled' then
    v_result := 'needs_refund'; v_reason := 'booking_cancelled';
  elsif p_amount_cents <> v_b.total_cents then
    v_result := 'needs_refund'; v_reason := 'amount_mismatch';
  else
    -- pending_payment (hold maybe lapsed but still ours) or expired (dates may have been re-taken).
    begin
      update public.bookings b
         set status = 'confirmed',
             stripe_payment_intent_id = p_payment_intent_id,
             stripe_checkout_session_id = coalesce(b.stripe_checkout_session_id, p_session_id)
       where b.id = v_b.id;
      insert into public.booking_payments (
        account_id, booking_id, amount_cents, paid_on, kind, method, note, created_by, stripe_payment_intent_id
      ) values (
        v_b.account_id, v_b.id, p_amount_cents, (now() at time zone 'utc')::date, 'payment', 'other',
        'Online payment (Stripe)', 'system:stripe', p_payment_intent_id
      );
      v_result := 'confirmed';
    exception
      when exclusion_violation then
        v_result := 'needs_refund'; v_reason := 'dates_unavailable';
      when unique_violation then
        v_result := 'needs_refund'; v_reason := 'duplicate_payment';
    end;
  end if;

  update public.stripe_events se
     set processed_at = now(), result = v_result, reason = v_reason, booking_id = v_b.id
   where se.event_id = p_event_id;

  result := v_result;
  reason := v_reason;
  booking_id := v_b.id;
  guest_email := v_b.guest_email;
  return next;
  return;
end;
$$;

-- release_booking_hold -------------------------------------------------------------------
-- Frees a pending public hold (checkout.session.expired, or Stripe session creation failed).
-- Give a booking id, a session id, or both (both must match). true if a hold was released.
drop function if exists public.release_booking_hold(uuid, text);
create function public.release_booking_hold(p_booking_id uuid default null, p_session_id text default null)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_rows integer;
begin
  if p_booking_id is null and coalesce(btrim(p_session_id), '') = '' then
    return false;
  end if;
  update public.bookings b
     set status = 'expired'
   where b.source = 'public'
     and b.status = 'pending_payment'
     and (p_booking_id is null or b.id = p_booking_id)
     and (coalesce(btrim(p_session_id), '') = '' or b.stripe_checkout_session_id = p_session_id);
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

-- expire_stale_holds -----------------------------------------------------------------------
-- Cron fallback. Marks every pending_payment booking past its hold as expired; also prunes old rate-limit
-- counters. Returns how many holds were expired.
drop function if exists public.expire_stale_holds();
create function public.expire_stale_holds()
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_rows integer;
begin
  update public.bookings b
     set status = 'expired'
   where b.status = 'pending_payment'
     and b.hold_expires_at <= now();
  get diagnostics v_rows = row_count;
  delete from public.rate_limits rl where rl.window_start < now() - interval '2 days';
  return v_rows;
end;
$$;

-- get_booking_for_confirmation ---------------------------------------------------------------
-- Minimal fields for the guest confirmation page. Public (online) bookings only. One row, or none when the
-- id is unknown or p_email is given and does not match. No email, phone, address, account id or Stripe ids.
drop function if exists public.get_booking_for_confirmation(uuid, text);
create function public.get_booking_for_confirmation(p_booking_id uuid, p_email text default null)
returns table (
  booking_id uuid,
  status text,
  property_title text,
  city text,
  state text,
  check_in date,
  check_out date,
  check_in_time time,
  check_out_time time,
  guests integer,
  guest_name text,
  nights integer,
  nightly_rate_cents bigint,
  cleaning_fee_cents bigint,
  tax_cents bigint,
  total_cents bigint,
  hold_expires_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select
    b.id,
    b.status::text,
    p.title,
    p.city,
    p.state,
    b.check_in,
    b.check_out,
    p.check_in_time,
    p.check_out_time,
    b.guest_count::integer,
    b.guest_name,
    (b.check_out - b.check_in)::integer,
    b.nightly_rate_cents,
    b.cleaning_fee_cents,
    b.tax_cents,
    b.total_cents,
    b.hold_expires_at
  from public.bookings b
  join public.properties p on p.id = b.property_id and p.account_id = b.account_id
  where b.id = p_booking_id
    and b.source = 'public'
    and (p_email is null or lower(b.guest_email) = lower(btrim(p_email)))
$$;

-- Grants: service_role ONLY. Supabase default privileges grant EXECUTE to anon/authenticated on new
-- functions, so they are revoked explicitly in addition to PUBLIC.
revoke all on function public.create_public_booking_hold(text, date, date, integer, text, text, text, integer, text) from public, anon, authenticated;
revoke all on function public.attach_checkout_session(uuid, text) from public, anon, authenticated;
revoke all on function public.confirm_booking_payment(text, text, text, bigint, text, uuid) from public, anon, authenticated;
revoke all on function public.release_booking_hold(uuid, text) from public, anon, authenticated;
revoke all on function public.expire_stale_holds() from public, anon, authenticated;
revoke all on function public.get_booking_for_confirmation(uuid, text) from public, anon, authenticated;
grant execute on function public.create_public_booking_hold(text, date, date, integer, text, text, text, integer, text) to service_role;
grant execute on function public.attach_checkout_session(uuid, text) to service_role;
grant execute on function public.confirm_booking_payment(text, text, text, bigint, text, uuid) to service_role;
grant execute on function public.release_booking_hold(uuid, text) to service_role;
grant execute on function public.expire_stale_holds() to service_role;
grant execute on function public.get_booking_for_confirmation(uuid, text) to service_role;
