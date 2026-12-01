# Secrets rotation runbook (on leak, on contractor exit, at handover, and yearly)
| Secret | Where it lives | Rotate in | Then update |
|---|---|---|---|
| Supabase secret key (sb_secret_) | Edge Function secrets | Supabase > Settings > API keys: create new, deploy, delete old | supabase secrets set (founder terminal) |
| Supabase DB password | password manager | Supabase > Database > Reset password | GitHub secrets STAGING_/PROD_DB_URL |
| SUPABASE_ACCESS_TOKEN | GitHub secret | supabase.com/dashboard/account/tokens: revoke + create | gh secret set |
| Razorpay key secret / webhook secret | Edge Function secrets | Razorpay dashboard > API keys / webhooks | supabase secrets set |
| GitHub tokens (gh) | macOS Keychain | gh auth refresh / revoke in GitHub settings | - |
| ntfy topic | macOS Keychain + phone app | pick a new random topic | security add-generic-password -U ...; NTFY_TOPIC secret |
| age backup key | password manager | age-keygen new pair | BACKUP_AGE_RECIPIENT secret; keep old private key until old backups expire |
After rotation: confirm old secret no longer works; record date (no values) in evidence/<Q>/rotation-<date>.md.
Leaked in Git history: rotate first (history rewrite does not un-leak), then clean if needed.
