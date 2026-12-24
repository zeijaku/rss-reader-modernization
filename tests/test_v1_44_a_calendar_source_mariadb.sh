#!/usr/bin/env sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
MIGRATION="$ROOT/database/migrations/033_v1_44_calendar_source.sql"

MARIADBD=$(command -v mariadbd || true)
INSTALL_DB=$(command -v mariadb-install-db || true)
BASEDIR=/usr
CLIENT=$(command -v mariadb || true)
if [ ! -x "$MARIADBD" ] || [ ! -x "$INSTALL_DB" ] || [ ! -x "$CLIENT" ]; then
    echo 'RESULT: PASS 0 / FAIL 0 / SKIP 1 (MariaDB server/client tools unavailable)'
    exit 0
fi

TEST_ROOT=$(mktemp -d /tmp/rss-v144a-mariadb.XXXXXX)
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
    printf '%s\n'         'CREATE DATABASE rss_v144a_migration CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;'         'USE rss_v144a_migration;'         'CREATE TABLE ig_calendar_event (calendar_event_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, calendar_event_date DATETIME NOT NULL, calendar_event_updated_at DATETIME NOT NULL, calendar_event_flag TINYINT UNSIGNED NOT NULL DEFAULT 0, calendar_event_owner INT UNSIGNED NOT NULL, calendar_event_title VARCHAR(256) NOT NULL, calendar_event_start_date DATE NOT NULL, calendar_event_end_date DATE NOT NULL, calendar_event_note TEXT NOT NULL, PRIMARY KEY (calendar_event_id), KEY idx_calendar_event_owner_range (calendar_event_owner, calendar_event_flag, calendar_event_start_date, calendar_event_end_date, calendar_event_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;'         "INSERT INTO ig_calendar_event (calendar_event_date, calendar_event_updated_at, calendar_event_flag, calendar_event_owner, calendar_event_title, calendar_event_start_date, calendar_event_end_date, calendar_event_note) VALUES (NOW(), NOW(), 0, 42, 'existing-1', '2026-10-04', '2026-10-04', ''), (NOW(), NOW(), 0, 42, 'existing-2', '2026-10-05', '2026-10-05', ''), (NOW(), NOW(), 0, 77, 'other-owner', '2026-10-04', '2026-10-04', '');"
    cat "$MIGRATION"
    cat "$MIGRATION"
    printf '%s\n'         "SET @ok_table = ((SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ig_calendar_source') = 1);"         "SET @ok_column = ((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ig_calendar_event' AND COLUMN_NAME = 'calendar_event_source_id') = 1);"         "SET @ok_index = ((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ig_calendar_event' AND INDEX_NAME = 'idx_calendar_event_source') = 4);"         "SET @ok_defaults = ((SELECT COUNT(*) FROM ig_calendar_source WHERE calendar_source_flag = 0 AND calendar_source_default = 1) = 2);"         "SET @ok_owner42_one_default = ((SELECT COUNT(*) FROM ig_calendar_source WHERE calendar_source_owner = 42 AND calendar_source_flag = 0 AND calendar_source_default = 1) = 1);"         "SET @ok_owner77_one_default = ((SELECT COUNT(*) FROM ig_calendar_source WHERE calendar_source_owner = 77 AND calendar_source_flag = 0 AND calendar_source_default = 1) = 1);"         "SET @ok_backfill = ((SELECT COUNT(*) FROM ig_calendar_event e INNER JOIN ig_calendar_source s ON s.calendar_source_id = e.calendar_event_source_id AND s.calendar_source_owner = e.calendar_event_owner AND s.calendar_source_default = 1 WHERE e.calendar_event_source_id IS NOT NULL) = 3);"         'SET @all_ok = (@ok_table AND @ok_column AND @ok_index AND @ok_defaults AND @ok_owner42_one_default AND @ok_owner77_one_default AND @ok_backfill);'         "SET @assert_sql = IF(@all_ok, 'SELECT 1', 'SELECT * FROM v144a_migration_assertion_failed');"         'PREPARE v144a_assert_stmt FROM @assert_sql;'         'EXECUTE v144a_assert_stmt;'         'DEALLOCATE PREPARE v144a_assert_stmt;'
} > "$TEST_ROOT/input.sql"
if ! "$CLIENT" --no-defaults --protocol=SOCKET --socket="$SOCKET" -u root --default-character-set=utf8mb4 --batch < "$TEST_ROOT/input.sql" > "$TEST_ROOT/client.log" 2>&1; then
    echo 'FAIL: isolated MariaDB SQL execution' >&2
    cat "$TEST_ROOT/client.log" >&2
    cat "$TEST_ROOT/server.log" >&2
    exit 1
fi

echo 'PASS: MariaDB accepted V1.44-A migration twice'
echo 'PASS: Calendar source table, event source column and index exist'
echo 'PASS: exactly one default Calendar was created for each existing owner'
echo 'PASS: every existing Calendar event was assigned to its owner default Calendar'
echo 'RESULT: PASS 4 / FAIL 0 / SKIP 0'
