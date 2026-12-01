# Credential and account handover checklist (end of project)
- [ ] Client created/owns: domain registrar, Cloudflare account, Supabase org/project, Razorpay, GitHub org/repo, email.
- [ ] Transfer repo: Settings > Transfer to client org (or client forks); keep a backup only if contract allows.
- [ ] Rotate every secret Studio NPV ever saw (docs/runbooks/secrets-rotation.md) and confirm with client.
- [ ] Remove Studio NPV from: GitHub, Cloudflare, Supabase, Razorpay, analytics, Sentry, UptimeRobot.
- [ ] Hand over: README, runbooks, compliance/ folder, backup decryption key (client generates its own age key).
- [ ] Delete client personal data held by Studio NPV (local, backups, artifacts) and record it.
- [ ] Signed handover note in compliance/evidence/<Q>/handover-<client>.md
