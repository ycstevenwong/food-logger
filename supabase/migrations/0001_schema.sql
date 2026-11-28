create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------- tables
create table public.allowed_users (
  email text primary key check (email = lower(email))
);

create table public.sg_dishes (
  id bigint generated always as identity primary key,
  name text not null,
  aliases text[] not null default '{}',
  serving_g numeric,
  kcal_100g numeric,
  protein_100g numeric,
  carbs_100g numeric,
  fat_100g numeric
);
create index sg_dishes_name_trgm on public.sg_dishes using gin (lower(name) extensions.gin_trgm_ops);

create table public.profiles (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  height_cm numeric check (height_cm > 0),
  birth_date date,
  sex text check (sex in ('male', 'female')),
  activity_level text check (activity_level in ('sedentary', 'light', 'moderate', 'active', 'very_active')),
  goal text check (goal in ('lose', 'maintain', 'gain')),
  rate_kg_per_week numeric,
  updated_at timestamptz not null default now()
);

create table public.weights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  logged_at timestamptz not null default now(),
  kg numeric not null check (kg between 20 and 400)
);

create table public.meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  eaten_at timestamptz not null default now(),
  meal_type text not null check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack')),
  photo_path text,
  hint text,
  input_text text,
  status text not null check (status in ('draft', 'confirmed')),
  created_at timestamptz not null default now()
);
create index meals_user_eaten on public.meals (user_id, eaten_at);

create table public.meal_items (
  id uuid primary key default gen_random_uuid(),
  meal_id uuid not null references public.meals on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null,
  grams numeric not null check (grams > 0 and grams <= 5000),
  kcal_100g numeric not null,
  protein_100g numeric not null,
  carbs_100g numeric not null,
  fat_100g numeric not null,
  source text not null,
  sg_dish_id bigint references public.sg_dishes,
  confidence text,
  position int not null default 0
);
create index meal_items_meal on public.meal_items (meal_id);

create table public.estimate_calls (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  called_at timestamptz not null default now()
);
create index estimate_calls_user_day on public.estimate_calls (user_id, called_at);

-- ------------------------------------------------------------- functions
create function public.is_allowed() returns boolean
language sql stable security definer set search_path = ''
as $$
  -- app_metadata is server-controlled; the email claim is only trusted for Google sign-ins.
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'provider', '') = 'google'
    and exists (
      select 1 from public.allowed_users a
      where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
    );
$$;
revoke execute on function public.is_allowed() from public, anon;
grant execute on function public.is_allowed() to authenticated;

create function public.match_dish(q text)
returns table (id bigint, name text, score real)
language sql stable set search_path = ''
as $$
  select d.id, d.name, max(extensions.similarity(lower(c.cand), lower(q)))::real as score
  from public.sg_dishes d
  cross join lateral unnest(array[d.name] || d.aliases) as c(cand)
  where public.is_allowed()
  group by d.id, d.name
  having max(extensions.similarity(lower(c.cand), lower(q))) >= 0.45
  order by score desc, d.id
  limit 1;
$$;
revoke execute on function public.match_dish(text) from public, anon;
grant execute on function public.match_dish(text) to authenticated;

-- ------------------------------------------------------------------- RLS
alter table public.allowed_users enable row level security;
alter table public.estimate_calls enable row level security;
alter table public.sg_dishes enable row level security;
alter table public.profiles enable row level security;
alter table public.weights enable row level security;
alter table public.meals enable row level security;
alter table public.meal_items enable row level security;

-- no client policies on allowed_users / estimate_calls: service role / SQL only
revoke all on public.allowed_users, public.estimate_calls from anon, authenticated;
revoke all on public.sg_dishes, public.profiles, public.weights, public.meals, public.meal_items from anon;
revoke insert, update, delete, truncate on public.sg_dishes from authenticated;

create policy sg_dishes_read on public.sg_dishes for select to authenticated
  using (public.is_allowed());

create policy profiles_own on public.profiles for all to authenticated
  using (user_id = auth.uid() and public.is_allowed())
  with check (user_id = auth.uid() and public.is_allowed());

create policy weights_own on public.weights for all to authenticated
  using (user_id = auth.uid() and public.is_allowed())
  with check (user_id = auth.uid() and public.is_allowed());

create policy meals_own on public.meals for all to authenticated
  using (user_id = auth.uid() and public.is_allowed())
  with check (user_id = auth.uid() and public.is_allowed());

create policy meal_items_own on public.meal_items for all to authenticated
  using (user_id = auth.uid() and public.is_allowed())
  with check (
    user_id = auth.uid() and public.is_allowed()
    and exists (select 1 from public.meals m where m.id = meal_id and m.user_id = auth.uid())
  );

-- --------------------------------------------------------------- storage
insert into storage.buckets (id, name, public) values ('meal-photos', 'meal-photos', false)
on conflict (id) do update set public = false;

create policy meal_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'meal-photos' and public.is_allowed() and (storage.foldername(name))[1] = auth.uid()::text);
create policy meal_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'meal-photos' and public.is_allowed() and (storage.foldername(name))[1] = auth.uid()::text);
create policy meal_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'meal-photos' and public.is_allowed() and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'meal-photos' and public.is_allowed() and (storage.foldername(name))[1] = auth.uid()::text);
create policy meal_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'meal-photos' and public.is_allowed() and (storage.foldername(name))[1] = auth.uid()::text);
