# Data retention and deletion policy
Maps to: SOC 2 C1.2, P4.2, P4.3 | ISO A.5.33, A.8.10 | DPDP s.8(7) erasure when purpose served + Rules | GDPR Art.5(1)(e), 17

| Data | Retention | How deleted |
|---|---|---|
| Enquiries (name, email, message) | 12 months from submission | purge_expired() daily (pg_cron) |
| Audit log | 1 year (meets DPDP Rules log retention as understood; confirm) | purge_expired() |
| Closed rights requests | 3 years (proof of compliance) | purge_expired() |
| Accounts | until deletion request or 3 years inactive (notify 48 hours before) | admin procedure |
| Backups | 30 days | artifact expiry |
| Invoices / GST records | as required by GST law (confirm with CA) | accounting system |
| ICT logs (CERT-In) | 180 days in India | provider retention settings |
Rights requests: account page -> rights_requests table -> answer within 30 days (published), log the outcome.
