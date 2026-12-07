# Shared by ensure/delete. Prints Railway environment names, one per line.
railway_env_json_names() {
  jq -r '
    (if type == "array" then .
     elif (.environments | type) == "array" then .environments
     else [] end)
    | .[] | .name // empty
  '
}

railway_env_names() {
  railway environment list --json | railway_env_json_names
  railway environment list --ephemeral --json | railway_env_json_names || true
}

railway_classify_and_fail() {
  local stderr="$1"
  local kind
  kind=$(
    node "$script_dir/preview-lifecycle.mjs" classify-railway-error --stderr "$stderr" |
      awk -F= '$1=="kind" { print $2 }'
  )
  printf '%s\n' "$stderr" >&2
  echo "kind=${kind}"
  echo "status=error"
  if [[ "$kind" == "auth" ]]; then
    exit 2
  fi
  exit 1
}
