#!/usr/bin/env bash
DIR="${STACK_DIR:-/tmp/nashty-stack}"
for p in gateway postgrest; do [ -f "$DIR/$p.pid" ] && kill "$(cat "$DIR/$p.pid")" 2>/dev/null; done
if [ "$(id -u)" = "0" ]; then su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D $DIR/data stop -m fast" >/dev/null 2>&1
else /usr/lib/postgresql/16/bin/pg_ctl -D "$DIR/data" stop -m fast >/dev/null 2>&1; fi
echo stopped
