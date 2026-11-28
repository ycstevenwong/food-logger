begin;
select plan(34);

-- fixtures (as superuser)
insert into auth.users (id, email, instance_id, aud, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.dev', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.dev', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('cccccccc-0000-0000-0000-000000000003', 'c@test.dev', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
-- allowlist stored lowercase; A's JWT email uses mixed case to prove case-insensitivity
insert into public.allowed_users (email) values ('a@test.dev'), ('b@test.dev');

-- A: allowlisted
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","email":"A@Test.dev","role":"authenticated","app_metadata":{"provider":"google"}}', true);

select ok(public.is_allowed(), 'is_allowed is true for allowlisted user (case-insensitive)');
select lives_ok($$insert into public.meals (id, meal_type, status) values ('11111111-0000-0000-0000-000000000001', 'lunch', 'draft')$$,
  'A inserts own meal');
select is((select count(*)::int from public.meals), 1, 'A reads own meal');
select lives_ok($$insert into public.meal_items (meal_id, name, grams, kcal_100g, protein_100g, carbs_100g, fat_100g, source, position)
  values ('11111111-0000-0000-0000-000000000001', 'rice', 150, 130, 2.7, 28, 0.3, 'manual', 0)$$,
  'A inserts item on own meal');
select throws_ok($$insert into public.meal_items (meal_id, name, grams, kcal_100g, protein_100g, carbs_100g, fat_100g, source, position)
  values ('11111111-0000-0000-0000-000000000001', 'zero', 0, 1, 1, 1, 1, 'manual', 1)$$,
  '23514', null, 'grams = 0 is rejected');
select throws_ok($$insert into public.meals (user_id, meal_type, status) values ('bbbbbbbb-0000-0000-0000-000000000002', 'lunch', 'draft')$$,
  '42501', null, 'A cannot insert a meal owned by B');
select throws_ok($$insert into public.weights (kg) values (10)$$, '23514', null, 'weight below 20 kg rejected');
select throws_ok($$select * from public.allowed_users$$, '42501', null, 'allowed_users not readable by client');
select throws_ok($$insert into public.estimate_calls default values$$, '42501', null, 'estimate_calls not writable by client');
select cmp_ok((select count(*)::int from public.sg_dishes), '>', 0, 'allowlisted user can read sg_dishes');
select throws_ok($$insert into public.sg_dishes (name) values ('x')$$, '42501', null, 'sg_dishes not writable by client');
select lives_ok($$insert into storage.objects (bucket_id, name) values ('meal-photos', 'aaaaaaaa-0000-0000-0000-000000000001/m1.jpg')$$,
  'A uploads into own folder');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('meal-photos', 'bbbbbbbb-0000-0000-0000-000000000002/m1.jpg')$$,
  '42501', null, 'A cannot upload into B folder');

-- B: allowlisted, different user
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","email":"b@test.dev","role":"authenticated","app_metadata":{"provider":"google"}}', true);
select is((select count(*)::int from public.meals), 0, 'B sees none of A meals');
select is((select count(*)::int from public.meal_items), 0, 'B sees none of A items');
select throws_ok($$insert into public.meal_items (meal_id, name, grams, kcal_100g, protein_100g, carbs_100g, fat_100g, source, position)
  values ('11111111-0000-0000-0000-000000000001', 'sneaky', 10, 1, 1, 1, 1, 'manual', 9)$$,
  '42501', null, 'B cannot attach items to A meal');
select is((select count(*)::int from storage.objects where bucket_id = 'meal-photos'), 0, 'B cannot see A photos');
with u as (update public.meals set hint = 'pwned' returning 1) select is((select count(*)::int from u), 0, 'B cannot update A meals');
with d as (delete from public.meals returning 1) select is((select count(*)::int from d), 0, 'B cannot delete A meals');

select lives_ok($$insert into public.meals (id, meal_type, status) values ('22222222-0000-0000-0000-000000000002', 'dinner', 'draft')$$,
  'B inserts own meal');

-- A again: ownership-boundary updates
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","email":"a@test.dev","role":"authenticated","app_metadata":{"provider":"google"}}', true);
select throws_ok($$update public.meals set user_id = 'bbbbbbbb-0000-0000-0000-000000000002' where id = '11111111-0000-0000-0000-000000000001'$$,
  '42501', null, 'A cannot reassign own meal to B');
select throws_ok($$update public.meal_items set user_id = 'bbbbbbbb-0000-0000-0000-000000000002' where meal_id = '11111111-0000-0000-0000-000000000001'$$,
  '42501', null, 'A cannot reassign own item to B');
select throws_ok($$update public.meal_items set meal_id = '22222222-0000-0000-0000-000000000002' where meal_id = '11111111-0000-0000-0000-000000000001'$$,
  '42501', null, 'A cannot move item onto B meal');
select throws_ok($$update storage.objects set name = 'bbbbbbbb-0000-0000-0000-000000000002/stolen.jpg' where name = 'aaaaaaaa-0000-0000-0000-000000000001/m1.jpg'$$,
  '42501', null, 'A cannot rename object into B folder');

-- email provider (not google) with an allowlisted email is denied
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","email":"a@test.dev","role":"authenticated","app_metadata":{"provider":"email"}}', true);
select ok(not public.is_allowed(), 'allowlisted email via email provider is denied');
select throws_ok($$insert into public.meals (meal_type, status) values ('lunch', 'draft')$$,
  '42501', null, 'email-provider user cannot insert meals');

-- A removed from allowlist loses access to own existing rows and photos
reset role;
delete from public.allowed_users where email = 'a@test.dev';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","email":"a@test.dev","role":"authenticated","app_metadata":{"provider":"google"}}', true);
select ok(not public.is_allowed(), 'removed user is no longer allowed');
select is((select count(*)::int from public.meals), 0, 'removed user cannot read own meals');
select is((select count(*)::int from public.meal_items), 0, 'removed user cannot read own items');
select is((select count(*)::int from storage.objects where bucket_id = 'meal-photos'), 0, 'removed user cannot read own photos');

-- C: authenticated but NOT allowlisted
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","email":"c@test.dev","role":"authenticated","app_metadata":{"provider":"google"}}', true);
select ok(not public.is_allowed(), 'is_allowed false for non-allowlisted user');
select throws_ok($$insert into public.meals (meal_type, status) values ('lunch', 'draft')$$,
  '42501', null, 'non-allowlisted insert into meals fails');
select is((select count(*)::int from public.sg_dishes), 0, 'non-allowlisted sees no sg_dishes');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('meal-photos', 'cccccccc-0000-0000-0000-000000000003/m1.jpg')$$,
  '42501', null, 'non-allowlisted cannot upload even to own folder');

select * from finish();
rollback;
