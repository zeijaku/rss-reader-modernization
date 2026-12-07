<!-- V1.38-A Reader Mode: RSS本文をDashboard内で読む -->
<div class="modal fade reader-mode-modal" id="readerModeModal" tabindex="-1" role="dialog" aria-labelledby="readerModeTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable modal-xl reader-mode-dialog" role="document">
        <div class="modal-content">
            <div class="modal-header">
                <div class="reader-mode-heading">
                    <div class="reader-mode-kicker"><i class="fas fa-book-open" aria-hidden="true"></i> Reader Mode</div>
                    <h2 class="modal-title fs-5" id="readerModeTitle">記事を読み込み中...</h2>
                </div>
                <button type="button" class="btn-close reader-mode-close" data-bs-dismiss="modal" aria-label="閉じる"></button>
            </div>
            <div class="modal-body">
                <div class="reader-mode-meta text-muted small" aria-label="記事情報">
                    <span id="readerModeSource"></span>
                    <time id="readerModeDate" datetime=""></time>
                </div>
                <div id="readerModeStatus" class="reader-mode-status" role="status" aria-live="polite">RSS本文を読み込んでいます...</div>
                <div id="readerModeFullTextStatus" class="reader-mode-status reader-mode-full-text-status" role="status" aria-live="polite" hidden></div>
                <article id="readerModeBody" class="reader-mode-body" tabindex="0" hidden></article>
                <p id="readerModeEmpty" class="reader-mode-empty text-muted" hidden>RSS本文がありません。元記事を開いて確認してください。</p>
            </div>
            <div class="modal-footer">
                <button type="button" id="readerModeFullTextButton" class="btn btn-outline-secondary reader-mode-full-text" hidden>
                    <i class="fas fa-file-alt" aria-hidden="true"></i> 全文を取得
                </button>
                <a id="readerModeOriginalLink" class="btn btn-outline-primary reader-mode-original-link" href="#" target="_blank" rel="noopener noreferrer" hidden>
                    <i class="fas fa-external-link-alt" aria-hidden="true"></i> 元記事を開く
                </a>
                <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button>
            </div>
        </div>
    </div>
</div>

<!-- 追加モーダルボタン -->
<!-- <button type="button" class="btn btn-info" data-bs-toggle="modal" data-bs-target="#registerContent"><i class="fas fa-edit fa-fw fa-2x" ></i></button> -->
<!-- 追加モーダル本体 -->
<div class="modal fade" id="registerContent" tabindex="-1" role="dialog" aria-labelledby="registerContentTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document">
        <div class="modal-content">
            <form id="registerContentForm" method="post" action="./">
            <div class="modal-header" style="color: #fff; background-color: #333;">
                <h5 class="modal-title" id="registerContentTitle">RSSを追加</h5>
                <button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button>
            </div>
            <div class="modal-body">

                <label class="form-label" for="registerContentValue"><small class="text-dark">RSSのアドレス</small></label>
                <div class="input-group mb-2 me-sm-2">
                <div class="input-group-text"><i class="fas fa-file-import" aria-hidden="true"></i></div>
                <input type="url" class="form-control registerContentValue" id="registerContentValue" name="registerContentValue" placeholder="https://example.com/feed.xml" required inputmode="url">
                <input type="hidden" id="content_location" class="content_location" value="<?php echo app_html((string) $addTargetLocation); ?>">
                </div>
                <hr>
                <div class="row g-2">
                    <div class="mb-3 col-6"><label class="form-label" for="registerContentWidth"><small class="text-dark">横幅</small></label><select class="form-select registerContentWidth" id="registerContentWidth"><option value="1" selected>1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div>
                    <div class="mb-3 col-6"><label class="form-label" for="registerContentHeight"><small class="text-dark">縦幅</small></label><select class="form-select registerContentHeight" id="registerContentHeight"><option value="1" selected>標準</option><option value="2">縦2段</option></select></div>
                </div>
                <div class="mb-3">
                    <label class="form-label" for="registerContentItemLimit"><small class="text-dark">表示件数</small></label>
                    <input type="number" class="form-control registerContentItemLimit" id="registerContentItemLimit" min="1" max="30" step="1" inputmode="numeric" placeholder="自動" aria-describedby="registerContentItemLimitHelp">
                    <small id="registerContentItemLimitHelp" class="form-text text-muted">空欄はカードの高さに合わせて自動調整します。1～30件を指定できます。</small>
                </div>
                <div class="mb-3">
                    <label class="form-label" for="style_select"><small class="text-dark">コンテンツデザイン指定</small></label>
                    <div class="input-group mb-2 me-sm-2">
                    <div class="input-group-text"><i class="far fa-images" aria-hidden="true"></i></div>
                    <select class="form-select style_select" id="style_select" name="content_style" aria-describedby="adddesignHelp">
                        <option value="success">success</option>
                        <option value="primary">primary</option>
                        <option value="info">info</option>
                        <option value="secondary">secondary</option>
                        <option value="dark">dark</option>
                        <option value="warning">warning</option>
                        <option value="danger">danger</option>
                    </select>
                    </div>
                    <small id="adddesignHelp" class="form-text text-muted">RSSカードの見出し色を指定します</small>
                    <small class="form-text text-muted add-target-note">追加先：<?php echo app_html($addTargetName); ?></small>
                </div>

            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button>
                <button type="submit" class="btn btn-primary submit_content">このタブに追加する</button>
            </div>
            </form>
        </div>
    </div>
</div>

<!-- 変更モーダル本体 -->
<div class="modal fade bd-example-modal-lg" id="changeContent" tabindex="-1" role="dialog" aria-labelledby="changeContentTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document">
        <div class="modal-content">
            <form id="changeContentForm" method="post" action="./">
            <div class="modal-header" style="color: #fff; background-color: #333;">
                <h5 class="modal-title" id="changeContentTitle">RSSを変更</h5>
                <button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button>
            </div>
            <div class="modal-body">

                <label class="form-label" for="changeContentValue"><small class="text-dark">RSSのアドレス</small></label>
                <div class="input-group mb-2 me-sm-2">
                    <div class="input-group-text"><i class="fas fa-file-import" aria-hidden="true"></i></div>
                    <input type="hidden" class="changeContentId" id="changeContentId" name="changeContentId">
                    <input type="url" class="form-control changeContentValue" id="changeContentValue" name="changeContentValue" aria-describedby="changeContentHelp" placeholder="https://example.com/feed.xml" required inputmode="url">
                </div>
                <small id="changeContentHelp" class="form-text text-muted">アドレスまたは見出し色を変更できます</small>
                <hr>
                <div class="row g-2">
                    <div class="mb-3 col-6"><label class="form-label" for="changeContentWidth"><small class="text-dark">横幅</small></label><select class="form-select changeContentWidth" id="changeContentWidth"><option value="1">1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div>
                    <div class="mb-3 col-6"><label class="form-label" for="changeContentHeight"><small class="text-dark">縦幅</small></label><select class="form-select changeContentHeight" id="changeContentHeight"><option value="1">標準</option><option value="2">縦2段</option></select></div>
                </div>
                <div class="mb-3">
                    <label class="form-label" for="changeContentItemLimit"><small class="text-dark">表示件数</small></label>
                    <input type="number" class="form-control changeContentItemLimit" id="changeContentItemLimit" min="1" max="30" step="1" inputmode="numeric" placeholder="自動" aria-describedby="changeContentItemLimitHelp">
                    <small id="changeContentItemLimitHelp" class="form-text text-muted">空欄はカードの高さに合わせて自動調整します。1～30件を指定できます。</small>
                </div>
                <div class="mb-3">
                    <label class="form-label" for="changeContentStyle"><small class="text-dark">コンテンツデザイン指定</small></label>
                    <div class="input-group mb-2 me-sm-2">
                    <div class="input-group-text"><i class="far fa-images"></i></div>
                    <select class="form-select changeContentStyle" id="changeContentStyle" aria-describedby="designHelp">
                        <option value="success">success</option>
                        <option value="primary">primary</option>
                        <option value="info">info</option>
                        <option value="secondary">secondary</option>
                        <option value="dark">dark</option>
                        <option value="warning">warning</option>
                        <option value="danger">danger</option>
                    </select>
                    </div>
                    <small id="designHelp" class="form-text text-muted">RSSカードの見出し色を指定します</small>
                </div>

            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button>
                <button type="button" class="btn btn-outline-danger delete_content">削除する</button>
                <button type="submit" class="btn btn-primary change_content">変更する</button>
            </div>
            </form>
        </div>
    </div>
</div>


<!-- Search Feed追加モーダル -->
<div class="modal fade" id="registerSearchFeed" tabindex="-1" role="dialog" aria-labelledby="registerSearchFeedTitle" aria-hidden="true"><div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content"><form id="registerSearchFeedForm"><div class="modal-header" style="color:#fff;background-color:#333;"><h5 class="modal-title" id="registerSearchFeedTitle"><i class="fas fa-search" aria-hidden="true"></i> Search Feedを追加</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div><div class="modal-body"><input type="hidden" class="registerSearchLocation" value="<?php echo app_html((string) $addTargetLocation); ?>"><?php echo search_feed_form_fields('register'); ?></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">追加</button></div></form></div></div></div>
<!-- Search Feed変更モーダル -->
<div class="modal fade" id="changeSearchFeed" tabindex="-1" role="dialog" aria-labelledby="changeSearchFeedTitle" aria-hidden="true"><div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content"><form id="changeSearchFeedForm"><div class="modal-header" style="color:#fff;background-color:#333;"><h5 class="modal-title" id="changeSearchFeedTitle"><i class="fas fa-search" aria-hidden="true"></i> Search Feedを変更</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div><div class="modal-body"><input type="hidden" class="changeSearchId"><?php echo search_feed_form_fields('change'); ?></div><div class="modal-footer"><button type="button" class="btn btn-outline-danger me-auto delete-search-feed">削除</button><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">変更</button></div></form></div></div></div>


<!-- V1.20-E 全RSS新着追加モーダル -->
<div class="modal fade" id="registerAllRssRecent" tabindex="-1" role="dialog" aria-labelledby="registerAllRssRecentTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content">
        <form id="registerAllRssRecentForm" method="post" action="./">
            <div class="modal-header" style="color:#fff;background-color:#333;">
                <h5 class="modal-title" id="registerAllRssRecentTitle"><i class="fas fa-list" aria-hidden="true"></i> 全RSS新着を追加</h5>
                <button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button>
            </div>
            <div class="modal-body">
                <input type="hidden" class="registerAllRssRecentLocation" value="<?php echo app_html((string) $addTargetLocation); ?>">
                <p class="small text-muted">登録しているRSSを横断し、公開日時の新しい順に表示します。Categoryを指定すると、そのCategoryのFeedだけを取得対象にします。</p>
                <div class="mb-3">
                    <label class="form-label" for="registerAllRssRecentCategory">Feed Category</label>
                    <select id="registerAllRssRecentCategory" class="form-select registerAllRssRecentCategory">
                        <option value="all" selected>すべて</option>
                        <option value="uncategorized">未分類</option>
                    </select>
                    <div class="form-text">RSS管理で設定したFeed Categoryを使用します。</div>
                </div>
                <div class="row g-2">
                    <div class="mb-3 col-6"><label class="form-label" for="registerAllRssRecentLimit">表示件数</label><select id="registerAllRssRecentLimit" class="form-select registerAllRssRecentLimit"><option value="5">5件</option><option value="10" selected>10件</option><option value="20">20件</option><option value="30">30件</option></select></div>
                    <div class="mb-3 col-6"><label class="form-label" for="registerAllRssRecentStyle">見出し色</label><select id="registerAllRssRecentStyle" class="form-select registerAllRssRecentStyle"><option value="success">success</option><option value="primary">primary</option><option value="info">info</option><option value="secondary" selected>secondary</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div>
                </div>
                <div class="row g-2">
                    <div class="mb-3 col-6"><label class="form-label" for="registerAllRssRecentWidth">横幅</label><select id="registerAllRssRecentWidth" class="form-select registerAllRssRecentWidth"><option value="1">1列</option><option value="2" selected>2列</option><option value="3">3列</option><option value="4">全幅</option></select></div>
                    <div class="mb-3 col-6"><label class="form-label" for="registerAllRssRecentHeight">縦幅</label><select id="registerAllRssRecentHeight" class="form-select registerAllRssRecentHeight"><option value="1">標準</option><option value="2" selected>縦2段</option></select></div>
                </div>
            </div>
            <div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">追加</button></div>
        </form>
    </div></div>
</div>

<!-- V1.20-E 全RSS新着変更モーダル -->
<div class="modal fade" id="changeAllRssRecent" tabindex="-1" role="dialog" aria-labelledby="changeAllRssRecentTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content">
        <form id="changeAllRssRecentForm" method="post" action="./">
            <div class="modal-header" style="color:#fff;background-color:#333;">
                <h5 class="modal-title" id="changeAllRssRecentTitle"><i class="fas fa-list" aria-hidden="true"></i> 全RSS新着を変更</h5>
                <button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button>
            </div>
            <div class="modal-body">
                <input type="hidden" class="changeAllRssRecentId">
                <p class="small text-muted">全RSS新着の取得対象Category、表示件数、カードサイズを変更します。</p>
                <div class="mb-3">
                    <label class="form-label" for="changeAllRssRecentCategory">Feed Category</label>
                    <select id="changeAllRssRecentCategory" class="form-select changeAllRssRecentCategory">
                        <option value="all">すべて</option>
                        <option value="uncategorized">未分類</option>
                    </select>
                    <div class="form-text">Category名を変更・削除した場合は、ここで選び直せます。</div>
                </div>
                <div class="row g-2">
                    <div class="mb-3 col-6"><label class="form-label" for="changeAllRssRecentLimit">表示件数</label><select id="changeAllRssRecentLimit" class="form-select changeAllRssRecentLimit"><option value="5">5件</option><option value="10">10件</option><option value="20">20件</option><option value="30">30件</option></select></div>
                    <div class="mb-3 col-6"><label class="form-label" for="changeAllRssRecentStyle">見出し色</label><select id="changeAllRssRecentStyle" class="form-select changeAllRssRecentStyle"><option value="success">success</option><option value="primary">primary</option><option value="info">info</option><option value="secondary">secondary</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div>
                </div>
                <div class="row g-2">
                    <div class="mb-3 col-6"><label class="form-label" for="changeAllRssRecentWidth">横幅</label><select id="changeAllRssRecentWidth" class="form-select changeAllRssRecentWidth"><option value="1">1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div>
                    <div class="mb-3 col-6"><label class="form-label" for="changeAllRssRecentHeight">縦幅</label><select id="changeAllRssRecentHeight" class="form-select changeAllRssRecentHeight"><option value="1">標準</option><option value="2">縦2段</option></select></div>
                </div>
            </div>
            <div class="modal-footer"><button type="button" class="btn btn-outline-danger me-auto delete-all-rss-recent">削除</button><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">変更</button></div>
        </form>
    </div></div>
</div>

<!-- Clock追加モーダル -->
<div class="modal fade" id="registerClock" tabindex="-1" role="dialog" aria-labelledby="registerClockTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document">
        <div class="modal-content">
            <form id="registerClockForm" method="post" action="./">
            <div class="modal-header" style="color: #fff; background-color: #333;">
                <h5 class="modal-title" id="registerClockTitle"><i class="far fa-clock" aria-hidden="true"></i> Clockを追加</h5>
                <button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button>
            </div>
            <div class="modal-body">
                <input type="hidden" class="registerClockLocation" value="<?php echo app_html((string) $addTargetLocation); ?>">
                <div class="mb-3">
                    <label class="form-label" for="registerClockName"><small class="text-dark">見出し</small></label>
                    <input type="text" class="form-control registerClockName" id="registerClockName" value="Clock" maxlength="32" required>
                </div>
                <div class="row g-2">
                    <div class="mb-3 col-md-4">
                        <label class="form-label" for="registerClockHourFormat"><small class="text-dark">時刻表示</small></label>
                        <select class="form-select registerClockHourFormat" id="registerClockHourFormat">
                            <option value="24" selected>24時間</option>
                            <option value="12">12時間</option>
                        </select>
                    </div>
                    <div class="mb-3 col-md-4">
                        <label class="form-label" for="registerClockWidth"><small class="text-dark">横幅</small></label>
                        <select class="form-select registerClockWidth" id="registerClockWidth">
                            <option value="1" selected>1列</option>
                            <option value="2">2列</option>
                            <option value="3">3列</option>
                            <option value="4">全幅</option>
                        </select>
                    </div>
                    <div class="mb-3 col-md-4">
                        <label class="form-label" for="registerClockHeight"><small class="text-dark">縦幅</small></label>
                        <select class="form-select registerClockHeight" id="registerClockHeight"><option value="1" selected>標準</option><option value="2">縦2段</option></select>
                    </div>
                </div>
                <div class="mb-3">
                    <label class="form-label" for="registerClockStyle"><small class="text-dark">見出し色</small></label>
                    <select class="form-select registerClockStyle" id="registerClockStyle">
                        <option value="success">success</option>
                        <option value="primary" selected>primary</option>
                        <option value="info">info</option>
                        <option value="secondary">secondary</option>
                        <option value="dark">dark</option>
                        <option value="warning">warning</option>
                        <option value="danger">danger</option>
                    </select>
                </div>
                <div class="form-check mb-2">
                    <input type="checkbox" class="form-check-input registerClockShowDate" id="registerClockShowDate" checked>
                    <label class="form-check-label" for="registerClockShowDate">日付を表示する</label>
                </div>
                <div class="form-check">
                    <input type="checkbox" class="form-check-input registerClockShowSeconds" id="registerClockShowSeconds">
                    <label class="form-check-label" for="registerClockShowSeconds">秒を表示する</label>
                </div>
                <small class="form-text text-muted mt-3">時刻はBrowserを使用している端末の設定で表示します。</small>
                <small class="form-text text-muted add-target-note">追加先：<?php echo app_html($addTargetName); ?></small>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button>
                <button type="submit" class="btn btn-primary">このタブに追加する</button>
            </div>
            </form>
        </div>
    </div>
</div>

<!-- Clock変更モーダル -->
<div class="modal fade" id="changeClock" tabindex="-1" role="dialog" aria-labelledby="changeClockTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document">
        <div class="modal-content">
            <form id="changeClockForm" method="post" action="./">
            <div class="modal-header" style="color: #fff; background-color: #333;">
                <h5 class="modal-title" id="changeClockTitle"><i class="far fa-clock" aria-hidden="true"></i> Clockを変更</h5>
                <button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button>
            </div>
            <div class="modal-body">
                <input type="hidden" class="changeClockId">
                <div class="mb-3">
                    <label class="form-label" for="changeClockName"><small class="text-dark">見出し</small></label>
                    <input type="text" class="form-control changeClockName" id="changeClockName" maxlength="32" required>
                </div>
                <div class="row g-2">
                    <div class="mb-3 col-md-4">
                        <label class="form-label" for="changeClockHourFormat"><small class="text-dark">時刻表示</small></label>
                        <select class="form-select changeClockHourFormat" id="changeClockHourFormat">
                            <option value="24">24時間</option>
                            <option value="12">12時間</option>
                        </select>
                    </div>
                    <div class="mb-3 col-md-4">
                        <label class="form-label" for="changeClockWidth"><small class="text-dark">横幅</small></label>
                        <select class="form-select changeClockWidth" id="changeClockWidth">
                            <option value="1">1列</option>
                            <option value="2">2列</option>
                            <option value="3">3列</option>
                            <option value="4">全幅</option>
                        </select>
                    </div>
                    <div class="mb-3 col-md-4">
                        <label class="form-label" for="changeClockHeight"><small class="text-dark">縦幅</small></label>
                        <select class="form-select changeClockHeight" id="changeClockHeight"><option value="1" selected>標準</option><option value="2">縦2段</option></select>
                    </div>
                </div>
                <div class="mb-3">
                    <label class="form-label" for="changeClockStyle"><small class="text-dark">見出し色</small></label>
                    <select class="form-select changeClockStyle" id="changeClockStyle">
                        <option value="success">success</option>
                        <option value="primary">primary</option>
                        <option value="info">info</option>
                        <option value="secondary">secondary</option>
                        <option value="dark">dark</option>
                        <option value="warning">warning</option>
                        <option value="danger">danger</option>
                    </select>
                </div>
                <div class="form-check mb-2">
                    <input type="checkbox" class="form-check-input changeClockShowDate" id="changeClockShowDate">
                    <label class="form-check-label" for="changeClockShowDate">日付を表示する</label>
                </div>
                <div class="form-check">
                    <input type="checkbox" class="form-check-input changeClockShowSeconds" id="changeClockShowSeconds">
                    <label class="form-check-label" for="changeClockShowSeconds">秒を表示する</label>
                </div>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button>
                <button type="button" class="btn btn-outline-danger delete_clock">削除する</button>
                <button type="submit" class="btn btn-primary">変更する</button>
            </div>
            </form>
        </div>
    </div>
</div>

<!-- Memo追加モーダル -->
<div class="modal fade" id="registerMemo" tabindex="-1" role="dialog" aria-labelledby="registerMemoTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document">
        <div class="modal-content">
            <form id="registerMemoForm" method="post" action="./">
            <div class="modal-header" style="color: #fff; background-color: #333;">
                <h5 class="modal-title" id="registerMemoTitle"><i class="far fa-sticky-note" aria-hidden="true"></i> Memoを追加</h5>
                <button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button>
            </div>
            <div class="modal-body">
                <input type="hidden" class="registerMemoLocation" value="<?php echo app_html((string) $addTargetLocation); ?>">
                <div class="mb-3">
                    <label class="form-label" for="registerMemoTitleValue"><small class="text-dark">見出し</small></label>
                    <input type="text" class="form-control registerMemoTitleValue" id="registerMemoTitleValue" value="Memo" maxlength="32" required>
                </div>
                <div class="mb-3">
                    <label class="form-label" for="registerMemoFormat"><small class="text-dark">表示形式</small></label>
                    <select class="form-select registerMemoFormat mb-2" id="registerMemoFormat"><option value="text">Text（従来形式）</option><option value="markdown">Markdown</option></select>
                    <label class="form-label" for="registerMemoBody"><small class="text-dark">本文</small></label>
                    <textarea class="form-control memo-textarea registerMemoBody" id="registerMemoBody" maxlength="32000" rows="8" required></textarea>
                    <small class="form-text text-muted">改行を含めて16,000文字まで保存できます。</small>
                </div>
                <div class="row g-2">
                    <div class="mb-3 col-md-4">
                        <label class="form-label" for="registerMemoWidth"><small class="text-dark">横幅</small></label>
                        <select class="form-select registerMemoWidth" id="registerMemoWidth">
                            <option value="1" selected>1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option>
                        </select>
                    </div>
                    <div class="mb-3 col-md-4"><label class="form-label" for="registerMemoHeight"><small class="text-dark">縦幅</small></label><select class="form-select registerMemoHeight" id="registerMemoHeight"><option value="1" selected>標準</option><option value="2">縦2段</option></select></div>
                    <div class="mb-3 col-md-4">
                        <label class="form-label" for="registerMemoStyle"><small class="text-dark">見出し色</small></label>
                        <select class="form-select registerMemoStyle" id="registerMemoStyle">
                            <option value="success" selected>success</option><option value="primary">primary</option><option value="info">info</option><option value="secondary">secondary</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option>
                        </select>
                    </div>
                </div>
                <small class="form-text text-muted add-target-note">追加先：<?php echo app_html($addTargetName); ?></small>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button>
                <button type="submit" class="btn btn-primary">このタブに追加する</button>
            </div>
            </form>
        </div>
    </div>
</div>

<!-- Memo変更モーダル -->
<div class="modal fade" id="changeMemo" tabindex="-1" role="dialog" aria-labelledby="changeMemoTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document">
        <div class="modal-content">
            <form id="changeMemoForm" method="post" action="./">
            <div class="modal-header" style="color: #fff; background-color: #333;">
                <h5 class="modal-title" id="changeMemoTitle"><i class="far fa-sticky-note" aria-hidden="true"></i> Memoを変更</h5>
                <button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button>
            </div>
            <div class="modal-body">
                <input type="hidden" class="changeMemoWidgetId">
                <input type="hidden" class="changeMemoId">
                <input type="hidden" class="changeMemoExpectedSha256">
                <input type="hidden" class="changeMemoExpectedRevision">
                <div class="memo-management mb-3" role="group" aria-label="保存済みMemoの管理">
                    <small class="text-muted">保存済みMemo（編集中の内容は含みません）</small>
                    <div class="memo-management-actions">
                        <button type="button" class="btn btn-sm btn-outline-secondary memo-duplicate"><i class="far fa-copy" aria-hidden="true"></i> 複製</button>
                        <button type="button" class="btn btn-sm btn-outline-secondary memo-download" data-memo-export="txt"><i class="fas fa-download" aria-hidden="true"></i> TXT</button>
                        <button type="button" class="btn btn-sm btn-outline-secondary memo-download" data-memo-export="md"><i class="fas fa-download" aria-hidden="true"></i> Markdown</button>
                    </div>
                </div>
                <div class="mb-3">
                    <label class="form-label" for="changeMemoTitleValue"><small class="text-dark">見出し</small></label>
                    <input type="text" class="form-control changeMemoTitleValue" id="changeMemoTitleValue" maxlength="32" required>
                </div>
                <div class="mb-3">
                    <label class="form-label" for="changeMemoFormat"><small class="text-dark">表示形式</small></label>
                    <select class="form-select changeMemoFormat mb-2" id="changeMemoFormat"><option value="text">Text（従来形式）</option><option value="markdown">Markdown</option></select>
                    <label class="form-label" for="changeMemoBody"><small class="text-dark">本文</small></label>
                    <textarea class="form-control memo-textarea changeMemoBody" id="changeMemoBody" maxlength="32000" rows="8" required></textarea>
                </div>
                <div class="row g-2">
                    <div class="mb-3 col-md-4">
                        <label class="form-label" for="changeMemoWidth"><small class="text-dark">横幅</small></label>
                        <select class="form-select changeMemoWidth" id="changeMemoWidth">
                            <option value="1">1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option>
                        </select>
                    </div>
                    <div class="mb-3 col-md-4"><label class="form-label" for="changeMemoHeight"><small class="text-dark">縦幅</small></label><select class="form-select changeMemoHeight" id="changeMemoHeight"><option value="1" selected>標準</option><option value="2">縦2段</option></select></div>
                    <div class="mb-3 col-md-4">
                        <label class="form-label" for="changeMemoStyle"><small class="text-dark">見出し色</small></label>
                        <select class="form-select changeMemoStyle" id="changeMemoStyle">
                            <option value="success">success</option><option value="primary">primary</option><option value="info">info</option><option value="secondary">secondary</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option>
                        </select>
                    </div>
                </div>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button>
                <button type="button" class="btn btn-outline-danger delete_memo">削除する</button>
                <button type="submit" class="btn btn-primary">変更する</button>
            </div>
            </form>
        </div>
    </div>
</div>

<!-- Task Widget追加モーダル -->
<div class="modal fade" id="registerTaskWidget" tabindex="-1" role="dialog" aria-labelledby="registerTaskWidgetTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document">
        <div class="modal-content">
            <form id="registerTaskWidgetForm" method="post" action="./">
            <div class="modal-header" style="color: #fff; background-color: #333;">
                <h5 class="modal-title" id="registerTaskWidgetTitle"><i class="fas fa-tasks" aria-hidden="true"></i> Taskを追加</h5>
                <button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button>
            </div>
            <div class="modal-body">
                <input type="hidden" class="registerTaskWidgetLocation" value="<?php echo app_html((string) $addTargetLocation); ?>">
                <div class="mb-3">
                    <label class="form-label" for="registerTaskWidgetTitleValue"><small class="text-dark">見出し</small></label>
                    <input type="text" class="form-control registerTaskWidgetTitleValue" id="registerTaskWidgetTitleValue" value="Task" maxlength="32" required>
                </div>
                <div class="row g-2">
                    <div class="mb-3 col-md-4">
                        <label class="form-label" for="registerTaskWidgetWidth"><small class="text-dark">横幅</small></label>
                        <select class="form-select registerTaskWidgetWidth" id="registerTaskWidgetWidth"><option value="1" selected>1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select>
                    </div>
                    <div class="mb-3 col-md-4"><label class="form-label" for="registerTaskWidgetHeight"><small class="text-dark">縦幅</small></label><select class="form-select registerTaskWidgetHeight" id="registerTaskWidgetHeight"><option value="1" selected>標準</option><option value="2">縦2段</option></select></div>
                    <div class="mb-3 col-md-4">
                        <label class="form-label" for="registerTaskWidgetStyle"><small class="text-dark">見出し色</small></label>
                        <select class="form-select registerTaskWidgetStyle" id="registerTaskWidgetStyle"><option value="primary" selected>primary</option><option value="success">success</option><option value="info">info</option><option value="secondary">secondary</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select>
                    </div>
                </div>
                <small class="form-text text-muted add-target-note">追加先：<?php echo app_html($addTargetName); ?></small>
            </div>
            <div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">このタブに追加する</button></div>
            </form>
        </div>
    </div>
</div>

<!-- Task Widget変更モーダル -->
<div class="modal fade" id="changeTaskWidget" tabindex="-1" role="dialog" aria-labelledby="changeTaskWidgetTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document">
        <div class="modal-content">
            <form id="changeTaskWidgetForm" method="post" action="./">
            <div class="modal-header" style="color: #fff; background-color: #333;">
                <h5 class="modal-title" id="changeTaskWidgetTitle"><i class="fas fa-tasks" aria-hidden="true"></i> Task Widgetを変更</h5>
                <button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button>
            </div>
            <div class="modal-body">
                <input type="hidden" class="changeTaskWidgetId">
                <div class="mb-3"><label class="form-label" for="changeTaskWidgetTitleValue"><small class="text-dark">見出し</small></label><input type="text" class="form-control changeTaskWidgetTitleValue" id="changeTaskWidgetTitleValue" maxlength="32" required></div>
                <div class="row g-2">
                    <div class="mb-3 col-md-4"><label class="form-label" for="changeTaskWidgetWidth"><small class="text-dark">横幅</small></label><select class="form-select changeTaskWidgetWidth" id="changeTaskWidgetWidth"><option value="1">1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div>
                    <div class="mb-3 col-md-4"><label class="form-label" for="changeTaskWidgetHeight"><small class="text-dark">縦幅</small></label><select class="form-select changeTaskWidgetHeight" id="changeTaskWidgetHeight"><option value="1" selected>標準</option><option value="2">縦2段</option></select></div>
                    <div class="mb-3 col-md-4"><label class="form-label" for="changeTaskWidgetStyle"><small class="text-dark">見出し色</small></label><select class="form-select changeTaskWidgetStyle" id="changeTaskWidgetStyle"><option value="primary">primary</option><option value="success">success</option><option value="info">info</option><option value="secondary">secondary</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div>
                </div>
                <small class="form-text text-muted">Widgetを削除すると、このWidget内のTaskも論理削除されます。</small>
            </div>
            <div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="button" class="btn btn-outline-danger delete_task_widget">削除する</button><button type="submit" class="btn btn-primary">変更する</button></div>
            </form>
        </div>
    </div>
</div>

<!-- Task項目変更モーダル -->
<div class="modal fade" id="changeTaskItem" tabindex="-1" role="dialog" aria-labelledby="changeTaskItemTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document">
        <div class="modal-content">
            <form id="changeTaskItemForm" method="post" action="./">
            <div class="modal-header" style="color: #fff; background-color: #333;">
                <h5 class="modal-title" id="changeTaskItemTitle"><i class="fas fa-check-square" aria-hidden="true"></i> Taskを変更</h5>
                <button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button>
            </div>
            <div class="modal-body">
                <input type="hidden" class="changeTaskItemId">
                <div class="mb-3"><label class="form-label" for="changeTaskItemTitleValue"><small class="text-dark">Task</small></label><input type="text" class="form-control changeTaskItemTitleValue" id="changeTaskItemTitleValue" maxlength="128" required></div>
                <div class="row g-2">
                    <div class="mb-3 col-7"><label class="form-label" for="changeTaskItemDueDate"><small class="text-dark">期限</small></label><input type="date" class="form-control changeTaskItemDueDate" id="changeTaskItemDueDate"></div>
                    <div class="mb-3 col-5"><label class="form-label" for="changeTaskItemPriority"><small class="text-dark">優先度</small></label><select class="form-select changeTaskItemPriority" id="changeTaskItemPriority"><option value="normal">通常</option><option value="high">高</option><option value="low">低</option></select></div>
                </div>
            </div>
            <div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="button" class="btn btn-outline-danger delete_task_item">削除する</button><button type="submit" class="btn btn-primary">変更する</button></div>
            </form>
        </div>
    </div>
</div>

<!-- Game Widget追加モーダル -->
<div class="modal fade" id="registerGameWidget" tabindex="-1" role="dialog" aria-labelledby="registerGameWidgetTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content">
        <form id="registerGameWidgetForm" method="post" action="./">
        <div class="modal-header" style="color: #fff; background-color: #333;"><h5 class="modal-title" id="registerGameWidgetTitle"><i class="fas fa-chess-knight" aria-hidden="true"></i> Gameを追加</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div>
        <div class="modal-body">
            <div class="mb-3"><label class="form-label" for="registerGameTitleValue"><small class="text-dark">見出し</small></label><input type="text" class="form-control registerGameTitleValue" id="registerGameTitleValue" maxlength="32" value="Icon Quest" required></div>
            <div class="mb-3"><label class="form-label" for="registerGameType"><small class="text-dark">Game</small></label><select class="form-select registerGameType" id="registerGameType"><option value="icon_quest" selected>Icon Quest（5×5 Icon戦略）</option><option value="lights_out">Lights Out（5×5 消灯Puzzle）</option><option value="wire_defense">Wire Defense（Network防衛）</option><option value="maze_chase">Maze Chase（迷路追跡）</option><option value="falling_blocks">Falling Blocks（Block落下）</option><option value="word_tiles">Word Tiles（英語単語）</option><option value="word_tiles_ja">Word Tiles 日本語（ひらがな）</option><option value="tower_defense">Tower Defense（配置・戦術）</option><option value="slg">SLG（ターン制戦略）</option></select></div>
            <input type="hidden" class="registerGameLocation" value="<?php echo app_html((string) $addTargetLocation); ?>">
            <div class="row g-2">
                <div class="mb-3 col-md-4"><label class="form-label" for="registerGameWidth"><small class="text-dark">横幅</small></label><select class="form-select registerGameWidth" id="registerGameWidth"><option value="1" selected>1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div>
                <div class="mb-3 col-md-4"><label class="form-label" for="registerGameHeight"><small class="text-dark">縦幅</small></label><select class="form-select registerGameHeight" id="registerGameHeight"><option value="1" selected>標準</option><option value="2">縦2段</option></select></div>
                    <div class="mb-3 col-md-4"><label class="form-label" for="registerGameStyle"><small class="text-dark">見出し色</small></label><select class="form-select registerGameStyle" id="registerGameStyle"><option value="secondary" selected>secondary</option><option value="primary">primary</option><option value="success">success</option><option value="info">info</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div>
            </div>
            <small class="form-text text-muted add-target-note">追加先：<?php echo app_html($addTargetName); ?></small>
            <small class="form-text text-muted">Gameの進行状態はこのBrowserへ保存され、ServerやDBには保存されません。</small>
        </div>
        <div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">このタブに追加する</button></div>
        </form>
    </div></div>
</div>

<!-- Game Widget変更モーダル -->
<div class="modal fade" id="changeGameWidget" tabindex="-1" role="dialog" aria-labelledby="changeGameWidgetTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content">
        <form id="changeGameWidgetForm" method="post" action="./">
        <div class="modal-header" style="color: #fff; background-color: #333;"><h5 class="modal-title" id="changeGameWidgetTitle"><i class="fas fa-chess-knight" aria-hidden="true"></i> Game Widgetを変更</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div>
        <div class="modal-body">
            <input type="hidden" class="changeGameWidgetId">
            <div class="mb-3"><label class="form-label" for="changeGameTitleValue"><small class="text-dark">見出し</small></label><input type="text" class="form-control changeGameTitleValue" id="changeGameTitleValue" maxlength="32" required></div>
            <div class="mb-3"><label class="form-label" for="changeGameType"><small class="text-dark">Game</small></label><select class="form-select changeGameType" id="changeGameType"><option value="icon_quest">Icon Quest（5×5 Icon戦略）</option><option value="lights_out">Lights Out（5×5 消灯Puzzle）</option><option value="wire_defense">Wire Defense（Network防衛）</option><option value="maze_chase">Maze Chase（迷路追跡）</option><option value="falling_blocks">Falling Blocks（Block落下）</option><option value="word_tiles">Word Tiles（英語単語）</option><option value="word_tiles_ja">Word Tiles 日本語（ひらがな）</option><option value="tower_defense">Tower Defense（配置・戦術）</option><option value="slg">SLG（ターン制戦略）</option></select></div>
            <div class="row g-2">
                <div class="mb-3 col-md-4"><label class="form-label" for="changeGameWidth"><small class="text-dark">横幅</small></label><select class="form-select changeGameWidth" id="changeGameWidth"><option value="1">1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div>
                <div class="mb-3 col-md-4"><label class="form-label" for="changeGameHeight"><small class="text-dark">縦幅</small></label><select class="form-select changeGameHeight" id="changeGameHeight"><option value="1" selected>標準</option><option value="2">縦2段</option></select></div>
                    <div class="mb-3 col-md-4"><label class="form-label" for="changeGameStyle"><small class="text-dark">見出し色</small></label><select class="form-select changeGameStyle" id="changeGameStyle"><option value="secondary">secondary</option><option value="primary">primary</option><option value="success">success</option><option value="info">info</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div>
            </div>
            <small class="form-text text-muted">Widget削除時は、このWidgetのBrowser保存状態も削除します。SLGの共通データは保持します。</small>
        </div>
        <div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="button" class="btn btn-outline-danger delete_game_widget">削除する</button><button type="submit" class="btn btn-primary">変更する</button></div>
        </form>
    </div></div>
</div>

<!-- Calendar Widget追加モーダル -->
<!-- Links Widget -->
<div class="modal fade" id="registerLinksWidget" tabindex="-1" role="dialog" aria-labelledby="registerLinksWidgetTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content">
        <form id="registerLinksWidgetForm" method="post" action="./">
            <div class="modal-header" style="color:#fff;background-color:#555;"><h5 class="modal-title" id="registerLinksWidgetTitle"><i class="fas fa-link" aria-hidden="true"></i> Linksを追加</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div>
            <div class="modal-body">
                <input type="hidden" class="registerLinksLocation" value="<?php echo app_html((string) $addTargetLocation); ?>">
                <div class="mb-3"><label class="form-label" for="registerLinksTitleValue"><small class="text-dark">見出し</small></label><input type="text" class="form-control registerLinksTitleValue" id="registerLinksTitleValue" value="Links" maxlength="32" required></div>
                <div class="row g-2">
                    <div class="mb-3 col-md-4"><label class="form-label" for="registerLinksWidth"><small class="text-dark">横幅</small></label><select class="form-select registerLinksWidth" id="registerLinksWidth"><option value="1" selected>1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div>
                    <div class="mb-3 col-md-4"><label class="form-label" for="registerLinksHeight"><small class="text-dark">縦幅</small></label><select class="form-select registerLinksHeight" id="registerLinksHeight"><option value="1" selected>標準</option><option value="2">縦2段</option></select></div>
                    <div class="mb-3 col-md-4"><label class="form-label" for="registerLinksStyle"><small class="text-dark">見出し色</small></label><select class="form-select registerLinksStyle" id="registerLinksStyle"><option value="secondary" selected>secondary</option><option value="primary">primary</option><option value="success">success</option><option value="info">info</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div>
                </div>
                <p class="small text-muted mb-0">Widget追加後、カード下部から名前とURLを登録出来ます。</p>
            </div>
            <div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">追加</button></div>
        </form>
    </div></div>
</div>

<div class="modal fade" id="changeLinksWidget" tabindex="-1" role="dialog" aria-labelledby="changeLinksWidgetTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content">
        <form id="changeLinksWidgetForm" method="post" action="./">
            <div class="modal-header" style="color:#fff;background-color:#555;"><h5 class="modal-title" id="changeLinksWidgetTitle"><i class="fas fa-link" aria-hidden="true"></i> Linksを編集</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div>
            <div class="modal-body">
                <input type="hidden" class="changeLinksWidgetId">
                <div class="mb-3"><label class="form-label" for="changeLinksTitleValue"><small class="text-dark">見出し</small></label><input type="text" class="form-control changeLinksTitleValue" id="changeLinksTitleValue" maxlength="32" required></div>
                <div class="row g-2">
                    <div class="mb-3 col-md-4"><label class="form-label" for="changeLinksWidth"><small class="text-dark">横幅</small></label><select class="form-select changeLinksWidth" id="changeLinksWidth"><option value="1">1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div>
                    <div class="mb-3 col-md-4"><label class="form-label" for="changeLinksHeight"><small class="text-dark">縦幅</small></label><select class="form-select changeLinksHeight" id="changeLinksHeight"><option value="1">標準</option><option value="2">縦2段</option></select></div>
                    <div class="mb-3 col-md-4"><label class="form-label" for="changeLinksStyle"><small class="text-dark">見出し色</small></label><select class="form-select changeLinksStyle" id="changeLinksStyle"><option value="secondary">secondary</option><option value="primary">primary</option><option value="success">success</option><option value="info">info</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div>
                </div>
            </div>
            <div class="modal-footer"><button type="button" class="btn btn-outline-danger me-auto delete-links-widget"><i class="fas fa-trash-alt" aria-hidden="true"></i> 削除</button><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">保存</button></div>
        </form>
    </div></div>
</div>

<div class="modal fade" id="changeLinkItem" tabindex="-1" role="dialog" aria-labelledby="changeLinkItemTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content">
        <form id="changeLinkItemForm" method="post" action="./">
            <div class="modal-header" style="color:#fff;background-color:#555;"><h5 class="modal-title" id="changeLinkItemTitle"><i class="fas fa-link" aria-hidden="true"></i> リンクを編集</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div>
            <div class="modal-body">
                <input type="hidden" class="changeLinkItemId">
                <div class="mb-3"><label class="form-label" for="changeLinkItemTitleValue"><small class="text-dark">名前</small></label><input type="text" class="form-control changeLinkItemTitleValue" id="changeLinkItemTitleValue" maxlength="128" required></div>
                <div class="mb-3"><label class="form-label" for="changeLinkItemUrlValue"><small class="text-dark">URL</small></label><input type="url" class="form-control changeLinkItemUrlValue" id="changeLinkItemUrlValue" maxlength="2048" required></div>
            </div>
            <div class="modal-footer"><button type="button" class="btn btn-outline-danger me-auto delete-link-item"><i class="fas fa-trash-alt" aria-hidden="true"></i> 削除</button><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">保存</button></div>
        </form>
    </div></div>
</div>

<!-- Disaster Widget settings (D1, no live status yet) -->
<div class="modal fade" id="registerDisasterWidget" tabindex="-1" aria-labelledby="disasterSettingsTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable"><div class="modal-content">
        <form id="disasterSettingsForm" class="d-flex flex-column overflow-hidden">
            <div class="modal-header text-bg-info"><h5 class="modal-title" id="disasterSettingsTitle">Disasterを追加</h5><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="閉じる"></button></div>
            <div class="modal-body">
                <div id="disasterSettingsError" class="alert alert-danger py-2" role="alert" hidden></div>
                <fieldset id="disasterSettingsFields" disabled>
                    <div class="mb-3"><label for="disasterTitle" class="form-label">見出し</label><input id="disasterTitle" class="form-control" maxlength="32" value="Disaster" required></div>
                    <div class="row g-2 mb-3">
                        <div class="col-6 col-sm-4"><label class="form-label" for="disasterWidth">横幅</label><select class="form-select" id="disasterWidth"><option value="1">1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div>
                        <div class="col-6 col-sm-4"><label class="form-label" for="disasterHeight">縦幅</label><select class="form-select" id="disasterHeight"><option value="1">標準</option><option value="2">縦2段</option></select></div>
                        <div class="col-12 col-sm-4"><label class="form-label" for="disasterStyle">見出し色</label><select class="form-select" id="disasterStyle"><option value="info">info</option><option value="primary">primary</option><option value="success">success</option><option value="secondary">secondary</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div>
                    </div>
                    <div class="fw-semibold">登録地域 <span id="disasterSelectedCount">0 / 10</span></div>
                    <div id="disasterSelected" class="list-group mb-3" aria-label="登録地域"></div>
                    <label for="disasterSearch" class="form-label">地域名で検索</label>
                    <input id="disasterSearch" type="search" class="form-control mb-2" maxlength="80" placeholder="例：広島市、広島県、安佐南区">
                    <label for="disasterScope" class="form-label small">表示する地域区分</label>
                    <select class="form-select form-select-sm mb-2" id="disasterScope"><option value="standard">都道府県・市区町村等</option></select>
                    <p class="small text-muted mb-1">＋で地域を展開し、登録する気象庁の地域を選択してください。複数の予報区がある都道府県は必要な予報区を個別に選択します。</p>
                    <div id="disasterCatalogState" class="small text-muted" role="status" aria-live="polite"></div>
                    <div id="disasterOptions" class="disaster-region-tree border rounded mb-3" role="region" tabindex="0" aria-label="地域候補"></div>
                    <div class="fw-semibold mb-1">表示対象</div>
                    <div id="disasterCategories" class="mb-3"></div>
                    <p class="small text-muted mb-0">地域一覧の出典：気象庁。地震・津波・気象警報・指定河川洪水予報・台風・火山・その他の防災電文を表示します。避難判断には公式情報を確認してください。</p>
                </fieldset>
            </div>
            <div class="modal-footer"><button type="button" id="disasterDelete" class="btn btn-outline-danger me-auto" hidden disabled>削除</button><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary" disabled>保存</button></div>
        </form>
    </div></div>
</div>

<!-- Traffic Widget settings (shared create/edit) -->
<div class="modal fade" id="registerTrafficWidget" tabindex="-1" aria-labelledby="trafficSettingsTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable" role="document"><div class="modal-content">
        <form id="trafficSettingsForm" method="post" action="./" class="d-flex flex-column overflow-hidden">
            <div class="modal-header text-bg-info"><h5 class="modal-title" id="trafficSettingsTitle">Trafficを追加</h5><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="閉じる"></button></div>
            <div class="modal-body">
                <div class="alert alert-danger py-2" id="trafficSettingsError" role="alert" hidden></div>
                <fieldset id="trafficSettingsFields" disabled>
                    <div class="mb-3"><label class="form-label" for="trafficTitle">見出し</label><input class="form-control" id="trafficTitle" maxlength="32" value="Traffic" required></div>
                    <div class="row g-2 mb-3">
                        <div class="col-6 col-sm-4"><label class="form-label" for="trafficWidth">横幅</label><select class="form-select" id="trafficWidth"><option value="1">1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div>
                        <div class="col-6 col-sm-4"><label class="form-label" for="trafficHeight">縦幅</label><select class="form-select" id="trafficHeight"><option value="1">標準</option><option value="2">縦2段</option></select></div>
                        <div class="col-12 col-sm-4"><label class="form-label" for="trafficStyle">見出し色</label><select class="form-select" id="trafficStyle"><option value="info">info</option><option value="primary">primary</option><option value="success">success</option><option value="secondary">secondary</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div>
                    </div>
                    <label class="form-label" for="trafficProvider">交通事業者</label>
                    <select class="form-select mb-2" id="trafficProvider"><option value="">事業者を選択</option></select>
                    <label class="form-label" for="trafficSearch">路線検索</label>
                    <input type="search" class="form-control mb-2" id="trafficSearch" maxlength="96" placeholder="路線名・番号・事業者名">
                    <div class="small text-muted mb-2" id="trafficCatalogState" role="status" aria-live="polite"></div>
                    <div class="list-group mb-2 overflow-auto" id="trafficRouteOptions" tabindex="0" aria-label="路線候補"></div>
                    <button type="button" class="btn btn-outline-secondary btn-sm mb-3" id="trafficCatalogRetry" hidden>路線一覧を再取得</button>
                    <div class="fw-semibold mb-1">登録路線 <span id="trafficSelectedCount">0 / 10</span></div>
                    <div class="list-group mb-3" id="trafficSelectedRoutes" aria-label="登録路線"></div>
                    <div class="form-check"><input class="form-check-input" type="checkbox" id="trafficCompact"><label class="form-check-label" for="trafficCompact">コンパクト表示</label></div>
                    <div class="form-check"><input class="form-check-input" type="checkbox" id="trafficUpdated" checked><label class="form-check-label" for="trafficUpdated">最終更新時刻を表示</label></div>
                    <div class="form-check"><input class="form-check-input" type="checkbox" id="trafficOfficial" checked><label class="form-check-label" for="trafficOfficial">公式運行情報リンクを表示</label></div>
                </fieldset>
            </div>
            <div class="modal-footer"><button type="button" class="btn btn-outline-danger me-auto" id="trafficDelete" hidden disabled>削除</button><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary" disabled>保存</button></div>
        </form>
    </div></div>
</div>

<!-- Weather Widget -->
<div class="modal fade" id="registerWeatherWidget" tabindex="-1" role="dialog" aria-labelledby="registerWeatherWidgetTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content">
        <form id="registerWeatherWidgetForm" method="post" action="./">
            <div class="modal-header" style="color:#fff;background-color:#17a2b8;"><h5 class="modal-title" id="registerWeatherWidgetTitle"><i class="fas fa-cloud-sun" aria-hidden="true"></i> Weatherを追加</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div>
            <div class="modal-body">
                <input type="hidden" class="registerWeatherLocationValue" value="<?php echo app_html((string) $addTargetLocation); ?>">
                <div class="mb-3"><label class="form-label" for="registerWeatherTitleValue"><small class="text-dark">見出し</small></label><input type="text" class="form-control registerWeatherTitleValue" id="registerWeatherTitleValue" value="Weather" maxlength="32" required></div>
                <div class="mb-3"><label class="form-label" for="registerWeatherLocation"><small class="text-dark">地域</small></label><input type="text" class="form-control registerWeatherLocation" id="registerWeatherLocation" maxlength="80" placeholder="例: 広島市" required><small class="form-text text-muted">地域名から位置を検索して保存します。</small></div>
                <div class="row g-2">
                    <div class="mb-3 col-md-3"><label class="form-label" for="registerWeatherForecastDays"><small class="text-dark">予報</small></label><select class="form-select registerWeatherForecastDays" id="registerWeatherForecastDays"><option value="3" selected>3日</option><option value="5">5日</option><option value="7">7日</option></select></div>
                    <div class="mb-3 col-md-3"><label class="form-label" for="registerWeatherWidth"><small class="text-dark">横幅</small></label><select class="form-select registerWeatherWidth" id="registerWeatherWidth"><option value="1" selected>1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div>
                    <div class="mb-3 col-md-3"><label class="form-label" for="registerWeatherHeight"><small class="text-dark">縦幅</small></label><select class="form-select registerWeatherHeight" id="registerWeatherHeight"><option value="1" selected>標準</option><option value="2">縦2段</option></select></div>
                    <div class="mb-3 col-md-3"><label class="form-label" for="registerWeatherStyle"><small class="text-dark">見出し色</small></label><select class="form-select registerWeatherStyle" id="registerWeatherStyle"><option value="info" selected>info</option><option value="primary">primary</option><option value="success">success</option><option value="secondary">secondary</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div>
                </div>
                <fieldset class="mb-2">
                    <legend class="fs-6 mb-1">表示項目</legend>
                    <small class="form-text text-muted d-block mb-2">現在の天気・日別基本予報は常に表示します。</small>
                    <div class="row g-1">
                        <div class="col-12 col-sm-6"><div class="form-check"><input type="checkbox" class="form-check-input" name="weather_show_temperature_change" id="registerWeatherShow_temperature_change" value="1" checked><label class="form-check-label" for="registerWeatherShow_temperature_change">前日との気温比較</label></div></div>
                        <div class="col-12 col-sm-6"><div class="form-check"><input type="checkbox" class="form-check-input" name="weather_show_current_details" id="registerWeatherShow_current_details" value="1"><label class="form-check-label" for="registerWeatherShow_current_details">現在の天気詳細</label></div></div>
                        <div class="col-12 col-sm-6"><div class="form-check"><input type="checkbox" class="form-check-input" name="weather_show_rain_outlook" id="registerWeatherShow_rain_outlook" value="1" checked><label class="form-check-label" for="registerWeatherShow_rain_outlook">降雨予測・傘判定</label></div></div>
                        <div class="col-12 col-sm-6"><div class="form-check"><input type="checkbox" class="form-check-input" name="weather_show_hourly" id="registerWeatherShow_hourly" value="1"><label class="form-check-label" for="registerWeatherShow_hourly">時間別予報</label></div></div>
                        <div class="col-12 col-sm-6"><div class="form-check"><input type="checkbox" class="form-check-input" name="weather_show_daily_precipitation" id="registerWeatherShow_daily_precipitation" value="1"><label class="form-check-label" for="registerWeatherShow_daily_precipitation">日別総降水量</label></div></div>
                        <div class="col-12 col-sm-6"><div class="form-check"><input type="checkbox" class="form-check-input" name="weather_show_daily_uv" id="registerWeatherShow_daily_uv" value="1"><label class="form-check-label" for="registerWeatherShow_daily_uv">紫外線予報</label></div></div>
                        <div class="col-12 col-sm-6"><div class="form-check"><input type="checkbox" class="form-check-input" name="weather_show_daily_wind" id="registerWeatherShow_daily_wind" value="1"><label class="form-check-label" for="registerWeatherShow_daily_wind">日別最大風速・突風</label></div></div>
                    </div>
                </fieldset>
            </div>
            <div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">追加</button></div>
        </form>
    </div></div>
</div>

<div class="modal fade" id="changeWeatherWidget" tabindex="-1" role="dialog" aria-labelledby="changeWeatherWidgetTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content">
        <form id="changeWeatherWidgetForm" method="post" action="./">
            <div class="modal-header" style="color:#fff;background-color:#17a2b8;"><h5 class="modal-title" id="changeWeatherWidgetTitle"><i class="fas fa-cloud-sun" aria-hidden="true"></i> Weatherを編集</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div>
            <div class="modal-body">
                <input type="hidden" class="changeWeatherWidgetId">
                <div class="mb-3"><label class="form-label" for="changeWeatherTitleValue"><small class="text-dark">見出し</small></label><input type="text" class="form-control changeWeatherTitleValue" id="changeWeatherTitleValue" maxlength="32" required></div>
                <div class="mb-3"><label class="form-label" for="changeWeatherLocation"><small class="text-dark">地域</small></label><input type="text" class="form-control changeWeatherLocation" id="changeWeatherLocation" maxlength="80" required></div>
                <div class="row g-2">
                    <div class="mb-3 col-md-3"><label class="form-label" for="changeWeatherForecastDays"><small class="text-dark">予報</small></label><select class="form-select changeWeatherForecastDays" id="changeWeatherForecastDays"><option value="3">3日</option><option value="5">5日</option><option value="7">7日</option></select></div>
                    <div class="mb-3 col-md-3"><label class="form-label" for="changeWeatherWidth"><small class="text-dark">横幅</small></label><select class="form-select changeWeatherWidth" id="changeWeatherWidth"><option value="1">1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div>
                    <div class="mb-3 col-md-3"><label class="form-label" for="changeWeatherHeight"><small class="text-dark">縦幅</small></label><select class="form-select changeWeatherHeight" id="changeWeatherHeight"><option value="1">標準</option><option value="2">縦2段</option></select></div>
                    <div class="mb-3 col-md-3"><label class="form-label" for="changeWeatherStyle"><small class="text-dark">見出し色</small></label><select class="form-select changeWeatherStyle" id="changeWeatherStyle"><option value="info">info</option><option value="primary">primary</option><option value="success">success</option><option value="secondary">secondary</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div>
                </div>
                <fieldset class="mb-2">
                    <legend class="fs-6 mb-1">表示項目</legend>
                    <small class="form-text text-muted d-block mb-2">現在の天気・日別基本予報は常に表示します。</small>
                    <div class="row g-1">
                        <div class="col-12 col-sm-6"><div class="form-check"><input type="checkbox" class="form-check-input" name="weather_show_temperature_change" id="changeWeatherShow_temperature_change" value="1" checked><label class="form-check-label" for="changeWeatherShow_temperature_change">前日との気温比較</label></div></div>
                        <div class="col-12 col-sm-6"><div class="form-check"><input type="checkbox" class="form-check-input" name="weather_show_current_details" id="changeWeatherShow_current_details" value="1"><label class="form-check-label" for="changeWeatherShow_current_details">現在の天気詳細</label></div></div>
                        <div class="col-12 col-sm-6"><div class="form-check"><input type="checkbox" class="form-check-input" name="weather_show_rain_outlook" id="changeWeatherShow_rain_outlook" value="1" checked><label class="form-check-label" for="changeWeatherShow_rain_outlook">降雨予測・傘判定</label></div></div>
                        <div class="col-12 col-sm-6"><div class="form-check"><input type="checkbox" class="form-check-input" name="weather_show_hourly" id="changeWeatherShow_hourly" value="1"><label class="form-check-label" for="changeWeatherShow_hourly">時間別予報</label></div></div>
                        <div class="col-12 col-sm-6"><div class="form-check"><input type="checkbox" class="form-check-input" name="weather_show_daily_precipitation" id="changeWeatherShow_daily_precipitation" value="1"><label class="form-check-label" for="changeWeatherShow_daily_precipitation">日別総降水量</label></div></div>
                        <div class="col-12 col-sm-6"><div class="form-check"><input type="checkbox" class="form-check-input" name="weather_show_daily_uv" id="changeWeatherShow_daily_uv" value="1"><label class="form-check-label" for="changeWeatherShow_daily_uv">紫外線予報</label></div></div>
                        <div class="col-12 col-sm-6"><div class="form-check"><input type="checkbox" class="form-check-input" name="weather_show_daily_wind" id="changeWeatherShow_daily_wind" value="1"><label class="form-check-label" for="changeWeatherShow_daily_wind">日別最大風速・突風</label></div></div>
                    </div>
                </fieldset>
            </div>
            <div class="modal-footer"><button type="button" class="btn btn-outline-danger me-auto delete-weather-widget"><i class="fas fa-trash-alt" aria-hidden="true"></i> 削除</button><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">保存</button></div>
        </form>
    </div></div>
</div>

<div class="modal fade" id="registerCalendarWidget" tabindex="-1" role="dialog" aria-labelledby="registerCalendarWidgetTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content">
        <form id="registerCalendarWidgetForm" method="post" action="./">
        <div class="modal-header" style="color: #fff; background-color: #333;"><h5 class="modal-title" id="registerCalendarWidgetTitle"><i class="far fa-calendar-alt" aria-hidden="true"></i> Calendarを追加</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div>
        <div class="modal-body">
            <input type="hidden" class="registerCalendarWidgetLocation" value="<?php echo app_html((string) $addTargetLocation); ?>">
            <div class="mb-3"><label class="form-label" for="registerCalendarWidgetTitleValue"><small class="text-dark">見出し</small></label><input type="text" class="form-control registerCalendarWidgetTitleValue" id="registerCalendarWidgetTitleValue" value="Calendar" maxlength="32" required></div>
            <div class="row g-2">
                <div class="mb-3 col-md-4"><label class="form-label" for="registerCalendarWidgetWidth"><small class="text-dark">横幅</small></label><select class="form-select registerCalendarWidgetWidth" id="registerCalendarWidgetWidth"><option value="1">1列</option><option value="2" selected>2列</option><option value="3">3列</option><option value="4">全幅</option></select></div>
                <div class="mb-3 col-md-4"><label class="form-label" for="registerCalendarWidgetHeight"><small class="text-dark">縦幅</small></label><select class="form-select registerCalendarWidgetHeight" id="registerCalendarWidgetHeight"><option value="1" selected>標準</option><option value="2">縦2段</option></select></div>
                    <div class="mb-3 col-md-4"><label class="form-label" for="registerCalendarWidgetStyle"><small class="text-dark">見出し色</small></label><select class="form-select registerCalendarWidgetStyle" id="registerCalendarWidgetStyle"><option value="info" selected>info</option><option value="primary">primary</option><option value="success">success</option><option value="secondary">secondary</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div>
            </div>
            <div class="form-check"><input type="checkbox" class="form-check-input registerCalendarShowCompletedTasks" id="registerCalendarShowCompletedTasks"><label class="form-check-label" for="registerCalendarShowCompletedTasks">完了済みTaskも表示する</label></div>
            <small class="form-text text-muted add-target-note">追加先：<?php echo app_html($addTargetName); ?></small>
        </div>
        <div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">このタブに追加する</button></div>
        </form>
    </div></div>
</div>

<!-- Calendar Widget変更モーダル -->
<div class="modal fade" id="changeCalendarWidget" tabindex="-1" role="dialog" aria-labelledby="changeCalendarWidgetTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content">
        <form id="changeCalendarWidgetForm" method="post" action="./">
        <div class="modal-header" style="color: #fff; background-color: #333;"><h5 class="modal-title" id="changeCalendarWidgetTitle"><i class="far fa-calendar-alt" aria-hidden="true"></i> Calendar Widgetを変更</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div>
        <div class="modal-body">
            <input type="hidden" class="changeCalendarWidgetId">
            <div class="mb-3"><label class="form-label" for="changeCalendarWidgetTitleValue"><small class="text-dark">見出し</small></label><input type="text" class="form-control changeCalendarWidgetTitleValue" id="changeCalendarWidgetTitleValue" maxlength="32" required></div>
            <div class="row g-2">
                <div class="mb-3 col-md-4"><label class="form-label" for="changeCalendarWidgetWidth"><small class="text-dark">横幅</small></label><select class="form-select changeCalendarWidgetWidth" id="changeCalendarWidgetWidth"><option value="1">1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div>
                <div class="mb-3 col-md-4"><label class="form-label" for="changeCalendarWidgetHeight"><small class="text-dark">縦幅</small></label><select class="form-select changeCalendarWidgetHeight" id="changeCalendarWidgetHeight"><option value="1" selected>標準</option><option value="2">縦2段</option></select></div>
                    <div class="mb-3 col-md-4"><label class="form-label" for="changeCalendarWidgetStyle"><small class="text-dark">見出し色</small></label><select class="form-select changeCalendarWidgetStyle" id="changeCalendarWidgetStyle"><option value="info">info</option><option value="primary">primary</option><option value="success">success</option><option value="secondary">secondary</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div>
            </div>
            <div class="form-check"><input type="checkbox" class="form-check-input changeCalendarShowCompletedTasks" id="changeCalendarShowCompletedTasks"><label class="form-check-label" for="changeCalendarShowCompletedTasks">完了済みTaskも表示する</label></div>
            <small class="form-text text-muted">Widgetを削除しても、登録済みの予定は残ります。</small>
        </div>
        <div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="button" class="btn btn-outline-danger delete_calendar_widget">削除する</button><button type="submit" class="btn btn-primary">変更する</button></div>
        </form>
    </div></div>
</div>

<!-- Calendar予定追加モーダル -->
<?php require __DIR__ . '/calendar_day_mark_modal.php'; ?>
<?php require __DIR__ . '/calendar_search_modal.php'; ?>
<div class="modal fade calendar-event-modal" id="registerCalendarEvent" tabindex="-1" role="dialog" aria-labelledby="registerCalendarEventTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable modal-lg calendar-event-modal-dialog" role="document"><div class="modal-content">
        <form id="registerCalendarEventForm" method="post" action="./">
        <div class="modal-header bg-primary text-white"><h5 class="modal-title" id="registerCalendarEventTitle"><i class="fas fa-calendar-plus" aria-hidden="true"></i> 予定を追加</h5><button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="閉じる"></button></div>
        <div class="modal-body">
            <div class="mb-3"><label class="form-label" for="registerCalendarEventTitleValue"><small class="text-dark">予定</small></label><input type="text" class="form-control registerCalendarEventTitleValue" id="registerCalendarEventTitleValue" maxlength="128" required></div>
            <div class="mb-3 calendar-event-source-field"><label class="form-label" for="registerCalendarEventSource"><small class="text-dark">Calendar</small></label><select class="form-select registerCalendarEventSource" id="registerCalendarEventSource" required><option value="">読み込み中...</option></select></div>
            <div class="row g-2"><div class="mb-3 col-6"><label class="form-label" for="registerCalendarEventStartDate"><small class="text-dark">開始日</small></label><input type="date" class="form-control registerCalendarEventStartDate" id="registerCalendarEventStartDate" required></div><div class="mb-3 col-6"><label class="form-label" for="registerCalendarEventEndDate"><small class="text-dark">終了日</small></label><input type="date" class="form-control registerCalendarEventEndDate" id="registerCalendarEventEndDate" required></div></div>
            <div class="mb-3"><label class="form-label" for="registerCalendarEventNote"><small class="text-dark">メモ</small></label><textarea class="form-control registerCalendarEventNote" id="registerCalendarEventNote" maxlength="2000" rows="2"></textarea></div>
        </div>
        <div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">追加する</button></div>
        </form>
    </div></div>
</div>

<!-- Calendar予定変更モーダル -->
<div class="modal fade calendar-event-modal" id="changeCalendarEvent" tabindex="-1" role="dialog" aria-labelledby="changeCalendarEventTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable modal-lg calendar-event-modal-dialog" role="document"><div class="modal-content">
        <form id="changeCalendarEventForm" method="post" action="./">
        <div class="modal-header bg-primary text-white"><h5 class="modal-title" id="changeCalendarEventTitle"><i class="far fa-calendar-check" aria-hidden="true"></i> 予定を変更</h5><button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="閉じる"></button></div>
        <div class="modal-body">
            <input type="hidden" class="changeCalendarEventId">
            <input type="hidden" class="changeCalendarOccurrenceOriginalStartDate">
            <input type="hidden" class="changeCalendarOccurrenceRevision">
            <fieldset class="calendar-occurrence-scope mb-3" hidden>
                <legend class="form-label"><small class="text-dark">変更する範囲</small></legend>
                <div class="calendar-occurrence-scope-options">
                    <div class="form-check"><input class="form-check-input calendarOccurrenceScope" type="radio" name="calendar_occurrence_scope" id="calendarOccurrenceScopeSingle" value="occurrence" checked><label class="form-check-label" for="calendarOccurrenceScopeSingle">この予定のみ</label></div>
                    <div class="form-check"><input class="form-check-input calendarOccurrenceScope" type="radio" name="calendar_occurrence_scope" id="calendarOccurrenceScopeSeries" value="series"><label class="form-check-label" for="calendarOccurrenceScopeSeries">シリーズ全体</label></div>
                </div>
                <div class="form-text calendar-occurrence-scope-help">シリーズ全体を変更しても、個別変更した回は保持されます。</div>
                <div class="calendar-occurrence-context small text-muted" role="status"></div>
            </fieldset>
            <div class="mb-3"><label class="form-label" for="changeCalendarEventTitleValue"><small class="text-dark">予定</small></label><input type="text" class="form-control changeCalendarEventTitleValue" id="changeCalendarEventTitleValue" maxlength="128" required></div>
            <div class="mb-3 calendar-event-source-field"><label class="form-label" for="changeCalendarEventSource"><small class="text-dark">Calendar</small></label><select class="form-select changeCalendarEventSource" id="changeCalendarEventSource" required><option value="">読み込み中...</option></select><small class="form-text text-muted calendar-event-source-help" hidden>個別OccurrenceではCalendarを変更出来ません。シリーズ全体を選択すると変更出来ます。</small></div>
            <div class="row g-2"><div class="mb-3 col-6"><label class="form-label" for="changeCalendarEventStartDate"><small class="text-dark">開始日</small></label><input type="date" class="form-control changeCalendarEventStartDate" id="changeCalendarEventStartDate" required></div><div class="mb-3 col-6"><label class="form-label" for="changeCalendarEventEndDate"><small class="text-dark">終了日</small></label><input type="date" class="form-control changeCalendarEventEndDate" id="changeCalendarEventEndDate" required></div></div>
            <div class="mb-3"><label class="form-label" for="changeCalendarEventNote"><small class="text-dark">メモ</small></label><textarea class="form-control changeCalendarEventNote" id="changeCalendarEventNote" maxlength="2000" rows="2"></textarea></div>
        </div>
        <div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="button" class="btn btn-outline-secondary restore_calendar_occurrence" hidden>個別変更を元に戻す</button><button type="button" class="btn btn-outline-danger delete_calendar_event">削除する</button><button type="submit" class="btn btn-primary calendar-event-submit">変更する</button></div>
        </form>
    </div></div>
</div>

<!-- Calendar管理モーダル：通常Calendar / 外部ICS購読 / Import・Export -->
<div class="modal fade calendar-manager-modal" id="calendarSourceManager" tabindex="-1" role="dialog" aria-labelledby="calendarSourceManagerTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable modal-lg" role="document"><div class="modal-content">
        <div class="modal-header bg-primary text-white">
            <h5 class="modal-title" id="calendarSourceManagerTitle"><i class="fas fa-layer-group me-2" aria-hidden="true"></i>Calendar管理</h5>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="閉じる"></button>
        </div>
        <div class="modal-body">
            <ul class="nav nav-pills nav-fill gap-2 calendar-manager-tabs mb-3" id="calendarManagerTabs" role="tablist" aria-label="カレンダーの管理対象">
                <li class="nav-item" role="presentation">
                    <button class="nav-link active" id="calendarManagerLocalTab" data-bs-toggle="tab" data-bs-target="#calendarManagerLocalPane" type="button" role="tab" aria-controls="calendarManagerLocalPane" aria-selected="true"><i class="fas fa-layer-group me-1" aria-hidden="true"></i>通常Calendar</button>
                </li>
                <li class="nav-item" role="presentation">
                    <button class="nav-link" id="calendarManagerIcsTab" data-bs-toggle="tab" data-bs-target="#calendarManagerIcsPane" type="button" role="tab" aria-controls="calendarManagerIcsPane" aria-selected="false" tabindex="-1"><i class="fas fa-link me-1" aria-hidden="true"></i>外部ICS購読</button>
                </li>
                <li class="nav-item" role="presentation">
                    <button class="nav-link" id="calendarManagerTransferTab" data-bs-toggle="tab" data-bs-target="#calendarManagerTransferPane" type="button" role="tab" aria-controls="calendarManagerTransferPane" aria-selected="false" tabindex="-1"><i class="fas fa-exchange-alt me-1" aria-hidden="true"></i>Import / Export</button>
                </li>
            </ul>
            <div class="tab-content calendar-manager-content" id="calendarManagerTabContent">
                <section class="tab-pane fade show active" id="calendarManagerLocalPane" role="tabpanel" aria-labelledby="calendarManagerLocalTab" tabindex="0">
                    <div class="calendar-manager-panel">
                        <h6 class="calendar-manager-section-title">通常Calendarを追加</h6>
                        <form id="calendarSourceCreateForm" class="calendar-source-create-form">
                            <div class="row g-2 align-items-end">
                                <div class="col-sm-7"><label class="form-label" for="calendarSourceCreateName">Calendar名</label><input type="text" class="form-control calendarSourceCreateName" id="calendarSourceCreateName" maxlength="40" required></div>
                                <div class="col-sm-3"><label class="form-label" for="calendarSourceCreateColor">識別色</label><select class="form-select calendarSourceCreateColor" id="calendarSourceCreateColor"><option value="blue">青</option><option value="green">緑</option><option value="purple">紫</option><option value="yellow">黄</option><option value="red">赤</option></select></div>
                                <div class="col-sm-2 d-grid"><button type="submit" class="btn btn-primary">追加</button></div>
                            </div>
                        </form>
                    </div>
                    <h6 class="calendar-manager-section-title mt-3">登録済みCalendar</h6>
                    <div class="calendar-source-manager-list" aria-live="polite"><span class="text-body-secondary small">Calendarを読み込んでいます</span></div>
                    <p class="form-text mt-2 mb-0">既定Calendarは削除できません。ほかのCalendarの削除時は、その予定を既定Calendarへ移動します。</p>
                </section>

                <section class="tab-pane fade calendar-ics-manager" id="calendarManagerIcsPane" role="tabpanel" aria-labelledby="calendarManagerIcsTab" tabindex="0" aria-label="外部ICS購読">
                    <div class="calendar-manager-panel">
                        <h6 class="calendar-manager-section-title">ICS購読を追加</h6>
                        <p class="small text-body-secondary mb-3">GoogleやOutlookの非公開ICSを購読します。RSS Readerの表示中は30分間隔で期限確認し、Calendarの更新ボタンでは手動取得を試みます（同一購読の取得は最短60秒間隔）。</p>
                        <form id="calendarIcsCreateForm" autocomplete="off">
                            <div class="row g-2">
                                <div class="col-sm-7">
                                    <label class="form-label" for="calendarIcsCreateName">表示名</label>
                                    <input type="text" id="calendarIcsCreateName" class="form-control calendarIcsCreateName" maxlength="40" required>
                                </div>
                                <div class="col-sm-5">
                                    <label class="form-label" for="calendarIcsCreateColor">識別色</label>
                                    <select id="calendarIcsCreateColor" class="form-select calendarIcsCreateColor"><option value="blue">青</option><option value="green">緑</option><option value="purple">紫</option><option value="yellow">黄</option><option value="red">赤</option></select>
                                </div>
                                <div class="col-12">
                                    <label class="form-label" for="calendarIcsCreateUrl">ICS URL（HTTPSのみ）</label>
                                    <input type="url" id="calendarIcsCreateUrl" class="form-control calendarIcsCreateUrl" maxlength="2048" placeholder="https://..." autocomplete="off" spellcheck="false" required>
                                    <div class="form-text">非公開URLには閲覧用トークンが含まれます。第三者へ共有しないでください。</div>
                                </div>
                            </div>
                            <div class="text-end mt-3"><button type="submit" class="btn btn-primary btn-sm"><i class="fas fa-plus me-1" aria-hidden="true"></i>ICS購読を追加</button></div>
                        </form>
                    </div>
                    <div class="calendar-ics-message alert mt-3 mb-0" role="status" aria-live="polite" hidden></div>
                    <h6 class="calendar-manager-section-title mt-3">登録済みICS購読</h6>
                    <div class="calendar-ics-manager-list" aria-live="polite"><span class="small text-body-secondary">ICS購読を読み込んでいます</span></div>
                </section>
                <?php require __DIR__ . '/calendar_transfer_pane.php'; ?>
            </div>
        </div>
        <div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button></div>
    </div></div>
</div>


<?php require __DIR__ . '/calendar_ics_event_details_modal.php'; ?>

<?php
require_once __DIR__ . '/account_security.php';
$dashboardAccountSecurityState = account_security_view_state((int) $currentUserId, 'Dashboard Account Settings');
?>

<!-- アカウント設定モーダル -->
<div class="modal fade" id="accountSettings" tabindex="-1" role="dialog" aria-labelledby="accountSettingsTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable" role="document">
        <div class="modal-content">
            <div class="modal-header" style="color: #fff; background-color: #555;">
                <h5 class="modal-title" id="accountSettingsTitle"><i class="fas fa-user-cog" aria-hidden="true"></i> アカウント設定</h5>
                <button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button>
            </div>
            <div class="nav nav-tabs account-settings-tabs px-3 pt-2" role="tablist" aria-label="アカウント設定の分類">
                <button class="nav-link active" id="accountBasicTab" data-bs-toggle="tab" data-bs-target="#accountBasicPane" type="button" role="tab" aria-controls="accountBasicPane" aria-selected="true">基本設定</button>
                <button class="nav-link" id="accountSecurityTab" data-bs-toggle="tab" data-bs-target="#accountSecurityPane" type="button" role="tab" aria-controls="accountSecurityPane" aria-selected="false" tabindex="-1">セキュリティ</button>
                <button class="nav-link" id="accountActivityTab" data-bs-toggle="tab" data-bs-target="#accountActivityPane" type="button" role="tab" aria-controls="accountActivityPane" aria-selected="false" tabindex="-1">認証ログ</button>
            </div>
            <div class="modal-body tab-content">
                <div class="tab-pane active" id="accountBasicPane" role="tabpanel" aria-labelledby="accountBasicTab" tabindex="0">
                <p class="small text-muted mb-3">2FAが有効な場合は、変更前にセキュリティタブの「本人確認」で認証してください。</p>
                <section aria-labelledby="accountEmailTitle">
                    <h6 id="accountEmailTitle">メールアドレス変更</h6>
                    <p class="small text-muted">現在のメールアドレスは画面には表示していません。変更後は新しいメールアドレスでLoginしてください。</p>
                    <form id="accountEmailForm" method="post" action="./" autocomplete="on">
                        <div class="mb-3"><label class="form-label" for="accountNewEmail"><small class="text-dark">新しいメールアドレス</small></label><input type="email" class="form-control accountNewEmail" id="accountNewEmail" name="new_email" maxlength="254" autocomplete="email" required></div>
                        <div class="mb-3"><label class="form-label" for="accountCurrentPasswordEmail"><small class="text-dark">現在のパスワード</small></label><input type="password" class="form-control accountCurrentPasswordEmail" id="accountCurrentPasswordEmail" name="current_password" maxlength="<?php echo (int) AUTH_PASSWORD_MAX_LENGTH; ?>" autocomplete="current-password" required></div>
                        <div class="text-end"><button type="submit" class="btn btn-primary">メールアドレスを変更</button></div>
                    </form>
                </section>
                <hr>
                <section aria-labelledby="accountPasswordTitle">
                    <h6 id="accountPasswordTitle">パスワード変更</h6>
                    <form id="accountPasswordForm" method="post" action="./" autocomplete="on">
                        <input type="text" name="username" value="" autocomplete="username" class="visually-hidden" tabindex="-1" aria-hidden="true">
                        <div class="mb-3"><label class="form-label" for="accountCurrentPassword"><small class="text-dark">現在のパスワード</small></label><input type="password" class="form-control accountCurrentPassword" id="accountCurrentPassword" name="current_password" maxlength="<?php echo (int) AUTH_PASSWORD_MAX_LENGTH; ?>" autocomplete="current-password" required></div>
                        <div class="mb-3"><label class="form-label" for="accountNewPassword"><small class="text-dark">新しいパスワード</small></label><input type="password" class="form-control accountNewPassword" id="accountNewPassword" name="new_password" minlength="<?php echo (int) AUTH_PASSWORD_MIN_LENGTH; ?>" maxlength="<?php echo (int) AUTH_PASSWORD_MAX_LENGTH; ?>" autocomplete="new-password" aria-describedby="accountPasswordHelp" required><small id="accountPasswordHelp" class="form-text text-muted"><?php echo (int) AUTH_PASSWORD_MIN_LENGTH; ?>文字以上、<?php echo min(72, (int) AUTH_PASSWORD_MAX_LENGTH); ?>バイト以下で、よく使われるパスワード以外を入力してください。</small></div>
                        <div class="mb-3"><label class="form-label" for="accountNewPasswordConfirmation"><small class="text-dark">新しいパスワード（確認）</small></label><input type="password" class="form-control accountNewPasswordConfirmation" id="accountNewPasswordConfirmation" name="new_password_confirmation" minlength="<?php echo (int) AUTH_PASSWORD_MIN_LENGTH; ?>" maxlength="<?php echo (int) AUTH_PASSWORD_MAX_LENGTH; ?>" autocomplete="new-password" required></div>
                        <div class="text-end"><button type="submit" class="btn btn-primary">パスワードを変更</button></div>
                    </form>
                </section>
                </div>
                <div class="tab-pane" id="accountSecurityPane" role="tabpanel" aria-labelledby="accountSecurityTab" tabindex="0">
                    <?php account_security_render($dashboardAccountSecurityState, 'accountSecurityTitle', false); ?>
                </div>
                <div class="tab-pane" id="accountActivityPane" role="tabpanel" aria-labelledby="accountActivityTab" tabindex="0">
                    <?php account_security_activity_render($dashboardAccountSecurityState); ?>
                </div>
            </div>
            <div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button></div>
        </div>
    </div>
</div>

<!-- 記録用スモールモーダル[Save] -->
<div class="modal fade save_modal" id="saveContent" tabindex="-1" role="dialog" aria-labelledby="saveContentTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-sm save-modal-dialog" role="document">
        <div class="modal-content">
            <div class="modal-header" style="color: #fff; background-color: #333;">
                <h5 class="modal-title" id="saveContentTitle"><i class="fas fa-bookmark" aria-hidden="true"></i> Stockへ保存</h5>
                <button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button>
            </div>
            <div class="modal-body">

                    <div class="text-center">
                        <ul class="list-group list-group-flush">
                            <li class="list-group-item">
                                <button type="button" class="btn btn-primary information_modal_dbsave" aria-label="この記事をStockへ保存">
                                    <i class="far fa-bookmark fa-fw" aria-hidden="true"></i> 保存する
                                </button>
                            </li>
                        </ul>
                    </div>
            </div>
        </div>
    </div>
</div>
<!-- V1.20-E: 全RSS新着 Widget bootstrap -->
<script src="<?php echo htmlspecialchars(app_asset_url('js/all-rss-recent.js'), ENT_QUOTES, 'UTF-8'); ?>"></script>
