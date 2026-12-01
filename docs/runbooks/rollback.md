# Rollback runbook
Frontend: Cloudflare dashboard > Workers & Pages > project > Deployments > previous production > Rollback (instant).
Database: never "down" migrate in prod. Write a forward fix migration on hotfix/* -> PR to main. If data was damaged:
use the pre-migration encrypted dump artifact from migrate.yml (backup-restore.md) into a new project, copy needed rows.
Then revert the bad commit on dev via a normal PR so dev and main agree.
