'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
    ?process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright':'playwright');
const root=path.resolve(__dirname,'..');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.GAME_TEST_CHROME||chromium.executablePath(),headless:true,args:['--no-sandbox']});
    try {
        for(const width of [1280,360]){
            const context=await browser.newContext({viewport:{width,height:800}});
            const page=await context.newPage(), seen=[], errors=[];
            let active=0,peak=0,hold=false,gate,failedLocation=null,notificationFailure=false;
            const tag=n=>'<script src="/js/'+n+'"></script>';
            const scripts=['jquery-3.7.1.min.js','bootstrap.bundle-5.3.8.min.js','clock-timer.js',
                'dashboard-core.js','notification-center.js','utility-widgets.js','connection-monitor.js','x-widget.js','mail-widget.js'];
            const html='<!doctype html><html><head><meta name="csrf-token" content="'+'a'.repeat(64)+'"></head><body><div id="app-notice" hidden></div><main id="main-content" data-dashboard-current-tab="0" data-dashboard-user-id="7"><div class="dashboard-grid" data-dashboard-widget-location="0"></div></main><div id="widgetCatalog-utility"><div class="widget-catalog-grid"></div></div><div id="widgetCatalog-information"><div class="widget-catalog-grid"></div></div><div id="notificationCenterStatus"></div><div id="notificationCenterList"></div><div id="notificationCenterEmpty"></div>'+scripts.map(tag).join('')+'</body></html>';
            page.on('pageerror',e=>errors.push(String(e)));
            await context.route('**/*',async route=>{
                const u=new URL(route.request().url());
                if(u.hostname!=='startup.test')return route.abort();
                if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:html});
                if(u.pathname==='/api_v1.php'){
                    const d=Object.fromEntries(new URLSearchParams(route.request().postData()||''));
                    seen.push(d);
                    const mutation=d.action==='stock.create';
                    if(!mutation){active++;peak=Math.max(peak,active);}
                    try{
                        if(hold&&!mutation)await gate;
                        else await sleep(350);
                        let status=200,headers={},body={ok:true,data:{widgets:[],notifications:[],unread_count:0}};
                        if(d.action==='widget.list'&&d.widget_location===failedLocation){
                            status=503;body={ok:false,error:{code:'dashboard_widget_unavailable',message:'fixture'}};
                        }
                        if(d.action==='notification.list'&&notificationFailure){
                            status=429;headers={'Retry-After':'1','X-Request-ID':'a'.repeat(24),'X-Dashboard-Retry-Safe':'pre-dispatch'};
                            body={ok:false,error:{code:'rate_limited',message:'fixture'}};
                        }
                        await route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(body)});
                    }finally{if(!mutation)active--;}
                    return;
                }
                const file=path.join(root,'public',u.pathname);
                if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
                return route.fulfill({contentType:u.pathname.endsWith('.css')?'text/css':'text/javascript',body:fs.readFileSync(file)});
            });
            await page.goto('http://startup.test/');
            await page.waitForFunction(()=>window.IGuguruDashboardCore&&IGuguruDashboardCore.readSchedulerSnapshot().completed>=4);
            await sleep(500);
            assert.equal(seen.filter(d=>d.action==='widget.list'&&d.widget_location==='0').length,1,'seven simultaneous real startup discovery modules use one request');
            assert.equal(seen.filter(d=>d.action==='notification.list').length,1);
            assert.equal(seen.filter(d=>d.action==='mail.widget.list').length,1);
            assert.equal(seen.filter(d=>d.action==='x.config.status').length,1);
            assert.ok(peak<=3, JSON.stringify({peak,actions:seen.map(d=>d.action)}));
            assert.equal(errors.length,0,errors.join('\n'));
            // Queue pressure, per-location sharing, independent consumer objects,
            // and fresh CSRF at dispatch. Hold all scheduled requests in flight.
            await page.evaluate(()=>new Promise(resolve=>IGuguruDashboardCore.scheduleDashboardRead('feed.fetch',{content_id:99},5000,null,false).always(resolve)));
            seen.length=0;peak=0;hold=true;let release;gate=new Promise(r=>{release=r;});
            await page.evaluate(()=>{
                const c=IGuguruDashboardCore;
                window.results=[];
                c.initialWidgetList(0).done(d=>{d.data.widgets.push('local-only');results.push('first');});
                c.initialWidgetList('0').done(d=>results.push(d.data.widgets.length===0?'independent':'mutated'));
                c.initialWidgetList(1).done(()=>results.push('location1'));
                c.scheduleInitialRead('widget.openai.get',{widget_id:7},6000).done(()=>results.push('gpt'));
                c.scheduleInitialRead('mail.widget.list',{widget_location:'0'},5000).done(()=>results.push('mail'));
                c.scheduleDashboardRead('feed.fetch',{content_id:8},5000,null,false).done(()=>results.push('feed'));
                c.scheduleInitialRead('stock.create',{content_id:1},4000);
            });
            await page.waitForFunction(()=>IGuguruDashboardCore.readSchedulerSnapshot().active===3&&IGuguruDashboardCore.readSchedulerSnapshot().pending===2);
            await sleep(100);
            assert.equal(seen.filter(d=>d.action==='stock.create').length,1,'mutation bypasses discovery queue');
            assert.equal(seen.filter(d=>d.action==='widget.list'&&d.widget_location==='0').length,1);
            assert.equal(seen.filter(d=>d.action==='widget.list'&&d.widget_location==='1').length,1);
            assert.equal(seen.filter(d=>d.action==='feed.fetch').length,1,'ordinary read after at most two discoveries');
            await page.evaluate(()=>jQuery('meta[name="csrf-token"]').attr('content','b'.repeat(64)));
            hold=false;release();
            await page.waitForFunction(()=>window.results.length===6&&IGuguruDashboardCore.readSchedulerSnapshot().active===0);
            assert.ok((await page.evaluate(()=>results)).includes('independent'));
            assert.equal(seen.find(d=>d.action==='widget.openai.get').csrf_token,'b'.repeat(64));
            assert.equal(seen.find(d=>d.action==='mail.widget.list').csrf_token,'b'.repeat(64));
            await sleep(100);
            assert.ok(peak<=3);
            // No persistent cache: a later read hits the server, and a shared
            // failure settles all subscribers without replaying ambiguous POSTs.
            failedLocation='2';notificationFailure=true;seen.length=0;
            await page.evaluate(()=>{
                const c=IGuguruDashboardCore;window.failures=0;window.after=0;
                c.initialWidgetList(0).done(()=>after++);
                c.initialWidgetList(2).fail(x=>{if(x.status===503)failures++;});
                c.initialWidgetList('2').fail(x=>{if(x.status===503)failures++;});
                c.scheduleInitialRead('notification.list',{limit:50},5000).fail(x=>{if(x.status===429)failures++;});
            });
            await page.waitForFunction(()=>failures===3&&after===1);
            await sleep(1800);
            assert.equal(seen.filter(d=>d.action==='widget.list'&&d.widget_location==='0').length,1);
            assert.equal(seen.filter(d=>d.action==='widget.list'&&d.widget_location==='2').length,1);
            assert.equal(seen.filter(d=>d.action==='notification.list').length,1);
            failedLocation=null;
            await page.evaluate(()=>IGuguruDashboardCore.initialWidgetList(2).done(()=>after++));
            await page.waitForFunction(()=>after===2);
            assert.equal(seen.filter(d=>d.action==='widget.list'&&d.widget_location==='2').length,2);
            assert.equal(errors.length,0,errors.join('\n'));
            console.log('PASS: startup discovery coalesced; max 3 scheduled reads; fair dispatch, fresh CSRF, mutation bypass, independent responses, no cache/replay, failure recovery at '+width+'px');
            await context.close();
        }
    }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
