# Security questionnaire answers (CAIQ-lite) - honest, current answers for SMB buyers
| Question | Answer |
|---|---|
| Do you have a SOC 2 / ISO 27001 report? | Not yet. Controls are mapped to SOC 2 TSC and evidence is collected continuously; report available on request: control matrix. |
| Where is data stored? | Supabase [region]; hosting on Cloudflare global network. |
| Encryption? | TLS 1.2+ in transit (HSTS); provider-managed encryption at rest; backups encrypted with age. |
| Access control? | MFA on all admin accounts; least privilege; database row-level security on every table. |
| Change management? | All changes via pull requests, automated tests and security scans; production releases approved by the founder. |
| Vulnerability management? | Dependabot, OSV-Scanner, npm audit, Semgrep SAST, secret scanning (gitleaks) on every change. |
| Backups / DR? | Nightly encrypted backups, 30-day retention, weekly automated restore test. RPO 24h / RTO 8h. |
| Incident response? | Documented runbook; client notice within 24h; DPDP/CERT-In timelines followed. |
| Sub-processors? | See sub-processor list. |
| Data retention and deletion? | Defined per data type; automatic purge; deletion on request. |
| Pen test? | Automated scanning; third-party pen test on request at client cost. |
| Insurance? | [none / cyber policy details]. |
