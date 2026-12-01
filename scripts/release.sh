#!/usr/bin/env bash
# Opens (or reuses) the dev -> main release PR and asks Nithya to decide. Never merges.
set -euo pipefail
repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
existing=$(gh pr list --base main --head dev --state open --json number --jq '.[0].number // empty')
version=$(jq -r '."."' .release-please-manifest.json)
if [ -n "$existing" ]; then pr="$existing"; echo "release PR already open: #$pr"
else
  body=$(printf '%s\n\n%s\n' "Release v$version from dev to production. Merge with **Create a merge commit**." \
    "$(gh pr list --base dev --state merged --limit 30 --json number,title --jq '.[] | "- #\(.number) \(.title)"')")
  url=$(gh pr create --base main --head dev --title "release: v$version" --label release --body "$body")
  pr=${url##*/}
fi
echo "Release PR #$pr is waiting for Nithya: https://github.com/$repo/pull/$pr"
notify="${STUDIONPV_HOME:-$HOME/StudioNPV}/hq/jarvis/notify.sh"
if [ -x "$notify" ]; then "$notify" decision "Release ready: $repo" "PR #$pr dev -> main. e2e + security gate must be green. You merge." || true; fi
