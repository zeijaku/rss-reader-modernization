'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/voice-engine.js'), 'utf8');
const audioSource = fs.readFileSync(path.join(__dirname, '../public/js/voice-audio.js'), 'utf8');
async function runTests(load) {
    let count=0;
    function check(cond, message) { if(!cond) throw new Error(message); count++; }
    function fixture(opts={}) {
        const instances=[];
        let now=0, wall=0, timerId=0;
        const timers=new Map(), winEvents=new Map(), docEvents=new Map();
        function advance(ms,run=true){now+=ms;wall+=ms;if(run)for(const [id,t] of Array.from(timers))if(t.at<=now&&timers.delete(id))t.fn();}
        class Mock {
            constructor(){instances.push(this);}
            start(){this.started=true;if(opts.startThrows)throw Error('start');}
            stop(){this.stops=(this.stops||0)+1;if(opts.stopThrows)throw Error('stop');}
            abort(){this.aborts=(this.aborts||0)+1;if(opts.abortThrows)throw Error('abort');}
            result(...rows){this.onresult({resultIndex:0,results:rows.map(([transcript,isFinal])=>Object.assign([{transcript}],{isFinal}))});}
        }
        if(opts.local){Object.defineProperty(Mock.prototype,'processLocally',{get(){return opts.ignoreLocal?false:this._local===true;},set(v){this._local=v;}});Mock.available=async()=> 'available';}
        const w={isSecureContext:!opts.insecure,performance:{now:()=>now},Date:{now:()=>wall},
            setTimeout:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,at:now+ms});return id;},
            clearTimeout:id=>timers.delete(id),addEventListener:(name,fn)=>winEvents.set(name,fn)};
        if(!opts.unsupported)w[opts.standard?'SpeechRecognition':'webkitSpeechRecognition']=Mock;
        const d={hidden:false,addEventListener:(name,fn)=>docEvents.set(name,fn)};
        if(opts.blocked)d.permissionsPolicy={allowsFeature:()=>false};
        const engine=load(w,d);
        const states=[], results=[], interim=[];
        const begin=(extra={})=>engine.start({onState:x=>states.push(x.state),onComplete:x=>results.push(x),onInterim:x=>interim.push(x),...extra});
        return {engine,w,d,instances,states,results,interim,begin,advance,timers,winEvents,docEvents,advanceWall:ms=>{wall+=ms;}};
    }
    for(const [opts,code] of [[{insecure:true},'insecure-context'],[{unsupported:true},'unsupported'],[{blocked:true},'policy-blocked']]){
        const f=fixture(opts);check(f.engine.capability().code===code,code+' capability');check(f.begin().code===code&&f.instances.length===0,code+' start blocked');
    }
    {
        const f=fixture(),ready=[];
        const start=extra=>f.begin({onAudioStart:v=>ready.push(v.sessionId),...extra});
        const first=start(),r=f.instances[0];
        r.onaudiostart();check(!ready.length,'capture alone is not ready');
        r.onstart();r.onaudiostart();r.onstart();
        check(ready.length===1&&ready[0]===first.sessionId,'capture before start signals exactly once');
        r.onend();
        const second=start(),n=f.instances[1];
        n.onstart();f.advance(400);check(ready.length===1,'no synthetic readiness on a timer');
        n.onaudiostart();n.onaudiostart();
        check(ready.length===2&&ready[1]===second.sessionId,'start before capture signals exactly once');
        n.onend();
        start();const stopped=f.instances[2];stopped.onstart();f.engine.abort();stopped.onaudiostart();stopped.onend();
        start();const late=f.instances[3];late.onstart();stopped.onaudiostart();
        late.result(['JRは動いてる',true]);late.onaudiostart();late.onend();
        check(ready.length===2&&f.results.at(-1).transcript==='JRは動いてる','no late cue over speech or after cancellation');
        start({mode:'dictation'});const gpt=f.instances[4];
        check(!gpt.onaudiostart,'GPT dictation never subscribes to wake capture');gpt.onstart();gpt.onend();
        f.begin();check(!f.instances[5].onaudiostart,'ordinary command has no wake callback');
    }
    {
        const f=fixture({standard:true});check(f.engine.capability().available,'standard constructor');check(f.begin({mode:'other'}).code==='invalid-mode','invalid mode');
        check(f.begin().ok,'start accepted');const r=f.instances[0];check(r.lang==='ja-JP'&&!r.continuous&&r.interimResults&&r.maxAlternatives===1,'Japanese command options');
        check(f.engine.state().state==='STARTING'&&f.begin().code==='busy','start ownership');check(!f.engine.stop(),'stop while starting rejected');
        r.onstart();check(f.engine.state().state==='LISTENING','listening');
        r.result(['3 d プリンター',false]);check(f.interim[0].interim==='3 d プリンター','interim raw');
        r.result(['3 d プリンターの記事を探して',true]);check(f.results.length===0,'no early completion');
        check(f.engine.stop()&&r.stops===1&&f.engine.state().state==='STOPPING','stop commits only at end');
        check(!f.engine.stop()&&f.begin().code==='busy','no duplicate stop or start');r.onend();
        check(f.results[0].outcome==='success'&&f.results[0].transcript==='3 d プリンターの記事を探して','raw final text');
        check(f.states.join(',')==='STARTING,LISTENING,STOPPING,IDLE','state transitions');
        r.onend();check(f.results.length===1,'duplicate end ignored');
        check(f.begin({mode:'dictation'}).ok,'dictation starts');const n=f.instances[1];check(n.continuous,'dictation continuous');
        r.onstart();r.result(['old',true]);r.onerror({error:'network'});r.onend();check(f.engine.state().state==='STARTING'&&f.results.length===1,'old callbacks ignored');
        n.onstart();n.result(['一行目',true],['二行目',false]);n.result(['一行目',true],['二行目',true]);n.onend();check(f.results[1].transcript==='一行目 二行目','multi final segments');
    }
    {
        const f=fixture();f.begin();const r=f.instances[0];check(f.engine.abort()&&r.aborts===1,'cancel starting');r.onstart();r.result(['bad',true]);check(f.engine.state().state==='STOPPING'&&f.begin().code==='busy','cancel remains exclusive');r.onend();check(f.results[0].outcome==='cancelled'&&f.results[0].transcript==='','cancel discards');
        f.begin();const n=f.instances[1];n.onstart();n.result(['bad',true]);f.engine.stop();f.engine.abort();n.result(['bad2',true]);n.onend();check(f.results[1].outcome==='cancelled'&&f.results[1].transcript==='','cancel after stop discards');
        f.begin();const e=f.instances[2];e.onstart();e.result(['bad',true]);e.onerror({error:'not-allowed'});check(f.engine.state().state==='STOPPING'&&f.begin().code==='busy','error does not release early');e.onend();check(f.results[2].code==='not-allowed'&&f.results[2].transcript==='','error discards');
        f.begin();const z=f.instances[3];z.onstart();z.result(['partial',false]);z.onend();check(f.results[3].code==='no-speech','interim never committed');
    }
    {
        const f=fixture({startThrows:true});f.begin();check(f.results[0].code==='start-failed'&&f.engine.state().state==='IDLE','sync start error recovers');
        const g=fixture({stopThrows:true});g.begin();const r=g.instances[0];r.onstart();g.engine.stop();check(r.aborts===1&&g.engine.state().state==='STOPPING','stop failure aborts');r.onend();check(g.results[0].code==='stop-failed','stop failure discards');
        const h=fixture({abortThrows:true});h.begin();const a=h.instances[0];h.engine.abort();check(h.begin().code==='busy','abort throw fails closed');a.onend();check(h.results[0].outcome==='cancelled'&&h.engine.state().state==='IDLE','late end releases');
    }
    {
        const f=fixture();f.begin({onState:s=>{if(s.state==='STARTING')f.engine.abort();}});check(!f.instances[0].started&&f.results[0].outcome==='cancelled','cancel before native start');
        f.begin({onState:()=>{throw Error('consumer');},onInterim:()=>{throw Error('consumer');}});const r=f.instances[1];r.onstart();r.result(['正常',true]);r.onend();check(f.results[1].transcript==='正常'&&f.engine.state().state==='IDLE','consumer error isolation');
        check(load(f.w,f.d)===f.engine,'duplicate script load preserves singleton');
    }
    {
        const f=fixture();f.begin();const r=f.instances[0];f.advance(9999);
        check(f.engine.state().state==='STARTING','start budget not early');f.advance(1);
        check(r.aborts===1&&f.engine.state().state==='STOPPING','start timeout aborts');r.onstart();r.result(['late',true]);r.onend();
        check(f.results[0].code==='start-timeout'&&!f.results[0].transcript&&f.timers.size===0,'start timeout discards and clears timers');
        f.begin();const n=f.instances[1];n.onstart();n.result(['late',true]);f.advance(20000);
        check(n.aborts===1&&f.engine.state().state==='STOPPING','command cap aborts');n.onend();
        check(f.results[1].code==='recognition-timeout'&&!f.results[1].transcript,'command timeout discards');
        f.begin({mode:'dictation'});const d=f.instances[2];d.onstart();f.advance(20000);check(f.engine.state().state==='LISTENING','dictation longer budget');f.advance(40000);d.onend();
        check(f.results[2].code==='recognition-timeout'&&f.timers.size===0,'dictation cap');
    }
    {
        const f=fixture();f.begin();const r=f.instances[0];r.onstart();r.result(['bad',true]);f.engine.stop();f.advance(5000);
        check(r.aborts===1&&f.engine.state().state==='STOPPING','missing stop end requests abort');
        f.advance(5000);check(f.engine.state().state==='BLOCKED'&&f.begin().code==='stop-timeout','missing abort end fails closed');
        check(f.results.length===1&&f.results[0].code==='stop-timeout'&&!f.results[0].transcript,'blocked reports once without transcript');
        r.result(['late',true]);r.onerror({error:'network'});r.onend();r.onend();
        check(f.engine.state().state==='IDLE'&&f.results.length===1&&f.timers.size===0,'late end releases without duplicate result');
        check(f.begin().ok,'restart after confirmed release');const n=f.instances[1];n.onstart();
        check(!f.engine.abort(1)&&!f.engine.stop(1)&&f.engine.state().state==='LISTENING','stale owner control ignored');f.engine.abort(2);n.onend();
        check(f.results[1].outcome==='cancelled','matching owner can cancel');
    }
    {
        const f=fixture();f.begin();const r=f.instances[0];r.onstart();r.result(['old',true]);f.d.hidden=true;f.docEvents.get('visibilitychange')();
        check(r.aborts===1&&f.engine.state().state==='STOPPING','hidden page cancels');r.onend();check(f.results[0].code==='page-hidden'&&!f.results[0].transcript,'hidden page discards');
        check(f.begin().code==='page-hidden','hidden start blocked');f.d.hidden=false;f.docEvents.get('visibilitychange')();
        check(f.instances.length===1,'visibility does not auto restart');f.begin();const n=f.instances[1];n.onstart();f.engine.stop();f.winEvents.get('pagehide')();n.onend();
        check(f.results[1].code==='page-hidden','pagehide discards pending stop');check(f.begin().code==='page-hidden','pagehide blocks even when visible');
        f.winEvents.get('pageshow')();check(f.instances.length===2&&f.begin().ok,'pageshow permits explicit start only');f.instances[2].onstart();f.instances[2].onend();
    }
    {
        const f=fixture();f.begin();const r=f.instances[0];r.onstart();r.result(['bad',true]);f.advance(20000,false);r.onend();
        check(f.results[0].code==='recognition-timeout'&&!f.results[0].transcript,'throttled timer cannot commit late end');
        f.begin();const n=f.instances[1];n.onstart();f.advanceWall(20001);n.result(['bad',true]);n.onend();
        check(f.results[1].code==='recognition-timeout','wall clock catches sleep');
        f.begin();const d=f.instances[2];d.onstart();f.d.hidden=true;d.onend();
        check(f.results[2].code==='page-hidden','hidden end before lifecycle event discards');
    }
    {
        const f=fixture({abortThrows:true});f.begin();const r=f.instances[0];f.engine.abort();f.advance(5000);
        check(f.engine.state().state==='BLOCKED'&&f.results[0].code==='stop-timeout','throwing abort remains blocked');r.onend();
        check(f.engine.state().state==='IDLE'&&f.results.length===1,'throwing abort late recovery');
    }
    {
        const f=fixture();f.begin({mode:'dictation',continuous:false});const r=f.instances[0];
        check(!r.continuous,'single utterance dictation preserves legacy behavior');
        r.onstart();f.advance(20000);check(f.engine.state().state==='LISTENING','single utterance dictation retains dictation deadline');
        r.result(['原文',true]);r.onend();check(f.results[0].transcript==='原文','single utterance dictation commits at end');
    }
    {
        const f=fixture();check(!f.engine.localCapability().available,'unsupported local');
        check(f.begin({recognitionMode:'local'}).code==='local-unsupported'&&f.instances.length===0,'no fallback constructor');
        check(f.begin({recognitionMode:'prefer'}).code==='invalid-recognition-mode','no implicit preference fallback');
        const g=fixture({local:true,ignoreLocal:true});check(g.begin({recognitionMode:'local'}).code==='local-unsupported'&&!g.instances[0].started,'setter readback fails closed');
        check(g.engine.state().state==='IDLE','failed local releases lease');
        const h=fixture({local:true});check(h.engine.localCapability().available,'local feature detected');
        check(h.begin({recognitionMode:'local'}).ok&&h.instances[0].processLocally===true&&h.instances[0].started,'local flag set before start');
        h.instances[0].onstart();h.instances[0].onerror({error:'language-not-supported'});h.instances[0].onend();
        check(h.instances.length===1&&h.results[0].code==='language-not-supported','native error never retries remote');
        check(h.begin().ok&&h.instances[1].processLocally===false,'legacy dictation/standard unchanged');h.instances[1].onend();
    }
    {
        const f=fixture({local:true});const C=f.w.webkitSpeechRecognition;let calls=[];
        C.available=async opts=>{calls.push(['check',opts]);return 'downloadable';};
        C.install=async opts=>{calls.push(['install',opts]);C.available=async o=>{calls.push(['check',o]);return 'available';};return true;};
        check(await f.engine.checkLocal()==='downloadable'&&f.instances.length===0,'check does not start or install');
        check(await f.engine.installLocal()==='available'&&f.instances.length===0,'explicit install rechecks');
        check(calls.map(c=>c[0]).join(',')==='check,install,check'&&calls.every(c=>c[1].processLocally===true&&c[1].langs.join(',')==='ja-JP'),'local Japanese options only');
        C.available=async()=>{throw Error('policy');};check(await f.engine.checkLocal()==='local-check-failed','native rejection');
        C.install=async()=>false;check(await f.engine.installLocal()==='local-install-failed','installation refusal');
        C.available=async()=> 'unknown';check(await f.engine.checkLocal()==='local-check-failed','unknown native status rejected');
        let settle;C.available=()=>new Promise(r=>{settle=r;});
        const pending=f.engine.checkLocal();await Promise.resolve();
        check(await f.engine.checkLocal()==='busy'&&f.begin({recognitionMode:'local'}).code==='busy','one pack operation');
        f.advance(10000);check(await pending==='local-check-timeout','bounded check');
        check(await f.engine.checkLocal()==='busy','native operation still reserved');settle('available');
        for(let i=0;i<10;i++)await Promise.resolve();
        C.available=async()=> 'available';check(await f.engine.checkLocal()==='available','late completion releases pack operation');
        f.d.hidden=true;check(await f.engine.checkLocal()==='page-hidden'&&await f.engine.installLocal()==='page-hidden','hidden page cannot prepare pack');
        f.d.hidden=false;f.d.permissionsPolicy={features:()=>['on-device-speech-recognition'],allowsFeature:v=>v!=='on-device-speech-recognition'};
        check(await f.engine.checkLocal()==='local-policy-blocked'&&f.begin({recognitionMode:'local'}).code==='local-policy-blocked','policy blocks local use');
        check(f.instances.length===0,'no microphone during pack management');
    }
    {
        const f=fixture();
        check(f.begin({silenceMs:400}).code==='invalid-silence','reject short silence');
        check(f.begin({mode:'dictation',silenceMs:1500}).code==='invalid-silence','dictation unchanged');
        f.begin({silenceMs:1500});const r=f.instances[0];r.onstart();
        r.onspeechend();f.advance(1500);check(!r.stops,'no speech no timer');
        r.onspeechstart();r.result(['天気は',false]);r.onspeechend();f.advance(1000);
        r.onspeechstart();f.advance(500);check(!r.stops,'resumed speech cancels timer');
        r.result(['天気は？',true]);r.onspeechend();f.advance(1499);check(!r.stops,'wait silence budget');f.advance(1);
        check(r.stops===1&&f.results.length===0,'stop but wait native end');r.onend();
        check(f.results[0].autoEligible&&f.results[0].transcript==='天気は？'&&f.timers.size===0,'final automatic candidate');
        f.begin({silenceMs:500});const n=f.instances[1];n.onstart();n.result(['今日の天気',true],['と',false]);n.onend();
        check(!f.results[1].autoEligible,'unfinished interim not automatic');
        f.begin({silenceMs:500});const a=f.instances[2];a.onstart();a.result(['天気',true]);a.onspeechend();f.engine.abort();a.onend();f.advance(1000);
        check(!a.stops&&!f.results[2].autoEligible&&f.timers.size===0,'cancel clears silence and candidate');
        f.begin({silenceMs:500});const b=f.instances[3];b.onstart();b.result(['天気',true]);b.onend();
        check(f.results[3].autoEligible,'native end can finish early');
        f.begin();const c=f.instances[4];c.onstart();c.result(['天気',true]);c.onend();
        check(!f.results[4].autoEligible,'default manual');
        f.begin({silenceMs:500});const d=f.instances[5];d.onstart();d.result(['天気',true]);d.onspeechstart();d.result(['天気',true]);d.onend();
        check(!f.results[5].autoEligible,'resumed speech without new final cannot auto-submit old text');
        f.begin({silenceMs:500});const h=f.instances[6];h.onstart();h.result(['天気',true]);h.onspeechend();f.d.hidden=true;f.docEvents.get('visibilitychange')();h.onend();f.advance(1000);
        check(!f.results[6].autoEligible&&!h.stops&&f.timers.size===0,'hide cancels pending automatic stop');
    }
    {
        const row=(...items)=>Object.assign(items,{isFinal:true});
        const f=fixture({standard:true}),seen=[];
        const opts={mode:'command',silenceMs:500,onAudioStart(){},onSkynetAlternatives:data=>seen.push(data)};
        f.begin(opts);
        const r=f.instances[0];r.onstart();
        check(r.maxAlternatives===3&&!r.continuous,'opted-in wake turn requests up to three');
        const first=row({transcript:' JR ',confidence:0.25},{transcript:'広電',confidence:1},
            {transcript:'更新',confidence:0},{transcript:'ignored',confidence:1});
        const second=row({transcript:'は動いてる？'},{transcript:'は遅れてる？',confidence:NaN});
        r.onresult({results:[first]});
        r.onresult({results:[first,second]});
        check(!seen.length&&f.interim.at(-1).final==='JR は動いてる？','no alternatives in interim events');
        r.onend();r.onend();
        const data=seen[0],done=f.results[0];
        check(seen.length===1&&data.segments.length===2&&data.segments[0].length===3,'final segments are separate and bounded');
        check(data.segments[0].map(x=>x.text).join(',')==='JR,広電,更新'&&data.segments[0][2].confidence===0,'rank, text and zero confidence preserved');
        check(data.segments[1].every(x=>x.confidence===null),'missing and invalid confidence are not scores');
        check(done.transcript==='JR は動いてる？'&&done.autoEligible&&data.transcript===done.transcript&&
            !JSON.stringify(done).includes('広電')&&!('segments' in done),'completion only receives first choices');
        for(const reason of ['interim','empty','abort','error','resumed']){
            f.begin(opts);
            const n=f.instances.at(-1);n.onstart();
            if(reason==='interim')n.result(['今日',true],['天気',false]);
            else if(reason==='empty')n.onresult({results:[row({transcript:''},{transcript:'更新'})]});
            else n.onresult({results:[first]});
            if(reason==='abort')f.engine.abort();
            if(reason==='error')n.onerror({error:'network'});
            if(reason==='resumed')n.onspeechstart();
            n.onend();n.onresult({results:[first]});
            check(!f.results.at(-1).autoEligible&&seen.length===1,'no diagnostic or promotion on '+reason);
        }
        let accessed=0;
        const unrequested=row({transcript:'下書き',get confidence(){accessed++;return 1;}});
        Object.defineProperty(unrequested,1,{get(){accessed++;return {transcript:'更新'};}});
        for(const extra of [{mode:'command'}, {...opts,mode:'dictation',silenceMs:0}, {...opts,onAudioStart:null}]){
            f.begin(extra);
            const n=f.instances.at(-1);n.onstart();n.onresult({results:[unrequested]});n.onend();
            check(n.maxAlternatives===1&&!accessed&&seen.length===1&&f.results.at(-1).transcript==='下書き','non-wake consumers never inspect extra data');
        }
        const g=fixture({local:true});
        Object.defineProperty(g.w.webkitSpeechRecognition.prototype,'maxAlternatives',{
            set(v){if(v!==1)throw Error('unsupported');this.limit=v;}
        });
        g.begin({...opts,recognitionMode:'local'});
        const local=g.instances[0];local.onstart();local.result(['広電',true]);local.onend();
        check(local.limit===1&&local.processLocally&&seen.at(-1).segments[0].length===1&&g.results[0].autoEligible,'unsupported alternatives keep the original local session');
        f.begin({...opts,onSkynetAlternatives(){throw Error('display failure');}});
        const last=f.instances.at(-1);last.onstart();
        last.onresult({results:[row({transcript:'予定',get confidence(){throw Error('score');}},
            {get transcript(){throw Error('alternative');}})]});
        last.onend();
        check(f.results.at(-1).transcript==='予定'&&f.results.at(-1).autoEligible&&f.engine.state().state==='IDLE','optional metadata or consumer failures cannot affect first choice or lease');
    }
    return count;
}
runTests((window, document) => { vm.runInNewContext(audioSource + '\n' + source, {window, document}); return window.IGuguruVoiceEngine; }).then(count=>console.log('PASS: Voice recognition engine (' + count + ' assertions)')).catch(e=>{console.error(e);process.exitCode=1;});
