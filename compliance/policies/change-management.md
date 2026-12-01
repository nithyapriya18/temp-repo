# Change management policy
Maps to: SOC 2 CC8.1, CC7.1 | ISO A.8.25-A.8.33 | SOC 1 ITGC "program change"

- All changes via Git. Feature branches -> PR to dev (CI: policy, quality, security, db, e2e as relevant) -> staging ->
  release PR dev -> main reviewed by the security-compliance agent and merged ONLY by the founder.
- Emergency change: hotfix/* PR to main, same CI, founder merges, back-merge to dev the same day, record in evidence/.
- Database: migrations in repo, additive by default; destructive SQL needs the db-destructive-approved label;
  production migrations run only from CI after an encrypted backup.
- Free-plan limitation: GitHub Free private repos cannot enforce branch rulesets. Compensating controls: local
  pre-commit/pre-push hooks, Claude guard hook + deny rules, push-guard workflow alert, weekly review of main history.
  Upgrade path: GitHub Pro (optional, USD 4/month) enables rulesets on private repos.
- Evidence: PRs, CI runs, release tags, CHANGELOG, evidence/<Q>/release-<v>-security-gate.md.
