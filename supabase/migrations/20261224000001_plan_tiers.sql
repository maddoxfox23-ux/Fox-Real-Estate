-- Paid plan tiers (Starter / Pro / Portfolio). Safe to re-run (idempotent).
-- Paste the whole file into the Supabase SQL Editor (one run, one transaction).
-- Depends on 20261207000001 ... 20261223000001.
-- NOTE: this file replaces public.accept_invite (from 20261208000001) and private.due_email_candidates (from
-- 20261215000001). If either of those files is ever pasted again, paste this file again afterwards.
--
-- LIMITS            properties   users (members + pending unexpired invites)
--   starter             2          1
--   pro                15          3
--   portfolio       unlimited   unlimited
-- FEATURES          starter: no published listings, no scheduled guest emails (pre-arrival, check-in, thank-you).
--                   portfolio only: create/edit custom roles, custom fields, form layouts.
-- Nothing existing is deleted or hidden; only new additions are refused. One exception, by design: an account that
-- drops to starter has its listings unpublished.
--
-- ERRORS: every refusal has a message starting 'PLAN_LIMIT: ' and one of these SQLSTATEs:
--   PL001 properties   PL002 users   PL003 publish listing   PL004 custom roles   PL005 custom fields   PL006 form layouts
--
-- All gates are AFTER triggers on purpose: row level security is checked first, so someone outside the account gets the
-- usual 42501 and learns nothing about its plan; and ON CONFLICT DO NOTHING never trips a limit.

-- 1. Table, with a ONE-TIME backfill -----------------------------------------------------------------------------------
-- The backfill runs only when the table is first created: re-pasting this file must not upgrade newer accounts.
do $$
begin
  if to_regclass('public.account_subscriptions') is null then
    create table public.account_subscriptions (
      account_id uuid primary key references public.accounts (id) on delete cascade,
      plan text not null default 'starter' check (plan in ('starter', 'pro', 'portfolio')),
      billing_interval text check (billing_interval in ('month', 'year')),
      status text not null default 'active',
      stripe_customer_id text unique,
      stripe_subscription_id text unique,
      current_period_end timestamptz,
      cancel_at_period_end boolean not null default false,
      comped boolean not null default false,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );

    insert into public.account_subscriptions (account_id, plan, status, comped)
    select a.id, 'portfolio', 'active', true from public.accounts a;
  end if;
end $$;
alter table public.account_subscriptions enable row level security;

drop trigger if exists set_updated_at on public.account_subscriptions;
create trigger set_updated_at before update on public.account_subscriptions
  for each row execute function private.set_updated_at();

-- Members read; only the service role (Stripe checkout/webhook server code) writes.
revoke all on public.account_subscriptions from public, anon, authenticated;
grant select on public.account_subscriptions to authenticated;
grant select, insert, update, delete on public.account_subscriptions to service_role;

drop policy if exists account_subscriptions_select on public.account_subscriptions;
create policy account_subscriptions_select on public.account_subscriptions for select to authenticated
  using (account_id in (select private.user_account_ids()));
drop policy if exists account_subscriptions_insert on public.account_subscriptions;
create policy account_subscriptions_insert on public.account_subscriptions for insert to authenticated
  with check (false);
drop policy if exists account_subscriptions_update on public.account_subscriptions;
create policy account_subscriptions_update on public.account_subscriptions for update to authenticated
  using (false);
drop policy if exists account_subscriptions_delete on public.account_subscriptions;
create policy account_subscriptions_delete on public.account_subscriptions for delete to authenticated
  using (false);

-- 2. Effective plan ----------------------------------------------------------------------------------------------------
create or replace function private.effective_plan(p_account_id uuid)
returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select case when s.comped or s.status in ('active', 'trialing', 'past_due') then s.plan else 'starter' end
       from public.account_subscriptions s
      where s.account_id = p_account_id),
    'starter')
$$;
revoke all on function private.effective_plan(uuid) from public, anon, authenticated;

-- 3. Limits ------------------------------------------------------------------------------------------------------------
-- The advisory lock makes concurrent additions to one account wait for each other; the count that follows then sees
-- what the other transaction committed.
create or replace function private.plan_limit_properties()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_plan text;
  v_max integer;
begin
  if tg_op = 'UPDATE' and new.account_id = old.account_id then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('plan_limit:' || new.account_id::text, 0));
  v_plan := private.effective_plan(new.account_id);
  v_max := case v_plan when 'starter' then 2 when 'pro' then 15 end;
  if v_max is not null
     and (select count(*) from public.properties p where p.account_id = new.account_id) > v_max then
    raise exception 'PLAN_LIMIT: The % plan allows up to % properties. Upgrade your plan to add more.',
      initcap(v_plan), v_max using errcode = 'PL001';
  end if;
  return null;
end;
$$;
revoke all on function private.plan_limit_properties() from public, anon, authenticated;

drop trigger if exists plan_limit on public.properties;
create trigger plan_limit after insert or update of account_id on public.properties
  for each row execute function private.plan_limit_properties();

-- Shared by accounts_memberships and account_invites.
create or replace function private.plan_limit_users()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_plan text;
  v_max integer;
  v_users bigint;
begin
  if tg_table_name = 'account_invites' then
    -- Only an invite that newly takes up a seat is checked.
    if new.status <> 'pending' or new.expires_at <= now() then
      return null;
    end if;
    if tg_op = 'UPDATE' then
      if old.status = 'pending' and old.expires_at > now() and old.account_id = new.account_id then
        return null;
      end if;
    end if;
  elsif tg_op = 'UPDATE' then
    if new.account_id = old.account_id then
      return null;
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('plan_limit:' || new.account_id::text, 0));
  v_plan := private.effective_plan(new.account_id);
  v_max := case v_plan when 'starter' then 1 when 'pro' then 3 end;
  if v_max is null then
    return null;
  end if;
  select (select count(*) from public.accounts_memberships m where m.account_id = new.account_id)
       + (select count(*) from public.account_invites i
           where i.account_id = new.account_id and i.status = 'pending' and i.expires_at > now())
    into v_users;
  if v_users > v_max then
    raise exception 'PLAN_LIMIT: The % plan allows up to % %, counting pending invites. Upgrade your plan to add more people.',
      initcap(v_plan), v_max, case when v_max = 1 then 'user' else 'users' end using errcode = 'PL002';
  end if;
  return null;
end;
$$;
revoke all on function private.plan_limit_users() from public, anon, authenticated;

drop trigger if exists plan_limit on public.accounts_memberships;
create trigger plan_limit after insert or update of account_id on public.accounts_memberships
  for each row execute function private.plan_limit_users();
drop trigger if exists plan_limit on public.account_invites;
create trigger plan_limit after insert or update of status, expires_at, account_id on public.account_invites
  for each row execute function private.plan_limit_users();

-- accept_invite: identical to 20261208000001 except the invite is marked accepted BEFORE the membership is added, so
-- the same person is not counted twice (once as a pending invite, once as a member).
create or replace function public.accept_invite(p_token uuid)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.jwt() ->> 'sub');
  v_invite public.account_invites%rowtype;
  v_email text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into v_invite
  from public.account_invites
  where token = p_token
  for update;

  if not found then
    raise exception 'invite_not_found' using errcode = 'P0002';
  end if;

  if v_invite.status in ('revoked', 'accepted') then
    raise exception 'invite_not_valid' using errcode = 'IV003';
  end if;

  if v_invite.expires_at <= now() then
    raise exception 'invite_expired' using errcode = 'IV002';
  end if;

  v_email := nullif(lower(trim((select auth.jwt() ->> 'email'))), '');
  if v_email is null then
    select nullif(lower(trim(u.email)), '') into v_email
    from public.users u
    where u.id = v_uid;
  end if;

  if v_email is null then
    raise exception 'caller_email_unknown' using errcode = 'IV004';
  end if;

  if v_email <> v_invite.email then
    raise exception 'invite_email_mismatch' using errcode = 'IV001';
  end if;

  update public.account_invites
  set status = 'accepted', accepted_by = v_uid, accepted_at = now()
  where id = v_invite.id;

  insert into public.accounts_memberships (account_id, user_id, role)
  values (v_invite.account_id, v_uid, v_invite.role)
  on conflict (account_id, user_id) do nothing;

  return v_invite.account_id;
end;
$$;
revoke all on function public.accept_invite(uuid) from public, anon;
grant execute on function public.accept_invite(uuid) to authenticated;

-- 4. Feature gates -----------------------------------------------------------------------------------------------------
create or replace function private.plan_gate_publish()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not new.is_published then
    return null;
  end if;
  if tg_op = 'UPDATE' then
    if old.is_published and old.account_id = new.account_id then
      return null;
    end if;
  end if;
  if private.effective_plan(new.account_id) = 'starter' then
    raise exception 'PLAN_LIMIT: Public listings and direct booking need the Pro or Portfolio plan.'
      using errcode = 'PL003';
  end if;
  return null;
end;
$$;
revoke all on function private.plan_gate_publish() from public, anon, authenticated;

drop trigger if exists plan_gate_publish on public.properties;
create trigger plan_gate_publish after insert or update of is_published, account_id on public.properties
  for each row execute function private.plan_gate_publish();

-- Portfolio only. Deleting is always allowed. System roles (and their permissions) are not affected.
create or replace function private.plan_gate_portfolio()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if private.effective_plan(new.account_id) = 'portfolio' then
    return null;
  end if;

  if tg_table_name = 'account_roles' then
    if new.is_system then
      return null;
    end if;
    raise exception 'PLAN_LIMIT: Custom roles need the Portfolio plan.' using errcode = 'PL004';
  elsif tg_table_name = 'role_permissions' then
    if exists (select 1 from public.account_roles r where r.id = new.role_id and r.is_system) then
      return null;
    end if;
    raise exception 'PLAN_LIMIT: Custom roles need the Portfolio plan.' using errcode = 'PL004';
  elsif tg_table_name = 'custom_field_defs' then
    -- Archiving only is allowed, so a downgraded account can still retire a (possibly required) field.
    if tg_op = 'UPDATE' then
      if old.archived_at is null and new.archived_at is not null
         and (to_jsonb(new) - 'archived_at' - 'updated_at' - 'updated_by')
           = (to_jsonb(old) - 'archived_at' - 'updated_at' - 'updated_by') then
        return null;
      end if;
    end if;
    raise exception 'PLAN_LIMIT: Custom fields need the Portfolio plan.' using errcode = 'PL005';
  end if;
  raise exception 'PLAN_LIMIT: Custom form layouts need the Portfolio plan.' using errcode = 'PL006';
end;
$$;
revoke all on function private.plan_gate_portfolio() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['account_roles', 'role_permissions', 'custom_field_defs', 'form_layouts']
  loop
    execute format('drop trigger if exists plan_gate on public.%I', t);
    execute format(
      'create trigger plan_gate after insert or update on public.%I for each row execute function private.plan_gate_portfolio()', t);
  end loop;
end $$;

-- 5. Downgrade: unpublish listings -------------------------------------------------------------------------------------
create or replace function private.subscription_unpublish()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_account uuid;
begin
  if tg_op = 'DELETE' then
    v_account := old.account_id;
  else
    v_account := new.account_id;
  end if;
  -- The account itself is being deleted (cascade): nothing to do.
  if not exists (select 1 from public.accounts a where a.id = v_account) then
    return null;
  end if;
  if private.effective_plan(v_account) = 'starter' then
    update public.properties set is_published = false where account_id = v_account and is_published;
  end if;
  return null;
end;
$$;
revoke all on function private.subscription_unpublish() from public, anon, authenticated;

drop trigger if exists subscription_unpublish on public.account_subscriptions;
create trigger subscription_unpublish after insert or update or delete on public.account_subscriptions
  for each row execute function private.subscription_unpublish();

-- 6. Scheduled guest emails ----------------------------------------------------------------------------------------------
-- Same as 20261215000001 except pre_arrival, checkin_instructions and thank_you are skipped for starter accounts.
-- Confirmation, cancellation and the owner's new-booking notice are always due.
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
      private.effective_plan(b.account_id) <> 'starter' as scheduled_on,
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
    where x.status = 'confirmed' and x.scheduled_on and x.pre_on
      and x.pre_due <= p_now and x.pre_due >= x.created_at and p_now < x.checkin_start
    union all
    select x.bid, 'checkin_instructions', x.instr_due
    from base x
    where x.status = 'confirmed' and x.scheduled_on and x.instr_on
      and x.instr_due <= p_now and p_now < x.checkout_start
    union all
    select x.bid, 'thank_you', x.ty_due
    from base x
    where x.status = 'confirmed' and x.scheduled_on and x.ty_on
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
