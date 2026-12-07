'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES ? process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright':'playwright');
const root=path.resolve(__dirname,'..');
const modals=fs.readFileSync(path.join(root,'app/view/dashboard_modals.php'),'utf8');
const modal=modals.split('<!-- Disaster Widget settings (D1, no live status yet) -->')[1].split('<!-- Traffic Widget settings (shared create/edit) -->')[0];
const data=JSON.parse(fs.readFileSync(path.join(root,'app/data/disaster_jma_regions.json'),'utf8'));
const catalog={regions:data.regions.map(([scope,code,name])=>({scope,code,name})),scopes:{office:'府県予報区等',primary:'一次細分区域等',group:'市町村等をまとめた地域等',municipality:'市町村等'},categories:{earthquake:'地震',weather:'気象警報・注意報'}};
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.GAME_TEST_CHROME||chromium.executablePath(),headless:true,args:['--no-sandbox']});
    try {
        for(const width of [390,1280]){
            const page=await browser.newPage({viewport:{width,height:850}});
            const errors=[];page.on('pageerror',e=>errors.push(e.message));
            await page.setContent('<button id="add">add</button><button id="edit" data-disaster-edit-id="42">edit</button><section class="disaster-card col-12" data-dashboard-widget-id="42"><div class="information-widget-header text-bg-info"><span class="information-widget-title">Old</span></div><div class="disaster-region-labels"></div></section>'+modal);
            await page.addStyleTag({path:path.join(root,'public/css/bootstrap-5.3.8.min.css')});
            await page.addScriptTag({path:path.join(root,'public/js/jquery-3.7.1.min.js')});
            await page.addScriptTag({path:path.join(root,'public/js/bootstrap.bundle-5.3.8.min.js')});
            await page.evaluate(c=>{
                window.calls=[];window.pending=[];
                window.iGuguruInformationWidgetCommon={
                    currentLocation:()=>2,responseData:r=>r&&r.ok?r.data:null,errorMessage:()=> '通信失敗',widthClass:w=>w==='2'?'col-12 col-lg-6':'col-12',
                    apiRequest:(action,payload)=>{const d=$.Deferred();calls.push({action,payload});pending.push(d);return d.promise({abort(){d.reject({},'abort');}});}
                };
                window.reply=data=>pending.shift().resolve({ok:true,data});
                window.rejectRequest=()=>pending.shift().reject({},'error');
                window.catalog=c;
                window.showModal=id=>bootstrap.Modal.getOrCreateInstance(document.getElementById('registerDisasterWidget')).show(document.getElementById(id));
                window.hideModal=()=>bootstrap.Modal.getInstance(document.getElementById('registerDisasterWidget')).hide();
            },catalog);
            await page.addScriptTag({path:path.join(root,'public/js/disaster-widget.js')});
            await page.waitForFunction(()=>$('#registerDisasterWidget').data('disaster-bound')===true);
            await page.evaluate(()=>showModal('add'));
            await page.waitForFunction(()=>calls.length===1);
            assert.equal(await page.evaluate(()=>calls[0].action),'disaster.regions');
            assert.equal(await page.locator('#disasterSettingsForm [type=submit]').isDisabled(),true);
            await page.evaluate(()=>reply(catalog));
            await page.locator('#disasterSearch').fill('3410100');
            await page.locator('#disasterOptions input[data-region-key]').check();
            assert.match(await page.locator('#disasterSelected').innerText(),/広島市中区/);
            await page.locator('#disasterScope').selectOption('office');
            await page.locator('#disasterSearch').fill('340000');
            await page.locator('#disasterOptions input[data-region-key]').check();
            assert.equal(await page.locator('#disasterSelectedCount').innerText(),'2 / 10');
            await page.locator('#disasterSearch').fill('');
            await page.evaluate(()=>{for(let i=0;i<8;i++)$('#disasterOptions input[data-region-key]:enabled:not(:checked)').first().trigger('click');});
            assert.equal(await page.locator('#disasterSelectedCount').innerText(),'10 / 10');
            assert.equal(await page.locator('#disasterOptions input[data-region-key]:enabled:not(:checked)').count(),0);
            await page.evaluate(()=>{while($('#disasterSelected button').length>2)$('#disasterSelected button').last().trigger('click');});
            await page.locator('#disasterSettingsForm [type=submit]').click();
            await page.waitForFunction(()=>calls.length===2);
            const create=await page.evaluate(()=>calls[1]);
            assert.equal(create.action,'widget.disaster.create');
            assert.equal(create.payload.widget_location,'2');
            assert.deepEqual(JSON.parse(create.payload.disaster_config).regions,[{scope:'municipality',code:'3410100'},{scope:'office',code:'340000'}]);
            assert.equal(await page.locator('#disasterSettingsForm [type=submit]').isDisabled(),true);
            await page.evaluate(()=>{rejectRequest();});
            assert.match(await page.locator('#disasterSettingsError').innerText(),/通信失敗/);
            await page.evaluate(()=>hideModal());
            await page.waitForFunction(()=>!$('#registerDisasterWidget').hasClass('show')&&!document.body.classList.contains('modal-open'));
            await page.evaluate(()=>showModal('edit'));
            await page.waitForFunction(()=>calls.length===3);
            assert.equal(await page.evaluate(()=>calls[2].action),'widget.disaster.get');
            await page.evaluate(()=>reply({widget_id:42,widget_width:2,widget_height:1,widget_style:'info',config:{schema:1,title:'防災',regions:[{scope:'municipality',code:'3410100'}],categories:['weather']}}));
            await page.waitForFunction(()=>calls.length===4);
            await page.evaluate(()=>reply(catalog));
            await page.locator('#disasterTitle').fill('防災更新');
            await page.locator('#disasterSettingsForm [type=submit]').click();
            await page.waitForFunction(()=>calls.length===5);
            const edit=await page.evaluate(()=>calls[4]);
            assert.equal(edit.action,'widget.disaster.update');
            assert.equal(edit.payload.widget_id,'42');
            assert.deepEqual(JSON.parse(edit.payload.disaster_config).categories,['weather']);
            await page.evaluate(()=>reply({widget_id:42,config:{title:'防災更新'},labels:['広島市中区（3410100）']}));
            await page.waitForFunction(()=>$('.disaster-card .information-widget-title').text()==='防災更新');
            assert.match(await page.locator('.disaster-region-labels').innerText(),/広島市中区/);
            assert.deepEqual(errors,[]);
            console.log('PASS: Disaster settings browser '+width+'px: catalog, selection limit, validation payload, mutation lock, owner edit UI');
            await page.close();
        }
    } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
