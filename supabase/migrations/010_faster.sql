-- Faster pages: smaller copies of photos, and one trip to the database where there were several.
-- Run after 009_regulars.sql.
-- Runs as one transaction: if anything fails, nothing changes.
--
-- The three functions that gather a page run as the person asking, so every rule about
-- who may see what applies inside them exactly as it did before.
begin;

-- Smaller copies ------------------------------------------------------------------
-- Next to photo.jpg there may now be photo_m.jpg and photo_s.jpg. Whoever may see the
-- photo may see its copies, and nobody else.

create function private.original(file text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(file, '_[ms]\.jpg$', '.jpg')
$$;

create or replace function private.may_upload(bucket text, file text) returns boolean
language sql stable security definer set search_path = '' as $$
  select file ~ ('^' || auth.uid() || '/[0-9a-f-]{36}' || case bucket
      when 'voice' then '\.(m4a|webm|ogg|mp4)' when 'videos' then '\.(mp4|webm)'
      when 'post-media' then '(_[ms])?\.jpg' else '\.jpg' end || '$')
    and private.has_settings(auth.uid())
    -- Three files for every photo, so three times as many.
    and (select case bucket when 'videos'
        then count(*) < 500 and count(*) filter (where created_at > now() - interval '1 day') < 40
        when 'post-media'
        then count(*) < 15000 and count(*) filter (where created_at > now() - interval '1 day') < 9000
        else count(*) < 5000 and count(*) filter (where created_at > now() - interval '1 day') < 3000 end
      from storage.objects where bucket_id = bucket and name like auth.uid() || '/%')
$$;

alter policy "See post photos you have access to" on storage.objects
  using (bucket_id = 'post-media' and (split_part(name, '/', 1) = (select auth.uid())::text
    or private.can_see_media(private.original(name))));
alter policy "See photos and voice shared in notes and booths" on storage.objects
  using (bucket_id in ('post-media', 'voice') and private.can_see_shared_file(private.original(name)));

-- One trip per page -----------------------------------------------------------------

-- Everything that goes on these cards besides the cards themselves.
create function public.card_details(p_posts uuid[]) returns jsonb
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
    select p.user_id, p.catalog_id from public.posts p where p.id in (select id from ids)
  )
  select jsonb_build_object(
    'catalogs', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title)), '[]')
      from public.catalogs c where c.id in (select catalog_id from cards)),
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

create function public.open_drawer(p_before timestamptz default null, p_limit int default 20, p_show text default 'all')
returns jsonb language sql stable set search_path = '' as $$
  -- One more than fits, to know whether there are older ones.
  with found as materialized (select * from public.drawer(p_before, least(p_limit, 40) + 1, p_show))
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at desc) from found f), '[]'),
    'added', (select count(*) from public.connections c
      where c.addressee_id = auth.uid() and c.status = 'pending' and c.agreed),
    'details', public.card_details((select (array_agg(f.id order by f.created_at desc))[1:p_limit] from found f)))
$$;

create function public.open_profile(p_username text default null, p_show text default 'cards')
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  me uuid := auth.uid();
  who public.profiles;
  cards jsonb;
  ids uuid[];
begin
  select * into who from public.profiles p
  where case when p_username is null then p.id = me else p.username = p_username end;
  if who.id is null then return null; end if;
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
      'now_line', who.now_line),
    'connection', (select jsonb_build_object('requester_id', c.requester_id, 'addressee_id', c.addressee_id,
        'status', c.status, 'agreed', c.agreed)
      from public.connections c
      where (c.requester_id = me and c.addressee_id = who.id) or (c.requester_id = who.id and c.addressee_id = me)),
    'blocked', exists (select 1 from public.blocks b where b.blocker_id = me and b.blocked_id = who.id),
    'quieted', exists (select 1 from public.quieted q where q.user_id = me and q.person_id = who.id),
    'streak', (select to_jsonb(s) from public.get_streak(who.id) s),
    'stats', public.profile_stats(who.id),
    'score', (select to_jsonb(g) from public.guess_score(who.id) g),
    'pages', (select f.filled from public.pages_filled(array[who.id]) f),
    'rows', coalesce(cards, '[]'),
    'details', case when ids is not null then public.card_details(ids) end);
end $$;

-- The dots, the Booth count and the streak around every page.
create function public.my_frame() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'booths', public.booths_waiting(),
    'requests', (select count(*) from public.connections c
      where c.addressee_id = auth.uid() and c.status = 'pending'),
    'unread', (select count(*) from public.notifications n where n.user_id = auth.uid() and n.read_at is null),
    'streak', (select to_jsonb(s) from public.get_streak(auth.uid()) s))
$$;

revoke all on function private.original(text), private.may_upload(text, text) from public;
grant execute on function private.original(text), private.may_upload(text, text) to authenticated;
revoke all on function public.card_details(uuid[]), public.open_drawer(timestamptz, int, text),
  public.open_profile(text, text), public.my_frame() from public, anon;
grant execute on function public.card_details(uuid[]), public.open_drawer(timestamptz, int, text),
  public.open_profile(text, text), public.my_frame() to authenticated;

commit;
