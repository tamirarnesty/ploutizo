#!/usr/bin/env bash
# Delete ploutizo-pr-{N} when present. Missing environments are success.
# Wait briefly for Railway's async auto-copy so opened drafts without wip
# still catch the staging copy.
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=railway-env-names.sh
source "$script_dir/railway-env-names.sh"

target_name="${1:?Railway environment name required}"
project_id="${2:?Railway project ID required}"
copy_from="${3:-staging}"
wait_secs="${DELETE_WAIT_SECONDS:-180}"

railway_assert_preview_env "$target_name" "$copy_from"

railway_link_quiet "$project_id" "$copy_from"

env_present() {
  railway_env_names | grep -Fxq "$target_name"
}

if ! env_present; then
  echo "Waiting up to ${wait_secs}s for Railway auto-copy ${target_name}"
  deadline=$((SECONDS + wait_secs))
  while ((SECONDS < deadline)); do
    sleep 5
    if env_present; then
      break
    fi
  done
fi

if ! env_present; then
  echo "Railway PR environment ${target_name} already absent"
  echo "status=absent"
  exit 0
fi

err=$(mktemp)
set +e
railway environment delete "$target_name" --yes >/dev/null 2>"$err"
status=$?
set -e
stderr=$(cat "$err")
rm -f "$err"

if [[ "$status" -eq 0 ]]; then
  echo "Deleted Railway PR environment: ${target_name}"
  echo "status=deleted"
  exit 0
fi

railway_classify_and_fail "$stderr"
