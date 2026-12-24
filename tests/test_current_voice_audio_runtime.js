'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const read=name=>fs.readFileSync(path.join(__dirname,'../public/js',name+'.js'),'utf8');
const audio=read('voice-audio'),recognition=read('voice-engine'),synthesis=read('voice-synthesis');
function testAudio(load){
    let count=0;
    function check(ok,msg){if(!ok)throw Error(msg);count++;}
    function fixture(opts={}){
        let now=0,id=0;
        const timers=new Map(),we=new Map(),de=new Map(),recognitions=[],utterances=[],rr=[],sr=[];
        const add=(m,n,f)=>{if(!m.has(n))m.set(n,[]);m.get(n).push(f);};
        const dispatch=(m,n)=>{for(const f of m.get(n)||[])f();};
        const d={hidden:false,addEventListener:(n,f)=>add(de,n,f)};
        const native={speaking:false,pending:false,paused:false,
            getVoices(){return [{voiceURI:'ja',name:'日本語',lang:'ja-JP',localService:true}];},
            speak(u){utterances.push(u);this.pending=true;if(opts.speakThrows)throw Error('speak');},
            cancel(){if(opts.cancelThrows)throw Error('cancel');if(!opts.cancelPending){this.speaking=false;this.pending=false;}}
        };
        class Rec{
            constructor(){if(opts.recCtorThrows)throw Error('ctor');recognitions.push(this);}
            start(){if(opts.recStartThrows)throw Error('start');}
            stop(){if(opts.syncStop)this.onend();}
            abort(){if(opts.syncAbort)this.onend();}
        }
        class U{constructor(text){if(opts.utterCtorThrows)throw Error('ctor');this.text=text;}}
        const w={isSecureContext:true,SpeechRecognition:Rec,SpeechSynthesisUtterance:U,speechSynthesis:native,
            performance:{now:()=>now},Date:{now:()=>now},
            setTimeout(fn,ms){const key=++id;timers.set(key,{fn,at:now+ms});return key;},
            clearTimeout:key=>timers.delete(key),addEventListener:(n,f)=>add(we,n,f)};
        load(w,d,opts.noAudio);
        const a=w.IGuguruVoiceAudio,r=w.IGuguruVoiceEngine,s=w.IGuguruVoiceSynthesis;
        const rec=(extra={})=>r.start({onComplete:x=>rr.push(x),...extra});
        const speak=(extra={})=>s.speak('回答です',{onComplete:x=>sr.push(x),...extra});
        function advance(ms){
            const end=now+ms;
            while(true){const next=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;now=next[1].at;timers.delete(next[0]);next[1].fn();}
            now=end;
        }
        function rStart(){recognitions.at(-1).onstart();}
        function rEnd(){recognitions.at(-1).onend();}
        function rResult(){recognitions.at(-1).onresult({results:[Object.assign([{transcript:'天気'}],{isFinal:true})]});}
        function sStart(){native.pending=false;native.speaking=true;utterances.at(-1).onstart();}
        function sEnd(){native.pending=false;native.speaking=false;utterances.at(-1).onend();}
        return {a,r,s,w,d,native,rr,sr,recognitions,utterances,rec,speak,advance,rStart,rEnd,rResult,sStart,sEnd,dispatch:n=>dispatch(we,n),visibility:()=>dispatch(de,'visibilitychange')};
    }
    {
        const f=fixture({noAudio:true});
        check(f.rec().code==='audio-unavailable'&&f.speak().code==='audio-unavailable','missing coordinator fails closed');
        check(!f.recognitions.length&&!f.utterances.length,'missing coordinator no native invocation');
    }
    {
        const f=fixture();
        check(f.a.state().state==='IDLE'&&f.a.state().owner===null,'initial state');
        check(f.rec().ok&&f.a.state().owner==='recognition'&&f.a.state().state==='STARTING','recognition acquires');
        check(f.speak().code==='recognition-busy'&&!f.utterances.length,'recognition startup excludes synthesis');
        f.rStart();check(f.a.state().state==='LISTENING'&&f.speak().code==='recognition-busy','listening excludes synthesis');
        f.r.stop();check(f.a.state().state==='STOPPING'&&f.speak().code==='recognition-busy','recognition stop retains lease');
        f.rEnd();check(f.a.state().state==='IDLE','native recognition end releases');
        check(f.speak().ok&&f.a.state().owner==='synthesis','synthesis acquires');
        check(f.rec().code==='synthesis-busy'&&f.recognitions.length===1,'synthesis startup excludes recognition');
        f.sStart();check(f.a.state().state==='SPEAKING'&&f.rec().code==='synthesis-busy','speaking excludes recognition');
        f.sEnd();check(f.a.state().state==='IDLE'&&f.rec().ok,'synthesis release allows recognition');
        f.r.abort();f.rEnd();
    }
    {
        const f=fixture();f.rec();f.r.abort();f.advance(5000);
        check(f.a.state().state==='BLOCKED'&&f.speak().code==='audio-blocked','recognition blocked retains shared lease');
        check(f.rr.length===1&&f.rr[0].code==='stop-timeout','recognition blocked reports');
        f.rEnd();check(f.a.state().state==='IDLE'&&f.speak().ok,'late recognition end enables synthesis');
        f.sStart();f.sEnd();
        check(f.rr.length===1&&f.sr.length===1,'late release no duplicate completion');
    }
    {
        const f=fixture({cancelPending:true});f.speak();f.sStart();f.s.stop();
        check(f.a.state().state==='STOPPING'&&f.rec().code==='synthesis-busy','synthesis stopping retains lease');
        f.advance(5000);check(f.a.state().state==='BLOCKED'&&f.rec().code==='audio-blocked','synthesis blocked retains shared lease');
        f.sEnd();check(f.a.state().state==='IDLE'&&f.rec().ok,'late synthesis end allows microphone');
        f.r.abort();f.rEnd();
    }
    {
        const f=fixture();let handoff;
        f.rec({onComplete:result=>{if(result.outcome==='success')handoff=f.speak();}});
        f.rStart();f.rResult();f.rEnd();check(handoff?.ok&&f.a.state().owner==='synthesis','completion callback can hand off');
        f.sStart();f.sEnd();
        let reverse;
        f.speak({onComplete:result=>{if(result.outcome==='success')reverse=f.rec();}});
        f.sStart();f.sEnd();check(reverse?.ok&&f.a.state().owner==='recognition','reverse handoff');
        f.r.abort();f.rEnd();
    }
    {
        const f=fixture();let cross;
        f.rec({onState:n=>{if(n.state==='STARTING')cross=f.speak();}});
        check(cross?.code==='recognition-busy','reentrant recognition startup blocked');
        f.r.abort();f.rEnd();
        f.speak({onState:n=>{if(n.state==='STARTING')cross=f.rec();}});
        check(cross?.code==='synthesis-busy','reentrant synthesis startup blocked');f.s.stop();
        f.rec({onState:n=>{if(n.state==='STARTING')f.r.abort();}});
        check(f.a.state().state==='IDLE'&&f.speak().ok,'pre-native cancellation releases lease');f.s.stop();
    }
    {
        const f=fixture();
        for(const flag of ['speaking','pending','paused']){f.native[flag]=true;check(f.rec().code==='native-busy','external speech '+flag);f.native[flag]=false;}
        f.rec();f.rStart();f.rResult();f.native.speaking=true;f.rEnd();
        check(f.rr[0].code==='native-busy'&&!f.rr[0].transcript,'external speech during recognition discards');
        f.native.speaking=false;check(f.rec().ok,'external speech ended');f.r.abort();f.rEnd();
    }
    {
        const f=fixture({syncAbort:true});let cross;
        f.rec({onComplete:()=>{cross=f.speak();}});
        f.dispatch('pagehide');
        check(cross?.code==='page-hidden'&&f.a.state().state==='IDLE','pagehide cross callback cannot start');
        check(f.rec().code==='page-hidden'&&f.speak().code==='page-hidden','pagehide excludes both');
        f.dispatch('pageshow');check(f.speak().ok,'explicit start after pageshow');f.sStart();
        f.d.hidden=true;f.visibility();check(f.a.state().state==='IDLE'&&f.rec().code==='page-hidden','hidden cancellation');
        f.d.hidden=false;f.visibility();check(f.a.state().state==='IDLE','no auto resume');
    }
    {
        const f=fixture({recCtorThrows:true});check(f.rec().code==='start-failed'&&f.speak().ok,'recognition constructor failure releases');f.s.stop();
        const g=fixture({utterCtorThrows:true});check(g.speak().code==='speak-failed'&&g.rec().ok,'utterance constructor failure releases');g.r.abort();g.rEnd();
        const h=fixture({recStartThrows:true});h.rec();check(h.a.state().state==='IDLE'&&h.speak().ok,'recognition start throw releases');h.s.stop();
        const j=fixture({speakThrows:true});j.speak();check(j.a.state().state==='IDLE'&&j.rec().ok,'synthesis speak throw releases after cancel');j.r.abort();j.rEnd();
    }
    {
        const f=fixture();const first=f.a.acquire('recognition');
        check(first.ok&&f.a.release(first.lease),'lease acquire/release');
        const second=f.a.acquire('synthesis');
        check(second.ok&&!f.a.release(first.lease)&&!f.a.update(first.lease,'BLOCKED'),'stale lease cannot affect new owner');
        check(f.a.state().owner==='synthesis'&&f.a.state().state==='STARTING','new lease unchanged');
        f.a.release(second.lease);
        check(f.a.acquire('bad').code==='invalid-owner','unknown owner rejected');
    }
    return count;
}
const count=testAudio((window,document,noAudio)=>vm.runInNewContext((noAudio?'':audio)+'\n'+recognition+'\n'+synthesis,{window,document}));
console.log('PASS: Shared voice audio lease ('+count+' assertions)');
