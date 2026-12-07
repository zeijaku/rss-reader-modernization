'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const cp=require('node:child_process');
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/playwright':'playwright');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'app/view/dashboard_modals.php'),'utf8');
const start=source.indexOf('<div class="modal fade" id="registerDisasterWidget"');
const end=source.indexOf('<!-- Traffic Widget settings',start);
assert.ok(start>=0&&end>start);
const modal=source.slice(start,end);
const data=JSON.parse(cp.execFileSync('php',['-r', 'require "app/validation.php"; require "app/disaster.php"; require "app/disaster_region_tree.php"; $c=disaster_region_catalog(); echo json_encode(["regions"=>array_values($c["regions"]),"scopes"=>disaster_region_scopes(),"categories"=>disaster_categories(),"hierarchy"=>disaster_region_tree($c["regions"])]);'],{cwd:root,encoding:'utf8'}));
const themes=['bootstrap','bootstrap-flatly','bootstrap-journal','bootstrap-minty','bootstrap-sketchy','bootstrap-slate','bootstrap-solar','bootstrap-yeti'];
const config={schema:1,title:'既存設定',regions:[{scope:'municipality',code:'3410100'},{scope:'office',code:'011000'},{scope:'primary',code:'011000'},{scope:'municipality',code:'9999999'}],categories:['weather']};
const saved={widget_id:7,config,widget_width:2,widget_height:1,widget_style:'info'};
const html=modal+'<button id="edit" data-disaster-edit-id="7">edit</button><section class="disaster-card" data-dashboard-widget-id="7"><div class="information-widget-header"><span class="information-widget-title"></span></div><div class="disaster-region-labels"></div></section>';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.GAME_TEST_CHROME||chromium.executablePath(),headless:true,args:['--no-sandbox']});
 try{
  for(const theme of themes)for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:800}});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.setContent(html);
   await page.addStyleTag({path:path.join(root,'public/css/'+theme+'-5.3.8.min.css')});
   await page.addStyleTag({path:path.join(root,'public/css/utility-widgets.css')});
   await page.addScriptTag({path:path.join(root,'public/js/jquery-3.7.1.min.js')});
   await page.evaluate(({data,saved})=>{
      window.requests=[];window.mutations=[];window.catalogData=data;
      window.iGuguruInformationWidgetCommon={currentLocation:()=>0,widthClass:()=> 'col-12',responseData:r=>r&&r.ok?r.data:null,errorMessage:()=> '失敗',
        apiRequest:(action,payload)=>{
          requests.push(action);const d=$.Deferred();
          if(action==='disaster.regions')queueMicrotask(()=>d.resolve({ok:true,data:catalogData}));
          else if(action==='widget.disaster.get')queueMicrotask(()=>d.resolve({ok:true,data:saved}));
          else {mutations.push({action,payload});queueMicrotask(()=>d.resolve({ok:true,data:{widget_id:7,config:JSON.parse(payload.disaster_config),labels:['保存済み']}}));}
          return d.promise({abort(){d.reject({},'abort');}});
        }};
      window.bootstrap={Modal:{getInstance:()=>({hide(){}})}};
      window.openSettings=(edit=false)=>{$('#registerDisasterWidget').addClass('show').attr('aria-hidden','false').css('display','block').trigger($.Event('show.bs.modal',{relatedTarget:edit?document.querySelector('#edit'):null}));};
   },{data,saved});
   await page.addScriptTag({path:path.join(root,'public/js/disaster-widget.js')});
   await page.evaluate(()=>openSettings());
   const tree=page.locator('#disasterOptions'), search=page.locator('#disasterSearch'), scope=page.locator('#disasterScope');
   await page.waitForFunction(()=>document.querySelectorAll('#disasterOptions > details').length===47);
   assert.equal(await tree.locator(':scope > details[open]').count(),0);
   const pref=tree.locator('[data-branch-id="pref:34"]');
   await pref.locator(':scope > summary').click();
   const city=pref.locator('[data-branch-id="city:34:広島市"]');
   await city.locator(':scope > summary').click();
   const naka=city.locator('input[data-region-key="municipality:3410100"]');
   await naka.check();
   assert.ok(await naka.isChecked());
   assert.equal(await page.locator('#disasterSelectedCount').innerText(),'1 / 10');
   assert.match(await page.locator('#disasterSelected').innerText(),/広島市中区/);
   assert.doesNotMatch(await page.locator('#disasterSelected').innerText(),/3410100/);
   assert.ok(await city.evaluate(e=>e.open),'city remains open after selection');
   await search.fill('広島県 安佐南区');
   assert.equal(await tree.locator('input[data-region-key]').count(),1);
   await tree.locator('input[data-region-key="municipality:3410500"]').check();
   await search.fill('3410100');
   assert.ok(await tree.locator('input[data-region-key="municipality:3410100"]').isChecked(),'legacy code search works');
   await search.fill('');
   assert.ok(await city.evaluate(e=>e.open),'restores tree expansion after search');
   await page.getByRole('button',{name:'広島市中区を削除'}).click();
   assert.ok(!(await naka.isChecked()));
   await scope.selectOption('all');
   assert.equal(await tree.locator('input[data-region-key]').count(),2386);
   // 10 entries, then can always remove; never save a synthetic prefecture key.
   await search.fill('広島県');
   for(const input of (await tree.locator('input[data-region-key]:not(:checked)').all()).slice(0,9))await input.check();
   assert.equal(await page.locator('#disasterSelectedCount').innerText(),'10 / 10');
   assert.equal(await tree.locator('input[data-region-key]:not(:checked):not(:disabled)').count(),0);
   await tree.locator('input[data-region-key]:checked').first().uncheck();
   assert.equal(await page.locator('#disasterSelectedCount').innerText(),'9 / 10');
   assert.ok(await tree.locator('input[data-region-key]:not(:checked):not(:disabled)').count()>0);
   const geometry=await tree.evaluate(e=>({client:e.clientWidth,scroll:e.scrollWidth,height:e.clientHeight,scrollHeight:e.scrollHeight}));
   assert.ok(geometry.scroll<=geometry.client+1&&geometry.scrollHeight>geometry.height);
   await page.evaluate(()=>openSettings(true));
   await page.waitForFunction(()=>document.querySelector('#disasterSelectedCount').textContent==='4 / 10');
   assert.match(await page.locator('#disasterSelected').innerText(),/9999999/);
   assert.match(await page.locator('#disasterSelected').innerText(),/一次細分区域/);
   await page.locator('#disasterSettingsForm button[type=submit]').click();
   await page.waitForFunction(()=>mutations.length===1);
   const sent=await page.evaluate(()=>mutations[0]);
   assert.equal(sent.action,'widget.disaster.update');
   assert.deepEqual(JSON.parse(sent.payload.disaster_config),config);
   assert.deepEqual(errors,[]);
   console.log('PASS: '+theme+' '+width+'px tree, search, 10 limit, retired/same-code settings round trip');
   await page.close();
  }
  // An unmapped region and a missing hierarchy still remain selectable, never guessed.
  const page=await browser.newPage();
  await page.setContent(html);
  await page.addScriptTag({path:path.join(root,'public/js/jquery-3.7.1.min.js')});
  await page.evaluate(d=>{window.iGuguruInformationWidgetCommon={currentLocation:()=>0,responseData:r=>r.data,apiRequest:()=>$.Deferred().resolve({data:d}).promise({abort(){}})};}, {...data,regions:[...data.regions,{scope:'municipality',code:'9999999',name:'未分類テスト'}]});
  await page.addScriptTag({path:path.join(root,'public/js/disaster-widget.js')});
  await page.evaluate(()=>$('#registerDisasterWidget').addClass('show').attr('aria-hidden','false').css('display','block').trigger('show.bs.modal'));
  await page.waitForFunction(()=>document.querySelector('#disasterOptions [data-branch-id="pref:unmapped"]'));
  await page.locator('#disasterSearch').fill('未分類テスト');
  await page.locator('input[data-region-key="municipality:9999999"]').check();
  assert.equal(await page.locator('#disasterSelectedCount').innerText(),'1 / 10');
  console.log('PASS: unmapped runtime key stays selectable');
  await page.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
