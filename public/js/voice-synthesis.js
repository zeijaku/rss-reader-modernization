(function installVoiceSynthesis(window,document) {
    'use strict';
    if (window.IGuguruVoiceSynthesis) return;
    const audio=window.IGuguruVoiceAudio;
    const limits=Object.freeze({text:600,start:10000,speech:180000,stop:5000,poll:100});
    const messages=Object.freeze({
        'start-timeout':'読み上げ開始がタイムアウトしました。',
        'speech-timeout':'読み上げが制限時間を超えました。',
        'stop-timeout':'読み上げの終了を確認できません。ページを再読み込みしてください。',
        'speak-failed':'読み上げを開始できませんでした。',
        'page-hidden':'画面が非表示になったため読み上げを中断しました。',
        cancelled:'読み上げを中断しました。'
    });
    let active=null, sequence=0, suspended=false;
    const synth=()=>window.speechSynthesis;
    function capability() {
        const s=synth();
        return typeof window.SpeechSynthesisUtterance==='function' && s &&
            typeof s.speak==='function' && typeof s.cancel==='function' && typeof s.getVoices==='function'
            ? {available:true,code:null} : {available:false,code:'unsupported'};
    }
    function japanese(v) { return /^ja(?:-|$)/i.test(String(v.lang||'').replace(/_/g,'-')); }
    function catalog() {
        try { return capability().available ? Array.from(synth().getVoices()).filter(Boolean) : []; }
        catch (ignore) { return []; }
    }
    function describe(v) {
        return {voiceURI:String(v.voiceURI||''),name:String(v.name||''),lang:String(v.lang||''),
            localService:v.localService===true,default:v.default===true};
    }
    function voices() { return catalog().filter(japanese).map(describe); }
    function onVoicesChanged(fn) {
        const s=synth();
        if (typeof fn!=='function' || !s || typeof s.addEventListener!=='function' ||
            typeof s.removeEventListener!=='function') return function(){};
        const listener=()=>{try { fn(voices()); } catch (ignore) {}};
        s.addEventListener('voiceschanged',listener);
        return ()=>s.removeEventListener('voiceschanged',listener);
    }
    function choose(opts) {
        const all=catalog(), ja=all.filter(japanese);
        const eligible=ja.filter(v=>opts.localOnly!==true || v.localService===true);
        if (opts.voiceURI!==undefined && opts.voiceURI!==null && opts.voiceURI!=='') {
            if(typeof opts.voiceURI!=='string') return {code:'invalid-options'};
            const matches=eligible.filter(v=>v.voiceURI===opts.voiceURI);
            if(matches.length!==1) return {code:opts.localOnly?'local-voice-unavailable':'voice-unavailable'};
            return {voice:matches[0]};
        }
        if (eligible.length) return {voice:eligible.find(v=>v.default===true && v.localService===true) ||
            eligible.find(v=>v.localService===true) || eligible.find(v=>v.default===true) || eligible[0]};
        if (opts.localOnly===true) return {code:'local-voice-unavailable'};
        if (all.length) return {code:'japanese-voice-unavailable'};
        // Some browsers populate the catalog asynchronously. Only non-local-only
        // callers may use the browser's language-selected default in this case.
        return {voice:null};
    }
    function hidden(signal) { return suspended || (signal ? !audio?.allowed?.(signal) : document.hidden===true); }
    function quiet(s) {
        // Missing or indeterminate native flags do not prove release.
        try { return s.speaking===false && s.pending===false && s.paused===false; }
        catch (ignore) { return false; }
    }
    function clock() {
        return window.performance && typeof window.performance.now==='function'
            ? window.performance.now() : window.Date.now();
    }
    function deadline(ms) { return {mono:clock()+ms,wall:window.Date.now()+ms}; }
    function expired(d) { return clock()>=d.mono || window.Date.now()>=d.wall; }
    function notify(s,name,value) {
        try { if(typeof s.callbacks[name]==='function') s.callbacks[name](value); } catch(ignore){}
    }
    function state() {
        return active ? {state:active.state,sessionId:active.id} : {state:'IDLE',sessionId:null};
    }
    function transition(s,next) {
        if(active!==s || s.state===next)return;
        s.state=next;audio.update(s.lease,next);notify(s,'onState',state());
    }
    function clear(s) {
        if(s.timer!==null)window.clearTimeout(s.timer);
        s.timer=null;s.watch=null;
    }
    function watch(s,ms,fn) {
        clear(s);
        const token={};s.watch=token;
        s.timer=window.setTimeout(()=>{
            if(active!==s || s.watch!==token)return;
            s.timer=null;s.watch=null;fn();
        },ms);
    }
    function report(s,outcome,code) {
        if(s.reported)return;
        s.reported=true;
        notify(s,'onComplete',{sessionId:s.id,outcome,code:code||null,
            message:code?(messages[code]||'読み上げを開始または継続できませんでした。'):''});
    }
    function finish(s) {
        if(active!==s)return;
        clear(s);active=null;audio.release(s.lease);
        // Do not retain the utterance or its input after release.
        s.utterance.onstart=null;s.utterance.onend=null;s.utterance.onerror=null;
        s.utterance=null;
        notify(s,'onState',state());
        report(s,s.outcome,s.code);
    }
    function released(s) {
        return !s.invoked || (!s.cancelling && (s.terminalSeen||s.cancelSucceeded) && quiet(s.native));
    }
    function settle(s) {
        if(active!==s || s.cancelling)return;
        if(released(s)){finish(s);return;}
        if(s.state==='BLOCKED')return;
        if(expired(s.deadline)){
            clear(s);s.outcome='error';s.code='stop-timeout';
            transition(s,'BLOCKED');
            if(active===s)report(s,'error','stop-timeout');
            return;
        }
        watch(s,limits.poll,()=>settle(s));
    }
    function terminate(s,outcome,code,cancel) {
        if(active!==s || s.ending)return;
        s.ending=true;s.outcome=outcome;s.code=code;
        clear(s);s.deadline=deadline(limits.stop);
        // Keep cancellation atomic even if the browser invokes end/error synchronously.
        s.cancelling=cancel && s.invoked;
        transition(s,'STOPPING');
        if(active!==s)return;
        if(s.cancelling) {
            try { s.native.cancel();s.cancelSucceeded=true; } catch(ignore){}
            s.cancelling=false;
        }
        settle(s);
    }
    function checkLive(s) {
        if(active!==s || s.ending)return false;
        if(hidden(s.signal)){terminate(s,'cancelled','page-hidden',true);return false;}
        if(expired(s.deadline)){
            terminate(s,'error',s.state==='STARTING'?'start-timeout':'speech-timeout',true);
            return false;
        }
        return true;
    }
    function nativeTerminal(s,outcome,code) {
        if(active!==s)return;
        s.terminalSeen=true;
        if(s.ending){settle(s);return;}
        // A hidden or expired session cannot be reported as successful.
        if(hidden(s.signal))terminate(s,'cancelled','page-hidden',false);
        else if(expired(s.deadline))terminate(s,'error',s.state==='STARTING'?'start-timeout':'speech-timeout',false);
        else if(outcome==='success' && s.state!=='SPEAKING')terminate(s,'error','speak-failed',false);
        else terminate(s,outcome,code,false);
    }
    function speak(text,options) {
        if(active && active.state==='BLOCKED')settle(active);
        if(active)return {ok:false,code:active.state==='BLOCKED'?'stop-timeout':'busy'};
        const signal=options?.standbySignal;
        if(hidden(signal))return {ok:false,code:'page-hidden'};
        const support=capability();if(!support.available)return {ok:false,code:support.code};
        const native=synth();
        if(!quiet(native))return {ok:false,code:'native-busy'};
        const opts=options||{};
        if(typeof text!=='string'||!text.trim()||Array.from(text).length>limits.text)return {ok:false,code:'invalid-text'};
        const settings={rate:opts.rate===undefined?1:opts.rate,pitch:opts.pitch===undefined?1:opts.pitch,
            volume:opts.volume===undefined?1:opts.volume};
        if((opts.localOnly!==undefined && typeof opts.localOnly!=='boolean') ||
            !Number.isFinite(settings.rate)||settings.rate<0.5||settings.rate>2 ||
            !Number.isFinite(settings.pitch)||settings.pitch<0.5||settings.pitch>2 ||
            !Number.isFinite(settings.volume)||settings.volume<0||settings.volume>1)return {ok:false,code:'invalid-options'};
        const chosen=choose(opts);if(chosen.code)return {ok:false,code:chosen.code};
        if(!audio)return {ok:false,code:'audio-unavailable'};
        const claim=audio.acquire('synthesis',signal);if(!claim.ok)return claim;
        let u;
        try {
            u=new window.SpeechSynthesisUtterance(text.trim());
            u.lang='ja-JP';
            if(chosen.voice)u.voice=chosen.voice;
            u.rate=settings.rate;u.pitch=settings.pitch;u.volume=settings.volume;
        } catch(ignore){audio.release(claim.lease);return {ok:false,code:'speak-failed'};}
        const s={id:++sequence,state:'STARTING',signal,native,utterance:u,lease:claim.lease,invoked:false,ending:false,
            terminalSeen:false,cancelSucceeded:false,cancelling:false,reported:false,timer:null,watch:null,
            deadline:deadline(limits.start),callbacks:{onState:opts.onState,onComplete:opts.onComplete}};
        u.onstart=()=>{
            if(!checkLive(s)||s.state!=='STARTING')return;
            s.deadline=deadline(limits.speech);
            watch(s,limits.speech,()=>checkLive(s));
            transition(s,'SPEAKING');
        };
        u.onend=()=>nativeTerminal(s,'success',null);
        u.onerror=e=>nativeTerminal(s,'error',String(e.error||'speak-failed'));
        active=s;
        watch(s,limits.start,()=>checkLive(s));
        notify(s,'onState',state());
        const invoke=()=>{
            if(!checkLive(s))return;
            // Recheck after waiting for another tab to release its microphone.
            if(!quiet(native)){terminate(s,'error','native-busy',false);return;}
            s.invoked=true;
            try { native.speak(u); }
            catch(ignore) { terminate(s,'error','speak-failed',true); }
        };
        if(audio.whenReady)audio.whenReady(claim.lease,invoke,()=>terminate(s,'error','speak-failed',false));
        else invoke();
        return {ok:true,sessionId:s.id};
    }
    function stop(sessionId) {
        const s=active;
        if(!s || s.ending || (sessionId!==undefined && sessionId!==s.id))return false;
        terminate(s,'cancelled','cancelled',true);return true;
    }
    function suspend() {
        if(active && !active.ending)terminate(active,'cancelled','page-hidden',true);
    }
    document.addEventListener('visibilitychange',()=>{if(hidden(active?.signal))suspend();});
    window.addEventListener('pagehide',()=>{suspended=true;suspend();});
    window.addEventListener('pageshow',()=>{suspended=false;});
    window.IGuguruVoiceSynthesis=Object.freeze({standbyReady:!!audio?.whenReady,capability,voices,onVoicesChanged,state,speak,stop});
})(window, document);
