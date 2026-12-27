-- Choose who sees a post. Run after 003_streaks_passes.sql.
-- Runs as one transaction: if anything fails, nothing changes.
begin;

-- Kept apart from posts so that only the author can tell a rule exists. Nobody
-- else can see that a post was limited, or who was left out.
create table public.post_rules (
  post_id uuid primary key references public.posts(id) on delete cascade,
  mode text not null check (mode in ('only', 'except'))
);
create table public.post_rule_people (
  post_id uuid not null references public.post_rules(post_id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (post_id, user_id)
);
alter table public.post_rules enable row level security;
alter table public.post_rule_people enable row level security;
revoke all on public.post_rules, public.post_rule_people from anon, authenticated;
grant select on public.post_rules, public.post_rule_people to authenticated;
create policy "See rules on your own posts" on public.post_rules for select to authenticated
  using (private.owns_post(post_id));
create policy "See people in rules on your own posts" on public.post_rule_people
  for select to authenticated using (private.owns_post(post_id));

create function private.rule_allows(pid uuid, viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select (r.mode = 'only') = exists (select 1 from public.post_rule_people p
      where p.post_id = pid and p.user_id = viewer)
    from public.post_rules r where r.post_id = pid), true)
$$;

create function private.has_rule(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.post_rules where post_id = pid)
$$;

-- A rule only ever narrows who could already see the post.
drop policy "See your posts, friends' posts and shared catalogs" on public.posts;
create policy "See your posts, and others' posts you are allowed to" on public.posts
  for select to authenticated using (user_id = auth.uid()
    or (private.can_see(user_id, catalog_id) and private.rule_allows(id, auth.uid())));

create or replace function private.can_see_post(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts p where p.id = pid and (p.user_id = auth.uid()
    or (private.can_see(p.user_id, p.catalog_id) and private.rule_allows(p.id, auth.uid()))))
$$;

create or replace function private.can_see_media(media_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.post_media m join public.posts p on p.id = m.post_id
    where m.path = media_path and (
      private.can_see_post(p.id)
      or (private.can_explore(p.user_id) and private.explore_may_use(p.catalog_id)
        and not private.has_rule(p.id)
        and m.position < ((select count(*) from public.post_media x
          where x.post_id = p.id) + 4) / 5)))
$$;

-- Same as before, but a post with a rule never appears in Explore.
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
      and not private.has_rule(p.id)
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

create function private.write_rule(pid uuid, p_mode text, p_people uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.post_rules where post_id = pid;
  if p_mode is null or p_mode = 'everyone' then return; end if;
  if p_mode not in ('only', 'except') then raise exception 'Pick who can see this.'; end if;
  if coalesce(cardinality(p_people), 0) = 0 then raise exception 'Pick at least one person.'; end if;
  if exists (select 1 from public.catalogs c join public.posts p on p.catalog_id = c.id
    where p.id = pid and c.kind = 'pass') then
    raise exception 'Everyone in a pass sees its photos.';
  end if;
  insert into public.post_rules (post_id, mode) values (pid, p_mode);
  -- Anyone who isn't a friend (any more) is skipped, unless they share the catalog.
  insert into public.post_rule_people (post_id, user_id)
  select pid, person from (select distinct unnest(p_people) as person) x
  where private.are_friends(auth.uid(), person) or exists (
    select 1 from public.posts p
    left join public.catalogs c on c.id = p.catalog_id
    left join public.catalog_members m on m.catalog_id = p.catalog_id and m.user_id = person
    where p.id = pid and (c.user_id = person or m.status = 'joined'));
  if not exists (select 1 from public.post_rule_people where post_id = pid) then
    raise exception 'Pick at least one of your friends.';
  end if;
end $$;

-- The two new arguments have defaults, so older versions of the app keep working.
drop function public.create_post(text, uuid, jsonb, text[], timestamptz);
create function public.create_post(
  p_caption text, p_catalog_id uuid, p_media jsonb, p_options text[],
  p_created_at timestamptz default null, -- set when importing older posts
  p_audience text default 'everyone', p_people uuid[] default null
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

  if coalesce(p_audience, 'everyone') <> 'everyone' then
    perform public.set_audience(new_id, p_audience, p_people);
  end if;
  return new_id;
end $$;

create function public.set_audience(p_post uuid, p_audience text, p_people uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.owns_post(p_post) then raise exception 'That isn''t your post.'; end if;
  perform private.write_rule(p_post, p_audience, p_people);
  -- Someone who can no longer see it shouldn't be told about it.
  delete from public.notifications n
  where n.post_id = p_post and n.user_id <> auth.uid() and not private.rule_allows(p_post, n.user_id);
end $$;

-- Notifications wait until the whole post is saved, so they can follow its rule.
create or replace function private.notify_post() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.created_at < now() - interval '5 minutes'
    or not exists (select 1 from public.posts where id = new.id) then return null; end if;

  insert into public.notifications (user_id, actor_id, kind, post_id, catalog_id)
  select people.id, new.user_id, 'catalog_post',
    case when private.catalog_is_sealed(new.catalog_id) then null else new.id end, new.catalog_id
  from (select user_id as id from public.catalog_members
          where catalog_id = new.catalog_id and status = 'joined'
        union select user_id from public.catalogs where id = new.catalog_id) people
  join public.account_settings s on s.user_id = people.id and s.notify_posts
  where people.id <> new.user_id and private.can_share_space(people.id, new.user_id)
    and private.rule_allows(new.id, people.id);

  if not private.catalog_is_private(new.catalog_id)
    and not private.catalog_is_sealed(new.catalog_id) then
    insert into public.notifications (user_id, actor_id, kind, post_id)
    select f.id, new.user_id, 'post', new.id
    from (select case when requester_id = new.user_id then addressee_id else requester_id end as id
          from public.connections
          where status = 'accepted' and new.user_id in (requester_id, addressee_id)) f
    join public.account_settings s on s.user_id = f.id and s.notify_posts
    where private.rule_allows(new.id, f.id)
      and not exists (select 1 from public.notifications n
        where n.post_id = new.id and n.user_id = f.id);
  end if;
  return null;
end $$;
drop trigger notify_post on public.posts;
create constraint trigger notify_post after insert on public.posts
  deferrable initially deferred for each row execute function private.notify_post();

revoke all on all functions in schema private from public;
revoke execute on function private.write_rule(uuid, text, uuid[]) from authenticated;
grant execute on function private.rule_allows(uuid, uuid), private.has_rule(uuid) to authenticated;
revoke all on function public.create_post(text, uuid, jsonb, text[], timestamptz, text, uuid[]),
  public.set_audience(uuid, text, uuid[]) from public, anon;
grant execute on function public.create_post(text, uuid, jsonb, text[], timestamptz, text, uuid[]),
  public.set_audience(uuid, text, uuid[]) to authenticated;

commit;
