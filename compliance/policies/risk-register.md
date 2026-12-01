# Risk register
Maps to: SOC 2 CC3.1-CC3.4, CC9.1 | ISO cl.6.1, 8.2 | Reviewed quarterly

| ID | Risk | Likelihood (1-5) | Impact (1-5) | Score | Controls | Owner | Status / review |
|---|---|---|---|---|---|---|---|
| R1 | Secret leaked to repo or bundle | 2 | 5 | 10 | gitleaks pre-commit+CI, check-bundle, deny rules | NV | open, quarterly |
| R2 | RLS gap exposes data | 2 | 5 | 10 | force RLS, pgTAP allow/deny, db lint, gate | NV | open |
| R3 | Unreviewed change reaches main (no rulesets on Free) | 2 | 4 | 8 | hooks, guard, push-guard alert; optional GitHub Pro | NV | accepted until revenue |
| R4 | Data loss (Free has no backups) | 2 | 5 | 10 | nightly encrypted dump + weekly restore test | NV | open |
| R5 | Prompt injection via scraped content | 3 | 3 | 9 | untrusted-content rule, no-send/no-spend, deny rules | NV | open |
| R6 | Malicious dependency / plugin | 2 | 4 | 8 | lockfile, OSV, Dependabot, SHA-pinned actions, vetted plugins | NV | open |
| R7 | Free project paused at client demo | 3 | 2 | 6 | heartbeat, Pro for paying clients | NV | open |
| R8 | Founder unavailable | 2 | 4 | 8 | emergency kit, client-owned accounts | NV | open |
| R9 | Missed breach deadline (6h/72h) | 1 | 5 | 5 | runbook, templates, urgent alerts | NV | open |
