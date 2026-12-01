# Project compliance checklist (score feeds benchmark sheet column "Compliance readiness" 0-10)
Project: [slug] | Client: [name] | Data: [none / contact / accounts / payments / children / health] | Date: [ ]
| # | Item | Points | Done |
|---|---|---|---|
| 1 | Threat model rows for every entry point | 1 | [ ] |
| 2 | RLS forced on all tables + pgTAP allow/deny green | 1 | [ ] |
| 3 | Privacy notice filled (DPDP items + GDPR if EU) + consent version recorded | 1 | [ ] |
| 4 | ropa.md + subprocessors.md current; Supabase region chosen | 1 | [ ] |
| 5 | Retention + purge in place; rights request flow tested | 1 | [ ] |
| 6 | Backups running + one restore test passed | 1 | [ ] |
| 7 | Headers/CSP A grade (securityheaders.com), HTTPS, security.txt | 1 | [ ] |
| 8 | WCAG 2.2 AA: axe clean, Lighthouse a11y >= 0.95 | 1 | [ ] |
| 9 | Contract with security clauses + DPA signed; client owns prod accounts | 1 | [ ] |
| 10 | Security gate PASS report filed in evidence/ | 1 | [ ] |
Red flags (stop and ask a lawyer): children's data, health/financial data, cross-border transfer to restricted country,
significant data fiduciary indicators, biometric data.
