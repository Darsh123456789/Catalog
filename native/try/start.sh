#!/bin/bash
# A whole Catalogs with made-up people on this computer, for the simulated phones to open.
# It changes a few of the site's files, so run it in a copy, and never commit after it.
# Needs Node 24 and PostgreSQL 16 or newer (Ubuntu: apt-get install -y postgresql).
# When it's done, http://localhost:3120 opens signed in as "Darsh Patel". Other people log in
# with b@x.x (Maya) or c@x.x (Theo). The password is always: correct horse
set -e
cd "$(dirname "$0")"
here=$PWD; site=$here/../..; data=$(mktemp -d)
export LC_ALL=$(locale -a | grep -im1 -E "^(en_US|C)\.utf-?8")
# PostgreSQL won't run as root, so borrow its own user when that's who this is.
as=; if [ "$(id -u)" = 0 ]; then as="su postgres -c"; chown postgres "$data"; else as="bash -c"; fi
command -v initdb >/dev/null || PATH=$(ls -d /usr/lib/postgresql/*/bin | tail -1):$PATH
$as "$(command -v initdb) -D $data -U me -A trust" >/dev/null
$as "$(command -v pg_ctl) -D $data -o '-p 5599 -k /tmp' -l $data/log -w start" >/dev/null
P="psql -qAt -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 5599 -U me"
$P -d postgres -c "create database cat"
for f in live; do $P -d cat -f sql/$f.sql; done
$P -d cat -c "create function storage.foldername(name text) returns text[] language sql as 'select string_to_array(name,''/'')'"
m=$site/supabase/migrations
for n in 001 002 003 004 005; do $P -d cat -f $m/$n*.sql; done
$P -d cat -f sql/rt.sql -f $m/006*.sql -f sql/pre7.sql -f $m/007*.sql -f sql/pre8.sql
for f in $m/008*.sql $m/009*.sql $m/01*.sql; do $P -d cat -f $f; done
$P -d cat -f sql/people.sql -f sql/feed.sql -f sql/more.sql
npm i --no-save --prefix /tmp/backend pg ws >/dev/null
export NODE_PATH=/tmp/backend/node_modules
node backend.js >/tmp/backend.log 2>&1 &
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy TZ=UTC
cd "$site"
npm ci >/dev/null
# Phones only keep "secure" cookies over https, which a test computer doesn't have.
sed -i.bak 's/secure: .*/secure: false,/' utils/supabase/cookies.ts
mkdir -p app/api/in && cp "$here/in.ts" app/api/in/route.ts
sed -i.bak 's#  let supabaseResponse = NextResponse.next({#  if (request.nextUrl.pathname === "/login" \&\& !request.cookies.size \&\& !request.nextUrl.search) return NextResponse.redirect(new URL("/api/in", request.url));\n&#' proxy.ts
npm run build
nohup node node_modules/next/dist/bin/next start -p 3120 >/tmp/site.log 2>&1 &
for _ in $(seq 40); do curl -s -o /dev/null localhost:3120/login && break; sleep 1; done
curl -s -o /dev/null -w "signed in: %{http_code} %{redirect_url}\n" localhost:3120/api/in
