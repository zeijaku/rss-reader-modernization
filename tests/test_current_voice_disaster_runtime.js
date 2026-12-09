'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const source=fs.readFileSync(path.join(__dirname,'../public/js/voice-disaster.js'),'utf8');
const widget=fs.readFileSync(path.join(__dirname,'../public/js/disaster-status.js'),'utf8');
const begin=widget.indexOf('        var voiceSuspended=false;'),end=widget.indexOf('        function scan(){',begin);
async function tests(load,bridgeSource){
    let n=0;const check=(v,m)=>{if(!v)throw Error(m);n++;};
    const now=1796750000,wall=now*1000,mono=1000,w={performance:{now:()=>mono}};load(w);const api=w.IGuguruVoiceDisaster;
    const row={category:'weather',state:'warning_reported',info_type:'発表',data_status:'retrieved',region_match:'matched',historical:false,expired:false,automatic_delivery_allowed:false,priority_kind:'presentation_only',priority:4,reported_at:now-30,title:'レベル４大雨危険警報',revision_id:'rev1',official_valid_until:null};
    const fixture=(rows=[row])=>({started:{wall,mono},data:{widget_id:19,categories:['weather'],voice:{schema:1,type:'disaster',language:'ja-JP',locale:'ja-JP',timezone:'Asia/Tokyo',evaluated_at:now,valid_until:now+60,valid_until_kind:'recheck_deadline',data_status:'retrieved',complete:false,automatic_delivery_allowed:false,regions:[{scope:'municipality',code:'3410100',name:'広島市中区'}],categories:['weather'],sources:{weather:{data_status:'retrieved',limited:false,complete:false,sources:{'regular.xml':{data_status:'retrieved',fetched_at:now,recheck_at:now+60}}}},history_status:'stored',history_conflict:false,item_count:rows.length,items_truncated:false,summary_truncated:rows.length>4,invalid_item_count:0,items:JSON.parse(JSON.stringify(rows))}}});
    const fmt=(s=fixture(),delta=0)=>api.format(s,wall+delta,mono+delta);
    check(fmt().ok&&fmt().text.includes('レベル４大雨危険警報'),'official title');
    check(fmt().text.includes('広島市中区')&&fmt().text.includes('登録地域一致'),'area');
    check(fmt().speechText.includes('公式情報に従って'),'safety');
    check(fmt(fixture([{...row,summary:'広島市中区：大雨危険警報'}])).text.includes('電文要約：広島市中区'),'actual summary');
    check(!fmt(fixture([{...row,summary:'旧警報要約',state:'cancelled',info_type:'取消'}])).text.includes('旧警報要約'),'cancel omits superseded summary');
    const early=fixture();early.data.voice.sources.weather.data_status='partial';early.data.voice.sources.weather.sources['regular.xml']={data_status:'retrieved',fetched_at:now-10,recheck_at:now+50};check(!fmt(early).ok,'partial source earlier deadline');
    const malformedRegion=fixture();malformedRegion.data.voice.regions[0].code='123';check(!fmt(malformedRegion).ok,'scope code length');
    check(!fmt().text.includes('優先度4'),'not official level');
    check(fmt(fixture([])).ok&&fmt(fixture([])).text.includes('0件')&&fmt(fixture([])).text.includes('安全を意味しません'),'empty not safe');
    check(fmt(fixture([{...row,historical:true,state:'unconfirmed',data_status:'unknown'}])).text.includes('解除を意味しません'),'history');
    check(fmt(fixture([{...row,info_type:'取消',state:'cancelled'}])).text.includes('取消電文'),'cancel');
    check(fmt(fixture([{...row,state:'lifted'}])).text.includes('他の災害や安全を意味しません'),'lifted');
    check(fmt(fixture([{...row,expired:true,state:'expired'}])).text.includes('警報解除とは別'),'expired');
    check(fmt(fixture([{...row,info_type:'訂正'}])).text.includes('訂正電文'),'corrected');
    check(fmt(fixture([{...row,region_match:'related'}])).text.includes('広域情報'),'related');
    check(fmt(fixture([{...row,region_match:'unconfirmed'}])).text.includes('地域との関連は未確認'),'unconfirmed region');
    check(fmt(fixture([{...row,data_status:'stale'}])).text.includes('古い情報'),'stale item');
    for(const change of [v=>v.schema=2,v=>v.complete=true,v=>v.automatic_delivery_allowed=true,v=>v.valid_until=now+61,v=>v.valid_until=now,v=>v.categories=['unknown'],v=>v.regions=[],v=>v.items[0].automatic_delivery_allowed=true,v=>v.items[0].priority_kind='official',v=>v.items[0].title='<img>',v=>v.items[0].official_valid_until=now+10,v=>v.items[0].state='unknown',v=>v.item_count=0,v=>v.summary_truncated=true]){
        const s=fixture();change(s.data.voice);check(!fmt(s).ok,'reject '+change);
    }
    check(!fmt(fixture([row,row])).ok,'duplicate revision');
    check(!fmt(fixture(),59000).ok,'conservative deadline');
    check(!fmt(fixture(),-1).ok,'rollback');
    check(fmt(fixture(),58000).speechValidForMs===1000,'speech deadline');
    const partial=fixture([]);partial.data.voice.history_conflict=true;check(fmt(partial).text.includes('一部未確認'),'history conflict');
    const missing=fixture([]);missing.data.voice.sources={};check(fmt(missing).text.includes('一部未確認'),'missing source');
    const many=fixture(Array.from({length:24},(_,i)=>({...row,revision_id:'rev'+i,title:'警報'.repeat(75)})));many.data.voice.item_count=40;many.data.voice.items_truncated=true;
    const bounded=fmt(many);check(bounded.ok&&bounded.text.length<=4000&&bounded.speechText.length<=600&&bounded.speechText.includes('画面'),'bounded text and speech');
    let reads=0;w.IGuguruDisasterRead={read:async()=>{reads++;return null;},isCurrent:()=>false};const req={intent:'disaster.query',target:'disaster'},ctx={card:{},isCurrent:()=>true};
    check(!(await api.query(req,ctx)).ok&&reads===1,'read failure');
    check(!(await api.query(req,{...ctx,isCurrent:()=>false})).ok&&reads===1,'stale context no read');
    // Exercise the real widget bridge functions with a Deferred fixture.
    let t=wall,m=mono,wire=0,aborts=0,expectedManual=false;const callbacks=[],states=new Map(),card={isConnected:true},doc={hidden:false};
    const $card={attr(k,v){return arguments.length===1?'19':this;},find(){return this;},prop(){return this;},remove(){return this;}};
    const win={performance:{now:()=>m},IGuguruDashboardCore:{scheduleDashboardRead(action,payload,timeout,el,manual){
        check(action==='disaster.status'&&payload.widget_id==='19'&&payload.force===(expectedManual?'1':'0')&&el===card&&manual===expectedManual,'owner-scoped read and force');
        wire++;const c={};callbacks.push(c);const r={done(fn){c.done=fn;return r;},fail(fn){c.fail=fn;return r;},always(fn){c.always=fn;return r;},abort(){aborts++;c.fail({},'abort');c.always();}};return r;
    }}};
    const bridge=new Function('window','document','$','states','now','cooldown','interval','line','render','common',bridgeSource+'\nreturn {load,stop};')(
        win,doc,()=>$card,states,()=>t,30000,60000,()=>{},()=>{},{responseData:r=>r.ok?r.data:null});
    const state={req:null,epoch:0,next:0,auto:0};states.set(card,state);bridge.load(card,state,false);
    const read=win.IGuguruDisasterRead,first=read.read(card);check(first===read.read(card)&&wire===1,'pending share');
    callbacks[0].done({ok:true,data:fixture().data});callbacks[0].always();const snap=await first;
    check(read.isCurrent(card,snap)&&snap===await read.read(card)&&wire===1,'reuse current');
    t+=30001;m+=30001;bridge.load(card,state,false);check(!read.isCurrent(card,snap)&&wire===2,'new request invalidates old');
    const failed=read.read(card);callbacks[1].fail({},'error');callbacks[1].always();check(await failed===null&&await read.read(card)===null,'failure cooldown no old data');
    t+=30001;m+=30001;const pending=read.read(card);check(wire===3,'new ordinary request');
    bridge.stop(card,state);check(await pending===null&&aborts===1,'stop settles');
    callbacks[2].done({ok:true,data:fixture().data});callbacks[2].always();check(!state.voiceSnapshot,'late ignored');
    check(read.refresh(card).kind==='blocked'&&wire===3,'manual cooldown');
    t+=30001;m+=30001;expectedManual=true;const manual=read.refresh(card);check(manual.kind==='started'&&wire===4,'manual starts');
    const joined=read.refresh(card);check(joined.kind==='joined'&&joined.task===manual.task&&wire===4,'manual joins');
    callbacks[3].done({ok:true,data:fixture().data});callbacks[3].always();check(read.isCurrent(card,await manual.task),'manual result');
    doc.hidden=true;check(await read.read(card)===null&&wire===4,'hidden no read');
    check(read.refresh(card).kind==='unavailable'&&wire===4,'hidden refresh');
    return n;
}
tests(window=>vm.runInNewContext(source,{window,Intl,Date}),widget.slice(begin,end)).then(n=>console.log('PASS: Voice disaster adapter and shared read ('+n+' assertions)')).catch(e=>{console.error(e);process.exitCode=1;});
