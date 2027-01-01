(function ($, window, document) {
    'use strict';

    var eventNamespace = '.iguguruCalendar';
    var rangeEndpoint = './calendar_recurrence_api.php';
    var holidayRefreshRequested = false;
    var noticeTimer = null;
    var calendarResizeObserver = null;
    var refreshTimer = null;
    var dragging = false;

    function appCsrfToken() {
        return $('meta[name="csrf-token"]').attr('content') || '';
    }

    function showNotice(message, type, autoCloseMs) {
        var noticeType = type === 'success' ? 'success' : (type === 'info' ? 'info' : 'danger');
        var noticeText = String(message || '処理を完了出来ませんでした');
        var closeMs = Number(autoCloseMs);
        var $notice = $('#app-notice');
        if ($notice.length === 0) {
            return;
        }
        if (noticeTimer !== null) {
            window.clearTimeout(noticeTimer);
            noticeTimer = null;
        }
        if (!(closeMs > 0)) {
            closeMs = noticeType === 'success' ? 2500 : (noticeType === 'info' ? 3000 : 6000);
        }
        $notice
            .removeClass('alert-success alert-info alert-danger')
            .addClass('alert-' + noticeType)
            .attr('role', noticeType === 'danger' ? 'alert' : 'status')
            .prop('hidden', false)
            .text(noticeText);
        noticeTimer = window.setTimeout(function () {
            if ($('#app-notice').text() === noticeText) {
                $('#app-notice').prop('hidden', true).empty();
            }
            noticeTimer = null;
        }, closeMs);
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

    function apiResponseData(data) {
        if (data && data.ok === true && data.data) {
            return data.data;
        }
        if (data && data.error && data.error.message) {
            showNotice(data.error.message, 'danger');
        } else {
            showNotice('処理を完了出来ませんでした', 'danger');
        }
        return null;
    }

    function apiRequest(action, data, timeout) {
        return $.ajax({
            url: './api_v1.php',
            method: 'POST',
            cache: false,
            dataType: 'json',
            timeout: timeout || 4000,
            data: $.extend({}, data || {}, {
                'action': action,
                'csrf_token': appCsrfToken()
            })
        });
    }

    function updateCsrf(xhr) {
        if (!xhr || typeof xhr.getResponseHeader !== 'function') {
            return;
        }
        var token = xhr.getResponseHeader('X-CSRF-Token') || '';
        if (/^[a-f0-9]{64}$/.test(token)) {
            $('meta[name="csrf-token"]').attr('content', token);
        }
    }

    function calendarRequest(data) {
        return $.ajax({
            url: rangeEndpoint,
            method: 'POST',
            cache: false,
            dataType: 'json',
            timeout: 5000,
            data: $.extend({}, data || {}, {
                csrf_token: appCsrfToken()
            })
        }).always(function (first, textStatus, third) {
            var xhr = third && typeof third.getResponseHeader === 'function' ? third : first;
            updateCsrf(xhr && typeof xhr.getResponseHeader === 'function' ? xhr : null);
        });
    }

    function requestStart($button) {
        if ($button.data('request-pending') === true) {
            return false;
        }
        $button.data('request-pending', true).prop('disabled', true);
        return true;
    }

    function requestEnd($button) {
        $button.data('request-pending', false).prop('disabled', false);
    }

    function completeCalendarEventMutation($source, message) {
        var modal = $source && $source.length ? $source.closest('.modal')[0] : null;
        showNotice(message, 'success');
        if (modal && window.bootstrap && window.bootstrap.Modal) {
            var instance = window.bootstrap.Modal.getInstance(modal);
            if (instance) {
                instance.hide();
            }
        }
        $(document).trigger('calendar:occurrenceChanged');
    }

    function appendLoadingText($target, message) {
        $target.empty();
        var $loading = $('<span>').addClass('loading-inline').appendTo($target);
        $('<i>')
            .addClass('fas fa-spinner fa-spin')
            .attr('aria-hidden', 'true')
            .appendTo($loading);
        $('<span>').text(String(message || '読み込み中...')).appendTo($loading);
    }

    function pad(value) {
        return String(value).padStart(2, '0');
    }

    function localIsoDate(date) {
        return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
    }

    function utcDateFromIso(value) {
        var parts = String(value || '').split('-').map(Number);
        if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
            return null;
        }
        return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    }

    function isoFromUtcDate(date) {
        return date.getUTCFullYear() + '-' + pad(date.getUTCMonth() + 1) + '-' + pad(date.getUTCDate());
    }

    function eachIsoDate(start, end, callback) {
        var current = utcDateFromIso(start);
        var last = utcDateFromIso(end);
        if (!current || !last || current.getTime() > last.getTime()) {
            return;
        }
        var guard = 0;
        while (current.getTime() <= last.getTime() && guard < 370) {
            callback(isoFromUtcDate(current));
            current.setUTCDate(current.getUTCDate() + 1);
            guard += 1;
        }
    }

    function calendarWidgetPayload(prefix) {
        return {
            'calendar_title': $('.' + prefix + 'CalendarWidgetTitleValue').val(),
            'calendar_show_completed_tasks': $('.' + prefix + 'CalendarShowCompletedTasks').prop('checked') ? '1' : '0',
            'widget_style': $('.' + prefix + 'CalendarWidgetStyle').val(),
            'widget_width': $('.' + prefix + 'CalendarWidgetWidth').val(),
            'widget_height': $('.' + prefix + 'CalendarWidgetHeight').val()
        };
    }

    function addCalendarWidget($form) {
        var $button = $form.find('button[type="submit"]');
        if (!requestStart($button)) {
            return;
        }
        var payload = calendarWidgetPayload('register');
        payload.widget_location = $('.registerCalendarWidgetLocation').val();
        apiRequest('widget.calendar.create', payload, 3000)
            .done(function (data) {
                if (apiResponseData(data) !== null) {
                    window.location.reload();
                }
            })
            .fail(function (xhr, textStatus) {
                showNotice(apiErrorMessage(xhr, textStatus), 'danger');
            })
            .always(function () {
                requestEnd($button);
            });
    }

    function editCalendarWidget($trigger) {
        $('.changeCalendarWidgetId').val(String($trigger.attr('data-widget-id') || ''));
        $('.changeCalendarWidgetTitleValue').val(String($trigger.attr('data-calendar-title') || 'Calendar'));
        $('.changeCalendarShowCompletedTasks').prop('checked', String($trigger.attr('data-calendar-show-completed-tasks') || '0') === '1');
        $('.changeCalendarWidgetStyle').val(String($trigger.attr('data-widget-style') || 'info'));
        $('.changeCalendarWidgetWidth').val(String($trigger.attr('data-widget-width') || '2'));
        $('.changeCalendarWidgetHeight').val(String($trigger.attr('data-widget-height') || '1'));
    }

    function changeCalendarWidget($form) {
        var $button = $form.find('button[type="submit"]');
        if (!requestStart($button)) {
            return;
        }
        var payload = calendarWidgetPayload('change');
        payload.widget_id = $('.changeCalendarWidgetId').val();
        apiRequest('widget.calendar.update', payload, 3000)
            .done(function (data) {
                if (apiResponseData(data) !== null) {
                    window.location.reload();
                }
            })
            .fail(function (xhr, textStatus) {
                showNotice(apiErrorMessage(xhr, textStatus), 'danger');
            })
            .always(function () {
                requestEnd($button);
            });
    }

    function deleteCalendarWidget($button) {
        var widgetId = String($('.changeCalendarWidgetId').val() || '');
        if (!/^\d+$/.test(widgetId)) {
            showNotice('削除するCalendar Widgetを確認出来ませんでした', 'danger');
            return;
        }
        if (!window.confirm('このCalendar Widgetを削除しますか？ 登録済みの予定は残ります。') || !requestStart($button)) {
            return;
        }
        apiRequest('widget.calendar.delete', {'widget_id': widgetId}, 3000)
            .done(function (data) {
                if (apiResponseData(data) !== null) {
                    window.location.reload();
                }
            })
            .fail(function (xhr, textStatus) {
                showNotice(apiErrorMessage(xhr, textStatus), 'danger');
            })
            .always(function () {
                requestEnd($button);
            });
    }

    function calendarEventPayload(prefix) {
        return {
            'calendar_event_title': $('.' + prefix + 'CalendarEventTitleValue').val(),
            'calendar_event_start_date': $('.' + prefix + 'CalendarEventStartDate').val(),
            'calendar_event_end_date': $('.' + prefix + 'CalendarEventEndDate').val(),
            'calendar_event_note': $('.' + prefix + 'CalendarEventNote').val()
        };
    }

    function prepareCalendarEventAdd($trigger) {
        var date = String($trigger.attr('data-calendar-date') || '');
        var $card = $trigger.closest('[data-dashboard-widget-type="calendar"]');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            date = String($card.attr('data-calendar-selected-date') || '');
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            var year = Number($card.attr('data-calendar-year') || 0);
            var month = Number($card.attr('data-calendar-month') || 0);
            var now = new Date();
            date = year === now.getFullYear() && month === now.getMonth() + 1
                ? localIsoDate(now)
                : (year > 0 && month > 0 ? year + '-' + pad(month) + '-01' : localIsoDate(now));
        }
        $('.registerCalendarEventTitleValue').val('');
        $('.registerCalendarEventStartDate').val(date);
        $('.registerCalendarEventEndDate').val(date);
        $('.registerCalendarEventNote').val('');
    }

    function addCalendarEvent($form) {
        var $button = $form.find('button[type="submit"]');
        if (!requestStart($button)) {
            return;
        }
        apiRequest('calendar.event.create', calendarEventPayload('register'), 3000)
            .done(function (data) {
                if (apiResponseData(data) !== null) {
                    completeCalendarEventMutation($form, '予定を追加しました');
                }
            })
            .fail(function (xhr, textStatus) {
                showNotice(apiErrorMessage(xhr, textStatus), 'danger');
            })
            .always(function () {
                requestEnd($button);
            });
    }

    function editCalendarEvent($trigger) {
        $('.changeCalendarEventId').val(String($trigger.attr('data-event-id') || ''));
        $('.changeCalendarEventTitleValue').val(String($trigger.attr('data-event-title') || ''));
        $('.changeCalendarEventStartDate').val(String($trigger.attr('data-event-start-date') || ''));
        $('.changeCalendarEventEndDate').val(String($trigger.attr('data-event-end-date') || ''));
        $('.changeCalendarEventNote').val(String($trigger.attr('data-event-note') || ''));
    }

    function changeCalendarEvent($form) {
        var $button = $form.find('button[type="submit"]');
        if (!requestStart($button)) {
            return;
        }
        var payload = calendarEventPayload('change');
        payload.event_id = $('.changeCalendarEventId').val();
        apiRequest('calendar.event.update', payload, 3000)
            .done(function (data) {
                if (apiResponseData(data) !== null) {
                    completeCalendarEventMutation($form, '予定を変更しました');
                }
            })
            .fail(function (xhr, textStatus) {
                showNotice(apiErrorMessage(xhr, textStatus), 'danger');
            })
            .always(function () {
                requestEnd($button);
            });
    }

    function deleteCalendarEvent($button) {
        var eventId = String($('.changeCalendarEventId').val() || '');
        if (!/^\d+$/.test(eventId)) {
            showNotice('削除する予定を確認出来ませんでした', 'danger');
            return;
        }
        if (!window.confirm('この予定を削除しますか？') || !requestStart($button)) {
            return;
        }
        apiRequest('calendar.event.delete', {'event_id': eventId}, 3000)
            .done(function (data) {
                if (apiResponseData(data) !== null) {
                    completeCalendarEventMutation($button, '予定を削除しました');
                }
            })
            .fail(function (xhr, textStatus) {
                showNotice(apiErrorMessage(xhr, textStatus), 'danger');
            })
            .always(function () {
                requestEnd($button);
            });
    }

    function addItemToDate(map, date, item) {
        if (!map[date]) {
            map[date] = [];
        }
        map[date].push(item);
    }

    function publicTime(value) {
        var time = String(value || '');
        return /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(time) ? time : '';
    }

    function validEventColor(value) {
        var color = String(value || 'blue');
        return ['red', 'blue', 'green', 'yellow', 'purple'].indexOf(color) !== -1 ? color : 'blue';
    }

    function validRepeatType(value) {
        var repeat = String(value || 'none');
        return ['none', 'daily', 'weekly', 'monthly', 'yearly'].indexOf(repeat) !== -1 ? repeat : 'none';
    }

    function validExceptionKind(value) {
        var kind = String(value || '');
        return ['override', 'cancelled'].indexOf(kind) !== -1 ? kind : '';
    }

    function eventTimeLabel(item, date) {
        if (item.all_day !== false || publicTime(item.start_time) === '') {
            return '';
        }
        var start = String(item.occurrence_start_date || item.start_date || '');
        var end = String(item.occurrence_end_date || item.end_date || start);
        var startTime = publicTime(item.start_time);
        var endTime = publicTime(item.end_time);
        if (start === end) {
            return startTime + (endTime !== '' ? '–' + endTime : '');
        }
        if (date === start) {
            return startTime + '〜';
        }
        if (date === end && endTime !== '') {
            return '〜' + endTime;
        }
        return '';
    }

    function calendarItemButton(item, date) {
        if (item.kind === 'task') {
            return $('<button>')
                .attr('type', 'button')
                .addClass('calendar-entry calendar-task-entry task-item-edit-trigger task-priority-' + item.priority + (item.completed ? ' task-completed' : ''))
                .attr('data-task-id', String(item.task_id))
                .attr('data-task-title', item.title)
                .attr('data-task-due-date', item.due_date)
                .attr('data-task-priority', item.priority)
                .attr('data-bs-toggle', 'modal')
                .attr('data-bs-target', '#changeTaskItem')
                .attr('title', 'Task: ' + item.title)
                .append($('<i>').addClass(item.completed ? 'fas fa-check-circle' : 'fas fa-check-square').attr('aria-hidden', 'true'))
                .append($('<span>').text(item.title));
        }
        var color = validEventColor(item.color);
        var repeat = validRepeatType(item.repeat_type);
        var occurrenceStart = String(item.occurrence_start_date || item.start_date || '');
        var occurrenceEnd = String(item.occurrence_end_date || item.end_date || occurrenceStart);
        var sourceStart = String(item.source_start_date || item.start_date || occurrenceStart);
        var sourceEnd = String(item.source_end_date || item.end_date || occurrenceEnd);
        var originalStart = String(item.original_occurrence_start_date || occurrenceStart);
        var occurrenceKey = String(item.occurrence_key || ('event:' + String(item.event_id || '') + ':' + originalStart));
        var occurrenceRevision = /^[a-f0-9]{64}$/.test(String(item.occurrence_revision || ''))
            ? String(item.occurrence_revision)
            : '';
        var exceptionKind = validExceptionKind(item.exception_kind);
        var spanPosition = ['single', 'start', 'middle', 'end'].indexOf(String(item._calendar_span_position || '')) !== -1
            ? String(item._calendar_span_position)
            : 'single';
        var multiDay = item._calendar_is_multiday === true;
        var spanLabelVisible = item._calendar_span_label_visible !== false;
        var spanClasses = multiDay
            ? ' calendar-event-multiday calendar-event-span-' + spanPosition
                + (spanLabelVisible ? ' calendar-event-span-label-visible' : ' calendar-event-span-continuation')
                + (item._calendar_span_continues_before === true ? ' calendar-event-span-continued-before' : '')
                + (item._calendar_span_continues_after === true ? ' calendar-event-span-continued-after' : '')
            : '';
        // External ICS entries are display-only. They deliberately omit the
        // editable event trigger, numeric event ID, drag handles and local modal.
        if (item.external_read_only === true && item.source_type === 'ics') {
            var icsSourceId = String(item.calendar_source_id || '');
            if (!/^ics:[1-9][0-9]*$/.test(icsSourceId)) {
                return $('<span>').addClass('calendar-entry').text(item.title || '外部予定');
            }
            var $icsButton = $('<button>')
                .attr('type', 'button')
                .addClass('calendar-entry calendar-event-entry calendar-ics-event-entry calendar-event-color-'
                    + color + spanClasses)
                .attr('data-calendar-source-id', icsSourceId)
                .attr('data-calendar-source-type', 'ics')
                .attr('data-calendar-source-name', String(item.calendar_source_name || '外部ICS'))
                .attr('data-calendar-source-label-color', validEventColor(item.calendar_source_color || 'blue'))
                .attr('data-calendar-lane', Number.isInteger(item._calendar_lane) ? String(item._calendar_lane) : null)
                .attr('data-calendar-span-position', multiDay ? spanPosition : 'single')
                .attr('data-ics-title', String(item.title || ''))
                .attr('data-ics-note', String(item.note || ''))
                .attr('data-ics-location', String(item.location || ''))
                .attr('data-ics-url', String(item.url || ''))
                .attr('data-ics-start-date', String(item.occurrence_start_date || ''))
                .attr('data-ics-end-date', String(item.occurrence_end_date || ''))
                .attr('data-ics-start-time', publicTime(item.start_time))
                .attr('data-ics-end-time', publicTime(item.end_time))
                .attr('data-ics-all-day', item.all_day === true ? '1' : '0')
                .attr('aria-label', '外部ICS（読み取り専用）: ' + String(item.title || ''))
                .attr('title', '外部ICS（読み取り専用）: ' + String(item.title || ''))
                .append($('<i>').addClass('fas fa-link calendar-source-icon calendar-source-icon-' + color)
                    .attr('aria-hidden', 'true'));
            var icsTime = eventTimeLabel(item, date);
            if (icsTime !== '') {
                $icsButton.append($('<span>').addClass('calendar-event-time-label').text(icsTime));
            }
            if (item.status === 'tentative') {
                $icsButton.addClass('calendar-event-tentative')
                    .attr('aria-label', '外部ICS（読み取り専用）仮予定 ' + String(item.title || ''))
                    .append($('<span>').addClass('calendar-event-tentative-label').text('仮'));
            }
            $icsButton.append($('<span>').addClass('calendar-entry-title').text(item.title || ''));
            return $icsButton;
        }

        var cancelled = exceptionKind === 'cancelled' || item.status === 'cancelled';
        var tentative = !cancelled && item.status === 'tentative';
        var stateLabel = cancelled ? '中止' : (tentative ? '仮予定' : '');
        var $button = $('<button>')
            .attr('type', 'button')
            .addClass('calendar-entry calendar-event-entry calendar-event-edit-trigger calendar-event-color-' + color
                + (repeat !== 'none' ? ' calendar-event-recurring' : '')
                + (exceptionKind === 'override' ? ' calendar-event-exception' : '')
                + (cancelled ? ' calendar-event-cancelled' : (tentative ? ' calendar-event-tentative' : ''))
                + spanClasses)
            .attr('data-event-id', String(item.event_id))
            .attr('data-event-title', item.title)
            .attr('data-event-start-date', sourceStart)
            .attr('data-event-end-date', sourceEnd)
            .attr('data-event-note', item.note || '')
            .attr('data-calendar-occurrence-key', occurrenceKey)
            .attr('data-calendar-original-occurrence-start-date', originalStart)
            .attr('data-calendar-occurrence-revision', occurrenceRevision)
            .attr('data-calendar-exception-id', item.exception_id ? String(item.exception_id) : '')
            .attr('data-calendar-exception-kind', exceptionKind)
            .attr('data-calendar-event-status', cancelled ? 'cancelled' : (tentative ? 'tentative' : 'confirmed'))
            .attr('data-calendar-source-status', item.source_status || 'confirmed')
            .attr('data-calendar-occurrence-start-date', occurrenceStart)
            .attr('data-calendar-occurrence-end-date', occurrenceEnd)
            .attr('data-calendar-lane', Number.isInteger(item._calendar_lane) ? String(item._calendar_lane) : null)
            .attr('data-calendar-span-position', multiDay ? spanPosition : 'single')
            .attr('data-calendar-source-title', String(item.source_title !== undefined ? item.source_title : item.title || ''))
            .attr('data-calendar-source-note', String(item.source_note !== undefined ? item.source_note : item.note || ''))
            .attr('data-calendar-source-color', validEventColor(item.source_color !== undefined ? item.source_color : color))
            .attr('data-calendar-source-all-day', (item.source_all_day !== undefined ? item.source_all_day : item.all_day) === false ? '0' : '1')
            .attr('data-calendar-source-start-time', publicTime(item.source_start_time !== undefined ? item.source_start_time : item.start_time))
            .attr('data-calendar-source-end-time', publicTime(item.source_end_time !== undefined ? item.source_end_time : item.end_time))
            .attr('data-calendar-source-url', String(item.source_url !== undefined && item.source_url !== null ? item.source_url : item.url || ''))
            .attr('data-calendar-source-location', String(item.source_location !== undefined ? item.source_location || '' : item.location || ''))
            .attr('data-calendar-source-reminder', String(item.source_reminder !== undefined ? item.source_reminder : item.reminder || 'none'))
            .attr('data-calendar-source-id', String(item.calendar_source_id !== undefined ? item.calendar_source_id : '0'))
            .attr('data-calendar-source-name', String(item.calendar_source_name || '既定Calendar'))
            .attr('data-calendar-source-label-color', validEventColor(item.calendar_source_color || 'blue'))
            .attr('data-calendar-event-color', color)
            .attr('data-calendar-event-color-ready', '1')
            .attr('data-calendar-event-meta-ready', '1')
            .attr('data-calendar-event-all-day', item.all_day === false ? '0' : '1')
            .attr('data-calendar-event-start-time', publicTime(item.start_time))
            .attr('data-calendar-event-end-time', publicTime(item.end_time))
            .attr('data-calendar-event-url', String(item.url || ''))
            .attr('data-calendar-event-location', String(item.location || ''))
            .attr('data-calendar-event-deadline-highlight', item.deadline_highlight ? '1' : '0')
            .attr('data-calendar-source-deadline-highlight', (item.source_deadline_highlight !== undefined ? item.source_deadline_highlight : item.deadline_highlight) ? '1' : '0')
            .attr('data-calendar-event-reminder', String(item.reminder || 'none'))
            .attr('data-calendar-event-repeat-type', repeat)
            .attr('data-calendar-event-repeat-until', String(item.repeat_until || ''))
            .attr('data-bs-toggle', 'modal')
            .attr('data-bs-target', '#changeCalendarEvent')
            .attr('aria-label', stateLabel || multiDay
                ? [stateLabel, String(item.title || ''), date, eventTimeLabel(item, date), multiDay ? '複数日予定' : ''].filter(Boolean).join('、') : null)
            .attr('title', (item.note ? item.title + ': ' + item.note : item.title)
                + (stateLabel ? '（' + stateLabel + '）' : (repeat !== 'none' ? '（繰り返し予定）' : '')))
            .append($('<i>').addClass('fas fa-layer-group calendar-source-icon').attr('aria-hidden', 'true'));
        var timeLabel = eventTimeLabel(item, date);
        if (timeLabel !== '') {
            $button.append($('<span>').addClass('calendar-event-time-label').text(timeLabel));
        }
        if (repeat !== 'none') {
            $button.append($('<span>').addClass('calendar-event-repeat-label').attr('aria-hidden', 'true').text('↻'));
        }
        if (cancelled) {
            $button.append($('<span>').addClass('calendar-event-cancelled-label').text('中止'));
        } else if (tentative) {
            $button.append($('<span>').addClass('calendar-event-tentative-label').text('仮'));
        }
        return $button.append($('<span>').addClass('calendar-entry-title').text(item.title));
    }

    function calendarItemElement(item, date) {
        if (item && item._calendar_placeholder === true) {
            return $('<span>')
                .addClass('calendar-entry calendar-entry-placeholder')
                .attr('data-calendar-lane', String(item._calendar_lane || 0))
                .attr('aria-hidden', 'true');
        }
        return calendarItemButton(item, date);
    }

    function calendarViewModule() {
        return window.iGuguruCalendarViews && typeof window.iGuguruCalendarViews.period === 'function'
            ? window.iGuguruCalendarViews
            : null;
    }

    function calendarViewMode($card) {
        var views = calendarViewModule();
        var value = String($card.attr('data-calendar-view') || 'month');
        return views ? views.validMode(value) : 'month';
    }

    function calendarSelectedDate($card) {
        var value = String($card.attr('data-calendar-selected-date') || '');
        return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : localIsoDate(new Date());
    }

    function updateCompactCalendar($card) {
        var element = typeof $card.get === 'function' ? $card.get(0) : null;
        var width = element && typeof element.getBoundingClientRect === 'function'
            ? Number(element.getBoundingClientRect().width || 0)
            : 0;
        $card.toggleClass('calendar-view-compact', width > 0 && width < 720);
        $card.toggleClass('calendar-toolbar-stack', width > 0 && width < 560);
    }

    function observeCalendar($card) {
        var element = typeof $card.get === 'function' ? $card.get(0) : null;
        updateCompactCalendar($card);
        if (calendarResizeObserver && element) {
            calendarResizeObserver.observe(element);
        }
    }

    function updateCalendarChrome($card, data) {
        var mode = String(data.view_mode || 'month');
        var anchor = String(data.anchor_date || data.range_start || '');
        var views = calendarViewModule();
        var anchorDate = utcDateFromIso(anchor);
        var labels = {
            day: ['前の日', '次の日'],
            week: ['前の週', '次の週'],
            month: ['前の月', '次の月']
        };
        var navigation = labels[mode] || labels.month;
        if (anchorDate) {
            $card
                .attr('data-calendar-year', String(anchorDate.getUTCFullYear()))
                .attr('data-calendar-month', String(anchorDate.getUTCMonth() + 1));
        }
        $card
            .attr('data-calendar-view', mode)
            .attr('data-calendar-selected-date', anchor)
            .removeClass('calendar-view-day calendar-view-week calendar-view-month')
            .addClass('calendar-view-' + mode);
        $card.find('.calendar-month-label').text(views
            ? views.label(mode, data)
            : String(data.year || '') + '年' + String(data.month || '') + '月');
        $card.find('.calendar-prev-month').attr('aria-label', navigation[0]).attr('title', navigation[0]);
        $card.find('.calendar-next-month').attr('aria-label', navigation[1]).attr('title', navigation[1]);
        $card.find('.calendar-view-mode').removeClass('active').attr('aria-pressed', 'false');
        $card.find('.calendar-view-mode[data-calendar-view-mode="' + mode + '"]')
            .addClass('active')
            .attr('aria-pressed', 'true');
        $card.find('.calendar-weekdays').prop('hidden', mode !== 'month');
        updateCompactCalendar($card);
    }

    function dayMarkOption(label) {
        return $('#calendarDayMarkOptions [data-calendar-mark-value]').filter(function () {
            return this.getAttribute('data-calendar-mark-value') === label;
        });
    }

    function dayMarkIcon(label) {
        return dayMarkOption(label).not('[data-calendar-mark-value=":custom"]').children('i').clone();
    }

    function setDayMarkButton($button, mark) {
        var date = $button.attr('data-calendar-mark-date');
        var label = mark ? mark.label : '';
        var note = mark && mark.note ? '、' + mark.note : '';
        var description = mark ? label + note : '日付マークを追加';
        $button.data('calendar-mark', mark)
            .toggleClass('calendar-day-mark-set', Boolean(mark))
            .attr('aria-label', date + '、' + description)
            .attr('title', description);
        if (mark) {
            var $icon = dayMarkIcon(label);
            $button.text($icon.length ? '' : label).append($icon);
        } else {
            $('<i>').addClass('far fa-bookmark').attr('aria-hidden', 'true').appendTo($button.empty());
        }
    }

    function selectDayMarkKind(kind) {
        var $option = dayMarkOption(kind);
        var $choice = $('#calendarDayMarkChoice').empty();
        $('#calendarDayMarkKind').data('calendar-mark-value', kind);
        $('#calendarDayMarkOptions .active').removeClass('active').attr('aria-checked', 'false');
        if ($option.length) {
            $option.addClass('active').attr('aria-checked', 'true');
            $choice.append($option.children().clone());
        } else {
            $choice.text('選択してください');
        }
        var custom = kind === ':custom';
        $('#calendarDayMarkCustomField').prop('hidden', !custom);
        $('#calendarDayMarkCustom').prop({disabled: !custom, required: custom});
    }

    function bindDayMarkEvents() {
        var $modal = $('#calendarDayMarkModal');
        $modal.on('show.bs.modal' + eventNamespace, function (event) {
            var $button = $(event.relatedTarget);
            var date = $button.attr('data-calendar-mark-date');
            if (!date) {
                event.preventDefault();
                return;
            }
            var mark = $button.data('calendar-mark');
            var preset = mark && mark.label !== ':custom' && dayMarkOption(mark.label).length > 0;
            $modal.data('calendar-mark-date', date);
            $('#calendarDayMarkDate').text(date);
            selectDayMarkKind(!mark ? '' : (preset ? mark.label : ':custom'));
            $('#calendarDayMarkCustom').val(mark && !preset ? mark.label : '');
            $('#calendarDayMarkNote').val(mark ? mark.note : '');
            $('#calendarDayMarkDelete').prop('hidden', !mark);
            $('#calendarDayMarkError').prop('hidden', true).empty();
        }).on('hide.bs.modal' + eventNamespace, function (event) {
            if ($modal.data('calendar-mark-pending')) {
                event.preventDefault();
            }
        });
        var $kind = $('#calendarDayMarkKind');
        var $options = $('#calendarDayMarkOptions');
        $kind.on('shown.bs.dropdown' + eventNamespace, function () {
            var $selected = $options.find('.active');
            ($selected.length ? $selected : $options.children().first()).trigger('focus');
        });
        $options.on('click' + eventNamespace, '.dropdown-item', function () {
            selectDayMarkKind(this.getAttribute('data-calendar-mark-value'));
            window.bootstrap.Dropdown.getInstance($kind[0]).hide();
            $kind.trigger('focus');
        });

        function save(remove) {
            if ($modal.data('calendar-mark-pending')) return;
            var $error = $('#calendarDayMarkError').prop('hidden', true).empty();
            var date = $modal.data('calendar-mark-date');
            var kind = $kind.data('calendar-mark-value');
            var label = kind === ':custom' ? String($('#calendarDayMarkCustom').val()).trim() : kind;
            if (!remove && !label) {
                $error.text('マークを入力してください。').prop('hidden', false);
                return;
            }
            var payload = {
                action: 'calendar.day_mark.save',
                mark_date: date,
                mark_label: remove ? '' : label,
                mark_note: remove ? '' : $('#calendarDayMarkNote').val()
            };
            var $controls = $modal.find('button, input, select').filter(':enabled').prop('disabled', true);
            $modal.data('calendar-mark-pending', true);
            calendarRequest(payload).always(function () {
                $controls.prop('disabled', false);
                $modal.removeData('calendar-mark-pending');
            }).done(function (response) {
                if (!response || response.ok !== true || !response.data) {
                    $error.text('日付マークを保存できませんでした。').prop('hidden', false);
                    return;
                }
                var mark = response.data.mark;
                $('.calendar-day-mark[data-calendar-mark-date="' + date + '"]').each(function () {
                    var $button = $(this);
                    var $card = $button.closest('[data-dashboard-widget-type="calendar"]');
                    var data = $card.data('calendar-range-data');
                    var request = $card.data('calendar-range-request');
                    if (request) request.abort();
                    if (mark) {
                        data.day_marks[date] = mark;
                    } else {
                        delete data.day_marks[date];
                    }
                    $card.data('calendar-range-signature', rangeSignature(data));
                    setDayMarkButton($button, mark);
                });
                window.bootstrap.Modal.getInstance($modal[0]).hide();
            }).fail(function (xhr, status) {
                $error.text(apiErrorMessage(xhr, status)).prop('hidden', false);
            });
        }
        $('#calendarDayMarkForm').on('submit' + eventNamespace, function (event) {
            event.preventDefault();
            save(false);
        });
        $('#calendarDayMarkDelete').on('click' + eventNamespace, function () { save(true); });
    }

    function bindCalendarSearch() {
        var $modal = $('#calendarSearchModal');
        if (!$modal[0] || $modal[0].id !== 'calendarSearchModal') return;
        var $form = $('#calendarSearchForm');
        var $mode = $('#calendarSearchMode');
        var $eventQuery = $('#calendarSearchEventQuery');
        var $markQuery = $('#calendarSearchMarkQuery');
        var $status = $('#calendarSearchStatus');
        var $results = $('#calendarSearchResults');
        var $submit = $form.find('button[type="submit"]');
        var $trigger = $();
        var activeRequest = null;

        $('#calendarDayMarkOptions [data-calendar-mark-value]').not('[data-calendar-mark-value=":custom"]').each(function () {
            $('<option>').val(this.getAttribute('data-calendar-mark-value')).appendTo('#calendarSearchMarkNames');
        });

        function isMarkSearch() {
            return $mode.val() === 'marks';
        }

        function prepareFields() {
            var marks = isMarkSearch();
            $('#calendarSearchMarksField').prop('hidden', !marks);
            $('#calendarSearchEventsField').prop('hidden', marks);
            $eventQuery.prop('disabled', marks);
        }

        function clearResults() {
            if (activeRequest) activeRequest.abort();
            $results.empty();
            $status.empty();
        }

        $modal.on('show.bs.modal' + eventNamespace, function (event) {
            $trigger = $(event.relatedTarget);
            if (!$trigger.closest('[data-dashboard-widget-type="calendar"]').length) {
                event.preventDefault();
                return;
            }
            if (!$('#calendarSearchStart').val() || !$('#calendarSearchEnd').val()) {
                var today = utcDateFromIso(localIsoDate(new Date()));
                var start = new Date(today.getTime());
                start.setUTCDate(start.getUTCDate() - 180);
                today.setUTCDate(today.getUTCDate() + 180);
                $('#calendarSearchStart').val(isoFromUtcDate(start));
                $('#calendarSearchEnd').val(isoFromUtcDate(today));
            }
            prepareFields();
            clearResults();
        }).on('hide.bs.modal' + eventNamespace, function () {
            if (activeRequest) activeRequest.abort();
        });
        $mode.on('change' + eventNamespace, function () {
            prepareFields();
            clearResults();
        });

        function renderSearchResult(item, marks) {
            var date = marks ? item.date : item.occurrence_start_date;
            var $button = $('<button>').attr('type', 'button')
                .addClass('calendar-upcoming-item calendar-search-result')
                .data('calendar-search-item', item);
            if (!marks) {
                $button.addClass('calendar-event-color-' + validEventColor(item.color));
            }
            var $date = $('<span>').addClass('calendar-search-result-date').text(date);
            if (!marks && item.occurrence_end_date && item.occurrence_end_date !== date) {
                $date.append($('<small>').addClass('d-block text-body-secondary').text('〜 ' + item.occurrence_end_date));
            }
            $button.append($date);
            var $content = $('<span>').addClass('calendar-search-result-text').appendTo($button);
            var $title = $('<span>').appendTo($content);
            if (marks) {
                $title.append(dayMarkIcon(item.label).addClass('me-1'));
            }
            $title.append($('<span>').text(marks ? item.label : (item.status === 'tentative' ? '【仮予定】' : item.status === 'cancelled' ? '【中止】' : '') + item.title));
            var description = marks ? item.note : [
                eventTimeLabel(item, date) || (item.all_day ? '終日' : ''),
                item.location, item.calendar_source_name
            ].filter(Boolean).join(' ・ ');
            if (description) {
                $('<small>').addClass('d-block text-body-secondary').text(description).appendTo($content);
            }
            return $button;
        }

        $form.on('submit' + eventNamespace, function (event) {
            event.preventDefault();
            if (activeRequest) return;
            var marks = isMarkSearch();
            clearResults();
            $status.text('検索中…');
            $submit.prop('disabled', true);
            activeRequest = calendarRequest({
                action: 'calendar.search',
                search_mode: $mode.val(),
                search_query: (marks ? $markQuery : $eventQuery).val(),
                search_start: $('#calendarSearchStart').val(),
                search_end: $('#calendarSearchEnd').val()
            }).done(function (response) {
                if (!response || response.ok !== true || !response.data) {
                    $status.text('検索できませんでした。');
                    return;
                }
                var data = response.data;
                data.results.forEach(function (item) { $results.append(renderSearchResult(item, marks)); });
                $status.text(data.results.length === 0 ? '一致する結果がありません。'
                    : (data.has_more ? '最新50件を表示しています。必要に応じて期間を絞ってください。' : data.results.length + '件見つかりました。'));
            }).fail(function (xhr, status) {
                if (status !== 'abort') $status.text(apiErrorMessage(xhr, status));
            }).always(function () {
                activeRequest = null;
                $submit.prop('disabled', false);
            });
        });

        $results.on('click' + eventNamespace, '.calendar-search-result', function () {
            var item = $(this).data('calendar-search-item');
            var marks = isMarkSearch();
            var $card = $trigger.closest('[data-dashboard-widget-type="calendar"]');
            $modal.one('hidden.bs.modal', function () {
                if (marks) {
                    loadCalendarView($card, 'day', item.date);
                    return;
                }
                var $entry = calendarItemButton(item, item.occurrence_start_date).prop('hidden', true).appendTo($card);
                // Use the real click path so the existing occurrence, location,
                // source and read-only detail handlers prepare the same fields.
                $entry[0].click();
                $entry.remove();
                var $detail = $(item.external_read_only ? '#calendarIcsEventDetails' : '#changeCalendarEvent');
                $detail.one('hidden.bs.modal', function () { $trigger.trigger('focus'); });
            });
            window.bootstrap.Modal.getInstance($modal[0]).hide();
        });
    }

    function renderMonthCalendar($card, data) {
        var year = Number(data.year || 0);
        var month = Number(data.month || 0);
        if (!year || !month) {
            return;
        }

        var holidays = data.holidays && typeof data.holidays === 'object' && !Array.isArray(data.holidays) ? data.holidays : {};
        var monthLayout = window.iGuguruCalendarMonthLayout;
        var itemsByDate = {};
        if (monthLayout && typeof monthLayout.place === 'function') {
            itemsByDate = monthLayout.place(data);
        } else {
            (Array.isArray(data.events) ? data.events : []).forEach(function (event) {
                var start = String(event.occurrence_start_date || event.start_date || '');
                var end = String(event.occurrence_end_date || event.end_date || '');
                var visibleStart = start < data.month_start ? data.month_start : start;
                var visibleEnd = end > data.month_end ? data.month_end : end;
                eachIsoDate(visibleStart, visibleEnd, function (date) {
                    addItemToDate(itemsByDate, date, $.extend({'kind': 'event'}, event));
                });
            });
            (Array.isArray(data.cancelled_occurrences) ? data.cancelled_occurrences : []).forEach(function (event) {
                var date = String(event.original_occurrence_start_date || '');
                if (date >= data.month_start && date <= data.month_end) {
                    addItemToDate(itemsByDate, date, $.extend({'kind': 'event', 'exception_kind': 'cancelled'}, event));
                }
            });
            (Array.isArray(data.tasks) ? data.tasks : []).forEach(function (task) {
                addItemToDate(itemsByDate, String(task.due_date || ''), $.extend({'kind': 'task'}, task));
            });
        }

        var firstDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
        var dayCount = new Date(Date.UTC(year, month, 0)).getUTCDate();
        var cellCount = Math.ceil((firstDay + dayCount) / 7) * 7;
        var today = localIsoDate(new Date());
        var showDayMarks = Boolean(data.day_marks && $('#calendarDayMarkModal').length);
        var $days = $card.find('.calendar-days')
            .removeClass('calendar-day-view calendar-week-view')
            .addClass('calendar-month-view')
            .toggleClass('calendar-day-marks-ready', showDayMarks)
            .empty()
            .attr('role', 'grid')
            .attr('aria-label', '月間Calendar')
            .attr('aria-busy', 'false')
            .toggleClass('calendar-month-layout-ready', Boolean(monthLayout && typeof monthLayout.place === 'function'));
        for (var cell = 0; cell < cellCount; cell += 1) {
            var cellDate = new Date(Date.UTC(year, month - 1, 1 - firstDay + cell));
            var cellMonth = cellDate.getUTCMonth() + 1;
            var dayNumber = cellDate.getUTCDate();
            var outsideMonth = cellDate.getUTCFullYear() !== year || cellMonth !== month;
            var date = cellDate.getUTCFullYear() + '-' + pad(cellMonth) + '-' + pad(dayNumber);
            var supportedDate = date >= '2000-01-01' && date <= '2100-12-31';
            var holidayName = typeof holidays[date] === 'string' ? String(holidays[date]).trim() : '';
            var $day = $('<div>')
                .addClass('calendar-day')
                .toggleClass('calendar-day-outside-month', outsideMonth)
                .toggleClass('calendar-day-today', date === today)
                .toggleClass('calendar-day-holiday', holidayName !== '')
                .attr('role', 'gridcell')
                .attr('data-calendar-date', date);
            if (holidayName !== '') {
                $day.attr('data-calendar-holiday', holidayName).attr('title', holidayName);
            }
            var $dateButton = $('<button>')
                .attr('type', 'button')
                .addClass('calendar-day-number calendar-day-add-trigger')
                .attr('data-calendar-date', date)
                .attr('aria-label', supportedDate
                    ? (holidayName !== '' ? date + ' ' + holidayName + '。予定を追加' : date + 'に予定を追加')
                    : date + 'は対応範囲外です')
                .attr('title', holidayName !== '' ? holidayName : null)
                .text(String(dayNumber));
            if (supportedDate) {
                $dateButton.attr('data-bs-toggle', 'modal').attr('data-bs-target', '#registerCalendarEvent');
            } else {
                $dateButton.prop('disabled', true).removeClass('calendar-day-add-trigger');
            }
            $day.append($dateButton);
            if (supportedDate && showDayMarks) {
                var $markButton = $('<button>').attr({
                    type: 'button',
                    'data-calendar-mark-date': date,
                    'data-bs-toggle': 'modal',
                    'data-bs-target': '#calendarDayMarkModal'
                }).addClass('calendar-day-mark').appendTo($day);
                setDayMarkButton($markButton, data.day_marks[date] || null);
            }
            var $entries = $('<div>').addClass('calendar-day-entries');
            (itemsByDate[date] || []).forEach(function (item) {
                $entries.append(calendarItemElement(item, date));
            });
            $day.append($entries);
            $days.append($day);
        }
    }

    function dayItemCopy(item) {
        return $.extend({}, item, {
            _calendar_lane: null,
            _calendar_is_multiday: false,
            _calendar_span_position: 'single',
            _calendar_span_label_visible: true,
            _calendar_span_continues_before: false,
            _calendar_span_continues_after: false
        });
    }

    function appendDayEntry($target, item, date, extraClass) {
        var $entry = calendarItemButton(dayItemCopy(item), date);
        var start = String(item && (item.occurrence_start_date || item.start_date) || '');
        var end = String(item && (item.occurrence_end_date || item.end_date) || '');
        if (extraClass) {
            $entry.addClass(extraClass);
        }
        if (item && item.kind !== 'task' && start !== '' && end !== '' && start !== end) {
            $entry.attr('aria-label', String(item.title || '') + '、' + start + 'から' + end + 'までの複数日予定');
        }
        $target.append($entry);
        return $entry;
    }

    function renderDayCalendar($card, data) {
        var views = calendarViewModule();
        var date = String(data.range_start || data.anchor_date || '');
        var layout = views ? views.dayLayout(data, date) : {all_day: [], timed: []};
        var holidays = data.holidays && typeof data.holidays === 'object' ? data.holidays : {};
        var holidayName = typeof holidays[date] === 'string' ? String(holidays[date]).trim() : '';
        var today = localIsoDate(new Date());
        var $days = $card.find('.calendar-days')
            .removeClass('calendar-month-view calendar-week-view calendar-month-layout-ready')
            .addClass('calendar-day-view')
            .empty()
            .attr('role', 'group')
            .attr('aria-label', '日間Calendar ' + date)
            .attr('aria-busy', 'false');
        var $day = $('<section>')
            .addClass('calendar-day calendar-day-detail')
            .toggleClass('calendar-day-today', date === today)
            .toggleClass('calendar-day-holiday', holidayName !== '')
            .attr('data-calendar-date', date);
        if (date === today) {
            $day.attr('aria-current', 'date');
        }
        var $heading = $('<div>').addClass('calendar-day-detail-heading');
        $('<strong>')
            .text(views ? views.japaneseDate(date, true) : date)
            .appendTo($heading);
        if (holidayName !== '') {
            $('<span>').addClass('calendar-view-holiday').text(holidayName).appendTo($heading);
        }
        var mark = data.day_marks && data.day_marks[date];
        if (mark) {
            $('<span>').addClass('badge text-bg-light text-wrap')
                .attr('title', mark.note || mark.label).append(dayMarkIcon(mark.label).addClass('me-1'))
                .append($('<span>').text(mark.label)).appendTo($heading);
        }
        $('<button>')
            .attr('type', 'button')
            .addClass('btn btn-sm btn-outline-primary calendar-day-add-trigger')
            .attr('data-calendar-date', date)
            .attr('data-bs-toggle', 'modal')
            .attr('data-bs-target', '#registerCalendarEvent')
            .attr('aria-label', date + 'に予定を追加')
            .text('予定を追加')
            .appendTo($heading);
        $day.append($heading);

        var $allDay = $('<section>').addClass('calendar-day-all-day').attr('aria-label', '終日・複数日');
        $('<strong>').addClass('calendar-view-section-label').text('終日・複数日').appendTo($allDay);
        var $allDayEntries = $('<div>').addClass('calendar-day-all-day-entries').appendTo($allDay);
        if (layout.all_day.length === 0) {
            $('<span>').addClass('calendar-view-empty text-muted').text('予定はありません').appendTo($allDayEntries);
        } else {
            layout.all_day.forEach(function (item) {
                appendDayEntry($allDayEntries, item, date, 'calendar-day-list-entry');
            });
        }
        $day.append($allDay);

        var $timelineSection = $('<section>').addClass('calendar-day-time-section').attr('aria-label', '時間指定の予定');
        $('<strong>').addClass('calendar-view-section-label').text('時間指定').appendTo($timelineSection);
        var $scroll = $('<div>').addClass('calendar-day-timeline-scroll').appendTo($timelineSection);
        var $timeline = $('<div>').addClass('calendar-day-timeline').appendTo($scroll);
        for (var hour = 0; hour < 24; hour += 1) {
            var hourText = pad(hour) + ':00';
            $('<div>')
                .addClass('calendar-time-row')
                .attr('data-calendar-hour', String(hour))
                .append($('<span>').addClass('calendar-time-label').text(hourText))
                .appendTo($timeline);
        }
        var $eventsLayer = $('<div>').addClass('calendar-timeline-events').appendTo($timeline);
        layout.timed.forEach(function (item) {
            var heightMinutes = Math.max(30, item.layout_end_minute - item.start_minute);
            var $entry = appendDayEntry($eventsLayer, item, date, 'calendar-timeline-entry');
            var timeState = item.open_ended ? '開始のみ' : (item.zero_duration ? '同時刻' : '');
            $entry
                .toggleClass('calendar-timeline-entry-open-ended', item.open_ended === true)
                .toggleClass('calendar-timeline-entry-zero-duration', item.zero_duration === true)
                .attr('style', '--calendar-entry-top:' + Math.round(item.start_minute * 0.8) + 'px'
                    + ';--calendar-entry-height:' + Math.max(24, Math.round(heightMinutes * 0.8)) + 'px'
                    + ';--calendar-entry-left:' + ((item.column / item.columns) * 100).toFixed(4) + '%'
                    + ';--calendar-entry-width:' + (100 / item.columns).toFixed(4) + '%;');
            if (timeState !== '') {
                $('<span>').addClass('calendar-timeline-state').text(timeState).appendTo($entry);
            }
        });
        if (layout.timed.length === 0) {
            $('<span>').addClass('calendar-timeline-empty text-muted').text('時間指定の予定はありません').appendTo($eventsLayer);
        }
        $day.append($timelineSection);
        $days.append($day);
    }

    function renderWeekCalendar($card, data) {
        var views = calendarViewModule();
        var monthLayout = window.iGuguruCalendarMonthLayout;
        var holidays = data.holidays && typeof data.holidays === 'object' ? data.holidays : {};
        var today = localIsoDate(new Date());
        var itemsByDate = monthLayout && typeof monthLayout.place === 'function'
            ? monthLayout.place(data)
            : {};
        var $days = $card.find('.calendar-days')
            .removeClass('calendar-month-view calendar-day-view')
            .addClass('calendar-week-view calendar-month-layout-ready')
            .empty()
            .attr('role', 'grid')
            .attr('aria-label', '週間Calendar')
            .attr('aria-busy', 'false');
        (views ? views.dates(data.range_start, data.range_end) : []).forEach(function (date) {
            var holidayName = typeof holidays[date] === 'string' ? String(holidays[date]).trim() : '';
            var $day = $('<section>')
                .addClass('calendar-day calendar-week-day')
                .toggleClass('calendar-day-today', date === today)
                .toggleClass('calendar-day-holiday', holidayName !== '')
                .attr('role', 'gridcell')
                .attr('data-calendar-date', date);
            if (date === today) {
                $day.attr('aria-current', 'date');
            }
            var $heading = $('<div>').addClass('calendar-week-day-heading');
            $('<button>')
                .attr('type', 'button')
                .addClass('calendar-week-day-number calendar-day-add-trigger')
                .attr('data-calendar-date', date)
                .attr('data-bs-toggle', 'modal')
                .attr('data-bs-target', '#registerCalendarEvent')
                .attr('aria-label', date + 'に予定を追加')
                .text(views.japaneseDate(date, false))
                .appendTo($heading);
            if (holidayName !== '') {
                $('<span>').addClass('calendar-view-holiday').text(holidayName).appendTo($heading);
            }
            $day.append($heading);
            var $entries = $('<div>').addClass('calendar-day-entries');
            (itemsByDate[date] || []).forEach(function (item) {
                $entries.append(calendarItemElement(item, date));
            });
            if ((itemsByDate[date] || []).length === 0) {
                $('<span>').addClass('calendar-view-empty text-muted').text('予定なし').appendTo($entries);
            }
            $day.append($entries);
            $days.append($day);
        });
    }

    function renderCalendar($card, data) {
        var sourceModule = window.iGuguruCalendarSources;
        var displayData = sourceModule && typeof sourceModule.filterCardData === 'function'
            ? sourceModule.filterCardData($card, data)
            : data;
        var mode = String(displayData.view_mode || 'month');
        updateCalendarChrome($card, displayData);
        if (mode === 'day' && calendarViewModule()) {
            renderDayCalendar($card, displayData);
        } else if (mode === 'week' && calendarViewModule()) {
            renderWeekCalendar($card, displayData);
        } else {
            renderMonthCalendar($card, displayData);
        }
        $card
            .data('calendar-range-events', Array.isArray(displayData.events) ? displayData.events : [])
            .data('calendar-range-data', data)
            .attr('data-calendar-range-ready', '1')
            .attr('data-calendar-recurrence-ready', '1')
            .attr('data-calendar-event-meta-ready', '1');
        $card.trigger('calendar:rangeLoaded', [data, displayData]);
    }

    function refreshVisibleCalendars() {
        $('[data-dashboard-widget-type="calendar"]').each(function () {
            var $card = $(this);
            loadCalendarView($card, calendarViewMode($card), calendarSelectedDate($card), true);
        });
    }

    function requestHolidayRefresh() {
        if (holidayRefreshRequested) {
            return;
        }
        holidayRefreshRequested = true;
        apiRequest('calendar.holiday.refresh', {}, 6500)
            .done(function (response) {
                var data = response && response.ok === true && response.data ? response.data : null;
                if (!data || (data.refreshed !== true && Number(data.count || 0) <= 0)) {
                    return;
                }
                $('[data-dashboard-widget-type="calendar"]').each(function () {
                    var $calendar = $(this);
                    loadCalendarView($calendar, calendarViewMode($calendar), calendarSelectedDate($calendar), true);
                });
            });
    }

    function calendarBusy() {
        return dragging || $('.modal.show, .modal.showing, .calendar-event-dragging, .calendar-drag-drop-target, .widget-dragging').length > 0;
    }

    function rangeSignature(data) {
        function stable(value) {
            if (Array.isArray(value)) return value.map(stable);
            if (value && typeof value === 'object') {
                var result = {};
                Object.keys(value).sort().forEach(function (key) { result[key] = stable(value[key]); });
                return result;
            }
            return value;
        }
        return JSON.stringify(stable({events:data.events || [], sources:data.sources || [], tasks:data.tasks || [], holidays:data.holidays || {}, marks:data.day_marks || null, cancelled:data.cancelled_occurrences || [], start:data.range_start, end:data.range_end}));
    }

    function refreshCalendarsQuietly(manualCard) {
        if (document.hidden || calendarBusy()) return;
        var $cards = manualCard || $('[data-dashboard-widget-type="calendar"]:visible');
        $cards.each(function () {
            var $card = $(this);
            if ($card.data('calendar-range-request') || $card.attr('data-calendar-range-ready') !== '1') return;
            if (!manualCard && !$card.data('calendar-refresh-deferred') && Date.now() - Number($card.data('calendar-last-check') || 0) < 10000) return;
            $card.removeData('calendar-refresh-deferred');
            loadCalendarView($card, calendarViewMode($card), calendarSelectedDate($card), true, manualCard ? 'manual' : 'auto');
        });
    }

    function scheduleRefresh() {
        window.clearTimeout(refreshTimer);
        refreshTimer = null;
        if (!document.hidden) refreshTimer = window.setTimeout(function () { refreshCalendarsQuietly(); scheduleRefresh(); }, 180000);
    }

    function loadCalendarView($card, modeValue, anchorValue, skipHolidayRefresh, refreshKind) {
        var widgetId = String($card.attr('data-dashboard-widget-id') || '');
        var views = calendarViewModule();
        var mode = views ? views.validMode(modeValue) : 'month';
        var anchor = /^\d{4}-\d{2}-\d{2}$/.test(String(anchorValue || ''))
            ? String(anchorValue)
            : localIsoDate(new Date());
        var period = views ? views.period(mode, anchor) : null;
        if (!period) {
            var fallback = utcDateFromIso(anchor);
            if (fallback) {
                period = {
                    mode: 'month',
                    anchor: anchor,
                    start: fallback.getUTCFullYear() + '-' + pad(fallback.getUTCMonth() + 1) + '-01',
                    end: fallback.getUTCFullYear() + '-' + pad(fallback.getUTCMonth() + 1) + '-'
                        + pad(new Date(Date.UTC(fallback.getUTCFullYear(), fallback.getUTCMonth() + 1, 0)).getUTCDate())
                };
            }
        }
        if (!/^\d+$/.test(widgetId) || !period || period.start < '2000-01-01' || period.end > '2100-12-31') {
            return;
        }
        var quiet = !!refreshKind;
        if (quiet && (calendarBusy() || $card.data('calendar-range-request'))) return;
        var $days = $card.find('.calendar-days');
        var requestSequence = Number($card.data('calendar-range-request-sequence') || 0) + 1;
        var previousRequest = $card.data('calendar-range-request');
        if (previousRequest && typeof previousRequest.abort === 'function') {
            previousRequest.abort();
        }
        $card
            .data('calendar-range-request-sequence', requestSequence)
            .attr('data-calendar-range-ready', '0')
            .attr('data-calendar-view', period.mode)
            .attr('data-calendar-selected-date', period.anchor);
        if (quiet) {
            $card.attr('data-calendar-range-ready', '1');
            $card.find('.calendar-refresh').prop('disabled', true).attr('aria-busy', 'true');
        } else {
            $days.attr('aria-busy', 'true').empty();
            var $loading = $('<div>').addClass('calendar-loading').attr('role', 'status').appendTo($days);
            appendLoadingText($loading, 'Calendarを読み込んでいます');
        }
        $card.data('calendar-last-check', Date.now());
        var activeRequest = calendarRequest({
            action: 'calendar.range.list',
            widget_id: widgetId,
            calendar_range_start: period.start,
            calendar_range_end: period.end
        });
        $card.data('calendar-range-request', activeRequest);
        activeRequest
            .done(function (response) {
                if (!$card[0].isConnected || Number($card.data('calendar-range-request-sequence') || 0) !== requestSequence) {
                    return;
                }
                if (quiet && calendarBusy()) { $card.data('calendar-refresh-deferred', true); return; }
                var data = apiResponseData(response);
                if (data !== null) {
                    var signature = rangeSignature(data);
                    if (quiet && signature === $card.data('calendar-range-signature')) {
                        if (refreshKind === 'manual') showNotice('カレンダーは最新です', 'info', 2500);
                        return;
                    }
                    var anchorDate = utcDateFromIso(period.anchor);
                    renderCalendar($card, $.extend({}, data, {
                        view_mode: period.mode,
                        anchor_date: period.anchor,
                        year: anchorDate ? anchorDate.getUTCFullYear() : 0,
                        month: anchorDate ? anchorDate.getUTCMonth() + 1 : 0,
                        month_start: period.start,
                        month_end: period.end
                    }));
                    $card.data('calendar-range-signature', signature);
                    if (quiet && refreshKind === 'manual') showNotice('カレンダーを更新しました', 'success', 2500);
                    if (skipHolidayRefresh !== true && data.holiday_refresh_due === true) {
                        requestHolidayRefresh();
                    }
                } else {
                    if (quiet) { if (refreshKind === 'manual') showNotice('カレンダーを更新できませんでした。現在の表示を保持します', 'danger'); return; }
                    $days.attr('aria-busy', 'false').empty().append($('<div>').addClass('calendar-error').attr('role', 'alert').text('Calendarを読み込めませんでした'));
                }
            })
            .fail(function (xhr, textStatus) {
                if (textStatus === 'abort' || Number($card.data('calendar-range-request-sequence') || 0) !== requestSequence) {
                    return;
                }
                if (quiet) { if (refreshKind === 'manual') showNotice('カレンダーを更新できませんでした。現在の表示を保持します', 'danger'); return; }
                $days.attr('aria-busy', 'false').empty().append($('<div>').addClass('calendar-error').attr('role', 'alert').text(apiErrorMessage(xhr, textStatus)));
            })
            .always(function () {
                if (Number($card.data('calendar-range-request-sequence') || 0) === requestSequence) {
                    $card.removeData('calendar-range-request');
                    $card.find('.calendar-refresh').prop('disabled', false).removeAttr('aria-busy');
                }
            });
    }

    function loadCalendar($card, year, month, skipHolidayRefresh) {
        var validYear = Number(year || 0);
        var validMonth = Number(month || 0);
        if (validYear < 2000 || validYear > 2100 || validMonth < 1 || validMonth > 12) {
            return;
        }
        loadCalendarView($card, 'month', validYear + '-' + pad(validMonth) + '-01', skipHolidayRefresh);
    }

    function moveCalendarMonth($card, offset) {
        var views = calendarViewModule();
        var mode = calendarViewMode($card);
        var anchor = calendarSelectedDate($card);
        var target = views ? views.move(mode, anchor, offset) : '';
        if (!views) {
            var year = Number($card.attr('data-calendar-year') || new Date().getFullYear());
            var month = Number($card.attr('data-calendar-month') || (new Date().getMonth() + 1));
            var fallbackTarget = new Date(year, month - 1 + offset, 1);
            target = localIsoDate(fallbackTarget);
        }
        if (target !== '') {
            loadCalendarView($card, mode, target);
        }
    }

    function initCalendars() {
        var today = localIsoDate(new Date());
        if (typeof window.ResizeObserver === 'function') {
            calendarResizeObserver = new window.ResizeObserver(function (entries) {
                entries.forEach(function (entry) {
                    updateCompactCalendar($(entry.target));
                });
            });
        }
        $('[data-dashboard-widget-type="calendar"]').each(function () {
            var $card = $(this);
            observeCalendar($card);
            loadCalendarView($card, 'month', today);
        });
    }

    function bindEvents() {
        $(document)
            .off('submit' + eventNamespace, '#registerCalendarWidgetForm')
            .on('submit' + eventNamespace, '#registerCalendarWidgetForm', function (event) {
                event.preventDefault();
                addCalendarWidget($(this));
            })
            .off('click' + eventNamespace, '.calendar-widget-edit-trigger')
            .on('click' + eventNamespace, '.calendar-widget-edit-trigger', function () {
                editCalendarWidget($(this));
            })
            .off('submit' + eventNamespace, '#changeCalendarWidgetForm')
            .on('submit' + eventNamespace, '#changeCalendarWidgetForm', function (event) {
                event.preventDefault();
                changeCalendarWidget($(this));
            })
            .off('click' + eventNamespace, '.delete_calendar_widget')
            .on('click' + eventNamespace, '.delete_calendar_widget', function () {
                deleteCalendarWidget($(this));
            })
            .off('click' + eventNamespace, '.calendar-event-add-trigger, .calendar-day-add-trigger')
            .on('click' + eventNamespace, '.calendar-event-add-trigger, .calendar-day-add-trigger', function () {
                var $trigger = $(this);
                var $card = $trigger.closest('[data-dashboard-widget-type="calendar"]');
                var selectedDate = String($trigger.attr('data-calendar-date') || '');
                if (/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
                    $card.attr('data-calendar-selected-date', selectedDate);
                }
                prepareCalendarEventAdd($trigger);
            })
            .off('submit' + eventNamespace, '#registerCalendarEventForm')
            .on('submit' + eventNamespace, '#registerCalendarEventForm', function (event) {
                event.preventDefault();
                addCalendarEvent($(this));
            })
            .off('click' + eventNamespace, '.calendar-event-edit-trigger')
            .on('click' + eventNamespace, '.calendar-event-edit-trigger', function () {
                editCalendarEvent($(this));
            })
            .off('click' + eventNamespace, '.calendar-ics-event-entry')
            .on('click' + eventNamespace, '.calendar-ics-event-entry', function () {
                var modal = document.getElementById('calendarIcsEventDetails');
                if (!modal || !window.bootstrap || !window.bootstrap.Modal) return;
                var get = function (name) { return String(this.getAttribute(name) || ''); }.bind(this);
                var title = get('data-ics-title');
                var start = get('data-ics-start-date');
                var end = get('data-ics-end-date');
                var allDay = get('data-ics-all-day') === '1';
                var time = allDay ? '終日' : get('data-ics-start-time')
                    + (get('data-ics-end-time') ? ' 〜 ' + get('data-ics-end-time') : '');
                var when = start + (end && end !== start ? ' 〜 ' + end : '') + '　' + time;
                $(modal).find('.calendar-ics-detail-title').text(title || '（無題）');
                $(modal).find('.calendar-ics-detail-source').text(get('data-calendar-source-name'));
                $(modal).find('.calendar-ics-detail-when').text(when);
                $(modal).find('.calendar-ics-detail-location').text(get('data-ics-location') || '—');
                $(modal).find('.calendar-ics-detail-description').text(get('data-ics-note') || '—');
                var url = get('data-ics-url');
                var $link = $(modal).find('.calendar-ics-detail-url');
                if (/^https:\/\/[^/\s?#]+/i.test(url) && !/[\u0000-\u0020]/.test(url)) {
                    $link.attr('href', url).prop('hidden', false);
                } else {
                    $link.removeAttr('href').prop('hidden', true);
                }
                window.bootstrap.Modal.getOrCreateInstance(modal).show();
            })
            .off('submit' + eventNamespace, '#changeCalendarEventForm')
            .on('submit' + eventNamespace, '#changeCalendarEventForm', function (event) {
                event.preventDefault();
                changeCalendarEvent($(this));
            })
            .off('click' + eventNamespace, '.delete_calendar_event')
            .on('click' + eventNamespace, '.delete_calendar_event', function () {
                deleteCalendarEvent($(this));
            })
            .off('click' + eventNamespace, '.calendar-prev-month')
            .on('click' + eventNamespace, '.calendar-prev-month', function () {
                moveCalendarMonth($(this).closest('[data-dashboard-widget-type="calendar"]'), -1);
            })
            .off('click' + eventNamespace, '.calendar-next-month')
            .on('click' + eventNamespace, '.calendar-next-month', function () {
                moveCalendarMonth($(this).closest('[data-dashboard-widget-type="calendar"]'), 1);
            })
            .off('click' + eventNamespace, '.calendar-refresh')
            .on('click' + eventNamespace, '.calendar-refresh', function () {
                var $button = $(this);
                var $card = $button.closest('[data-dashboard-widget-type="calendar"]');
                var ics = window.iGuguruCalendarIcs;
                if (!ics || typeof ics.syncDue !== 'function') {
                    refreshCalendarsQuietly($card);
                    return;
                }
                // A user-initiated Calendar refresh also checks Google/Outlook ICS.
                // Keep remote HTTP off the normal range endpoint and never block
                // existing Calendar data if an external subscription fails.
                $button.prop('disabled', true).attr('aria-busy', 'true');
                ics.syncDue(true).always(function () {
                    $button.prop('disabled', false).removeAttr('aria-busy');
                    refreshCalendarsQuietly($card);
                });
            })
            .off('click' + eventNamespace, '.calendar-today')
            .on('click' + eventNamespace, '.calendar-today', function () {
                var $card = $(this).closest('[data-dashboard-widget-type="calendar"]');
                loadCalendarView($card, calendarViewMode($card), localIsoDate(new Date()));
            })
            .off('calendar:sourceFilterChanged' + eventNamespace, '[data-dashboard-widget-type="calendar"]')
            .on('calendar:sourceFilterChanged' + eventNamespace, '[data-dashboard-widget-type="calendar"]', function () {
                var $card = $(this);
                var data = $card.data('calendar-range-data');
                if (data && typeof data === 'object') {
                    renderCalendar($card, data);
                }
            })
            .off('click' + eventNamespace, '.calendar-view-mode')
            .on('click' + eventNamespace, '.calendar-view-mode', function () {
                var $button = $(this);
                var $card = $button.closest('[data-dashboard-widget-type="calendar"]');
                loadCalendarView(
                    $card,
                    String($button.attr('data-calendar-view-mode') || 'month'),
                    calendarSelectedDate($card)
                );
            })
            .off('calendar:occurrenceChanged' + eventNamespace)
            .on('calendar:occurrenceChanged' + eventNamespace, refreshVisibleCalendars)
            .off('calendar:icsCacheChanged' + eventNamespace)
            .on('calendar:icsCacheChanged' + eventNamespace, function () {
                // Data arrives asynchronously. Defer visual refresh while a modal
                // is open; the existing hidden.bs.modal handler picks it up.
                if (document.hidden || calendarBusy()) {
                    $('[data-dashboard-widget-type="calendar"]').data('calendar-refresh-deferred', true);
                    return;
                }
                refreshVisibleCalendars();
            });
    }

    function init() {
        bindEvents();
        bindDayMarkEvents();
        bindCalendarSearch();
        initCalendars();
        $(document).off('visibilitychange' + eventNamespace).on('visibilitychange' + eventNamespace, function () { if (!document.hidden) refreshCalendarsQuietly(); scheduleRefresh(); });
        $(window).off('focus' + eventNamespace).on('focus' + eventNamespace, function () { refreshCalendarsQuietly(); });
        $(document).off('dragstart' + eventNamespace + ' dragend' + eventNamespace + ' drop' + eventNamespace).on('dragstart' + eventNamespace, function () { dragging = true; }).on('dragend' + eventNamespace + ' drop' + eventNamespace, function () { dragging = false; if ($('[data-dashboard-widget-type="calendar"]').filter(function () { return $(this).data('calendar-refresh-deferred'); }).length) refreshCalendarsQuietly(); });
        $(document).off('hidden.bs.modal' + eventNamespace).on('hidden.bs.modal' + eventNamespace, function () { if ($('[data-dashboard-widget-type="calendar"]').filter(function () { return $(this).data('calendar-refresh-deferred'); }).length) refreshCalendarsQuietly(); });
        $(window).off('pagehide' + eventNamespace + ' pageshow' + eventNamespace).on('pagehide' + eventNamespace, function () { window.clearTimeout(refreshTimer); }).on('pageshow' + eventNamespace, scheduleRefresh);
        scheduleRefresh();
    }

    // Voice only reuses the authenticated range endpoint; no view change or holiday refresh.
    window.IGuguruVoiceCalendarRead=Object.freeze({
        async read(card,start,end,signal){
            if(!card?.isConnected||(document.hidden&&!window.IGuguruVoiceStandby?.allows?.(signal))||card.dataset.dashboardWidgetType!=='calendar'||!/^\d+$/.test(card.dataset.dashboardWidgetId)||
                !/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end))return null;
            const $card=$(card),module=window.iGuguruCalendarSources;
            if(typeof module?.filterCardData!=='function')return null;
            const response=await calendarRequest({action:'calendar.range.list',widget_id:card.dataset.dashboardWidgetId,calendar_range_start:start,calendar_range_end:end});
            if(!card.isConnected||(document.hidden&&!window.IGuguruVoiceStandby?.allows?.(signal))||response?.ok!==true||!Array.isArray(response.data?.events)||!Array.isArray(response.data?.sources))return null;
            const visible=module.filterCardData($card,response.data);
            if(!Array.isArray(visible?.events)||visible.events.length>10000)return null;
            // Keep the original range and freshness signature intact for the visual calendar.
            const events=visible.events.filter(event=>event?.status!=='cancelled'
                &&event?.exception_kind!=='cancelled'&&event?.is_cancelled!==true)
                .map(event=>event?.status==='tentative'&&typeof event.title==='string'&&event.title.trim()
                    ? {...event,title:'【仮予定】'+event.title} : event);
            return {data:{...visible,events},raw:response.data,signature:JSON.stringify(visible.events),revision:$card.data('calendar-range-signature')};
        },
        isCurrent(card,snapshot,signal){
            if(!card?.isConnected||(document.hidden&&!window.IGuguruVoiceStandby?.allows?.(signal))||!snapshot||typeof window.iGuguruCalendarSources?.filterCardData!=='function')return false;
            const $card=$(card);
            return $card.data('calendar-range-signature')===snapshot.revision&&JSON.stringify(window.iGuguruCalendarSources.filterCardData($card,snapshot.raw).events)===snapshot.signature;
        }
    });
    $(init);
})(jQuery, window, document);
