# RSS Reader Modernization 1.58.1

Traffic Widgetの操作・表示改善を行うPatch Releaseです。最低対応PHPは8.3。

## 主な変更

- 既存Traffic Widgetの設定保存はDashboard全体を再読み込みせず、対象Widgetのみを更新します。新規追加・削除は従来どおりです。
- 見出し、色、幅、高さ、表示設定のみの変更時は取得済みの運行情報を再利用し、同一登録路線に対する保存時の上流路線Catalog再取得を抑制します。路線変更時は既存の検証を行い、古い通信結果を無効化して対象Widgetのみ再取得します。
- JR西日本・広島電鉄電車・アストラムラインを交通事業者の選択欄で「自動取得未対応」と明示し、公式リンクのみ利用可能であることを説明します。既存登録データは維持します。
- 自動取得非対応と取得済みデータの判定不明を区別します。既存バスGTFSの取得方式・鮮度・Cache制御は変更しません。鉄道の新規情報取得は追加しません。

## 更新

- V1.58.0から追加SQL、必須Config、依存関係変更なし。既存の設定・DB・鍵・利用者ファイル・永続varを維持し、整合するバックアップを取得してください。
- 正式Runtime ZIPとSHA-256を照合し、Application Rootへ反映します。既存vendorと混在させないこと。PHP 8.3以上。
- フッター/Asset Revision 1.58.1、交通事業者の表記、既存Trafficの設定保存・路線変更・手動/自動更新、他Widgetの保持、PC/Mobile表示を確認してください。
- 以前のSecurity、Cache、Remote Files、Hosting等の運用上の注意事項を維持します。

[更新手順](docs/update.md#v1581-正式版へ更新) / [Backup・Restore](docs/backup-and-restore.md)

## Verification limits

PR #231 passed PHP 8.1/8.3/8.4 regression, Apache isolation, MariaDB, packaged Runtime and Chromium tests (640 layouts, 40 modal cases, eight themes) with fixture transport. No new live rail data integration, real network latency or production deployment verified. V1.58.0 original full-sample replay limitation remains. PHP 8.1 is source compatibility only; distributed Runtime requires PHP 8.3+. Final publication is gated by the existing source/package CI and Release workflow. Production smoke checks remain required.
