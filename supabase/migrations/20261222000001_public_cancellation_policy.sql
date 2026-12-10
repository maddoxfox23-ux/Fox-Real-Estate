-- Compliance: guests must see the refund rules BEFORE paying. One narrow anon-callable function that returns
-- a published listing's cancellation policy and nothing else.
-- Paste into the Supabase SQL Editor; safe to re-run (idempotent).
-- Depends on Phase 5a (listing fields, public_get_stay) and 5c (property_booking_settings).
--
-- Visibility matches public_get_stay (is_published and slug). Defaults 7 / 2 / 50 match
-- public.compute_refund_cents: change them together.

create or replace function public.public_stay_cancellation_policy(p_slug text)
returns table (
  full_refund_days integer,
  partial_refund_days integer,
  partial_refund_percent integer
)
language sql stable security definer
set search_path = ''
as $$
  select
    coalesce(s.full_refund_days, 7),
    coalesce(s.partial_refund_days, 2),
    coalesce(s.partial_refund_percent, 50)
  from public.properties p
  left join public.property_booking_settings s on s.property_id = p.id and s.account_id = p.account_id
  where p.is_published and p.slug = p_slug
$$;

revoke all on function public.public_stay_cancellation_policy(text) from public, anon, authenticated, service_role;
grant execute on function public.public_stay_cancellation_policy(text) to anon, authenticated;
