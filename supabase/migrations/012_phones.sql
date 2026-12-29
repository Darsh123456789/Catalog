-- 012: notifications and ringing calls for the iPhone and Android apps. The website's own
-- notifications keep working exactly as they do now.
-- Paste all of this into the Supabase SQL Editor and press Run. Running it twice is fine.
begin;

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

create or replace function public.start_call(p_booth uuid, p_video boolean default false) returns uuid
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
  insert into public.calls (booth_id, caller_id, callee_id, video)
  values (p_booth, auth.uid(), other, coalesce(p_video, false))
  returning id into cid;
  perform private.tell(other, 'ring', jsonb_build_object('id', cid, 'booth_id', p_booth));
  if exists (select 1 from public.account_settings where user_id = other and push_calls) then
    perform private.push(other, jsonb_build_object('kind', 'call', 'id', cid, 'video', coalesce(p_video, false),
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

commit;
