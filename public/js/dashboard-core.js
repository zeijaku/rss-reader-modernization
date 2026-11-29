(function ($, window, document) {
    'use strict';

    var noticeTimer = null;

    function appCsrfToken() {
        return $('meta[name="csrf-token"]').attr('content') || '';
    }

    function initCsrfSessionSync(eventNamespace) {
        var namespace = typeof eventNamespace === 'string' && eventNamespace !== ''
            ? eventNamespace
            : '.iguguruDashboard';
        var reloadingForAuth = false;

        $(document)
            .off('ajaxComplete' + namespace)
            .on('ajaxComplete' + namespace, function (event, xhr, settings) {
                var url = settings && typeof settings.url === 'string' ? settings.url : '';
                var token;
                if (url.indexOf('api_v1.php') === -1 || !xhr || typeof xhr.getResponseHeader !== 'function') {
                    return;
                }

                token = xhr.getResponseHeader('X-CSRF-Token') || '';
                if (/^[a-f0-9]{64}$/.test(token)) {
                    $('meta[name="csrf-token"]').attr('content', token);
                }
            })
            .off('ajaxError' + namespace)
            .on('ajaxError' + namespace, function (event, xhr, settings) {
                var url = settings && typeof settings.url === 'string' ? settings.url : '';
                var code = xhr && xhr.responseJSON && xhr.responseJSON.error
                    ? String(xhr.responseJSON.error.code || '')
                    : '';

                if (!reloadingForAuth && url.indexOf('api_v1.php') !== -1 && xhr && xhr.status === 401 && code === 'unauthenticated') {
                    reloadingForAuth = true;
                    window.location.reload();
                }
            });
    }

    function apiErrorMessage(xhr, textStatus) {
        if (textStatus === 'timeout') {
            return '通信がタイムアウトしました';
        }
        if (xhr && xhr.responseJSON && xhr.responseJSON.error && xhr.responseJSON.error.message) {
            return xhr.responseJSON.error.message;
        }
        return '通信に失敗しました';
    }

    function clearNotice() {
        if (noticeTimer !== null) {
            window.clearTimeout(noticeTimer);
            noticeTimer = null;
        }
        $('#app-notice')
            .prop('hidden', true)
            .empty();
    }

    function showNotice(message, type, autoCloseMs) {
        var noticeType = type === 'success' ? 'success' : (type === 'info' ? 'info' : 'danger');
        var $notice = $('#app-notice');
        var closeMs;
        if ($notice.length === 0) {
            return;
        }

        if (noticeTimer !== null) {
            window.clearTimeout(noticeTimer);
            noticeTimer = null;
        }

        $notice
            .removeClass('alert-success alert-info alert-danger')
            .addClass('alert-' + noticeType)
            .attr('role', noticeType === 'danger' ? 'alert' : 'status')
            .prop('hidden', false)
            .text(String(message || '処理を完了出来ませんでした'));

        closeMs = Number(autoCloseMs);
        if (!(closeMs > 0)) {
            closeMs = noticeType === 'success' ? 2500 : (noticeType === 'info' ? 3000 : 6000);
        }
        noticeTimer = window.setTimeout(function () {
            if ($('#app-notice').text() === String(message || '処理を完了出来ませんでした')) {
                clearNotice();
            }
        }, closeMs);
    }

    function apiResponseOk(data) {
        if (data && data.ok === true) {
            return true;
        }
        if (data && data.error && data.error.message) {
            showNotice(data.error.message, 'danger');
        } else {
            showNotice('処理を完了出来ませんでした', 'danger');
        }
        return false;
    }

    function apiRequest(action, data, timeout) {
        var fields = {
            'action': action,
            'csrf_token': appCsrfToken()
        };
        var multipart = typeof window.FormData === 'function' && data instanceof window.FormData;
        if (multipart) {
            data.set('action', fields.action);
            data.set('csrf_token', fields.csrf_token);
        }
        return $.ajax({
            url: './api_v1.php',
            method: 'POST',
            cache: false,
            dataType: 'json',
            timeout: timeout || 4000,
            data: multipart ? data : $.extend({}, data || {}, fields),
            processData: multipart ? false : undefined,
            contentType: multipart ? false : undefined
        });
    }

    function apiRequestPromise(action, data, timeout) {
        return new Promise(function (resolve, reject) {
            apiRequest(action, data, timeout)
                .done(function (response) {
                    resolve(response);
                })
                .fail(function (xhr, textStatus, errorThrown) {
                    reject({
                        xhr: xhr,
                        textStatus: textStatus,
                        errorThrown: errorThrown
                    });
                });
        });
    }

    function requestStartElement(button) {
        if (!button || typeof button.getAttribute !== 'function') {
            return false;
        }
        if (button.getAttribute('data-request-pending') === 'true') {
            return false;
        }
        clearNotice();
        button.setAttribute('data-request-pending', 'true');
        button.disabled = true;
        return true;
    }

    function requestEndElement(button) {
        if (!button || typeof button.setAttribute !== 'function') {
            return;
        }
        button.setAttribute('data-request-pending', 'false');
        button.disabled = false;
    }

    function requestFailReason(reason) {
        var failure = reason && typeof reason === 'object' ? reason : {};
        requestFail(failure.xhr || null, failure.textStatus || '');
    }

    function requestStart($button) {
        if ($button.data('request-pending') === true) {
            return false;
        }
        clearNotice();
        $button.data('request-pending', true).prop('disabled', true);
        return true;
    }

    function requestEnd($button) {
        $button.data('request-pending', false).prop('disabled', false);
    }

    function requestFail(xhr, textStatus) {
        showNotice(apiErrorMessage(xhr, textStatus), 'danger');
    }

    // Shared mutation lifecycle for small native Dashboard Widget controllers.
    // The API/CSRF adapter, duplicate-submission guard and notices remain centralized.
    function runMutation(button, action, payload, onSuccess) {
        if (!requestStartElement(button)) {
            return;
        }
        apiRequestPromise(action, payload, 3000)
            .then(function (data) {
                if (apiResponseOk(data)) {
                    return typeof onSuccess === 'function' ? onSuccess(data) : data;
                }
                return false;
            }, requestFailReason)
            .finally(function () {
                requestEndElement(button);
            });
    }


    // Metadata-only page-local RSS observations. No network call, persistent
    // storage, card ID, URL, article, request body or user identity.
    var feedObservationStates = typeof WeakMap === 'function' ? new WeakMap() : null;
    var feedObservationCounts = {initial_started:0, initial_success:0, initial_failure:0,
        initial_cancelled:0, initial_pending:0, recovered:0, attempts:0, success:0,
        failure:0, cancelled:0, partial:0, timeout:0, http_502:0, http_503:0,
        http_504:0, http_429:0, invalid_response:0, uncorrelated:0,
        uncorrelated_5xx:0, stale_success:0, initial_stale_success:0};

    var feedObservationExpected = null;
    var feedObservationInitTime = null;
    var feedObservationCompleteTime = null;
    var feedObservationInitialDurations = [];
    var feedObservationDetailsRing = [];
    var feedObservationSlots = 0;

    function feedObservationNow() {
        return window.performance && typeof window.performance.now === 'function'
            ? window.performance.now() : Date.now();
    }

    function markFeedObservationInit(expected) {
        if (feedObservationExpected !== null || !Number.isInteger(expected) || expected < 0) { return; }
        feedObservationExpected = expected;
        feedObservationInitTime = feedObservationNow();
        if (expected === 0) { feedObservationCompleteTime = 0; }
    }

    function beginFeedObservation($card, initial) {
        try {
            var card = $card && $card[0];
            if (!feedObservationStates || !card || typeof card !== 'object') { return function () {}; }
            var state = feedObservationStates.get(card);
            if (!state) {
                state = {initial: false, failed: false, recovered: false, slot: ++feedObservationSlots, attempt: 0};
                feedObservationStates.set(card, state);
            }
            var first = initial === true && !state.initial;
            if (first) {
                state.initial = true;
                feedObservationCounts.initial_started++;
                feedObservationCounts.initial_pending++;
            }
            feedObservationCounts.attempts++;
            var attempt = ++state.attempt;
            var startedAt = feedObservationNow();
            var ended = false;
            return function (outcome, xhr, textStatus, partial) {
                if (ended) { return; }
                ended = true;
                try {
                    var kind = outcome === 'success' ? 'success' :
                        (textStatus === 'abort' ? 'cancelled' : 'failure');
                    feedObservationCounts[kind]++;
                    var requestId = null, cache = 'unknown';
                    try {
                        if (xhr && typeof xhr.getResponseHeader === 'function') {
                            var candidate = xhr.getResponseHeader('X-Request-ID');
                            if (typeof candidate === 'string' && /^[a-f0-9]{24}$/.test(candidate)) { requestId = candidate; }
                            candidate = xhr.getResponseHeader('X-RSS-Cache-Status');
                            if (['hit','miss','revalidated','stale','disabled','bypass','mixed'].indexOf(candidate) !== -1) { cache = candidate; }
                        }
                    } catch (ignore) { /* a missing header is not an application failure */ }
                    var status = xhr && xhr.status;
                    status = Number.isInteger(status) && status >= 100 && status <= 599 ? status : 0;
                    if (!requestId && kind !== 'cancelled') {
                        feedObservationCounts.uncorrelated++;
                        if ([502,503,504].indexOf(status) !== -1) { feedObservationCounts.uncorrelated_5xx++; }
                    }
                    if (kind === 'success' && cache === 'stale') {
                        feedObservationCounts.stale_success++;
                        if (first) { feedObservationCounts.initial_stale_success++; }
                    }
                    if (feedObservationDetailsRing.length === 256) { feedObservationDetailsRing.shift(); }
                    feedObservationDetailsRing.push({slot:state.slot, attempt:attempt, initial:first,
                        request_id:requestId, status:status, cache:cache, outcome:kind,
                        elapsed_ms:Math.max(0, Math.round(feedObservationNow() - startedAt)), partial:partial === true});
                    if (partial === true && kind === 'success') { feedObservationCounts.partial++; }
                    if (kind === 'failure') {
                        if (textStatus === 'timeout') { feedObservationCounts.timeout++; }
                        if (outcome === 'invalid' || textStatus === 'parsererror') { feedObservationCounts.invalid_response++; }
                        if ([429,502,503,504].indexOf(status) !== -1) { feedObservationCounts['http_' + status]++; }
                    }
                    if (first) {
                        feedObservationCounts.initial_pending--;
                        feedObservationCounts['initial_' + kind]++;
                        state.failed = kind === 'failure';
                        if (kind !== 'cancelled' && feedObservationInitialDurations.length < 512) {
                            feedObservationInitialDurations.push(Math.max(0, Math.round(feedObservationNow() - startedAt)));
                        }
                        if (feedObservationExpected !== null && feedObservationCounts.initial_pending === 0
                            && feedObservationCounts.initial_started === feedObservationExpected) {
                            feedObservationCompleteTime = Math.max(0, Math.round(feedObservationNow() - feedObservationInitTime));
                        }
                    } else if (kind === 'success' && state.failed && !state.recovered) {
                        state.recovered = true;
                        feedObservationCounts.recovered++;
                    }
                } catch (ignore) { /* observation cannot change rendering */ }
            };
        } catch (ignore) { return function () {}; }
    }

    function feedObservationDetails() {
        return feedObservationDetailsRing.map(function (entry) { return Object.assign({}, entry); });
    }

    function feedObservationSnapshot() {
        var result = Object.assign({}, feedObservationCounts);
        var terminal = result.initial_success + result.initial_failure;
        result.initial_expected = feedObservationExpected;
        result.initial_not_started = feedObservationExpected === null ? null :
            Math.max(0, feedObservationExpected - result.initial_started);
        result.dashboard_terminal_ms = feedObservationCompleteTime;
        result.dashboard_initial_success = feedObservationExpected === null ? null :
            result.initial_success === feedObservationExpected;
        var durations = feedObservationInitialDurations.slice().sort(function (a, b) { return a - b; });
        result.initial_latency_samples = durations.length;
        result.initial_p50_ms = durations.length ? durations[Math.ceil(durations.length * 0.5) - 1] : null;
        result.initial_p95_ms = durations.length ? durations[Math.ceil(durations.length * 0.95) - 1] : null;
        result.first_pass_rate = terminal ? result.initial_success / terminal : null;
        result.recovery_rate = result.initial_failure ? result.recovered / result.initial_failure : null;
        result.eventual_rate = terminal ? (result.initial_success + result.recovered) / terminal : null;
        return result;
    }

    window.IGuguruDashboardCore = {
        markFeedObservationInit: markFeedObservationInit,
        beginFeedObservation: beginFeedObservation,
        feedObservationSnapshot: feedObservationSnapshot,
        feedObservationDetails: feedObservationDetails,
        appCsrfToken: appCsrfToken,
        initCsrfSessionSync: initCsrfSessionSync,
        apiErrorMessage: apiErrorMessage,
        clearNotice: clearNotice,
        showNotice: showNotice,
        apiResponseOk: apiResponseOk,
        apiRequest: apiRequest,
        apiRequestPromise: apiRequestPromise,
        requestStart: requestStart,
        requestEnd: requestEnd,
        requestFail: requestFail,
        requestStartElement: requestStartElement,
        requestEndElement: requestEndElement,
        requestFailReason: requestFailReason,
        runMutation: runMutation
    };
})(jQuery, window, document);
