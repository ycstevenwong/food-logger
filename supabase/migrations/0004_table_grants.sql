-- Explicit table privileges. 0001 relied on Supabase's default grants to
-- anon/authenticated/service_role, which the local stack has but newer hosted
-- projects do not ("permission denied for table profiles"). RLS still decides
-- which rows each user can touch; these grants only let the roles reach the tables.

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete
  on public.profiles, public.weights, public.meals, public.meal_items
  to authenticated;
grant select on public.sg_dishes to authenticated;

-- The estimate function's admin client (service role) counts and records calls
-- and reads meals/dishes.
grant select, insert, update, delete
  on public.allowed_users, public.estimate_calls, public.sg_dishes,
     public.profiles, public.weights, public.meals, public.meal_items
  to service_role;
grant usage, select on all sequences in schema public to service_role;
