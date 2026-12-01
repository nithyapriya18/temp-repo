# Studio NPV product template

Opinionated, security-first starter for SMB web apps: Next.js 16 (static export) + Tailwind 4 + Supabase + zod,
Cloudflare Pages, GitHub Actions. Every rule in CLAUDE.md is enforced by tooling:

| Rule | Enforced by |
|---|---|
| No commits/pushes on main or dev | .githooks/pre-commit, pre-push, .claude/hooks/guard.sh, push-guard.yml alert |
| Conventional commits and PR titles | .githooks/commit-msg, ci.yml policy job |
| No secrets in Git or bundle | gitleaks (hook + CI), scripts/check-bundle.sh, src/lib/env.ts guard |
| Code quality | ci.yml quality: eslint (0 warnings), tsc, vitest, build |
| Supply chain | npm audit, OSV-Scanner, Semgrep CE, Dependabot, SHA-pinned actions, exact versions |
| Database safety | db.yml: RLS required on new tables, destructive SQL blocked, pgTAP tests, db lint, type drift |
| Accessibility | Playwright + axe (WCAG 2.2 AA), Lighthouse CI |
| Backups | backup.yml nightly encrypted dump + weekly restore test |
| Agents cannot merge to main | deny rules + guard hook; scripts/merge-to-dev.sh only targets dev |

Start a project: `bash scripts/new-project.sh <slug>` (or /studionpv:new-project). Then docs/setup-checklist.md.
Daily: `npm run dev`, `npm run verify`, `npm run db:start`, `npm run db:test`.
Compliance pack: compliance/README.md. Runbooks: docs/runbooks/. Not legal or audit advice.

GitHub Free note: branch rulesets, environments, CODEOWNERS enforcement, secret scanning and CodeQL are not available
for private repos on Free; the compensating controls above are on by default. GitHub Pro (optional) adds rulesets.
