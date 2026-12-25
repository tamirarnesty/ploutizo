#!/bin/bash
# Prepares a new cloud machine: pnpm, dependencies, Postgres, .env files.
# The cloud environment's setup script runs this once. Then use start.sh.
set -e
cd "$(dirname "$0")/../.."

# The preinstalled pnpm can't switch itself to the pinned version without breaking Turbo.
npm install -g --force "$(node -p 'require("./package.json").packageManager')"
pnpm install --frozen-lockfile

# The Neon driver only supports cleartext password login.
sed -i '1i host ploutizo ploutizo 127.0.0.1/32 password' /etc/postgresql/*/main/pg_hba.conf
service postgresql restart
until pg_isready -qh 127.0.0.1; do sleep .3; done
su postgres -c 'psql -v ON_ERROR_STOP=1' <<'END'
create role ploutizo login password 'ploutizo';
create database ploutizo owner ploutizo;
END

# The environment's network secret replaces the placeholder with the real Clerk key.
CLERK_SECRET=sk_test_placeholder
CLERK_PUBLISHABLE=pk_test_ZGFyaW5nLWRvcnktNS5jbGVyay5hY2NvdW50cy5kZXYk
api_env() {
  cat <<END
DATABASE_URL=postgresql://ploutizo:ploutizo@localhost:5432/ploutizo
CLERK_SECRET_KEY=$CLERK_SECRET
CLERK_PUBLISHABLE_KEY=$CLERK_PUBLISHABLE
PORT=$1
APP_ENV=local
END
}
api_env 8080 >apps/api/.env
api_env 18080 >apps/api/.env.cloud-environments
cat >apps/web/.env <<END
CLERK_SECRET_KEY=$CLERK_SECRET
VITE_CLERK_PUBLISHABLE_KEY=$CLERK_PUBLISHABLE
VITE_API_URL=http://localhost:8080
CLERK_SIGN_IN_URL=/sign-in
CLERK_SIGN_UP_URL=/sign-up
END
