# Shared by ensure/delete. Prints Railway environment names, one per line.
railway_env_names() {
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
