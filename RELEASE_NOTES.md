# RSS Reader Modernization 1.61.0-dev.6

正式Releaseではありません。dev.5に続く音声操作実機確認用Previewです。最低対応PHPは8.3。
ソース: d2387221c0896db42b28f6270d2e7212c156e406（CI #1842 全8必須ジョブ成功）。Focused CI 48812032782も全16パターン成功。
Preview用変更はVersion/Asset Revisionと説明のみ。mainへのマージ・正式公開・Tag作成は行いません。

## dev.5からの変更

- 解析失敗時の状態を「解析できませんでした。実行待ちではありません。」と明示し、薄いオレンジ背景・暗赤色文字・4px強調線を表示。解析結果にも強調枠線を付ける。
- 音声・文字入力の失敗時は実行不可。入力修正や新しい認識、消去で警告解除。命令辞書・自動実行・読み上げ・D14カウントダウンは維持。
- 状態属性の同値更新を回避。ブラウザテストでは実際の描画スタイルを最大2秒の条件付き確認と厳密な期待値比較で検証。Focused CIと全体CIで全16パターン成功。
- dev.5から追加SQL・必須Config・依存関係変更なし。dev.5のvendor/Lockが正常に適用済みなら再置換不要。app/version.php と public/ の変更および生成済みAssetを反映。


## 主な変更

- Dashboardの音声操作ボタン、Alt+Shift+V、文字入力、日本語音声認識・読み上げに対応。音声認識の開始は手動です。読み取り専用照会は自動確定・読み上げ（初期値OFF）も選択できます。
- 音声認識と読み上げはページ内で排他制御します。音量・速度・音程・日本語音声・端末内音声のみ・利用確認の記憶をBrowser内のOwner別設定として保持できます。入力履歴や音声ファイルを本機能として保存しません。
- Weather、Traffic、Disasterの照会・更新・表示は既存Widgetの取得処理を利用し、Owner・Tab・Cardを再確認、重複取得・Cooldown・古い情報を扱います。不明、期限切れ、部分取得、リンクのみの情報を安全・平常運行と判断しません。
- Dashboardの4 Tab切替には明示確認が必要です。既知のMemo・Mail・GPTの未保存入力や処理中の操作を保護し、確認後にも状態を再検証します。通常のリンク・Swipeは維持します。
- GPT Widgetの既存マイク入力を共通認識基盤へ移行し、従来のGPT利用権限・添付・送信を維持します。Assistant自体は新たなAI APIを呼び出しません。
- Dashboardに限りsame-originのマイク権限を許可し、その他のEndpointは拒否を維持します。音声認識はBrowserの音声サービスに送信される場合があります。Assistantの認識方式と読み上げ音声の範囲は独立。ローカル限定認識は外部認識へ切り替えません。日本語言語パック取得には通信が必要な場合があります。GPT音声入力は従来仕様です。
- Calendar・Task・Mail未読件数・RSS表示済み新着件数・Stock総件数の照会、Memo表示、最大3項目の読み取り専用複合命令、最大120秒の日時条件継承に対応。予定・タスクのタイトルは画面のみ。Stock件数APIは認証済みOwnerに限定します。
- 自動確定・自動読み上げは個別に選択できます。更新・画面移動は手動確認を維持します。自動マイク開始、緊急速報の自動配信、汎用AI会話、任意の命令実行は対象外です。

## 更新

- V1.60.0から追加SQL・必須Configなし。Mail RuntimeのCarbonを3.15.2へセキュリティ更新したため、vendorとcomposer.lockは整合する一式で置換し、旧版と混在させないでください。既存DB・設定・鍵・利用者ファイル・永続varを保持し、整合したバックアップを取得してください。旧Versionからは未適用Migrationを順に確認し、既存DBへschema.sqlを再実行しないでください。
- Runtime ZIPとSHA-256を照合し、PHP 8.3以上・必要拡張・vendor/Lockの整合、HTTPS、実際のPermissions-Policy、フッターとAsset Revision 1.61.0-dev.6を確認してください。
- 実機で認識開始・停止・中断、権限拒否・取り消し、文字入力、読み上げ、端末内音声、画面遷移、Widgetの照会・更新・表示、Tab切替・未保存入力保護、GPT権限・添付・送信、既存機能を確認してください。
- 既存Weather/Traffic/Disasterの外部取得条件・任意の鉄道情報設定・Cache運用を変更しません。災害・運行情報は公式情報を確認してください。

[更新手順](docs/update.md#v1610-正式版へ更新) / [命令仕様](docs/voice-command-parser.md) / [統合監査](docs/voice-integration-audit.md)

## Verification limits

D15 focused CI 48812032782 passed all 16 voice browser configurations and all 48 logged style checks. Exact-source CI #1842 (d2387221) passed all seven core jobs plus the generic final package dry run, including the full voice browser test. The preview export separately verifies version/asset markers, archive manifests, SHA-256 and locked dependencies. No publication or production deployment has been performed.

D7-B baseline CI #1820 (eafa463a) passed all seven core jobs: 716 voice runtime assertions on each PHP 8.1/8.3/8.4 source regression, 16 voice browser configurations, 296 UI readability, 286 account settings and 240 current Settings checks; six additional MariaDB scripts (26 reported checks, zero failure/skip), existing migrations and isolated rollback, Apache security policy and extracted PHP 8.3 Runtime, both preview package types and voice payload/private-state checks. No PHP Warning appeared in the fetched seven job logs. Historical Python Playwright Settings and Article Actions fixtures still skip in the source matrix; current Settings and individual Article contracts are covered, not an exact replay of the historical Article integration scenario. D8 formal source/package and exact-main CI gates must pass before publication.

Speech and provider tests use deterministic Chromium mocks and synthetic evidence, including persisted-page events, not physical microphones, native mobile/Safari behavior, actual bfcache eligibility, provider availability or production performance. Browser speech processing and permission behavior are external; page-local audio lease does not coordinate across tabs. Browser-native speech already started can finish after its data deadline; speech start requires valid data. Known draft protection is not exhaustive autosave. Local-only synthesis and local-only Assistant recognition are independent; actual browser implementation, installed language packs and native autoplay require real-device verification. No cross-tab Widget aggregation or unrestricted conversational commands. Production deployment, actual HTTPS/headers, devices, external providers and upgrade/rollback on a disposable copy require separate verification. PHP 8.1 is source regression compatibility; Runtime requires PHP 8.3+.
