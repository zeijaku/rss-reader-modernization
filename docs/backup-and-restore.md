# Backup・復旧手順

## Backupの範囲

最低限、次を同じ復旧点として扱います。

1. Application CodeのVersion / Commit / 配布ZIP
2. `config/local.php` またはEnvironment variable設定
3. `APP_HASH_KEY`
4. MySQL Database dump
5. Web serverのDocumentRoot、PHP Version、Extension、write permission記録

Session、Login throttle、Feed cache、Lock、Fetch stateは通常の永続Backup対象にしません。復旧時に空directoryから再生成できます。Logは運用方針と個人情報保護方針に従って別管理します。

## 保存先

- Web DocumentRoot外
- Git作業folder外
- Hosting account障害時にも取得できる別Storage
- Access制限と暗号化を行う
- File名にPasswordやTokenを含めない

BackupをProject folderの下へ置くと、誤ってGitや配布ZIPへ入るため避けます。

## Database Backup

MySQL CLI例です。PasswordはCommand lineへ書かず、`-p` のPromptで入力します。

```powershell
mysqldump --single-transaction --default-character-set=utf8mb4 --routines --triggers -h <db-host> -P 3306 -u <db-user> -p <db-name> > rss-reader-db-YYYYMMDD-HHMMSS.sql
```

Database userにDumpで必要な権限がない場合は、HostingのBackup機能またはphpMyAdmin Exportを使用します。

Backup後:

```powershell
Get-Item .
ss-reader-db-YYYYMMDD-HHMMSS.sql
Get-FileHash .
ss-reader-db-YYYYMMDD-HHMMSS.sql -Algorithm SHA256
```

Linux例:

```bash
ls -l rss-reader-db-YYYYMMDD-HHMMSS.sql
sha256sum rss-reader-db-YYYYMMDD-HHMMSS.sql
```

0 byteでないこと、Command errorがないこと、SHA-256を記録したことだけでは完全な復旧確認になりません。定期的に別DatabaseへRestore testを行います。

## Private設定Backup

`config/local.php` は秘密情報を含むため、通常のSource archiveとは分けます。

```powershell
Copy-Item .\config\local.php <private-backup-path>\local.php
Get-FileHash <private-backup-path>\local.php -Algorithm SHA256
```

環境変数の場合は、Hosting control panelやPHP-FPM設定を安全な方法でExportまたは記録します。Screenshotを共有場所へ置かないでください。

## Code Backup

Gitを使用している場合は、次を記録します。

```powershell
git rev-parse HEAD
git status --short
git log -1 --oneline
```

配布ZIPを使用した場合は、ZIPと公式SHA-256を保存します。Runtime dataやPrivate設定を混ぜた独自ZIPをGitHub Releaseへ上げないでください。

## Restore test

Production DBへ直接Restoreせず、空の検証Databaseを作って試します。

```powershell
mysql -h <db-host> -P 3306 -u <db-user> -p <empty-test-db> < .
ss-reader-db-YYYYMMDD-HHMMSS.sql
```

検証用 `config/local.php` を作り、同じTable prefixを設定して次を実行します。

```powershell
php tools/db_sb13.php verify
```

Row count、4 table、Collation、Index、Duplicate / orphanの結果をBackup時の記録と比較します。

## Production復旧

1. 障害範囲を確認し、書込みを止める。
2. 復旧対象Versionを決める。
3. 現在の壊れた状態も調査用に退避する。
4. Codeを対象Versionへ戻す。
5. Private設定を復元する。
6. 必要な場合だけDatabaseを空DBへRestoreする。
7. `APP_HASH_KEY` がBackup時と同じことを確認する。
8. Runtime directoryを作成して書込み権限を設定する。
9. `php tools/healthcheck.php` と `php tools/db_sb13.php verify` を実行する。
10. BrowserでLogin、Feed、Stock、Settingsを確認する。

Database Restore例:

```powershell
mysql -h <db-host> -P 3306 -u <db-user> -p <restore-db> < .
ss-reader-db-YYYYMMDD-HHMMSS.sql
```

既存Databaseへ上書きRestoreする前に、Hosting側のSnapshot、Current dump、切替方法を確認してください。

## Runtime directoryの復旧

次は空で開始できます。

```text
var/session/
var/security/login-throttle/
var/cache/feed/
var/log/
var/db-migration/
```

Sessionを戻さない場合、利用者は再Loginになります。Cacheを戻さない場合、次回表示時にFeedを再取得します。古いSession / Cache / Lockを無理に復元するより安全です。

## 復旧記録

- Backup日時
- Code Version / Commit
- Database dump file / Size / SHA-256
- Table prefix
- Restore test日時と結果
- `APP_HASH_KEY`保管場所の確認。実値は記録しない
- 復旧手順の実施者と結果

## V1.56 D4: consistent backup and key custody
- Stop writes (including scheduled refresh and uploads) for the coordinated recovery point. Record source commit, schema migration level, prefix, UTC timestamp and checksums. Back up DB and configured File Library payload directory together; DB metadata alone cannot restore uploads. Preserve OpenAI usage state if enabled. Verify paths/permissions without recording secret values.
- Keep all active and retired Mail, SMTP, Remote, TOTP, ICS keys and APP_HASH_KEY in encrypted private config backup separate from DB/payload backup; restrict access to recovery operators. Do not reuse key IDs or delete old keys before all dependent backups expire and a restore drill passes. OAuth/API settings are also private. No private configuration or DB dumps in releases or Git.
- Encrypt backup data before copying off-host with approved standard tooling (e.g. age recipient encryption or encrypted hosting backup); store recovery decryption credentials independently. For Linux with age configured: use umask 077; set -o pipefail in bash; stream mysqldump --single-transaction --quick --no-tablespaces -p ... | age -r <approved-public-recipient> -o <private-backup>.age. Do not put passwords in command arguments. Verify exit status and restore into an isolated database. Protect decrypted temporary files; prefer streams; never publish logs containing data. Account for non-transactional tables and DDL; quiesce all writers.
- Runtime DB account: SELECT, INSERT, UPDATE, DELETE on the application's schema/tables as needed; no GRANT OPTION, global privilege, schema DDL or FILE. Separate migration identity for scoped ALTER/CREATE/INDEX and any specifically reviewed migration requirements. Separate backup/restore operator and scoped privileges; exact dump requirements depend on server/options, views/triggers/routines and hosting. Do not automatically GRANT/REVOKE. Operator reviews SHOW GRANTS locally; share only sanitized privilege classes/scope and pass/fail, never authentication material.
- Restore to isolated host/DB with network/provider writes blocked. Restore matching config/keys from separate custody, code, DB, uploads, usage state. Regenerate sessions/cache/locks, do not revive old sessions. Verify tools/db_current.php verify and dry-run all configured credential targets (including ICS if enabled), row counts, ownership, file integrity, TOTP replay state and representative workflows. Check all credential values recover with the correct keys, and wrong/missing keys fail closed. Record only aggregate results. Retention policy must be chosen by operator according to recovery requirements; no automatic deletion added by D4.
- Rollback after key activation or URL encryption is not code-only. Stop writes; use compatible mixed-key reader or recover coordinated backup. Do not shrink ICS column until all ciphertext has been removed and legacy compatibility independently verified; restoring backup may lose subsequent writes.
- Actual hosting grants, file permissions, backup encryption and restore evidence remain operator verification gates; repository tests use synthetic data only.


## V1.56 D7: GPT accounting and coordinated recovery

- Before snapshot, stop new sends, scheduled refreshes and other writes; drain in-flight operations. Preserve the database, File Library payloads, matching code/config/keyring and private GPT usage state together. Preserve owner balances, monthly ledger and still-valid request journals, including uncertain reservations; do not restore old lock files or authenticated sessions. Never reset accounting just to clear an error.
- A stale/missing usage snapshot can undercount charges and forget recent requests. Before reopening a restored installation, suspend GPT generation (APP_OPENAI_MONTHLY_LIMIT_USD=0.00 or disable access), preserve newer accounting evidence separately, and reconcile provider Billing and uncertain requests. Re-enable only after operator review. Backup restore cannot undo an external send, write or charge; do not automatically resend ambiguous operations.
- Verify restored payloads against separately stored SHA-256 manifests and test owner separation. Keep all private backups encrypted and access-controlled. Code-only rollback after Migration 039, new-format recovery-code issuance or key/ICS migration is not necessarily compatible with newly written data; restore a coordinated verified recovery point or a tested compatible forward recovery. Do not blindly narrow ICS columns. Snapshot recovery may lose later writes.
- D7 synthetic test evidence: CI 46762230036 verified File Library metadata/payload restore and GPT settled/held amounts, replay denial, missing payload, corrupt ledger and recovery suspension. CI 46763421744 MariaDB job 143057844110 verified actual V1.55.1 schema with 30 tables / 60 synthetic rows, repeatable Migration 039, fresh schema equivalence and pre-upgrade restore. D4 separately verified encrypted MariaDB dump/restore and credential rotation. No production backup or actual hosting recovery is certified.
