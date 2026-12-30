-- 017: what the Home Screen widgets may show. Paste into the Supabase SQL Editor and press
-- Run, after 014. Running it twice is fine.
begin;

-- The three newest cards from your regulars. A Home Screen can be seen over a shoulder, so
-- this leaves out more than the Drawer does: "Only me" cards, and anything someone under 18
-- chose to keep to a few people. The widgets can't tell, so it's decided here.
create or replace function public.widget_cards()
returns table (id uuid, name text, words text, path text, at timestamptz, color text)
language sql stable security definer set search_path = '' as $$
  select d.id, coalesce(nullif(p.full_name, ''), p.username), left(d.caption, 280),
    (select m.path from public.post_media m where m.post_id = d.id order by m.position limit 1),
    d.created_at, c.color
  from public.drawer(null, 40, 'all') d
    join public.profiles p on p.id = d.user_id
    left join public.catalogs c on c.id = d.catalog_id
  where auth.uid() is not null and d.user_id <> auth.uid()
    and private.is_friend(d.user_id) and private.can_see_post(d.id)
    and not d.only_me
    and ((private.is_adult(d.user_id) and not private.from_before_18(d.user_id, d.created_at)) or not (private.catalog_is_private(d.catalog_id)
      or exists (select 1 from public.post_rules r where r.post_id = d.id)))
  order by d.created_at desc limit 3
$$;
revoke all on function public.widget_cards() from public, anon;
grant execute on function public.widget_cards() to authenticated;

commit;
