# RSS Reader Modernization 1.59.0

Traffic Widgetの鉄道・路面電車の公式掲載情報対応を追加するFeature Releaseです。最低対応PHPは8.3。

## 主な変更

- JR西日本の山陽本線（広島地区）、呉線、可部線、芸備線、広島電鉄電車の市内線・宮島線に対応。鉄道の自動取得は事業者別の任意設定で、初期値は双方falseです。利用許諾・実環境通信の確認後に個別に有効化してください。アストラムラインは公式リンクのみです。
- 公式掲載内容の分類をWidgetのバッジに直接表示します。運休・一部運休・遅延・運転見合わせ・再開/解消報告等の対応済み分類を表示し、JRの検証済み対象路線の報告記載なしは「異常報告なし」、24時間以上経過した広電の告知は「情報経過」と表示します。広電の対応済み分類は遅延報告です。報告なしは平常運行の保証ではありません。取得・解析失敗、取得期限切れ、未対応分類は判定不明とします。
- 事業者単位で運行情報900秒、JR路線マスター24時間の共有Cacheを使用。手動更新による上流取得間隔の迂回は不可。固定HTTPS通信・取得上限・排他・再試行制御・private Cacheを維持します。
- 既存バスGTFS、Weather、保存設定、Owner境界を維持します。将来の音声用の現在運行状態判定は公式掲載判定と独立しており、観測日時未確認の鉄道は音声側ではunknownのままです。音声再生は未実装。

## 更新

- V1.58.1から追加SQL、必須Config、依存関係変更なし。既存設定・DB・鍵・利用者ファイル・永続varを保全し、整合したバックアップを取得してください。
- 正式Runtime ZIPとSHA-256を照合して反映します。vendorは同梱Lockと整合する一式を維持し、private configを上書きしないでください。
- 任意設定 `APP_TRAFFIC_JR_PUBLICATION_ENABLED`、`APP_TRAFFIC_HIRODEN_TRAM_PUBLICATION_ENABLED` は未記載時false。利用許諾確認前はfalseとしてください。falseでは手動更新も外部取得しません。
- `php tools/traffic_rail_preflight.php --check` は通信・Cache書込なしの環境診断。許諾確認後のみ `--authorized jr_west` または `--authorized hiroden_tram` で単発通信診断を行い、Web SAPIでも個別に確認してください。
- フッター/Asset Revision 1.59.0、Trafficの表示・公式リンク・更新時刻・手動/自動更新、PC/Mobile、既存バスと他Widgetの保持を確認してください。

[更新手順](docs/update.md#v1590-正式版へ更新) / [取得・判定検証記録](docs/v1.59.0-rail-source-validation.md) / [Backup・Restore](docs/backup-and-restore.md)

## Verification limits

PR #233 dev.3: focused PHP, classification, activation and Chromium (640 layouts, 40 modal cases, 80 mixed layouts, 80 publication layouts, eight themes), 9264 Runtime package checks, Complete Source, SHA-256 and offline clean-room preflight passed; subsequent full CI passed. User confirmed actual acquisition and revised Widget display (JR cancellation report, aged Hiroden delay report). This does not establish operator authorization, every live incident or recovery transition, observation timestamps, actual train movement, or deployed automatic refresh cadence. Other classifications and failure transitions use fixtures. Hiroden no-notice layout and non-delay live formats remain unverified. Existing V1.58.0 original full-sample replay limitation remains. PHP 8.1 is source compatibility only; distributed Runtime requires PHP 8.3+. Final publication is gated by exact main CI and existing Release verification, and production deployment is separate.
