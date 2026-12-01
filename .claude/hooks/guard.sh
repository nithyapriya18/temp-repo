#!/usr/bin/env bash
# Studio NPV PreToolUse guard for Bash. Fails CLOSED. Blocks anything that could merge or push
# to protected branches, rewrite history, skip hooks, touch secrets, deploy, or exfiltrate data.
# Reads the hook JSON on stdin; prints a deny decision on stdout when a rule matches.
set -uo pipefail

deny() {
  local reason="StudioNPV guard: $1"
  printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":%s}}\n' \
    "$(printf '%s' "$reason" | sed 's/\\/\\\\/g; s/"/\\"/g; s/^/"/; s/$/"/')"
  exit 0
}

input=$(cat)
if ! command -v jq >/dev/null 2>&1; then deny "jq is missing, so commands cannot be checked (brew install jq)"; fi
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null) || deny "unreadable hook input"
cwd=$(printf '%s' "$input" | jq -r '.cwd // empty' 2>/dev/null)
[ -z "$cmd" ] && exit 0

# Normalise whitespace for matching
c=$(printf '%s' "$cmd" | tr '\n\t' '  ' | tr -s ' ')
m() { printf '%s' "$c" | grep -qiE -e "$1"; }

# Is this the HQ repo (not a product repo)? HQ may push its own main (state files only).
is_hq=false
root=$(git -C "${cwd:-.}" rev-parse --show-toplevel 2>/dev/null || true)
[ -n "$root" ] && [ -f "$root/.studionpv-hq" ] && is_hq=true

# 1) Hook / verification bypass
m '--no-verify|(^| )git( [^ ]+)* commit( [^ ]+)* -[a-z]*n[a-z]*( |$)|core\.hookspath|(rm|mv|chmod)[^|;&]*\.githooks|--no-gpg-sign' \
  && deny "skipping or changing git hooks is not allowed"

# 2) History rewrite / force / deletion
m 'git( [^ ]+)* push[^|;&]*(--force|-f( |$)|--force-with-lease|--mirror|--delete|-d( |$)| \+[^ ]+| :[^ ]+)' \
  && deny "force push, mirror and remote deletes are blocked"
m 'git( [^ ]+)* (reset --hard|clean -[a-z]*f|filter-branch|filter-repo|rebase)[^|;&]*(origin/)?(main|dev)\b' \
  && deny "rewriting main/dev is blocked"

# 3) Protected branches: never push to main/dev from a product repo; never merge PRs directly
if m 'git( [^ ]+)* push'; then
  if m 'git( [^ ]+)* push[^|;&]*([ :/](main|dev)( |$)|HEAD:(refs/heads/)?(main|dev)|refs/heads/(main|dev))'; then
    if ! { $is_hq && m 'git push( -u)? origin main$'; }; then
      deny "push to main/dev only through a pull request (git push -u origin <type>/<task>; gh pr create --base dev)"
    fi
  fi
  branch=$(git -C "${cwd:-.}" symbolic-ref --short HEAD 2>/dev/null || echo "")
  if ! $is_hq && { [ "$branch" = "main" ] || [ "$branch" = "dev" ]; } && ! m 'git push[^|;&]* (feat|fix|chore|docs|refactor|test|perf|ci|build|sec|deps|hotfix)/'; then
    deny "you are on $branch; create a branch first: git switch -c feat/<task> dev"
  fi
fi
m 'gh( [^ ]+)* pr merge' && deny "agents never merge with gh; use bash scripts/merge-to-dev.sh <pr> for feature PRs into dev; Nithya merges dev -> main"
m 'gh( [^ ]+)* (api)[^|;&]*(-X|--method) *(PUT|POST|PATCH|DELETE)' && deny "mutating GitHub API calls are blocked"
m 'gh( [^ ]+)* (repo (delete|edit|rename|archive)|secret|variable|ruleset|release (create|delete|edit)|auth (token|refresh|logout)|workflow (enable|disable))' \
  && deny "repo settings, secrets, releases and auth are Nithya-only"

# 4) Databases and deploys: CI does these, never an agent
m 'supabase( [^ ]+)* (db push|link|secrets|projects|orgs|branches|functions deploy|db reset[^|;&]*(--linked|--remote|--db-url))|--remote(=| )|--db-url' \
  && deny "remote Supabase changes happen only through CI on merge (migrate.yml)"
m '(^| |/)(wrangler|vercel|netlify|firebase)( |$)' && deny "deploys happen only through Cloudflare Pages Git integration"
m 'psql[^|;&]*(supabase\.co|pooler\.supabase\.com)' && deny "direct connections to hosted databases are blocked"

# 5) Secrets: never read, print or move them
m '(cat|less|more|head|tail|bat|grep|rg|sed|awk|cp|mv|scp|base64|xxd|strings|source|\.)[^|;&]* [^ ]*\.env($|[^.]|\.(local|prod|production|staging|development))' \
  && deny ".env files are off limits to agents"
m '(^| )(printenv|env|set|export -p)( |$)|security (find|dump|export)|keychain|op (read|item)|gh auth token|cat [^|;&]*(\.ssh|\.aws|\.config/gh|\.supabase|\.wrangler|\.netrc|\.npmrc)' \
  && deny "reading credentials, keychains or environment dumps is blocked"

# 6) Exfiltration and remote code
m '(curl|wget|http|nc|ncat)[^|;&]*( -d| --data| -F| --form| -T| --upload-file| -X *(POST|PUT|PATCH))' && ! m 'ntfy\.sh' \
  && deny "sending data to the network from a shell is blocked (use the approved scripts)"
m '(curl|wget)[^|;&]*\| *(sudo )?(ba|z)?sh' && deny "piping downloads into a shell is blocked"
# shellcheck disable=SC2016
m '(^| )sudo( |$)|rm -rf (/|~|\$HOME|\.\.)( |$)|chmod -R 777|mkfs|dd if=' && deny "dangerous system command blocked"
m 'npm (publish|adduser|login|token)|npx -y [^@ ]+@?latest' && deny "publishing and unpinned remote packages are blocked"

# 7) Jarvis Home: her decisions, the audit log, the run queue and the kill switch are dashboard-only
m '(decisions\.jsonl|audit\.jsonl|state/(queue|runs|secret-scan)\.json|state/PAUSED|inbox-dismissed\.json)' \
  && deny "Jarvis Home state (decisions, audit log, queue, kill switch) is written only by the dashboard"
$is_hq && m '(>|(^| )(tee|cp|mv|rm|sed -i|truncate|touch|ln|chmod) )[^|;&]*(^|[ /])(dashboard|config)/' && deny "the dashboard code and business config are Nithya-only"
m '(127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\]):7777' && deny "agents never call the Jarvis Home API; it acts only on her clicks"

exit 0
