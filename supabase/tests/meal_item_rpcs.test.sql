begin;
select plan(14);

insert into auth.users (id, email, instance_id, aud, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.dev', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.dev', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
insert into public.allowed_users (email) values ('a@test.dev'), ('b@test.dev');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","email":"a@test.dev","role":"authenticated","app_metadata":{"provider":"google"}}', true);
insert into public.meals (id, meal_type, status) values ('11111111-0000-0000-0000-000000000001', 'lunch', 'draft');

select lives_ok($$select public.replace_meal_items('11111111-0000-0000-0000-000000000001', '[
  {"name":"rice","grams":150,"kcal_100g":130,"protein_100g":2.7,"carbs_100g":28,"fat_100g":0.3,"source":"sgfoodid","sg_dish_id":null,"confidence":"high"},
  {"name":"egg","grams":50,"kcal_100g":200,"protein_100g":13,"carbs_100g":1,"fat_100g":15,"source":"claude","sg_dish_id":null,"confidence":null}
]'::jsonb)$$, 'replace_meal_items inserts items');
select results_eq($$select name, position from public.meal_items order by position$$,
  $$values ('rice'::text, 0), ('egg'::text, 1)$$, 'positions follow array index');

select throws_ok($$select public.replace_meal_items('11111111-0000-0000-0000-000000000001', '[
  {"name":"bad","grams":0,"kcal_100g":1,"protein_100g":1,"carbs_100g":1,"fat_100g":1,"source":"manual","sg_dish_id":null,"confidence":null}
]'::jsonb)$$, '23514', null, 'bad element raises');
select is((select count(*)::int from public.meal_items), 2, 'failed replace rolls back: original items remain');

select throws_ok($$select public.confirm_meal('11111111-0000-0000-0000-000000000001', '[
  {"name":"bad","grams":0,"kcal_100g":1,"protein_100g":1,"carbs_100g":1,"fat_100g":1,"source":"manual","sg_dish_id":null,"confidence":null}
]'::jsonb, 'dinner')$$, '23514', null, 'confirm_meal with bad element raises');
select results_eq($$select status, meal_type from public.meals$$, $$values ('draft'::text, 'lunch'::text)$$,
  'failed confirm leaves meal unchanged');
select is((select count(*)::int from public.meal_items), 2, 'failed confirm leaves items intact');

select lives_ok($$select public.confirm_meal('11111111-0000-0000-0000-000000000001', '[
  {"name":"toast","grams":60,"kcal_100g":300,"protein_100g":9,"carbs_100g":50,"fat_100g":4,"source":"manual","sg_dish_id":null,"confidence":null}
]'::jsonb, 'dinner')$$, 'confirm_meal succeeds');
select results_eq($$select status, meal_type from public.meals$$, $$values ('confirmed'::text, 'dinner'::text)$$,
  'confirm_meal sets status and meal_type');
select results_eq($$select name from public.meal_items$$, $$values ('toast'::text)$$, 'confirm_meal replaced items');

-- B cannot touch A's meal
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","email":"b@test.dev","role":"authenticated","app_metadata":{"provider":"google"}}', true);
select throws_ok($$select public.confirm_meal('11111111-0000-0000-0000-000000000001', '[]'::jsonb, 'snack')$$,
  'P0002', null, 'B confirm_meal on A meal errors');
select throws_ok($$select public.replace_meal_items('11111111-0000-0000-0000-000000000001', '[
  {"name":"sneaky","grams":10,"kcal_100g":1,"protein_100g":1,"carbs_100g":1,"fat_100g":1,"source":"manual","sg_dish_id":null,"confidence":null}
]'::jsonb)$$, '42501', null, 'B replace_meal_items on A meal errors');

-- A again: empty array clears
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","email":"a@test.dev","role":"authenticated","app_metadata":{"provider":"google"}}', true);
select results_eq($$select name from public.meal_items$$, $$values ('toast'::text)$$, 'B changed nothing on A meal');
select public.replace_meal_items('11111111-0000-0000-0000-000000000001', '[]'::jsonb);
select is((select count(*)::int from public.meal_items), 0, 'empty array clears items');

select * from finish();
rollback;
