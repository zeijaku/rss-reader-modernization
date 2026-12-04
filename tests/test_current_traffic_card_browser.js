'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES ? process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES + '/playwright' : 'playwright');
const root = path.resolve(__dirname,'..');
const js = fs.readFileSync(path.join(root,'public/js/utility-widgets.js'),'utf8').split('/* V1.58.0-D14: Traffic card. No periodic network refresh. */')[1];
const routes = [
    {provider_id:'hiroden',agency_id:'001',route_id:'001',provider_name:'広電',official_url:'https://www.hiroden.co.jp/traffic/info/'},
    {provider_id:'hiroden',agency_id:'001',route_id:'002',provider_name:'広電',official_url:'https://www.hiroden.co.jp/traffic/info/'},
    {provider_id:'jr_west',agency_id:'jr_west',route_id:'kure',provider_name:'JR西日本',label:'呉線',official_url:'https://trafficinfo.westjr.co.jp/'}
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
            await page.setContent('<section class="traffic-card" data-dashboard-widget-id="1"><button class="traffic-refresh-trigger">更新</button><div class="traffic-card-body"></div></section>');
            await page.addScriptTag({path:path.join(root,'public/js/jquery-3.7.1.min.js')});
            await page.evaluate(cfg=>{
                $('.traffic-card').attr('data-traffic-config',JSON.stringify(cfg));
                window.calls=[];window.reqs=[];
                window.iGuguruInformationWidgetCommon={
                    responseData:r=>r&&r.ok?r.data:null,errorMessage:()=> '通信失敗',
                    setState:($c,s,m,b)=>{$c.attr('aria-busy',b?'true':'false').find(s).empty().append($('<div>').text(m));},
                    apiRequest:()=>{throw Error('scheduler not used');}
                };
                window.IGuguruDashboardCore={scheduleDashboardRead:(action,payload,timeout,card,manual)=>{
                    const d=$.Deferred();calls.push({action,payload,manual});reqs.push(d);return d.promise();
                }};
                window.reply=data=>{reqs.shift().resolve({ok:true,data});};
                window.fail=()=>{reqs.shift().reject({},'error');};
                window.refresh=()=>$('.traffic-refresh-trigger').trigger('click');
            },config);
            await page.addScriptTag({content:js});
            await page.waitForFunction(()=>calls.length===1);
            await page.evaluate(()=>{refresh();refresh();});
            assert.ok(await page.evaluate(()=>calls.length===1&&calls[0].action==='traffic.status'&&calls[0].payload.force==='0'));
            await page.evaluate(d=>{window.original=d;reply(d);},snapshot);
            assert.ok(await page.evaluate(()=>$('.traffic-route').length===3&&$('.traffic-route').eq(0).text().includes('最大遅延：42分')&&$('.traffic-route').eq(1).text().includes('影響期間不明')&&$('.traffic-route').eq(2).text().includes('情報提供対象外')));
            assert.ok(await page.evaluate(()=>$('.traffic-card-body img,.traffic-card-body svg').length===0&&$('.traffic-card-body').text().includes('<svg')&&$('.traffic-card-body').text().includes('一部を省略')&&$('.traffic-card-body').text().includes('更新失敗')&&$('.traffic-route').eq(0).find('a').attr('href')==='https://www.hiroden.co.jp/traffic/info/'));
            await page.evaluate(()=>{refresh();fail();});
            assert.ok(await page.evaluate(()=>$('.traffic-card-body').text().includes('運行情報取得失敗')&&!$('.traffic-card-body').text().includes('最大遅延')&&$('.traffic-card-body a').length===3&&!$('.traffic-refresh-trigger').prop('disabled')));
            await page.evaluate(()=>{const c=JSON.parse($('.traffic-card').attr('data-traffic-config'));c.display={compact:true,show_updated_at:false,show_official_links:false};$('.traffic-card').attr('data-traffic-config',JSON.stringify(c));refresh();reply(original);});
            assert.ok(await page.evaluate(()=>$('.traffic-card').hasClass('traffic-compact')&&!$('.traffic-card-body details').prop('open')&&$('.traffic-card-body a').length===0&&!$('.traffic-card-body').text().includes('JST')));
            await page.evaluate(()=>{$('.traffic-card').data('traffic-snapshot').started.wall-=91001;$(document).trigger('visibilitychange');});
            assert.ok(await page.evaluate(()=>$('.traffic-route').eq(0).text().includes('情報期限切れ')&&!$('.traffic-card-body').text().includes('最大遅延')&&$('.traffic-card-body details').length===0&&calls.length===3));
            await page.evaluate(()=>{refresh();const d=structuredClone(original);d.routes.reverse();reply(d);});
            assert.ok(await page.evaluate(()=>$('.traffic-card-body').text().includes('運行情報を取得出来ませんでした')));
            await page.evaluate(()=>{refresh();const d=structuredClone(original);d.routes[0].status='no_abnormal_reports';d.routes[0].data_status='fresh';d.routes[0].max_delay_seconds=0;reply(d);});
            assert.ok(await page.evaluate(()=>$('.traffic-route').eq(0).text().includes('異常報告なし')&&$('.traffic-route').eq(0).text().includes('平常運行の保証ではありません')));
            assert.deepEqual(errors,[]);
            console.log('PASS: Traffic card '+width+'px status, links, safe text, refresh, expiry, compact and failure behavior');
            await page.close();
        }
    } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
