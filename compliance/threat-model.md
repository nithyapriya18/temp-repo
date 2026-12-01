# Threat model (STRIDE-lite) - one row per entry point; update with each feature
| Entry point | S Spoofing | T Tampering | R Repudiation | I Info disclosure | D Denial of service | E Elevation | Controls / tests |
|---|---|---|---|---|---|---|---|
| Enquiry form (anon insert) | n/a | markup/oversize input | no log | anon cannot read | spam flood | n/a | zod + CHECK, Turnstile, rate limit, RLS no-select, rls.test.sql |
| Login (email OTP/password) | credential stuffing | n/a | auth logs | user enumeration | OTP flood | n/a | Supabase rate limits, Turnstile, generic messages, MFA |
| Account page | session theft | profile edit | audit_log | other users' data | n/a | role change | RLS owner-only, column grants (no role), pgTAP |
| Admin views | admin phishing | n/a | audit_log | bulk export | n/a | n/a | MFA required, is_admin(), audit triggers |
| Payment webhook (Edge Function) | forged webhook | amount change | log | n/a | replay | n/a | signature verify, idempotency key, amount from server |
| AI feature (if any) | n/a | prompt injection | log prompts (no PII) | system prompt leak | token cost abuse | tool misuse | LLM Top 10 controls in npv-security-baseline |
