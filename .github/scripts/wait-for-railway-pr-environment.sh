#!/usr/bin/env bash
# Local debugging helper. CI calls ensure-railway-pr-environment.sh directly.
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
pr_number="${1:?PR number required}"
env_prefix="${2:-ploutizo-pr}"
project_id="${3:?Railway project ID required}"
target_name="${env_prefix}-${pr_number}"

exec "$script_dir/ensure-railway-pr-environment.sh" "$target_name" "$project_id" staging
