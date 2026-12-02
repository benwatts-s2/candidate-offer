#!/usr/bin/env bash
# Runs the migrations and RLS tests against a throwaway local Postgres.
# Needs PostgreSQL server binaries (initdb, pg_ctl). No Docker or Supabase CLI.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
PORT="${PGPORT_TEST:-54329}"
WORK="$(mktemp -d)"
chmod 777 "$WORK"
RUN=""
if [ "$(id -u)" = "0" ]; then RUN="su postgres -s /bin/bash -c"; fi
run() { if [ -n "$RUN" ]; then $RUN "$*"; else bash -c "$*"; fi; }

cleanup() { run "$PGBIN/pg_ctl -D $WORK/data -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT

run "$PGBIN/initdb -D $WORK/data -U postgres -A trust" >/dev/null
run "$PGBIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK -c listen_addresses=' -l $WORK/log -w start" >/dev/null

PSQL="psql -h $WORK -p $PORT -U postgres -v ON_ERROR_STOP=1 -q"
$PSQL -d postgres -c "create database offer_test" >/dev/null
$PSQL -d offer_test -f "$ROOT/supabase/tests/auth_stub.sql" >/dev/null
for f in "$ROOT"/supabase/migrations/*.sql; do $PSQL -d offer_test -f "$f" >/dev/null; done
$PSQL -d offer_test -f "$ROOT/supabase/seed.sql" >/dev/null
$PSQL -d offer_test -o /dev/null -f "$ROOT/supabase/tests/rls_test.sql" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'
test "${PIPESTATUS[0]}" -eq 0
