# Release runbook (dev -> main)
1. Staging (https://dev.<slug>.pages.dev) checked by hand on phone + laptop: main flows, forms, login, payment (test mode).
2. Merge the release-please PR on dev if you want a new version number.
3. bash scripts/release.sh -> opens "release: vX.Y.Z" PR dev -> main. CI + e2e + Lighthouse run.
4. /release (or /studionpv:release) -> security-compliance agent writes the gate report. PASS required.
5. You merge in GitHub with "Create a merge commit". migrate.yml backs up prod and applies migrations.
6. Check production URL, Sentry, UptimeRobot. If broken: rollback.md.
