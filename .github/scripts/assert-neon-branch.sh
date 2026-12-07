#!/usr/bin/env bash
# Fail closed unless the Neon branch is a preview PR branch, or preview-seed
# when purpose=seed. Never production, staging, cloud-environments, or dev.
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
purpose="${1:?purpose must be pr or seed}"
name="${2:?Neon branch name required}"

case "$purpose" in
  pr) allow_seed=false ;;
  seed) allow_seed=true ;;
  *)
    echo "purpose must be pr or seed" >&2
    exit 1
    ;;
esac

node "$script_dir/preview-lifecycle.mjs" validate-neon-branch \
  --branch "$name" \
  --allow-seed "$allow_seed"
