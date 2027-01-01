'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const source=['voice-input.js','voice-parser.js','voice-traffic.js'].map(n=>fs.readFileSync(path.join(__dirname,'../public/js',n),'utf8')).join('\n');
async function tests(load){
    let count=0;const check=(v,msg)=>{if(!v)throw Error(msg);count++;};
    const now=1796374102,wall=now*1000,mono=1000,w={performance:{now:()=>mono}};load(w);const api=w.IGuguruVoiceTraffic;
    const id=(provider_id,route_id)=>({provider_id,agency_id:provider_id,route_id});
    const rail={...id('jr_west','sanyo_hiroshima'),provider_name:'JR西日本',route_name:'山陽本線（広島地区）',data_status:'fresh',status:'delayed',observed_at:now,valid_until:now+901,max_delay_minutes:null,sources:{rail_status:{state:'fresh',observed_at:now,valid_until:now+901}}};
    const bus={...id('hiroden','10'),provider_name:'広島電鉄バス',route_name:'試験路線',data_status:'fresh',status:'delayed',observed_at:now,valid_until:now+91,max_delay_minutes:2,sources:{trip_updates:{state:'fresh',observed_at:now,valid_until:now+91},alerts:{state:'fresh',observed_at:now,valid_until:now+601}}};
    const link={...id('astram','main'),provider_name:'アストラムライン',route_name:'アストラムライン',data_status:'not_provided',status:'unknown',observed_at:null,valid_until:null,sources:{}};
    const fixture=(rows=[rail,bus,link])=>({started:{wall,mono},cfg:{routes:rows.map(r=>id(r.provider_id,r.route_id))},data:{evaluated_at:now,routes:rows.map(r=>id(r.provider_id,r.route_id)),voice:{schema:1,locale:'ja-JP',timezone:'Asia/Tokyo',evaluated_at:now,valid_until:now+91,routes:JSON.parse(JSON.stringify(rows))}}});
    const p={mode:'all',metric:'status',routeQuery:null};
    const fmt=(s=fixture(),params=p,ms=0)=>api.format(s,params,wall+ms,mono+ms);
    check(fmt().ok&&fmt().text.includes('自動運行情報の提供対象外'),'mixed coverage');
    check(fmt(fixture(),{...p,mode:'bus',metric:'delay'}).text.includes('2分'),'bus delay');
    check(!fmt(fixture(),{...p,mode:'bus'}).text.includes('山陽本線'),'mode filtering');
    check(fmt(fixture(),{...p,routeQuery:'山陽本線'}).text.includes('山陽本線（広島地区）'),'explicit alias');
    check(!fmt(fixture(),{...p,routeQuery:'呉線'}).ok,'unregistered');
    check(!fmt(fixture(),{...p,routeQuery:'広島電鉄'}).ok,'bus agency not tram');
    check(!fmt(fixture(),{...p,routeQuery:'アストラムライン'}).ok,'link-only');
    check(fmt(fixture(),{...p,mode:'rail',metric:'suspension'}).text.includes('運休の有無を断定できません'),'no inferred suspension');
    const tram={...rail,...id('hiroden_tram','tram'),provider_name:'広島電鉄',route_name:'市内線',status:'suspended'};
    const kure={...rail,...id('jr_west','kure'),route_name:'呉線'};
    const mixed=fixture([tram,rail,kure,bus,{...bus,...id('hiroden','11'),route_name:'別のバス路線'},link]);
    const answer=raw=>fmt(mixed,w.IGuguruVoiceParser.parse(raw).params);
    const ask=(raw,s=mixed,ms=0)=>api.format(s,w.IGuguruVoiceParser.parseSkynet(raw).params,wall+ms,mono+ms,true);
    check(ask('JRは何分遅れてる？').speechText.includes('何分の遅れかは確認できません'),'rail has no delay minutes');
    check(!ask('JRは何分遅れてる？',fixture([{...rail,max_delay_minutes:12,sources:{...rail.sources,...bus.sources}}])).speechText.includes('12分'),'rail cannot inherit bus telemetry');
    check(ask('広電バスは何分遅れてる？').speechText.includes('最大2分')&&!ask('広電バスは何分遅れてる？').speechText.includes('市内線'),'positive bus minutes');
    check(ask('広電バスは動いてる？',fixture([bus]),91000).reason==='traffic-expired','expired bus observation');
    check(ask('広電バスは動いてる？',fixture([{...bus,status:'unknown',data_status:'error',refresh_failed_or_limited:true}])).reason==='traffic-fetch','bus fetch error');
    check(ask('広電、止まってないですか？').speechText.includes('運転見合わせ'),'negative suspension query');
    check(ask('広電は動いてる？',fixture()).reason==='route-missing','no bus fallback');
    check(ask('JRは遅れてない？',fixture([rail]),901000).reason==='stale','expired');
    check(ask('アストラムライン動いてる？').reason==='not-provided','official-only');
    check(ask('広電バス動いてる？',fixture([{...bus,status:'no_abnormal_reports',max_delay_minutes:null}])).speechText.includes('保証ではありません'),'retain caveat');
    check(ask('運行情報は？',fixture([bus,tram])).speechText.indexOf('運転見合わせ')<ask('運行情報は？',fixture([bus,tram])).speechText.indexOf('最大2分'),'suspension precedes minor delay');
    const jr=answer('ＪＲの運行情報は？'),streetcar=answer('広電動いてる？'),buses=answer('広電バスは遅れてる？');
    check(jr.ok&&jr.text.includes('山陽本線')&&jr.speechText.includes('呉線')&&!jr.text.includes('広島電鉄'),'multiple JR routes only');
    check(streetcar.ok&&streetcar.speechText.includes('運転見合わせ')&&!streetcar.text.includes('JR西日本')&&!streetcar.text.includes('バス'),'tram only');
    check(buses.ok&&buses.text.includes('試験路線')&&buses.text.includes('別のバス路線')&&!buses.speechText.includes('市内線'),'bus only');
    const one=answer('JRの呉線は遅れてる？');
    check(one.ok&&one.text.includes('呉線')&&!one.text.includes('山陽本線'),'explicit line narrows JR');
    const jrParams=w.IGuguruVoiceParser.parse('JRは遅れてる？').params;
    check(!fmt(fixture([{...bus,route_name:'jr西日本'}]),jrParams).ok,'provider cannot be selected by label');
    check(!fmt(fixture([rail]),jrParams,901000).ok,'expired service is not current');
    check(!fmt(fixture([tram,bus]),jrParams).ok,'no fallback from unregistered service');
    const normal={...bus,status:'no_abnormal_reports',max_delay_minutes:null};
    check(fmt(fixture([normal])).text.includes('平常運行の保証ではありません'),'no abnormal caveat');
    check(!fmt(fixture([{...normal,data_status:'partial'}])).ok,'partial normal denied');
    check(!fmt(fixture([{...normal,sources:{trip_updates:bus.sources.trip_updates}}])).ok,'missing fresh alert');
    check(!fmt(fixture([bus]),p,91000).ok,'exclusive expiry');
    check(!fmt(fixture([bus]),p,90000).ok,'conservative second');
    check(fmt(fixture([bus]),p,89000).speechValidForMs===1000,'speech deadline');
    check(!fmt(fixture([bus]),p,-1).ok,'clock rollback');
    check(!fmt(fixture([{...bus,valid_until:now+999}])).ok,'forged deadline');
    check(!fmt(fixture([{...bus,observed_at:now+1}])).ok,'future observation');
    check(!fmt(fixture([{...bus,status:'constructor'}])).ok,'unknown status');
    check(fmt(fixture([{...bus,data_status:'partial',refresh_failed_or_limited:true}])).text.includes('更新失敗'),'partial refresh fail');
    check(!fmt(fixture([{...bus,status:'unknown'}])).ok,'unknown no positive claim');
    check(!fmt(fixture([bus,{...bus,route_id:'11'}]),{...p,routeQuery:'試験路線'}).ok,'duplicate label');
    check(!fmt(fixture([bus,bus])).ok,'duplicate identity');
    const bad=fixture();bad.data.voice.routes[0].route_id='fake';check(!fmt(bad).ok,'identity mismatch');
    const bad2=fixture();bad2.data.voice.schema=2;check(!fmt(bad2).ok,'schema');
    const bad3=fixture();bad3.data.voice.evaluated_at++;check(!fmt(bad3).ok,'evaluation mismatch');
    const bad4=fixture();bad4.data.voice=null;check(!fmt(bad4).ok,'no voice data');
    const many=Array.from({length:10},(_,i)=>({...bus,route_id:String(i),route_name:'路'.repeat(96)}));
    const result=fmt(fixture(many));check(result.ok&&result.speechText.length<=600&&result.speechText.includes('画面をご確認'),'bounded speech');
    const long=Array.from({length:10},(_,i)=>({...bus,route_id:String(i),provider_name:'社'.repeat(200),route_name:'路'.repeat(200),refresh_failed_or_limited:true}));
    const longResult=fmt(fixture(long));check(longResult.ok&&longResult.text.length<=4000&&longResult.text.includes('残り')&&longResult.text.endsWith('最新の公式運行情報もご確認ください。'),'bounded display with omissions');
    check(longResult.speechText.length<=600,'long route speech bounded');
    let reads=0;const card={},ctx={card,isCurrent:()=>true};
    w.IGuguruTrafficRead={read:async()=>{reads++;return null;},isCurrent:()=>false};
    check(!(await api.query({intent:'traffic.query',target:'traffic',params:p},ctx)).ok&&reads===1,'missing bridge result');
    check(!(await api.query({intent:'traffic.query',target:'traffic',params:p},{...ctx,isCurrent:()=>false})).ok&&reads===1,'no read stale context');
    return count;
}
async function publicationTests(){
    let count=0,ms=0,reads=0,current=true;
    const check=(ok,message)=>{if(!ok)throw Error(message);count++;};
    const t=1796551200,signal={},window={performance:{now:()=>ms},setTimeout,clearTimeout,
        IGuguruVoiceStandby:{allows:s=>s===signal}};
    const start=utility.indexOf('/* V1.58.0-D14: Traffic card.'),close='}(jQuery, window, document));';
    const router=fs.readFileSync(path.join(__dirname,'../public/js/voice-router.js'),'utf8');
    vm.runInNewContext(utility.slice(start,utility.indexOf(close,start)+close.length)+source+router,
        {window,jQuery(){},document:{},Intl,Date:class extends Date{static now(){return t*1000+ms;}}});
    const api=window.IGuguruVoiceTraffic,parse=window.IGuguruVoiceParser.parseSkynet;
    function fixture(){
        const routes=[['jr_west','sanyo_hiroshima','山陽本線（広島地区）'],['hiroden_tram','city','市内線'],['hiroden_tram','miyajima','宮島線']]
            .map(([provider_id,route_id,label])=>({provider_id,agency_id:provider_id,route_id,label,status:'unknown',data_status:'error',
                rail_report:{status:'not_listed',current_verified:false,retrieved_at:t-12,bulletin_updated_at:null,
                    ...(provider_id==='hiroden_tram'?{scope:'all_trams',bulletin_updated_at:t-100,basis:'bus_only'}:{})}}));
        const providers=['jr_west','hiroden_tram'].map(provider_id=>({provider_id,sources:{rail_status:{state:'missing_timestamp'}},
            cache:{rail_status:{state:'hit',cached_at:t-12}}}));
        providers[0].cache.rail_master={state:'hit',cached_at:t-46800};
        const voice={schema:1,evaluated_at:t,locale:'ja-JP',timezone:'Asia/Tokyo',routes:routes.map(({rail_report,...r})=>({...r,
            route_name:r.label,provider_name:r.provider_id==='jr_west'?'JR西日本':'広島電鉄 電車',valid_until:null,
            sources:{rail_status:{state:'missing_timestamp',cache_state:'hit'}},max_delay_minutes:12}))};
        return {started:{wall:t*1000,mono:0},cfg:{routes:structuredClone(routes)},data:{evaluated_at:t,voice,routes,providers}};
    }
    const jr='JRは動いてる？',tram='広電は動いてる？',all='電車は遅れてない？';
    let snap=fixture();
    const ask=(raw,age=0,skynet=true)=>api.format(snap,parse(raw).params,t*1000+age,age,skynet);
    check(!ask(jr,0,false).ok&&!ask(tram,0,false).ok,'ordinary voice still requires observation');
    check(ask(jr).speechText.includes('山陽本線（広島地区）に異常報告はありません')&&!ask(jr).text.includes('宮島線'),'JR only');
    check(ask(tram).speechText.includes('広電の市内線と宮島線に異常報告はありません')&&ask(tram).text.includes('バスの案内のみ'),'bus-only basis, tram routes only');
    check(ask(all).speechText.includes('3路線')&&ask(all).speechText.includes('保証ではありません'),'aggregate qualified');
    check(ask('広電バスは動いてる？').reason==='route-missing','no tram to bus fallback');
    check(ask('広電は何分遅れてる？').speechText.includes('何分の遅れかは確認できません')&&!ask('広電は何分遅れてる？').speechText.includes('12分'),'no invented minutes');
    check(ask(all,888000).speechValidForMs===1000&&ask(all,889000).reason==='traffic-expired','900s inclusive, 901s expired');
    const neutral=snap.data.routes.map(r=>r.rail_report);
    delete neutral[1].basis;delete neutral[2].basis;
    check(ask(tram).ok&&!ask(tram).text.includes('バスの案内'),'explicit no-notice page');
    neutral[1].bulletin_updated_at=t-86400;neutral[2].bulletin_updated_at=t-86400;
    check(ask(tram).reason==='traffic-aged'&&!ask(tram).text.includes('異常報告はありません'),'old bulletin cannot be presented as clear');
    snap=fixture();
    check(!api.format(snap,parse(all).params,t*1000,889000,true).ok&&!ask(all,-1).ok,'monotonic expiry and rollback');
    for(const [status,word] of Object.entries({suspended:'見合わせ',delayed:'遅延',partial_cancellation:'一部運休',cancellation_reported:'運休の報告',recovery_reported:'再開'})){
        snap.data.routes[0].rail_report.status=status;
        check(ask(jr).speechText.includes(word)&&!ask(jr).speechText.includes('異常報告はありません'),'published '+status);
    }
    snap=fixture();
    const section=snap.data.routes[1].rail_report;
    delete section.basis;
    Object.assign(section,{status:'delayed',scope:'section'});
    delete snap.data.routes[2].rail_report;
    check(ask(all).speechText.includes('一部区間で遅延')&&ask(all).speechText.includes('判断できません')&&!ask(all).speechText.includes('3路線に異常'),'partial scope and missing report');
    section.bulletin_updated_at=t-86398;
    check(ask(tram).speechValidForMs===2000&&!ask(tram,2000).ok&&!ask(tram,2000).text.includes('遅延が報告'),'24h boundary');
    for(const edit of [
        d=>{d.providers.push(d.providers[1]);},d=>{d.routes[1].route_id='other';},d=>{d.routes[1].rail_report.scope='section';},
        d=>{d.routes[1].rail_report.basis='unknown';},d=>{d.routes[1].rail_report.current_verified=true;},
        d=>{d.routes[1].rail_report.bulletin_updated_at=t;},d=>{d.routes[1].rail_report.retrieved_at--;},
        d=>{d.voice.routes[1].sources.rail_status.state='fetch_failed';},d=>{d.providers[1].cache.rail_status.state='busy';},
    ]){
        snap=fixture();delete snap.data.routes[2].rail_report;edit(snap.data);
        check(!ask(tram).ok&&!ask(tram).text.includes('異常報告はありません'),'reject inconsistent publication '+edit);
    }
    snap=fixture();
    snap.data.providers[0].cache.rail_master.state='refresh_failed';
    check(ask(jr).reason==='traffic-fetch'&&ask(all).speechText.includes('取得できませんでした'),'failed JR mapping alongside usable tram');
    snap=fixture();
    const card={isConnected:true,dataset:{dashboardWidgetId:'17',dashboardWidgetType:'traffic',dashboardWidgetLocation:'0'}};
    const main={isConnected:true,dataset:{dashboardUserId:'2',dashboardCurrentTab:'0',dashboardTabCount:'4'},querySelectorAll:()=>[card]};
    const document={hidden:true,querySelectorAll:()=>[main]};
    window.IGuguruTrafficRead={...window.IGuguruTrafficRead,read:async(c,s)=>{reads++;return c===card&&s===signal?snap:null;},
        isCurrent:(c,s,token)=>current&&s===snap&&c===card&&token===signal};
    const voice=window.IGuguruVoiceRouter,route=voice.create({owner:'2',document,standbySignal:signal,adapters:{'traffic.query:traffic':api.query}});
    const execute=raw=>route.execute(parse(raw),{confirmed:true,automatic:true,skynet:true});
    const both='JRと広電は遅れてる？';
    const answer=await execute(both);
    check(answer.ok&&answer.speechCheck()&&reads===1&&answer.speechText.includes('宮島線')&&answer.speechText.includes('山陽本線'),'hidden read shares one snapshot');
    current=false;check(!answer.speechCheck(),'invalidated before speech');current=true;
    ms=889000;check(!answer.speechCheck()&&(await execute(both)).reason==='traffic-expired','expired before speech and both providers expired');
    ms=0;
    const provider=snap.data.providers[1];
    provider.cache.rail_status.state='backoff';
    provider.sources.rail_status={state:'fetch_failed',failure_kind:'parse'};
    for(const [kind,state,word] of [['parse','backoff','読み取れません'],['fetch','backoff','再取得'],['fetch','refresh_failed','取得できません']]){
        provider.sources.rail_status.failure_kind=kind;provider.cache.rail_status.state=state;
        const bad=await execute(tram);
        check(!bad.ok&&!bad.speechText&&voice.explainFailure(parse(tram),bad.reason).includes(word)&&!bad.text.includes('異常報告はありません'),'safe failure '+kind+state);
    }
    check((await execute(both)).code==='partial'&&ask(all).speechText.includes('取得できませんでした'),'failed tram never counted as clear');
    ms=889000;check((await execute(both)).reason==='traffic-mixed','fetch failure and expired route');
    return count;
}
async function bridgeTests(source){
    let n=0;const check=(v,m)=>{if(!v)throw Error(m);n++;};
    let mono=1000,wire=0,aborts=0,callbacks=[],voice=true,expectedManual=false;
    const card={isConnected:true},data=new Map(),attrs=new Map(),id={provider_id:'hiroden',agency_id:'001',route_id:'001'};
    const cfg={routes:[id],display:{compact:false}};
    attrs.set('data-dashboard-widget-id','17');attrs.set('data-traffic-config',JSON.stringify(cfg));
    const $card={0:card,data(k,v){if(arguments.length===1)return data.get(k);data.set(k,v);return this;},
        removeData(k){data.delete(k);return this;},attr(k,v){if(arguments.length===1)return attrs.get(k);attrs.set(k,v);return this;},
        find(){return {prop(){return this;},attr(){return this;}};},toggleClass(){return this;}};
    const doc={hidden:false,getElementById:()=>voice?{}:null};
    const w={performance:{now:()=>mono},setTimeout:()=>1,clearTimeout(){},IGuguruDashboardCore:{scheduleDashboardRead(action,payload,timeout,element,manual){
        check(action==='traffic.status'&&payload.widget_id==='17'&&element===card&&manual===expectedManual&&payload.force===(expectedManual?'1':'0'),'owner-scoped read and force');
        check((payload.include_voice==='1')===voice,'conditional voice projection');
        wire++;const c={};callbacks.push(c);
        const request={done(fn){c.done=fn;return request;},fail(fn){c.fail=fn;return request;},always(fn){c.always=fn;return request;},abort(){aborts++;}};
        return request;
    }}};
    const api=new Function('window','document','$','settings','clearExpiry','paint','common','showError','key',source+'\nreturn {attach,detach,applySettings,pauseCard,activeCards};')(
        w,doc,()=>$card,()=>JSON.parse(attrs.get('data-traffic-config')),()=>data.delete('traffic-snapshot'),()=>{},
        {setState(){},responseData:r=>r.ok?r.data:null,errorMessage:()=>''},()=>{},r=>JSON.stringify([r.provider_id,r.agency_id,r.route_id]));
    const finish=(i,ok=true,rows=[id])=>{const c=callbacks[i];if(ok)c.done({ok:true,data:{widget_id:17,evaluated_at:1796374102,routes:rows,providers:[],voice:{schema:1}}});else c.fail({},'error');c.always();};
    api.attach(card);
    const read=w.IGuguruTrafficRead;
    const a=read.read(card),b=read.read(card);check(a===b&&wire===1,'join ordinary request');
    finish(0);const snapshot=await a;check(snapshot===await read.read(card)&&read.isCurrent(card,snapshot)&&wire===1,'reuse snapshot');
    const second={routes:[{...id,route_id:'002'}],display:{compact:false}};
    api.applySettings($card,second);check(!read.isCurrent(card,snapshot)&&wire===2,'changed route invalidates old snapshot');
    const pending=read.read(card);
    api.applySettings($card,cfg);check(await pending===null&&wire===3&&aborts===1,'config replacement settles waiter');
    finish(1,true,second.routes);check(!data.has('traffic-snapshot'),'late reply ignored');
    const third=read.read(card);finish(2,false);check(await third===null,'error settles null');
    check(await read.read(card)===null&&wire===3,'cooldown respected');
    mono+=30001;
    const fourth=read.read(card);check(wire===4,'ordinary read after cooldown');
    doc.hidden=true;api.pauseCard($card,api.activeCards.get(card));
    check(await fourth===null&&aborts===2,'hidden settles waiter');
    check(await read.read(card)===null&&wire===4,'no hidden read');
    doc.hidden=false;mono+=30001;const fifth=read.read(card);
    check(wire===5,'resumed read');api.detach(card);
    check(await fifth===null&&aborts===3,'detach settles waiter');
    check(await read.read(card)===null,'detached no read');
    voice=false;api.attach(card);finish(5);
    check(wire===6,'ordinary nonvoice page remains compatible');
    check(read.refresh(card).kind==='blocked'&&wire===6,'manual cooldown');
    mono+=30001;expectedManual=true;const manual=read.refresh(card);check(manual.kind==='started'&&wire===7,'manual starts');
    const joined=read.refresh(card);check(joined.kind==='joined'&&joined.task===manual.task&&wire===7,'manual joins');
    finish(6);check(read.isCurrent(card,await manual.task),'manual result');
    doc.hidden=true;check(read.refresh(card).kind==='unavailable'&&wire===7,'hidden refresh');
    return n;
}
const utility=fs.readFileSync(path.join(__dirname,'../public/js/utility-widgets.js'),'utf8');
const begin=utility.indexOf('    var AUTO_MS = 120000, MANUAL_MS = 30000, RESUME_MS = 60000;'),end=utility.indexOf('    function reconcile() {',begin);
if(begin<0||end<0)throw Error('bridge anchors');
(async()=>{
    const n=await tests(window=>vm.runInNewContext(source,{window,Intl,Date}));console.log('PASS: Voice traffic adapter ('+n+' assertions)');
    const b=await bridgeTests(utility.slice(begin,end));console.log('PASS: Voice traffic shared lifecycle ('+b+' assertions)');
    const p=await publicationTests();console.log('PASS: Skynet official rail publications ('+p+' assertions)');
})().catch(e=>{console.error(e);process.exitCode=1;});
