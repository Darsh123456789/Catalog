-- Ten reactions, photos in notes, the Booth (chat and voice calls), phone
-- notifications, card and profile menus, and reports. Run after
-- 005_pages_issue_friendships.sql.
-- Runs as one transaction: if anything fails, nothing changes.
begin;

-- Reactions --------------------------------------------------------------------

create function private.is_reaction(kind text) returns boolean
language sql immutable set search_path = '' as $$
  select kind in ('nod', 'love', 'haha', 'whoa', 'aw', 'fire', 'crown', 'hype', 'eyes',
    'cheers', 'miss')
$$;

alter table public.likes add column kind text not null default 'nod'
  check (private.is_reaction(kind));
grant update (kind) on public.likes to authenticated;
create policy "Change your reaction" on public.likes for update to authenticated
  using (user_id = auth.uid() and private.can_see_post(post_id)) with check (user_id = auth.uid());

alter table public.notifications
  add column detail text,          -- which reaction
  add column pushed_at timestamptz; -- when it went to their phone
update public.notifications set pushed_at = now() where created_at <= now();

create or replace function private.notify_like() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from public.notifications
    where kind = 'like' and post_id = old.post_id and actor_id = old.user_id;
  elsif tg_op = 'UPDATE' then
    update public.notifications set detail = new.kind
    where kind = 'like' and post_id = new.post_id and actor_id = new.user_id;
  else
    insert into public.notifications (user_id, actor_id, kind, post_id, detail)
    select p.user_id, new.user_id, 'like', p.id, new.kind
    from public.posts p join public.account_settings s on s.user_id = p.user_id and s.notify_likes
    where p.id = new.post_id and p.user_id <> new.user_id;
  end if;
  return null;
end $$;
drop trigger notify_like on public.likes;
create trigger notify_like after insert or update or delete on public.likes
  for each row execute function private.notify_like();

-- Card menu -------------------------------------------------------------------

alter table public.posts
  add column notes_off boolean not null default false,
  add column pinned_at timestamptz;

create function private.guard_pins() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.pinned_at is not null and old.pinned_at is null and (select count(*) from public.posts
    where user_id = new.user_id and pinned_at is not null) >= 3 then
    raise exception 'You can pin up to 3 cards.';
  end if;
  return new;
end $$;
create trigger guard_pins before update on public.posts
  for each row execute function private.guard_pins();

create table public.keeps (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create table public.hidden_posts (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
-- Someone whose cards you'd rather not have in your Drawer. They are never told.
create table public.quieted (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  person_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, person_id)
);

-- Photos in notes ---------------------------------------------------------------

create function private.in_own_folder(path text) returns boolean
language sql stable set search_path = '' as $$
  select path is null or split_part(path, '/', 1) = auth.uid()::text
$$;

alter table public.comments
  add column photo_path text unique,
  add column photo_width int check (photo_width > 0),
  add column photo_height int check (photo_height > 0),
  drop constraint comments_body_check;
alter table public.comments add constraint comments_body_check check (
  char_length(body) <= 1000 and (char_length(btrim(body)) > 0 or photo_path is not null)
  and num_nonnulls(photo_path, photo_width, photo_height) in (0, 3));

create function private.takes_notes(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts where id = pid and not notes_off)
$$;
drop policy "Comment" on public.comments;
create policy "Comment" on public.comments for insert to authenticated
  with check (user_id = auth.uid() and private.can_see_post(post_id)
    and private.takes_notes(post_id) and private.in_own_folder(photo_path));

-- The Booth -------------------------------------------------------------------

create table public.booths (
  id uuid primary key default gen_random_uuid(),
  title text check (char_length(btrim(title)) between 1 and 60),
  is_group boolean not null,
  pair text unique, -- both people's ids, so two friends only ever share one booth
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  check (is_group = (pair is null))
);
create table public.booth_members (
  booth_id uuid not null references public.booths(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  read_at timestamptz not null default now(),
  muted boolean not null default false,
  primary key (booth_id, user_id)
);
create index booth_members_user on public.booth_members (user_id);

create table public.slips (
  id uuid primary key default gen_random_uuid(),
  booth_id uuid not null references public.booths(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text check (char_length(btrim(body)) between 1 and 2000),
  photo_path text unique,
  photo_width int check (photo_width > 0),
  photo_height int check (photo_height > 0),
  voice_path text unique,
  voice_seconds int check (voice_seconds between 1 and 120),
  post_id uuid references public.posts(id) on delete set null,
  reply_to uuid references public.slips(id) on delete set null,
  event text check (event in ('call', 'missed', 'joined', 'left', 'named')), -- written by the database
  carved_at timestamptz,
  taken_back boolean not null default false,
  created_at timestamptz not null default now(),
  check (num_nonnulls(photo_path, photo_width, photo_height) in (0, 3)),
  check (num_nonnulls(voice_path, voice_seconds) in (0, 2))
);
create index slips_booth on public.slips (booth_id, created_at desc);
create index slips_post on public.slips (post_id);

create table public.slip_reactions (
  slip_id uuid not null references public.slips(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (private.is_reaction(kind)),
  primary key (slip_id, user_id)
);

create table public.calls (
  id uuid primary key default gen_random_uuid(),
  booth_id uuid not null references public.booths(id) on delete cascade,
  caller_id uuid not null references public.profiles(id) on delete cascade,
  callee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'ringing' check (status in ('ringing', 'live', 'over')),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index calls_open on public.calls (callee_id) where status <> 'over';

create function private.in_booth(bid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.booth_members where booth_id = bid and user_id = auth.uid())
$$;

-- You see what was said since you joined, except by people you've blocked. An
-- adult and someone under 18 see each other's only while they are friends.
create function private.sees_slip(viewer uuid, bid uuid, author uuid, said timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.booth_members
      where booth_id = bid and user_id = viewer and joined_at <= said)
    and private.can_share_space(viewer, author)
$$;

create function private.sees_slip_id(sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.slips s where s.id = sid
    and private.sees_slip(auth.uid(), s.booth_id, s.user_id, s.created_at))
$$;

-- A booth for two closes when they stop being friends. Both can still read it.
create function private.can_talk(bid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.in_booth(bid) and exists (select 1 from public.booths b where b.id = bid
    and (b.is_group or exists (select 1 from public.booth_members m
      where m.booth_id = bid and m.user_id <> auth.uid() and private.is_friend(m.user_id))))
$$;

create function private.can_seat(bid uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_friend(person) and not exists (select 1 from public.booth_members m
    where m.booth_id = bid and not private.can_share_space(m.user_id, person))
$$;

-- Live updates --------------------------------------------------------------------
-- Everyone has a private channel, me:<their id>, that only the database writes to.
-- It carries ids, never content, so the usual rules still decide who reads what.

create function private.tell(person uuid, event text, payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(payload, event, 'me:' || person, true);
exception when others then null; -- a live update must never undo what it reports
end $$;

create function private.tell_booth(bid uuid, event text, payload jsonb) returns void
language sql security definer set search_path = '' as $$
  select private.tell(user_id, event, payload) from public.booth_members where booth_id = bid
$$;

create function private.can_speak_on(topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.booth_members
      where user_id = auth.uid() and topic = 'booth:' || booth_id)
    or exists (select 1 from public.calls where status <> 'over'
      and auth.uid() in (caller_id, callee_id) and topic = 'call:' || id)
$$;
create function private.can_listen(topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select topic = 'me:' || auth.uid() or private.can_speak_on(topic)
$$;

create policy "Catalog: listen to your own channels" on realtime.messages for select to authenticated
  using (extension = 'broadcast' and private.can_listen((select realtime.topic())));
create policy "Catalog: typing and call setup" on realtime.messages for insert to authenticated
  with check (extension = 'broadcast' and private.can_speak_on((select realtime.topic())));

-- Phone notifications ------------------------------------------------------------
-- The database asks the site to deliver each one. The request carries only a
-- single-use token, and the site trades it for what to send and where.

alter table public.account_settings
  add column push_booth boolean not null default true,
  add column push_calls boolean not null default true,
  add column push_news boolean not null default true;
grant update (push_booth, push_calls, push_news) on public.account_settings to authenticated;

create table public.push_subscriptions (
  endpoint text primary key check (char_length(endpoint) < 1000 and endpoint ~
    '^https://(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  user_id uuid not null references public.profiles(id) on delete cascade,
  p256dh text not null check (char_length(p256dh) < 200),
  auth text not null check (char_length(auth) < 100),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user on public.push_subscriptions (user_id);

create table private.push_target (url text not null);
insert into private.push_target values ('https://catalog-liart-seven.vercel.app/api/push');

create table private.pushes (
  id uuid primary key default gen_random_uuid(),
  token uuid not null default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  payload jsonb not null,
  taken boolean not null default false,
  created_at timestamptz not null default now()
);

create function private.push(person uuid, payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  job private.pushes;
begin
  if not exists (select 1 from public.push_subscriptions where user_id = person) then return; end if;
  insert into private.pushes (user_id, payload) values (person, payload) returning * into job;
  perform net.http_post(url := (select url from private.push_target limit 1),
    body := jsonb_build_object('id', job.id, 'token', job.token), timeout_milliseconds := 8000);
exception when others then null; -- a notification must never undo what it reports
end $$;

create function private.push_notification(n public.notifications) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.notifications set pushed_at = now() where id = n.id;
  if exists (select 1 from public.account_settings where user_id = n.user_id and push_news) then
    perform private.push(n.user_id, jsonb_build_object('kind', n.kind, 'detail', n.detail,
      'at', n.created_at, 'post_id', n.post_id, 'catalog_id', n.catalog_id,
      'catalog', (select title from public.catalogs where id = n.catalog_id),
      'time_zone', (select time_zone from public.account_settings where user_id = n.user_id),
      'username', (select username from public.profiles where id = n.actor_id),
      'who', (select coalesce(nullif(full_name, ''), username) from public.profiles
        where id = n.actor_id)));
  end if;
end $$;

create function private.on_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_when = 'BEFORE' then
    if new.kind in ('post', 'catalog_post') and exists (select 1 from public.quieted
      where user_id = new.user_id and person_id = new.actor_id) then return null; end if;
    return new;
  end if;
  if new.created_at <= now() then perform private.push_notification(new); end if;
  return null;
end $$;
create trigger skip_quieted before insert on public.notifications
  for each row execute function private.on_notification();
create trigger push_notification after insert on public.notifications
  for each row execute function private.on_notification();

-- Openings, missed turns and monthly issues are written ahead of time.
create function private.push_due() returns void
language plpgsql security definer set search_path = '' as $$
declare
  n public.notifications;
begin
  delete from private.pushes where created_at < now() - interval '15 minutes';
  for n in select * from public.notifications
    where pushed_at is null and created_at between now() - interval '1 day' and now()
    limit 200 for update skip locked
  loop
    perform private.push_notification(n);
  end loop;
end $$;
create index notifications_due on public.notifications (created_at) where pushed_at is null;

do $$ begin
  create extension if not exists pg_net;
exception when others then raise notice 'pg_net is off, so phone notifications will not send: %', sqlerrm;
end $$;
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('catalog-push-due', '* * * * *', 'select private.push_due()');
exception when others then raise notice 'pg_cron is off, so scheduled notifications will not send: %', sqlerrm;
end $$;

-- What the site trades the token for. Works once.
create function public.take_push(p_id uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  job private.pushes;
begin
  update private.pushes set taken = true
  where id = p_id and token = p_token and not taken and created_at > now() - interval '5 minutes'
  returning * into job;
  if job.id is null then return null; end if;
  return job.payload || jsonb_build_object('devices', (select coalesce(jsonb_agg(
    jsonb_build_object('endpoint', endpoint, 'keys', jsonb_build_object('p256dh', p256dh, 'auth', auth))),
    '[]') from public.push_subscriptions where user_id = job.user_id));
end $$;

-- A phone that uninstalled the app answers "gone". Same token, that person only.
create function public.drop_push(p_id uuid, p_token uuid, p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions s using private.pushes j
  where j.id = p_id and j.token = p_token and s.user_id = j.user_id and s.endpoint = p_endpoint
$$;

-- A phone belongs to whoever signed in on it last.
create function public.save_push(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_settings(auth.uid()) then raise exception 'Finish signing up first.'; end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

-- Booth: what happens when a slip is passed ---------------------------------------

create function private.before_slip() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if num_nonnulls(new.body, new.photo_path, new.voice_path, new.post_id, new.event) = 0 then
    raise exception 'Write something first.';
  end if;
  if new.reply_to is not null and not exists (select 1 from public.slips
    where id = new.reply_to and booth_id = new.booth_id) then new.reply_to := null; end if;
  if new.event is null and (select count(*) from public.slips where user_id = new.user_id
    and created_at > now() - interval '1 minute') >= 60 then
    raise exception 'That''s a lot at once. Wait a minute.';
  end if;
  return new;
end $$;
create trigger before_slip before insert on public.slips
  for each row execute function private.before_slip();

create function private.after_slip() returns trigger
language plpgsql security definer set search_path = '' as $$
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
      'photo', new.photo_path is not null, 'voice', new.voice_path is not null,
      'card', new.post_id is not null, 'who', (select coalesce(nullif(full_name, ''), username)
        from public.profiles where id = new.user_id)));
  end loop;
  return null;
end $$;
create trigger after_slip after insert or update on public.slips
  for each row execute function private.after_slip();

create function private.after_slip_reaction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s public.slips;
begin
  select * into s from public.slips where id = coalesce(new.slip_id, old.slip_id);
  if s.id is not null then
    perform private.tell_booth(s.booth_id, 'slip', jsonb_build_object('id', s.id,
      'booth_id', s.booth_id, 'user_id', s.user_id, 'fresh', false));
  end if;
  return null;
end $$;
create trigger after_slip_reaction after insert or update or delete on public.slip_reactions
  for each row execute function private.after_slip_reaction();

create function private.add_event(bid uuid, person uuid, p_event text, p_body text default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.slips (booth_id, user_id, event, body) values (bid, person, p_event, p_body)
$$;

create function public.open_booth(p_person uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  key text := least(me, p_person) || ':' || greatest(me, p_person);
  bid uuid;
begin
  select id into bid from public.booths where pair = key;
  if bid is not null then return bid; end if;
  if not private.is_friend(p_person) then raise exception 'You can only sit with friends.'; end if;
  insert into public.booths (is_group, pair) values (false, key)
  on conflict (pair) do nothing returning id into bid;
  if bid is null then select id into bid from public.booths where pair = key; end if;
  insert into public.booth_members (booth_id, user_id) values (bid, me), (bid, p_person)
  on conflict do nothing;
  return bid;
end $$;

create function private.seat(bid uuid, p_people uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  person uuid;
begin
  foreach person in array p_people loop
    if exists (select 1 from public.booth_members where booth_id = bid and user_id = person) then
      continue;
    end if;
    if not private.can_seat(bid, person) then
      raise exception 'Someone there can''t share a booth with everyone in it.';
    end if;
    insert into public.booth_members (booth_id, user_id) values (bid, person);
  end loop;
  if (select count(*) from public.booth_members where booth_id = bid) > 12 then
    raise exception 'A booth fits up to 12 people.';
  end if;
end $$;

create function public.start_booth(p_title text, p_people uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  bid uuid;
begin
  if coalesce(cardinality(p_people), 0) < 2 then raise exception 'Pick at least two friends.'; end if;
  insert into public.booths (is_group, title) values (true, nullif(btrim(p_title), '')) returning id into bid;
  insert into public.booth_members (booth_id, user_id) values (bid, auth.uid());
  perform private.seat(bid, p_people);
  return bid;
end $$;

create function private.need_group(bid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.in_booth(bid) or not (select is_group from public.booths where id = bid) then
    raise exception 'That booth isn''t yours to change.' using errcode = '42501';
  end if;
end $$;

create function public.add_to_booth(p_booth uuid, p_people uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  person uuid;
  already uuid[] := (select array_agg(user_id) from public.booth_members where booth_id = p_booth);
begin
  perform private.need_group(p_booth);
  perform private.seat(p_booth, p_people);
  foreach person in array p_people loop
    if not person = any (already) then perform private.add_event(p_booth, person, 'joined'); end if;
  end loop;
end $$;

create function public.leave_booth(p_booth uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_group(p_booth);
  perform private.add_event(p_booth, auth.uid(), 'left');
  delete from public.booth_members where booth_id = p_booth and user_id = auth.uid();
  if not exists (select 1 from public.booth_members where booth_id = p_booth) then
    delete from public.booths where id = p_booth;
  end if;
end $$;

create function public.name_booth(p_booth uuid, p_title text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_group(p_booth);
  update public.booths set title = nullif(btrim(p_title), '') where id = p_booth;
  perform private.add_event(p_booth, auth.uid(), 'named', nullif(btrim(p_title), ''));
end $$;

create function public.read_booth(p_booth uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.booth_members m set read_at = now()
  where m.booth_id = p_booth and m.user_id = auth.uid()
    and m.read_at < (select last_at from public.booths where id = p_booth);
  if found then
    perform private.tell_booth(p_booth, 'read', jsonb_build_object('booth_id', p_booth,
      'user_id', auth.uid(), 'at', now()));
  end if;
end $$;

create function private.clear_slip(sid uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.slip_reactions where slip_id = sid;
  update public.slips set taken_back = true, body = null, photo_path = null, photo_width = null,
    photo_height = null, voice_path = null, voice_seconds = null, post_id = null, reply_to = null,
    carved_at = null
  where id = sid
$$;

-- Returns the files to delete.
create function public.take_back(p_slip uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.slips;
begin
  select * into s from public.slips where id = p_slip and user_id = auth.uid() and event is null;
  if s.id is null then raise exception 'That isn''t yours.' using errcode = '42501'; end if;
  perform private.clear_slip(p_slip);
  return jsonb_build_object('photo', s.photo_path, 'voice', s.voice_path);
end $$;

create function public.carve(p_slip uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.sees_slip_id(p_slip) then
    raise exception 'That slip is gone.' using errcode = '42501';
  end if;
  update public.slips set carved_at = case when p_on then now() end
  where id = p_slip and not taken_back and event is null;
end $$;

-- Your booths, with who's in them, the last thing said and how much is new.
create function public.my_booths(p_booth uuid default null) returns table (
  id uuid, title text, is_group boolean, muted boolean, last_at timestamptz,
  open boolean, people jsonb, last jsonb, unread int
) language sql stable security definer set search_path = '' as $$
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
      s.photo_path is not null as photo, s.voice_path is not null as voice,
      s.post_id is not null as card
    from public.slips s where s.booth_id = b.id
      and private.sees_slip(auth.uid(), s.booth_id, s.user_id, s.created_at)
    order by s.created_at desc limit 1) l on true
  where me.user_id = auth.uid() and (p_booth is null or b.id = p_booth)
    and (p_booth is not null or b.is_group or l.user_id is not null)
  order by b.last_at desc limit 200
$$;

create function public.booths_waiting() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.booth_members me where me.user_id = auth.uid() and not me.muted
    and exists (select 1 from public.slips s where s.booth_id = me.booth_id
      and s.created_at > me.read_at and s.user_id <> auth.uid()
      and (s.event is null or s.event = 'missed') and not s.taken_back
      and private.sees_slip(auth.uid(), s.booth_id, s.user_id, s.created_at))
$$;

-- Voice calls -------------------------------------------------------------------
-- The database rings, answers and hangs up. The voices go between the two phones.

create function private.finish_call(c public.calls) returns void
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
  end if;
  perform private.tell(c.caller_id, 'hangup', jsonb_build_object('id', c.id));
  perform private.tell(c.callee_id, 'hangup', jsonb_build_object('id', c.id));
end $$;

create function public.start_call(p_booth uuid) returns uuid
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
  insert into public.calls (booth_id, caller_id, callee_id) values (p_booth, auth.uid(), other)
  returning id into cid;
  perform private.tell(other, 'ring', jsonb_build_object('id', cid, 'booth_id', p_booth));
  if exists (select 1 from public.account_settings where user_id = other and push_calls) then
    perform private.push(other, jsonb_build_object('kind', 'call', 'booth_id', p_booth, 'who', who));
  end if;
  return cid;
end $$;

create function public.answer_call(p_call uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.calls set status = 'live', answered_at = now()
  where id = p_call and callee_id = auth.uid() and status = 'ringing'
    and created_at > now() - interval '60 seconds';
  if not found then raise exception 'That call is over.'; end if;
  perform private.tell(auth.uid(), 'picked_up', jsonb_build_object('id', p_call));
end $$;

create function public.end_call(p_call uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.calls;
begin
  select * into c from public.calls where id = p_call and auth.uid() in (caller_id, callee_id) for update;
  if c.id is not null then perform private.finish_call(c); end if;
end $$;

-- Someone ringing you right now, for when you open the app from the notification.
create function public.ringing() returns table (id uuid, booth_id uuid, who jsonb)
language sql stable security definer set search_path = '' as $$
  select c.id, c.booth_id, jsonb_build_object('username', p.username, 'full_name', p.full_name,
    'avatar_url', p.avatar_url)
  from public.calls c join public.profiles p on p.id = c.caller_id
  where c.callee_id = auth.uid() and c.status = 'ringing' and c.created_at > now() - interval '45 seconds'
  order by c.created_at desc limit 1
$$;

-- Reports -------------------------------------------------------------------------

create table private.moderators (user_id uuid primary key references public.profiles(id) on delete cascade);

alter table public.reports
  alter column post_id drop not null,
  drop constraint reports_post_id_fkey,
  drop constraint reports_reporter_id_post_id_key,
  add column comment_id uuid references public.comments(id) on delete set null,
  add column slip_id uuid references public.slips(id) on delete set null,
  add column person_id uuid references public.profiles(id) on delete cascade, -- who it is about
  add column kind text not null default 'card' check (kind in ('card', 'note', 'slip', 'person')),
  add column reason text check (reason in ('mean', 'unsafe', 'nudity', 'spam', 'minor', 'other')),
  add column details text check (char_length(details) <= 500),
  add column said text, -- a copy, in case it is deleted before anyone looks
  add column closed_at timestamptz;
alter table public.reports add constraint reports_post_id_fkey
  foreign key (post_id) references public.posts(id) on delete set null;
update public.reports r set person_id = p.user_id, said = left(p.caption, 500)
from public.posts p where p.id = r.post_id;
create unique index reports_open on public.reports
  (reporter_id, kind, coalesce(comment_id, slip_id, post_id, person_id)) where closed_at is null;
revoke insert on public.reports from authenticated; -- report() fills in the rest
grant insert (reporter_id, post_id) on public.reports to authenticated;

create function public.is_moderator() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.moderators where user_id = auth.uid())
$$;

create function public.report(p_kind text, p_id uuid, p_reason text, p_details text default null)
returns void language plpgsql security definer set search_path = '' as $$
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
  elsif p_kind = 'person' then
    select id, bio into about, words from public.profiles where id = p_id and private.can_see_profile(p_id);
  end if;
  if about is null or about = auth.uid() then
    raise exception 'That can''t be reported.' using errcode = '42501';
  end if;
  insert into public.reports (reporter_id, kind, post_id, comment_id, slip_id, person_id, reason, details, said)
  values (auth.uid(), p_kind, case when p_kind = 'card' then p_id end,
    case when p_kind = 'note' then p_id end, case when p_kind = 'slip' then p_id end, about,
    p_reason, nullif(btrim(p_details), ''), left(words, 500))
  on conflict do nothing;
end $$;

create function private.reported_media(media_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_moderator() and exists (select 1 from public.reports r
    where r.closed_at is null and (
      exists (select 1 from public.post_media m where m.post_id = r.post_id and m.path = media_path)
      or exists (select 1 from public.comments c where c.id = r.comment_id and c.photo_path = media_path)
      or exists (select 1 from public.slips s where s.id = r.slip_id
        and media_path in (s.photo_path, s.voice_path))))
$$;

create function public.open_reports() returns table (
  id uuid, kind text, reason text, details text, said text, created_at timestamptz,
  person jsonb, reporter jsonb, photos jsonb, voice text, gone boolean
) language sql stable security definer set search_path = '' as $$
  select r.id, r.kind, r.reason, r.details, r.said, r.created_at,
    (select jsonb_build_object('username', username, 'full_name', full_name) from public.profiles
      where id = r.person_id),
    (select jsonb_build_object('username', username, 'full_name', full_name) from public.profiles
      where id = r.reporter_id),
    coalesce((select jsonb_agg(m.path order by m.position) from public.post_media m where m.post_id = r.post_id),
      (select jsonb_build_array(c.photo_path) from public.comments c
        where c.id = r.comment_id and c.photo_path is not null),
      (select jsonb_build_array(s.photo_path) from public.slips s
        where s.id = r.slip_id and s.photo_path is not null), '[]'),
    (select voice_path from public.slips s where s.id = r.slip_id),
    r.kind <> 'person' and coalesce(r.post_id, r.comment_id, r.slip_id) is null
  from public.reports r where public.is_moderator() and r.closed_at is null
  order by r.created_at limit 100
$$;

create function public.close_report(p_report uuid, p_take_down boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.reports;
begin
  if not public.is_moderator() then raise exception 'Not allowed.' using errcode = '42501'; end if;
  select * into r from public.reports where id = p_report;
  -- Everyone's reports of the same thing are answered together.
  update public.reports x set closed_at = now() where x.closed_at is null and (x.id = r.id
    or (x.kind = r.kind and coalesce(x.comment_id, x.slip_id, x.post_id)
      = coalesce(r.comment_id, r.slip_id, r.post_id)));
  if p_take_down then
    if r.kind = 'card' then delete from public.posts where id = r.post_id;
    elsif r.kind = 'note' then delete from public.comments where id = r.comment_id;
    elsif r.kind = 'slip' then perform private.clear_slip(r.slip_id);
    end if;
  end if;
end $$;

-- Photos and voice ----------------------------------------------------------------

create function private.can_see_shared_file(file text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.comments c where c.photo_path = file and private.can_see_post(c.post_id))
    or exists (select 1 from public.slips s where file in (s.photo_path, s.voice_path)
      and private.sees_slip(auth.uid(), s.booth_id, s.user_id, s.created_at))
    or private.reported_media(file)
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice', 'voice', false, 3145728, '{audio/webm,audio/mp4,audio/ogg}');

create policy "See photos and voice shared in notes and booths" on storage.objects
  for select to authenticated using (bucket_id in ('post-media', 'voice')
    and private.can_see_shared_file(name));
create policy "Record voice into your own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'voice' and split_part(name, '/', 1) = auth.uid()::text);
create policy "See your own voice files" on storage.objects for select to authenticated
  using (bucket_id = 'voice' and split_part(name, '/', 1) = auth.uid()::text);
create policy "Delete your own voice files" on storage.objects for delete to authenticated
  using (bucket_id = 'voice' and split_part(name, '/', 1) = auth.uid()::text);

-- Who may do what -------------------------------------------------------------------

alter table public.keeps enable row level security;
alter table public.hidden_posts enable row level security;
alter table public.quieted enable row level security;
alter table public.booths enable row level security;
alter table public.booth_members enable row level security;
alter table public.slips enable row level security;
alter table public.slip_reactions enable row level security;
alter table public.calls enable row level security;
alter table public.push_subscriptions enable row level security;
revoke all on public.keeps, public.hidden_posts, public.quieted, public.booths, public.booth_members,
  public.slips, public.slip_reactions, public.calls, public.push_subscriptions from anon, authenticated;

grant select, insert, delete on public.keeps, public.hidden_posts, public.quieted to authenticated;
create policy "Your kept cards" on public.keeps for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and private.can_see_post(post_id));
create policy "Your hidden cards" on public.hidden_posts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "People you've quieted" on public.quieted for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and person_id <> auth.uid());

grant select on public.booth_members to authenticated;
grant update (muted) on public.booth_members to authenticated;
create policy "See who is in your booths" on public.booth_members for select to authenticated
  using (private.in_booth(booth_id));
create policy "Mute a booth" on public.booth_members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select on public.slips to authenticated;
grant insert (id, booth_id, user_id, body, photo_path, photo_width, photo_height, voice_path,
  voice_seconds, post_id, reply_to) on public.slips to authenticated;
create policy "Read slips in your booths" on public.slips for select to authenticated
  using (private.sees_slip(auth.uid(), booth_id, user_id, created_at));
create policy "Pass a slip" on public.slips for insert to authenticated
  with check (user_id = auth.uid() and private.can_talk(booth_id)
    and private.in_own_folder(photo_path) and private.in_own_folder(voice_path)
    and (post_id is null or private.can_see_post(post_id)));

grant select, insert, delete on public.slip_reactions to authenticated;
grant update (kind) on public.slip_reactions to authenticated;
create policy "See reactions to slips you can read" on public.slip_reactions for select to authenticated
  using (private.sees_slip_id(slip_id));
create policy "React to a slip" on public.slip_reactions for insert to authenticated
  with check (user_id = auth.uid() and private.sees_slip_id(slip_id));
create policy "Change your slip reaction" on public.slip_reactions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Take back your slip reaction" on public.slip_reactions for delete to authenticated
  using (user_id = auth.uid());

grant select, delete on public.push_subscriptions to authenticated;
create policy "Your phones" on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
create policy "Forget a phone" on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;
-- These act for anyone they are given, so only the database may use them.
revoke execute on function private.tell(uuid, text, jsonb), private.tell_booth(uuid, text, jsonb),
  private.push(uuid, jsonb), private.push_notification(public.notifications), private.push_due(),
  private.add_event(uuid, uuid, text, text), private.seat(uuid, uuid[]), private.clear_slip(uuid),
  private.finish_call(public.calls) from authenticated;

revoke all on function public.take_push(uuid, uuid), public.drop_push(uuid, uuid, text),
  public.save_push(text, text, text), public.open_booth(uuid), public.start_booth(text, uuid[]),
  public.add_to_booth(uuid, uuid[]), public.leave_booth(uuid), public.name_booth(uuid, text),
  public.read_booth(uuid), public.take_back(uuid), public.carve(uuid, boolean), public.my_booths(uuid),
  public.booths_waiting(), public.start_call(uuid), public.answer_call(uuid), public.end_call(uuid),
  public.ringing(), public.is_moderator(), public.report(text, uuid, text, text),
  public.open_reports(), public.close_report(uuid, boolean) from public, anon, authenticated;
grant execute on function public.save_push(text, text, text), public.open_booth(uuid),
  public.start_booth(text, uuid[]), public.add_to_booth(uuid, uuid[]), public.leave_booth(uuid),
  public.name_booth(uuid, text), public.read_booth(uuid), public.take_back(uuid),
  public.carve(uuid, boolean), public.my_booths(uuid), public.booths_waiting(), public.start_call(uuid),
  public.answer_call(uuid), public.end_call(uuid), public.ringing(), public.is_moderator(),
  public.report(text, uuid, text, text), public.open_reports(), public.close_report(uuid, boolean)
  to authenticated;
-- The site has no login of its own. The single-use token is what lets it in.
grant execute on function public.take_push(uuid, uuid), public.drop_push(uuid, uuid, text) to anon;

commit;
