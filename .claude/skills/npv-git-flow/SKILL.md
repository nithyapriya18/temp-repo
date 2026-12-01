---
name: npv-git-flow
description: Studio NPV branching, commit, PR, merge and release rules for product repos in ~/StudioNPV/projects. Use whenever creating branches, committing, pushing, opening or merging PRs, releasing, or changing the database.
---
# Studio NPV git flow (enforced by .githooks, .claude/hooks/guard.sh, deny rules and CI)

Branches: `main` = production (Cloudflare production + prod Supabase). `dev` = default branch = staging
(`https://dev.<slug>.pages.dev` + staging Supabase). Work happens only on `<type>/<task>` branches cut from dev.
Types: feat fix chore docs refactor test perf ci build sec deps; hotfix/* may target main (still a PR, she merges).

Daily loop
1. `git switch dev && git pull && git switch -c feat/<task>`
2. Small commits, Conventional Commits (`feat(scope): summary`, max 72 chars). `!` marks a breaking change.
3. `npm run verify` before pushing. DB changes: `npx supabase db reset && npx supabase test db && npm run db:types`.
4. Push once per session: `git push -u origin feat/<task>` (saves CI minutes and Cloudflare builds).
5. `gh pr create --base dev --title "<conventional title>"` and fill the template honestly.
6. `gh pr checks <n> --watch`. On red: `gh run view <id> --log-failed | tail -80` only, fix, push.
7. Green: `bash scripts/merge-to-dev.sh <n>` (squash; refuses anything not into dev, not green, or not a feature branch).

Release
- release-please keeps a version/CHANGELOG PR open on dev; merging it cuts the version.
- `bash scripts/release.sh` opens dev -> main. The security-compliance agent reviews it. Nithyapriya merges it with
  "Create a merge commit" (keeps tags aligned). Agents never merge into main.

Database migrations
- Additive only (expand -> migrate data -> contract in a later release). Drops/type changes need her
  `db-destructive-approved` label. CI applies migrations: dev -> staging, main -> prod (with an encrypted backup first).
- Rollback = a new forward migration + Cloudflare Pages "Rollback to this deployment" for the frontend.

Never: commit on main/dev, push to main/dev, force push, `--no-verify`, edit .github/.githooks/.claude, `gh pr merge`,
`supabase db push|link|--remote`, wrangler deploys, reading `.env*`.
