-- 011: making it yours. Colors for catalogs, profiles and booths, paper and lettering for
-- words cards, and choices about how a profile looks.
-- Paste all of this into the Supabase SQL Editor and press Run, once. Safe while the old
-- version of the site is still up: everything here is new, and nothing is taken away.
begin;

alter table public.catalogs add column color text check (color in ('pistachio', 'yellow', 'sky', 'rose', 'lilac', 'apricot', 'mint'));
grant insert (color), update (color) on public.catalogs to authenticated;

alter table public.posts
  add column paper text check (paper in ('tab', 'ink', 'sky', 'rose', 'sand')),
  add column lettering text check (lettering in ('hand', 'type', 'book'));
grant update (paper, lettering) on public.posts to authenticated;

alter table public.profiles
  add column color text check (color in ('pistachio', 'yellow', 'sky', 'rose', 'lilac', 'apricot', 'mint')),
  add column photo_shape text check (photo_shape in ('square', 'tab')),
  add column grid smallint not null default 3 check (grid in (2, 3)),
  add column hidden text[] not null default '{}'
    check (hidden <@ array['cards', 'friends', 'streak', 'score'] and coalesce(cardinality(hidden), 0) <= 4);
grant update (color, photo_shape, grid, hidden) on public.profiles to authenticated;

-- Only how you see a booth. Nobody else's changes.
alter table public.booth_members
  add column color text check (color in ('pistachio', 'yellow', 'sky', 'rose', 'lilac', 'apricot', 'mint')),
  add column backdrop text check (backdrop in ('lines', 'dots', 'squares'));
grant update (color, backdrop) on public.booth_members to authenticated;

create or replace function public.card_details(p_posts uuid[]) returns jsonb
language sql stable set search_path = '' as $$
  with ids as materialized (select unnest(p_posts[1:100]) as id),
  notes as materialized (
    select c.id, c.post_id, c.user_id, c.body, c.photo_path, c.photo_width, c.photo_height, c.parent_id, c.created_at
    from public.comments c where c.post_id in (select id from ids)
  ), reactions as materialized (
    select l.post_id, l.user_id, l.kind, l.created_at from public.likes l where l.post_id in (select id from ids)
  ), beside as materialized (
    select w.post_id, w.user_id, w.joined from public.post_people w where w.post_id in (select id from ids)
  ), cards as materialized (
    select p.id, p.user_id, p.catalog_id, p.paper, p.lettering from public.posts p where p.id in (select id from ids)
  )
  select jsonb_build_object(
    'catalogs', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'color', c.color)), '[]')
      from public.catalogs c where c.id in (select catalog_id from cards)),
    'papers', (select coalesce(jsonb_agg(jsonb_build_object('post_id', p.id, 'paper', p.paper, 'lettering', p.lettering)), '[]')
      from cards p where p.paper is not null or p.lettering is not null),
    'media', (select coalesce(jsonb_agg(jsonb_build_object('post_id', m.post_id, 'position', m.position,
        'path', m.path, 'width', m.width, 'height', m.height, 'seconds', m.seconds, 'poster', m.poster)
        order by m.position), '[]')
      from public.post_media m where m.post_id in (select id from ids)),
    'options', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'post_id', o.post_id,
        'position', o.position, 'label', o.label) order by o.position), '[]')
      from public.poll_options o where o.post_id in (select id from ids)),
    'votes', (select coalesce(jsonb_agg(jsonb_build_object('post_id', v.post_id, 'option_id', v.option_id,
        'user_id', v.user_id)), '[]')
      from public.poll_votes v where v.post_id in (select id from ids)),
    'likes', (select coalesce(jsonb_agg(jsonb_build_object('post_id', r.post_id, 'user_id', r.user_id,
        'kind', r.kind) order by r.created_at desc), '[]') from reactions r),
    'comments', (select coalesce(jsonb_agg(to_jsonb(n) order by n.created_at), '[]') from notes n),
    'rules', (select coalesce(jsonb_agg(jsonb_build_object('post_id', u.post_id, 'mode', u.mode)), '[]')
      from public.post_rules u where u.post_id in (select id from ids)),
    'predictions', (select coalesce(jsonb_agg(jsonb_build_object('post_id', d.post_id, 'answer_id', d.answer_id)), '[]')
      from public.predictions d where d.post_id in (select id from ids)),
    'keeps', (select coalesce(jsonb_agg(k.post_id), '[]')
      from public.keeps k where k.post_id in (select id from ids)),
    'people', (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from beside b),
    'writable', (select coalesce(jsonb_agg(w), '[]') from public.can_write_on(p_posts[1:100]) w),
    'note_likes', (select coalesce(jsonb_agg(to_jsonb(l)), '[]') from public.note_likes(p_posts[1:100]) l),
    'profiles', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'username', f.username,
        'full_name', f.full_name, 'avatar_url', f.avatar_url, 'bio', f.bio)), '[]')
      from public.profiles f where f.id in (
        select user_id from cards union select user_id from notes
        union select user_id from reactions union select user_id from beside)))
$$;

create or replace function public.open_profile(p_username text default null, p_show text default 'cards')
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  me uuid := auth.uid();
  who public.profiles;
  cards jsonb;
  ids uuid[];
  mine boolean;
  stats jsonb;
begin
  select * into who from public.profiles p
  where case when p_username is null then p.id = me else p.username = p_username end;
  if who.id is null then return null; end if;
  mine := who.id = me;
  stats := public.profile_stats(who.id);
  -- A catalogs tab has no cards on it.
  if p_show <> 'catalogs' then
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'),
      array_agg(x.id order by x.created_at desc)
    into cards, ids from (
      select p.id, p.user_id, p.catalog_id, p.caption, p.image_url, p.created_at, p.notes_off, p.pinned_at,
        p.only_me, p.replies_off, p.note_likes_off, p.returned_from
      from public.posts p
      where case when p_show = 'together'
        then p.id in (select w.post_id from public.post_people w where w.user_id = who.id and w.joined)
        else p.user_id = who.id end
      order by p.created_at desc limit 60) x;
  end if;
  return jsonb_build_object(
    'person', jsonb_build_object('id', who.id, 'username', who.username, 'full_name', who.full_name,
      'avatar_url', who.avatar_url, 'bio', who.bio, 'cover_url', who.cover_url, 'link', who.link,
      'now_line', who.now_line, 'color', who.color, 'photo_shape', who.photo_shape,
      'grid', who.grid, 'hidden', who.hidden),
    'connection', (select jsonb_build_object('requester_id', c.requester_id, 'addressee_id', c.addressee_id,
        'status', c.status, 'agreed', c.agreed)
      from public.connections c
      where (c.requester_id = me and c.addressee_id = who.id) or (c.requester_id = who.id and c.addressee_id = me)),
    'blocked', exists (select 1 from public.blocks b where b.blocker_id = me and b.blocked_id = who.id),
    'quieted', exists (select 1 from public.quieted q where q.user_id = me and q.person_id = who.id),
    -- What someone keeps off their profile is still there for themselves.
    'streak', case when mine or not 'streak' = any (who.hidden) then
      (select to_jsonb(s) from public.get_streak(who.id) s) end,
    'stats', case when mine then stats
      else stats || case when 'cards' = any (who.hidden) then '{"cards": null}' else '{}'::jsonb end
        || case when 'friends' = any (who.hidden) then '{"friends": null}' else '{}'::jsonb end end,
    'score', case when mine or not 'score' = any (who.hidden) then
      (select to_jsonb(g) from public.guess_score(who.id) g) end,
    'pages', (select f.filled from public.pages_filled(array[who.id]) f),
    'rows', coalesce(cards, '[]'),
    'details', case when ids is not null then public.card_details(ids) end);
end $$;

commit;
