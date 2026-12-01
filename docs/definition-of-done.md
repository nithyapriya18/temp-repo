# Definition of Done and quality gates per stage
| Stage | Gate (must be true to move on) | Checked by |
|---|---|---|
| Idea | 3+ independent pain signals with links; benchmark score >= threshold; no red-flag data | analyst + benchmark scorer |
| Spec | 1-page spec, scope fixed, price agreed, threat model rows, data map rows, compliance red flags cleared | planner + pricing + security agent |
| Build (each PR) | npm run verify green; RLS + pgTAP; ropa/subprocessors/CSP updated; PR template honest; CI green | CI + builder; merge-to-dev.sh |
| Release (dev->main) | e2e + axe + Lighthouse pass; security gate PASS; staging checked by founder; migrations additive | CI + security agent + founder |
| Launch (client go-live) | project-checklist 10/10; DPA + contract signed; client-owned accounts; backups + uptime + Sentry on | security agent + founder |
| Sell / handover | invoice (GST) issued; handover checklist; access removed; testimonial asked | founder |
