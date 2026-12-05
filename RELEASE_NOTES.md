# RSS Reader Modernization 1.58.0

広島地区の交通情報をDashboardから確認するTraffic WidgetのFeature Releaseです。最低対応PHPは8.3。

## 主な変更

- 広島電鉄バス・広島バス・広島交通の登録済みGTFS/GTFS Realtimeを利用。事業者・Agency・路線を区別し、1 Widget最大10路線を選択できます。
- JR西日本（広島地区の山陽本線・呉線・可部線・芸備線）、広島電鉄電車、アストラムラインは公式情報へのリンクのみ。自動運行判定は行いません。
- 遅延・運休関連報告・お知らせを表示し、情報なし・取得失敗・古い情報を区別します。未報告を平常運転とはみなしません。実際の運行は公式情報を確認してください。
- 事業者とFeed単位の共有Cache、取得間隔（Static 24時間、TripUpdate 60秒、Alert 180秒）、非ブロッキングLock、失敗時のBackoffを採用。手動更新も取得間隔を迂回しません。
- Dashboardの自動更新120秒、手動更新30秒間隔、非表示時の停止、期限切れ・競合制御、幅・高さ・Compact表示・設定Modalに対応。
- Owner認可、CSRF、固定HTTPS取得先、外部通信制限、安全なテキスト表示、配布ZIPからのprivate Cache除外を維持。
- 日本語の音声連携用構造化データを提供。音声合成・Assistant本体・有料APIの追加はありません。

## 更新

- V1.57.0から追加SQL、必須Config、依存関係変更なし。旧Versionからは未適用Migrationを039まで順番に適用。既存DBにschema.sqlを再実行しないこと。
- Code、vendor、private config、鍵、DB、利用者ファイル、永続var（GPT料金LedgerとReplay Journalを含む）を整合する復旧点として保存。正式Runtime ZIPとSHA-256を確認し、旧vendorと混在させないこと。
- PHP実行ユーザーがprivate var/cacheに書き込めることを確認。Traffic Cacheは自動生成され、公開ディレクトリに配置しないこと。CacheとLockを稼働中に削除しないこと。
- フッター/Asset Revision 1.58.0、healthcheck、DB verify、Traffic追加・編集・更新・削除、公式リンク、Mobile表示、既存Weather等を確認。
- Login/2FA、RSS、Calendar、Memo、Mail、GPT、File Library等を確認。以前のSecurity・Remote Files互換性・Hosting 503等の運用上の注意事項を維持。

[更新手順](docs/update.md#v1580-正式版へ更新) / [Backup・Restore](docs/backup-and-restore.md)

## Verification limits

D18-A validates a reduced fixture derived from the 2026-12-04 sample; original three-file full replay was not performed. The release proceeds with this explicitly accepted verification limit; live-environment checks remain required. D18-C uses synthetic data (180 routes, 9700 trips) with mocked transport, not full real-provider data or network latency. CI verifies owner/auth boundaries, cache concurrency, PHP source regression (8.1/8.3/8.4), desktop/mobile Chromium, package exclusion and existing migration/Apache checks. PHP 8.1 is compatibility-only; distributed Runtime requires PHP 8.3+. No guarantee of live provider coverage, service accuracy, real hosting performance, physical device compatibility or production deployment. Link-only providers do not expose automatic service status. Final publication remains gated on successful final source/package CI and the existing Release workflow; no production deployment is implied.
