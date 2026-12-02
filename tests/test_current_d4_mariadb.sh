#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
MIGRATION="$ROOT/database/migrations/037_v1_54_calendar_ics_uid.sql"
MARIADBD=$(command -v mariadbd || true)
INSTALL_DB=$(command -v mariadb-install-db || true)
if [ ! -x "$MARIADBD" ] || [ ! -x "$INSTALL_DB" ]; then
    if [ "${REQUIRE_D4_MARIADB:-0}" = 1 ]; then
        echo 'FAIL: MariaDB server tools required'; exit 1
    fi
    echo 'RESULT: PASS 0 / FAIL 0 / SKIP 1 (MariaDB server tools unavailable)'
    exit 0
fi
TEST_ROOT=$(mktemp -d /tmp/rss-transfer-mariadb.XXXXXX)
DATA_DIR="$TEST_ROOT/data"
mkdir -p "$DATA_DIR"
SERVER_PID=''
cleanup() {
    if [ -n "$SERVER_PID" ]; then
        kill "$SERVER_PID" 2>/dev/null || true
        wait "$SERVER_PID" 2>/dev/null || true
    fi
    find "$TEST_ROOT" -depth -mindepth 1 -delete 2>/dev/null || true
    rmdir "$TEST_ROOT" 2>/dev/null || true
}
trap cleanup EXIT HUP INT TERM
"$INSTALL_DB" --basedir=/usr --datadir="$DATA_DIR" --auth-root-authentication-method=normal --skip-test-db >/dev/null 2>&1
# Run the actual client SQL parser (schema includes multiple statements per line).
# Isolated socket; never connect to the runner's system database.
SOCKET="$TEST_ROOT/db.sock"
"$MARIADBD" --no-defaults --basedir=/usr --datadir="$DATA_DIR" --user="$(id -un)" --wsrep-on=OFF --innodb-use-native-aio=0 --skip-networking --socket="$SOCKET" --pid-file="$TEST_ROOT/db.pid" >"$TEST_ROOT/server.log" 2>&1 &
SERVER_PID=$!
n=0
until mariadb --no-defaults --protocol=SOCKET --socket="$SOCKET" -u root -e 'SELECT 1' >/dev/null 2>&1; do
    n=$((n+1))
    if [ "$n" -ge 100 ] || ! kill -0 "$SERVER_PID" 2>/dev/null; then
        cat "$TEST_ROOT/server.log" >&2; exit 1
    fi
    sleep .1
done
run_client() {
    mariadb --no-defaults --protocol=SOCKET --socket="$SOCKET" -u root --default-character-set=utf8mb4 --batch
}

# Synthetic pre-039 subscription table, then apply actual migration twice.
{
  printf '%s\n' 'CREATE DATABASE rss_d4_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;' 'CREATE DATABASE rss_d4_restore CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;' 'USE rss_d4_test;' 'CREATE TABLE calendar_ics_subscription (ics_id BIGINT PRIMARY KEY, ics_owner INT NOT NULL, ics_url VARCHAR(2048) NOT NULL, ics_raw MEDIUMTEXT NULL);' "INSERT INTO calendar_ics_subscription VALUES (99,42,'https://example.test/legacy?token=fixture','cache');"
  sed "s/SET @table_prefix = 'ig_';/SET @table_prefix = '';/" "$ROOT/database/migrations/039_v1_56_ics_url_capacity.sql"
  sed "s/SET @table_prefix = 'ig_';/SET @table_prefix = '';/" "$ROOT/database/migrations/039_v1_56_ics_url_capacity.sql"
  printf '%s\n' "SET @ok=((SELECT DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='calendar_ics_subscription' AND COLUMN_NAME='ics_url')='text' AND (SELECT COUNT(*) FROM calendar_ics_subscription WHERE ics_id=99 AND ics_owner=42 AND ics_url='https://example.test/legacy?token=fixture' AND ics_raw='cache')=1);" "SET @sql=IF(@ok,'SELECT 1','SELECT * FROM migration039_failed');" 'PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;' 'DELETE FROM calendar_ics_subscription WHERE ics_id=99;'
} | run_client
php "$ROOT/tests/test_current_credential_rotation_db.php" "$SOCKET" "$TEST_ROOT"
php "$ROOT/tests/test_current_file_quota.php" "$SOCKET" "$TEST_ROOT"
echo 'PASS: Migration 039 repeatability, MariaDB credential rotation and encrypted restore'
if [ -n "${RSS_D7_BASELINE_ROOT:-}" ]; then
    python3 "$ROOT/tests/test_current_d7_schema_upgrade.py" "$SOCKET" "$TEST_ROOT" "$RSS_D7_BASELINE_ROOT"
fi
