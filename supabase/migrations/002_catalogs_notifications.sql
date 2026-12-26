-- Shared catalogs, sealed catalogs and notifications. Run after 001_foundation.sql.
-- Runs as one transaction: if anything fails, nothing changes.
begin;

-- Tables ---------------------------------------------------------------------

alter table public.catalogs add column opens_at timestamptz; -- null: never sealed

create table public.catalog_members (
  catalog_id uuid not null references public.catalogs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'invited' check (status in ('invited', 'joined')),
  created_at timestamptz not null default now(),
  primary key (catalog_id, user_id)
);
create index catalog_members_user on public.catalog_members (user_id);
create index if not exists posts_catalog on public.posts (catalog_id);

alter table public.account_settings
  add column notify_posts boolean not null default true,
  add column notify_likes boolean not null default true,
  add column notify_comments boolean not null default true;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('request', 'accepted', 'post', 'like', 'comment',
    'invite', 'joined', 'catalog_post', 'opened')),
  post_id uuid references public.posts(id) on delete cascade,
  catalog_id uuid references public.catalogs(id) on delete cascade,
  created_at timestamptz not null default now(), -- may be in the future: see 'opened'
  read_at timestamptz
);
create index notifications_user on public.notifications (user_id, created_at desc);

-- Rules ------------------------------------------------------------------------

create function private.owns_catalog(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.catalogs where id = cid and user_id = auth.uid())
$$;

create function private.in_catalog(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.owns_catalog(cid) or exists (select 1 from public.catalog_members
    where catalog_id = cid and user_id = auth.uid() and status = 'joined')
$$;

create function private.is_invited(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.catalog_members
    where catalog_id = cid and user_id = auth.uid())
$$;

create function private.catalog_is_sealed(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select opens_at > now() from public.catalogs where id = cid), false)
$$;

create function private.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.connections where status = 'accepted'
    and ((requester_id = a and addressee_id = b) or (requester_id = b and addressee_id = a)))
$$;

create function private.are_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a))
$$;

-- An adult and someone under 18 only share a space if they are friends.
create function private.can_share_space(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select a = b or (not private.are_blocked(a, b)
    and (private.is_adult(a) = private.is_adult(b) or private.are_friends(a, b)))
$$;

create function private.can_invite(cid uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.owns_catalog(cid) and private.is_friend(person)
    and not exists (select 1 from public.catalog_members m
      where m.catalog_id = cid and not private.can_share_space(m.user_id, person))
$$;

-- The one rule for who sees a post. While a catalog is sealed, only the author does.
create function private.can_see(author uuid, cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select author = auth.uid() or (not private.catalog_is_sealed(cid) and (
    (private.is_friend(author) and not private.catalog_is_private(cid))
    or (private.in_catalog(cid) and private.can_share_space(auth.uid(), author))))
$$;

create or replace function private.can_see_post(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts p where p.id = pid
    and private.can_see(p.user_id, p.catalog_id))
$$;

-- Explore never draws from private, sealed (even once opened) or shared catalogs.
create function private.explore_may_use(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select cid is null or exists (select 1 from public.catalogs c where c.id = cid
    and not c.is_private and c.opens_at is null
    and not exists (select 1 from public.catalog_members m where m.catalog_id = c.id))
$$;

create or replace function private.can_see_media(media_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.post_media m join public.posts p on p.id = m.post_id
    where m.path = media_path and (
      private.can_see(p.user_id, p.catalog_id)
      or (private.can_explore(p.user_id) and private.explore_may_use(p.catalog_id)
        and m.position < ((select count(*) from public.post_media x
          where x.post_id = p.id) + 4) / 5)))
$$;

create or replace function public.explore_posts() returns table (
  post_id uuid, author_id uuid, username text, full_name text, avatar_url text,
  caption text, created_at timestamptz, photo_count int, preview jsonb, mutual_friends int
) language sql stable security definer set search_path = '' as $$
  with my_friends as (
    select case when requester_id = auth.uid() then addressee_id else requester_id end as id
    from public.connections
    where status = 'accepted' and auth.uid() in (requester_id, addressee_id)
  ), latest as (
    select distinct on (p.user_id) p.*,
      (select count(*)::int from public.post_media m where m.post_id = p.id) as photos
    from public.posts p
    where private.can_explore(p.user_id)
      and private.explore_may_use(p.catalog_id)
      and exists (select 1 from public.post_media m where m.post_id = p.id)
      and not exists (select 1 from public.connections c
        where (c.requester_id = auth.uid() and c.addressee_id = p.user_id)
           or (c.requester_id = p.user_id and c.addressee_id = auth.uid()))
      and not exists (select 1 from public.reports r
        where r.reporter_id = auth.uid() and r.post_id = p.id)
    order by p.user_id, p.created_at desc
  )
  select l.id, l.user_id, pr.username, pr.full_name, pr.avatar_url, l.caption,
    l.created_at, l.photos,
    (select jsonb_agg(jsonb_build_object('path', m.path, 'width', m.width,
        'height', m.height) order by m.position)
      from public.post_media m where m.post_id = l.id and m.position < (l.photos + 4) / 5),
    (select count(*)::int from public.connections c join my_friends f
      on (c.requester_id = f.id and c.addressee_id = l.user_id)
      or (c.addressee_id = f.id and c.requester_id = l.user_id)
      where c.status = 'accepted') as mutual
  from latest l join public.profiles pr on pr.id = l.user_id
  order by mutual desc, l.created_at desc
  limit 20
$$;

-- How much is waiting inside a catalog, without showing what.
create function public.catalog_post_count(cid uuid) returns int
language sql stable security definer set search_path = '' as $$
  select case when private.in_catalog(cid)
    then (select count(*)::int from public.posts where catalog_id = cid) else 0 end
$$;

-- Deleting a catalog frees its posts, which would reveal hidden ones to friends.
create function private.guard_catalog_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if pg_trigger_depth() = 1 -- not when the whole account is being deleted
    and (old.is_private or old.opens_at > now())
    and exists (select 1 from public.posts where catalog_id = old.id) then
    raise exception 'Hidden catalogs can only be deleted once they are empty.';
  end if;
  return old;
end $$;
create trigger guard_catalog_delete before delete on public.catalogs
  for each row execute function private.guard_catalog_delete();

create function private.guard_opens_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.opens_at is not null and (new.opens_at <= now()
    or new.opens_at > now() + interval '1 year') then
    raise exception 'Pick an opening time within the next year.';
  end if;
  return new;
end $$;
create trigger guard_opens_at before insert on public.catalogs
  for each row execute function private.guard_opens_at();

-- Notifications ------------------------------------------------------------------
-- Written only by these triggers; the app can read them and mark them read.

create function private.notify_connection() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.notifications (user_id, actor_id, kind)
    values (new.addressee_id, new.requester_id, 'request');
  elsif tg_op = 'UPDATE' then
    delete from public.notifications where kind = 'request'
      and user_id = new.addressee_id and actor_id = new.requester_id;
    insert into public.notifications (user_id, actor_id, kind)
    values (new.requester_id, new.addressee_id, 'accepted');
  else
    delete from public.notifications where kind in ('request', 'accepted')
      and ((user_id = old.addressee_id and actor_id = old.requester_id)
        or (user_id = old.requester_id and actor_id = old.addressee_id));
  end if;
  return null;
end $$;
create trigger notify_connection after insert or update or delete on public.connections
  for each row execute function private.notify_connection();

create function private.notify_post() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Imported posts keep their old dates and shouldn't ping anyone.
  if new.created_at < now() - interval '5 minutes' then return null; end if;

  insert into public.notifications (user_id, actor_id, kind, post_id, catalog_id)
  select people.id, new.user_id, 'catalog_post',
    case when private.catalog_is_sealed(new.catalog_id) then null else new.id end, new.catalog_id
  from (select user_id as id from public.catalog_members
          where catalog_id = new.catalog_id and status = 'joined'
        union select user_id from public.catalogs where id = new.catalog_id) people
  join public.account_settings s on s.user_id = people.id and s.notify_posts
  where people.id <> new.user_id and private.can_share_space(people.id, new.user_id);

  if not private.catalog_is_private(new.catalog_id)
    and not private.catalog_is_sealed(new.catalog_id) then
    insert into public.notifications (user_id, actor_id, kind, post_id)
    select f.id, new.user_id, 'post', new.id
    from (select case when requester_id = new.user_id then addressee_id else requester_id end as id
          from public.connections
          where status = 'accepted' and new.user_id in (requester_id, addressee_id)) f
    join public.account_settings s on s.user_id = f.id and s.notify_posts
    where not exists (select 1 from public.notifications n
      where n.post_id = new.id and n.user_id = f.id);
  end if;
  return null;
end $$;
create trigger notify_post after insert on public.posts
  for each row execute function private.notify_post();

create function private.notify_like() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from public.notifications
    where kind = 'like' and post_id = old.post_id and actor_id = old.user_id;
  else
    insert into public.notifications (user_id, actor_id, kind, post_id)
    select p.user_id, new.user_id, 'like', p.id
    from public.posts p join public.account_settings s on s.user_id = p.user_id and s.notify_likes
    where p.id = new.post_id and p.user_id <> new.user_id;
  end if;
  return null;
end $$;
create trigger notify_like after insert or delete on public.likes
  for each row execute function private.notify_like();

create function private.notify_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, actor_id, kind, post_id)
  select p.user_id, new.user_id, 'comment', p.id
  from public.posts p join public.account_settings s on s.user_id = p.user_id and s.notify_comments
  where p.id = new.post_id and p.user_id <> new.user_id;
  return null;
end $$;
create trigger notify_comment after insert on public.comments
  for each row execute function private.notify_comment();

-- The "it's open" notification is written ahead of time, dated for the opening.
create function private.notify_new_catalog() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.opens_at is not null then
    insert into public.notifications (user_id, kind, catalog_id, created_at)
    values (new.user_id, 'opened', new.id, new.opens_at);
  end if;
  return null;
end $$;
create trigger notify_new_catalog after insert on public.catalogs
  for each row execute function private.notify_new_catalog();

create function private.notify_member() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  cat public.catalogs;
begin
  if tg_op = 'DELETE' then
    delete from public.notifications
    where catalog_id = old.catalog_id and user_id = old.user_id;
    return null;
  end if;
  select * into cat from public.catalogs where id = new.catalog_id;
  if tg_op = 'INSERT' then
    insert into public.notifications (user_id, actor_id, kind, catalog_id)
    values (new.user_id, cat.user_id, 'invite', cat.id);
  elsif new.status = 'joined' then
    insert into public.notifications (user_id, actor_id, kind, catalog_id)
    values (cat.user_id, new.user_id, 'joined', cat.id);
    if cat.opens_at > now() then
      insert into public.notifications (user_id, kind, catalog_id, created_at)
      values (new.user_id, 'opened', cat.id, cat.opens_at);
    end if;
  end if;
  return null;
end $$;
create trigger notify_member after insert or update or delete on public.catalog_members
  for each row execute function private.notify_member();

-- Blocking also ends shared catalogs between the two, and clears notifications.
create or replace function private.end_friendship_on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.connections
  where (requester_id = new.blocker_id and addressee_id = new.blocked_id)
     or (requester_id = new.blocked_id and addressee_id = new.blocker_id);
  delete from public.catalog_members m using public.catalogs c
  where c.id = m.catalog_id
    and ((c.user_id = new.blocker_id and m.user_id = new.blocked_id)
      or (c.user_id = new.blocked_id and m.user_id = new.blocker_id));
  delete from public.notifications
  where (user_id = new.blocker_id and actor_id = new.blocked_id)
     or (user_id = new.blocked_id and actor_id = new.blocker_id);
  return new;
end $$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;
revoke all on function public.catalog_post_count(uuid) from public, anon;
grant execute on function public.catalog_post_count(uuid) to authenticated;

-- Policies -----------------------------------------------------------------------

alter table public.catalog_members enable row level security;
alter table public.notifications enable row level security;
revoke all on public.catalog_members, public.notifications from anon, authenticated;
grant select, insert, delete on public.catalog_members to authenticated;
grant update (status) on public.catalog_members to authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant update (notify_posts, notify_likes, notify_comments) on public.account_settings to authenticated;
-- Who can see a catalog and when it opens are promises to everyone who joined,
-- so neither can be edited.
revoke update on public.catalogs from anon, authenticated;
grant update (title, description) on public.catalogs to authenticated;

create policy "See members of your catalogs" on public.catalog_members for select to authenticated
  using (user_id = auth.uid() or private.in_catalog(catalog_id));
create policy "Invite a friend to your catalog" on public.catalog_members for insert to authenticated
  with check (status = 'invited' and private.can_invite(catalog_id, user_id));
create policy "Join when invited" on public.catalog_members for update to authenticated
  using (user_id = auth.uid() and status = 'invited')
  with check (user_id = auth.uid() and status = 'joined');
create policy "Leave, or remove someone from yours" on public.catalog_members for delete to authenticated
  using (user_id = auth.uid() or private.owns_catalog(catalog_id));

create policy "Read your notifications once they are due" on public.notifications for select to authenticated
  using (user_id = auth.uid() and created_at <= now());
create policy "Mark your notifications read" on public.notifications for update to authenticated
  using (user_id = auth.uid() and created_at <= now()) with check (user_id = auth.uid());

drop policy "Friends see catalogs that are not private" on public.catalogs;
create policy "See your catalogs, shared ones and friends' open ones" on public.catalogs
  for select to authenticated
  using (user_id = auth.uid() or private.is_invited(id)
    or (not is_private and private.is_friend(user_id)));

drop policy "Friends see posts outside private catalogs" on public.posts;
create policy "See your posts, friends' posts and shared catalogs" on public.posts
  for select to authenticated using (private.can_see(user_id, catalog_id));

drop policy "Users can create their own posts" on public.posts;
create policy "Users can create their own posts" on public.posts for insert to authenticated
  with check (user_id = auth.uid() and (catalog_id is null or private.in_catalog(catalog_id)));

-- You can keep editing a post in a catalog you left, but not move posts into one.
drop policy "Users can update their own posts" on public.posts;
create policy "Users can update their own posts" on public.posts for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create function private.guard_post_catalog() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.catalog_id is not null and new.catalog_id is distinct from old.catalog_id
    and not private.in_catalog(new.catalog_id) then
    raise exception 'You can only add posts to catalogs you belong to.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_post_catalog before update on public.posts
  for each row execute function private.guard_post_catalog();

commit;
