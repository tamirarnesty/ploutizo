#!/usr/bin/env bash
# Resolve PR draft/labels for push and workflow_dispatch, then write decide outputs.
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"

draft="${PR_DRAFT:-false}"
state="${PR_STATE:-open}"
labels="${PR_LABELS:-}"
pr_number="${PR_NUMBER:-}"
event_name="${EVENT_NAME:-pull_request}"
event_action="${EVENT_ACTION:-}"
event_label="${EVENT_LABEL:-}"
repo="${REPO:?REPO is required}"
head_branch="${HEAD_BRANCH:-}"

if [[ "$event_name" == "push" ]]; then
  pr=$(gh pr list --repo "$repo" --head "$head_branch" --state open \
    --json number,isDraft,labels --jq '.[0] // empty')
  if [[ -z "$pr" ]]; then
    echo "No open PR for ${head_branch}; skipping"
    echo "decision=skip" >> "$GITHUB_OUTPUT"
    echo "reason=no_open_pr" >> "$GITHUB_OUTPUT"
    echo "pr_number=" >> "$GITHUB_OUTPUT"
    exit 0
  fi
  pr_number=$(jq -r '.number' <<<"$pr")
  draft=$(jq -r '.isDraft' <<<"$pr")
  labels=$(jq -r '[.labels[].name] | join(",")' <<<"$pr")
  state="open"
elif [[ "$event_name" == "workflow_dispatch" && -n "$pr_number" ]]; then
  pr=$(gh api "repos/${repo}/pulls/${pr_number}")
  state=$(jq -r '.state' <<<"$pr")
  draft=$(jq -r '.draft' <<<"$pr")
  labels=$(jq -r '[.labels[].name] | join(",")' <<<"$pr")
fi

node "$script_dir/preview-lifecycle.mjs" decide \
  --event "$event_name" \
  --action "${event_action}" \
  --draft "$draft" \
  --labels "$labels" \
  --event-label "${event_label}" \
  --pr-state "$state" \
  --pr-number "$pr_number"

echo "pr_number=${pr_number}" >> "$GITHUB_OUTPUT"
