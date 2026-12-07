'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright':'playwright');
const root=path.resolve(__dirname,'..');
const url='https://www.data.jma.go.jp/developer/xml/data/20261207000000_0_VTSE41_010000.xml';
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.GAME_TEST_CHROME||chromium.executablePath(),headless:true,args:['--no-sandbox']});
    try{
        for(const width of [390,1280]){
            const page=await browser.newPage({viewport:{width,height:800}});
            const errors=[];page.on('pageerror',e=>errors.push(e.message));
            await page.clock.install();
            await page.setContent('<section class="disaster-card" data-dashboard-widget-id="7"><button class="disaster-refresh-trigger">更新</button><div class="disaster-seismic-status">未取得</div></section>');
            await page.addScriptTag({path:path.join(root,'public/js/jquery-3.7.1.min.js')});
            await page.evaluate(()=>{
                window.calls=[];window.pending=[];window.aborts=0;
                window.iGuguruInformationWidgetCommon={responseData:r=>r&&r.ok?r.data:null,apiRequest:()=>{throw Error('shared scheduler not used');}};
                window.IGuguruDashboardCore={scheduleDashboardRead:(action,payload,timeout,el,manual)=>{
                    const d=$.Deferred();calls.push({action,payload,manual});pending.push(d);
                    return d.promise({abort(){aborts++;d.reject({},'abort');}});
                }};
                window.reply=d=>{pending.shift().resolve({ok:true,data:d});};
                window.fail=()=>{pending.shift().reject({},'error');};
            });
            await page.addScriptTag({path:path.join(root,'public/js/disaster-status.js')});
            await page.waitForFunction(()=>calls.length===1);
            assert.equal(await page.evaluate(()=>calls[0].action),'disaster.status');
            const report={category:'tsunami',code:'VTSE41',title:'<img src=x onerror=alert(1)>',info_type:'発表',reported_at:1796600000,data_status:'retrieved',source_url:url,headline:'公式文',tsunami_areas:[{name:'広島県',official_name:'大津波警報：発表',status:'major_warning',height_description:'巨大',region_context:true}],prior_tsunami_areas:[{name:'岩手県',official_name:'津波警報',status:'warning',last_reported_at:1796599000}],tsunami_observations:[]};
            await page.evaluate(r=>{reply({widget_id:7,reports:[r],data_status:'retrieved',limited:true});},report);
            const body=page.locator('.disaster-seismic-status');
            assert.match(await body.innerText(),/大津波警報/);
            assert.match(await body.innerText(),/以前の警報電文・現在の状態未確認/);
            assert.match(await body.innerText(),/所属府県/);
            assert.match(await body.innerText(),/取得件数に上限/);
            assert.equal(await body.locator('img').count(),0);
            assert.equal(await body.locator('a').getAttribute('href'),url);
            await page.clock.runFor(31000);
            await page.locator('.disaster-refresh-trigger').click();
            await page.waitForFunction(()=>calls.length===2);
            await page.evaluate(()=>{fail();});
            assert.match(await body.innerText(),/更新失敗/);
            assert.match(await body.innerText(),/大津波警報/);
            await page.evaluate(()=>$('.disaster-card').trigger('disaster:settings-changed'));
            await page.waitForFunction(()=>calls.length===3);
            await page.evaluate(()=>{reply({widget_id:7,reports:[],data_status:'partial'});});
            assert.match(await body.innerText(),/安全を示すものではありません/);
            assert.doesNotMatch(await body.innerText(),/大津波警報/);
            await page.clock.runFor(61000);
            await page.waitForFunction(()=>calls.length===4);
            await page.evaluate(r=>{reply({widget_id:7,reports:[{...r,info_type:'取消',source_url:'javascript:alert(1)'}],data_status:'retrieved'});},report);
            assert.match(await body.innerText(),/電文の取消。警報解除や安全を意味しません/);
            assert.equal(await body.locator('a').count(),0);
            await page.clock.runFor(61000);
            await page.waitForFunction(()=>calls.length===5);
            await page.evaluate(()=>{
                reply({widget_id:7,reports:[],data_status:'not_configured',weather:{
                    data_status:'partial',aggregate_at:1796600000,limited:true,categories:['weather','landslide','flood'],
                    regions:[{region:{name:'広島市中区',code:'3410100'},data_status:'retrieved',warnings:[
                        {official_name:'レベル４大雨危険警報',official_status:'発表',status:'active',reported_at:1796600000,source_url:'https://www.data.jma.go.jp/developer/xml/data/20261207000000_0_VPWW55_340000.xml'},
                        {official_name:'<img src=x onerror=alert(1)>',official_status:'解除',status:'lifted',reported_at:1796600000,source_url:'javascript:alert(1)'}]}],
                    flood_reports:[{title:'太田川レベル２氾濫注意報解除',reported_at:1796600000,info_type:'発表',region_match:'office_context',areas:[{name:'太田川',official_name:'レベル２氾濫注意報解除',status:'lifted'}]}]
                }});
            });
            assert.match(await body.innerText(),/レベル４大雨危険警報：発表/);
            assert.match(await body.innerText(),/一部未確認・取得失敗/);
            assert.match(await body.innerText(),/太田川レベル２氾濫注意報解除/);
            assert.equal(await body.locator('img').count(),0);
            assert.equal(await body.locator('a').count(),1);
            console.log('PASS: D4 weather and river browser '+width+'px');
            assert.deepEqual(errors,[]);
            console.log('PASS: D3 browser '+width+'px: warning, stale failure, settings, cancellation and safe text');
            await page.close();
        }
    }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
