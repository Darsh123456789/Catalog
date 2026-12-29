create schema realtime; grant usage on schema realtime to anon,authenticated;
create table realtime.messages(id serial, topic text, extension text default 'broadcast', event text, payload jsonb, private bool, at timestamptz default clock_timestamp()); alter table realtime.messages enable row level security;
grant select,insert on realtime.messages to authenticated; grant usage on all sequences in schema realtime to authenticated;
create function realtime.topic() returns text language sql stable as $$select nullif(current_setting('realtime.topic',true),'')$$;
create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as $$insert into realtime.messages(topic,event,payload,private) values($3,$2,$1,$4)$$;
create schema net; create table net.log(url text, body jsonb);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$insert into net.log values($1,$2); select 1::bigint$$;
