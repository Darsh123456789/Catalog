-- Missing Pages, the monthly issue, friendship pages and polls that resolve.
-- Run after 004_audience.sql. Runs as one transaction: if anything fails, nothing changes.
begin;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('request', 'accepted', 'post', 'like', 'comment', 'invite', 'joined',
    'catalog_post', 'opened', 'turn', 'turn_missed', 'turn_declined', 'page', 'issue', 'resolved'));

create function private.this_month(uid uuid) returns date
language sql stable security definer set search_path = '' as $$
  select date_trunc('month', private.local_day(uid))::date
$$;

-- Missing Pages ------------------------------------------------------------------
-- Each month everyone has 12 pages that only their friends can fill. A page stays
-- sealed until its owner fills one for somebody else, or the month ends.

create table public.missing_pages (
  id uuid primary key default gen_random_uuid(),
  about_id uuid not null references public.profiles(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  month date not null,
  path text not null unique,
  width int not null,
  height int not null,
  caption text check (char_length(caption) <= 500),
  created_at timestamptz not null default now(),
  opened_at timestamptz,
  shared boolean not null default false, -- the person it's about let their friends see it
  check (about_id <> author_id)
);
create index missing_pages_about on public.missing_pages (about_id, month);
create index missing_pages_author on public.missing_pages (author_id);
-- No direct access: a sealed page mustn't give away its caption or photo.
alter table public.missing_pages enable row level security;
revoke all on public.missing_pages from anon, authenticated;

create function private.page_is_open(p public.missing_pages) returns boolean
language sql stable security definer set search_path = '' as $$
  select p.opened_at is not null or p.month < private.this_month(p.about_id)
$$;

create function private.can_see_page(p public.missing_pages) returns boolean
language sql stable security definer set search_path = '' as $$
  select p.author_id = auth.uid() or (private.page_is_open(p) and (p.about_id = auth.uid()
    or (p.shared and private.is_friend(p.about_id))))
$$;

create function public.fill_page(p_about uuid, p_photo jsonb, p_caption text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  this_month date := private.this_month(p_about);
begin
  if not private.is_friend(p_about) then raise exception 'You can only fill pages for friends.'; end if;
  if p_photo is null or split_part(p_photo->>'path', '/', 1) <> auth.uid()::text then
    raise exception 'Add a photo first.';
  end if;
  -- One at a time per person, so two friends can't both take the last page.
  perform pg_advisory_xact_lock(hashtextextended(p_about::text, 0));
  if (select count(*) from public.missing_pages
      where about_id = p_about and month = this_month) >= 12 then
    raise exception 'All 12 pages are filled this month.';
  end if;
  if (select count(*) from public.missing_pages
      where about_id = p_about and month = this_month and author_id = auth.uid()) >= 4 then
    raise exception 'You''ve filled 4 pages for them this month. Leave some for others.';
  end if;
  insert into public.missing_pages (about_id, author_id, month, path, width, height, caption)
  values (p_about, auth.uid(), this_month, p_photo->>'path', (p_photo->>'width')::int,
    (p_photo->>'height')::int, nullif(btrim(p_caption), ''));
  insert into public.notifications (user_id, actor_id, kind) values (p_about, auth.uid(), 'page');
end $$;

-- Pages you've filled for others, less the ones you've already opened with them.
create function public.page_credits() returns int
language sql stable security definer set search_path = '' as $$
  select greatest(0,
    (select count(*) from public.missing_pages where author_id = auth.uid())
    - (select count(*) from public.missing_pages
        where about_id = auth.uid() and opened_at is not null))::int
$$;

create function public.open_page(p_page uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 1));
  if public.page_credits() < 1 then
    raise exception 'Fill a page for a friend to open one of yours.';
  end if;
  update public.missing_pages set opened_at = now()
  where id = p_page and about_id = auth.uid() and opened_at is null
    and month = private.this_month(auth.uid());
end $$;

create function public.share_page(p_page uuid, p_shared boolean) returns void
language sql security definer set search_path = '' as $$
  update public.missing_pages p set shared = p_shared
  where p.id = p_page and p.about_id = auth.uid() and private.page_is_open(p)
$$;

-- Either of the two people can take a page away. Returns the photo to clean up.
create function public.remove_page(p_page uuid) returns text
language sql security definer set search_path = '' as $$
  delete from public.missing_pages where id = p_page and auth.uid() in (about_id, author_id)
  returning path
$$;

create function public.get_pages(p_person uuid, p_month date default null) returns table (
  id uuid, author_id uuid, created_at timestamptz, is_open boolean, shared boolean,
  path text, width int, height int, caption text
) language sql stable security definer set search_path = '' as $$
  select p.id, p.author_id, p.created_at, private.page_is_open(p), p.shared,
    case when private.can_see_page(p) then p.path end,
    case when private.can_see_page(p) then p.width end,
    case when private.can_see_page(p) then p.height end,
    case when private.can_see_page(p) then p.caption end
  from public.missing_pages p
  where p.about_id = p_person and p.month = coalesce(p_month, private.this_month(p_person))
    and (p.about_id = auth.uid() or private.can_see_page(p))
  order by p.created_at
$$;

-- How many pages are filled this month, for you and your friends.
create function public.pages_filled(p_people uuid[]) returns table (person uuid, filled int, mine int)
language sql stable security definer set search_path = '' as $$
  select x.person, count(p.id)::int, (count(p.id) filter (where p.author_id = auth.uid()))::int
  from (select distinct unnest(p_people) as person) x
  left join public.missing_pages p
    on p.about_id = x.person and p.month = private.this_month(x.person)
  where x.person = auth.uid() or private.is_friend(x.person)
  group by x.person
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
  or exists (select 1 from public.missing_pages g
    where g.path = media_path and private.can_see_page(g))
$$;

create function private.clear_pages_on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.missing_pages
  where (about_id = new.blocker_id and author_id = new.blocked_id)
     or (about_id = new.blocked_id and author_id = new.blocker_id);
  return null;
end $$;
create trigger clear_pages_on_block after insert on public.blocks
  for each row execute function private.clear_pages_on_block();

-- The monthly issue ----------------------------------------------------------------
-- Your own month, worked out when you look. Only you can see it.

create function public.get_issue(p_month date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (
    select auth.uid() as id, coalesce((select time_zone from public.account_settings
      where user_id = auth.uid()), 'UTC') as zone
  ), span as (
    select date_trunc('month', p_month)::timestamp at time zone zone as start_at,
      (date_trunc('month', p_month) + interval '1 month')::timestamp at time zone zone as end_at
    from me
  ), mine as (
    select p.* from public.posts p, span
    where p.user_id = auth.uid() and p.created_at >= start_at and p.created_at < end_at
  ), nods as (
    select l.post_id, l.user_id from public.likes l join mine on mine.id = l.post_id
    where l.user_id <> auth.uid()
  ), notes as (
    select c.post_id, c.user_id from public.comments c join mine on mine.id = c.post_id
    where c.user_id <> auth.uid()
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

-- Your first card of a month books its issue for 9 am on the 1st of the next.
create function private.book_issue() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  due timestamptz;
begin
  if new.created_at < now() - interval '5 minutes' then return null; end if;
  select ((private.this_month(new.user_id) + interval '1 month 9 hours') at time zone time_zone)
    into due from public.account_settings where user_id = new.user_id;
  if due is not null and not exists (select 1 from public.notifications
    where user_id = new.user_id and kind = 'issue' and created_at = due) then
    insert into public.notifications (user_id, kind, created_at) values (new.user_id, 'issue', due);
  end if;
  return null;
exception when invalid_parameter_value then
  return null; -- an unknown time zone must never stop someone posting
end $$;
create trigger book_issue after insert on public.posts
  for each row execute function private.book_issue();

-- Friendship pages -----------------------------------------------------------------
-- A private shared page where anyone inside can invite their own friends.

alter table public.catalogs drop constraint catalogs_kind_check;
alter table public.catalogs add constraint catalogs_kind_check
  check (kind in ('catalog', 'pass', 'friendship'));

-- "Plain" means people post and join in the ordinary way, unlike a pass.
create or replace function private.is_plain_catalog(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.catalogs where id = cid and kind in ('catalog', 'friendship'))
$$;

create or replace function private.can_invite(cid uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_friend(person)
    and exists (select 1 from public.catalogs c where c.id = cid and c.user_id <> person
      and ((c.kind = 'catalog' and c.user_id = auth.uid())
        or (c.kind = 'friendship' and private.in_catalog(cid)))
      and private.can_share_space(c.user_id, person))
    and not exists (select 1 from public.catalog_members m
      where m.catalog_id = cid and not private.can_share_space(m.user_id, person))
$$;

create function public.start_friendship(p_title text, p_people uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  cid uuid := gen_random_uuid();
  person uuid;
begin
  if not private.has_settings(auth.uid()) then raise exception 'Finish setting up first.'; end if;
  if coalesce(cardinality(p_people), 0) = 0 then raise exception 'Pick at least one friend.'; end if;
  if coalesce(btrim(p_title), '') = '' then raise exception 'Give the page a name.'; end if;
  insert into public.catalogs (id, user_id, title, is_private, kind)
  values (cid, auth.uid(), left(btrim(p_title), 80), true, 'friendship');
  foreach person in array p_people loop
    if private.can_invite(cid, person) then
      insert into public.catalog_members (catalog_id, user_id) values (cid, person)
      on conflict do nothing;
    end if;
  end loop;
  if not exists (select 1 from public.catalog_members where catalog_id = cid) then
    raise exception 'Those friends can''t join this page.';
  end if;
  return cid;
end $$;

create or replace function private.notify_member() returns trigger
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
  if cat.kind = 'pass' then return null; end if; -- passes send their own
  if tg_op = 'INSERT' then
    insert into public.notifications (user_id, actor_id, kind, catalog_id)
    values (new.user_id, coalesce(auth.uid(), cat.user_id), 'invite', cat.id);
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

-- Polls that resolve ---------------------------------------------------------------

create table public.predictions (
  post_id uuid primary key references public.posts(id) on delete cascade,
  answer_id uuid references public.poll_options(id) on delete cascade,
  resolved_at timestamptz
);
alter table public.predictions enable row level security;
revoke all on public.predictions from anon, authenticated;
grant select on public.predictions to authenticated;
create policy "See predictions on cards you can see" on public.predictions for select to authenticated
  using (private.can_see_post(post_id));

create function public.create_prediction(
  p_caption text, p_catalog_id uuid, p_options text[], p_audience text, p_people uuid[]
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  new_id uuid;
begin
  if coalesce(cardinality(p_options), 0) < 2 then raise exception 'Give it at least two choices.'; end if;
  new_id := public.create_post(p_caption, p_catalog_id, null, p_options, null, p_audience, p_people);
  perform private.add_prediction(new_id);
  return new_id;
end $$;

create function private.add_prediction(pid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Only straight after posting: nobody should vote and then find it was a prediction.
  if not private.owns_post(pid) or exists (select 1 from public.poll_votes where post_id = pid) then
    raise exception 'That can''t become a prediction.';
  end if;
  insert into public.predictions (post_id) values (pid);
end $$;

create function public.resolve_prediction(p_post uuid, p_option uuid) returns void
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
  from public.poll_votes v where v.post_id = p_post and v.user_id <> auth.uid();
end $$;

create function private.guard_settled_votes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if pg_trigger_depth() = 1 and exists (select 1 from public.predictions
    where post_id = coalesce(new.post_id, old.post_id) and answer_id is not null) then
    raise exception 'This one is settled, so votes are closed.';
  end if;
  return coalesce(new, old);
end $$;
create trigger guard_settled_votes before insert or update or delete on public.poll_votes
  for each row execute function private.guard_settled_votes();

-- How often you or a friend called it. Your own predictions don't count.
create function public.guess_score(person uuid) returns table (correct int, total int)
language sql stable security definer set search_path = '' as $$
  select (count(*) filter (where v.option_id = r.answer_id))::int, count(*)::int
  from public.poll_votes v
  join public.predictions r on r.post_id = v.post_id and r.answer_id is not null
  join public.posts p on p.id = v.post_id and p.user_id <> v.user_id
  where v.user_id = person and (person = auth.uid() or private.is_friend(person))
$$;

-- Permissions ----------------------------------------------------------------------

do $$ -- new private helpers start out callable by everyone, like any function
declare f regprocedure;
begin
  foreach f in array array[
    'private.this_month(uuid)', 'private.page_is_open(public.missing_pages)',
    'private.can_see_page(public.missing_pages)', 'private.clear_pages_on_block()',
    'private.book_issue()', 'private.add_prediction(uuid)', 'private.guard_settled_votes()'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public', f);
  end loop;
  foreach f in array array[
    'public.fill_page(uuid, jsonb, text)', 'public.page_credits()', 'public.open_page(uuid)',
    'public.share_page(uuid, boolean)', 'public.remove_page(uuid)', 'public.get_pages(uuid, date)',
    'public.pages_filled(uuid[])', 'public.get_issue(date)',
    'public.start_friendship(text, uuid[])',
    'public.create_prediction(text, uuid, text[], text, uuid[])',
    'public.resolve_prediction(uuid, uuid)', 'public.guess_score(uuid)'
  ]::regprocedure[] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
grant execute on function private.add_prediction(uuid) to authenticated;

commit;
