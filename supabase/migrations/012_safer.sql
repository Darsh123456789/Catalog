-- 012: safer, and ready for the apps.
--   1. Fixes from the security and privacy review (proofs were run on a test copy).
--   2. Notifications and ringing calls for the iPhone and Android apps.
--   3. Regulars and followers lists, GIFs in notes, and text size on words cards.
-- Paste all of this into the Supabase SQL Editor and press Run. It either all works or
-- changes nothing, and running it twice is fine.
begin;

-- 1. The review ---------------------------------------------------------------------

-- Finding 1: when a catalog's owner deletes their account (or a shared catalog is deleted
-- directly), everyone else's cards in it go back to them, seen by nobody else until they
-- decide. This is what delete_catalog already does.
create or replace function private.guard_catalog_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if pg_trigger_depth() = 1 -- not when the whole account is being deleted
    and (old.is_private or old.opens_at > now())
    and exists (select 1 from public.posts where catalog_id = old.id) then
    raise exception 'Hidden catalogs can only be deleted once they are empty.';
  end if;
  insert into public.notifications (user_id, kind, detail)
  select distinct p.user_id, 'returned', left(old.title, 80)
  from public.posts p where p.catalog_id = old.id and p.user_id <> old.user_id;
  update public.posts set only_me = true, returned_from = left(old.title, 80)
  where catalog_id = old.id and user_id <> old.user_id;
  return old;
end $$;

-- Finding 2: blocking someone by their id must not open a profile you couldn't see before,
-- and must never open the profile of someone under 18 to an adult.
do $$ begin
  if not exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'blocks' and column_name = 'knew') then
    alter table public.blocks add column knew boolean not null default true;
    -- Blocks from before this: keep only those where neither side had blocked first.
    update public.blocks b set knew = false where exists (select 1 from public.blocks o
      where o.blocker_id = b.blocked_id and o.blocked_id = b.blocker_id and o.created_at <= b.created_at);
  end if;
end $$;
create or replace function private.note_who_knew() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.knew := coalesce(private.can_see_profile(new.blocked_id), false);
  return new;
end $$;
drop trigger if exists note_who_knew on public.blocks;
create trigger note_who_knew before insert on public.blocks
  for each row execute function private.note_who_knew();

create or replace function private.can_see_profile(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select other = auth.uid()
    or exists (select 1 from public.connections
      where (requester_id = auth.uid() and addressee_id = other)
         or (requester_id = other and addressee_id = auth.uid()))
    or (not private.is_blocked(other) and (private.is_adult(other)
      or (private.has_settings(auth.uid()) and not private.is_adult(auth.uid()))))
    -- so you can still find and unblock someone you could see when you blocked them
    or (exists (select 1 from public.blocks
        where blocker_id = auth.uid() and blocked_id = other and knew)
      and (private.is_adult(other) or not private.is_adult(auth.uid())))
$$;

-- Finding 6: reactions, votes and note likes follow the rule notes already have. You see
-- them from people you could share a space with, and all of them on your own cards.
drop policy if exists "See likes on posts you can see" on public.likes;
create policy "See likes on posts you can see" on public.likes for select to authenticated
  using (user_id = (select auth.uid()) or private.can_see_note(post_id, user_id));
drop policy if exists "See votes on polls you can see" on public.poll_votes;
create policy "See votes on polls you can see" on public.poll_votes for select to authenticated
  using (user_id = (select auth.uid()) or private.can_see_note(post_id, user_id));
drop policy if exists "See likes on notes" on public.comment_likes;
create policy "See likes on notes" on public.comment_likes for select to authenticated
  using (user_id = (select auth.uid()) or (private.sees_note_id(comment_id)
    and private.can_share_space((select auth.uid()), user_id)));

-- Finding 3: being on someone's card lasts only while you are friends, never reaches into
-- a catalog, and gives way when the author leaves you out by name.
create or replace function private.through_someone(pid uuid, author uuid, cid uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select cid is null and not private.has_rule(pid) and private.can_share_space(viewer, author)
    and exists (select 1 from public.post_people w where w.post_id = pid and w.joined
      and private.are_friends(author, w.user_id) and private.are_friends(w.user_id, viewer))
$$;
create or replace function private.on_card(pid uuid, author uuid, cid uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select cid is null and private.is_on(pid, viewer) and private.are_friends(author, viewer)
    and not exists (select 1 from public.post_rules r join public.post_rule_people p on p.post_id = r.post_id
      where r.post_id = pid and r.mode = 'except' and p.user_id = viewer)
$$;
create or replace function private.sees_card(pid uuid, author uuid, cid uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (private.can_see(author, cid) and private.rule_allows(pid, viewer))
    or (not coalesce((select only_me from public.posts where id = pid), true)
      and not private.is_blocked(author)
      and (private.on_card(pid, author, cid, viewer) or private.through_someone(pid, author, cid, viewer)))
$$;

-- Findings 3 and 9: when two people stop being friends (blocking does this too), they come
-- off each other's cards, and a call between them ends.
create or replace function private.part_ways() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c public.calls;
begin
  delete from public.post_people w using public.posts p where p.id = w.post_id
    and ((p.user_id = old.requester_id and w.user_id = old.addressee_id)
      or (p.user_id = old.addressee_id and w.user_id = old.requester_id));
  for c in select * from public.calls where status <> 'over'
    and ((caller_id = old.requester_id and callee_id = old.addressee_id)
      or (caller_id = old.addressee_id and callee_id = old.requester_id))
    -- Not while an account is being deleted: its calls go with it.
    and exists (select 1 from public.profiles where id = old.requester_id)
    and exists (select 1 from public.profiles where id = old.addressee_id)
  loop
    perform private.finish_call(c);
  end loop;
  return null;
end $$;
drop trigger if exists part_ways on public.connections;
create trigger part_ways after delete on public.connections
  for each row execute function private.part_ways();

-- Finding 8: a pass photo's still has to be your own file too, like its photo.
create or replace function private.add_turn(cid uuid, p_caption text, p_photo jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_photo is null or split_part(p_photo->>'path', '/', 1) <> auth.uid()::text
    or not private.in_own_folder(p_photo->>'poster') then
    raise exception 'Add a photo first.';
  end if;
  perform public.create_post(p_caption, cid, jsonb_build_array(p_photo), null);
end $$;

-- Finding 5: a shared Missing Page isn't shown between an adult and someone under 18 who
-- aren't friends, or across a block, when one of them made it.
create or replace function private.can_see_page(p public.missing_pages) returns boolean
language sql stable security definer set search_path = '' as $$
  select p.author_id = auth.uid() or (private.page_is_open(p) and (p.about_id = auth.uid()
    or (p.shared and private.is_friend(p.about_id) and private.can_share_space(auth.uid(), p.author_id))))
$$;

-- Finding 7: in a booth, someone you are kept apart from is "Someone", with no picture and
-- no "seen" time. Across a block between people of the same age group the name stays, so the
-- booth itself doesn't announce the block.
drop policy if exists "See who is in your booths" on public.booth_members;
create policy "See who is in your booths" on public.booth_members for select to authenticated
  using (user_id = (select auth.uid()) or (private.in_booth(booth_id)
    and private.can_share_space((select auth.uid()), user_id)));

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
        private.is_adult(auth.uid()) <> private.is_adult(p.id)
          and not private.are_friends(auth.uid(), p.id) as age) k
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

-- Live updates about a person skip whoever is kept apart from them.
create or replace function private.tell_booth(bid uuid, event text, payload jsonb) returns void
language sql security definer set search_path = '' as $$
  select private.tell(user_id, event, payload) from public.booth_members where booth_id = bid
    and private.can_share_space(user_id, (payload->>'user_id')::uuid)
$$;

-- Finding 10: settling a prediction doesn't tell people you're kept apart from.
create or replace function public.resolve_prediction(p_post uuid, p_option uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.owns_post(p_post) then raise exception 'Only the person who asked can settle it.'; end if;
  if not exists (select 1 from public.poll_options where id = p_option and post_id = p_post) then
    raise exception 'Pick one of the choices.';
  end if;
  update public.predictions set answer_id = p_option, resolved_at = now()
  where post_id = p_post and answer_id is null;
  if not found then raise exception 'This one is already settled.'; end if;
  insert into public.notifications (user_id, actor_id, kind, post_id)
  select v.user_id, auth.uid(), 'resolved', p_post
  from public.poll_votes v where v.post_id = p_post and v.user_id <> auth.uid()
    and private.can_share_space(v.user_id, auth.uid());
end $$;

-- Finding 14: numbers someone took off their profile are off it for direct requests too.
create or replace function private.keeps_off(person uuid, fact text) returns boolean
language sql stable security definer set search_path = '' as $$
  select person <> auth.uid() and coalesce((select fact = any (hidden) from public.profiles where id = person), false)
$$;
-- Regulars added each other. Followers are your regulars, and people who added you whom you
-- haven't added back. Someone who still needs your yes is neither.
create or replace function private.shows_people(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select person = auth.uid() or (private.is_friend(person) and not private.keeps_off(person, 'friends'))
$$;
-- On someone else's profile you only meet, and only count, people you could find yourself.
create or replace function private.people_around(person uuid, which text) returns table (id uuid)
language sql stable security definer set search_path = '' as $$
  select o.id from public.connections c
    cross join lateral (select case when c.requester_id = person then c.addressee_id else c.requester_id end as id) o
  where person in (c.requester_id, c.addressee_id)
    and (c.status = 'accepted' or (which = 'followers' and c.addressee_id = person and c.agreed))
    and (person = auth.uid() or private.can_see_profile(o.id))
$$;
create or replace function public.people_of(p_person uuid, p_kind text)
returns table (id uuid, username text, full_name text, avatar_url text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.username, p.full_name, p.avatar_url
  from private.people_around(p_person, p_kind) a join public.profiles p on p.id = a.id
  where private.shows_people(p_person) and p_kind in ('regulars', 'followers')
  order by lower(coalesce(nullif(p.full_name, ''), p.username)) limit 2000
$$;
create or replace function public.get_streak(person uuid) returns table (days int, today int, target int)
language sql stable security definer set search_path = '' as $$
  with me as (
    select s.streak_target, coalesce(private.local_day(person), current_date) as today
    from public.account_settings s
    where s.user_id = person and (person = auth.uid() or private.is_friend(person))
      and not private.keeps_off(person, 'streak')
  ), done as (
    select d.day, d.day - (row_number() over (order by d.day))::int as run
    from public.streak_days d where d.user_id = person and d.posts >= d.target
  ), latest as (
    select max(day) as last_day, count(*)::int as length from done group by run
    order by max(day) desc limit 1
  )
  select coalesce((select length from latest where last_day >= me.today - 1), 0),
    coalesce((select d.posts::int from public.streak_days d
      where d.user_id = person and d.day = me.today), 0),
    me.streak_target::int
  from me
$$;
create or replace function public.guess_score(person uuid) returns table (correct int, total int)
language sql stable security definer set search_path = '' as $$
  select (count(*) filter (where v.option_id = r.answer_id))::int, count(*)::int
  from public.poll_votes v
  join public.predictions r on r.post_id = v.post_id and r.answer_id is not null
  join public.posts p on p.id = v.post_id and p.user_id <> v.user_id
  where v.user_id = person and (person = auth.uid() or private.is_friend(person))
    and not private.keeps_off(person, 'score')
$$;
create or replace function public.profile_stats(p_person uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.can_see_profile(p_person) then jsonb_build_object(
    'cards', case when not private.keeps_off(p_person, 'cards') then
      (select count(*) from public.posts p where p.user_id = p_person and p.returned_from is null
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

-- Finding 13: a closed booth can't be written in by changing an old slip.
create or replace function public.edit_slip(p_slip uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.slips set body = btrim(p_body), edited_at = now()
  where id = p_slip and user_id = auth.uid() and event is null and not taken_back
    and body is not null and created_at > now() - interval '1 hour' and private.can_talk(booth_id);
  if not found then raise exception 'You can change a slip for an hour after passing it.'; end if;
end $$;

-- Finding 15: you can only report a card you were shown. report() let through any card of
-- anyone who is in Explore, even an "Only me" one, and the table took any card at all.
create or replace function public.report(p_kind text, p_id uuid, p_reason text, p_details text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  about uuid;
  words text;
begin
  if p_kind = 'card' then
    select user_id, caption into about, words from public.posts
    where id = p_id and (private.can_see_post(p_id) or (private.can_explore(user_id)
      and private.explore_may_use(catalog_id) and not private.has_rule(id)));
  elsif p_kind = 'note' then
    select user_id, body into about, words from public.comments
    where id = p_id and private.can_see_note(post_id, user_id);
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
end $$;
revoke insert on public.reports from authenticated;
revoke insert (reporter_id, post_id) on public.reports from authenticated;
drop policy if exists "Report a post" on public.reports;

-- Finding 18: helpers that trust their caller. 003 and 004 closed these, and 006 opened
-- them again by granting everything in the schema.
revoke execute on function private.hand_camera(uuid, uuid), private.add_turn(uuid, text, jsonb),
  private.write_rule(uuid, text, uuid[]) from authenticated;

-- New helpers start out callable by everyone, like any function.
revoke all on function private.note_who_knew(), private.part_ways(), private.keeps_off(uuid, text),
  private.on_card(uuid, uuid, uuid, uuid), private.shows_people(uuid), private.people_around(uuid, text),
  public.people_of(uuid, text) from public;
revoke all on function public.people_of(uuid, text), private.people_around(uuid, text), private.shows_people(uuid) from anon;
grant execute on function public.people_of(uuid, text) to authenticated;

-- 2. The apps -----------------------------------------------------------------------

-- Where to reach each phone that has the app. Nobody can read this table, only change
-- their own phone through the functions below.
create table if not exists public.phones (
  token text primary key check (length(token) between 32 and 512 and token ~ '^[A-Za-z0-9:_-]+$'),
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  call_token text check (length(call_token) between 32 and 512 and call_token ~ '^[A-Za-z0-9:_-]+$'), -- iPhones use a second one for calls
  created_at timestamptz not null default now()
);
create index if not exists phones_user on public.phones (user_id, created_at desc);
alter table public.phones enable row level security;
revoke all on public.phones from public, anon, authenticated;

create or replace function public.save_phone(p_token text, p_platform text, p_call_token text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_settings(auth.uid()) then raise exception 'Finish signing up first.'; end if;
  insert into public.phones (token, user_id, platform, call_token)
  values (p_token, auth.uid(), p_platform, p_call_token)
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, call_token = excluded.call_token, created_at = now();
  -- At most 10 phones each. The oldest makes room.
  delete from public.phones where token in (select token from public.phones
    where user_id = auth.uid() order by created_at desc offset 10);
end $$;

create or replace function public.forget_phone(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.phones where token = p_token and user_id = auth.uid()
$$;

create or replace function private.push(person uuid, payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  job private.pushes;
begin
  -- Browsers can't take a ringing notification back, so only the apps hear about a hang-up.
  if not exists (select 1 from public.phones where user_id = person)
    and (payload->>'kind' = 'hangup' or not exists (select 1 from public.push_subscriptions where user_id = person))
  then return; end if;
  insert into private.pushes (user_id, payload) values (person, payload) returning * into job;
  perform net.http_post(url := (select url from private.push_target limit 1),
    body := jsonb_build_object('id', job.id, 'token', job.token), timeout_milliseconds := 8000);
exception when others then null; -- a notification must never undo what it reports
end $$;

create or replace function public.take_push(p_id uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  job private.pushes;
begin
  update private.pushes set taken = true
  where id = p_id and token = p_token and not taken and created_at > now() - interval '5 minutes'
  returning * into job;
  if job.id is null then return null; end if;
  return job.payload || jsonb_build_object(
    'devices', (select coalesce(jsonb_agg(
      jsonb_build_object('endpoint', endpoint, 'keys', jsonb_build_object('p256dh', p256dh, 'auth', auth))),
      '[]') from public.push_subscriptions where user_id = job.user_id),
    'phones', (select coalesce(jsonb_agg(
      jsonb_build_object('token', token, 'platform', platform, 'call_token', call_token)),
      '[]') from public.phones where user_id = job.user_id),
    'badge', (select count(*) from public.booth_members me where me.user_id = job.user_id and not me.muted
      and exists (select 1 from public.slips s where s.booth_id = me.booth_id
        and s.created_at > me.read_at and s.user_id <> job.user_id
        and (s.event is null or s.event = 'missed') and not s.taken_back
        and private.sees_slip(job.user_id, s.booth_id, s.user_id, s.created_at))));
end $$;

-- A phone that no longer has the app answers "gone". Same token, that person only.
create or replace function public.drop_phone(p_id uuid, p_token uuid, p_phone text) returns void
language sql security definer set search_path = '' as $$
  delete from public.phones s using private.pushes j
  where j.id = p_id and j.token = p_token and s.user_id = j.user_id and s.token = p_phone
$$;

-- A phone can turn down a call while the app is closed and nobody is signed in on it. The
-- pass goes only to that person's phones and does nothing but decline that one call.
create table if not exists private.call_passes (
  call_id uuid primary key references public.calls(id) on delete cascade,
  pass uuid not null default gen_random_uuid()
);
create or replace function public.decline_call(p_call uuid, p_pass uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.calls;
begin
  select k.* into c from public.calls k join private.call_passes s on s.call_id = k.id
  where k.id = p_call and s.pass = p_pass and k.status = 'ringing' for update of k;
  if c.id is not null then perform private.finish_call(c); end if;
end $$;
revoke all on private.call_passes from public, anon, authenticated;
revoke all on function public.decline_call(uuid, uuid) from public, authenticated;
grant execute on function public.decline_call(uuid, uuid) to anon;

create or replace function public.start_call(p_booth uuid, p_video boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  other uuid;
  old public.calls;
  cid uuid;
  my_pass uuid;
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
    insert into private.call_passes (call_id) values (cid) returning pass into my_pass;
    perform private.push(other, jsonb_build_object('kind', 'call', 'id', cid, 'pass', my_pass, 'video', coalesce(p_video, false),
      'booth_id', p_booth, 'who', who, 'photo', (select avatar_url from public.profiles where id = auth.uid())));
  end if;
  return cid;
end $$;

-- Stops the phone ringing when the caller gives up.
create or replace function private.finish_call(c public.calls) returns void
language plpgsql security definer set search_path = '' as $$
declare
  secs int := extract(epoch from now() - c.answered_at)::int;
begin
  update public.calls set status = 'over' where id = c.id and status <> 'over';
  if not found then return; end if;
  if c.status = 'live' then
    perform private.add_event(c.booth_id, c.caller_id, 'call',
      case when secs < 60 then secs || ' sec' else (secs / 60) || ' min' end);
  else
    perform private.add_event(c.booth_id, c.caller_id, 'missed');
    perform private.push(c.callee_id, jsonb_build_object('kind', 'hangup', 'id', c.id));
  end if;
  perform private.tell(c.caller_id, 'hangup', jsonb_build_object('id', c.id));
  perform private.tell(c.callee_id, 'hangup', jsonb_build_object('id', c.id));
end $$;

revoke all on function private.push(uuid, jsonb), private.finish_call(public.calls),
  public.save_phone(text, text, text), public.forget_phone(text),
  public.take_push(uuid, uuid), public.drop_phone(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.save_phone(text, text, text), public.forget_phone(text) to authenticated;
-- The site has no login of its own. The single-use token is what lets it in.
grant execute on function public.take_push(uuid, uuid), public.drop_phone(uuid, uuid, text) to anon;

-- 3. New things ---------------------------------------------------------------------

-- GIFs in notes, and choices for the words on a card ---------------------------------

update storage.buckets set allowed_mime_types = '{image/jpeg,image/gif}' where id = 'post-media';
create or replace function private.may_upload(bucket text, file text) returns boolean
language sql stable security definer set search_path = '' as $$
  select file ~ ('^' || auth.uid() || '/[0-9a-f-]{36}' || case bucket
      when 'voice' then '\.(m4a|webm|ogg|mp4)' when 'videos' then '\.(mp4|webm)'
      when 'post-media' then '((_[ms])?\.jpg|\.gif)' else '\.jpg' end || '$')
    and private.has_settings(auth.uid())
    -- Three files for every photo, so three times as many.
    and (select case bucket when 'videos'
        then count(*) < 500 and count(*) filter (where created_at > now() - interval '1 day') < 40
        when 'post-media'
        then count(*) < 15000 and count(*) filter (where created_at > now() - interval '1 day') < 9000
        else count(*) < 5000 and count(*) filter (where created_at > now() - interval '1 day') < 3000 end
      from storage.objects where bucket_id = bucket and name like auth.uid() || '/%')
$$;

alter table public.posts
  add column if not exists text_size text check (text_size in ('small', 'big')),
  add column if not exists text_align text check (text_align in ('left', 'center'));
grant update (text_size, text_align) on public.posts to authenticated;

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
    select p.id, p.user_id, p.catalog_id, p.paper, p.lettering, p.text_size, p.text_align from public.posts p where p.id in (select id from ids)
  )
  select jsonb_build_object(
    'catalogs', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'color', c.color)), '[]')
      from public.catalogs c where c.id in (select catalog_id from cards)),
    'papers', (select coalesce(jsonb_agg(jsonb_build_object('post_id', p.id, 'paper', p.paper, 'lettering', p.lettering, 'text_size', p.text_size, 'text_align', p.text_align)), '[]')
      from cards p where p.paper is not null or p.lettering is not null or p.text_size is not null or p.text_align is not null),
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

commit;
