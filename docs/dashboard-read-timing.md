# Dashboard 通信の切り分け

同じタブ構成と回線で、通常の初回表示と再読み込みを比較する。連打や強制更新はせず、途中で手動更新した場合は区別する。配布版の設定でキャッシュ期間が異なるため、前回表示からの秒数も記録する。

Dashboard の Console で次を実行する。通信や保存は行わない。読み込みが止まった場合はその時点と終了時の両方を採る。

```js
(() => {
const core = window.IGuguruDashboardCore;
console.log(JSON.stringify({
  queue: core.readSchedulerSnapshot(),
  live: core.readLiveSnapshot?.(),
  rss: core.feedObservationSnapshot(),
  actions: core.readTimingSnapshot?.()
}, null, 2));
})();
```

- 既存版では actions が省略される。queue の active と pending は実行中と順番待ちの数。全ページ通信の件数ではない。
- actions はページを開いてからの共通キューの終了件数を操作別に集計。完了していない処理は含まない。初回・自動・手動の合計。Mail 本文取得や Calendar の直接通信は含まない。全RSS新着は送信直前にAPI名が変わるため検索と同じ widget.search.fetch に集計される場合がある。
- wait_ms_max は送信前のキュー待ちの最大値。再試行時は同じ処理の各回の待ちを合計する。送信前に中止された待ち時間は含まない。request_ms_max は送信処理開始から応答・失敗・中止までの単一試行の最大値。サーバー処理と回線を含む。elapsed_ms_max は登録から終了までの最大値。各最大値は別の処理に由来しうるので差し引かない。
- completed は中止も含む。failed は中止を除いた最終通信失敗で、timeout / http_429 / http_503 はその内訳の一部。画面描画の成功やデータの鮮度は別に確認する。rss は通常RSS・検索・全RSS新着に限った集計。
- 実際の失敗箇所はブラウザーの Network に出る状態コード、必要なら既存の非公開通信ログの集計と照合する。HAR、Cookie、リクエスト本文、レスポンス本文、未加工のログは共有しない。

live は実行時点の共通キューの内訳。queued は送信待ち、running は通信中、retry_waiting は再試行まで待機中。oldest_wait_ms は現在の順番待ちの最長時間、longest_request_ms は現在実行中の単一試行の最長経過時間。全処理が終わると空になる。集計操作自体は通信しない。
