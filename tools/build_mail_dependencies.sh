#!/usr/bin/env bash
# Build the Mail dependencies outside the source / deployable application tree.
# Use the reviewed, committed Composer lock; never resolve new versions during a Runtime build.
set -euo pipefail

if [[ "$#" -ne 1 ]]; then
  echo "Usage: $0 OUTPUT_DIR" >&2
  exit 2
fi
DEST="$1"
mkdir -p "$DEST"
DEST="$(cd "$DEST" && pwd)"

SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/mail-runtime" && pwd)"
cp "$SOURCE_DIR/composer.json" "$DEST/composer.json"
cp "$SOURCE_DIR/composer.lock" "$DEST/composer.lock"

composer install --working-dir="$DEST" --prefer-dist --no-dev --no-interaction --no-progress --no-scripts --no-plugins --optimize-autoloader
composer audit --working-dir="$DEST" --locked --no-interaction
composer check-platform-reqs --working-dir="$DEST" --no-dev
test -f "$DEST/vendor/autoload.php"
test -f "$DEST/vendor/directorytree/imapengine/composer.json"
test -f "$DEST/composer.lock"
cmp "$SOURCE_DIR/composer.lock" "$DEST/composer.lock"

php -r '
  require $argv[1] . "/vendor/autoload.php";
  require "app/mail/mail_client.php";
  foreach ([
    DirectoryTree\ImapEngine\Mailbox::class,
    DirectoryTree\ImapEngine\Connection\ImapConnection::class,
    DirectoryTree\ImapEngine\Connection\Streams\ImapStream::class,
  ] as $symbol) {
    if (!class_exists($symbol)) {
      fwrite(STDERR, "Missing required Mail class: " . $symbol . PHP_EOL);
      exit(1);
    }
  }
  if (!mail_client_available() || !class_exists("AppMailPinnedImapStream")) {
    fwrite(STDERR, "Mail client dependency smoke check failed" . PHP_EOL);
    exit(1);
  }
  echo "PASS: Mail runtime dependencies load" . PHP_EOL;
' "$DEST"
