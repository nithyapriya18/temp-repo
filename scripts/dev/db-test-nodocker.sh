#!/usr/bin/env bash
# Apply migrations + seed to a throwaway Postgres and run the pgTAP RLS tests. No Docker needed.
set -euo pipefail
PGBIN="${PGBIN:-$(find /usr/lib/postgresql -maxdepth 2 -name bin -type d 2>/dev/null | sort -V | tail -1)}"
tmp=$(mktemp -d); port=54999
"$PGBIN/initdb" -D "$tmp" -U postgres -A trust >/dev/null
"$PGBIN/pg_ctl" -D "$tmp" -o "-p $port -k $tmp" -l "$tmp/log" start >/dev/null
trap '"$PGBIN/pg_ctl" -D "$tmp" stop -m immediate >/dev/null; rm -rf "$tmp"' EXIT
psql() { command psql -h "$tmp" -p "$port" -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
psql -c "create database app" >/dev/null
psql -d app -f scripts/dev/stub-supabase.sql >/dev/null
for f in supabase/migrations/*.sql; do psql -d app -f "$f" >/dev/null; done
psql -d app -f supabase/seed.sql >/dev/null
pg_prove -h "$tmp" -p "$port" -U postgres -d app supabase/tests/*.sql
