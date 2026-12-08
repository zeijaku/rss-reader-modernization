'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const source=fs.readFileSync(path.join(__dirname,'../public/js/voice-traffic.js'),'utf8');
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
    let reads=0;const card={},ctx={card,isCurrent:()=>true};
    w.IGuguruTrafficRead={read:async()=>{reads++;return null;},isCurrent:()=>false};
    check(!(await api.query({intent:'traffic.query',target:'traffic',params:p},ctx)).ok&&reads===1,'missing bridge result');
    check(!(await api.query({intent:'traffic.query',target:'traffic',params:p},{...ctx,isCurrent:()=>false})).ok&&reads===1,'no read stale context');
    return count;
}
async function bridgeTests(source){
    let n=0;const check=(v,m)=>{if(!v)throw Error(m);n++;};
    let mono=1000,wire=0,aborts=0,callbacks=[],voice=true;
    const card={isConnected:true},data=new Map(),attrs=new Map(),id={provider_id:'hiroden',agency_id:'001',route_id:'001'};
    const cfg={routes:[id],display:{compact:false}};
    attrs.set('data-dashboard-widget-id','17');attrs.set('data-traffic-config',JSON.stringify(cfg));
    const $card={0:card,data(k,v){if(arguments.length===1)return data.get(k);data.set(k,v);return this;},
        removeData(k){data.delete(k);return this;},attr(k,v){if(arguments.length===1)return attrs.get(k);attrs.set(k,v);return this;},
        find(){return {prop(){return this;},attr(){return this;}};},toggleClass(){return this;}};
    const doc={hidden:false,getElementById:()=>voice?{}:null};
    const w={performance:{now:()=>mono},setTimeout:()=>1,clearTimeout(){},IGuguruDashboardCore:{scheduleDashboardRead(action,payload,timeout,element,manual){
        check(action==='traffic.status'&&payload.widget_id==='17'&&element===card&&!manual,'ordinary owner-scoped read');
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
    return n;
}
const utility=fs.readFileSync(path.join(__dirname,'../public/js/utility-widgets.js'),'utf8');
const begin=utility.indexOf('    var AUTO_MS = 120000, MANUAL_MS = 30000, RESUME_MS = 60000;'),end=utility.indexOf('    function reconcile() {',begin);
if(begin<0||end<0)throw Error('bridge anchors');
(async()=>{const n=await tests(window=>vm.runInNewContext(source,{window,Intl,Date}));console.log('PASS: Voice traffic adapter ('+n+' assertions)');const b=await bridgeTests(utility.slice(begin,end));console.log('PASS: Voice traffic shared lifecycle ('+b+' assertions)');})().catch(e=>{console.error(e);process.exitCode=1;});
