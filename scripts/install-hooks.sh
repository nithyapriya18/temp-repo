#!/usr/bin/env bash
# Run once after cloning. Points git at the versioned hooks and checks gitleaks.
set -euo pipefail
git config core.hooksPath .githooks
chmod +x .githooks/* .claude/hooks/*.sh
command -v gitleaks >/dev/null || { echo "Install gitleaks: brew install gitleaks"; exit 1; }
echo "hooks installed: pre-commit (secrets, .env, branch), commit-msg (conventional), pre-push (no main/dev, no force)"
