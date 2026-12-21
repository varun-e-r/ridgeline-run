#!/usr/bin/env bash
# Builds the game and publishes it to GitHub Pages (the gh-pages branch), then waits until it is live.
# Usage: npm run deploy          Run it on main after a pull request is merged: only merged work is published.
set -euo pipefail
cd "$(dirname "$0")/.."

SITE_URL="https://varun-e-r.github.io/ridgeline-run/"

if [[ -n "$(git status --porcelain)" ]]; then
  echo "There are uncommitted changes. Commit them first, then run this again." >&2
  exit 1
fi

git fetch --quiet origin main
if [[ "$(git branch --show-current)" != "main" || "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]]; then
  echo "Publish from an up-to-date main: git switch main && git pull" >&2
  exit 1
fi

npm run check
npm run build

# The gh-pages branch holds only the built files. They are committed through a separate index,
# so your own branch and working files are never touched.
touch dist/.nojekyll
export GIT_INDEX_FILE="$PWD/.git/deploy-index"
trap 'rm -f "$GIT_INDEX_FILE"' EXIT
rm -f "$GIT_INDEX_FILE"
git --work-tree=dist add -A
commit="$(git commit-tree "$(git write-tree)" -m "Deploy $(git rev-parse --short HEAD)")"
git push --force origin "${commit}:refs/heads/gh-pages"

bundle="$(basename dist/assets/index-*.js)"
echo "Published. Waiting for ${SITE_URL} to update…"
for _ in $(seq 1 120); do
  if curl -fsS "${SITE_URL}?v=${RANDOM}" | grep -q "$bundle"; then
    echo "Live: ${SITE_URL}"
    exit 0
  fi
  sleep 2
done
echo "Not live yet after four minutes. Check the Pages settings on GitHub." >&2
exit 1
