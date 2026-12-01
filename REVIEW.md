# REVIEW.md: what every review of this repo checks (code-reviewer agent, built-in /code-review, humans)
Severity: BLOCKER (must fix before merge) / MAJOR (fix or ticket before release) / skip nits. Low noise:
don't comment on style the linter already enforces. Every finding cites file:line and how to reproduce.

## BLOCKERS
1. Tenant isolation: every query on tenant/user data is scoped (RLS policy using auth.uid() / org_id, and
   the app never passes a client-supplied tenant id without checking membership). New table = RLS enabled
   + forced + explicit grants + pgTAP test proving user A can't read/write user B's rows.
2. Required tests: every new API route, server action, edge function or RPC has an integration test
   (happy path + unauthorised + invalid input). Every bug fix has a regression test. No test = no merge.
3. Money is server-side: prices, discounts, totals, GST and payment status are computed/verified on the
   server (or by Razorpay webhook with signature check), never trusted from the browser.
4. Auth: password reset / magic links expire and are single-use; sessions rotate on login; no user
   enumeration in error messages; rate limits on login, signup, reset, OTP and public forms;
   session cookies are httpOnly + Secure + SameSite; a "log out of all devices" path revokes every
   refresh token.
5. Secrets: none in code, logs, URLs or client bundles (only publishable keys in the browser). Gitleaks green.
6. Input/output: validated with zod on the client AND enforced by Postgres CHECKs/RLS; no
   dangerouslySetInnerHTML with user data; CSP unchanged or tightened; CSRF protection on cookie-auth mutations.
7. Production hygiene: no debug mode, verbose errors, source maps with secrets, test accounts or seed
   data in prod; HTTPS only; security headers present.
8. Dependencies: no new dependency without a reason in the PR; pinned exact; no postinstall surprises
   (check `npm pkg get scripts` of the new package); npm audit high = 0.
9. Personal data (DPDP/GDPR): new fields are in compliance/data-map.md with purpose + retention; consent
   recorded with notice version; erasure path still works.

10. Feature flags: new flags default off in prod, have a named owner and a kill switch, and are listed
    on the release PR. Leftover or always-on flags with no owner are a BLOCKER.

## HUMAN REVIEW REQUIRED (an agent wrote this PR, so Nithyapriya reviews before merge)
Changes to auth, billing/payments, RLS/migrations, CI workflows, .claude/ hooks or settings, CODEOWNERS,
or compliance/. Claude reviews never count as the approval for these.

## MAJOR
Performance regressions (Lighthouse < 90, bundle growth > 10%), missing a11y (axe serious), missing
logs/audit entries for admin actions (CERT-In 180-day logs), unclear error states.
