-- Catalog v1 foundation: mutual friends, friends-only posts, up to 10 photos per
-- post, polls, likes, comments, Explore, age rules, blocking and reporting.
-- Runs as one transaction: if anything fails, nothing changes.
begin;

create schema if not exists private;
grant usage on schema private to authenticated;

-- Tables ---------------------------------------------------------------------

-- Birth dates live apart from profiles, readable only by their owner.
create table public.account_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  birth_date date not null,
  discoverable boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.connections (
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);
-- One row per pair, whoever asked first.
create unique index connections_pair on public.connections
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index connections_addressee on public.connections (addressee_id);

create table public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

alter table public.posts alter column image_url drop not null;
create index if not exists posts_user_created on public.posts (user_id, created_at desc);

create table public.post_media (
  post_id uuid not null references public.posts(id) on delete cascade,
  position smallint not null check (position between 0 and 9),
  path text not null unique,
  width int not null check (width > 0),
  height int not null check (height > 0),
  primary key (post_id, position)
);

create table public.poll_options (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  position smallint not null check (position between 0 and 3),
  label text not null check (char_length(label) between 1 and 80),
  unique (post_id, position),
  unique (id, post_id)
);

create table public.poll_votes (
  post_id uuid not null,
  option_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (post_id, user_id),
  foreign key (option_id, post_id) references public.poll_options(id, post_id) on delete cascade
);

create table public.likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index comments_post on public.comments (post_id, created_at);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (reporter_id, post_id)
);

-- Rules ------------------------------------------------------------------------
-- These sit in a schema the public API does not expose.

-- No birth date on file counts as "not an adult".
create function private.is_adult(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select birth_date <= current_date - interval '18 years'
    from public.account_settings where user_id = uid), false)
$$;

create function private.has_settings(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_settings where user_id = uid)
$$;

create function private.is_friend(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.connections where status = 'accepted'
    and ((requester_id = auth.uid() and addressee_id = other)
      or (requester_id = other and addressee_id = auth.uid())))
$$;

create function private.is_blocked(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks
    where (blocker_id = auth.uid() and blocked_id = other)
       or (blocker_id = other and blocked_id = auth.uid()))
$$;

-- An adult can never send a request to someone under 18.
create function private.can_request(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_settings(auth.uid()) and private.has_settings(other)
    and not private.is_blocked(other)
    and (private.is_adult(other) or not private.is_adult(auth.uid()))
$$;

-- Adults can't find people under 18 unless the younger person asked first.
create function private.can_see_profile(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select other = auth.uid()
    or exists (select 1 from public.connections
      where (requester_id = auth.uid() and addressee_id = other)
         or (requester_id = other and addressee_id = auth.uid()))
    or (not private.is_blocked(other) and (private.is_adult(other)
      or (private.has_settings(auth.uid()) and not private.is_adult(auth.uid()))))
    -- so you can still find and unblock someone
    or exists (select 1 from public.blocks
      where blocker_id = auth.uid() and blocked_id = other)
$$;

create function private.catalog_is_private(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select is_private from public.catalogs where id = cid), false)
$$;

create function private.can_see_post(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts p where p.id = pid
    and (p.user_id = auth.uid() or (private.is_friend(p.user_id)
      and not private.catalog_is_private(p.catalog_id))))
$$;

create function private.owns_post(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts where id = pid and user_id = auth.uid())
$$;

-- Explore is between adults only, in both directions.
create function private.can_explore(author uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select author <> auth.uid()
    and private.is_adult(auth.uid()) and private.is_adult(author)
    and not private.is_blocked(author)
    and coalesce((select discoverable from public.account_settings
      where user_id = author), false)
$$;

-- Friends see every photo; Explore gets 1 photo for every 5, rounded up.
create function private.can_see_media(media_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.post_media m join public.posts p on p.id = m.post_id
    where m.path = media_path and (
      private.can_see_post(p.id)
      or (private.can_explore(p.user_id)
        and not private.catalog_is_private(p.catalog_id)
        and m.position < ((select count(*) from public.post_media x
          where x.post_id = p.id) + 4) / 5)))
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;

create function private.end_friendship_on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.connections
  where (requester_id = new.blocker_id and addressee_id = new.blocked_id)
     or (requester_id = new.blocked_id and addressee_id = new.blocker_id);
  return new;
end $$;
create trigger end_friendship_on_block after insert on public.blocks
  for each row execute function private.end_friendship_on_block();

-- Policies -----------------------------------------------------------------------

alter table public.account_settings enable row level security;
alter table public.connections enable row level security;
alter table public.blocks enable row level security;
alter table public.post_media enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;
alter table public.reports enable row level security;

revoke all on public.account_settings, public.connections, public.blocks,
  public.post_media, public.poll_options, public.poll_votes, public.likes,
  public.comments, public.reports from anon, authenticated;
grant select, insert on public.account_settings to authenticated;
grant update (discoverable) on public.account_settings to authenticated;
grant select, insert, delete on public.connections to authenticated;
grant update (status) on public.connections to authenticated;
grant select, insert, delete on public.blocks to authenticated;
grant select, insert on public.post_media, public.poll_options to authenticated;
grant select, insert, delete on public.poll_votes, public.likes, public.comments to authenticated;
grant insert on public.reports to authenticated;

create policy "Read own settings" on public.account_settings for select to authenticated
  using (user_id = auth.uid());
create policy "Create own settings, 13 or older" on public.account_settings for insert to authenticated
  with check (user_id = auth.uid()
    and birth_date between date '1900-01-01' and current_date - interval '13 years');
create policy "Update own settings" on public.account_settings for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "See your own connections" on public.connections for select to authenticated
  using (auth.uid() in (requester_id, addressee_id));
create policy "Send a friend request" on public.connections for insert to authenticated
  with check (requester_id = auth.uid() and status = 'pending'
    and private.can_request(addressee_id));
create policy "Accept a request sent to you" on public.connections for update to authenticated
  using (addressee_id = auth.uid() and status = 'pending')
  with check (addressee_id = auth.uid() and status = 'accepted');
create policy "Decline, cancel or unfriend" on public.connections for delete to authenticated
  using (auth.uid() in (requester_id, addressee_id));

create policy "See your own blocks" on public.blocks for select to authenticated
  using (blocker_id = auth.uid());
create policy "Block someone" on public.blocks for insert to authenticated
  with check (blocker_id = auth.uid());
create policy "Unblock someone" on public.blocks for delete to authenticated
  using (blocker_id = auth.uid());

drop policy if exists "Public profiles are viewable by everyone" on public.profiles;
create policy "Profiles are visible to people allowed to find them" on public.profiles
  for select to authenticated using (private.can_see_profile(id));

drop policy if exists "Public catalogs are viewable by everyone" on public.catalogs;
create policy "Friends see catalogs that are not private" on public.catalogs
  for select to authenticated
  using (user_id = auth.uid() or (not is_private and private.is_friend(user_id)));

drop policy if exists "Posts are viewable by everyone" on public.posts;
drop policy if exists "Posts are viewable unless their catalog is private" on public.posts;
create policy "Friends see posts outside private catalogs" on public.posts
  for select to authenticated
  using (user_id = auth.uid() or (private.is_friend(user_id)
    and not private.catalog_is_private(catalog_id)));

-- You can only put posts into your own catalogs.
drop policy if exists "Users can create their own posts" on public.posts;
create policy "Users can create their own posts" on public.posts for insert to authenticated
  with check (user_id = auth.uid() and (catalog_id is null or exists (
    select 1 from public.catalogs c where c.id = catalog_id and c.user_id = auth.uid())));
drop policy if exists "Users can update their own posts" on public.posts;
create policy "Users can update their own posts" on public.posts for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and (catalog_id is null or exists (
    select 1 from public.catalogs c where c.id = catalog_id and c.user_id = auth.uid())));

create policy "See photos of posts you can see" on public.post_media for select to authenticated
  using (private.can_see_post(post_id));
create policy "Add photos to your own posts" on public.post_media for insert to authenticated
  with check (private.owns_post(post_id) and split_part(path, '/', 1) = auth.uid()::text);

create policy "See options of polls you can see" on public.poll_options for select to authenticated
  using (private.can_see_post(post_id));
create policy "Add options to your own posts" on public.poll_options for insert to authenticated
  with check (private.owns_post(post_id));

create policy "See votes on polls you can see" on public.poll_votes for select to authenticated
  using (private.can_see_post(post_id));
create policy "Vote" on public.poll_votes for insert to authenticated
  with check (user_id = auth.uid() and private.can_see_post(post_id));
create policy "Take back your vote" on public.poll_votes for delete to authenticated
  using (user_id = auth.uid());

create policy "See likes on posts you can see" on public.likes for select to authenticated
  using (private.can_see_post(post_id));
create policy "Like" on public.likes for insert to authenticated
  with check (user_id = auth.uid() and private.can_see_post(post_id));
create policy "Unlike" on public.likes for delete to authenticated
  using (user_id = auth.uid());

create policy "See comments on posts you can see" on public.comments for select to authenticated
  using (private.can_see_post(post_id));
create policy "Comment" on public.comments for insert to authenticated
  with check (user_id = auth.uid() and private.can_see_post(post_id));
create policy "Delete your comment, or any on your post" on public.comments for delete to authenticated
  using (user_id = auth.uid() or private.owns_post(post_id));

create policy "Report a post" on public.reports for insert to authenticated
  with check (reporter_id = auth.uid());

-- Functions the app calls ------------------------------------------------------

-- Saves a post with its photos and poll together, or not at all.
create function public.create_post(
  p_caption text, p_catalog_id uuid, p_media jsonb, p_options text[],
  p_created_at timestamptz default null -- set when importing older posts
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  new_id uuid := gen_random_uuid();
  photo_count int := jsonb_array_length(coalesce(p_media, '[]'));
  option_count int := coalesce(cardinality(p_options), 0);
begin
  if photo_count > 10 then raise exception 'A post can have up to 10 photos.'; end if;
  if option_count not in (0, 2, 3, 4) then raise exception 'A poll needs 2 to 4 options.'; end if;
  if char_length(p_caption) > 2200 then raise exception 'That caption is too long.'; end if;
  if coalesce(btrim(p_caption), '') = '' and (photo_count = 0 or option_count > 0) then
    raise exception 'Write something first.';
  end if;

  insert into public.posts (id, user_id, catalog_id, caption, created_at)
  values (new_id, auth.uid(), p_catalog_id, nullif(btrim(p_caption), ''),
    least(coalesce(p_created_at, now()), now()));

  insert into public.post_media (post_id, position, path, width, height)
  select new_id, i - 1, m->>'path', (m->>'width')::int, (m->>'height')::int
  from jsonb_array_elements(coalesce(p_media, '[]')) with ordinality as t(m, i);

  insert into public.poll_options (post_id, position, label)
  select new_id, i - 1, btrim(label)
  from unnest(coalesce(p_options, '{}')) with ordinality as t(label, i);

  return new_id;
end $$;

-- Up to 20 people you aren't friends with: their latest photo post, friends of
-- friends first, and only the photos Explore may show.
create function public.explore_posts() returns table (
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
      and not private.catalog_is_private(p.catalog_id)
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

revoke all on function public.create_post(text, uuid, jsonb, text[], timestamptz) from public, anon;
revoke all on function public.explore_posts() from public, anon;
grant execute on function public.create_post(text, uuid, jsonb, text[], timestamptz) to authenticated;
grant execute on function public.explore_posts() to authenticated;

-- Storage ------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('post-media', 'post-media', false, 5242880, '{image/jpeg}'),
  ('avatars', 'avatars', true, 1048576, '{image/jpeg}')
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "See post photos you have access to" on storage.objects for select to authenticated
  using (bucket_id = 'post-media' and (split_part(name, '/', 1) = auth.uid()::text
    or private.can_see_media(name)));
create policy "See your own avatar files" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);
drop policy if exists "Authenticated users can upload images" on storage.objects;
create policy "Upload into your own folder" on storage.objects for insert to authenticated
  with check (bucket_id in ('post-media', 'avatars', 'post-images')
    and split_part(name, '/', 1) = auth.uid()::text);
create policy "Delete from your own folder" on storage.objects for delete to authenticated
  using (bucket_id in ('post-media', 'avatars', 'post-images')
    and split_part(name, '/', 1) = auth.uid()::text);

commit;
