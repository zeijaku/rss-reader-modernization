'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/voice-synthesis.js'), 'utf8');
const audioSource = fs.readFileSync(path.join(__dirname, '../public/js/voice-audio.js'), 'utf8');
function runTests(load) {
    let count=0;
    function check(ok,msg){if(!ok)throw Error(msg);count++;}
    function fixture(opts={}) {
        let now=0,wall=0,id=0;
        const timers=new Map(),events=new Map(),docEvents=new Map(),winEvents=new Map(),utterances=[],states=[],results=[];
        const local={voiceURI:'ja-local',name:'日本語端末',lang:'ja-JP',localService:true,default:false};
        const remote={voiceURI:'ja-remote',name:'日本語外部',lang:'ja-JP',localService:false,default:true};
        const en={voiceURI:'en',name:'English',lang:'en-US',localService:true,default:true};
        class Utterance {constructor(text){this.text=text;}}
        const native={speaking:false,pending:false,paused:false,voiceList:[en,remote,local],cancels:0,
            getVoices(){return this.voiceList;},
            addEventListener(n,fn){events.set(n,fn);},
            removeEventListener(n,fn){if(events.get(n)===fn)events.delete(n);},
            speak(u){utterances.push(u);this.pending=true;if(opts.speakThrows)throw Error('speak');},
            cancel(){this.cancels++;if(opts.cancelThrows)throw Error('cancel');if(!opts.cancelPending){this.pending=false;this.speaking=false;const u=utterances.at(-1);if(opts.syncCancel&&u?.onerror)u.onerror({error:'interrupted'});}}
        };
        const w={speechSynthesis:native,SpeechSynthesisUtterance:opts.unsupported?undefined:Utterance,performance:{now:()=>now},Date:{now:()=>wall},
            setTimeout(fn,ms){const key=++id;timers.set(key,{fn,at:now+ms});return key;},
            clearTimeout:key=>timers.delete(key),addEventListener:(n,fn)=>winEvents.set(n,fn)};
        const d={hidden:false,addEventListener:(n,fn)=>docEvents.set(n,fn)};
        function advance(ms,run=true){
            if(!run){now+=ms;wall+=ms;return;}
            const end=now+ms;
            while(true){const next=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;
                const at=Math.max(now,next[1].at);wall+=at-now;now=at;timers.delete(next[0]);next[1].fn();}
            wall+=end-now;now=end;
        }
        const engine=load(w,d);
        const speak=(text='今日の天気です。',extra={})=>engine.speak(text,{onState:s=>states.push(s.state),onComplete:r=>results.push(r),...extra});
        const start=()=>{native.pending=false;native.speaking=true;utterances.at(-1).onstart();};
        const end=()=>{native.pending=false;native.speaking=false;utterances.at(-1).onend();};
        return {w,d,engine,native,local,remote,en,utterances,states,results,speak,start,end,advance,timers,events,docEvents,winEvents,wallJump:ms=>{wall+=ms;}};
    }
    {
        const f=fixture({unsupported:true});check(!f.engine.capability().available,'unsupported capability');check(f.speak().code==='unsupported','unsupported safe failure');check(f.engine.voices().length===0,'unsupported catalog');
    }
    {
        const f=fixture();check(f.engine.capability().available,'supported');check(f.engine.voices().length===2,'Japanese catalog');
        check(f.engine.voices().find(v=>v.voiceURI==='ja-local').localService,'local metadata');
        let seen=0;const off=f.engine.onVoicesChanged(v=>{seen=v.length;});f.native.voiceList=[f.local];f.events.get('voiceschanged')();
        check(seen===1,'async voices event');off();check(!f.events.has('voiceschanged'),'unsubscribe');
        f.native.voiceList=[f.en,f.remote,f.local];
        check(f.speak('  天気  ',{rate:1.2,pitch:0.8,volume:0.5}).ok,'speak accepted');
        const u=f.utterances[0];check(u.text==='天気'&&u.lang==='ja-JP'&&u.voice===f.local,'Japanese local preference');
        check(u.rate===1.2&&u.pitch===0.8&&u.volume===0.5,'voice parameters');check(f.engine.state().state==='STARTING'&&f.speak().code==='busy','exclusive starting');
        f.start();check(f.engine.state().state==='SPEAKING','speaking state');f.end();
        check(f.states.join(',')==='STARTING,SPEAKING,STOPPING,IDLE','normal state path');
        check(f.results.length===1&&f.results[0].outcome==='success'&&f.timers.size===0,'normal completion');
        check(!('text' in f.results[0])&&u.onend===null,'no text in completion, handlers cleared');
        check(f.speak('外部',{voiceURI:'ja-remote'}).ok&&f.utterances[1].voice===f.remote,'explicit remote selection');f.start();f.end();
        check(f.speak('端末',{localOnly:true}).ok&&f.utterances[2].voice===f.local,'strict local choice');f.start();f.end();
        check(f.speak('端末',{localOnly:true,voiceURI:'ja-remote'}).code==='local-voice-unavailable','remote rejected for local only');
        check(f.speak('選択',{voiceURI:'missing'}).code==='voice-unavailable','missing explicit voice no fallback');
        f.native.voiceList=[f.en];check(f.speak().code==='japanese-voice-unavailable','no Japanese voice');
        f.native.voiceList=[];check(f.speak('端末',{localOnly:true}).code==='local-voice-unavailable','empty catalog local fails closed');
        check(f.speak().ok&&f.utterances.at(-1).voice===undefined,'empty catalog language default');f.start();f.end();
        f.native.voiceList=[f.remote];check(f.speak('端末',{localOnly:true}).code==='local-voice-unavailable','remote-only catalog rejected');
    }
    {
        const f=fixture();
        for(const text of ['', '   ',null, 'あ'.repeat(601)])check(f.speak(text).code==='invalid-text','invalid text');
        for(const o of [{rate:0},{rate:Infinity},{pitch:3},{volume:-1},{volume:'1'},{localOnly:'true'}])check(f.speak('試験',o).code==='invalid-options','invalid options');
        for(const key of ['pending','speaking','paused']){f.native[key]=true;check(f.speak().code==='native-busy','external '+key);f.native[key]=false;}
        check(f.native.cancels===0&&f.utterances.length===0,'never cancel external speech');
    }
    {
        const f=fixture({syncCancel:true});const first=f.speak();const old=f.utterances[0],lateStart=old.onstart,lateEnd=old.onend,lateError=old.onerror;
        check(f.engine.stop(first.sessionId)&&f.native.cancels===1,'stop before start');
        check(f.results[0].outcome==='cancelled'&&f.engine.state().state==='IDLE','sync cancellation completes once');
        const next=f.speak();f.start();lateStart();lateEnd();lateError({error:'network'});
        check(f.results.length===1&&f.engine.state().state==='SPEAKING','stale native callbacks ignored');
        check(!f.engine.stop(first.sessionId)&&f.native.cancels===1,'stale session stop rejected');
        check(f.engine.stop(next.sessionId)&&f.results[1].outcome==='cancelled','owner stop');
    }
    {
        const f=fixture();f.speak();f.advance(9999);check(f.engine.state().state==='STARTING','startup cap not early');f.advance(1);
        check(f.results[0].code==='start-timeout'&&f.native.cancels===1,'startup timeout cancel');
        f.speak();f.start();f.advance(180000);check(f.results[1].code==='speech-timeout'&&f.native.cancels===2,'speech timeout');
        f.speak();f.start();f.advance(180000,false);f.end();check(f.results[2].code==='speech-timeout','throttled timer late end error');
        f.speak();f.start();f.wallJump(180001);f.end();check(f.results[3].code==='speech-timeout','wall time expiry');
    }
    {
        const f=fixture({cancelPending:true});f.speak();f.start();f.engine.stop();
        check(f.engine.state().state==='STOPPING'&&f.speak().code==='busy','native still speaking retains lease');
        f.advance(5000);check(f.engine.state().state==='BLOCKED'&&f.results[0].code==='stop-timeout','stop timeout blocks');
        check(f.speak().code==='stop-timeout','blocked start refused');f.end();
        check(f.engine.state().state==='IDLE'&&f.results.length===1,'late terminal release no duplicate result');
        f.speak();f.start();f.engine.stop();f.native.speaking=false;f.native.pending=false;f.advance(100);
        check(f.engine.state().state==='IDLE'&&f.results[1].outcome==='cancelled','cancel flag recovery without event');
    }
    {
        const f=fixture({cancelThrows:true});f.speak();f.start();f.engine.stop();f.native.speaking=false;f.advance(5000);
        check(f.engine.state().state==='BLOCKED'&&f.speak().code==='stop-timeout','throwing cancel fails closed even idle flags');
        f.end();check(f.engine.state().state==='IDLE'&&f.results.length===1,'terminal event after throw recovers');
        const g=fixture({speakThrows:true});g.speak();check(g.results[0].code==='speak-failed'&&g.native.cancels===1,'native speak throw cleanup');
    }
    {
        const f=fixture();f.speak();f.start();f.d.hidden=true;f.docEvents.get('visibilitychange')();
        check(f.results[0].code==='page-hidden'&&f.speak().code==='page-hidden','hidden cancel and refusal');
        f.d.hidden=false;f.docEvents.get('visibilitychange')();check(f.utterances.length===1,'no automatic restart');
        f.speak();f.winEvents.get('pagehide')();check(f.results[1].code==='page-hidden'&&f.speak().code==='page-hidden','pagehide cancel');
        f.winEvents.get('pageshow')();check(f.utterances.length===2&&f.speak().ok,'explicit restart only');f.start();f.d.hidden=true;f.end();
        check(f.results[2].code==='page-hidden','hidden late end');
    }
    {
        const f=fixture();f.speak('中断',{onState:s=>{if(s.state==='STARTING')f.engine.stop(s.sessionId);}});
        check(f.utterances.length===0&&f.results[0].outcome==='cancelled','sync callback cancellation before native');
        f.speak('正常',{onState:()=>{throw Error('consumer');}});f.start();f.end();check(f.results[1].outcome==='success','consumer exception isolated');
        check(load(f.w,f.d)===f.engine,'duplicate installation singleton');
        f.speak();f.native.pending=false;f.utterances.at(-1).onerror({error:'network'});
        check(f.results[2].code==='network'&&f.engine.state().state==='IDLE','native error recovery');
    }
    return count;
}
const count = runTests((window, document) => { vm.runInNewContext(audioSource + '\n' + source, {window, document}); return window.IGuguruVoiceSynthesis; });
console.log('PASS: Voice synthesis engine (' + count + ' assertions)');
