-- 014: looking after people under 18.
--   1. The day someone turns 18: nothing opens by itself, and nothing from before is shown.
--   2. Being asked before you're sat in a group booth with people you don't know.
--   3. "Ask me first" starts on for everyone under 18, and a flood of requests arrives slowly.
--   4. The short cards people see about all this.
-- Run after 013. If you ever run 013 again, run this one again after it.
-- Paste all of this into the Supabase SQL Editor and
-- press Run. It either all works or changes nothing, and running it twice is fine.
begin;

-- 1. Turning 18 --------------------------------------------------------------------------

-- The date someone turns 18. Born on 29 February: 1 March, as it has always been here.
create or replace function private.birthday_18(born date) returns date
language sql immutable set search_path = '' as $$
  select case when extract(month from born) = 2 and extract(day from born) = 29
    then make_date(extract(year from born)::int + 18, 3, 1)
    else (born + interval '18 years')::date end
$$;

-- When that day has begun everywhere on Earth. What someone made before this moment counts
-- as made before they were 18, whatever their phone's time zone says or said.
create or replace function private.grown_from(born date) returns timestamptz
language sql immutable set search_path = '' as $$
  select private.birthday_18(born)::timestamp at time zone 'Etc/GMT+12'
$$;

-- Today in a time zone. An unknown one counts as UTC, and one that doesn't exist on Earth
-- can't reach further than the zones that do.
create or replace function private.day_in(zone text) returns date
language plpgsql stable set search_path = '' as $$
declare
  utc timestamp := now() at time zone 'UTC';
  there timestamp;
begin
  begin
    there := now() at time zone zone;
  exception when others then
    there := utc;
  end;
  return least(greatest(coalesce(there, utc), utc - interval '12 hours'), utc + interval '14 hours')::date;
end $$;

-- 18 on their own calendar, not the server's. 18 years are 6574 or 6575 days, so only the
-- week around the birthday needs a closer look. For everyone else this is one subtraction.
create or replace function private.is_18(born date, zone text) returns boolean
language sql stable set search_path = '' as $$
  select case
    when (now() at time zone 'UTC')::date - born > 6578 then true
    when (now() at time zone 'UTC')::date - born < 6571 then false
    else private.birthday_18(born) <= private.day_in(zone) end
$$;

-- No birth date on file still counts as "not an adult".
create or replace function private.is_adult(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  -- The first half answers for nearly every adult without another call. See is_18.
  select coalesce((select (now() at time zone 'UTC')::date - birth_date > 6578 or private.is_18(birth_date, time_zone)
    from public.account_settings where user_id = uid), false)
$$;

-- What each person has been told, and when. Written only by the functions below.
create table if not exists public.young_notices (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  ask_first_due boolean not null default false, -- we switched it on for them, and owe them a word
  ask_first_at timestamptz,
  safety_at timestamptz,
  eighteen_at timestamptz
);
alter table public.young_notices enable row level security;
revoke all on public.young_notices from public, anon, authenticated;

-- grew_up: they were under 18 here at some point. Set by the database, for good.
-- open_to_adults: adults they don't know may find and add them. True for whoever joined as an
-- adult, as before. For everyone else it stays off until they are 18 and say so.
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public'
    and table_name = 'account_settings' and column_name = 'grew_up') then
    alter table public.account_settings
      add column grew_up boolean not null default false,
      add column open_to_adults boolean not null default true;
    -- Everyone who joined before turning 18, whether or not they are 18 by now.
    update public.account_settings set grew_up = true, open_to_adults = false, discoverable = false
    where created_at < private.grown_from(birth_date);
    -- Once only: switched on for those who are under 18 today, and they'll be told.
    insert into public.young_notices (user_id, ask_first_due)
    select user_id, true from public.account_settings
    where not private.is_18(birth_date, time_zone) and not ask_first
    on conflict (user_id) do update set ask_first_due = true;
    update public.account_settings set ask_first = true
    where not private.is_18(birth_date, time_zone) and not ask_first;
  end if;
end $$;
revoke update (grew_up) on public.account_settings from authenticated;
revoke insert (grew_up, open_to_adults) on public.account_settings from authenticated;
grant update (open_to_adults) on public.account_settings to authenticated;

create or replace function private.keep_young() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_18(new.birth_date, new.time_zone) then return new; end if;
  new.grew_up := true;
  new.discoverable := false;
  new.open_to_adults := false;
  if tg_op = 'INSERT' then new.ask_first := true; end if; -- a start, not a rule: they can turn it off
  return new;
end $$;
drop trigger if exists keep_young on public.account_settings;
create trigger keep_young before insert or update on public.account_settings
  for each row execute function private.keep_young();

-- Whether an adult may come across another adult. Being in Explore includes being found.
-- Two people about the same age who both grew up here can, so school friends don't lose
-- each other on the day one of them turns 18.
create or replace function private.found_by(person uuid, seeker uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.open_to_adults or p.discoverable or (p.grew_up and exists (
      select 1 from public.account_settings s where s.user_id = seeker and s.grew_up
        and abs(s.birth_date - p.birth_date) <= 731))
    from public.account_settings p where p.user_id = person), false)
$$;

-- The same, and whether they are an adult at all, in one look. Search asks this about everyone.
create or replace function private.finds_adult(seeker uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select ((now() at time zone 'UTC')::date - p.birth_date > 6578 or private.is_18(p.birth_date, p.time_zone))
      and (p.open_to_adults or p.discoverable or private.found_by(person, seeker))
    from public.account_settings p where p.user_id = person), false)
$$;

-- An adult and someone under 18 are on different sides. So are an adult and someone who has
-- turned 18 and hasn't opened up to adults. Only friends share a space across that line.
create or replace function private.same_side(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_adult(a) = private.is_adult(b)
    and (not private.is_adult(a) or (private.found_by(a, b) and private.found_by(b, a)))
$$;
create or replace function private.can_share_space(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select a = b or (not private.are_blocked(a, b) and (private.same_side(a, b) or private.are_friends(a, b)))
$$;

-- Were they on different sides of 18 at that moment? Then what one of them said stays hidden
-- from the other. Whoever joined as an adult counts as always having been one.
create or replace function private.apart_then(a uuid, b uuid, at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_settings x, public.account_settings y
    where x.user_id = a and y.user_id = b and (x.grew_up or y.grew_up)
      and (not x.grew_up or private.grown_from(x.birth_date) <= at)
        <> (not y.grew_up or private.grown_from(y.birth_date) <= at))
$$;
create or replace function private.shares_then(a uuid, b uuid, at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_share_space(a, b) and (a = b or not private.apart_then(a, b, at) or private.are_friends(a, b))
$$;

-- An adult can never send a request to someone under 18, nor to someone who hasn't opened up.
create or replace function private.can_request(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_settings(auth.uid()) and private.has_settings(other)
    and not private.is_blocked(other)
    and (not private.is_adult(auth.uid())
      or (private.is_adult(other) and private.found_by(other, auth.uid())))
$$;

create or replace function private.can_see_profile(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select other = auth.uid() or private.may_review(other)
    or (not private.is_gone(other) and (
      exists (select 1 from public.connections
        where (requester_id = auth.uid() and addressee_id = other)
           or (requester_id = other and addressee_id = auth.uid()))
      or (not private.is_blocked(other)
        and (private.finds_adult(auth.uid(), other)
          or (private.has_settings(auth.uid()) and not private.is_adult(auth.uid()))))
      -- so you can still find and unblock someone you could see when you blocked them
      or (exists (select 1 from public.blocks
          where blocker_id = auth.uid() and blocked_id = other and knew)
        and (private.is_adult(other) or not private.is_adult(auth.uid())))))
$$;

-- Explore: between adults only. For someone who grew up here it stays off, both ways, until
-- they turn it on.
create or replace function private.can_explore(author uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select author <> auth.uid()
    and private.is_adult(auth.uid()) and private.is_adult(author)
    and not private.is_blocked(author)
    and coalesce((select discoverable from public.account_settings where user_id = author), false)
    and coalesce((select discoverable or not grew_up from public.account_settings
      where user_id = auth.uid()), false)
$$;
-- And nothing from before their 18th birthday is ever offered there, even then.
create or replace function private.from_before_18(author uuid, at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select grew_up and at < private.grown_from(birth_date)
    from public.account_settings where user_id = author), true)
$$;

create or replace function private.can_see_media(media_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.post_media m join public.posts p on p.id = m.post_id
    where media_path in (m.path, m.poster) and p.down_at is null and (
      private.can_see_post(p.id)
      or (private.can_explore(p.user_id) and private.explore_may_use(p.catalog_id)
        and not private.has_rule(p.id) and not private.from_before_18(p.user_id, p.created_at)
        and m.seconds is null and m.position < ((select count(*) from public.post_media x
          where x.post_id = p.id) + 4) / 5)))
  or exists (select 1 from public.missing_pages g
    where g.path = media_path and private.can_see_page(g))
$$;

create or replace function public.explore_posts() returns table (
  post_id uuid, author_id uuid, username text, full_name text, avatar_url text,
  caption text, created_at timestamptz, photo_count int, preview jsonb, mutual_friends int
) language sql stable security definer set search_path = '' as $$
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
      where p.user_id = pool.id and p.down_at is null and private.explore_may_use(p.catalog_id) and not private.has_rule(p.id)
        and not private.from_before_18(p.user_id, p.created_at)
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
$$;

-- Everything else that is shared between people who aren't friends looks at when it was made.
create or replace function private.sees_slip(viewer uuid, bid uuid, author uuid, said timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.booth_members
      where booth_id = bid and user_id = viewer and joined_at <= said)
    and private.shares_then(viewer, author, said)
$$;

create or replace function private.through_someone(pid uuid, author uuid, cid uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select cid is null and not private.has_rule(pid)
    and private.shares_then(viewer, author, (select created_at from public.posts where id = pid))
    and exists (select 1 from public.post_people w where w.post_id = pid and w.joined
      and private.are_friends(author, w.user_id) and private.are_friends(w.user_id, viewer))
$$;
create or replace function private.sees_card(pid uuid, author uuid, cid uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (private.can_see(author, cid) and private.rule_allows(pid, viewer)
      and (private.shares_with(author, viewer)
        or not private.apart_then(author, viewer, (select created_at from public.posts where id = pid))))
    or (not coalesce((select only_me from public.posts where id = pid), true)
      and not private.is_blocked(author)
      and (private.on_card(pid, author, cid, viewer) or private.through_someone(pid, author, cid, viewer)))
$$;

create or replace function private.can_see_page(p public.missing_pages) returns boolean
language sql stable security definer set search_path = '' as $$
  select p.author_id = auth.uid() or (private.page_is_open(p) and not private.is_gone(p.author_id) and (p.about_id = auth.uid()
    or (p.shared and private.is_friend(p.about_id)
      and private.shares_then(auth.uid(), p.author_id, p.created_at))))
$$;

-- Notes, reactions and votes on a mutual friend's card.
create or replace function private.can_see_note(pid uuid, writer uuid, at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_see_post(pid) and not private.is_gone(writer)
    and (private.owns_post(pid) or private.shares_then(auth.uid(), writer, at))
$$;
-- A vote has no time of its own, so it counts as old as its card.
create or replace function private.can_see_vote(pid uuid, voter uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_see_note(pid, voter, (select created_at from public.posts where id = pid))
$$;
drop policy if exists "See comments on posts you can see" on public.comments;
create policy "See comments on posts you can see" on public.comments for select to authenticated
  using (user_id = (select auth.uid()) or private.can_see_note(post_id, user_id, created_at));
drop policy if exists "See likes on posts you can see" on public.likes;
create policy "See likes on posts you can see" on public.likes for select to authenticated
  using (user_id = (select auth.uid()) or private.can_see_note(post_id, user_id, created_at));
drop policy if exists "See votes on polls you can see" on public.poll_votes;
create policy "See votes on polls you can see" on public.poll_votes for select to authenticated
  using (user_id = (select auth.uid()) or private.can_see_vote(post_id, user_id));
create or replace function private.sees_note_id(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.comments c where c.id = cid and c.down_at is null
    and (c.user_id = auth.uid() or private.can_see_note(c.post_id, c.user_id, c.created_at)))
$$;
drop policy if exists "See likes on notes" on public.comment_likes;
create policy "See likes on notes" on public.comment_likes for select to authenticated
  using (user_id = (select auth.uid()) or (private.sees_note_id(comment_id)
    and private.shares_then((select auth.uid()), user_id, created_at)));
create or replace function private.takes_reply(pid uuid, parent uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select parent is null or exists (select 1 from public.comments c join public.posts p on p.id = c.post_id
    where c.id = parent and c.post_id = pid and c.parent_id is null and c.down_at is null
      and not p.replies_off and private.can_see_note(pid, c.user_id, c.created_at))
$$;
create or replace function private.likes_note(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.comments c join public.posts p on p.id = c.post_id
    where c.id = cid and c.down_at is null and not p.note_likes_off and private.can_see_note(p.id, c.user_id, c.created_at)
      and not private.is_limited(p.id))
$$;
create or replace function public.note_likes(p_posts uuid[]) returns table (note_id uuid, likes int, mine boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, count(*)::int, bool_or(l.user_id = auth.uid())
  from public.comments c join public.comment_likes l on l.comment_id = c.id
  where c.post_id = any (p_posts[1:100]) and private.can_see_note(c.post_id, c.user_id, c.created_at)
    and c.down_at is null and not private.is_gone(l.user_id)
  group by c.id
$$;
create or replace function private.can_see_shared_file(file text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.comments c where c.photo_path = file and c.down_at is null
      and private.can_see_note(c.post_id, c.user_id, c.created_at))
    or exists (select 1 from public.slips s where file in (s.photo_path, s.voice_path, s.video_path)
      and private.sees_slip(auth.uid(), s.booth_id, s.user_id, s.created_at))
    or exists (select 1 from public.stickies k where file in (k.path, k.poster) and private.sees_sticky(k))
    or private.reported_media(file)
$$;

-- 2. Slowly, for people under 18 ------------------------------------------------------------

-- Who reached out to someone under 18, and when that person gets to see it. Past a number no
-- group of friends reaches, new ones arrive later instead of all at once. Nobody is told.
create table if not exists private.young_contacts (
  id bigint generated always as identity primary key,
  from_id uuid not null references public.profiles(id) on delete cascade,
  to_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('add', 'booth')),
  at timestamptz not null default clock_timestamp(),
  shows_at timestamptz not null
);
create index if not exists young_contacts_to on private.young_contacts (to_id, kind, shows_at desc);
create index if not exists young_contacts_from on private.young_contacts (from_id, kind, shows_at desc);
create index if not exists young_contacts_old on private.young_contacts (shows_at);
alter table private.young_contacts enable row level security;
revoke all on private.young_contacts from public, anon, authenticated;

create or replace function private.in_common(a uuid, b uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from (
    select case when requester_id = a then addressee_id else requester_id end as id
    from public.connections where status = 'accepted' and a in (requester_id, addressee_id)
    intersect
    select case when requester_id = b then addressee_id else requester_id end
    from public.connections where status = 'accepted' and b in (requester_id, addressee_id)) x
$$;

create or replace function private.reach_out(sender uuid, person uuid, what text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  shows timestamptz := now();
  before timestamptz;
  -- Shown to one person in a day, sent by one person in a day, and sent by one in an hour.
  most_in constant int := case what when 'add' then 15 else 10 end;
  most_out constant int := case what when 'add' then 30 else 40 end;
  most_hour constant int := case what when 'add' then 15 else 20 end;
begin
  if not private.has_settings(person) or private.is_adult(person) then return shows; end if;
  if what = 'add' and private.in_common(sender, person) > 0 then return shows; end if;
  -- Always in the same order, so many at once can neither slip past nor get stuck.
  perform pg_advisory_xact_lock(hashtextextended(least(sender, person)::text, 14));
  perform pg_advisory_xact_lock(hashtextextended(greatest(sender, person)::text, 14));
  delete from private.young_contacts where shows_at < now() - interval '2 days';
  -- Taking it back and asking again is the same request, and waits just as long.
  select max(shows_at) into before from private.young_contacts
  where from_id = sender and to_id = person and kind = what and shows_at > now() - interval '1 day';
  if before is not null then return greatest(before, now()); end if;

  select greatest(shows, shows_at + interval '1 day') into before from private.young_contacts
  where to_id = person and kind = what and shows_at > now() - interval '1 day'
  order by shows_at desc offset most_in - 1 limit 1;
  shows := greatest(shows, before);
  select greatest(shows, shows_at + interval '1 day') into before from private.young_contacts
  where from_id = sender and kind = what and shows_at > now() - interval '1 day'
  order by shows_at desc offset most_out - 1 limit 1;
  shows := greatest(shows, before);
  select greatest(shows, shows_at + interval '1 hour') into before from private.young_contacts
  where from_id = sender and kind = what and shows_at > now() - interval '1 hour'
  order by shows_at desc offset most_hour - 1 limit 1;
  shows := greatest(shows, before);

  insert into private.young_contacts (from_id, to_id, kind, shows_at) values (sender, person, what, shows);
  return shows;
end $$;

create or replace function private.shows_at(sender uuid, person uuid, what text) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select greatest(now(), max(shows_at)) from private.young_contacts
  where from_id = sender and to_id = person and kind = what
$$;
create or replace function private.is_waiting(sender uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.young_contacts
    where from_id = sender and to_id = person and kind = 'add' and shows_at > now())
$$;

-- One that is on its way is never shared straight off: it always arrives as a question.
create or replace function private.set_agreed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.agreed := private.reach_out(new.requester_id, new.addressee_id, 'add') <= now()
    and not coalesce((select ask_first from public.account_settings
      where user_id = new.addressee_id), true)
    and (private.is_adult(new.requester_id) or not private.is_adult(new.addressee_id));
  return new;
end $$;

-- The person who asked sees no difference. The other one sees it when it arrives.
drop policy if exists "See your own connections" on public.connections;
create policy "See your own connections" on public.connections for select to authenticated
  using ((select auth.uid()) = requester_id
    or ((select auth.uid()) = addressee_id and not private.is_waiting(requester_id, addressee_id)));

create or replace function private.notify_connection() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.notifications (user_id, actor_id, kind, created_at)
    values (new.addressee_id, new.requester_id, case when new.agreed then 'added' else 'request' end,
      private.shows_at(new.requester_id, new.addressee_id, 'add'));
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
end $$;

-- Called just before someone adds a person. True means: ask "Do you know this person?" first,
-- because you're under 18 and have no friends in common. Once sure, a request from that same
-- person that is still on its way arrives now, so the two of you simply find each other.
create or replace function public.before_adding(p_person uuid, p_sure boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_settings(auth.uid()) or private.is_adult(auth.uid()) then return false; end if;
  if not coalesce(p_sure, false)
    and (not private.can_see_profile(p_person) or private.in_common(auth.uid(), p_person) = 0) then
    return true;
  end if;
  update private.young_contacts set shows_at = now()
  where from_id = p_person and to_id = auth.uid() and kind = 'add' and shows_at > now();
  return false;
end $$;

-- "Just let them see" can't work when someone under 18 asks an adult, so it isn't offered.
create or replace function public.can_let_in(p_person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.connections
      where requester_id = p_person and addressee_id = auth.uid() and status = 'pending' and not agreed)
    and (private.is_adult(p_person) or not private.is_adult(auth.uid()))
$$;
create or replace function public.let_in(p_person uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.connections set agreed = true
  where requester_id = p_person and addressee_id = auth.uid() and status = 'pending'
    and (private.is_adult(p_person) or not private.is_adult(auth.uid()));
  if not found then return; end if; -- still waiting for an answer, so it stays in Notifications
  delete from public.notifications where user_id = auth.uid() and actor_id = p_person and kind = 'request';
end $$;

-- 3. Booths ------------------------------------------------------------------------------------

-- Someone who was asked is not in the booth. They're kept apart from booth_members, so every
-- rule about slips, reading, typing and calls treats them as the outsider they still are.
create table if not exists public.booth_asks (
  booth_id uuid not null references public.booths(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  asked_by uuid not null references public.profiles(id) on delete cascade,
  asked_at timestamptz not null default now(),
  no_at timestamptz, -- they said no. Only the database knows.
  primary key (booth_id, user_id)
);
create index if not exists booth_asks_user on public.booth_asks (user_id) where no_at is null;
create index if not exists booth_asks_by on public.booth_asks (asked_by);
alter table public.booth_asks enable row level security;
revoke all on public.booth_asks from public, anon, authenticated;
drop trigger if exists throttle on public.booth_asks;
create trigger throttle before insert on public.booth_asks
  for each row execute function private.throttle_row('60');

-- Whoever was asked counts here whatever they answered, so nobody can tell from who else fits.
create or replace function private.can_seat(bid uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_friend(person) and not exists (
    select 1 from (select user_id from public.booth_members where booth_id = bid
      union select user_id from public.booth_asks where booth_id = bid) m
    where not private.can_share_space(m.user_id, person))
$$;

create or replace function private.ask_to_sit(bid uuid, person uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  insert into public.booth_asks as a (booth_id, user_id, asked_by) values (bid, person, me)
  on conflict (booth_id, user_id) do update set asked_by = me, asked_at = now(), no_at = null
    -- A no lasts a month. Until then, asking again looks the same and does nothing.
    where a.no_at < now() - interval '30 days';
  if not found then return; end if;
  if private.reach_out(me, person, 'booth') > now() then return; end if;
  perform private.tell(person, 'slip', jsonb_build_object('id', bid, 'booth_id', bid, 'user_id', me, 'fresh', true));
  if exists (select 1 from public.account_settings where user_id = person and push_booth) then
    -- No booth name: whoever wrote it hasn't been let in yet.
    perform private.push(person, jsonb_build_object('kind', 'slip', 'booth_id', bid, 'booth', null,
      'is_group', false, 'text', 'Wants you in a group booth. You choose first.',
      'photo', false, 'video', false, 'voice', false, 'card', false,
      'who', (select coalesce(nullif(full_name, ''), username) from public.profiles where id = me)));
  end if;
end $$;

create or replace function private.seat(bid uuid, p_people uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  person uuid;
  fresh uuid[];
  everyone uuid[];
begin
  -- One change to a booth at a time, so two people added at once are checked against each other.
  perform 1 from public.booths where id = bid for update;
  select coalesce(array_agg(distinct x), '{}') into fresh from unnest(p_people) x
  where x is not null and not exists (select 1 from public.booth_members where booth_id = bid and user_id = x);
  if cardinality(fresh) + (select count(*) from public.booth_members where booth_id = bid) > 12 then
    raise exception 'A booth fits up to 12 people.';
  end if;
  foreach person in array fresh loop
    if not private.can_seat(bid, person)
      or exists (select 1 from unnest(fresh) o where not private.can_share_space(o, person)) then
      raise exception 'Someone there can''t share a booth with everyone in it.';
    end if;
  end loop;
  select array_agg(id) into everyone from (select user_id as id from public.booth_members where booth_id = bid
    union select user_id from public.booth_asks where booth_id = bid
    union select unnest(fresh)) x;
  foreach person in array fresh loop
    if exists (select 1 from public.booth_asks where booth_id = bid and user_id = person)
      or exists (select 1 from unnest(everyone) o where o <> person and not private.are_friends(o, person)) then
      perform private.ask_to_sit(bid, person);
    else
      insert into public.booth_members (booth_id, user_id) values (bid, person);
    end if;
  end loop;
  if (select count(*) from public.booth_asks where booth_id = bid) > 24 then
    raise exception 'That''s a lot of people for one booth. Start another one.';
  end if;
end $$;

create or replace function public.add_to_booth(p_booth uuid, p_people uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  person uuid;
  already uuid[] := (select array_agg(user_id) from public.booth_members where booth_id = p_booth);
begin
  perform private.need_group(p_booth);
  perform private.seat(p_booth, p_people);
  for person in select user_id from public.booth_members
    where booth_id = p_booth and user_id = any (p_people) and not user_id = any (already)
  loop
    perform private.add_event(p_booth, person, 'joined');
  end loop;
end $$;

-- Asks that still stand: not answered, not on their way, from a friend who's still in the
-- booth, and with nobody there you should be kept apart from.
create or replace function private.open_asks(person uuid) returns setof public.booth_asks
language sql stable security definer set search_path = '' as $$
  select a.* from public.booth_asks a
  where a.user_id = person and a.no_at is null and private.are_friends(a.asked_by, person)
    and exists (select 1 from public.booth_members m where m.booth_id = a.booth_id and m.user_id = a.asked_by)
    and not exists (select 1 from public.booth_members m where m.booth_id = a.booth_id
      and not private.can_share_space(m.user_id, person))
    and not exists (select 1 from private.young_contacts c where c.from_id = a.asked_by
      and c.to_id = person and c.kind = 'booth' and c.shows_at > now())
$$;

-- What you see before you say yes: who asked, and who's in it or was asked too.
create or replace function public.my_booth_asks(p_booth uuid default null)
returns table (booth_id uuid, asked_at timestamptz, asked_by jsonb, people jsonb, strangers int)
language sql stable security definer set search_path = '' as $$
  select a.booth_id, a.asked_at,
    (select jsonb_build_object('id', p.id, 'username', p.username, 'full_name', p.full_name,
      'avatar_url', p.avatar_url) from public.profiles p where p.id = a.asked_by),
    w.people, w.strangers
  from private.open_asks(auth.uid()) a cross join lateral (
    select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username,
        'full_name', p.full_name, 'avatar_url', p.avatar_url, 'here', o.here, 'regular', k.friend)
        order by o.here desc, k.friend desc, p.username), '[]') as people,
      (count(*) filter (where not k.friend))::int as strangers
    from (select x.id, bool_or(x.here) as here from (
        select m.user_id as id, true as here from public.booth_members m where m.booth_id = a.booth_id
        union all
        select b.user_id, false from public.booth_asks b where b.booth_id = a.booth_id) x
      where x.id <> auth.uid() and private.can_share_space(x.id, auth.uid()) group by x.id) o
    join public.profiles p on p.id = o.id
    cross join lateral (select private.is_friend(o.id) as friend) k) w
  where p_booth is null or a.booth_id = p_booth
  order by a.asked_at desc limit 50
$$;

create or replace function public.answer_booth(p_booth uuid, p_yes boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.booths where id = p_booth for update;
  if not coalesce(p_yes, false) then
    update public.booth_asks set no_at = now()
    where booth_id = p_booth and user_id = auth.uid() and no_at is null;
    return;
  end if;
  if not exists (select 1 from private.open_asks(auth.uid()) a where a.booth_id = p_booth) then
    raise exception 'That booth isn''t open any more.';
  end if;
  if (select count(*) from public.booth_members where booth_id = p_booth) >= 12 then
    raise exception 'That booth is full.';
  end if;
  insert into public.booth_members (booth_id, user_id) values (p_booth, auth.uid()) on conflict do nothing;
  delete from public.booth_asks where booth_id = p_booth and user_id = auth.uid();
  perform private.add_event(p_booth, auth.uid(), 'joined');
end $$;

-- For people in the booth: who was asked and hasn't sat down. "No" and "not yet" look alike.
create or replace function public.asked_to_booth(p_booth uuid) returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select p.id, case when not private.same_side(auth.uid(), p.id) and not private.is_friend(p.id)
      then 'Someone' else coalesce(nullif(p.full_name, ''), p.username) end
  from public.booth_asks a join public.profiles p on p.id = a.user_id
  where a.booth_id = p_booth and private.in_booth(p_booth) and not private.is_gone(p.id)
  order by a.asked_at, p.username
$$;

-- As in 012: someone you're kept apart from by age is "Someone". Turning 18 doesn't undo that.
create or replace function public.my_booths(p_booth uuid default null)
returns table (id uuid, title text, is_group boolean, muted boolean, last_at timestamptz,
  open boolean, people jsonb, last jsonb, unread integer)
language sql stable security definer set search_path = '' as $$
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
        private.is_gone(p.id) or (not private.same_side(auth.uid(), p.id)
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

-- The number on the Booth counts asks too, so one doesn't go unnoticed.
create or replace function public.booths_waiting() returns int
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.booth_members me where me.user_id = auth.uid() and not me.muted
      and exists (select 1 from public.slips s where s.booth_id = me.booth_id
        and s.created_at > me.read_at and s.user_id <> auth.uid()
        and (s.event is null or s.event = 'missed') and not s.taken_back
        and private.sees_slip(auth.uid(), s.booth_id, s.user_id, s.created_at)))::int
    + (select count(*) from private.open_asks(auth.uid()))::int
$$;

-- 4. The cards ----------------------------------------------------------------------------------

-- Which card this person should see now, if any. One at a time.
create or replace function public.young_card() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when private.is_18(s.birth_date, s.time_zone) then
      case when s.grew_up and n.eighteen_at is null then 'eighteen' end
    when n.ask_first_due and n.ask_first_at is null then 'ask_first'
    when n.ask_first_at > now() - interval '1 day' then null -- not two in a row
    when n.safety_at is null or n.safety_at < now() - interval '90 days' then 'safety' end
  from public.account_settings s left join public.young_notices n on n.user_id = s.user_id
  where s.user_id = auth.uid()
$$;

-- Only the card that is up can be put away, so nobody can miss a later one by accident.
create or replace function public.close_young_card(p_card text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_card is null or p_card is distinct from public.young_card() then return; end if;
  insert into public.young_notices as n (user_id, ask_first_at, safety_at, eighteen_at)
  values (auth.uid(), case p_card when 'ask_first' then now() end,
    case p_card when 'safety' then now() end, case p_card when 'eighteen' then now() end)
  on conflict (user_id) do update set
    ask_first_at = coalesce(excluded.ask_first_at, n.ask_first_at),
    safety_at = coalesce(excluded.safety_at, n.safety_at),
    eighteen_at = coalesce(excluded.eighteen_at, n.eighteen_at);
end $$;

-- Who may call what --------------------------------------------------------------------------------

revoke all on function private.birthday_18(date), private.grown_from(date), private.day_in(text),
  private.is_18(date, text), private.keep_young(), private.found_by(uuid, uuid), private.finds_adult(uuid, uuid), private.same_side(uuid, uuid),
  private.apart_then(uuid, uuid, timestamptz), private.shares_then(uuid, uuid, timestamptz),
  private.from_before_18(uuid, timestamptz), private.can_see_note(uuid, uuid, timestamptz),
  private.can_see_vote(uuid, uuid), private.in_common(uuid, uuid), private.reach_out(uuid, uuid, text),
  private.shows_at(uuid, uuid, text), private.is_waiting(uuid, uuid), private.ask_to_sit(uuid, uuid),
  private.open_asks(uuid), private.seat(uuid, uuid[]),
  public.before_adding(uuid, boolean), public.can_let_in(uuid), public.let_in(uuid),
  public.my_booth_asks(uuid), public.answer_booth(uuid, boolean), public.asked_to_booth(uuid),
  public.add_to_booth(uuid, uuid[]), public.my_booths(uuid), public.booths_waiting(), public.explore_posts(),
  public.note_likes(uuid[]), public.young_card(), public.close_young_card(text)
  from public, anon, authenticated;
-- Only the ones that rules on tables use. Everything else here is for the database itself.
grant execute on function private.shares_then(uuid, uuid, timestamptz),
  private.can_see_note(uuid, uuid, timestamptz), private.can_see_vote(uuid, uuid),
  private.is_waiting(uuid, uuid) to authenticated;
grant execute on function public.before_adding(uuid, boolean), public.can_let_in(uuid), public.let_in(uuid),
  public.my_booth_asks(uuid), public.answer_booth(uuid, boolean), public.asked_to_booth(uuid),
  public.add_to_booth(uuid, uuid[]), public.my_booths(uuid), public.booths_waiting(), public.explore_posts(),
  public.note_likes(uuid[]), public.young_card(), public.close_young_card(text) to authenticated;

commit;
