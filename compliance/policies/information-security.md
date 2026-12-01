# Information security policy
Owner: Nithyapriya Veeraraghavan (founder, security owner) | Version 1.0 | Approved: [date] | Review: yearly
Maps to: SOC 2 CC1.1-CC1.5, CC2.1, CC5.3 | ISO 27001:2022 cl.5.2, A.5.1 | DPDP s.8(5) reasonable security safeguards

1. Purpose: protect client and end-user data (confidentiality, integrity, availability) and meet DPDP, CERT-In and contracts.
2. Scope: Studio NPV accounts (GitHub, Supabase, Cloudflare, Razorpay, Google, Claude), the MacBook, every product repo.
3. Principles: least privilege; secure by default (RLS on, MFA on, deny-by-default agents); everything in Git; every
   change through a PR; automated checks before human approval; evidence kept automatically.
4. Roles: Founder = owner of all controls and the only approver of production changes. AI agents = tooling under her
   control with deny-listed permissions; they cannot approve their own work into production.
   Segregation of duties (solo): compensated by mandatory CI gates, the security-compliance agent review, and a
   quarterly external review by a trusted peer/advisor (record in evidence/).
5. Required controls: see access-control, change-management, secure development (CLAUDE.md + npv-security-baseline),
   incident-response, bcp-dr, vendor-management, data-retention, acceptable-use, risk-register.
6. Device: FileVault on, firewall on, auto-updates on, screen lock <= 5 min, Touch ID, no shared user accounts.
7. Exceptions: written in risk-register.md with an expiry date. Violations: fix, record, and review the control.
