#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
BASEDIR=${MARIADB_TEST_BASE:-/usr}
MARIADBD="$BASEDIR/sbin/mariadbd"
INSTALL_DB="$BASEDIR/bin/mariadb-install-db"
CLIENT="$BASEDIR/bin/mariadb"
if [ ! -x "$CLIENT" ]; then CLIENT="$BASEDIR/bin/mysql"; fi
if [ ! -x "$MARIADBD" ] || [ ! -x "$INSTALL_DB" ] || [ ! -x "$CLIENT" ]; then
    echo 'RESULT: PASS 0 / FAIL 0 / SKIP 1 (MariaDB server/client tools unavailable)'
    exit 0
fi

TEST_ROOT=$(mktemp -d /tmp/rss-deadline-db.XXXXXX)
DATA_DIR="$TEST_ROOT/data"
SOCKET="$TEST_ROOT/db.sock"
SERVER_PID=''
mkdir -p "$DATA_DIR"

cleanup() {
    if [ -n "$SERVER_PID" ]; then
        kill "$SERVER_PID" 2>/dev/null || true
        wait "$SERVER_PID" 2>/dev/null || true
    fi
    find "$TEST_ROOT" -depth -mindepth 1 -delete 2>/dev/null || true
    rmdir "$TEST_ROOT" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

if ! "$INSTALL_DB" --no-defaults --basedir="$BASEDIR" --datadir="$DATA_DIR" --auth-root-authentication-method=normal --skip-test-db >"$TEST_ROOT/install.log" 2>&1; then
    echo 'FAIL: isolated MariaDB initialization' >&2
    cat "$TEST_ROOT/install.log" >&2
    exit 1
fi
# Use the real client SQL parser, including multiple statements per line.
# Explicit private socket and no TCP: never connect to the system database.
"$MARIADBD" --no-defaults --basedir="$BASEDIR" --datadir="$DATA_DIR" --user="$(id -un)" --wsrep-on=OFF --innodb-use-native-aio=0 --skip-networking --socket="$SOCKET" --pid-file="$TEST_ROOT/db.pid" >"$TEST_ROOT/server.log" 2>&1 &
SERVER_PID=$!
n=0
until "$CLIENT" --no-defaults --protocol=SOCKET --socket="$SOCKET" -u root -e 'SELECT 1' >/dev/null 2>&1; do
    n=$((n+1))
    if [ "$n" -ge 100 ] || ! kill -0 "$SERVER_PID" 2>/dev/null; then
        echo 'FAIL: isolated MariaDB startup' >&2
        cat "$TEST_ROOT/server.log" >&2
        exit 1
    fi
    sleep .1
done

{
    printf '%s\n' 'CREATE DATABASE deadline_test;' 'USE deadline_test;' 'CREATE TABLE qa_calendar_event (calendar_event_id INT PRIMARY KEY);' 'CREATE TABLE qa_calendar_event_exception (calendar_event_exception_id INT PRIMARY KEY);' 'INSERT INTO qa_calendar_event VALUES (1);' 'INSERT INTO qa_calendar_event_exception VALUES (1);'
    sed "s/SET @table_prefix = 'ig_';/SET @table_prefix = 'qa_';/" "$ROOT/database/migrations/032_v1_41_calendar_deadline.sql"
    sed "s/SET @table_prefix = 'ig_';/SET @table_prefix = 'qa_';/" "$ROOT/database/migrations/032_v1_41_calendar_deadline.sql"
    printf '%s\n' 'SET @ok = ((SELECT calendar_event_deadline_highlight FROM qa_calendar_event WHERE calendar_event_id=1)=0 AND (SELECT calendar_event_exception_deadline_highlight IS NULL FROM qa_calendar_event_exception WHERE calendar_event_exception_id=1));' "SET @sql=IF(@ok,'SELECT 1','SELECT * FROM deadline_defaults_assertion_failed');" 'PREPARE assertion_stmt FROM @sql;' 'EXECUTE assertion_stmt;' 'DEALLOCATE PREPARE assertion_stmt;'
    sed "s/SET @table_prefix = 'ig_';/SET @table_prefix = 'invalid-prefix';/" "$ROOT/database/migrations/032_v1_41_calendar_deadline.sql"
    printf '%s\n' "SET @sql=IF((SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE())=2,'SELECT 1','SELECT * FROM invalid_prefix_assertion_failed');" 'PREPARE assertion_stmt FROM @sql;' 'EXECUTE assertion_stmt;' 'DEALLOCATE PREPARE assertion_stmt;'
    sed "s/SET @table_prefix = 'rss_';/SET @table_prefix = 'fresh_';/" "$ROOT/database/schema.sql"
    printf '%s\n' "SET @ok=((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND ((TABLE_NAME='fresh_calendar_event' AND COLUMN_NAME='calendar_event_deadline_highlight') OR (TABLE_NAME='fresh_calendar_event_exception' AND COLUMN_NAME='calendar_event_exception_deadline_highlight')))=2);" "SET @sql=IF(@ok,'SELECT 1','SELECT * FROM fresh_deadline_assertion_failed');" 'PREPARE assertion_stmt FROM @sql;' 'EXECUTE assertion_stmt;' 'DEALLOCATE PREPARE assertion_stmt;'
} > "$TEST_ROOT/input.sql"
if ! "$CLIENT" --no-defaults --protocol=SOCKET --socket="$SOCKET" -u root --default-character-set=utf8mb4 --batch < "$TEST_ROOT/input.sql" > "$TEST_ROOT/client.log" 2>&1; then
    echo 'FAIL: isolated MariaDB SQL execution' >&2
    cat "$TEST_ROOT/client.log" >&2
    cat "$TEST_ROOT/server.log" >&2
    exit 1
fi
echo 'PASS: deadline migration preserves rows, defaults OFF / inherit, repeats safely, rejects invalid prefix and matches fresh schema'
echo 'RESULT: PASS 5 / FAIL 0 / SKIP 0'
