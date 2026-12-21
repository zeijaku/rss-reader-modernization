'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),{execFileSync}=require('child_process');
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
    ?process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright':'playwright');
const root=path.resolve(__dirname,'..');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const modalSource=fs.readFileSync(path.join(root,'app/view/dashboard_modals.php'),'utf8').split('<!-- Weather Widget -->')[1].split('<div class="modal fade" id="registerCalendarWidget"')[0];
const weatherModals=execFileSync(process.env.PHP_BINARY||'php',['-r',
    '$addTargetLocation=0; function app_html($v){return htmlspecialchars($v,ENT_QUOTES,"UTF-8");} eval("?>".stream_get_contents(STDIN));'],
    {input:modalSource,encoding:'utf8'});
const displayKeys=["temperature_change","current_details","rain_outlook","hourly","daily_precipitation","daily_uv","daily_wind"];
const defaultFlags=["1","0","1","0","0","0","0"];
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.GAME_TEST_CHROME||chromium.executablePath(),headless:true,args:['--no-sandbox']});
    try {
        await require('./test_current_mail_queue_browser.js')(browser);
        for(const width of [1280,360]){
            const context=await browser.newContext({viewport:{width,height:800}});
            const page=await context.newPage(), seen=[], errors=[];
            let active=0,peak=0,hold=false,gate,failedLocation=null,notificationFailure=false;
            let weatherFixture=false, weatherRefreshed=false, weatherSaveOk=false, weatherLoads=0;
            let savedWeatherLocation='広島市', savedWeatherDays='3', weatherRace=false, weatherFailure=false;
            const raceReads=[];
            let releaseOld,releaseLatest;
            const oldGate=new Promise(resolve=>releaseOld=resolve);
            const latestGate=new Promise(resolve=>releaseLatest=resolve);
            // This initial fixture omits dashboard.css. Supply the desktop grid's
            // normal row height so Weather size containment cannot collapse the card.
            // The layout matrix below removes inline sizing and loads production grid CSS.
            const weatherCard=id=>'<section class="dashboard-widget weather-card" style="width:280px;max-width:100%'+(width>=768?';height:320px':'')+'" data-dashboard-widget-id="'+id+'" data-widget-width="1"><div class="weather-card-inner"><div class="weather-card-header"><small class="weather-widget-title">Weather</small><button type="button" class="weather-widget-edit-trigger" data-widget-id="'+id+'" data-weather-title="Weather" data-weather-location-query="広島市" data-weather-forecast-days="3" data-widget-width="1" data-widget-height="1" data-widget-style="info"'+(id!==83?displayKeys.map(key=>' data-weather-show-'+key.replace(/_/g,'-')+'="1"').join(''):'')+' data-bs-toggle="modal" data-bs-target="#changeWeatherWidget">編集</button><button type="button" class="weather-refresh-trigger">更新</button></div><div class="weather-card-body"></div></div></section>';
            const weatherBase={location_name:'広島市',current:{temperature:12.4,weather_code:0,label:'快晴',icon:'fas fa-sun'},temperature_change:{max:2,min:-1},days:[{date:'2026-12-04',label:'快晴',icon:'fas fa-sun',temperature_max:14,temperature_min:5,precipitation_probability:0}],updated_at:'2026-12-04T00:00:00Z',stale:false};
            const dailyUV=[0,5.9,6,8,11,2.9,null];
            const dailyUVLabels=['弱い','中程度','強い','非常に強い','極端に強い','弱い',null];
            const weatherDays=Array.from({length:7},(_,i)=>({
                ...weatherBase.days[0],date:new Date(Date.UTC(2026,11,4+i)).toISOString().slice(0,10),
                precipitation_sum:i===0?12.3:i===2?null:0,uv_index_max:dailyUV[i],uv_label:dailyUVLabels[i],
                wind_speed_max:i===0?4.3:i===2?null:0,wind_gusts_max:i===0?8.6:i===2?null:0
            }));
            const invalidDaily={...weatherDays[0],precipitation_sum:-1,uv_index_max:5,
                uv_label:'<img src=x onerror=alert(1)>',wind_speed_max:'0',wind_gusts_max:201};
            const weatherHours=Array.from({length:14},(_,i)=>({
                time:new Date(Date.UTC(2026,11,4,22+i)).toISOString().slice(0,16),
                temperature:i===1?null:8+i,weather_code:0,label:i===2?'<img src=x onerror=alert(1)>':'快晴',
                icon:i===1?null:'fas fa-sun',precipitation_probability:i===1?null:i===2?80:0,
                precipitation:i===1?null:i===2?1.2:0,is_day:i>=10
            }));
            const rainOutlook={as_of:'2026-12-04T21:30',
                today:{date:'2026-12-04',status:'rain_expected',start_from:'2026-12-04T23:00',
                    start_until:'2026-12-05T00:00',start_interval_in_progress:false,max_precipitation_probability:80,
                    coverage_complete:true,umbrella_advice:'strongly_recommended',umbrella_recommended:true},
                tomorrow:{date:'2026-12-05',status:'low',start_from:null,start_until:null,
                    max_precipitation_probability:0,coverage_complete:true,umbrella_advice:'not_needed',umbrella_recommended:false}};
            const refreshedOutlook={...rainOutlook,today:{...rainOutlook.today,status:'snow_expected',
                    start_from:null,start_until:null,umbrella_advice:'unknown',umbrella_recommended:null},
                tomorrow:{...rainOutlook.tomorrow,status:'low',coverage_complete:false,
                    umbrella_advice:'not_needed',max_precipitation_probability:null}};
            const tag=n=>'<script src="/js/'+n+'"></script>';
            const scripts=['jquery-3.7.1.min.js','bootstrap.bundle-5.3.8.min.js','clock-timer.js',
                'dashboard-core.js','notification-center.js','utility-widgets.js','connection-monitor.js','x-widget.js','mail-widget.js'];
            const html='<!doctype html><html><head><meta charset="UTF-8"><meta name="csrf-token" content="'+'a'.repeat(64)+'"></head><body><div id="app-notice" hidden></div><main id="main-content" data-dashboard-current-tab="0" data-dashboard-user-id="7"><div class="dashboard-grid" data-dashboard-widget-location="0"></div></main><div id="widgetCatalog-utility"><div class="widget-catalog-grid"></div></div><div id="widgetCatalog-information"><div class="widget-catalog-grid"></div></div><div id="notificationCenterStatus"></div><div id="notificationCenterList"></div><div id="notificationCenterEmpty"></div>'+scripts.map(tag).join('')+'</body></html>';
            page.on('pageerror',e=>errors.push(String(e)));
            await context.route('**/*',async route=>{
                const u=new URL(route.request().url());
                if(u.hostname!=='startup.test')return route.abort();
                if(u.pathname==='/'){
                    if(weatherFixture)weatherLoads++;
                    return route.fulfill({contentType:'text/html',body:weatherFixture
                    ?html.replace('</head>','<link rel="stylesheet" href="/css/bootstrap-5.3.8.min.css"><link rel="stylesheet" href="/css/all.css"><link rel="stylesheet" href="/css/utility-widgets.css"></head>')
                        .replace('data-dashboard-widget-location="0"></div>','data-dashboard-widget-location="0">'+weatherCard(81)+weatherCard(82)+weatherCard(83)+'</div>')
                        .replace('</body>',weatherModals+tag('widget-card-refresh.js')+tag('widget-settings-no-reload.js')+'</body>')
                    :html});
                }
                if(u.pathname==='/api_v1.php'){
                    const d=Object.fromEntries(new URLSearchParams(route.request().postData()||''));
                    seen.push(d);
                    const mutation=d.action==='stock.create'||d.action==='widget.weather.create'||d.action==='widget.weather.update';
                    if(!mutation){active++;peak=Math.max(peak,active);}
                    try{
                        if(hold&&!mutation)await gate;
                        else await sleep(350);
                        let status=200,headers={},body={ok:true,data:{widgets:[],notifications:[],unread_count:0}};
                        if(d.action==='weather.forecast'){
                            // Capture the server configuration at request time, not response time.
                            const locationAtRead=savedWeatherLocation,daysAtRead=savedWeatherDays;
                            const current=d.widget_id==='81'?{...weatherBase.current,apparent_temperature:weatherRefreshed?null:10.8,
                                humidity:weatherRefreshed?'0':62,wind_speed:weatherRefreshed?0:3.2,wind_direction:315,
                                wind_gusts:6.8,surface_pressure:1018.2,precipitation:0,precipitation_interval_seconds:900,
                                is_day:weatherRefreshed?true:false}:weatherBase.current;
                            body={ok:true,data:{forecast:{...weatherBase,current,stale:d.widget_id!=='81'||weatherRefreshed,
                                ...(d.widget_id==='81'?{days:weatherRefreshed?[invalidDaily,...weatherDays.slice(1,5)]:weatherDays.slice(0,width===1280?7:3),
                                    hourly:weatherRefreshed?[]:weatherHours,
                                    rain_outlook:weatherRefreshed?refreshedOutlook:rainOutlook,
                                    forecast_context:{local_date:weatherRefreshed?'2026-12-05':'2026-12-04',reference_date:'2026-12-04',
                                        reference_source:'current_time',date_status:weatherRefreshed?'past_date':'same_day'}}:{})}}};
                            if(weatherRace&&d.widget_id==='81'){
                                const read={location:locationAtRead,days:daysAtRead,force:d.force};
                                const index=raceReads.push(read);
                                body.data.forecast.location_name=locationAtRead;
                                body.data.forecast.days=weatherDays.slice(0,Number(daysAtRead));
                                if(index===1)await oldGate;
                                if(index===2)await latestGate;
                                if(weatherFailure){status=503;body={ok:false,error:{message:'予報取得テストエラー'}};}
                            }
                        }
                        if(d.action==='widget.weather.create'||d.action==='widget.weather.update'){
                            if(!weatherSaveOk){status=422;body={ok:false,error:{message:'設定テストエラー'}};}
                            else {
                                if(d.action==='widget.weather.update'&&d.widget_id==='81'){
                                    savedWeatherLocation=d.weather_location;
                                    savedWeatherDays=d.weather_forecast_days;
                                }
                                body={ok:true,data:{widget_id:81,location_name:savedWeatherLocation}};
                            }
                        }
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
                const contentType=u.pathname.endsWith('.css')?'text/css; charset=utf-8':u.pathname.endsWith('.woff2')?'font/woff2':u.pathname.endsWith('.ttf')?'font/ttf':'text/javascript; charset=utf-8';
                return route.fulfill({contentType,body:fs.readFileSync(file)});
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
            // Exercise real Weather rendering with new and legacy payloads, then a manual refresh.
            weatherFixture=true;
            await page.reload();
            const card=page.locator('.weather-card[data-dashboard-widget-id="81"]');
            const legacy=page.locator('.weather-card[data-dashboard-widget-id="82"]');
            await card.locator('.weather-current-details').waitFor();
            await legacy.locator('.weather-current-details').waitFor();
            const compact=page.locator('.weather-card[data-dashboard-widget-id="83"]');
            await compact.locator('.weather-rain-outlook').waitFor();
            assert.equal(await compact.locator('.weather-current-temp').textContent(),'12.4℃');
            assert.equal(await compact.locator('.weather-day').count(),1);
            assert.equal(await compact.locator('.weather-temperature-change').count(),1);
            assert.equal(await compact.locator('.weather-rain-empty').textContent(),'降雨予測は取得できていません。');
            assert.equal(await compact.locator('.weather-current-details,.weather-hourly,.weather-day-details').count(),0);
            assert.equal(await compact.locator('.information-widget-stale').count(),1);
            assert.equal(await compact.locator('.information-widget-source a').getAttribute('href'),'https://open-meteo.com/');
            const officialLinks=async target=>{
                const links=target.locator('.weather-official-links');
                assert.equal(await links.count(),1,'one official links block');
                assert.deepEqual(await links.locator('a').evaluateAll(nodes=>nodes.map(a=>({
                    href:a.getAttribute('href'),target:a.target,rel:a.rel,text:a.textContent
                }))),[
                    {href:'https://www.jma.go.jp/bosai/nowc/',target:'_blank',rel:'noopener noreferrer',text:'雨雲レーダー（気象庁）'},
                    {href:'https://www.env.go.jp/air/portal.html',target:'_blank',rel:'noopener noreferrer',text:'大気環境情報（環境省）'}
                ]);
                assert.ok((await links.locator('.weather-air-quality-note').textContent()).includes('Air Quality Widget'));
                assert.equal(await target.locator('.air-quality-main,.air-quality-pm').count(),0,'no duplicated Air Quality data in Weather');
                assert.ok(await links.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'official links fit card');
                if(width<=360)assert.ok(await links.locator('a').evaluateAll(nodes=>nodes.every(a=>a.getBoundingClientRect().height>=44)));
            };
            await officialLinks(card);
            await officialLinks(legacy);
            await officialLinks(compact);
            const externalRequests=[];
            page.on('request',request=>{if(/^https:\/\//.test(request.url()))externalRequests.push(request.url());});
            const aqReadsBefore=seen.filter(d=>d.action==='airquality.current').length;
            const details=async locator=>locator.locator('.weather-current-detail').evaluateAll(nodes=>
                Object.fromEntries(nodes.map(n=>[n.querySelector('dt').textContent,n.querySelector('dd').textContent])));
            assert.deepEqual(await details(card),{'体感温度':'10.8℃','湿度':'62%','風向':'北西','風速':'3.2 m/s',
                '突風':'6.8 m/s','地上気圧':'1018.2 hPa','降水量（直前15分）':'0 mm'});
            assert.equal(await card.locator('.weather-current-icon i').getAttribute('class'),'fas fa-moon');
            assert.equal(await card.locator('.weather-current-temp').textContent(),'12.4℃');
            assert.equal(await card.locator('.weather-day-rain').first().textContent(),'降水 0%');
            assert.equal(await card.locator('.weather-temperature-change').count(),1);
            assert.equal(await card.locator('.weather-date-context').count(),0);
            assert.equal(await legacy.locator('.information-widget-stale').count(),1);
            assert.ok(Object.values(await details(legacy)).every(value=>value==='—'));
            assert.equal(await legacy.locator('.weather-current-icon i').getAttribute('class'),'fas fa-sun');
            assert.equal(await card.locator('.information-widget-source a').getAttribute('href'),'https://open-meteo.com/');
            assert.ok(await card.locator('.weather-current-details').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
            const dailyCards=card.locator('.weather-day');
            assert.equal(await dailyCards.count(),width===1280?7:3,'all configured days remain visible');
            const dailyFirst=dailyCards.nth(0),dailyZero=dailyCards.nth(1),dailyMissing=dailyCards.nth(2);
            assert.equal(await dailyFirst.locator('.weather-day-temp').textContent(),'14 / 5℃');
            assert.equal(await dailyFirst.locator('.weather-day-precipitation').textContent(),'雨雪量 12.3 mm');
            assert.equal(await dailyFirst.locator('.weather-day-uv-value').textContent(),'最大UV 0');
            assert.equal(await dailyFirst.locator('.weather-day-uv-label').textContent(),'弱い');
            assert.equal(await dailyFirst.locator('.weather-uv-low').count(),1);
            assert.equal(await dailyFirst.locator('.weather-day-wind').textContent(),'最大風速 4.3 m/s');
            assert.equal(await dailyFirst.locator('.weather-day-gusts').textContent(),'最大突風 8.6 m/s');
            assert.equal(await dailyZero.locator('.weather-day-precipitation').textContent(),'雨雪量 0 mm');
            assert.equal(await dailyZero.locator('.weather-day-wind').textContent(),'最大風速 0 m/s');
            assert.equal(await dailyZero.locator('.weather-day-gusts').textContent(),'最大突風 0 m/s');
            assert.equal(await dailyZero.locator('.weather-uv-moderate').count(),1);
            assert.equal(await dailyMissing.locator('.weather-day-precipitation').textContent(),'雨雪量 —');
            assert.equal(await dailyMissing.locator('.weather-day-wind').textContent(),'最大風速 —');
            assert.equal(await dailyMissing.locator('.weather-day-gusts').textContent(),'最大突風 —');
            assert.equal(await dailyMissing.locator('.weather-uv-high').count(),1);
            if(width===1280){
                assert.equal(await dailyCards.nth(3).locator('.weather-uv-very-high').count(),1);
                assert.equal(await dailyCards.nth(4).locator('.weather-uv-extreme').count(),1);
                assert.equal(await dailyCards.nth(6).locator('.weather-day-uv-value').textContent(),'最大UV —');
            }
            assert.equal(await legacy.locator('.weather-day-precipitation').textContent(),'雨雪量 —');
            assert.equal(await legacy.locator('.weather-day-uv-value').textContent(),'最大UV —');
            assert.equal(await legacy.locator('.weather-day-uv-label').textContent(),'—');
            assert.equal(await legacy.locator('.weather-day-wind').textContent(),'最大風速 —');
            assert.equal(await legacy.locator('.weather-day-gusts').textContent(),'最大突風 —');
            assert.ok(await dailyCards.evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth+1)));
            const hourly=card.locator('.weather-hourly');
            const slots=hourly.locator('.weather-hourly-item');
            assert.equal(await slots.count(),12,'initial hourly display capped at 12');
            assert.equal(await slots.nth(0).locator('.weather-hourly-date').textContent(),'12/4');
            assert.equal(await slots.nth(0).locator('.weather-hourly-time').textContent(),'22:00');
            assert.equal(await slots.nth(2).locator('.weather-hourly-date').textContent(),'12/5');
            assert.equal(await slots.nth(0).locator('.weather-hourly-icon i').getAttribute('class'),'fas fa-moon');
            assert.equal(await slots.nth(10).locator('.weather-hourly-icon i').getAttribute('class'),'fas fa-sun');
            assert.equal(await slots.nth(0).locator('.weather-hourly-probability').textContent(),'0%');
            assert.equal(await slots.nth(0).locator('.weather-hourly-precipitation').textContent(),'0 mm');
            assert.equal(await slots.nth(1).locator('.weather-hourly-temp').textContent(),'—');
            assert.equal(await slots.nth(1).locator('.weather-hourly-icon').textContent(),'—');
            assert.equal(await slots.nth(1).locator('.weather-hourly-probability').textContent(),'—');
            assert.equal(await slots.nth(1).locator('.weather-hourly-probability-bar').count(),0);
            assert.equal(await slots.nth(1).locator('.weather-hourly-precipitation').textContent(),'—');
            assert.equal(await slots.nth(2).locator('.weather-hourly-probability').textContent(),'80%');
            assert.equal(await slots.nth(2).locator('.weather-hourly-probability-bar').evaluate(el=>el.style.height),'80%');
            assert.equal(await slots.nth(2).locator('.weather-hourly-precipitation').textContent(),'1.2 mm');
            assert.equal(await hourly.locator('img').count(),0,'untrusted label never inserted as HTML');
            assert.equal(await hourly.locator('svg circle').count(),11);
            assert.equal((await hourly.locator('svg path').getAttribute('d')).match(/M/g).length,2,'line breaks at missing temperature');
            assert.ok(await hourly.locator('.weather-hourly-scroll').evaluate(el=>el.scrollWidth>el.clientWidth));
            assert.ok(await card.locator('.weather-card-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
            assert.equal(await legacy.locator('.weather-hourly-empty').textContent(),'時間別予報は取得できていません。');
            const outlook=card.locator('.weather-rain-outlook');
            const rainDays=outlook.locator('.weather-rain-day');
            assert.equal(await rainDays.count(),2);
            assert.equal(await rainDays.nth(0).locator('.weather-rain-date').textContent(),'取得時点の今日（2026-12-04）');
            assert.equal(await rainDays.nth(1).locator('.weather-rain-date').textContent(),'取得時点の明日（2026-12-05）');
            assert.equal(await rainDays.nth(0).locator('.weather-rain-status').textContent(),'雨の予測あり');
            assert.equal(await rainDays.nth(0).locator('.weather-rain-onset').textContent(),'最初の雨予測：23:00～2026-12-05 00:00頃');
            assert.equal(await rainDays.nth(0).locator('.weather-rain-advice').textContent(),'傘の携帯を強く推奨');
            assert.equal(await rainDays.nth(0).locator('.weather-rain-advice i').getAttribute('class'),'fas fa-umbrella');
            assert.equal(await rainDays.nth(1).locator('.weather-rain-probability').textContent(),'最大降水確率：0%');
            assert.equal(await rainDays.nth(1).locator('.weather-rain-advice').textContent(),'傘は原則不要');
            assert.equal(await rainDays.nth(1).locator('.weather-rain-onset').count(),0);
            assert.equal(await outlook.locator('.weather-rain-warning').count(),0);
            assert.ok((await outlook.textContent()).includes('予報基準：2026-12-04 21:30（現地時刻）'));
            assert.equal(await legacy.locator('.weather-rain-empty').textContent(),'降雨予測は取得できていません。');
            assert.equal(await legacy.locator('.weather-rain-day').count(),0);
            assert.ok(await outlook.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
            weatherRefreshed=true;
            await card.locator('.weather-refresh-trigger').click();
            await card.locator('.weather-current-icon i.fa-sun').waitFor();
            const refreshed=await details(card);
            assert.equal(await dailyCards.count(),5);
            assert.equal(await dailyFirst.locator('.weather-day-precipitation').textContent(),'雨雪量 —');
            assert.equal(await dailyFirst.locator('.weather-day-uv-value').textContent(),'最大UV 5');
            assert.equal(await dailyFirst.locator('.weather-day-uv-label').textContent(),'—');
            assert.equal(await dailyFirst.locator('.weather-day-wind').textContent(),'最大風速 —');
            assert.equal(await dailyFirst.locator('.weather-day-gusts').textContent(),'最大突風 —');
            assert.equal(await dailyFirst.locator('img').count(),0);
            assert.ok(await dailyCards.evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth+1)));
            assert.equal(await card.locator('.weather-hourly-empty').textContent(),'時間別予報は取得できていません。');
            assert.equal(await card.locator('.weather-hourly-item').count(),0);
            assert.equal(await outlook.locator('.weather-rain-warning').count(),1);
            assert.ok((await card.locator('.weather-date-context').textContent()).includes('2026-12-04'));
            assert.equal(await card.locator('.weather-temperature-change strong').textContent(),'取得時点の前日比');
            assert.equal(await rainDays.nth(0).locator('.weather-rain-date').textContent(),'取得時点の今日（2026-12-04）');
            assert.equal(await card.locator('.information-widget-stale').count(),1);
            assert.equal(await rainDays.nth(0).locator('.weather-rain-status').textContent(),'雪の予測あり');
            assert.equal(await rainDays.nth(0).locator('.weather-rain-status i').getAttribute('class'),'fas fa-snowflake');
            assert.equal(await rainDays.nth(0).locator('.weather-rain-onset').count(),0);
            assert.equal(await rainDays.nth(0).locator('.weather-rain-advice').textContent(),'傘の必要性は不明');
            assert.equal(await rainDays.nth(1).locator('.weather-rain-status').textContent(),'降雨予測は不明');
            assert.equal(await rainDays.nth(1).locator('.weather-rain-advice').textContent(),'傘の必要性は不明');
            assert.equal(await rainDays.nth(1).locator('.weather-rain-probability').textContent(),'最大降水確率：—');
            assert.equal(await rainDays.nth(1).locator('.weather-rain-note').textContent(),'一部の予報が不足しています。');
            assert.equal(refreshed['体感温度'],'—');
            assert.equal(refreshed['湿度'],'—','nonnumeric payload is not displayed as zero');
            assert.equal(refreshed['風向'],'無風');
            assert.equal(refreshed['風速'],'0 m/s');
            assert.equal(refreshed['降水量（直前15分）'],'0 mm');
            assert.ok(seen.some(d=>d.action==='weather.forecast'&&d.widget_id==='81'&&d.force==='1'));
            assert.equal(errors.length,0,errors.join('\n'));
            console.log('PASS: Weather current, hourly, rain outlook, daily rain/UV/wind, 3/5/7 days, zero/missing, safe labels, legacy/stale, scroll and refresh at '+width+'px');
            // Real Weather modal markup and both existing request paths.
            const register=page.locator('#registerWeatherWidgetForm'),edit=page.locator('#changeWeatherWidgetForm');
            const flags=async form=>form.locator('input[name^="weather_show_"]').evaluateAll(nodes=>nodes.map(n=>n.checked?'1':'0'));
            assert.deepEqual(await flags(register),defaultFlags);
            await register.locator('.registerWeatherLocation').evaluate(el=>el.value='広島市');
            await register.locator('input[name="weather_show_hourly"]').evaluate(el=>el.checked=true);
            await register.evaluate(el=>el.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
            await page.waitForFunction(()=>document.querySelector('#app-notice').textContent==='設定テストエラー'&&!document.querySelector('#registerWeatherWidgetForm button[type=submit]').disabled);
            const create=seen.filter(d=>d.action==='widget.weather.create').at(-1);
            assert.deepEqual(displayKeys.map(k=>create['weather_show_'+k]),['1','0','1','1','0','0','0']);
            assert.equal(create.csrf_token,'a'.repeat(64));
            assert.equal(create.weather_location,'広島市');
            const trigger=card.locator('.weather-widget-edit-trigger');
            await trigger.click();
            await page.locator('#changeWeatherWidget.show').waitFor();
            assert.deepEqual(await flags(edit),displayKeys.map(()=> '1'));
            const beforeSave=await card.locator('.weather-card-body').innerHTML();
            const siblingBefore=await legacy.locator('.weather-card-body').innerHTML();
            for(const key of displayKeys.filter(k=>k!=='daily_uv')){
                await edit.locator('input[name="weather_show_'+key+'"]').uncheck();
            }
            const expected=await flags(edit);
            await edit.locator('button[type=submit]').click();
            await page.waitForFunction(()=>document.querySelector('#app-notice').textContent==='設定テストエラー'&&!document.querySelector('#changeWeatherWidgetForm button[type=submit]').disabled);
            assert.deepEqual(await flags(edit),expected,'failed update retains unsaved selections');
            assert.equal(await trigger.getAttribute('data-weather-show-hourly'),'1','failed update does not change saved flags');
            assert.equal(await card.locator('.weather-card-body').innerHTML(),beforeSave,'failed update does not redraw');
            weatherSaveOk=true;
            const forecastRequests=seen.filter(d=>d.action==='weather.forecast').length;
            await edit.locator('button[type=submit]').click();
            await page.locator('#changeWeatherWidget').waitFor({state:'hidden'});
            const updates=seen.filter(d=>d.action==='widget.weather.update');
            assert.equal(updates.length,2,'one update per submit');
            assert.deepEqual(displayKeys.map(k=>updates.at(-1)['weather_show_'+k]),expected);
            assert.equal(updates.at(-1).csrf_token,'a'.repeat(64));
            assert.equal(updates.at(-1).widget_id,'81');
            assert.equal(weatherLoads,1,'settings update never reloads page');
            assert.equal(seen.filter(d=>d.action==='weather.forecast').length,forecastRequests,'display setting only does not fetch forecast');
            assert.equal(await card.locator('.weather-temperature-change,.weather-current-details,.weather-rain-outlook,.weather-hourly,.weather-day-precipitation,.weather-day-wind,.weather-day-gusts').count(),0);
            assert.equal(await card.locator('.weather-day-uv').count(),5);
            assert.equal(await dailyFirst.locator('.weather-day-uv-value').textContent(),'最大UV 5');
            assert.equal(await card.locator('.weather-current-temp').textContent(),'12.4℃');
            assert.equal(await dailyCards.count(),5);
            assert.equal(await card.locator('.information-widget-stale').count(),1);
            assert.equal(await card.locator('.information-widget-source a').getAttribute('href'),'https://open-meteo.com/');
            assert.equal(await legacy.locator('.weather-card-body').innerHTML(),siblingBefore,'sibling card untouched');
            await trigger.click();
            await page.locator('#changeWeatherWidget.show').waitFor();
            assert.deepEqual(await flags(edit),expected,'reopen reads newly saved flags');
            await edit.locator('input[name="weather_show_daily_uv"]').uncheck();
            await edit.locator('button[type=submit]').click();
            await page.locator('#changeWeatherWidget').waitFor({state:'hidden'});
            assert.equal(await card.locator('.weather-day-details').count(),0,'all daily extras disabled, no empty wrapper');
            await officialLinks(card);
            assert.equal(await dailyCards.count(),5);
            await trigger.click();
            await page.locator('#changeWeatherWidget.show').waitFor();
            for(const key of displayKeys)await edit.locator('input[name="weather_show_'+key+'"]').check();
            await edit.locator('button[type=submit]').click();
            await page.locator('#changeWeatherWidget').waitFor({state:'hidden'});
            assert.equal(await card.locator('.weather-card-body').innerHTML(),beforeSave,'all sections restored from same forecast');
            assert.equal(await legacy.locator('.weather-card-body').innerHTML(),siblingBefore);
            assert.equal(weatherLoads,1);
            assert.equal(seen.filter(d=>d.action==='weather.forecast').length,forecastRequests);
            await compact.locator('.weather-widget-edit-trigger').click();
            await page.locator('#changeWeatherWidget.show').waitFor();
            assert.deepEqual(await flags(edit),defaultFlags,'legacy widget uses defaults instead of previous widget values');
            await edit.locator('button[data-bs-dismiss="modal"]').first().click();
            await page.locator('#changeWeatherWidget').waitFor({state:'hidden'});
            // A pending manual read cannot consume a later, saved location/day change.
            weatherRace=true;
            const waitReads=async count=>{
                for(let i=0;i<100&&raceReads.length<count;i++)await sleep(50);
                assert.equal(raceReads.length,count,'expected number of forecast reads');
            };
            await card.locator('.weather-refresh-trigger').click();
            await waitReads(1);
            assert.deepEqual(raceReads[0],{location:'広島市',days:'3',force:'1'});
            const saveWeather=async(location,days,hourly)=>{
                await trigger.click();
                await page.locator('#changeWeatherWidget.show').waitFor();
                await edit.locator('.changeWeatherLocation').fill(location);
                await edit.locator('.changeWeatherForecastDays').selectOption(days);
                await edit.locator('input[name="weather_show_hourly"]').setChecked(hourly);
                await edit.locator('button[type=submit]').click();
                await page.locator('#changeWeatherWidget').waitFor({state:'hidden'});
            };
            await saveWeather('福山市','5',true);
            await saveWeather('呉市','7',false);
            await saveWeather('呉市','7',true); // display-only during a pending read
            assert.equal(raceReads.length,1,'no concurrent forecast requests');
            assert.equal(await card.locator('.weather-refresh-trigger').isDisabled(),true);
            releaseOld();
            await waitReads(2);
            assert.deepEqual(raceReads[1],{location:'呉市',days:'7',force:'1'});
            assert.equal(await card.locator('.weather-location').count(),0,'obsolete location is never rendered while successor is pending');
            assert.equal(await card.getAttribute('aria-busy'),'true');
            releaseLatest();
            await card.locator('.weather-location').waitFor();
            assert.equal(await card.locator('.weather-location').textContent(),'呉市');
            assert.equal(await dailyCards.count(),7);
            assert.equal(await card.locator('.weather-hourly').count(),1,'latest display flags applied');
            await page.waitForFunction(()=>!document.querySelector('.weather-card[data-dashboard-widget-id="81"] .weather-refresh-trigger').disabled);
            assert.equal(raceReads.length,2,'multiple changes coalesce to one successor');
            assert.equal(await legacy.locator('.weather-card-body').innerHTML(),siblingBefore);
            await saveWeather('呉市','7',false);
            assert.equal(await card.locator('.weather-hourly').count(),0);
            assert.equal(raceReads.length,2,'display-only save reuses new forecast');
            weatherFailure=true;
            await card.locator('.weather-refresh-trigger').click();
            await waitReads(3);
            await page.waitForFunction(()=>document.querySelector('.weather-card[data-dashboard-widget-id="81"] .weather-card-body').textContent.includes('天気情報を取得出来ませんでした'));
            await saveWeather('呉市','7',true);
            assert.equal(await card.locator('.weather-location').count(),0,'failed read cannot resurrect old forecast');
            await officialLinks(card);
            assert.equal(await card.locator('.information-widget-source').count(),0,'failed read does not imply data attribution');
            assert.equal(seen.filter(d=>d.action==='airquality.current').length,aqReadsBefore,'Weather does not fetch Air Quality');
            assert.deepEqual(externalRequests,[],'no background external navigation or resources');
            console.log('PASS: Weather official fixed HTTPS links, safe new tab, no duplicate AQ data, compact/stale/error states at '+width+'px');
            assert.equal(raceReads.length,3);
            assert.equal(weatherLoads,1);
            assert.equal(errors.length,0,errors.join('\n'));
            console.log('PASS: Weather pending reads coalesce saved location/day changes, ignore obsolete response, apply latest display and retain failure at '+width+'px');
            console.log('PASS: Weather real modal defaults, create/update payload, strict off flags, failed save, compact/full rendering, isolated redraw, legacy reset and no forecast request/reload at '+width+'px');
            if(width===1280){
                // Exercise the production grid CSS separately from the narrow scheduler fixture.
                weatherFailure=false;weatherRefreshed=false;
                await card.locator('.weather-refresh-trigger').click();
                await card.locator('.weather-hourly-item').first().waitFor();
                await page.addStyleTag({url:'/css/dashboard.css'});
                await page.addStyleTag({url:'/css/dashboard-card-wheel.css'});
                await page.locator('.weather-card').evaluateAll(nodes=>nodes.forEach(el=>{
                    el.removeAttribute('style');
                    el.querySelector('.weather-widget-title').classList.add('widget-title-text');
                }));
                const readsBeforeLayout=seen.filter(d=>d.action==='weather.forecast').length;
                for(const [viewport,height] of [[1280,800],[768,800],[360,640],[320,480]]){
                    await page.setViewportSize({width:viewport,height});
                    for(const columns of [1,2,3,4]){
                        for(const rows of [1,2]){
                            const dimensions=await card.evaluate((el,{columns,rows})=>{
                                el.setAttribute('data-widget-width',String(columns));
                                el.setAttribute('data-widget-height',String(rows));
                                const body=el.querySelector('.weather-card-body');
                                const inner=el.querySelector('.weather-card-inner');
                                const header=el.querySelector('.weather-card-header');
                                const hourly=el.querySelector('.weather-hourly-scroll');
                                const daily=el.querySelector('.weather-days');
                                const cells=Array.from(daily.children);
                                const footer=el.querySelector('.information-widget-source');
                                body.scrollTop=body.scrollHeight;
                                const bottomReachable=footer.getBoundingClientRect().bottom<=body.getBoundingClientRect().bottom+2;
                                body.scrollTop=0;
                                hourly.scrollLeft=hourly.scrollWidth;
                                const horizontalReachable=hourly.scrollWidth<=hourly.clientWidth+1||hourly.scrollLeft>0;
                                hourly.scrollLeft=0;
                                return {
                                    bodyFits:body.scrollWidth<=body.clientWidth+1,
                                    dailyFits:cells.every(n=>n.scrollWidth<=n.clientWidth+1),
                                    cardFits:el.getBoundingClientRect().right<=innerWidth+1&&el.getBoundingClientRect().left>=-1,
                                    footerReachable:bottomReachable,
                                    horizontalReachable,
                                    hourlyFits:hourly.getBoundingClientRect().right<=body.getBoundingClientRect().right+1,
                                    verticalOverflow:body.scrollHeight>body.clientHeight+1,
                                    maxHeight:getComputedStyle(body).maxHeight,
                                    overflowX:getComputedStyle(body).overflowX,
                                    overflowY:getComputedStyle(body).overflowY,
                                    bodyHeight:body.clientHeight,
                                    scrollHeight:body.scrollHeight,
                                    cardHeight:inner.getBoundingClientRect().height,
                                    headerHeight:header.getBoundingClientRect().height,
                                    dailyColumns:getComputedStyle(daily).gridTemplateColumns.split(' ').length,
                                    bodyWidth:body.clientWidth-parseFloat(getComputedStyle(body).paddingLeft)-parseFloat(getComputedStyle(body).paddingRight)
                                };
                            },{columns,rows});
                            const label=viewport+'px '+columns+'x'+rows;
                            for(const key of ['bodyFits','dailyFits','cardFits','footerReachable','horizontalReachable','hourlyFits'])assert.ok(dimensions[key],key+' '+label+' '+JSON.stringify(dimensions));
                            assert.ok(dimensions.headerHeight>=44,label);
                            assert.equal(dimensions.dailyColumns,dimensions.bodyWidth>=416?5:dimensions.bodyWidth<=224?2:3,'actual-width daily grid '+label);
                            if(viewport>=768){
                                assert.ok(dimensions.cardHeight>=319,label);
                                if(rows===1)assert.ok(dimensions.cardHeight<640,'one-row card does not expand to full forecast height '+label);
                                if(columns===1&&rows===1)assert.ok(dimensions.verticalOverflow,'desktop details scroll internally '+label);
                            }else {
                                assert.equal(dimensions.maxHeight,'none','mobile releases shared height limit '+label);
                                assert.equal(dimensions.overflowX,'visible','mobile body does not create horizontal scroll container '+label);
                                assert.equal(dimensions.overflowY,'visible','mobile body uses page scroll '+label);
                                assert.equal(dimensions.verticalOverflow,false,'mobile uses page scroll '+label+' '+JSON.stringify(dimensions));
                            }
                        }
                    }
                    console.log('PASS: Weather grid 4 widths / 2 heights at '+viewport+'px');
                    if(viewport<=360){
                        for(const modalId of ['registerWeatherWidget','changeWeatherWidget']){
                            const modal=page.locator('#'+modalId);
                            // Bootstrap ignores hide() while a fade-in is still transitioning.
                            // Wait for the documented completion event, not merely visibility.
                            await modal.evaluate(el=>new Promise((resolve,reject)=>{
                                const timer=setTimeout(()=>reject(new Error('Weather modal shown event timeout: '+el.id)),5000);
                                el.addEventListener('shown.bs.modal',()=>{clearTimeout(timer);resolve();},{once:true});
                                bootstrap.Modal.getOrCreateInstance(el).show();
                            }));
                            const last=modal.locator('input[name="weather_show_daily_wind"]');
                            const beforeChecked=await last.isChecked();
                            await modal.locator('label[for$="WeatherShow_daily_wind"]').click();
                            assert.equal(await last.isChecked(),!beforeChecked,'last setting label toggles checkbox '+modalId);
                            const geometry=await modal.evaluate(el=>{
                                const body=el.querySelector('.modal-body'),footer=el.querySelector('.modal-footer');
                                const btn=footer.querySelector('button[type=submit]').getBoundingClientRect();
                                return {fits:body.scrollWidth<=body.clientWidth+1,scrolls:body.scrollHeight>body.clientHeight,
                                    footerVisible:btn.top>=0&&btn.bottom<=innerHeight+1&&btn.left>=0&&btn.right<=innerWidth+1,
                                    target:el.querySelector('label[for$="WeatherShow_daily_wind"]').getBoundingClientRect().height};
                            });
                            assert.ok(geometry.fits&&geometry.scrolls&&geometry.footerVisible&&geometry.target>=44,modalId+' '+viewport+' '+JSON.stringify(geometry));
                            await modal.locator('.modal-header button[data-bs-dismiss="modal"]').click();
                            await modal.waitFor({state:'hidden'});
                            console.log('PASS: Weather '+modalId+' scroll, touch target and close at '+viewport+'px');
                        }
                    }
                }
                assert.equal(seen.filter(d=>d.action==='weather.forecast').length,readsBeforeLayout,'layout changes cause no forecast requests');
                assert.equal(weatherLoads,1);
                assert.equal(errors.length,0,errors.join('\n'));
                console.log('PASS: Weather production grid 4 widths / 2 heights at 1280, 768, 360, 320px; scroll and short-screen modals');
            }
            await context.close();
        }
    }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
