-- 015: taking your things with you.
--   "Download your things" in Settings needs two lists that the app has never had to show:
--   every slip you wrote, in booths you've left too, and the Missing Pages you filled.
--   Both only ever give back what the person asking made.
-- Paste all of this into the Supabase SQL Editor and press Run. It either all works or
-- changes nothing, and running it twice is fine.
begin;

create index if not exists slips_user on public.slips (user_id, id);

create or replace function public.my_slips(p_after uuid default null, p_limit int default 500)
returns table (id uuid, booth_id uuid, body text, photo_path text, video_path text, voice_path text,
  shared_card boolean, created_at timestamptz, edited_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.booth_id, s.body, s.photo_path, s.video_path, s.voice_path,
    s.post_id is not null, s.created_at, s.edited_at
  from public.slips s
  where s.user_id = auth.uid() and s.event is null and not s.taken_back
    and (p_after is null or s.id > p_after)
  order by s.id limit greatest(1, least(p_limit, 1000))
$$;

create or replace function public.my_filled_pages(p_after uuid default null, p_limit int default 500)
returns table (id uuid, month date, path text, caption text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.id, m.month, m.path, m.caption, m.created_at
  from public.missing_pages m
  where m.author_id = auth.uid() and (p_after is null or m.id > p_after)
  order by m.id limit greatest(1, least(p_limit, 1000))
$$;

revoke all on function public.my_slips(uuid, int), public.my_filled_pages(uuid, int) from public, anon, authenticated;
grant execute on function public.my_slips(uuid, int), public.my_filled_pages(uuid, int) to authenticated;

commit;
