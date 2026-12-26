-- Daily streaks and Pass the Camera. Run after 002_catalogs_notifications.sql.
-- Runs as one transaction: if anything fails, nothing changes.
begin;

-- Streaks ----------------------------------------------------------------------

alter table public.account_settings
  add column streak_target smallint not null default 3 check (streak_target in (1, 3, 5)),
  add column time_zone text not null default 'UTC' check (char_length(time_zone) <= 64);
grant update (streak_target, time_zone) on public.account_settings to authenticated;

create table public.streak_days (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  posts smallint not null default 0,
  target smallint not null,
  primary key (user_id, day)
);
alter table public.streak_days enable row level security;
revoke all on public.streak_days from anon, authenticated; -- read through get_streak

-- Today where this person is. An unknown time zone must never stop them posting.
create function private.local_day(uid uuid) returns date
language plpgsql stable security definer set search_path = '' as $$
begin
  return (now() at time zone (select time_zone from public.account_settings where user_id = uid))::date;
exception when others then
  return (now() at time zone 'UTC')::date;
end $$;

create function private.count_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  today date;
begin
  if tg_op = 'INSERT' then
    if new.created_at < now() - interval '5 minutes' then return null; end if; -- imported
    insert into public.streak_days (user_id, day, posts, target)
    select new.user_id, coalesce(private.local_day(new.user_id), current_date), 1, s.streak_target
    from public.account_settings s where s.user_id = new.user_id
    on conflict (user_id, day) do update set posts = public.streak_days.posts + 1;
  elsif old.created_at > now() - interval '1 day' then
    -- Posting and deleting the same thing shouldn't build a streak.
    today := private.local_day(old.user_id);
    update public.streak_days set posts = greatest(posts - 1, 0)
    where user_id = old.user_id and day = today
      and old.created_at >= (today::timestamp at time zone coalesce((select time_zone
        from public.account_settings where user_id = old.user_id), 'UTC'));
  end if;
  return null;
exception when invalid_parameter_value then
  return null;
end $$;
create trigger count_post after insert or delete on public.posts
  for each row execute function private.count_post();

-- A new target applies from today; finished days keep the target they had.
create function private.retarget_today() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.streak_days set target = new.streak_target
  where user_id = new.user_id and day = private.local_day(new.user_id);
  return null;
end $$;
create trigger retarget_today after update of streak_target on public.account_settings
  for each row execute function private.retarget_today();

-- Your streak or a friend's. It stays alive until the end of the next day.
create function public.get_streak(person uuid) returns table (days int, today int, target int)
language sql stable security definer set search_path = '' as $$
  with me as (
    select s.streak_target, coalesce(private.local_day(person), current_date) as today
    from public.account_settings s
    where s.user_id = person and (person = auth.uid() or private.is_friend(person))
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

-- Pass the Camera ----------------------------------------------------------------
-- A pass is a private catalog of its own kind. People join by taking their turn,
-- so nobody sees the photos before adding one.

alter table public.catalogs add column kind text not null default 'catalog'
  check (kind in ('catalog', 'pass'));
revoke insert on public.catalogs from anon, authenticated;
grant insert (id, user_id, title, description, is_private, opens_at) on public.catalogs to authenticated;

create table public.passes (
  catalog_id uuid primary key references public.catalogs(id) on delete cascade,
  holder_id uuid references public.profiles(id) on delete set null,
  last_id uuid references public.profiles(id) on delete set null, -- who passed it
  due_at timestamptz not null,
  finished boolean not null default false
);
create index passes_holder on public.passes (holder_id);
alter table public.passes enable row level security;
revoke all on public.passes from anon, authenticated;
grant select on public.passes to authenticated;
create policy "See passes you are part of" on public.passes for select to authenticated
  using (holder_id = auth.uid() or private.in_catalog(catalog_id) or private.is_invited(catalog_id));

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('request', 'accepted', 'post', 'like', 'comment', 'invite', 'joined',
    'catalog_post', 'opened', 'turn', 'turn_missed', 'turn_declined'));

create function private.is_plain_catalog(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.catalogs where id = cid and kind = 'catalog')
$$;

-- Ordinary posting and inviting can't be used to jump into a pass.
drop policy "Users can create their own posts" on public.posts;
create policy "Users can create their own posts" on public.posts for insert to authenticated
  with check (user_id = auth.uid() and (catalog_id is null
    or (private.in_catalog(catalog_id) and private.is_plain_catalog(catalog_id))));

create or replace function private.guard_post_catalog() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.catalog_id is distinct from old.catalog_id and pg_trigger_depth() = 1 then
    if new.catalog_id is not null and not (private.in_catalog(new.catalog_id)
      and private.is_plain_catalog(new.catalog_id)) then
      raise exception 'You can only add posts to catalogs you belong to.' using errcode = '42501';
    end if;
    if old.catalog_id is not null and exists (select 1 from public.passes
      where catalog_id = old.catalog_id) then
      raise exception 'Photos in a pass stay in it.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create or replace function private.can_invite(cid uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.owns_catalog(cid) and private.is_plain_catalog(cid) and private.is_friend(person)
    and not exists (select 1 from public.catalog_members m
      where m.catalog_id = cid and not private.can_share_space(m.user_id, person))
$$;

-- Hands the camera from the caller to a friend.
create function private.hand_camera(cid uuid, next_person uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if next_person is null or not private.is_friend(next_person) then
    raise exception 'Pick one of your friends.';
  end if;
  if exists (select 1 from (select user_id from public.catalog_members where catalog_id = cid
      union select user_id from public.catalogs where id = cid) m
    where not private.can_share_space(m.user_id, next_person)) then
    raise exception 'That friend can''t join this one. Pick someone else.';
  end if;
  update public.passes set holder_id = next_person, last_id = auth.uid(),
    due_at = now() + interval '24 hours' where catalog_id = cid;
  insert into public.catalog_members (catalog_id, user_id) values (cid, next_person)
    on conflict do nothing;
  delete from public.notifications
    where catalog_id = cid and kind in ('turn', 'turn_missed', 'turn_declined');
  insert into public.notifications (user_id, actor_id, kind, catalog_id, created_at) values
    (next_person, auth.uid(), 'turn', cid, now()),
    (auth.uid(), next_person, 'turn_missed', cid, now() + interval '24 hours'); -- shown only if it comes to that
end $$;

create function private.add_turn(cid uuid, p_caption text, p_photo jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_photo is null or split_part(p_photo->>'path', '/', 1) <> auth.uid()::text then
    raise exception 'Add a photo first.';
  end if;
  perform public.create_post(p_caption, cid, jsonb_build_array(p_photo), null);
end $$;

create function public.start_pass(p_title text, p_caption text, p_photo jsonb, p_next uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  cid uuid := gen_random_uuid();
begin
  if not private.has_settings(auth.uid()) then raise exception 'Finish setting up first.'; end if;
  insert into public.catalogs (id, user_id, title, is_private, kind)
  values (cid, auth.uid(), left(coalesce(nullif(btrim(p_title), ''), 'Pass the Camera'), 80), true, 'pass');
  insert into public.passes (catalog_id, due_at) values (cid, now());
  perform private.add_turn(cid, p_caption, p_photo);
  perform private.hand_camera(cid, p_next);
  return cid;
end $$;

-- Adds your photo, then passes the camera on, or finishes when p_next is null.
create function public.take_turn(p_pass uuid, p_caption text, p_photo jsonb, p_next uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  current public.passes;
begin
  select * into current from public.passes where catalog_id = p_pass for update;
  if current.holder_id is distinct from auth.uid() or current.finished or current.due_at <= now() then
    raise exception 'It''s not your turn any more.';
  end if;
  insert into public.catalog_members (catalog_id, user_id, status)
  select p_pass, auth.uid(), 'joined' where not private.owns_catalog(p_pass)
    on conflict (catalog_id, user_id) do update set status = 'joined';
  perform private.add_turn(p_pass, p_caption, p_photo);
  if p_next is null then
    update public.passes set holder_id = null, last_id = auth.uid(), finished = true
      where catalog_id = p_pass;
    delete from public.notifications where catalog_id = p_pass and kind in ('turn', 'turn_missed');
  else
    perform private.hand_camera(p_pass, p_next);
  end if;
end $$;

create function public.decline_turn(p_pass uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  current public.passes;
begin
  select * into current from public.passes where catalog_id = p_pass for update;
  if current.holder_id is distinct from auth.uid() or current.finished then return; end if;
  update public.passes set holder_id = null where catalog_id = p_pass;
  delete from public.catalog_members
    where catalog_id = p_pass and user_id = auth.uid() and status = 'invited';
  delete from public.notifications where catalog_id = p_pass and kind in ('turn', 'turn_missed');
  if current.last_id is not null then
    insert into public.notifications (user_id, actor_id, kind, catalog_id)
    values (current.last_id, auth.uid(), 'turn_declined', p_pass);
  end if;
end $$;

-- When a turn is missed or declined, whoever passed the camera decides what's next.
create function public.repass(p_pass uuid, p_next uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  current public.passes;
begin
  select * into current from public.passes where catalog_id = p_pass for update;
  if current.last_id is distinct from auth.uid() or current.finished
    or (current.holder_id is not null and current.due_at > now()) then
    raise exception 'The camera isn''t yours to pass right now.';
  end if;
  delete from public.catalog_members
    where catalog_id = p_pass and user_id = current.holder_id and status = 'invited';
  if p_next is null then
    update public.passes set holder_id = null, finished = true where catalog_id = p_pass;
    delete from public.notifications
      where catalog_id = p_pass and kind in ('turn', 'turn_missed', 'turn_declined');
  else
    perform private.hand_camera(p_pass, p_next);
  end if;
end $$;

-- Passes send their own notifications instead of invitations.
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
  if cat.kind <> 'catalog' then return null; end if;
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

-- A pass is joined by taking a turn, never by accepting an invitation.
drop policy "Join when invited" on public.catalog_members;
create policy "Join when invited" on public.catalog_members for update to authenticated
  using (user_id = auth.uid() and status = 'invited' and private.is_plain_catalog(catalog_id))
  with check (user_id = auth.uid() and status = 'joined');

create function private.drop_camera_on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.passes set holder_id = null
  where (holder_id = new.blocker_id and last_id = new.blocked_id)
     or (holder_id = new.blocked_id and last_id = new.blocker_id);
  return null;
end $$;
create trigger drop_camera_on_block after insert on public.blocks
  for each row execute function private.drop_camera_on_block();

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;
-- These two trust their caller, so only the functions above may use them.
revoke execute on function private.hand_camera(uuid, uuid) from authenticated;
revoke execute on function private.add_turn(uuid, text, jsonb) from authenticated;
revoke all on function public.get_streak(uuid), public.start_pass(text, text, jsonb, uuid),
  public.take_turn(uuid, text, jsonb, uuid), public.decline_turn(uuid),
  public.repass(uuid, uuid) from public, anon;
grant execute on function public.get_streak(uuid), public.start_pass(text, text, jsonb, uuid),
  public.take_turn(uuid, text, jsonb, uuid), public.decline_turn(uuid),
  public.repass(uuid, uuid) to authenticated;

commit;
