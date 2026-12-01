#!/usr/bin/env bash
# The ONLY way an agent merges: a feature PR into dev, after every check is green.
# Merges into main are never done by agents (Nithya merges release PRs herself).
set -euo pipefail
pr="${1:?usage: merge-to-dev.sh <pr-number>}"
[[ "$pr" =~ ^[0-9]+$ ]] || { echo "PR must be a number"; exit 1; }
json=$(gh pr view "$pr" --json baseRefName,headRefName,state,isDraft,title,statusCheckRollup,mergeable)
base=$(jq -r .baseRefName <<<"$json"); head=$(jq -r .headRefName <<<"$json")
[ "$base" = "dev" ] || { echo "refused: PR #$pr targets $base. Agents merge only into dev."; exit 1; }
[ "$(jq -r .state <<<"$json")" = "OPEN" ] || { echo "refused: PR is not open"; exit 1; }
[ "$(jq -r .isDraft <<<"$json")" = "false" ] || { echo "refused: PR is a draft"; exit 1; }
[ "$(jq -r .mergeable <<<"$json")" = "MERGEABLE" ] || { echo "refused: PR has conflicts or is not mergeable yet"; exit 1; }
[[ "$head" =~ ^(feat|fix|chore|docs|refactor|test|perf|ci|build|sec|deps)/ ]] || [[ "$head" =~ ^dependabot/ ]] || { echo "refused: branch $head is not a feature branch"; exit 1; }
bad=$(jq -r '[.statusCheckRollup[] | select((.conclusion // .state) as $c | ($c != "SUCCESS" and $c != "SKIPPED" and $c != "NEUTRAL"))] | length' <<<"$json")
total=$(jq -r '.statusCheckRollup | length' <<<"$json")
[ "$total" -ge 3 ] || { echo "refused: expected at least 3 checks (policy, quality, security); found $total. Wait for CI."; exit 1; }
[ "$bad" = "0" ] || { echo "refused: $bad check(s) not green. gh pr checks $pr"; exit 1; }
gh pr merge "$pr" --squash --delete-branch
echo "merged #$pr into dev (squash). Staging deploys automatically."
