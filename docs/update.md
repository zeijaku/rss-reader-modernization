# 更新手順 / Update Guide

この文書は、**既存環境を現在のReleaseへ更新するための共通手順**をまとめたCurrent Guideです。

Version固有の過去Migration / Config変更は [Historical Update / Migration History](update-history.md) に分離しています。古い手順を現在環境へ一律適用しないでください。

現在の更新では、最初に次を確認します。

- `../app/version.php` — Current Application / Asset Revision
- [Release Notes](../RELEASE_NOTES.md) — 現在Releaseで必要な更新事項
- [CHANGELOG](../CHANGELOG.md) — 経由するReleaseの変更内容
- [Historical Update / Migration History](update-history.md) — 過去Version固有Migrationの記録
- [Backup and Restore](backup-and-restore.md) — Backup / Restore
- [Rollback](rollback.md) — 問題発生時のRollback

## 1. 更新前に確認すること

1. 現在のApplication VersionとCommitを記録する。
2. 更新先Releaseの `RELEASE_NOTES.md` と、現在Versionから更新先までの `CHANGELOG.md` を確認する。
3. DB Migration、必須Config、削除file、Runtime cache更新の有無を確認する。
4. Code、`config/local.php`、Database、必要なprivate runtime dataをBackupする。
5. BackupのSizeとSHA-256を確認する。
6. 配布ZIPを使用する場合はRelease AssetとSHA-256を確認する。
7. 可能なら別環境で更新Testを行う。

```powershell
git status --short
git log -1 --oneline
php tools/healthcheck.php
```

Production serverでLocal変更がある場合は、その内容を確認するまで更新を進めません。

## 音声登録を追加する場合（P6 検証版）

1.62.0 の環境ではDB移行と本人用JSONの変換は不要です。`public/.htaccess` のマイク許可範囲も変更しています。独自設定がある場合は差分を確認してください。外側のサーバーでもマイクを禁止している場合は、認証済みのDashboardと設定画面でのみ同一オリジンに許可し、その他の画面では引き続き禁止します。本人用JSONはブラウザー内にあるため、サイトデータは消さずに再読み込みしてください。[登録と精度確認](voice-standby.md)の手順で保存分を確認できます。

## V1.62.0 への更新

1.61.0からは追加のDB移行・必須設定変更はありません。1.60.1以前から更新する場合は、[1.61.0の移行手順](#v1610-正式版へ更新)も確認してください。カレンダーのMigration 040を既に適用したDBには再実行しません。

1. PHP 8.3以上と必要な拡張を確認し、通知と書き込みを止めます。コード、依存ライブラリ、DB、非公開設定、鍵、利用者ファイル、永続データを同じ時点でバックアップします。
2. 配布物を使う場合は公開元とSHA-256を確認し、別ディレクトリへ展開します。メール用のEmailValidatorとCarbonを更新したため、`vendor/` と `composer.lock` は同じRuntimeのものを使います。従来の検証用差分ZIPだけではこの更新は反映されません。既存の設定とデータを保ち、`public/` のみを公開します。
3. 旧版の結合済みJSを流用せず、同じ版のRuntimeに含まれるファイルを使います。ソースから運用する場合は現行の手順で再生成するか、個別のJSを読み込む構成を使います。開いていたタブを閉じて開き直し、フッターとAsset Revisionがともに `1.62.0` であることを確認します。旧画面が残る場合はキャッシュを更新し、本人用JSONを保持するためサイトデータは残します。
4. `php tools/healthcheck.php` と `php tools/db_current.php verify` を実行します。通常RSS・検索・全RSS新着・Stockの記事メニュー、設定画面、メール、カレンダー、通常の音声操作とGPT Widgetの音声入力を確認します。
5. [スカイネット](voice-standby.md)を使う場合は保存したJSONと設定の復元、マイクの手動開始、返答後の待機復帰、別タブからのログアウトによる停止を確認します。既存の運行情報の取得間隔や再取得制限は変わりません。

問題があれば通知と書き込みを止め、[同じ復旧点の一式に戻します](rollback.md)。待機だけを止める場合は「スカイネットを停止」を使えます。

## V1.61.0 正式版へ更新

V1.60.1からの更新にはカレンダーのMigration 040が必要です。認証と音声機能の追加SQLはありません。必須設定と依存ライブラリはV1.60.1と同じです。試用版と同じ版番号の場合も、コードとDBの両方を確認してください。

### 配置とDB更新

1. 現在の版、PHP 8.3以上と必要な拡張、DBの接頭辞、039までの適用状況を確認します。古い版から更新する場合は未適用の移行を順に確認します。先に検証用コピーで更新と復旧を試してください。
2. 書き込みと通知処理を止め、コード、vendor、非公開設定、鍵、DB、利用者ファイル、永続化したvarを同じ時点でバックアップします。復旧できることを確認し、稼働中のキャッシュやロックは削除しません。
3. 既存DBでは `database/migrations/040_calendar_status.sql` の `@table_prefix` を実際の `DB_TABLE_PREFIX` に合わせ、対象DBを選択して実行します。予定と個別回の2テーブルに状態、中止前の状態、再開日時が各3列そろっていれば再実行は不要です。新規構築時のみ `database/schema.sql` を使います。
4. Runtime ZIPとSHA-256を照合し、既存設定、鍵、利用者ファイルと永続データを保持して配置します。vendorとcomposer.lockは同じ配布物を使用します。古い生成済みBundleを再利用せず、現行の手順で再生成するかSource fallbackを使用します。試用版と同じ版番号の場合はJS・CSSのキャッシュも更新します。Complete Sourceは開発・監査用です。
5. フッターとAsset Revision 1.61.0、`php tools/healthcheck.php`、`php tools/db_current.php verify`、HTTPSとPHPのWeb実行環境を確認します。マイクのPermissions-PolicyはDashboardでsame-origin、その他のエンドポイントで拒否されることを確認します。

### カレンダーと認証の確認

既存予定、シリーズと個別回の変更、仮予定の通知、中止と再開、ICSのプレビューと入出力を確認してください。音声操作で予定を照会すると、表示対象から中止分を除いて件数を返し、仮予定には画面上で「【仮予定】」を付けます。予定名は読み上げません。

通常の予定とシリーズは確定が初期値で、既存の個別変更は親の状態を引き継ぎます。個別に状態を変えた回もシリーズ中止中は通知を止め、再開時に個別設定が戻ります。中止からの再開には「確定」または「仮予定」を選びます。「個別変更を元に戻す」は日時などもシリーズの内容に戻します。中止前の通知履歴は残し、中止中に過ぎた通知は再送しません。仮予定・中止の表示切替はカレンダー選択メニューにあり、端末のブラウザーにウィジェットごとに保存されます。

ICSの全期間出力は従来の個別取消にEXDATE、変更した回にRECURRENCE-IDを使用します。中止中はVALARMを出力しません。停止中の通知設定やシリーズ内の状態継承を保持するには、入出力とも独自属性を有効にしてください。期間指定は従来どおり個別予定に展開します。STATUSを持たないファイルの更新取込では、既存の状態を維持します。外部購読は読み取り専用で、配信元が取り消した回は引き続き非表示です。

アカウント設定で無通信と最長の期限を確認します。既定値は無通信4時間、最長12時間です。環境変数や非公開設定に指定した `SESSION_IDLE_TIMEOUT` が優先されます。ログイン、2段階認証、複数タブでの自動復帰、認証ログ、ログアウトを確認してください。非公開のセッション保存領域でファイルを作成し、ロックできることも確認します。

### 音声操作と既存機能の確認

1. 日本語の認識開始・停止・中断、マイク権限拒否・取消、同意と設定保存、読み上げ・端末内音声のみ、ページ遷移時の停止を確認。外部音声サービスへの送信可能性に注意し、認識方式と読み上げ範囲を独立して確認します。ローカル限定で外部認識へ切り替わらないこと、日本語言語パックの取得、初期OFFの自動確定・読み上げ、会話条件消去を実機で確認します。
2. Weather・Traffic・Disasterの照会・更新・表示、Calendar・Task・Mail・RSS・Stock照会、Memo表示、複合照会と日時条件継承、Owner/Card/Tabの一致、取得失敗・古い情報・不明状態、Cooldown、Tab切替確認と既知の未保存入力保護、通常Navigation、GPT権限・音声入力・添付・送信を確認。災害・運行の安全判断は公式情報を使用します。既存の鉄道情報設定や取得条件は変更しません。
3. PCとスマートフォンで音声操作ボタンと文字入力、RSS、Memo、Calendar、Task、Mail、File Library、Remote Filesとアカウント間の分離を確認してから利用を再開します。

### 復旧

音声操作だけに問題がある場合は音声操作を停止します。更新を戻す場合は書き込みと通知を止め、更新後のDBも保全し、同じ復旧点のコード・設定・DB・利用者ファイルをまとめて復元します。旧コードは中止状態を解釈できないため、旧コードだけで通知処理を再開しないでください。

[Release Notes](../RELEASE_NOTES.md) / [命令仕様](voice-command-parser.md) / [統合監査](voice-integration-audit.md) / [Backup / Restore](backup-and-restore.md)

## V1.60.1 正式版へ更新

V1.60.0からの追加Migration・必須設定変更はありません。PHP 8.3以上が必要です。

1. DB・非公開設定・鍵・ユーザーファイルをバックアップし、Runtime ZIPのSHA-256を確認します。
2. 展開先を分け、更新されたメール依存ライブラリを含むRuntime一式を入れ替えます。既存の設定とデータを引き継ぎます。
3. バージョンとAsset Revisionがともに1.60.1であること、通常RSS・Search Feed・全RSS新着・Mailの初期表示と手動更新を確認します。
4. 見出し先行表示は初期無効です。試用時に環境変数 APP_FEED_PREVIEW_ENABLED=1 を指定した場合は、未設定または0で無効に戻せます。

問題があれば[切り分け手順](dashboard-read-timing.md)を参照し、必要に応じて[旧版一式に戻します](rollback.md)。

## V1.60.0 正式版へ更新

1. PHP 8.3以上、64-bit PHP、curl・SimpleXML・mbstring、現在VersionとMigration状況を確認。V1.59.0から追加SQL・必須Config・依存関係変更なし。旧Versionからは未適用Migrationを順番に適用し、既存DBへschema.sqlを再実行しません。
2. Code、vendor、private config、鍵、DB、利用者ファイル、永続varを整合する復旧点として保存し、SHA-256・復元を確認。稼働中のCacheやLockを削除しないでください。
3. Runtime ZIPとSHA-256を照合してApplication Rootへ反映。private config・DB・鍵・永続varを保持し、vendorは同梱Lockと整合する一式で配置。Bundle配置後にapp/version.phpを切り替えます。Complete Source ZIPは開発・監査用です。
4. フッターとAsset Revision、`php tools/healthcheck.php`、`php tools/db_current.php verify`、PHP Web SAPIの通信・メモリー・実行時間制限、private var/cache/jmaの生成・アクセス権を確認してください。
5. DashboardでDisasterを追加し、まず1地域・地震のみ、その後最大8カテゴリ、複数地域、手動・自動更新、最新・履歴、取得失敗表示、公式リンク、編集・削除、PC/Mobileを確認。情報未取得や履歴からの消失を安全と扱いません。気象庁・自治体等の公式情報で避難判断を行ってください。
6. 既存Earthquake・Weather・Traffic、RSS、Calendar、Memo、Task、Mail、File Library、Login/2FA等を確認。JMAへの負荷は共有IP全体で確認し、取得間隔を迂回しないでください。異常時はDisasterを停止（Widgetを削除）し、必要なら整合した復旧点へ戻します。

[Release Notes](../RELEASE_NOTES.md) / [総合検証記録](v1.60.0-disaster-audit.md) / [Backup / Restore](backup-and-restore.md)

## V1.59.0 正式版へ更新

1. PHP 8.3以上、現在VersionとMigration状況を確認。V1.58.1から追加SQL・必須Config・依存関係変更なし。
2. Code、vendor、private config、鍵、DB、利用者ファイル、永続varを整合する復旧点として保存し、SHA-256・復元を確認。
3. 正式Runtime ZIPとSHA-256を照合。V1.58.1からの差分反映はapp/・public/・tools/、dev.3反映済みならapp/・public/で足ります。説明書・設定サンプルは必要に応じて更新し、既存private config・DB・鍵・永続varを上書きしないでください。Bundle配置後にapp/version.phpを切り替えます。
4. `php tools/traffic_rail_preflight.php --check` で環境診断。鉄道の2設定は未記載時false。事業者の利用許諾が確認できるまでfalseを維持し、許諾後のみ `--authorized jr_west` または `--authorized hiroden_tram` で単発通信確認。CLIとWeb SAPIの差にも注意し、事業者別に有効化・実環境確認を行います。
5. フッター/Asset Revision 1.59.0、対象路線、公式掲載バッジ、情報経過、取得日時、公式リンク、手動/自動更新、既存バス、Weather、PC/Mobileを確認。失敗・期限切れを平常運行とみなさず、異常時は当該設定をfalseに戻します。稼働中のCache/Lockを削除しないでください。
6. healthcheck、DB verify、既存機能を確認。異常時は整合した復旧点へ戻します。

[Release Notes](../RELEASE_NOTES.md)、[検証記録](v1.59.0-rail-source-validation.md)参照。

## V1.58.1 正式版へ更新

1. PHP 8.3以上、現在VersionとMigration状況を確認。V1.58.0から追加SQL・必須Config・依存関係変更なし。
2. Code、vendor、private config、鍵、DB、利用者ファイル、永続varを整合する復旧点として保存し、SHA-256・復元を確認。
3. 正式Runtime ZIPとSHA-256を照合して反映。private config・DB・鍵・利用者ファイル・永続状態を保持し、Bundle配置後にapp/version.phpを切り替えます。
4. フッター/Asset Revision 1.58.1を確認。既存Trafficの表示設定保存時に他Widgetが再読み込みされず、路線変更時は対象Widgetのみ取得されることを確認。未対応3事業者の表記、公式リンク、手動/自動更新、PC/Mobile表示を確認します。
5. 既存Widgetの動作、healthcheck、DB verifyを確認し、異常時は整合した復旧点へ戻します。Cache/Lockを稼働中に削除しないでください。

## V1.58.0 正式版へ更新

1. PHP 8.3以上、現在Version、DB prefix、Migration適用状況を確認。V1.57.0から追加SQL・必須Config・依存関係変更なし。旧Versionからは未適用Migrationを039まで順番に適用し、既存DBへschema.sqlを再実行しません。
2. 書き込み・送信・定期更新を停止し、Code、vendor、private config、環境変数、鍵、DB、File Library、永続var（GPT料金Ledger/Replay Journalを含む）を整合する復旧点として保存し、SHA-256・復元を確認します。
3. 正式公開後のRuntime ZIPとSHA-256を照合してApplication Rootへ反映します。private config・DB・鍵・利用者ファイル・永続状態を保持し、vendorは同梱Lockと一式で置換。Bundle配置後にapp/version.phpを切り替えます。
4. フッター/Asset Revision 1.58.0、php tools/healthcheck.php、php tools/db_current.php verifyを確認。PHP実行ユーザーがprivate var/cacheへ書き込めることを確認します。Traffic専用Cacheは自動生成され、公開領域へ置きません。
5. DashboardからTrafficを追加し、バスGTFS路線の取得・選択・保存・編集・削除、手動/自動更新、更新時刻、Compact表示、Mobile Modalを確認。JR西日本・広島電鉄電車・アストラムラインは公式リンクのみで、自動運行判定はありません。情報なしを平常運転として扱いません。
6. 実環境ではProviderの公開条件、HTTPS通信、Cacheの書き込み、429/503・古い情報・取得失敗時の表示、公式情報との差を確認。稼働中のCache/Lockの削除や取得間隔の迂回は避けます。
7. Weather、Air Quality、Login/2FA、RSS、Calendar、Memo、Task、Mail、GPT、File Library等も確認。障害時は書き込み停止と更新後データの別途保全を行い、整合した復旧点へ戻します。V1.56.0以降の鍵・ICS・GPT Ledgerに関する復旧注意事項を維持します。

[Release Notes](../RELEASE_NOTES.md)、[Backup / Restore](backup-and-restore.md)参照。

## V1.57.0 正式版へ更新

1. PHP 8.3以上、現在のVersion、DB prefix、Migration適用状況を確認。V1.56.0から追加SQL・必須Config変更なし。旧Versionからは未適用Migrationを039まで番号順に適用し、既存DBへschema.sqlを再実行しません。
2. 書き込み・送信・定期更新を止め、Code、vendor、private config、環境変数、鍵、DB、File Library payload、永続var（GPT料金Ledger/Replay Journalを含む）を整合する復旧点として保存し、SHA-256・復元を確認します。
3. 正式Runtime ZIPとSHA-256を照合し、Application Rootへ反映。private config、DB、鍵、利用者ファイルと永続状態を維持し、vendorは同梱composer.json/lockと一式で置換。Bundle配置後にapp/version.phpを切り替えます。
4. ブラウザを強制再読み込みし、フッターとAsset Revision 1.57.0、php tools/healthcheck.php、php tools/db_current.php verify を確認します。
5. 既存Weather Widgetで概要表示、詳細設定7項目、3/5/7日、地域変更、手動更新、降雨予測・傘判定、公式リンク、MobileでのScroll/Modalを確認。表示設定だけの変更で不要な予報通信を行わないことを確認します。旧Cacheの一括削除は不要です。現地日付跨ぎは次回取得時に再取得し、失敗時は基準日を保持したStale情報を表示します。
6. Air Quality、Login/2FA、RSS、Calendar、Memo、Task、Mail、GPT、File Libraryなど利用中の既存機能を確認。外部Providerの利用条件、実環境の通信・端末・権限は運用環境で確認してください。
7. 障害時は書き込みを止めて更新後のデータを別途保全し、整合した復旧点に戻します。V1.56.0の鍵移行・ICS・GPT Ledgerに関する復旧時の注意も維持します。

[Release Notes](../RELEASE_NOTES.md)、[Backup / Restore](backup-and-restore.md)参照。

## V1.56.0 正式版へ更新

1. PHP 8.3以上と必要な拡張、現在のVersion、DB prefix、Migration 038/039の適用状況を確認します。書き込み・送信・定期更新を止め、実行中の処理を完了させます。
2. Code、vendor、config/local.php、環境変数、現行/旧鍵、DB、File Library payload、永続var（GPT料金LedgerとReplay Journalを含む）を整合する復旧点として保全し、暗号化・SHA256・復元を確認します。
3. V1.55.1からは未適用の `database/migrations/039_v1_56_ics_url_capacity.sql` の `@table_prefix` を実際の `DB_TABLE_PREFIX` に合わせて適用し、ICS URL列がTEXTで既存値が保持されることを確認します。039適用済みのdev.16/17からは追加SQL不要。新規Installのみschema.sql。
4. 正式Runtime ZIPとSHA256を照合し、Application Rootへ展開した内容を反映します。既存private config、DB、鍵、ファイル、varの永続状態を維持。vendorはバックアップ後、同梱composer.json/lockと一式置換し混在させないこと。Complete Source ZIPは開発・監査用です。
5. Bundleを配置してからapp/version.phpを切替え、ブラウザを強制再読み込みします。フッター/Asset Revision 1.56.0を確認。php tools/healthcheck.php と php tools/db_current.php verify を実行します。
6. Login/2FA、RSS、Reader（初回全文再取得）、Search/All RSS、Memo、Task、Calendar/ICS、Game、Weather、Mail、GPT、File Libraryと使用中のWidgetを確認します。Remote Filesは実環境で未解決の互換性課題として別途確認。必須Config追加なし。任意のGPT月額上限・File Library quota・Mail/Remote許可・ICS暗号化等は現在設定を維持します。
7. 障害時は書き込みを止め、更新後の状態を別途保全してから整合した復旧点へ戻します。039適用やKey/ICS移行・新Recovery Code発行後はコードのみのRollbackに注意。古いGPT Ledgerを復元した場合は生成を停止し、Provider Billingと未確定送信を照合するまで再開しないこと。

[復元手順](backup-and-restore.md)、[D4鍵移行](v1.56.0-d4-b-key-rotation.md)、[D7総合監査](v1.56.0-d7-integrated-audit.md)参照。実環境のTLS・Cookie・権限・Backup復元・503・外部Provider互換性は利用環境で確認してください。

## V1.55.1 正式版へ更新

PHP 8.3以上が必要です。v1.55.0からの追加SQL・必須設定変更はありません。v1.54.0からは下記038 Migrationを先に適用します。バックアップ後、旧vendorを退避し、新Runtime ZIPのvendor一式へ置換してください。設定・DB・利用者データは維持します。

## V1.55.0 正式版へ更新

1. アプリケーション、DB、config/local.php、vendor、var、利用者ファイルをバックアップし、更新中は編集を停止します。
2. v1.54.0からは `database/migrations/038_v1_55_memo_format.sql` の `@table_prefix` を実環境の `DB_TABLE_PREFIX` に合わせ、未適用の場合のみ実行します。過去Migrationが未適用なら先に番号順に適用します。新規DBはschema.sqlのみ。
3. memo_format列（VARCHAR(8)、NOT NULL、既定text）を確認します。既存本文・日時は維持されます。既存DBへschema.sqlを再実行しません。
4. 正式Runtime ZIPのSHA-256を照合し、展開したアプリケーションをRootへ上書きします。設定、実DB、稼働データは維持します。Complete Sourceは開発・保管用です。
5. ブラウザを再読み込みし、フッターとアセットRevisionが1.55.0であることを確認します。
6. 既存Text Memo、Markdown新規作成、チェックリスト、編集・プレビュー・全画面、複製、TXT／MD出力、更新日時を確認します。Login／2FAと普段使用するRSS・Calendarなども確認します。

不具合時は編集を停止し、更新後のデータを別途保全してからバックアップを復元します。旧版では4,000文字を超えるMemoやMarkdown表示に対応しません。コードのみのRollbackでデータ互換性を保証しません。形式列を不用意に削除しないでください。

## V1.54.0 正式版へ更新

1. アプリケーション、DB、`config/local.php`、`vendor/`、`var/`、利用者ファイルをバックアップし、更新中の予定編集を停止します。
2. v1.53.0からは `database/migrations/037_v1_54_calendar_ics_uid.sql` の `@table_prefix` を実環境の `DB_TABLE_PREFIX` に変更して適用します。以前の版では先に未適用Migrationを番号順に適用します。Fresh Installでは `database/schema.sql` のみ使用します。
3. 037のUID列・Indexが存在し、有効予定にNULL UIDがないことを確認します。適用済みなら再実行しません。DDL成功後にMigrationが中断した場合は列・Index・markerの状態を確認してから復旧してください。推測で再実行しないでください。
4. 正式Runtime ZIPのSHA-256を照合し、展開したアプリケーションフォルダーからアプリRootへ上書きします。既存の設定・DB・稼働データを上書きしません。Complete Source ZIPは開発・保管用です。
5. フッターが1.54.0、アセットのRevisionも1.54.0であることを確認します。Calendar管理のImport / Exportタブで少数予定のICS出力・プレビュー・新規Calendarへの登録、重複スキップ、ZIP出力を確認します。通常Calendar編集・既存外部購読も確認します。
6. 8 MiBのICSを受信する場合、PHPの `post_max_size` とWebサーバーのRequest上限をmultipartの付加サイズ込みで確認してください（例: 10 MiB以上）。他APIのアプリ側制限は維持します。

Importは既定で追加のみです。追加・更新でもICSに含まれない既存予定・個別例外を削除しません。移行は全期間を推奨し、期間指定は繰り返しを個別予定へ展開します。日付マークはOwner共通情報です。外部購読・Task・Memo・通知履歴は出力対象外です。ZIPは出力のみで、Importは展開後の個別ICSです。対応外の規則はプレビューで通知します。

不具合時はバックアップした旧コードへ戻し、追加したUID列は維持します。Import後のデータを元に戻す場合は、変更後のデータを別途保全した上で、事前DBバックアップから復旧する必要があります。コードの戻しだけではImport済み予定は消えません。

## V1.51.0 正式版へ更新

ICS購読を初めて導入する既存v1.49.1環境では、コード更新前に `database/migrations/035_v1_51_calendar_ics_subscription.sql` を、`@table_prefix`を実環境の`DB_TABLE_PREFIX`に合わせて**1回だけ**適用してください。v1.51.0-dev.1〜dev.4で既に035適用済みなら再実行しません。新規DBは`database/schema.sql`のみで構築します。

正式版v1.51.0はGoogle／Outlook等のICS購読、Calendarへの読み取り専用表示、30分期限のアクセス連動型更新を統合します（開発中のPrecision Sniperは含みません）。更新後の確認とロールバックは [v1.51.0正式版](v1.51.0-release.md) を参照してください。

## V1.41.0 正式版の更新

dev.7適用済みなら正式化差分の `app/version.php` だけを上書きします。追加SQLは不要です。旧TD素材の `public/assets/td/` と `licenses/kenney-td/` は削除できます（正式配布から除外済み）。TDの既存保存・星を維持します。詳しい適用手順は [V1.41.0 Release](v1.41.0-release.md) を参照してください。

V1.40.1からの更新には `database/migrations/032_v1_41_calendar_deadline.sql` が必要です。`@table_prefix` を実環境に合わせて適用します。期日強調は既存予定でOFF、繰り返し予定の個別設定は親から継承します。TDの保存はブラウザー内で、端末間同期はありません。詳しい更新内容は [Release Notes](../RELEASE_NOTES.md) を参照してください。

## 2. DB Migrationが必要か判断する

**既存Databaseへ `database/schema.sql` を再実行しません。**

`schema.sql` はFresh Install用のCurrent完成形で、Fresh Installでは追加Migrationを実行しません。既存環境では、現在Versionから更新先Versionまでに追加されたMigrationのうち、**未適用のものだけ**を番号順に適用します。

判断手順:

1. 現在Versionを確認する。
2. 更新先までの `CHANGELOG.md` / `RELEASE_NOTES.md` を確認する。
3. DB変更があるReleaseだけ [Historical Update / Migration History](update-history.md) でMigration名と順序を確認する。
4. すでにCheckpoint / RC / Production確認で適用済みのMigrationは、正式Release化だけを理由に再実行しない。
5. 各Migrationの `SET @table_prefix` を実環境の `DB_TABLE_PREFIX` と一致させる。
6. 適用前Backupを確保してから実行する。

Fresh Installは [Installation](installation.md) の手順を使用してください。

## 3. Migration適用時の共通ルール

- Migrationは番号順に適用する。
- 未適用であることを確認してから1回だけ実行する。
- Migration SQLの対象Table / Columnと実DBの状態が食い違う場合は、推測で再実行しない。
- `config/local.php`、暗号鍵、OAuth Credential、2FA Secret等のprivate設定をMigrationに合わせて上書きしない。
- DB変更を伴うReleaseでRollbackする場合は、Codeだけを古いVersionへ戻すのではなく、DB互換性を確認する。
- Migration適用後は必要なTable / Column / IndexとApplicationのSmoke Testを確認する。

過去Migrationの具体名・対象Version・注意点は [Historical Update / Migration History](update-history.md) に保持します。

## 4. Gitで更新する場合

Production serverで直接編集していないことを先に確認します。

```powershell
git status --short
git fetch origin
git pull --ff-only
```

`git pull --ff-only` が失敗した場合は、強制Resetで合わせず、Local変更やBranch差分を確認します。

## 5. ZIPで更新する場合

1. ZIPのSHA-256を照合する。
2. 本番Directory外の別folderへ展開する。
3. Top-level directoryと内容を確認する。
4. `config/local.php`、実DB、Secret、生成済みprivate runtime dataが上書きされないことを確認する。
5. Application Rootへ相対PathでCodeを更新する。
6. Release Notesに削除fileが明示されている場合だけ、その一覧を確認して削除する。

単純な上書きでは旧fileが残る場合があります。削除対象と確認できないfileをCleanup目的で一括削除しません。

## 6. 更新後のCurrent Gate

RepositoryのCurrent Gateは次です。

```powershell
php tools/healthcheck.php
php tools/db_current.php verify
bash tests/run-ci.sh
node --check public/js/dashboard.js
```

`db_current.php verify` はCurrentに必要なTable / 重要Column / IndexをRead-onlyで確認します。Legacy DBのSB-13 audit / migration確認が必要な場合だけ `db_sb13.php` を追加使用します。

通常更新では `tests/run-ci.sh` をCurrent Gateとします。Historical Version固有の調査が必要な場合だけ、当時の `tests/run.sh` / `tests/run-v*.sh` を追加で参照します。

GitHub ActionsのCurrent CI / Release verification Runtimeは [CI](ci.md) を正とします。

## 7. Browser Smoke Test

更新内容に応じて必要範囲を確認します。

- Login / Logout / Session / 2FA
- Dashboard表示、Widget追加・編集・並び替え
- RSS / Search Feed / Reader Mode
- Stock
- Calendar / Notification Center
- Mail
- File Library / Remote Files
- Settings
- PC / Smartphoneの主要Modal / Drawer
- JavaScript Console errorなし
- FooterのApplication Version label

変更Scope外の機能をすべて手動確認する必要はありませんが、認証・Dashboard・主要Data表示は最低限のSmoke Test対象とします。

## 8. 問題が発生した場合

1. 最初のFAILまたは最初に確認できた不具合を記録する。
2. DB Migrationの有無を確認する。
3. Code / Config / DBのどこまで戻す必要があるかを切り分ける。
4. [Rollback](rollback.md) に従い、Backupと同じ時点へ戻す。
5. Migrationを伴う場合は、旧Codeと新DB schemaの互換性を推測しない。

## 9. 更新完了記録

最低限、次を残します。

```text
更新前Version / Commit
更新後Version / Commit
配布ZIP SHA-256
適用Migration
Config変更
Backup fileとSHA-256
実施日時
実施者
Current Gate結果
Browser確認結果
問題と対応
```

## Historical Version固有手順

過去Releaseで必要だったMigration、Config、Checkpoint固有の手順は [Historical Update / Migration History](update-history.md) に分離しています。

Historical文書は過去環境の調査・段階Upgradeの確認用です。現在の更新では、Current Release Notes / CHANGELOGを先に確認し、必要な範囲だけ参照してください。
