-- 013: handling reports. Closing an account, setting aside what was reported, taking things
-- down in a way that can be undone, and telling people what they should hear.
-- Paste all of this into the Supabase SQL Editor and press Run. It either all works or
-- changes nothing, and running it twice is fine. Put the new version of the site up first.
-- If 014 is already in and you run this again, run 014 again after it.
begin;

-- 1. Closing an account ---------------------------------------------------------------

create table if not exists private.closed_accounts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  closed_at timestamptz not null default now(),
  closed_by uuid,
  report_id uuid
);
alter table private.closed_accounts enable row level security;
revoke all on private.closed_accounts from public, anon, authenticated;

create or replace function private.is_closed(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.closed_accounts where user_id = person)
$$;
-- Closed, as far as whoever is asking can tell. A moderator still sees them.
create or replace function private.is_gone(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_closed(person) and not public.is_moderator()
$$;
create or replace function private.caller_is_open() returns boolean
language sql stable security definer set search_path = '' as $$
  select not private.is_closed(auth.uid())
$$;

-- The one place that stops a closed account. Supabase runs this at the start of every
-- request to the database, before any table or function, and the two rules at the end of
-- this part ask the same question for files and live channels.
create or replace function public.before_request() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.is_closed(auth.uid()) then
    raise sqlstate 'PT403' using message = 'This account is closed.';
  end if;
end $$;
-- Every kind of request runs it, so everyone has to be able to.
grant execute on function public.before_request() to public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    alter role authenticator set pgrst.db_pre_request = 'public.before_request';
    perform pg_notify('pgrst', 'reload config');
  end if;
end $$;

-- Whether that is switched on, so the Reports page can say so if it ever isn't.
create or replace function private.closing_works() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from pg_catalog.pg_db_role_setting s join pg_catalog.pg_roles r on r.oid = s.setrole
    where r.rolname = 'authenticator' and 'pgrst.db_pre_request=public.before_request' = any (s.setconfig))
$$;

-- Files, live channels, and the tables once more, for any way in that skips the check above.
drop policy if exists "Closed accounts stay out" on storage.objects;
create policy "Closed accounts stay out" on storage.objects as restrictive for all to authenticated
  using ((select private.caller_is_open())) with check ((select private.caller_is_open()));
drop policy if exists "Closed accounts stay out" on realtime.messages;
create policy "Closed accounts stay out" on realtime.messages as restrictive for all to authenticated
  using ((select private.caller_is_open())) with check ((select private.caller_is_open()));
do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and rowsecurity loop
    execute format('drop policy if exists "Closed accounts stay out" on public.%I', t);
    execute format('create policy "Closed accounts stay out" on public.%I as restrictive for all to authenticated '
      'using ((select private.caller_is_open())) with check ((select private.caller_is_open()))', t);
  end loop;
end $$;

-- What someone with a closed account made, out of everyone's sight. Each of these is the
-- version from before with one more thing to check.

create or replace function private.is_friend(other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not private.is_gone(other) and exists (select 1 from public.connections where status = 'accepted'
    and ((requester_id = auth.uid() and addressee_id = other)
      or (requester_id = other and addressee_id = auth.uid())))
$$;
create or replace function private.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not private.is_gone(a) and not private.is_gone(b) and exists (select 1 from public.connections where status = 'accepted'
    and ((requester_id = a and addressee_id = b) or (requester_id = b and addressee_id = a)))
$$;
create or replace function private.shares_with(author uuid, viewer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not private.is_gone(author) and exists (select 1 from public.connections
    where (requester_id = author and addressee_id = viewer and (status = 'accepted' or agreed))
       or (requester_id = viewer and addressee_id = author and status = 'accepted'))
$$;
create or replace function private.is_blocked(other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_gone(other) or exists (select 1 from public.blocks
    where (blocker_id = auth.uid() and blocked_id = other)
       or (blocker_id = other and blocked_id = auth.uid()))
$$;
create or replace function private.are_blocked(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_gone(a) or private.is_gone(b) or exists (select 1 from public.blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a))
$$;
create or replace function private.can_see_note(pid uuid, writer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_see_post(pid) and not private.is_gone(writer) and (private.owns_post(pid) or private.can_share_space(auth.uid(), writer))
$$;
create or replace function private.can_see_page(p public.missing_pages)
returns boolean language sql stable security definer set search_path = '' as $$
  select p.author_id = auth.uid() or (private.page_is_open(p) and not private.is_gone(p.author_id) and (p.about_id = auth.uid()
    or (p.shared and private.is_friend(p.about_id) and private.can_share_space(auth.uid(), p.author_id))))
$$;
create or replace function public.get_pages(p_person uuid, p_month date DEFAULT NULL::date)
returns TABLE(id uuid, author_id uuid, created_at timestamp with time zone, is_open boolean, shared boolean, path text, width integer, height integer, caption text) language sql stable security definer set search_path = '' as $$
  select p.id, p.author_id, p.created_at, private.page_is_open(p), p.shared,
    case when private.can_see_page(p) then p.path end,
    case when private.can_see_page(p) then p.width end,
    case when private.can_see_page(p) then p.height end,
    case when private.can_see_page(p) then p.caption end
  from public.missing_pages p
  where not private.is_gone(p.author_id) and p.about_id = p_person and p.month = coalesce(p_month, private.this_month(p_person))
    and (p.about_id = auth.uid() or private.can_see_page(p))
  order by p.created_at
$$;
create or replace function private.people_around(person uuid, which text)
returns TABLE(id uuid) language sql stable security definer set search_path = '' as $$
  select o.id from public.connections c
    cross join lateral (select case when c.requester_id = person then c.addressee_id else c.requester_id end as id) o
  where person in (c.requester_id, c.addressee_id) and not private.is_gone(o.id)
    and (c.status = 'accepted' or (which = 'followers' and c.addressee_id = person and c.agreed))
    and (person = auth.uid() or private.can_see_profile(o.id))
$$;
create or replace function public.my_booths(p_booth uuid DEFAULT NULL::uuid)
returns TABLE(id uuid, title text, is_group boolean, muted boolean, last_at timestamp with time zone, open boolean, people jsonb, last jsonb, unread integer) language sql stable security definer set search_path = '' as $$
  select b.id, b.title, b.is_group, me.muted, b.last_at, private.can_talk(b.id),
    (select coalesce(jsonb_agg(jsonb_build_object('id', p.id,
        -- "-" can't be anyone's username, so its link goes nowhere.
        'username', case when k.age then '-' else p.username end,
        'full_name', case when k.age then 'Someone' else p.full_name end,
        'avatar_url', case when not k.apart then p.avatar_url end,
        'read_at', case when k.apart then m.joined_at else m.read_at end)
        order by m.joined_at, p.username), '[]')
      from public.booth_members m join public.profiles p on p.id = m.user_id
      cross join lateral (select not private.can_share_space(auth.uid(), p.id) as apart,
        private.is_gone(p.id) or (private.is_adult(auth.uid()) <> private.is_adult(p.id)
          and not private.are_friends(auth.uid(), p.id)) as age) k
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
$$;
create or replace function private.push(person uuid, payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  job private.pushes;
begin
  if private.is_closed(person) then return; end if;
  -- Browsers can't take a ringing notification back, so only the apps hear about a hang-up.
  if not exists (select 1 from public.phones where user_id = person)
    and (payload->>'kind' = 'hangup' or not exists (select 1 from public.push_subscriptions where user_id = person))
  then return; end if;
  insert into private.pushes (user_id, payload) values (person, payload) returning * into job;
  perform net.http_post(url := (select url from private.push_target limit 1),
    body := jsonb_build_object('id', job.id, 'token', job.token), timeout_milliseconds := 8000);
exception when others then null; -- a notification must never undo what it reports
end $$;
create or replace function private.push_notification(n notifications)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.notifications set pushed_at = now() where id = n.id;
  if not private.is_closed(n.actor_id) and exists (select 1 from public.account_settings where user_id = n.user_id and push_news) then
    perform private.push(n.user_id, jsonb_build_object('kind', n.kind, 'detail', n.detail,
      'at', n.created_at, 'post_id', n.post_id, 'catalog_id', n.catalog_id,
      'catalog', (select title from public.catalogs where id = n.catalog_id),
      'time_zone', (select time_zone from public.account_settings where user_id = n.user_id),
      'username', (select username from public.profiles where id = n.actor_id),
      'who', (select coalesce(nullif(full_name, ''), username) from public.profiles
        where id = n.actor_id)));
  end if;
end $$;
create or replace function private.tell(person uuid, event text, payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if private.is_closed(person) then return; end if;
  perform realtime.send(payload, event, 'me:' || person, true);
exception when others then null; -- a live update must never undo what it reports
end $$;
-- A moderator can open the profile of someone with an open report about them.
create or replace function private.may_review(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_moderator() and exists (select 1 from public.reports
    where person_id = person and closed_at is null)
$$;
create or replace function private.can_see_profile(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select other = auth.uid() or private.may_review(other)
    or (not private.is_gone(other) and (
      exists (select 1 from public.connections
        where (requester_id = auth.uid() and addressee_id = other)
           or (requester_id = other and addressee_id = auth.uid()))
      or (not private.is_blocked(other) and (private.is_adult(other)
        or (private.has_settings(auth.uid()) and not private.is_adult(auth.uid()))))
      -- so you can still find and unblock someone you could see when you blocked them
      or (exists (select 1 from public.blocks
          where blocker_id = auth.uid() and blocked_id = other and knew)
        and (private.is_adult(other) or not private.is_adult(auth.uid())))))
$$;

-- 2. Taken down, but not erased yet -----------------------------------------------------

alter table public.posts add column if not exists down_at timestamptz;
alter table public.comments add column if not exists down_at timestamptz;
alter table public.stickies add column if not exists down_at timestamptz;

create table if not exists private.down (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('card', 'note', 'slip', 'sticky')),
  thing_id uuid not null,
  author_id uuid not null,
  report_id uuid not null,
  rule text not null,
  at timestamptz not null default now(),
  files text[] not null default '{}',
  saved jsonb not null default '{}', -- what putting it back needs
  told boolean not null default false,
  reply text check (char_length(reply) <= 1000),
  replied_at timestamptz,
  settled_at timestamptz, -- a moderator has read the reply
  back_at timestamptz,
  erased_at timestamptz
);
create unique index if not exists down_once on private.down (kind, thing_id) where back_at is null and erased_at is null;
create index if not exists down_files on private.down using gin (files);
create index if not exists down_author on private.down (author_id);
alter table private.down enable row level security;
revoke all on private.down from public, anon, authenticated;

create or replace function private.file_is_down(file text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.down
    where files @> array[private.original(file)] and back_at is null and erased_at is null)
$$;
create or replace function private.card_is_down(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts where id = pid and down_at is not null)
$$;

create or replace function private.can_see_post(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts p where p.id = pid and p.down_at is null and (p.user_id = auth.uid()
    or private.sees_card(p.id, p.user_id, p.catalog_id, auth.uid())))
$$;
create or replace function private.owns_post(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts where id = pid and user_id = auth.uid() and down_at is null)
$$;
create or replace function private.sees_sticky(k public.stickies)
returns boolean language sql stable security definer set search_path = '' as $$
  select k.down_at is null and (k.user_id = auth.uid() or (k.expires_at > now() and private.shares_with(k.user_id, auth.uid())
    and not private.is_blocked(k.user_id)))
$$;
create or replace function private.sees_note_id(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.comments c where c.id = cid and c.down_at is null
    and (c.user_id = auth.uid() or private.can_see_note(c.post_id, c.user_id)))
$$;
create or replace function private.takes_reply(pid uuid, parent uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select parent is null or exists (select 1 from public.comments c join public.posts p on p.id = c.post_id
    where c.id = parent and c.post_id = pid and c.parent_id is null and c.down_at is null
      and not p.replies_off and private.can_see_note(pid, c.user_id))
$$;
create or replace function private.likes_note(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.comments c join public.posts p on p.id = c.post_id
    where c.id = cid and c.down_at is null and not p.note_likes_off and private.can_see_note(p.id, c.user_id)
      and not private.is_limited(p.id))
$$;
create or replace function public.note_likes(p_posts uuid[])
returns TABLE(note_id uuid, likes integer, mine boolean) language sql stable security definer set search_path = '' as $$
  select c.id, count(*)::int, bool_or(l.user_id = auth.uid())
  from public.comments c join public.comment_likes l on l.comment_id = c.id
  where c.post_id = any (p_posts[1:100]) and private.can_see_note(c.post_id, c.user_id)
    and c.down_at is null and not private.is_gone(l.user_id)
  group by c.id
$$;
create or replace function private.can_see_shared_file(file text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.comments c where c.photo_path = file and c.down_at is null
      and private.can_see_note(c.post_id, c.user_id))
    or exists (select 1 from public.slips s where file in (s.photo_path, s.voice_path, s.video_path)
      and private.sees_slip(auth.uid(), s.booth_id, s.user_id, s.created_at))
    or exists (select 1 from public.stickies k where file in (k.path, k.poster) and private.sees_sticky(k))
    or private.reported_media(file)
$$;
create or replace function public.catalog_post_count(cid uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select case when private.in_catalog(cid)
    then (select count(*)::int from public.posts where catalog_id = cid
      and down_at is null and not private.is_gone(user_id)) else 0 end
$$;
create or replace function public.profile_stats(p_person uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when private.can_see_profile(p_person) then jsonb_build_object(
    'cards', case when not private.keeps_off(p_person, 'cards') then
      (select count(*) from public.posts p where p.user_id = p_person and p.returned_from is null and p.down_at is null
        and (p_person = auth.uid() or private.can_see_post(p.id))) end,
    'friends', case when private.shows_people(p_person) then
      (select count(*) from private.people_around(p_person, 'regulars')) end,
    'followers', case when private.shows_people(p_person) then
      (select count(*) from private.people_around(p_person, 'followers')) end,
    'mutual', (select count(*) from public.connections c
      cross join lateral (select case when c.requester_id = p_person then c.addressee_id else c.requester_id end as id) o
      where c.status = 'accepted' and p_person in (c.requester_id, c.addressee_id)
        and p_person <> auth.uid() and private.is_friend(o.id)),
    'since', case when p_person = auth.uid() or private.is_friend(p_person) then
      (select created_at from public.account_settings where user_id = p_person) end) end
$$;
create or replace function public.drawer(p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 21, p_show text DEFAULT 'all'::text)
returns TABLE(id uuid, user_id uuid, catalog_id uuid, caption text, image_url text, created_at timestamp with time zone, notes_off boolean, pinned_at timestamp with time zone, only_me boolean, replies_off boolean, note_likes_off boolean, returned_from text) language sql stable security definer set search_path = '' as $$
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
        and ((x.user_id = auth.uid() and x.down_at is null) or private.sees_card(x.id, x.user_id, x.catalog_id, auth.uid()))
      order by x.created_at desc limit least(p_limit, 50) * 2) p
    union
    select p.id from shared s cross join lateral (
      select x.id from public.posts x
      where x.catalog_id = s.id and x.created_at < coalesce(p_before, 'infinity')
        and ((x.user_id = auth.uid() and x.down_at is null) or private.sees_card(x.id, x.user_id, x.catalog_id, auth.uid()))
      order by x.created_at desc limit least(p_limit, 50) * 2) p
    union
    select x.id from public.posts x
    where x.id in (select o.id from on_them o) and x.created_at < coalesce(p_before, 'infinity')
      and ((x.user_id = auth.uid() and x.down_at is null) or private.sees_card(x.id, x.user_id, x.catalog_id, auth.uid()))
  )
  select p.id, p.user_id, p.catalog_id, p.caption, p.image_url, p.created_at, p.notes_off, p.pinned_at,
    p.only_me, p.replies_off, p.note_likes_off, p.returned_from
  from found f join public.posts p on p.id = f.id
  where p.returned_from is null
    and not exists (select 1 from public.hidden_posts h where h.user_id = auth.uid() and h.post_id = p.id)
    and not exists (select 1 from public.quieted q where q.user_id = auth.uid() and q.person_id = p.user_id)
  order by p.created_at desc limit least(p_limit, 50)
$$;
create or replace function public.get_issue(p_month date)
returns jsonb language sql stable security definer set search_path = '' as $$
  with me as (
    select auth.uid() as id, coalesce((select time_zone from public.account_settings
      where user_id = auth.uid()), 'UTC') as zone
  ), span as (
    select date_trunc('month', p_month)::timestamp at time zone zone as start_at,
      (date_trunc('month', p_month) + interval '1 month')::timestamp at time zone zone as end_at
    from me
  ), mine as (
    select p.* from public.posts p, span
    where p.user_id = auth.uid() and p.down_at is null and p.created_at >= start_at and p.created_at < end_at
  ), nods as (
    select l.post_id, l.user_id from public.likes l join mine on mine.id = l.post_id
    where l.user_id <> auth.uid()
  ), notes as (
    select c.post_id, c.user_id from public.comments c join mine on mine.id = c.post_id
    where c.user_id <> auth.uid() and c.down_at is null
  ), runs as (
    select count(*)::int as length from (
      select d.day, d.day - (row_number() over (order by d.day))::int as run
      from public.streak_days d where d.user_id = auth.uid() and d.posts >= d.target
        and d.day >= date_trunc('month', p_month)::date
        and d.day < (date_trunc('month', p_month) + interval '1 month')::date) x
    group by run order by 1 desc limit 1
  )
  select jsonb_build_object(
    'ready', date_trunc('month', p_month)::date < private.this_month(auth.uid()),
    'cards', (select count(*) from mine),
    'photos', (select count(*) from public.post_media m join mine on mine.id = m.post_id),
    'nods', (select count(*) from nods),
    'notes', (select count(*) from notes),
    'streak', coalesce((select length from runs), 0),
    'pages', (select count(*) from public.missing_pages
      where about_id = auth.uid() and month = date_trunc('month', p_month)::date),
    'filled', (select count(*) from public.missing_pages
      where author_id = auth.uid() and month = date_trunc('month', p_month)::date),
    -- The regular who turned up most, by nods and notes together.
    'closest', (select user_id from (select user_id from nods union all select user_id from notes) x
      where private.is_friend(user_id) group by user_id order by count(*) desc, user_id limit 1),
    'busiest', (select extract(isodow from created_at at time zone (select zone from me))::int
      from mine group by 1 order by count(*) desc, 1 limit 1),
    'top', coalesce((select jsonb_agg(id order by score desc, created_at) from (
      select mine.id, mine.created_at,
        (select count(*) from nods where post_id = mine.id)
        + (select count(*) from notes where post_id = mine.id) as score
      from mine where exists (select 1 from public.post_media m where m.post_id = mine.id)
      order by score desc, mine.created_at limit 6) t), '[]')
  )
$$;
create or replace function private.guard_catalog_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if pg_trigger_depth() = 1 -- not when the whole account is being deleted
    and (old.is_private or old.opens_at > now())
    and exists (select 1 from public.posts where catalog_id = old.id and down_at is null) then
    raise exception 'Hidden catalogs can only be deleted once they are empty.';
  end if;
  insert into public.notifications (user_id, kind, detail)
  select distinct p.user_id, 'returned', left(old.title, 80)
  from public.posts p where p.catalog_id = old.id and p.user_id <> old.user_id and p.down_at is null;
  update public.posts set only_me = true, returned_from = left(old.title, 80)
  where catalog_id = old.id and user_id <> old.user_id and down_at is null;
  return old;
end $$;
create or replace function public.delete_catalog(p_catalog uuid, p_public uuid[], p_private uuid[], p_delete uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.catalogs;
  files jsonb;
begin
  select * into c from public.catalogs where id = p_catalog and user_id = auth.uid() for update;
  if c.id is null then raise exception 'That catalog isn''t yours.' using errcode = '42501'; end if;
  -- Cards that were taken down aren't in it any more, as far as anyone can see.
  update public.posts set catalog_id = null where catalog_id = c.id and down_at is not null;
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
-- The same two things for tables that are read directly.
drop policy if exists "Not once it's down" on public.posts;
create policy "Not once it's down" on public.posts as restrictive for all to authenticated
  using (down_at is null and (user_id = (select auth.uid()) or not private.is_gone(user_id)));
drop policy if exists "Not once it's down" on public.comments;
create policy "Not once it's down" on public.comments as restrictive for all to authenticated
  using (down_at is null and (user_id = (select auth.uid()) or not private.is_gone(user_id)));
drop policy if exists "Not once it's down" on public.stickies;
create policy "Not once it's down" on public.stickies as restrictive for all to authenticated
  using (down_at is null);
drop policy if exists "Not from closed accounts" on public.catalogs;
create policy "Not from closed accounts" on public.catalogs as restrictive for select to authenticated
  using (user_id = (select auth.uid()) or not private.is_gone(user_id));
drop policy if exists "Not from closed accounts" on public.connections;
create policy "Not from closed accounts" on public.connections as restrictive for select to authenticated
  using (not private.is_gone(requester_id) and not private.is_gone(addressee_id));
drop policy if exists "Not from closed accounts" on public.slip_reactions;
create policy "Not from closed accounts" on public.slip_reactions as restrictive for select to authenticated
  using (user_id = (select auth.uid()) or not private.is_gone(user_id));
drop policy if exists "Not from closed accounts" on public.notifications;
create policy "Not from closed accounts" on public.notifications as restrictive for select to authenticated
  using ((actor_id is null or not private.is_gone(actor_id)) and (post_id is null or not private.card_is_down(post_id)));

-- 3. What is set aside ------------------------------------------------------------------
-- When something is reported, its words and its files are copied here, apart from the
-- originals. The originals still belong to whoever made them, and still go when they
-- delete them. Only a moderator can open the copies.
--
-- How long: 90 days after the report is closed, or a year from when it was marked
-- "Keep for a year". The year is what 18 U.S.C. 2258A(h) asks for after a report to
-- NCMEC. A lawyer should confirm both.

create table if not exists private.kept (
  report_id uuid primary key references public.reports(id) on delete cascade,
  kind text not null,
  thing_id uuid not null,
  person_id uuid not null, -- no link to profiles, so it stays when they leave
  username text,
  full_name text,
  adult boolean,
  reason text,
  details text,
  words text,
  made_at timestamptz,
  copy jsonb not null, -- everything there was, as it stood
  at timestamptz not null default now()
);
create table if not exists private.kept_files (
  id uuid primary key default gen_random_uuid(),
  bucket text not null,
  path text not null,
  made timestamptz not null, -- when that file went up, so a later one with its name isn't mistaken for it
  copy text not null unique,
  copied_at timestamptz,
  missing boolean not null default false,
  unique (bucket, path, made)
);
create table if not exists private.kept_has (
  report_id uuid not null references private.kept(report_id) on delete cascade,
  file_id uuid not null references private.kept_files(id) on delete cascade,
  kind text not null check (kind in ('photo', 'still', 'video', 'voice')),
  position int not null,
  primary key (report_id, file_id)
);
create index if not exists kept_has_file on private.kept_has (file_id);
create table if not exists private.looks (
  id bigint generated always as identity primary key,
  moderator_id uuid not null,
  report_id uuid not null,
  what text not null,
  at timestamptz not null default now()
);
create index if not exists looks_report on private.looks (report_id, at desc);
alter table private.kept enable row level security;
alter table private.kept_files enable row level security;
alter table private.kept_has enable row level security;
alter table private.looks enable row level security;
revoke all on private.kept, private.kept_files, private.kept_has, private.looks from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kept', 'kept', false, 52428800, null)
on conflict (id) do update set public = false, file_size_limit = 52428800, allowed_mime_types = null;

-- A report outlives both people in it.
alter table public.reports
  add column if not exists thing_id uuid, -- what it's about, still there once the thing is gone
  add column if not exists about_id uuid, -- who made it, the same
  add column if not exists decision text check (decision in ('up', 'down', 'back')),
  add column if not exists note text check (char_length(note) <= 2000),
  add column if not exists year_from timestamptz,
  add column if not exists cleared_at timestamptz,
  alter column reporter_id drop not null;
alter table public.reports drop constraint if exists reports_reporter_id_fkey, drop constraint if exists reports_person_id_fkey;
alter table public.reports
  add constraint reports_reporter_id_fkey foreign key (reporter_id) references public.profiles(id) on delete set null,
  add constraint reports_person_id_fkey foreign key (person_id) references public.profiles(id) on delete set null;
update public.reports set
  thing_id = coalesce(comment_id, slip_id, sticky_id, post_id, case when kind = 'person' then person_id end, id),
  about_id = coalesce(person_id, id)
where thing_id is null;
drop index if exists public.reports_open;
create unique index reports_open on public.reports (reporter_id, kind, thing_id) where closed_at is null;
create index if not exists reports_thing on public.reports (kind, thing_id);
create index if not exists reports_about on public.reports (about_id);

-- Every file in something, worked out from its copy.
create or replace function private.files_in(p_kind text, c jsonb)
returns table (bucket text, path text, kind text, "position" int)
language sql immutable set search_path = '' as $$
  select x.bucket, x.path, x.kind, x.position from (
    select case when m.i->>'seconds' is null then 'post-media' else 'videos' end as bucket, m.i->>'path' as path,
      case when m.i->>'seconds' is null then 'photo' else 'video' end as kind, m.n::int as position
    from jsonb_array_elements(coalesce(c->'media', '[]')) with ordinality m(i, n)
    union all
    select 'post-media', m.i->>'poster', 'still', m.n::int
    from jsonb_array_elements(coalesce(c->'media', '[]')) with ordinality m(i, n)
    union all
    select 'post-images', split_part(c->>'image_url', '/post-images/', 2), 'photo', 0
    union all
    select 'post-media', c->>'photo_path', case when c->>'video_path' is null then 'photo' else 'still' end, 1
    union all
    select 'videos', c->>'video_path', 'video', 1
    union all
    select 'voice', c->>'voice_path', 'voice', 1
    union all
    select case when c->>'seconds' is null then 'post-media' else 'videos' end, c->>'path',
      case when c->>'seconds' is null then 'photo' else 'video' end, 1 where p_kind = 'sticky'
    union all
    select 'post-media', c->>'poster', 'still', 1 where p_kind = 'sticky'
    union all
    select 'avatars', split_part(u.url, '/avatars/', 2), 'photo', u.n
    from (values (c->>'avatar_url', 1), (c->>'cover_url', 2)) u(url, n) where p_kind = 'person'
  ) x where nullif(x.path, '') is not null
$$;

-- Everything there is to say about one thing, as it stands right now.
create or replace function private.copy_of(p_kind text, p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'card' then (select to_jsonb(p) || jsonb_build_object(
        'media', (select coalesce(jsonb_agg(to_jsonb(m) order by m.position), '[]') from public.post_media m where m.post_id = p.id),
        'options', (select coalesce(jsonb_agg(o.label order by o.position), '[]') from public.poll_options o where o.post_id = p.id))
      from public.posts p where p.id = p_id)
    when 'note' then (select to_jsonb(c) from public.comments c where c.id = p_id)
    when 'slip' then (select to_jsonb(s) from public.slips s where s.id = p_id and not s.taken_back)
    when 'sticky' then (select to_jsonb(k) from public.stickies k where k.id = p_id)
    when 'person' then (select to_jsonb(f) from public.profiles f where f.id = p_id)
  end
$$;

-- Jobs for the site ----------------------------------------------------------------------
-- Only the site can copy or erase a file. The database asks it to, the same way it asks
-- for a phone notification to go out: with a pass that works once, for these files only.

create table if not exists private.errands (
  id bigint generated always as identity primary key,
  what text not null check (what in ('copy', 'erase')),
  bucket text not null,
  path text not null,
  file_id uuid references private.kept_files(id) on delete cascade,
  tries int not null default 0,
  next_at timestamptz not null default now(),
  pass uuid,
  pass_until timestamptz,
  unique (what, bucket, path)
);
create index if not exists errands_next on private.errands (next_at);
create index if not exists errands_pass on private.errands (pass) where pass is not null;
create table if not exists private.errand_passes (
  pass uuid primary key default gen_random_uuid(),
  at timestamptz not null default now()
);
alter table private.errands enable row level security;
alter table private.errand_passes enable row level security;
revoke all on private.errands, private.errand_passes from public, anon, authenticated;

create or replace function private.send_errands() returns void
language plpgsql security definer set search_path = '' as $$
declare
  p uuid;
begin
  if not exists (select 1 from private.errands where next_at <= now()) then return; end if;
  insert into private.errand_passes default values returning pass into p;
  perform net.http_post(url := (select regexp_replace(url, '/api/push$', '/reports/files') from private.push_target limit 1),
    body := jsonb_build_object('pass', p), timeout_milliseconds := 60000);
exception when others then null; -- the next minute tries again
end $$;

-- What the site trades the pass for. Works once.
create or replace function public.take_errands(p_pass uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  jobs jsonb;
begin
  delete from private.errand_passes where pass = p_pass and at > now() - interval '10 minutes';
  if not found then return null; end if;
  with mine as (
    select e.id from private.errands e where e.next_at <= now()
      -- Copies come first.
      and (e.what = 'copy' or not exists (select 1 from private.errands c
        where c.what = 'copy' and c.bucket = e.bucket and c.path = e.path))
    order by e.what, e.next_at limit 10 for update skip locked
  ), taken as (
    update private.errands e set pass = p_pass, pass_until = now() + interval '5 minutes', tries = e.tries + 1,
      next_at = now() + make_interval(mins => least(power(2, least(e.tries, 10))::int + 5, 360))
    from mine where e.id = mine.id returning e.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('what', t.what, 'bucket', t.bucket, 'path', t.path,
    'to', (select f.copy from private.kept_files f where f.id = t.file_id))), '[]') into jobs from taken t;
  return jobs;
end $$;

-- Whether the pass that came with this request covers this file.
create or replace function private.on_errand(p_bucket text, file text, doing text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.errands e left join private.kept_files f on f.id = e.file_id
    where e.pass::text = nullif(current_setting('request.headers', true), '')::jsonb->>'x-catalogs-pass'
      and e.pass_until > now()
      and case doing
        when 'read' then (e.bucket = p_bucket and e.path = file) or (e.what = 'copy' and p_bucket = 'kept' and f.copy = file)
        when 'copy' then e.what = 'copy' and p_bucket = 'kept' and f.copy = file
        when 'erase' then e.what = 'erase' and e.bucket = p_bucket and e.path = file end)
$$;

create or replace function private.in_use(p_bucket text, file text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_bucket
    when 'avatars' then exists (select 1 from public.profiles
      where avatar_url like '%/avatars/' || file or cover_url like '%/avatars/' || file)
    when 'post-images' then exists (select 1 from public.posts where image_url like '%/post-images/' || file)
    else exists (select 1 from public.post_media where file in (path, poster))
      or exists (select 1 from public.comments where photo_path = file)
      or exists (select 1 from public.slips where file in (photo_path, voice_path, video_path))
      or exists (select 1 from public.stickies where file in (path, poster))
      or exists (select 1 from public.missing_pages where path = file) end
    or private.file_is_down(file)
$$;

create or replace function private.erase_later(p_bucket text, file text) returns void
language sql security definer set search_path = '' as $$
  insert into private.errands (what, bucket, path)
  select 'erase', o.bucket_id, o.name from storage.objects o
  where o.bucket_id = p_bucket and o.name in (file, regexp_replace(file, '\.jpg$', '_m.jpg'), regexp_replace(file, '\.jpg$', '_s.jpg'))
  on conflict (what, bucket, path) do nothing
$$;

-- The site is done. What happened is read from storage itself, not taken on its word.
create or replace function public.finish_errands(p_pass uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e private.errands;
  f private.kept_files;
begin
  for e in select * from private.errands where pass = p_pass for update loop
    if e.what = 'erase' then
      if exists (select 1 from storage.objects where bucket_id = e.bucket and name = e.path) then
        update private.errands set pass = null where id = e.id;
      else
        delete from private.errands where id = e.id;
      end if;
      continue;
    end if;
    select * into f from private.kept_files where id = e.file_id;
    if exists (select 1 from storage.objects where bucket_id = 'kept' and name = f.copy) then
      update private.kept_files set copied_at = now() where id = f.id;
      delete from private.errands where id = e.id;
      -- They may have deleted it in the seconds this took. Then the original goes now.
      if not private.in_use(e.bucket, e.path) then perform private.erase_later(e.bucket, e.path); end if;
    elsif not exists (select 1 from storage.objects where bucket_id = e.bucket and name = e.path) then
      update private.kept_files set missing = true where id = f.id;
      delete from private.errands where id = e.id;
    else
      update private.errands set pass = null where id = e.id;
    end if;
  end loop;
end $$;

create or replace function private.being_copied(p_bucket text, file text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.errands where what = 'copy' and bucket = p_bucket and path = file)
$$;

create or replace function private.set_aside(p_report uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.reports;
  c jsonb;
  f record;
  up timestamptz;
  fid uuid;
begin
  select * into r from public.reports where id = p_report;
  c := private.copy_of(r.kind, r.thing_id);
  if c is null then return; end if;
  insert into private.kept (report_id, kind, thing_id, person_id, username, full_name, adult, reason, details, words, made_at, copy)
  select r.id, r.kind, r.thing_id, r.about_id, p.username, p.full_name, private.is_adult(p.id), r.reason, r.details,
    case r.kind when 'card' then c->>'caption' when 'person' then c->>'bio' else c->>'body' end,
    (c->>'created_at')::timestamptz, c
  from public.profiles p where p.id = r.about_id
  on conflict do nothing;
  if not found then return; end if;
  for f in select * from private.files_in(r.kind, c) loop
    select created_at into up from storage.objects where bucket_id = f.bucket and name = f.path;
    insert into private.kept_files (bucket, path, made, copy, missing)
    values (f.bucket, f.path, coalesce(up, '-infinity'), gen_random_uuid() || '.' || substring(f.path from '[a-z0-9]+$'), up is null)
    on conflict (bucket, path, made) do nothing returning id into fid;
    if fid is null then
      select id into fid from private.kept_files where bucket = f.bucket and path = f.path and made = coalesce(up, '-infinity');
    elsif up is not null then
      insert into private.errands (what, bucket, path, file_id) values ('copy', f.bucket, f.path, fid)
      on conflict (what, bucket, path) do nothing;
    end if;
    insert into private.kept_has (report_id, file_id, kind, position) values (r.id, fid, f.kind, f.position)
    on conflict do nothing;
  end loop;
end $$;

-- A moderator can open what a report is about, whether or not the original is still there.
create or replace function private.reported_media(media_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_moderator() and exists (select 1 from private.kept_files f
    join private.kept_has h on h.file_id = f.id join public.reports r on r.id = h.report_id
    where f.path = media_path and r.closed_at is null)
$$;
drop policy if exists "Moderators open what was reported" on storage.objects;
create policy "Moderators open what was reported" on storage.objects for select to authenticated
  using ((select public.is_moderator()) and (bucket_id = 'kept' or private.reported_media(name)));
drop policy if exists "Nothing that was taken down" on storage.objects;
create policy "Nothing that was taken down" on storage.objects as restrictive for select to authenticated
  using ((select public.is_moderator()) or not private.file_is_down(name));
drop policy if exists "One thing at a time" on storage.objects;
create policy "One thing at a time" on storage.objects as restrictive for delete to authenticated
  using (not private.being_copied(bucket_id, name) and not private.file_is_down(name));
drop policy if exists "Errands: read" on storage.objects;
create policy "Errands: read" on storage.objects for select to anon using (private.on_errand(bucket_id, name, 'read'));
drop policy if exists "Errands: copy" on storage.objects;
create policy "Errands: copy" on storage.objects for insert to anon with check (private.on_errand(bucket_id, name, 'copy'));
drop policy if exists "Errands: erase" on storage.objects;
create policy "Errands: erase" on storage.objects for delete to anon using (private.on_errand(bucket_id, name, 'erase'));

-- 4. Reporting --------------------------------------------------------------------------

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'request', 'added', 'accepted', 'post', 'like', 'comment', 'reply', 'note_like', 'with',
  'invite', 'joined', 'catalog_post', 'opened', 'returned', 'turn', 'turn_missed',
  'turn_declined', 'page', 'issue', 'resolved', 'report', 'looked', 'taken_down', 'put_back'));

-- Never who, and never what. Only that there's something to look at, and whether it can wait.
create or replace function private.tell_moderators(p_detail text) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, detail) select user_id, 'report', p_detail from private.moderators
$$;

create or replace function public.report(p_kind text, p_id uuid, p_reason text, p_details text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  about uuid;
  words text;
  new_id uuid;
begin
  if p_kind = 'card' then
    select user_id, caption into about, words from public.posts
    where id = p_id and (private.can_see_post(p_id) or (private.can_explore(user_id)
      and private.explore_may_use(catalog_id) and not private.has_rule(id)));
  elsif p_kind = 'note' then
    select user_id, body into about, words from public.comments
    where id = p_id and down_at is null and private.can_see_note(post_id, user_id);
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
  insert into public.reports (reporter_id, kind, thing_id, about_id, post_id, comment_id, slip_id, sticky_id, person_id, reason, details, said)
  values (auth.uid(), p_kind, p_id, about, case when p_kind = 'card' then p_id end,
    case when p_kind = 'note' then p_id end, case when p_kind = 'slip' then p_id end,
    case when p_kind = 'sticky' then p_id end, about,
    p_reason, nullif(btrim(p_details), ''), left(words, 500))
  on conflict do nothing returning id into new_id;
  if new_id is null then return; end if; -- they already told us
  begin
    perform private.set_aside(new_id);
  exception when others then
    raise warning 'set_aside: %', sqlerrm; -- the report still counts, and tidy_reports tries again
  end;
  perform private.tell_moderators(case when p_reason in ('minor', 'unsafe', 'nudity') then 'urgent' end);
  perform private.send_errands();
end $$;

-- For "Block them too", when all the page knows is what was reported.
create or replace function public.block_reported(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  about uuid := (select about_id from public.reports
    where reporter_id = auth.uid() and kind = p_kind and thing_id = p_id order by created_at desc limit 1);
begin
  if about is null or not exists (select 1 from public.profiles where id = about) then
    raise exception 'That didn''t work.' using errcode = '42501';
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), about) on conflict do nothing;
end $$;

-- 5. Looking at reports --------------------------------------------------------------------

create or replace function private.need_moderator() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_moderator() then raise exception 'Not allowed.' using errcode = '42501'; end if;
end $$;

create or replace function private.about_person(person uuid, k private.kept) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('username', p.username, 'full_name', p.full_name,
      'adult', private.is_adult(p.id), 'left', false, 'closed', private.is_closed(p.id),
      'reports', (select count(*) from public.reports where about_id = p.id))
    from public.profiles p where p.id = person
  union all
  select jsonb_build_object('username', k.username, 'full_name', k.full_name, 'adult', k.adult,
      'left', true, 'closed', false, 'reports', (select count(*) from public.reports where about_id = person))
    where not exists (select 1 from public.profiles where id = person) and k.report_id is not null
$$;

drop function if exists public.open_reports();
drop function if exists public.open_reports(text, uuid);
create function public.open_reports(p_show text default 'open', p_id uuid default null) returns table (
  id uuid, kind text, reason text, details text, said text, created_at timestamptz, person jsonb, reporter jsonb,
  files jsonb, gone boolean, note text, closed_at timestamptz, decision text, keep_until timestamptz,
  cleared boolean, kept boolean, looked_at timestamptz, down jsonb
) language sql stable security definer set search_path = '' as $$
  select r.id, r.kind, r.reason, r.details, coalesce(k.words, r.said), r.created_at,
    private.about_person(r.about_id, k), private.about_person(r.reporter_id, null),
    (select coalesce(jsonb_agg(jsonb_build_object('kind', h.kind, 'position', h.position, 'missing', f.missing,
        'copied', f.copied_at is not null,
        'bucket', case when f.copied_at is null then f.bucket else 'kept' end,
        'path', case when f.copied_at is null then f.path else f.copy end) order by h.position, h.kind), '[]')
      from private.kept_has h join private.kept_files f on f.id = h.file_id where h.report_id = r.id),
    r.kind <> 'person' and private.copy_of(r.kind, r.thing_id) is null,
    r.note, r.closed_at, r.decision, r.year_from + interval '1 year', r.cleared_at is not null, k.report_id is not null,
    (select max(l.at) from private.looks l where l.report_id = r.id),
    (select jsonb_build_object('rule', d.rule, 'at', d.at, 'told', d.told, 'reply', d.reply, 'replied_at', d.replied_at,
        'waiting', d.replied_at is not null and d.settled_at is null and d.back_at is null,
        'back_at', d.back_at, 'erased_at', d.erased_at)
      from private.down d where d.kind = r.kind and d.thing_id = r.thing_id and r.decision in ('down', 'back')
      order by d.at desc limit 1)
  from public.reports r left join private.kept k on k.report_id = r.id
  where public.is_moderator() and case when p_id is not null then r.id = p_id
    when p_show = 'closed' then r.closed_at is not null
    -- One line for each thing someone wrote back about, on its newest report.
    when p_show = 'replies' then r.decision = 'down' and r.id in (select d.report_id from private.down d
      where d.replied_at is not null and d.settled_at is null and d.back_at is null and d.erased_at is null)
    else r.closed_at is null end
  order by r.closed_at desc nulls first,
    case r.reason when 'minor' then 0 when 'unsafe' then 1 when 'nudity' then 2 when 'mean' then 3 when 'spam' then 5 else 4 end,
    r.created_at
  limit 100
$$;

-- For the number in Settings. Nobody else learns anything from it.
create or replace function public.reports_waiting() returns int
language sql stable security definer set search_path = '' as $$
  select case when public.is_moderator() then (select count(*)::int from public.reports where closed_at is null)
    + (select count(*)::int from private.down where replied_at is not null and settled_at is null
        and back_at is null and erased_at is null) else 0 end
$$;

-- Three slips before and after a reported one. Opening them is written down.
create or replace function public.slip_around(p_report uuid)
returns table (id uuid, who text, theirs boolean, reported boolean, body text, has text, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  k private.kept;
begin
  perform private.need_moderator();
  select x.* into k from private.kept x join public.reports r on r.id = x.report_id
  where x.report_id = p_report and x.kind = 'slip' and r.closed_at is null;
  if k.report_id is null then raise exception 'That report isn''t open.'; end if;
  insert into private.looks (moderator_id, report_id, what) values (auth.uid(), p_report, 'slips around it');
  return query
  with near as (
    (select s.* from public.slips s where s.booth_id = (k.copy->>'booth_id')::uuid and s.event is null
      and (s.created_at, s.id) < (k.made_at, k.thing_id) order by s.created_at desc, s.id desc limit 3)
    union all
    (select s.* from public.slips s where s.booth_id = (k.copy->>'booth_id')::uuid and s.event is null
      and (s.created_at, s.id) > (k.made_at, k.thing_id) order by s.created_at, s.id limit 3)
  )
  select n.id, coalesce(nullif(p.full_name, ''), p.username), n.user_id = k.person_id, false,
    case when n.taken_back then null else n.body end,
    case when n.taken_back then 'taken back' when n.video_path is not null then 'video' when n.photo_path is not null then 'photo'
      when n.voice_path is not null then 'voice' when n.post_id is not null then 'card' end, n.created_at
  from near n join public.profiles p on p.id = n.user_id
  union all
  select k.thing_id, coalesce(nullif(k.full_name, ''), k.username), true, true, k.words, null, k.made_at
  order by 7, 1;
end $$;

-- 6. Answering them ---------------------------------------------------------------------------

create or replace function private.take_down(r public.reports, p_rule text) returns private.down
language plpgsql security definer set search_path = '' as $$
declare
  c jsonb := private.copy_of(r.kind, r.thing_id);
  d private.down;
  ids uuid[];
begin
  if c is null or r.kind = 'person' then return null; end if;
  if r.kind = 'card' then
    if c->>'down_at' is not null then return null; end if;
    c := jsonb_build_object('only_me', c->'only_me', 'pinned_at', c->'pinned_at')
      || jsonb_build_object('files', (select jsonb_agg(f.path) from private.files_in('card', c) f));
    -- Only their own copy of it was ever theirs to see, so this hides it from everyone else as well.
    update public.posts set down_at = now(), only_me = true, pinned_at = null where id = r.thing_id;
  elsif r.kind = 'note' then
    if c->>'down_at' is not null then return null; end if;
    with hidden as (update public.comments set down_at = now()
      where (id = r.thing_id or parent_id = r.thing_id) and down_at is null returning id)
    select array_agg(id) into ids from hidden;
    c := jsonb_build_object('ids', to_jsonb(ids), 'files', (select jsonb_agg(f.path) from private.files_in('note', c) f));
  elsif r.kind = 'sticky' then
    if c->>'down_at' is not null then return null; end if;
    update public.stickies set down_at = now() where id = r.thing_id;
    c := jsonb_build_object('files', (select jsonb_agg(f.path) from private.files_in('sticky', c) f));
  else
    c := jsonb_build_object('slip', c, 'files', (select jsonb_agg(f.path) from private.files_in('slip', c) f),
      'reactions', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.slip_reactions x where x.slip_id = r.thing_id));
    perform private.clear_slip(r.thing_id);
  end if;
  insert into private.down (kind, thing_id, author_id, report_id, rule, files, saved)
  values (r.kind, r.thing_id, r.about_id, r.id, p_rule,
    coalesce((select array_agg(x) from jsonb_array_elements_text(case jsonb_typeof(c->'files') when 'array' then c->'files' else '[]' end) x), '{}'),
    c - 'files') returning * into d;
  return d;
end $$;

drop function if exists public.close_report(uuid, boolean);
create or replace function public.close_report(p_report uuid, p_take_down boolean, p_rule text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.reports;
  d private.down;
  quiet boolean;
begin
  perform private.need_moderator();
  select * into r from public.reports where id = p_report for update;
  if r.id is null or r.closed_at is not null then raise exception 'That report is already closed.'; end if;
  if p_rule is not null and p_rule not in ('mean', 'unsafe', 'nudity', 'spam', 'minor', 'other') then
    raise exception 'Pick a rule.';
  end if;
  if p_take_down then
    d := private.take_down(r, coalesce(p_rule, r.reason, 'other'));
    -- When a child may be at risk, the person hears nothing at all.
    quiet := d.rule = 'minor' or exists (select 1 from public.reports x
      where x.kind = r.kind and x.thing_id = r.thing_id and x.reason = 'minor');
    if d.id is not null and not quiet and not private.is_closed(d.author_id)
      and exists (select 1 from public.profiles where id = d.author_id) then
      update private.down set told = true where id = d.id;
      insert into public.notifications (user_id, kind, detail) values (d.author_id, 'taken_down', d.kind || ':' || d.rule);
    end if;
  end if;
  -- Everyone's reports of the same thing are answered together.
  with answered as (
    update public.reports x set closed_at = now(), decision = case when d.id is null then 'up' else 'down' end
    where x.closed_at is null and x.kind = r.kind and x.thing_id = r.thing_id returning x.reporter_id
  )
  insert into public.notifications (user_id, kind)
  select distinct reporter_id, 'looked' from answered where reporter_id is not null;
end $$;

-- After someone writes back, or when it was a mistake.
create or replace function public.settle_takedown(p_report uuid, p_back boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.reports;
  d private.down;
  s jsonb;
begin
  perform private.need_moderator();
  select * into r from public.reports where id = p_report;
  select * into d from private.down x where x.kind = r.kind and x.thing_id = r.thing_id
    and x.back_at is null and x.erased_at is null for update;
  if d.id is null then raise exception 'It''s too late to put that back.'; end if;
  if not p_back then
    update private.down set settled_at = now() where id = d.id;
    return;
  end if;
  update private.down set back_at = now(), settled_at = now(), saved = '{}' where id = d.id;
  if d.kind = 'card' then
    update public.posts p set down_at = null, only_me = coalesce((d.saved->>'only_me')::boolean, false),
      pinned_at = case when (select count(*) from public.posts x where x.user_id = p.user_id and x.pinned_at is not null) < 3
        then (d.saved->>'pinned_at')::timestamptz end
    where p.id = d.thing_id;
  elsif d.kind = 'note' then
    update public.comments set down_at = null where id in (select x::uuid from jsonb_array_elements_text(d.saved->'ids') x);
  elsif d.kind = 'sticky' then
    update public.stickies set down_at = null where id = d.thing_id;
  else
    s := d.saved->'slip';
    update public.slips set taken_back = false, body = s->>'body',
      photo_path = s->>'photo_path', photo_width = (s->>'photo_width')::int, photo_height = (s->>'photo_height')::int,
      voice_path = s->>'voice_path', voice_seconds = (s->>'voice_seconds')::int,
      video_path = s->>'video_path', video_seconds = (s->>'video_seconds')::int,
      post_id = (select id from public.posts where id = (s->>'post_id')::uuid),
      reply_to = (select id from public.slips where id = (s->>'reply_to')::uuid),
      carved_at = (s->>'carved_at')::timestamptz
    where id = d.thing_id;
    insert into public.slip_reactions (slip_id, user_id, kind)
    select d.thing_id, p.id, x->>'kind' from jsonb_array_elements(d.saved->'reactions') x
    join public.profiles p on p.id = (x->>'user_id')::uuid on conflict do nothing;
  end if;
  update public.reports set decision = 'back' where kind = d.kind and thing_id = d.thing_id and decision = 'down';
  if d.told then
    delete from public.notifications where user_id = d.author_id and kind = 'taken_down' and created_at = d.at;
    insert into public.notifications (user_id, kind, detail)
    select id, 'put_back', d.kind from public.profiles where id = d.author_id;
  end if;
end $$;

create or replace function public.note_report(p_report uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_moderator();
  update public.reports set note = nullif(btrim(p_note), '') where id = p_report;
end $$;

-- One way only. Letting go of something early isn't a button.
create or replace function public.keep_a_year(p_report uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_moderator();
  update public.reports x set year_from = now() from public.reports r
  where r.id = p_report and x.kind = r.kind and x.thing_id = r.thing_id and x.year_from is null and x.cleared_at is null;
end $$;

create or replace function public.close_account(p_report uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  person uuid := (select person_id from public.reports where id = p_report);
  c public.calls;
begin
  perform private.need_moderator();
  if person is null then raise exception 'That account is already gone.'; end if;
  if exists (select 1 from private.moderators where user_id = person) then
    raise exception 'A moderator''s account can''t be closed here.';
  end if;
  -- Hang up first, while both phones can still be told.
  for c in select * from public.calls where status <> 'over' and person in (caller_id, callee_id) loop
    perform private.finish_call(c);
  end loop;
  insert into private.closed_accounts (user_id, closed_by, report_id) values (person, auth.uid(), p_report)
  on conflict do nothing;
  -- The check at the top does the rest at once. This stops them logging in again.
  if to_regclass('auth.sessions') is not null then
    execute 'update auth.users set banned_until = $1 where id = $2' using timestamptz '2999-01-01 00:00+00', person;
    execute 'delete from auth.sessions where user_id = $1' using person;
  end if;
end $$;

create or replace function public.reopen_account(p_person uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_moderator();
  delete from private.closed_accounts where user_id = p_person;
  if found and to_regclass('auth.sessions') is not null then
    execute 'update auth.users set banned_until = null where id = $1' using p_person;
  end if;
end $$;

create or replace function public.closed_accounts()
returns table (id uuid, username text, full_name text, closed_at timestamptz, ready boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.username, p.full_name, c.closed_at, private.closing_works()
  from private.closed_accounts c join public.profiles p on p.id = c.user_id
  where public.is_moderator() order by c.closed_at desc
$$;
create or replace function public.closing_works() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_moderator() and private.closing_works()
$$;

-- For the person whose card came down: what, which rule, and one chance to write back.
create or replace function public.my_takedowns()
returns table (id uuid, kind text, rule text, at timestamptz, reply text, open boolean)
language sql stable security definer set search_path = '' as $$
  select d.id, d.kind, d.rule, d.at, d.reply, d.replied_at is null from private.down d
  where d.author_id = auth.uid() and d.told and d.back_at is null and d.at > now() - interval '30 days'
  order by d.at desc
$$;
create or replace function public.answer_takedown(p_id uuid, p_words text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(btrim(p_words), '') = '' then raise exception 'Write something first.'; end if;
  update private.down set reply = left(btrim(p_words), 1000), replied_at = now()
  where id = p_id and author_id = auth.uid() and told and replied_at is null and back_at is null
    and at > now() - interval '30 days';
  if not found then raise exception 'You''ve already written back about this one.'; end if;
  perform private.tell_moderators('reply');
end $$;

-- 7. Leaving --------------------------------------------------------------------------------------

create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  proven timestamptz := (select max(to_timestamp((a->>'timestamp')::bigint))
    from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]')) a);
begin
  if private.is_closed(me) then raise exception 'This account is closed.' using errcode = '42501'; end if;
  if me is null or proven is null or proven < now() - interval '10 minutes' then
    raise exception 'Type your password again first.' using errcode = '42501';
  end if;
  -- The app empties their folders first. Anything still there goes right after they do.
  insert into private.errands (what, bucket, path)
  select 'erase', bucket_id, name from storage.objects
  where bucket_id in ('post-media', 'avatars', 'voice', 'videos', 'post-images') and name like me || '/%'
  on conflict (what, bucket, path) do nothing;
  update private.down set erased_at = now(), saved = '{}' where author_id = me and back_at is null and erased_at is null;
  delete from public.profiles where id = me;
  delete from auth.users where id = me;
  perform private.send_errands();
end $$;

-- 8. Every minute: letting go of what's due ----------------------------------------------------------

create or replace function private.tidy_reports() returns void
language plpgsql security definer set search_path = '' as $$
declare
  d private.down;
  r record;
  f private.kept_files;
begin
  delete from private.errand_passes where at < now() - interval '10 minutes';
  -- Anything that couldn't be set aside when it was reported.
  for r in select x.id from public.reports x where x.closed_at is null
    and not exists (select 1 from private.kept k where k.report_id = x.id)
    and private.copy_of(x.kind, x.thing_id) is not null limit 20
  loop
    perform private.set_aside(r.id);
  end loop;
  -- 30 days after it came down, unless it's being kept for a year.
  for d in select * from private.down x where x.at < now() - interval '30 days' and x.back_at is null and x.erased_at is null
    and not exists (select 1 from public.reports y where y.kind = x.kind and y.thing_id = x.thing_id
      and y.year_from > now() - interval '1 year')
    limit 100 for update skip locked
  loop
    update private.down set erased_at = now(), saved = '{}' where id = d.id;
    if d.kind = 'card' then delete from public.posts where id = d.thing_id and down_at is not null;
    elsif d.kind = 'note' then delete from public.comments where id = d.thing_id and down_at is not null;
    elsif d.kind = 'sticky' then delete from public.stickies where id = d.thing_id and down_at is not null;
    end if;
    perform private.erase_later(o.bucket_id, o.name) from storage.objects o where o.name = any (d.files) and o.bucket_id <> 'kept';
  end loop;
  -- 90 days after a report is closed, or a year when it's marked.
  for r in select x.id from public.reports x where x.cleared_at is null and x.closed_at < now() - interval '90 days'
    and (x.year_from is null or x.year_from < now() - interval '1 year') limit 100
  loop
    delete from private.kept where report_id = r.id;
    delete from private.looks where report_id = r.id;
    update private.down set reply = null where report_id = r.id;
    update public.reports set cleared_at = now(), said = null, details = null where id = r.id;
  end loop;
  for f in select * from private.kept_files x where not exists (select 1 from private.kept_has h where h.file_id = x.id) limit 100 loop
    if f.copied_at is not null then perform private.erase_later('kept', f.copy); end if;
    delete from private.kept_files where id = f.id;
  end loop;
  perform private.send_errands();
end $$;

-- The Reports page does the same when it opens, in case the timer is off.
create or replace function public.start_errands() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  p uuid;
begin
  perform private.need_moderator();
  if not exists (select 1 from private.errands where next_at <= now()) then return null; end if;
  insert into private.errand_passes default values returning pass into p;
  return p;
end $$;

do $$ begin
  perform cron.schedule('catalog-reports', '* * * * *', 'select private.tidy_reports()');
exception when others then raise notice 'pg_cron is off, so old copies are only cleared by hand: %', sqlerrm;
end $$;

-- 9. Who may do what ------------------------------------------------------------------------------------

revoke all on function private.is_closed(uuid), private.is_gone(uuid), private.caller_is_open(), private.closing_works(),
  private.may_review(uuid), private.file_is_down(text), private.card_is_down(uuid), private.files_in(text, jsonb),
  private.copy_of(text, uuid), private.send_errands(), private.on_errand(text, text, text), private.in_use(text, text),
  private.erase_later(text, text), private.being_copied(text, text), private.set_aside(uuid), private.tell_moderators(text),
  private.need_moderator(), private.about_person(uuid, private.kept), private.take_down(public.reports, text),
  private.tidy_reports() from public, anon, authenticated;
-- The rules above ask these on behalf of whoever is looking.
grant execute on function private.is_gone(uuid), private.caller_is_open(), private.file_is_down(text),
  private.card_is_down(uuid), private.being_copied(text, text) to authenticated;
grant execute on function private.on_errand(text, text, text) to anon;

revoke all on function public.take_errands(uuid), public.finish_errands(uuid), public.report(text, uuid, text, text),
  public.block_reported(text, uuid), public.open_reports(text, uuid), public.reports_waiting(), public.slip_around(uuid),
  public.close_report(uuid, boolean, text), public.settle_takedown(uuid, boolean), public.note_report(uuid, text),
  public.keep_a_year(uuid), public.close_account(uuid), public.reopen_account(uuid), public.closed_accounts(),
  public.closing_works(), public.my_takedowns(), public.answer_takedown(uuid, text), public.start_errands()
  from public, anon, authenticated;
grant execute on function public.report(text, uuid, text, text), public.block_reported(text, uuid),
  public.open_reports(text, uuid), public.reports_waiting(), public.slip_around(uuid),
  public.close_report(uuid, boolean, text), public.settle_takedown(uuid, boolean), public.note_report(uuid, text),
  public.keep_a_year(uuid), public.close_account(uuid), public.reopen_account(uuid), public.closed_accounts(),
  public.closing_works(), public.my_takedowns(), public.answer_takedown(uuid, text), public.start_errands() to authenticated;
-- The site has no login of its own. The single-use pass is what lets it in.
grant execute on function public.take_errands(uuid), public.finish_errands(uuid) to anon;

-- Reports that were already open get their copies now.
select private.tidy_reports();

commit;
