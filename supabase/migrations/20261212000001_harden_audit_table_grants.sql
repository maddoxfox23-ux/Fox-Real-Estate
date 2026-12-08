-- Harden audit tables: Supabase default privileges give authenticated/anon full DML on new public
-- tables. Audit tables must be read-only for clients; rows are written only by SECURITY DEFINER triggers
-- (private.rent_payments_audit, private.booking_payments_audit, private.expenses_audit), which run as the
-- function owner and are unaffected by these revokes. Idempotent.

revoke insert, update, delete, truncate, references, trigger
  on public.rent_payment_audit, public.booking_payment_audit, public.expense_audit
  from authenticated, anon;

revoke all
  on public.rent_payment_audit, public.booking_payment_audit, public.expense_audit
  from anon;

grant select
  on public.rent_payment_audit, public.booking_payment_audit, public.expense_audit
  to authenticated;

-- Client roles never need TRUNCATE (bypasses RLS), REFERENCES or TRIGGER on any public table.
-- SELECT/INSERT/UPDATE/DELETE on non-audit tables are intentionally left as-is (guarded by RLS).
-- Triggers fire without the TRIGGER privilege, and FK enforcement runs as the table owner.
do $$
declare
  t record;
begin
  for t in select schemaname, tablename from pg_tables where schemaname = 'public'
  loop
    execute format('revoke truncate, references, trigger on %I.%I from anon, authenticated',
                   t.schemaname, t.tablename);
  end loop;
end $$;
