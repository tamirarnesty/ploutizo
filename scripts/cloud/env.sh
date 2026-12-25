#!/bin/bash
# Writes the .env files for Postgres on localhost.
# Needs CLERK_SECRET_KEY and CLERK_PUBLISHABLE_KEY.
set -e
cd "$(dirname "$0")/../.."
: "${CLERK_SECRET_KEY:?}" "${CLERK_PUBLISHABLE_KEY:?}"

api_env() {
  cat <<END
DATABASE_URL=postgresql://ploutizo:ploutizo@localhost:5432/ploutizo
CLERK_SECRET_KEY=$CLERK_SECRET_KEY
CLERK_PUBLISHABLE_KEY=$CLERK_PUBLISHABLE_KEY
PORT=$1
APP_ENV=local
END
}
api_env 8080 >apps/api/.env
api_env 18080 >apps/api/.env.cloud-environments
cat >apps/web/.env <<END
CLERK_SECRET_KEY=$CLERK_SECRET_KEY
VITE_CLERK_PUBLISHABLE_KEY=$CLERK_PUBLISHABLE_KEY
VITE_API_URL=http://localhost:8080
CLERK_SIGN_IN_URL=/sign-in
CLERK_SIGN_UP_URL=/sign-up
END
