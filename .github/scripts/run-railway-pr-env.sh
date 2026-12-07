#!/usr/bin/env bash
# Run ensure or delete for a Railway PR environment and write status= to GITHUB_OUTPUT.
# Auth failures (exit 2) post a PR comment when PR_NUMBER, REPO, and GH_TOKEN are set.
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
op="${1:?ensure or delete}"
name="${2:?Railway environment name required}"
project="${3:?Railway project ID required}"
copy_from="${4:-staging}"

case "$op" in
  ensure) script="$script_dir/ensure-railway-pr-environment.sh" ;;
  delete) script="$script_dir/delete-railway-pr-environment.sh" ;;
  *)
    echo "op must be ensure or delete" >&2
    exit 1
    ;;
esac

set +e
output=$(bash "$script" "$name" "$project" "$copy_from" | tee /dev/stderr)
status=$?
set -e

if [[ "$status" -eq 2 ]]; then
  if [[ -n "${PR_NUMBER:-}" && -n "${REPO:-}" ]]; then
    case "$op" in
      delete) verb=delete ;;
      *) verb=create ;;
    esac
    gh api "repos/${REPO}/issues/${PR_NUMBER}/comments" \
      -f body="Failed to ${verb} Railway environment \`${name}\`. The \`RAILWAY_API_TOKEN\` likely needs workspace scope. This job does not fall back to the staging copy's DATABASE_URL or Clerk keys." \
      >/dev/null
  fi
  exit 1
fi

if [[ "$status" -ne 0 ]]; then
  echo "railway environment ${op} failed; not falling back to staging values" >&2
  exit 1
fi

railway_status=$(grep '^status=' <<<"$output" | tail -n1 | cut -d= -f2-)
cap_action=$(grep '^cap_action=' <<<"$output" | tail -n1 | cut -d= -f2- || true)
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  echo "status=${railway_status}" >> "$GITHUB_OUTPUT"
  if [[ -n "$cap_action" ]]; then
    echo "cap_action=${cap_action}" >> "$GITHUB_OUTPUT"
  fi
fi
