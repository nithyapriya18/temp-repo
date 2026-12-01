#!/usr/bin/env bash
# Fails the build if a server-only secret could have reached the static bundle.
set -euo pipefail
dir="${1:-out}"
[ -d "$dir" ] || { echo "check-bundle: $dir not found (run npm run build first)"; exit 1; }
if grep -rIlE 'sb_secret_[A-Za-z0-9_-]{10,}|SUPABASE_SERVICE_ROLE_KEY=|SUPABASE_DB_PASSWORD=|RAZORPAY_KEY_SECRET=|-----BEGIN [A-Z ]*PRIVATE KEY-----' "$dir"; then
  echo "check-bundle: FAIL - server-only secret or marker found in $dir (files above)"; exit 1
fi
# Any JWT in the bundle must not carry role=service_role
while IFS= read -r tok; do
  payload=$(printf '%s' "$tok" | cut -d. -f2 | tr '_-' '/+')
  pad=$(( (4 - ${#payload} % 4) % 4 )); payload="$payload$(printf '%*s' "$pad" '' | tr ' ' '=')"
  if printf '%s' "$payload" | base64 -d 2>/dev/null | grep -q '"role":"service_role"'; then
    echo "check-bundle: FAIL - service_role JWT in bundle"; exit 1
  fi
done < <(grep -rhoE 'eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+' "$dir" || true)
echo "check-bundle: OK"
