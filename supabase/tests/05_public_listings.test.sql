begin;
select plan(66);

-- Fixtures (as postgres, bypassing RLS)
insert into public.accounts (id, name, created_by) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Account A', 'user_a'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Account B', 'user_b');
-- Plan tiers: this file is not about plan limits, so its accounts get everything (rolled back at the end).
insert into public.account_subscriptions (account_id, plan, status, comped)
  select id, 'portfolio', 'active', true from public.accounts on conflict (account_id) do nothing;
insert into public.accounts_memberships (account_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_a', 'owner'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'user_b', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'user_m', 'member');
insert into public.properties (id, account_id, name, address_line1, city, state, postal_code, property_type, created_by,
                               slug, title, description, nightly_rate_cents, cleaning_fee_cents, max_guests, tax_percent, is_published) values
  ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'PA published', '1 Secret St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a',
   'sunny-cabin', 'Sunny Cabin', 'A lovely cabin', 15000, 5000, 4, 8.5, true),
  ('aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'PA hidden', '2 Secret St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a',
   'hidden-cabin', 'Hidden Cabin', 'Not public yet', 12000, 3000, 2, 0, false),
  ('aaaaaaaa-1111-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'PA long', '3 Secret St', 'Austin', 'TX', '78701', 'long_term_rental', 'user_a',
   null, null, null, null, 0, null, 0, false),
  ('aaaaaaaa-1111-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'PA no listing', '4 Secret St', 'Austin', 'TX', '78701', 'short_term_rental', 'user_a',
   null, null, null, null, 0, null, 0, false),
  ('bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'PB published', '1 B St', 'Dallas', 'TX', '75201', 'short_term_rental', 'user_b',
   'b-beach', 'B Beach House', 'B description', 20000, 0, 6, 0, true);
insert into public.bookings (id, account_id, property_id, guest_name, guest_email, check_in, check_out, nightly_rate_cents, total_cents, status, created_by) values
  ('aaaaaaaa-3333-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Secret Guest', 'secret@example.com', '2027-03-10', '2027-03-15', 15000, 80000, 'confirmed', 'user_a'),
  ('aaaaaaaa-3333-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Cancelled Guest', 'cancelled@example.com', '2027-03-20', '2027-03-22', 15000, 30000, 'cancelled', 'user_a'),
  ('aaaaaaaa-3333-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002', 'Hidden Guest', 'hidden@example.com', '2027-03-10', '2027-03-15', 12000, 60000, 'confirmed', 'user_a');
insert into public.property_photos (id, account_id, property_id, storage_path, sort_order, alt_text, created_by) values
  ('aaaaaaaa-4444-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-1111-0000-0000-000000000001/second.webp', 2, 'Second', 'user_a'),
  ('aaaaaaaa-4444-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-1111-0000-0000-000000000001/first.webp', 1, 'First', 'user_a'),
  ('aaaaaaaa-4444-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-1111-0000-0000-000000000002/hidden.webp', 1, 'Hidden', 'user_a'),
  ('bbbbbbbb-4444-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002/bbbbbbbb-1111-0000-0000-000000000001/b.webp', 1, 'B photo', 'user_b');
insert into storage.objects (bucket_id, name) values
  ('listing-photos', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-1111-0000-0000-000000000001/first.webp'),
  ('listing-photos', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-1111-0000-0000-000000000002/hidden.webp'),
  ('listing-photos', 'bbbbbbbb-0000-0000-0000-000000000002/bbbbbbbb-1111-0000-0000-000000000001/b.webp');

-- anon: base tables (6) -------------------------------------------------------
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'p') and has_table_privilege('anon', c.oid, 'select')),
          0, '1 anon has no SELECT privilege on any public table');
select throws_ok($$select * from public.properties$$, '42501', null, '2 anon cannot select properties');
select throws_ok($$select * from public.bookings$$, '42501', null, '3 anon cannot select bookings');
select throws_ok($$select * from public.property_photos$$, '42501', null, '4 anon cannot select property_photos');
select throws_ok($$select * from public.booking_payments$$, '42501', null, '5 anon cannot select booking_payments');
select throws_ok($$update public.properties set is_published = true$$, '42501', null, '6 anon cannot update properties');

-- anon: public_list_stays (3) -------------------------------------------------
select is((select array_agg(slug order by slug) from public.public_list_stays()),
          array['b-beach', 'sunny-cabin']::text[], '7 list returns only published listings');
select is((select count(*)::int from public.public_list_stays() where slug in ('hidden-cabin')), 0, '8 list hides the unpublished property');
select is((select cover_photo_path from public.public_list_stays() where slug = 'sunny-cabin'),
          'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-1111-0000-0000-000000000001/first.webp', '9 cover photo is the lowest sort_order');

-- anon: public_get_stay (8) ---------------------------------------------------
select is((select count(*)::int from public.public_get_stay('sunny-cabin')), 1, '10 get returns the published listing');
select is((select title from public.public_get_stay('sunny-cabin')), 'Sunny Cabin', '11 get returns the title');
select is((select jsonb_array_length(photos) from public.public_get_stay('sunny-cabin')), 2, '12 get returns both photos');
select is((select photos -> 0 ->> 'path' from public.public_get_stay('sunny-cabin')),
          'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-1111-0000-0000-000000000001/first.webp', '13 photos are ordered by sort_order');
select is((select (photos -> 0) - 'path' - 'alt_text' - 'sort_order' from public.public_get_stay('sunny-cabin')),
          '{}'::jsonb, '14 photo objects hold only path, alt_text, sort_order');
select is((select count(*)::int from public.public_get_stay('hidden-cabin')), 0, '15 unpublished property is not returned by slug');
select is((select count(*)::int from public.public_get_stay('does-not-exist')), 0, '16 unknown slug returns nothing');
select is((select count(*)::int from public.public_get_stay(null)), 0, '17 null slug returns nothing');

-- anon: public_stay_unavailable_dates (5) -------------------------------------
select is((select count(*)::int from public.public_stay_unavailable_dates('sunny-cabin', '2027-03-01', '2027-04-01')), 1, '18 only the confirmed booking blocks dates');
select is((select check_in::text || '/' || check_out::text from public.public_stay_unavailable_dates('sunny-cabin', '2027-03-01', '2027-04-01')),
          '2027-03-10/2027-03-15', '19 blocked range is returned as dates only');
select is((select count(*)::int from public.public_stay_unavailable_dates('sunny-cabin', '2027-05-01', '2027-06-01')), 0, '20 no blocked dates outside the window');
select is((select count(*)::int from public.public_stay_unavailable_dates('hidden-cabin', '2027-03-01', '2027-04-01')), 0, '21 unpublished property reveals no booked dates');
select is((select count(*)::int from public.public_stay_unavailable_dates('does-not-exist', '2027-03-01', '2027-04-01')), 0, '22 unknown slug reveals nothing');

-- anon: no sensitive columns, execute grants (4) ------------------------------
select is((select count(*)::int
           from pg_proc p cross join lateral unnest(p.proargnames) as n(name)
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('public_list_stays', 'public_get_stay', 'public_stay_unavailable_dates')
             and n.name ~* '(account|guest_|email|phone|payment|total|created_by|property_id|notes|address|token|stripe)'),
          0, '23 public functions expose no sensitive column names');
select is(has_function_privilege('anon', 'public.public_list_stays()', 'execute'), true, '24 anon can execute public_list_stays');
select is(has_function_privilege('anon', 'public.public_get_stay(text)', 'execute'), true, '25 anon can execute public_get_stay');
select is(has_function_privilege('anon', 'public.public_stay_unavailable_dates(text,date,date)', 'execute'), true, '26 anon can execute public_stay_unavailable_dates');

-- anon: storage (3) -----------------------------------------------------------
select is((select count(*)::int from storage.objects where bucket_id = 'listing-photos'), 2, '27 anon sees only published photo objects');
select is((select count(*)::int from storage.objects where bucket_id = 'listing-photos' and name like '%/hidden.webp'), 0, '28 anon cannot see an unpublished photo object');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('listing-photos', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-1111-0000-0000-000000000001/anon.webp')$$,
  '42501', null, '29 anon cannot upload');

-- user_b (other account) (9) --------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_b","role":"authenticated"}';

select is((select count(*)::int from public.property_photos where account_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 0, '30 user_b sees no A photo rows');
with u as (update public.properties set is_published = true where id = 'aaaaaaaa-1111-0000-0000-000000000002' returning 1)
  select is(count(*)::int, 0, '31 user_b cannot publish A property') from u;
with u as (update public.properties set title = 'Hacked' where id = 'aaaaaaaa-1111-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '32 user_b cannot edit A listing') from u;
select throws_ok(
  $$insert into public.property_photos (account_id, property_id, storage_path, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-1111-0000-0000-000000000001/evil.webp', 'user_b')$$,
  '42501', null, '33 user_b cannot add a photo to A');
with u as (update public.property_photos set alt_text = 'hacked' where id = 'aaaaaaaa-4444-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '34 user_b cannot update an A photo') from u;
with d as (delete from public.property_photos where id = 'aaaaaaaa-4444-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 0, '35 user_b cannot delete an A photo') from d;
select is((select count(*)::int from public.property_photos), 1, '36 user_b sees only their own photo');
select is((select count(*)::int from storage.objects where bucket_id = 'listing-photos' and name like '%/hidden.webp'), 0, '37 user_b cannot see an unpublished A photo object');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('listing-photos', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-1111-0000-0000-000000000001/evil.webp')$$,
  '42501', null, '38 user_b cannot upload into an A path');

-- user_a (owner of A) (15) ----------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';

select is((select count(*)::int from public.property_photos), 3, '39 user_a sees own 3 photos');
with u as (update public.properties set is_published = true where id = 'aaaaaaaa-1111-0000-0000-000000000002' returning 1)
  select is(count(*)::int, 1, '40 user_a can publish a complete short-term listing') from u;
select throws_ok(
  $$update public.properties set slug = 'long-one', title = 'T', nightly_rate_cents = 100, max_guests = 2, is_published = true
    where id = 'aaaaaaaa-1111-0000-0000-000000000003'$$,
  '23514', null, '41 a long-term property cannot be published');
select throws_ok(
  $$update public.properties set is_published = true where id = 'aaaaaaaa-1111-0000-0000-000000000004'$$,
  '23514', null, '42 an incomplete listing cannot be published');
select throws_ok(
  $$update public.properties set slug = 'sunny-cabin' where id = 'aaaaaaaa-1111-0000-0000-000000000004'$$,
  '23505', null, '43 slug must be unique');
select throws_ok(
  $$update public.properties set slug = 'Bad Slug' where id = 'aaaaaaaa-1111-0000-0000-000000000004'$$,
  '23514', null, '44 slug must be URL-safe');
select throws_ok(
  $$update public.properties set nightly_rate_cents = 0 where id = 'aaaaaaaa-1111-0000-0000-000000000004'$$,
  '23514', null, '45 nightly rate must be positive');
select throws_ok(
  $$update public.properties set tax_percent = 101 where id = 'aaaaaaaa-1111-0000-0000-000000000004'$$,
  '23514', null, '46 tax percent is capped at 100');
select lives_ok(
  $$insert into public.property_photos (id, account_id, property_id, storage_path, sort_order, created_by)
    values ('aaaaaaaa-4444-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-1111-0000-0000-000000000001/third.webp', 3, 'user_a')$$,
  '47 user_a can add a photo to own property');
select throws_ok(
  $$insert into public.property_photos (account_id, property_id, storage_path, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002/x/evil.webp', 'user_a')$$,
  '23514', null, '48 photo path outside <account_id>/<property_id>/ is rejected');
select throws_ok(
  $$insert into public.property_photos (account_id, property_id, storage_path, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001/bbbbbbbb-1111-0000-0000-000000000001/x.webp', 'user_a')$$,
  '23503', null, '49 photo in A cannot point at a B property');
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values ('listing-photos', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-1111-0000-0000-000000000001/new.webp')$$,
  '50 user_a can upload to own account/property path');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('listing-photos', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-1111-0000-0000-0000000000ff/x.webp')$$,
  '42501', null, '51 user_a cannot upload for a nonexistent property');
select throws_ok($$truncate public.property_photos$$, '42501', null, '52 authenticated cannot truncate property_photos');
select is(has_table_privilege('authenticated', 'public.property_photos', 'references'), false, '53 authenticated has no REFERENCES on property_photos');

-- user_m (member of A) (3) ----------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_m","role":"authenticated"}';

select lives_ok(
  $$insert into public.property_photos (id, account_id, property_id, storage_path, sort_order, created_by)
    values ('aaaaaaaa-4444-0000-0000-000000000008', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001/aaaaaaaa-1111-0000-0000-000000000001/member.webp', 4, 'user_m')$$,
  '54 member can add a photo');
with u as (update public.property_photos set sort_order = 9 where id = 'aaaaaaaa-4444-0000-0000-000000000008' returning 1)
  select is(count(*)::int, 1, '55 member can reorder a photo') from u;
with d as (delete from public.property_photos where id = 'aaaaaaaa-4444-0000-0000-000000000008' returning 1)
  select is(count(*)::int, 1, '56 member can delete a photo') from d;

-- unpublish takes effect immediately (5) --------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"user_a","role":"authenticated"}';
with u as (update public.properties set is_published = false where id = 'aaaaaaaa-1111-0000-0000-000000000001' returning 1)
  select is(count(*)::int, 1, '57 user_a can unpublish') from u;

reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*)::int from public.public_get_stay('sunny-cabin')), 0, '58 unpublished listing disappears from get');
select is((select array_agg(slug order by slug) from public.public_list_stays()),
          array['b-beach', 'hidden-cabin']::text[], '59 list now shows the newly published listing, not the unpublished one');
select is((select count(*)::int from storage.objects where bucket_id = 'listing-photos' and name like '%/first.webp'), 0, '60 unpublishing hides its photo objects from anon');
select is((select count(*)::int from public.public_stay_unavailable_dates('sunny-cabin', '2027-03-01', '2027-04-01')), 0, '61 unpublished listing reveals no booked dates');

-- bucket and policies (5) -----------------------------------------------------
reset role;
select is((select public from storage.buckets where id = 'listing-photos'), false, '62 listing-photos bucket is private');
select is((select file_size_limit from storage.buckets where id = 'listing-photos'), 5242880::bigint, '63 bucket size limit is 5 MB');
select is((select array(select unnest(allowed_mime_types) order by 1) from storage.buckets where id = 'listing-photos'),
          array['image/jpeg', 'image/png', 'image/webp']::text[], '64 bucket mime types');
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects'
           and policyname in ('listing_photos_select_members', 'listing_photos_insert_members',
                              'listing_photos_update_members', 'listing_photos_delete_members')),
          4, '65 four member storage policies exist');
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects'
           and policyname = 'listing_photos_select_public'), 1, '66 public-read storage policy exists');

select * from finish();
rollback;
