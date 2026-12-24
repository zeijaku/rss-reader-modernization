'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
    ? process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES + '/playwright' : 'playwright');

async function checkMailQueue(browser) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    try {
        await page.setContent('<link data-mail-widget-style><div id="app-notice" hidden></div><main id="main-content" data-dashboard-current-tab="0"></main>');
        const script = name => page.addScriptTag({path:path.join(__dirname,'../public/js',name)});
        await script('jquery-3.7.1.min.js');
        await page.evaluate(() => {
            window.reads = [];
            window.timers = new Map();
            const set = window.setTimeout, clear = window.clearTimeout;
            let id = -1;
            window.setTimeout = (fn, delay, ...args) => {
                if (delay < 10000 || !delay) return set(fn, delay, ...args);
                const key = id--;
                timers.set(key, {fn,delay});
                return key;
            };
            window.clearTimeout = key => { if (!timers.delete(key)) clear(key); };
            $.ajax = settings => {
                const d = $.Deferred();
                if (settings.data.action === 'mail.widget.list') {
                    d.resolve({ok:true,data:{widgets:[1,2,3].map(widget_id=>({widget_id,widget_location:0,widget_sort_order:widget_id}))}});
                } else {
                    reads.push({id:settings.data.widget_id,timeout:settings.timeout,d});
                }
                return d.promise();
            };
        });
        await script('mail-widget-watchdog.js');
        await script('mail-widget.js');
        await page.waitForFunction(()=>reads.length===1,null,{timeout:3000});
        const snapshot = () => page.evaluate(()=>({
            ids:reads.map(r=>r.id), timers:[...timers.values()].map(t=>t.delay),
            busy:[...document.querySelectorAll('.mail-card')].map(el=>el.getAttribute('aria-busy'))
        }));
        const initial = await snapshot();
        const deadline = await page.evaluate(()=>reads[0].timeout);
        assert.deepEqual(initial.ids,['1']);
        assert.deepEqual(initial.timers,[deadline+1500]);
        await page.evaluate(()=>{ reads[0].d.reject({status:503},'error'); });
        await page.waitForFunction(()=>reads.length===2,null,{timeout:3000});
        assert.deepEqual((await snapshot()).ids,['1','2']);
        await page.evaluate(()=>{ reads[1].d.resolve({ok:true,data:{messages:[]}}); });
        await page.waitForFunction(()=>reads.length===3,null,{timeout:3000});
        assert.deepEqual((await snapshot()).ids,['1','2','3']);
        await page.evaluate(()=>{for(const t of [...timers.values()]) t.fn();});
        assert.deepEqual((await snapshot()).busy,['false','false','false']);
        assert.equal(await page.locator('.mail-card').last().locator('.mail-error').count(),1);
        assert.deepEqual(errors,[]);
        console.log('PASS: sequential mail reads, failure isolation and watchdog deadline');
    } finally { await page.close(); }
}
module.exports = checkMailQueue;
if (require.main === module) {
    (async()=>{
        const browser = await chromium.launch({executablePath:process.env.GAME_TEST_CHROME || chromium.executablePath(),args:['--no-sandbox']});
        try { await checkMailQueue(browser); } finally { await browser.close(); }
    })().catch(e=>{console.error(e);process.exitCode=1;});
}
