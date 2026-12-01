# SOC 2 control matrix (AICPA 2017 Trust Services Criteria, revised points of focus 2022)

Source: https://www.aicpa-cima.com/resources/download/2017-trust-services-criteria-with-revised-points-of-focus-2022
Scope recommendation for a solo SMB SaaS: Security (CC1-CC9, mandatory) + Availability (A1) + Confidentiality (C1).
Add Privacy (P1-P8) only if a buyer requires it (DPDP/GDPR work below already covers most of it). Skip Processing
Integrity (PI1) unless you process transactions for clients (e.g. billing calculations).
E = evidence collected automatically; M = manual (agent drafts, founder signs). Loc = where it lives.

| TSC | Criterion (short) | Control in Studio NPV | Evidence | E/M | Loc |
|---|---|---|---|---|---|
| CC1.1 | Integrity and ethical values | Acceptable use policy, code of conduct in policies | signed policy | M | policies/acceptable-use.md |
| CC1.2 | Board oversight | Solo: quarterly external review by advisor | review note | M | evidence/Q/external-review.md |
| CC1.3 | Structure, authority | Roles in infosec policy; agents' permissions in settings.json | policy + settings history | E | policies/, .claude/settings.json |
| CC1.4 | Competence | Founder training log (OWASP, DPDP) | training log | M | evidence/Q/training.md |
| CC1.5 | Accountability | Founder owns controls; gate reports signed | gate reports | E | evidence/Q/release-*.md |
| CC2.1 | Quality information | CI results, dashboards, status.json | CI runs | E | GitHub Actions |
| CC2.2 | Internal communication | Policies in repo; CLAUDE.md rules | Git history | E | repo |
| CC2.3 | External communication | Privacy notice, terms, security.txt, trust page | page versions | E | src/app/privacy, public/.well-known |
| CC3.1-3.4 | Risk assessment, fraud, change | Risk register quarterly; threat model per feature | register + model | M | policies/risk-register.md, threat-model.md |
| CC4.1 | Monitoring of controls | Monthly control check by security agent | check report | E | evidence/Q/control-check-*.md |
| CC4.2 | Deficiencies communicated | Findings -> issues labelled security | issues | E | GitHub issues |
| CC5.1-5.3 | Control activities, technology, policies | Hooks, deny rules, CI gates, policies | config in Git | E | .githooks, .github, .claude |
| CC6.1 | Logical access, encryption | RLS forced, publishable key only, TLS, encrypted backups | pgTAP results, headers | E | supabase/tests, public/_headers |
| CC6.2 | User registration/removal | Supabase Auth flows; contractor onboarding | access inventory | M | access-inventory.md |
| CC6.3 | Role-based access, least privilege | Roles in profiles, is_admin(), column grants | migration + tests | E | supabase/migrations |
| CC6.4 | Physical access | Cloud providers (carve-out, their SOC 2) + Mac FileVault | vendor reports | M | subprocessors.md |
| CC6.5 | Disposal | Retention purge; device wipe procedure | purge function, log | E | migrations, audit_log |
| CC6.6 | External threats | HSTS/CSP, Turnstile, rate limits, MFA | headers, config | E | public/_headers, supabase/config.jsonc |
| CC6.7 | Data in transit/movement | HTTPS only, no data export without approval | headers, guard | E | public/_headers, guard.sh |
| CC6.8 | Malicious software | Dependabot, OSV, npm audit, Semgrep, gitleaks | CI runs | E | .github/workflows |
| CC7.1 | Vulnerability detection | Weekly Dependabot, CI SAST, monthly review | alerts, CI | E | GitHub Security tab |
| CC7.2 | Anomaly monitoring | Sentry, UptimeRobot, push-guard, audit_log | alerts | E | external + ntfy |
| CC7.3-7.5 | Incident evaluate/respond/recover | IR policy, runbook, templates, post-mortem | incident records | M | evidence/Q/incident-*.md |
| CC8.1 | Change management | PR flow, CI gates, founder-only prod merge, release-please | PRs, tags, gate reports | E | GitHub + evidence |
| CC9.1 | Business disruption risk | BCP/DR, backups, restore tests | backup.yml runs | E | GitHub Actions artifacts |
| CC9.2 | Vendor risk | Vendor policy + sub-processor list | list + reviews | M | subprocessors.md |
| A1.1 | Capacity | Free-tier usage watched (Supabase, Actions minutes) | monthly check | E | control-check |
| A1.2 | Backups, recovery infra | Nightly encrypted dumps, 30-day retention | runs | E | backup.yml |
| A1.3 | Recovery testing | Weekly automated restore test; DR drill 2x/year | runs, drill note | E/M | backup.yml, evidence/ |
| C1.1 | Identify/protect confidential info | Data classification in ropa.md, RLS, NDA | ropa, contracts | M | ropa.md, templates/nda.md |
| C1.2 | Dispose confidential info | Retention policy + purge_expired() | function, logs | E | data-retention.md |
| P1-P8 | Notice, choice, collection, use/retention, access, disclosure, quality, monitoring | DPDP/GDPR pack: privacy notice, consent with version, rights requests table, retention purge, sub-processors, grievance | records | E/M | src/app/privacy, rights_requests, ropa.md |
| PI1.1-1.5 | Processing integrity | zod + CHECK constraints, idempotent payment webhooks, tests | tests | E | tests/, supabase/tests |
