---
name: npv-security-baseline
description: Studio NPV secure-coding baseline (OWASP ASVS 5.0 L1 + selected L2, OWASP Top 10 2025, OWASP LLM Top 10, Supabase RLS, secrets, headers, supply chain). Use when designing, building or reviewing any product code, migration, auth flow, payment or AI feature.
---
# Security baseline (each line maps to a CI check, hook or review item)

Threat model first: compliance/threat-model.md per project, STRIDE-lite table per entry point
(Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege) with the control.

Access control (OWASP A01, ASVS V8)
- Every table: `enable` + `force row level security`, explicit column GRANTs, policies with `(select auth.uid())`.
- Admin checks via `public.is_admin()` (security definer, `set search_path = ''`). pgTAP tests for allow AND deny.
- Browser gets ONLY the publishable key. Secret/service_role keys live in Edge Function secrets; `scripts/check-bundle.sh`
  and the env guard fail the build if one leaks.

Auth (A07, ASVS V6/V7): email confirmation on; 12+ char passwords with classes; TOTP MFA (required for admins);
Supabase rate limits; CAPTCHA (Cloudflare Turnstile, free) on sign-up/sign-in; PKCE; short JWT expiry; refresh rotation.

Input and output (A03/A05 injection, ASVS V1/V2): zod on the client, CHECK constraints in Postgres; no `dangerouslySetInnerHTML`;
parameterised queries only (supabase-js); generic error messages to users.

Headers (A02 misconfiguration): public/_headers sets HSTS, CSP (no third-party script without a CSP + sub-processor entry),
frame-ancestors none, nosniff, Referrer-Policy, Permissions-Policy, COOP.

Secrets: gitleaks pre-commit + CI; never in files Claude reads; rotation runbook docs/runbooks/secrets-rotation.md.

Supply chain (A03 2025 software supply chain): exact versions + lockfile, `npm ci`, npm audit (high) + OSV-Scanner +
Dependabot weekly into dev, GitHub Actions pinned by commit SHA, Semgrep CE SAST, only vetted Claude plugins/MCP servers.

Logging (A09, ASVS V16): append-only audit_log via triggers, 1-year retention; no secrets or full card/ID numbers in logs.

Payments: Razorpay hosted Checkout/Payment Links only (card data never touches our code; PCI scope minimised),
webhook signature verified in an Edge Function, idempotent order updates, test mode until she approves live keys.

AI features (OWASP LLM Top 10 2025): treat model output as untrusted (LLM05), never give the model tools that write,
send or spend without a human step (LLM06 excessive agency), keep system prompts free of secrets (LLM07),
filter retrieved content for injection (LLM01), cap tokens/cost (LLM10).

Accessibility: WCAG 2.2 AA - labels, focus visible, 4.5:1 contrast, keyboard only, axe in Playwright, Lighthouse a11y >= 0.95.
