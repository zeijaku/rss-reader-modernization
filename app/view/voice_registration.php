<?php
declare(strict_types=1);
?>
<div class="card-header d-flex align-items-center flex-wrap gap-2">
    <h2 class="h5 mb-0 me-auto"><i class="fas fa-microphone me-1" aria-hidden="true"></i>スカイネットの音声登録</h2>
    <span class="small text-body-secondary">Mic Standby</span>
</div>
<div class="card-body">
    <div id="micNotice" role="status" aria-atomic="true" class="mb-3">音声登録には HTTPS と対応ブラウザーが必要です。</div>
    <div id="micEditor" hidden>
        <div class="mic-summary mb-3">
            <div>
                <div class="small text-body-secondary">このブラウザーの保存分</div>
                <strong id="micSaved"></strong>
            </div>
            <div class="mic-actions">
                <input type="file" id="micFile" accept=".json,application/json" aria-label="本人用JSON" hidden>
                <button type="button" class="btn btn-outline-secondary btn-sm" id="micImport">本人用JSONを読み込む</button>
                <button type="button" class="btn btn-outline-secondary btn-sm" id="micReset">保存分に戻す</button>
                <button type="button" class="btn btn-outline-secondary btn-sm" id="micNew">新規登録</button>
            </div>
        </div>
        <div class="mic-grid">
            <div class="mic-step">
                <h3 class="h6">1　呼び方を登録</h3>
                <div class="small mb-2" id="micCounts"></div>
                <div class="mic-prompt text-center mb-3">
                    <div class="small" id="micStep"></div>
                    <strong class="fs-4 d-block" id="micPhrase"></strong>
                </div>
                <div id="micExtra" class="mb-2" hidden>
                    <label class="form-label small" for="micSlot">追加する呼び方の登録先</label>
                    <select id="micSlot" class="form-select mb-2"></select>
                    <p class="small mb-0">高め・低め・早口・ゆっくりなど、普段使う声で。基本12件と別の言葉はそのまま残ります。</p>
                </div>
                <p class="small mb-2" id="micHelp">1回3.2秒です。「お話しください」と表示されたら、前後に少し間を空けて一言だけ発音します。</p>
                <button aria-describedby="micHelp" id="micRecord" type="button" class="btn btn-primary w-100">発音を録る</button>
                <button id="micUndo" type="button" class="btn btn-link btn-sm" hidden>直前の登録を取り消す</button>
                <div id="micReview" class="mt-2" hidden>
                    <p id="micSample" class="small mb-2"></p>
                    <div class="mic-actions">
                        <button id="micKeep" type="button" class="btn btn-primary">この発音を登録</button>
                        <button id="micRetry" type="button" class="btn btn-outline-secondary">取り直す</button>
                    </div>
                </div>
            </div>
            <div class="mic-step">
                <h3 class="h6">2　精度を確認</h3>
                <p id="micCalibration" class="small mb-2"></p>
                <label for="micTrial" class="form-label small">試す言葉</label>
                <select id="micTrial" class="form-select mb-2">
                    <option value="normal">スカイネット（通常）</option>
                    <option value="high">スカイネット（高め）</option>
                    <option value="low">スカイネット（低め）</option>
                    <option value="fast">スカイネット（早口）</option>
                    <option value="slow">スカイネット（ゆっくり）</option>
                    <option value="other">スカイネットワーク（誤反応の確認）</option>
                </select>
                <button aria-describedby="micHelp" id="micTest" type="button" class="btn btn-outline-primary w-100">この言葉で試す</button>
                <p class="mt-2 mb-1 small" id="micVerdict" role="status"></p>
                <table class="table table-sm small mb-1 text-end">
                    <caption class="visually-hidden">同じ発話での検出回数と誤反応回数</caption>
                    <thead><tr><th scope="col" class="text-start">確認項目</th><th id="micBefore" scope="col">保存分</th><th scope="col">編集中</th></tr></thead>
                    <tbody id="micResults"></tbody>
                </table>
                <button id="micClear" type="button" class="btn btn-link btn-sm">確認結果をクリア</button>
            </div>
        </div>
        <div class="small mt-2">別タブで待機中の場合は先に停止してください。録音中に画面を離れると中止します。</div>
        <div id="micCapture" class="mic-capture mt-2" hidden>
            <strong id="micCue" role="status"></strong>
            <progress id="micProgress" max="32" value="0" aria-label="収録の進行"></progress>
            <button id="micStop" type="button" class="btn btn-danger">中止</button>
        </div>
        <div class="mic-summary border-top pt-3 mt-3">
            <div>
                <h3 class="h6">3　スカイネットに適用</h3>
                <p id="micGuide" class="small mb-0"></p>
            </div>
            <div class="mic-actions">
                <button id="micExport" type="button" class="btn btn-outline-secondary">本人用JSONを書き出す</button>
                <button id="micApply" type="button" class="btn btn-primary">このブラウザーに適用</button>
            </div>
        </div>
        <p class="small text-body-secondary mt-2 mb-0">音声は端末内で処理し、録音は残しません。適用した声の特徴データはログアウト後もこのブラウザーに残ります。共有端末での保存はお控えください。</p>
    </div>
</div>
