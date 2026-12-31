/* V1.15-D: small shared UI helpers for independent Information Widgets. */
(function ($, window, document) {
    'use strict';

    if (window.iGuguruInformationWidgetCommon) { return; }

    function csrfToken() {
        return $('meta[name="csrf-token"]').attr('content') || '';
    }

    function apiRequest(action, data, timeout) {
        return $.ajax({
            url: './api_v1.php',
            method: 'POST',
            cache: false,
            dataType: 'json',
            timeout: timeout || 7000,
            data: $.extend({}, data || {}, {action: action, csrf_token: csrfToken()})
        });
    }

    function initialWidgetList(location) {
        var core = window.IGuguruDashboardCore;
        return core && typeof core.initialWidgetList === 'function'
            ? core.initialWidgetList(location)
            : apiRequest('widget.list', {widget_location: String(location)}, 5000);
    }

    function responseData(data) {
        return data && data.ok === true && data.data ? data.data : null;
    }

    function showNotice(message, type) {
        var $notice = $('#app-notice');
        if ($notice.length === 0) { return; }
        var cls = type === 'success' ? 'alert-success' : (type === 'info' ? 'alert-info' : 'alert-danger');
        $notice.removeClass('alert-success alert-info alert-danger').addClass(cls).prop('hidden', false)
            .text(String(message || '処理を完了出来ませんでした'));
    }

    function errorMessage(xhr, status) {
        if (status === 'timeout') { return '通信がタイムアウトしました'; }
        if (xhr && xhr.responseJSON && xhr.responseJSON.error && xhr.responseJSON.error.message) {
            return String(xhr.responseJSON.error.message);
        }
        return '通信に失敗しました';
    }

    function currentLocation() {
        var value = $('#main-content').attr('data-dashboard-current-tab');
        return /^[0-3]$/.test(String(value || '')) ? Number(value) : null;
    }

    function requestStart($button) {
        if ($button.data('request-pending') === true) { return false; }
        $button.data('request-pending', true).prop('disabled', true);
        return true;
    }

    function requestEnd($button) {
        $button.data('request-pending', false).prop('disabled', false);
    }

    function submitReload($form, action, data, timeout) {
        var $button = $form.find('button[type="submit"]');
        if (!requestStart($button)) { return; }
        apiRequest(action, data, timeout || 8000)
            .done(function (response) {
                if (responseData(response)) { window.location.reload(); }
                else {
                    showNotice(response && response.error && response.error.message
                        ? response.error.message : '処理を完了出来ませんでした', 'danger');
                }
            })
            .fail(function (xhr, status) { showNotice(errorMessage(xhr, status), 'danger'); })
            .always(function () { requestEnd($button); });
    }

    function widthClass(width) {
        if (Number(width) === 2) { return 'col-12 col-md-12 col-lg-6'; }
        if (Number(width) === 3) { return 'col-12 col-lg-9'; }
        if (Number(width) === 4) { return 'col-12'; }
        return 'col-12 col-md-6 col-lg-3';
    }

    function dashboardGrid(location) {
        var selector = '#main-content > .feed-grid[data-dashboard-widget-location="' + String(location) + '"]';
        var $grid = $(selector).first();
        if ($grid.length > 0) { return $grid; }
        $grid = $('<div>').addClass('row content-grid feed-grid dashboard-grid')
            .attr({'data-dashboard-widget-location': String(location), 'aria-busy': 'false'});
        var $empty = $('#main-content > .empty-state').first();
        if ($empty.length > 0) { $grid.insertBefore($empty); }
        else { $('#main-content').append($grid); }
        return $grid;
    }

    function insertCard($card) {
        var order = Number($card.attr('data-dashboard-widget-sort-order') || 0);
        var location = Number($card.attr('data-dashboard-widget-location'));
        var $grid = dashboardGrid(location);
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

    function widgetConfig(widget) {
        if (widget && widget.widget_config && typeof widget.widget_config === 'object') { return widget.widget_config; }
        if (widget && widget.widget_config_data && typeof widget.widget_config_data === 'object') { return widget.widget_config_data; }
        return {};
    }

    function formatTimestamp(value, includeDate) {
        var text = String(value || '');
        var localMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/);
        if (localMatch) {
            return (includeDate === false ? '' : Number(localMatch[2]) + '/' + Number(localMatch[3]) + ' ')
                + localMatch[4] + ':' + localMatch[5];
        }
        var date = new Date(text);
        if (isNaN(date.getTime())) { return '—'; }
        try {
            var options = includeDate === false
                ? {hour: '2-digit', minute: '2-digit'}
                : {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'};
            return new Intl.DateTimeFormat('ja-JP', options).format(date);
        } catch (e) {
            return text;
        }
    }

    function setState($card, bodySelector, message, loading) {
        var $body = $card.find(bodySelector).first();
        $card.attr('aria-busy', loading ? 'true' : 'false');
        $body.empty();
        var $state = $('<div>').addClass('information-widget-state text-muted');
        if (loading) {
            $state.append($('<i>').addClass('fas fa-spinner fa-spin me-1').attr('aria-hidden', 'true'));
        }
        $state.append(document.createTextNode(String(message || '')));
        $body.append($state);
    }

    function appendStale($body, message) {
        $body.append($('<div>').addClass('information-widget-stale')
            .text(String(message || '最新情報を取得出来ないため、直近のCacheを表示しています。')));
    }

    function appendFooter($body, options) {
        options = options || {};
        var $footer = $('<div>').addClass('information-widget-footer');
        var updatedAt = String(options.updatedAt || '');
        if (updatedAt !== '') {
            $footer.append($('<span>').addClass('information-widget-updated')
                .text(String(options.updatedLabel || '更新') + ' ' + formatTimestamp(updatedAt, true)));
        } else {
            $footer.append($('<span>').addClass('information-widget-updated'));
        }
        var sourceLabel = String(options.sourceLabel || '');
        if (sourceLabel !== '') {
            var $source = $('<span>').addClass('information-widget-source').append(document.createTextNode('Source: '));
            if (options.sourceHref) {
                $source.append($('<a>').attr({href: String(options.sourceHref), target: '_blank', rel: 'noopener noreferrer'}).text(sourceLabel));
            } else {
                $source.append($('<span>').text(sourceLabel));
            }
            $footer.append($source);
        }
        $body.append($footer);
    }

    function applyCommonClasses($card) {
        if (!$card || $card.length === 0) { return $card; }
        $card.addClass('information-widget-card');
        $card.find('.weather-card-inner,.earthquake-card-inner,.sun-moon-card-inner,.air-quality-card-inner').first().addClass('information-widget-inner');
        $card.find('.weather-card-header,.earthquake-card-header,.sun-moon-card-header,.air-quality-card-header').first().addClass('information-widget-header');
        $card.find('.weather-widget-title,.earthquake-card-title,.sun-moon-card-title,.air-quality-card-title').first().addClass('information-widget-title');
        $card.find('.weather-widget-edit-trigger,.weather-refresh-trigger,.earthquake-widget-edit-trigger,.earthquake-refresh-trigger,.sun-moon-widget-edit-trigger,.sun-moon-refresh-trigger,.air-quality-widget-edit-trigger,.air-quality-refresh-trigger').addClass('information-widget-action');
        $card.find('.weather-card-body,.earthquake-card-body,.sun-moon-card-body,.air-quality-card-body').first().addClass('information-widget-body');
        $card.find('.weather-location,.sun-moon-location,.air-quality-location').addClass('information-widget-location');
        return $card;
    }

    function installStyles() {
        if ($('#v115d-information-widget-styles').length > 0) { return; }
        var css = ''
            + '#main-content:focus:not(:focus-visible){outline:none!important;box-shadow:none!important}'
            + '.information-widget-card{min-width:0;margin-bottom:1rem}'
            + '.information-widget-card .information-widget-inner{height:100%;min-height:0;display:flex;flex-direction:column;border:1px solid rgba(var(--bs-body-color-rgb,33,37,41),.125);border-radius:.4rem;background:var(--bs-body-bg,#fff);color:var(--bs-body-color,#212529);overflow:hidden}'
            + '.information-widget-card .information-widget-header{display:flex;align-items:center;height:44px;min-height:44px;padding:0 4px 0 8px;gap:0;overflow:hidden;white-space:nowrap}'
            + '.information-widget-card .information-widget-title{flex:1 1 auto;min-width:0;margin-left:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:80%;font-weight:400;line-height:1.2}'
            + '.information-widget-card .information-widget-header .widget-drag-handle,.information-widget-card .information-widget-action{display:inline-flex;flex:0 0 44px;align-items:center;justify-content:center;width:44px;min-width:44px;height:44px;min-height:44px;padding:0 4px;color:inherit;line-height:1;text-decoration:none;touch-action:manipulation}'
            + '.information-widget-card .information-widget-body{flex:1 1 auto;min-height:0;padding:.65rem;overflow:auto;color:var(--bs-body-color,#212529)}'
            + '.information-widget-location{font-size:.78rem;color:var(--bs-secondary-color,#6c757d);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
            + '.information-widget-state{padding:1rem .25rem;text-align:center}'
            + '.information-widget-footer{display:flex;margin-top:auto;padding-top:.45rem;align-items:flex-end;justify-content:space-between;gap:.5rem;color:var(--bs-secondary-color,#6c757d);font-size:.68rem;line-height:1.3}'
            + '.information-widget-footer .information-widget-source{text-align:right}'
            + '.information-widget-footer a{color:inherit}'
            + '.information-widget-stale{margin-top:.4rem;padding:.35rem .45rem;border-radius:.3rem;background:var(--bs-warning-bg-subtle,var(--bs-tertiary-bg));color:var(--bs-warning-text-emphasis,#856404);font-size:.72rem;line-height:1.35}'
            + '#main-content[data-dashboard-theme="bootstrap-solar"] .information-widget-stale,#main-content[data-dashboard-theme="bootstrap-slate"] .information-widget-stale{color:var(--bs-warning,#ffc107)}';
        $('<style>').attr('id', 'v115d-information-widget-styles').text(css).appendTo('head');
    }

    window.iGuguruInformationWidgetCommon = {
        apiRequest: apiRequest,
        initialWidgetList: initialWidgetList,
        responseData: responseData,
        showNotice: showNotice,
        errorMessage: errorMessage,
        currentLocation: currentLocation,
        requestStart: requestStart,
        requestEnd: requestEnd,
        submitReload: submitReload,
        widthClass: widthClass,
        dashboardGrid: dashboardGrid,
        insertCard: insertCard,
        widgetConfig: widgetConfig,
        formatTimestamp: formatTimestamp,
        setState: setState,
        appendStale: appendStale,
        appendFooter: appendFooter,
        applyCommonClasses: applyCommonClasses,
        installStyles: installStyles
    };

    $(function () {
        installStyles();
        $('.weather-card').each(function () { applyCommonClasses($(this)); });
    });
}(jQuery, window, document));

(function ($, window, document) {
    'use strict';

    var namespace = '.iguguruUtilityWidgets';
    var common = window.iGuguruInformationWidgetCommon;
    var apiRequest = common.apiRequest;
    var showNotice = common.showNotice;
    var errorMessage = common.errorMessage;
    var start = common.requestStart;
    var end = common.requestEnd;
    function responseOk(data) {
        if (data && data.ok === true) {
            return true;
        }
        showNotice(data && data.error && data.error.message ? data.error.message : '処理を完了出来ませんでした', 'danger');
        return false;
    }
    function linksWidgetPayload(prefix) {
        return {
            links_title: $('.' + prefix + 'LinksTitleValue').val(),
            widget_style: $('.' + prefix + 'LinksStyle').val(),
            widget_width: $('.' + prefix + 'LinksWidth').val(),
            widget_height: $('.' + prefix + 'LinksHeight').val()
        };
    }

    function submitWidget($form, action, payload, timeout) {
        var $button = $form.find('button[type="submit"]');
        if (!start($button)) {
            return;
        }
        apiRequest(action, payload, timeout)
            .done(function (data) { if (responseOk(data)) { window.location.reload(); } })
            .fail(function (xhr, status) { showNotice(errorMessage(xhr, status), 'danger'); })
            .always(function () { end($button); });
    }

    function initLinks() {
        $(document)
            .off('submit' + namespace, '#registerLinksWidgetForm')
            .on('submit' + namespace, '#registerLinksWidgetForm', function (event) {
                event.preventDefault();
                var payload = linksWidgetPayload('register');
                payload.widget_location = $('.registerLinksLocation').val();
                submitWidget($(this), 'widget.links.create', payload, 4000);
            })
            .off('click' + namespace, '.links-widget-edit-trigger')
            .on('click' + namespace, '.links-widget-edit-trigger', function () {
                var $t = $(this);
                $('.changeLinksWidgetId').val(String($t.attr('data-widget-id') || ''));
                $('.changeLinksTitleValue').val(String($t.attr('data-links-title') || 'Links'));
                $('.changeLinksStyle').val(String($t.attr('data-widget-style') || 'secondary'));
                $('.changeLinksWidth').val(String($t.attr('data-widget-width') || '1'));
                $('.changeLinksHeight').val(String($t.attr('data-widget-height') || '1'));
            })
            .off('submit' + namespace, '#changeLinksWidgetForm')
            .on('submit' + namespace, '#changeLinksWidgetForm', function (event) {
                event.preventDefault();
                var payload = linksWidgetPayload('change');
                payload.widget_id = $('.changeLinksWidgetId').val();
                submitWidget($(this), 'widget.links.update', payload, 4000);
            })
            .off('click' + namespace, '.delete-links-widget')
            .on('click' + namespace, '.delete-links-widget', function () {
                var $button = $(this);
                var widgetId = String($('.changeLinksWidgetId').val() || '');
                if (!/^\d+$/.test(widgetId) || !window.confirm('このLinks Widgetと中のリンクを削除しますか？') || !start($button)) {
                    return;
                }
                apiRequest('widget.links.delete', {widget_id: widgetId}, 4000)
                    .done(function (data) { if (responseOk(data)) { window.location.reload(); } })
                    .fail(function (xhr, status) { showNotice(errorMessage(xhr, status), 'danger'); })
                    .always(function () { end($button); });
            })
            .off('submit' + namespace, '.links-create-form')
            .on('submit' + namespace, '.links-create-form', function (event) {
                event.preventDefault();
                var $form = $(this);
                var payload = {
                    widget_id: String($form.attr('data-widget-id') || ''),
                    link_title: $form.find('.links-create-title').val(),
                    link_url: $form.find('.links-create-url').val()
                };
                submitWidget($form, 'link.item.create', payload, 4000);
            })
            .off('click' + namespace, '.links-item-edit')
            .on('click' + namespace, '.links-item-edit', function () {
                var $t = $(this);
                $('.changeLinkItemId').val(String($t.attr('data-link-id') || ''));
                $('.changeLinkItemTitleValue').val(String($t.attr('data-link-title') || ''));
                $('.changeLinkItemUrlValue').val(String($t.attr('data-link-url') || ''));
            })
            .off('submit' + namespace, '#changeLinkItemForm')
            .on('submit' + namespace, '#changeLinkItemForm', function (event) {
                event.preventDefault();
                submitWidget($(this), 'link.item.update', {
                    link_id: $('.changeLinkItemId').val(),
                    link_title: $('.changeLinkItemTitleValue').val(),
                    link_url: $('.changeLinkItemUrlValue').val()
                }, 4000);
            })
            .off('click' + namespace, '.delete-link-item')
            .on('click' + namespace, '.delete-link-item', function () {
                var $button = $(this);
                var linkId = String($('.changeLinkItemId').val() || '');
                if (!/^\d+$/.test(linkId) || !window.confirm('このリンクを削除しますか？') || !start($button)) {
                    return;
                }
                apiRequest('link.item.delete', {link_id: linkId}, 4000)
                    .done(function (data) { if (responseOk(data)) { window.location.reload(); } })
                    .fail(function (xhr, status) { showNotice(errorMessage(xhr, status), 'danger'); })
                    .always(function () { end($button); });
            });
    }

    function weatherWidgetPayload(prefix) {
        var payload = {
            weather_title: $('.' + prefix + 'WeatherTitleValue').val(),
            weather_location: $('.' + prefix + 'WeatherLocation').val(),
            weather_forecast_days: $('.' + prefix + 'WeatherForecastDays').val(),
            widget_style: $('.' + prefix + 'WeatherStyle').val(),
            widget_width: $('.' + prefix + 'WeatherWidth').val(),
            widget_height: $('.' + prefix + 'WeatherHeight').val()
        };
        $('#' + prefix + 'WeatherWidgetForm input[type="checkbox"][name^="weather_show_"]').each(function () {
            payload[this.name] = this.checked ? '1' : '0';
        });
        return payload;
    }

    function safeIconClass(value) {
        value = String(value || '');
        return /^(?:fas|far) fa-[a-z0-9-]+$/.test(value) ? value : 'fas fa-cloud';
    }

    function formatWeatherDate(value) {
        var date = new Date(String(value || '') + 'T00:00:00');
        if (isNaN(date.getTime())) {
            return String(value || '');
        }
        try {
            return new Intl.DateTimeFormat('ja-JP', {month: 'numeric', day: 'numeric', weekday: 'short'}).format(date);
        } catch (e) {
            return (date.getMonth() + 1) + '/' + date.getDate();
        }
    }

    function formatTemperatureChange(change) {
        var magnitude = Math.abs(change);
        return (change > 0 ? '+' : change < 0 ? '−' : '') + String(magnitude) + '℃';
    }

    function weatherCurrentIcon(current) {
        var icon = safeIconClass(current.icon);
        if (current.is_day === false) {
            if (icon === 'fas fa-sun') { return 'fas fa-moon'; }
            if (icon === 'fas fa-cloud-sun') { return 'fas fa-cloud-moon'; }
        }
        return icon;
    }

    function weatherNumber(value, unit) {
        return Number.isFinite(value) ? String(value) + unit : '—';
    }

    function weatherWindDirection(value) {
        if (!Number.isFinite(value) || value < 0 || value > 360) { return '—'; }
        var directions = ['北', '北北東', '北東', '東北東', '東', '東南東', '南東', '南南東',
            '南', '南南西', '南西', '西南西', '西', '西北西', '北西', '北北西'];
        return directions[Math.round(value / 22.5) % directions.length];
    }

    function renderWeatherCurrentDetails($body, current) {
        var interval = current.precipitation_interval_seconds;
        var rainLabel = '降水量';
        if (Number.isInteger(interval) && interval > 0) {
            rainLabel += '（直前' + (interval % 60 === 0 ? String(interval / 60) + '分' : String(interval) + '秒') + '）';
        }
        var items = [
            ['体感温度', weatherNumber(current.apparent_temperature, '℃')],
            ['湿度', weatherNumber(current.humidity, '%')],
            ['風向', current.wind_speed === 0 ? '無風' : weatherWindDirection(current.wind_direction)],
            ['風速', weatherNumber(current.wind_speed, ' m/s')],
            ['突風', weatherNumber(current.wind_gusts, ' m/s')],
            ['地上気圧', weatherNumber(current.surface_pressure, ' hPa')],
            [rainLabel, weatherNumber(current.precipitation, ' mm')]
        ];
        var $details = $('<dl>').addClass('weather-current-details');
        items.forEach(function (item) {
            $details.append($('<div>').addClass('weather-current-detail').append(
                $('<dt>').text(item[0]), $('<dd>').text(item[1])
            ));
        });
        $body.append($details);
    }

    function weatherHourlyTemperature(value) {
        return Number.isFinite(value) && value >= -150 && value <= 100 ? value : null;
    }

    function weatherHourlyGraph(hours) {
        var ns = 'http://www.w3.org/2000/svg';
        var svg = document.createElementNS(ns, 'svg');
        var width = hours.length * 72;
        svg.setAttribute('viewBox', '0 0 ' + width + ' 44');
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.setAttribute('class', 'weather-hourly-temperature-graph');
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', '気温推移（各時刻の数値を下に表示）');
        var values = hours.map(function (hour) { return weatherHourlyTemperature(hour.temperature); });
        var valid = values.filter(function (value) { return value !== null; });
        if (valid.length === 0) { return null; }
        var min = Math.min.apply(null, valid);
        var max = Math.max.apply(null, valid);
        var path = document.createElementNS(ns, 'path');
        var segments = [];
        var connected = false;
        values.forEach(function (value, i) {
            if (value === null) { connected = false; return; }
            var x = i * 72 + 36;
            var y = max === min ? 22 : 6 + (max - value) / (max - min) * 32;
            segments.push((connected ? 'L' : 'M') + x + ' ' + y);
            connected = true;
            var dot = document.createElementNS(ns, 'circle');
            dot.setAttribute('cx', String(x));
            dot.setAttribute('cy', String(y));
            dot.setAttribute('r', '2.5');
            svg.appendChild(dot);
        });
        path.setAttribute('d', segments.join(' '));
        svg.insertBefore(path, svg.firstChild);
        return svg;
    }

    function renderWeatherHourly($body, forecast) {
        var hours = ($.isArray(forecast.hourly) ? forecast.hourly : []).filter(function (hour) {
            return hour && typeof hour.time === 'string'
                && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):00$/.test(hour.time);
        }).slice(0, 12);
        var $section = $('<section>').addClass('weather-hourly');
        $section.append($('<div>').addClass('weather-hourly-heading').text('時間別予報（最大12時間）'));
        if (hours.length === 0) {
            $section.append($('<div>').addClass('weather-hourly-empty text-muted').text('時間別予報は取得できていません。'));
            $body.append($section);
            return;
        }
        $section.append($('<div>').addClass('weather-hourly-note text-muted').text('取得時点の予報・降水は各時刻までの1時間'));
        var $scroll = $('<div>').addClass('weather-hourly-scroll').attr({
            tabindex: '0', role: 'region', 'aria-label': '時間別予報（横スクロール）'
        });
        var $grid = $('<div>').addClass('weather-hourly-grid').css({
            width: String(hours.length * 4.5) + 'rem',
            gridTemplateColumns: 'repeat(' + hours.length + ', minmax(0, 1fr))'
        });
        var graph = weatherHourlyGraph(hours);
        if (graph) { $grid.append(graph); }
        var previousDate = '';
        hours.forEach(function (hour) {
            var date = hour.time.slice(0, 10);
            var time = hour.time.slice(11);
            var $item = $('<div>').addClass('weather-hourly-item');
            var dateLabel = previousDate === date ? '' : Number(date.slice(5, 7)) + '/' + Number(date.slice(8, 10));
            previousDate = date;
            $item.append($('<div>').addClass('weather-hourly-date').text(dateLabel));
            $item.append($('<div>').addClass('weather-hourly-time').text(time));
            var $icon = $('<div>').addClass('weather-hourly-icon');
            if (typeof hour.icon === 'string' && /^(?:fas|far) fa-[a-z0-9-]+$/.test(hour.icon)) {
                $icon.attr('title', typeof hour.label === 'string' ? hour.label : '').append(
                    $('<i aria-hidden="true">').addClass(weatherCurrentIcon(hour))
                );
            } else { $icon.text('—'); }
            $item.append($icon);
            $item.append($('<div>').addClass('weather-hourly-temp').text(weatherNumber(weatherHourlyTemperature(hour.temperature), '℃')));
            var probability = Number.isFinite(hour.precipitation_probability)
                && hour.precipitation_probability >= 0 && hour.precipitation_probability <= 100
                ? hour.precipitation_probability : null;
            var $track = $('<div>').addClass('weather-hourly-probability-track').attr('aria-hidden', 'true');
            if (probability !== null) {
                $track.append($('<span>').addClass('weather-hourly-probability-bar').css('height', probability + '%'));
            } else { $track.addClass('weather-hourly-probability-unknown'); }
            $item.append($track);
            $item.append($('<div>').addClass('weather-hourly-probability').text(weatherNumber(probability, '%')));
            var precipitation = Number.isFinite(hour.precipitation) && hour.precipitation >= 0 ? hour.precipitation : null;
            $item.append($('<div>').addClass('weather-hourly-precipitation').text(weatherNumber(precipitation, ' mm')));
            $grid.append($item);
        });
        $section.append($('<div>').addClass('weather-hourly-note text-muted').text('気温 / 降水確率 / 降水量'));
        $section.append($scroll.append($grid));
        $body.append($section);
    }

    function weatherRainLocalTime(value) {
        return typeof value === 'string' && /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
            ? value : null;
    }

    function renderWeatherRainOutlook($body, forecast) {
        var outlook = forecast.rain_outlook;
        var $section = $('<section>').addClass('weather-rain-outlook');
        $section.append($('<div>').addClass('weather-rain-heading').text('降雨予測・傘判定'));
        var asOf = outlook && weatherRainLocalTime(outlook.as_of);
        if (!asOf) {
            $section.append($('<div>').addClass('weather-rain-empty text-muted').text('降雨予測は取得できていません。'));
            $body.append($section);
            return;
        }
        // Dates are location-local. Never reinterpret them in the browser timezone.
        $section.append($('<div>').addClass('weather-rain-note text-muted')
            .text('予報基準：' + asOf.replace('T', ' ') + '（現地時刻）'));
        if (forecast.stale === true) {
            $section.append($('<div>').addClass('weather-rain-warning')
                .text('以前の予報です。外出前に最新情報を確認してください。'));
        }
        var statuses = {
            rain_expected: ['雨の予測あり', 'fas fa-cloud-rain'],
            mixed_expected: ['雨・雪の予測あり', 'fas fa-cloud-rain'],
            snow_expected: ['雪の予測あり', 'fas fa-snowflake'],
            precipitation_expected: ['降水の予測あり（種類不明）', 'fas fa-cloud'],
            possible: ['降水の可能性あり', 'fas fa-cloud'],
            low: ['降水の可能性は低い', 'fas fa-sun'],
            unknown: ['降雨予測は不明', 'fas fa-question-circle']
        };
        var advice = {
            strongly_recommended: ['傘の携帯を強く推奨', 'fas fa-umbrella'],
            recommended: ['傘の携帯を推奨', 'fas fa-umbrella'],
            consider: ['傘の携帯を検討', 'fas fa-umbrella'],
            not_needed: ['傘は原則不要', 'fas fa-check-circle'],
            unknown: ['傘の必要性は不明', 'fas fa-question-circle']
        };
        var $days = $('<div>').addClass('weather-rain-days');
        ['today', 'tomorrow'].forEach(function (key) {
            var day = outlook[key] || {};
            var status = Object.prototype.hasOwnProperty.call(statuses, day.status) ? day.status : 'unknown';
            var recommendation = Object.prototype.hasOwnProperty.call(advice, day.umbrella_advice) ? day.umbrella_advice : 'unknown';
            if (day.coverage_complete !== true) {
                if (status === 'low') { status = 'unknown'; }
                if (recommendation === 'not_needed') { recommendation = 'unknown'; }
            }
            var date = weatherRainLocalTime(typeof day.date === 'string' ? day.date + 'T00:00' : null);
            var $day = $('<div>').addClass('weather-rain-day');
            $day.append($('<div>').addClass('weather-rain-date')
                .text((key === 'today' ? '取得時点の今日' : '取得時点の明日') + (date ? '（' + date.slice(0, 10) + '）' : '')));
            $day.append($('<div>').addClass('weather-rain-status').append(
                $('<i aria-hidden="true">').addClass(statuses[status][1]),
                $('<span>').text(statuses[status][0])
            ));
            var from = weatherRainLocalTime(day.start_from);
            var until = weatherRainLocalTime(day.start_until);
            if ((status === 'rain_expected' || status === 'mixed_expected') && from && until && from < until) {
                var endLabel = until.slice(0, 10) === from.slice(0, 10) ? until.slice(11)
                    : until.slice(0, 10) + ' ' + until.slice(11);
                var interval = from.slice(11) + '～' + endLabel;
                var label = day.start_interval_in_progress === true ? '基準時刻を含む雨の予測：'
                    : day.coverage_complete === true ? '最初の雨予測：' : '確認できた雨の予測：';
                $day.append($('<div>').addClass('weather-rain-onset').text(label + interval + '頃'));
            }
            var probability = day.max_precipitation_probability;
            $day.append($('<div>').addClass('weather-rain-probability text-muted')
                .text('最大降水確率：' + weatherNumber(Number.isFinite(probability) && probability >= 0 && probability <= 100 ? probability : null, '%')));
            $day.append($('<div>').addClass('weather-rain-advice').append(
                $('<i aria-hidden="true">').addClass(advice[recommendation][1]),
                $('<span>').text(advice[recommendation][0])
            ));
            if (day.coverage_complete !== true) {
                $day.append($('<div>').addClass('weather-rain-note text-muted').text('一部の予報が不足しています。'));
            }
            $days.append($day);
        });
        $section.append($days);
        $section.append($('<div>').addClass('weather-rain-note text-muted').text('時間帯は目安です。傘判定は予報に基づく参考情報です。'));
        $body.append($section);
    }

    function weatherDailyNumber(value, max, unit) {
        return weatherNumber(Number.isFinite(value) && value >= 0 && value <= max ? value : null, unit);
    }

    function weatherDisplaySettings($card) {
        var display = {
            temperature_change: true, current_details: false, rain_outlook: true,
            hourly: false, daily_precipitation: false, daily_uv: false, daily_wind: false
        };
        var $edit = $card.find('.weather-widget-edit-trigger').first();
        Object.keys(display).forEach(function (key) {
            var value = $edit.attr('data-weather-show-' + key.replace(/_/g, '-'));
            if (value === '0' || value === '1') { display[key] = value === '1'; }
        });
        return display;
    }

    function renderWeatherDailyDetails($day, day, display) {
        if (!display.daily_precipitation && !display.daily_uv && !display.daily_wind) { return; }
        var uvLevels = {
            '弱い': 'low',
            '中程度': 'moderate',
            '強い': 'high',
            '非常に強い': 'very-high',
            '極端に強い': 'extreme'
        };
        var uv = weatherDailyNumber(day.uv_index_max, 100, '');
        var uvLevel = uv !== '—' && typeof day.uv_label === 'string'
            && Object.prototype.hasOwnProperty.call(uvLevels, day.uv_label) ? uvLevels[day.uv_label] : null;
        var $details = $('<div>').addClass('weather-day-details');
        if (display.daily_precipitation) {
            $details.append($('<div>').addClass('weather-day-precipitation').text('雨雪量 ' + weatherDailyNumber(day.precipitation_sum, 10000, ' mm')));
        }
        if (display.daily_uv) {
            var $uv = $('<div>').addClass('weather-day-uv').append(
                $('<div>').addClass('weather-day-uv-value').text('最大UV ' + uv),
                $('<div>').addClass('weather-day-uv-label').text(uvLevel ? day.uv_label : '—')
            );
            if (uvLevel) { $uv.addClass('weather-uv-' + uvLevel); }
            $details.append($uv);
        }
        if (display.daily_wind) {
            $details.append($('<div>').addClass('weather-day-wind').text('最大風速 ' + weatherDailyNumber(day.wind_speed_max, 200, ' m/s')));
            $details.append($('<div>').addClass('weather-day-gusts').text('最大突風 ' + weatherDailyNumber(day.wind_gusts_max, 200, ' m/s')));
        }
        $day.append($details);
    }

    // Fixed official destinations only. Do not pass widget location, IDs, or
    // credentials to external sites, and do not fetch/embed their content.
    function appendWeatherOfficialLinks($body) {
        var $links = $('<div>').addClass('weather-official-links');
        [
            ['https://www.jma.go.jp/bosai/nowc/', '雨雲レーダー（気象庁）'],
            ['https://www.env.go.jp/air/portal.html', '大気環境情報（環境省）']
        ].forEach(function (entry) {
            $links.append($('<a>').attr({href: entry[0], target: '_blank', rel: 'noopener noreferrer'})
                .text(entry[1]));
        });
        $links.append($('<div>').addClass('weather-air-quality-note text-muted')
            .text('AQI・PM2.5・PM10・現在のUVはAir Quality Widgetで確認できます（地域は個別設定）。'));
        $body.append($links);
    }

    function setWeatherError($card, message) {
        common.setState($card, '.weather-card-body', message, false);
        appendWeatherOfficialLinks($card.find('.weather-card-body').first());
    }

    function renderForecast($card, forecast) {
        var current = forecast && forecast.current ? forecast.current : null;
        var days = forecast && $.isArray(forecast.days) ? forecast.days : [];
        if (!current || days.length === 0) {
            $card.removeData('weather-last-forecast');
            setWeatherError($card, '天気情報を表示出来ませんでした。');
            return;
        }
        // Only retain this card's last successful response; never use a global forecast cache.
        $card.data('weather-last-forecast', forecast);
        var display = weatherDisplaySettings($card);
        var $body = $('<div>');
        var $current = $('<div class="weather-current">');
        $current.append($('<div class="weather-current-icon">').append($('<i aria-hidden="true">').addClass(weatherCurrentIcon(current))));
        var $text = $('<div>');
        $text.append($('<div class="weather-location information-widget-location text-muted">').text(String(forecast.location_name || '')));
        $text.append($('<div class="weather-current-label">').text(String(current.label || '')));
        $current.append($text);
        $current.append($('<div class="weather-current-temp">').text(String(current.temperature) + '℃'));
        $body.append($current);

        var change = forecast.temperature_change;
        if (display.temperature_change && change && Number.isFinite(change.max) && Number.isFinite(change.min)) {
            $body.append($('<div class="weather-temperature-change">').append(
                $('<strong>').text(forecast.forecast_context && forecast.forecast_context.date_status !== 'same_day' ? '取得時点の前日比' : '前日比'),
                $('<span>').text('最高 ' + formatTemperatureChange(change.max)),
                $('<span>').text('最低 ' + formatTemperatureChange(change.min))
            ));
        }

        var $days = $('<div class="weather-days">');
        days.forEach(function (day) {
            var $day = $('<div class="weather-day">');
            $day.append($('<div class="weather-day-date">').text(formatWeatherDate(day.date)));
            $day.append($('<div class="weather-day-icon">').append($('<i aria-hidden="true">').addClass(safeIconClass(day.icon)).attr('title', String(day.label || ''))));
            $day.append($('<div class="weather-day-temp">').text(String(day.temperature_max) + ' / ' + String(day.temperature_min) + '℃'));
            if (day.precipitation_probability !== null && day.precipitation_probability !== undefined) {
                $day.append($('<div class="weather-day-rain">').text('降水 ' + String(day.precipitation_probability) + '%'));
            }
            renderWeatherDailyDetails($day, day, display);
            $days.append($day);
        });
        $body.append($days);
        if (forecast.stale === true) {
            common.appendStale($body, '最新情報ではない可能性があります。取得時点の予報を表示しています。');
        }
        var context = forecast.forecast_context;
        if (context && context.date_status !== 'same_day') {
            var referenceDate = weatherRainLocalTime(typeof context.reference_date === 'string' ? context.reference_date + 'T00:00' : null);
            $body.append($('<div>').addClass('weather-stale weather-date-context')
                .text(referenceDate ? '取得時点の予報日：' + referenceDate.slice(0, 10) + '（現地日付）。現在の予報日とは異なります。'
                    : '予報の基準日を確認できません。'));
        }
        if (display.rain_outlook) { renderWeatherRainOutlook($body, forecast); }
        if (display.current_details) { renderWeatherCurrentDetails($body, current); }
        if (display.hourly) { renderWeatherHourly($body, forecast); }
        appendWeatherOfficialLinks($body);
        common.appendFooter($body, {
            updatedAt: forecast.updated_at,
            updatedLabel: '更新',
            sourceLabel: 'Open-Meteo',
            sourceHref: 'https://open-meteo.com/'
        });
        $card.attr('aria-busy', 'false').find('.weather-card-body').empty().append($body.children());
    }

    function loadWeather($card, force) {
        var widgetId = String($card.attr('data-dashboard-widget-id') || '');
        if (!/^\d+$/.test(widgetId)) {
            return;
        }
        var $refresh = $card.find('.weather-refresh-trigger');
        if ($card.data('weather-read-pending') === true) {
            return $card.data('weather-read-task') || Promise.resolve(null);
        }
        if (force && !start($refresh)) { return Promise.resolve(null); }
        var settle;
        var task = new Promise(function (resolve) { settle = resolve; });
        $card.data('weather-read-task', task).data('weather-read-pending', true).removeData('weather-last-forecast');
        common.setState($card, '.weather-card-body', '天気を取得しています', true);
        var core = window.IGuguruDashboardCore;
        var payload = {widget_id: widgetId, force: force ? '1' : '0'};
        var request = core && typeof core.scheduleDashboardRead === 'function'
            ? core.scheduleDashboardRead('weather.forecast', payload, 8000, $card[0], force === true)
            : apiRequest('weather.forecast', payload, 8000);
        request
            .done(function (data) {
                if ($card.data('weather-reload-after-read') === true || !$card[0].isConnected) { return; }
                if (responseOk(data) && data.data && data.data.forecast) {
                    renderForecast($card, data.data.forecast);
                } else {
                    setWeatherError($card, '天気情報を取得出来ませんでした。');
                }
            })
            .fail(function (xhr, status) {
                if ($card.data('weather-reload-after-read') === true || !$card[0].isConnected) { return; }
                setWeatherError($card, '天気情報を取得出来ませんでした。');
                if (force) {
                    showNotice(errorMessage(xhr, status), 'danger');
                }
            })
            .always(function () {
                var reload = $card.data('weather-reload-after-read') === true;
                var forecast = !reload && $card[0].isConnected ? $card.data('weather-last-forecast') || null : null;
                $card.data('weather-read-pending', false).removeData('weather-reload-after-read').removeData('weather-read-task');
                if (force) { end($refresh); }
                settle(forecast);
                // The previous scheduler job has settled. Collapse all intervening
                // saved location/day changes into one read of the latest server config.
                if (reload && $card[0].isConnected) { loadWeather($card, true); }
            });
        return task;
    }

    // Use the same card read and server cache. Never force refresh for a query.
    window.IGuguruWeatherRead = Object.freeze({
        isCurrent: function (card, forecast, signal) {
            if (!card || !card.isConnected || (document.hidden && !window.IGuguruVoiceStandby?.allows?.(signal)) || !forecast || !card.matches('.weather-card[data-dashboard-widget-type="weather"]')) return false;
            var $card=$(card);
            return $card.data('weather-read-pending')!==true && $card.data('weather-reload-after-read')!==true &&
                $card.data('weather-last-forecast')===forecast;
        },
        read: function (card) {
            if (!card || !card.isConnected || !card.matches('.weather-card[data-dashboard-widget-type="weather"]')) return Promise.resolve(null);
            return loadWeather($(card), false) || Promise.resolve(null);
        },
        refresh: function (card) {
            if (!card || !card.isConnected || document.hidden || !card.matches('.weather-card[data-dashboard-widget-type="weather"]')) return {kind:'unavailable'};
            var $card=$(card);
            if ($card.data('weather-read-pending')===true) return {kind:'joined',task:$card.data('weather-read-task')};
            if ($card.find('.weather-refresh-trigger').prop('disabled')) return {kind:'blocked'};
            var task=loadWeather($card,true);
            return task?{kind:'started',task:task}:{kind:'unavailable'};
        }
    });

    function initWeather() {
        $(document)
            .off('submit' + namespace, '#registerWeatherWidgetForm')
            .on('submit' + namespace, '#registerWeatherWidgetForm', function (event) {
                event.preventDefault();
                var payload = weatherWidgetPayload('register');
                payload.widget_location = $('.registerWeatherLocationValue').val();
                submitWidget($(this), 'widget.weather.create', payload, 9000);
            })
            .off('click' + namespace, '.weather-widget-edit-trigger')
            .on('click' + namespace, '.weather-widget-edit-trigger', function () {
                var $t = $(this);
                $('.changeWeatherWidgetId').val(String($t.attr('data-widget-id') || ''));
                $('.changeWeatherTitleValue').val(String($t.attr('data-weather-title') || 'Weather'));
                $('.changeWeatherLocation').val(String($t.attr('data-weather-location-query') || ''));
                $('.changeWeatherForecastDays').val(String($t.attr('data-weather-forecast-days') || '3'));
                $('.changeWeatherStyle').val(String($t.attr('data-widget-style') || 'info'));
                $('.changeWeatherWidth').val(String($t.attr('data-widget-width') || '1'));
                $('.changeWeatherHeight').val(String($t.attr('data-widget-height') || '1'));
                $('#changeWeatherWidgetForm input[type="checkbox"][name^="weather_show_"]').each(function () {
                    var key = this.name.slice('weather_show_'.length).replace(/_/g, '-');
                    var value = $t.attr('data-weather-show-' + key);
                    this.checked = value === '1' || (value !== '0' && this.defaultChecked);
                });
            })
            .off('submit' + namespace, '#changeWeatherWidgetForm')
            .on('submit' + namespace, '#changeWeatherWidgetForm', function (event) {
                event.preventDefault();
                var payload = weatherWidgetPayload('change');
                payload.widget_id = $('.changeWeatherWidgetId').val();
                submitWidget($(this), 'widget.weather.update', payload, 9000);
            })
            .off('click' + namespace, '.delete-weather-widget')
            .on('click' + namespace, '.delete-weather-widget', function () {
                var $button = $(this);
                var widgetId = String($('.changeWeatherWidgetId').val() || '');
                if (!/^\d+$/.test(widgetId) || !window.confirm('このWeather Widgetを削除しますか？') || !start($button)) {
                    return;
                }
                apiRequest('widget.weather.delete', {widget_id: widgetId}, 4000)
                    .done(function (data) { if (responseOk(data)) { window.location.reload(); } })
                    .fail(function (xhr, status) { showNotice(errorMessage(xhr, status), 'danger'); })
                    .always(function () { end($button); });
            })
            .off('weather:data-changed' + namespace, '.weather-card')
            .on('weather:data-changed' + namespace, '.weather-card', function () {
                var $card = $(this);
                $card.removeData('weather-last-forecast');
                if ($card.data('weather-read-pending') === true) {
                    $card.data('weather-reload-after-read', true);
                    return;
                }
                loadWeather($card, true);
            })
            .off('weather:display-changed' + namespace, '.weather-card')
            .on('weather:display-changed' + namespace, '.weather-card', function () {
                var $card = $(this);
                var forecast = $card.data('weather-last-forecast');
                // Pending responses read the latest settings themselves. Errors remain errors.
                if (forecast && $card.data('weather-read-pending') !== true) {
                    renderForecast($card, forecast);
                }
            })
            .off('click' + namespace, '.weather-refresh-trigger')
            .on('click' + namespace, '.weather-refresh-trigger', function () {
                loadWeather($(this).closest('.weather-card'), true);
            });

        $('.weather-card').each(function () { loadWeather($(this), false); });
    }

    $(function () {
        initLinks();
        initWeather();
    });
}(jQuery, window, document));

(function ($, window, document) {
    'use strict';

    var namespace = '.iguguruEarthquakeWidget';
    var common = window.iGuguruInformationWidgetCommon;
    var apiRequest = common.apiRequest;
    var responseOk = common.responseData;
    var showNotice = common.showNotice;
    var errorMessage = common.errorMessage;
    var currentLocation = common.currentLocation;
    var widthClass = common.widthClass;
    var insertCard = common.insertCard;
    var formatDateTime = common.formatTimestamp;
    function addStyles() {
        if ($('#v115-earthquake-styles').length > 0) {
            return;
        }
        var css = ''
            + '#drawerMenu .widget-catalog-category{margin-bottom:.55rem}'
            + '#drawerMenu .widget-catalog-toggle{border:0;padding:.4rem .1rem;font-weight:600;text-align:left;background:transparent;color:var(--bs-body-color)}'
            + '#drawerMenu .widget-catalog-toggle .widget-catalog-chevron{transition:transform .18s ease}'
            + '#drawerMenu .widget-catalog-toggle[aria-expanded="true"] .widget-catalog-chevron{transform:rotate(90deg)}'
            + '#drawerMenu .widget-catalog-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:.45rem;padding:.25rem 0 .45rem}'
            + '#drawerMenu .widget-catalog-tile{min-height:2.45rem;margin:0!important;padding:.4rem .35rem;font-size:.86rem;line-height:1.15;white-space:normal}'
            + '.earthquake-card-inner{height:100%;border:1px solid var(--bs-border-color);border-radius:.4rem;overflow:hidden;background:var(--bs-body-bg)}'
            + '.earthquake-card-header{min-height:2.45rem;display:flex;align-items:center;gap:.2rem;padding:.25rem .35rem}'
            + '.earthquake-card-header .widget-drag-handle,.earthquake-card-header .earthquake-widget-edit-trigger,.earthquake-card-header .earthquake-refresh-trigger{padding:.2rem .35rem;color:inherit;text-decoration:none}'
            + '.earthquake-card-title{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}'
            + '.earthquake-card-body{padding:.8rem;min-height:9.3rem;display:flex;flex-direction:column;gap:.55rem}'
            + '.earthquake-main{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.35rem .7rem;align-items:center}'
            + '.earthquake-location{font-size:1.05rem;font-weight:600;overflow-wrap:anywhere}'
            + '.earthquake-time{font-size:.86rem;color:var(--bs-secondary-color)}'
            + '.earthquake-intensity{font-size:1rem;font-weight:700;white-space:nowrap}'
            + '.earthquake-meta{display:flex;flex-wrap:wrap;gap:.35rem .85rem;font-size:.9rem}'
            + '.earthquake-tsunami{font-size:.88rem;padding:.4rem .5rem;border-radius:.3rem;background:var(--bs-tertiary-bg)}'
            + '.earthquake-extra{display:none;font-size:.8rem;color:var(--bs-secondary-color)}'
            + '.earthquake-card[data-widget-height="2"] .earthquake-extra{display:block}'
            + '@media (max-width:575.98px){#drawerMenu .widget-catalog-grid{gap:.35rem}.earthquake-card-body{min-height:8.7rem}}';
        $('<style>').attr('id', 'v115-earthquake-styles').text(css).appendTo('head');
    }

    function catalogTile($button, label) {
        var $label = $button.find('.drawer-item-label').first();
        if ($label.length > 0) {
            $label.text(label);
        } else {
            $button.text(label);
        }
        return $button
            .removeClass('mb-2')
            .addClass('widget-catalog-tile w-100');
    }

    function catalogCategory(id, label, iconClass, open, $tiles) {
        var target = '#widgetCatalog-' + id;
        var $category = $('<li>').addClass('widget-catalog-category').attr('data-widget-catalog-category', id);
        var $toggle = $('<button>')
            .attr({
                type: 'button',
                'data-bs-toggle': 'collapse',
                'data-bs-target': target,
                'aria-controls': target.substring(1),
                'aria-expanded': open ? 'true' : 'false'
            })
            .addClass('btn btn-link text-muted widget-catalog-toggle w-100 d-flex align-items-center gap-2')
            .append($('<span>').addClass('drawer-item-icon').append($('<i>').addClass(iconClass + ' fa-fw').attr('aria-hidden', 'true')))
            .append($('<span>').addClass('drawer-item-label flex-grow-1').text(label))
            .append($('<i>').addClass('fas fa-chevron-right widget-catalog-chevron').attr('aria-hidden', 'true'));
        var $collapse = $('<div>').attr('id', target.substring(1)).addClass('collapse' + (open ? ' show' : ''));
        var $grid = $('<div>').addClass('widget-catalog-grid');
        $tiles.forEach(function ($tile) {
            if ($tile && $tile.length) {
                $grid.append($tile);
            }
        });
        $collapse.append($grid);
        return $category.append($toggle, $collapse);
    }

    function initDrawerCatalog() {
        var $drawer = $('#drawerMenu');
        if ($drawer.length === 0 || $drawer.attr('data-widget-catalog-v115') === '1') {
            return;
        }
        var $menu = $drawer.find('ul.drawer-menu').first();
        var $sectionTitle = $menu.children('li.drawer-section-title').filter(function () {
            return $.trim($(this).find('span').last().text()) === 'Widget追加';
        }).first();
        if ($sectionTitle.length === 0) {
            return;
        }

        var buttons = {};
        var utilityActions = [];
        var $cursor = $sectionTitle.next();
        while ($cursor.length > 0 && !$cursor.hasClass('drawer-section-title')) {
            var $next = $cursor.next();
            var $button = $cursor.find('button[data-drawer-modal-target]').first();
            if ($button.length > 0) {
                buttons[String($button.attr('data-drawer-modal-target') || '')] = $button.detach();
            } else {
                var $action = $cursor.children('button[data-drawer-widget-category="utility"]');
                if ($action.length > 0) {
                    // Detach direct actions before removing their rows to preserve click handlers.
                    utilityActions.push($action.detach().addClass('widget-catalog-tile w-100'));
                }
            }
            $cursor.remove();
            $cursor = $next;
        }

        function take(target, label) {
            return buttons[target] ? catalogTile(buttons[target], label) : $();
        }

        function catalogButton(target, label, iconClass) {
            return $('<button>')
                .attr({type: 'button', 'data-drawer-modal-target': target})
                .addClass('btn btn-link text-muted drawer-menu-action drawer-item widget-catalog-tile w-100')
                .append($('<span>').addClass('drawer-item-icon').append($('<i>').addClass(iconClass + ' fa-fw').attr('aria-hidden', 'true')))
                .append($('<span>').addClass('drawer-item-label').text(label));
        }

        var $mail = catalogButton('#registerMailWidget', 'Mail', 'far fa-envelope')
            .attr({'data-widget-catalog-late': 'mail', 'aria-disabled': 'true'})
            .prop('disabled', true)
            .attr('title', 'Mail moduleを読み込み中です');

        var $earthquake = $('<button>')
            .attr({type: 'button', 'data-drawer-modal-target': '#registerEarthquakeWidget'})
            .addClass('btn btn-link text-muted drawer-menu-action drawer-item widget-catalog-tile w-100')
            .append($('<span>').addClass('drawer-item-icon').append($('<i>').addClass('fas fa-wave-square fa-fw').attr('aria-hidden', 'true')))
            .append($('<span>').addClass('drawer-item-label').text('Earthquake'));
        if (currentLocation() === null) {
            $earthquake.prop('disabled', true).attr('title', 'Dashboardタブで追加できます');
        }

        var categories = [
            catalogCategory('rss', 'RSS', 'fas fa-rss', true, [
                take('#registerContent', 'RSS Feed'),
                take('#registerSearchFeed', 'Search Feed'),
                $mail
            ]),
            catalogCategory('information', 'Information', 'fas fa-info-circle', true, [
                take('#registerWeatherWidget', 'Weather'),
                take('#registerTrafficWidget', 'Traffic'),
                take('#registerDisasterWidget', 'Disaster'),
                $earthquake
            ]),
            catalogCategory('utility', 'Utility', 'fas fa-th-large', false, [
                take('#registerTaskWidget', 'Task'),
                take('#registerCalendarWidget', 'Calendar'),
                take('#registerLinksWidget', 'Links'),
                take('#registerClock', 'Clock'),
                take('#registerMemo', 'Memo')
            ].concat(utilityActions)),
            catalogCategory('game', 'Game', 'fas fa-gamepad', false, [
                take('#registerGameWidget', 'Game').attr('data-game-preset', 'icon_quest'),
                catalogButton('#registerGameWidget', 'Lights Out', 'fas fa-lightbulb').attr('data-game-preset', 'lights_out'),
                catalogButton('#registerGameWidget', 'Maze Chase', 'fas fa-route').attr('data-game-preset', 'maze_chase'),
                catalogButton('#registerGameWidget', 'Falling Blocks', 'fas fa-cubes').attr('data-game-preset', 'falling_blocks'),
                catalogButton('#registerGameWidget', 'Word Tiles', 'fas fa-font').attr('data-game-preset', 'word_tiles'),
                catalogButton('#registerGameWidget', 'Word Tiles 日本語', 'fas fa-language').attr('data-game-preset', 'word_tiles_ja'),
                catalogButton('#registerGameWidget', 'Tower Defense', 'fas fa-chess-rook').attr('data-game-preset', 'tower_defense'),
                catalogButton('#registerGameWidget', 'SLG', 'fas fa-flag').attr('data-game-preset', 'slg')
            ])
        ];

        $sectionTitle.find('span').last().text('Add Widget');
        categories.slice().reverse().forEach(function ($category) {
            $sectionTitle.after($category);
        });
        $drawer.attr('data-widget-catalog-v115', '1');
        syncLateCatalogItems();
        observeLateCatalogItems();
    }

    var catalogObserver = null;

    function syncLateCatalogItems() {
        var $drawer = $('#drawerMenu');
        if ($drawer.length === 0 || $drawer.attr('data-widget-catalog-v115') !== '1') {
            return;
        }

        var $mailTile = $drawer.find('[data-widget-catalog-late="mail"]').first();
        if ($('#registerMailWidget').length > 0 && $mailTile.length > 0) {
            $mailTile.prop('disabled', false).removeAttr('aria-disabled title');
        }

        $drawer.find('li > .drawer-menu-action[data-drawer-modal-target="#registerMailWidget"]').each(function () {
            var $button = $(this);
            if (!$button.is($mailTile)) {
                $button.closest('li').remove();
            }
        });

        if ($('#registerMailWidget').length > 0 && catalogObserver !== null) {
            catalogObserver.disconnect();
            catalogObserver = null;
        }
    }

    function observeLateCatalogItems() {
        if ($('#registerMailWidget').length > 0 || catalogObserver !== null || typeof window.MutationObserver !== 'function') {
            return;
        }
        catalogObserver = new window.MutationObserver(function () {
            syncLateCatalogItems();
        });
        catalogObserver.observe(document.body, {childList: true, subtree: true});
    }

    function option(value, label, selected) {
        return $('<option>').val(value).text(label).prop('selected', selected === true);
    }

    function sizeFields(prefix) {
        var $row = $('<div>').addClass('row g-2');
        var $width = $('<select>').addClass('form-select ' + prefix + 'EarthquakeWidth')
            .append(option('1', '1列', true), option('2', '2列'), option('3', '3列'), option('4', '全幅'));
        var $height = $('<select>').addClass('form-select ' + prefix + 'EarthquakeHeight')
            .append(option('1', '標準', true), option('2', '縦2段'));
        var $style = $('<select>').addClass('form-select ' + prefix + 'EarthquakeStyle')
            .append(
                option('danger', 'danger', true), option('warning', 'warning'), option('info', 'info'),
                option('primary', 'primary'), option('success', 'success'), option('secondary', 'secondary'), option('dark', 'dark')
            );
        $row.append(
            $('<div>').addClass('col-12 col-sm-4').append($('<label>').addClass('form-label').text('横幅'), $width),
            $('<div>').addClass('col-12 col-sm-4').append($('<label>').addClass('form-label').text('縦幅'), $height),
            $('<div>').addClass('col-12 col-sm-4').append($('<label>').addClass('form-label').text('見出し色'), $style)
        );
        return $row;
    }

    function makeModal(id, formId, title, prefix, editing) {
        var titleId = id + 'Title';
        var $modal = $('<div>').addClass('modal fade').attr({id: id, tabindex: '-1', 'aria-labelledby': titleId, 'aria-hidden': 'true'});
        var $dialog = $('<div>').addClass('modal-dialog modal-dialog-centered');
        var $content = $('<div>').addClass('modal-content');
        var $form = $('<form>').attr('id', formId);
        var $header = $('<div>').addClass('modal-header')
            .append($('<h5>').addClass('modal-title').attr('id', titleId).append($('<i>').addClass('fas fa-wave-square me-2').attr('aria-hidden', 'true'), document.createTextNode(title)))
            .append($('<button>').attr({type: 'button', 'data-bs-dismiss': 'modal', 'aria-label': '閉じる'}).addClass('btn-close'));
        var $body = $('<div>').addClass('modal-body')
            .append($('<p>').addClass('small text-muted').text('気象庁の最新の地震情報を表示します。津波に関する表示は気象庁電文の記載をそのまま使用します。'))
            .append(sizeFields(prefix));
        if (editing) {
            $body.prepend($('<input>').attr({type: 'hidden'}).addClass('changeEarthquakeWidgetId'));
        } else {
            $body.prepend($('<input>').attr({type: 'hidden'}).addClass('registerEarthquakeLocation'));
        }
        var $footer = $('<div>').addClass('modal-footer');
        if (editing) {
            $footer.append($('<button>').attr({type: 'button'}).addClass('btn btn-outline-danger me-auto delete-earthquake-widget').text('削除'));
        }
        $footer.append(
            $('<button>').attr({type: 'button', 'data-bs-dismiss': 'modal'}).addClass('btn btn-secondary').text('閉じる'),
            $('<button>').attr({type: 'submit'}).addClass('btn btn-primary').text(editing ? '保存' : '追加')
        );
        $form.append($header, $body, $footer);
        $content.append($form);
        $dialog.append($content);
        return $modal.append($dialog);
    }

    function addModals() {
        if ($('#registerEarthquakeWidget').length === 0) {
            $('body').append(makeModal('registerEarthquakeWidget', 'registerEarthquakeWidgetForm', 'Earthquake Widgetを追加', 'register', false));
        }
        if ($('#changeEarthquakeWidget').length === 0) {
            $('body').append(makeModal('changeEarthquakeWidget', 'changeEarthquakeWidgetForm', 'Earthquake Widgetを編集', 'change', true));
        }
        var location = currentLocation();
        if (location !== null) {
            $('.registerEarthquakeLocation').val(String(location));
        }
    }
    function makeCard(widget) {
        var id = Number(widget.widget_id || 0);
        var style = String(widget.widget_style || 'danger');
        if (!/^(?:success|primary|info|secondary|dark|warning|danger)$/.test(style)) {
            style = 'danger';
        }
        var $card = $('<section>')
            .addClass(widthClass(widget.widget_width) + ' dashboard-widget information-widget-card earthquake-card')
            .attr({
                'data-dashboard-widget-id': String(id),
                'data-dashboard-widget-type': 'earthquake',
                'data-dashboard-widget-location': String(widget.widget_location),
                'data-dashboard-widget-sort-order': String(widget.widget_sort_order),
                'data-widget-width': String(widget.widget_width),
                'data-widget-height': String(widget.widget_height),
                role: 'region',
                'aria-labelledby': 'earthquake-title-' + id,
                'aria-busy': 'true'
            })
            .data('earthquake-widget', widget);
        var $inner = $('<div>').addClass('earthquake-card-inner information-widget-inner').appendTo($card);
        var $header = $('<div>').addClass('text-bg-' + style + ' earthquake-card-header information-widget-header').appendTo($inner);
        $('<button>').attr({type: 'button', draggable: 'false', 'aria-describedby': 'widget-sort-help', 'aria-label': 'このWidgetを並び替え', 'aria-pressed': 'false', title: 'ここを掴んで並び替え'})
            .addClass('btn btn-link widget-drag-handle').append($('<i>').addClass('fas fa-grip-lines').attr('aria-hidden', 'true')).appendTo($header);
        $('<small>').addClass('earthquake-card-title widget-title-text information-widget-title').attr('id', 'earthquake-title-' + id).text('Earthquake').appendTo($header);
        $('<button>').attr({type: 'button', 'aria-label': 'このEarthquake Widgetを編集', 'data-bs-toggle': 'modal', 'data-bs-target': '#changeEarthquakeWidget'})
            .addClass('btn btn-link earthquake-widget-edit-trigger information-widget-action').append($('<i>').addClass('fas fa-edit').attr('aria-hidden', 'true')).appendTo($header);
        $('<button>').attr({type: 'button', 'aria-label': '地震情報を更新', title: '地震情報を更新'})
            .addClass('btn btn-link earthquake-refresh-trigger information-widget-action').append($('<i>').addClass('fas fa-sync-alt').attr('aria-hidden', 'true')).appendTo($header);
        $('<div>').addClass('earthquake-card-body information-widget-body').attr('aria-live', 'polite').appendTo($inner);
        common.setState($card, '.earthquake-card-body', '地震情報を取得しています', true);
        return $card;
    }
    function renderEarthquake($card, earthquake) {
        if (!earthquake || !earthquake.occurred_at || !earthquake.hypocenter) {
            common.setState($card, '.earthquake-card-body', '地震情報を表示出来ませんでした。', false);
            return;
        }
        var $body = $('<div>').addClass('earthquake-card-body information-widget-body');
        var $main = $('<div>').addClass('earthquake-main');
        var $left = $('<div>')
            .append($('<div>').addClass('earthquake-time').text(formatDateTime(earthquake.occurred_at, true)))
            .append($('<div>').addClass('earthquake-location').text(String(earthquake.hypocenter || '')));
        $main.append($left, $('<div>').addClass('earthquake-intensity').text(String(earthquake.max_intensity || '最大震度 —')));
        $body.append($main);

        var $meta = $('<div>').addClass('earthquake-meta');
        $meta.append($('<span>').text('M ' + (earthquake.magnitude !== null && earthquake.magnitude !== undefined ? String(earthquake.magnitude) : '—')));
        $meta.append($('<span>').text('深さ ' + String(earthquake.depth_text || '—')));
        $body.append($meta);

        if (earthquake.tsunami) {
            $body.append($('<div>').addClass('earthquake-tsunami').text(String(earthquake.tsunami)));
        } else {
            $body.append($('<div>').addClass('earthquake-tsunami text-muted').text('津波情報：電文に明示なし'));
        }

        if (earthquake.stale === true) {
            common.appendStale($body);
        }
        var $extra = $('<div>').addClass('earthquake-extra');
        if (earthquake.report_at) {
            $extra.append($('<div>').text('発表 ' + formatDateTime(earthquake.report_at, true)));
        }
        if (earthquake.headline) {
            $extra.append($('<div>').text(String(earthquake.headline)));
        }
        $body.append($extra);
        common.appendFooter($body, {
            updatedAt: earthquake.updated_at || earthquake.report_at,
            updatedLabel: '更新',
            sourceLabel: '気象庁',
            sourceHref: String(earthquake.information_url || 'https://www.data.jma.go.jp/multi/quake/index.html?lang=jp')
        });
        $card.attr('aria-busy', 'false').find('.earthquake-card-body').replaceWith($body);
    }

    function loadEarthquake($card, force) {
        var widgetId = String($card.attr('data-dashboard-widget-id') || '');
        if (!/^\d+$/.test(widgetId)) {
            return;
        }
        var $button = $card.find('.earthquake-refresh-trigger');
        if ($card.data('information-read-pending') === true || (force && $button.data('request-pending') === true)) {
            return;
        }
        if (force) {
            $button.data('request-pending', true).prop('disabled', true).find('i').addClass('fa-spin');
        }
        $card.data('information-read-pending', true);
        common.setState($card, '.earthquake-card-body', '地震情報を取得しています', true);
        var core = window.IGuguruDashboardCore;
        var payload = {widget_id: widgetId, force: force ? '1' : '0'};
        var request = core && typeof core.scheduleDashboardRead === 'function'
            ? core.scheduleDashboardRead('earthquake.latest', payload, 9000, $card[0], force === true)
            : apiRequest('earthquake.latest', payload, 9000);
        request
            .done(function (data) {
                var result = responseOk(data);
                if (result && result.earthquake) {
                    renderEarthquake($card, result.earthquake);
                } else {
                    common.setState($card, '.earthquake-card-body', '地震情報を取得出来ませんでした。', false);
                }
            })
            .fail(function (xhr, status) {
                common.setState($card, '.earthquake-card-body', '地震情報を取得出来ませんでした。', false);
                if (force) {
                    showNotice(errorMessage(xhr, status), 'danger');
                }
            })
            .always(function () {
                $card.data('information-read-pending', false);
                if (force) {
                    $button.data('request-pending', false).prop('disabled', false).find('i').removeClass('fa-spin');
                }
            });
    }

    function loadWidgets() {
        var location = currentLocation();
        if (location === null) {
            return;
        }
        common.initialWidgetList(location)
            .done(function (data) {
                var result = responseOk(data);
                var widgets = result && $.isArray(result.widgets) ? result.widgets : [];
                widgets.forEach(function (widget) {
                    if (String(widget.widget_type || '') !== 'earthquake') {
                        return;
                    }
                    if ($('[data-dashboard-widget-id="' + String(widget.widget_id) + '"]').length > 0) {
                        return;
                    }
                    var $card = makeCard(widget);
                    insertCard($card);
                    loadEarthquake($card, false);
                });
            });
    }

    function payload(prefix) {
        return {
            widget_style: $('.' + prefix + 'EarthquakeStyle').val(),
            widget_width: $('.' + prefix + 'EarthquakeWidth').val(),
            widget_height: $('.' + prefix + 'EarthquakeHeight').val()
        };
    }
    function bindEvents() {
        $(document)
            .off('click' + namespace, '[data-game-preset][data-drawer-modal-target="#registerGameWidget"]')
            .on('click' + namespace, '[data-game-preset][data-drawer-modal-target="#registerGameWidget"]', function () {
                var preset = String($(this).attr('data-game-preset') || 'icon_quest');
                var $type = $('#registerGameType');
                if ($type.length > 0 && (preset === 'icon_quest' || preset === 'lights_out')) {
                    $type.val(preset).trigger('change');
                    if (preset === 'lights_out') {
                        $('#registerGameWidgetForm .registerGameTitleValue').val('Lights Out');
                    } else {
                        $('#registerGameWidgetForm .registerGameTitleValue').val('Icon Quest');
                    }
                }
            })
            .off('click' + namespace, '[data-drawer-modal-target="#registerEarthquakeWidget"]')
            .on('click' + namespace, '[data-drawer-modal-target="#registerEarthquakeWidget"]', function () {
                var location = currentLocation();
                if (location !== null) {
                    $('.registerEarthquakeLocation').val(String(location));
                }
            })
            .off('submit' + namespace, '#registerEarthquakeWidgetForm')
            .on('submit' + namespace, '#registerEarthquakeWidgetForm', function (event) {
                event.preventDefault();
                var data = payload('register');
                data.widget_location = $('.registerEarthquakeLocation').val();
                common.submitReload($(this), 'widget.earthquake.create', data, 6000);
            })
            .off('click' + namespace, '.earthquake-widget-edit-trigger')
            .on('click' + namespace, '.earthquake-widget-edit-trigger', function () {
                var $card = $(this).closest('.earthquake-card');
                var widget = $card.data('earthquake-widget') || {};
                $('.changeEarthquakeWidgetId').val(String(widget.widget_id || $card.attr('data-dashboard-widget-id') || ''));
                $('.changeEarthquakeStyle').val(String(widget.widget_style || 'danger'));
                $('.changeEarthquakeWidth').val(String(widget.widget_width || $card.attr('data-widget-width') || '1'));
                $('.changeEarthquakeHeight').val(String(widget.widget_height || $card.attr('data-widget-height') || '1'));
            })
            .off('submit' + namespace, '#changeEarthquakeWidgetForm')
            .on('submit' + namespace, '#changeEarthquakeWidgetForm', function (event) {
                event.preventDefault();
                var data = payload('change');
                data.widget_id = $('.changeEarthquakeWidgetId').val();
                common.submitReload($(this), 'widget.earthquake.update', data, 6000);
            })
            .off('click' + namespace, '.delete-earthquake-widget')
            .on('click' + namespace, '.delete-earthquake-widget', function () {
                var widgetId = String($('.changeEarthquakeWidgetId').val() || '');
                var $button = $(this);
                if (!/^\d+$/.test(widgetId) || !window.confirm('このEarthquake Widgetを削除しますか？') || $button.data('request-pending') === true) {
                    return;
                }
                $button.data('request-pending', true).prop('disabled', true);
                apiRequest('widget.earthquake.delete', {widget_id: widgetId}, 5000)
                    .done(function (response) {
                        if (responseOk(response)) {
                            window.location.reload();
                        } else {
                            showNotice('Earthquake Widgetを削除出来ませんでした', 'danger');
                        }
                    })
                    .fail(function (xhr, status) { showNotice(errorMessage(xhr, status), 'danger'); })
                    .always(function () { $button.data('request-pending', false).prop('disabled', false); });
            })
            .off('click' + namespace, '.earthquake-refresh-trigger')
            .on('click' + namespace, '.earthquake-refresh-trigger', function () {
                loadEarthquake($(this).closest('.earthquake-card'), true);
            });
    }

    function init() {
        addStyles();
        addModals();
        initDrawerCatalog();
        bindEvents();
        loadWidgets();
    }

    $(init);
}(jQuery, window, document));

/* V1.15-B: Sun / Moon Widget + Dashboard mouse focus outline adjustment. */
(function ($, window, document) {
    'use strict';

    var namespace = '.iguguruSunMoonWidget';
    var common = window.iGuguruInformationWidgetCommon;
    var apiRequest = common.apiRequest;
    var responseData = common.responseData;
    var showNotice = common.showNotice;
    var errorMessage = common.errorMessage;
    var currentLocation = common.currentLocation;
    var widthClass = common.widthClass;
    var insertCard = common.insertCard;
    function addStyles() {
        if ($('#v115b-sun-moon-styles').length > 0) { return; }
        var css = ''
            + '.sun-moon-card-inner{height:100%;border:1px solid var(--bs-border-color);border-radius:.4rem;overflow:hidden;background:var(--bs-body-bg)}'
            + '.sun-moon-card-header{min-height:2.45rem;display:flex;align-items:center;gap:.2rem;padding:.25rem .35rem}'
            + '.sun-moon-card-header .widget-drag-handle,.sun-moon-card-header .sun-moon-widget-edit-trigger,.sun-moon-card-header .sun-moon-refresh-trigger{padding:.2rem .35rem;color:inherit;text-decoration:none}'
            + '.sun-moon-card-title{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}'
            + '.sun-moon-card-body{padding:.8rem;min-height:9.3rem;display:flex;flex-direction:column;gap:.65rem}'
            + '.sun-moon-location{font-size:.82rem;color:var(--bs-secondary-color);overflow-wrap:anywhere}'
            + '.sun-moon-sun{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:.5rem}'
            + '.sun-moon-sun-item{display:flex;align-items:center;gap:.45rem;padding:.45rem .5rem;border-radius:.35rem;background:var(--bs-tertiary-bg)}'
            + '.sun-moon-sun-item i{width:1.25rem;text-align:center}'
            + '.sun-moon-sun-time{font-size:1.05rem;font-weight:700;font-variant-numeric:tabular-nums}'
            + '.sun-moon-moon{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.2rem .65rem;align-items:center}'
            + '.sun-moon-moon-icon{grid-row:1/3;font-size:1.65rem;line-height:1}'
            + '.sun-moon-phase{font-weight:600;overflow-wrap:anywhere}'
            + '.sun-moon-meta{display:flex;flex-wrap:wrap;gap:.3rem .85rem;font-size:.86rem;color:var(--bs-secondary-color)}'
            + '.sun-moon-full{font-size:.88rem;padding:.4rem .5rem;border-radius:.3rem;background:var(--bs-tertiary-bg)}'
            + '.sun-moon-extra{display:none;font-size:.78rem;color:var(--bs-secondary-color);line-height:1.45}'
            + '.sun-moon-card[data-widget-height="2"] .sun-moon-extra{display:block}'
            + '.sun-moon-note{margin-top:auto;font-size:.72rem;color:var(--bs-secondary-color)}'
            + '@media (max-width:575.98px){.sun-moon-card-body{min-height:8.7rem}.sun-moon-sun{gap:.35rem}.sun-moon-sun-item{padding:.4rem}}';
        $('<style>').attr('id', 'v115b-sun-moon-styles').text(css).appendTo('head');
    }

    function addCatalogTile() {
        var $grid = $('#widgetCatalog-information .widget-catalog-grid').first();
        if ($grid.length === 0 || $grid.find('[data-drawer-modal-target="#registerSunMoonWidget"]').length > 0) { return; }
        var $button = $('<button>')
            .attr({type: 'button', 'data-drawer-modal-target': '#registerSunMoonWidget'})
            .addClass('btn btn-link text-muted drawer-menu-action drawer-item widget-catalog-tile w-100')
            .append($('<span>').addClass('drawer-item-icon').append($('<i>').addClass('fas fa-sun fa-fw').attr('aria-hidden', 'true')))
            .append($('<span>').addClass('drawer-item-label').text('Sun / Moon'));
        if (currentLocation() === null) {
            $button.prop('disabled', true).attr('title', 'Dashboardタブで追加できます');
        }
        $grid.append($button);
    }

    function option(value, label, selected) {
        return $('<option>').val(value).text(label).prop('selected', selected === true);
    }

    function sizeFields(prefix) {
        var $row = $('<div>').addClass('row g-2');
        var $width = $('<select>').addClass('form-select ' + prefix + 'SunMoonWidth')
            .append(option('1', '1列', true), option('2', '2列'), option('3', '3列'), option('4', '全幅'));
        var $height = $('<select>').addClass('form-select ' + prefix + 'SunMoonHeight')
            .append(option('1', '標準', true), option('2', '縦2段'));
        var $style = $('<select>').addClass('form-select ' + prefix + 'SunMoonStyle')
            .append(
                option('info', 'info', true), option('primary', 'primary'), option('warning', 'warning'),
                option('success', 'success'), option('secondary', 'secondary'), option('dark', 'dark'), option('danger', 'danger')
            );
        $row.append(
            $('<div>').addClass('col-12 col-sm-4').append($('<label>').addClass('form-label').text('横幅'), $width),
            $('<div>').addClass('col-12 col-sm-4').append($('<label>').addClass('form-label').text('縦幅'), $height),
            $('<div>').addClass('col-12 col-sm-4').append($('<label>').addClass('form-label').text('見出し色'), $style)
        );
        return $row;
    }

    function makeModal(id, formId, title, prefix, editing) {
        var titleId = id + 'Title';
        var $modal = $('<div>').addClass('modal fade').attr({id: id, tabindex: '-1', 'aria-labelledby': titleId, 'aria-hidden': 'true'});
        var $dialog = $('<div>').addClass('modal-dialog modal-dialog-centered');
        var $content = $('<div>').addClass('modal-content');
        var $form = $('<form>').attr('id', formId);
        var $header = $('<div>').addClass('modal-header')
            .append($('<h5>').addClass('modal-title').attr('id', titleId).append($('<i>').addClass('fas fa-sun me-2').attr('aria-hidden', 'true'), document.createTextNode(title)))
            .append($('<button>').attr({type: 'button', 'data-bs-dismiss': 'modal', 'aria-label': '閉じる'}).addClass('btn-close'));
        var $body = $('<div>').addClass('modal-body');
        if (editing) {
            $body.append($('<input>').attr({type: 'hidden'}).addClass('changeSunMoonWidgetId'));
        } else {
            $body.append($('<input>').attr({type: 'hidden'}).addClass('registerSunMoonWidgetLocation'));
        }
        $body.append(
            $('<div>').addClass('mb-3')
                .append($('<label>').addClass('form-label').text('見出し'))
                .append($('<input>').attr({type: 'text', maxlength: '32', required: 'required'}).addClass('form-control ' + prefix + 'SunMoonTitle').val('Sun / Moon')),
            $('<div>').addClass('mb-3')
                .append($('<label>').addClass('form-label').text('地域'))
                .append($('<input>').attr({type: 'text', maxlength: '80', required: 'required', placeholder: '広島市'}).addClass('form-control ' + prefix + 'SunMoonLocation'))
                .append($('<div>').addClass('form-text').text('Weatherと同じ地域検索を使用します。市区町村名などで入力してください。')),
            sizeFields(prefix),
            $('<div>').addClass('form-text mt-3').text('日の出・日の入りはPHPの標準計算、月齢・月相はDashboard向けの簡易計算です。')
        );
        var $footer = $('<div>').addClass('modal-footer');
        if (editing) {
            $footer.append($('<button>').attr({type: 'button'}).addClass('btn btn-outline-danger me-auto delete-sun-moon-widget').text('削除'));
        }
        $footer.append(
            $('<button>').attr({type: 'button', 'data-bs-dismiss': 'modal'}).addClass('btn btn-secondary').text('閉じる'),
            $('<button>').attr({type: 'submit'}).addClass('btn btn-primary').text(editing ? '保存' : '追加')
        );
        $form.append($header, $body, $footer);
        $content.append($form);
        $dialog.append($content);
        return $modal.append($dialog);
    }

    function addModals() {
        if ($('#registerSunMoonWidget').length === 0) {
            $('body').append(makeModal('registerSunMoonWidget', 'registerSunMoonWidgetForm', 'Sun / Moon Widgetを追加', 'register', false));
        }
        if ($('#changeSunMoonWidget').length === 0) {
            $('body').append(makeModal('changeSunMoonWidget', 'changeSunMoonWidgetForm', 'Sun / Moon Widgetを編集', 'change', true));
        }
        var location = currentLocation();
        if (location !== null) {
            $('.registerSunMoonWidgetLocation').val(String(location));
        }
    }
    function makeCard(widget) {
        var id = String(widget.widget_id || '');
        var style = String(widget.widget_style || 'info');
        var config = common.widgetConfig(widget);
        var title = String(config.title || 'Sun / Moon');
        var $card = $('<section>')
            .addClass(widthClass(widget.widget_width) + ' dashboard-widget information-widget-card sun-moon-card')
            .attr({
                'data-dashboard-widget-id': id,
                'data-dashboard-widget-type': 'sun_moon',
                'data-dashboard-widget-location': String(widget.widget_location),
                'data-dashboard-widget-sort-order': String(widget.widget_sort_order),
                'data-widget-width': String(widget.widget_width),
                'data-widget-height': String(widget.widget_height),
                role: 'region',
                'aria-labelledby': 'sun-moon-title-' + id,
                'aria-busy': 'true'
            })
            .data('sun-moon-widget', widget);
        var $inner = $('<div>').addClass('sun-moon-card-inner information-widget-inner').appendTo($card);
        var $header = $('<div>').addClass('text-bg-' + style + ' sun-moon-card-header information-widget-header').appendTo($inner);
        $('<button>').attr({type: 'button', draggable: 'false', 'aria-describedby': 'widget-sort-help', 'aria-label': 'このWidgetを並び替え', 'aria-pressed': 'false', title: 'ここを掴んで並び替え'})
            .addClass('btn btn-link widget-drag-handle').append($('<i>').addClass('fas fa-grip-lines').attr('aria-hidden', 'true')).appendTo($header);
        $('<small>').addClass('sun-moon-card-title widget-title-text information-widget-title').attr('id', 'sun-moon-title-' + id).text(title).appendTo($header);
        $('<button>').attr({type: 'button', 'aria-label': 'このSun / Moon Widgetを編集', 'data-bs-toggle': 'modal', 'data-bs-target': '#changeSunMoonWidget'})
            .addClass('btn btn-link sun-moon-widget-edit-trigger information-widget-action').append($('<i>').addClass('fas fa-edit').attr('aria-hidden', 'true')).appendTo($header);
        $('<button>').attr({type: 'button', 'aria-label': 'Sun / Moon情報を更新', title: 'Sun / Moon情報を更新'})
            .addClass('btn btn-link sun-moon-refresh-trigger information-widget-action').append($('<i>').addClass('fas fa-sync-alt').attr('aria-hidden', 'true')).appendTo($header);
        $('<div>').addClass('sun-moon-card-body information-widget-body').attr('aria-live', 'polite').appendTo($inner);
        common.setState($card, '.sun-moon-card-body', 'Sun / Moon情報を計算しています', true);
        return $card;
    }
    function formatDate(value, includeTime) {
        var date = new Date(String(value || ''));
        if (isNaN(date.getTime())) { return '—'; }
        try {
            var options = includeTime ? {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'} : {month: 'numeric', day: 'numeric'};
            return new Intl.DateTimeFormat('ja-JP', options).format(date);
        } catch (e) {
            return String(value || '');
        }
    }

    function sunTime(value) {
        value = String(value || '');
        return /^\d{2}:\d{2}$/.test(value) ? value : '—';
    }

    function renderSunMoon($card, info) {
        if (!info || !info.moon) {
            common.setState($card, '.sun-moon-card-body', 'Sun / Moon情報を表示出来ませんでした。', false);
            return;
        }
        var moon = info.moon;
        var $body = $('<div>').addClass('sun-moon-card-body information-widget-body').attr('aria-live', 'polite');
        $body.append($('<div>').addClass('sun-moon-location information-widget-location').text(String(info.location_name || '')));

        var $sun = $('<div>').addClass('sun-moon-sun');
        $sun.append(
            $('<div>').addClass('sun-moon-sun-item')
                .append($('<i>').addClass('fas fa-sun').attr('aria-hidden', 'true'))
                .append($('<div>').append($('<div>').addClass('small').text('日の出'), $('<div>').addClass('sun-moon-sun-time').text(sunTime(info.sunrise)))),
            $('<div>').addClass('sun-moon-sun-item')
                .append($('<i>').addClass('fas fa-cloud-sun').attr('aria-hidden', 'true'))
                .append($('<div>').append($('<div>').addClass('small').text('日の入り'), $('<div>').addClass('sun-moon-sun-time').text(sunTime(info.sunset))))
        );
        $body.append($sun);

        var $moon = $('<div>').addClass('sun-moon-moon');
        $moon.append(
            $('<div>').addClass('sun-moon-moon-icon').append($('<i>').addClass('fas fa-moon').attr('aria-hidden', 'true')),
            $('<div>').addClass('sun-moon-phase').text(String(moon.phase_label || '月相不明')),
            $('<div>').addClass('sun-moon-meta')
                .append($('<span>').text('月齢 ' + String(moon.age_days !== undefined ? moon.age_days : '—')))
                .append($('<span>').text('明るさ ' + String(moon.illumination_percent !== undefined ? moon.illumination_percent : '—') + '%'))
        );
        $body.append($moon);

        $body.append($('<div>').addClass('sun-moon-full').text('次の満月まで 約' + String(moon.days_until_full_moon !== undefined ? moon.days_until_full_moon : '—') + '日'));
        var twilight = sunTime(info.civil_twilight_begin) + ' ～ ' + sunTime(info.civil_twilight_end);
        var $extra = $('<div>').addClass('sun-moon-extra')
            .append($('<div>').text('市民薄明 ' + twilight))
            .append($('<div>').text('南中 ' + sunTime(info.solar_transit)))
            .append($('<div>').text('次の満月 ' + formatDate(moon.next_full_moon_at, true)))
            .append($('<div>').text('Timezone ' + String(info.timezone || '')));
        $body.append($extra);
        $body.append($('<div>').addClass('sun-moon-note').text('月齢・月相・次の満月は簡易計算による目安です。'));
        common.appendFooter($body, {
            updatedAt: info.updated_at,
            updatedLabel: '計算',
            sourceLabel: 'Local calculation'
        });
        $card.attr('aria-busy', 'false').find('.sun-moon-card-body').replaceWith($body);
    }

    function loadSunMoon($card, manual) {
        var widgetId = String($card.attr('data-dashboard-widget-id') || '');
        if (!/^\d+$/.test(widgetId)) { return; }
        var $button = $card.find('.sun-moon-refresh-trigger');
        if ($card.data('information-read-pending') === true || $button.data('request-pending') === true) { return; }
        if (manual) { $button.data('request-pending', true).prop('disabled', true).find('i').addClass('fa-spin'); }
        $card.data('information-read-pending', true);
        common.setState($card, '.sun-moon-card-body', 'Sun / Moon情報を計算しています', true);
        var core = window.IGuguruDashboardCore;
        var payload = {widget_id: widgetId};
        var request = core && typeof core.scheduleDashboardRead === 'function'
            ? core.scheduleDashboardRead('sunmoon.current', payload, 5000, $card[0], manual === true)
            : apiRequest('sunmoon.current', payload, 5000);
        request
            .done(function (data) {
                var result = responseData(data);
                if (result && result.sun_moon) { renderSunMoon($card, result.sun_moon); }
                else { common.setState($card, '.sun-moon-card-body', 'Sun / Moon情報を表示出来ませんでした。', false); }
            })
            .fail(function (xhr, status) {
                common.setState($card, '.sun-moon-card-body', 'Sun / Moon情報を表示出来ませんでした。', false);
                if (manual) { showNotice(errorMessage(xhr, status), 'danger'); }
            })
            .always(function () {
                $card.data('information-read-pending', false);
                if (manual) { $button.data('request-pending', false).prop('disabled', false).find('i').removeClass('fa-spin'); }
            });
    }

    function loadWidgets() {
        var location = currentLocation();
        if (location === null) { return; }
        common.initialWidgetList(location)
            .done(function (data) {
                var result = responseData(data);
                var widgets = result && $.isArray(result.widgets) ? result.widgets : [];
                widgets.forEach(function (widget) {
                    if (String(widget.widget_type || '') !== 'sun_moon') { return; }
                    if ($('[data-dashboard-widget-id="' + String(widget.widget_id) + '"]').length > 0) { return; }
                    var $card = makeCard(widget);
                    insertCard($card);
                    loadSunMoon($card, false);
                });
            });
    }

    function payload(prefix) {
        return {
            sun_moon_title: $('.' + prefix + 'SunMoonTitle').val(),
            sun_moon_location: $('.' + prefix + 'SunMoonLocation').val(),
            widget_style: $('.' + prefix + 'SunMoonStyle').val(),
            widget_width: $('.' + prefix + 'SunMoonWidth').val(),
            widget_height: $('.' + prefix + 'SunMoonHeight').val()
        };
    }
    function bindEvents() {
        $(document)
            .off('click' + namespace, '[data-drawer-modal-target="#registerSunMoonWidget"]')
            .on('click' + namespace, '[data-drawer-modal-target="#registerSunMoonWidget"]', function () {
                var location = currentLocation();
                if (location !== null) { $('.registerSunMoonWidgetLocation').val(String(location)); }
            })
            .off('submit' + namespace, '#registerSunMoonWidgetForm')
            .on('submit' + namespace, '#registerSunMoonWidgetForm', function (event) {
                event.preventDefault();
                var data = payload('register');
                data.widget_location = $('.registerSunMoonWidgetLocation').val();
                common.submitReload($(this), 'widget.sunmoon.create', data, 8000);
            })
            .off('click' + namespace, '.sun-moon-widget-edit-trigger')
            .on('click' + namespace, '.sun-moon-widget-edit-trigger', function () {
                var $card = $(this).closest('.sun-moon-card');
                var widget = $card.data('sun-moon-widget') || {};
                var config = common.widgetConfig(widget);
                $('.changeSunMoonWidgetId').val(String(widget.widget_id || $card.attr('data-dashboard-widget-id') || ''));
                $('.changeSunMoonTitle').val(String(config.title || 'Sun / Moon'));
                $('.changeSunMoonLocation').val(String(config.location_query || ''));
                $('.changeSunMoonStyle').val(String(widget.widget_style || 'info'));
                $('.changeSunMoonWidth').val(String(widget.widget_width || $card.attr('data-widget-width') || '1'));
                $('.changeSunMoonHeight').val(String(widget.widget_height || $card.attr('data-widget-height') || '1'));
            })
            .off('submit' + namespace, '#changeSunMoonWidgetForm')
            .on('submit' + namespace, '#changeSunMoonWidgetForm', function (event) {
                event.preventDefault();
                var data = payload('change');
                data.widget_id = $('.changeSunMoonWidgetId').val();
                common.submitReload($(this), 'widget.sunmoon.update', data, 8000);
            })
            .off('click' + namespace, '.delete-sun-moon-widget')
            .on('click' + namespace, '.delete-sun-moon-widget', function () {
                var widgetId = String($('.changeSunMoonWidgetId').val() || '');
                var $button = $(this);
                if (!/^\d+$/.test(widgetId) || !window.confirm('このSun / Moon Widgetを削除しますか？') || $button.data('request-pending') === true) { return; }
                $button.data('request-pending', true).prop('disabled', true);
                apiRequest('widget.sunmoon.delete', {widget_id: widgetId}, 5000)
                    .done(function (response) {
                        if (responseData(response)) { window.location.reload(); }
                        else { showNotice('Sun / Moon Widgetを削除出来ませんでした', 'danger'); }
                    })
                    .fail(function (xhr, status) { showNotice(errorMessage(xhr, status), 'danger'); })
                    .always(function () { $button.data('request-pending', false).prop('disabled', false); });
            })
            .off('click' + namespace, '.sun-moon-refresh-trigger')
            .on('click' + namespace, '.sun-moon-refresh-trigger', function () {
                loadSunMoon($(this).closest('.sun-moon-card'), true);
            });
    }

    function init() {
        addStyles();
        addModals();
        addCatalogTile();
        bindEvents();
        loadWidgets();
    }

    $(init);
}(jQuery, window, document));

/* V1.15-C: Air Quality / UV Widget. */
(function ($, window, document) {
    'use strict';

    var namespace = '.iguguruAirQualityWidget';
    var common = window.iGuguruInformationWidgetCommon;
    var apiRequest = common.apiRequest;
    var responseData = common.responseData;
    var showNotice = common.showNotice;
    var errorMessage = common.errorMessage;
    var currentLocation = common.currentLocation;
    var widthClass = common.widthClass;
    var insertCard = common.insertCard;
    var widgetConfig = common.widgetConfig;
    function addStyles() {
        if ($('#v115c-air-quality-styles').length > 0) { return; }
        var css = ''
            + '.air-quality-card-inner{height:100%;border:1px solid var(--bs-border-color);border-radius:.4rem;overflow:hidden;background:var(--bs-body-bg)}'
            + '.air-quality-card-header{min-height:2.45rem;display:flex;align-items:center;gap:.2rem;padding:.25rem .35rem}'
            + '.air-quality-card-header .widget-drag-handle,.air-quality-card-header .air-quality-widget-edit-trigger,.air-quality-card-header .air-quality-refresh-trigger{padding:.2rem .35rem;color:inherit;text-decoration:none}'
            + '.air-quality-card-title{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}'
            + '.air-quality-card-body{padding:.72rem .78rem;min-height:9.3rem;display:flex;flex-direction:column;gap:.58rem}'
            + '.air-quality-location{font-size:.8rem;color:var(--bs-secondary-color);overflow-wrap:anywhere}'
            + '.air-quality-main{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:.5rem}'
            + '.air-quality-main-item{padding:.55rem .6rem;border-radius:.4rem;background:var(--bs-tertiary-bg)}'
            + '.air-quality-main-label{font-size:.72rem;color:var(--bs-secondary-color);font-weight:600;letter-spacing:.02em}'
            + '.air-quality-main-value{display:flex;align-items:baseline;gap:.35rem;margin-top:.08rem}'
            + '.air-quality-number{font-size:1.65rem;font-weight:700;line-height:1;font-variant-numeric:tabular-nums}'
            + '.air-quality-state{font-size:.82rem;font-weight:600;overflow-wrap:anywhere}'
            + '.air-quality-pm{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:.45rem}'
            + '.air-quality-pm-item{display:flex;justify-content:space-between;gap:.5rem;padding:.4rem .5rem;border:1px solid var(--bs-border-color);border-radius:.35rem;font-size:.85rem}'
            + '.air-quality-pm-value{font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}'
            + '.air-quality-extra{display:none;font-size:.76rem;color:var(--bs-secondary-color);line-height:1.45}'
            + '.air-quality-card[data-widget-height="2"] .air-quality-extra{display:block}'
            + '@media (max-width:575.98px){.air-quality-card-body{min-height:8.7rem;padding:.65rem}.air-quality-main{gap:.35rem}.air-quality-main-item{padding:.48rem}.air-quality-number{font-size:1.45rem}.air-quality-pm{gap:.35rem}}';
        $('<style>').attr('id', 'v115c-air-quality-styles').text(css).appendTo('head');
    }

    function addCatalogTile() {
        var $grid = $('#widgetCatalog-information .widget-catalog-grid').first();
        if ($grid.length === 0 || $grid.find('[data-drawer-modal-target="#registerAirQualityWidget"]').length > 0) { return; }
        var $button = $('<button>')
            .attr({type: 'button', 'data-drawer-modal-target': '#registerAirQualityWidget'})
            .addClass('btn btn-link text-muted drawer-menu-action drawer-item widget-catalog-tile w-100')
            .append($('<span>').addClass('drawer-item-icon').append($('<i>').addClass('fas fa-wind fa-fw').attr('aria-hidden', 'true')))
            .append($('<span>').addClass('drawer-item-label').text('Air Quality'));
        if (currentLocation() === null) {
            $button.prop('disabled', true).attr('title', 'Dashboardタブで追加できます');
        }
        $grid.append($button);
    }

    function option(value, label, selected) {
        return $('<option>').val(value).text(label).prop('selected', selected === true);
    }

    function sizeFields(prefix) {
        var $row = $('<div>').addClass('row g-2');
        var $width = $('<select>').addClass('form-select ' + prefix + 'AirQualityWidth')
            .append(option('1', '1列', true), option('2', '2列'), option('3', '3列'), option('4', '全幅'));
        var $height = $('<select>').addClass('form-select ' + prefix + 'AirQualityHeight')
            .append(option('1', '標準', true), option('2', '縦2段'));
        var $style = $('<select>').addClass('form-select ' + prefix + 'AirQualityStyle')
            .append(
                option('success', 'success', true), option('info', 'info'), option('primary', 'primary'),
                option('warning', 'warning'), option('secondary', 'secondary'), option('dark', 'dark'), option('danger', 'danger')
            );
        $row.append(
            $('<div>').addClass('col-12 col-sm-4').append($('<label>').addClass('form-label').text('横幅'), $width),
            $('<div>').addClass('col-12 col-sm-4').append($('<label>').addClass('form-label').text('縦幅'), $height),
            $('<div>').addClass('col-12 col-sm-4').append($('<label>').addClass('form-label').text('見出し色'), $style)
        );
        return $row;
    }

    function makeModal(id, formId, title, prefix, editing) {
        var titleId = id + 'Title';
        var $modal = $('<div>').addClass('modal fade').attr({id: id, tabindex: '-1', 'aria-labelledby': titleId, 'aria-hidden': 'true'});
        var $dialog = $('<div>').addClass('modal-dialog modal-dialog-centered');
        var $content = $('<div>').addClass('modal-content');
        var $form = $('<form>').attr('id', formId);
        var $header = $('<div>').addClass('modal-header')
            .append($('<h5>').addClass('modal-title').attr('id', titleId).append($('<i>').addClass('fas fa-wind me-2').attr('aria-hidden', 'true'), document.createTextNode(title)))
            .append($('<button>').attr({type: 'button', 'data-bs-dismiss': 'modal', 'aria-label': '閉じる'}).addClass('btn-close'));
        var $body = $('<div>').addClass('modal-body');
        if (editing) {
            $body.append($('<input>').attr({type: 'hidden'}).addClass('changeAirQualityWidgetId'));
        } else {
            $body.append($('<input>').attr({type: 'hidden'}).addClass('registerAirQualityWidgetLocation'));
        }
        $body.append(
            $('<div>').addClass('mb-3')
                .append($('<label>').addClass('form-label').text('見出し'))
                .append($('<input>').attr({type: 'text', maxlength: '32', required: 'required'}).addClass('form-control ' + prefix + 'AirQualityTitle').val('Air Quality')),
            $('<div>').addClass('mb-3')
                .append($('<label>').addClass('form-label').text('地域'))
                .append($('<input>').attr({type: 'text', maxlength: '80', required: 'required', placeholder: '広島市'}).addClass('form-control ' + prefix + 'AirQualityLocation'))
                .append($('<div>').addClass('form-text').text('Weather / Sun & Moonと同じ地域検索を使用します。')),
            sizeFields(prefix),
            $('<div>').addClass('form-text mt-3').text('US AQI・PM2.5・PM10・UV IndexをOpen-Meteo / CAMSから取得します。')
        );
        var $footer = $('<div>').addClass('modal-footer');
        if (editing) {
            $footer.append($('<button>').attr({type: 'button'}).addClass('btn btn-outline-danger me-auto delete-air-quality-widget').text('削除'));
        }
        $footer.append(
            $('<button>').attr({type: 'button', 'data-bs-dismiss': 'modal'}).addClass('btn btn-secondary').text('閉じる'),
            $('<button>').attr({type: 'submit'}).addClass('btn btn-primary').text(editing ? '保存' : '追加')
        );
        $form.append($header, $body, $footer);
        $content.append($form);
        $dialog.append($content);
        return $modal.append($dialog);
    }

    function addModals() {
        if ($('#registerAirQualityWidget').length === 0) {
            $('body').append(makeModal('registerAirQualityWidget', 'registerAirQualityWidgetForm', 'Air Quality Widgetを追加', 'register', false));
        }
        if ($('#changeAirQualityWidget').length === 0) {
            $('body').append(makeModal('changeAirQualityWidget', 'changeAirQualityWidgetForm', 'Air Quality Widgetを編集', 'change', true));
        }
        var location = currentLocation();
        if (location !== null) {
            $('.registerAirQualityWidgetLocation').val(String(location));
        }
    }
    function makeCard(widget) {
        var id = String(widget.widget_id || '');
        var style = String(widget.widget_style || 'success');
        var config = widgetConfig(widget);
        var title = String(config.title || 'Air Quality');
        var $card = $('<section>')
            .addClass(widthClass(widget.widget_width) + ' dashboard-widget information-widget-card air-quality-card')
            .attr({
                'data-dashboard-widget-id': id,
                'data-dashboard-widget-type': 'air_quality',
                'data-dashboard-widget-location': String(widget.widget_location),
                'data-dashboard-widget-sort-order': String(widget.widget_sort_order),
                'data-widget-width': String(widget.widget_width),
                'data-widget-height': String(widget.widget_height),
                role: 'region',
                'aria-labelledby': 'air-quality-title-' + id,
                'aria-busy': 'true'
            })
            .data('air-quality-widget', widget);
        var $inner = $('<div>').addClass('air-quality-card-inner information-widget-inner').appendTo($card);
        var $header = $('<div>').addClass('text-bg-' + style + ' air-quality-card-header information-widget-header').appendTo($inner);
        $('<button>').attr({type: 'button', draggable: 'false', 'aria-describedby': 'widget-sort-help', 'aria-label': 'このWidgetを並び替え', 'aria-pressed': 'false', title: 'ここを掴んで並び替え'})
            .addClass('btn btn-link widget-drag-handle').append($('<i>').addClass('fas fa-grip-lines').attr('aria-hidden', 'true')).appendTo($header);
        $('<small>').addClass('air-quality-card-title widget-title-text information-widget-title').attr('id', 'air-quality-title-' + id).text(title).appendTo($header);
        $('<button>').attr({type: 'button', 'aria-label': 'このAir Quality Widgetを編集', 'data-bs-toggle': 'modal', 'data-bs-target': '#changeAirQualityWidget'})
            .addClass('btn btn-link air-quality-widget-edit-trigger information-widget-action').append($('<i>').addClass('fas fa-edit').attr('aria-hidden', 'true')).appendTo($header);
        $('<button>').attr({type: 'button', 'aria-label': 'Air Quality情報を更新', title: 'Air Quality情報を更新'})
            .addClass('btn btn-link air-quality-refresh-trigger information-widget-action').append($('<i>').addClass('fas fa-sync-alt').attr('aria-hidden', 'true')).appendTo($header);
        $('<div>').addClass('air-quality-card-body information-widget-body').attr('aria-live', 'polite').appendTo($inner);
        common.setState($card, '.air-quality-card-body', '大気情報を取得しています', true);
        return $card;
    }
    function observedText(value) { return common.formatTimestamp(value, true); }

    function numberText(value, digits) {
        var number = Number(value);
        if (!isFinite(number)) { return '—'; }
        return digits === 0 ? String(Math.round(number)) : number.toFixed(digits).replace(/\.0$/, '');
    }

    function renderAirQuality($card, info) {
        if (!info || info.us_aqi === undefined) {
            common.setState($card, '.air-quality-card-body', '大気情報を表示出来ませんでした。', false);
            return;
        }

        var $body = $('<div>').addClass('air-quality-card-body information-widget-body').attr('aria-live', 'polite');
        $body.append($('<div>').addClass('air-quality-location information-widget-location').text(String(info.location_name || '')));

        var $main = $('<div>').addClass('air-quality-main');
        $main.append(
            $('<div>').addClass('air-quality-main-item')
                .append($('<div>').addClass('air-quality-main-label').text('US AQI'))
                .append($('<div>').addClass('air-quality-main-value')
                    .append($('<span>').addClass('air-quality-number').text(numberText(info.us_aqi, 0)))
                    .append($('<span>').addClass('air-quality-state').text(String(info.aqi_label || '')))),
            $('<div>').addClass('air-quality-main-item')
                .append($('<div>').addClass('air-quality-main-label').text('UV INDEX'))
                .append($('<div>').addClass('air-quality-main-value')
                    .append($('<span>').addClass('air-quality-number').text(numberText(info.uv_index, 1)))
                    .append($('<span>').addClass('air-quality-state').text(String(info.uv_label || ''))))
        );
        $body.append($main);

        var $pm = $('<div>').addClass('air-quality-pm');
        $pm.append(
            $('<div>').addClass('air-quality-pm-item').append($('<span>').text('PM2.5'), $('<span>').addClass('air-quality-pm-value').text(numberText(info.pm2_5, 1) + ' μg/m³')),
            $('<div>').addClass('air-quality-pm-item').append($('<span>').text('PM10'), $('<span>').addClass('air-quality-pm-value').text(numberText(info.pm10, 1) + ' μg/m³'))
        );
        $body.append($pm);

        var $extra = $('<div>').addClass('air-quality-extra')
            .append($('<div>').text('観測時刻 ' + observedText(info.observed_at)))
            .append($('<div>').text('Timezone ' + String(info.timezone || '')))
            .append($('<div>').text('Cache 15分 / 取得失敗時は最大24時間のCacheを表示'));
        $body.append($extra);

        if (info.stale === true) {
            common.appendStale($body);
        }
        common.appendFooter($body, {
            updatedAt: info.observed_at || info.updated_at,
            updatedLabel: '観測',
            sourceLabel: 'Open-Meteo / CAMS',
            sourceHref: 'https://open-meteo.com/en/docs/air-quality-api'
        });
        $card.attr('aria-busy', 'false').find('.air-quality-card-body').replaceWith($body);
    }

    function loadAirQuality($card, manual) {
        var widgetId = String($card.attr('data-dashboard-widget-id') || '');
        if (!/^\d+$/.test(widgetId)) { return; }
        var $button = $card.find('.air-quality-refresh-trigger');
        if ($card.data('information-read-pending') === true || $button.data('request-pending') === true) { return; }
        if (manual) { $button.data('request-pending', true).prop('disabled', true).find('i').addClass('fa-spin'); }
        $card.data('information-read-pending', true);
        common.setState($card, '.air-quality-card-body', '大気情報を取得しています', true);
        var core = window.IGuguruDashboardCore;
        var payload = {widget_id: widgetId, force: manual ? '1' : '0'};
        var request = core && typeof core.scheduleDashboardRead === 'function'
            ? core.scheduleDashboardRead('airquality.current', payload, 7000, $card[0], manual === true)
            : apiRequest('airquality.current', payload, 7000);
        request
            .done(function (data) {
                var result = responseData(data);
                if (result && result.air_quality) { renderAirQuality($card, result.air_quality); }
                else { common.setState($card, '.air-quality-card-body', '大気情報を表示出来ませんでした。', false); }
            })
            .fail(function (xhr, status) {
                common.setState($card, '.air-quality-card-body', '大気情報を表示出来ませんでした。', false);
                if (manual) { showNotice(errorMessage(xhr, status), 'danger'); }
            })
            .always(function () {
                $card.data('information-read-pending', false);
                if (manual) { $button.data('request-pending', false).prop('disabled', false).find('i').removeClass('fa-spin'); }
            });
    }

    function loadWidgets() {
        var location = currentLocation();
        if (location === null) { return; }
        common.initialWidgetList(location)
            .done(function (data) {
                var result = responseData(data);
                var widgets = result && $.isArray(result.widgets) ? result.widgets : [];
                widgets.forEach(function (widget) {
                    if (String(widget.widget_type || '') !== 'air_quality') { return; }
                    if ($('[data-dashboard-widget-id="' + String(widget.widget_id) + '"]').length > 0) { return; }
                    var $card = makeCard(widget);
                    insertCard($card);
                    loadAirQuality($card, false);
                });
            });
    }

    function payload(prefix) {
        return {
            air_quality_title: $('.' + prefix + 'AirQualityTitle').val(),
            air_quality_location: $('.' + prefix + 'AirQualityLocation').val(),
            widget_style: $('.' + prefix + 'AirQualityStyle').val(),
            widget_width: $('.' + prefix + 'AirQualityWidth').val(),
            widget_height: $('.' + prefix + 'AirQualityHeight').val()
        };
    }
    function bindEvents() {
        $(document)
            .off('click' + namespace, '[data-drawer-modal-target="#registerAirQualityWidget"]')
            .on('click' + namespace, '[data-drawer-modal-target="#registerAirQualityWidget"]', function () {
                var location = currentLocation();
                if (location !== null) { $('.registerAirQualityWidgetLocation').val(String(location)); }
            })
            .off('submit' + namespace, '#registerAirQualityWidgetForm')
            .on('submit' + namespace, '#registerAirQualityWidgetForm', function (event) {
                event.preventDefault();
                var data = payload('register');
                data.widget_location = $('.registerAirQualityWidgetLocation').val();
                common.submitReload($(this), 'widget.airquality.create', data, 8000);
            })
            .off('click' + namespace, '.air-quality-widget-edit-trigger')
            .on('click' + namespace, '.air-quality-widget-edit-trigger', function () {
                var $card = $(this).closest('.air-quality-card');
                var widget = $card.data('air-quality-widget') || {};
                var config = widgetConfig(widget);
                $('.changeAirQualityWidgetId').val(String(widget.widget_id || $card.attr('data-dashboard-widget-id') || ''));
                $('.changeAirQualityTitle').val(String(config.title || 'Air Quality'));
                $('.changeAirQualityLocation').val(String(config.location_query || ''));
                $('.changeAirQualityStyle').val(String(widget.widget_style || 'success'));
                $('.changeAirQualityWidth').val(String(widget.widget_width || $card.attr('data-widget-width') || '1'));
                $('.changeAirQualityHeight').val(String(widget.widget_height || $card.attr('data-widget-height') || '1'));
            })
            .off('submit' + namespace, '#changeAirQualityWidgetForm')
            .on('submit' + namespace, '#changeAirQualityWidgetForm', function (event) {
                event.preventDefault();
                var data = payload('change');
                data.widget_id = $('.changeAirQualityWidgetId').val();
                common.submitReload($(this), 'widget.airquality.update', data, 8000);
            })
            .off('click' + namespace, '.delete-air-quality-widget')
            .on('click' + namespace, '.delete-air-quality-widget', function () {
                var widgetId = String($('.changeAirQualityWidgetId').val() || '');
                var $button = $(this);
                if (!/^\d+$/.test(widgetId) || !window.confirm('このAir Quality Widgetを削除しますか？') || $button.data('request-pending') === true) { return; }
                $button.data('request-pending', true).prop('disabled', true);
                apiRequest('widget.airquality.delete', {widget_id: widgetId}, 5000)
                    .done(function (response) {
                        if (responseData(response)) { window.location.reload(); }
                        else { showNotice('Air Quality Widgetを削除出来ませんでした', 'danger'); }
                    })
                    .fail(function (xhr, status) { showNotice(errorMessage(xhr, status), 'danger'); })
                    .always(function () { $button.data('request-pending', false).prop('disabled', false); });
            })
            .off('click' + namespace, '.air-quality-refresh-trigger')
            .on('click' + namespace, '.air-quality-refresh-trigger', function () {
                loadAirQuality($(this).closest('.air-quality-card'), true);
            });
    }

    function init() {
        addStyles();
        addModals();
        addCatalogTile();
        bindEvents();
        loadWidgets();
    }

    $(init);
}(jQuery, window, document));


/* V1.15-E: Information Widget smartphone / theme / height visual finalization. */
(function ($, window, document) {
    'use strict';

    function installVisualStyles() {
        if ($('#v115e-information-widget-visual-styles').length > 0) { return; }
        var css = ''
            + '.dashboard-grid>.information-widget-card{margin-bottom:0}'
            + '.dashboard-grid>.information-widget-card .information-widget-inner{height:100%;min-height:0;background:var(--bs-body-bg,#fff);color:var(--bs-body-color,#212529);border-color:var(--bs-border-color,rgba(var(--bs-body-color-rgb,33,37,41),.18))}'
            + '.information-widget-card .information-widget-header{box-sizing:border-box;height:44px;min-height:44px;max-height:44px;padding:0 4px 0 8px;gap:0;line-height:1}'
            + '.information-widget-card .information-widget-title{flex:1 1 auto;min-width:0;margin-left:3px;font-size:80%;font-weight:400;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
            + '.information-widget-card .information-widget-header .widget-drag-handle,.information-widget-card .information-widget-action{display:inline-flex;flex:0 0 44px;width:44px;min-width:44px;height:44px;min-height:44px;padding:0 4px;align-items:center;justify-content:center;color:inherit!important;line-height:1;text-decoration:none;touch-action:manipulation}'
            + '.information-widget-card .information-widget-header .widget-drag-handle:focus-visible,.information-widget-card .information-widget-action:focus-visible{outline:3px solid currentColor;outline-offset:-5px;border-radius:3px}'
            + '.information-widget-card .information-widget-body{box-sizing:border-box;width:100%;max-width:100%;min-height:0;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;color:var(--bs-body-color,#212529)}'
            + '.information-widget-card .text-muted,.information-widget-card .information-widget-location,.information-widget-card .information-widget-footer,.information-widget-card .earthquake-time,.information-widget-card .earthquake-extra,.information-widget-card .sun-moon-location,.information-widget-card .sun-moon-meta,.information-widget-card .sun-moon-extra,.information-widget-card .sun-moon-note,.information-widget-card .air-quality-location,.information-widget-card .air-quality-main-label,.information-widget-card .air-quality-extra{color:var(--bs-secondary-color,#6c757d)!important}'
            + '.information-widget-card .earthquake-tsunami,.information-widget-card .sun-moon-sun-item,.information-widget-card .sun-moon-full,.information-widget-card .air-quality-main-item{background:var(--bs-tertiary-bg,rgba(var(--bs-body-color-rgb,33,37,41),.06));color:var(--bs-body-color,#212529)}'
            + '.information-widget-card .air-quality-pm-item,.information-widget-card .weather-day{border-color:var(--bs-border-color,rgba(var(--bs-body-color-rgb,33,37,41),.15))}'
            + '.information-widget-footer{min-width:0;flex-wrap:wrap;row-gap:.2rem}'
            + '.information-widget-footer .information-widget-updated{flex:0 0 auto;white-space:nowrap}'
            + '.information-widget-footer .information-widget-source{min-width:0;margin-left:auto;overflow-wrap:anywhere}'
            + '.information-widget-footer .information-widget-source a{overflow-wrap:anywhere}'
            + '.dashboard-grid>.information-widget-card[data-widget-height="1"] .information-widget-body{max-height:calc(320px - 44px)}'
            + '.dashboard-grid>.information-widget-card[data-widget-height="2"] .information-widget-body{max-height:none}'
            + '@media (min-width:768px) and (max-width:991.98px){.dashboard-grid>.information-widget-card[data-widget-height="1"] .information-widget-body{max-height:calc(320px - 44px)}}'
            + '@media (max-width:767.98px){.dashboard-grid>.information-widget-card{width:100%;min-width:0}.dashboard-grid>.information-widget-card .information-widget-inner{height:auto;min-height:11rem}.dashboard-grid>.information-widget-card .information-widget-body{max-height:none;overflow-y:visible;overscroll-behavior:auto}.information-widget-footer{font-size:.7rem}.information-widget-footer .information-widget-source{max-width:100%}}'
            + '@media (max-width:575.98px){#drawerMenu .widget-catalog-tile{min-height:44px}.information-widget-card .information-widget-body{padding:.65rem}.earthquake-main{gap:.3rem .5rem}.earthquake-location{font-size:1rem}.sun-moon-sun,.air-quality-main,.air-quality-pm{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.sun-moon-sun-item{min-width:0}.sun-moon-sun-time{font-size:1rem}.air-quality-main-value{min-width:0;flex-wrap:wrap}.air-quality-number{font-size:1.45rem}.air-quality-state{font-size:.78rem}.information-widget-stale{font-size:.7rem}}'
            + '@media (max-width:359.98px){.sun-moon-sun,.air-quality-main,.air-quality-pm{grid-template-columns:minmax(0,1fr)}.information-widget-footer{display:block}.information-widget-footer .information-widget-source{margin-top:.2rem;text-align:left}}';
        $('<style>').attr('id', 'v115e-information-widget-visual-styles').text(css).appendTo('head');
    }

    $(installVisualStyles);
}(jQuery, window, document));

/* V1.58.0-D13: Traffic settings; status rendering is a separate step. */
(function ($, window) {
    'use strict';
    $(function () {
        var $modal = $('#registerTrafficWidget');
        if (!$modal.length || $modal.data('traffic-bound')) { return; }
        $modal.data('traffic-bound', true);
        var common = window.iGuguruInformationWidgetCommon;
        var $form = $('#trafficSettingsForm'), $fields = $('#trafficSettingsFields');
        var $provider = $('#trafficProvider'), $options = $('#trafficRouteOptions');
        var $submit = $form.find('button[type="submit"]'), $delete = $('#trafficDelete');
        var epoch = 0, routeEpoch = 0, pending = false, ready = false, widgetId = '', location = null;
        var selected = [], catalog = [], providers = Object.create(null), providerInfo = Object.create(null), read = null, routeRead = null;
        var loading = false, catalogFailed = false, total = 0;
        function validId(v) {
            return typeof v === 'string' && v.length > 0 && new TextEncoder().encode(v).length <= 96 && v.trim() === v && !/[\x00-\x1f\x7f]/.test(v);
        }
        function selection(r) {
            if (!r || typeof r.provider_id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(r.provider_id) || !validId(r.agency_id) || !validId(r.route_id)) { return null; }
            return {provider_id:r.provider_id, agency_id:r.agency_id, route_id:r.route_id};
        }
        function key(r) { return JSON.stringify([r.provider_id,r.agency_id,r.route_id]); }
        function error(message) { $('#trafficSettingsError').text(message || '').prop('hidden', !message); }
        function apiError(response) { return response && response.error && response.error.message || '処理を完了出来ませんでした'; }
        function stopRead() {
            routeEpoch++; epoch++;
            if (read) { read.abort(); read = null; }
            if (routeRead) { routeRead.abort(); routeRead = null; }
        }
        function label(r) {
            return (providers[r.provider_id] || r.provider_id) + ' / ' + (r.label || r.route_id) + (r.agency_name ? ' (' + r.agency_name + ')' : '');
        }
        function controls() {
            $fields.prop('disabled', pending || !ready);
            $submit.prop('disabled', pending || !ready || selected.length < 1 || selected.length > 10);
            $delete.prop('disabled', pending || !ready || !widgetId);
        }
        function renderSelected() {
            var $list = $('#trafficSelectedRoutes').empty();
            $('#trafficSelectedCount').text(selected.length + ' / 10');
            selected.forEach(function (r, index) {
                var $row = $('<div>').addClass('list-group-item d-flex align-items-center gap-2');
                $row.append($('<span>').addClass('flex-grow-1 text-break').text(label(r)));
                $row.append($('<button type="button">').addClass('btn btn-outline-secondary btn-sm').text('解除').attr('aria-label','解除: '+label(r)).on('click',function () {
                    if (pending) { return; } selected.splice(index,1); render();
                }));
                $list.append($row);
            });
            controls();
        }
        function searchText(v) { return String(v || '').normalize('NFKC').toLocaleLowerCase('ja'); }
        function renderOptions() {
            var q = searchText($('#trafficSearch').val()).trim();
            var matches = catalog.filter(function (r) { return searchText([label(r),r.route_id,r.route_short_name,r.route_long_name].join(' ')).includes(q); });
            $options.empty();
            matches.slice(0,100).forEach(function (r) {
                var chosen = selected.some(function (s) { return key(s) === key(r); });
                var $button = $('<button type="button">').addClass('list-group-item list-group-item-action text-break').text((chosen ? '✓ ' : '＋ ') + label(r));
                $button.attr('aria-pressed',chosen ? 'true' : 'false').prop('disabled',pending || (!chosen && selected.length >= 10));
                $button.on('click',function () {
                    if (pending) { return; }
                    var index = selected.findIndex(function (s) { return key(s) === key(r); });
                    if (index >= 0) { selected.splice(index,1); }
                    else if (selected.length < 10) { selected.push(r); }
                    render();
                });
                $options.append($button);
            });
            var summary = $provider.val() ? catalog.length + ' / ' + total + '路線取得・検索結果 ' + matches.length + '件' : '交通事業者を選択してください。';
            if (loading) { summary += '（取得中・検索結果は順次更新）'; }
            if (catalogFailed) { summary += '（一覧取得失敗・再取得してください）'; }
            if (matches.length > 100) { summary += '（先頭100件表示・検索で絞り込み）'; }
            if (providerInfo[$provider.val()] && providerInfo[$provider.val()].kind === 'link_only') { summary += '｜運行情報の自動取得未対応・公式リンクのみ利用可能'; }
            if (providerInfo[$provider.val()] && providerInfo[$provider.val()].kind === 'rail_publication') { summary += '｜公式掲載情報を取得（現在の運行状態は未確認）'; }
            $('#trafficCatalogState').text(summary);
            $('#trafficCatalogRetry').prop('hidden',!catalogFailed);
        }
        function render() { renderSelected(); renderOptions(); }
        function loadRoutes() {
            var mine = ++routeEpoch, id = String($provider.val() || ''), session = epoch;
            if (routeRead) { routeRead.abort(); routeRead = null; }
            catalog = []; total = 0; catalogFailed = false; loading = !!id;
            render();
            if (!id || !Object.prototype.hasOwnProperty.call(providers,id)) { loading = false; render(); return; }
            var seen = new Set();
            function current() { return mine === routeEpoch && session === epoch; }
            function failed() { if (current()) { loading = false; catalogFailed = true; render(); } }
            function page(n) {
                routeRead = common.apiRequest('traffic.routes',{provider_id:id,page:n},15000);
                routeRead.done(function (response) {
                    if (!current()) { return; }
                    var d = common.responseData(response);
                    if (!d || !Array.isArray(d.routes) || d.routes.length > 100 || !Number.isInteger(d.total) || d.total < 0 || d.total > 4096 || d.page !== n || typeof d.has_more !== 'boolean') { failed(); return; }
                    total = d.total;
                    for (var i=0;i<d.routes.length;i++) {
                        var raw = d.routes[i], r = selection(raw);
                        if (!r || r.provider_id !== id || seen.has(key(r))) { failed(); return; }
                        seen.add(key(r));
                        r.label = String(raw.label || r.route_id); r.agency_name = String(raw.agency_name || '');
                        r.route_short_name = String(raw.route_short_name || ''); r.route_long_name = String(raw.route_long_name || '');
                        catalog.push(r);
                        selected = selected.map(function (s) { return key(s) === key(r) ? r : s; });
                    }
                    if (d.has_more && n < 41 && d.routes.length === 100 && catalog.length < total) { render(); page(n+1); }
                    else if (d.has_more || catalog.length !== total) { failed(); }
                    else { loading = false; render(); }
                }).fail(failed);
            }
            page(1);
        }
        function loadProviders(session) {
            read = common.apiRequest('traffic.providers',{},8000);
            read.done(function (response) {
                if (session !== epoch) { return; }
                var d = common.responseData(response);
                if (!d || !Array.isArray(d.providers)) { error(apiError(response)); return; }
                d.providers.forEach(function (p) {
                    if (p && typeof p.provider_id === 'string' && /^[a-z0-9][a-z0-9_-]{0,47}$/.test(p.provider_id) && !Object.prototype.hasOwnProperty.call(providers,p.provider_id)) {
                        providers[p.provider_id] = String(p.name || p.provider_id);
                        providerInfo[p.provider_id] = p;
                        $provider.append($('<option>').val(p.provider_id).text(providers[p.provider_id] + (p.kind === 'link_only' ? '（自動取得未対応）' : p.kind === 'rail_publication' ? '（公式掲載情報）' : '')));
                    }
                });
                ready = true; render();
                if (selected.length && Object.prototype.hasOwnProperty.call(providers,selected[0].provider_id)) { $provider.val(selected[0].provider_id); loadRoutes(); }
            }).fail(function (xhr,status) { if (session === epoch) { error(common.errorMessage(xhr,status)); } });
        }
        $modal.on('show.bs.modal.trafficSettings',function (event) {
            stopRead(); pending = false; ready = false; selected = []; catalog = []; providers = Object.create(null); providerInfo = Object.create(null);
            loading = false; catalogFailed = false; total = 0;
            $form[0].reset(); $provider.empty().append($('<option>').val('').text('事業者を選択')); error('');
            widgetId = String($(event.relatedTarget).attr('data-traffic-edit-id') || ''); location = common.currentLocation();
            $('#trafficSettingsTitle').text(widgetId ? 'Trafficを編集' : 'Trafficを追加');
            $delete.prop('hidden',!widgetId); render();
            var session = epoch;
            if (!widgetId) {
                if (location === null) { error('Dashboardタブで追加してください。'); return; }
                loadProviders(session); return;
            }
            if (!/^[1-9][0-9]*$/.test(widgetId)) { error('Widget IDが不正です。'); return; }
            read = common.apiRequest('widget.traffic.get',{widget_id:widgetId},8000);
            read.done(function (response) {
                if (session !== epoch) { return; }
                var d = common.responseData(response), cfg = d && d.config;
                if (!cfg || cfg.schema !== 1 || !Array.isArray(cfg.routes) || cfg.routes.length < 1 || cfg.routes.length > 10) { error('設定を読み込めませんでした。'); return; }
                selected = cfg.routes.map(selection);
                if (selected.some(function (r) { return !r; }) || new Set(selected.map(key)).size !== selected.length) { selected = []; error('登録路線が不正です。'); return; }
                $('#trafficTitle').val(cfg.title); $('#trafficWidth').val(String(d.widget_width)); $('#trafficHeight').val(String(d.widget_height)); $('#trafficStyle').val(d.widget_style);
                var display = cfg.display || {};
                $('#trafficCompact').prop('checked',display.compact === true); $('#trafficUpdated').prop('checked',display.show_updated_at !== false); $('#trafficOfficial').prop('checked',display.show_official_links !== false);
                render(); loadProviders(session);
            }).fail(function (xhr,status) { if (session === epoch) { error(common.errorMessage(xhr,status)); } });
        }).on('hide.bs.modal.trafficSettings',function (event) {
            if (pending) { event.preventDefault(); return; } stopRead();
        });
        $provider.on('change.trafficSettings',loadRoutes);
        $('#trafficSearch').on('input.trafficSettings',renderOptions);
        $('#trafficCatalogRetry').on('click.trafficSettings',loadRoutes);
        function mutate(action,payload) {
            if (pending || !ready) { return; }
            pending = true; error(''); controls(); renderOptions();
            common.apiRequest(action,payload,90000).done(function (response) {
                var d = common.responseData(response);
                if (!d) { pending = false; controls(); renderOptions(); error(apiError(response)); return; }
                if (action !== 'widget.traffic.update') { window.location.reload(); return; }
                var $card = $('.traffic-card').filter(function () { return $(this).attr('data-dashboard-widget-id') === widgetId; }).first();
                var cfg = d.config;
                if (!$card.length || String(d.widget_id) !== widgetId || !cfg || !Array.isArray(cfg.routes) || !cfg.display || !cfg.routes.every(function(r){return selection(r) && providerInfo[r.provider_id];})) {
                    pending = false; controls(); renderOptions(); error('保存しましたが画面に反映出来ませんでした。画面を再読み込みしてください。'); return;
                }
                var previous;
                try { previous = JSON.parse($card.attr('data-traffic-config')); } catch (e) { previous = {routes:[]}; }
                var routes = cfg.routes.map(function(r){
                    var p = providerInfo[r.provider_id], old = (previous.routes || []).find(function(v){return key(v) === key(r);});
                    var chosen = selected.find(function(v){return key(v) === key(r);});
                    return Object.assign({}, r, {provider_name:p.name || r.provider_id, provider_kind:p.kind,
                        label:(chosen && chosen.label) || (old && old.label) || r.route_id, official_url:p.official_url || null});
                });
                $card.removeClass('col-12 col-md-6 col-md-12 col-lg-3 col-lg-6 col-lg-9')
                    .addClass(common.widthClass(payload.widget_width))
                    .attr({'data-widget-width':payload.widget_width,'data-widget-height':payload.widget_height});
                $card.find('.information-widget-header').removeClass('text-bg-info text-bg-primary text-bg-success text-bg-secondary text-bg-dark text-bg-warning text-bg-danger').addClass('text-bg-'+payload.widget_style);
                $card.find('.information-widget-title').text(cfg.title);
                $card.trigger('traffic:settings-changed',[{routes:routes,display:cfg.display}]);
                pending = false; controls(); renderOptions();
                var modal = window.bootstrap && window.bootstrap.Modal.getInstance($modal[0]);
                if (modal) { modal.hide(); }
            }).fail(function (xhr,status) { pending = false; controls(); renderOptions(); error(common.errorMessage(xhr,status)); });
        }
        $form.on('submit.trafficSettings',function (event) {
            event.preventDefault(); if (pending || !ready) { return; }
            var title = String($('#trafficTitle').val() || '').trim(), routes = selected.map(selection);
            var style = $('#trafficStyle').val(), width = $('#trafficWidth').val(), height = $('#trafficHeight').val();
            if (!title || Array.from(title).length > 32 || /[\x00-\x1f\x7f]/.test(title) || routes.length < 1 || routes.length > 10 || routes.some(function (r) { return !r; }) || new Set(routes.map(key)).size !== routes.length || !/^[1-4]$/.test(width) || !/^[12]$/.test(height) || !/^(info|primary|success|secondary|dark|warning|danger)$/.test(style)) { error('見出し・路線・表示設定を確認してください。'); return; }
            var config = JSON.stringify({schema:1,title:title,routes:routes,display:{compact:$('#trafficCompact').prop('checked'),show_updated_at:$('#trafficUpdated').prop('checked'),show_official_links:$('#trafficOfficial').prop('checked')}});
            if (new TextEncoder().encode(config).length > 4096) { error('設定容量が上限を超えています。'); return; }
            var payload = {traffic_config:config,widget_style:style,widget_width:width,widget_height:height};
            if (widgetId) { payload.widget_id = widgetId; }
            else { payload.widget_location = String(location); }
            mutate(widgetId ? 'widget.traffic.update' : 'widget.traffic.create',payload);
        });
        $delete.on('click.trafficSettings',function () {
            if (!pending && ready && widgetId && window.confirm('このTraffic Widgetを削除しますか？')) { mutate('widget.traffic.delete',{widget_id:widgetId}); }
        });
    });
}(jQuery, window));

/* V1.58.0-D14: Traffic card. Rendering and refresh lifecycle. */
(function ($, window, document) {
    'use strict';
    var common = window.iGuguruInformationWidgetCommon;
    var statuses = {suspended:['運転見合わせ','danger'],partial_cancellation:['一部運休','danger'],reduced_service:['減便','warning'],cancellation_reported:['運休報告あり','warning'],delayed:['遅延','warning'],modified_service:['運行変更','warning'],change_reported:['停車省略等の報告','warning'],notice:['お知らせ','info'],no_abnormal_reports:['異常報告なし','success'],unknown:['判定不明','secondary']};
    // Display official publication classification independently of the
    // observation-based status contract used by GTFS and voice.
    var railPublicationBadges = {partial_cancellation:['一部運休','danger'],cancellation_reported:['運休報告','danger'],
        delayed:['遅延報告','warning'],suspended:['運転見合わせ','danger'],
        recovery_reported:['再開・解消報告','info'],not_listed:['異常報告なし','success']};
    var dataStates = {fresh:'取得範囲内の情報',partial:'一部情報のみ',stale:'情報が古い',expired:'情報期限切れ',error:'情報取得・検証失敗',no_data:'情報なし',not_provided:'公式リンクのみ利用可能',catalog_out_of_date:'路線情報期限切れ',catalog_unavailable:'路線情報取得失敗',route_unavailable:'登録路線を照合出来ません'};
    var sourceStates = {fresh:'有効',stale:'古い情報',expired:'期限切れ',fetch_failed:'取得失敗',invalid_data:'データ異常',future_timestamp:'時刻異常',missing_timestamp:'時刻不明',no_data:'情報なし'};
    var cacheStates = {refresh_failed:'更新失敗',backoff:'再取得制限中',busy:'他の取得処理中',cache_error:'Cache異常',unsupported:'取得対象外'};
    var effects = {no_service:'運休のお知らせ',reduced_service:'減便',significant_delays:'遅延',detour:'迂回',additional_service:'臨時便',modified_service:'運行変更',stop_moved:'停留所変更',accessibility:'利用上の注意',other_notice:'お知らせ',informational:'お知らせ',unknown:'お知らせ'};
    function own(o,k) { return o && Object.prototype.hasOwnProperty.call(o,k); }
    function key(r) { return JSON.stringify([r.provider_id,r.agency_id,r.route_id]); }
    function line($to, text, cls) { $to.append($('<div>').addClass(cls || 'small text-muted text-break').text(text)); }
    function timestamp(value) {
        if (!Number.isSafeInteger(value) || value < 1 || value > 253402128000) { return '不明'; }
        try { return new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date(value*1000)) + ' JST'; }
        catch (e) { return '不明'; }
    }
    function settings($card) {
        try {
            var cfg = JSON.parse($card.attr('data-traffic-config') || '{}');
            return cfg.display && Array.isArray(cfg.routes) && cfg.routes.length > 0 && cfg.routes.length <= 10 ? cfg : null;
        } catch (e) { return null; }
    }
    function official($to, r, cfg) {
        if (!cfg.display.show_official_links || typeof r.official_url !== 'string') { return; }
        // Only the escaped server-rendered fixed registry is used, never a URL in the feed/API response.
        try {
            var url = new URL(r.official_url);
            if (url.protocol !== 'https:' || url.username || url.password || url.port) { return; }
            $to.append($('<a>').addClass('small text-break').attr({href:url.href,target:'_blank',rel:'noopener noreferrer'}).text('公式運行情報'));
        } catch (e) { /* Invalid URL: omit the link. */ }
    }
    function showError($card,cfg,message) {
        common.setState($card,'.traffic-card-body',message,false);
        if (!cfg) { return; }
        var $body = $card.find('.traffic-card-body');
        cfg.routes.forEach(function (r) {
            var $route=$('<details>').addClass('traffic-route monitor-row').appendTo($body);
            var $heading=$('<summary>').addClass('monitor-heading').appendTo($route);
            $('<span>').addClass('monitor-icon monitor-unknown').attr('aria-hidden','true').text('?').appendTo($heading);
            $('<span>').addClass('monitor-name').text(r.label||r.route_id).appendTo($heading);
            $('<span>').addClass('badge monitor-chip text-bg-secondary').text(r.provider_kind==='link_only'?'自動取得未対応':'判定不明').appendTo($heading);
            var $row=$('<div>').addClass('monitor-detail').appendTo($route);
            line($row,r.provider_name||r.provider_id);
            line($row,r.provider_kind === 'link_only' ? '公式リンクのみ利用可能' : '運行状況未確認'); official($row,r,cfg);
        });
    }
    function railSource(p) {
        return p && (p.provider_id === 'jr_west' || p.provider_id === 'hiroden_tram') && p.sources && own(p.sources,'rail_status');
    }
    function tramFailure(p) {
        var source=p && p.provider_id==='hiroden_tram' && p.sources && p.sources.rail_status;
        if(!source || source.state!=='fetch_failed'){return null;}
        if(source.failure_kind==='parse'){return '解析エラー';}
        if(source.failure_kind==='fetch'){return '取得エラー';}
        return null;
    }
    function sourcePairs(p) {
        return railSource(p) ? [['rail_status',900]] : [['trip_updates',90],['alerts',600]];
    }
    function freshRemaining(p, evaluated, elapsed, pairs) {
        var left = Infinity;
        (pairs || sourcePairs(p)).forEach(function (pair) {
            var s = p && p.sources && p.sources[pair[0]];
            if (s && s.state === 'fresh') {
                var age = evaluated - s.observed_at;
                var valid = Number.isSafeInteger(evaluated) && Number.isSafeInteger(s.observed_at) && s.observed_at > 0 && age >= 0;
                left = Math.min(left,valid ? (pair[1]+1-age)*1000-elapsed : 0);
            }
        });
        return left;
    }
    function render($card,cfg,data,started) {
        var $body = $card.find('.traffic-card-body'), compact = cfg.display.compact === true;
        var opened=$card.data('traffic-open-keys')||new Set(), sourceOpen=$card.data('traffic-source-open')===true;
        $body.empty();
        var $overview=$('<div>').addClass('monitor-overview').attr('role','status').appendTo($body), rows=[], counts={danger:0,warning:0,info:0,success:0,secondary:0,elapsed:0};
        var pmap = Object.create(null), elapsed = Math.max(0,Date.now()-started.wall,window.performance.now()-started.mono), next = Infinity;
        data.providers.forEach(function(p){if(p && typeof p.provider_id === 'string'){pmap[p.provider_id]=p;}});
        $card.attr('aria-busy','false').toggleClass('traffic-compact',compact);
        data.routes.forEach(function (r,i) {
            var saved = cfg.routes[i], p = pmap[saved.provider_id], left = freshRemaining(p,data.evaluated_at,elapsed);
            var pairs=sourcePairs(p), rail=railSource(p);
            var hasFresh = p && p.sources && pairs.some(function(pair){var k=pair[0];return p.sources[k] && p.sources[k].state==='fresh';});
            var aged = left <= 0, ds = aged ? 'expired' : r.data_status;
            var usable = !aged && hasFresh && ['fresh','partial'].includes(ds);
            pairs.forEach(function(pair){
                var k=pair[0], remaining=freshRemaining({sources:{[k]:p && p.sources && p.sources[k]}},data.evaluated_at,elapsed,[pair]);
                if(remaining>0){next=Math.min(next,remaining);}
            });
            var state = !usable || !own(statuses,r.status) || !own(dataStates,ds) ? statuses.unknown : statuses[r.status];
            if (r.status === 'no_abnormal_reports' && (ds !== 'fresh' || !p || !p.sources || !pairs.every(function(pair){return p.sources[pair[0]] && p.sources[pair[0]].state==='fresh';}))) { state = statuses.unknown; }
            if (ds === 'not_provided') { state = ['自動取得未対応','secondary']; }
            var report=r.rail_report, publication=railPublication(p,r,data.evaluated_at,elapsed);
            var published=publication.published, publicationUsable=publication.usable;
            var oldBulletin=publication.oldBulletin, failure=publication.failure;
            if(publicationUsable){
                next=Math.min(next,publication.left);
                state=oldBulletin?['情報経過','secondary']:railPublicationBadges[report.status];
            }else if(failure){
                state=[failure,'secondary'];
            }
            var routeKey=key(saved),tones={danger:'warning',warning:'attention',info:'info',success:'ok',secondary:'unknown'};
            var $route=$('<details>').addClass('traffic-route monitor-row').attr('data-route-index',i).prop('open',opened.has(routeKey));
            var $heading = $('<summary>').addClass('monitor-heading').appendTo($route);
            $('<span>').addClass('monitor-icon monitor-'+tones[state[1]]).attr('aria-hidden','true').text({danger:'!',warning:'▲',info:'i',success:'✓',secondary:'?'}[state[1]]).appendTo($heading);
            $heading.append($('<span>').addClass('monitor-name').text(r.label || saved.label || saved.route_id));
            $heading.append($('<span>').addClass('badge monitor-chip '+(oldBulletin?'monitor-unknown':'text-bg-'+state[1])).text(state[0]));
            if(publicationUsable)$('<span>').addClass('small text-muted').text('公式掲載').appendTo($heading);
            else if(!failure&&ds!=='fresh'&&state!==statuses.unknown&&ds!=='not_provided')$('<span>').addClass('monitor-chip monitor-unknown').text('一部情報').appendTo($heading);
            if(usable&&!rail&&Number.isSafeInteger(r.max_delay_seconds)&&r.max_delay_seconds>0)$('<span>').addClass('small').text(Math.ceil(r.max_delay_seconds/60)+'分').appendTo($heading);
            $route.on('toggle',function(){if(this.open)opened.add(routeKey);else opened.delete(routeKey);$card.data('traffic-open-keys',opened);});
            var $row=$('<div>').addClass('monitor-detail').appendTo($route);
            // Bulletin age is a separate evidence state, not a present disruption.
            counts[oldBulletin?'elapsed':state[1]]++;
            rows.push({row:$route,rank:{danger:5,warning:4,secondary:3,info:2,success:1}[state[1]],index:i});
            if (!compact) { line($row,saved.provider_name || saved.provider_id); if(r.agency_name && r.agency_name !== saved.provider_name){line($row,String(r.agency_name));} }
            if (publicationUsable) {
                if(report.status==='not_listed'){
                    if(saved.provider_id==='hiroden_tram'){
                        if(report.basis==='bus_only'){
                            line($row,oldBulletin?'取得した掲載はバスの案内のみでした。':'公式掲載はバスの案内のみです。電車の異常報告はありません。');
                            line($row,'バスの最新掲載：'+timestamp(report.bulletin_updated_at));
                        }else{
                            line($row,oldBulletin?'掲載時点ではお知らせはありませんでした。':'公式掲載：現在お知らせする情報はありません。');
                            line($row,'掲載時刻：'+timestamp(report.bulletin_updated_at));
                        }
                        if(oldBulletin){line($row,'掲載から24時間以上経過');}
                    }else{
                        line($row,'公式JSON：対象路線の報告記載なし');
                    }
                    line($row,'平常運行の保証ではありません');
                }else{
                    line($row,'公式掲載：'+railPublicationBadges[report.status][0], 'small text-break');
                    if(report.bulletin_updated_at!==null){
                        line($row,'掲載更新：'+timestamp(report.bulletin_updated_at));
                        if(report.scope==='section'){line($row,'一部区間に関する掲載');}
                        if(oldBulletin){line($row,'掲載から24時間以上経過');}
                    }
                    line($row,'公式掲載情報に基づく判定');
                    if(report.status==='recovery_reported'){line($row,'平常運行の保証ではありません');}
                }
            }else if(failure){
                line($row,failure==='解析エラー'?'広電の公式ページから運行情報を読み取れませんでした。':'広電の公式ページを取得できませんでした。');
            }else{
                line($row,published?'掲載情報の取得期限切れ':
                    rail && ds==='error' && p.sources.rail_status.state==='missing_timestamp'
                        && p.cache && p.cache.rail_status && ['hit','refreshed'].includes(p.cache.rail_status.state)
                        ?'対象路線の掲載内容を判定できません'
                        :own(dataStates,ds)?dataStates[ds]:'情報不明');
            }
            if (r.status === 'no_abnormal_reports' && state === statuses.no_abnormal_reports) { line($row,'取得範囲内の判定・平常運行の保証ではありません'); }
            if (usable) {
                if (!rail && Number.isSafeInteger(r.max_delay_seconds) && r.max_delay_seconds > 0) { line($row,'最大遅延：'+Math.ceil(r.max_delay_seconds/60)+'分','small fw-semibold text-break'); }
                if (Number.isSafeInteger(r.cancellation_reports) && r.cancellation_reports > 0) { line($row,'運休報告：'+r.cancellation_reports+'便（現在の運休範囲は未確定）'); }
                var notices = Array.isArray(r.notices) ? r.notices.slice(0,8) : [];
                if (notices.length) {
                    var $details = $('<details>').addClass('small mt-1');
                    if (!compact) { $details.prop('open',true); }
                    $details.append($('<summary>').addClass('text-break').text('お知らせ '+notices.length+'件'));
                    notices.forEach(function(n){
                        if (!n || typeof n !== 'object') { return; }
                        var $notice=$('<div>').addClass('border-start ps-2 my-1 text-break');
                        var title=own(effects,n.classification)?effects[n.classification]:'お知らせ';
                        var scope=n.scope==='trip'?'個別便':n.scope==='agency'?'事業者':n.scope==='route'?'路線':'対象範囲不明';
                        line($notice,title+' / '+scope+' / '+(n.impact_active===true?'影響期間内':n.impact_active===false?'影響期間外':'影響期間不明'));
                        if (n.header && typeof n.header.text==='string') { line($notice,n.header.text,'fw-semibold text-break'); }
                        if (n.description && typeof n.description.text==='string') { line($notice,n.description.text,'traffic-notice-text text-break'); }
                        $details.append($notice);
                    }); $row.append($details);
                }
                if (r.notices_truncated === true) { line($row,'お知らせの一部を省略しています。'); }
            }
            official($row,saved,cfg);
        });
        var overviewParts=[];
        if(counts.danger)overviewParts.push('運休・見合わせ等 '+counts.danger+'路線');
        if(counts.warning)overviewParts.push('遅延・変更等 '+counts.warning+'路線');
        if(counts.elapsed)overviewParts.push('情報経過 '+counts.elapsed+'路線');
        if(counts.secondary)overviewParts.push('未確認 '+counts.secondary+'路線');
        if(counts.info)overviewParts.push('お知らせ '+counts.info+'路線');
        if(counts.success)overviewParts.push('異常報告なし '+counts.success+'路線');
        var summaryTone=counts.danger?'warning':counts.warning?'attention':(counts.elapsed||counts.secondary)?'unknown':counts.info?'info':'ok';
        $overview.addClass('monitor-'+summaryTone).text('取得報告：'+overviewParts.join(' / '));
        rows.sort(function(a,b){return b.rank-a.rank||a.index-b.index;}).forEach(function(r){$body.append(r.row);});
        var $source=$('<details>').addClass('monitor-source traffic-source-health').prop('open',sourceOpen).appendTo($body);
        $('<summary>').text('情報源の取得状況').appendTo($source);
        $source.on('toggle',function(){$card.data('traffic-source-open',this.open);});
        Object.keys(pmap).forEach(function(id){
            var p=pmap[id], saved=cfg.routes.find(function(r){return r.provider_id===id;});
            if (!saved) { return; }
            var $meta=$('<div>').addClass('small text-break border-bottom py-1');
            var parts=[];
            var rail=railSource(p);
            (rail?['rail_master','rail_status']:['static','trip_updates','alerts']).forEach(function(k){
                var c=p.cache && p.cache[k], s=p.sources && p.sources[k], name=(k==='static'||k==='rail_master')?'路線情報':(k==='trip_updates'||k==='rail_status')?'運行情報':'お知らせ';
                if (c && own(cacheStates,c.state)) { parts.push(name+'：'+cacheStates[c.state]); }
                if (rail && cfg.display.show_updated_at && c && Number.isSafeInteger(c.cached_at) && c.cached_at>0) { parts.push(name+' 取得：'+timestamp(c.cached_at)); }
                if (k==='rail_status' && id==='hiroden_tram') {
                    if (cfg.display.show_updated_at && c && Number.isSafeInteger(c.retry_at) && c.retry_at>data.evaluated_at) {
                        parts.push('再取得可能：'+timestamp(c.retry_at));
                    }
                    var failure=tramFailure(p);
                    if (failure) { parts.push(name+'：'+failure); return; }
                }
                // Retrieval timestamp is sufficient for official publications.
                // Do not describe an absent observation timestamp as a failed fetch.
                if (s && !(rail && k==='rail_status' && s.state==='missing_timestamp')) { parts.push(name+'：'+(freshRemaining({sources:{[k]:s}},data.evaluated_at,elapsed,sourcePairs(p).filter(function(pair){return pair[0]===k;}))<=0?'期限切れ':own(sourceStates,s.state)?sourceStates[s.state]:'不明')+(cfg.display.show_updated_at?'（観測 '+timestamp(s.observed_at)+'）':'')); }
            });
            if (parts.length) { line($meta,saved.provider_name || id,'fw-semibold'); parts.forEach(function(t){line($meta,t);}); $source.append($meta); }
        });
        if (cfg.display.show_updated_at) { line($body,'判定時刻：'+timestamp(data.evaluated_at)); }
        line($body,'取得時点の報告です。平常運行を保証するものではありません。');
        return next;
    }
    function clearExpiry($card) {
        var timer=$card.data('traffic-expiry'); if (timer !== undefined) { window.clearTimeout(timer); $card.removeData('traffic-expiry'); }
        $card.removeData('traffic-snapshot');
    }
    function paint($card) {
        var s=$card.data('traffic-snapshot'); if(!s || !$card[0].isConnected){clearExpiry($card);return;}
        var timer=$card.data('traffic-expiry'); if(timer!==undefined){window.clearTimeout(timer);$card.removeData('traffic-expiry');}
        if(s.raw!==$card.attr('data-traffic-config')){clearExpiry($card);showError($card,settings($card),'設定が変更されました。再取得してください。');return;}
        var next=render($card,s.cfg,s.data,s.started);
        if(visible() && Number.isFinite(next) && next>0){$card.data('traffic-expiry',window.setTimeout(function(){paint($card);},Math.max(1,next)));}
    }
    // D15: one completion-based refresh cadence per attached card; no catch-up loop.
    var AUTO_MS = 120000, MANUAL_MS = 30000, RESUME_MS = 60000;
    var activeCards = new Map(), suspended = false;
    function visible() { return !suspended && !document.hidden; }
    function clock() { return window.performance.now(); }
    function clearRefresh(s) {
        if(s.timer !== null){window.clearTimeout(s.timer);s.timer=null;}
    }
    function syncButton($card,s) {
        var blocked = !visible() || !!s.request || clock()<s.coolUntil;
        $card.find('.traffic-refresh-trigger').prop('disabled',blocked)
            .attr('title',s.request?'取得中':blocked?'更新間隔制限中':'運行情報を更新');
    }
    function schedule($card,s) {
        clearRefresh(s); syncButton($card,s);
        if(!visible() || s.request || !$card[0].isConnected || activeCards.get($card[0])!==s){return;}
        var now=clock(), due=Math.max(s.nextAuto,s.coolUntil);
        if(now<s.coolUntil){due=Math.min(due,s.coolUntil);}
        if(!Number.isFinite(due)){return;}
        s.timer=window.setTimeout(function(){
            s.timer=null;
            if(!visible() || activeCards.get($card[0])!==s || !$card[0].isConnected){return;}
            if(clock()>=Math.max(s.nextAuto,s.coolUntil)){load($card,false);}else{schedule($card,s);}
        },Math.max(1,Math.ceil(due-now)));
    }
    function cancelRead($card,s) {
        var req=s.request;
        if(!req){return;}
        s.generation++; s.request=null;
        if(s.voiceSettle){s.voiceSettle(null);s.voiceSettle=null;s.voiceTask=null;}
        $card.data('traffic-read-pending',false).attr('aria-busy','false');
        s.coolUntil=clock()+MANUAL_MS; s.nextAuto=s.coolUntil; s.lastComplete=clock();
        if(typeof req.abort==='function'){req.abort();}
        showError($card,settings($card),'更新を中断しました。画面復帰後に再取得します。');
    }
    function pauseCard($card,s) {
        clearRefresh(s); cancelRead($card,s);
        var timer=$card.data('traffic-expiry');
        if(timer!==undefined){window.clearTimeout(timer);$card.removeData('traffic-expiry');}
        syncButton($card,s);
    }
    function resumeCard($card,s) {
        if(!visible()){return;}
        paint($card);
        var snapshot=$card.data('traffic-snapshot');
        if(snapshot && !s.request){
            var elapsed=Math.max(0,Date.now()-snapshot.started.wall,clock()-snapshot.started.mono);
            var expired=snapshot.data.providers.some(function(p){return freshRemaining(p,snapshot.data.evaluated_at,elapsed)<=0;});
            if(expired){s.nextAuto=Math.min(s.nextAuto,Math.max(clock(),s.lastComplete+RESUME_MS));}
        }
        if(!s.request && clock()>=Math.max(s.nextAuto,s.coolUntil)){load($card,false);}else{schedule($card,s);}
    }
    function load($card,force) {
        var s=activeCards.get($card[0]);
        if(!s || !visible() || !$card[0].isConnected || s.request || clock()<s.coolUntil){return;}
        clearRefresh(s);
        var id=String($card.attr('data-dashboard-widget-id')||''), raw=$card.attr('data-traffic-config'), cfg=settings($card);
        clearExpiry($card);
        if(!cfg || !/^[1-9][0-9]*$/.test(id)){
            showError($card,cfg,'Traffic設定を確認してください。');s.nextAuto=Infinity;syncButton($card,s);return;
        }
        var generation=++s.generation; s.requestRaw=raw;
        $card.data('traffic-read-pending',true);
        common.setState($card,'.traffic-card-body','運行情報を取得しています',true);
        var started={wall:Date.now(),mono:clock()}, core=window.IGuguruDashboardCore, payload={widget_id:id,force:force?'1':'0'};
        if(document.getElementById('voiceAssistantModal')){payload.include_voice='1';}
        s.voiceTask=new Promise(function(resolve){s.voiceSettle=resolve;});
        var request=core && typeof core.scheduleDashboardRead==='function' ? core.scheduleDashboardRead('traffic.status',payload,60000,$card[0],force===true) : common.apiRequest('traffic.status',payload,60000);
        s.request=request;syncButton($card,s);
        function current(){return activeCards.get($card[0])===s && s.generation===generation && $card[0].isConnected;}
        function sameConfig(){return s.requestRaw===$card.attr('data-traffic-config') && id===String($card.attr('data-dashboard-widget-id')||'');}
        request.done(function(response){
            if(!current() || !visible()){return;}
            if(!sameConfig()){showError($card,settings($card),'設定が変更されました。再取得してください。');return;}
            var d=common.responseData(response);
            if(!d || !Number.isSafeInteger(d.evaluated_at) || d.evaluated_at < 1 || String(d.widget_id)!==id || !Array.isArray(d.routes) || d.routes.length!==cfg.routes.length || !Array.isArray(d.providers) || !d.routes.every(function(r,i){return r && key(r)===key(cfg.routes[i]);})){showError($card,cfg,'運行情報を取得出来ませんでした。');return;}
            $card.data('traffic-snapshot',{cfg:settings($card),data:d,started:started,raw:s.requestRaw});paint($card);
        }).fail(function(xhr,status){
            if(current() && visible()){showError($card,settings($card),'運行情報取得失敗：'+common.errorMessage(xhr,status));}
        }).always(function(){
            if(!current()){return;}
            s.request=null;s.lastComplete=clock();s.coolUntil=s.lastComplete+MANUAL_MS;s.nextAuto=s.lastComplete+AUTO_MS;
            if(s.voiceSettle){s.voiceSettle(visible()&&sameConfig()?$card.data('traffic-snapshot')||null:null);s.voiceSettle=null;s.voiceTask=null;}
            $card.data('traffic-read-pending',false).attr('aria-busy','false');schedule($card,s);
        });
    }
    function applySettings($card,next) {
        var s=activeCards.get($card[0]), old=settings($card);
        var same=old && old.routes.length===next.routes.length && old.routes.every(function(r,i){return key(r)===key(next.routes[i]);});
        var raw=JSON.stringify(next);
        $card.attr('data-traffic-config',raw).toggleClass('traffic-compact',next.display.compact===true);
        if (!s) { attach($card[0]); return; }
        if (same) {
            var snapshot=$card.data('traffic-snapshot');
            if (snapshot) { snapshot.cfg=next;snapshot.raw=raw;paint($card); }
            else if (!s.request) { showError($card,next,'運行情報を取得出来ませんでした。'); }
            if (s.request) { s.requestRaw=raw; }
            return;
        }
        // Invalidate the old generation before abort: late replies cannot repaint the new routes.
        clearRefresh(s);clearExpiry($card);$card.removeData('traffic-open-keys').removeData('traffic-source-open');
        var req=s.request;s.generation++;s.request=null;
        if(s.voiceSettle){s.voiceSettle(null);s.voiceSettle=null;s.voiceTask=null;}
        $card.data('traffic-read-pending',false).attr('aria-busy','false');
        if(req && typeof req.abort==='function'){req.abort();}
        s.coolUntil=0;s.nextAuto=0;
        if(visible()){load($card,false);}
        else{common.setState($card,'.traffic-card-body','画面復帰後に取得します',false);syncButton($card,s);}
    }
    function attach(element) {
        if(!element.isConnected || activeCards.has(element)){return;}
        var $card=$(element), s={timer:null,request:null,generation:0,coolUntil:0,nextAuto:0,lastComplete:0};
        activeCards.set(element,s);
        if(visible()){load($card,false);}else{common.setState($card,'.traffic-card-body','画面復帰後に取得します',false);syncButton($card,s);}
    }
    function detach(element) {
        var s=activeCards.get(element);if(!s){return;}
        var $card=$(element);activeCards.delete(element);clearRefresh(s);clearExpiry($card);
        s.generation++;var req=s.request;s.request=null;
        if(s.voiceSettle){s.voiceSettle(null);s.voiceSettle=null;s.voiceTask=null;}
        if(req && typeof req.abort==='function'){req.abort();}
    }
    function railPublication(p,r,evaluated,elapsed) {
        // Published rail reports are not observations of current service.
        // They expire with retrieval age independently of source freshness.
        var report=railSource(p) && r.rail_report, publicationLeft=null, failure=tramFailure(p);
        var cache=railSource(p) && p.cache && p.cache.rail_status;
        if(cache && ['hit','refreshed'].includes(cache.state) && Number.isSafeInteger(cache.cached_at) && cache.cached_at>0 && cache.cached_at<=evaluated){
            publicationLeft=(901-(evaluated-cache.cached_at))*1000-elapsed;
        }
        var published=report && !failure && report.current_verified===false && r.status==='unknown'
            && ((p.provider_id==='jr_west' && ['partial_cancellation','cancellation_reported','delayed','suspended','not_listed','recovery_reported'].includes(report.status) && report.bulletin_updated_at===null)
                || (p.provider_id==='hiroden_tram' && (report.status==='delayed'
                    || (report.status==='not_listed' && report.scope==='all_trams'
                        && (!own(report,'basis') || report.basis==='bus_only')))
                    && Number.isSafeInteger(report.bulletin_updated_at) && report.bulletin_updated_at>0 && report.bulletin_updated_at<=report.retrieved_at))
            && publicationLeft!==null && report.retrieved_at===cache.cached_at;
        // A classified official publication is itself the Widget's result.
        // Do not require a separate observation timestamp or current verification.
        var publicationUsable=!!(published && publicationLeft>0);
        var bulletinAge=publicationUsable && report.bulletin_updated_at!==null
            ?(evaluated-report.bulletin_updated_at)*1000+elapsed:null;
        var oldBulletin=bulletinAge!==null && bulletinAge>=86400000;
        var left=publicationUsable?publicationLeft:0;
        if(bulletinAge!==null && !oldBulletin){left=Math.min(left,86400000-bulletinAge);}
        return {published:!!published,usable:publicationUsable,expired:publicationLeft!==null && publicationLeft<=0,
            oldBulletin:oldBulletin,left:left,failure:failure};
    }
    // Voice joins the normal card lifecycle; no independent requests or
    // cancellation, no bypass of the completion-based refresh cadence.
    function voiceCurrent(card,snapshot,signal){
        return !!((visible()||(!suspended&&window.IGuguruVoiceStandby?.allows?.(signal)))&&card?.isConnected&&activeCards.has(card)&&snapshot&&
            $(card).data('traffic-snapshot')===snapshot&&snapshot.raw===$(card).attr('data-traffic-config'));
    }
    window.IGuguruTrafficRead=Object.freeze({
        isCurrent:voiceCurrent,
        railPublication:railPublication,
        read:function(card,signal){
            var s=activeCards.get(card);
            if(!s||!card.isConnected)return Promise.resolve(null);
            if(!visible()){
                // Never restart hidden widget polling or bypass its cooldown.
                var cached=$(card).data('traffic-snapshot');
                return Promise.resolve(!s.request&&voiceCurrent(card,cached,signal)?cached:null);
            }
            var $card=$(card);
            if(s.request)return s.voiceTask||Promise.resolve(null);
            var snapshot=$card.data('traffic-snapshot');
            if(voiceCurrent(card,snapshot))return Promise.resolve(snapshot);
            if(clock()<s.coolUntil)return Promise.resolve(null);
            load($card,false);
            return s.voiceTask||Promise.resolve($card.data('traffic-snapshot')||null);
        },
        refresh:function(card){
            var s=activeCards.get(card);
            if(!s||!visible()||!card.isConnected)return {kind:'unavailable'};
            if(s.request)return {kind:'joined',task:s.voiceTask};
            if(clock()<s.coolUntil)return {kind:'blocked'};
            load($(card),true);
            return s.voiceTask?{kind:'started',task:s.voiceTask}:{kind:'unavailable'};
        }
    });
    function reconcile() {
        activeCards.forEach(function(s,element){if(!element.isConnected){detach(element);}});
        $('.traffic-card').each(function(){attach(this);});
    }
    $(function(){
        $(document).off('click.trafficCard','.traffic-refresh-trigger').on('click.trafficCard','.traffic-refresh-trigger',function(){load($(this).closest('.traffic-card'),true);});
        $(document).off('traffic:settings-changed.trafficCard','.traffic-card').on('traffic:settings-changed.trafficCard','.traffic-card',function(event,next){applySettings($(this),next);});
        function pause(){activeCards.forEach(function(s,element){pauseCard($(element),s);});}
        function resume(){reconcile();activeCards.forEach(function(s,element){resumeCard($(element),s);});}
        $(document).on('visibilitychange.trafficCard',function(){if(visible()){resume();}else{pause();}});
        window.addEventListener('pagehide',function(){suspended=true;pause();});
        window.addEventListener('pageshow',function(){suspended=false;if(visible()){resume();}});
        // Only react to card topology changes, not the renderer's own DOM writes.
        var observer=new MutationObserver(function(records){
            var changed=records.some(function(record){
                return Array.from(record.addedNodes).concat(Array.from(record.removedNodes)).some(function(n){return n.nodeType===1 && (n.matches('.traffic-card') || n.querySelector('.traffic-card'));});
            });
            if(changed){reconcile();}
        });
        observer.observe(document.body,{childList:true,subtree:true});reconcile();
    });
}(jQuery, window, document));
