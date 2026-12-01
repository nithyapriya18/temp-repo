#!/usr/bin/env bash
# Create a new private product repo from this template, wired for the Studio NPV flow:
#   main = production, dev = default/staging, feature branches -> PR -> dev -> release PR -> main.
# Usage: bash scripts/new-project.sh <slug> [--owner <github-user-or-org>]
# Idempotent: re-running on an existing project only re-checks settings.
set -euo pipefail

slug="${1:-}"; owner=""
[ "${2:-}" = "--owner" ] && owner="${3:-}"
[[ "$slug" =~ ^[a-z0-9][a-z0-9-]{1,38}$ ]] || { echo "usage: new-project.sh <slug: lowercase-letters-digits-dashes>"; exit 1; }

for bin in git gh node npm jq gitleaks; do command -v "$bin" >/dev/null || { echo "missing: $bin (run the npv-bootstrap skill)"; exit 1; }; done
gh auth status >/dev/null 2>&1 || { echo "Run: gh auth login   (you complete it in the browser)"; exit 1; }
[ -n "$owner" ] || owner=$(gh api user --jq .login)

template_dir="${STUDIONPV_TEMPLATE:-$(cd "$(dirname "$0")/.." && pwd)}"
dest="${STUDIONPV_HOME:-$HOME/StudioNPV}/projects/$slug"
repo="$owner/$slug"

if [ ! -d "$dest/.git" ]; then
  echo "==> Scaffolding $dest from $template_dir"
  mkdir -p "$dest"
  rsync -a --exclude node_modules --exclude .git --exclude .next --exclude out --exclude test-results \
        --exclude playwright-report --exclude 'supabase/.temp' "$template_dir/" "$dest/"
  cd "$dest"
  sed -i.bak "s/\"project_id\": \"studionpv-app\"/\"project_id\": \"$slug\"/" supabase/config.jsonc && rm supabase/config.jsonc.bak
  tmp=$(mktemp); jq --arg n "$slug" '.name=$n' package.json > "$tmp" && mv "$tmp" package.json
  sed -i.bak "s/@OWNER/@$owner/g" .github/CODEOWNERS && rm .github/CODEOWNERS.bak
  printf 'slug=%s\ncreated=%s\nowner=%s\n' "$slug" "$(date +%F)" "$owner" > .studionpv-project
  git init -q -b main
  git config core.hooksPath .githooks
  npm ci --no-audit --no-fund >/dev/null
  git add -A
  git -c core.hooksPath=/dev/null commit -q -m "chore: scaffold $slug from studionpv template"
else
  cd "$dest"; echo "==> $dest exists; checking settings only"
fi

if ! gh repo view "$repo" >/dev/null 2>&1; then
  echo "==> Creating PRIVATE repo $repo"
  ALLOW_PROTECTED_PUSH=bootstrap gh repo create "$repo" --private --source . --remote origin --push
  git switch -q -c dev 2>/dev/null || git switch -q dev
  ALLOW_PROTECTED_PUSH=bootstrap git push -q -u origin dev
fi

echo "==> Repository settings (dev is default; squash for features, merge commits for releases)"
gh repo edit "$repo" --default-branch dev --delete-branch-on-merge --enable-squash-merge \
  --enable-merge-commit --enable-rebase-merge=false --allow-update-branch --enable-wiki=false --enable-projects=false >/dev/null
gh api -X PUT "repos/$repo/vulnerability-alerts" >/dev/null 2>&1 && echo "    Dependabot alerts: on"
gh api -X PUT "repos/$repo/automated-security-fixes" >/dev/null 2>&1 && echo "    Dependabot security updates: on"
gh label create db-destructive-approved --repo "$repo" --color B60205 --description "Nithya approved a destructive migration" --force >/dev/null
gh label create release --repo "$repo" --color 0E8A16 --description "dev -> main release" --force >/dev/null

echo "==> Branch rulesets (server-side protection)"
ruleset() { # name, branch
  jq -n --arg name "$1" --arg ref "refs/heads/$2" '{
    name: $name, target: "branch", enforcement: "active",
    conditions: { ref_name: { include: [$ref], exclude: [] } },
    rules: [ {type:"deletion"}, {type:"non_fast_forward"},
      {type:"pull_request", parameters:{required_approving_review_count:0, dismiss_stale_reviews_on_push:true,
        require_code_owner_review:false, require_last_push_approval:false, required_review_thread_resolution:true}},
      {type:"required_status_checks", parameters:{strict_required_status_checks_policy:true,
        required_status_checks:[{context:"branch-and-title-policy"},{context:"quality"},{context:"security"}]}} ] }'
}
ok=true
for b in main dev; do
  if ! ruleset "protect-$b" "$b" | gh api -X POST "repos/$repo/rulesets" --input - >/dev/null 2>/tmp/ruleset.err; then ok=false; fi
done
mkdir -p compliance/evidence
if $ok; then
  echo "    Rulesets active on main and dev."
  echo "$(date +%F) rulesets active on main+dev for $repo" >> compliance/evidence/change-management.log
else
  echo "    GitHub Free cannot protect PRIVATE repos (HTTP 403). Fallback controls are active:"
  echo "    pre-push hook, Claude guard hook + deny rules, push-guard.yml alert, release PR merged only by you."
  echo "    Real server enforcement: GitHub Pro (USD 4/month), OPTIONAL."
  echo "$(date +%F) rulesets unavailable (Free private); compensating controls active for $repo" >> compliance/evidence/change-management.log
fi

echo "==> Secrets (you paste each value; nothing is written to disk or shown to Claude)"
for s in SUPABASE_ACCESS_TOKEN STAGING_PROJECT_REF STAGING_DB_URL PROD_PROJECT_REF PROD_DB_URL BACKUP_AGE_RECIPIENT NTFY_TOPIC; do
  if gh secret list --repo "$repo" --json name --jq '.[].name' | grep -qx "$s"; then echo "    $s: set"; continue; fi
  if [ -t 0 ]; then
    read -r -p "    Set $s now? [y/N] " a
    [ "$a" = "y" ] && gh secret set "$s" --repo "$repo"
  else
    echo "    $s: missing (run: gh secret set $s --repo $repo)"
  fi
done

git switch -q dev 2>/dev/null || true
cat <<NEXT

Done: https://github.com/$repo  (local: $dest)
Next, once per project (2 minutes, all free):
  1. Cloudflare dashboard > Workers & Pages > Create > Pages > Connect to Git > $slug
     Production branch: main. Preview branches: include dev, feat/*, fix/*, sec/*; exclude dependabot/*.
     Build: npm run build   Output: out
     Env vars: Production -> prod Supabase URL + publishable key; Preview -> staging ones.
  2. Supabase: staging project (shared, reset per active build) + one prod project, region ap-south-1 (Mumbai)
     for Indian users. Turn on: email confirmations, TOTP MFA, CAPTCHA (Turnstile), leaked-password check if available.
  3. gh variable set PROD_SUPABASE_URL / PROD_SUPABASE_PUBLISHABLE_KEY / STAGING_... --repo $repo  (public values)
  4. UptimeRobot (free): monitor https://$slug.pages.dev and the heartbeat URL.
Agents work only on branches:  git switch -c feat/<task> dev
NEXT
