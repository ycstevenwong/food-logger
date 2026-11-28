-- Atomic item replacement. SECURITY INVOKER: RLS on meals/meal_items still applies.
create function public.replace_meal_items(p_meal_id uuid, p_items jsonb)
returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  delete from public.meal_items where meal_id = p_meal_id;
  insert into public.meal_items
    (meal_id, name, grams, kcal_100g, protein_100g, carbs_100g, fat_100g, source, sg_dish_id, confidence, position)
  select p_meal_id, e.value ->> 'name', (e.value ->> 'grams')::numeric,
         (e.value ->> 'kcal_100g')::numeric, (e.value ->> 'protein_100g')::numeric,
         (e.value ->> 'carbs_100g')::numeric, (e.value ->> 'fat_100g')::numeric,
         e.value ->> 'source', (e.value ->> 'sg_dish_id')::bigint, e.value ->> 'confidence',
         (e.ordinality - 1)::int
  from jsonb_array_elements(p_items) with ordinality as e(value, ordinality);
end;
$$;

create function public.confirm_meal(p_meal_id uuid, p_items jsonb, p_meal_type text)
returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  perform public.replace_meal_items(p_meal_id, p_items);
  update public.meals set status = 'confirmed', meal_type = p_meal_type where id = p_meal_id;
  if not found then
    raise exception 'meal not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.replace_meal_items(uuid, jsonb) from public, anon;
revoke execute on function public.confirm_meal(uuid, jsonb, text) from public, anon;
grant execute on function public.replace_meal_items(uuid, jsonb) to authenticated;
grant execute on function public.confirm_meal(uuid, jsonb, text) to authenticated;
