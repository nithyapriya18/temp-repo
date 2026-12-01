# Business continuity and disaster recovery policy
Maps to: SOC 2 A1.1-A1.3, CC7.5, CC9.1 | ISO A.5.29-A.5.30, A.8.13-A.8.14

- Targets per product (default): RPO 24 hours, RTO 8 hours. Paying clients needing better: Supabase Pro (PITR) on
  their account.
- Backups: nightly encrypted (age) dump of roles, schema and data via GitHub Actions (Supabase Free has no backups);
  30-day retention as private artifacts; weekly automated restore test into a throwaway database.
- Code: GitHub + local clones; HQ repo private on GitHub. Secrets re-creatable from the password manager.
- Free-tier pausing: inactive Free projects pause after ~7 days; heartbeat in backup.yml keeps prod active; paid
  clients on Pro. Restore procedure: docs/runbooks/backup-restore.md and supabase-pausing.md.
- Founder unavailable: sealed emergency access note (password manager emergency kit) with a trusted person.
- Test: restore test weekly (CI), full DR drill twice a year -> evidence/.
