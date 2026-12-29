#!/bin/bash
# Runs the integration tests on a new database, built from the migrations and dropped afterwards.
# Needs psql, and Postgres on localhost:5432 with the login ploutizo / ploutizo.
# Arguments go to vitest, for example a test file.
set -e
cd "$(dirname "$0")/.."
server=postgresql://ploutizo:ploutizo@localhost:5432
name=ploutizo_test_$$
export DATABASE_URL="$server/$name"
export NODE_OPTIONS="--import $PWD/scripts/cloud/neon-local.mjs"

psql "$server/postgres" -v ON_ERROR_STOP=1 -qc "create database $name"
trap 'psql "$server/postgres" -qc "drop database $name with (force)"' EXIT

pnpm db:migrate
pnpm --filter api exec vitest run --project integration "$@"
