# RSS Reader Modernization 1.56.0

既存機能・既存データを維持しながら、通信基盤・認証・認可・Credential保護・外部サービス・GPT料金管理・復旧能力を強化する正式版です。最低対応PHPは8.3。

## 主な変更

- RSS/Dashboard通信の同時実行制御（ページあたり3件）、通信ログ・失敗分類、初期読み込みの重複削減、バージョン別の静的Bundle。
- Owner/Capability境界、Session・2FA・Recovery・Step-up、Password/Upload/Parser/URL/Rate制限を強化。2FAの強制や既存Accountの強制Resetは行いません。
- Mail/Remote/TOTP/ICSの鍵移行・復元を整備。外部ICS URLの暗号化は任意の設定・移行手順に従います。
- GPTの任意月額上限、見積額の予約・未確定料金保留、再送防止、記事/添付の非信頼入力分離。自動で有料POSTを再試行しません。
- Mail/Remote/Reader/RSS/外部サービスの接続先・TLS・応答容量・再試行・キャッシュを強化。Reader全文キャッシュはOwner別、初回再取得。外部HTTP取得は環境Proxyを迂回する直接接続となります。
- V1.55.1と同一条件の合成性能試験、全30テーブルの移行・復元、GPT利用量とFile Libraryの復元、PC/mobile・PHP 8.1/8.3/8.4 CIを実施。健康な模擬環境で全カードの取得完了が遅くなる条件もあり、同時要求と個別応答待ちの削減を重視します。

## 更新

- V1.55.1以前から：未適用Migrationを番号順に適用後、039（ICS URL容量拡張）を実行。既存DBにschema.sqlを再実行しないでください。実際のTable prefixを確認してください。
- V1.56.0-dev.16/17で039適用済み：追加SQL不要。必須Config追加・依存関係変更なし（同一Lockの場合）。正式Runtime ZIPを使用し、vendorは旧ツリーと混在させず一式置換。
- Code/DB/config/Keyring/File Library payload/varの永続状態（GPT料金Ledger・Replay Journalを含む）を整合する復旧点として保存。更新中は書き込みを停止。フッター/Asset Revision 1.56.0と通常機能を確認。
- 新規Installだけschema.sqlを使用。Key/ICS移行や新Recovery Code発行後のコードのみRollbackは安全とは限りません。

[更新手順](docs/update.md#v1560-正式版へ更新) / [バックアップと復元](docs/backup-and-restore.md) / [D7総合監査](docs/v1.56.0-d7-integrated-audit.md)

## Verification limits

CI uses synthetic databases, loopback HTTP, mocked providers and desktop/mobile Chromium, not a penetration test or proof of production behavior. Optional MFA remains a documented security-policy exception; enable it on all active accounts where feasible. Live Remote Files compatibility remains unresolved and is deferred; production 503, HTTPS/cookie/HSTS/proxy, privileges, storage, provider limits/charges and backup drills remain operator responsibilities. ASVS 199 selected requirements have scoped evidence and open items, not certification. No new confirmed critical/high defect in executed scope is not evidence of absence elsewhere. No actual mail sends, paid GPT calls, production database restore or deployment are performed by this release. PHP 8.1 source regression is compatibility-only; shipped Runtime requires PHP 8.3+.
