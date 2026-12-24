#!/usr/bin/env sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
MIGRATION="$ROOT/database/migrations/034_v1_44_calendar_location.sql"

MARIADBD=$(command -v mariadbd || true)
INSTALL_DB=$(command -v mariadb-install-db || true)
BASEDIR=/usr
CLIENT=$(command -v mariadb || true)
if [ ! -x "$MARIADBD" ] || [ ! -x "$INSTALL_DB" ] || [ ! -x "$CLIENT" ]; then
    echo 'RESULT: PASS 0 / FAIL 0 / SKIP 1 (MariaDB server/client tools unavailable)'
    exit 0
fi

TEST_ROOT=$(mktemp -d /tmp/rss-v144b-mariadb.XXXXXX)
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
    printf '%s\n' \
      'CREATE DATABASE rss_v144b_migration CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;' \
      'USE rss_v144b_migration;' \
      'CREATE TABLE ig_calendar_event (calendar_event_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, calendar_event_owner INT UNSIGNED NOT NULL, calendar_event_flag TINYINT UNSIGNED NOT NULL DEFAULT 0, calendar_event_start_date DATE NOT NULL, calendar_event_url VARCHAR(2048) NULL DEFAULT NULL, PRIMARY KEY (calendar_event_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;' \
      'CREATE TABLE ig_calendar_event_exception (calendar_event_exception_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT, calendar_event_exception_url VARCHAR(2048) NULL DEFAULT NULL, PRIMARY KEY (calendar_event_exception_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;' \
      "INSERT INTO ig_calendar_event (calendar_event_owner, calendar_event_start_date, calendar_event_url) VALUES (42, '2026-10-04', NULL);" \
      'INSERT INTO ig_calendar_event_exception (calendar_event_exception_url) VALUES (NULL);'
    # Migration 034 requires the actual 033 calendar-source table and completion marker.
    cat "$ROOT/database/migrations/033_v1_44_calendar_source.sql"
    cat "$MIGRATION"
    cat "$MIGRATION"
    printf '%s\n' \
      "SET @ok_event = ((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ig_calendar_event' AND COLUMN_NAME = 'calendar_event_location' AND CHARACTER_MAXIMUM_LENGTH = 255) = 1);" \
      "SET @ok_exception = ((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ig_calendar_event_exception' AND COLUMN_NAME = 'calendar_event_exception_location' AND CHARACTER_MAXIMUM_LENGTH = 255) = 1);" \
      "SET @ok_existing = ((SELECT COUNT(*) FROM ig_calendar_event WHERE calendar_event_location IS NULL) = 1 AND (SELECT COUNT(*) FROM ig_calendar_event_exception WHERE calendar_event_exception_location IS NULL) = 1);" \
      "UPDATE ig_calendar_event SET calendar_event_location = '広島駅 南口 & 1F' WHERE calendar_event_id = 1;" \
      "SET @ok_unicode = ((SELECT calendar_event_location FROM ig_calendar_event WHERE calendar_event_id = 1) = '広島駅 南口 & 1F');" \
      "SET @ok_markers = ((SELECT COUNT(*) = 3 AND COUNT(DISTINCT calendar_source_name) = 3 FROM ig_calendar_source WHERE calendar_source_owner=0 AND calendar_source_flag=255 AND calendar_source_name IN ('__migration_033_event_source__','__migration_034_event_location__','__migration_034_exception_location__')));" \
      'SET @all_ok = (@ok_event AND @ok_exception AND @ok_existing AND @ok_unicode AND @ok_markers);' \
      "SET @assert_sql = IF(@all_ok, 'SELECT 1', 'SELECT * FROM v144b_migration_assertion_failed');" \
      'PREPARE v144b_assert_stmt FROM @assert_sql;' \
      'EXECUTE v144b_assert_stmt;' \
      'DEALLOCATE PREPARE v144b_assert_stmt;'
} > "$TEST_ROOT/input.sql"
if ! "$CLIENT" --no-defaults --protocol=SOCKET --socket="$SOCKET" -u root --default-character-set=utf8mb4 --batch < "$TEST_ROOT/input.sql" > "$TEST_ROOT/client.log" 2>&1; then
    echo 'FAIL: isolated MariaDB SQL execution' >&2
    cat "$TEST_ROOT/client.log" >&2
    cat "$TEST_ROOT/server.log" >&2
    exit 1
fi

echo 'PASS: MariaDB accepted V1.44-B migration twice'
echo 'PASS: parent and occurrence location columns are nullable VARCHAR(255)'
echo 'PASS: existing rows remain intact and Japanese location is stored'
echo 'RESULT: PASS 3 / FAIL 0 / SKIP 0'
