-- Refund rules are fixed at booking time, and acceptance of the terms is recorded.
-- Paste the whole file into the Supabase SQL Editor; safe to re-run (idempotent).
-- Depends on 5b (create_public_booking_hold) and 5c (property_booking_settings, compute_refund_cents,
-- claim_due_emails). If 5c is ever pasted again, paste this file again afterwards.
--
-- bookings.policy_full_refund_days / policy_partial_refund_days / policy_partial_refund_percent
--   Copy of the property's cancellation rules when the booking was created (7 / 2 / 50 without a settings
--   row). Set by trigger only: values supplied by the caller are ignored, and they never change afterwards,
--   including when the booking is moved to another property (the rules agreed at booking stay).
-- bookings.terms_accepted_at
--   Set by the same trigger for bookings made by create_public_booking_hold (the checkout action refuses
--   unless the guest ticked the box); null for everything else. Never taken from the caller, never changed.
-- Bookings that existed before this file get the property's CURRENT rules and a null terms_accepted_at.

-- 1. Columns -------------------------------------------------------------------------------------------------
alter table public.bookings
  add column if not exists policy_full_refund_days integer,
  add column if not exists policy_partial_refund_days integer,
  add column if not exists policy_partial_refund_percent integer,
  add column if not exists terms_accepted_at timestamptz;

-- 2. Trigger (created before the backfill so no booking can slip in without a snapshot) ----------------------
-- 'system:public_checkout' is the created_by marker written by create_public_booking_hold. The role check
-- stops a signed-in user or visitor from imitating it with a direct insert.
create or replace function private.booking_policy_snapshot()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.policy_full_refund_days := old.policy_full_refund_days;
    new.policy_partial_refund_days := old.policy_partial_refund_days;
    new.policy_partial_refund_percent := old.policy_partial_refund_percent;
    new.terms_accepted_at := old.terms_accepted_at;
    return new;
  end if;

  select s.full_refund_days, s.partial_refund_days, s.partial_refund_percent
    into new.policy_full_refund_days, new.policy_partial_refund_days, new.policy_partial_refund_percent
  from public.property_booking_settings s
  where s.property_id = new.property_id and s.account_id = new.account_id;
  new.policy_full_refund_days := coalesce(new.policy_full_refund_days, 7);
  new.policy_partial_refund_days := coalesce(new.policy_partial_refund_days, 2);
  new.policy_partial_refund_percent := coalesce(new.policy_partial_refund_percent, 50);

  new.terms_accepted_at := case
    when new.source = 'public' and new.created_by = 'system:public_checkout'
         and coalesce(current_setting('role', true), '') not in ('anon', 'authenticated')
    then now() end;
  return new;
end;
$$;
revoke all on function private.booking_policy_snapshot() from public, anon, authenticated;

drop trigger if exists booking_policy_snapshot on public.bookings;
create trigger booking_policy_snapshot before insert or update on public.bookings
  for each row execute function private.booking_policy_snapshot();

-- 3. Backfill existing bookings ------------------------------------------------------------------------------
-- All of our triggers on bookings are off for this one update, so it writes no audit rows, keeps updated_at
-- (which also times the confirmation email) and cannot be refused by the property-type check. A DO block is
-- one transaction: if anything fails, the triggers are back on.
do $$
begin
  if exists (select 1 from public.bookings where policy_full_refund_days is null) then
    alter table public.bookings disable trigger user;
    update public.bookings b
       set (policy_full_refund_days, policy_partial_refund_days, policy_partial_refund_percent) = (
         select coalesce(max(s.full_refund_days), 7),
                coalesce(max(s.partial_refund_days), 2),
                coalesce(max(s.partial_refund_percent), 50)
         from public.property_booking_settings s
         where s.property_id = b.property_id and s.account_id = b.account_id)
     where b.policy_full_refund_days is null;
    alter table public.bookings enable trigger user;
  end if;
end $$;

alter table public.bookings
  alter column policy_full_refund_days set not null,
  alter column policy_partial_refund_days set not null,
  alter column policy_partial_refund_percent set not null;

-- 4. compute_refund_cents: same as 5c, but the rules come from the booking -----------------------------------
create or replace function public.compute_refund_cents(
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
  select b.check_in, b.policy_full_refund_days, b.policy_partial_refund_days, b.policy_partial_refund_percent
    into v_check_in, v_full, v_partial, v_pct
  from public.bookings b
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

-- 5. claim_due_emails: same as 5c except the last three columns (policy text) come from the booking --------
create or replace function public.claim_due_emails(p_limit integer default 25, p_now timestamptz default now())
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
    b.policy_full_refund_days,
    b.policy_partial_refund_days,
    b.policy_partial_refund_percent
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

-- Both stay service_role only (create or replace keeps the grants; restated to be safe).
revoke all on function public.compute_refund_cents(uuid, date) from public, anon, authenticated;
revoke all on function public.claim_due_emails(integer, timestamptz) from public, anon, authenticated;
grant execute on function public.compute_refund_cents(uuid, date) to service_role;
grant execute on function public.claim_due_emails(integer, timestamptz) to service_role;
