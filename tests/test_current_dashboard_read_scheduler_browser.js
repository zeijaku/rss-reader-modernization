'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
    ? process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright':'playwright');
const root=path.resolve(__dirname,'..');
const modules=['jquery-3.7.1.min','dashboard-core','dashboard-feed-render','dashboard-feed-fetch',
    'dashboard-search-feed','search-feed-owned-category','all-rss-recent','information-widget-watchdog'];
const markup=(id,search=false,all=false)=>'<section id="card-'+id+'" class="'+(search?'search-feed-card':'feed-card')+'" '+
    (search?'data-dashboard-widget-id="'+id+'"':'data-feed-content-id="'+id+'"')+
    ' data-feed-state="loading"><div class="feed-card-inner"><div class="content-title"></div>'+
    (search?'<button class="search-feed-refresh">Refresh</button><button class="search-edit-trigger" data-search-query="'+
        (all?'全RSS新着\u2060':'fixture')+'">Edit</button>':'<button class="feed-refresh-trigger">Refresh<i></i></button>')+
    '<table><tbody class="content-body"></tbody></table></div></section>';
const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta name="csrf-token" content="'+ 'a'.repeat(64)+'"></head><body><div id="app-notice" hidden></div>'+
    '<main id="main-content">'+Array.from({length:8},(_,i)=>markup(i+1)).join('')+markup(101,true)+markup(102,true,true)+
    '<section class="earthquake-card" id="watch" aria-busy="true"><div class="earthquake-card-body">Waiting</div>'+
    '<button class="earthquake-refresh-trigger" disabled>Refresh</button></section></main>'+
    modules.map(name=>'<script src="/js/'+name+'.js"></script>').join('')+'</body></html>';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.GAME_TEST_CHROME||chromium.executablePath(),
        headless:true,args:['--no-sandbox']});
    try {
        for(const width of [1280,360]){
            const context=await browser.newContext({viewport:{width,height:800},hasTouch:width<600});
            const seen=[],counts=new Map(),errors=[];let active=0,peak=0,sequence=0;
            await context.route('**/*',async route=>{
                const url=new URL(route.request().url());
                if(url.hostname!=='d2.test')return route.abort();
                if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:html});
                if(url.pathname==='/api_v1.php'){
                    const data=Object.fromEntries(new URLSearchParams(route.request().postData()||''));
                    const action=data.action,id=data.content_id||data.widget_id||'',key=action+':'+id;
                    counts.set(key,(counts.get(key)||0)+1);seen.push(data);
                    const isRead=['feed.fetch','widget.search.fetch','widget.allrss.fetch','weather.forecast','earthquake.latest'].includes(action);
                    if(isRead){active++;peak=Math.max(peak,active);}
                    let status=200,body={ok:true,data:{}};
                    const headers={'Content-Type':'application/json','X-Request-ID':(++sequence).toString(16).padStart(24,'0')};
                    try {
                        await sleep(isRead?120:5);
                        if(action==='feed.fetch'){
                            if(id==='1'&&counts.get(key)===1){
                                status=429;headers['Retry-After']='1';headers['X-Dashboard-Retry-Safe']='pre-dispatch';body={ok:false,error:{code:'rate_limited',message:'Wait'}};
                            }else if(id==='2'&&counts.get(key)===1){
                                status=503;body={ok:false,error:{code:'rss_temporarily_unavailable',message:'Unavailable'}};
                            }else{
                                body={ok:true,data:{result_feed:{channel:{title:'Feed '+id,link:'https://example.test/'},item:[]}}};
                                headers['X-RSS-Cache-Status']='hit';
                            }
                        }else if(action==='widget.search.fetch'||action==='widget.allrss.fetch'){
                            body={ok:true,data:{search_result:{items:[],limit:10,failed_count:0}}};
                        }else if(action==='stock.create'){body={ok:true,data:{}};}
                        else if(action==='opml.list'){body={ok:true,data:{feeds:[]}};}
                        await route.fulfill({status,headers,body:JSON.stringify(body)});
                    }finally{if(isRead)active--;}
                    return;
                }
                const file=path.join(root,'public',url.pathname);
                if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
                return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(file)});
            });
            const page=await context.newPage();
            page.on('pageerror',e=>errors.push(String(e)));
            await page.goto('http://d2.test/');
            await page.waitForFunction(()=>window.RssAllRecent&&jQuery.ajax.__allRssRecentPatched===true);
            await page.evaluate(()=>{
                const c=IGuguruDashboardCore;
                c.initCsrfSessionSync();
                c.markFeedObservationInit(10);
                jQuery('#card-8 .content-body, #card-2 .content-body').append('<tr data-feed-preview><td>Cached</td></tr>');
                for(let i=1;i<=8;i++)IGuguruDashboardFeedFetch.fetch_content(jQuery('#card-'+i),{initial:true});
                if(document.querySelectorAll('[data-feed-preview]').length!==2)throw Error('preview cleared during startup');
                IGuguruDashboardSearchFeed.fetchSearchFeed(jQuery('#card-101'),false,true);
                IGuguruDashboardSearchFeed.fetchSearchFeed(jQuery('#card-102'),false,true);
                // Ordinary mutations bypass the read queue, even while all read slots are busy.
                c.apiRequest('stock.create',{fixture:1},4000);
            });
            await page.waitForFunction(()=>IGuguruDashboardCore.readSchedulerSnapshot().active===3&&
                IGuguruDashboardCore.readSchedulerSnapshot().pending>0);
            const queued=await page.locator('#card-8').getAttribute('data-dashboard-read-state');
            assert.equal(queued,'queued');
            // CSRF token must be taken when dispatched, not when initially queued.
            await page.evaluate(()=>jQuery('meta[name="csrf-token"]').attr('content','b'.repeat(64)));
            await page.waitForFunction(()=>IGuguruDashboardCore.feedObservationSnapshot().initial_pending===0);
            assert.equal(await page.locator('[data-feed-preview]').count(),0);
            assert.equal(counts.get('feed.fetch:8'),1);
            assert.equal(peak,3);
            const snap=await page.evaluate(()=>IGuguruDashboardCore.feedObservationSnapshot());
            assert.equal(snap.initial_started,10);assert.equal(snap.initial_success,8);
            assert.equal(snap.initial_failure,2);assert.equal(snap.initial_auto_recovered,1);
            assert.equal(snap.recovered,1);assert.equal(snap.wire_attempts,11);
            assert.equal(counts.get('feed.fetch:1'),2);assert.equal(counts.get('feed.fetch:2'),1);
            assert.equal(counts.get('widget.allrss.fetch:102'),1);assert.ok(!counts.has('widget.search.fetch:102'));
            assert.ok(seen.find(x=>x.action==='feed.fetch'&&x.content_id==='8').csrf_token==='b'.repeat(64));
            assert.ok(seen.findIndex(x=>x.action==='stock.create')<seen.findIndex(x=>x.content_id==='8'));
            assert.equal(await page.locator('#card-2').getAttribute('data-feed-state'),'error');
            await page.evaluate(()=>IGuguruDashboardFeedFetch.fetch_content(jQuery('#card-2'),{preserve:true}));
            await page.waitForFunction(()=>IGuguruDashboardCore.feedObservationSnapshot().recovered===2);
            const after=await page.evaluate(()=>IGuguruDashboardCore.feedObservationSnapshot());
            assert.equal(after.eventual_rate,1);
            assert.equal(await page.locator('#card-2').getAttribute('data-feed-state'),'empty');
            assert.equal(await page.locator('#card-2 .feed-refresh-trigger').isDisabled(),false);
            assert.equal(errors.length,0,errors.join('\n'));
            console.log('PASS: D2 actual jQuery/Chromium queue, retry, CSRF, RSS/Search/All RSS rendering and manual recovery at '+width+'px');
            await context.close();
        }
    }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
