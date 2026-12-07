# Shared by ensure/delete. Prints Railway environment names, one per line.
railway_env_json_names() {
  jq -r '
    (if type == "array" then .
     elif (.environments | type) == "array" then .environments
     else [] end)
    | .[] | .name // empty
  '
}

railway_capture_stderr() {
  local err="$1"
  shift
  local status
  set +e
  "$@" 2>"$err"
  status=$?
  set -e
  return "$status"
}

railway_env_names() {
  local err json
  err=$(mktemp)
  if ! json=$(railway_capture_stderr "$err" railway environment list --json); then
    railway_classify_and_fail "$(cat "$err")"
  fi
  rm -f "$err"
  printf '%s' "$json" | railway_env_json_names

  err=$(mktemp)
  if ! json=$(railway_capture_stderr "$err" railway environment list --ephemeral --json); then
    railway_classify_and_fail "$(cat "$err")"
  fi
  rm -f "$err"
  printf '%s' "$json" | railway_env_json_names
}

railway_env_has() {
  local target="$1"
  local names found
  names=$(mktemp)
  railway_env_names >"$names"
  set +e
  grep -Fxq "$target" "$names"
  found=$?
  set -e
  rm -f "$names"
  return "$found"
}

railway_link_quiet() {
  local project_id="$1"
  local copy_from="$2"
  local err
  err=$(mktemp)
  if ! railway_capture_stderr "$err" railway link -p "$project_id" -e "$copy_from" >/dev/null; then
    railway_classify_and_fail "$(cat "$err")"
  fi
  rm -f "$err"
}

railway_assert_preview_env() {
  local name="$1"
  local copy_from="$2"
  node "$script_dir/preview-lifecycle.mjs" validate-railway-env \
    --name "$name" \
    --copy-from "$copy_from" \
    --prefix "${RAILWAY_PR_ENV_PREFIX:-ploutizo-pr}"
}

railway_classify_and_fail() {
  local stderr="$1"
  local kind
  kind=$(
    RAILWAY_STDERR="$stderr" node "$script_dir/preview-lifecycle.mjs" classify-railway-error |
      awk -F= '$1=="kind" { print $2 }'
  )
  echo "railway CLI failed (kind=${kind:-other}; details redacted)" >&2
  echo "kind=${kind}"
  echo "status=error"
  if [[ "$kind" == "auth" ]]; then
    exit 2
  fi
  exit 1
}
