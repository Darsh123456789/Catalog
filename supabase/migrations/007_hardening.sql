-- Closes gaps where only the app was checking, adds limits against spam and full
-- storage, makes the Drawer and Explore fast with thousands of people, and lets
-- people delete their account. Run after 006_reactions_booth_push.sql.
-- Runs as one transaction: if anything fails, nothing changes.
begin;

-- Nobody signed out can touch a table, and nobody at all gets more than they use.
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;
revoke all on public.follows from authenticated; -- from an early version, unused

-- Only the columns people may choose. Times, ids and owners aren't among them.
revoke insert, update on public.posts from authenticated;
grant insert (id, user_id, catalog_id, caption, created_at) on public.posts to authenticated;
grant update (catalog_id, caption, notes_off, pinned_at) on public.posts to authenticated;
revoke insert, update, delete on public.profiles from authenticated;
grant update (username, full_name, avatar_url, bio) on public.profiles to authenticated;
revoke insert on public.comments, public.connections, public.likes, public.blocks, public.keeps,
  public.hidden_posts, public.quieted, public.catalog_members, public.account_settings from authenticated;
grant insert (post_id, user_id, body, photo_path, photo_width, photo_height) on public.comments to authenticated;
grant insert (requester_id, addressee_id) on public.connections to authenticated;
grant insert (post_id, user_id, kind) on public.likes to authenticated;
grant insert (blocker_id, blocked_id) on public.blocks to authenticated;
grant insert (user_id, post_id) on public.keeps, public.hidden_posts to authenticated;
grant insert (user_id, person_id) on public.quieted to authenticated;
grant insert (catalog_id, user_id) on public.catalog_members to authenticated;
grant insert (user_id, birth_date) on public.account_settings to authenticated;

-- Limits the app already had. "Not valid" leaves existing rows alone.
alter table public.posts add constraint posts_caption_length
  check (char_length(caption) <= 2200) not valid;
alter table public.catalogs add constraint catalogs_lengths
  check (char_length(btrim(title)) between 1 and 80 and char_length(description) <= 500) not valid;
alter table public.profiles
  add constraint profiles_username_shape check (username ~ '^[a-z0-9._]{3,30}$') not valid,
  add constraint profiles_lengths check (char_length(full_name) <= 60 and char_length(bio) <= 200) not valid,
  -- Characters that flip text direction are used to fake other people's names.
  add constraint profiles_no_tricks check (coalesce(full_name, '') !~ '[\u202A-\u202E\u2066-\u2069\u200B-\u200F]') not valid,
  -- A picture hosted elsewhere would tell its owner who looked, when and from where.
  add constraint profiles_own_avatar check (avatar_url is null or avatar_url ~ ('^' ||
    'https://pbbagrvbyarwfmwxqtgn\.supabase\.co/storage/v1/object/public/avatars/' || id ||
    '/[0-9a-f-]{36}\.jpg$')) not valid;

create function private.clamp_time() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- A card from the future would sit on top of everyone's Drawer.
  new.created_at := least(new.created_at, now());
  return new;
end $$;
create trigger clamp_time before insert on public.posts
  for each row execute function private.clamp_time();

-- Someone pinning several at the same instant could get past the limit of 3.
create or replace function private.guard_pins() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.pinned_at is not null and old.pinned_at is null then
    perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 3));
    if (select count(*) from public.posts where user_id = new.user_id and pinned_at is not null) >= 3 then
      raise exception 'You can pin up to 3 cards.';
    end if;
  end if;
  return new;
end $$;

-- Spam ---------------------------------------------------------------------------

create table private.tally (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  hour timestamptz not null,
  times int not null default 1,
  primary key (user_id, kind, hour)
);

create function private.throttle(p_kind text, p_most int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  so_far int;
begin
  if auth.uid() is null then return; end if; -- the database's own work
  insert into private.tally as t (user_id, kind, hour)
  values (auth.uid(), p_kind, date_trunc('hour', now()))
  on conflict (user_id, kind, hour) do update set times = t.times + 1
  returning times into so_far;
  if so_far > p_most then raise exception 'That''s a lot at once. Try again in a while.'; end if;
end $$;

create function private.throttle_row() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'posts' then -- on its own, because other tables have no created_at
    if new.created_at < now() - interval '1 day' then
      perform private.throttle('import', 1500);
      return new;
    end if;
  end if;
  perform private.throttle(tg_table_name, tg_argv[0]::int);
  return new;
end $$;
create trigger throttle before insert on public.posts for each row execute function private.throttle_row('60');
create trigger throttle before insert on public.comments for each row execute function private.throttle_row('150');
create trigger throttle before insert on public.likes for each row execute function private.throttle_row('600');
create trigger throttle before insert on public.connections for each row execute function private.throttle_row('40');
create trigger throttle before insert on public.blocks for each row execute function private.throttle_row('100');
create trigger throttle before insert on public.catalogs for each row execute function private.throttle_row('30');
create trigger throttle before insert on public.catalog_members for each row execute function private.throttle_row('200');
create trigger throttle before insert on public.reports for each row execute function private.throttle_row('20');
create trigger throttle before insert on public.booths for each row execute function private.throttle_row('40');
create trigger throttle before insert on public.booth_members for each row execute function private.throttle_row('200');
create trigger throttle before insert on public.slip_reactions for each row execute function private.throttle_row('600');
create trigger throttle before insert on public.calls for each row execute function private.throttle_row('40');
create trigger throttle before insert on public.push_subscriptions for each row execute function private.throttle_row('20');

-- Reacting and un-reacting, or asking and cancelling, buzzes someone's phone once a day.
create table private.nudged (key text primary key, at timestamptz not null default now());

create or replace function private.on_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_when = 'BEFORE' then
    if new.kind in ('post', 'catalog_post') and exists (select 1 from public.quieted
      where user_id = new.user_id and person_id = new.actor_id) then return null; end if;
    return new;
  end if;
  if new.created_at > now() then return null; end if;
  if new.kind in ('like', 'request') then
    insert into private.nudged (key)
    values (concat_ws(':', new.kind, new.user_id, new.actor_id, new.post_id)) on conflict do nothing;
    if not found then
      update public.notifications set pushed_at = now() where id = new.id;
      return null;
    end if;
  end if;
  perform private.push_notification(new);
  return null;
end $$;

create or replace function private.push_due() returns void
language plpgsql security definer set search_path = '' as $$
declare
  n public.notifications;
begin
  delete from private.pushes where created_at < now() - interval '15 minutes';
  delete from private.nudged where at < now() - interval '1 day';
  delete from private.tally where hour < now() - interval '2 hours';
  for n in select * from public.notifications
    where pushed_at is null and created_at between now() - interval '1 day' and now()
    limit 200 for update skip locked
  loop
    perform private.push_notification(n);
  end loop;
end $$;

-- At most 10 devices each. The oldest makes room.
create function private.trim_devices() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.push_subscriptions where endpoint in (select endpoint
    from public.push_subscriptions where user_id = new.user_id order by created_at desc offset 10);
  return null;
end $$;
create trigger trim_devices after insert on public.push_subscriptions
  for each row execute function private.trim_devices();

-- Files -----------------------------------------------------------------------------

-- Your own folder, names the app makes, and not enough to fill the storage.
create function private.may_upload(bucket text, file text) returns boolean
language sql stable security definer set search_path = '' as $$
  select file ~ ('^' || auth.uid() || '/[0-9a-f-]{36}\.' ||
      case when bucket = 'voice' then '(m4a|webm|ogg|mp4)' else 'jpg' end || '$')
    and private.has_settings(auth.uid())
    and (select count(*) < 5000 and count(*) filter (where created_at > now() - interval '1 day') < 3000
      from storage.objects where bucket_id = bucket and name like auth.uid() || '/%')
$$;
drop policy "Upload into your own folder" on storage.objects;
create policy "Upload into your own folder" on storage.objects for insert to authenticated
  with check (bucket_id in ('post-media', 'avatars') and private.may_upload(bucket_id, name));
drop policy "Record voice into your own folder" on storage.objects;
create policy "Record voice into your own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'voice' and private.may_upload(bucket_id, name));

-- Notes ------------------------------------------------------------------------------
-- On a mutual friend's card, notes from someone you blocked stay hidden, and so do
-- notes between an adult and someone under 18 who aren't friends.

create function private.can_see_note(pid uuid, writer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_see_post(pid) and (private.owns_post(pid) or private.can_share_space(auth.uid(), writer))
$$;
drop policy "See comments on posts you can see" on public.comments;
create policy "See comments on posts you can see" on public.comments for select to authenticated
  using (user_id = auth.uid() or private.can_see_note(post_id, user_id));
create or replace function private.can_see_shared_file(file text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.comments c where c.photo_path = file
      and private.can_see_note(c.post_id, c.user_id))
    or exists (select 1 from public.slips s where file in (s.photo_path, s.voice_path)
      and private.sees_slip(auth.uid(), s.booth_id, s.user_id, s.created_at))
    or private.reported_media(file)
$$;

-- Speed ------------------------------------------------------------------------------
-- These start from the people you know, instead of checking every card there is.

create index posts_created on public.posts (created_at desc);
create index posts_catalog_created on public.posts (catalog_id, created_at desc);

create function public.drawer(p_before timestamptz default null, p_limit int default 21)
returns table (id uuid, user_id uuid, catalog_id uuid, caption text, image_url text,
  created_at timestamptz, notes_off boolean, pinned_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with authors as (
    select auth.uid() as id
    union
    select case when c.requester_id = auth.uid() then c.addressee_id else c.requester_id end
    from public.connections c
    where c.status = 'accepted' and auth.uid() in (c.requester_id, c.addressee_id)
  ), shared as (
    select c.id from public.catalogs c where c.user_id = auth.uid()
    union
    select m.catalog_id from public.catalog_members m where m.user_id = auth.uid() and m.status = 'joined'
  ), found as (
    select p.id from authors a cross join lateral (
      select x.id from public.posts x
      where x.user_id = a.id and x.created_at < coalesce(p_before, 'infinity')
        and (x.user_id = auth.uid()
          or (private.can_see(x.user_id, x.catalog_id) and private.rule_allows(x.id, auth.uid())))
      order by x.created_at desc limit least(p_limit, 50) * 2) p
    union
    select p.id from shared s cross join lateral (
      select x.id from public.posts x
      where x.catalog_id = s.id and x.created_at < coalesce(p_before, 'infinity')
        and (x.user_id = auth.uid()
          or (private.can_see(x.user_id, x.catalog_id) and private.rule_allows(x.id, auth.uid())))
      order by x.created_at desc limit least(p_limit, 50) * 2) p
  )
  select p.id, p.user_id, p.catalog_id, p.caption, p.image_url, p.created_at, p.notes_off, p.pinned_at
  from found f join public.posts p on p.id = f.id
  where not exists (select 1 from public.hidden_posts h where h.user_id = auth.uid() and h.post_id = p.id)
    and not exists (select 1 from public.quieted q where q.user_id = auth.uid() and q.person_id = p.user_id)
  order by p.created_at desc limit least(p_limit, 50)
$$;

-- Friends of friends first, then whoever posted lately. The rules are unchanged.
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
      where p.user_id = pool.id and private.explore_may_use(p.catalog_id) and not private.has_rule(p.id)
        and exists (select 1 from public.post_media m where m.post_id = p.id)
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
      from public.post_media m where m.post_id = l.id and m.position < (n.photos + 4) / 5),
    l.mutual
  from latest l join public.profiles pr on pr.id = l.user_id
  cross join lateral (select count(*)::int as photos from public.post_media m where m.post_id = l.id) n
  order by l.mutual desc, l.created_at desc
$$;

-- Leaving ------------------------------------------------------------------------------

-- Everything of theirs goes with it. Only within ten minutes of typing the password,
-- so a borrowed phone or a stolen session isn't enough.
create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  proven timestamptz := (select max(to_timestamp((a->>'timestamp')::bigint))
    from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]')) a);
begin
  if me is null or proven is null or proven < now() - interval '10 minutes' then
    raise exception 'Type your password again first.' using errcode = '42501';
  end if;
  delete from public.profiles where id = me;
  delete from auth.users where id = me;
end $$;

revoke all on all functions in schema private from public;
grant execute on function private.may_upload(text, text), private.can_see_note(uuid, uuid) to authenticated;
revoke execute on function private.throttle(text, int) from authenticated;
revoke all on function public.drawer(timestamptz, int), public.delete_account() from public, anon;
grant execute on function public.drawer(timestamptz, int), public.delete_account() to authenticated;

commit;
