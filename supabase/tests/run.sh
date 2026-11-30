#!/usr/bin/env bash
# Runs the RLS / safeguard suite against a scratch database on a local Postgres 15+.
# Uses standard libpq env vars: PGHOST, PGPORT, PGUSER (superuser needed to create roles).
# Example: PGHOST=localhost PGUSER=postgres bash supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB="forma_rls_test_$$"
psql -d postgres -q -c "create database $DB"
trap 'psql -d postgres -q -c "drop database if exists $DB" >/dev/null' EXIT
psql -d "$DB" -q -v ON_ERROR_STOP=1 -f tests/supabase_shim.sql
for f in migrations/*.sql; do psql -d "$DB" -q -v ON_ERROR_STOP=1 -f "$f"; done
psql -d "$DB" -q -v ON_ERROR_STOP=1 -tA -f tests/rls_test.sql 2>&1 | grep -E "ok - |FAIL|PASSED|ERROR" | sed 's/^psql:[^ ]* NOTICE:  //'
