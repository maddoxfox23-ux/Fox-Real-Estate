-- Phase 1.1: invite hardening. Idempotent; safe to run twice in the SQL Editor.
--
-- Caller email resolution in accept_invite:
--   1. The JWT `email` claim (signed by Clerk) is authoritative when present.
--   2. Otherwise public.users.email is used. That column is writable by the
--      user's own session (bootstrap_account / sync_user_profile / users_update
--      policy), so without the claim a determined user holding a leaked invite
--      token could spoof it. Known limit: add "email": "{{user.primary_email_address}}"
--      to the Clerk session token so the signed claim is always used.
--   3. Otherwise IV004 caller_email_unknown.

-- Invite expiry -----------------------------------------------------------
alter table public.account_invites
  add column if not exists expires_at timestamptz default (now() + interval '14 days');

update public.account_invites
set expires_at = created_at + interval '14 days'
where expires_at is null;

alter table public.account_invites
  alter column expires_at set default (now() + interval '14 days');
alter table public.account_invites
  alter column expires_at set not null;

-- sync_user_profile -------------------------------------------------------
create or replace function public.sync_user_profile(p_email text, p_full_name text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid text := (select auth.jwt() ->> 'sub');
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  insert into public.users (id, email, full_name)
  values (v_uid, nullif(lower(trim(p_email)), ''), nullif(trim(p_full_name), ''))
  on conflict (id) do update
    set email = coalesce(excluded.email, public.users.email),
        full_name = coalesce(excluded.full_name, public.users.full_name);
end;
$$;

revoke all on function public.sync_user_profile(text, text) from public, anon;
grant execute on function public.sync_user_profile(text, text) to authenticated;

-- accept_invite -----------------------------------------------------------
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

  insert into public.accounts_memberships (account_id, user_id, role)
  values (v_invite.account_id, v_uid, v_invite.role)
  on conflict (account_id, user_id) do nothing;

  update public.account_invites
  set status = 'accepted', accepted_by = v_uid, accepted_at = now()
  where id = v_invite.id;

  return v_invite.account_id;
end;
$$;

revoke all on function public.accept_invite(uuid) from public, anon;
grant execute on function public.accept_invite(uuid) to authenticated;
