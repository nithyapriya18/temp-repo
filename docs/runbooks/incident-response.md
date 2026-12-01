# Incident response runbook (start the clock the moment you notice)
T+0  Note the time (IST) in compliance/evidence/<Q>/incident-<date>.md. Severity SEV1/2/3 (see policy).
T+0  Contain: revoke/rotate exposed keys (secrets-rotation.md); disable the affected function, policy or page
     (Cloudflare: rollback deployment; Supabase: revoke grants / pause project); preserve logs (export, do not delete).
T+1h Assess: what data, how many people, since when, is it ongoing. Check audit_log, Supabase logs, Cloudflare logs, GitHub audit log.
T<6h CERT-In report if reportable (templates/cert-in-incident-report.md).
ASAP Tell the client (contract: within 24h). DPDP: client (Data Fiduciary) notifies affected users and the Board
     without delay; detailed Board report within 72h (templates/breach-*.md). EU users: authority within 72h.
Fix: hotfix/* branch -> PR to main -> gate -> founder merges -> back-merge to dev.
T+7d Post-incident review: timeline, root cause, what control failed, new risk-register rows, tests added.
Never: delete evidence, blame publicly, pay ransom without legal advice, send notices without founder approval.
