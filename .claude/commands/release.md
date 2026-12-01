---
description: Open the dev -> main release PR and run the security & compliance gate on it
disable-model-invocation: true
---
In the current project: bash scripts/release.sh (opens or reuses the dev -> main PR; never merges).
Then run the security-compliance agent on that PR number and show me the verdict and the evidence file path.
If PASS: tell me to review staging at https://dev.<slug>.pages.dev and merge in GitHub with "Create a merge commit".
If FAIL: list the fixes as tasks for the next build session. Never merge to main yourself.
