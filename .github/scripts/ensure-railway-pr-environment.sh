#!/usr/bin/env bash
# Create ploutizo-pr-{N} from staging, or reuse it when Railway already made one.
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
target_name="${1:?Railway environment name required}"
project_id="${2:?Railway project ID required}"
copy_from="${3:-staging}"

railway link -p "$project_id" -e "$copy_from" >/dev/null

env_names() {
  local json
  json=$(railway environment list --json 2>/dev/null || echo '{}')
  jq -r '
    (if type == "array" then .
     elif (.environments | type) == "array" then .environments
     else [] end)
    | .[] | .name // empty
  ' <<<"$json" 2>/dev/null || true
  json=$(railway environment list --ephemeral --json 2>/dev/null || echo '{}')
  jq -r '
    (if type == "array" then .
     elif (.environments | type) == "array" then .environments
     else [] end)
    | .[] | .name // empty
  ' <<<"$json" 2>/dev/null || true
}

if env_names | grep -Fxq "$target_name"; then
  echo "Reusing Railway PR environment: ${target_name}"
  echo "status=reused"
  exit 0
fi

err=$(mktemp)
set +e
railway environment new "$target_name" --copy "$copy_from" >/dev/null 2>"$err"
status=$?
set -e
stderr=$(cat "$err")
rm -f "$err"

if [[ "$status" -eq 0 ]]; then
  echo "Created Railway PR environment: ${target_name}"
  echo "status=created"
  exit 0
fi

kind=$(
  node "$script_dir/preview-lifecycle.mjs" classify-railway-error --stderr "$stderr" |
    awk -F= '$1=="kind" { print $2 }'
)

if [[ "$kind" == "exists" ]]; then
  echo "Reusing Railway PR environment: ${target_name}"
  echo "status=reused"
  exit 0
fi

printf '%s\n' "$stderr" >&2
if [[ "$kind" == "auth" ]]; then
  echo "kind=auth"
  exit 2
fi
echo "kind=other"
exit 1
