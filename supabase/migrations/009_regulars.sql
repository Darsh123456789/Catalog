-- One-way friends, videos, stickies (temporary cards), shared cards, note likes and
-- replies, taking a catalog apart, video calls, and fuller profiles.
-- Run after 008_advisor_fixes.sql.
-- Runs as one transaction: if anything fails, nothing changes.
begin;

-- Friends --------------------------------------------------------------------------
-- Adding someone takes effect at once, in one direction: they see your cards. You see
-- theirs when they add you back, which is what "accepted" has always meant.
-- `agreed` is false while someone who wants to be asked first hasn't answered, and
-- always when someone under 18 adds an adult: their cards wait until the adult adds back.

alter table public.connections add column agreed boolean not null default true;
update public.connections set agreed = false where status = 'pending'; -- sent under the old rules
alter table public.account_settings
  add column ask_first boolean not null default false,
  alter column streak_target set default 1;
update public.account_settings set streak_target = 1 where streak_target = 3; -- the old default
grant update (ask_first) on public.account_settings to authenticated;

create function private.set_agreed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.agreed := not coalesce((select ask_first from public.account_settings
      where user_id = new.addressee_id), true)
    and (private.is_adult(new.requester_id) or not private.is_adult(new.addressee_id));
  return new;
end $$;
create trigger set_agreed before insert on public.connections
  for each row execute function private.set_agreed();

create function private.shares_with(author uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.connections
    where (requester_id = author and addressee_id = viewer and (status = 'accepted' or agreed))
       or (requester_id = viewer and addressee_id = author and status = 'accepted'))
$$;

-- "Let them in" without adding them back.
create function public.let_in(p_person uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.connections set agreed = true
  where requester_id = p_person and addressee_id = auth.uid() and status = 'pending'
    and (private.is_adult(p_person) or not private.is_adult(auth.uid()));
  delete from public.notifications where user_id = auth.uid() and actor_id = p_person and kind = 'request';
end $$;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'request', 'added', 'accepted', 'post', 'like', 'comment', 'reply', 'note_like', 'with',
  'invite', 'joined', 'catalog_post', 'opened', 'returned', 'turn', 'turn_missed',
  'turn_declined', 'page', 'issue', 'resolved'));

create or replace function private.notify_connection()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' then
    insert into public.notifications (user_id, actor_id, kind)
    values (new.addressee_id, new.requester_id, case when new.agreed then 'added' else 'request' end);
  elsif tg_op = 'UPDATE' then
    if new.status = old.status then return null; end if;
    delete from public.notifications where kind in ('request', 'added')
      and user_id = new.addressee_id and actor_id = new.requester_id;
    insert into public.notifications (user_id, actor_id, kind)
    values (new.requester_id, new.addressee_id, 'accepted');
  else
    delete from public.notifications where kind in ('request', 'added', 'accepted')
      and ((user_id = old.addressee_id and actor_id = old.requester_id)
        or (user_id = old.requester_id and actor_id = old.addressee_id));
  end if;
  return null;
end $function$;

-- Cards ----------------------------------------------------------------------------

alter table public.posts
  add column only_me boolean not null default false,
  add column replies_off boolean not null default false,
  add column note_likes_off boolean not null default false,
  -- The title of a deleted catalog this came back from, until its author decides.
  add column returned_from text check (char_length(returned_from) <= 80);
grant update (only_me, replies_off, note_likes_off, returned_from) on public.posts to authenticated;

alter table public.post_media
  add column seconds int check (seconds between 1 and 61), -- set on videos
  add column poster text unique,
  add constraint videos_have_posters check ((seconds is null) = (poster is null));
drop policy "Add photos to your own posts" on public.post_media;
create policy "Add photos to your own posts" on public.post_media for insert to authenticated
  with check (private.owns_post(post_id) and private.in_own_folder(path) and private.in_own_folder(poster));

-- People who are on a card with its author.
create table public.post_people (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index post_people_user on public.post_people (user_id);

create function private.is_on(pid uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.post_people where post_id = pid and user_id = person)
$$;

-- Once someone says yes to being on a card, their friends see it too: but only an open
-- card, and never across a block or between an adult and someone under 18 who aren't friends.
create function private.off_cards_on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.post_people w using public.posts p where p.id = w.post_id
    and ((p.user_id = new.blocker_id and w.user_id = new.blocked_id)
      or (p.user_id = new.blocked_id and w.user_id = new.blocker_id));
  return null;
end $$;
create trigger off_cards_on_block after insert on public.blocks
  for each row execute function private.off_cards_on_block();

create function private.through_someone(pid uuid, author uuid, cid uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select cid is null and not private.has_rule(pid) and private.can_share_space(viewer, author)
    and exists (select 1 from public.post_people w where w.post_id = pid and w.joined
      and private.are_friends(w.user_id, viewer))
$$;

create function private.sees_card(pid uuid, author uuid, cid uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (private.can_see(author, cid) and private.rule_allows(pid, viewer))
    or (not coalesce((select only_me from public.posts where id = pid), true)
      and not private.is_blocked(author)
      and (private.is_on(pid, viewer) or private.through_someone(pid, author, cid, viewer)))
$$;

create or replace function private.can_see(author uuid, cid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select author = auth.uid() or (not private.catalog_is_sealed(cid) and (
    (private.shares_with(author, auth.uid()) and not private.catalog_is_private(cid))
    or (private.in_catalog(cid) and private.can_share_space(auth.uid(), author))))
$function$;
create or replace function private.rule_allows(pid uuid, viewer uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select not coalesce((select only_me from public.posts where id = pid), false) and coalesce((
    select (r.mode = 'only') = exists (select 1 from public.post_rule_people p
      where p.post_id = pid and p.user_id = viewer)
    from public.post_rules r where r.post_id = pid), true)
$function$;
create or replace function private.has_rule(pid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.post_rules where post_id = pid)
    or exists (select 1 from public.posts where id = pid and only_me)
$function$;
create or replace function private.can_see_post(pid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.posts p where p.id = pid and (p.user_id = auth.uid()
    or private.sees_card(p.id, p.user_id, p.catalog_id, auth.uid())))
$function$;

drop policy "See your posts, and others' posts you are allowed to" on public.posts;
create policy "See your posts, and others' posts you are allowed to" on public.posts for select to authenticated
  using (user_id = (select auth.uid()) or private.sees_card(id, user_id, catalog_id, (select auth.uid())));


drop policy "See your catalogs, shared ones and friends' open ones" on public.catalogs;
create policy "See your catalogs, shared ones and friends' open ones" on public.catalogs for select to authenticated
  using (user_id = (select auth.uid()) or private.is_invited(id)
    or (not is_private and private.shares_with(user_id, (select auth.uid()))));

create or replace function private.can_see_media(media_path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.post_media m join public.posts p on p.id = m.post_id
    where media_path in (m.path, m.poster) and (
      private.can_see_post(p.id)
      or (private.can_explore(p.user_id) and private.explore_may_use(p.catalog_id)
        and not private.has_rule(p.id)
        and m.seconds is null and m.position < ((select count(*) from public.post_media x
          where x.post_id = p.id) + 4) / 5)))
  or exists (select 1 from public.missing_pages g
    where g.path = media_path and private.can_see_page(g))
$function$;
drop function public.create_post(text, uuid, jsonb, text[], timestamptz, text, uuid[]);
create function public.create_post(
  p_caption text, p_catalog_id uuid, p_media jsonb, p_options text[],
  p_created_at timestamptz default null, p_audience text default 'everyone',
  p_people uuid[] default null, p_with uuid[] default null
) returns uuid language plpgsql set search_path = '' as $$
declare
  new_id uuid := gen_random_uuid();
  photo_count int := jsonb_array_length(coalesce(p_media, '[]'));
  option_count int := coalesce(cardinality(p_options), 0);
begin
  if photo_count > 10 then raise exception 'A card can have up to 10 photos and videos.'; end if;
  if option_count not in (0, 2, 3, 4) then raise exception 'A poll needs 2 to 4 options.'; end if;
  if char_length(p_caption) > 2200 then raise exception 'That caption is too long.'; end if;
  if coalesce(btrim(p_caption), '') = '' and (photo_count = 0 or option_count > 0) then
    raise exception 'Write something first.';
  end if;

  insert into public.posts (id, user_id, catalog_id, caption, created_at)
  values (new_id, auth.uid(), p_catalog_id, nullif(btrim(p_caption), ''),
    least(coalesce(p_created_at, now()), now()));

  insert into public.post_media (post_id, position, path, width, height, seconds, poster)
  select new_id, i - 1, m->>'path', (m->>'width')::int, (m->>'height')::int,
    (m->>'seconds')::int, m->>'poster'
  from jsonb_array_elements(coalesce(p_media, '[]')) with ordinality as t(m, i);

  insert into public.poll_options (post_id, position, label)
  select new_id, i - 1, btrim(label)
  from unnest(coalesce(p_options, '{}')) with ordinality as t(label, i);

  if p_audience = 'me' then
    update public.posts set only_me = true where id = new_id;
  elsif coalesce(p_audience, 'everyone') <> 'everyone' then
    perform public.set_audience(new_id, p_audience, p_people);
  end if;
  if coalesce(cardinality(p_with), 0) > 0 then perform private.put_on(new_id, p_with); end if;
  return new_id;
end $$;

create or replace function public.set_audience(p_post uuid, p_audience text, p_people uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.owns_post(p_post) then raise exception 'That isn''t your post.'; end if;
  update public.posts set only_me = coalesce(p_audience, '') = 'me', returned_from = null where id = p_post;
  perform private.write_rule(p_post, nullif(p_audience, 'me'), p_people);
  -- Someone who can no longer see it shouldn't be told about it.
  delete from public.notifications n
  where n.post_id = p_post and n.user_id <> auth.uid() and not private.rule_allows(p_post, n.user_id);
end $function$;

create function private.put_on(pid uuid, p_people uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  person uuid;
begin
  if not private.owns_post(pid) then raise exception 'That card isn''t yours.' using errcode = '42501'; end if;
  if exists (select 1 from public.posts where id = pid and (only_me or catalog_id is not null)) then
    raise exception 'You can only put people on a card that isn''t private or in a catalog.';
  end if;
  if cardinality(p_people) > 10 then raise exception 'You can put up to 10 people on a card.'; end if;
  foreach person in array p_people loop
    continue when not private.is_friend(person);
    insert into public.post_people (post_id, user_id) values (pid, person) on conflict do nothing;
    if found then
      insert into public.notifications (user_id, actor_id, kind, post_id) values (person, auth.uid(), 'with', pid);
    end if;
  end loop;
end $$;

-- Say yes, or take yourself off. The author can take anyone off.
create function public.answer_with(p_post uuid, p_yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_yes then
    update public.post_people set joined = true where post_id = p_post and user_id = auth.uid();
  else
    delete from public.post_people where post_id = p_post and user_id = auth.uid();
    delete from public.notifications where post_id = p_post and user_id = auth.uid() and kind = 'with';
  end if;
end $$;

drop function public.drawer(timestamptz, int);
create function public.drawer(p_before timestamptz default null, p_limit int default 21, p_show text default 'all')
returns table (id uuid, user_id uuid, catalog_id uuid, caption text, image_url text,
  created_at timestamptz, notes_off boolean, pinned_at timestamptz, only_me boolean,
  replies_off boolean, note_likes_off boolean, returned_from text)
language sql stable security definer set search_path = '' as $$
  with friends as (
    select case when c.requester_id = auth.uid() then c.addressee_id else c.requester_id end as id
    from public.connections c
    where c.status = 'accepted' and auth.uid() in (c.requester_id, c.addressee_id)
  ), authors as (
    -- People who added you and whom you haven't added back have a tab of their own, so
    -- nobody can push their cards in among your friends'.
    select c.requester_id as id from public.connections c
    where p_show = 'added' and c.addressee_id = auth.uid() and c.status = 'pending' and c.agreed
    union
    select f.id from friends f where p_show = 'all'
    union
    select auth.uid() where p_show in ('all', 'mine')
  ), shared as (
    select c.id from public.catalogs c where p_show in ('all', 'catalogs') and c.user_id = auth.uid()
    union
    select m.catalog_id from public.catalog_members m
    where p_show in ('all', 'catalogs') and m.user_id = auth.uid() and m.status = 'joined'
  ), on_them as (
    select w.post_id as id from public.post_people w
    where p_show = 'all' and (w.user_id = auth.uid() or (w.joined and w.user_id in (select f.id from friends f)))
  ), found as (
    select p.id from authors a cross join lateral (
      select x.id from public.posts x
      where x.user_id = a.id and x.created_at < coalesce(p_before, 'infinity')
        and (x.user_id = auth.uid() or private.sees_card(x.id, x.user_id, x.catalog_id, auth.uid()))
      order by x.created_at desc limit least(p_limit, 50) * 2) p
    union
    select p.id from shared s cross join lateral (
      select x.id from public.posts x
      where x.catalog_id = s.id and x.created_at < coalesce(p_before, 'infinity')
        and (x.user_id = auth.uid() or private.sees_card(x.id, x.user_id, x.catalog_id, auth.uid()))
      order by x.created_at desc limit least(p_limit, 50) * 2) p
    union
    select x.id from public.posts x
    where x.id in (select o.id from on_them o) and x.created_at < coalesce(p_before, 'infinity')
      and (x.user_id = auth.uid() or private.sees_card(x.id, x.user_id, x.catalog_id, auth.uid()))
  )
  select p.id, p.user_id, p.catalog_id, p.caption, p.image_url, p.created_at, p.notes_off, p.pinned_at,
    p.only_me, p.replies_off, p.note_likes_off, p.returned_from
  from found f join public.posts p on p.id = f.id
  where p.returned_from is null
    and not exists (select 1 from public.hidden_posts h where h.user_id = auth.uid() and h.post_id = p.id)
    and not exists (select 1 from public.quieted q where q.user_id = auth.uid() and q.person_id = p.user_id)
  order by p.created_at desc limit least(p_limit, 50)
$$;

create or replace function public.explore_posts()
 RETURNS TABLE(post_id uuid, author_id uuid, username text, full_name text, avatar_url text, caption text, created_at timestamp with time zone, photo_count integer, preview jsonb, mutual_friends integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with friends as (
    select case when c.requester_id = auth.uid() then c.addressee_id else c.requester_id end as id
    from public.connections c
    where c.status = 'accepted' and auth.uid() in (c.requester_id, c.addressee_id)
  ), second as (
    select x.id, count(*)::int as mutual from (
      select c.addressee_id as id from friends f join public.connections c
        on c.requester_id = f.id and c.status = 'accepted'
      union all
      select c.requester_id from friends f join public.connections c
        on c.addressee_id = f.id and c.status = 'accepted') x
    group by x.id order by mutual desc limit 300
  ), lately as (
    select distinct r.user_id as id from (
      select p.user_id from public.posts p order by p.created_at desc limit 3000) r limit 300
  ), pool as (
    select id, mutual from second
    union all
    select id, 0 from lately where id not in (select id from second)
  ), latest as (
    select l.*, pool.mutual from pool cross join lateral (
      select p.* from public.posts p
      where p.user_id = pool.id and private.explore_may_use(p.catalog_id) and not private.has_rule(p.id)
        and exists (select 1 from public.post_media m
          where m.post_id = p.id and m.position = 0 and m.seconds is null)
        and not exists (select 1 from public.reports r where r.reporter_id = auth.uid() and r.post_id = p.id)
      order by p.created_at desc limit 1) l
    where private.can_explore(pool.id)
      and not exists (select 1 from public.connections c
        where (c.requester_id = auth.uid() and c.addressee_id = pool.id)
           or (c.requester_id = pool.id and c.addressee_id = auth.uid()))
    order by pool.mutual desc, l.created_at desc limit 20
  )
  select l.id, l.user_id, pr.username, pr.full_name, pr.avatar_url, l.caption, l.created_at, n.photos,
    (select jsonb_agg(jsonb_build_object('path', m.path, 'width', m.width, 'height', m.height)
        order by m.position)
      from public.post_media m where m.post_id = l.id and m.seconds is null and m.position < (n.photos + 4) / 5),
    l.mutual
  from latest l join public.profiles pr on pr.id = l.user_id
  cross join lateral (select count(*)::int as photos from public.post_media m where m.post_id = l.id) n
  order by l.mutual desc, l.created_at desc
$function$;

-- Notes ----------------------------------------------------------------------------

alter table public.comments
  add column parent_id uuid references public.comments(id) on delete cascade;
create index comments_parent on public.comments (parent_id);
grant insert (parent_id) on public.comments to authenticated;
create table public.comment_likes (
  comment_id uuid not null references public.comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index comment_likes_user on public.comment_likes (user_id);
-- People who can see a card but can't write, reply or like on it. They aren't told.
create table public.post_limits (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (post_id, user_id)
);
create index post_limits_user on public.post_limits (user_id);

create function private.is_limited(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.post_limits where post_id = pid and user_id = auth.uid())
$$;
create or replace function private.takes_notes(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts where id = pid and not notes_off) and not private.is_limited(pid)
$$;
create function private.takes_reply(pid uuid, parent uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select parent is null or exists (select 1 from public.comments c join public.posts p on p.id = c.post_id
    where c.id = parent and c.post_id = pid and c.parent_id is null
      and not p.replies_off and private.can_see_note(pid, c.user_id))
$$;
create function private.likes_note(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.comments c join public.posts p on p.id = c.post_id
    where c.id = cid and not p.note_likes_off and private.can_see_note(p.id, c.user_id)
      and not private.is_limited(p.id))
$$;
create function private.sees_note_id(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.comments c where c.id = cid
    and (c.user_id = auth.uid() or private.can_see_note(c.post_id, c.user_id)))
$$;
-- Which of these cards you can write notes on.
create function public.can_write_on(p_posts uuid[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select pid from unnest(p_posts[1:100]) pid where private.can_see_post(pid) and private.takes_notes(pid)
$$;

-- How many likes each note on these cards has, and whether one is yours.
create function public.note_likes(p_posts uuid[]) returns table (note_id uuid, likes int, mine boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, count(*)::int, bool_or(l.user_id = auth.uid())
  from public.comments c join public.comment_likes l on l.comment_id = c.id
  where c.post_id = any (p_posts[1:100]) and private.can_see_note(c.post_id, c.user_id)
  group by c.id
$$;

drop policy "Comment" on public.comments;
create policy "Comment" on public.comments for insert to authenticated
  with check (user_id = (select auth.uid()) and private.can_see_post(post_id)
    and private.takes_notes(post_id) and private.takes_reply(post_id, parent_id)
    and private.in_own_folder(photo_path));

create or replace function private.notify_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  words text := coalesce(left(nullif(btrim(new.body), ''), 80), 'Photo');
begin
  insert into public.notifications (user_id, actor_id, kind, post_id, detail)
  select c.user_id, new.user_id, 'reply', new.post_id, words
  from public.comments c join public.account_settings s on s.user_id = c.user_id and s.notify_comments
  where c.id = new.parent_id and c.user_id <> new.user_id
    and private.can_share_space(c.user_id, new.user_id);
  insert into public.notifications (user_id, actor_id, kind, post_id, detail)
  select p.user_id, new.user_id, 'comment', p.id, words
  from public.posts p join public.account_settings s on s.user_id = p.user_id and s.notify_comments
  where p.id = new.post_id and p.user_id <> new.user_id
    -- Not twice, when it answers a note of the author's.
    and not exists (select 1 from public.comments c where c.id = new.parent_id and c.user_id = p.user_id);
  return null;
end $$;

create function private.notify_note_like() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, actor_id, kind, post_id, detail)
  select c.user_id, new.user_id, 'note_like', c.post_id, coalesce(left(nullif(btrim(c.body), ''), 80), 'Photo')
  from public.comments c join public.account_settings s on s.user_id = c.user_id and s.notify_likes
  where c.id = new.comment_id and c.user_id <> new.user_id
    and not exists (select 1 from public.notifications n where n.kind = 'note_like'
      and n.user_id = c.user_id and n.actor_id = new.user_id and n.post_id = c.post_id
      and n.created_at > now() - interval '1 day');
  return null;
end $$;
create trigger notify_note_like after insert on public.comment_likes
  for each row execute function private.notify_note_like();
create trigger throttle before insert on public.comment_likes
  for each row execute function private.throttle_row('600');

-- Taking a catalog apart -------------------------------------------------------------
-- The owner decides about each of their own cards. Anyone else's go back to them, seen
-- by nobody but them until they decide too.
create function public.delete_catalog(p_catalog uuid, p_public uuid[], p_private uuid[], p_delete uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.catalogs;
  files jsonb;
begin
  select * into c from public.catalogs where id = p_catalog and user_id = auth.uid() for update;
  if c.id is null then raise exception 'That catalog isn''t yours.' using errcode = '42501'; end if;
  if exists (select 1 from public.posts p where p.catalog_id = c.id and p.user_id = auth.uid()
    and p.id <> all (coalesce(p_public, '{}') || coalesce(p_private, '{}') || coalesce(p_delete, '{}'))) then
    raise exception 'Decide about every card first.';
  end if;
  select coalesce(jsonb_agg(f), '[]') into files from (
    select unnest(array[m.path, m.poster]) as f from public.post_media m join public.posts p on p.id = m.post_id
    where p.catalog_id = c.id and p.user_id = auth.uid() and p.id = any (p_delete)) x where f is not null;
  delete from public.posts where catalog_id = c.id and user_id = auth.uid() and id = any (p_delete);
  update public.posts set catalog_id = null, only_me = not (id = any (coalesce(p_public, '{}')))
  where catalog_id = c.id and user_id = auth.uid();

  insert into public.notifications (user_id, actor_id, kind, detail)
  select distinct p.user_id, auth.uid(), 'returned', left(c.title, 80)
  from public.posts p where p.catalog_id = c.id;
  update public.posts set catalog_id = null, only_me = true, returned_from = left(c.title, 80)
  where catalog_id = c.id;

  delete from public.notifications where catalog_id = c.id;
  delete from public.catalogs where id = c.id;
  return files;
end $$;

-- Stickies: a photo, a video or a few words that fall off after a day ------------------

create table public.stickies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  path text unique,
  poster text unique,
  seconds int check (seconds between 1 and 61),
  width int check (width > 0),
  height int check (height > 0),
  body text check (char_length(btrim(body)) between 1 and 280),
  paper text not null default 'tab' check (paper in ('tab', 'ink', 'sky', 'rose', 'sand')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '1 day',
  check (path is not null or body is not null),
  check ((seconds is null) = (poster is null)),
  check (num_nonnulls(path, width, height) in (0, 3))
);
create index stickies_user on public.stickies (user_id, created_at);
create table public.sticky_views (
  sticky_id uuid not null references public.stickies(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  at timestamptz not null default now(),
  primary key (sticky_id, user_id)
);
create index sticky_views_user on public.sticky_views (user_id);
create trigger throttle before insert on public.stickies
  for each row execute function private.throttle_row('30');

create function private.sees_sticky(k public.stickies) returns boolean
language sql stable security definer set search_path = '' as $$
  select k.user_id = auth.uid() or (k.expires_at > now() and private.shares_with(k.user_id, auth.uid())
    and not private.is_blocked(k.user_id))
$$;
create function private.sees_sticky_id(kid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stickies k where k.id = kid and private.sees_sticky(k))
$$;

-- Everyone's stickies you can see, yours first, then the ones you haven't looked at.
create function public.sticky_row() returns table (
  id uuid, user_id uuid, username text, full_name text, avatar_url text, path text, poster text,
  seconds int, width int, height int, body text, paper text, created_at timestamptz, seen boolean, views int
) language sql stable security definer set search_path = '' as $$
  with people as (
    select auth.uid() as id
    union
    select case when c.requester_id = auth.uid() then c.addressee_id else c.requester_id end
    from public.connections c where auth.uid() in (c.requester_id, c.addressee_id) and c.status = 'accepted'
  )
  select k.id, k.user_id, p.username, p.full_name, p.avatar_url, k.path, k.poster, k.seconds,
    k.width, k.height, k.body, k.paper, k.created_at,
    k.user_id = auth.uid() or exists (select 1 from public.sticky_views v
      where v.sticky_id = k.id and v.user_id = auth.uid()),
    case when k.user_id = auth.uid() then (select count(*)::int from public.sticky_views v where v.sticky_id = k.id) end
  from people join public.stickies k on k.user_id = people.id and k.expires_at > now()
  join public.profiles p on p.id = k.user_id
  where private.sees_sticky(k) and not exists (select 1 from public.quieted q
    where q.user_id = auth.uid() and q.person_id = k.user_id)
  order by k.created_at limit 200
$$;

-- The Booth ---------------------------------------------------------------------------

alter table public.slips
  add column video_path text unique,
  add column video_seconds int check (video_seconds between 1 and 61),
  add column edited_at timestamptz,
  add constraint slip_videos_have_posters check (
    num_nonnulls(video_path, video_seconds) in (0, 2) and (video_path is null or photo_path is not null));
grant insert (video_path, video_seconds) on public.slips to authenticated;
drop policy "Pass a slip" on public.slips;
create policy "Pass a slip" on public.slips for insert to authenticated
  with check (user_id = (select auth.uid()) and private.can_talk(booth_id)
    and private.in_own_folder(photo_path) and private.in_own_folder(voice_path)
    and private.in_own_folder(video_path)
    and (post_id is null or private.can_see_post(post_id)));

create function public.edit_slip(p_slip uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.slips set body = btrim(p_body), edited_at = now()
  where id = p_slip and user_id = auth.uid() and event is null and not taken_back
    and body is not null and created_at > now() - interval '1 hour';
  if not found then raise exception 'You can change a slip for an hour after passing it.'; end if;
end $$;

create or replace function private.clear_slip(sid uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  delete from public.slip_reactions where slip_id = sid;
  update public.slips set taken_back = true, body = null, photo_path = null, photo_width = null,
    photo_height = null, voice_path = null, voice_seconds = null, video_path = null, video_seconds = null, post_id = null, reply_to = null,
    carved_at = null
  where id = sid
$function$;
create or replace function public.my_booths(p_booth uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, title text, is_group boolean, muted boolean, last_at timestamp with time zone, open boolean, people jsonb, last jsonb, unread integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select b.id, b.title, b.is_group, me.muted, b.last_at, private.can_talk(b.id),
    (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username,
        'full_name', p.full_name, 'avatar_url', p.avatar_url, 'read_at', m.read_at)
        order by m.joined_at, p.username), '[]')
      from public.booth_members m join public.profiles p on p.id = m.user_id
      where m.booth_id = b.id and m.user_id <> auth.uid()),
    to_jsonb(l),
    (select count(*)::int from (select 1 from public.slips s
      where s.booth_id = b.id and s.created_at > me.read_at and s.user_id <> auth.uid()
        and (s.event is null or s.event = 'missed') and not s.taken_back
        and private.sees_slip(auth.uid(), s.booth_id, s.user_id, s.created_at) limit 100) n)
  from public.booth_members me join public.booths b on b.id = me.booth_id
  left join lateral (select s.user_id, left(s.body, 120) as body, s.event, s.taken_back,
      s.photo_path is not null as photo, s.video_path is not null as video, s.voice_path is not null as voice,
      s.post_id is not null as card
    from public.slips s where s.booth_id = b.id
      and private.sees_slip(auth.uid(), s.booth_id, s.user_id, s.created_at)
    order by s.created_at desc limit 1) l on true
  where me.user_id = auth.uid() and (p_booth is null or b.id = p_booth)
    and (p_booth is not null or b.is_group or l.user_id is not null)
  order by b.last_at desc limit 200
$function$;
create or replace function public.take_back(p_slip uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  s public.slips;
begin
  select * into s from public.slips where id = p_slip and user_id = auth.uid() and event is null;
  if s.id is null then raise exception 'That isn''t yours.' using errcode = '42501'; end if;
  perform private.clear_slip(p_slip);
  return jsonb_build_object('photo', s.photo_path, 'voice', s.voice_path, 'video', s.video_path);
end $function$;
create or replace function private.after_slip()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  person record;
  booth public.booths;
  note jsonb := jsonb_build_object('id', new.id, 'booth_id', new.booth_id, 'user_id', new.user_id,
    'fresh', tg_op = 'INSERT');
begin
  perform private.tell_booth(new.booth_id, 'slip', note);
  if tg_op = 'UPDATE' then return null; end if;
  update public.booths set last_at = new.created_at where id = new.booth_id returning * into booth;
  update public.booth_members set read_at = greatest(read_at, new.created_at)
  where booth_id = new.booth_id and user_id = new.user_id;
  if new.event is not null then return null; end if;
  for person in
    select m.user_id from public.booth_members m
    join public.account_settings s on s.user_id = m.user_id and s.push_booth
    where m.booth_id = new.booth_id and m.user_id <> new.user_id and not m.muted
      and private.can_share_space(m.user_id, new.user_id)
  loop
    perform private.push(person.user_id, jsonb_build_object('kind', 'slip', 'booth_id', booth.id,
      'booth', booth.title, 'is_group', booth.is_group, 'text', left(new.body, 140),
      'photo', new.photo_path is not null, 'video', new.video_path is not null, 'voice', new.voice_path is not null,
      'card', new.post_id is not null, 'who', (select coalesce(nullif(full_name, ''), username)
        from public.profiles where id = new.user_id)));
  end loop;
  return null;
end $function$;

alter table public.calls add column video boolean not null default false;
drop function public.start_call(uuid);
create function public.start_call(p_booth uuid, p_video boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  other uuid;
  old public.calls;
  cid uuid;
  who text := (select coalesce(nullif(full_name, ''), username) from public.profiles where id = auth.uid());
begin
  select m.user_id into other from public.booth_members m join public.booths b on b.id = m.booth_id
  where b.id = p_booth and not b.is_group and m.user_id <> auth.uid();
  if other is null or not private.can_talk(p_booth) then
    raise exception 'You can only call friends.' using errcode = '42501';
  end if;
  -- Tidy up any earlier call that was cut off before anyone hung up.
  for old in select * from public.calls where status <> 'over' and (caller_id = auth.uid()
    or (status = 'ringing' and booth_id = p_booth and created_at < now() - interval '45 seconds'))
  loop
    perform private.finish_call(old);
  end loop;
  if exists (select 1 from public.calls where status <> 'over' and other in (caller_id, callee_id)
    and created_at > now() - interval '3 hours'
    and (status = 'live' or created_at > now() - interval '45 seconds')) then
    raise exception 'They''re on another call.';
  end if;
  insert into public.calls (booth_id, caller_id, callee_id, video)
  values (p_booth, auth.uid(), other, coalesce(p_video, false))
  returning id into cid;
  perform private.tell(other, 'ring', jsonb_build_object('id', cid, 'booth_id', p_booth));
  if exists (select 1 from public.account_settings where user_id = other and push_calls) then
    perform private.push(other, jsonb_build_object('kind', 'call', 'video', coalesce(p_video, false), 'booth_id', p_booth, 'who', who));
  end if;
  return cid;
end $$;
drop function public.ringing();
create function public.ringing() returns table (id uuid, booth_id uuid, who jsonb, video boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, c.booth_id, jsonb_build_object('username', p.username, 'full_name', p.full_name,
    'avatar_url', p.avatar_url), c.video
  from public.calls c join public.profiles p on p.id = c.caller_id
  where c.callee_id = auth.uid() and c.status = 'ringing' and c.created_at > now() - interval '45 seconds'
  order by c.created_at desc limit 1
$$;
create or replace function private.can_see_shared_file(file text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.comments c where c.photo_path = file
      and private.can_see_note(c.post_id, c.user_id))
    or exists (select 1 from public.slips s where file in (s.photo_path, s.voice_path, s.video_path)
      and private.sees_slip(auth.uid(), s.booth_id, s.user_id, s.created_at))
    or exists (select 1 from public.stickies k where file in (k.path, k.poster) and private.sees_sticky(k))
    or private.reported_media(file)
$function$;

-- Reports about stickies ----------------------------------------------------------------

alter table public.reports add column sticky_id uuid references public.stickies(id) on delete set null,
  drop constraint reports_kind_check;
alter table public.reports add constraint reports_kind_check
  check (kind in ('card', 'note', 'slip', 'person', 'sticky'));
create index reports_sticky on public.reports (sticky_id);
drop index public.reports_open;
create unique index reports_open on public.reports
  (reporter_id, kind, coalesce(comment_id, slip_id, sticky_id, post_id, person_id)) where closed_at is null;
create or replace function private.reported_media(media_path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.is_moderator() and exists (select 1 from public.reports r
    where r.closed_at is null and (
      exists (select 1 from public.stickies k where k.id = r.sticky_id and media_path in (k.path, k.poster)) or
      exists (select 1 from public.post_media m where m.post_id = r.post_id and media_path in (m.path, m.poster))
      or exists (select 1 from public.comments c where c.id = r.comment_id and c.photo_path = media_path)
      or exists (select 1 from public.slips s where s.id = r.slip_id
        and media_path in (s.photo_path, s.voice_path, s.video_path))))
$function$;
create or replace function public.report(p_kind text, p_id uuid, p_reason text, p_details text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  about uuid;
  words text;
begin
  if p_kind = 'card' then
    select user_id, caption into about, words from public.posts
    where id = p_id and (private.can_see_post(p_id) or private.can_explore(user_id));
  elsif p_kind = 'note' then
    select user_id, body into about, words from public.comments
    where id = p_id and private.can_see_post(post_id);
  elsif p_kind = 'slip' then
    select user_id, body into about, words from public.slips where id = p_id and private.sees_slip_id(p_id);
  elsif p_kind = 'sticky' then
    select user_id, body into about, words from public.stickies where id = p_id and private.sees_sticky_id(p_id);
  elsif p_kind = 'person' then
    select id, bio into about, words from public.profiles where id = p_id and private.can_see_profile(p_id);
  end if;
  if about is null or about = auth.uid() then
    raise exception 'That can''t be reported.' using errcode = '42501';
  end if;
  insert into public.reports (reporter_id, kind, post_id, comment_id, slip_id, sticky_id, person_id, reason, details, said)
  values (auth.uid(), p_kind, case when p_kind = 'card' then p_id end,
    case when p_kind = 'note' then p_id end, case when p_kind = 'slip' then p_id end,
    case when p_kind = 'sticky' then p_id end, about,
    p_reason, nullif(btrim(p_details), ''), left(words, 500))
  on conflict do nothing;
end $function$;
create or replace function public.open_reports()
 RETURNS TABLE(id uuid, kind text, reason text, details text, said text, created_at timestamp with time zone, person jsonb, reporter jsonb, photos jsonb, voice text, gone boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select r.id, r.kind, r.reason, r.details, r.said, r.created_at,
    (select jsonb_build_object('username', username, 'full_name', full_name) from public.profiles
      where id = r.person_id),
    (select jsonb_build_object('username', username, 'full_name', full_name) from public.profiles
      where id = r.reporter_id),
    coalesce((select jsonb_agg(coalesce(m.poster, m.path) order by m.position) from public.post_media m where m.post_id = r.post_id),
      (select jsonb_build_array(c.photo_path) from public.comments c
        where c.id = r.comment_id and c.photo_path is not null),
      (select jsonb_build_array(s.photo_path) from public.slips s
        where s.id = r.slip_id and s.photo_path is not null),
      (select jsonb_build_array(coalesce(k.poster, k.path)) from public.stickies k
        where k.id = r.sticky_id and k.path is not null), '[]'),
    (select voice_path from public.slips s where s.id = r.slip_id),
    r.kind <> 'person' and coalesce(r.post_id, r.comment_id, r.slip_id, r.sticky_id) is null
  from public.reports r where public.is_moderator() and r.closed_at is null
  order by r.created_at limit 100
$function$;
create or replace function public.close_report(p_report uuid, p_take_down boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.reports;
begin
  if not public.is_moderator() then raise exception 'Not allowed.' using errcode = '42501'; end if;
  select * into r from public.reports where id = p_report;
  -- Everyone's reports of the same thing are answered together.
  update public.reports x set closed_at = now() where x.closed_at is null and (x.id = r.id
    or (x.kind = r.kind and coalesce(x.comment_id, x.slip_id, x.sticky_id, x.post_id)
      = coalesce(r.comment_id, r.slip_id, r.sticky_id, r.post_id)));
  if p_take_down then
    if r.kind = 'card' then delete from public.posts where id = r.post_id;
    elsif r.kind = 'note' then delete from public.comments where id = r.comment_id;
    elsif r.kind = 'sticky' then delete from public.stickies where id = r.sticky_id;
    elsif r.kind = 'slip' then perform private.clear_slip(r.slip_id);
    end if;
  end if;
end $function$;

-- Profiles --------------------------------------------------------------------------------

alter table public.profiles
  add column cover_url text,
  add column link text,
  add column now_line text,
  add constraint profiles_own_cover check (cover_url is null or cover_url ~ ('^' ||
    'https://pbbagrvbyarwfmwxqtgn\.supabase\.co/storage/v1/object/public/avatars/' || id ||
    '/[0-9a-f-]{36}\.jpg$')),
  add constraint profiles_link check (link is null or (link ~ '^https://[^\s<>"'']+$' and char_length(link) <= 200)),
  add constraint profiles_now check (char_length(now_line) <= 80);
grant update (cover_url, link, now_line) on public.profiles to authenticated;

-- Numbers only count what the person looking could open anyway.
create function public.profile_stats(p_person uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.can_see_profile(p_person) then jsonb_build_object(
    'cards', (select count(*) from public.posts p where p.user_id = p_person and p.returned_from is null
      and (p_person = auth.uid() or private.can_see_post(p.id))),
    'friends', case when p_person = auth.uid() or private.is_friend(p_person) then
      (select count(*) from public.connections c where c.status = 'accepted'
        and p_person in (c.requester_id, c.addressee_id)) end,
    'mutual', (select count(*) from public.connections c
      cross join lateral (select case when c.requester_id = p_person then c.addressee_id else c.requester_id end as id) o
      where c.status = 'accepted' and p_person in (c.requester_id, c.addressee_id)
        and p_person <> auth.uid() and private.is_friend(o.id)),
    'since', case when p_person = auth.uid() or private.is_friend(p_person) then
      (select created_at from public.account_settings where user_id = p_person) end) end
$$;

-- Files -------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', false, 52428800, '{video/mp4,video/webm}');
create or replace function private.may_upload(bucket text, file text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select file ~ ('^' || auth.uid() || '/[0-9a-f-]{36}\.' ||
      case bucket when 'voice' then '(m4a|webm|ogg|mp4)' when 'videos' then '(mp4|webm)' else 'jpg' end || '$')
    and private.has_settings(auth.uid())
    and (select case when bucket = 'videos'
        then count(*) < 500 and count(*) filter (where created_at > now() - interval '1 day') < 40
        else count(*) < 5000 and count(*) filter (where created_at > now() - interval '1 day') < 3000 end
      from storage.objects where bucket_id = bucket and name like auth.uid() || '/%')
$function$;
create policy "Upload videos into your own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'videos' and private.may_upload(bucket_id, name));
create policy "See videos you have access to" on storage.objects for select to authenticated
  using (bucket_id = 'videos' and (split_part(name, '/', 1) = (select auth.uid())::text
    or private.can_see_media(name) or private.can_see_shared_file(name)));
create policy "Delete your own videos" on storage.objects for delete to authenticated
  using (bucket_id = 'videos' and split_part(name, '/', 1) = (select auth.uid())::text);

-- Tidying: stickies go for good a month after they fall off.
create or replace function private.push_due()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  n public.notifications;
begin
  delete from private.pushes where created_at < now() - interval '15 minutes';
  delete from public.stickies where expires_at < now() - interval '30 days';
  delete from private.nudged where at < now() - interval '1 day';
  delete from private.tally where hour < now() - interval '2 hours';
  for n in select * from public.notifications
    where pushed_at is null and created_at between now() - interval '1 day' and now()
    limit 200 for update skip locked
  loop
    perform private.push_notification(n);
  end loop;
end $function$;
create or replace function private.on_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_when = 'BEFORE' then
    if new.kind in ('post', 'catalog_post') and exists (select 1 from public.quieted
      where user_id = new.user_id and person_id = new.actor_id) then return null; end if;
    return new;
  end if;
  if new.created_at > now() then return null; end if;
  if new.kind in ('like', 'request', 'added') then
    insert into private.nudged (key)
    values (concat_ws(':', new.kind, new.user_id, new.actor_id, new.post_id)) on conflict do nothing;
    if not found then
      update public.notifications set pushed_at = now() where id = new.id;
      return null;
    end if;
  end if;
  perform private.push_notification(new);
  return null;
end $function$;

-- Who may do what ------------------------------------------------------------------------------

alter table public.post_people enable row level security;
alter table public.comment_likes enable row level security;
alter table public.post_limits enable row level security;
alter table public.stickies enable row level security;
alter table public.sticky_views enable row level security;
revoke all on public.post_people, public.comment_likes, public.post_limits, public.stickies,
  public.sticky_views from anon, authenticated;

grant select, delete on public.post_people to authenticated;
create policy "See who is on a card" on public.post_people for select to authenticated
  using (user_id = (select auth.uid()) or private.owns_post(post_id) or (joined and private.can_see_profile(user_id) and private.can_see_post(post_id)));
create policy "Take someone off your card" on public.post_people for delete to authenticated
  using (private.owns_post(post_id) or user_id = (select auth.uid()));

grant select, delete on public.comment_likes to authenticated;
grant insert (comment_id, user_id) on public.comment_likes to authenticated;
create policy "See likes on notes" on public.comment_likes for select to authenticated
  using (private.sees_note_id(comment_id));
create policy "Like a note" on public.comment_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and private.likes_note(comment_id));
create policy "Take back a note like" on public.comment_likes for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, delete on public.post_limits to authenticated;
create policy "Limit people on your own cards" on public.post_limits for all to authenticated
  using (private.owns_post(post_id)) with check (private.owns_post(post_id) and user_id <> (select auth.uid()));

grant select, delete on public.stickies to authenticated;
grant insert (id, path, poster, seconds, width, height, body, paper, user_id) on public.stickies to authenticated;
create policy "See stickies" on public.stickies for select to authenticated using (private.sees_sticky(stickies));
create policy "Put up a sticky" on public.stickies for insert to authenticated
  with check (user_id = (select auth.uid()) and private.has_settings((select auth.uid()))
    and private.in_own_folder(path) and private.in_own_folder(poster));
create policy "Take down your sticky" on public.stickies for delete to authenticated
  using (user_id = (select auth.uid()));

grant select on public.sticky_views to authenticated;
grant insert (sticky_id, user_id) on public.sticky_views to authenticated;
create policy "See who looked at yours" on public.sticky_views for select to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.stickies k
    where k.id = sticky_id and k.user_id = (select auth.uid())));
create policy "Look at a sticky" on public.sticky_views for insert to authenticated
  with check (user_id = (select auth.uid()) and private.sees_sticky_id(sticky_id));

revoke all on all functions in schema private from public;
grant execute on function private.shares_with(uuid, uuid), private.is_on(uuid, uuid),
  private.through_someone(uuid, uuid, uuid, uuid), private.sees_card(uuid, uuid, uuid, uuid),
  private.put_on(uuid, uuid[]), private.is_limited(uuid), private.takes_notes(uuid),
  private.takes_reply(uuid, uuid), private.likes_note(uuid), private.sees_note_id(uuid),
  private.sees_sticky(public.stickies), private.sees_sticky_id(uuid) to authenticated;
revoke all on function public.let_in(uuid), public.answer_with(uuid, boolean), public.can_write_on(uuid[]), public.note_likes(uuid[]),
  public.create_post(text, uuid, jsonb, text[], timestamptz, text, uuid[], uuid[]),
  public.drawer(timestamptz, int, text), public.delete_catalog(uuid, uuid[], uuid[], uuid[]),
  public.sticky_row(), public.edit_slip(uuid, text), public.start_call(uuid, boolean),
  public.ringing(), public.profile_stats(uuid) from public, anon;
grant execute on function public.let_in(uuid), public.answer_with(uuid, boolean), public.can_write_on(uuid[]), public.note_likes(uuid[]),
  public.create_post(text, uuid, jsonb, text[], timestamptz, text, uuid[], uuid[]),
  public.drawer(timestamptz, int, text), public.delete_catalog(uuid, uuid[], uuid[], uuid[]),
  public.sticky_row(), public.edit_slip(uuid, text), public.start_call(uuid, boolean),
  public.ringing(), public.profile_stats(uuid) to authenticated;

commit;
