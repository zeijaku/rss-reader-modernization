'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
    ? process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES + '/playwright' : 'playwright');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const modals = read('app/view/dashboard_modals.php');
const forms = modals.slice(modals.indexOf('<div class="modal fade calendar-event-modal" id="registerCalendarEvent"'),
    modals.indexOf('</form>', modals.indexOf('id="changeCalendarEventForm"'))) + '</form></div></div></div>';
const css = ['bootstrap-5.3.8.min','dashboard','calendar-colors','calendar-event-details','calendar-occurrence',
    'calendar-recurrence','calendar-month-layout','calendar-views','calendar-entry-ui','calendar-deadline'];
const js = ['jquery-3.7.1.min','bootstrap.bundle-5.3.8.min','calendar-month-layout','calendar-views','calendar-sources',
    'calendar-core','calendar-occurrence','calendar-recurrence','calendar-event-details','calendar-copy','calendar-drag-drop',
    'calendar-colors','calendar-deadline','calendar-entry-ui'];
const html = '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
    + '<meta name="csrf-token" content="'+'a'.repeat(64)+'">' + css.map(s=>'<link rel="stylesheet" href="/css/'+s+'.css">').join('')
    + '</head><body><main id="main-content"><section data-dashboard-widget-type="calendar" data-dashboard-widget-id="9">'
    + '<div class="calendar-source-filter-menu"></div><button class="calendar-event-add-trigger" data-bs-toggle="modal" data-bs-target="#registerCalendarEvent">追加</button>'
    + ['month','week','day'].map(m=>'<button class="calendar-view-mode" data-calendar-view-mode="'+m+'">'+m+'</button>').join('')
    + '<div class="calendar-days"></div></section></main>' + forms
    + js.map(s=>'<script src="/js/'+s+'.js"></script>').join('') + '</body></html>';
async function run(browser, width) {
    const page = await browser.newPage({viewport:{width,height:880},timezoneId:'Asia/Tokyo'});
    const errors = [], writes = [];
    page.setDefaultTimeout(5000);
    page.on('pageerror',e=>errors.push(e.message));
    const date = await page.evaluate(()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10));
    const events = ['confirmed','tentative','cancelled','tentative'].map((status,i)=>({
        kind:'event',event_id:i+1,status,source_status:i===3?'confirmed':status,calendar_source_id:i===1?2:1,
        title:'予定'+(i+1),note:'メモ',location:'集合場所',color:'green',all_day:true,deadline_highlight:true,
        reminder:'1d',repeat_type:i===3?'daily':'none',occurrence_key:'event:'+(i+1)+':'+date,
        original_occurrence_start_date:date,occurrence_start_date:date,occurrence_end_date:date,
        source_start_date:date,source_end_date:date,occurrence_revision:'f'.repeat(64),exception_kind:i===3?'override':null
    }));
    await page.route('http://calendar.test/**',async route=>{
        const url = new URL(route.request().url());
        if (url.pathname==='/') return route.fulfill({contentType:'text/html',body:html});
        if (url.pathname.endsWith('.php')) {
            const p = Object.fromEntries(new URLSearchParams(route.request().postData()||''));
            if (/\.(create|update)$/.test(p.action)) writes.push(p);
            return route.fulfill({json:{ok:true,data:{events,tasks:[],holidays:{},sources:[{source_id:1,name:'個人',color:'green',is_default:true},
                {source_id:2,name:'仕事',color:'blue',is_default:false}],
                cancelled_occurrences:[],range_start:p.calendar_range_start,range_end:p.calendar_range_end}}});
        }
        const asset='public'+url.pathname;
        if (!/^public\/(js|css)\/[\w.-]+$/.test(asset)) return route.fulfill({status:404});
        return route.fulfill({body:read(asset),contentType:asset.endsWith('.js')?'text/javascript':'text/css'});
    });
    try {
        await page.goto('http://calendar.test/');
        const entry = n => page.locator('.calendar-days [data-event-id="'+n+'"]').first();
        await entry(2).waitFor();
        assert.equal(await entry(2).locator('.calendar-event-tentative-label').innerText(),'仮');
        assert.equal(await entry(3).locator('.calendar-entry-title').evaluate(e=>getComputedStyle(e).textDecorationLine),'line-through');
        assert.ok(!(await entry(3).getAttribute('data-calendar-deadline-level')));
        for (const status of ['tentative','cancelled']) {
            const filter = page.locator('[data-calendar-source-id="status:'+status+'"]');
            await filter.uncheck();
            assert.equal(await entry(status==='tentative'?2:3).count(),0);
            assert.equal(await entry(1).count(),1);
            await filter.check();
        }
        for (const mode of ['week','day','month']) {
            await page.click('[data-calendar-view-mode="'+mode+'"]');
            await page.locator('.calendar-'+mode+'-view .calendar-event-tentative-label').first().waitFor();
        }
        await entry(2).click();
        const form = page.locator('#changeCalendarEventForm');
        const selected = () => form.locator('.calendar-status-choice:checked').inputValue();
        const reminder = form.locator('.changeCalendarEventReminder');
        await form.waitFor();
        assert.equal(await selected(),'tentative');
        assert.equal(await reminder.inputValue(),'1d');
        await form.locator('[for="changeCalendarEventStatus-cancelled"]').click();
        assert.equal(await reminder.isDisabled(),true);
        assert.equal(await form.locator('.changeCalendarEventDeadlineHighlight').isDisabled(),true);
        assert.ok(await form.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
        await form.locator('[type="submit"]').click();
        await form.waitFor({state:'hidden'});
        assert.equal(writes[0].calendar_event_status,'cancelled');
        assert.equal(writes[0].calendar_event_reminder,'1d');
        assert.equal(writes[0].calendar_event_deadline_highlight,'1');
        assert.equal(writes[0].calendar_event_location,'集合場所');
        assert.equal(writes[0].calendar_source_id,'2');
        await entry(4).click();
        await form.locator('.calendar-occurrence-scope').waitFor();
        assert.equal(await selected(),'tentative');
        await form.locator('[value="series"]').check();
        assert.equal(await selected(),'confirmed');
        await form.locator('[value="occurrence"]').check();
        assert.equal(await selected(),'tentative');
        await form.locator('[for="changeCalendarEventStatus-confirmed"]').click();
        await form.locator('[type="submit"]').click();
        await form.waitFor({state:'hidden'});
        assert.equal(writes[1].action,'calendar.occurrence.update');
        assert.equal(writes[1].calendar_event_status,'confirmed');
        assert.equal(writes[1].occurrence_revision,'f'.repeat(64));
        await page.click('.calendar-event-add-trigger');
        const add = page.locator('#registerCalendarEventForm');
        await add.waitFor();
        assert.equal(await add.locator('.calendar-status-choice:checked').inputValue(),'confirmed');
        assert.equal(await add.locator('.registerCalendarEventReminder').inputValue(),'none');
        await add.locator('[for="registerCalendarEventStatus-tentative"]').click();
        assert.match(await add.locator('.calendar-event-reminder-help').innerText(),/前日/);
        await add.locator('.registerCalendarEventTitleValue').fill('仮予定の登録');
        await add.locator('[type="submit"]').click();
        await add.waitFor({state:'hidden'});
        assert.equal(writes[2].calendar_event_status,'tentative');
        assert.equal(writes[2].calendar_event_reminder,'none');
        assert.deepEqual(errors,[]);
        console.log('PASS: calendar status editor, scopes, filters, views and payloads at '+width+'px');
    } catch (error) {
        console.error({width,errors,writes:writes.map(x=>x.action)});
        throw error;
    } finally { await page.close(); }
}
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.GAME_TEST_CHROME||chromium.executablePath(),headless:true,args:['--no-sandbox']});
    try { for (const width of [1280,375]) await run(browser,width); }
    finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
