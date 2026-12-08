-- Fix: inside the EXISTS subquery on public.properties, an unqualified `name` resolved to
-- properties.name instead of storage.objects.name, so uploads were always refused.
-- Qualify the object name. Idempotent.

drop policy if exists listing_photos_insert_members on storage.objects;
create policy listing_photos_insert_members on storage.objects for insert to authenticated
  with check (
    bucket_id = 'listing-photos'
    and (storage.foldername(objects.name))[1] in (select private.user_account_ids()::text)
    and exists (
      select 1 from public.properties e
      where e.id::text = (storage.foldername(objects.name))[2]
        and e.account_id::text = (storage.foldername(objects.name))[1]
    )
  );

drop policy if exists listing_photos_update_members on storage.objects;
create policy listing_photos_update_members on storage.objects for update to authenticated
  using (
    bucket_id = 'listing-photos'
    and (storage.foldername(objects.name))[1] in (select private.user_account_ids()::text)
    and exists (
      select 1 from public.properties e
      where e.id::text = (storage.foldername(objects.name))[2]
        and e.account_id::text = (storage.foldername(objects.name))[1]
    )
  )
  with check (
    bucket_id = 'listing-photos'
    and (storage.foldername(objects.name))[1] in (select private.user_account_ids()::text)
    and exists (
      select 1 from public.properties e
      where e.id::text = (storage.foldername(objects.name))[2]
        and e.account_id::text = (storage.foldername(objects.name))[1]
    )
  );
