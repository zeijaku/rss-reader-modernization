(function ($, window, document) {
    'use strict';

    var ns = '.iguguruMailWidget';
    var currentLocation = null;
    var accountCache = [];
    var widgetCache = {};
    var registerMailAutoTitle = true;
    var mailNoticeTimer = null;
    var lastMailNoticeMessage = '';
    var composeMailFiles = [];
    var mailInteractiveTimeout = 30000;

    function csrfToken() {
        return $('meta[name="csrf-token"]').attr('content') || '';
    }

    function apiRequest(action, data, timeout) {
        return $.ajax({
            url: './api_v1.php',
            method: 'POST',
            cache: false,
            dataType: 'json',
            timeout: timeout || 5000,
            data: $.extend({}, data || {}, {'action': action, 'csrf_token': csrfToken()})
        });
    }

    function apiMultipartRequest(action, data, files, timeout) {
        var formData = new window.FormData();
        formData.append('action', action);
        formData.append('csrf_token', csrfToken());
        $.each(data || {}, function (key, value) {
            if (value !== undefined && value !== null) {
                formData.append(key, value);
            }
        });
        (files || []).forEach(function (file) {
            formData.append('attachments[]', file, file.name);
        });
        return $.ajax({
            url: './api_v1.php',
            method: 'POST',
            cache: false,
            dataType: 'json',
            timeout: timeout || 120000,
            data: formData,
            processData: false,
            contentType: false
        });
    }

    function showNotice(message, type, autoCloseMs) {
        var noticeType = type === 'success' ? 'success' : (type === 'info' ? 'info' : 'danger');
        var noticeText = String(message || '処理を完了出来ませんでした');
        var $notice = $('#app-notice');
        var closeMs = Number(autoCloseMs);
        if ($notice.length === 0) { return; }

        if (mailNoticeTimer !== null) {
            window.clearTimeout(mailNoticeTimer);
            mailNoticeTimer = null;
        }

        if (!(closeMs > 0)) {
            closeMs = noticeType === 'success' ? 2500 : (noticeType === 'info' ? 3000 : 6000);
        }

        lastMailNoticeMessage = noticeText;
        $notice
            .removeClass('alert-success alert-info alert-danger')
            .addClass('alert-' + noticeType)
            .attr('role', noticeType === 'danger' ? 'alert' : 'status')
            .attr('data-mail-notice', '1')
            .prop('hidden', false)
            .text(noticeText);

        mailNoticeTimer = window.setTimeout(function () {
            var $current = $('#app-notice');
            // Do not erase a newer notice written by another module.
            if ($current.attr('data-mail-notice') === '1' && $current.text() === noticeText) {
                clearMailNotice();
            }
        }, closeMs);
    }

    function clearMailNotice() {
        var $notice = $('#app-notice');
        if (mailNoticeTimer !== null) {
            window.clearTimeout(mailNoticeTimer);
            mailNoticeTimer = null;
        }
        if ($notice.length === 0 || $notice.attr('data-mail-notice') !== '1') {
            lastMailNoticeMessage = '';
            return;
        }
        // If another module replaced the shared notice, leave it intact.
        if (lastMailNoticeMessage !== '' && $notice.text() !== lastMailNoticeMessage) {
            lastMailNoticeMessage = '';
            return;
        }
        $notice
            .removeClass('alert-success alert-info alert-danger')
            .removeAttr('data-mail-notice role')
            .prop('hidden', true)
            .text('');
        lastMailNoticeMessage = '';
    }

    function errorMessage(xhr, textStatus) {
        if (textStatus === 'timeout') { return 'Mailの読み込みがタイムアウトしました'; }
        if (xhr && xhr.responseJSON && xhr.responseJSON.error && xhr.responseJSON.error.message) {
            return String(xhr.responseJSON.error.message);
        }
        return 'Mailの通信に失敗しました';
    }

    function errorCode(xhr) {
        if (xhr && xhr.responseJSON && xhr.responseJSON.error && xhr.responseJSON.error.code) {
            return String(xhr.responseJSON.error.code);
        }
        return '';
    }

    function responseData(response) {
        if (response && response.ok === true && response.data) { return response.data; }
        return null;
    }

    function detectLocation() {
        var value = $('#main-content').attr('data-dashboard-current-tab');
        return /^[0-3]$/.test(String(value || '')) ? Number(value) : null;
    }

    function loadAssets() {
        if ($('link[data-mail-widget-style]').length === 0) {
            $('<link>')
                .attr('rel', 'stylesheet')
                .attr('href', './css/mail-widget.css?v=1.12.0')
                .attr('data-mail-widget-style', '1')
                .appendTo('head');
        }
    }

    function addUi() {
        if ($('#registerMailWidget').length > 0) { return; }

        var modalHtml = ''
            + '<div class="modal fade" id="registerMailWidget" tabindex="-1" role="dialog" aria-labelledby="registerMailWidgetTitle" aria-hidden="true"><div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content"><form id="registerMailWidgetForm">'
            + '<div class="modal-header mail-modal-header"><h5 class="modal-title" id="registerMailWidgetTitle"><i class="far fa-envelope" aria-hidden="true"></i> Mail Widgetを追加</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div>'
            + '<div class="modal-body"><input type="hidden" class="registerMailLocation"><input type="hidden" class="registerMailFolder" value="INBOX"><div class="mb-3"><label class="form-label">Mail Account</label><select class="form-select registerMailAccount" required></select><small class="form-text text-muted mail-account-empty-note" hidden>Mail Accountがありません。先にAccountを追加してください。</small><div class="mt-2"><button type="button" class="btn btn-sm btn-outline-dark open-mail-account-register">Mail Accountを追加</button><button type="button" class="btn btn-sm btn-outline-secondary ms-1 open-mail-account-manage">Mail Account管理</button></div></div>'
            + '<div class="mb-3"><label class="form-label">見出し</label><input type="text" class="form-control registerMailTitle" value="Mail" maxlength="32" required></div>'
            + '<div class="row g-2"><div class="mb-3 col-4"><label class="form-label">表示件数</label><select class="form-select registerMailLimit"><option value="5" selected>5件</option><option value="10">10件</option></select></div><div class="mb-3 col-4"><label class="form-label">横幅</label><select class="form-select registerMailWidth"><option value="1" selected>1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div><div class="mb-3 col-4"><label class="form-label">縦幅</label><select class="form-select registerMailHeight"><option value="1" selected>標準</option><option value="2">縦2段</option></select></div></div>'
            + '<div class="mb-3"><label class="form-label">見出し色</label><select class="form-select registerMailStyle"><option value="success">success</option><option value="primary" selected>primary</option><option value="info">info</option><option value="secondary">secondary</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div></div>'
            + '<div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary register-mail-submit">追加</button></div></form></div></div></div>'
            + '<div class="modal fade" id="changeMailWidget" tabindex="-1" role="dialog" aria-labelledby="changeMailWidgetTitle" aria-hidden="true"><div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content"><form id="changeMailWidgetForm">'
            + '<div class="modal-header mail-modal-header"><h5 class="modal-title" id="changeMailWidgetTitle"><i class="far fa-envelope" aria-hidden="true"></i> Mail Widgetを変更</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div>'
            + '<div class="modal-body"><input type="hidden" class="changeMailWidgetId"><input type="hidden" class="changeMailFolder" value="INBOX"><div class="mb-3"><label class="form-label">Mail Account</label><select class="form-select changeMailAccount" required></select><button type="button" class="btn btn-sm btn-outline-secondary mt-2 open-mail-account-manage">Mail Account管理</button></div><div class="mb-3"><label class="form-label">見出し</label><input type="text" class="form-control changeMailTitle" maxlength="32" required></div>'
            + '<div class="row g-2"><div class="mb-3 col-4"><label class="form-label">表示件数</label><select class="form-select changeMailLimit"><option value="5">5件</option><option value="10">10件</option></select></div><div class="mb-3 col-4"><label class="form-label">横幅</label><select class="form-select changeMailWidth"><option value="1">1列</option><option value="2">2列</option><option value="3">3列</option><option value="4">全幅</option></select></div><div class="mb-3 col-4"><label class="form-label">縦幅</label><select class="form-select changeMailHeight"><option value="1">標準</option><option value="2">縦2段</option></select></div></div><div class="mb-3"><label class="form-label">見出し色</label><select class="form-select changeMailStyle"><option value="success">success</option><option value="primary">primary</option><option value="info">info</option><option value="secondary">secondary</option><option value="dark">dark</option><option value="warning">warning</option><option value="danger">danger</option></select></div></div>'
            + '<div class="modal-footer"><button type="button" class="btn btn-outline-danger me-auto delete-mail-widget">削除</button><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">変更</button></div></form></div></div></div>'
            + '<div class="modal fade" id="registerMailAccount" tabindex="-1" role="dialog" aria-labelledby="registerMailAccountTitle" aria-hidden="true"><div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content"><form id="registerMailAccountForm" autocomplete="off">'
            + '<div class="modal-header mail-modal-header"><h5 class="modal-title" id="registerMailAccountTitle"><i class="fas fa-at" aria-hidden="true"></i> Mail Accountを追加</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div>'
            + '<div class="modal-body"><div class="border rounded p-3 mb-3"><strong>Gmail</strong><p class="small text-muted mb-2">Google OAuth2で接続します。GoogleのパスワードはRSS Readerへ保存しません。</p><button type="button" class="btn btn-outline-primary connect-google-oauth"><i class="fab fa-google me-1" aria-hidden="true"></i>Gmailを接続</button></div><div class="text-center text-muted small mb-3">または Password / App Passwordで設定</div><div class="mb-3"><label class="form-label">表示名</label><input type="text" class="form-control mailAccountDisplayName" maxlength="128" required></div><div class="mb-3"><label class="form-label">IMAP Host</label><input type="text" class="form-control mailAccountHost" maxlength="253" placeholder="imap.example.com" required></div>'
            + '<div class="row g-2"><div class="mb-3 col-6"><label class="form-label">暗号化</label><select class="form-select mailAccountEncryption"><option value="ssl" selected>SSL/TLS</option><option value="starttls">STARTTLS</option></select></div><div class="mb-3 col-6"><label class="form-label">Port</label><input type="number" class="form-control mailAccountPort" min="1" max="65535" value="993" required></div></div>'
            + '<div class="mb-3"><label class="form-label">User</label><input type="text" class="form-control mailAccountUsername" maxlength="320" autocomplete="username" required></div><div class="mb-3"><label class="form-label">Password / App Password</label><input type="password" class="form-control mailAccountPassword" maxlength="8192" autocomplete="new-password" required></div><small class="form-text text-muted">IMAP Passwordは暗号化して保存します。</small>'
            + '<hr class="my-3"><div class="form-check mb-3"><input type="checkbox" class="form-check-input mailAccountSmtpEnabled" id="mailAccountSmtpEnabled"><label class="form-check-label" for="mailAccountSmtpEnabled">SMTP送信を有効にする</label></div>'
            + '<div class="mailAccountSmtpPanel d-none"><div class="mb-3"><label class="form-label">SMTP Host</label><input type="text" class="form-control mailAccountSmtpHost" maxlength="253" placeholder="smtp.example.com"></div>'
            + '<div class="row g-2"><div class="mb-3 col-6"><label class="form-label">SMTP暗号化</label><select class="form-select mailAccountSmtpEncryption"><option value="ssl">SSL/TLS</option><option value="starttls" selected>STARTTLS</option></select></div><div class="mb-3 col-6"><label class="form-label">SMTP Port</label><input type="number" class="form-control mailAccountSmtpPort" min="1" max="65535" value="587"></div></div>'
            + '<div class="form-check mb-3"><input type="checkbox" class="form-check-input mailAccountSmtpUseImapCredentials" id="mailAccountSmtpUseImapCredentials" checked><label class="form-check-label" for="mailAccountSmtpUseImapCredentials">IMAPのUser / PasswordをSMTPでも使用する</label></div>'
            + '<div class="mailAccountSmtpCredentialPanel d-none"><div class="mb-3"><label class="form-label">SMTP User</label><input type="text" class="form-control mailAccountSmtpUsername" maxlength="320" autocomplete="username"></div><div class="mb-3"><label class="form-label">SMTP Password / App Password</label><input type="password" class="form-control mailAccountSmtpPassword" maxlength="8192" autocomplete="new-password"></div></div>'
            + '<div class="mb-3"><label class="form-label">From Address</label><input type="email" class="form-control mailAccountFromAddress" maxlength="320" autocomplete="email"></div><div class="mb-3"><label class="form-label">From Name</label><input type="text" class="form-control mailAccountFromName" maxlength="128"></div>'
            + '<div class="mb-3"><label class="form-label">送信済み保存</label><select class="form-select mailAccountSentSaveMode"><option value="auto" selected>自動（推奨）</option><option value="server">サーバー側で保存</option><option value="reader">RSS Reader側で保存</option></select><small class="form-text text-muted">自動では送信後にSentを最大約3秒確認し、見つからない場合だけRSS Reader側で保存します。RSS Reader側で保存を固定すると、サーバーも自動保存する環境では重複する可能性があります。</small></div>'
            + '<small class="form-text text-muted">SMTP Passwordも暗号化して保存します。保存したSMTP設定はMail送信に使用します。</small></div></div>'
            + '<div class="modal-footer"><button type="button" class="btn btn-outline-secondary me-auto open-mail-account-manage">Account管理</button><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">保存して接続確認</button></div></form></div></div></div>'
            + '<div class="modal fade" id="manageMailAccounts" tabindex="-1" role="dialog" aria-labelledby="manageMailAccountsTitle" aria-hidden="true"><div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content">'
            + '<div class="modal-header mail-modal-header"><h5 class="modal-title" id="manageMailAccountsTitle"><i class="fas fa-at" aria-hidden="true"></i> Mail Account管理</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div>'
            + '<div class="modal-body"><div class="mail-account-manage-list"></div></div>'
            + '<div class="modal-footer"><button type="button" class="btn btn-outline-primary me-auto connect-google-oauth"><i class="fab fa-google me-1" aria-hidden="true"></i>Gmailを接続</button><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="button" class="btn btn-primary open-mail-account-register-from-manage">Mail Accountを追加</button></div></div></div></div>'
            + '<div class="modal fade" id="editMailAccount" tabindex="-1" role="dialog" aria-labelledby="editMailAccountTitle" aria-hidden="true"><div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content"><form id="editMailAccountForm" autocomplete="off">'
            + '<div class="modal-header mail-modal-header"><h5 class="modal-title" id="editMailAccountTitle"><i class="fas fa-at" aria-hidden="true"></i> Mail Accountを変更</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div>'
            + '<div class="modal-body"><input type="hidden" class="editMailAccountId"><div class="alert alert-info py-2 editMailOAuthNote d-none">Google OAuth2接続です。接続先とGoogle Accountは固定されます。再認可する場合は「Gmailを再接続」を使用してください。</div><div class="mb-3"><label class="form-label">表示名</label><input type="text" class="form-control editMailAccountDisplayName" maxlength="128" required></div><div class="mb-3"><label class="form-label">IMAP Host</label><input type="text" class="form-control editMailAccountHost" maxlength="253" required></div>'
            + '<div class="row g-2"><div class="mb-3 col-6"><label class="form-label">暗号化</label><select class="form-select editMailAccountEncryption"><option value="ssl">SSL/TLS</option><option value="starttls">STARTTLS</option></select></div><div class="mb-3 col-6"><label class="form-label">Port</label><input type="number" class="form-control editMailAccountPort" min="1" max="65535" required></div></div>'
            + '<div class="mb-3"><label class="form-label">User</label><input type="text" class="form-control editMailAccountUsername" maxlength="320" autocomplete="username" required></div><div class="mb-3"><label class="form-label">新しいPassword / App Password</label><input type="password" class="form-control editMailAccountPassword" maxlength="8192" autocomplete="new-password"><small class="form-text text-muted">変更しない場合は空欄のまま保存してください。</small></div>'
            + '<hr class="my-3"><div class="form-check mb-3"><input type="checkbox" class="form-check-input editMailAccountSmtpEnabled" id="editMailAccountSmtpEnabled"><label class="form-check-label" for="editMailAccountSmtpEnabled">SMTP送信を有効にする</label></div>'
            + '<div class="editMailAccountSmtpPanel d-none"><div class="mb-3"><label class="form-label">SMTP Host</label><input type="text" class="form-control editMailAccountSmtpHost" maxlength="253"></div>'
            + '<div class="row g-2"><div class="mb-3 col-6"><label class="form-label">SMTP暗号化</label><select class="form-select editMailAccountSmtpEncryption"><option value="ssl">SSL/TLS</option><option value="starttls">STARTTLS</option></select></div><div class="mb-3 col-6"><label class="form-label">SMTP Port</label><input type="number" class="form-control editMailAccountSmtpPort" min="1" max="65535"></div></div>'
            + '<div class="form-check mb-3"><input type="checkbox" class="form-check-input editMailAccountSmtpUseImapCredentials" id="editMailAccountSmtpUseImapCredentials"><label class="form-check-label" for="editMailAccountSmtpUseImapCredentials">IMAPのUser / PasswordをSMTPでも使用する</label></div>'
            + '<div class="editMailAccountSmtpCredentialPanel d-none"><div class="mb-3"><label class="form-label">SMTP User</label><input type="text" class="form-control editMailAccountSmtpUsername" maxlength="320" autocomplete="username"></div><div class="mb-3"><label class="form-label">新しいSMTP Password / App Password</label><input type="password" class="form-control editMailAccountSmtpPassword" maxlength="8192" autocomplete="new-password"><small class="form-text text-muted">変更しない場合は空欄のまま保存してください。</small></div></div>'
            + '<div class="mb-3"><label class="form-label">From Address</label><input type="email" class="form-control editMailAccountFromAddress" maxlength="320" autocomplete="email"></div><div class="mb-3"><label class="form-label">From Name</label><input type="text" class="form-control editMailAccountFromName" maxlength="128"></div>'
            + '<div class="mb-3"><label class="form-label">送信済み保存</label><select class="form-select editMailAccountSentSaveMode"><option value="auto">自動（推奨）</option><option value="server">サーバー側で保存</option><option value="reader">RSS Reader側で保存</option></select><small class="form-text text-muted">自動では送信後にSentを最大約3秒確認し、見つからない場合だけRSS Reader側で保存します。RSS Reader側で保存を固定すると、サーバーも自動保存する環境では重複する可能性があります。</small></div>'
            + '<small class="form-text text-muted">SMTPを無効化して保存しても設定値は保持されます。IMAP認証情報を使用へ切り替えた場合、別保存していたSMTP Passwordは削除します。</small></div>'
            + '<div class="form-check"><input type="checkbox" class="form-check-input editMailAccountEnabled" id="editMailAccountEnabled"><label class="form-check-label" for="editMailAccountEnabled">有効にする</label></div><small class="form-text text-muted mt-2">無効化すると、このAccountを使用するMail Widgetの取得は停止します。</small></div>'
            + '<div class="modal-footer"><button type="button" class="btn btn-outline-danger me-auto delete-mail-account">削除</button><button type="button" class="btn btn-outline-info test-mail-account" data-mail-connection="imap">IMAP接続確認</button><button type="button" class="btn btn-outline-info test-mail-smtp-account" data-mail-connection="smtp">SMTP接続確認</button><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary">変更</button></div></form></div></div></div>'
            + '<div class="modal fade" id="composeMail" tabindex="-1" role="dialog" aria-labelledby="composeMailTitle" aria-hidden="true"><div class="modal-dialog modal-dialog-centered modal-lg" role="document"><div class="modal-content"><form id="composeMailForm" autocomplete="off">'
            + '<div class="modal-header mail-modal-header"><h5 class="modal-title" id="composeMailTitle"><i class="far fa-paper-plane" aria-hidden="true"></i> 新規Mail</h5><button type="button" class="btn-close" data-bs-theme="dark" data-bs-dismiss="modal" aria-label="閉じる"></button></div>'
            + '<div class="modal-body"><input type="hidden" class="composeMailAccountId"><input type="hidden" class="composeMailMode" value="new"><input type="hidden" class="composeMailReplyMessageId"><div class="mb-2 text-muted small composeMailAccountInfo"></div><div class="mb-3"><label class="form-label">To</label><input type="email" class="form-control composeMailTo" maxlength="320" autocomplete="email" required></div><div class="mb-3"><label class="form-label">件名</label><input type="text" class="form-control composeMailSubject" maxlength="255" required></div><div class="mb-3"><label class="form-label">本文</label><textarea class="form-control composeMailBody" rows="9" maxlength="20000" required></textarea></div><div class="mb-3"><label class="form-label">添付ファイル</label><input type="file" class="form-control composeMailAttachments" multiple><small class="form-text text-muted">最大5ファイル / 1ファイル10MB / 合計20MB。実行・スクリプト系ファイルは添付できません。サーバー設定により、これより小さい上限になる場合があります。</small><div class="composeMailAttachmentList mt-2"></div></div><small class="form-text text-muted composeMailScopeNote">プレーンテキスト本文＋添付ファイルを送信できます。</small></div>'
            + '<div class="modal-footer"><button type="button" class="btn btn-secondary" data-bs-dismiss="modal">閉じる</button><button type="submit" class="btn btn-primary compose-mail-submit"><i class="far fa-paper-plane me-1" aria-hidden="true"></i>送信</button></div></form></div></div></div>';
        $('body').append(modalHtml);

        var $memoItem = $('.drawer-menu-action[data-drawer-modal-target="#registerMemo"]').first().closest('li');
        var $mailItem = $('<li>').append($('<button>')
            .attr({'type': 'button', 'data-drawer-modal-target': '#registerMailWidget'})
            .addClass('btn btn-link text-muted drawer-menu-action drawer-item')
            .append($('<span>').addClass('drawer-item-icon').append($('<i>').addClass('far fa-envelope fa-fw').attr('aria-hidden', 'true')))
            .append($('<span>').addClass('drawer-item-label').text('Mail追加')));
        if ($memoItem.length > 0) { $mailItem.insertAfter($memoItem); }

        var $empty = $('#main-content > .empty-state').first();
        if ($empty.length > 0 && $empty.find('.open-register-mail-widget').length === 0) {
            $('<button>')
                .attr({'type': 'button', 'data-bs-toggle': 'modal', 'data-bs-target': '#registerMailWidget'})
                .addClass('btn btn-outline-secondary ms-2 open-register-mail-widget')
                .text('Mailを追加する')
                .appendTo($empty);
        }
    }

    function accountDisplayName(accountId) {
        var targetId = String(accountId || '');
        var displayName = '';
        accountCache.some(function (account) {
            if (account.enabled !== true || String(account.mail_account_id || '') !== targetId) { return false; }
            displayName = String(account.display_name || '').trim();
            return true;
        });
        return displayName;
    }

    function suggestRegisterMailTitle(force) {
        var displayName = accountDisplayName($('.registerMailAccount').val());
        if (displayName === '') { return; }
        var $title = $('.registerMailTitle');
        var current = String($title.val() || '').trim();
        if (force === true || registerMailAutoTitle === true || current === '' || current === 'Mail') {
            $title.val(displayName);
            registerMailAutoTitle = true;
        }
    }

    function fillAccountSelects() {
        var $selects = $('.registerMailAccount, .changeMailAccount').empty();
        accountCache.forEach(function (account) {
            if (account.enabled !== true) { return; }
            $selects.each(function () {
                $('<option>')
                    .val(String(account.mail_account_id || ''))
                    .text(String(account.display_name || 'Mail'))
                    .appendTo($(this));
            });
        });
        var hasAccount = $selects.first().find('option').length > 0;
        $('.register-mail-submit').prop('disabled', !hasAccount);
        $('.mail-account-empty-note').prop('hidden', hasAccount);
    }

    function loadAccounts(showErrors, selectedAccountId) {
        $('.register-mail-submit').prop('disabled', true);
        $('.mail-account-empty-note').prop('hidden', true);
        return apiRequest('mail.account.list', {}, 7000)
            .done(function (response) {
                var data = responseData(response);
                if (data === null) { return; }
                accountCache = Array.isArray(data.accounts) ? data.accounts : [];
                fillAccountSelects();
                if (/^\d+$/.test(String(selectedAccountId || ''))) {
                    $('.registerMailAccount, .changeMailAccount').val(String(selectedAccountId));
                }
            })
            .fail(function (xhr, textStatus) {
                if (showErrors === true) { showNotice(errorMessage(xhr, textStatus), 'danger'); }
            });
    }

    function findAccount(accountId) {
        var targetId = String(accountId || '');
        var found = null;
        accountCache.some(function (account) {
            if (String(account.mail_account_id || '') !== targetId) { return false; }
            found = account;
            return true;
        });
        return found;
    }

    function sentSaveModeLabel(mode) {
        if (mode === 'server') { return 'Server'; }
        if (mode === 'reader') { return 'RSS Reader'; }
        return 'Auto';
    }

    function renderAccountManagement() {
        var $list = $('.mail-account-manage-list').empty();
        if (!Array.isArray(accountCache) || accountCache.length === 0) {
            $('<div>').addClass('text-muted text-center py-3').text('登録済みのMail Accountはありません').appendTo($list);
            return;
        }

        accountCache.forEach(function (account) {
            var accountId = String(account.mail_account_id || '');
            var enabled = account.enabled === true;
            var smtpEnabled = account.smtp_enabled === true;
            var $item = $('<div>').addClass('mail-account-manage-item').attr('data-mail-account-id', accountId).appendTo($list);
            var $main = $('<div>').addClass('mail-account-manage-main').appendTo($item);
            var $title = $('<div>').addClass('mail-account-manage-title').appendTo($main);
            $('<strong>').text(String(account.display_name || 'Mail')).appendTo($title);
            $('<span>')
                .addClass('badge ms-2 ' + (enabled ? 'bg-success' : 'bg-secondary'))
                .text(enabled ? '有効' : '無効')
                .appendTo($title);
            if (smtpEnabled) {
                $('<span>').addClass('badge ms-1 bg-info text-dark').text('SMTP').appendTo($title);
            }
            if (account.auth_type === 'google_oauth') {
                $('<span>').addClass('badge ms-1 bg-primary').text('Google OAuth2').appendTo($title);
            }
            $('<div>')
                .addClass('mail-account-manage-detail text-muted')
                .text('IMAP: ' + String(account.username || '') + ' / ' + String(account.host || '') + ':' + String(account.port || ''))
                .appendTo($main);
            if (smtpEnabled) {
                $('<div>')
                    .addClass('mail-account-manage-detail text-muted')
                    .text('SMTP: ' + String(account.smtp_host || '') + ':' + String(account.smtp_port || '') + ' / From: ' + String(account.from_address || '') + ' / Sent: ' + sentSaveModeLabel(String(account.sent_save_mode || 'auto')))
                    .appendTo($main);
            }

            var $actions = $('<div>').addClass('mail-account-manage-actions').appendTo($item);
            $('<button>')
                .attr({'type': 'button', 'data-mail-account-id': accountId})
                .addClass('btn btn-sm btn-outline-secondary edit-mail-account')
                .text('編集')
                .appendTo($actions);
            $('<button>')
                .attr({'type': 'button', 'data-mail-account-id': accountId, 'data-mail-connection': 'imap', 'title': enabled ? 'IMAP接続確認' : '無効なAccountは接続確認できません'})
                .prop('disabled', !enabled)
                .addClass('btn btn-sm btn-outline-info test-mail-account-list')
                .text('IMAP確認')
                .appendTo($actions);
            $('<button>')
                .attr({'type': 'button', 'data-mail-account-id': accountId, 'data-mail-connection': 'smtp', 'title': enabled && smtpEnabled ? 'SMTP接続確認' : 'SMTPが無効、またはAccountが無効です'})
                .prop('disabled', !enabled || !smtpEnabled)
                .addClass('btn btn-sm btn-outline-info test-mail-account-list')
                .text('SMTP確認')
                .appendTo($actions);
            if (account.auth_type === 'google_oauth') {
                $('<button>')
                    .attr({'type': 'button', 'title': 'Googleの認可を更新します'})
                    .addClass('btn btn-sm btn-outline-primary connect-google-oauth')
                    .text('Gmail再接続')
                    .appendTo($actions);
            }
        });
    }

    function openAccountManagement() {
        $('#registerMailWidget, #changeMailWidget, #registerMailAccount, #editMailAccount').modal('hide');
        loadAccounts(true).done(function () {
            renderAccountManagement();
            $('#manageMailAccounts').modal('show');
        });
    }

    function syncRegisterSmtpUi() {
        var enabled = $('.mailAccountSmtpEnabled').prop('checked');
        var useImap = $('.mailAccountSmtpUseImapCredentials').prop('checked');
        $('.mailAccountSmtpPanel').toggleClass('d-none', !enabled);
        $('.mailAccountSmtpCredentialPanel').toggleClass('d-none', !enabled || useImap);
        $('.mailAccountSmtpHost, .mailAccountSmtpPort, .mailAccountFromAddress').prop('required', enabled);
        $('.mailAccountSmtpUsername, .mailAccountSmtpPassword').prop('required', enabled && !useImap);
    }

    function syncEditSmtpUi() {
        var googleOAuth = $('#editMailAccount').attr('data-mail-auth-type') === 'google_oauth';
        var enabled = $('.editMailAccountSmtpEnabled').prop('checked');
        var useImap = $('.editMailAccountSmtpUseImapCredentials').prop('checked');
        var accountEnabled = $('.editMailAccountEnabled').prop('checked');
        $('.editMailAccountSmtpPanel').toggleClass('d-none', !enabled);
        $('.editMailAccountSmtpCredentialPanel').toggleClass('d-none', !enabled || useImap);
        $('.editMailAccountSmtpHost, .editMailAccountSmtpPort, .editMailAccountFromAddress').prop('required', enabled);
        $('.editMailAccountSmtpUsername').prop('required', enabled && !useImap);
        // Existing encrypted SMTP password can be retained on edit, therefore
        // the password field itself is intentionally never HTML-required.
        $('.editMailAccountSmtpPassword').prop('required', false);
        $('.test-mail-smtp-account').prop('disabled', !accountEnabled || !enabled);
        $('.test-mail-account').prop('disabled', !accountEnabled);
        $('.editMailOAuthNote').toggleClass('d-none', !googleOAuth);
        $('.editMailAccountHost, .editMailAccountPort, .editMailAccountEncryption, .editMailAccountUsername, .editMailAccountSmtpEnabled, .editMailAccountSmtpHost, .editMailAccountSmtpPort, .editMailAccountSmtpEncryption, .editMailAccountSmtpUseImapCredentials, .editMailAccountSmtpUsername, .editMailAccountFromAddress')
            .prop('disabled', googleOAuth);
        $('.editMailAccountPassword, .editMailAccountSmtpPassword').closest('.mb-3').toggleClass('d-none', googleOAuth);
    }

    function openEditAccount(accountId) {
        var account = findAccount(accountId);
        if (!account) {
            showNotice('Mail Accountを確認できませんでした', 'danger');
            return;
        }

        $('.editMailAccountId').val(String(account.mail_account_id || ''));
        $('#editMailAccount').attr('data-mail-auth-type', String(account.auth_type || 'password'));
        $('.editMailAccountDisplayName').val(String(account.display_name || ''));
        $('.editMailAccountHost').val(String(account.host || ''));
        $('.editMailAccountPort').val(String(account.port || ''));
        $('.editMailAccountEncryption').val(String(account.encryption || 'ssl'));
        $('.editMailAccountUsername').val(String(account.username || ''));
        $('.editMailAccountPassword').val('');
        $('.editMailAccountSmtpEnabled').prop('checked', account.smtp_enabled === true);
        $('.editMailAccountSmtpHost').val(String(account.smtp_host || ''));
        $('.editMailAccountSmtpPort').val(String(account.smtp_port || ''));
        $('.editMailAccountSmtpEncryption').val(String(account.smtp_encryption || 'starttls'));
        $('.editMailAccountSmtpUseImapCredentials').prop('checked', account.smtp_use_imap_credentials !== false);
        $('.editMailAccountSmtpUsername').val(String(account.smtp_username || ''));
        $('.editMailAccountSmtpPassword').val('');
        $('.editMailAccountFromAddress').val(String(account.from_address || ''));
        $('.editMailAccountFromName').val(String(account.from_name || ''));
        $('.editMailAccountSentSaveMode').val(String(account.sent_save_mode || 'auto'));
        $('.editMailAccountEnabled').prop('checked', account.enabled === true);
        syncEditSmtpUi();
        $('#manageMailAccounts').modal('hide');
        $('#editMailAccount').modal('show');
    }

    function accountUpdatePayload() {
        return {
            'mail_account_id': $('.editMailAccountId').val(),
            'display_name': $('.editMailAccountDisplayName').val(),
            'host': $('.editMailAccountHost').val(),
            'port': $('.editMailAccountPort').val(),
            'encryption': $('.editMailAccountEncryption').val(),
            'username': $('.editMailAccountUsername').val(),
            'password': $('.editMailAccountPassword').val(),
            'enabled': $('.editMailAccountEnabled').prop('checked') ? '1' : '0',
            'smtp_enabled': $('.editMailAccountSmtpEnabled').prop('checked') ? '1' : '0',
            'smtp_host': $('.editMailAccountSmtpHost').val(),
            'smtp_port': $('.editMailAccountSmtpPort').val(),
            'smtp_encryption': $('.editMailAccountSmtpEncryption').val(),
            'smtp_use_imap_credentials': $('.editMailAccountSmtpUseImapCredentials').prop('checked') ? '1' : '0',
            'smtp_username': $('.editMailAccountSmtpUsername').val(),
            'smtp_password': $('.editMailAccountSmtpPassword').val(),
            'from_address': $('.editMailAccountFromAddress').val(),
            'from_name': $('.editMailAccountFromName').val(),
            'sent_save_mode': $('.editMailAccountSentSaveMode').val()
        };
    }

    function updateAccountCache(account) {
        accountCache = accountCache.filter(function (item) {
            return String(item.mail_account_id || '') !== String(account.mail_account_id || '');
        });
        accountCache.push(account);
        accountCache.sort(function (left, right) {
            return Number(left.mail_account_id || 0) - Number(right.mail_account_id || 0);
        });
        fillAccountSelects();
        renderAccountManagement();
    }

    function startGoogleOAuth($button) {
        if ($button.prop('disabled')) { return; }
        $button.prop('disabled', true);
        apiRequest('mail.oauth.google.begin', {}, 7000)
            .done(function (response) {
                var data = responseData(response);
                var target = data && data.authorization_url ? String(data.authorization_url) : '';
                try {
                    var parsed = new window.URL(target);
                    if (parsed.protocol !== 'https:' || parsed.hostname !== 'accounts.google.com') {
                        throw new Error('invalid_oauth_url');
                    }
                    window.location.assign(parsed.href);
                } catch (error) {
                    showNotice('Gmail OAuth2の開始URLを確認できませんでした', 'danger');
                    $button.prop('disabled', false);
                }
            })
            .fail(function (xhr, textStatus) {
                showNotice(errorMessage(xhr, textStatus), 'danger');
                $button.prop('disabled', false);
            });
    }

    function showGoogleOAuthResult() {
        var params = new window.URLSearchParams(window.location.search || '');
        var result = params.get('mail_oauth');
        var reason = String(params.get('mail_oauth_reason') || '');
        var reference = String(params.get('mail_oauth_ref') || '');
        var messages = {
            mail_oauth_session_invalid: 'Login Sessionを確認できませんでした。再Login後にGmailを再接続してください。',
            mail_oauth_reconnect_required: 'Gmailの認証期限が切れているか、認証が無効になっています。「Gmail再接続」を実行してください。',
            mail_oauth_state_missing: 'Gmail認証の開始情報がありません。Account管理の「Gmail再接続」からやり直してください。',
            mail_oauth_state_expired: 'Gmail認証操作の有効期限（10分）が切れました。「Gmail再接続」からやり直してください。',
            mail_oauth_state_mismatch: 'Gmail認証状態が一致しません。古い認証画面や別タブを閉じ、「Gmail再接続」からやり直してください。',
            mail_oauth_access_denied: 'Google側でGmail接続がキャンセルまたは拒否されました。許可内容を確認して再接続してください。',
            mail_oauth_authorization_code_invalid: 'Googleの認証コードを確認できませんでした。古い認証画面を閉じて再接続してください。',
            mail_oauth_offline_access_missing: 'Gmailの継続利用に必要な認証情報を取得できませんでした。Googleの許可画面から再接続してください。',
            mail_oauth_scope_missing: '必要なGmail権限が許可されていません。権限を許可して再接続してください。',
            mail_oauth_email_unverified: 'Googleアカウントの確認済みメールアドレスを取得できませんでした。',
            mail_oauth_account_not_allowed: 'このGoogleアカウントはRSS Readerでの利用を許可されていません。',
            mail_oauth_dependency_unavailable: 'Google認証に必要なcURL機能を利用できません。Server設定を確認してください。',
            mail_oauth_google_timeout: 'Google認証サーバーとの通信がタイムアウトしました。時間を置いて再試行してください。',
            mail_oauth_google_tls_failed: 'Google認証サーバーとの安全な接続に失敗しました。Serverの証明書設定を確認してください。',
            mail_oauth_google_unavailable: 'Google認証サーバーとの通信に失敗しました。時間を置いて再試行してください。',
            mail_oauth_response_invalid: 'Google認証サーバーから有効な応答を取得できませんでした。再試行してください。',
            mail_oauth_configuration_invalid: 'Gmail OAuth2のServer設定を利用できません。Client ID・Secret・Redirect URIを確認してください。',
            mail_credential_key_missing: 'Mail認証情報の暗号鍵が設定されていません。Server設定を確認してください。',
            mail_credential_key_config_invalid: 'Mail認証情報の暗号化設定を利用できません。Server設定を確認してください。',
            mail_credential_key_invalid: 'Mail認証情報の暗号化設定を利用できません。Server設定を確認してください。',
            mail_credential_crypto_unavailable: 'Mail認証情報の暗号化設定を利用できません。Server設定を確認してください。',
            mail_credential_context_invalid: 'Mail認証情報の保存対象を確認できませんでした。Mail Account設定を確認してください。',
            mail_credential_unavailable: 'Mail認証情報を利用できません。Mail Account設定を確認してください。',
            mail_credential_key_mismatch: '保存時と現在のMail暗号鍵が一致しません。以前の鍵を戻すか、Mail Accountを再接続してください。',
            mail_smtp_credential_key_mismatch: '保存時と現在のMail暗号鍵が一致しません。以前の鍵を戻すか、Mail Accountを再接続してください。',
            mail_credential_data_invalid: '保存済みのMail認証情報を読み出せません。Mail Accountを再接続してください。',
            mail_credential_decrypt_failed: '保存済みのMail認証情報を読み出せません。Mail Accountを再接続してください。',
            mail_smtp_credential_data_invalid: '保存済みのSMTP認証情報を読み出せません。Mail Account設定を更新してください。',
            mail_smtp_credential_decrypt_failed: '保存済みのSMTP認証情報を読み出せません。Mail Account設定を更新してください。',
            mail_storage_unavailable: 'Mail Accountの保存領域を利用できません。Server側のDB状態とMail Migrationを確認してください。',
            mail_oauth_unavailable: 'Gmail OAuth2接続を完了できませんでした。「Gmail再接続」からやり直してください。'
        };
        if (!result) { return; }
        if (result === 'success') {
            showNotice('Gmail OAuth2を接続しました', 'success');
        } else if (result === 'migration') {
            showNotice('Gmail OAuth2用のDB Migrationを適用してください', 'danger');
        } else {
            var message = messages[reason] || messages.mail_oauth_unavailable;
            if (/^[a-f0-9]{12}$/.test(reference)) {
                message += ' 参照番号: ' + reference;
            }
            showNotice(message, 'danger', 10000);
        }
        params.delete('mail_oauth');
        params.delete('mail_oauth_reason');
        params.delete('mail_oauth_ref');
        var query = params.toString();
        window.history.replaceState(null, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash);
    }

    function saveAccountChanges($form) {
        var $button = $form.find('button[type="submit"]');
        if ($button.prop('disabled')) { return; }
        $button.prop('disabled', true);

        apiRequest('mail.account.update', accountUpdatePayload(), 7000)
            .done(function (response) {
                var data = responseData(response);
                var account = data && data.account ? data.account : null;
                if (!account) { return; }
                clearMailNotice();
                updateAccountCache(account);
                $('.editMailAccountPassword, .editMailAccountSmtpPassword').val('');
                $('.editMailAccountSmtpEnabled').prop('checked', account.smtp_enabled === true);
                $('.editMailAccountSmtpUseImapCredentials').prop('checked', account.smtp_use_imap_credentials !== false);
                $('.editMailAccountSmtpUsername').val(String(account.smtp_username || ''));
                $('.editMailAccountSentSaveMode').val(String(account.sent_save_mode || 'auto'));
                syncEditSmtpUi();
                showNotice('Mail Accountを変更しました', 'success');
            })
            .fail(function (xhr, textStatus) { showNotice(errorMessage(xhr, textStatus), 'danger'); })
            .always(function () { $button.prop('disabled', false); $('.editMailAccountPassword, .editMailAccountSmtpPassword').val(''); });
    }

    function testAccount(accountId, $button, connection) {
        var id = String(accountId || '');
        var type = connection === 'smtp' ? 'smtp' : 'imap';
        var label = type === 'smtp' ? 'SMTP' : 'IMAP';
        if (!/^\d+$/.test(id)) { return; }
        var account = findAccount(id);
        if (account && account.enabled !== true) {
            showNotice('無効なMail Accountは接続確認できません', 'info');
            return;
        }
        if (type === 'smtp' && account && account.smtp_enabled !== true) {
            showNotice('このMail AccountではSMTPが無効です', 'info');
            return;
        }
        if ($button && $button.length) { $button.prop('disabled', true); }
        apiRequest('mail.account.test', {'mail_account_id': id, 'connection': type}, type === 'smtp' ? 20000 : mailInteractiveTimeout)
            .done(function (response) {
                var data = responseData(response);
                clearMailNotice();
                showNotice(data && data.connected === true ? label + 'の接続を確認しました' : label + 'の接続を確認できませんでした', data && data.connected === true ? 'success' : 'danger');
            })
            .fail(function (xhr, textStatus) { showNotice(label + '接続確認: ' + errorMessage(xhr, textStatus), 'danger'); })
            .always(function () {
                if ($button && $button.length) {
                    var latest = findAccount(id);
                    var disabled = latest ? latest.enabled !== true : false;
                    if (type === 'smtp' && latest) { disabled = disabled || latest.smtp_enabled !== true; }
                    $button.prop('disabled', disabled);
                }
            });
    }

    function deleteAccount() {
        var accountId = String($('.editMailAccountId').val() || '');
        var account = findAccount(accountId);
        if (!/^\d+$/.test(accountId) || !account) { return; }
        if (!window.confirm('Mail Account「' + String(account.display_name || 'Mail') + '」を削除しますか？')) { return; }

        var $button = $('.delete-mail-account');
        $button.prop('disabled', true);
        apiRequest('mail.account.delete', {'mail_account_id': accountId}, 7000)
            .done(function (response) {
                if (responseData(response) === null) { return; }
                clearMailNotice();
                accountCache = accountCache.filter(function (item) {
                    return String(item.mail_account_id || '') !== accountId;
                });
                fillAccountSelects();
                renderAccountManagement();
                $('#editMailAccount').modal('hide');
                $('#manageMailAccounts').modal('show');
                showNotice('Mail Accountを削除しました', 'success');
            })
            .fail(function (xhr, textStatus) { showNotice(errorMessage(xhr, textStatus), 'danger'); })
            .always(function () { $button.prop('disabled', false); });
    }

    function composeAttachmentBytesLabel(bytes) {
        var value = Number(bytes || 0);
        if (value >= 1024 * 1024) { return (value / (1024 * 1024)).toFixed(1) + ' MB'; }
        if (value >= 1024) { return Math.ceil(value / 1024) + ' KB'; }
        return value + ' B';
    }

    function composeAttachmentBlocked(fileName) {
        var name = String(fileName || '').toLowerCase();
        var dot = name.lastIndexOf('.');
        if (dot < 0) { return false; }
        var ext = name.substring(dot + 1);
        return [
            'exe', 'com', 'scr', 'dll', 'msi', 'msp', 'cpl', 'hta', 'lnk',
            'bat', 'cmd', 'ps1', 'psm1', 'psd1', 'vbs', 'vbe', 'wsf', 'wsh',
            'sh', 'bash', 'zsh', 'fish', 'js', 'mjs', 'cjs', 'jse',
            'php', 'php3', 'php4', 'php5', 'php7', 'php8', 'phtml', 'phar', 'cgi',
            'pl', 'py', 'pyw', 'rb', 'jar'
        ].indexOf(ext) >= 0;
    }

    function renderComposeAttachments() {
        var $list = $('.composeMailAttachmentList').empty();
        var total = 0;
        composeMailFiles.forEach(function (file, index) {
            total += Number(file.size || 0);
            var $row = $('<div>').addClass('d-flex align-items-center justify-content-between border rounded px-2 py-1 mb-1');
            $('<span>').addClass('small text-break me-2').text(String(file.name || '') + ' (' + composeAttachmentBytesLabel(file.size) + ')').appendTo($row);
            $('<button>')
                .attr({'type': 'button', 'data-mail-attachment-index': String(index), 'aria-label': String(file.name || '') + ' を添付から外す'})
                .addClass('btn btn-sm btn-outline-secondary compose-mail-attachment-remove')
                .text('削除')
                .appendTo($row);
            $row.appendTo($list);
        });
        if (composeMailFiles.length > 0) {
            $('<div>').addClass('small text-muted').text('添付 ' + composeMailFiles.length + '件 / 合計 ' + composeAttachmentBytesLabel(total)).appendTo($list);
        }
    }

    function addComposeAttachments(fileList) {
        var incoming = Array.prototype.slice.call(fileList || []);
        var total = composeMailFiles.reduce(function (sum, file) { return sum + Number(file.size || 0); }, 0);
        for (var i = 0; i < incoming.length; i += 1) {
            var file = incoming[i];
            if (composeMailFiles.length >= 5) {
                showNotice('添付ファイルは最大5件です', 'danger');
                break;
            }
            if (Number(file.size || 0) > 10 * 1024 * 1024) {
                showNotice(String(file.name || 'ファイル') + ' は10MBを超えているため添付できません', 'danger');
                continue;
            }
            if (total + Number(file.size || 0) > 20 * 1024 * 1024) {
                showNotice('添付ファイルの合計は20MBまでです', 'danger');
                break;
            }
            if (composeAttachmentBlocked(file.name)) {
                showNotice(String(file.name || 'ファイル') + ' は添付できないファイル形式です', 'danger');
                continue;
            }
            var duplicate = composeMailFiles.some(function (existing) {
                return String(existing.name) === String(file.name)
                    && Number(existing.size) === Number(file.size)
                    && Number(existing.lastModified || 0) === Number(file.lastModified || 0);
            });
            if (duplicate) { continue; }
            composeMailFiles.push(file);
            total += Number(file.size || 0);
        }
        $('.composeMailAttachments').val('');
        renderComposeAttachments();
    }

    function resetComposeFields() {
        composeMailFiles = [];
        $('.composeMailAccountId, .composeMailReplyMessageId, .composeMailTo, .composeMailSubject, .composeMailBody, .composeMailAttachments').val('');
        $('.composeMailMode').val('new');
        $('.composeMailAccountInfo').text('');
        $('.composeMailScopeNote').text('プレーンテキスト本文＋添付ファイルを送信できます。');
        $('.composeMailAttachmentList').empty();
        $('#composeMailTitle').html('<i class="far fa-paper-plane" aria-hidden="true"></i> 新規Mail');
    }

    function openComposeForAccount(accountId, options) {
        options = options || {};
        var mode = options.mode === 'reply' ? 'reply' : 'new';
        if (!/^\d+$/.test(String(accountId || ''))) {
            showNotice('送信に使用するMail Accountを確認できませんでした', 'danger');
            return $.Deferred().reject().promise();
        }

        return loadAccounts(true, accountId).then(function () {
            var account = findAccount(accountId);
            if (!account || account.enabled !== true) {
                showNotice('送信に使用するMail Accountが無効です', 'info');
                return $.Deferred().reject().promise();
            }
            if (account.smtp_enabled !== true) {
                showNotice('このMail AccountではSMTP送信が無効です', 'info');
                return $.Deferred().reject().promise();
            }

            resetComposeFields();
            $('.composeMailAccountId').val(String(accountId));
            $('.composeMailMode').val(mode);
            $('.composeMailAccountInfo').text(
                'Account: ' + String(account.display_name || 'Mail')
                + ' / From: ' + String(account.from_name || '')
                + (String(account.from_name || '') !== '' ? ' <' : '')
                + String(account.from_address || '')
                + (String(account.from_name || '') !== '' ? '>' : '')
            );

            if (mode === 'reply') {
                $('.composeMailTo').val(String(options.to || ''));
                $('.composeMailSubject').val(String(options.subject || ''));
                $('.composeMailReplyMessageId').val(String(options.messageId || ''));
                $('.composeMailScopeNote').text('元本文は自動引用しません。プレーンテキスト本文に必要なファイルを添付して返信できます。');
                $('#composeMailTitle').html('<i class="fas fa-reply" aria-hidden="true"></i> Mailへ返信');
            }

            $('#composeMail').modal('show');
            window.setTimeout(function () {
                (mode === 'reply' ? $('.composeMailBody') : $('.composeMailTo')).trigger('focus');
            }, 150);
        });
    }

    function openCompose($trigger) {
        var $card = $trigger.closest('[data-dashboard-widget-type="mail"]');
        openComposeForAccount(String($card.attr('data-mail-account-id') || ''), {mode: 'new'});
    }

    function openReply($trigger) {
        var $card = $trigger.closest('[data-dashboard-widget-type="mail"]');
        var widgetId = String($card.attr('data-dashboard-widget-id') || '');
        var uid = String($trigger.attr('data-mail-uid') || '');
        var folder = String($trigger.attr('data-mail-folder') || '');
        if (!/^\d+$/.test(widgetId) || !/^\d+$/.test(uid) || folder === '') {
            showNotice('返信元のMailを確認できませんでした', 'danger');
            return;
        }
        if (folder !== String($card.attr('data-mail-folder') || '')) {
            showNotice('Folderが切り替わっています。Mail Widgetを更新してください', 'info');
            return;
        }
        if ($trigger.prop('disabled')) { return; }

        $trigger.prop('disabled', true);
        apiRequest('mail.message.reply.context', {
            'widget_id': widgetId,
            'mail_uid': uid,
            'mail_folder': folder
        }, mailInteractiveTimeout)
            .done(function (response) {
                var data = responseData(response);
                if (!data || !/^\d+$/.test(String(data.mail_account_id || '')) || String(data.to || '') === '') {
                    showNotice('返信先を確認できませんでした', 'danger');
                    return;
                }
                openComposeForAccount(String(data.mail_account_id), {
                    mode: 'reply',
                    to: String(data.to || ''),
                    subject: String(data.subject || 'Re: 件名なし'),
                    messageId: String(data.message_id || '')
                });
            })
            .fail(function (xhr, textStatus) {
                showNotice('Mail返信準備: ' + errorMessage(xhr, textStatus), 'danger');
            })
            .always(function () { $trigger.prop('disabled', false); });
    }

    function sendCompose($form) {
        var accountId = String($('.composeMailAccountId').val() || '');
        var $button = $form.find('.compose-mail-submit');
        if (!/^\d+$/.test(accountId) || $button.prop('disabled')) { return; }

        var originalButtonHtml = $button.html();
        $button
            .prop('disabled', true)
            .attr('aria-busy', 'true')
            .html('<i class="fas fa-spinner fa-spin me-1" aria-hidden="true"></i>送信中...');
        var payload = {
            'mail_account_id': accountId,
            'to': $('.composeMailTo').val(),
            'subject': $('.composeMailSubject').val(),
            'body': $('.composeMailBody').val()
        };
        var replyMessageId = String($('.composeMailReplyMessageId').val() || '');
        if (String($('.composeMailMode').val() || '') === 'reply' && replyMessageId !== '') {
            payload.in_reply_to = replyMessageId;
        }
        var sendRequest = composeMailFiles.length > 0
            ? apiMultipartRequest('mail.message.send', payload, composeMailFiles, 120000)
            : apiRequest('mail.message.send', payload, 45000);
        sendRequest
            .done(function (response) {
                var data = responseData(response);
                if (!data || data.sent !== true) {
                    showNotice('Mailを送信できませんでした', 'danger');
                    return;
                }
                var wasReply = String($('.composeMailMode').val() || '') === 'reply';
                var sentSaveStatus = String(data.sent_save_status || 'failed');
                $('#composeMail').modal('hide');
                resetComposeFields();
                if (sentSaveStatus === 'failed') {
                    var sentSaveMessage = String(data.sent_save_message || '');
                    showNotice(
                        sentSaveMessage || (wasReply ? 'Mailは返信しましたが、送信済みへの保存を確認できませんでした' : 'Mailは送信しましたが、送信済みへの保存を確認できませんでした'),
                        'warning',
                        10000
                    );
                    return;
                }
                if (sentSaveStatus === 'server_managed') {
                    showNotice(wasReply ? 'Mailを返信しました（送信済みはサーバー側で保存）' : 'Mailを送信しました（送信済みはサーバー側で保存）', 'success');
                    return;
                }
                showNotice(wasReply ? 'Mailを返信しました' : 'Mailを送信しました', 'success');
            })
            .fail(function (xhr, textStatus) {
                showNotice('Mail送信: ' + errorMessage(xhr, textStatus), 'danger', 8000);
            })
            .always(function () {
                $button
                    .prop('disabled', false)
                    .removeAttr('aria-busy')
                    .html(originalButtonHtml);
            });
    }

    function widthClass(width) {
        if (Number(width) === 2) { return 'col-12 col-md-12 col-lg-6'; }
        if (Number(width) === 3) { return 'col-12 col-lg-9'; }
        if (Number(width) === 4) { return 'col-12'; }
        return 'col-12 col-md-6 col-lg-3';
    }

    function makeCard(widget) {
        var id = Number(widget.widget_id || 0);
        var config = widget.widget_config || {};
        var initialFolder = String(config.folder || 'INBOX');
        var $card = $('<section>')
            .addClass(widthClass(widget.widget_width) + ' dashboard-widget mail-card')
            .attr({
                'data-dashboard-widget-id': String(id),
                'data-dashboard-widget-type': 'mail',
                'data-dashboard-widget-location': String(widget.widget_location),
                'data-dashboard-widget-sort-order': String(widget.widget_sort_order),
                'data-widget-width': String(widget.widget_width),
                'data-widget-height': String(widget.widget_height),
                'data-mail-account-id': String(widget.mail_account_id),
                'data-mail-folder': initialFolder,
                'role': 'region',
                'aria-labelledby': 'mail-title-' + id,
                'aria-busy': 'true'
            });
        var $inner = $('<div>').addClass('mail-card-inner').appendTo($card);
        var $header = $('<div>').addClass('mail-card-header text-bg-' + String(widget.widget_style || 'primary')).appendTo($inner);
        $('<button>').attr({'type': 'button', 'draggable': 'false', 'aria-describedby': 'widget-sort-help', 'aria-label': 'このWidgetを並び替え', 'aria-pressed': 'false', 'title': 'ここを掴んで並び替え'})
            .addClass('btn btn-link widget-drag-handle').append($('<i>').addClass('fas fa-grip-lines').attr('aria-hidden', 'true')).appendTo($header);
        $('<small>').addClass('mail-card-title widget-title-text').attr('id', 'mail-title-' + id).text(String(config.title || widget.account_name || 'Mail')).appendTo($header);
        $('<span>').addClass('badge bg-light text-dark mail-unread-count').attr('aria-label', '未読件数').text('未読 -').appendTo($header);
        $('<div>').addClass('mail-card-actions').append(
            $('<button>').attr({'type': 'button', 'aria-label': '新規Mailを作成', 'title': '新規Mail'}).addClass('btn btn-link mail-compose-trigger').append($('<i>').addClass('far fa-paper-plane').attr('aria-hidden', 'true')),
            $('<button>').attr({'type': 'button', 'aria-label': 'このMail Widgetを編集'}).addClass('btn btn-link mail-widget-edit-trigger').append($('<i>').addClass('fas fa-edit').attr('aria-hidden', 'true')),
            $('<button>').attr({'type': 'button', 'aria-label': 'このMailを更新'}).addClass('btn btn-link mail-widget-refresh').append($('<i>').addClass('fas fa-sync-alt').attr('aria-hidden', 'true'))
        ).appendTo($header);
        var $folderBar = $('<div>').addClass('mail-folder-bar').appendTo($inner);
        $('<i>').addClass('far fa-folder-open text-muted').attr('aria-hidden', 'true').appendTo($folderBar);
        $('<select>').addClass('form-select form-select-sm mail-folder-select').attr({'aria-label': 'IMAP Folder', 'title': '表示するIMAP Folder'})
            .append($('<option>').val(initialFolder).text(initialFolder)).appendTo($folderBar);
        var $searchBar = $('<form>').addClass('mail-search-bar').attr({'role': 'search', 'aria-label': 'Mail検索'}).appendTo($inner);
        $('<select>').addClass('form-select form-select-sm mail-search-type').attr('aria-label', '検索対象')
            .append($('<option>').val('subject').text('件名'), $('<option>').val('from').text('From')).appendTo($searchBar);
        $('<input>').attr({'type': 'search', 'maxlength': '128', 'placeholder': '検索', 'aria-label': 'Mail検索キーワード'}).addClass('form-control form-control-sm mail-search-query').appendTo($searchBar);
        $('<button>').attr({'type': 'submit', 'title': '検索', 'aria-label': 'Mailを検索'}).addClass('btn btn-sm btn-outline-secondary mail-search-submit')
            .append($('<i>').addClass('fas fa-search').attr('aria-hidden', 'true')).appendTo($searchBar);
        $('<button>').attr({'type': 'button', 'title': '検索解除', 'aria-label': 'Mail検索を解除'}).addClass('btn btn-sm btn-outline-secondary mail-search-clear d-none')
            .append($('<i>').addClass('fas fa-times').attr('aria-hidden', 'true')).appendTo($searchBar);
        var $toolbar = $('<div>').addClass('mail-toolbar').appendTo($inner);
        var $filters = $('<div>').addClass('btn-group btn-group-sm mail-filter-group').attr({'role': 'group', 'aria-label': 'Mail表示'}).appendTo($toolbar);
        $('<button>').attr({'type': 'button', 'data-mail-filter': 'all', 'aria-pressed': 'true'}).addClass('btn btn-outline-secondary mail-filter active').text('すべて').appendTo($filters);
        $('<button>').attr({'type': 'button', 'data-mail-filter': 'unread', 'aria-pressed': 'false'}).addClass('btn btn-outline-secondary mail-filter').text('未読のみ').appendTo($filters);
        $('<select>').addClass('form-select form-select-sm mail-sender-filter').attr({'aria-label': '送信者Filter', 'title': '表示中Mailを送信者で絞り込み'})
            .append($('<option>').val('').text('送信者: すべて')).appendTo($toolbar);
        $('<small>').addClass('mail-last-updated text-muted').text('未更新').appendTo($toolbar);
        $('<div>').addClass('mail-list').attr('role', 'status').append($('<div>').addClass('mail-loading').text('Mailを読み込んでいます')).appendTo($inner);
        $card.attr({'data-mail-unread-only': '0', 'data-mail-sender-filter': ''}).data('mail-widget', widget).data('mail-folder', initialFolder);
        return $card;
    }

    function mailGrid(location) {
        var selector = '#main-content > .feed-grid[data-dashboard-widget-location="' + String(location) + '"]';
        var $grid = $(selector).first();
        if ($grid.length > 0) { return $grid; }

        $grid = $('<div>')
            .addClass('row content-grid feed-grid dashboard-grid')
            .attr({'data-dashboard-widget-location': String(location), 'aria-busy': 'false'});
        var $empty = $('#main-content > .empty-state').first();
        if ($empty.length > 0) { $grid.insertBefore($empty); }
        else { $grid.appendTo('#main-content'); }
        return $grid;
    }

    function insertCard($card) {
        var order = Number($card.attr('data-dashboard-widget-sort-order') || 0);
        var location = Number($card.attr('data-dashboard-widget-location'));
        var $grid = mailGrid(location);
        var inserted = false;
        $grid.children('.dashboard-widget').each(function () {
            if (Number($(this).attr('data-dashboard-widget-sort-order') || 0) > order) {
                $card.insertBefore($(this));
                inserted = true;
                return false;
            }
        });
        if (!inserted) { $card.appendTo($grid); }
        $('#main-content > .empty-state').remove();
    }

    function formatDate(value) {
        var date = new Date(String(value || ''));
        if (isNaN(date.getTime())) { return ''; }
        try {
            return new Intl.DateTimeFormat('ja-JP', {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'}).format(date);
        } catch (e) {
            return String(value || '');
        }
    }

    function formatFetchedAt(value) {
        var date = new Date(String(value || ''));
        if (isNaN(date.getTime())) { return '更新済み'; }
        try {
            return '更新 ' + new Intl.DateTimeFormat('ja-JP', {hour: '2-digit', minute: '2-digit'}).format(date);
        } catch (e) {
            return '更新済み';
        }
    }

    function folderOptionLabel(folder) {
        var path = String(folder && folder.path ? folder.path : '');
        var name = String(folder && folder.name ? folder.name : '');
        if (path === '') { return ''; }
        if (name !== '' && name !== path) { return name + ' — ' + path; }
        return path;
    }

    function updateFolderSelect($card, folders, selectedFolder) {
        var $select = $card.find('.mail-folder-select');
        var selected = String(selectedFolder || $card.attr('data-mail-folder') || 'INBOX');
        var items = Array.isArray(folders) ? folders : [];
        $select.empty();
        items.forEach(function (folder) {
            var path = String(folder && folder.path ? folder.path : '');
            if (path === '') { return; }
            $('<option>').val(path).text(folderOptionLabel(folder)).attr('title', path).appendTo($select);
        });
        if ($select.find('option').filter(function () { return $(this).val() === selected; }).length === 0) {
            $('<option>').val(selected).text(selected).attr('title', selected).prependTo($select);
        }
        $select.val(selected).prop('disabled', false);
    }

    function senderFilterKey(message) {
        var email = String(message && message.from_email ? message.from_email : '').trim().toLowerCase();
        if (email !== '') { return email; }
        return String(message && message.from ? message.from : '').trim().toLowerCase();
    }

    function updateSenderFilter($card, messages) {
        var $select = $card.find('.mail-sender-filter');
        var previous = String($card.attr('data-mail-sender-filter') || '');
        var options = {};
        (Array.isArray(messages) ? messages : []).forEach(function (message) {
            var key = senderFilterKey(message);
            if (key === '' || options[key]) { return; }
            options[key] = String(message.from || message.from_email || key);
        });
        $select.empty().append($('<option>').val('').text('送信者: すべて'));
        Object.keys(options).sort(function (left, right) {
            return options[left].localeCompare(options[right], 'ja');
        }).forEach(function (key) {
            $('<option>').val(key).text(options[key]).appendTo($select);
        });
        if (previous !== '' && Object.prototype.hasOwnProperty.call(options, previous)) {
            $select.val(previous);
        } else {
            previous = '';
            $select.val('');
            $card.attr('data-mail-sender-filter', '');
        }
    }

    function renderMessageRows($card, messages) {
        var unreadOnly = String($card.attr('data-mail-unread-only') || '0') === '1';
        var visible = Array.isArray(messages) ? messages.slice() : [];
        if (unreadOnly) {
            visible = visible.filter(function (message) { return message && message.unread === true; });
        }
        var senderFilter = String($card.attr('data-mail-sender-filter') || '');
        if (senderFilter !== '') {
            visible = visible.filter(function (message) { return senderFilterKey(message) === senderFilter; });
        }

        $card.find('.mail-filter').each(function () {
            var active = ($(this).attr('data-mail-filter') === 'unread') === unreadOnly;
            $(this).toggleClass('active', active).attr('aria-pressed', active ? 'true' : 'false');
        });

        var $list = $card.find('.mail-list').empty();
        if (visible.length === 0) {
            var unreadCount = Number($card.data('mail-unread-count') || 0);
            var currentFolder = String($card.attr('data-mail-folder') || 'INBOX');
            var emptyText = $card.data('mail-search-active') === true ? '検索条件に一致するMailはありません' : currentFolder + ' に表示するMailはありません';
            if (senderFilter !== '') {
                emptyText = 'この送信者のMailは表示中にありません';
            } else if (unreadOnly) {
                emptyText = unreadCount > 0
                    ? '表示中のMailに未読はありません（未読全体 ' + String(unreadCount) + '件）'
                    : '未読Mailはありません';
            }
            $('<div>').addClass('mail-empty text-muted').text(emptyText).appendTo($list);
        } else {
            visible.forEach(function (message) {
                var $row = $('<div>').addClass('mail-row').toggleClass('mail-unread', message.unread === true).appendTo($list);
                var $from = $('<div>').addClass('mail-from-line').appendTo($row);
                if (message.unread === true) { $('<span>').addClass('mail-unread-dot').attr('aria-label', '未読').appendTo($from); }
                $('<span>').addClass('mail-from').text(String(message.from || '送信者不明')).appendTo($from);
                $('<time>').addClass('mail-date').attr('datetime', String(message.date || '')).text(formatDate(message.date)).appendTo($from);
                var uid = String(message.uid || '');
                var messageFolder = String($card.attr('data-mail-folder') || 'INBOX');
                var $subjectLine = $('<div>').addClass('mail-subject-line').appendTo($row);
                $('<div>').addClass('mail-subject').text(String(message.subject || '件名なし')).appendTo($subjectLine);
                if (/^\d+$/.test(uid)) {
                    var $messageToggle = $('<button>')
                        .attr({
                            'type': 'button',
                            'aria-expanded': 'false',
                            'aria-label': 'Mail本文を表示',
                            'data-mail-uid': uid,
                            'data-mail-folder': messageFolder
                        })
                        .addClass('feed-item-action mail-message-toggle')
                        .appendTo($subjectLine);
                    $('<i>')
                        .addClass('fas fa-plus-square feed-item-summary-icon mail-message-toggle-icon')
                        .attr('aria-hidden', 'true')
                        .appendTo($messageToggle);
                    $('<div>')
                        .addClass('mail-message-body')
                        .attr({'data-mail-uid': uid, 'data-mail-folder': messageFolder, 'data-mail-body-state': 'idle', 'hidden': true})
                        .appendTo($row);
                }
            });
        }
        $card.attr('aria-busy', 'false');
    }

    function renderMessages($card, data) {
        var messages = data && Array.isArray(data.messages) ? data.messages : [];
        var unreadCount = data && /^\d+$/.test(String(data.unread_count)) ? Number(data.unread_count) : 0;
        var searchQuery = data ? String(data.search_query || '') : '';
        var searchType = data ? String(data.search_type || '') : '';
        var searchActive = searchQuery !== '';
        var folder = data ? String(data.folder || $card.attr('data-mail-folder') || 'INBOX') : String($card.attr('data-mail-folder') || 'INBOX');
        var folders = data && Array.isArray(data.folders) ? data.folders : [];
        $card.attr('data-mail-folder', folder).data('mail-folder', folder).data('mail-messages', messages).data('mail-unread-count', unreadCount).data('mail-search-active', searchActive);
        updateFolderSelect($card, folders, folder);
        var widget = $card.data('mail-widget');
        if (widget && typeof widget === 'object') {
            widget.widget_config = widget.widget_config || {};
            widget.widget_config.schema = 2;
            widget.widget_config.folder = folder;
            widgetCache[String(widget.widget_id || $card.attr('data-dashboard-widget-id') || '')] = widget;
        }
        $card.find('.mail-unread-count').text('未読 ' + String(unreadCount));
        $card.find('.mail-last-updated').text(formatFetchedAt(data ? data.fetched_at : ''));
        if (searchType === 'subject' || searchType === 'from') { $card.find('.mail-search-type').val(searchType); }
        $card.find('.mail-search-query').val(searchQuery);
        $card.find('.mail-search-clear').toggleClass('d-none', !searchActive);
        updateSenderFilter($card, messages);
        renderMessageRows($card, messages);
    }

    function formatAttachmentSize(value) {
        var bytes = Number(value);
        if (!isFinite(bytes) || bytes < 0) { return ''; }
        if (bytes < 1024) { return String(Math.round(bytes)) + ' B'; }
        if (bytes < 1048576) { return (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0) + ' KB'; }
        return (bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0) + ' MB';
    }

    function appendReceivedAttachments($body, widgetId, uid, folder, attachments) {
        var items = Array.isArray(attachments) ? attachments : [];
        if (items.length === 0) { return; }

        var $section = $('<div>').addClass('mail-received-attachments mt-2 pt-2 border-top').appendTo($body);
        $('<div>').addClass('small font-weight-bold mb-1')
            .append($('<i>').addClass('fas fa-paperclip mr-1').attr('aria-hidden', 'true'))
            .append(document.createTextNode('添付ファイル ' + String(items.length) + '件'))
            .appendTo($section);

        items.forEach(function (attachment) {
            var partId = String(attachment && attachment.part_id ? attachment.part_id : '');
            var name = String(attachment && attachment.name ? attachment.name : 'attachment');
            if (!/^[1-9][0-9]*(?:\.[1-9][0-9]*)*$/.test(partId)) { return; }
            var $row = $('<div>').addClass('d-flex align-items-center flex-wrap small mb-1').appendTo($section);
            $('<span>').addClass('mr-2 text-break')
                .append($('<i>').addClass('far fa-file mr-1').attr('aria-hidden', 'true'))
                .append(document.createTextNode(name))
                .appendTo($row);
            var sizeText = formatAttachmentSize(attachment.size);
            if (sizeText !== '') { $('<span>').addClass('text-muted mr-2').text(sizeText).appendTo($row); }
            if (attachment.downloadable === false) {
                $('<span>').addClass('text-muted').text('サイズ上限のためダウンロード不可').appendTo($row);
                return;
            }
            $('<button>').attr({
                'type': 'button',
                'data-mail-uid': uid,
                'data-mail-folder': folder,
                'data-mail-part-id': partId,
                'title': name + ' をダウンロード'
            }).addClass('btn btn-sm btn-link p-0 mail-attachment-download')
                .append($('<i>').addClass('fas fa-download mr-1').attr('aria-hidden', 'true'))
                .append(document.createTextNode('ダウンロード'))
                .appendTo($row);
        });
    }

    function loadReceivedAttachments($body, widgetId, uid, folder) {
        apiRequest('mail.message.attachments', {'widget_id': widgetId, 'mail_uid': uid, 'mail_folder': folder}, mailInteractiveTimeout)
            .done(function (response) {
                var data = responseData(response);
                if (data === null) { return; }
                appendReceivedAttachments($body, widgetId, uid, folder, data.attachments || []);
            })
            .fail(function () {
                $('<div>').addClass('mail-message-body-note text-muted mt-2').text('添付ファイル情報を読み込めませんでした').appendTo($body);
            });
    }

    function downloadReceivedAttachment($button) {
        var $card = $button.closest('[data-dashboard-widget-type="mail"]');
        var widgetId = String($card.attr('data-dashboard-widget-id') || '');
        var uid = String($button.attr('data-mail-uid') || '');
        var folder = String($button.attr('data-mail-folder') || '');
        var partId = String($button.attr('data-mail-part-id') || '');
        if (!/^\d+$/.test(widgetId) || !/^\d+$/.test(uid) || folder === '' || !/^[1-9][0-9]*(?:\.[1-9][0-9]*)*$/.test(partId)) { return; }

        var $form = $('<form>').attr({'method': 'post', 'action': 'api_v1.php', 'target': '_blank'}).css('display', 'none');
        [
            ['csrf_token', csrfToken()],
            ['action', 'mail.message.attachment.download'],
            ['widget_id', widgetId],
            ['mail_uid', uid],
            ['mail_folder', folder],
            ['part_id', partId]
        ].forEach(function (pair) { $('<input>').attr({'type': 'hidden', 'name': pair[0]}).val(pair[1]).appendTo($form); });
        $form.appendTo(document.body);
        $form.trigger('submit');
        window.setTimeout(function () { $form.remove(); }, 1000);
    }

    function bodyInlineError(xhr, textStatus) {
        if (textStatus === 'timeout') { return '本文の読み込みがタイムアウトしました'; }
        if (xhr && xhr.responseJSON && xhr.responseJSON.error && xhr.responseJSON.error.message) {
            return String(xhr.responseJSON.error.message);
        }
        return '本文を読み込めませんでした';
    }

    function setMessageToggleExpanded($toggle, expanded) {
        $toggle.attr('aria-expanded', expanded ? 'true' : 'false');
        $toggle.find('.mail-message-toggle-icon')
            .toggleClass('fa-plus-square', !expanded)
            .toggleClass('fa-minus-square', expanded);
    }

    function loadMessageBody($toggle) {
        var $card = $toggle.closest('[data-dashboard-widget-type="mail"]');
        var widgetId = String($card.attr('data-dashboard-widget-id') || '');
        var uid = String($toggle.attr('data-mail-uid') || '');
        var folder = String($toggle.attr('data-mail-folder') || '');
        var $body = $toggle.closest('.mail-row').find('.mail-message-body[data-mail-uid="' + uid + '"]').first();
        if (!/^\d+$/.test(widgetId) || !/^\d+$/.test(uid) || folder === '' || $body.length === 0) { return; }
        if (folder !== String($card.attr('data-mail-folder') || '')) {
            showNotice('Folderが切り替わっています。Mail Widgetを更新してください', 'info');
            return;
        }

        var state = String($body.attr('data-mail-body-state') || 'idle');
        if (state === 'loaded') {
            var willOpen = $body.prop('hidden');
            $body.prop('hidden', !willOpen);
            setMessageToggleExpanded($toggle, willOpen);
            return;
        }
        if (state === 'loading') { return; }
        if (!$body.prop('hidden') && state === 'error') {
            $body.prop('hidden', true);
            setMessageToggleExpanded($toggle, false);
            return;
        }

        $body
            .attr('data-mail-body-state', 'loading')
            .prop('hidden', false)
            .empty()
            .append($('<div>').addClass('mail-message-body-loading').text('本文を読み込んでいます'));
        $toggle.prop('disabled', true);
        setMessageToggleExpanded($toggle, true);

        apiRequest('mail.widget.message', {'widget_id': widgetId, 'mail_uid': uid, 'mail_folder': folder}, mailInteractiveTimeout)
            .done(function (response) {
                var data = responseData(response);
                if (data === null) {
                    $body.attr('data-mail-body-state', 'error').empty().append($('<div>').addClass('mail-message-body-error').text('本文を読み込めませんでした'));
                    return;
                }
                $body.attr('data-mail-body-state', 'loaded').empty();
                if (data.plain_text_available !== true) {
                    $('<div>').addClass('mail-message-body-empty text-muted').text('テキスト形式の本文はありません').appendTo($body);
                } else {
                    $('<div>').addClass('mail-message-body-text').text(String(data.body || '')).appendTo($body);
                    if (data.truncated === true) {
                        $('<div>').addClass('mail-message-body-note text-muted').text('本文は一部のみ表示しています').appendTo($body);
                    }
                }
                loadReceivedAttachments($body, widgetId, uid, folder);
                $('<div>').addClass('mail-message-body-actions mt-2')
                    .append($('<button>')
                        .attr({'type': 'button', 'data-mail-uid': uid, 'data-mail-folder': folder, 'title': 'このMailへ返信'})
                        .addClass('btn btn-sm btn-outline-primary mail-reply-trigger')
                        .append($('<i>').addClass('fas fa-reply mr-1').attr('aria-hidden', 'true'))
                        .append(document.createTextNode('返信')))
                    .appendTo($body);
            })
            .fail(function (xhr, textStatus) {
                $body.attr('data-mail-body-state', 'error').empty().append($('<div>').addClass('mail-message-body-error').text(bodyInlineError(xhr, textStatus)));
            })
            .always(function () {
                $toggle.prop('disabled', false);
                setMessageToggleExpanded($toggle, true);
            });
    }

    function loadFolderOptions($card) {
        var widgetId = String($card.attr('data-dashboard-widget-id') || '');
        if (!/^\d+$/.test(widgetId)) { return $.Deferred().resolve().promise(); }
        return apiRequest('mail.widget.folders', {'widget_id': widgetId}, mailInteractiveTimeout)
            .done(function (response) {
                var data = responseData(response);
                if (data === null) { return; }
                updateFolderSelect($card, Array.isArray(data.folders) ? data.folders : [], String(data.folder || $card.attr('data-mail-folder') || 'INBOX'));
            });
    }

    function saveFolderSelection($select) {
        var $card = $select.closest('[data-dashboard-widget-type="mail"]');
        var widgetId = String($card.attr('data-dashboard-widget-id') || '');
        var previous = String($card.attr('data-mail-folder') || 'INBOX');
        var folder = String($select.val() || '');
        if (!/^\d+$/.test(widgetId) || folder === '' || folder === previous) { return; }
        $select.prop('disabled', true);
        var payload = {'widget_id': widgetId, 'mail_folder': folder};
        var searchQuery = String($card.find('.mail-search-query').val() || '').trim();
        if (searchQuery !== '') {
            payload.mail_search_type = String($card.find('.mail-search-type').val() || 'subject');
            payload.mail_search_query = searchQuery;
        }
        apiRequest('mail.widget.folder.update', payload, mailInteractiveTimeout)
            .done(function (response) {
                var data = responseData(response);
                if (data === null) { $select.val(previous); return; }
                var resolved = String(data.folder || folder);
                $card.attr('data-mail-folder', resolved).data('mail-folder', resolved);
                $card.attr('data-mail-sender-filter', '').find('.mail-sender-filter').val('');
                var widget = $card.data('mail-widget');
                if (widget && typeof widget === 'object') {
                    widget.widget_config = widget.widget_config || {};
                    widget.widget_config.schema = 2;
                    widget.widget_config.folder = resolved;
                    widgetCache[String(widget.widget_id || widgetId)] = widget;
                }
                renderMessages($card, data);
            })
            .fail(function (xhr, textStatus) {
                $select.val(previous);
                showNotice(errorMessage(xhr, textStatus), 'danger');
            })
            .always(function () { $select.prop('disabled', false); });
    }

    function fetchWidget(widgetId, showErrors) {
        var $card = $('[data-dashboard-widget-type="mail"][data-dashboard-widget-id="' + String(widgetId) + '"]');
        if ($card.length === 0) { return $.Deferred().resolve().promise(); }
        $card.removeData('mail-initial-queued').data('mail-fetch-timeout', mailInteractiveTimeout)
            .attr('aria-busy', 'true');
        $card.find('.mail-list').empty().append($('<div>').addClass('mail-loading').text('Mailを読み込んでいます'));
        $card.find('.mail-widget-refresh i').addClass('fa-spin');
        var payload = {'widget_id': String(widgetId)};
        var searchQuery = String($card.find('.mail-search-query').val() || '').trim();
        if (searchQuery !== '') {
            payload.mail_search_type = String($card.find('.mail-search-type').val() || 'subject');
            payload.mail_search_query = searchQuery;
        }
        return apiRequest('mail.widget.fetch', payload, mailInteractiveTimeout)
            .done(function (response) {
                var data = responseData(response);
                if (data !== null) { renderMessages($card, data); }
            })
            .fail(function (xhr, textStatus) {
                $card.attr('aria-busy', 'false').find('.mail-list').empty().append($('<div>').addClass('mail-error').text(errorMessage(xhr, textStatus)));
                if (errorCode(xhr) === 'mail_folder_not_found') {
                    loadFolderOptions($card);
                }
                if (showErrors === true) { showNotice(errorMessage(xhr, textStatus), 'danger'); }
            })
            .always(function () { $card.find('.mail-widget-refresh i').removeClass('fa-spin'); });
    }

    function loadWidgets() {
        var core = window.IGuguruDashboardCore;
        var payload = {'widget_location': String(currentLocation)};
        return (core && typeof core.scheduleInitialRead === 'function'
            ? core.scheduleInitialRead('mail.widget.list', payload, 5000)
            : apiRequest('mail.widget.list', payload, 5000))
            .done(function (response) {
                var data = responseData(response);
                if (data === null) { return; }
                var widgets = Array.isArray(data.widgets) ? data.widgets : [];
                var chain = $.Deferred().resolve().promise();
                widgets.forEach(function (widget) {
                    widgetCache[String(widget.widget_id)] = widget;
                    var $card = makeCard(widget).data('mail-initial-queued', true);
                    insertCard($card);
                    function loadNext() {
                        // A manual search or refresh may have already claimed this card.
                        if (!$card[0].isConnected || !$card.data('mail-initial-queued')) { return; }
                        return fetchWidget(widget.widget_id, false);
                    }
                    // Keep one initial read at a time, even after another account fails.
                    chain = chain.then(loadNext, loadNext);
                });
            })
            .fail(function () {
                // Initial Mail discovery is best-effort. Do not show a global
                // timeout/error merely because Mail is unused or not ready yet.
            });
    }

    function widgetPayload(prefix) {
        return {
            'mail_account_id': $('.' + prefix + 'MailAccount').val(),
            'mail_title': $('.' + prefix + 'MailTitle').val(),
            'mail_item_limit': $('.' + prefix + 'MailLimit').val(),
            'mail_folder': $('.' + prefix + 'MailFolder').val() || 'INBOX',
            'widget_style': $('.' + prefix + 'MailStyle').val(),
            'widget_width': $('.' + prefix + 'MailWidth').val(),
            'widget_height': $('.' + prefix + 'MailHeight').val()
        };
    }

    function editWidget($trigger) {
        var $card = $trigger.closest('[data-dashboard-widget-type="mail"]');
        var widget = $card.data('mail-widget') || widgetCache[String($card.attr('data-dashboard-widget-id') || '')];
        if (!widget) { return; }
        var config = widget.widget_config || {};
        $('.changeMailWidgetId').val(String(widget.widget_id));
        $('.changeMailTitle').val(String(config.title || 'Mail'));
        $('.changeMailLimit').val(String(config.item_limit || 5));
        $('.changeMailFolder').val(String(config.folder || $card.attr('data-mail-folder') || 'INBOX'));
        $('.changeMailStyle').val(String(widget.widget_style || 'primary'));
        $('.changeMailWidth').val(String(widget.widget_width || 1));
        $('.changeMailHeight').val(String(widget.widget_height || 1));
        $('#changeMailWidget').modal('show');
        loadAccounts(true, widget.mail_account_id).done(function () {
            $('.changeMailAccount').val(String(widget.mail_account_id));
        });
    }

    function saveWidget($form, isUpdate) {
        var $button = $form.find('button[type="submit"]');
        if ($button.prop('disabled')) { return; }
        $button.prop('disabled', true);
        var payload = widgetPayload(isUpdate ? 'change' : 'register');
        if (isUpdate) { payload.widget_id = $('.changeMailWidgetId').val(); }
        else { payload.widget_location = String(currentLocation); }
        apiRequest(isUpdate ? 'mail.widget.update' : 'mail.widget.create', payload, 5000)
            .done(function (response) {
                if (responseData(response) !== null) { window.location.reload(); }
            })
            .fail(function (xhr, textStatus) { showNotice(errorMessage(xhr, textStatus), 'danger'); })
            .always(function () { $button.prop('disabled', false); });
    }

    function deleteWidget() {
        var widgetId = String($('.changeMailWidgetId').val() || '');
        if (!/^\d+$/.test(widgetId) || !window.confirm('このMail Widgetを削除しますか？ Mail Accountは残ります。')) { return; }
        apiRequest('mail.widget.delete', {'widget_id': widgetId}, 5000)
            .done(function (response) { if (responseData(response) !== null) { window.location.reload(); } })
            .fail(function (xhr, textStatus) { showNotice(errorMessage(xhr, textStatus), 'danger'); });
    }

    function accountCreatePayload() {
        return {
            'display_name': $('.mailAccountDisplayName').val(),
            'host': $('.mailAccountHost').val(),
            'port': $('.mailAccountPort').val(),
            'encryption': $('.mailAccountEncryption').val(),
            'username': $('.mailAccountUsername').val(),
            'password': $('.mailAccountPassword').val(),
            'enabled': '1',
            'smtp_enabled': $('.mailAccountSmtpEnabled').prop('checked') ? '1' : '0',
            'smtp_host': $('.mailAccountSmtpHost').val(),
            'smtp_port': $('.mailAccountSmtpPort').val(),
            'smtp_encryption': $('.mailAccountSmtpEncryption').val(),
            'smtp_use_imap_credentials': $('.mailAccountSmtpUseImapCredentials').prop('checked') ? '1' : '0',
            'smtp_username': $('.mailAccountSmtpUsername').val(),
            'smtp_password': $('.mailAccountSmtpPassword').val(),
            'from_address': $('.mailAccountFromAddress').val(),
            'from_name': $('.mailAccountFromName').val(),
            'sent_save_mode': $('.mailAccountSentSaveMode').val()
        };
    }

    function verifyNewAccount(account) {
        var id = String(account.mail_account_id || '');
        if (!/^\d+$/.test(id)) { return; }

        apiRequest('mail.account.test', {'mail_account_id': id, 'connection': 'imap'}, mailInteractiveTimeout)
            .done(function (imapResponse) {
                var imapData = responseData(imapResponse);
                if (account.smtp_enabled !== true) {
                    showNotice(imapData && imapData.connected === true ? 'Mail Accountを保存し、IMAP接続を確認しました' : 'Mail Accountを保存しました', imapData && imapData.connected === true ? 'success' : 'info');
                    return;
                }

                apiRequest('mail.account.test', {'mail_account_id': id, 'connection': 'smtp'}, 20000)
                    .done(function (smtpResponse) {
                        var smtpData = responseData(smtpResponse);
                        var bothConnected = imapData && imapData.connected === true && smtpData && smtpData.connected === true;
                        showNotice(bothConnected ? 'Mail Accountを保存し、IMAP / SMTP接続を確認しました' : 'Mail Accountを保存しました。接続確認結果を確認してください', bothConnected ? 'success' : 'info');
                    })
                    .fail(function (xhr, textStatus) {
                        showNotice('Mail Accountは保存しました。SMTP接続確認: ' + errorMessage(xhr, textStatus), 'danger');
                    });
            })
            .fail(function (xhr, textStatus) {
                if (account.smtp_enabled !== true) {
                    showNotice('Mail Accountは保存しました。IMAP接続確認: ' + errorMessage(xhr, textStatus), 'danger');
                    return;
                }
                // IMAPが失敗しても、独立したSMTP設定の確認は続ける。
                apiRequest('mail.account.test', {'mail_account_id': id, 'connection': 'smtp'}, 20000)
                    .done(function (smtpResponse) {
                        var smtpData = responseData(smtpResponse);
                        showNotice(smtpData && smtpData.connected === true ? 'Mail Accountは保存しました。SMTP接続は確認できましたが、IMAP接続を確認してください' : 'Mail Accountを保存しました。IMAP / SMTP接続を確認してください', 'info');
                    })
                    .fail(function () {
                        showNotice('Mail Accountは保存しました。IMAP / SMTP接続を確認してください', 'danger');
                    });
            });
    }

    function saveAccount($form) {
        var $button = $form.find('button[type="submit"]');
        $button.prop('disabled', true);
        apiRequest('mail.account.create', accountCreatePayload(), 7000)
            .done(function (response) {
                var data = responseData(response);
                var account = data && data.account ? data.account : null;
                if (!account) { return; }
                clearMailNotice();
                accountCache = accountCache.filter(function (item) {
                    return String(item.mail_account_id || '') !== String(account.mail_account_id || '');
                });
                accountCache.push(account);
                fillAccountSelects();
                $('.registerMailAccount').val(String(account.mail_account_id));
                loadAccounts(false, account.mail_account_id);
                verifyNewAccount(account);
                $('#registerMailAccount').modal('hide');
            })
            .fail(function (xhr, textStatus) { showNotice(errorMessage(xhr, textStatus), 'danger'); })
            .always(function () { $button.prop('disabled', false); $('.mailAccountPassword, .mailAccountSmtpPassword').val(''); });
    }

    function bindEvents() {
        $(document)
            .off('show.bs.modal' + ns, '#registerMailWidget').on('show.bs.modal' + ns, '#registerMailWidget', function () {
                $('.registerMailLocation').val(String(currentLocation));
                registerMailAutoTitle = true;
                $('.registerMailTitle').val('Mail');
                $('.registerMailFolder').val('INBOX');
                loadAccounts(true).done(function () { suggestRegisterMailTitle(true); });
            })
            .off('show.bs.modal' + ns, '#registerMailAccount').on('show.bs.modal' + ns, '#registerMailAccount', function () {
                syncRegisterSmtpUi();
            })
            .off('change' + ns, '.registerMailAccount').on('change' + ns, '.registerMailAccount', function () {
                suggestRegisterMailTitle(false);
            })
            .off('input' + ns, '.registerMailTitle').on('input' + ns, '.registerMailTitle', function () {
                registerMailAutoTitle = false;
            })
            .off('click' + ns, '.open-mail-account-register').on('click' + ns, '.open-mail-account-register', function () { $('#registerMailWidget').modal('hide'); $('#registerMailAccount').modal('show'); })
            .off('click' + ns, '.open-mail-account-register-from-manage').on('click' + ns, '.open-mail-account-register-from-manage', function () { $('#manageMailAccounts').modal('hide'); $('#registerMailAccount').modal('show'); })
            .off('click' + ns, '.open-mail-account-manage').on('click' + ns, '.open-mail-account-manage', openAccountManagement)
            .off('click' + ns, '.connect-google-oauth').on('click' + ns, '.connect-google-oauth', function () { startGoogleOAuth($(this)); })
            .off('click' + ns, '.edit-mail-account').on('click' + ns, '.edit-mail-account', function () { openEditAccount($(this).attr('data-mail-account-id')); })
            .off('click' + ns, '.test-mail-account-list').on('click' + ns, '.test-mail-account-list', function () { testAccount($(this).attr('data-mail-account-id'), $(this), $(this).attr('data-mail-connection')); })
            .off('change' + ns, '.mailAccountEncryption').on('change' + ns, '.mailAccountEncryption', function () { $('.mailAccountPort').val($(this).val() === 'starttls' ? '143' : '993'); })
            .off('change' + ns, '.editMailAccountEncryption').on('change' + ns, '.editMailAccountEncryption', function () { $('.editMailAccountPort').val($(this).val() === 'starttls' ? '143' : '993'); })
            .off('change' + ns, '.mailAccountSmtpEncryption').on('change' + ns, '.mailAccountSmtpEncryption', function () { $('.mailAccountSmtpPort').val($(this).val() === 'starttls' ? '587' : '465'); })
            .off('change' + ns, '.editMailAccountSmtpEncryption').on('change' + ns, '.editMailAccountSmtpEncryption', function () { $('.editMailAccountSmtpPort').val($(this).val() === 'starttls' ? '587' : '465'); })
            .off('change' + ns, '.mailAccountSmtpEnabled, .mailAccountSmtpUseImapCredentials').on('change' + ns, '.mailAccountSmtpEnabled, .mailAccountSmtpUseImapCredentials', syncRegisterSmtpUi)
            .off('change' + ns, '.editMailAccountSmtpEnabled, .editMailAccountSmtpUseImapCredentials, .editMailAccountEnabled').on('change' + ns, '.editMailAccountSmtpEnabled, .editMailAccountSmtpUseImapCredentials, .editMailAccountEnabled', syncEditSmtpUi)
            .off('submit' + ns, '#registerMailAccountForm').on('submit' + ns, '#registerMailAccountForm', function (event) { event.preventDefault(); saveAccount($(this)); })
            .off('submit' + ns, '#editMailAccountForm').on('submit' + ns, '#editMailAccountForm', function (event) { event.preventDefault(); saveAccountChanges($(this)); })
            .off('click' + ns, '.test-mail-account').on('click' + ns, '.test-mail-account', function () { testAccount($('.editMailAccountId').val(), $(this), 'imap'); })
            .off('click' + ns, '.test-mail-smtp-account').on('click' + ns, '.test-mail-smtp-account', function () { testAccount($('.editMailAccountId').val(), $(this), 'smtp'); })
            .off('click' + ns, '.delete-mail-account').on('click' + ns, '.delete-mail-account', deleteAccount)
            .off('submit' + ns, '#registerMailWidgetForm').on('submit' + ns, '#registerMailWidgetForm', function (event) { event.preventDefault(); saveWidget($(this), false); })
            .off('click' + ns, '.mail-compose-trigger').on('click' + ns, '.mail-compose-trigger', function () { openCompose($(this)); })
            .off('click' + ns, '.mail-reply-trigger').on('click' + ns, '.mail-reply-trigger', function () { openReply($(this)); })
            .off('change' + ns, '.composeMailAttachments').on('change' + ns, '.composeMailAttachments', function () { addComposeAttachments(this.files); })
            .off('click' + ns, '.compose-mail-attachment-remove').on('click' + ns, '.compose-mail-attachment-remove', function () {
                var index = Number($(this).attr('data-mail-attachment-index'));
                if (Number.isInteger(index) && index >= 0 && index < composeMailFiles.length) {
                    composeMailFiles.splice(index, 1);
                    renderComposeAttachments();
                }
            })
            .off('submit' + ns, '#composeMailForm').on('submit' + ns, '#composeMailForm', function (event) { event.preventDefault(); sendCompose($(this)); })
            .off('click' + ns, '.mail-widget-edit-trigger').on('click' + ns, '.mail-widget-edit-trigger', function () { editWidget($(this)); })
            .off('submit' + ns, '#changeMailWidgetForm').on('submit' + ns, '#changeMailWidgetForm', function (event) { event.preventDefault(); saveWidget($(this), true); })
            .off('change' + ns, '.changeMailAccount').on('change' + ns, '.changeMailAccount', function () { $('.changeMailFolder').val('INBOX'); })
            .off('click' + ns, '.delete-mail-widget').on('click' + ns, '.delete-mail-widget', deleteWidget)
            .off('change' + ns, '.mail-folder-select').on('change' + ns, '.mail-folder-select', function () { saveFolderSelection($(this)); })
            .off('click' + ns, '.mail-widget-refresh').on('click' + ns, '.mail-widget-refresh', function () { fetchWidget($(this).closest('[data-dashboard-widget-type="mail"]').attr('data-dashboard-widget-id'), true); })
            .off('click' + ns, '.mail-filter').on('click' + ns, '.mail-filter', function () {
                var $card = $(this).closest('[data-dashboard-widget-type="mail"]');
                var unreadOnly = $(this).attr('data-mail-filter') === 'unread';
                $card.attr('data-mail-unread-only', unreadOnly ? '1' : '0');
                renderMessageRows($card, $card.data('mail-messages') || []);
            })
            .off('change' + ns, '.mail-sender-filter').on('change' + ns, '.mail-sender-filter', function () {
                var $card = $(this).closest('[data-dashboard-widget-type="mail"]');
                $card.attr('data-mail-sender-filter', String($(this).val() || ''));
                renderMessageRows($card, $card.data('mail-messages') || []);
            })
            .off('submit' + ns, '.mail-search-bar').on('submit' + ns, '.mail-search-bar', function (event) {
                event.preventDefault();
                var $card = $(this).closest('[data-dashboard-widget-type="mail"]');
                $card.attr('data-mail-sender-filter', '').find('.mail-sender-filter').val('');
                fetchWidget($card.attr('data-dashboard-widget-id'), true);
            })
            .off('click' + ns, '.mail-search-clear').on('click' + ns, '.mail-search-clear', function () {
                var $card = $(this).closest('[data-dashboard-widget-type="mail"]');
                $card.find('.mail-search-query').val('');
                $card.attr('data-mail-sender-filter', '').find('.mail-sender-filter').val('');
                fetchWidget($card.attr('data-dashboard-widget-id'), true);
            })
            .off('click' + ns, '.mail-message-toggle').on('click' + ns, '.mail-message-toggle', function () { loadMessageBody($(this)); });
        $(document)
            .off('click' + ns, '.mail-attachment-download').on('click' + ns, '.mail-attachment-download', function () { downloadReceivedAttachment($(this)); });
    }

    function init() {
        if ($('meta[name="app-capability-mail"]').attr('content') === '0') { return; }
        currentLocation = detectLocation();
        if (currentLocation === null) { return; }
        loadAssets();
        addUi();
        bindEvents();
        showGoogleOAuthResult();
        loadWidgets();
    }

    $(init);
})(jQuery, window, document);
