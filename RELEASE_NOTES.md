# RSS Reader Modernization 1.57.0

Weather Widgetの気象情報・降雨予測・表示設定を拡張するFeature Releaseです。既存Widget・データ・Security Boundaryを維持します。最低対応PHPは8.3。

## 主な変更

- 現在の体感温度・湿度・風向/風速/突風・気圧・降水量、昼夜Icon、最大12時間の時間別予報と気温Graphを追加。
- 今日・明日の降雨予測・傘判定、日別総降水量・最大UV・最大風速/突風を表示。予報の基準時刻・欠損・Staleを区別し、降雨開始時刻は推定時間帯として扱います。
- 表示項目7種をWidgetごとに設定。現在の天気と日別基本予報は常時表示。既存設定は概要表示（前日比・降雨予測ON、その他の追加詳細OFF）で動作します。
- 保存時の部分更新、地域/日数変更と通信競合への対策、PCの幅1～4列・高さ1～2段、Mobileのページ縦Scroll・時間別横Scroll・設定Modalを改善。
- 気象庁雨雲レーダー・環境省大気環境情報の固定HTTPSリンクを追加。外部サイトの埋め込みや自動取得は行わず、既存Air Qualityは変更しません。
- 既存Cache形式・Key・通常TTLを維持し、次回取得時に現地日付跨ぎを判定。取得失敗時は最大24時間の有効なStale Cacheを利用し、元の日付を保持します。不正Cacheを拒否します。
- 既存Weather APIに将来の音声連携用voiceデータと日本語プレーンテキストを追加。Stale時の傘判定は保留。音声合成・Voice Assistant本体・新規有料APIは含みません。

## 更新

- V1.56.0から追加SQL・必須Config・依存関係変更なし。古いVersionからは未適用Migrationを番号順に適用（039まで）。既存DBにschema.sqlを再実行しないこと。
- Code/DB/private config/鍵/利用者ファイル/永続var（GPT料金LedgerとReplay Journalを含む）を整合する復旧点として保存。書き込みを停止し、正式Runtime ZIPとSHA-256を確認。vendorは同梱Lockと一式で更新し、旧ツリーと混在させないこと。
- フッター/Asset Revision 1.57.0、既存Weatherの表示・設定保存、手動更新、地域/日数変更、時間別/日別予報・公式リンク、Mobile表示を確認。既存Cacheの一括削除は不要。
- Login/2FA、RSS、Calendar、Memo、Mail、GPT、File Library等も確認。V1.56.0のSecurity/運用上の注意事項と未解決の実環境Remote Files互換性・Hosting 503の確認は継続します。

[更新手順](docs/update.md#v1570-正式版へ更新) / [Backup・Restore](docs/backup-and-restore.md) / [V1.56.0総合監査](docs/v1.56.0-d7-integrated-audit.md)

## Verification limits

Development CI uses synthetic databases, mocked weather responses, offline API fixtures and desktop/mobile Chromium; it does not establish live Open-Meteo availability, forecast accuracy, every timezone/DST case, real-device/browser compatibility or production security. The 32 layout combinations are automated viewport tests, not physical-device tests. No audio synthesis, paid GPT calls or production deployment are performed. Existing optional MFA, provider terms/limits, HTTPS/cookie/HSTS/proxy, privileges, storage, backup drills, Remote Files compatibility and hosting 503 monitoring remain operational responsibilities. PHP 8.1 source regression is compatibility-only; shipped Runtime requires PHP 8.3+. Final source/package verification and publication are governed by the existing CI and Release workflows.
