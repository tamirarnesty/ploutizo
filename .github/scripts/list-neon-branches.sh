#!/usr/bin/env bash
# List Neon branch names for the project as a comma-separated GITHUB_OUTPUT value.
set -euo pipefail

: "${NEON_API_KEY:?NEON_API_KEY is required}"
: "${NEON_PROJECT_ID:?NEON_PROJECT_ID is required}"

if ! json=$(
  curl -sf \
    -H "Authorization: Bearer ${NEON_API_KEY}" \
    "https://console.neon.tech/api/v2/projects/${NEON_PROJECT_ID}/branches?limit=100"
); then
  echo "Neon branch list failed (details redacted)" >&2
  exit 1
fi
if ! names=$(jq -r '[.branches[].name] | join(",")' <<<"$json"); then
  echo "Neon branch list parse failed (details redacted)" >&2
  exit 1
fi
echo "names=${names}"
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  echo "names=${names}" >> "$GITHUB_OUTPUT"
fi
