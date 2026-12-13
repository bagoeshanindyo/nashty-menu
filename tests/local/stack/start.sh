#!/usr/bin/env bash
# Local stand-in for Supabase, for trying the dashboard without a real project.
# Postgres 16 (port 54329) + PostgREST (port 54330) + gateway.mjs (port 54321: auth, storage, REST).
# Usage: POSTGREST=/path/to/postgrest tests/local/stack/start.sh   (stop with stop.sh)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
BIN=/usr/lib/postgresql/16/bin
DIR="${STACK_DIR:-/tmp/nashty-stack}"
SECRET="local-dev-secret-local-dev-secret-0123"
rm -rf "$DIR"; mkdir -p "$DIR/storage"
if [ "$(id -u)" = "0" ]; then RUN="su postgres -c"; chown -R postgres "$DIR"; else RUN="bash -c"; fi
$RUN "$BIN/initdb -D $DIR/data -A trust -U postgres >/dev/null"
$RUN "$BIN/pg_ctl -D $DIR/data -o '-k $DIR -p 54329 -c listen_addresses=localhost' -l $DIR/pg.log start >/dev/null"
PSQL="psql -h localhost -p 54329 -U postgres -d postgres -v ON_ERROR_STOP=1 -q"
$PSQL -f "$ROOT/tests/local/fake_supabase.sql"
$PSQL -f "$ROOT/supabase/migrations/001_schema.sql"
$PSQL -f "$ROOT/supabase/migrations/002_seed.sql"
$PSQL <<SQL
create role authenticator login noinherit;
grant anon, authenticated to authenticator;
insert into public.staff(user_id, email, display_name, role) values
  ('00000000-0000-4000-a000-000000000001', 'owner@test.local', 'Owner 1', 'owner'),
  ('00000000-0000-4000-a000-000000000002', 'operator@test.local', 'Kasir 1', 'operator');
update public.menu_items set is_visible = true;
SQL
cat > "$DIR/postgrest.conf" <<CONF
db-uri = "postgres://authenticator@localhost:54329/postgres"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$SECRET"
server-port = 54330
CONF
"${POSTGREST:-postgrest}" "$DIR/postgrest.conf" > "$DIR/postgrest.log" 2>&1 &
echo $! > "$DIR/postgrest.pid"
JWT_SECRET="$SECRET" STORAGE_DIR="$DIR/storage" node "$ROOT/tests/local/stack/gateway.mjs" > "$DIR/gateway.log" 2>&1 &
echo $! > "$DIR/gateway.pid"
sleep 1.5
echo "Stack ready: VITE_SUPABASE_URL=http://localhost:54321"
echo "VITE_SUPABASE_ANON_KEY=$(JWT_SECRET="$SECRET" node "$ROOT/tests/local/stack/gateway.mjs" --anon-key)"
