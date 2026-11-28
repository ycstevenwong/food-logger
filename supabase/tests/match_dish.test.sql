begin;
select plan(13);

insert into auth.users (id, email, instance_id, aud, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.dev', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('cccccccc-0000-0000-0000-000000000003', 'c@test.dev', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
insert into public.allowed_users (email) values ('a@test.dev');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","email":"a@test.dev","role":"authenticated","app_metadata":{"provider":"google"}}', true);

select ok(
  exists (select 1 from public.sg_dishes d, unnest(d.aliases) as a
          where d.id = (select id from public.match_dish('chicken rice')) and lower(a) = 'chicken rice'),
  'match_dish(chicken rice) returns the row whose aliases include chicken rice');
select is((select count(*)::int from public.match_dish('grilled kangaroo steak')), 0, 'no row for grilled kangaroo steak (cheeseburger with fries matches the seed Cheeseburger row)');
select is((select count(*)::int from public.match_dish('Laksa')), 1, 'Laksa matches exactly one row');
select is((select id from public.match_dish('Laksa')), (select id from public.match_dish('laksa')), 'case-insensitive');
select cmp_ok((select score from public.match_dish('laksa')), '>=', 0.7::real, 'score at or above threshold');
select is((select count(*)::int from public.match_dish('chicken rice')), 1, 'at most one row returned when several rows clear the threshold');

-- regressions for the 0.7 threshold and alias fixes (0003_match_threshold.sql)
select is((select count(*)::int from public.match_dish('white rice')), 0, 'white rice returns no row (no plain rice row; falls back to Claude)');
select is((select count(*)::int from public.match_dish('rice')), 0, 'bare rice no longer matches Yam rice');
select is((select name from public.match_dish('roti prata')), 'Plain prata (2 pc, with curry)', 'roti prata returns the plain prata row');
select is((select name from public.match_dish('prata')), 'Plain prata (2 pc, with curry)', 'prata returns the plain prata row');
select is((select name from public.match_dish('kaya toast')), 'Kaya and butter toast', 'kaya toast returns Kaya and butter toast');

select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","email":"c@test.dev","role":"authenticated","app_metadata":{"provider":"google"}}', true);
select is((select count(*)::int from public.match_dish('laksa')), 0, 'non-allowlisted user gets nothing');

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","email":"a@test.dev","role":"authenticated","app_metadata":{"provider":"email"}}', true);
select is((select count(*)::int from public.match_dish('laksa')), 0, 'allowlisted email via email provider gets nothing');

select * from finish();
rollback;
