begin;
select plan(12);

-- Fixtures (as postgres, bypassing RLS)
insert into public.accounts (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Account A', 'user_a');
-- Plan tiers: this file is not about plan limits, so its accounts get everything (rolled back at the end).
insert into public.account_subscriptions (account_id, plan, status, comped)
  select id, 'portfolio', 'active', true from public.accounts on conflict (account_id) do nothing;
insert into public.accounts_memberships (account_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_a', 'owner');

insert into public.users (id, email) values
  ('user_match', 'Match@Example.com'),
  ('user_other', 'other@example.com'),
  ('user_exp', 'exp@example.com'),
  ('user_rev', 'rev@example.com'),
  ('user_claim', 'different@example.com');
-- user_noemail intentionally has no public.users row

insert into public.account_invites (account_id, email, role, token, invited_by, status, expires_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'match@example.com', 'member', 'cccccccc-0000-0000-0000-000000000001', 'user_a', 'pending', now() + interval '1 day'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'target@example.com', 'member', 'cccccccc-0000-0000-0000-000000000002', 'user_a', 'pending', now() + interval '1 day'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'exp@example.com', 'member', 'cccccccc-0000-0000-0000-000000000003', 'user_a', 'pending', now() - interval '1 day'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'rev@example.com', 'member', 'cccccccc-0000-0000-0000-000000000004', 'user_a', 'revoked', now() + interval '1 day'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'claim@example.com', 'member', 'cccccccc-0000-0000-0000-000000000005', 'user_a', 'pending', now() + interval '1 day'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'noemail@example.com', 'member', 'cccccccc-0000-0000-0000-000000000006', 'user_a', 'pending', now() + interval '1 day');

-- Matching email (case-insensitive: users.email is mixed case, invite is lowercase)
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_match","role":"authenticated"}';

select is(public.accept_invite('cccccccc-0000-0000-0000-000000000001'), 'aaaaaaaa-0000-0000-0000-000000000001'::uuid, 'matching email accepted, returns account id');

reset role;
select is((select count(*)::int from public.accounts_memberships where user_id = 'user_match' and account_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 1, 'matching accept created membership');

-- Already accepted invite cannot be reused
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_match","role":"authenticated"}';
select throws_ok($$select public.accept_invite('cccccccc-0000-0000-0000-000000000001')$$, 'IV003', 'invite_not_valid', 'accepted invite rejected (IV003)');

-- Other email rejected
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_other","role":"authenticated"}';
select throws_ok($$select public.accept_invite('cccccccc-0000-0000-0000-000000000002')$$, 'IV001', 'invite_email_mismatch', 'other email rejected (IV001)');

-- Unknown token
select throws_ok($$select public.accept_invite('cccccccc-0000-0000-0000-0000000000ff')$$, 'P0002', 'invite_not_found', 'unknown token rejected (P0002)');

-- Expired rejected
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_exp","role":"authenticated"}';
select throws_ok($$select public.accept_invite('cccccccc-0000-0000-0000-000000000003')$$, 'IV002', 'invite_expired', 'expired invite rejected (IV002)');

-- Revoked rejected
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_rev","role":"authenticated"}';
select throws_ok($$select public.accept_invite('cccccccc-0000-0000-0000-000000000004')$$, 'IV003', 'invite_not_valid', 'revoked invite rejected (IV003)');

-- JWT email claim takes precedence over users.email
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_claim","role":"authenticated","email":"Claim@Example.com"}';
select is(public.accept_invite('cccccccc-0000-0000-0000-000000000005'), 'aaaaaaaa-0000-0000-0000-000000000001'::uuid, 'JWT email claim wins over differing users.email');

-- Unknown caller email
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_noemail","role":"authenticated"}';
select throws_ok($$select public.accept_invite('cccccccc-0000-0000-0000-000000000006')$$, 'IV004', 'caller_email_unknown', 'no claim and no users row rejected (IV004)');

-- sync_user_profile creates a profile but no account or membership
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_new","role":"authenticated"}';
select public.sync_user_profile('  New@Example.com ', ' New User ');

reset role;
select is((select email from public.users where id = 'user_new'), 'new@example.com', 'sync_user_profile upserts normalized email');
select is(
  (select count(*)::int from public.accounts where created_by = 'user_new')
  + (select count(*)::int from public.accounts_memberships where user_id = 'user_new'),
  0, 'sync_user_profile creates no account and no membership');

-- sync_user_profile requires authentication
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_ok($$select public.sync_user_profile('x@example.com', 'X')$$, '28000', 'not authenticated', 'sync_user_profile rejects unauthenticated');

reset role;
select * from finish();
rollback;
