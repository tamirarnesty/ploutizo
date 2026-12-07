#!/usr/bin/env bash
# Create ploutizo-pr-{N} from staging, or reuse it when Railway already made one.
# CREATE_IF_MISSING=false reuses an existing env and does not copy staging.
# At the Neon branch cap the script exits non-zero and does not copy staging.
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=railway-env-names.sh
source "$script_dir/railway-env-names.sh"

target_name="${1:?Railway environment name required}"
project_id="${2:?Railway project ID required}"
copy_from="${3:-staging}"
create_if_missing="${CREATE_IF_MISSING:-true}"
cap_action=create

railway_assert_preview_env "$target_name" "$copy_from"
if [[ -n "${NEON_BRANCH_NAME:-}" ]]; then
  node "$script_dir/preview-lifecycle.mjs" validate-neon-branch \
    --branch "$NEON_BRANCH_NAME"
fi

railway_link_quiet "$project_id" "$copy_from"

if [[ -n "${NEON_API_KEY:-}" && -n "${NEON_PROJECT_ID:-}" && -n "${NEON_BRANCH_NAME:-}" ]]; then
  names=$(
    GITHUB_OUTPUT= bash "$script_dir/list-neon-branches.sh" |
      awk -F= '$1=="names" { print $2 }'
  )
  cap_action=$(
    node "$script_dir/preview-lifecycle.mjs" neon-cap \
      --branches "$names" \
      --target "$NEON_BRANCH_NAME" |
      awk -F= '$1=="action" { print $2 }'
  )
  if [[ "$cap_action" == "skip_cap" || "$cap_action" == "fail_cap" ]]; then
    echo "Neon cannot create ${NEON_BRANCH_NAME} (action=${cap_action}). Refusing to copy staging or keep its DATABASE_URL or Clerk keys." >&2
    echo "status=error"
    echo "cap_action=${cap_action}"
    exit 1
  fi
fi

write_status() {
  echo "status=$1"
  echo "cap_action=${cap_action}"
}

if railway_env_has "$target_name"; then
  echo "Reusing Railway PR environment: ${target_name}"
  write_status reused
  exit 0
fi

if [[ "$create_if_missing" != "true" ]]; then
  echo "Railway PR environment ${target_name} is absent; not copying staging"
  write_status absent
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
  write_status created
  exit 0
fi

kind=$(
  RAILWAY_STDERR="$stderr" node "$script_dir/preview-lifecycle.mjs" classify-railway-error |
    awk -F= '$1=="kind" { print $2 }'
)

if [[ "$kind" == "exists" ]]; then
  echo "Reusing Railway PR environment: ${target_name}"
  write_status reused
  exit 0
fi

railway_classify_and_fail "$stderr"
