# Record of processing activities (data map) - update in the same PR as any data change
| Activity | Data categories | Data principals | Purpose | Basis (DPDP/GDPR) | Retention | Storage / region | Processors |
|---|---|---|---|---|---|---|---|
| Website enquiry | name, email, message, consent version | prospects | reply to enquiry | consent (s.6) / Art.6(1)(a) | 12 months | Supabase [region] | Supabase, Cloudflare |
| Showcase tool email (lead) | email, tool used, consent version, marketing opt-in | visitors of free tools | send the requested result; monthly updates only if opted in | consent (s.6) / Art.6(1)(a), separate opt-in for marketing | 90 days without marketing consent (purge_stale_leads); until unsubscribe otherwise | Supabase [region] | Supabase, Cloudflare |
| User account | email, display name, MFA factor | users | provide the service | consent / contract | until deletion | Supabase [region] | Supabase |
| Rights requests | user id, type, details | users | comply with rights | legal obligation | 3 years after close | Supabase | Supabase |
| Audit log | user id, action, record id | users, admins | security, accountability | legitimate use (s.7) / Art.6(1)(c),(f) | 1 year | Supabase | Supabase |
| Errors | technical data, pseudonymous ids | users | fix errors | legitimate use / Art.6(1)(f) | 30-90 days | Sentry (if enabled) | Sentry |
