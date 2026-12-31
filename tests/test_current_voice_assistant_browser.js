'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {chromium}=require(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'playwright'):'playwright');
const root=path.resolve(__dirname,'..');
const index=fs.readFileSync(path.join(root,'public/index.php'),'utf8');
const source=index.slice(index.indexOf('<header class="app-header">'),index.indexOf('<div class="modal fade notification-center-modal"'));
const gate=index.slice(index.indexOf('$currentUserId = app_session_user_id();'),index.indexOf("if ($tabParam === 'stock')"));
const phpGate="function app_session_user_id(){return $GLOBALS['uid'];} function user_ui_config($v){return [];} function app_safe_ui_config($v){return [];} function default_ui_config(){return [];} function app_tab_from_query($v){return $GLOBALS['tab'];} function openai_widget_allowed_user($v){return $v===7;} $uid=json_decode($argv[1]); $tab=json_decode($argv[2]); eval(stream_get_contents(STDIN)); echo json_encode([$showVoiceAssistant,$showOpenaiWidget]);";
for(const [uid,tab,expected] of [[null,0,[false,false]],[2,0,[true,false]],[7,3,[true,true]],[2,'settings',[false,false]],[7,'stock',[false,false]],[2,4,[false,false]]]){
    const v=JSON.parse(execFileSync('php',['-r',phpGate,JSON.stringify(uid),JSON.stringify(tab)],{input:gate,encoding:'utf8'}));
    assert.deepEqual(v,expected);
}
function navbar(enabled){
    const php="function auth_session_registry_expiry_timestamp($at){return $at+3600;} function app_html($v){return htmlspecialchars((string)$v,ENT_QUOTES,'UTF-8');} $showVoiceAssistant=$argv[1]==='1'; $currentUserId=2; $navbarBackground='dark';$navbarScheme='dark';$currentViewName='長いダッシュボードの名前';$ui=[];for($i=1;$i<=4;$i++){$ui['conf_style_navlink'.$i]='';} eval('?>'.stream_get_contents(STDIN));";
    return execFileSync('php',['-r',php,enabled?'1':'0'],{input:source,encoding:'utf8'});
}
const markup=navbar(true);
assert(!navbar(false).includes('data-voice-open'));
assert(!navbar(false).includes('id="voiceAssistantModal"'));
const themes=['bootstrap-5.3.8.min.css','bootstrap-flatly-5.3.8.min.css','bootstrap-journal-5.3.8.min.css','bootstrap-minty-5.3.8.min.css','bootstrap-sketchy-5.3.8.min.css','bootstrap-slate-5.3.8.min.css','bootstrap-solar-5.3.8.min.css','bootstrap-yeti-5.3.8.min.css'];
function fontKey(url){
    // Chromium may serialize the pipe in the legacy Sketchy font query.
    return String(url).replace(/%7c/gi,'|');
}
function themeFontImports(css){
    return new Set(Array.from(css.matchAll(/@import\s+url\(\s*['"]?(https:\/\/fonts\.googleapis\.com\/[^'")\s]+)['"]?\s*\)/g),m=>fontKey(m[1])));
}
function expectedFontRequest(request,imports){
    return request.method()==='GET' && request.resourceType()==='stylesheet' && imports.has(fontKey(request.url()));
}
const standbyScript=source=>source.split('\n').find(line=>line.includes("app_asset_url('js/voice-standby.js')"));
const renderFragment=input=>execFileSync('php',['-r',
    "require 'app/version.php';require 'app/asset.php';function app_html($v){return htmlspecialchars($v,ENT_QUOTES,'UTF-8');}function app_csrf_token(){return 'fixture';}eval('?>'.stream_get_contents(STDIN));"
],{cwd:root,encoding:'utf8',input});
const standbyTag=renderFragment(standbyScript(index));
// Use the actual drawer form and script tag in a second tab, with an offline logout endpoint.
async function logoutFrom(context,name,errors){
    const source=fs.readFileSync(path.join(root,'public',name+'.php'),'utf8');
    const form=source.match(/<form [^>]*class="drawer-logout-form"[\s\S]*?<\/form>/)?.[0];
    const script=standbyScript(source);
    assert(form&&script,name+' needs the logout form and notification script');
    if(name!=='index')assert.match(script,/data-logout-only/);
    const tab=await context.newPage();
    tab.on('pageerror',e=>errors.push(e.message));
    try{
        const url='https://voice.test/'+name+'.php',posts=[];
        await tab.route(url,r=>r.fulfill({contentType:'text/html',body:renderFragment(form+script)}));
        await tab.route('https://voice.test/logout.php',r=>{
            posts.push([r.request().method(),r.request().postData()]);
            return r.fulfill({contentType:'text/html',body:'signed out'});
        });
        await tab.goto(url);
        assert.equal(await tab.evaluate(()=>!!window.IGuguruVoiceStandby),false);
        await tab.locator('form.drawer-logout-form button').click();
        assert.deepEqual(posts,[['POST','csrf_token=fixture']],name+' keeps the original logout request');
    }finally{await tab.close();}
}
function html(theme,tab='0',standby=false){
    const scripts=['bootstrap.bundle-5.3.8.min','voice-audio','voice-engine','voice-synthesis','voice-settings','voice-input','voice-parser','voice-router','voice-weather','voice-traffic','voice-disaster','voice-widgets','voice-dashboard',...(standby?['jquery-3.7.1.min','voice-standby','voice-assistant']:['voice-assistant','jquery-3.7.1.min']),'dashboard-tab-swipe'].map(x=>x==='voice-standby'?standbyTag:'<script src="/js/'+x+'.js"></script>').join('');
    return ('<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+[theme,'all.css','dashboard.css','notification-center.css','voice-assistant.css'].map(x=>'<link rel="stylesheet" href="/css/'+x+'">').join('')+'</head><body>'+markup+'<main id="main-content" data-dashboard-user-id="2" data-dashboard-current-tab="0" data-dashboard-tab-count="4"><section class="dashboard-widget" style="min-height:80px" data-dashboard-widget-id="17" data-dashboard-widget-type="weather" data-dashboard-widget-location="0"></section><section class="dashboard-widget" style="min-height:80px" data-dashboard-widget-id="18" data-dashboard-widget-type="traffic" data-dashboard-widget-location="0"></section><section class="dashboard-widget" style="min-height:80px" data-dashboard-widget-id="19" data-dashboard-widget-type="disaster" data-dashboard-widget-location="0"></section></main>'+scripts+'</body></html>').replaceAll('data-dashboard-current-tab="0"','data-dashboard-current-tab="'+tab+'"').replaceAll('data-dashboard-widget-location="0"','data-dashboard-widget-location="'+tab+'"');
}
// P5.2 uses synthetic chirps only. Exercise the real worker's file checks,
// scoring, port replacement and buffer recycling without recording a user.
async function verifyWakeWorker(){
    const vm=require('node:vm'),events=[];
    const ctx=vm.createContext({performance,postMessage:m=>events.push(m)});
    ctx.self=ctx;
    vm.runInContext(fs.readFileSync(path.join(root,'public/js/voice-wake-worker.js'),'utf8'),ctx);
    const send=data=>ctx.onmessage({data});
    const init=(text,speedCorrection)=>send({kind:'init',rate:48000,speedCorrection,file:{text:async()=>text}});
    await init('{"schema":"mic-standby/results/4.5.2"}',true);
    assert.equal(events.pop().kind,'invalid');
    const sample=(f,offset,duration=.7)=>Float32Array.from({length:4800},(_,i)=>{
        const t=(offset*4800+i)/48000;
        return t>.35&&t<.35+duration ? (Math.sin(2*Math.PI*(f*t+350*t*t))+.5*Math.sin(2*Math.PI*f*3.544*t))*.2594 : 0;
    });
    ctx.sample=sample;
    const makeProfile=vm.runInContext(`(negative,extras=[])=>{
        function vectors(f,duration){
            const pre=new StreamingPreprocessor(),mono=new Mono16k(48000),frames=[];
            for(let n=0;n<24;n++){
                pre.ingest(mono.convert(sample(f,n,duration)));
                frames.push(...frames20(pre,true));
            }
            return cut(frames).vectors;
        }
        return JSON.stringify({
            schema:SCHEMA42,keyword:KEY,algorithm:ALGO,method:METHOD,modelSha256:MODEL,
            clips:prompts.map((text,i)=>({text,pair:null,vectors:vectors((i<Q?340:negative)+i%Q*5)})),
            extra:extras.map(([f,d,target=true])=>({text:target?KEY:HARD[0],target,vectors:vectors(f,d)}))
        });
    }`,ctx);
    const profile=makeProfile(2020);
    await init(profile);
    assert.equal(events.pop().kind,'ready');
    const port=()=>({close(){},postMessage(pcm){assert(pcm.every(v=>v===0));}});
    const feed=(link,f,duration)=>{
        for(let n=0;n<24;n++)link.onmessage({data:{seq:n+1,endFrame:(n+1)*4800,pcm:sample(f,n,duration)}});
    };
    const old=port(),link=port();
    await send({kind:'attach',id:1,link:old});
    feed(old,2030);
    await send({kind:'detach'});
    await send({kind:'attach',id:2,link});
    feed(old,340);
    assert.equal(events.length,0);
    feed(link,340);
    assert.deepEqual(events.map(m=>[m.kind,m.id]),[['hit',2]]);
    assert.deepEqual(Object.keys(events.pop()).sort(),['at','id','kind']);
    await send({kind:'detach'});

    // Same base 6+6 and eight extra positives as the P4.5 profile layout.
    const extras=[.68,.66,.64,.72,.56,.58,1.06,1.10].map((d,i)=>[390+11*i,d]);
    const full=makeProfile(720,extras);
    const hit=async(f,duration)=>{
        const input=port();
        await send({kind:'attach',id:3,link:input});
        feed(input,f,duration);
        await send({kind:'detach'});
        const result=events.splice(0);
        if(result.length){
            assert.deepEqual(result.map(m=>[m.kind,m.id]),[['hit',3]]);
            assert.deepEqual(Object.keys(result[0]).sort(),['at','id','kind']);
        }
        return result.length>0;
    };
    let threshold;
    for(const enabled of [false,true]){
        await init(full,enabled);
        const ready=events.pop();
        assert.equal(ready.kind,'ready');
        assert.equal(ready.speedCorrection,enabled);
        const value=vm.runInContext('bank.thresholds.enhanced',ctx);
        if(!enabled)threshold=value;
        assert.equal(value,threshold);
        assert(await hit(345,.68),'normal wake unaffected');
        assert.equal(await hit(585,1.24),enabled,'slow wake requires opt-in');
        assert(!await hit(595,1.24),'P4.5.2 rejects a P4.5.1 correction too close to a negative');
        assert(!await hit(720,1.14),'negative stays rejected');
    }
    await init(makeProfile(720,[...extras,[585,1.24,false]]),true);
    assert.equal(events.pop().kind,'ready');
    assert(!await hit(585,1.24),'respect a registered confusable even with correction on');
    return {full,profile};
}
// Real browser storage, profile parser and locks. No human recording or microphone.
async function verifyStoredProfiles(context,{full,profile},errors){
    const field=(tab,name)=>tab.locator('[data-voice-standby-'+name+']');
    const notice=(tab,part)=>field(tab,'stored').filter({hasText:part}).waitFor({state:'visible',timeout:7000});
    async function open(tab){
        await tab.locator('[data-voice-open]:visible').click();
        await tab.waitForFunction(()=>voicePanelPhase==='shown');
        await tab.locator('[data-voice-skynet] summary').click();
    }
    async function visit(other=false,blocked=false){
        const tab=await context.newPage();
        tab.on('pageerror',e=>errors.push(e.message));
        if(other)await tab.route('https://voice.test/?standby=1',route=>route.fulfill({contentType:'text/html',
            body:html(themes[0],'0',true).replace('data-voice-owner="2"','data-voice-owner="3"').replace('data-dashboard-user-id="2"','data-dashboard-user-id="3"')}));
        await tab.addInitScript(deny=>{
            if(deny)Object.defineProperty(window,'indexedDB',{get(){throw Error('storage disabled');}});
            window.tracks=[];
            Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
                const track=Object.assign(new EventTarget(),{readyState:'live',stop(){this.readyState='ended';}});
                tracks.push(track);
                return {getTracks:()=>[track],getAudioTracks:()=>[track]};
            }});
            window.AudioContext=class{
                sampleRate=48000;audioWorklet={addModule:async url=>{window.workletURL=url;}};
                async resume(){} async close(){}
                createMediaStreamSource(){return {connect:n=>n,disconnect(){}};}
            };
            window.AudioWorkletNode=class{port={postMessage(){}};connect(){} disconnect(){}};
        },blocked);
        await tab.goto('https://voice.test/?standby=1');
        await open(tab);
        return tab;
    }
    const select=(tab,data)=>field(tab,'profile').setInputFiles({name:'private-fixture.json',mimeType:'application/json',buffer:Buffer.from(data)});
    const save=async(tab,data)=>{await select(tab,data);await field(tab,'save').click();};
    const options=async tab=>[await field(tab,'speed').isChecked(),await field(tab,'background').isChecked()];
    const backgroundKey='iguguru.skynet.background.v1.["/","2"]';
    const owner=await visit();
    const entry=new URL(await owner.locator('script[src*="voice-standby.js"]').getAttribute('src'),owner.url());
    assert(entry.searchParams.get('v')&&entry.searchParams.get('skynet'));
    const workerURLs=[];
    owner.on('worker',worker=>workerURLs.push(worker.url()));
    await notice(owner,'保存済みの本人用JSONはありません');
    assert(await field(owner,'arm').isDisabled());
    assert.deepEqual(await options(owner),[false,false]);
    await field(owner,'background').evaluate(el=>el.click());
    await field(owner,'speed').press('Space');
    await owner.reload();await open(owner);await notice(owner,'保存済みの本人用JSONはありません');
    assert.deepEqual(await options(owner),[true,false],'trusted choice persists without a profile');
    await field(owner,'background').check();
    await save(owner,full);
    await notice(owner,'保存しました。呼びかけ14件・別の言葉6件');
    const child=name=>new URL(name+entry.search,entry).href;
    assert.deepEqual(workerURLs,[child('voice-wake-worker.js')],'profile inspection uses the versioned worker');
    assert(await field(owner,'arm').isEnabled());
    assert.equal(await owner.evaluate(()=>tracks.length),0);
    const stored=await owner.evaluate(async()=>{
        const db=await new Promise(resolve=>{const r=indexedDB.open('iguguru.skynet.profiles');r.onsuccess=()=>resolve(r.result);});
        const request=db.transaction('profiles').objectStore('profiles').getAll();
        const records=await new Promise(resolve=>{request.onsuccess=()=>resolve(request.result);});
        db.close();
        return [records.length,records[0].name,await records[0].text(),JSON.stringify([localStorage,sessionStorage]).includes('modelSha256')];
    });
    assert.deepEqual(stored,[1,undefined,full,false],'exact bytes without filename or Web Storage copy');
    assert(await field(owner,'profile').isHidden());
    const [chooser]=await Promise.all([owner.waitForEvent('filechooser'),field(owner,'change').click()]);
    await chooser.setFiles({name:'results.json',mimeType:'application/json',buffer:Buffer.from('{"schema":"mic-standby/results/4.5.2"}')});
    await field(owner,'save').click();
    await notice(owner,'保存していません');
    await field(owner,'change').click();
    assert(await field(owner,'arm').isEnabled()&&await field(owner,'profile').isHidden());
    await save(owner,'x'.repeat(262145));
    await notice(owner,'256KB');
    await owner.reload();await open(owner);
    await notice(owner,'自動で読み込みました。呼びかけ14件');
    assert.equal(await field(owner,'profile').evaluate(input=>input.files.length),0);
    assert.deepEqual(await options(owner),[true,true]);
    assert(await field(owner,'background-label').isVisible());
    assert.equal(await owner.evaluate(()=>localStorage.getItem('iguguru.voice.settings.v1.2')),null);
    assert.equal(await owner.evaluate(()=>tracks.length),0,'no automatic microphone');
    await field(owner,'arm').click();
    await owner.waitForFunction(()=>tracks.at(-1)?.readyState==='live');
    await logoutFrom(context,'settings',errors);
    await owner.waitForFunction(()=>tracks.at(-1).readyState==='ended');
    assert(await field(owner,'arm').isDisabled());
    assert(await field(owner,'start').isDisabled());
    await owner.reload();await open(owner);
    await notice(owner,'自動で読み込みました。呼びかけ14件・別の言葉6件');
    assert.deepEqual(await options(owner),[true,true],'logout retains independent choices');
    assert.equal(await owner.evaluate(()=>tracks.length),0,'restoring a profile never resumes standby');
    const other=await visit(true);
    await notice(other,'保存済みの本人用JSONはありません');
    assert(await field(other,'arm').isDisabled());
    assert.deepEqual(await options(other),[false,false],'preferences are account scoped');
    await other.close();
    const second=await visit();
    await notice(second,'自動で読み込みました。呼びかけ14件');
    await field(owner,'arm').evaluate(el=>el.click());
    assert(await field(owner,'stop').isHidden(),'programmatic click cannot grant standby');
    const inspections=workerURLs.length;
    await field(owner,'arm').click();
    await owner.waitForFunction(()=>tracks.length===1);
    assert.deepEqual(workerURLs.slice(inspections),[child('voice-wake-worker.js')],'detection uses the same worker');
    assert.equal(await owner.evaluate(()=>window.workletURL),child('voice-wake-worklet.js'));
    await field(second,'arm').click();
    await field(second,'status').filter({hasText:'別のタブ'}).waitFor();
    assert.equal(await second.evaluate(()=>tracks.length),0);
    await field(owner,'stop').click();
    assert(await field(owner,'arm').isEnabled(),'saved profile remains available after stop');
    assert.deepEqual(await options(owner),[true,true]);
    await field(owner,'arm').click();
    await owner.waitForFunction(()=>tracks.length===2);
    await field(second,'background').uncheck();
    await field(owner,'status').filter({hasText:'オフになった'}).waitFor();
    assert(await owner.evaluate(()=>tracks.every(t=>t.readyState==='ended')));
    assert.deepEqual(await options(owner),[true,false],'revoking background leaves speed enabled');
    await save(second,profile);
    await notice(second,'保存しました。呼びかけ6件');
    await notice(owner,'自動で読み込みました。呼びかけ6件');
    await field(owner,'arm').click();
    await owner.waitForFunction(()=>tracks.length===3);
    await owner.evaluate(key=>window.addEventListener('storage',event=>{
        if(event.key===key)window.backgroundUpdate=event.newValue;
    }),backgroundKey);
    await field(second,'background').check();
    await owner.waitForFunction(()=>window.backgroundUpdate==='on');
    assert.deepEqual(await options(owner),[true,false],'another tab cannot expand running consent');
    assert.doesNotMatch(await field(owner,'status').textContent(),/別タブでも応答/);
    second.once('dialog',dialog=>dialog.accept());
    await field(second,'forget').click();
    await notice(second,'削除しました');
    await notice(owner,'保存済みの本人用JSONはありません');
    assert(await owner.evaluate(()=>tracks.every(t=>t.readyState==='ended')),'deletion revokes running saved detector');
    await second.close();
    await owner.reload();await open(owner);await notice(owner,'保存済みの本人用JSONはありません');
    assert(await field(owner,'arm').isDisabled());
    assert.deepEqual(await options(owner),[true,true],'forgetting the profile leaves both choices intact');
    await field(owner,'speed').uncheck();
    await save(owner,full);await notice(owner,'保存しました。呼びかけ14件');
    await owner.evaluate(async()=>{
        const db=await new Promise(resolve=>{const r=indexedDB.open('iguguru.skynet.profiles');r.onsuccess=()=>resolve(r.result);});
        const tx=db.transaction('profiles','readwrite'),store=tx.objectStore('profiles'),keys=store.getAllKeys();
        keys.onsuccess=()=>store.put(new Blob(['{}']),keys.result[0]);
        await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=reject;});
        db.close();
    });
    await owner.reload();await open(owner);await notice(owner,'保存分を読み込めません');
    assert(await field(owner,'arm').isDisabled()&&await field(owner,'forget').isEnabled(),'invalid saved data cannot arm');
    assert.deepEqual(await options(owner),[false,true]);
    owner.once('dialog',dialog=>dialog.accept());
    await field(owner,'forget').click();await notice(owner,'削除しました');
    await owner.close();
    const fallback=await visit(false,true);
    await notice(fallback,'保存機能を利用できません');
    assert.deepEqual(await options(fallback),[false,true],'preferences do not require IndexedDB');
    await fallback.evaluate(key=>localStorage.setItem(key,'invalid'),backgroundKey);
    await fallback.reload();await open(fallback);await notice(fallback,'保存機能を利用できません');
    assert.deepEqual(await options(fallback),[false,false],'invalid data cannot enable background');
    await fallback.evaluate(key=>localStorage.removeItem(key),backgroundKey);
    // Losing storage after settings loaded must not prevent manual operation.
    const blockStorage=()=>{Object.defineProperty(window,'localStorage',{get(){throw Error('blocked');}});};
    await fallback.evaluate(blockStorage);
    await field(fallback,'speed').check();
    assert.match(await field(fallback,'options').textContent(),/保存先を利用できません/);
    await select(fallback,full);
    await field(fallback,'arm').click();
    await fallback.waitForFunction(()=>tracks.length===1);
    await field(fallback,'stop').click();
    assert(await field(fallback,'arm').isDisabled(),'manual profile cleared at stop');
    assert.deepEqual(await options(fallback),[false,false]);
    // With storage blocked at startup normal voice settings default to recognition off.
    await fallback.addInitScript(blockStorage);
    await fallback.reload();await open(fallback);await notice(fallback,'保存機能を利用できません');
    assert.deepEqual(await options(fallback),[false,false]);
    await select(fallback,full);
    await field(fallback,'arm').click();
    assert.match(await field(fallback,'status').textContent(),/通常の音声設定/);
    assert.equal(await fallback.evaluate(()=>tracks.length),0);
    await fallback.close();
    console.log('PASS: Skynet independent options, local profile validation, restore, isolation, revocation, deletion and manual fallback');
}
(async()=>{
 const profiles=await verifyWakeWorker();
 const browser=await chromium.launch({executablePath:process.env.GAME_TEST_CHROME||chromium.executablePath(),headless:true,args:['--no-sandbox']});
 const failures=[];
 try{
  for(const theme of themes)for(const width of [320,1280]){
   // Existing Bootswatch themes import font CSS. Stub only the exact imports
   // declared by this theme; do not allow real network access or ignore other requests.
   const imports=themeFontImports(fs.readFileSync(path.join(root,'public/css',theme),'utf8'));
   const context=await browser.newContext({viewport:{width,height:720},reducedMotion:'reduce'});
   try{
    const page=await context.newPage(),errors=[],requests=[];
    page.on('pageerror',e=>errors.push(e.message));
    await context.addInitScript(()=>{
     // Visibility can precede Bootstrap's shown event, which restores the
     // Assistant settings and consent. Observe the actual lifecycle, even
     // after reload, rather than sleeping or changing the application state.
     window.voicePanelPhase='hidden';
     window.voicePolls=new Set();
     const setIntervalOriginal=window.setInterval.bind(window),clearIntervalOriginal=window.clearInterval.bind(window);
     window.setInterval=(fn,delay,...args)=>{const id=setIntervalOriginal(fn,delay,...args);if(delay===250)voicePolls.add(id);return id;};
     window.clearInterval=id=>{voicePolls.delete(id);return clearIntervalOriginal(id);};
     for(const [event,phase] of [['show.bs.modal','showing'],['shown.bs.modal','shown'],['hide.bs.modal','hiding'],['hidden.bs.modal','hidden']]){
        document.addEventListener(event,e=>{
            if(e.target?.id==='voiceAssistantModal')window.voicePanelPhase=phase;
        },true);
     }
     // Reset read counters on every navigation, including before the first read.
     window.weatherReads=0;
     window.trafficReads=0;
     window.disasterReads=0;
     let weatherSnapshot=null;
     window.IGuguruWeatherRead={read(card){
        window.weatherReads=(window.weatherReads||0)+1;
        if(card.dataset.dashboardWidgetId!=='17')throw Error('wrong card');
        const now=new Date(),zone='Asia/Tokyo',p=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
        const today=['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-');
        const tomorrow=new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10);
        const updated=now.toISOString().replace(/\.\d{3}Z$/,'Z'),asOf=today+'T00:00';
        const day=date=>({date,condition:'晴れ',temperature_max_c:18,temperature_min_c:5,precipitation_probability_percent:20,rain:{as_of:asOf,status:'low',coverage_complete:true,umbrella_advice:'not_needed'}});
        weatherSnapshot={timezone:zone,updated_at:updated,stale:false,forecast_context:{local_date:today,reference_date:today,date_status:'same_day'},voice:{schema:1,type:'weather',language:'ja-JP',timezone:zone,location_name:'広島',stale:false,reference_date:today,date_status:'same_day',current:{as_of:asOf,condition:'晴れ',temperature_c:12},today:day(today),tomorrow:day(tomorrow)}};
        return Promise.resolve(weatherSnapshot);
     },isCurrent(card,snapshot){return card.isConnected&&snapshot===weatherSnapshot&&!window.invalidateWeather;}};
     let trafficSnapshot=null;
     window.IGuguruTrafficRead={read(card){
        window.trafficReads=(window.trafficReads||0)+1;
        if(card.dataset.dashboardWidgetId!=='18')throw Error('wrong traffic card');
        const now=Math.floor(Date.now()/1000),id={provider_id:'jr_west',agency_id:'jr_west',route_id:'sanyo_hiroshima'};
        const row={...id,provider_name:'JR西日本',route_name:'山陽本線（広島地区）',status:'delayed',data_status:'fresh',max_delay_minutes:null,observed_at:now,valid_until:now+901,sources:{rail_status:{state:'fresh',observed_at:now,valid_until:now+901}}};
        trafficSnapshot={started:{wall:Date.now(),mono:performance.now()},cfg:{routes:[id]},data:{evaluated_at:now,routes:[id],voice:{schema:1,locale:'ja-JP',timezone:'Asia/Tokyo',evaluated_at:now,valid_until:now+901,routes:[row]}}};
        return Promise.resolve(trafficSnapshot);
     },isCurrent(card,snapshot){return card.isConnected&&snapshot===trafficSnapshot&&!window.invalidateTraffic;}};
     let disasterSnapshot=null;
     window.IGuguruDisasterRead={read(card){
        window.disasterReads=(window.disasterReads||0)+1;
        if(card.dataset.dashboardWidgetId!=='19')throw Error('wrong disaster card');
        const now=Math.floor(Date.now()/1000),categories=['weather'];
        const items=window.disasterEmpty?[]:[{category:'weather',state:'warning_reported',info_type:'発表',data_status:'retrieved',region_match:'matched',historical:false,expired:false,automatic_delivery_allowed:false,priority_kind:'presentation_only',priority:4,reported_at:now-10,title:'レベル４大雨危険警報（テスト）',revision_id:'test-revision',official_valid_until:null}];
        disasterSnapshot={started:{wall:Date.now(),mono:performance.now()},data:{widget_id:19,categories,voice:{schema:1,type:'disaster',language:'ja-JP',locale:'ja-JP',timezone:'Asia/Tokyo',evaluated_at:now,valid_until:now+60,valid_until_kind:'recheck_deadline',data_status:'retrieved',complete:false,automatic_delivery_allowed:false,regions:[{scope:'municipality',code:'3410100',name:'広島市中区'}],categories,sources:{weather:{data_status:'retrieved',limited:false,complete:false,sources:{'regular.xml':{data_status:'retrieved',fetched_at:now,recheck_at:now+60}}}},history_status:'stored',history_conflict:false,item_count:items.length,items_truncated:false,summary_truncated:false,invalid_item_count:0,items}}};
        return Promise.resolve(disasterSnapshot);
     },isCurrent(card,snapshot){return card.isConnected&&snapshot===disasterSnapshot&&!window.invalidateDisaster;}};
     window.widgetRefreshes=[];
     for(const [name,id] of [['Weather','17'],['Traffic','18'],['Disaster','19']]){
        const bridge=window['IGuguru'+name+'Read'];
        bridge.refresh=card=>{
            if(card.dataset.dashboardWidgetId!==id)throw Error('wrong refresh target');
            window.widgetRefreshes.push(name);
            if(window.blockRefresh)return {kind:'blocked'};
            return {kind:'started',task:bridge.read(card)};
        };
     }
     window.SpeechRecognition=undefined;
     window.localPack='unavailable';window.localCalls=[];
     window.webkitSpeechRecognition=class{
      static async available(options){window.localCalls.push(['check',options]);return window.localPack;}
      static async install(options){window.localCalls.push(['install',options]);window.localPack='available';return true;}
      get processLocally(){return this._local===true;}
      set processLocally(v){this._local=v;}
      start(){window.rec=this;this.onstart();}
      stop(){this.onresult({results:[Object.assign([{transcript:'今日の天気を教えて'}],{isFinal:true})]});this.onend();}
      abort(){window.lastAborted=this;this.onend();}
     };
     Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{
      speaking:false,pending:false,paused:false,getVoices(){return window.testVoices||[{voiceURI:'test',name:'日本語',lang:'ja-JP',localService:true},{voiceURI:'remote',name:'外部音声',lang:'ja-JP',localService:false}];},
      speak(u){window.utterance=u;this.speaking=true;u.onstart();},
      cancel(){this.speaking=false;this.pending=false;}
     }});
     window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
    });
    await context.route('**/*',async route=>{
     const u=new URL(route.request().url());
     if(u.hostname!=='voice.test'){
      if(expectedFontRequest(route.request(),imports))return route.fulfill({status:200,contentType:'text/css',body:'/* deterministic offline theme font fixture */'});
      requests.push(u.href);return route.abort();
     }
     if(route.request().method()!=='GET'||u.pathname==='/api_v1.php'){
      requests.push(route.request().method()+' '+u.pathname);return route.abort();
     }
     if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:html(theme,u.searchParams.get('tab')||'0',u.searchParams.has('standby')),headers:{'Permissions-Policy':'camera=(), microphone=(self), geolocation=(), payment=()'}});
     const f=path.join(root,'public',u.pathname);
     if(!fs.existsSync(f)||!fs.statSync(f).isFile()){requests.push(u.pathname);return route.fulfill({status:404});}
     return route.fulfill({path:f,contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':undefined});
    });
    if(theme===themes[0]&&width===320)await verifyStoredProfiles(context,profiles,errors);
    await page.goto('https://voice.test/');
    const trigger=page.locator('[data-voice-open]:visible'),modal=page.locator('#voiceAssistantModal'),get=n=>modal.locator('[data-voice-'+n+']');
    async function waitModal(phase){
        await page.waitForFunction(expected=>window.voicePanelPhase===expected,phase);
        await modal.waitFor({state:phase==='shown'?'visible':'hidden'});
    }
    const savedVoiceSettings=()=>modal.evaluate(n=>JSON.parse(localStorage.getItem('iguguru.voice.settings.v1.'+n.dataset.voiceOwner)));

    // Assert the actual rendered style, not just a DOM attribute. Allow a bounded
    // rendering cycle, with initial/final values in the log; never relax the colors.
    const parseWarningStyle={color:'rgb(132, 32, 41)',backgroundColor:'rgb(255, 241, 230)',borderInlineStartWidth:'4px',borderInlineStartColor:'rgb(181, 71, 8)',previewBorderColor:'rgb(181, 71, 8)'};
    async function assertRenderedVoiceStyle(expected,description){
        const initial=await page.evaluate(()=>{
            const s=getComputedStyle(document.querySelector('[data-voice-state]')),p=getComputedStyle(document.querySelector('[data-voice-preview]'));
            return {color:s.color,backgroundColor:s.backgroundColor,borderInlineStartWidth:s.borderInlineStartWidth,borderInlineStartColor:s.borderInlineStartColor,previewBorderColor:p.borderTopColor};
        });
        let failure=null;
        try{
            const handle=await page.waitForFunction(wanted=>{
                const s=getComputedStyle(document.querySelector('[data-voice-state]')),p=getComputedStyle(document.querySelector('[data-voice-preview]'));
                const actual={color:s.color,backgroundColor:s.backgroundColor,borderInlineStartWidth:s.borderInlineStartWidth,borderInlineStartColor:s.borderInlineStartColor,previewBorderColor:p.borderTopColor};
                return Object.entries(wanted).every(([key,value])=>actual[key]===value);
            },expected,{timeout:2000,polling:'raf'});
            await handle.dispose();
        }catch(error){failure=error;}
        const actual=await page.evaluate(()=>{
            const s=getComputedStyle(document.querySelector('[data-voice-state]')),p=getComputedStyle(document.querySelector('[data-voice-preview]'));
            return {color:s.color,backgroundColor:s.backgroundColor,borderInlineStartWidth:s.borderInlineStartWidth,borderInlineStartColor:s.borderInlineStartColor,previewBorderColor:p.borderTopColor};
        });
        console.log('D15 STYLE '+theme+' '+width+'px '+description+' '+JSON.stringify({expected,initial,actual}));
        assert.deepEqual(Object.fromEntries(Object.keys(expected).map(key=>[key,actual[key]])),expected,description);
        if(failure)throw failure;
    }

    assert.equal(await trigger.count(),1);
    const box=await trigger.boundingBox();assert(box.width>=44&&box.height>=44);
    assert(await trigger.evaluate(n=>{const b=n.getBoundingClientRect();return n.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));}));
    // Shortcut opens the panel but does not activate either audio engine.
    await page.keyboard.press('Alt+Shift+V');await waitModal('shown');
    assert.equal(await page.evaluate(()=>voicePolls.size),1,'one foreground polling timer');
    assert(await get('note').isVisible(),'Speech service disclosure is visible');
    assert.match(await get('help').textContent(),/外部認識と読み上げは利用確認が必要/);
    assert(!await get('help').evaluate(n=>n.open));
    assert.match(await get('main-controls').textContent(),/外部音声サービスに音声・文字が送信される場合/);
    assert.match(await modal.textContent(),/認識方式と読み上げ音声の範囲は独立した設定/);
    await page.evaluate(()=>{
        Object.defineProperty(document,'hidden',{configurable:true,value:true});
        document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await page.evaluate(()=>voicePolls.size),0,'hidden stops polling');
    await page.evaluate(()=>{
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await page.evaluate(()=>voicePolls.size),1,'visible resumes one timer');
    assert(await get('start').isEnabled());assert.match(await get('start').textContent(),/同意して音声入力を開始/);assert(await get('test').isDisabled());
    assert(await get('confirm').isDisabled());
    await get('result').fill('   ');assert(await get('confirm').isDisabled());
    await page.evaluate(()=>{const field=document.querySelector('[data-voice-result]');field.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));field.value='今日の天気';field.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));});
    assert(await get('execute').isHidden(),'IME composition must not enable execution');
    await page.evaluate(()=>document.querySelector('[data-voice-result]').dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})));
    assert(await get('execute').isVisible());assert.equal(await page.evaluate(()=>window.weatherReads||0),0,'IME completion only previews');
    await get('result').fill('明日の天気を教えて');
    
    assert.equal(await get('result').inputValue(),'明日の天気を教えて');
    assert.equal(await get('analysis').textContent(),'明日の天気を確認');
    assert.match(await get('route').textContent(),/処理先を確認/);
    assert.equal(await page.evaluate(()=>window.weatherReads||0),0);
    assert(await get('confirm').isHidden(),'no second confirm button');
    assert(await get('execute').isVisible()&&await get('execute').isEnabled());
    assert(await get('start').evaluate(n=>n.classList.contains('btn-outline-primary')),'typed action is primary, microphone secondary');
    assert.equal(await get('state').locator('[data-voice-icon]').getAttribute('aria-hidden'),'true');
    await get('execute').click();
    await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/最高気温 18℃/);
    assert.equal(await page.evaluate(()=>window.weatherReads),1);
    assert(await get('execute').isHidden()&&await get('execute').isDisabled(),'success has no retry');
    assert(await get('confirm').isHidden()&&await get('route').isHidden(),'success hides redundant routing/confirm details');
    assert(await get('main-top').isVisible()&&await get('main-bottom').count()===0);
    assert(await get('start').evaluate(n=>n.closest('[data-voice-main-top]')!==null),'microphone action stays above the input');
    assert(await get('start').evaluate(n=>!n.classList.contains('btn-success')),'no ready follow-up before consent');
    assert(await get('start').evaluate(n=>!!(n.compareDocumentPosition(document.querySelector('[data-voice-result]'))&Node.DOCUMENT_POSITION_FOLLOWING)));
    assert(await get('speak').isDisabled(),'No consent, no answer speech');
    assert.equal(await page.evaluate(()=>window.utterance),undefined,'No auto speech');
    await get('result').fill('山陽本線の運行情報を確認して');
    assert.equal(await page.evaluate(()=>window.trafficReads||0),0);
    await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/山陽本線（広島地区）.*遅延/);
    assert.equal(await page.evaluate(()=>window.trafficReads),1);
    assert(await get('speak').isDisabled());
    await get('result').fill('呉線の運行情報を確認して');
    await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/登録対象にありません/);
    assert(await get('preview').isVisible());
    assert.equal(await page.evaluate(()=>window.rec),undefined);
    await get('result').fill('<img src=x> 修正');
    assert(await get('preview').isVisible());
    assert.equal(await get('result').inputValue(),'<img src=x> 修正');
    assert.equal(await get('preview').locator('img').count(),0);
    assert(await get('execute').isHidden());
    assert.match(await get('analysis').textContent(),/対応していない命令/);
    assert.match(await get('state').textContent(),/解析できませんでした。実行待ちではありません。/);
    assert.equal(await get('state').getAttribute('data-voice-tone'),'parse-error');
    assert.equal(await get('preview-title').textContent(),'解析結果（実行不可）');
    await assertRenderedVoiceStyle(parseWarningStyle,'typed parse warning uses production CSS');
    assert(await get('countdown').isHidden());
    await get('result').fill('天気を更新しないで');
    assert.match(await get('analysis').textContent(),/否定/);
    assert.equal(await get('route').textContent(),'');
    await get('result').fill('災害情報を確認して');
    assert.notEqual(await get('state').getAttribute('data-voice-tone'),'parse-error');
    assert.equal(await get('preview-title').textContent(),'実行内容');
    assert.equal(await get('preview').getAttribute('data-voice-parse-rejected'),'no');
    await assertRenderedVoiceStyle({backgroundColor:'rgba(127, 127, 127, 0.08)',borderInlineStartWidth:'3px'},'corrected input restores ordinary state');
    assert.equal(await page.evaluate(()=>window.disasterReads||0),0);
    await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/レベル４大雨危険警報/);
    assert.match(await get('answer').textContent(),/安全を意味しません/);
    assert(await get('speak').isDisabled());
    await page.evaluate(()=>window.disasterEmpty=true);
    assert(await get('execute').isHidden(),'successful disaster read cannot repeat without new input');
    await get('clear').click();await get('result').fill('災害情報を確認して');
    assert(await get('execute').isVisible());await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/0件の電文情報/);
    assert.match(await get('answer').textContent(),/安全を意味しません/);
    // One coordinated read, with independent targets and a shared weather snapshot.
    const countsBefore=await page.evaluate(()=>[weatherReads,trafficReads,disasterReads]);
    await get('result').fill('天気と運行情報と災害情報を教えて');
    assert.deepEqual(await page.evaluate(()=>[weatherReads,trafficReads,disasterReads]),countsBefore);
    await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/最高気温 18℃/);
    assert.match(await get('answer').textContent(),/山陽本線（広島地区）.*遅延/);
    assert.match(await get('answer').textContent(),/0件の電文情報/);
    assert.deepEqual(await page.evaluate(()=>[weatherReads,trafficReads,disasterReads]),countsBefore.map(n=>n+1));
    const beforeShared=await page.evaluate(()=>weatherReads);
    await get('result').fill('明日の天気と傘の必要性を教えて');await get('execute').click();
    await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/最高気温 18℃/);
    assert.match(await get('answer').textContent(),/傘は原則不要/);
    assert.equal(await page.evaluate(()=>weatherReads),beforeShared+1,'one weather snapshot');
    await page.evaluate(()=>{window.removedTraffic=document.querySelector('[data-dashboard-widget-id="18"]');window.removedTraffic.remove();});
    await get('result').fill('天気と運行情報を教えて');
    assert.match(await get('route').textContent(),/対象Widgetがありません/);
    await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/一部または全ての照会/);
    assert.match(await get('answer').textContent(),/最高気温 18℃/);
    assert.match(await get('answer').textContent(),/対象Widgetがありません/);
    assert.match(await get('execute').textContent(),/再試行/,'partial response has explicit retry');
    await page.evaluate(()=>document.querySelector('#main-content').appendChild(window.removedTraffic));
    // Personal read-only adapter UI with bounded fixtures, no real network.
    await page.evaluate(()=>{
        const main=document.querySelector('#main-content');
        for(const [id,type] of [['20','calendar'],['21','task'],['22','mail'],['23','feed'],['24','memo']]){
            const c=document.createElement('section');c.className='dashboard-widget';c.style.minHeight='20px';
            Object.assign(c.dataset,{dashboardWidgetId:id,dashboardWidgetType:type,dashboardWidgetLocation:'0'});
            c.setAttribute('aria-busy','false');
            if(type==='mail')c.dataset.mailFolder='INBOX';
            if(type==='feed'){c.dataset.feedState='ready';const n=document.createElement('span');n.className='feed-new-count';n.textContent='4';c.appendChild(n);}
            main.appendChild(c);
        }
        window.personalReads=[];
        window.IGuguruVoiceCalendarRead={read(card,start,end){
            personalReads.push(['calendar',card.dataset.dashboardWidgetId,start,end]);
            return Promise.resolve({data:{range_start:start,range_end:end,events:[{title:'PRIVATE_CALENDAR',occurrence_start_date:end,occurrence_end_date:end,all_day:false,start_time:'09:00'}]}});
        },isCurrent:()=>true};
        window.IGuguruDashboardCore={apiRequestPromise(action,payload){
            personalReads.push([action,payload]);
            if(action==='widget.list')return Promise.resolve({ok:true,data:{widgets:[{widget_id:21,widget_type:'task',tasks:[{title:'PRIVATE_TASK',completed:false,due_date:''}]}]}});
            if(action==='mail.widget.fetch')return Promise.resolve({ok:true,data:{folder:'INBOX',unread_count:2,fetched_at:new Date().toISOString(),messages:[{subject:'PRIVATE_MAIL'}]}});
            if(action==='stock.count')return Promise.resolve({ok:true,data:{count:9}});
            throw Error('unexpected request');
        }};
    });
    await get('result').fill('明日の予定と天気を教えて');
    assert.equal(await page.evaluate(()=>personalReads.length),0);
    await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/09:00 PRIVATE_CALENDAR/);
    assert.match(await get('answer').textContent(),/最高気温 18℃/);
    assert.match(await get('context').textContent(),/明日/);
    await get('result').fill('傘は必要？');
    assert.match(await get('analysis').textContent(),/明日の傘の必要性/);
    await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
    await get('result').fill('予定は？');
    assert.match(await get('analysis').textContent(),/明日の予定/);
    await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/PRIVATE_CALENDAR/);
    await get('result').fill('じゃあ今日は？');
    assert.match(await get('analysis').textContent(),/今日の予定/);
    await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/0件/);
    // A resolved follow-up cannot execute after the previous target is replaced.
    await get('result').fill('天気は？');
    assert(await get('execute').isEnabled());
    await page.evaluate(()=>{const card=document.querySelector('[data-dashboard-widget-id="20"]');card.replaceWith(card.cloneNode(true));});
    await page.waitForFunction(()=>document.querySelector('[data-voice-execute]').disabled);
    assert.match(await get('route').textContent(),/会話条件/);
    assert(await get('context').isHidden());assert(await get('confirm').isVisible(),'explicit recheck for stale context');
    await get('result').fill('明日の予定は？');await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
    await get('context-reset').click();assert(await get('context').isHidden());
    await get('result').fill('じゃあ明日は？');
    assert(await get('execute').isHidden());
    await get('result').fill('未読メールと新着記事と保存した記事を教えて');await get('execute').click();
    await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/未読メールは2件/);
    assert.match(await get('answer').textContent(),/RSSの新着は4件/);
    assert.match(await get('answer').textContent(),/保存した記事は9件/);
    assert(!((await get('answer').textContent()).includes('PRIVATE_MAIL')));
    await get('result').fill('タスクを教えて');await get('execute').click();
    await get('answer-panel').waitFor({state:'visible'});assert.match(await get('answer').textContent(),/PRIVATE_TASK/);
    await get('result').fill('メモを表示して');await get('execute').click();
    await waitModal('hidden');await page.waitForFunction(()=>document.activeElement?.dataset.dashboardWidgetId==='24');
    await page.evaluate(()=>{for(const id of ['20','21','22','23','24'])document.querySelector('[data-dashboard-widget-id="'+id+'"]').remove();delete window.IGuguruDashboardCore;});
    await trigger.click();await waitModal('shown');
    // Refresh requires a distinct execution confirmation, and never speaks automatically.
    for(const [command,name] of [['天気を更新して','Weather'],['交通情報を更新して','Traffic'],['災害情報を更新して','Disaster']]){
        const before=await page.evaluate(()=>widgetRefreshes.length);
        await get('result').fill(command);
        assert.equal(await page.evaluate(()=>widgetRefreshes.length),before);
        await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
        assert.match(await get('answer').textContent(),/更新処理が完了/);
        assert.equal(await page.evaluate(()=>widgetRefreshes.at(-1)),name);
        assert(await get('speak').isDisabled());
    }
    assert(await get('execute').isHidden(),'successful update has no repeat');
    await page.evaluate(()=>window.blockRefresh=true);
    await get('clear').click();await get('result').fill('災害情報を更新して');
    await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/更新間隔制限中/);
    assert(await get('execute').isVisible()&&await get('execute').isEnabled());assert.match(await get('execute').textContent(),/再試行/);
    await page.evaluate(()=>window.blockRefresh=false);
    await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/更新処理が完了/);assert(await get('execute').isHidden());
    // Show closes the modal and focuses the original card, without reading.
    const beforeShow=await page.evaluate(()=>widgetRefreshes.length);
    for(const [command,id] of [['天気を表示して','17'],['運行情報を表示して','18'],['防災情報を表示して','19']]){
        await get('result').fill(command);await get('execute').click();
        await waitModal('hidden');
        await page.waitForFunction(id=>document.activeElement?.dataset.dashboardWidgetId===id,id);
        assert.equal(await page.evaluate(()=>widgetRefreshes.length),beforeShow);
        await trigger.click();await waitModal('shown');
    }
    await page.evaluate(()=>document.querySelector('[data-dashboard-widget-id="19"]').remove());
    await get('result').fill('災害情報を確認して');assert.match(await get('route').textContent(),/対象Widgetがありません/);
    await get('result').fill('タブ２を開いて');
    assert.equal(await get('analysis').textContent(),'タブ 2 に切り替え');
    assert.equal(new URL(page.url()).pathname,'/');
    assert(await get('execute').isEnabled());
    await get('result').fill('タブ1を開いて');await get('execute').click();
    await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/すでにタブ 1/);
    assert.equal(new URL(page.url()).search,'');
    await get('result').fill('タブ2に切り替えて');
    await page.evaluate(()=>{const n=document.createElement('div');n.id='memo-navigation-fixture';n.dataset.memoInlineEditing='true';document.querySelector('#main-content').appendChild(n);});
    await get('execute').click();await get('answer-panel').waitFor({state:'visible'});assert.match(await get('answer').textContent(),/Memoを編集中/);
    await page.evaluate(()=>document.getElementById('memo-navigation-fixture').remove());
    page.once('dialog',async dialog=>{assert.match(dialog.message(),/未保存/);await dialog.dismiss();});
    await get('execute').click();await get('answer-panel').waitFor({state:'visible'});assert.match(await get('answer').textContent(),/タブ移動を中止/);
    assert.equal(new URL(page.url()).search,'');
    await get('clear').click();assert(!await get('preview').isVisible());
    assert.equal(await page.evaluate(()=>window.rec),undefined);
    // Sketchy deliberately paints the checkbox with pseudo-elements on a
    // zero-sized input. The visible associated label is a real user target.
    // Do not force-click, mutate checked, or dispatch a synthetic change.
    const consent=get('consent'),consentLabel=modal.locator('label[for="voiceAssistantConsent"]');
    // Primary action combines consent and recognition; settings retain revocation.
    await get('start').click();
    assert(await consent.isChecked(),'Primary action grants consent');
    assert.match(await get('start').textContent(),/聞き取り終了・実行|この内容で実行/);
    const readsBeforeVoice=await page.evaluate(()=>window.weatherReads||0);
    await get('start').click();
    await get('answer-panel').waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>window.weatherReads),readsBeforeVoice+1,'One explicit voice submission executes once');
    assert.equal(await get('result').inputValue(),'今日の天気を教えて');
    assert(await get('stop').isHidden(),'No separate stop control');
    await get('clear').click();
    // A natural end must not execute until the user presses the same primary action.
    await get('start').click();
    const beforeNatural=await page.evaluate(()=>window.weatherReads);
    await page.evaluate(()=>{
        window.rec.onresult({results:[Object.assign([{transcript:'明日は寒そう？'}],{isFinal:true})]});
        window.rec.onend();
    });
    assert.equal(await page.evaluate(()=>window.weatherReads),beforeNatural,'Natural end has no execution');
    assert.match(await get('start').textContent(),/この内容で実行/);
    assert(await get('execute').isHidden()&&await get('confirm').isHidden(),'voice result has one execution action');
    assert(await get('start').evaluate(n=>n.classList.contains('btn-primary')));
    await get('start').click();await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('answer').textContent(),/最低気温10℃未満/);
    assert.equal(await page.evaluate(()=>window.weatherReads),beforeNatural+1);
    assert(await get('start').evaluate(n=>n.classList.contains('btn-success')));
    const originalAction=await get('start').elementHandle();
    await get('start').click();
    assert.match(await get('start').textContent(),/聞き取り終了・実行/);
    assert(await originalAction.evaluate(n=>n===document.querySelector('[data-voice-start]')&&n.closest('[data-voice-main-top]')!==null&&n.classList.contains('btn-primary')&&!n.classList.contains('btn-success')),'same fixed element on follow-up');
    assert(await get('answer-panel').isHidden());
    assert.match(await get('context').textContent(),/明日/);
    await originalAction.dispose();
    await get('cancel').click();
    await get('clear').click();
    // Editing a voice result switches to manual text mode without executing.
    await get('start').click();
    await page.evaluate(()=>{window.rec.onresult({results:[Object.assign([{transcript:'今日の天気'}],{isFinal:true})]});window.rec.onend();});
    assert(await get('execute').isHidden());
    await get('result').fill('明日の天気');
    assert(await get('execute').isVisible()&&await get('confirm').isHidden());
    assert.match(await get('start').textContent(),/音声入力を開始/);
    assert.equal(await page.evaluate(()=>window.weatherReads),beforeNatural+1);
    await get('clear').click();
    await get('settings').locator('summary').click();
    await consentLabel.click();assert(!await consent.isChecked());
    assert(await consentLabel.isVisible(),'Consent label must be available in settings');
    assert(await consentLabel.evaluate(n=>n.control===document.querySelector('[data-voice-consent]')),'Consent label association');
    await consentLabel.click();
    assert(await consent.isChecked(),'Label click must enable consent');
    assert(await get('start').isEnabled()&&await get('test').isEnabled(),'Consent enables both controls');
    // Native keyboard operation must also work independently of checkbox geometry.
    await consent.focus();
    assert(await consent.evaluate(n=>document.activeElement===n),'Consent input can receive keyboard focus');
    await page.keyboard.press('Space');
    assert(!await consent.isChecked(),'Space clears consent');
    assert(await get('start').isEnabled()&&await get('test').isDisabled(),'Revoked consent requires labelled consent before recognition');
    await page.keyboard.press('Space');
    assert(await consent.isChecked(),'Space restores consent');
    assert(await get('start').isEnabled()&&await get('test').isEnabled(),'Restored consent enables controls');
    await get('start').click();assert.match(await get('start').textContent(),/聞き取り終了・実行|この内容で実行/);
    await get('start').click();await get('answer-panel').waitFor({state:'visible'});assert.equal(await get('result').inputValue(),'今日の天気を教えて');
    assert.match(await get('state').textContent(),/回答を取得/);
    assert.match(await get('start').textContent(),/続けて質問/);assert(await get('execute').isHidden());
    assert(await get('start').evaluate(n=>n.classList.contains('btn-success')&&n.classList.contains('voice-next-action')&&!n.classList.contains('btn-primary')&&!n.classList.contains('btn-outline-primary')),'green ready follow-up');
    assert(await get('start').evaluate(n=>n.closest('[data-voice-main-top]')!==null));
    await get('result').fill('明日の天気を教えて');
    assert(await get('main-top').isVisible()&&await get('main-bottom').count()===0);
    assert(await get('start').evaluate(n=>n.classList.contains('btn-outline-primary')&&!n.classList.contains('btn-success')),'editing restores secondary mic');
    
    assert.equal(await get('result').inputValue(),'明日の天気を教えて');
    await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
    await page.evaluate(()=>window.invalidateWeather=true);
    await page.waitForFunction(()=>document.querySelector('[data-voice-speak]').disabled);
    await page.evaluate(()=>window.invalidateWeather=false);
    await get('speak').click();assert.match(await page.evaluate(()=>window.utterance.text),/最高気温 18度/);
    await get('cancel').click();
    assert(await get('clear').isEnabled());await get('clear').click();assert.equal(await get('result').inputValue(),'');
    await get('start').click();await get('cancel').click();assert.equal(await get('result').inputValue(),'');
    await get('test').click();assert(await get('start').isDisabled());assert(await get('cancel').isEnabled());
    await get('cancel').click();
    await get('start').click();await modal.getByRole('button',{name:'閉じる'}).click();await waitModal('hidden');
    assert.equal(await page.evaluate(()=>voicePolls.size),0,'closing clears polling timer');
    assert.equal(await page.evaluate(()=>window.IGuguruVoiceAudio.state().state),'IDLE');
    await trigger.click();await waitModal('shown');
    assert(!(await get('consent').isChecked()));assert.equal(await get('result').inputValue(),'');
    await page.evaluate(()=>window.IGuguruVoiceEngine.start());
    await get('settings').locator('summary').click();
    await consentLabel.click();
    assert(await consent.isChecked(),'Consent can be granted again after reopening');
    await page.waitForFunction(()=>document.querySelector('[data-voice-start]').disabled);
    assert(await get('test').isDisabled(),'Other owner prevents synthesis despite consent');
    await modal.getByRole('button',{name:'閉じる'}).click();await waitModal('hidden');
    assert.equal(await page.evaluate(()=>window.IGuguruVoiceAudio.state().owner),'recognition');
    await page.evaluate(()=>window.IGuguruVoiceEngine.abort());
    await trigger.click();await waitModal('shown');
    await get('settings').locator('summary').click();await consentLabel.click();assert(await consent.isChecked());
    await get('local').selectOption('local');
    assert.equal(await get('selected').locator('option[value="remote"]').count(),0);
    await get('selected').selectOption('test');
    await get('volume').fill('75');await get('rate').fill('1.3');await get('pitch').fill('0.8');
    await get('remember').selectOption('yes');await get('save').click();
    assert.match(await get('settings-status').textContent(),/保存しました/);
    assert.equal((await savedVoiceSettings()).rememberConsent,true,'Explicit consent persisted before reload');
    await get('test').click();
    assert.deepEqual(await page.evaluate(()=>({voice:window.utterance.voice.voiceURI,volume:window.utterance.volume,rate:window.utterance.rate,pitch:window.utterance.pitch})),{voice:'test',volume:0.75,rate:1.3,pitch:0.8});
    assert(await get('save').isDisabled());
    await get('cancel').click();
    await modal.getByRole('button',{name:'閉じる'}).click();await waitModal('hidden');
    assert.equal((await savedVoiceSettings()).rememberConsent,true,'Closing the panel preserves explicitly remembered consent');
    await page.reload();
    assert.equal((await savedVoiceSettings()).rememberConsent,true,'Consent record survives reload');
    await trigger.click();await waitModal('shown');
    assert(await consent.isChecked(),'Explicitly remembered consent restored');
    await get('settings').locator('summary').click();
    assert.equal(await get('selected').inputValue(),'test');
    assert.equal(await get('volume').inputValue(),'75');
    assert.equal(await get('local').inputValue(),'local');
    // Local mode never starts without an available pack; installation is explicit.
    await get('recognition-mode').selectOption('local');await get('save').click();
    const previousRec=await page.evaluate(()=>window.rec===undefined);
    await page.evaluate(()=>window.localPack='downloadable');
    await get('start').click();
    await page.waitForFunction(()=>document.querySelector('[data-voice-pack-state]').textContent.includes('インストールが必要'));
    assert.equal(await page.evaluate(()=>window.rec===undefined),previousRec);
    assert(await get('pack-install').isEnabled());
    await get('pack-install').click();await page.waitForFunction(()=>document.querySelector('[data-voice-start]').textContent==='端末内音声入力を開始');
    assert.equal(await page.evaluate(()=>window.rec===undefined),previousRec);
    await get('start').click();assert(await page.evaluate(()=>window.rec.processLocally===true));
    await get('cancel').click();
    await page.evaluate(()=>{window.localPack='unavailable';window.previousRec=window.rec;});
    await get('pack-check').click();await page.waitForFunction(()=>document.querySelector('[data-voice-pack-state]').textContent.includes('利用できません'));
    assert.match(await get('start').textContent(),/端末内認識を確認/);
    assert(await page.evaluate(()=>window.rec===window.previousRec),'local-only unavailable never starts remote');
    await get('recognition-mode').selectOption('prefer');await get('save').click();
    await page.evaluate(()=>{window.localPack='unavailable';window.previousRec=window.rec;});
    await get('start').click();await page.waitForFunction(()=>document.querySelector('[data-voice-start]').textContent==='外部認識に同意して開始');
    assert(await page.evaluate(()=>window.rec===window.previousRec),'no implicit fallback');
    await get('start').click();assert(await page.evaluate(()=>window.rec!==window.previousRec&&!window.rec.processLocally));
    await get('cancel').click();
    assert.match(await get('start').textContent(),/端末内認識を確認/,'external fallback not remembered');
    assert(await page.evaluate(()=>window.localCalls.every(c=>c[1].processLocally===true&&c[1].langs.join(',')==='ja-JP')));
    await get('recognition-mode').selectOption('off');await get('save').click();assert(await get('start').isDisabled());
    await get('recognition-mode').selectOption('standard');await get('save').click();
    assert(await get('wake-test').isDisabled(),'trial never enables automation');
    // Opt-in automation, read-only, with explicit microphone gesture.
    await modal.locator('label[for="voiceAutoSubmit"]').click();await modal.locator('label[for="voiceAutoSpeak"]').click();await get('silence').selectOption('500');await get('auto-delay').selectOption('1000');await get('save').click();
    assert.equal((await savedVoiceSettings()).silenceMs,500);assert.equal((await savedVoiceSettings()).autoDelayMs,1000);
    // P5.0 uses a trusted gesture in place of a detector. Cover both layouts
    // once, with the existing browser doubles and no real microphone/network.
    if(theme===themes[0]){
        const trial=get('wake-test');
        const idle=()=>page.waitForFunction(()=>!document.querySelector('[data-voice-wake-test]').disabled);
        const greet=async()=>{
            await trial.click();
            await page.waitForFunction(()=>speechSynthesis.speaking&&window.utterance.text==='はい、何でしょうか？');
            assert(await trial.isDisabled());
            assert.equal(await page.evaluate(()=>IGuguruVoiceEngine.state().state),'IDLE');
        };
        const finishSpeech=()=>page.evaluate(()=>{speechSynthesis.speaking=false;window.utterance.onend();});
        const say=async transcript=>{
            await page.waitForFunction(()=>IGuguruVoiceEngine.state().state==='LISTENING');
            await page.evaluate(t=>{
                window.rec.onresult({results:[Object.assign([{transcript:t}],{isFinal:true})]});
                window.rec.onend();
            },transcript);
        };
        const reads=await page.evaluate(()=>weatherReads);
        await get('result').fill('未送信の内容');
        assert(await trial.isDisabled());
        await get('clear').click();
        await idle();
        // An existing turn must not queue another speech request for later.
        await page.evaluate(()=>new Promise(ready=>navigator.locks.request('iguguru.skynet.turn',()=>new Promise(done=>{
            window.freeTrialLock=done;ready();
        }))));
        await trial.click();
        await page.waitForFunction(()=>document.querySelector('[data-voice-state]').textContent.includes('別のタブ'));
        await page.evaluate(()=>window.freeTrialLock());
        await idle();
        await greet();
        await get('cancel').click();
        await idle();
        assert.equal(await page.evaluate(()=>IGuguruVoiceEngine.state().state),'IDLE');
        await greet();
        await finishSpeech();
        await page.evaluate(()=>{
            Object.defineProperty(document,'hidden',{configurable:true,value:true});
            document.dispatchEvent(new Event('visibilitychange'));
            delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));
        });
        await idle();
        await page.waitForTimeout(400);
        assert.equal(await page.evaluate(()=>IGuguruVoiceEngine.state().state),'IDLE','no late recognition after hiding');
        await greet();await finishSpeech();await say('キャンセル');await idle();
        await greet();await finishSpeech();
        await page.waitForFunction(()=>IGuguruVoiceEngine.state().state==='LISTENING');
        await page.evaluate(()=>window.jQuery(document).trigger('ajaxError',[{status:401},{url:'./api_v1.php'}]));
        await idle();
        assert(await page.evaluate(()=>window.lastAborted===window.rec&&IGuguruVoiceAudio.state().state==='IDLE'));
        await greet();await finishSpeech();await say('今日の天気を教えて');
        await get('countdown').waitFor({state:'visible'});
        await page.evaluate(()=>window.jQuery(document).trigger('ajaxError',[{status:403},{url:'./api_v1.php'}]));
        await idle();assert(await get('countdown').isHidden());
        assert.equal(await page.evaluate(()=>weatherReads),reads);
        await greet();await finishSpeech();await say('今日の天気を教えて');
        await get('countdown').waitFor({state:'visible'});
        assert.equal(await page.evaluate(()=>weatherReads),reads);
        await page.waitForFunction(()=>speechSynthesis.speaking);
        assert.match(await page.evaluate(()=>window.utterance.text),/最高気温 18度/);
        assert.equal(await page.evaluate(()=>weatherReads),reads+1);
        await finishSpeech();await idle();
        assert.equal(await page.evaluate(()=>IGuguruVoiceAudio.state().state),'IDLE');
        await get('clear').click();
        // P5.1 uses real cross-tab Web Locks and a deterministic microphone.
        const makeTab=async(isolated=false)=>{
            const tab=await context.newPage();
            tab.on('pageerror',e=>errors.push(e.message));
            await tab.addInitScript(()=>{
                window.tracks=[];
                Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async options=>{
                    if(options.audio!==true||options.video!==false)throw Error('unexpected constraints');
                    const track=Object.assign(new EventTarget(),{readyState:'live',stop(){this.readyState='ended';}});
                    tracks.push(track);
                    if(window.deferGrant)await new Promise(done=>{window.grant=done;});
                    return {getTracks:()=>[track],getAudioTracks:()=>[track]};
                }});
            });
            if(isolated)await tab.addInitScript(()=>Object.defineProperty(window,'localStorage',{value:sessionStorage}));
            await tab.goto('https://voice.test/?standby=1');
            await tab.locator('[data-voice-open]:visible').click();
            await tab.waitForFunction(()=>window.voicePanelPhase==='shown');
            await tab.locator('[data-voice-settings] summary').click();
            assert.equal(await tab.evaluate(()=>tracks.length),0);
            return tab;
        };
        const owner=await makeTab(),other=await makeTab();
        const control=name=>owner.locator('[data-voice-'+name+']');
        const listening=tab=>tab.waitForFunction(()=>IGuguruVoiceEngine.state().state==='LISTENING');
        const live=()=>owner.waitForFunction(()=>tracks.at(-1)?.readyState==='live');
        const released=()=>owner.evaluate(()=>tracks.every(t=>t.readyState==='ended'));
        await control('standby-start').click();
        await live();
        await other.locator('[data-voice-standby-start]').click();
        await other.waitForFunction(()=>document.querySelector('[data-voice-standby-status]').textContent.includes('別のタブ'));
        assert.equal(await other.evaluate(()=>tracks.length),0);
        await owner.evaluate(()=>{
            Object.defineProperty(document,'hidden',{configurable:true,value:true});
            document.dispatchEvent(new Event('visibilitychange'));
        });
        assert(!await released(),'background standby stays active');
        for(const tab of [owner,other]){
            await tab.locator('[data-voice-wake-diagnostics]').evaluate(el=>{el.checked=true;});
            await tab.locator('[data-voice-wake-recovery]').evaluate(el=>{el.checked=true;});
        }
        // The same dictation path is used by the GPT Widget.
        await other.evaluate(()=>IGuguruVoiceEngine.start({mode:'dictation'}));
        await listening(other);
        assert(!await other.evaluate(()=>!!rec.onaudiostart),'no cue on GPT dictation');
        assert.equal(await other.evaluate(()=>rec.maxAlternatives),1,'GPT dictation ignores diagnostics');
        assert(await released(),'release before dictation in another tab');
        await other.evaluate(()=>IGuguruVoiceEngine.abort());
        await live();
        await owner.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
        if(!await control('consent').isChecked())await owner.locator('label[for="voiceAssistantConsent"]').click();
        await control('start').click();await listening(owner);
        assert(!await owner.evaluate(()=>!!rec.onaudiostart),'no cue on ordinary recognition');
        assert.equal(await owner.evaluate(()=>rec.maxAlternatives),1,'ordinary command ignores diagnostics');
        assert(await released(),'release before ordinary recognition');
        await control('cancel').click();await live();
        await control('wake-test').click();
        await owner.waitForFunction(()=>speechSynthesis.speaking);
        assert(await released(),'release before greeting');
        await owner.evaluate(()=>{speechSynthesis.speaking=false;window.utterance.onend();});
        await listening(owner);
        assert.equal(await owner.evaluate(()=>rec.maxAlternatives),1,'button trial ignores diagnostics');
        assert(await released(),'standby stays paused through handoff');
        // A hidden tab drops stale answers, but the answered question isn't a draft.
        await owner.evaluate(()=>window.rec.stop());
        await owner.waitForFunction(()=>speechSynthesis.speaking);
        assert.match(await owner.evaluate(()=>window.utterance.text),/最高気温 18度/);
        assert(await control('wake-test').isDisabled());
        await owner.evaluate(()=>{speechSynthesis.speaking=false;window.utterance.onend();});
        await live();
        assert(await control('wake-test').isEnabled());
        const switchAwayAndBack=()=>owner.evaluate(()=>{
            Object.defineProperty(document,'hidden',{configurable:true,value:true});
            document.dispatchEvent(new Event('visibilitychange'));
            delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));
        });
        await switchAwayAndBack();
        assert.equal(await control('result').inputValue(),'今日の天気を教えて');
        assert(await control('answer-panel').isHidden());
        assert(await control('speak').isDisabled());
        assert(await control('wake-test').isEnabled(),'repeat after tab switch without clearing');
        const listenAgain=async()=>{
            await control('wake-test').click();
            await owner.waitForFunction(()=>speechSynthesis.speaking);
            await owner.evaluate(()=>{speechSynthesis.speaking=false;window.utterance.onend();});
            await listening(owner);
        };
        await listenAgain();
        await owner.evaluate(()=>window.rec.onend());
        await live();
        assert(await control('wake-test').isEnabled(),'silence must not turn the old question into a draft');
        await listenAgain();
        assert.equal(await owner.evaluate(()=>weatherReads),1,'no replay of the previous query');
        const finishQuestion=transcript=>owner.evaluate(text=>{
            window.rec.onresult({results:[Object.assign([{transcript:text}],{isFinal:true})]});
            window.rec.onend();
        },transcript);
        // A failed lookup and unparseable speech must both allow a fresh turn.
        await owner.evaluate(()=>{window.invalidateWeather=true;});
        await finishQuestion('今日の天気は');
        await control('answer-panel').waitFor({state:'visible'});
        assert.match(await control('answer').textContent(),/天気情報を取得できません/);
        assert(await control('speak').isDisabled());
        await live();
        assert(await control('wake-test').isEnabled(),'failed forecast must not require clearing');
        await switchAwayAndBack();
        assert.equal(await control('result').inputValue(),'今日の天気は');
        assert(await control('confirm').isVisible()&&await control('answer-panel').isHidden());
        assert(await control('wake-test').isEnabled(),'retry even when only the recognized text remains');
        await owner.evaluate(()=>{window.invalidateWeather=false;});
        await listenAgain();
        await finishQuestion('これは音声入力のテストです');
        await live();
        assert.equal(await control('state').getAttribute('data-voice-tone'),'parse-error');
        assert(await control('wake-test').isEnabled(),'unparsed speech must not require clearing');
        await listenAgain();
        assert.equal(await owner.evaluate(()=>weatherReads),2,'retry only listens for a new question');
        await finishQuestion('今日の天気は？');
        await owner.waitForFunction(()=>speechSynthesis.speaking);
        assert.match(await owner.evaluate(()=>window.utterance.text),/最高気温 18度/);
        await owner.evaluate(()=>{speechSynthesis.speaking=false;window.utterance.onend();});
        await live();
        assert.equal(await owner.evaluate(()=>weatherReads),3);
        // Allow time to scroll from the settings to the stop button on CI,
        // just as in the manual countdown checks below.
        await owner.bringToFront();
        await control('auto-delay').selectOption('10000');await control('save').click();
        await listenAgain();
        await finishQuestion('今日の天気');
        await control('countdown').waitFor({state:'visible'});
        await control('countdown-stop').click();
        await live();
        assert(await control('countdown').isHidden());
        assert.equal(await owner.evaluate(()=>weatherReads),3,'paused forecast was not executed');
        assert(await control('wake-test').isDisabled(),'protect a manually paused command');
        await control('cancel').click();await live();
        await control('auto-delay').selectOption('1000');await control('save').click();
        await listenAgain();
        await finishQuestion('天気を更新して');
        await live();
        assert(await control('wake-test').isDisabled(),'a manual action still requires review');
        await control('clear').click();
        await control('result').fill('未送信の入力');
        await control('result').fill('今日の天気を教えて');
        assert(await control('wake-test').isDisabled(),'protect edits even when identical to the last question');
        await control('clear').click();
        assert(await control('wake-test').isEnabled());
        await owner.locator('#voiceAssistantModal').getByRole('button',{name:'閉じる'}).click();
        await control('standby-quick').click();
        assert(await released(),'visible stop outside the modal');
        await owner.locator('[data-voice-open]:visible').click();
        await owner.waitForFunction(()=>window.voicePanelPhase==='shown');
        if(!await control('standby-start').isVisible())await control('settings').locator('summary').click();
        await owner.evaluate(()=>{window.deferGrant=true;});
        await control('standby-start').click();
        await owner.waitForFunction(()=>!!window.grant);
        await control('standby-stop').click();
        await owner.evaluate(()=>{window.grant();window.deferGrant=false;});
        assert(await released(),'late microphone grant is discarded');
        await control('standby-start').click();await live();
        await owner.evaluate(()=>tracks.at(-1).dispatchEvent(new Event('ended')));
        assert(await released(),'loss of microphone stops standby');
        await control('standby-start').click();await live();
        await other.evaluate(()=>jQuery(document).trigger('ajaxError',[{status:401},{url:'./api_v1.php'}]));
        await control('standby-stop').waitFor({state:'hidden'});
        assert(await released(),'cross-tab auth failure');
        await owner.close();await other.close();
        // Simulate just the audio boundary. The worker's real classifier is
        // covered by verifyWakeWorker. Use a fresh tab-local preference store.
        const simulateDetector=tab=>tab.evaluate(()=>{
            window.cues=0;
            window.delays=[];
            const schedule=window.setTimeout.bind(window);
            window.setTimeout=(fn,ms,...args)=>{delays.push(ms);return schedule(fn,ms,...args);};
            window.AudioContext=class{
                sampleRate=48000;
                state='running';currentTime=1;
                createOscillator(){
                    return {frequency:{},connect:n=>n,start(){window.cues++;},stop(){},disconnect(){}};
                }
                createGain(){
                    return {gain:{setValueAtTime(){},linearRampToValueAtTime(){}},connect(){},disconnect(){}};
                }
                audioWorklet={addModule:async()=>{}};
                async resume(){}
                async close(){}
                createMediaStreamSource(){return {connect:n=>n,disconnect(){}};}
            };
            window.AudioWorkletNode=class{port={postMessage(){}};connect(){} disconnect(){}};
            window.Worker=class{
                postMessage(m){
                    if(m.kind==='init'){
                        window.requestedSpeed=m.speedCorrection;
                        const ready={kind:'ready'};
                        if(!window.oldWorker)ready.speedCorrection=m.speedCorrection;
                        queueMicrotask(()=>this.onmessage({data:ready}));
                    }
                    if(m.kind==='attach')window.hit=()=>this.onmessage({data:{kind:'hit',id:m.id,at:performance.timeOrigin+performance.now()}});
                }
                terminate(){}
            };
        });
        const handsFree=await makeTab(true);
        const hf=name=>handsFree.locator('[data-voice-'+name+']');
        await simulateDetector(handsFree);
        await hf('skynet').locator('summary').click();
        const speed=hf('standby-speed');
        assert(await speed.isEnabled()&&!await speed.isChecked());
        const cue=hf('wake-cue'),timing=hf('wake-timing');
        const diagnostics=hf('wake-diagnostics'),candidates=hf('wake-candidates');
        const recovery=hf('wake-recovery'),choice=hf('wake-choice');
        assert(!await recovery.isChecked()&&await choice.isHidden());
        assert(!await diagnostics.isChecked()&&await candidates.isHidden());
        assert(await cue.isChecked());
        assert(await timing.isHidden());
        assert(await hf('standby-arm').isDisabled());
        await hf('standby-profile').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from('{}')});
        await hf('standby-arm').click();
        await handsFree.waitForFunction(()=>!!window.hit);
        assert.equal(await handsFree.evaluate(()=>window.requestedSpeed),false);
        await handsFree.locator('#voiceAssistantModal .btn-close').click();
        await handsFree.waitForFunction(()=>voicePanelPhase==='hidden');
        await handsFree.evaluate(()=>window.hit());
        await handsFree.waitForFunction(()=>speechSynthesis.speaking);
        assert(!await hf('consent').isChecked());
        assert(!await hf('auto-submit').isChecked());
        assert(!await hf('auto-speak').isChecked());
        await handsFree.evaluate(()=>{delays.length=0;speechSynthesis.speaking=false;window.utterance.onend();});
        await listening(handsFree);
        assert(await handsFree.evaluate(()=>delays.includes(100)&&!delays.includes(300)),'foreground quiet interval');
        assert.equal(await handsFree.evaluate(()=>rec.maxAlternatives),1,'detector defaults to one candidate');
        assert.equal(await handsFree.evaluate(()=>cues),0,'service start alone is not capture');
        assert.match(await timing.textContent(),/音声取得の通知なし/);
        await handsFree.evaluate(()=>{rec.onaudiostart();rec.onaudiostart();});
        assert.equal(await handsFree.evaluate(()=>cues),1);
        assert.match(await timing.textContent(),/このタブ・返事終了から受付開始まで \d+ ms（待機 \d+ ms、起動 \d+ ms）/);
        await hf('standby-stop').click();
        await handsFree.waitForFunction(()=>IGuguruVoiceAudio.state().state==='IDLE');
        assert.equal(await hf('standby-profile').evaluate(el=>el.files.length),0);
        assert.equal(await handsFree.evaluate(()=>localStorage.getItem('iguguru.voice.settings.v1.2')),null);
        // Hidden calls require the separate, non-persistent checkbox. A
        // normal recognition/dictation call cannot borrow that permission.
        const hiddenHit=()=>handsFree.evaluate(()=>{
            Object.defineProperty(document,'hidden',{configurable:true,value:true});
            document.dispatchEvent(new Event('visibilitychange'));
            window.hit();
        });
        const showAgain=()=>handsFree.evaluate(()=>{
            delete document.hidden;
            document.dispatchEvent(new Event('visibilitychange'));
        });
        const opt=hf('standby-background');
        await handsFree.waitForFunction(()=>voicePanelPhase==='shown');
        await hf('skynet').locator('summary').click();
        assert(!await opt.isChecked());
        const loadProfile=async()=>{
            await handsFree.evaluate(()=>{window.hit=null;});
            await hf('standby-profile').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from('{}')});
            await hf('standby-arm').click();
            await handsFree.waitForFunction(()=>!!window.hit);
        };
        // An old worker cannot acknowledge the opt-in. Reject it before opening the mic.
        const previousTracks=await handsFree.evaluate(()=>{window.oldWorker=true;return tracks.length;});
        await speed.check();
        await hf('standby-profile').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from('{}')});
        await hf('standby-arm').click();
        await handsFree.waitForFunction(()=>document.querySelector('[data-voice-standby-status]').textContent.includes('更新ファイル'));
        assert.equal(await handsFree.evaluate(()=>{window.oldWorker=false;return tracks.length;}),previousTracks);
        assert(await speed.isChecked(),'worker rejection keeps the preference without starting capture');
        await loadProfile();
        assert.equal(await handsFree.evaluate(()=>window.requestedSpeed),true);
        assert.match(await hf('standby-status').textContent(),/速度補正オン/);
        await hiddenHit();
        assert.equal(await handsFree.evaluate(()=>speechSynthesis.speaking),false);
        await showAgain();
        await hf('standby-stop').click();
        assert(await speed.isChecked());
        await opt.check();
        await diagnostics.check();
        await loadProfile();
        await handsFree.locator('#voiceAssistantModal .btn-close').click();
        await handsFree.waitForFunction(()=>voicePanelPhase==='hidden');
        const hiddenQuestion=async()=>{
            await hiddenHit();
            await handsFree.waitForFunction(()=>speechSynthesis.speaking);
            assert.equal(await handsFree.evaluate(()=>voicePanelPhase),'hidden');
            assert.equal(await handsFree.evaluate(()=>tracks.at(-1).readyState),'ended');
            await handsFree.evaluate(()=>{delays.length=0;speechSynthesis.speaking=false;window.utterance.onend();});
            await listening(handsFree);
            assert(await handsFree.evaluate(()=>delays.includes(100)&&!delays.includes(300)),'hidden quiet interval');
        };
        await hiddenQuestion();
        assert.equal(await handsFree.evaluate(()=>rec.maxAlternatives),3);
        await handsFree.evaluate(()=>rec.onaudiostart());
        assert.equal(await handsFree.evaluate(()=>cues),2,'hidden question also signals readiness');
        assert.match(await timing.textContent(),/別タブ・返事終了から受付開始まで/);
        await handsFree.evaluate(()=>rec.stop());
        await handsFree.waitForFunction(()=>speechSynthesis.speaking,null,{timeout:8500});
        assert.match(await handsFree.evaluate(()=>utterance.text),/最高気温 18度/);
        await handsFree.evaluate(()=>{speechSynthesis.speaking=false;utterance.onend();});
        const resumed=()=>handsFree.waitForFunction(()=>tracks.at(-1).readyState==='live');
        await resumed();
        assert.equal(await hf('result').inputValue(),'');
        assert.equal(await handsFree.evaluate(()=>IGuguruVoiceEngine.start({mode:'dictation'}).code),'page-hidden');
        assert.equal(await handsFree.evaluate(()=>IGuguruVoiceSynthesis.speak('test',{standbySignal:new AbortController().signal}).code),'page-hidden');
        const beforeCancel=await handsFree.evaluate(()=>weatherReads);
        await hiddenQuestion();
        await handsFree.evaluate(()=>{
            rec.onresult({results:[Object.assign([{transcript:'キャンセル'},{transcript:'今日の天気は？',confidence:1}],{isFinal:true})]});
            rec.onend();
        });
        await resumed();
        assert.equal(await handsFree.evaluate(()=>weatherReads),beforeCancel,'first choice cancels even with a valid alternative');
        assert.equal((await candidates.textContent()).trim(),'','no diagnostics for a cancelled question');
        // Run the real foreground and background detector paths. Only the
        // native recognition events and remote data are simulated.
        const skynetAnswer=async (transcript,others=[])=>{
            await handsFree.evaluate(rows=>{
                rec.onresult({results:[Object.assign(rows,{isFinal:true})]});
                rec.onend();
            },[{transcript},...others]);
            await handsFree.waitForFunction(()=>speechSynthesis.speaking,null,{timeout:8500});
            const speech=await handsFree.evaluate(()=>utterance.text);
            await handsFree.evaluate(()=>{speechSynthesis.speaking=false;utterance.onend();});
            await resumed();
            return speech;
        };
        const hiroden=[{transcript:'広電 動いてる',confidence:0}];
        await hiddenQuestion();
        assert.match(await skynetAnswer('広電 覚えてる',hiroden),/理解できません/,'diagnostics alone cannot select another candidate');
        assert.equal(await handsFree.evaluate(()=>trafficReads),0);
        assert.equal(await choice.textContent(),'');
        await hiddenQuestion();
        assert.match(await skynetAnswer('JRは何分遅れてる？'),/山陽本線.*遅延.*何分の遅れかは確認できません/);
        assert.match(await candidates.textContent(),/別タブ・1件.*信頼度 未提供/s);
        await hiddenQuestion();
        assert.equal((await candidates.textContent()).trim(),'','no previous transcript during next question');
        assert.match(await skynetAnswer('天気を更新して'),/照会だけ/);
        await hiddenQuestion();
        const extras=[{transcript:'天気を更新して',confidence:0.99},{transcript:'<img src=x>',confidence:0}];
        assert.match(await skynetAnswer('明日予定入ってないですか？',extras),/予定のウィジェットがありません/);
        assert.equal(await hf('result').inputValue(),'');
        assert.equal(await handsFree.evaluate(()=>widgetRefreshes.length),0);
        await showAgain();
        await handsFree.locator('[data-voice-open]:visible').click();
        await handsFree.waitForFunction(()=>voicePanelPhase==='shown');
        await candidates.locator('summary').click();
        assert.match(await candidates.textContent(),/別タブ・3件.*第1候補.*明日予定.*第2候補.*99%.*天気を更新して.*第3候補.* 0%.*<img src=x>/s);
        assert.equal(await candidates.locator('img,button,input,a').count(),0,'diagnostic text is inert');
        assert(!await handsFree.evaluate(()=>[localStorage,sessionStorage].some(x=>JSON.stringify(x).includes('<img src=x>'))));
        assert(await diagnostics.isChecked());
        await hf('skynet').locator('summary').click();
        await recovery.check();
        await cue.uncheck();
        assert.equal(await handsFree.evaluate(()=>localStorage.getItem('iguguru.skynet.cue.v1.2')),'off');
        assert.equal(await handsFree.evaluate(()=>localStorage.getItem('iguguru.voice.settings.v1.2')),null);
        await handsFree.locator('#voiceAssistantModal .btn-close').click();
        await handsFree.waitForFunction(()=>voicePanelPhase==='hidden');
        assert.equal((await candidates.textContent()).trim(),'','closing the panel clears private text');
        const beforeRecovery=await handsFree.evaluate(()=>trafficReads);
        await hiddenQuestion();
        assert.match(await skynetAnswer('JR 覚えてる',[{transcript:'JR 泳いでる'},{transcript:'JR 動いてる',confidence:0}]),/山陽本線.*遅延/);
        assert.match(await choice.textContent(),/別タブ・第3候補/);
        assert.equal(await hf('result').inputValue(),'','background never overwrites the draft');
        assert.equal(await handsFree.evaluate(()=>trafficReads),beforeRecovery+1);
        await hiddenQuestion();
        assert.match(await skynetAnswer('JR 覚えてる',[{transcript:'JR 動いてる'},{transcript:'JR 遅れてる'}]),/理解できません/);
        assert.equal(await handsFree.evaluate(()=>trafficReads),beforeRecovery+1,'ambiguous metrics never trigger a lookup');
        assert.equal(await choice.textContent(),'');
        await showAgain();
        const foregroundListen=async()=>{
            await handsFree.evaluate(()=>window.hit());
            await handsFree.waitForFunction(()=>speechSynthesis.speaking);
            await handsFree.evaluate(()=>{speechSynthesis.speaking=false;utterance.onend();});
            await listening(handsFree);
            assert.equal(await handsFree.evaluate(()=>rec.maxAlternatives),3);
        };
        const foregroundQuestion=async (text,others)=>{
            await foregroundListen();
            return skynetAnswer(text,others);
        };
        // Only JR is registered here. A lookup failure must not be retried against another service.
        assert.match(await foregroundQuestion('広電 覚えてる',hiroden),/指定した路線は登録されていません/);
        assert.equal(await hf('result').inputValue(),'広電 動いてる');
        assert.match(await choice.textContent(),/このタブ・第2候補/);
        assert.match(await candidates.textContent(),/第1候補.*広電 覚えてる.*第2候補.* 0%.*広電 動いてる/s);
        assert.equal(await handsFree.evaluate(()=>trafficReads),beforeRecovery+2);
        const high=await foregroundQuestion('明日の最高気温は何度？',[{transcript:'キャンセル',confidence:1}]);
        assert.equal(await choice.textContent(),'');
        assert.equal(await hf('result').inputValue(),'明日の最高気温は何度？');
        assert.match(await candidates.textContent(),/このタブ・2件.*第2候補.*100%.*キャンセル/s);
        assert.match(high,/明日.*最高気温.*18度/);
        assert.doesNotMatch(high,/最低気温/);
        await handsFree.evaluate(()=>{window.invalidateWeather=true;});
        assert.match(await foregroundQuestion('今日の天気は？'),/天気を取得できませんでした/);
        assert(await hf('speak').isDisabled(),'failure never becomes a replayable answer');
        const counts=()=>handsFree.evaluate(()=>[weatherReads,trafficReads,widgetRefreshes.length]);
        const initialCounts=await counts();
        assert.match(await foregroundQuestion('天気を更新しないで',[{transcript:'今日の天気は？',confidence:1}]),/操作は行っていません/);
        assert.match(await foregroundQuestion('JR 覚えてる',[{transcript:'JR 動いてる'},{transcript:'天気を更新して'}]),/理解できません/);
        assert.equal(await hf('result').inputValue(),'JR 覚えてる');
        assert.deepEqual(await counts(),initialCounts);
        assert(!await hf('consent').isChecked());
        if(!await diagnostics.isVisible())await hf('skynet').locator('summary').click();
        await diagnostics.uncheck();
        assert(await candidates.isHidden()&&!(await candidates.textContent()).trim());
        assert.match(await foregroundQuestion('JR 覚えてる',[{transcript:'JR 動いてる'}]),/山陽本線.*遅延/);
        assert.match(await choice.textContent(),/第2候補/);
        assert(await candidates.isHidden()&&!(await candidates.textContent()).trim(),'recovery alone does not reveal alternatives');
        const beforePause=await counts();
        await foregroundListen();
        await handsFree.evaluate(()=>{
            rec.onresult({results:[Object.assign([{transcript:'JR 覚えてる'},{transcript:'JR 動いてる'}],{isFinal:true})]});
            rec.onend();
            const toggle=document.querySelector('[data-voice-wake-recovery]');
            if(document.querySelector('[data-voice-countdown]').hidden)throw Error('recovery bypassed the review delay');
            toggle.click();
        });
        assert(!await recovery.isChecked()&&await hf('countdown').isHidden(),'opting out cancels a recovered countdown');
        await resumed();
        assert.deepEqual(await counts(),beforePause);
        assert.equal(await choice.textContent(),'');
        await handsFree.locator('#voiceAssistantModal .btn-close').click();
        await handsFree.waitForFunction(()=>voicePanelPhase==='hidden');
        await hiddenQuestion();
        assert.equal(await handsFree.evaluate(()=>rec.maxAlternatives),1,'disabling restores the original setting');
        await handsFree.evaluate(()=>rec.onaudiostart());
        assert.equal(await handsFree.evaluate(()=>cues),2,'muted without stopping standby');
        assert.match(await timing.textContent(),/受付音オフ/);
        await showAgain();
        await diagnostics.evaluate(el=>{el.checked=true;});
        await recovery.evaluate(el=>{el.checked=true;});
        await hf('standby-quick').click();
        await handsFree.waitForFunction(()=>IGuguruVoiceAudio.state().state==='IDLE');
        assert(await opt.isChecked());
        assert(await speed.isChecked());
        assert(!await diagnostics.isChecked());
        assert(!await recovery.isChecked());
        assert.equal(await handsFree.evaluate(()=>tracks.at(-1).readyState),'ended');
        await handsFree.close();
        if(width===320){
            // A trial has a wake turn even when no standby session owns the mic.
            const trialTab=await makeTab();
            if(!await trialTab.locator('[data-voice-consent]').isChecked())await trialTab.locator('label[for="voiceAssistantConsent"]').click();
            await trialTab.locator('[data-voice-wake-test]').click();
            await trialTab.waitForFunction(()=>speechSynthesis.speaking);
            await logoutFrom(context,'stock',errors);
            await trialTab.waitForFunction(()=>!speechSynthesis.speaking&&IGuguruVoiceAudio.state().state==='IDLE');
            assert(await trialTab.locator('[data-voice-wake-test]').isDisabled());
            await trialTab.close();
            // A logout notification must never cancel a different microphone owner.
            for(const mode of ['command','dictation']){
                const tab=await makeTab(true);
                await tab.evaluate(mode=>IGuguruVoiceEngine.start({mode,continuous:false}),mode);
                await listening(tab);
                await logoutFrom(context,'settings',errors);
                await tab.waitForFunction(()=>IGuguruVoiceStandby.loggedOut);
                assert.equal(await tab.evaluate(()=>IGuguruVoiceEngine.state().state),'LISTENING',mode);
                await tab.evaluate(()=>IGuguruVoiceEngine.abort());
                await tab.close();
            }
            for(const [from,hidden,phase] of [
                ['index',false,'greeting'],['file-library',false,'question'],['remote-files',true,'question'],
                ['remote-editor',false,'answer'],['rss-management',true,'answer']
            ]){
                const tab=await makeTab(true);
                await simulateDetector(tab);
                await tab.locator('[data-voice-skynet] summary').click();
                if(hidden)await tab.locator('[data-voice-standby-background]').check();
                await tab.locator('[data-voice-standby-profile]').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from('{}')});
                await tab.locator('[data-voice-standby-arm]').click();
                await tab.waitForFunction(()=>!!window.hit);
                await tab.evaluate(background=>{
                    if(background){
                        Object.defineProperty(document,'hidden',{configurable:true,value:true});
                        document.dispatchEvent(new Event('visibilitychange'));
                    }
                    window.hit();
                },hidden);
                await tab.waitForFunction(()=>speechSynthesis.speaking);
                if(phase!=='greeting'){
                    await tab.evaluate(()=>{speechSynthesis.speaking=false;utterance.onend();});
                    await listening(tab);
                }
                if(phase==='answer'){
                    await tab.evaluate(()=>rec.stop());
                    await tab.waitForFunction(()=>speechSynthesis.speaking&&utterance.text.includes('最高気温'));
                }
                await logoutFrom(context,from,errors);
                await tab.waitForFunction(()=>IGuguruVoiceStandby.loggedOut&&!speechSynthesis.speaking&&IGuguruVoiceAudio.state().state==='IDLE');
                if(phase==='question')assert(await tab.evaluate(()=>lastAborted===rec),from+' aborts recognition');
                await tab.evaluate(()=>hit());
                assert(await tab.evaluate(()=>!speechSynthesis.speaking&&tracks.every(t=>t.readyState==='ended')));
                assert(await tab.locator('[data-voice-standby-arm]').isDisabled());
                await tab.close();
            }
            console.log('PASS: Skynet logout from all seven drawers during standby, trial, greeting, recognition and answer');
        }
    }
    const beforeAuto=await page.evaluate(()=>window.weatherReads||0);
    await get('start').click();
    await page.evaluate(()=>{window.rec.onspeechstart();window.rec.onresult({results:[Object.assign([{transcript:'今日の天気を教えて'}],{isFinal:true})]});window.rec.onspeechend();});
    await get('countdown').waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>weatherReads),beforeAuto,'no read before review delay');
    assert.match(await get('state').textContent(),/自動実行待ち/);
    assert(await get('countdown-bar').evaluate(n=>parseFloat(n.style.width)>0));
    await get('answer-panel').waitFor({state:'visible'});
    assert(await get('countdown').isHidden());
    await page.waitForFunction(()=>window.speechSynthesis.speaking);
    assert.equal(await page.evaluate(()=>weatherReads),beforeAuto+1,'one auto read');
    assert(await page.evaluate(()=>window.utterance.text.length>0));
    await get('cancel').click();
    // Text submission remains manual and must not trigger auto-speech.
    await page.evaluate(()=>window.previousUtterance=window.utterance);
    await get('result').fill('今日の天気を教えて');
    assert.equal(await page.evaluate(()=>weatherReads),beforeAuto+1);
    await get('execute').click();await get('answer-panel').waitFor({state:'visible'});
    assert(await page.evaluate(()=>window.previousUtterance===window.utterance&&!window.speechSynthesis.speaking));
    // An unsupported spoken follow-up must visibly fail, not wait or auto-run.
    const rejectedBefore=await page.evaluate(()=>[weatherReads,trafficReads,disasterReads,widgetRefreshes.length]);
    await get('start').click();
    await page.evaluate(()=>{window.rec.onresult({results:[Object.assign([{transcript:'明日はどうですか'}],{isFinal:true})]});window.rec.onend();});
    assert.equal(await get('result').inputValue(),'明日はどうですか');
    assert.match(await get('state').textContent(),/解析できませんでした。実行待ちではありません。/);
    assert.equal(await get('state').getAttribute('data-voice-tone'),'parse-error');
    assert.equal(await get('preview-title').textContent(),'解析結果（実行不可）');
    assert.match(await get('analysis').textContent(),/対応していない命令/);
    assert(await get('start').isEnabled());assert.match(await get('start').textContent(),/音声入力を開始/);
    assert(await get('countdown').isHidden()&&await get('execute').isHidden()&&await get('execute').isDisabled()&&await get('answer-panel').isHidden());
    await assertRenderedVoiceStyle(parseWarningStyle,'spoken parse warning uses production CSS');
    assert.deepEqual(await page.evaluate(()=>[weatherReads,trafficReads,disasterReads,widgetRefreshes.length]),rejectedBefore);
    await get('clear').click();
    assert.notEqual(await get('state').getAttribute('data-voice-tone'),'parse-error');
    assert(await get('preview').isHidden());
    const beforeMutation=await page.evaluate(()=>widgetRefreshes.length);
    await get('start').click();
    await page.evaluate(()=>{window.rec.onresult({results:[Object.assign([{transcript:'天気を更新して'}],{isFinal:true})]});window.rec.onend();});
    assert(await get('execute').isEnabled());assert.equal(await page.evaluate(()=>widgetRefreshes.length),beforeMutation);
    assert.match(await get('state').textContent(),/自動実行の対象外/);
    await get('start').click();
    await page.evaluate(()=>{window.rec.onresult({results:[Object.assign([{transcript:'タブ2を開いて'}],{isFinal:true})]});window.rec.onend();});
    assert(await get('execute').isEnabled());assert.equal(new URL(page.url()).search,'');
    await get('start').click();
    await page.evaluate(()=>{window.rec.onresult({results:[Object.assign([{transcript:'天気',isFinal:true}],{isFinal:true}),Object.assign([{transcript:'と'}],{isFinal:false})]});window.rec.onend();});
    assert.match(await get('start').textContent(),/聞き取り終了・実行|この内容で実行/);assert.equal(await page.evaluate(()=>weatherReads),beforeAuto+2);
    await get('cancel').click();
    // Review cancellation and single-flight execution (long delay to avoid test timing races).
    await get('auto-delay').selectOption('10000');await get('save').click();
    const manualBase=await page.evaluate(()=>weatherReads);
    const recognized=async()=>{
        await get('start').click();
        await page.evaluate(()=>{window.rec.onresult({results:[Object.assign([{transcript:'今日の天気を教えて'}],{isFinal:true})]});window.rec.onend();});
        await get('countdown').waitFor({state:'visible'});
    };
    await recognized();await get('countdown-stop').click();assert(await get('countdown').isHidden());
    assert.match(await get('start').textContent(),/この内容で実行/);
    assert.equal(await page.evaluate(()=>weatherReads),manualBase);
    await get('start').click();await get('answer-panel').waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>weatherReads),manualBase+1);await get('cancel').click();
    await recognized();await get('result').click();assert(await get('countdown').isHidden());
    await get('result').fill('明日の天気');assert(await get('execute').isVisible());
    assert.equal(await page.evaluate(()=>weatherReads),manualBase+1);
    await recognized();await get('cancel').click();assert(await get('countdown').isHidden());assert.equal(await get('result').inputValue(),'');
    await recognized();await page.evaluate(()=>{const card=document.querySelector('[data-dashboard-widget-id="17"]');window.countdownCard=card;card.remove();});
    await get('countdown').waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>weatherReads),manualBase+1);
    await page.evaluate(()=>document.querySelector('#main-content').appendChild(window.countdownCard));
    await get('cancel').click();
    await recognized();await get('start').click();await get('answer-panel').waitFor({state:'visible'});
    assert(await get('countdown').isHidden());assert.equal(await page.evaluate(()=>weatherReads),manualBase+2);await get('cancel').click();
    // Isolate the next scenario from the completed answer and dialogue above.
    await get('clear').click();
    assert(await get('answer-panel').isHidden(),'D14 answer cleared before D10 local recognition');
    assert.equal(await get('result').inputValue(),'');
    assert(await get('context').isHidden());
    assert(await get('countdown').isHidden());
    await get('auto-delay').selectOption('1000');await get('save').click();
    // D10: combine local STT, automatic execution, dialogue and TTS consent.
    await get('recognition-mode').selectOption('local');await get('save').click();
    await page.evaluate(()=>{window.localPack='available';window.previousUtterance=window.utterance;});
    if(await consent.isChecked())await consentLabel.click();
    assert(!await consent.isChecked());
    assert(await get('wake-test').isDisabled(),'no greeting without consent');
    await get('start').click();await page.waitForFunction(()=>document.querySelector('[data-voice-start]').textContent==='端末内音声入力を開始');
    const beforeLocal=await page.evaluate(()=>weatherReads);
    await get('start').click();
    await page.evaluate(()=>{if(!window.rec.processLocally)throw Error('not local');window.rec.onresult({results:[Object.assign([{transcript:'明日の天気は？'}],{isFinal:true})]});window.rec.onend();});
    await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('context').textContent(),/明日/);
    assert.equal(await page.evaluate(()=>weatherReads),beforeLocal+1);
    assert(await page.evaluate(()=>window.utterance===window.previousUtterance&&!window.speechSynthesis.speaking),'local STT does not grant TTS consent');
    assert.match(await get('start').textContent(),/端末内で続けて質問/);
    assert(await get('start').evaluate(n=>n.classList.contains('btn-success')&&n.closest('[data-voice-main-top]')!==null),'local follow-up stays in fixed position');
    // Grant speech consent explicitly. The local pack check was invalidated by
    // revocation before the first query; it remains ready for the second.
    await consentLabel.click();
    assert(await consent.isChecked());
    await get('start').click();
    await page.evaluate(()=>{if(!window.rec.processLocally)throw Error('not local');window.rec.onresult({results:[Object.assign([{transcript:'傘は必要？'}],{isFinal:true})]});window.rec.onend();});
    await get('answer-panel').waitFor({state:'visible'});
    assert.match(await get('analysis').textContent(),/明日の傘/);
    await page.waitForFunction(()=>window.speechSynthesis.speaking);
    assert.equal(await page.evaluate(()=>weatherReads),beforeLocal+2);
    await get('cancel').click();
    await get('recognition-mode').selectOption('standard');await get('save').click();
    await modal.locator('label[for="voiceAutoSubmit"]').click();await modal.locator('label[for="voiceAutoSpeak"]').click();await get('save').click();
    await get('enabled').selectOption('off');await get('save').click();
    assert(await get('start').isDisabled()&&await get('test').isDisabled());
    await get('result').fill('音声無効でも文字入力');
    
    assert.equal(await get('result').inputValue(),'音声無効でも文字入力');
    await get('clear').click();
    await get('reset').click();
    assert(!await consent.isChecked());
    assert.equal(await get('enabled').inputValue(),'on');
    assert.equal(await get('volume').inputValue(),'100');
    assert(await get('start').isEnabled()&&await get('test').isDisabled());
    await modal.getByRole('button',{name:'閉じる'}).click();await waitModal('hidden');
    // Actual editable focus outside the panel must not be interrupted.
    await page.evaluate(()=>{const n=document.createElement('input');n.id='outside-editor';document.body.appendChild(n);n.focus();});
    await page.keyboard.press('Alt+Shift+V');assert(!await modal.isVisible());
    await page.locator('#outside-editor').evaluate(n=>n.remove());
    await page.keyboard.press('Alt+Shift+V');await waitModal('shown');
    assert.equal(await get('result').inputValue(),'');assert(!await get('preview').isVisible());
    await modal.getByRole('button',{name:'閉じる'}).click();await waitModal('hidden');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    // Deterministic persisted page lifecycle: an open Modal can survive pagehide.
    // This exercises the restore handler, not the browser's actual cache eligibility.
    await trigger.click();await waitModal('shown');
    await get('settings').locator('summary').click();await consentLabel.click();assert(await consent.isChecked(),'Consent granted before persisted pagehide');
    await get('result').fill('明日の天気を教えて');
    assert(await get('preview').isVisible());
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
    assert(await modal.isVisible(),'Fixture retains open Modal after pagehide');
    assert.equal(await page.evaluate(()=>voicePolls.size),0,'pagehide clears polling');
    assert.equal(await get('result').inputValue(),'','pagehide clears command');
    assert(!await get('preview').isVisible(),'pagehide clears confirmation');
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await waitModal('hidden');
    assert.equal(await page.evaluate(()=>voicePolls.size),0,'restore must not restart polling');
    assert.equal(await page.evaluate(()=>window.IGuguruVoiceAudio.state().state),'IDLE');
    await trigger.click();await waitModal('shown');
    assert.equal(await get('result').inputValue(),'');
    assert(!await get('consent').isChecked(),'Unremembered consent is not restored');
    assert(await get('start').isEnabled()&&await get('test').isDisabled());
    await modal.getByRole('button',{name:'閉じる'}).click();await waitModal('hidden');
    // Use the real shared swipe navigator and a real browser navigation.
    await trigger.click();await waitModal('shown');
    await get('result').fill('タブ3を開いて');
    page.once('dialog',async dialog=>{assert.match(dialog.message(),/タブ 3/);await dialog.accept();});
    await Promise.all([page.waitForURL('**/?tab=2'),get('execute').click()]);
    await page.waitForFunction(()=>document.querySelector('#main-content')?.dataset.dashboardCurrentTab==='2');
    assert(!await modal.isVisible());
    assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
    console.log('PASS: voice panel '+theme+' '+width+'px');
   }catch(error){
    failures.push(theme+' '+width+'px: '+(error.stack||error.message||String(error)));
    console.error('FAIL: '+failures.at(-1));
   }finally{await context.close();}
  }
  assert.equal(failures.length,0,failures.join('\n'));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
