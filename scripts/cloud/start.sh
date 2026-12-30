#!/bin/bash
# start.sh [dev|prod]: starts or restarts the API (:8080) and web (:3000).
# Starts the system Postgres unless one already answers on localhost.
# Migrates the database and seeds it when empty. Logs: /tmp/ploutizo-{api,web,seed}.log
# With SEED_DUMP set, an empty database is restored from that pg_dump file when
# the Clerk household it names still exists, and a fresh seed is dumped to it.
set -e
cd "$(dirname "$0")/../.."
export NODE_USE_ENV_PROXY=1 NODE_OPTIONS="--import $PWD/scripts/cloud/neon-local.mjs"
export DATABASE_URL=postgresql://ploutizo:ploutizo@localhost:5432/ploutizo

run() {
  setsid "${@:2}" >"/tmp/ploutizo-$1.log" 2>&1 </dev/null &
  echo $! >"/tmp/ploutizo-$1.pid"
}
stop() {
  if [ -f "/tmp/ploutizo-$1.pid" ]; then
    kill -- "-$(cat "/tmp/ploutizo-$1.pid")" 2>/dev/null || true
  fi
}

stop api
stop web
for port in 8080 3000; do
  timeout 10 bash -c "while (: </dev/tcp/localhost/$port) 2>/dev/null; do sleep .2; done" ||
    { echo "port $port is in use by something start.sh didn't start; stop it first"; exit 1; }
done
# The production build needs no database, so it runs while the database is set up.
if [ "$1" = prod ]; then
  pnpm turbo build --filter=web >/tmp/ploutizo-build.log 2>&1 &
  build=$!
fi
pg_isready -qh 127.0.0.1 || service postgresql start
until pg_isready -qh 127.0.0.1; do sleep .3; done

# The dump holds Clerk user and household ids; Clerk must still have them all.
dump_matches_clerk() {
  local secret org ids members id
  secret=$(sed -n 's/^CLERK_SECRET_KEY=//p' apps/api/.env)
  read -r org ids < <(psql "$DATABASE_URL" -tAc "select m.org_id || ' ' || string_agg(u.external_id, ' ')
    from org_members m join users u on u.id = m.user_id group by m.org_id limit 1")
  [ -n "$org" ] || return 1
  members=$(curl -sf -H "Authorization: Bearer $secret" \
    "https://api.clerk.com/v1/organizations/$org/memberships?limit=100" |
    jq -r '.data[].public_user_data.user_id') || return 1
  for id in $ids; do grep -qx "$id" <<<"$members" || return 1; done
}
if [ -s "${SEED_DUMP:-}" ] && [ -z "$(psql "$DATABASE_URL" -tAc "select to_regclass('accounts')")" ]; then
  psql -q -v ON_ERROR_STOP=1 -f "$SEED_DUMP" "$DATABASE_URL" >/dev/null
  if dump_matches_clerk; then
    echo "restored the seed from $SEED_DUMP"
  else
    echo "$SEED_DUMP names Clerk users or a household that no longer exist; seeding"
    psql -q "$DATABASE_URL" -c 'drop schema public cascade' -c 'drop schema if exists drizzle cascade' -c 'create schema public'
  fi
fi
pnpm db:migrate

# The servers start while the seed runs; the web app needs no database to boot.
run api pnpm --filter api dev
if [ "$1" = prod ]; then
  wait "$build" || { tail -40 /tmp/ploutizo-build.log; exit 1; }
  PORT=3000 run web node --env-file=apps/web/.env apps/web/.output/server/index.mjs
else
  run web pnpm --filter web dev
fi

if [ "$(psql "$DATABASE_URL" -tAc 'select count(*) from accounts')" = 0 ]; then
  pnpm --filter api seed:cloud-environments >/tmp/ploutizo-seed.log 2>&1 ||
    { tail -20 /tmp/ploutizo-seed.log; exit 1; }
  if [ -n "${SEED_DUMP:-}" ]; then
    pg_dump --no-owner --no-privileges -f "$SEED_DUMP" "$DATABASE_URL"
  fi
fi

for path in 8080/health 3000/sign-in; do
  timeout 90 bash -c "until curl -sfo /dev/null localhost:$path; do sleep .5; done" ||
    { echo "not responding: $path"; exit 1; }
  echo "up: $path"
done
