'use strict';

// Run the production range bridge, source filters and voice reader together.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class FixtureDate extends Date {
    constructor(...args) {
        super(...(args.length ? args : [2030, 11, 31, 12]));
    }
}
const today = '2030-12-31';
const tomorrow = '2031-01-01';
const doc = {hidden: false};
const card = {isConnected: true, dataset: {dashboardWidgetType: 'calendar', dashboardWidgetId: '11'}};
const context = {card, widgetId: '11', isCurrent: () => true};
const token = 'a'.repeat(64);
const requests = [];
let revision = 'A';
let hidden = [];

function event(title, status, day = today, id = 1) {
    return Object.freeze({
        title, status, calendar_source_id: id, all_day: true,
        occurrence_start_date: day, occurrence_end_date: day
    });
}
const response = {
    range_start: today, range_end: tomorrow,
    sources: [{source_id: 1, name: 'One'}, {source_id: 2, name: 'Two'}],
    events: [
        event('PrivateOK', 'confirmed'), event('PrivateMaybe', 'tentative', today, 2),
        event('PrivateCancelled', 'cancelled'), event('PrivateNext', 'tentative', tomorrow),
        {...event('PrivateFlag'), is_cancelled: true}, {...event('PrivateException'), exception_kind: 'cancelled'},
        event('PrivateLegacy', undefined, tomorrow)
    ],
    cancelled_occurrences: [event('PrivateSkipped', 'cancelled')]
};
function $(element) {
    return {
        on() { return this; },
        attr(name) {
            if (element === card && name === 'data-dashboard-widget-id') return '11';
            if (name === 'content') return token;
        },
        data(key) { if (key === 'calendar-range-signature') return revision; }
    };
}
$.extend = Object.assign;
$.ajax = options => {
    requests.push(options);
    return {always: () => Promise.resolve({ok: true, data: response})};
};
const window = {jQuery: $, localStorage: {getItem: () => JSON.stringify(hidden)}};
const sandbox = vm.createContext({window, document: doc, jQuery: $, Date: FixtureDate, console});
for (const name of ['calendar-sources.js', 'calendar-core.js', 'voice-widgets.js']) {
    const filename = path.join(__dirname, '..', 'public', 'js', name);
    vm.runInContext(fs.readFileSync(filename, 'utf8'), sandbox, {filename});
}
const bridge = window.IGuguruVoiceCalendarRead;
const ask = period => window.IGuguruVoiceWidgets.query(
    {intent: 'calendar.query', target: 'calendar', params: {period}}, context
);

async function run() {
    const original = JSON.stringify(response);
    const first = await ask('today');
    assert.ok(first.ok, first.text);
    assert.match(first.text, /2件/);
    assert.match(first.text, /PrivateOK/);
    assert.match(first.text, /【仮予定】PrivateMaybe/);
    assert.doesNotMatch(first.text, /Cancelled|Flag|Exception|Skipped|Next|Legacy/);
    assert.match(first.speechText, /2件/);
    assert.doesNotMatch(first.speechText, /Private/);
    assert.equal(first.speechCheck(), true);
    assert.equal(requests.length, 1);
    const {url, method, data} = requests[0];
    assert.equal(url, './calendar_recurrence_api.php');
    assert.equal(method, 'POST');
    assert.equal(data.action, 'calendar.range.list');
    assert.equal(data.csrf_token, token);
    assert.equal(data.widget_id, '11');
    assert.equal(data.calendar_range_start, today);
    assert.equal(data.calendar_range_end, tomorrow);
    assert.equal(JSON.stringify(response), original);
    assert.equal(window.iGuguruCalendarSources.filterCardData($(card), response).events.length, 7);

    hidden = ['status:tentative'];
    assert.equal(first.speechCheck(), false);
    const filtered = await ask('today');
    assert.match(filtered.text, /1件/);
    assert.doesNotMatch(filtered.text, /PrivateMaybe/);
    hidden = ['2'];
    assert.match((await ask('today')).text, /1件/);
    hidden = [];
    const next = await ask('tomorrow');
    assert.match(next.text, /2件/);
    assert.match(next.text, /【仮予定】PrivateNext/);
    assert.match(next.text, /PrivateLegacy/);
    revision = 'B';
    assert.equal(next.speechCheck(), false);

    response.events = [event('PrivateChanged', 'confirmed')];
    const beforeCancel = await ask('today');
    assert.equal(beforeCancel.speechCheck(), true);
    response.events = [event('PrivateChanged', 'cancelled')];
    assert.equal(beforeCancel.speechCheck(), false);
    assert.match((await ask('today')).text, /0件/);
    response.events = [event('', 'tentative')];
    assert.equal((await ask('today')).ok, false);

    const before = requests.length;
    doc.hidden = true;
    assert.equal(await bridge.read(card, today, tomorrow), null);
    doc.hidden = false;
    card.isConnected = false;
    assert.equal(await bridge.read(card, today, tomorrow), null);
    card.isConnected = true;
    assert.equal(await bridge.read(card, 'invalid', tomorrow), null);
    assert.equal(requests.length, before);
    doc.hidden = true;
    const signal = {};
    window.IGuguruVoiceStandby = {allows: candidate => candidate === signal};
    assert.equal(await bridge.read(card, today, tomorrow, {}), null);
    response.events = [event('PrivateHidden', 'confirmed'), event('PrivateCancelled', 'cancelled')];
    const spoken = await window.IGuguruVoiceWidgets.query(
        {intent: 'calendar.query', target: 'calendar', params: {period: 'today'}}, {...context, standbySignal: signal}
    );
    assert.match(spoken.speechText, /1件/);
    assert.doesNotMatch(spoken.speechText, /Private/);
    assert.equal(spoken.speechCheck(), true);
    delete window.IGuguruVoiceStandby;
    assert.equal(spoken.speechCheck(), false);
    doc.hidden = false;
    const timed = (start_time, status, day) => ({...event('PrivateTimed', status, day), all_day: false, start_time});
    const skynet = (period, metric) => window.IGuguruVoiceWidgets.query(
        {intent: 'calendar.query', target: 'calendar', params: {period, metric}}, {...context, skynet: true}
    );
    response.events = [timed('11:59', 'confirmed'), timed('14:00', 'confirmed'), timed('13:00', 'cancelled'),
        timed('13:05:00', 'tentative'), timed('09:00', 'confirmed', tomorrow), event('PrivateDay', 'confirmed')];
    const summary = await skynet('today');
    assert.match(summary.speechText, /4件.*1件は仮予定/);
    assert.doesNotMatch(summary.speechText, /Private/);
    const upcoming = await skynet('next', 'next');
    assert.match(upcoming.speechText, /今日の13時5分.*仮予定/);
    assert.doesNotMatch(upcoming.speechText, /Private/);
    assert.equal(upcoming.speechCheck(), true);
    assert.match((await skynet('tomorrow', 'next')).speechText, /明日の9時/);
    response.events = [timed('11:00', 'confirmed'), timed('09:00', 'confirmed', tomorrow)];
    assert.match((await skynet('next', 'next')).speechText, /明日の9時/);
    assert.match((await skynet('today', 'next')).speechText, /見つかりません/);
    response.events.push(timed('25:00', 'confirmed'));
    assert.equal((await skynet('next', 'next')).reason, 'time-missing');
    revision = 'C';
    assert.equal(upcoming.speechCheck(), false);
    console.log('PASS: calendar voice counts, status, visibility, privacy, request guards and stale results');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
