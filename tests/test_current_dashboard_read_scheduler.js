'use strict';
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const path = require('path');
const source = fs.readFileSync(path.join(__dirname, '../public/js/dashboard-core.js'), 'utf8');

// jQuery-compatible subset, fake monotonic clock and deterministic timers.
// This executes the actual production scheduler and observation code.
function fixture() {
    let now = 0, next = 1, timers = new Map(), csrf = 'a'.repeat(64);
    const listeners = {}, calls = [];
    function deferred() {
        let state = 'pending', args = [], callbacks = {done:[], fail:[], always:[]};
        const api = {
            done(fn) { if(state==='resolved') fn(...args); else if(state==='pending') callbacks.done.push(fn); return this; },
            fail(fn) { if(state==='rejected') fn(...args); else if(state==='pending') callbacks.fail.push(fn); return this; },
            always(fn) { if(state!=='pending') fn(...args); else callbacks.always.push(fn); return this; },
            resolve(...values) { if(state!=='pending')return; state='resolved';args=values; callbacks.done.forEach(fn=>fn(...args));callbacks.always.forEach(fn=>fn(...args)); },
            reject(...values) { if(state!=='pending')return; state='rejected';args=values; callbacks.fail.forEach(fn=>fn(...args));callbacks.always.forEach(fn=>fn(...args)); },
            promise(target={}) { for(const key of ['done','fail','always']) target[key]=api[key];return target; },
        };
        return api;
    }
    function jq() { return {attr(){return csrf;}}; }
    jq.Deferred = deferred;
    jq.extend = Object.assign;
    jq.ajax = settings => {
        const d = deferred();
        const xhr = d.promise({status:0, headers:{},getResponseHeader(n){return this.headers[n]??null;},
            abort(){d.reject(this,'abort','abort');}});
        const call = {settings,xhr,at:now,resolve(data={ok:true}){xhr.status=200;d.resolve(data,'success',xhr);},
            reject(status,code,headers={},text='error'){xhr.status=status;xhr.headers=headers;
                if(code) xhr.responseJSON={error:{code}};d.reject(xhr,text,text);}};
        calls.push(call);
        return xhr;
    };
    const window = {performance:{now:()=>now},setTimeout(fn,ms){let id=next++;timers.set(id,{fn,at:now+ms});return id;},
        clearTimeout(id){timers.delete(id);},addEventListener(n,fn){listeners[n]=fn;}};
    const math = Object.create(Math);math.random=()=>0;
    vm.runInNewContext(source,{window,document:{},jQuery:jq,Math:math});
    function advance(ms=0) {
        const target=now+ms;
        for(let n=0;n<100000;n++) {
            const entry=[...timers.entries()].sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];
            if(!entry||entry[1].at>target){now=target;return;}
            timers.delete(entry[0]);now=entry[1].at;entry[1].fn();
        }
        throw Error('timer loop');
    }
    const card = () => ({isConnected:true,attrs:{},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];}});
    return {core:window.IGuguruDashboardCore,calls,advance,window,card,listeners,
        csrf(v){csrf=v;},now:()=>now};
}
const ref='a'.repeat(24);
const rateHeaders={'Retry-After':'1','X-Request-ID':ref,'X-Dashboard-Retry-Safe':'pre-dispatch'};
{
    const f=fixture(), c=f.core, cards=Array.from({length:8},f.card);
    let finished=0;
    for(let i=0;i<5;i++) c.scheduleDashboardRead('feed.fetch',{content_id:i+1},25000,cards[i],false).always(()=>finished++);
    assert.strictEqual(f.calls.length,0);
    f.advance();
    assert.strictEqual(f.calls.length,3);
    assert.strictEqual(c.readSchedulerSnapshot().peak_active,3);
    assert.strictEqual(cards[3].attrs['data-dashboard-read-state'],'queued');
    const priority = c.scheduleDashboardRead('feed.fetch',{content_id:7},25000,cards[6],true);
    assert.strictEqual(priority,c.scheduleDashboardRead('feed.fetch',{content_id:7},25000,cards[6],true));
    c.scheduleDashboardRead('feed.fetch',{content_id:8},25000,cards[7],true);
    c.scheduleDashboardRead('feed.fetch',{content_id:6},25000,cards[5],true);
    // Mutation is dispatched immediately, even with all read slots occupied.
    c.scheduleDashboardRead('stock.create',{content_id:1},4000,null,true);
    assert.strictEqual(f.calls[3].settings.data.action,'stock.create');
    f.csrf('b'.repeat(64));f.advance(30000);
    f.calls[0].resolve();f.advance();
    assert.strictEqual(f.calls[4].settings.data.content_id,7);
    assert.strictEqual(f.calls[4].settings.data.csrf_token,'b'.repeat(64));
    assert.strictEqual(f.calls[4].settings.timeout,25000); // queue time does not use dispatch budget
    f.calls[1].resolve();f.advance();
    assert.strictEqual(f.calls[5].settings.data.content_id,8);
    f.calls[2].resolve();f.advance();
    assert.strictEqual(f.calls[6].settings.data.content_id,4); // two manual then initial
    assert.strictEqual(c.readSchedulerSnapshot().deduplicated,1);
    assert.strictEqual(c.readSchedulerSnapshot().peak_active,3);
    assert.strictEqual(finished,3);
    assert.ok(c.readSchedulerSnapshot().queue_wait_ms_max>=30000);
}
{
    const f=fixture(), c=f.core, card=f.card();
    c.markFeedObservationInit(1);
    const observe=c.beginFeedObservation([card],true);
    let resolved=0,failed=0;
    c.scheduleDashboardRead('feed.fetch',{content_id:1},25000,card,false)
        .done((d,t,x)=>{resolved++;observe('success',x,t);}).fail(()=>failed++);
    f.advance();f.calls[0].reject(429,'rate_limited',rateHeaders);
    assert.strictEqual(c.readSchedulerSnapshot().active,0);
    assert.strictEqual(card.attrs['data-dashboard-read-state'],'retry-waiting');
    assert.strictEqual(resolved,0);assert.strictEqual(failed,0);
    f.advance(999);assert.strictEqual(f.calls.length,1);
    f.csrf('c'.repeat(64));f.advance(1);
    assert.strictEqual(f.calls.length,2);
    assert.strictEqual(f.calls[1].settings.timeout,24000);
    assert.strictEqual(f.calls[1].settings.data.csrf_token,'c'.repeat(64));
    f.calls[1].resolve();f.advance();
    assert.strictEqual(resolved,1);assert.strictEqual(failed,0);
    assert.strictEqual(c.feedObservationSnapshot().initial_failure,1);
    assert.strictEqual(c.feedObservationSnapshot().initial_auto_recovered,1);
    assert.strictEqual(c.feedObservationSnapshot().eventual_rate,1);
    assert.strictEqual(c.feedObservationSnapshot().wire_attempts,2);
    assert.strictEqual(c.feedObservationDetails()[0].first_request_id,ref);
    assert.strictEqual(c.feedObservationDetails()[0].retry_count,1);
    assert.strictEqual(card.attrs['data-dashboard-read-state'],undefined);
}
for(const [action,status,code,headers,text] of [
    ['feed.fetch',502,null,{},'error'],['feed.fetch',503,'rss_temporarily_unavailable',{},'error'],
    ['feed.fetch',504,null,{},'error'],['feed.fetch',200,null,{},'parsererror'],
    ['feed.fetch',0,null,{},'timeout'],['feed.fetch',401,'unauthenticated',{},'error'],
    ['feed.fetch',403,'csrf_invalid',{},'error'],['feed.fetch',422,'validation_error',{},'error'],
    ['feed.fetch',429,'rate_limited',{'Retry-After':'60','X-Request-ID':ref,'X-Dashboard-Retry-Safe':'pre-dispatch'},'error'],
    ['feed.fetch',429,'rate_limited',{'Retry-After':'1'},'error'],
    ['feed.fetch',429,'rate_limited',{'Retry-After':'1','X-Request-ID':ref},'error'],
    ['feed.fetch',429,'x_rate_or_usage_limited',rateHeaders,'error'],
    ['sunmoon.current',503,'sun_moon_unavailable',{},'error'],
    ['sunmoon.current',503,null,{'Retry-After':'60'},'error'],
    ['sunmoon.current',502,null,{'X-Request-ID':ref},'error']
]){
    const f=fixture();let failures=0;
    f.core.scheduleDashboardRead(action,{widget_id:1},5000,f.card(),false).fail(()=>failures++);
    f.advance();f.calls[0].reject(status,code,headers,text);f.advance(5000);
    assert.strictEqual(f.calls.length,1,action+' '+status+' '+code);assert.strictEqual(failures,1);
}
{
    const f=fixture(),c=f.core;let failures=0;
    c.scheduleDashboardRead('sunmoon.current',{widget_id:1},5000,f.card(),false).fail(()=>failures++);
    f.advance();f.calls[0].reject(503,null);f.advance(500);assert.strictEqual(f.calls.length,2);
    f.calls[1].reject(503,null);f.advance(6000);assert.strictEqual(f.calls.length,2);assert.strictEqual(failures,1);
}
{
    const f=fixture(), c=f.core, cards=Array.from({length:5},f.card);let cancelled=0;
    const promises=cards.map((card,i)=>c.scheduleDashboardRead('feed.fetch',{content_id:i+1},25000,card,false)
        .fail((x,t)=>{if(t==='abort')cancelled++;}));
    promises[4].abort();cards[3].isConnected=false;f.advance();
    assert.strictEqual(f.calls.length,3);
    f.listeners.pagehide({persisted:true});f.calls[0].resolve();f.advance();
    assert.strictEqual(f.calls.length,3);
    f.listeners.pageshow({persisted:true});f.advance();assert.strictEqual(cancelled,2);
    f.listeners.pagehide({persisted:false});f.advance();
    assert.strictEqual(cancelled,4);assert.strictEqual(c.readSchedulerSnapshot().active,0);
    assert.strictEqual(c.readSchedulerSnapshot().pending,0);
}
{
    const f=fixture();let failures=0;
    f.core.scheduleDashboardRead('feed.fetch',{content_id:1},5000,f.card(),false).fail(()=>failures++);
    f.advance();f.advance(4500);f.calls[0].reject(429,'rate_limited',rateHeaders);
    f.advance(1000);assert.strictEqual(f.calls.length,1);assert.strictEqual(failures,1);
}

// Deterministic overload model (not measured hosting capacity): actual scheduler,
// independent pages, gateway rejects arrivals beyond its configured active cap.
function simulate(users,cards,limit,capacity) {
    const f=fixture();let active=0,peak=0,ok=0,errors=0,finished=0;
    const schedulers=Array.from({length:users},()=>f.core.createReadScheduler(limit));
    function send() {
        const d=(()=>{ // small delayed transport using actual Deferred exposed by fixture
            let done=[],fail=[],xhr={status:0,getResponseHeader(){return null;},
                done(fn){done.push(fn);return this;},fail(fn){fail.push(fn);return this;},
                abort(){fail.forEach(fn=>fn(xhr,'abort'));}};
            const admitted=active<capacity;
            if(admitted){active++;peak=Math.max(peak,active);}
            f.window.setTimeout(()=>{
                if(admitted){active--;xhr.status=200;done.forEach(fn=>fn({ok:true},'success',xhr));}
                else {xhr.status=503;fail.forEach(fn=>fn(xhr,'error','overload'));}
            },admitted?100:1);
            return xhr;
        })();return d;
    }
    for(let u=0;u<users;u++)for(let i=0;i<cards;i++){
        const promise=limit?schedulers[u].enqueue('feed.fetch',f.card(),false,25000,send,'key'+i):send();
        promise.done(()=>{ok++;finished=Math.max(finished,f.now());}).fail(()=>{errors++;finished=Math.max(finished,f.now());});
    }
    f.advance(25000);
    assert.strictEqual(ok+errors,users*cards);
    if(limit)assert.ok(schedulers.every(s=>s.snapshot().peak_active<=limit));
    return {users,cards,limit:limit||'unbounded',capacity,success:ok,errors,peak,completion_ms:finished};
}
for(const users of [1,3])for(const cards of [1,5,10,20])for(const capacity of [4,6,9]){
    for(const limit of [0,2,3,4,6]){
        const row=simulate(users,cards,limit,capacity);
        if(limit&&users*limit<=capacity)assert.strictEqual(row.errors,0);
        console.log('D2_MODEL '+JSON.stringify(row));
    }
}
console.log('PASS: D2 scheduler, priority, deduplication, CSRF, retries, lifecycle and overload model');

{
    const f = fixture(), c = f.core;
    assert.deepStrictEqual(Object.keys(c.readTimingSnapshot()), []);
    const read = (action,i) => c.scheduleDashboardRead(action,{widget_id:i},25000,f.card(),false);
    read('feed.fetch',1);
    read('feed.fetch',2);
    read('feed.fetch',3);
    read('traffic.status',4);
    const cancelled = read('weather.forecast',5);
    f.advance(800);
    cancelled.abort();
    f.calls[0].resolve();
    f.advance(200);
    f.calls[3].reject(503);
    f.calls[1].reject(0,null,{},'timeout');
    f.calls[2].resolve();
    const rows = c.readTimingSnapshot();
    assert.strictEqual(rows['traffic.status'].wait_ms_max,800);
    assert.strictEqual(rows['traffic.status'].request_ms_max,200);
    assert.strictEqual(rows['traffic.status'].elapsed_ms_max,1000);
    assert.strictEqual(rows['traffic.status'].http_503,1);
    assert.strictEqual(rows['feed.fetch'].timeout,1);
    assert.strictEqual(rows['feed.fetch'].completed,3);
    assert.strictEqual(rows['weather.forecast'].cancelled,1);
    assert.strictEqual(rows['weather.forecast'].failed,0);
    rows['feed.fetch'].timeout = 77;
    assert.strictEqual(c.readTimingSnapshot()['feed.fetch'].timeout,1);
    assert.ok(!JSON.stringify(rows).includes('widget_id'));
}
console.log('PASS: per-action queue and transport timing');

{
    const f = fixture(), c = f.core;
    assert.deepStrictEqual(Object.keys(c.readLiveSnapshot()), []);
    const jobs = ['feed.fetch','feed.fetch','traffic.status','weather.forecast'].map((action,i)=>
        c.scheduleDashboardRead(action,{widget_id:i,query:'private-fixture'},25000,f.card(),false));
    f.advance(750);
    const live = c.readLiveSnapshot();
    assert.strictEqual(live['feed.fetch'].running,2);
    assert.strictEqual(live['traffic.status'].longest_request_ms,750);
    assert.strictEqual(live['weather.forecast'].oldest_wait_ms,750);
    assert.strictEqual(f.calls.length,3);
    assert.ok(!JSON.stringify(live).includes('private-fixture'));
    live['feed.fetch'].running = 99;
    assert.strictEqual(c.readLiveSnapshot()['feed.fetch'].running,2);
    f.calls[0].reject(429,'rate_limited',rateHeaders);
    f.advance(100);
    assert.strictEqual(c.readLiveSnapshot()['feed.fetch'].retry_waiting,1);
    assert.strictEqual(c.readLiveSnapshot()['weather.forecast'].longest_request_ms,100);
    jobs.forEach(j=>j.abort());
    f.advance(2000);
    assert.deepStrictEqual(Object.keys(c.readLiveSnapshot()), []);
    assert.strictEqual(f.calls.length,4);
}
console.log('PASS: live read snapshot is passive, bounded and clears on cancellation');
