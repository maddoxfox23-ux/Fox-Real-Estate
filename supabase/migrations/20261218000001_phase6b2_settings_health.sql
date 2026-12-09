-- Phase 6B-2: settings hub + health page support.
-- Safe to re-run (idempotent, additive). Paste the whole file into the Supabase SQL Editor (one run, one transaction).
-- Depends on 20261217000001_phase6b1_admin_roles_audit.sql. No existing migration is edited.
--
-- WHAT THIS ADDS
--   1. Audit triggers (the existing private.audit_row) on booking_settings, property_booking_settings,
--      rent_payments, booking_payments and the new feature_flags. private.audit_row is replaced (create or replace)
--      with the same behaviour plus per-table redaction and record ids for the new tables.
--   2. public.feature_flags (per account) and public.feature_flag(account, key) helper (invoker, default false).
--   3. public.job_runs (GLOBAL, no client access) and public.record_job_run(...) (service_role only, keeps 200 per job).
--   4. public.admin_system_health(account) for the admin health page.
--
-- PERSONAL DATA / SECRETS IN AUDIT SNAPSHOTS
--   bookings                  guest_name, guest_email, guest_phone, notes removed (unchanged from 6B-1).
--   booking_payments          note removed (free text typed by staff, often a guest name or payer detail).
--                             Stripe ids (payment intent, refund id) are kept: identifiers, not secrets.
--   property_booking_settings checkin_instructions removed (may contain door or lockbox codes).
--                             Email templates are kept (owner-authored boilerplate).
--   rent_payments             note is kept (tenant data is kept in audit the same way as for tenants; admin-only readable).
--   booking_settings          owner_notification_email is kept (the owner's own address; admin-only readable).
--   None of the audited tables has a column that stores a secret, key or token.
--
-- REVERT (manual, in this order):
--   drop function public.admin_system_health(uuid); drop function public.record_job_run(text, timestamptz, timestamptz, boolean, jsonb, text);
--   drop table public.job_runs; drop function private.is_counts_object(jsonb);
--   drop function public.feature_flag(uuid, text); drop table public.feature_flags; drop function private.feature_flags_stamp();
--   drop trigger audit_row on public.booking_settings, public.property_booking_settings, public.rent_payments, public.booking_payments
--     (one drop trigger per table);
--   then re-run the private.audit_row definition from 20261217000001 to restore the previous function body.
--   Audit rows already written stay (the audit log is append-only).

create schema if not exists private;

-- 1. Audit: extend private.audit_row ----------------------------------------------------------------------------
-- Same logic as 6B-1; only the redaction list and the record id are now per table.
create or replace function private.audit_row()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_src jsonb;
  v_action text;
  v_record text;
  v_redact text[];
begin
  if tg_table_name in ('account_roles', 'role_permissions') and pg_trigger_depth() > 1 then
    return null;
  end if;

  if tg_op = 'INSERT' then
    v_action := 'insert';
    v_new := to_jsonb(new);
  elsif tg_op = 'UPDATE' then
    v_action := 'update';
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    if v_old = v_new then
      return null;
    end if;
  else
    v_action := 'delete';
    v_old := to_jsonb(old);
  end if;

  v_redact := case tg_table_name
    when 'bookings' then array['guest_name', 'guest_email', 'guest_phone', 'notes']
    when 'booking_payments' then array['note']
    when 'property_booking_settings' then array['checkin_instructions']
    else array[]::text[]
  end;
  if cardinality(v_redact) > 0 then
    v_old := v_old - v_redact;
    v_new := v_new - v_redact;
  end if;

  v_src := coalesce(v_new, v_old);
  v_record := case tg_table_name
    when 'role_permissions' then (v_src ->> 'role_id') || ':' || (v_src ->> 'entity')
    when 'feature_flags' then (v_src ->> 'account_id') || ':' || (v_src ->> 'key')
    when 'booking_settings' then v_src ->> 'account_id'
    when 'property_booking_settings' then v_src ->> 'property_id'
    else v_src ->> 'id'
  end;

  insert into public.audit_log (account_id, actor_user_id, entity, record_id, action, old_data, new_data)
  values ((v_src ->> 'account_id')::uuid, (select auth.jwt() ->> 'sub'), tg_table_name, v_record, v_action, v_old, v_new);
  return null;
end;
$$;
revoke all on function private.audit_row() from public, anon, authenticated;

-- 2. feature_flags ------------------------------------------------------------------------------------------------
create table if not exists public.feature_flags (
  account_id uuid not null references public.accounts (id) on delete cascade,
  key text not null,
  enabled boolean not null default false,
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (account_id, key),
  constraint feature_flags_key_format check (key ~ '^[a-z][a-z0-9_]{1,48}$')
);
alter table public.feature_flags enable row level security;

-- updated_by / updated_at are always set by the database (a client cannot spoof them). A no-op update keeps the
-- old stamps, so it is not audited either.
create or replace function private.feature_flags_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.account_id = old.account_id and new.key = old.key and new.enabled = old.enabled then
    new.updated_at := old.updated_at;
    new.updated_by := old.updated_by;
    return new;
  end if;
  new.updated_at := now();
  new.updated_by := (select auth.jwt() ->> 'sub');
  return new;
end;
$$;
revoke all on function private.feature_flags_stamp() from public, anon, authenticated;

drop trigger if exists feature_flags_stamp on public.feature_flags;
create trigger feature_flags_stamp before insert or update on public.feature_flags
  for each row execute function private.feature_flags_stamp();

revoke all on public.feature_flags from public, anon, authenticated;
grant select, insert, update, delete on public.feature_flags to authenticated;

-- Members read. Writes need admin.update (NOT settings.update): a flag changes how the whole app behaves, and the
-- default Member role already holds settings.update, so settings.update would let every member flip flags.
-- Platform admins get no special access here (flags are business configuration, not platform data).
drop policy if exists feature_flags_select on public.feature_flags;
create policy feature_flags_select on public.feature_flags for select to authenticated
  using (account_id in (select private.user_account_ids()));
drop policy if exists feature_flags_insert on public.feature_flags;
create policy feature_flags_insert on public.feature_flags for insert to authenticated
  with check (account_id in (select private.permitted_account_ids('admin', 'update')));
drop policy if exists feature_flags_update on public.feature_flags;
create policy feature_flags_update on public.feature_flags for update to authenticated
  using (account_id in (select private.permitted_account_ids('admin', 'update')))
  with check (account_id in (select private.permitted_account_ids('admin', 'update')));
drop policy if exists feature_flags_delete on public.feature_flags;
create policy feature_flags_delete on public.feature_flags for delete to authenticated
  using (account_id in (select private.permitted_account_ids('admin', 'update')));

-- Invoker (NOT security definer): RLS applies, so a user only ever sees flags of their own accounts.
-- Missing flag = false. Service role (server code) reads any account.
create or replace function public.feature_flag(p_account_id uuid, p_key text)
returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce(
    (select f.enabled from public.feature_flags f where f.account_id = p_account_id and f.key = p_key),
    false)
$$;
revoke all on function public.feature_flag(uuid, text) from public, anon;
grant execute on function public.feature_flag(uuid, text) to authenticated, service_role;

-- Audit triggers for the four settings/payment tables and feature_flags --------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['booking_settings', 'property_booking_settings', 'rent_payments', 'booking_payments', 'feature_flags']
  loop
    execute format('drop trigger if exists audit_row on public.%I', t);
    execute format(
      'create trigger audit_row after insert or update or delete on public.%I for each row execute function private.audit_row()', t);
  end loop;
end $$;

-- 3. job_runs (global) + record_job_run -----------------------------------------------------------------------------
-- summary may only hold counts: a JSON object, at most 20 keys, snake_case keys, every value a number.
create or replace function private.is_counts_object(j jsonb)
returns boolean
language sql immutable
set search_path = ''
as $$
  select case
    when j is not null and jsonb_typeof(j) = 'object' then
      (select count(*) from jsonb_each(j)) <= 20
      and not exists (
        select 1 from jsonb_each(j) e
        where jsonb_typeof(e.value) <> 'number' or e.key !~ '^[a-z][a-z0-9_]{0,48}$')
    else false
  end
$$;

create table if not exists public.job_runs (
  id uuid primary key default gen_random_uuid(),
  job text not null check (job in ('expire-holds', 'send-emails', 'maintenance', 'stripe-webhook')),
  started_at timestamptz not null,
  finished_at timestamptz not null default now(),
  ok boolean not null,
  summary jsonb not null default '{}'::jsonb check (private.is_counts_object(summary)),
  error text check (error is null or char_length(error) <= 500),
  constraint job_runs_time_order check (finished_at >= started_at)
);
alter table public.job_runs enable row level security;
create index if not exists job_runs_job_started_idx on public.job_runs (job, started_at desc);

-- No client (and no direct service-role) access at all. Everything goes through record_job_run / admin_system_health.
revoke all on public.job_runs from public, anon, authenticated, service_role;

drop policy if exists job_runs_select on public.job_runs;
create policy job_runs_select on public.job_runs for select to authenticated using (false);
drop policy if exists job_runs_insert on public.job_runs;
create policy job_runs_insert on public.job_runs for insert to authenticated with check (false);
drop policy if exists job_runs_update on public.job_runs;
create policy job_runs_update on public.job_runs for update to authenticated using (false) with check (false);
drop policy if exists job_runs_delete on public.job_runs;
create policy job_runs_delete on public.job_runs for delete to authenticated using (false);

-- Records one cron/webhook run and keeps only the newest 200 rows of that job.
--   p_started_at null -> p_finished_at; p_finished_at null -> now(); a start after the finish is clamped to the finish.
--   p_summary: counts only (see private.is_counts_object); null -> {}.  p_error: truncated to 500 characters.
-- Errors (SQLSTATE 22023): invalid_job, ok_required, summary_must_be_counts. Returns the new row id.
drop function if exists public.record_job_run(text, timestamptz, timestamptz, boolean, jsonb, text);
create function public.record_job_run(
  p_job text,
  p_started_at timestamptz,
  p_finished_at timestamptz,
  p_ok boolean,
  p_summary jsonb default '{}'::jsonb,
  p_error text default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_fin timestamptz := coalesce(p_finished_at, now());
  v_start timestamptz;
  v_summary jsonb := coalesce(p_summary, '{}'::jsonb);
begin
  if p_job is null or p_job not in ('expire-holds', 'send-emails', 'maintenance', 'stripe-webhook') then
    raise exception 'invalid_job' using errcode = '22023';
  end if;
  if p_ok is null then
    raise exception 'ok_required' using errcode = '22023';
  end if;
  if not private.is_counts_object(v_summary) then
    raise exception 'summary_must_be_counts' using errcode = '22023';
  end if;
  v_start := least(coalesce(p_started_at, v_fin), v_fin);

  insert into public.job_runs (job, started_at, finished_at, ok, summary, error)
  values (p_job, v_start, v_fin, p_ok, v_summary, left(p_error, 500))
  returning id into v_id;

  delete from public.job_runs r
   where r.job = p_job
     and r.id in (
       select x.id from public.job_runs x
        where x.job = p_job
        order by x.started_at desc, x.id desc
        offset 200);
  return v_id;
end;
$$;
revoke all on function public.record_job_run(text, timestamptz, timestamptz, boolean, jsonb, text) from public, anon, authenticated;
grant execute on function public.record_job_run(text, timestamptz, timestamptz, boolean, jsonb, text) to service_role;

-- 4. admin_system_health ----------------------------------------------------------------------------------------------
-- Needs admin.read in p_account_id or platform admin, else 42501. Returns:
--   { db: 'ok',
--     lastStripeEvent: { at, type, scope } | null,
--         platform admin: newest event overall (scope 'global');
--         others: newest event whose booking_id belongs to a booking of p_account_id (scope 'account').
--         stripe_events has no account column; the link is the optional booking_id, so events without a booking
--         (or for unknown bookings) are visible to platform admins only.
--     emails: { pending, failedLast7Days, lastSentAt },
--         pending = log rows 'sending' + emails that are due but not yet claimed (private.due_email_candidates);
--         failedLast7Days = log rows 'failed' updated in the last 7 days; lastSentAt = newest sent_at. All for this account.
--     holds: { activePendingPayments }   bookings in 'pending_payment' whose hold has not expired,
--     jobs: null (not a platform admin) | { 'expire-holds' | 'send-emails' | 'maintenance' | 'stripe-webhook':
--           { finishedAt, ok, error, lastSuccessAt } }   (all null for a job that never ran) }
-- Counts are JSON numbers; times are ISO strings. No personal data and no secrets are returned.
create or replace function public.admin_system_health(p_account_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_is_pa boolean := (select private.is_platform_admin());
  v_stripe jsonb;
  v_emails jsonb;
  v_holds jsonb;
  v_jobs jsonb := null;
begin
  if not (v_is_pa or private.has_permission(p_account_id, 'admin', 'read')) then
    raise exception 'permission_denied' using errcode = '42501';
  end if;

  if v_is_pa then
    select jsonb_build_object('at', e.received_at, 'type', e.type, 'scope', 'global')
      into v_stripe
      from public.stripe_events e
     order by e.received_at desc
     limit 1;
  else
    select jsonb_build_object('at', e.received_at, 'type', e.type, 'scope', 'account')
      into v_stripe
      from public.stripe_events e
      join public.bookings b on b.id = e.booking_id
     where b.account_id = p_account_id
     order by e.received_at desc
     limit 1;
  end if;

  v_emails := jsonb_build_object(
    'pending',
      (select count(*) from public.booking_emails e
        where e.account_id = p_account_id and e.status = 'sending')
      + (select count(*) from private.due_email_candidates(now()) c
          join public.bookings b on b.id = c.booking_id
         where b.account_id = p_account_id),
    'failedLast7Days',
      (select count(*) from public.booking_emails e
        where e.account_id = p_account_id and e.status = 'failed'
          and e.updated_at >= now() - interval '7 days'),
    'lastSentAt',
      (select max(e.sent_at) from public.booking_emails e
        where e.account_id = p_account_id and e.status = 'sent')
  );

  v_holds := jsonb_build_object(
    'activePendingPayments',
      (select count(*) from public.bookings b
        where b.account_id = p_account_id and b.status = 'pending_payment' and b.hold_expires_at > now())
  );

  if v_is_pa then
    select jsonb_object_agg(
             j.job,
             jsonb_build_object(
               'finishedAt', lr.finished_at,
               'ok', lr.ok,
               'error', lr.error,
               'lastSuccessAt', ls.finished_at))
      into v_jobs
      from unnest(array['expire-holds', 'send-emails', 'maintenance', 'stripe-webhook']) as j(job)
      left join lateral (
        select r.finished_at, r.ok, r.error
          from public.job_runs r
         where r.job = j.job
         order by r.finished_at desc, r.id desc
         limit 1) lr on true
      left join lateral (
        select max(r.finished_at) as finished_at
          from public.job_runs r
         where r.job = j.job and r.ok) ls on true;
  end if;

  return jsonb_build_object(
    'db', 'ok',
    'lastStripeEvent', v_stripe,
    'emails', v_emails,
    'holds', v_holds,
    'jobs', v_jobs
  );
end;
$$;
revoke all on function public.admin_system_health(uuid) from public, anon;
grant execute on function public.admin_system_health(uuid) to authenticated;
