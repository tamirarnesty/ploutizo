#!/bin/bash
# start.sh [dev|prod|evidence]: starts or restarts the API (:8080) and web (:3000).
# dev runs both from source and reloads. prod builds both and runs the builds.
# evidence is prod on a database of its own, new each time: seeded, or filled from a dump given
# as the second argument.
# Starts the system Postgres unless one already answers on localhost.
# Migrates the database and seeds it when empty. Logs: /tmp/ploutizo-{api,web,seed}.log
set -e
cd "$(dirname "$0")/../.."
export NODE_USE_ENV_PROXY=1 NODE_OPTIONS="--import $PWD/scripts/cloud/neon-local.mjs"
server=postgresql://ploutizo:ploutizo@localhost:5432
mode=${1:-dev}
database=ploutizo
if [ "$mode" = evidence ]; then
  mode=prod
  database=ploutizo_evidence
fi
export DATABASE_URL=$server/$database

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
# The build needs no database, so it runs while the database is set up and seeded.
if [ "$mode" = prod ]; then
  pnpm turbo build --filter=api --filter=web >/tmp/ploutizo-build.log 2>&1 &
  build=$!
  # A failed migration or seed must not leave the build writing its output.
  trap 'kill "$build" 2>/dev/null || true' EXIT
fi
pg_isready -qh 127.0.0.1 || service postgresql start
until pg_isready -qh 127.0.0.1; do sleep .3; done
if [ "$database" = ploutizo_evidence ]; then
  psql "$server/postgres" -qv ON_ERROR_STOP=1 \
    -c "set client_min_messages = warning" \
    -c "drop database if exists $database with (force)" \
    -c "create database $database"
  if [ -n "$2" ]; then
    psql "$DATABASE_URL" -qv ON_ERROR_STOP=1 -f "$2" >/dev/null
  fi
fi
pnpm db:migrate

# The dev servers boot while the seed runs; it starts an API of its own.
if [ "$mode" != prod ]; then
  run api pnpm --filter api dev
  run web pnpm --filter web dev
fi
if [ "$(psql "$DATABASE_URL" -tAc 'select count(*) from accounts')" = 0 ]; then
  SEED_DATABASE_URL=$DATABASE_URL pnpm --filter api seed:cloud-environments >/tmp/ploutizo-seed.log 2>&1 ||
    { tail -20 /tmp/ploutizo-seed.log; exit 1; }
fi
if [ "$mode" = prod ]; then
  wait "$build" || { tail -40 /tmp/ploutizo-build.log; exit 1; }
  # The start command reads no .env, so node reads it, as in development, and passes it on.
  run api node --env-file=apps/api/.env \
    -e 'child_process.spawnSync("pnpm", ["--filter", "api", "start"], { stdio: "inherit" })'
  PORT=3000 run web node --env-file=apps/web/.env apps/web/.output/server/index.mjs
fi

for target in api:8080/health web:3000/sign-in; do
  path=${target#*:}
  timeout 90 bash -c "until curl -sfo /dev/null localhost:$path; do sleep .5; done" ||
    { tail -40 "/tmp/ploutizo-${target%%:*}.log"; echo "not responding: $path"; exit 1; }
  echo "up: $path"
done
