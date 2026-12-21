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
        if (xhr && xhr.status === 503) {
            return 'サーバーが一時的に利用できません。少し時間をおいて状態を確認してください';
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

    // Explicit allowlist: expensive card reads only. Mutations keep the original
    // jqXHR transport, timeout, CSRF and independent execution lane.
    var scheduledReads = ['feed.fetch', 'widget.search.fetch', 'widget.allrss.fetch',
        'widget.infoboard.fetch', 'weather.forecast', 'x.timeline.fetch',
        'earthquake.latest', 'sunmoon.current', 'airquality.current', 'traffic.status', 'disaster.status'];
    // Initial discovery only: share the existing three-slot queue without adding
    // any retry paths. Notification discovery may materialize reminders.
    var initialReads = ['widget.list', 'notification.list', 'widget.openai.get', 'mail.widget.list', 'x.config.status'];
    var pendingWidgetLists = Object.create(null);
    var readScheduler = null;

    function createReadScheduler(limit) {
        limit = Number.isInteger(limit) && limit >= 1 && limit <= 6 ? limit : 3;
        var pending = [], running = new Set(), waiting = new Set(), byCard = new WeakMap();
        var active = 0, peak = 0, manualBurst = 0, discoveryBurst = 0, stopped = false, paused = false, pumpTimer = null;
        // Fixed labels only. No payload, widget ID, URL or request history.
        var timings = Object.create(null);
        function timingKey(job) {
            return scheduledReads.indexOf(job.action) >= 0 || initialReads.indexOf(job.action) >= 0
                ? job.action : 'other';
        }
        function measure(job, success, args) {
            var key = timingKey(job);
            var row = timings[key] || (timings[key] = {
                completed:0, failed:0, cancelled:0, timeout:0, http_429:0, http_503:0,
                wait_ms_total:0, wait_ms_max:0, elapsed_ms_max:0, request_ms_max:0
            });
            var elapsed = Math.max(0, Math.round(clock() - job.createdAt));
            row.completed++;
            row.elapsed_ms_max = Math.max(row.elapsed_ms_max, elapsed);
            row.wait_ms_total += Math.round(job.queueWait);
            row.wait_ms_max = Math.max(row.wait_ms_max, Math.round(job.queueWait));
            row.request_ms_max = Math.max(row.request_ms_max, job.requestMax);
            if (!success && args[1] === 'abort') { row.cancelled++; }
            else if (!success) {
                row.failed++;
                if (args[1] === 'timeout') { row.timeout++; }
                if (args[0] && args[0].status === 429) { row.http_429++; }
                if (args[0] && args[0].status === 503) { row.http_503++; }
            }
        }
        function timingSnapshot() {
            var result = {};
            Object.keys(timings).forEach(function (key) { result[key] = Object.assign({}, timings[key]); });
            return result;
        }
        // Inspect existing collections on demand, without timers or extra requests.
        function liveSnapshot() {
            var now = clock(), result = {};
            function row(job) {
                var key = timingKey(job);
                if (!result[key]) {
                    result[key] = {queued:0, running:0, retry_waiting:0, oldest_wait_ms:0, longest_request_ms:0};
                }
                return result[key];
            }
            pending.forEach(function (job) {
                var item = row(job);
                item.queued++;
                item.oldest_wait_ms = Math.max(item.oldest_wait_ms, Math.round(now - job.enqueuedAt));
            });
            running.forEach(function (job) {
                var item = row(job);
                item.running++;
                item.longest_request_ms = Math.max(item.longest_request_ms, Math.round(now - job.sentAt));
            });
            waiting.forEach(function (job) { row(job).retry_waiting++; });
            return result;
        }
        var totals = {queued:0, dispatched:0, completed:0, cancelled:0, retried:0, deduplicated:0,
            queue_wait_ms_total:0, queue_wait_ms_max:0};
        var clock = function () {
            return window.performance && typeof window.performance.now === 'function'
                ? window.performance.now() : Date.now();
        };
        function remove(list, job) {
            var index = list.indexOf(job);
            if (index !== -1) { list.splice(index, 1); }
        }
        function schedulePump() {
            if (stopped || paused || pumpTimer !== null) { return; }
            pumpTimer = window.setTimeout(function () { pumpTimer = null; pump(); }, 0);
        }
        function cardState(job, state) {
            if (job.card && byCard.get(job.card) === job && typeof job.card.setAttribute === 'function') {
                if (state) { job.card.setAttribute('data-dashboard-read-state', state); }
                else { job.card.removeAttribute('data-dashboard-read-state'); }
            }
        }
        function release(job) {
            if (running.delete(job)) {
                active--;
                job.requestMax = Math.max(job.requestMax, Math.round(clock() - job.sentAt));
            }
            waiting.delete(job);
            job.xhr = null;
        }
        function finish(job, success, args) {
            if (job.done) { return; }
            job.done = true;
            remove(pending, job);
            if (job.retryTimer !== null) { window.clearTimeout(job.retryTimer); job.retryTimer = null; }
            release(job);
            cardState(job, null);
            if (job.card && byCard.get(job.card) === job) { byCard.delete(job.card); }
            totals.completed++;
            try { measure(job, success, args); } catch (ignore) { /* telemetry only */ }
            if (!success && args[1] === 'abort') { totals.cancelled++; }
            var xhr = success ? args[2] : args[0];
            if (xhr && typeof xhr === 'object') {
                try {
                    xhr.dashboardReadMetrics = {wire_attempts: job.attempts,
                        queue_wait_ms: Math.round(job.queueWait), retry_count: Math.max(0, job.attempts-1),
                        first_status: job.firstStatus, first_request_id: job.firstRequestId};
                } catch (ignore) { /* metadata only */ }
            }
            schedulePump();
            if (success) { job.deferred.resolve.apply(job.deferred, args); }
            else { job.deferred.reject.apply(job.deferred, args); }
        }
        function cancel(job) {
            if (job.done) { return; }
            var xhr = job.xhr;
            try { finish(job, false, [{status:0}, 'abort', 'abort']); }
            finally { if (xhr && typeof xhr.abort === 'function') { xhr.abort(); } }
        }
        function header(xhr, name) {
            try { return xhr && typeof xhr.getResponseHeader === 'function' ? xhr.getResponseHeader(name) : null; }
            catch (ignore) { return null; }
        }
        function retryDelay(job, xhr, textStatus) {
            // Only the application's explicit, pre-handler rate-limit rejection is
            // safe to resend. A gateway failure/timeout may have executed RSS Rules
            // or other side effects. Never retry such ambiguous outcomes.
            var code = xhr && xhr.responseJSON && xhr.responseJSON.error && xhr.responseJSON.error.code;
            var ref = header(xhr, 'X-Request-ID');
            var after = header(xhr, 'Retry-After');
            if (initialReads.indexOf(job.action) !== -1 || job.attempts !== 1 || textStatus === 'abort' || !xhr) { return null; }
            var preHandler = xhr.status === 429 && code === 'rate_limited' &&
                header(xhr, 'X-Dashboard-Retry-Safe') === 'pre-dispatch' &&
                typeof ref === 'string' && /^[a-f0-9]{24}$/.test(ref) &&
                typeof after === 'string' && /^[0-9]{1,2}$/.test(after);
            // The single verified side-effect-free computation may also repeat
            // an unclassified gateway failure; no upstream fetch or user write.
            var pureGateway = job.action === 'sunmoon.current' && [502,503,504].indexOf(xhr.status) !== -1 &&
                !xhr.responseJSON && !ref && (after === null || after === undefined || /^[0-9]{1,2}$/.test(after));
            if (!preHandler && !pureGateway) { return null; }
            var delay = Math.max(500, Number(after || 0)*1000) + Math.floor(Math.random()*250);
            return delay <= 2000 && job.deadline-clock() > delay+250 ? delay : null;
        }
        function dispatch(job) {
            if (job.card && job.card.isConnected === false) { cancel(job); return; }
            var now = clock();
            if (!job.attempts) { job.deadline = now + job.timeout; }
            var budget = Math.floor(job.deadline-now);
            if (budget < 1) { finish(job, false, [{status:0}, 'timeout', 'timeout']); return; }
            var wait = Math.max(0, now-job.enqueuedAt);
            job.queueWait += wait;
            totals.queue_wait_ms_total += Math.round(wait);
            totals.queue_wait_ms_max = Math.max(totals.queue_wait_ms_max, Math.round(wait));
            job.sentAt = now;
            job.attempts++;
            active++;
            running.add(job);
            peak = Math.max(peak, active);
            totals.dispatched++;
            cardState(job, 'running');
            try {
                // Rebuild CSRF at dispatch using the existing dynamic core bridge.
                var xhr = job.send(budget);
                job.xhr = xhr;
                xhr.done(function () {
                    if (!job.done) {
                        if (job.card && job.card.isConnected === false) { cancel(job); }
                        else { finish(job, true, Array.prototype.slice.call(arguments)); }
                    }
                });
                xhr.fail(function (failedXhr, textStatus, errorThrown) {
                    if (job.done) { return; }
                    if (job.card && job.card.isConnected === false) { cancel(job); return; }
                    if (job.attempts === 1) {
                        job.firstStatus = failedXhr && Number.isInteger(failedXhr.status) ? failedXhr.status : 0;
                        var ref = header(failedXhr, 'X-Request-ID');
                        job.firstRequestId = typeof ref === 'string' && /^[a-f0-9]{24}$/.test(ref) ? ref : null;
                    }
                    var delay = retryDelay(job, failedXhr, textStatus);
                    if (delay === null) { finish(job, false, [failedXhr,textStatus,errorThrown]); return; }
                    release(job);
                    totals.retried++;
                    waiting.add(job);
                    cardState(job, 'retry-waiting');
                    job.retryTimer = window.setTimeout(function () {
                        job.retryTimer = null;
                        waiting.delete(job);
                        if (job.done) { return; }
                        job.enqueuedAt = clock();
                        pending.push(job);
                        cardState(job, 'queued');
                        schedulePump();
                    }, delay);
                    schedulePump();
                });
            } catch (error) {
                if (!job.done) { finish(job, false, [{status:0}, 'error', 'dispatch_error']); }
            }
        }
        function pump() {
            if (stopped || paused) { return; }
            while (active < limit && pending.length) {
                var ordinaryIndex = pending.findIndex(function (job) {
                    return !job.manual && initialReads.indexOf(job.action) < 0;
                });
                var discoveryIndex = pending.findIndex(function (job) {
                    return !job.manual && initialReads.indexOf(job.action) >= 0;
                });
                // Prefer short startup discovery over a long feed backlog, but
                // let an ordinary read through after at most two discoveries.
                var useDiscovery = discoveryIndex >= 0 && (ordinaryIndex < 0 || discoveryBurst < 2);
                var initialIndex = useDiscovery ? discoveryIndex : ordinaryIndex;
                var manualIndex = pending.findIndex(function (job) { return job.manual; });
                var useManual = manualIndex >= 0 && (initialIndex < 0 || manualBurst < 2);
                var index = useManual ? manualIndex : initialIndex;
                var job = pending.splice(index, 1)[0];
                manualBurst = useManual ? manualBurst+1 : 0;
                if (!useManual) { discoveryBurst = useDiscovery ? discoveryBurst+1 : 0; }
                dispatch(job);
            }
        }
        function enqueue(action, card, manual, timeout, send, key) {
            var prior = card && byCard.get(card);
            if (prior && !prior.done && prior.key === key) {
                totals.deduplicated++;
                if (manual) { prior.manual = true; }
                schedulePump();
                return prior.promise;
            }
            var deferred = $.Deferred();
            var job = {action:action, card:card, manual:manual === true, timeout:timeout, send:send,
                key:key, deferred:deferred, enqueuedAt:clock(), queueWait:0, attempts:0,
                deadline:0, retryTimer:null, xhr:null, done:false, firstStatus:0, firstRequestId:null};
            job.createdAt = job.enqueuedAt;
            job.requestMax = 0;
            job.promise = deferred.promise({abort:function () { cancel(job); return job.promise; }});
            if (stopped) { cancel(job); return job.promise; }
            if (card) { byCard.set(card, job); }
            cardState(job, 'queued');
            pending.push(job);
            totals.queued++;
            schedulePump();
            return job.promise;
        }
        return {
            enqueue:enqueue,
            timingSnapshot:timingSnapshot,
            liveSnapshot:liveSnapshot,
            snapshot:function () { return Object.assign({}, totals, {limit:limit, active:active,
                pending:pending.length, retry_waiting:waiting.size, peak_active:peak}); },
            pause:function () { paused = true; },
            resume:function () { paused = false; schedulePump(); },
            stop:function () {
                stopped = true;
                if (pumpTimer !== null) { window.clearTimeout(pumpTimer); pumpTimer = null; }
                pending.slice().concat(Array.from(running),Array.from(waiting)).forEach(cancel);
            }
        };
    }

    function scheduleDashboardRead(action, data, timeout, card, manual) {
        // Keep mutations and unreviewed action families outside the queue.
        if ((scheduledReads.indexOf(action) < 0 && initialReads.indexOf(action) < 0) || typeof $.Deferred !== 'function') {
            return window.IGuguruDashboardCore.apiRequest(action,data,timeout);
        }
        if (!readScheduler) {
            readScheduler = createReadScheduler(3);
            if (typeof window.addEventListener === 'function') {
                window.addEventListener('pagehide', function (event) {
                    if (event.persisted) { readScheduler.pause(); }
                    else { readScheduler.stop(); }
                });
                window.addEventListener('pageshow', function (event) {
                    if (event.persisted) { readScheduler.resume(); }
                });
            }
        }
        var payload = $.extend({}, data || {});
        var key = action + ':' + JSON.stringify(payload);
        return readScheduler.enqueue(action, card || null, manual === true, timeout || 4000,
            function (budget) {
                return window.IGuguruDashboardCore.apiRequest(action,payload,budget);
            }, key);
    }

    function scheduleInitialRead(action, data, timeout) {
        if (initialReads.indexOf(action) === -1) {
            return window.IGuguruDashboardCore.apiRequest(action, data, timeout);
        }
        return scheduleDashboardRead(action, data, timeout, null, false);
    }

    // Only simultaneous initial discovery callers share a wire request. Never
    // cache a completed response or coalesce interactive/post-mutation reads.
    function initialWidgetList(location) {
        var key = String(location);
        if (!/^[0-3]$/.test(key)) {
            return window.IGuguruDashboardCore.apiRequest('widget.list', {widget_location:key}, 5000);
        }
        var request = pendingWidgetLists[key];
        if (!request) {
            request = scheduleInitialRead('widget.list', {widget_location:key}, 5000);
            pendingWidgetLists[key] = request;
            request.always(function () {
                if (pendingWidgetLists[key] === request) { delete pendingWidgetLists[key]; }
            });
        }
        // Independent Deferred chains isolate consumer callbacks. Each receives
        // its own JSON data object; one widget cannot modify another's input.
        return request.then(function (data) {
            return JSON.parse(JSON.stringify(data));
        });
    }

    function readSchedulerSnapshot() {
        return readScheduler ? readScheduler.snapshot() : {limit:3,active:0,pending:0,peak_active:0};
    }

    function apiRequestPromise(action, data, timeout, initial) {
        return new Promise(function (resolve, reject) {
            (initial === true ? scheduleInitialRead(action, data, timeout) : apiRequest(action, data, timeout))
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
        uncorrelated_5xx:0, stale_success:0, initial_stale_success:0,
        wire_attempts:0, automatic_retries:0, initial_auto_recovered:0};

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
                    var wire = xhr && xhr.dashboardReadMetrics;
                    var wireAttempts = wire ? wire.wire_attempts : (kind === 'cancelled' ? 0 : 1);
                    var retries = wire ? wire.retry_count : 0;
                    feedObservationCounts.wire_attempts += wireAttempts;
                    feedObservationCounts.automatic_retries += retries;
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
                        elapsed_ms:Math.max(0, Math.round(feedObservationNow() - startedAt)), partial:partial === true,
                        wire_attempts:wireAttempts,retry_count:retries,queue_wait_ms:wire ? wire.queue_wait_ms : 0,
                        first_status:wire ? wire.first_status : 0,first_request_id:wire ? wire.first_request_id : null});
                    if (partial === true && kind === 'success') { feedObservationCounts.partial++; }
                    if (kind === 'failure') {
                        if (textStatus === 'timeout') { feedObservationCounts.timeout++; }
                        if (outcome === 'invalid' || textStatus === 'parsererror') { feedObservationCounts.invalid_response++; }
                        if ([429,502,503,504].indexOf(status) !== -1) { feedObservationCounts['http_' + status]++; }
                    }
                    if (first) {
                        feedObservationCounts.initial_pending--;
                        var autoRecovered = kind === 'success' && retries > 0;
                        feedObservationCounts['initial_' + (autoRecovered ? 'failure' : kind)]++;
                        state.failed = kind === 'failure' || autoRecovered;
                        if (autoRecovered) {
                            state.recovered = true;
                            feedObservationCounts.recovered++;
                            feedObservationCounts.initial_auto_recovered++;
                        }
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
        scheduleDashboardRead: scheduleDashboardRead,
        scheduleInitialRead: scheduleInitialRead,
        initialWidgetList: initialWidgetList,
        readSchedulerSnapshot: readSchedulerSnapshot,
        readTimingSnapshot: function () { return readScheduler ? readScheduler.timingSnapshot() : {}; },
        readLiveSnapshot: function () { return readScheduler ? readScheduler.liveSnapshot() : {}; },
        createReadScheduler: createReadScheduler,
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
