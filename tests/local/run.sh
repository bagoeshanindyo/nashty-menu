#!/usr/bin/env bash
# Runs the migrations and security tests against a throwaway local Postgres 16.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BIN=/usr/lib/postgresql/16/bin
DIR="$(mktemp -d)"
trap '"$BIN/pg_ctl" -D "$DIR/data" stop -m fast >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
if [ "$(id -u)" = "0" ]; then RUN="su postgres -c"; chown -R postgres "$DIR"; else RUN="bash -c"; fi
$RUN "$BIN/initdb -D $DIR/data -A trust -U postgres >/dev/null"
$RUN "$BIN/pg_ctl -D $DIR/data -o '-k $DIR -p 54329 -c listen_addresses=' -l $DIR/log start >/dev/null"
PSQL="psql -h $DIR -p 54329 -U postgres -d postgres -v ON_ERROR_STOP=1 -q"
$PSQL -f "$ROOT/tests/local/fake_supabase.sql"
$PSQL -f "$ROOT/supabase/migrations/001_schema.sql"
$PSQL -f "$ROOT/supabase/migrations/002_seed.sql"
$PSQL -f "$ROOT/supabase/migrations/004_lock_functions.sql"
$PSQL -f "$ROOT/supabase/migrations/005_menu_revision.sql"
$PSQL -f "$ROOT/supabase/migrations/006_price_list_sync.sql"
$PSQL -f "$ROOT/supabase/migrations/007_vanilla_milkshake_price.sql"
$PSQL -f "$ROOT/supabase/migrations/008_modifiers.sql"
$PSQL -f "$ROOT/supabase/migrations/009_orders.sql"
$PSQL -c "select count(*) as items from public.menu_items; select count(*) as categories from public.menu_categories;"
psql -h "$DIR" -p 54329 -U postgres -d postgres -q -f "$ROOT/tests/local/rls_test.sql"
