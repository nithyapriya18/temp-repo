---
description: Finish the current task - verify, push the feature branch, open a PR to dev, wait for CI, merge to dev if green
---
Follow the npv-git-flow skill exactly in the current project:
1. Refuse if the current branch is main or dev.
2. npm run verify (and `npx supabase db reset && npx supabase test db` if supabase/ changed). Fix until green.
3. git push -u origin <branch>; gh pr create --base dev with a Conventional Commit title and the template filled honestly.
4. gh pr checks <n> --watch. On failure read only `gh run view <id> --log-failed | tail -80`, fix, push once more.
5. All green: bash scripts/merge-to-dev.sh <n>. Report the PR link and the staging URL.
