#!/bin/bash
# pnpm evidence [--before] [playwright arguments]
# Starts the production build of the current code with new sample data, then runs the tests in
# apps/web/evidence at phone and desktop size, saving pictures and a video of each.
# --before saves the pictures that later runs compare with. See apps/web/AGENTS.md.
set -e
cd "$(dirname "$0")/../.."
if [ "$1" = --before ]; then
  export EVIDENCE=before
  shift
  rm -rf apps/web/evidence/before
fi
rm -rf apps/web/evidence/{after,results}
compgen -G 'apps/web/evidence/*.spec.ts' >/dev/null ||
  { echo "Write a test in apps/web/evidence first. apps/web/AGENTS.md says how."; exit 1; }

scripts/cloud/start.sh evidence

status=0
NODE_USE_ENV_PROXY=1 pnpm --filter web exec playwright test \
  --config playwright.evidence.config.ts "$@" || status=$?

# Playwright only records WebM, which iPhones don't reliably play.
find apps/web/evidence/results -name '*.webm' | while read -r video; do
  ffmpeg -nostdin -v error -i "$video" -c:v libx264 -pix_fmt yuv420p -movflags +faststart \
    "${video%.webm}.mp4"
  rm "$video"
done

# Without a comparison these are copies of the saved pictures.
if [ -n "$EVIDENCE" ] || [ ! -d apps/web/evidence/before ]; then
  find apps/web/evidence/results -name '*-actual.png' -delete
fi

echo
find apps/web/evidence \( -name '*.png' -o -name '*.mp4' \) | sort
if [ -z "$EVIDENCE" ] && [ -d apps/web/evidence/before ]; then
  if [ "$status" = 0 ]; then
    echo "Every picture matches the one in before."
  else
    echo "A picture differs from before, or a step failed: see above."
  fi
fi
exit "$status"
