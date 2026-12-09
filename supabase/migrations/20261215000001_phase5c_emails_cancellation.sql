-- Phase 5c: guest emails, cancellation/refund rules, guest-data retention.
-- Safe to re-run (idempotent). No new extension, no outbound HTTP from the database: the app sends mail
-- through Resend and calls the service-role functions below. Money is integer cents.
--
-- New tables (all RLS on):
--   property_booking_settings  one row per property: timezone, check-in text, email toggles/timing,
--                              template overrides, cancellation policy. Members of the account read/write.
--   booking_settings           one row per account: owner notification, retention, indexable flag.
--   booking_emails             send log, UNIQUE(booking_id, email_type). Members may only SELECT.
-- Both settings tables get their row automatically (trigger on properties/accounts + backfill below).
--
-- CANCELLATION POLICY RULE (used by compute_refund_cents):
--   The policy applies to the money actually received for the booking (NIGHTLY + CLEANING + TAX, i.e. the
--   booking total as paid; deposits + payments), not to a recomputed price.
--   days_before = check_in - as_of_date.
--     days_before >= full_refund_days                         -> 100% of the amount received
--     partial_refund_days <= days_before < full_refund_days   -> partial_refund_percent % (rounded half up)
--     days_before < partial_refund_days (incl. after check-in)-> 0
--   The result never exceeds what is still refundable (received - already refunded).
--
-- Service-role-only functions (EXECUTE revoked from public, anon, authenticated; granted to service_role):
--   claim_due_emails, mark_email_result, compute_refund_cents, record_booking_refund,
--   get_booking_refund_context, anonymize_old_guest_data
-- All SECURITY DEFINER with empty search_path. Expected failures come back as rows, never exceptions.

-- Helper: IANA timezone check (usable inside CHECK constraints) ------------------------------
create or replace function private.is_valid_timezone(p_tz text)
returns boolean
language sql stable
set search_path = ''
as $$
  select p_tz is not null
     and exists (select 1 from pg_catalog.pg_timezone_names n where n.name = p_tz)
$$;
revoke all on function private.is_valid_timezone(text) from public, anon;
grant execute on function private.is_valid_timezone(text) to authenticated, service_role;

-- bookings: cancelled_at (staff cancel is a plain status update) and anonymized_at ------------------
alter table public.bookings
  add column if not exists cancelled_at timestamptz,
  add column if not exists anonymized_at timestamptz;

-- Stamps cancelled_at when a booking becomes 'cancelled' (keeps an explicit value) and clears it when it
-- is un-cancelled. Cancelling does NOT touch payments: refunds are a separate, explicit step.
create or replace function private.set_booking_cancelled_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'cancelled' then
    new.cancelled_at := coalesce(new.cancelled_at, now());
  else
    new.cancelled_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists booking_set_cancelled_at on public.bookings;
create trigger booking_set_cancelled_at before insert or update on public.bookings
  for each row execute function private.set_booking_cancelled_at();

update public.bookings set cancelled_at = updated_at where status = 'cancelled' and cancelled_at is null;

-- booking_payments: Stripe refund id (idempotency key for refund rows) -----------------------------------
alter table public.booking_payments add column if not exists stripe_refund_id text;
create unique index if not exists booking_payments_stripe_refund_key
  on public.booking_payments (stripe_refund_id) where stripe_refund_id is not null;

-- property_booking_settings -----------------------------------------------------------------------------
create table if not exists public.property_booking_settings (
  property_id uuid primary key,
  account_id uuid not null references public.accounts (id) on delete cascade,
  timezone text not null default 'America/New_York' check (private.is_valid_timezone(timezone)),
  checkin_instructions text check (checkin_instructions is null or char_length(checkin_instructions) <= 4000),
  -- Confirmation (and cancellation) emails are always on.
  pre_arrival_enabled boolean not null default true,
  checkin_instructions_enabled boolean not null default true,
  thank_you_enabled boolean not null default true,
  pre_arrival_days_before integer not null default 7 check (pre_arrival_days_before between 0 and 60),
  pre_arrival_send_hour integer not null default 10 check (pre_arrival_send_hour between 0 and 23),
  checkin_instructions_days_before integer not null default 1 check (checkin_instructions_days_before between 0 and 30),
  checkin_instructions_send_hour integer not null default 10 check (checkin_instructions_send_hour between 0 and 23),
  thank_you_days_after integer not null default 1 check (thank_you_days_after between 0 and 30),
  thank_you_send_hour integer not null default 10 check (thank_you_send_hour between 0 and 23),
  confirmation_template text check (confirmation_template is null or char_length(confirmation_template) <= 4000),
  pre_arrival_template text check (pre_arrival_template is null or char_length(pre_arrival_template) <= 4000),
  checkin_instructions_template text check (checkin_instructions_template is null or char_length(checkin_instructions_template) <= 4000),
  thank_you_template text check (thank_you_template is null or char_length(thank_you_template) <= 4000),
  cancellation_template text check (cancellation_template is null or char_length(cancellation_template) <= 4000),
  -- Cancellation policy (see rule at the top of this file).
  full_refund_days integer not null default 7 check (full_refund_days between 0 and 365),
  partial_refund_days integer not null default 2 check (partial_refund_days >= 0),
  partial_refund_percent integer not null default 50 check (partial_refund_percent between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint property_booking_settings_property_fkey foreign key (property_id, account_id)
    references public.properties (id, account_id) on delete cascade,
  constraint property_booking_settings_partial_le_full check (partial_refund_days <= full_refund_days)
);
alter table public.property_booking_settings enable row level security;
create index if not exists property_booking_settings_account_idx on public.property_booking_settings (account_id);

drop trigger if exists set_updated_at on public.property_booking_settings;
create trigger set_updated_at before update on public.property_booking_settings
  for each row execute function private.set_updated_at();

revoke all on public.property_booking_settings from public, anon, authenticated;
grant select, insert, update on public.property_booking_settings to authenticated;

drop policy if exists property_booking_settings_select on public.property_booking_settings;
create policy property_booking_settings_select on public.property_booking_settings for select to authenticated
  using (account_id in (select private.user_account_ids()));
drop policy if exists property_booking_settings_insert on public.property_booking_settings;
create policy property_booking_settings_insert on public.property_booking_settings for insert to authenticated
  with check (account_id in (select private.user_account_ids()));
drop policy if exists property_booking_settings_update on public.property_booking_settings;
create policy property_booking_settings_update on public.property_booking_settings for update to authenticated
  using (account_id in (select private.user_account_ids()))
  with check (account_id in (select private.user_account_ids()));
drop policy if exists property_booking_settings_delete on public.property_booking_settings;
create policy property_booking_settings_delete on public.property_booking_settings for delete to authenticated
  using (false);

-- booking_settings (per account) ----------------------------------------------------------------------------
create table if not exists public.booking_settings (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  notify_owner_on_booking boolean not null default true,
  owner_notification_email text check (
    owner_notification_email is null
    or (char_length(owner_notification_email) <= 254 and owner_notification_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
  ),
  guest_data_retention_months integer not null default 24 check (guest_data_retention_months >= 1),
  stays_indexable boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.booking_settings enable row level security;

drop trigger if exists set_updated_at on public.booking_settings;
create trigger set_updated_at before update on public.booking_settings
  for each row execute function private.set_updated_at();

revoke all on public.booking_settings from public, anon, authenticated;
grant select, insert, update on public.booking_settings to authenticated;

drop policy if exists booking_settings_select on public.booking_settings;
create policy booking_settings_select on public.booking_settings for select to authenticated
  using (account_id in (select private.user_account_ids()));
drop policy if exists booking_settings_insert on public.booking_settings;
create policy booking_settings_insert on public.booking_settings for insert to authenticated
  with check (account_id in (select private.user_account_ids()));
drop policy if exists booking_settings_update on public.booking_settings;
create policy booking_settings_update on public.booking_settings for update to authenticated
  using (account_id in (select private.user_account_ids()))
  with check (account_id in (select private.user_account_ids()));
drop policy if exists booking_settings_delete on public.booking_settings;
create policy booking_settings_delete on public.booking_settings for delete to authenticated
  using (false);

-- Auto-create the default rows (new properties / accounts) and backfill existing ones ----------------------
create or replace function private.create_default_property_booking_settings()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.property_booking_settings (property_id, account_id)
  values (new.id, new.account_id)
  on conflict (property_id) do nothing;
  return new;
end;
$$;
revoke all on function private.create_default_property_booking_settings() from public, anon, authenticated;

create or replace function private.create_default_booking_settings()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.booking_settings (account_id) values (new.id)
  on conflict (account_id) do nothing;
  return new;
end;
$$;
revoke all on function private.create_default_booking_settings() from public, anon, authenticated;

drop trigger if exists create_default_booking_settings on public.properties;
create trigger create_default_booking_settings after insert on public.properties
  for each row execute function private.create_default_property_booking_settings();
drop trigger if exists create_default_booking_settings on public.accounts;
create trigger create_default_booking_settings after insert on public.accounts
  for each row execute function private.create_default_booking_settings();

insert into public.property_booking_settings (property_id, account_id)
select p.id, p.account_id from public.properties p
on conflict (property_id) do nothing;
insert into public.booking_settings (account_id)
select a.id from public.accounts a
on conflict (account_id) do nothing;

-- booking_emails: send log ---------------------------------------------------------------------------------------
create table if not exists public.booking_emails (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  booking_id uuid not null,
  email_type text not null check (email_type in (
    'confirmation', 'pre_arrival', 'checkin_instructions', 'thank_you', 'owner_new_booking', 'cancellation'
  )),
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 1 check (attempts >= 0),
  claimed_at timestamptz not null default now(),
  sent_at timestamptz,
  provider_id text check (provider_id is null or char_length(provider_id) <= 200),
  last_error text check (last_error is null or char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint booking_emails_booking_fkey foreign key (booking_id, account_id)
    references public.bookings (id, account_id) on delete cascade,
  constraint booking_emails_booking_type_key unique (booking_id, email_type)
);
alter table public.booking_emails enable row level security;
create index if not exists booking_emails_account_idx on public.booking_emails (account_id);
create index if not exists booking_emails_retry_idx on public.booking_emails (claimed_at)
  where status in ('sending', 'failed');

drop trigger if exists set_updated_at on public.booking_emails;
create trigger set_updated_at before update on public.booking_emails
  for each row execute function private.set_updated_at();

-- Staff may only read. Writes happen through the definer functions (service role).
revoke all on public.booking_emails from public, anon, authenticated;
grant select on public.booking_emails to authenticated;

drop policy if exists booking_emails_select on public.booking_emails;
create policy booking_emails_select on public.booking_emails for select to authenticated
  using (account_id in (select private.user_account_ids()));
drop policy if exists booking_emails_insert on public.booking_emails;
create policy booking_emails_insert on public.booking_emails for insert to authenticated
  with check (false);
drop policy if exists booking_emails_update on public.booking_emails;
create policy booking_emails_update on public.booking_emails for update to authenticated
  using (false) with check (false);
drop policy if exists booking_emails_delete on public.booking_emails;
create policy booking_emails_delete on public.booking_emails for delete to authenticated
  using (false);

-- private.due_email_candidates ------------------------------------------------------------------------------------
-- Every (booking, email type) that is due at p_now and has no log row yet. Only online (source 'public')
-- bookings with a guest email that has not been anonymized. Defaults mirror the table defaults.
-- Rules:
--   confirmation / owner_new_booking : status confirmed, until the local check-out day. owner needs the account
--       toggle on and an address (owner_notification_email, else the account creator's email).
--   pre_arrival  : N days before check-in at the send hour (property local time); not before the booking existed
--       (a late booking never gets a stale reminder); not after check-in starts.
--   checkin_instructions : same, but still sent late (until check-out starts).
--   thank_you    : N days after check-out at the send hour; dropped 14 days after its due time.
--   cancellation : booking cancelled in the last 7 days that had a payment, once a refund row exists or 10 minutes
--       passed since cancelling (time for the backend to refund first).
create or replace function private.due_email_candidates(p_now timestamptz)
returns table (booking_id uuid, email_type text, due_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  with base as (
    select
      b.id as bid,
      b.status::text as status,
      b.created_at,
      b.updated_at,
      b.check_in,
      b.check_out,
      b.cancelled_at,
      coalesce(s.timezone, 'America/New_York') as tz,
      coalesce(s.pre_arrival_enabled, true) as pre_on,
      coalesce(s.checkin_instructions_enabled, true) as instr_on,
      coalesce(s.thank_you_enabled, true) as ty_on,
      coalesce(a.notify_owner_on_booking, true) as owner_on,
      coalesce(nullif(btrim(a.owner_notification_email), ''), nullif(btrim(u.email), '')) as owner_email,
      (((b.check_in - coalesce(s.pre_arrival_days_before, 7))::timestamp
         + make_interval(hours => coalesce(s.pre_arrival_send_hour, 10)))
        at time zone coalesce(s.timezone, 'America/New_York')) as pre_due,
      (((b.check_in - coalesce(s.checkin_instructions_days_before, 1))::timestamp
         + make_interval(hours => coalesce(s.checkin_instructions_send_hour, 10)))
        at time zone coalesce(s.timezone, 'America/New_York')) as instr_due,
      (((b.check_out + coalesce(s.thank_you_days_after, 1))::timestamp
         + make_interval(hours => coalesce(s.thank_you_send_hour, 10)))
        at time zone coalesce(s.timezone, 'America/New_York')) as ty_due,
      (b.check_in::timestamp at time zone coalesce(s.timezone, 'America/New_York')) as checkin_start,
      (b.check_out::timestamp at time zone coalesce(s.timezone, 'America/New_York')) as checkout_start,
      exists (select 1 from public.booking_payments bp
              where bp.booking_id = b.id and bp.kind = 'payment') as had_payment,
      exists (select 1 from public.booking_payments bp
              where bp.booking_id = b.id and bp.kind = 'refund') as has_refund
    from public.bookings b
    left join public.property_booking_settings s on s.property_id = b.property_id and s.account_id = b.account_id
    left join public.booking_settings a on a.account_id = b.account_id
    left join public.accounts ac on ac.id = b.account_id
    left join public.users u on u.id = ac.created_by
    where b.source = 'public'
      and nullif(btrim(coalesce(b.guest_email, '')), '') is not null
      and b.anonymized_at is null
  ),
  due as (
    select x.bid, 'confirmation'::text as etype, x.updated_at as due_at
    from base x
    where x.status = 'confirmed' and p_now < x.checkout_start + interval '1 day'
    union all
    select x.bid, 'owner_new_booking', x.updated_at
    from base x
    where x.status = 'confirmed' and p_now < x.checkout_start + interval '1 day'
      and x.owner_on and x.owner_email is not null
    union all
    select x.bid, 'pre_arrival', x.pre_due
    from base x
    where x.status = 'confirmed' and x.pre_on
      and x.pre_due <= p_now and x.pre_due >= x.created_at and p_now < x.checkin_start
    union all
    select x.bid, 'checkin_instructions', x.instr_due
    from base x
    where x.status = 'confirmed' and x.instr_on
      and x.instr_due <= p_now and p_now < x.checkout_start
    union all
    select x.bid, 'thank_you', x.ty_due
    from base x
    where x.status = 'confirmed' and x.ty_on
      and x.ty_due <= p_now and p_now < x.ty_due + interval '14 days'
    union all
    select x.bid, 'cancellation', x.cancelled_at
    from base x
    where x.status = 'cancelled' and x.cancelled_at is not null and x.had_payment
      and x.cancelled_at <= p_now and x.cancelled_at >= p_now - interval '7 days'
      and (x.has_refund or x.cancelled_at <= p_now - interval '10 minutes')
  )
  select d.bid, d.etype, d.due_at
  from due d
  where not exists (
    select 1 from public.booking_emails e where e.booking_id = d.bid and e.email_type = d.etype
  )
$$;
revoke all on function private.due_email_candidates(timestamptz) from public, anon, authenticated;

-- claim_due_emails ---------------------------------------------------------------------------------------------------
-- Atomically claims up to p_limit emails and returns what is needed to render and send each.
--  1. Retries first: log rows 'sending' (crashed sender) or 'failed' whose claimed_at is older than 15 minutes and
--     attempts < 5, if the booking is still deliverable (FOR UPDATE SKIP LOCKED, attempts + 1).
--  2. Then new due emails (private.due_email_candidates) are inserted as 'sending' with attempts 1;
--     ON CONFLICT DO NOTHING on UNIQUE(booking_id, email_type) means two concurrent callers never both get one.
-- p_now is only for testing the due-time logic; the staleness window always uses the real clock.
-- to_email is the address to send TO (guest for guest types, owner for owner_new_booking).
-- template_text is the owner's override for this email type (null = use the built-in text).
drop function if exists public.claim_due_emails(integer, timestamptz);
create function public.claim_due_emails(p_limit integer default 25, p_now timestamptz default now())
returns table (
  email_id uuid,
  booking_id uuid,
  email_type text,
  attempts integer,
  to_email text,
  guest_name text,
  guest_first_name text,
  guest_email text,
  property_title text,
  address_line1 text,
  address_line2 text,
  city text,
  state text,
  postal_code text,
  timezone text,
  check_in date,
  check_out date,
  check_in_time time,
  check_out_time time,
  nights integer,
  guests integer,
  nightly_rate_cents bigint,
  cleaning_fee_cents bigint,
  tax_cents bigint,
  total_cents bigint,
  paid_cents bigint,
  refunded_cents bigint,
  checkin_instructions text,
  template_text text,
  full_refund_days integer,
  partial_refund_days integer,
  partial_refund_percent integer
)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 200));
  v_now timestamptz := coalesce(p_now, now());
  v_ids uuid[] := '{}';
  v_types text[] := '{}';
  v_new_ids uuid[];
  v_new_types text[];
begin
  -- 1. retries
  with pick as (
    select e.id
    from public.booking_emails e
    join public.bookings b on b.id = e.booking_id and b.account_id = e.account_id
    where e.status in ('sending', 'failed')
      and e.attempts < 5
      and e.claimed_at < now() - interval '15 minutes'
      and b.source = 'public'
      and b.anonymized_at is null
      and nullif(btrim(coalesce(b.guest_email, '')), '') is not null
      and ((e.email_type = 'cancellation' and b.status = 'cancelled')
           or (e.email_type <> 'cancellation' and b.status = 'confirmed'))
    order by e.claimed_at
    limit v_limit
    for update of e skip locked
  ),
  upd as (
    update public.booking_emails e2
       set status = 'sending', attempts = e2.attempts + 1, claimed_at = now()
      from pick
     where e2.id = pick.id
    returning e2.booking_id, e2.email_type
  )
  select coalesce(array_agg(upd.booking_id), '{}'), coalesce(array_agg(upd.email_type), '{}')
    into v_ids, v_types
  from upd;

  -- 2. new due emails
  if cardinality(v_ids) < v_limit then
    with cand as (
      select c.booking_id, c.email_type
      from private.due_email_candidates(v_now) c
      order by c.due_at, c.booking_id, c.email_type
      limit v_limit - cardinality(v_ids)
    ),
    ins as (
      insert into public.booking_emails as be (account_id, booking_id, email_type, status, attempts, claimed_at)
      select b.account_id, cand.booking_id, cand.email_type, 'sending', 1, now()
      from cand
      join public.bookings b on b.id = cand.booking_id
      on conflict (booking_id, email_type) do nothing
      returning be.booking_id, be.email_type
    )
    select coalesce(array_agg(ins.booking_id), '{}'), coalesce(array_agg(ins.email_type), '{}')
      into v_new_ids, v_new_types
    from ins;
    v_ids := v_ids || v_new_ids;
    v_types := v_types || v_new_types;
  end if;

  if cardinality(v_ids) = 0 then
    return;
  end if;

  return query
  select
    e.id,
    b.id,
    c.email_type,
    e.attempts,
    case when c.email_type = 'owner_new_booking'
         then coalesce(nullif(btrim(a.owner_notification_email), ''), nullif(btrim(u.email), ''))
         else b.guest_email end,
    b.guest_name,
    split_part(btrim(b.guest_name), ' ', 1),
    b.guest_email,
    p.title,
    p.address_line1,
    p.address_line2,
    p.city,
    p.state,
    p.postal_code,
    coalesce(s.timezone, 'America/New_York'),
    b.check_in,
    b.check_out,
    p.check_in_time,
    p.check_out_time,
    (b.check_out - b.check_in)::integer,
    b.guest_count::integer,
    b.nightly_rate_cents::bigint,
    b.cleaning_fee_cents::bigint,
    b.tax_cents::bigint,
    b.total_cents::bigint,
    pay.received,
    pay.refunded,
    s.checkin_instructions,
    case c.email_type
      when 'confirmation' then s.confirmation_template
      when 'pre_arrival' then s.pre_arrival_template
      when 'checkin_instructions' then s.checkin_instructions_template
      when 'thank_you' then s.thank_you_template
      when 'cancellation' then s.cancellation_template
      else null end,
    coalesce(s.full_refund_days, 7),
    coalesce(s.partial_refund_days, 2),
    coalesce(s.partial_refund_percent, 50)
  from unnest(v_ids, v_types) as c(booking_id, email_type)
  join public.booking_emails e on e.booking_id = c.booking_id and e.email_type = c.email_type
  join public.bookings b on b.id = e.booking_id and b.account_id = e.account_id
  join public.properties p on p.id = b.property_id and p.account_id = b.account_id
  left join public.property_booking_settings s on s.property_id = b.property_id and s.account_id = b.account_id
  left join public.booking_settings a on a.account_id = b.account_id
  left join public.accounts ac on ac.id = b.account_id
  left join public.users u on u.id = ac.created_by
  cross join lateral (
    select
      coalesce(sum(bp.amount_cents) filter (where bp.kind in ('deposit', 'payment')), 0)::bigint as received,
      coalesce(sum(bp.amount_cents) filter (where bp.kind = 'refund'), 0)::bigint as refunded
    from public.booking_payments bp
    where bp.booking_id = b.id
  ) pay
  order by b.check_in, c.email_type;
end;
$$;

-- mark_email_result ---------------------------------------------------------------------------------------------------
-- Records the outcome of a send. p_ok true -> sent (stores provider id), false -> failed (stores short error),
-- null -> skipped (p_error = reason). Only a row currently 'sending' changes. Returns true if a row changed.
drop function if exists public.mark_email_result(uuid, text, boolean, text, text);
create function public.mark_email_result(
  p_booking_id uuid,
  p_email_type text,
  p_ok boolean,
  p_provider_id text default null,
  p_error text default null
)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_rows integer;
begin
  if p_booking_id is null or p_email_type is null then
    return false;
  end if;
  update public.booking_emails e
     set status = case when p_ok is true then 'sent' when p_ok is false then 'failed' else 'skipped' end,
         sent_at = case when p_ok is true then now() else null end,
         provider_id = case when p_ok is true then left(p_provider_id, 200) else e.provider_id end,
         last_error = case when p_ok is true then null else left(p_error, 500) end
   where e.booking_id = p_booking_id
     and e.email_type = p_email_type
     and e.status = 'sending';
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

-- compute_refund_cents ---------------------------------------------------------------------------------------------------
-- Refund the property's cancellation policy allows if the booking were cancelled on p_as_of (default: today, UTC).
-- Applies to the amount actually received (see rule at the top). Never more than still refundable.
-- Returns 0 for an unknown booking.
drop function if exists public.compute_refund_cents(uuid, date);
create function public.compute_refund_cents(
  p_booking_id uuid,
  p_as_of date default ((now() at time zone 'utc')::date)
)
returns bigint
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_check_in date;
  v_full integer;
  v_partial integer;
  v_pct integer;
  v_received bigint;
  v_refunded bigint;
  v_days integer;
  v_rate integer;
  v_entitled bigint;
begin
  select b.check_in,
         coalesce(s.full_refund_days, 7),
         coalesce(s.partial_refund_days, 2),
         coalesce(s.partial_refund_percent, 50)
    into v_check_in, v_full, v_partial, v_pct
  from public.bookings b
  left join public.property_booking_settings s on s.property_id = b.property_id and s.account_id = b.account_id
  where b.id = p_booking_id;
  if not found then
    return 0;
  end if;

  select coalesce(sum(bp.amount_cents) filter (where bp.kind in ('deposit', 'payment')), 0)::bigint,
         coalesce(sum(bp.amount_cents) filter (where bp.kind = 'refund'), 0)::bigint
    into v_received, v_refunded
  from public.booking_payments bp
  where bp.booking_id = p_booking_id;

  v_days := v_check_in - coalesce(p_as_of, (now() at time zone 'utc')::date);
  v_rate := case
    when v_days >= v_full then 100
    when v_days >= v_partial then v_pct
    else 0 end;
  v_entitled := round(v_received::numeric * v_rate / 100)::bigint;
  return greatest(0, least(v_entitled - v_refunded, v_received - v_refunded));
end;
$$;

-- get_booking_refund_context -----------------------------------------------------------------------------------------------
-- 0 or 1 row. paid_cents is GROSS received (deposits + payments); refundable_cents = paid - refunded (>= 0).
-- stripe_payment_intent_id is the booking's payment intent (falls back to the latest payment row's).
drop function if exists public.get_booking_refund_context(uuid);
create function public.get_booking_refund_context(p_booking_id uuid)
returns table (
  booking_id uuid,
  status text,
  stripe_payment_intent_id text,
  paid_cents bigint,
  refunded_cents bigint,
  refundable_cents bigint,
  check_in date,
  property_timezone text
)
language sql stable security definer
set search_path = ''
as $$
  select
    b.id,
    b.status::text,
    coalesce(
      b.stripe_payment_intent_id,
      (select bp.stripe_payment_intent_id from public.booking_payments bp
       where bp.booking_id = b.id and bp.stripe_payment_intent_id is not null
       order by bp.created_at desc limit 1)
    ),
    pay.received,
    pay.refunded,
    greatest(pay.received - pay.refunded, 0::bigint),
    b.check_in,
    coalesce(s.timezone, 'America/New_York')
  from public.bookings b
  left join public.property_booking_settings s on s.property_id = b.property_id and s.account_id = b.account_id
  cross join lateral (
    select
      coalesce(sum(bp.amount_cents) filter (where bp.kind in ('deposit', 'payment')), 0)::bigint as received,
      coalesce(sum(bp.amount_cents) filter (where bp.kind = 'refund'), 0)::bigint as refunded
    from public.booking_payments bp
    where bp.booking_id = b.id
  ) pay
  where b.id = p_booking_id
$$;

-- record_booking_refund --------------------------------------------------------------------------------------------------------
-- Writes one booking_payments row (kind 'refund', method 'other', created_by 'system:stripe') after Stripe
-- accepted a refund. Idempotent on p_stripe_refund_id. Always returns ONE row:
--   result: recorded | duplicate | invalid_input | not_found | exceeds_refundable
--   booking_id, refunded_cents, refundable_cents (after the call; null for invalid_input / not_found)
-- It does NOT change the booking status (staff cancel does that) and does not enforce the policy amount:
-- the backend passes compute_refund_cents. The amount may never exceed what is still refundable.
-- The cancellation email waits for this row (or 10 minutes) so it can state the refund.
drop function if exists public.record_booking_refund(uuid, bigint, text, text);
create function public.record_booking_refund(
  p_booking_id uuid,
  p_amount_cents bigint,
  p_stripe_refund_id text,
  p_reason text default null
)
returns table (
  result text,
  booking_id uuid,
  refunded_cents bigint,
  refundable_cents bigint
)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_b public.bookings%rowtype;
  v_received bigint;
  v_refunded bigint;
  v_existing uuid;
  v_note text;
begin
  if p_booking_id is null or p_amount_cents is null or p_amount_cents <= 0
     or coalesce(btrim(p_stripe_refund_id), '') = '' or char_length(p_stripe_refund_id) > 200 then
    result := 'invalid_input'; return next; return;
  end if;

  select b.* into v_b from public.bookings b where b.id = p_booking_id for update;
  if not found then
    result := 'not_found'; return next; return;
  end if;

  select coalesce(sum(bp.amount_cents) filter (where bp.kind in ('deposit', 'payment')), 0)::bigint,
         coalesce(sum(bp.amount_cents) filter (where bp.kind = 'refund'), 0)::bigint
    into v_received, v_refunded
  from public.booking_payments bp
  where bp.booking_id = p_booking_id;

  booking_id := p_booking_id;
  refunded_cents := v_refunded;
  refundable_cents := greatest(v_received - v_refunded, 0);

  select bp.booking_id into v_existing
  from public.booking_payments bp
  where bp.stripe_refund_id = p_stripe_refund_id;
  if v_existing is not null then
    result := case when v_existing = p_booking_id then 'duplicate' else 'invalid_input' end;
    return next; return;
  end if;

  if p_amount_cents > v_received - v_refunded then
    result := 'exceeds_refundable'; return next; return;
  end if;

  v_note := left('Refund (Stripe)' || coalesce(': ' || nullif(btrim(p_reason), ''), ''), 200);
  begin
    insert into public.booking_payments (
      account_id, booking_id, amount_cents, paid_on, kind, method, note, created_by,
      stripe_payment_intent_id, stripe_refund_id
    ) values (
      v_b.account_id, v_b.id, p_amount_cents, (now() at time zone 'utc')::date, 'refund', 'other', v_note,
      'system:stripe', v_b.stripe_payment_intent_id, p_stripe_refund_id
    );
  exception when unique_violation then
    result := 'duplicate'; return next; return;
  end;

  refunded_cents := v_refunded + p_amount_cents;
  refundable_cents := greatest(v_received - v_refunded - p_amount_cents, 0);
  result := 'recorded';
  return next;
  return;
end;
$$;

-- anonymize_old_guest_data ----------------------------------------------------------------------------------------------------------
-- Blanks guest_name ('Former guest'), guest_email, guest_phone and notes (free text may hold personal data;
-- staff notes on those old bookings are cleared too) on bookings whose check_out is older than the retention
-- period, stamps anonymized_at, and clears booking_emails.last_error for them (error text can echo addresses).
-- Dates, amounts and payments are kept. p_months = null uses each account's guest_data_retention_months
-- (24 when it has no row); a number overrides it for every account. p_months < 1 does nothing (returns 0).
-- Idempotent: already anonymized bookings are skipped. Returns the number of bookings changed.
drop function if exists public.anonymize_old_guest_data(integer);
create function public.anonymize_old_guest_data(p_months integer default null)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_months is not null and p_months < 1 then
    return 0;
  end if;

  with done as (
    update public.bookings b
       set guest_name = 'Former guest',
           guest_email = null,
           guest_phone = null,
           notes = null,
           anonymized_at = now()
     where b.anonymized_at is null
       and b.check_out < ((now() at time zone 'utc')::date - make_interval(
             months => coalesce(
               p_months,
               (select a.guest_data_retention_months from public.booking_settings a where a.account_id = b.account_id),
               24)))::date
    returning b.id
  ),
  clr as (
    update public.booking_emails e
       set last_error = null
     where e.booking_id in (select done.id from done)
       and e.last_error is not null
    returning e.id
  )
  select count(*)::integer into v_count from done;
  return v_count;
end;
$$;

-- Grants: service_role ONLY -------------------------------------------------------------------------------------------------------------
revoke all on function public.claim_due_emails(integer, timestamptz) from public, anon, authenticated;
revoke all on function public.mark_email_result(uuid, text, boolean, text, text) from public, anon, authenticated;
revoke all on function public.compute_refund_cents(uuid, date) from public, anon, authenticated;
revoke all on function public.get_booking_refund_context(uuid) from public, anon, authenticated;
revoke all on function public.record_booking_refund(uuid, bigint, text, text) from public, anon, authenticated;
revoke all on function public.anonymize_old_guest_data(integer) from public, anon, authenticated;
grant execute on function public.claim_due_emails(integer, timestamptz) to service_role;
grant execute on function public.mark_email_result(uuid, text, boolean, text, text) to service_role;
grant execute on function public.compute_refund_cents(uuid, date) to service_role;
grant execute on function public.get_booking_refund_context(uuid) to service_role;
grant execute on function public.record_booking_refund(uuid, bigint, text, text) to service_role;
grant execute on function public.anonymize_old_guest_data(integer) to service_role;
