'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES ? process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES + '/playwright' : 'playwright');
const root = path.resolve(__dirname,'..');
const js = fs.readFileSync(path.join(root,'public/js/utility-widgets.js'),'utf8').split('/* V1.58.0-D14: Traffic card. Rendering and refresh lifecycle. */')[1];
const routes = [
    {provider_id:'hiroden',agency_id:'001',route_id:'001',provider_name:'広電',official_url:'https://www.hiroden.co.jp/traffic/info/'},
    {provider_id:'hiroden',agency_id:'001',route_id:'002',provider_name:'広電',official_url:'https://www.hiroden.co.jp/traffic/info/'},
    {provider_id:'jr_west',agency_id:'jr_west',route_id:'kure',provider_name:'JR西日本',provider_kind:'link_only',label:'呉線',official_url:'https://trafficinfo.westjr.co.jp/'}
];
const now=1796374102;
const config={routes,display:{compact:false,show_updated_at:true,show_official_links:true}};
const fresh={state:'fresh',observed_at:now,age_seconds:0,parse_complete:true};
const snapshot={widget_id:1,evaluated_at:now,providers:[
    {provider_id:'hiroden',sources:{trip_updates:fresh,alerts:fresh},cache:{trip_updates:{state:'refresh_failed'}}},
    {provider_id:'jr_west',sources:[],cache:[]}
],routes:[
    {...routes[0],label:'<img src=x onerror=alert(1)> 70H',official_url:'javascript:alert(1)',status:'delayed',data_status:'partial',max_delay_seconds:2520,notices:[]},
    {...routes[1],label:'34-C 吉浦天応線',status:'notice',data_status:'partial',notices:[{classification:'no_service',scope:'trip',impact_active:null,header:{text:'運休報告'},description:{text:'<svg onload=alert(1)> 通知'}}],notices_truncated:true},
    {...routes[2],status:'unknown',data_status:'not_provided',notices:[]}
]};
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.GAME_TEST_CHROME||chromium.executablePath(),headless:true,args:['--no-sandbox']});
    try {
        for(const width of [390,1280]){
            const page=await browser.newPage({viewport:{width,height:800}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
            await page.clock.install();
            await page.setContent('<div id="voiceAssistantModal" hidden></div><section class="traffic-card" data-dashboard-widget-id="1"><button class="traffic-refresh-trigger">更新</button><div class="traffic-card-body"></div></section>');
            await page.addScriptTag({path:path.join(root,'public/js/jquery-3.7.1.min.js')});
            await page.evaluate(cfg=>{
                $('.traffic-card').attr('data-traffic-config',JSON.stringify(cfg));
                window.calls=[];window.reqs=[];window.aborts=0;window.hiddenFlag=false;
                Object.defineProperty(document,'hidden',{configurable:true,get:()=>hiddenFlag});
                window.visibility=v=>{hiddenFlag=v;document.dispatchEvent(new Event('visibilitychange'));};
                window.iGuguruInformationWidgetCommon={
                    responseData:r=>r&&r.ok?r.data:null,errorMessage:()=> '通信失敗',
                    setState:($c,s,m,b)=>{$c.attr('aria-busy',b?'true':'false').find(s).empty().append($('<div>').text(m));},
                    apiRequest:()=>{throw Error('scheduler not used');}
                };
                window.IGuguruDashboardCore={scheduleDashboardRead:(action,payload,timeout,card,manual)=>{
                    const d=$.Deferred();calls.push({action,payload,manual});reqs.push(d);return d.promise({abort(){aborts++;}});
                }};
                window.reply=data=>{reqs.shift().resolve({ok:true,data});};
                window.fail=()=>{reqs.shift().reject({},'error');};
                window.refresh=()=>$('.traffic-refresh-trigger').trigger('click');
            },config);
            await page.addScriptTag({content:js});
            await page.waitForFunction(()=>calls.length===1);
            await page.evaluate(()=>{refresh();refresh();});
            assert.ok(await page.evaluate(()=>calls.length===1&&calls[0].action==='traffic.status'&&calls[0].payload.force==='0'));
            assert.equal(await page.evaluate(()=>calls[0].payload.include_voice),'1');
            await page.evaluate(()=>{
                const card=$('.traffic-card')[0];
                window.voiceWait=IGuguruTrafficRead.read(card);
                window.voiceJoined=voiceWait===IGuguruTrafficRead.read(card);
            });
            assert.ok(await page.evaluate(()=>voiceJoined&&calls.length===1));
            await page.evaluate(d=>{window.original=d;reply(d);},snapshot);
            assert.ok(await page.evaluate(async()=>{
                const card=$('.traffic-card')[0],s=await voiceWait;
                return s===await IGuguruTrafficRead.read(card)&&IGuguruTrafficRead.isCurrent(card,s)&&calls.length===1;
            }));
            assert.ok(await page.evaluate(()=>$('.traffic-route[open]').length===0&&$('.traffic-route').first().attr('data-route-index')==='0'&&$('.monitor-overview').text().includes('遅延・変更等 1路線')&&$('.monitor-overview').text().includes('未確認 1路線')));
            await page.locator('.traffic-route[data-route-index="0"] > summary').click();
            assert.equal(await page.locator('.traffic-route[data-route-index="0"]').evaluate(e=>e.open),true);
            await page.locator('.traffic-route[data-route-index="0"] > summary').click();
            assert.ok(await page.evaluate(()=>$('.traffic-route').length===3&&$('.traffic-route[data-route-index="0"]').text().includes('最大遅延：42分')&&$('.traffic-route[data-route-index="1"]').text().includes('影響期間不明')&&$('.traffic-route[data-route-index="2"]').text().includes('自動取得未対応')&&$('.traffic-route[data-route-index="2"]').text().includes('公式リンクのみ利用可能')));
            assert.ok(await page.evaluate(()=>$('.traffic-card-body img,.traffic-card-body svg').length===0&&$('.traffic-card-body').text().includes('<svg')&&$('.traffic-card-body').text().includes('一部を省略')&&$('.traffic-card-body').text().includes('更新失敗')&&$('.traffic-route[data-route-index="0"]').find('a').attr('href')==='https://www.hiroden.co.jp/traffic/info/'));
            await page.evaluate(()=>{refresh();});
            assert.ok(await page.evaluate(()=>calls.length===1&&$('.traffic-refresh-trigger').prop('disabled')));
            await page.clock.runFor(30100);
            await page.evaluate(()=>{refresh();fail();});
            assert.ok(await page.evaluate(()=>$('.traffic-card-body').text().includes('運行情報取得失敗')&&!$('.traffic-card-body').text().includes('最大遅延')&&$('.traffic-card-body a').length===3&&$('.traffic-refresh-trigger').prop('disabled')));
            await page.clock.runFor(30100);
            await page.evaluate(()=>{const c=JSON.parse($('.traffic-card').attr('data-traffic-config'));c.display={compact:true,show_updated_at:false,show_official_links:false};$('.traffic-card').attr('data-traffic-config',JSON.stringify(c));refresh();reply(original);});
            assert.ok(await page.evaluate(()=>$('.traffic-card').hasClass('traffic-compact')&&!$('.traffic-card-body details').prop('open')&&$('.traffic-card-body a').length===0&&!$('.traffic-card-body').text().includes('JST')));
            await page.evaluate(()=>{$('.traffic-card').data('traffic-snapshot').started.wall-=91001;$(document).trigger('visibilitychange');});
            assert.ok(await page.evaluate(()=>$('.traffic-route[data-route-index="0"]').text().includes('情報期限切れ')&&!$('.traffic-card-body').text().includes('最大遅延')&&$('.traffic-route .monitor-detail details').length===0&&calls.length===3));
            await page.clock.runFor(30100);
            await page.evaluate(()=>{refresh();const d=structuredClone(original);d.routes.reverse();reply(d);});
            assert.ok(await page.evaluate(()=>$('.traffic-card-body').text().includes('運行情報を取得出来ませんでした')));
            await page.clock.runFor(30100);
            await page.evaluate(()=>{refresh();const d=structuredClone(original);d.routes[0].status='no_abnormal_reports';d.routes[0].data_status='fresh';d.routes[0].max_delay_seconds=0;reply(d);});
            assert.ok(await page.evaluate(()=>$('.traffic-route[data-route-index="0"]').text().includes('異常報告なし')&&$('.traffic-route[data-route-index="0"]').text().includes('平常運行の保証ではありません')));
            // Completion-based cadence, no early fetch just to mask 90s expiry.
            const baseline=await page.evaluate(()=>calls.length);
            await page.clock.runFor(91100);
            assert.ok(await page.evaluate(n=>calls.length===n&&$('.traffic-route[data-route-index="0"]').text().includes('情報期限切れ')&&!$('.traffic-card-body').text().includes('異常報告なし'),baseline));
            await page.clock.runFor(28000);
            assert.equal(await page.evaluate(()=>calls.length),baseline);
            await page.clock.runFor(1100);
            assert.ok(await page.evaluate(n=>calls.length===n+1&&!calls[n].manual&&calls[n].payload.force==='0',baseline));
            await page.clock.runFor(240000);
            assert.equal(await page.evaluate(()=>calls.length),baseline+1);
            await page.evaluate(()=>{window.voiceWait=IGuguruTrafficRead.read($('.traffic-card')[0]);visibility(true);reply(original);});
            assert.ok(await page.evaluate(async()=>await voiceWait===null&&aborts===1&&!$('.traffic-card-body').text().includes('42分')));
            await page.clock.runFor(360000);
            assert.equal(await page.evaluate(()=>calls.length),baseline+1);
            await page.evaluate(()=>visibility(false));
            assert.equal(await page.evaluate(()=>calls.length),baseline+2);
            await page.evaluate(()=>{reply(original);visibility(true);});
            await page.clock.runFor(92100);
            assert.equal(await page.evaluate(()=>calls.length),baseline+2);
            await page.evaluate(()=>{visibility(false);visibility(false);refresh();});
            assert.equal(await page.evaluate(()=>calls.length),baseline+3);
            await page.evaluate(()=>{window.removedCard=$('.traffic-card')[0];window.voiceWait=IGuguruTrafficRead.read(removedCard);removedCard.remove();});
            await page.clock.runFor(10);
            assert.equal(await page.evaluate(()=>aborts),2);
            assert.equal(await page.evaluate(async()=>await voiceWait),null);
            await page.evaluate(()=>reply(original));
            await page.clock.runFor(180000);
            assert.equal(await page.evaluate(()=>calls.length),baseline+3);
            await page.evaluate(()=>document.body.append(removedCard));
            await page.clock.runFor(10);
            assert.equal(await page.evaluate(()=>calls.length),baseline+4);
            await page.evaluate(()=>{const c=JSON.parse($('.traffic-card').attr('data-traffic-config'));c.routes.reverse();$('.traffic-card').attr('data-traffic-config',JSON.stringify(c));reply(original);});
            assert.ok(await page.evaluate(()=>$('.traffic-card-body').text().includes('設定が変更されました')&&!$('.traffic-card-body').text().includes('最大遅延')));
            await page.clock.runFor(30100);
            await page.evaluate(()=>{refresh();window.dispatchEvent(new Event('pagehide'));reply(original);});
            assert.equal(await page.evaluate(()=>aborts),3);
            await page.clock.runFor(180000);
            assert.equal(await page.evaluate(()=>calls.length),baseline+5);
            await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
            assert.equal(await page.evaluate(()=>calls.length),baseline+6);
            // Apply a presentation-only edit while the resumed read is pending.
            const editBaseline=await page.evaluate(()=>calls.length);
            await page.evaluate(()=>{
                const c=JSON.parse($('.traffic-card').attr('data-traffic-config'));
                c.routes.reverse(); // restore the original order after the direct-mutation rejection above
                $('.traffic-card').trigger('traffic:settings-changed',[c]);
            });
            assert.equal(await page.evaluate(()=>calls.length),editBaseline+1);
            await page.evaluate(()=>{reply(original);reply(original);});
            assert.ok(await page.evaluate(()=>$('.traffic-route[data-route-index="0"]').text().includes('42分')));
            const stable=await page.evaluate(()=>calls.length);
            await page.evaluate(()=>{
                const c=JSON.parse($('.traffic-card').attr('data-traffic-config'));
                c.display={compact:false,show_updated_at:true,show_official_links:true};
                $('.traffic-card').trigger('traffic:settings-changed',[c]);
            });
            assert.ok(await page.evaluate(n=>calls.length===n&&$('.traffic-route[data-route-index="0"]').text().includes('42分')&&$('.traffic-card-body a').length===3,stable));
            // Rail fixture projection: independent of GTFS's 90/600-second expiry.
            await page.clock.runFor(30100);
            await page.evaluate(()=>{
                const d=structuredClone(original);
                d.providers[1]={provider_id:'jr_west',sources:{rail_status:{state:'fresh',observed_at:d.evaluated_at}},cache:{rail_status:{state:'hit',cached_at:d.evaluated_at}}};
                d.routes[2].status='delayed';d.routes[2].data_status='partial';
                refresh();reply(d);
            });
            assert.ok(await page.evaluate(()=>$('.traffic-route[data-route-index="2"]').text().includes('遅延')&&$('.traffic-card-body').text().includes('運行情報 取得：')&&$('.traffic-route[data-route-index="2"]').find('a').length===1));
            await page.evaluate(()=>{$('.traffic-card').data('traffic-snapshot').started.wall-=601000;$(document).trigger('visibilitychange');});
            assert.ok(await page.evaluate(()=>$('.traffic-route[data-route-index="2"]').text().includes('遅延')&&$('.traffic-route[data-route-index="0"]').text().includes('情報期限切れ')));
            await page.evaluate(()=>{$('.traffic-card').data('traffic-snapshot').started.wall-=301000;$(document).trigger('visibilitychange');});
            assert.ok(await page.evaluate(()=>$('.traffic-route[data-route-index="2"]').text().includes('情報期限切れ')&&!$('.traffic-route[data-route-index="2"]').text().includes('遅延')));
            await page.clock.runFor(30100);
            await page.evaluate(()=>{
                const d=structuredClone(original);
                d.providers[1]={provider_id:'jr_west',sources:{rail_status:{state:'missing_timestamp',observed_at:null}},cache:{rail_status:{state:'hit',cached_at:d.evaluated_at}}};
                d.routes[2].status='unknown';d.routes[2].data_status='error';
                d.routes[2].rail_report={status:'partial_cancellation',retrieved_at:d.evaluated_at,bulletin_updated_at:null,current_verified:false};
                refresh();reply(d);
            });
            assert.ok(await page.evaluate(()=>$('.traffic-route[data-route-index="2"]').text().includes('公式掲載：一部運休')&&$('.traffic-route[data-route-index="2"]').find('.badge').text()==='一部運休'&&$('.traffic-route[data-route-index="2"]').find('.badge').hasClass('text-bg-danger')));
            // Literal report absence is a green publication badge, not a
            // claim of normal operation. A failed refresh must remove it.
            await page.clock.runFor(30100);
            await page.evaluate(()=>{
                const d=structuredClone(original);
                d.providers[1]={provider_id:'jr_west',sources:{rail_status:{state:'missing_timestamp',observed_at:null}},cache:{rail_status:{state:'refreshed',cached_at:d.evaluated_at}}};
                d.routes[2].status='unknown';d.routes[2].data_status='error';
                d.routes[2].rail_report={status:'not_listed',retrieved_at:d.evaluated_at,bulletin_updated_at:null,current_verified:false};
                refresh();reply(d);
            });
            assert.ok(await page.evaluate(()=>$('.traffic-route[data-route-index="2"]').text().includes('対象路線の報告記載なし')&&$('.traffic-route[data-route-index="2"]').text().includes('平常運行の保証ではありません')&&!$('.traffic-route[data-route-index="2"]').text().includes('一部運休')&&$('.traffic-route[data-route-index="2"]').find('.badge').text()==='異常報告なし'&&$('.traffic-route[data-route-index="2"]').find('.badge').hasClass('text-bg-success')));
            await page.evaluate(()=>{$('.traffic-card').data('traffic-snapshot').started.wall-=902000;$(document).trigger('visibilitychange');});
            assert.ok(await page.evaluate(()=>$('.traffic-route[data-route-index="2"]').text().includes('掲載情報の取得期限切れ')&&!$('.traffic-route[data-route-index="2"]').text().includes('対象路線の報告記載なし')&&$('.traffic-route[data-route-index="2"]').find('.badge').text()==='判定不明'));
            // Verify all explicit JR labels and the failed-cache guard with
            // no observation timestamp. A report in a failed response is ignored.
            for(const [status,label,color,cacheState] of [
                ['cancellation_reported','運休報告','danger','hit'],
                ['delayed','遅延報告','warning','hit'],
                ['suspended','運転見合わせ','danger','hit'],
                ['recovery_reported','再開・解消報告','info','hit'],
                ['not_listed','判定不明','secondary','refresh_failed'],
                ['unexpected','判定不明','secondary','hit']
            ]){
                await page.clock.runFor(30100);
                await page.evaluate(({status,cacheState})=>{
                    const d=structuredClone(original);
                    d.providers[1]={provider_id:'jr_west',sources:{rail_status:{state:cacheState==='hit'?'missing_timestamp':'fetch_failed',observed_at:null}},cache:{rail_status:{state:cacheState,cached_at:d.evaluated_at}}};
                    d.routes[2].status='unknown';d.routes[2].data_status='error';
                    d.routes[2].rail_report={status,retrieved_at:d.evaluated_at,bulletin_updated_at:null,current_verified:false};
                    refresh();reply(d);
                },{status,cacheState});
                assert.ok(await page.evaluate(({label,color})=>$('.traffic-route[data-route-index="2"]').find('.badge').text()===label
                    && $('.traffic-route[data-route-index="2"]').find('.badge').hasClass('text-bg-'+color),{label,color}),status+' '+cacheState);
            }
            // User's dev.3 scenario: two old Hiroden bulletins and unknown JR.
            // One bulletin crosses the 24h boundary while the retrieval itself is fresh.
            await page.evaluate(()=>{
                const c=JSON.parse($('.traffic-card').attr('data-traffic-config'));
                c.routes=c.routes.map((r,i)=>i<2?{...r,provider_id:'hiroden_tram',agency_id:'hiroden_tram',route_id:i===0?'city':'miyajima'}:r);
                const d={widget_id:1,evaluated_at:original.evaluated_at,
                    providers:[
                        {provider_id:'hiroden_tram',sources:{rail_status:{state:'missing_timestamp',observed_at:null}},cache:{rail_status:{state:'hit',cached_at:original.evaluated_at}}},
                        {provider_id:'jr_west',sources:{rail_status:{state:'fetch_failed',observed_at:null}},cache:{rail_status:{state:'refresh_failed'}}}
                    ],
                    routes:c.routes.map((r,i)=>({...r,status:'unknown',data_status:'error',notices:[],
                        rail_report:i<2?{status:'delayed',retrieved_at:original.evaluated_at,bulletin_updated_at:original.evaluated_at-(i===0?86400:86395),current_verified:false}:null
                    }))
                };
                $('.traffic-card').trigger('traffic:settings-changed',[c]);reply(d);
            });
            assert.ok(await page.evaluate(()=>$('.monitor-overview').text()==='取得報告：遅延・変更等 1路線 / 情報経過 1路線 / 未確認 1路線'
                && $('.monitor-overview').hasClass('monitor-attention')
                && $('.traffic-route[data-route-index="0"] .badge').text()==='情報経過'
                && $('.traffic-route[data-route-index="0"] .badge').hasClass('monitor-unknown')
                && $('.traffic-route[data-route-index="1"] .badge').text()==='遅延報告'
                && $('.traffic-route').first().attr('data-route-index')==='1'),'fresh delay and old bulletin counted separately');
            const ageBaseline=await page.evaluate(()=>calls.length);
            await page.clock.runFor(5100);
            assert.ok(await page.evaluate(()=>$('.monitor-overview').text()==='取得報告：情報経過 2路線 / 未確認 1路線'
                && $('.monitor-overview').hasClass('monitor-unknown')
                && !$('.monitor-overview').hasClass('monitor-attention')
                && $('.traffic-route .badge.monitor-unknown').length===2
                && $('.traffic-route[data-route-index="0"]').text().includes('公式掲載：遅延報告')
                && $('.traffic-route[data-route-index="1"]').text().includes('掲載から24時間以上経過')
                && $('.traffic-route[data-route-index="0"] a').length===1),'24h transition to grey elapsed, original detail retained');
            assert.equal(await page.evaluate(()=>calls.length),ageBaseline,'age transition needs no extra fetch');
            // The same cached no-notice report must disappear on failure or expiry.
            await page.clock.runFor(30100);
            await page.evaluate(()=>{
                const d=structuredClone($('.traffic-card').data('traffic-snapshot').data);
                d.routes.slice(0,2).forEach(r=>Object.assign(r.rail_report,{
                    status:'not_listed',scope:'all_trams',bulletin_updated_at:d.evaluated_at-1800
                }));
                window.tramReply=(kind,scope='all_trams',age=1800,basis)=>{
                    const snapshot=structuredClone(d),p=snapshot.providers[0];
                    if(basis){snapshot.routes.slice(0,2).forEach(r=>{r.rail_report.basis=basis;});}
                    if(kind){
                        p.sources.rail_status={state:'fetch_failed',failure_kind:kind};
                        Object.assign(p.cache.rail_status,{state:'backoff',retry_at:d.evaluated_at+900});
                    }
                    snapshot.routes[0].rail_report.scope=scope;
                    snapshot.routes[1].rail_report.bulletin_updated_at=d.evaluated_at-age;
                    refresh();reply(snapshot);
                };
                tramReply();
            });
            assert.ok(await page.evaluate(()=>$('.traffic-route .text-bg-success').length===2
                && $('.monitor-overview').text()==='取得報告：未確認 1路線 / 異常報告なし 2路線'
                && $('.traffic-route[data-route-index="0"]').text().includes('現在お知らせする情報はありません。')
                && !$('.traffic-route').text().includes('公式JSON')),'dated tram publication on both routes');
            await page.clock.runFor(30100);
            await page.evaluate(()=>tramReply(null,'all_trams',1800,'bus_only'));
            assert.ok(await page.evaluate(()=>$('.traffic-route .text-bg-success').length===2
                && $('.traffic-route[data-route-index="0"]').text().includes('バスの案内のみ')
                && $('.traffic-route[data-route-index="1"]').text().includes('バスの最新掲載')
                && !$('.traffic-route').text().includes('現在お知らせ')
                && $('.traffic-route[data-route-index="2"] .badge').text()==='判定不明'),
                'verified bus-only page clears only tram publications, without claiming a blank page');
            await page.evaluate(()=>{$('.traffic-card').data('traffic-snapshot').started.wall-=902000;$(document).trigger('visibilitychange');});
            assert.ok(await page.evaluate(()=>!$('.traffic-route').text().includes('異常報告なし')
                && $('.traffic-route').text().includes('掲載情報の取得期限切れ')),'no-notice expires');
            await page.clock.runFor(30100);
            await page.evaluate(()=>tramReply(null,'section',86400));
            assert.ok(await page.evaluate(()=>$('.traffic-route[data-route-index="0"] .badge').text()==='判定不明'
                && $('.traffic-route[data-route-index="1"] .badge').text()==='情報経過'
                && !$('.traffic-route[data-route-index="1"]').text().includes('現在お知らせ')
                && !$('.monitor-overview').text().includes('異常報告なし')),'scope and age guards');
            await page.clock.runFor(30100);
            await page.evaluate(()=>tramReply(null,'section',86400,'bus_only'));
            assert.ok(await page.evaluate(()=>$('.traffic-route[data-route-index="0"] .badge').text()==='判定不明'
                && $('.traffic-route[data-route-index="1"] .badge').text()==='情報経過'
                && !$('.traffic-card-body').text().includes('異常報告なし')),'old or incomplete bus-only reports never clear a line');
            for(const [kind,label] of [['parse','解析エラー'],['fetch','取得エラー']]){
                await page.clock.runFor(30100);
                await page.evaluate(kind=>tramReply(kind),kind);
                assert.ok(await page.evaluate(label=>$('.traffic-route[data-route-index="0"] .badge').text()===label
                    && $('.traffic-route[data-route-index="1"] .badge').text()===label
                    && $('.traffic-route[data-route-index="2"] .badge').text()==='判定不明'
                    && $('.traffic-source-health').text().includes('再取得制限中')
                    && $('.traffic-source-health').text().includes('再取得可能：')
                    && $('.traffic-source-health').text().includes(label)
                    && !$('.traffic-card-body').text().includes('異常報告なし'),label),kind+' retained through backoff');
            }
            console.log('PASS: Traffic '+width+'px Hiroden no-notice, expiry, parse and transport errors');
            console.log('PASS: Traffic '+width+'px verified bus-only publication and expiry');
            console.log('PASS: Traffic '+width+'px distinct elapsed aggregate and automatic 24h boundary');
            console.log('PASS: Traffic rail '+width+'px separate freshness and retrieval timestamp');
            console.log('PASS: Traffic refresh '+width+'px 120s cadence, 30s manual gate, expiry, hidden pause, resume and cancellation races');
            assert.deepEqual(errors,[]);
            console.log('PASS: Traffic card '+width+'px status, links, safe text, refresh, expiry, compact and failure behavior');
            await page.close();
        }
    } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
