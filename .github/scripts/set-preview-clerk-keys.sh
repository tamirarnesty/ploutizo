#!/usr/bin/env bash
# Set test-instance Clerk keys on the PR environment before the first deploy.
# Never prints key values. Callers must ::add-mask:: first.
set -euo pipefail
set +x

script_dir="$(cd "$(dirname "$0")" && pwd)"
project_id="${1:?Railway project ID required}"
environment="${2:?Railway environment name required}"
api_service="${3:?API service ID required}"
web_service="${4:?Web service ID required}"

node "$script_dir/preview-lifecycle.mjs" validate-clerk-keys

set_var() {
  local service="$1"
  local name="$2"
  local value="$3"
  if ! printf '%s' "$value" | railway variable set "$name" --stdin \
    --project "$project_id" \
    --environment "$environment" \
    --service "$service" \
    --skip-deploys >/dev/null 2>/dev/null; then
    echo "Failed to set ${name} on ${service} (details redacted)" >&2
    exit 1
  fi
}

set_var "$api_service" CLERK_SECRET_KEY "$CLERK_TEST_SECRET_KEY"
set_var "$api_service" CLERK_PUBLISHABLE_KEY "$CLERK_TEST_PUBLISHABLE_KEY"
set_var "$web_service" CLERK_PUBLISHABLE_KEY "$CLERK_TEST_PUBLISHABLE_KEY"
set_var "$web_service" VITE_CLERK_PUBLISHABLE_KEY "$CLERK_TEST_PUBLISHABLE_KEY"
echo "Set Clerk test-instance keys on ${environment} (values not logged)"
