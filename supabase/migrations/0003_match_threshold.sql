-- Plan amendment (final review): raise the match_dish trigram threshold from 0.45 to 0.7.
-- At 0.45 generic names matched unrelated HPB rows (e.g. "white rice" -> "Steamed chicken rice").
-- Identical to the 0001 definition except for the threshold.
create or replace function public.match_dish(q text)
returns table (id bigint, name text, score real)
language sql stable set search_path = ''
as $$
  select d.id, d.name, max(extensions.similarity(lower(c.cand), lower(q)))::real as score
  from public.sg_dishes d
  cross join lateral unnest(array[d.name] || d.aliases) as c(cand)
  where public.is_allowed()
  group by d.id, d.name
  having max(extensions.similarity(lower(c.cand), lower(q))) >= 0.7
  order by score desc, d.id
  limit 1;
$$;
revoke execute on function public.match_dish(text) from public, anon;
grant execute on function public.match_dish(text) to authenticated;
