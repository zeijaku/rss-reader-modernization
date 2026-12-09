'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const source=fs.readFileSync(path.join(__dirname,'../public/js/voice-weather.js'),'utf8');
const utility=fs.readFileSync(path.join(__dirname,'../public/js/utility-widgets.js'),'utf8');
const bridge=utility.slice(utility.indexOf('    function loadWeather($card, force) {'),utility.indexOf('    function initWeather() {'));
async function tests(load,bridgeSource){
    let count=0;const check=(v,msg)=>{if(!v)throw Error(msg);count++;};
    const now=Date.parse('2026-12-08T05:00:00Z'),today='2026-12-08',tomorrow='2026-12-09',asOf=today+'T13:45';
    let wall=now;
    class TestDate extends Date{static now(){return wall;}}
    const w={};load(w,TestDate);const a=w.IGuguruVoiceWeather;
    const day=date=>({date,condition:'晴れ',temperature_max_c:15,temperature_min_c:5,precipitation_probability_percent:20,rain:{as_of:asOf,status:'low',coverage_complete:true,umbrella_advice:'not_needed',start_from:null,start_until:null}});
    const fixture=()=>({timezone:'Asia/Tokyo',updated_at:'2026-12-08T04:59:00+00:00',stale:false,forecast_context:{local_date:today,reference_date:today,date_status:'same_day'},voice:{schema:1,type:'weather',language:'ja-JP',timezone:'Asia/Tokyo',location_name:'広島',stale:false,date_status:'same_day',reference_date:today,current:{as_of:asOf,condition:'晴れ',temperature_c:10},today:day(today),tomorrow:day(tomorrow)}});
    const format=(p,m,edit=()=>{},n=now)=>{const f=fixture();edit(f);return a.format(f,{period:p,metric:m},n);};
    check(format('today','forecast').text.includes('最高気温 15℃'),'today');
    check(format('tomorrow','forecast').text.includes(tomorrow),'tomorrow');
    check(format('now','temperature').text.includes('10℃'),'current temp');
    check(format('now','forecast').text.includes('晴れ'),'current weather');
    check(format('tomorrow','precipitation').text.includes('20%'),'probability');
    check(format('today','umbrella').text.includes('傘は原則不要'),'complete low');
    check(format('today','forecast').speechText.includes('15度'),'speech');
    const wet=f=>Object.assign(f.voice.today.rain,{status:'rain_expected',umbrella_advice:'recommended',start_from:today+'T15:00',start_until:today+'T16:00'});
    check(format('today','rain',wet).text.includes('15:00'),'rain interval');
    check(format('today','umbrella',wet).text.includes('おすすめ'),'umbrella wet');
    check(format('today','rain',f=>{wet(f);f.voice.today.rain.start_until='2026-12-10T00:00';}).text.includes('開始時刻は不明'),'invalid range');
    check(format('today','rain',f=>{wet(f);f.voice.today.rain.coverage_complete=false;}).text.includes('一部が不足'),'partial positive');
    for(const edit of [f=>f.stale=true,f=>f.voice.stale=true,f=>f.voice.date_status='past_date',f=>f.voice.reference_date=tomorrow,f=>f.forecast_context.local_date=tomorrow,f=>f.updated_at='2026-12-07T05:00:00Z',f=>f.updated_at='2026-12-08T06:00:00Z',f=>f.voice.timezone='invalid',f=>f.voice.schema=2,f=>f.voice=null,f=>f.voice.location_name='<b>広島</b>']){
        check(!format('today','umbrella',edit).ok,'reject stale/invalid '+edit);
    }
    check(!format('today','forecast',()=>{},Date.parse('2026-12-08T15:01:00Z')).ok,'midnight rollover');
    check(!format('tomorrow','forecast',f=>f.voice.tomorrow.date=today).ok,'wrong day');
    check(!format('today','precipitation',f=>f.voice.today.precipitation_probability_percent=null).ok,'missing probability');
    check(!format('now','temperature',f=>f.voice.current.as_of=null).ok,'missing observation');
    check(!format('today','umbrella',f=>f.voice.today.rain.coverage_complete=false).ok,'no umbrella claim on partial low');
    check(!format('today','umbrella',f=>f.voice.today.rain.as_of=today+'T12:00').ok,'mismatched baseline');
    check(!format('today','umbrella',f=>f.voice.today.rain.status='unknown').ok,'unknown');
    check(!format('today','umbrella',f=>f.voice.today.rain.status='possible').ok,'contradictory not needed');
    check(!format('today','rain',f=>f.voice.today.rain.status='constructor').ok,'prototype value');
    check(!format('now','rain').ok,'unsupported params');
    const card={isConnected:true,matches:()=>true},ctx={card,isCurrent:()=>true};
    let reads=0;
    w.IGuguruWeatherRead={read:async c=>{reads++;check(c===card,'card scoped');return null;}};
    check(!(await a.query({intent:'weather.query',target:'weather',params:{period:'today',metric:'forecast'}},ctx)).ok&&reads===1,'bridge failure');
    check(!(await a.query({intent:'weather.query',target:'weather',params:{}},{...ctx,isCurrent:()=>false})).ok&&reads===1,'invalid context no read');
    // Exercise the actual Widget read bridge, including the ordinary initial
    // request, using a minimal jQuery/card and Deferred fixture.
    let disabled=false,expectedManual=false;const doc={hidden:false};
    const data=new Map(),$card={0:card,attr:()=> '17',find:()=>({prop:()=>disabled}),data(k,v){if(arguments.length===1)return data.get(k);data.set(k,v);return this;},removeData(k){data.delete(k);return this;}};
    let wire=0,callbacks;
    w.IGuguruDashboardCore={scheduleDashboardRead(action,payload,timeout,c,manual){
        check(action==='weather.forecast'&&payload.widget_id==='17'&&c===card,'owner-scoped existing request');
        check(manual===expectedManual&&payload.force===(expectedManual?'1':'0'),'expected force flag');
        wire++;const list={};callbacks=list;
        const req={done(fn){list.done=fn;return req;},fail(fn){list.fail=fn;return req;},always(fn){list.always=fn;return req;}};return req;
    }};
    const loadWidget=new Function('window','document','$','common','start','end','apiRequest','responseOk','renderForecast','setWeatherError','showNotice','errorMessage',bridgeSource+'\nreturn loadWeather;')(w,doc,()=> $card,{setState(){}},()=>true,()=>{},()=>{throw Error('unexpected fallback');},r=>r.ok,($c,forecast)=>$c.data('weather-last-forecast',forecast),()=>{},()=>{},()=> '');
    const initial=loadWidget($card,false),join=w.IGuguruWeatherRead.read(card);
    check(initial===join&&wire===1,'joins ordinary pending read');
    const forecast=fixture();callbacks.done({ok:true,data:{forecast}});callbacks.always();
    check(await join===forecast&&!data.get('weather-read-pending'),'shared response');
    check(w.IGuguruWeatherRead.isCurrent(card,forecast),'current weather snapshot');
    const fresh=w.IGuguruWeatherRead.read(card);check(wire===2,'new nonforce read revalidates server cache');
    check(!w.IGuguruWeatherRead.isCurrent(card,forecast),'new request invalidates prior speech');
    callbacks.fail({},'error');callbacks.always();check(await fresh===null&&!data.has('weather-last-forecast'),'failure never uses old snapshot');
    const invalid=w.IGuguruWeatherRead.read(card);data.set('weather-reload-after-read',true);expectedManual=true;callbacks.done({ok:true,data:{forecast}});callbacks.always();
    check(await invalid===null&&wire===4,'configuration change rejects old result and reloads');
    callbacks.fail({},'error');callbacks.always();
    check(await w.IGuguruWeatherRead.read({...card,isConnected:false})===null&&wire===4,'detached no read');
    const refresh=w.IGuguruWeatherRead.refresh;
    disabled=true;check(refresh(card).kind==='blocked'&&wire===4,'disabled manual refresh');
    disabled=false;const manual=refresh(card);check(manual.kind==='started'&&wire===5,'manual refresh starts');
    const joined=refresh(card);check(joined.kind==='joined'&&joined.task===manual.task&&wire===5,'manual joins pending');
    callbacks.done({ok:true,data:{forecast}});callbacks.always();check(await manual.task===forecast,'manual result');
    doc.hidden=true;check(refresh(card).kind==='unavailable'&&wire===5,'hidden refresh');
    check(!w.IGuguruWeatherRead.isCurrent(card,forecast),'hidden rejects speech');
    doc.hidden=false;
    const live=fixture(),request={intent:'weather.query',target:'weather',params:{period:'today',metric:'forecast'}};
    let current=true;
    w.IGuguruWeatherRead={read:async()=>live,isCurrent:()=>current};
    const answer=await a.query(request,ctx);
    check(answer.ok&&answer.speechCheck(),'weather speech fresh');
    current=false;check(!answer.speechCheck(),'weather replacement blocks speech');current=true;
    wall=Date.parse('2026-12-08T15:00:00Z');check(!answer.speechCheck(),'weather midnight blocks speech');
    wall=now;current=false;check(!(await a.query(request,ctx)).ok,'query rejects superseded snapshot');
    return count;
}
tests((window,Date)=>vm.runInNewContext(source,{window,Intl,Date}),bridge).then(count=>console.log('PASS: Voice weather adapter and shared read ('+count+' assertions)')).catch(e=>{console.error(e);process.exitCode=1;});
