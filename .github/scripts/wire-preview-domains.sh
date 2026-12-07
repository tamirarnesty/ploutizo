#!/usr/bin/env bash
# Assign api-ploutizo-pr-{N} and web-ploutizo-pr-{N} hostnames and point VITE_API_URL.
set -euo pipefail

project="${RAILWAY_PROJECT_ID:?RAILWAY_PROJECT_ID is required}"
environment="${RAILWAY_ENVIRONMENT_NAME:?RAILWAY_ENVIRONMENT_NAME is required}"
api_service="${API_SERVICE_ID:?API_SERVICE_ID is required}"
web_service="${WEB_SERVICE_ID:?WEB_SERVICE_ID is required}"
pr_number="${PR_NUMBER:?PR_NUMBER is required}"

# `domain list --json` returns objects. Create returns a URL string,
# and an existing domain returns an array of URL strings.
domain_rows() {
  local json="$1"
  local parsed
  if ! parsed=$(jq -r '
    def strip:
      sub("^https?://"; "") | sub("/.*$"; "") | sub("\\.$"; "");
    def row:
      if type == "string" then
        {host: strip, kind: "unknown"}
      elif type == "object" and ((.domain | type) == "string") then
        {host: (.domain | strip), kind: (.type // "unknown")}
      else
        empty
      end;
    def entries:
      if (.domains | type) == "array" then .domains[]
      elif (.domain | type) == "string" then .
      else empty end;
    entries | row | select(.host != "") | "\(.host)\t\(.kind)"
  ' <<<"$json"); then
    echo "Could not parse Railway domain JSON" >&2
    return 1
  fi
  if [[ -n "$parsed" ]]; then
    printf '%s\n' "$parsed"
  fi
}

rows_include_host() {
  local rows="$1"
  local expected="$2"
  local host kind
  while IFS=$'\t' read -r host kind; do
    if [[ "$host" == "$expected" ]]; then
      return 0
    fi
  done <<<"$rows"
  return 1
}

pick_renamable_host() {
  local rows="$1"
  local host kind
  while IFS=$'\t' read -r host kind; do
    [[ -z "$host" || "$kind" == "custom" ]] && continue
    if [[ "$kind" == "service" || "$host" == *.up.railway.app ]]; then
      printf '%s\n' "$host"
      return 0
    fi
  done <<<"$rows"
  return 1
}

list_domains() {
  local service="$1"
  local listed
  listed=$(railway domain list --json \
    --project "$project" \
    --environment "$environment" \
    --service "$service" 2>/dev/null || true)
  if [[ -z "$listed" ]]; then
    listed='{"domains":[]}'
  fi
  printf '%s' "$listed"
}

service_domain() {
  local service="$1"
  local expected="$2"
  local listed created rows current

  listed=$(list_domains "$service")
  rows=$(domain_rows "$listed") || exit 1
  if rows_include_host "$rows" "$expected"; then
    printf '%s\n' "$expected"
    return 0
  fi

  current=$(pick_renamable_host "$rows") || true
  if [[ -z "$current" ]]; then
    created=$(railway domain --port 8080 --json \
      --project "$project" \
      --environment "$environment" \
      --service "$service" 2>/dev/null) || {
      echo "railway domain create failed (details redacted)" >&2
      exit 1
    }
    rows=$(domain_rows "$created") || exit 1
    if rows_include_host "$rows" "$expected"; then
      printf '%s\n' "$expected"
      return 0
    fi
    current=$(pick_renamable_host "$rows") || true
  fi

  if [[ -z "$current" ]]; then
    echo "No Railway domain for ${service} in ${environment}; expected ${expected}" >&2
    exit 1
  fi

  echo "Renaming Railway domain ${current} to ${expected}" >&2
  if ! railway domain update "$current" --domain "$expected" --port 8080 --json \
    --project "$project" \
    --environment "$environment" \
    --service "$service" >/dev/null 2>/dev/null; then
    echo "railway domain update failed (details redacted)" >&2
    exit 1
  fi

  listed=$(list_domains "$service")
  rows=$(domain_rows "$listed") || exit 1
  if ! rows_include_host "$rows" "$expected"; then
    echo "Railway domain for ${service} in ${environment} is not ${expected}" >&2
    printf '%s\n' "$rows" >&2
    exit 1
  fi
  printf '%s\n' "$expected"
}

if [[ ! "$pr_number" =~ ^[0-9]+$ ]]; then
  echo "PR number must be numeric" >&2
  exit 1
fi

expected_api_host="api-ploutizo-pr-${pr_number}.up.railway.app"
expected_web_host="web-ploutizo-pr-${pr_number}.up.railway.app"
api_host=$(service_domain "$api_service" "$expected_api_host")
web_host=$(service_domain "$web_service" "$expected_web_host")
api_url="https://${api_host}"
echo "Preview web: ${web_host}"
echo "Preview API: ${api_url}"

current=$(railway variable list --json \
  --project "$project" \
  --environment "$environment" \
  --service "$web_service" 2>/dev/null | jq -r '.VITE_API_URL // empty')
if [[ "$current" == "$api_url" ]]; then
  echo "VITE_API_URL already points at the preview API"
  exit 0
fi

if ! printf '%s' "$api_url" | railway variable set VITE_API_URL --stdin \
  --project "$project" \
  --environment "$environment" \
  --service "$web_service" >/dev/null 2>/dev/null; then
  echo "Failed to set VITE_API_URL (details redacted)" >&2
  exit 1
fi
echo "Set VITE_API_URL and triggered a web rebuild"
