# RSS Reader Modernization


[![CI](https://github.com/zeijaku/rss-reader-modernization/actions/workflows/ci.yml/badge.svg)](https://github.com/zeijaku/rss-reader-modernization/actions/workflows/ci.yml)

10年以上前に作成したPHP製RSS Readerを、既存機能・既存データをできるだけ維持しながら、PHP 8系、現行Browser、安全な運用へ段階的にModernizationしている個人Projectです。

全面的な作り直しではなく、RSS閲覧を中心とした既存資産を残しつつ、Security、Dashboard、Productivity、Mail、File管理、Release運用を小さなRelease単位で改善しています。

## Stable Release

このソースが対象とする版と予定タグを示します。公開済みのタグと配布物は [GitHub Releases](https://github.com/zeijaku/rss-reader-modernization/releases) で確認してください。

**Stable release:** `RSS Reader Modernization 1.62.0`
Release tag: `v1.62.0`
Asset Revision `1.62.0`

1.62.0では、Dashboardの「音声操作」に呼びかけ待機機能「スカイネット」を追加しました。対応ブラウザーで本人用JSONを選び、同意して待機を開始します。「スカイネット」と呼び、短い受付音のあとに質問してください。回答を読み上げると待機に戻ります。別タブで作業しながらの音声照会も選択できます。

「設定」→「音声登録」でスカイネットの呼び方を登録し、保存分と精度を比べて適用できます。既存の本人用JSONも利用できます。

待機中の音声と本人用JSONは端末内で処理します。本人用JSONの保存は任意です。読み込み時にマイクは起動しません。呼びかけ後の質問音声や読み上げる文章は、設定により外部の音声サービスへ送られる場合があります。[使い方と注意事項](docs/voice-standby.md)

JR西日本と広島電鉄電車の回答にはTrafficの判定を使い、「異常報告なし」と取得失敗・期限切れを区別します。高さの足りない記事メニューは末尾までスクロールできます。

**1.61.0からの更新**では、Migration 040が適用済みなら追加SQL・必須設定の追加はありません。配布版はPHP 8.3以上が必要です。メール用依存ライブラリも更新したため、[更新手順](docs/update.md#v1620-への更新)を確認してください。

### これまでの変更

Version 1.61.0はDashboardに共通音声操作を追加します。日本語の音声認識・読み上げ、文字入力、Weather／Traffic／Disaster・Calendar・Task・Mail・RSS・Stockの照会、対応Widgetの更新・表示、確認付きTab切替に対応します。最大3件の読み取り専用複合照会、短時間の日時条件継承、端末内認識の選択、自動確定・自動読み上げ（初期値OFF）を追加。GPT Widgetの音声入力は従来の仕様を維持します。認識と読み上げの端末内設定は独立し、Browser対応が必要です。新規AI API呼出し・音声履歴保存・自動マイク開始・緊急音声配信はありません。

カレンダーは中止・仮予定、繰り返しの個別変更、通知、ICS入出力に対応します。音声照会は中止を件数から除き、予定名は画面だけに表示します。自動ログイン時の重複処理を抑え、認証ログを拡充しました。無通信期限の既定値は4時間です。

**V1.60.1からの更新にはカレンダーのMigration 040が必要です。** 既に適用済みの環境での再実行や必須設定の追加は不要です。1.61.0の依存関係はV1.60.1と同じです。PHP 8.3以上。[更新手順](docs/update.md#v1610-正式版へ更新)、[命令仕様](docs/voice-command-parser.md)を参照してください。

Version 1.60.1ではRSSの再解析を減らし、メールの初期取得で障害が起きても後続カードを読み込めるようにしました。見出しの先行表示は初期無効です。PHP 8.3以上。V1.60.0から追加Migration・必須Configなし。[更新手順](docs/update.md#v1601-正式版へ更新)。

Version 1.60.0はDisaster Widgetを追加します。気象庁公開XMLの地震・津波・気象警報・土砂災害・指定河川洪水予報・台風・火山・その他防災情報を、47都道府県の展開ツリー・地域名検索から最大10の公式地域と全8カテゴリを選択表示します。共有Cache、訂正・解除・取消の区別、地域優先、取得履歴、将来の音声用構造化データに対応します。未取得・期限経過・取得制限を安全と判断しません。緊急地震速報、実測河川水位・自治体避難情報の直接取得、音声再生は対象外です。V1.59.0から追加Migration・必須Config・依存関係変更なし。PHP 8.3以上。[更新手順](docs/update.md#v1600-正式版へ更新)。

Version 1.59.0はTraffic WidgetにJR西日本（山陽線広島地区・呉線・可部線・芸備線）と広島電鉄電車（市内線・宮島線）の公式掲載情報による判定を追加します。事業者別の任意設定は初期値false。利用許諾と実環境確認後に個別に有効化します。異常報告の記載なしは平常運行の保証ではなく、古い告知は情報経過として表示します。アストラムラインは公式リンクのみ、既存バスGTFSは維持。V1.58.1から追加Migration・必須Config・依存関係変更なし。PHP 8.3以上。[更新手順](docs/update.md#v1590-正式版へ更新)。

Version 1.58.1はTraffic Widgetの設定変更を対象Widgetのみへ反映し、表示設定変更時の不要な交通情報取得を抑制します。JR西日本・広島電鉄電車・アストラムラインは自動取得未対応と明示します。V1.58.0から追加Migration・必須Config・依存関係変更なし。[更新手順](docs/update.md#v1581-正式版へ更新)。

Version 1.58.0はTraffic Widgetを追加します。広島電鉄バス・広島バス・広島交通のGTFS/GTFS Realtimeによる遅延・運休関連情報と、JR西日本・広島電鉄電車・アストラムラインの公式情報リンクに対応します。1 Widget最大10路線、共有Cache、更新制御、将来の音声連携用構造化データを追加します。情報なしを平常運転とは判定しません。V1.57.0から追加Migration・必須Config・依存関係変更なし。PHP 8.3以上。[更新手順](docs/update.md#v1580-正式版へ更新)を参照してください。

Version 1.57.0はWeather Widgetの詳細気象情報、最大12時間の時間別予報、今日・明日の降雨予測と傘判定、日別降水量・UV・風速、表示項目設定、Mobile表示を拡張します。気象庁・環境省の公式リンク、現地日付を考慮したCache、将来の音声連携用構造化データを追加します（音声再生・Assistant本体は未実装）。既存Weather設定・Air Qualityを維持し、V1.56.0からの追加Migration・必須Configはありません。PHP 8.3以上。[更新手順](docs/update.md#v1570-正式版へ更新)を参照してください。

Version 1.56.0は既存機能を維持しながら、通信安定化、認証・Owner境界、Credential保護、外部通信、GPT料金管理とバックアップ検証を強化するSecurity / Infrastructure Releaseです。PHP 8.3以上。V1.55.1からは未適用の場合のみMigration 039が必要です。必須Config追加なし。2FAは任意のままです。[更新手順](docs/update.md#v1560-正式版へ更新)と[総合監査](docs/v1.56.0-d7-integrated-audit.md)を参照してください。実環境のRemote Files・Hosting 503などは継続確認事項です。

Version 1.55.1はPHP 8.3互換のComposer依存関係と完成Runtime ZIPの実HTTP検証を追加する修正版です。最低対応PHPは8.3。DB変更なし。

Version 1.55.0はMemoのText／Markdown、16,000文字、チェックリスト、編集ツールバー・全画面・Undo／Redo、複製・TXT／MD出力・更新日時を正式化します。既存DBはMigration 038を適用してください。既存MemoはText形式を維持します。[更新手順](docs/update.md#v1550-正式版へ更新)を参照してください。

Version 1.54.0は、通常CalendarのICS Import／Export、繰り返し・例外・独自属性の移行、期間指定と全CalendarのZIP出力を追加します。既存DBはMigration 037を適用してください。外部ICS購読とMemoは変更しません。[更新・確認手順](docs/update.md#v1540-正式版へ更新)を参照してください。

Version 1.53.0は、GPT Widget、記事への質問、添付・音声入力、モデル選択と利用額の概算表示、Calendarの日付マーク・検索、SLGのStage 1・2対CPU戦と操作改善をまとめた正式版です。既存環境にはMigration 036を適用します。dev.20以降で適用済みなら再実行は不要です。[更新・確認手順](docs/v1.53.0-release.md)を参照してください。

Version 1.51.0は、Google Calendar／OutlookなどのHTTPS ICS購読、外部予定の読み取り専用表示（月・週・日）、Calendarごとの表示切替、繰り返し予定の主要規則・個別取消、および30分期限のアクセス連動型自動更新を追加するFeature Releaseです。既存の通常Calendar予定は変更せず、DB Migration 035で購読用テーブルだけを追加します。Dev1〜Dev4で導入済みの環境では035の再実行は不要です。[正式版の更新・確認手順](docs/v1.51.0-release.md)を参照してください。

Version 1.49.1は、Calendar予定追加・変更の入力画面をBootstrap 5に合わせて整理し、所要時間指定とマットな四角い色マーカーを追加した小規模UI改善版です。DB・保存APIは変更していません。 [正式版の更新・確認手順](docs/v1.49.1-release.md)を参照してください。

Version 1.49.0は、DashboardのFeed表示・通信とArticle Actions（メニュー、URLコピー・X共有、Stock・Task、Reader Mode）を段階的にモジュール分離し、全文取得のスコープ参照不具合を修正したModernization Releaseです。DB Migration／新規必須Configはありません。 [正式版の更新・確認手順](docs/v1.49.0-release.md)を参照してください。

Version 1.48.0は、Remote FilesのSort・検索・複数選択、一括Move/Delete、Upload進捗・中断、Directory Upload、ZIP一括Download、ドットファイル名保持とUI整理を行う機能拡張Releaseです。DB Migrationはありません。ZIP一括DownloadにはPHP ZIP拡張が必要です。[正式版の更新・確認手順](docs/v1.48.0-release.md)を参照してください。

Version 1.47.0は、APIのユーザー単位レート制限、平文FTPのサーバー側許可／禁止設定、未捕捉例外ログの情報最小化、公開PHPのPATH_INFO／代替拡張子制限を追加するSecurity Releaseです。従来の23公開PHPエンドポイントを維持し、CSPの大幅な強制化・HSTSの新規適用は見送ります。APIの600回／分・通信系120回／分は互換性重視の初期値で、実測後の調整を想定しています。Database Migrationと必須Config変更はありません。[正式版の更新・確認手順](docs/v1.47.0-release.md)を参照してください。

Version 1.46.0は、既存機能を維持したままFrontend legacy依存を段階的に整理するModernization Releaseです。DashboardのTask / Memo / Game / Clock controllerを分割し、その4 controllerをNative DOM / Eventへ移行、Task Item更新を対象Widgetだけの部分更新へ変更します。hls.jsは1.7.3をRepositoryへ同梱して外部CDN実行依存を解消し、Calendar / Drawerの後付けCSS層を統合します。Database Migration / 必須Config変更はありません。[正式版の更新・確認手順](docs/v1.46.0-release.md)を参照してください。\n\nVersion 1.45.0は、Feed単位のCategory管理を追加し、RSS管理・全RSS新着・Search Feedを同じCategory metadataで連携するFeature Releaseです。Categoryの作成・変更・Rename・削除、All RSS Recentの取得前絞り込み、Search Feedの「自分のRSS Category」絞り込み、OPML Category互換性を追加します。既存Widgetは「すべて」として互換動作し、Database Migration / Config変更はありません。[正式版の更新・確認手順](docs/v1.45.0-release.md)を参照してください。

Version 1.44.0は、Calendarを複数のOwner専用Calendarへ分けて表示・管理できるようにし、予定へ任意の場所とGoogle Maps検索リンクを追加するFeature Releaseです。既存予定は既定Calendarへ安全に引き継ぎ、Calendar filter、色付きlayer icon、Calendar選択／移動、繰り返し・Occurrence・Copy・Drag & Dropの既存動作を維持します。予定入力Modalも既存項目・説明を維持したまま日時／通知Gridを整理します。V1.43.1からはMigration 033 → 034の順で適用します。[正式版の更新・確認手順](docs/v1.44.0-release.md)を参照してください。

Version 1.43.1は、Dashboard Widgetの外枠・header表示を共通規格へ整理し、Feed / Search Feedのheaderをtable外の通常divへ構造統一します。Desktopの「ページ上部」は「ページ / 上部」の意図した2行表示へ調整します。機能ロジック、DB、API、取得処理には変更ありません。[正式版の更新・確認手順](docs/v1.43.1-release.md)を参照してください。


Version 1.43.0は、Cursor Fieldを固定Grid型から少数の○/□が自由に漂う物理フィールドへ刷新します。内壁・物体同士・Mouse/Pen Cursorで反射し、空白Clickで静止物体を追加できます。dev.2では速度を約30%抑え、落ち着いた配色へ調整済みです。DB/API/保存/他Game/Calendarは変更しません。[正式版の更新・確認手順](docs/v1.43.0-release.md)を参照してください。

Version 1.42.0は、Calendarの期日強調を表示時だけ1分間隔で再明滅させる修正と、Tower Defenseの後半3面を24×8・2入口2経路へ拡張する更新を正式配布します。Easy / Normal / Hard / Nightmare、Stage×Difficulty保存、旧V1.41保存の安全な移行、2列Card内Scrollと広幅/拡大時の全体表示を含みます。DB変更はありません。[正式版の更新・確認手順](docs/v1.42.0-release.md)を参照してください。

Version 1.41.0は、本番確認済みのCalendar期日強調・中央年月・手動／自動更新とTower Defenseを正式配布します。V1.40.1の既存DBにはMigration 032が必要です（適用済みdev.7からは追加SQLなし）。[正式版の更新・確認手順](docs/v1.41.0-release.md)を参照してください。

Version 1.40.0は、最小Game Widget共通基盤へMaze Chase、Falling Blocks、Word Tiles（英語・日本語）を追加するFeature Releaseです。英語43,127語・日本語読み40,000語の固定ローカル辞書を使用し、Word Tilesの言語別盤面・Score保持とWire Defenseの設定更新・後片付けを修正しています。既存ゲームの内部ロジックを維持し、DB変更はありません。確認・配布手順は[V1.40.0正式版](docs/v1.40.0-release.md)を参照してください。

Application Versionの正本は `app/version.php`、Versionごとの変更履歴は [`CHANGELOG.md`](CHANGELOG.md)、現在の正式Release詳細は [`RELEASE_NOTES.md`](RELEASE_NOTES.md) と [GitHub Releases](https://github.com/zeijaku/rss-reader-modernization/releases) を参照してください。

## Main Features

### RSS / Reader

- RSS 2.0 / RSS 1.0 / Atomの表示
- ユーザーごとのFeed URL登録・変更・論理削除
- 4タブへのFeed配置
- Feed Card単位の個別更新
- Search Feedによる登録RSS横断検索・Feed Category絞り込み
- 全RSS新着による所有RSS横断の新着記事集約・Feed Category絞り込み
- RSS Management / Feed Category管理 / OPML Import・Export
- Feed Health
- RSS RulesによるHighlight / Hide / Stock / Task action
- Keyword Highlight
- Tracking Parameter除去
- NEW表示と手動解除
- ETag / Last-Modified / HTTP 304
- Server-side Feed Cache、同一URLの重複Fetch抑制
- Backoff / Retry-After / bounded stale-if-error
- Reader Modeによる記事本文表示
- 必要な記事だけを取得するFull Text処理
- Reader本文画像の認証済みsame-origin Image Proxy

### Dashboard / Productivity

- Dashboard Widgetの追加・編集・削除・並び替え・サイズ変更
- Clock
- Memo（Text／Markdown、16,000文字、チェックリスト、編集支援、複製・TXT／MD出力）
- Task
- Calendarの日／週／月表示
- Calendarの終日／時刻／URL／場所／5色予定
- 複数Calendarの作成／名称・識別色変更／表示Filter
- 外部Google／Outlook等のICS購読（HTTPSのみ）・Calendarへの読み取り専用表示・主要な繰り返し規則／例外の解析
- ICSごとの表示切替・取得状況管理・30分間隔のアクセス連動型更新・手動取得（最短60秒間隔）
- 通常CalendarのICS Import／Export、プレビュー、UID重複防止、期間指定・全Calendar ZIP出力
- 予定のCalendar選択／移動
- 場所からGoogle Maps検索を開くリンク（API Key不要）
- 複数日予定
- 毎日／毎週／毎月／毎年の繰り返し
- Occurrence単位の変更／削除
- 直近予定表示
- RSS / StockからCalendar予定作成
- Calendar Reminder
- Dashboard Notification Center
- Links
- Information Board
- Bootstrap Theme、Navbar Link、Tab名設定
- PC / Smartphone対応

### Information / Media / Game

- Weather
- Earthquake
- Sun / Moon
- Air Quality / UV
- Connection Monitor
- Camera / Video（Snapshot / YouTube / Video File / MJPEG / HLS）
- X Timeline（Optional / X Developer Platformが必要）
- RSS Typing
- Wire Defense
- 2048
- Reversi

### Stock

- 記事のStock保存
- 未処理／処理済み
- 通常／重要
- Archive
- Search / Tag / Sort / Pagination
- Filterと一括状態更新

### File Library / Remote Files

- 認証済みOwner専用File Library
- JPEG / PNG / GIF / WebP / PDF / TXT / CSV / ZIP
- Image / PDF / TXT / CSV Preview
- Upload / Download / Delete
- FTP / Explicit FTPS / SFTP / HTTPS WebDAV
- Remote Directory操作
- Remote Upload / Download
- File Libraryとの相互転送
- Remote Text Editor
- SHA-256競合検出
- LF / CRLF・UTF-8 BOM維持
- Unix Permission表示とpreset chmod
- Remote Files複数Upload

### Mail

- Password / Gmail OAuth2
- IMAP受信・Folder切替・検索
- SMTP Plain Text送信
- Reply
- Sent保存
- 送信時複数添付
- 受信／Sent添付Fileの表示・Download
- Mail / RSSの安全なError分類

### Account Security

- User registration / Login / Logout
- Account Settings
- `password_hash()` / `password_verify()`
- Session管理
- Remember Me
- TOTP 2FA
- Recovery Code
- Step-up Authentication
- Authentication Security Audit Log
- 2FA成功後24時間のtrusted-browser behavior

## Runtime Requirements

- PHP 8.3+
- PDO / `pdo_mysql`
- cURL
- SimpleXML
- mbstring
- MySQL / MariaDB
- Web ServerのDocumentRootをProject内の `public/` に設定できる構成

新規構築の確認基準はMySQL 8系です。Runtime directory、Extension、Configの詳細は [`docs/installation.md`](docs/installation.md) と [`docs/configuration.md`](docs/configuration.md) を参照してください。

## Quick Start

詳細な設置手順の正本は [`docs/installation.md`](docs/installation.md) です。

新規の空Databaseへ設置する場合の概要:

1. GitHub ReleaseのRuntime ZIPとSHA-256を取得し、別Directoryへ展開する。
2. Web ServerのDocumentRootを `<project>/public` に設定する。
3. `config/local.php.example` を参考に、Git管理外の `config/local.php` を作成する。
4. MySQL / MariaDBに空Databaseと専用Userを作成する。
5. `DB_TABLE_PREFIX` と `database/schema.sql` の `@table_prefix` を一致させる。
6. `database/schema.sql` を1回実行してCurrent Schemaを作成する。Fresh Installでは追加Migrationは不要。
7. `var/` 以下の必要DirectoryへPHP Processの書込み権限を設定する。
8. Runtime ZIPでは `php tools/healthcheck.php` と `php tools/db_current.php verify` を実行する。Complete Sourceでは必要に応じてCurrent Testも実行する。
9. BrowserでRegistration、Login、RSS、主要Widgetを確認する。Mail / Remote Files / X / 2FA等は利用する場合だけ追加確認する。

`database/schema.sql` はFresh Install用の完成形です。`database/migrations/` は既存DatabaseのUpgrade用として保持します。既存Databaseへ `schema.sql` を再実行しないでください。

## Updating

更新手順の正本は [`docs/update.md`](docs/update.md) です。

更新時は次を基本とします。

1. 現在Version / Commitを記録する。
2. Application Code、`config/local.php`、Database、必要なRuntime DataをBackupする。
3. 対象Releaseの [`RELEASE_NOTES.md`](RELEASE_NOTES.md) と [`CHANGELOG.md`](CHANGELOG.md) を確認する。
4. 未適用Migrationと必須Config変更の有無を確認する。
5. Runtime ZIPとSHA-256を確認し、本番Directory外へ展開する。
6. Private Config / Database / Runtime Dataを維持したままCodeを更新する。
7. Current TestとBrowser Smoke Testを行う。
8. 問題がある場合は [`docs/rollback.md`](docs/rollback.md) に従う。

Backup / Restoreは [`docs/backup-and-restore.md`](docs/backup-and-restore.md) を参照してください。

## Tests / CI

通常の変更で使用するCurrent Gate:

```bash
bash tests/run-ci.sh
```

GitHub ActionsのCIは `main` push / Pull Requestで同じCurrent GateをPHP 8.1 / 8.3 / 8.4に対して実行します（8.1は従来のソース回帰テストのみ。配布Runtimeの最低対応は8.3）。

過去Version固有の挙動を調査する場合だけ、Historical testを含む `bash tests/run.sh` または対応する `tests/run-v*.sh` を追加実行します。

CIとRelease Gateの詳細は [`docs/ci.md`](docs/ci.md) を参照してください。

## Security

主なSecurity Boundary:

- 認証済みSessionの `user_id` をOwner scopeの基準にする
- Mutation APIはPOST + explicit action + CSRF
- SQLはPDO parameter binding / native prepare
- Passwordは `password_hash()` / `password_verify()`
- Login throttle
- Feed / Reader / Remote接続は用途ごとのOutbound Security Boundaryを維持
- Feed / DB由来Dataをvalidate / escapeして描画
- Credential / Token / Session / Runtime Dataを公開領域とRepositoryから分離
- `config/local.php`、実DB、Backup、Log、Session、Cache、SecretをGitへ含めない

Security Designは [`docs/security.md`](docs/security.md)、脆弱性報告方法は [`SECURITY.md`](SECURITY.md) を参照してください。

## Documentation

現在の操作・運用では、READMEへ詳細を重複させず次のDocumentationを正本とします。

- [Installation](docs/installation.md) — 新規設置、Schema、Fresh Install、Legacy DB移行
- [Update](docs/update.md) — Current更新手順、Migration判断、更新後確認
- [Historical Update / Migration History](docs/update-history.md) — 過去Version固有Migration / Config / Update履歴
- [Configuration](docs/configuration.md) — Production Config、Session、HTTP、Mail、X、Remote Files
- [Deployment Checklist](docs/deployment-checklist.md) — 配置前後の確認
- [Backup and Restore](docs/backup-and-restore.md) — DB / Config / CodeのBackupと復旧
- [Rollback](docs/rollback.md) — Code / Config / DBを分けたRollback
- [Security Design](docs/security.md) — Authentication / CSRF / SSRF / XSS / DB等のSecurity Boundary
- [CI](docs/ci.md) — Current CIとRelease Workflow
- [Release Package](docs/release-package.md) — Runtime / Complete Source / SHA-256 / Attestation
- [Tag and GitHub Release](docs/tag-and-github-release.md) — Formal Release手順
- [Dependencies](docs/dependencies.md) — Runtime DependencyとLicense
- [Historical Modernization Roadmap](docs/roadmap.md) — Secure Baseline / M1 / M2 / M4等の開発履歴
- [CHANGELOG](CHANGELOG.md) — Versionごとの変更履歴
- [Release Notes](RELEASE_NOTES.md) — 現在の正式Release詳細
- [Contributing](CONTRIBUTING.md) — 変更時のCurrent Test / PR方針

過去Version固有のimplementation document / test reportは、Historical Evidenceとして `docs/` に保持しています。

## Release Packages

Formal Releaseでは共通 `.github/workflows/release.yml` が次を生成します。

- `rss-reader-modernization-X.Y.Z.zip` — Production Runtime
- `rss-reader-modernization-X.Y.Z.zip.sha256`
- `rss-reader-modernization-X.Y.Z-complete.zip` — Complete Source
- `rss-reader-modernization-X.Y.Z-complete.zip.sha256`

Release WorkflowはCurrent regression、secret scan、Package verify、clean-room check、SHA-256、GitHub Artifact Attestationを検証してからimmutable Tag / GitHub Releaseを公開します。

Productionへの自動Deployは行いません。

詳細は [`docs/release-package.md`](docs/release-package.md) と [`docs/tag-and-github-release.md`](docs/tag-and-github-release.md) を参照してください。

## Legacy / Modernization Policy

Legacy版は比較・解析対象として保持し、現在のRuntimeへ混在させません。

既存機能・既存Data・主要URLとの互換性を重視し、大規模な全面Rewriteより小さな変更を優先します。古いCredential形式や不明なDataを推測で自動移行しません。

初期Modernizationの設計・変更履歴は [`docs/modernization.md`](docs/modernization.md)、[`docs/change-map.md`](docs/change-map.md)、[`docs/legacy-analysis.md`](docs/legacy-analysis.md) を参照してください。

## License

Project独自CodeとModernizationで追加・変更した部分は [`LICENSE`](LICENSE) のMIT Licenseで公開します。

同梱Frontend / Backend Libraryには各上流Licenseが適用されます。詳細は [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) と [`docs/dependencies.md`](docs/dependencies.md) を参照してください。
