# Backup and restore runbook
Backups: .github/workflows/backup.yml nightly 02:30 IST -> roles.sql, schema.sql, data.sql, encrypted with age to
BACKUP_AGE_RECIPIENT, kept 30 days as private workflow artifacts. Weekly job restores into a throwaway local database.
Restore (founder, on the Mac):
1. gh run list --workflow backup.yml; gh run download <run-id> -n <artifact-name>
2. age -d -i ~/.studionpv-backup.key backup.tar.gz.age | tar xz
3. Target: a NEW Supabase project (never overwrite prod blindly). Get its Session pooler URL.
4. psql --single-transaction --variable ON_ERROR_STOP=1 --file roles.sql --file schema.sql \
     --command 'SET session_replication_role = replica' --file data.sql --dbname "<new-db-url>"
5. Point the app (Cloudflare env vars) at the new project after checks; record in evidence/.
Supabase guide: https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
