#!/usr/bin/env bash
# Create ploutizo-pr-{N} from staging, or reuse it when Railway already made one.
# CREATE_IF_MISSING=false reuses an existing env and does not copy staging.
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=railway-env-names.sh
source "$script_dir/railway-env-names.sh"

target_name="${1:?Railway environment name required}"
project_id="${2:?Railway project ID required}"
copy_from="${3:-staging}"
create_if_missing="${CREATE_IF_MISSING:-true}"

railway link -p "$project_id" -e "$copy_from" >/dev/null

if railway_env_names | grep -Fxq "$target_name"; then
  echo "Reusing Railway PR environment: ${target_name}"
  echo "status=reused"
  exit 0
fi

if [[ "$create_if_missing" != "true" ]]; then
  echo "Railway PR environment ${target_name} is absent; not copying staging"
  echo "status=absent"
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
  echo "status=error"
  exit 2
fi
echo "kind=other"
echo "status=error"
exit 1
