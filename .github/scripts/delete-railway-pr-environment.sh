#!/usr/bin/env bash
# Delete ploutizo-pr-{N} when present. Missing environments are success.
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=railway-env-names.sh
source "$script_dir/railway-env-names.sh"

target_name="${1:?Railway environment name required}"
project_id="${2:?Railway project ID required}"
copy_from="${3:-staging}"

railway link -p "$project_id" -e "$copy_from" >/dev/null

if ! railway_env_names | grep -Fxq "$target_name"; then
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

kind=$(
  node "$script_dir/preview-lifecycle.mjs" classify-railway-error --stderr "$stderr" |
    awk -F= '$1=="kind" { print $2 }'
)

printf '%s\n' "$stderr" >&2
if [[ "$kind" == "auth" ]]; then
  echo "kind=auth"
  echo "status=error"
  exit 2
fi
echo "kind=other"
echo "status=error"
exit 1
