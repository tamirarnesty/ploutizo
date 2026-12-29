#!/bin/bash
# Prepares a new cloud machine: pnpm, dependencies, Postgres, .env files.
# The cloud environment's setup script runs this once. Then use start.sh.
set -e
cd "$(dirname "$0")/../.."

# The preinstalled pnpm can't switch itself to the pinned version without breaking Turbo.
npm install -g --force "$(node -p 'require("./package.json").packageManager')"
pnpm install --frozen-lockfile

# The Neon driver only supports cleartext password login.
sed -i '1i host all ploutizo 127.0.0.1/32 password' /etc/postgresql/*/main/pg_hba.conf
service postgresql restart
until pg_isready -qh 127.0.0.1; do sleep .3; done
su postgres -c 'psql -v ON_ERROR_STOP=1' <<'END'
create role ploutizo login createdb password 'ploutizo';
create database ploutizo owner ploutizo;
END

# The environment's network secret replaces the placeholder with the real Clerk key.
CLERK_SECRET_KEY=sk_test_placeholder \
  CLERK_PUBLISHABLE_KEY=pk_test_ZGFyaW5nLWRvcnktNS5jbGVyay5hY2NvdW50cy5kZXYk \
  scripts/cloud/env.sh

# Pinned, since agents follow what it says. To update, use a newer shadcn/ui commit.
# --no-lockfile: skills would otherwise rewrite every entry in skills-lock.json.
# A failure here shouldn't stop the session from starting.
DISABLE_TELEMETRY=1 npx --yes skills@1.12.2 add \
  shadcn/ui@7d685c2bd1f478c9227ccf762c5724d98d15bbcd --skill shadcn \
  --agent claude-code --copy --no-lockfile --yes ||
  echo "The shadcn skill was not installed." >&2
