'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright':'playwright');
const root=path.resolve(__dirname,'..');
const themes=['bootstrap','bootstrap-flatly','bootstrap-journal','bootstrap-minty','bootstrap-sketchy','bootstrap-slate','bootstrap-solar','bootstrap-yeti'];
const url='https://www.data.jma.go.jp/developer/xml/data/20261207000000_0_VTSE41_010000.xml';
const ts=1796600000;
function row(revision,category,priority,rank,title,state='reported',ref={}){
    return {key:revision,revision,category,priority,region_rank:rank,title,summary:'公式電文の要約',state,reported_at:ts,source_url:url,stale:false,region_labels:rank?['広島市中区']:[],ref};
}
const cats=['earthquake','tsunami','weather','landslide','flood','typhoon','volcano','other'];
const high=row('t','tsunami',4,0,'大津波警報','warning_reported',{kind:'seismic',index:0});
const rain=row('w','weather',4,2,'レベル４大雨危険警報','warning_reported');
const history=row('h','weather',1,2,'旧大雨注意報','lifted');
const old={...row('u','volcano',3,0,'以前の噴火警報','unconfirmed'),stale:true};
const regular=row('o','other',1,0,'全国定例解説');
const local=row('q','earthquake',2,2,'登録地域地震');
const terminal=row('c','flood',1,1,'河川電文取消','cancelled');
const extra=[row('l','landslide',3,2,'土砂災害警報','warning_reported'),row('p','typhoon',2,0,'台風情報'),row('v','volcano',2,2,'火山活動')];
const data={widget_id:7,categories:cats,evaluated_at:ts,data_status:'retrieved',reports:[{category:'tsunami',title:'公式津波電文',code:'VTSE41',info_type:'発表',reported_at:ts,source_url:url,tsunami_areas:[{name:'対象区域',official_name:'大津波警報',status:'major_warning'}],prior_tsunami_areas:[]}],presentation:{schema:1,retention_days:30,history_limit:120,health:{seismic:{status:'partial',limited:true,sources:{'eqvol.xml':{data_status:'retrieved',fetched_at:ts}}}},items:[regular,high,local,rain,terminal,...extra],history:{records:[history,terminal,rain],unconfirmed:[old],storage_status:'stored',truncated:false,superseded:[]}}};
const html='<main id="main-content"><div class="dashboard-grid"><section class="dashboard-widget information-widget-card disaster-card" data-dashboard-widget-id="7" data-widget-width="1" data-widget-height="1"><div class="information-widget-inner"><div class="information-widget-header"><button class="disaster-refresh-trigger">更新</button></div><div class="information-widget-body" tabindex="0"><div class="disaster-seismic-status">未取得</div></div></div></section></div></main>';
function contrast(fg,bg){
    function l(s){const a=s.match(/\d+/g).slice(0,3).map(x=>+x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*a[0]+.7152*a[1]+.0722*a[2];}
    const a=l(fg),b=l(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.GAME_TEST_CHROME||chromium.executablePath(),headless:true,args:['--no-sandbox']});
    try{
        for(const theme of themes)for(const width of [390,1280]){
            const page=await browser.newPage({viewport:{width,height:800}});
            const errors=[];page.on('pageerror',e=>errors.push(e.message));
            await page.clock.install();
            await page.setContent(html);
            await page.addStyleTag({path:path.join(root,'public/css/'+theme+'-5.3.8.min.css')});
            await page.addStyleTag({path:path.join(root,'public/css/dashboard.css')});
            await page.addStyleTag({path:path.join(root,'public/css/utility-widgets.css')});
            await page.addScriptTag({path:path.join(root,'public/js/jquery-3.7.1.min.js')});
            await page.evaluate(()=>{
                window.calls=[];window.pending=[];
                window.iGuguruInformationWidgetCommon={responseData:r=>r&&r.ok?r.data:null,apiRequest:()=>{throw Error('scheduler not used');}};
                window.IGuguruDashboardCore={scheduleDashboardRead:(action,payload)=>{
                    const d=$.Deferred();calls.push({action,payload});pending.push(d);
                    return d.promise({abort(){d.reject({},'abort');}});
                }};
                window.reply=d=>{pending.shift().resolve({ok:true,data:d});};
                window.fail=()=>{pending.shift().reject({},'error');};
            });
            await page.addScriptTag({path:path.join(root,'public/js/disaster-status.js')});
            await page.waitForFunction(()=>calls.length===1);
            await page.evaluate(d=>{reply(d);},data);
            const body=page.locator('.disaster-seismic-status');
            const keys=()=>body.locator('.disaster-entry').evaluateAll(e=>e.map(x=>x.dataset.disasterRevision));
            assert.equal(await body.locator('.disaster-category').count(),8);
            assert.equal(await body.locator('.disaster-category[open]').count(),0,'initial category details collapsed');
            assert.match(await body.locator('.monitor-overview').innerText(),/重要な電文/);
            assert.match(await body.locator('[data-category="flood"] > summary').innerText(),/未確認/);
            assert.equal((await keys())[0],'w','local high priority first');
            assert.equal((await keys())[1],'t','unmatched nationwide high priority second');
            assert.ok((await keys()).includes('u'));
            assert.ok(!(await keys()).includes('c'),'cancellation belongs in history');
            await body.locator('.disaster-controls > summary').click();
            const selector=body.getByLabel('地域絞り込み');
            await selector.selectOption('related');
            assert.ok((await keys()).includes('t'),'unmatched urgent retained');
            assert.ok(!(await keys()).includes('o'),'routine unrelated filtered');
            await body.getByLabel('災害種別').selectOption('earthquake');
            assert.deepEqual(await keys(),['q']);
            assert.match(await body.innerText(),/選択外カテゴリにも重要な電文/);
            await body.getByLabel('災害種別').selectOption('all');
            await body.getByRole('button',{name:'取得履歴'}).click();
            assert.ok((await keys()).includes('h')&&(await keys()).includes('c'));
            assert.ok(!(await keys()).includes('w'),'current warning excluded from history');
            assert.match(await body.innerText(),/電文の取消。警報解除や安全を意味しません/);
            await body.getByRole('button',{name:'最新・現状未確認'}).click();
            const chips=await body.locator('.disaster-pill,.monitor-chip,.monitor-icon').evaluateAll(e=>e.map(x=>({fg:getComputedStyle(x).color,bg:getComputedStyle(x).backgroundColor})));
            assert.ok(chips.length>0&&chips.every(x=>contrast(x.fg,x.bg)>=4.5),'readable semantic chips');
            const geometry=await page.evaluate(()=>{
                const c=document.querySelector('.disaster-card'),inner=c.querySelector('.information-widget-inner'),b=c.querySelector('.information-widget-body');
                return {width:c.clientWidth,scrollWidth:c.scrollWidth,innerHeight:inner.getBoundingClientRect().height,bodyHeight:b.clientHeight,bodyScrollHeight:b.scrollHeight,bodyWidth:b.clientWidth,bodyScrollWidth:b.scrollWidth,windowWidth:document.documentElement.clientWidth,pageWidth:document.documentElement.scrollWidth};
            });
            assert.ok(geometry.pageWidth<=geometry.windowWidth+1&&geometry.bodyScrollWidth<=geometry.bodyWidth+1,'no page or card horizontal overflow');
            assert.ok(geometry.bodyScrollHeight>geometry.bodyHeight,'bounded vertical scroll');
            await page.locator('.disaster-card').evaluate(e=>{e.dataset.widgetHeight='2';e.dataset.widgetWidth='4';});
            const taller=await page.locator('.information-widget-inner').evaluate(e=>e.getBoundingClientRect().height);
            assert.ok(taller>geometry.innerHeight,'double height setting applied');
            if(theme==='bootstrap'){
                await body.locator('[data-category="tsunami"] > summary').click();
                await body.locator('[data-disaster-revision="t"] summary').click();
                await body.locator('[data-disaster-revision="t"] a').first().waitFor({state:'visible'});
                assert.match(await body.innerText(),/全国の津波情報/);
                await page.clock.runFor(31000);
                await page.locator('.disaster-refresh-trigger').click();
                await page.waitForFunction(()=>calls.length===2);
                await page.evaluate(()=>{fail();});
                assert.match(await body.innerText(),/更新失敗/);
                await body.getByLabel('地域絞り込み').selectOption('all');
                assert.match(await body.innerText(),/更新失敗/,'failure notice persists after filtering');
                await page.evaluate(()=>$('.disaster-card').trigger('disaster:settings-changed'));
                await page.waitForFunction(()=>calls.length===3);
                assert.doesNotMatch(await body.innerText(),/大津波警報/,'settings reset previous selection');
                await page.evaluate(d=>{reply(d);},{...data,presentation:{...data.presentation,items:[],history:{records:[],unconfirmed:[],storage_status:'unavailable'}}});
                assert.match(await body.innerText(),/履歴保存：利用不可/);
                assert.match(await body.innerText(),/安全を示すものではありません/);
            }
            assert.deepEqual(errors,[]);
            console.log('PASS: D6 '+theme+' '+width+'px priority, filter, history, contrast, layout');
            await page.close();
        }
    }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
