#!/bin/bash
# pnpm evidence [--before] [playwright arguments]
# Starts the production builds of the API and web app with sample data, then runs the tests in
# apps/web/evidence at phone and desktop size, saving pictures and a video of each.
# --before saves the pictures that later runs compare with. See apps/web/AGENTS.md.
set -e
cd "$(dirname "$0")/../.."
dir=apps/web/evidence
data=$dir/before/data.sql
export EVIDENCE=after
if [ "$1" = --before ]; then
  EVIDENCE=before
  shift
elif [ -f "$data" ]; then
  EVIDENCE=compare
fi
compgen -G "$dir/*.spec.ts" >/dev/null ||
  { echo "Write a test in $dir first. apps/web/AGENTS.md says how."; exit 1; }
command -v ffmpeg >/dev/null ||
  { echo "ffmpeg is missing. The cloud image normally has it: apt-get install -y ffmpeg"; exit 1; }
rm -rf "$dir"/{after,results}

if [ "$EVIDENCE" = compare ]; then
  # The same rows, ids included: some screens sort and colour by id.
  scripts/cloud/start.sh evidence "$data"
else
  scripts/cloud/start.sh evidence
fi
if [ "$EVIDENCE" = before ]; then
  rm -rf "$dir/before"
  mkdir "$dir/before"
  pg_dump --no-owner postgresql://ploutizo:ploutizo@localhost:5432/ploutizo_evidence >"$data.tmp"
  mv "$data.tmp" "$data"
fi

touch "$dir/.started"
status=0
NODE_USE_ENV_PROXY=1 pnpm --filter web exec playwright test \
  --config playwright.evidence.config.ts "$@" || status=$?

if [ "$EVIDENCE" = compare ]; then
  # A new screen's picture stays in results. In before it would pass for the old code's.
  find "$dir/before" -name '*.png' -newer "$dir/.started" -delete
else
  # Copies of the pictures in before or after.
  find "$dir/results" -name '*-actual.png' -delete
fi

# Playwright only records WebM, which iPhones don't reliably play.
find "$dir/results" -name '*.webm' | while read -r video; do
  ffmpeg -nostdin -v error -i "$video" -c:v libx264 -pix_fmt yuv420p -movflags +faststart \
    "${video%.webm}.mp4"
  rm "$video"
done

echo
find "$dir" \( -name '*.png' -o -name '*.mp4' \) | sort
if [ "$status" != 0 ]; then
  echo "FAILED: a step failed, or a screen is new or differs from before. See above."
elif [ "$EVIDENCE" = compare ]; then
  echo "Every screen matches before."
fi
exit "$status"
