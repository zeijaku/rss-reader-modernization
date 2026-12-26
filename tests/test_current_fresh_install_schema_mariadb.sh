#!/usr/bin/env sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
SCHEMA="$ROOT/database/schema.sql"

MARIADBD=$(command -v mariadbd || true)
INSTALL_DB=$(command -v mariadb-install-db || true)
BASEDIR=/usr
CLIENT=$(command -v mariadb || true)
if [ ! -x "$MARIADBD" ] || [ ! -x "$INSTALL_DB" ] || [ ! -x "$CLIENT" ]; then
    echo 'RESULT: PASS 0 / FAIL 0 / SKIP 1 (MariaDB server/client tools unavailable)'
    exit 0
fi

TEST_ROOT=$(mktemp -d /tmp/rss-current-schema.XXXXXX)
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
    printf '%s\n'         'CREATE DATABASE rss_current_fresh CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;'         'USE rss_current_fresh;'
    sed "s/SET @table_prefix = 'rss_';/SET @table_prefix = 'qa_';/" "$SCHEMA"
    printf '%s\n'         "SET @ok_tables = ((SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME LIKE 'qa\\_%') = 30);"         "SET @ok_mail = ((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'qa_mail_account' AND COLUMN_NAME IN ('mail_account_auth_type','mail_account_smtp_enabled','mail_account_smtp_secret','mail_account_sent_save_mode')) = 4);"         "SET @ok_remember = ((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'qa_remember_token' AND COLUMN_NAME = 'remember_token_second_factor_verified_at') = 1);"         "SET @ok_feature_tables = ((SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('qa_link_item','qa_stock_tag','qa_stock_tag_map','qa_feed_keyword','qa_feed_metadata','qa_feed_health','qa_rss_rule','qa_rss_rule_condition','qa_notification','qa_calendar_source','qa_calendar_day_mark')) = 11);"         "SET @ok_calendar_source = ((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND ((TABLE_NAME = 'qa_calendar_event' AND COLUMN_NAME = 'calendar_event_source_id') OR (TABLE_NAME = 'qa_calendar_source' AND COLUMN_NAME IN ('calendar_source_owner','calendar_source_name','calendar_source_color','calendar_source_default')))) = 5);"         'SET @all_ok = (@ok_tables AND @ok_mail AND @ok_remember AND @ok_feature_tables AND @ok_calendar_source);'         "SET @assert_sql = IF(@all_ok, 'SELECT 1', 'SELECT * FROM current_fresh_schema_assertion_failed');"         'PREPARE current_schema_assert_stmt FROM @assert_sql;'         'EXECUTE current_schema_assert_stmt;'         'DEALLOCATE PREPARE current_schema_assert_stmt;'
} > "$TEST_ROOT/input.sql"
if ! "$CLIENT" --no-defaults --protocol=SOCKET --socket="$SOCKET" -u root --default-character-set=utf8mb4 --batch < "$TEST_ROOT/input.sql" > "$TEST_ROOT/client.log" 2>&1; then
    echo 'FAIL: isolated MariaDB SQL execution' >&2
    cat "$TEST_ROOT/client.log" >&2
    cat "$TEST_ROOT/server.log" >&2
    exit 1
fi

echo 'PASS: current schema executes on MariaDB with one SQL file'
echo 'PASS: current schema creates exactly 30 prefixed tables'
echo 'PASS: Mail SMTP/Sent/OAuth2 and Remember 2FA trust columns are present'
echo 'PASS: current feature tables formerly requiring follow-up migrations are present'
echo 'PASS: Calendar source table and event membership column are present'
echo 'RESULT: PASS 5 / FAIL 0 / SKIP 0'
