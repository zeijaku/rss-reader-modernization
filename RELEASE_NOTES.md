# RSS Reader Modernization 1.60.0

Disaster Widgetを追加するFeature Releaseです。最低対応PHPは8.3。

## 主な変更

- 気象庁の公開XML電文から地震、津波、気象警報・注意報、土砂災害、指定河川洪水予報、台風、火山、その他防災情報を取得します。47都道府県の展開ツリー・地域名検索から最大10地域・8カテゴリをWidgetごとに設定できます。既存の公式地域コードを保持し、複数の予報区に分かれる都道府県は個別に選択します。
- 公式地域コードと対応表を使用し、地域優先、緊急度順、カテゴリ絞り込み、取得時刻、発表状態、詳細電文、最新・現状未確認と取得履歴を表示します。表示優先度は公式警報レベルとは別です。
- 訂正・解除・取消・期限経過・取得失敗を区別し、情報の欠落や空のFeedを安全と判断しません。登録地域と照合できない重要情報も保持します。
- Earthquake Widgetと共有するprivate JMA Cacheは固定HTTPS、サイズ制限、排他、再試行制御、4 GiB/UTC日アプリ内取得予算を使用します。手動更新も共有取得間隔を迂回しません。取得開始期限は全体22秒を基準とし、進行中のHTTPは個別timeoutに従います。
- 取得履歴は30日・120件/設定組合せ、最大64組合せのprivate Cacheに保存します。未使用期間、未取得電文、期限・容量による削除は含まれず、完全な警報台帳ではありません。
- 将来の音声連携用構造化データを既存Disaster status APIに追加します。読み上げ・自動配信は未実装。緊急地震速報、実測河川水位、自治体避難情報の直接取得は対象外です。河川水位・避難情報の公式リンクを提供します。

## 更新

- V1.59.0から追加SQL、必須Config、依存関係変更なし。既存DB・設定・鍵・ファイル・永続varを保持し、整合したバックアップを取得してください。
- Runtime ZIPとSHA-256を照合。既存vendorと同梱Lockの整合を保ち、private configを上書きしないでください。PHP 8.3以上、curl・SimpleXML・mbstring・64-bit整数、private var/cacheへの書込みを確認してください。
- フッターとAsset Revision、Disaster追加・編集・削除、地域設定、公式リンク、手動/自動更新、取得状態・履歴、PC/Mobile、既存Earthquake・Weather・Traffic・他Widgetを確認します。
- JMA取得量は他アプリ・共有IPも含めて確認してください。通信制限、取得失敗、古い情報、件数上限は安全を示しません。稼働中のCache/Lockを削除しないでください。

[更新手順](docs/update.md#v1600-正式版へ更新) / [音声データ仕様](docs/disaster-voice-contract.md) / [総合検証記録](docs/v1.60.0-disaster-audit.md)

## Verification limits

D0–D7 focused and full CI passed before D8 integration; D8 adds HTTP authentication/CSRF/owner and packaged runtime privacy gates. The official sample sets exercised 78 seismic/tsunami reports, 21 warning timeline reports and 86 supplementary reports in their respective development stages. Live JMA acquisition was tested on GitHub Actions, not the target rental server. Not every telegram family or actual incident was observed live. Region crosswalks are dated official data; municipality/river inundation boundaries and typhoon approach are not independently predicted. The 2027 tsunami telegram changes require later compatibility review. History is bounded acquired evidence, not a persistent authoritative warning registry. Source window and request limits may omit active warnings; use official services for evacuation decisions. Actual deployment, PHP Web SAPI limits, storage, aggregate concurrency, DNS/TLS and refresh cadence must be checked in the user's environment. PHP 8.1 is source regression compatibility; Runtime requires PHP 8.3+. Final publication is gated by exact main CI, package verification and provenance; production deployment is separate.

### dev.3 display refinement

Disaster and Traffic show compact category/route status rows and prioritized acquired-report counts. Details, history, source health and official links remain accessible by expansion. The shared semantic palette does not imply live safety or verified normal service; acquisition and status contracts are unchanged.

### dev.4 Traffic aggregate refinement

Official Hiroden bulletins at least 24 hours old are counted as 情報経過, separately from fresh delay/change and unknown routes. Neutral grey status; retain official publication details, expiry rules, links and acquisition contract. Disaster presentation is unchanged.
