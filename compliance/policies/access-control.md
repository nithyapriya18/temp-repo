# Access control policy
Maps to: SOC 2 CC6.1-CC6.3, CC6.6, CC6.7 | ISO A.5.15-A.5.18, A.8.2, A.8.5 | DPDP s.8(5) | GDPR Art.32

- MFA on every account in access-inventory.md (GitHub, Google, Supabase, Cloudflare, Razorpay, Apple ID, domain registrar).
  Prefer passkeys / authenticator app over SMS. Recovery codes in the password manager only.
- Least privilege: product browser code uses publishable keys only; secret keys only in GitHub/Supabase secrets; agents
  run with deny rules + sandbox; Supabase MCP (if used) is read_only and project-scoped.
- Clients own their production accounts (domain, Supabase, Cloudflare, Razorpay); Studio NPV gets member access,
  removed at handover (docs/runbooks/client-handover.md).
- End users: Supabase Auth with email confirmation, strong passwords, TOTP MFA for admins, RLS on every table.
- Reviews: quarterly access review (docs/runbooks/access-review.md) -> evidence/<Q>/access-review-<date>.md.
- Joiners/leavers (contractors): named accounts only, NDA first, access removed same day work ends.
