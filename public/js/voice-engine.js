(function installVoiceRecognition(window, document) {
    'use strict';
    if (window.IGuguruVoiceEngine) return;
    // Page-scoped recognition lifecycle. Native browser speech services only; no application API calls, persistence or parsing.
    // Native end is required before releasing the microphone lease.
    const audio = window.IGuguruVoiceAudio;
    const limits = Object.freeze({start:10000, command:20000, dictation:60000, stop:5000});
    let pageSuspended = false;
    const errors = Object.freeze({
        'audio-capture': 'マイクが見つかりません。接続を確認してください。',
        'not-allowed': 'ブラウザーのサイト設定でマイクを許可してください。',
        'service-not-allowed': '音声認識サービスを利用できません。',
        'no-speech': '音声を認識できませんでした。',
        'language-not-supported': 'このブラウザーは日本語の音声入力に対応していません。',
        network: '音声認識サービスに接続できませんでした。',
        aborted: '音声認識を中断しました。',
        'start-failed': '音声認識を開始できませんでした。',
        'stop-failed': '音声認識を確定できませんでした。',
        'start-timeout': 'マイクの開始がタイムアウトしました。',
        'recognition-timeout': '音声認識の制限時間を超えました。認識結果は破棄しました。',
        'stop-timeout': '音声認識の終了を確認できません。ページを再読み込みしてください。',
        'page-hidden': '画面が非表示になったため音声認識を中断しました。',
        'native-busy': '読み上げ中のため音声入力を中断しました。',
        'local-unsupported': '端末内認識を利用できません。外部認識には切り替えていません。'
    });
    let active = null;
    let sequence = 0;
    function constructor() {
        return window.SpeechRecognition || window.webkitSpeechRecognition;
    }
    function capability() {
        if (!window.isSecureContext) return {available:false, code:'insecure-context'};
        if (typeof constructor() !== 'function') return {available:false, code:'unsupported'};
        const policy = document.permissionsPolicy || document.featurePolicy;
        try {
            if (policy && typeof policy.allowsFeature === 'function' &&
                policy.allowsFeature('microphone') === false) return {available:false, code:'policy-blocked'};
        } catch (ignore) { /* Browser start/error remains authoritative. */ }
        return {available:true, code:null};
    }
    function localCapability() {
        const base=capability();
        if(!base.available)return base;
        const Recognition=constructor();
        try {
            if(!('processLocally' in Recognition.prototype)||typeof Recognition.available!=='function')
                return {available:false,code:'local-unsupported'};
            const policy=document.permissionsPolicy||document.featurePolicy;
            // Older policy interfaces do not know the new feature. Only query it
            // when explicitly listed; the native availability API is authoritative.
            if(typeof policy?.features==='function'&&policy.features().includes('on-device-speech-recognition')&&
                policy.allowsFeature('on-device-speech-recognition')===false)return {available:false,code:'local-policy-blocked'};
        }catch(ignore){return {available:false,code:'local-unsupported'};}
        return {available:true,code:null};
    }
    let packOperation=null;
    async function packStatus(install=false,signal){
        if(hidden(signal))return 'page-hidden';
        if(active||packOperation)return 'busy';
        const supported=localCapability();
        if(!supported.available)return supported.code;
        const Recognition=constructor();
        if(install&&typeof Recognition.install!=='function')return 'local-install-unsupported';
        const operation={};packOperation=operation;
        const options=()=>({langs:['ja-JP'],processLocally:true});
        let timer;
        const native=Promise.resolve().then(async()=>{
            if(hidden(signal)||active)return 'page-hidden';
            if(install){
                if(await Recognition.install(options())!==true)return 'local-install-failed';
                if(hidden())return 'page-hidden';
            }
            const state=await Recognition.available(options());
            return ['available','downloadable','downloading','unavailable'].includes(state)?state:'local-check-failed';
        }).catch(()=> 'local-check-failed').finally(()=>{if(packOperation===operation)packOperation=null;});
        // Time out the caller, not the browser download. Keep the operation
        // reserved until the native promise actually settles.
        const timeout=new Promise(resolve=>{timer=window.setTimeout(()=>resolve('local-check-timeout'),install?120000:10000);});
        try{return await Promise.race([native,timeout]);}
        finally{window.clearTimeout(timer);}
    }
    function hidden(signal) {
        return pageSuspended || (signal ? !audio?.allowed?.(signal) : document.hidden === true);
    }
    function clock() {
        return window.performance && typeof window.performance.now === 'function'
            ? window.performance.now() : window.Date.now();
    }
    function clearWatch(s) {
        if (s.timer !== null) window.clearTimeout(s.timer);
        s.timer = null;
        s.deadline = null;
    }
    function watch(s, ms, callback) {
        clearWatch(s);
        const deadline = {mono:clock()+ms, wall:window.Date.now()+ms, callback};
        s.deadline = deadline;
        s.timer = window.setTimeout(function () {
            if (active !== s || s.deadline !== deadline) return;
            checkDeadline(s);
        },ms);
    }
    function checkDeadline(s) {
        const d=s.deadline;
        if (!d) return true;
        if (clock() < d.mono && window.Date.now() < d.wall) return true;
        clearWatch(s);
        d.callback();
        return false;
    }
    function clearSilence(s){if(s.silenceTimer!==null)window.clearTimeout(s.silenceTimer);s.silenceTimer=null;}
    function stopWatch(s) {
        clearSilence(s);
        watch(s,limits.stop,function () {
            if (!s.discarded) discard(s,'error','stop-timeout');
            else block(s);
        });
    }
    function block(s) {
        if (active !== s || s.state === 'BLOCKED') return;
        clearWatch(s);
        s.final=[];
        // Never claim the microphone is free merely because an event is missing.
        transition(s,'BLOCKED');
        if (active !== s) return;
        report(s,'error','stop-timeout','');
        // A late native end can still release the lease, but cannot return text.
    }
    function eventAllowed(s) {
        if (active !== s) return false;
        if (hidden(s.signal) && !s.discarded) discard(s,'cancelled','page-hidden');
        if (active === s && !s.discarded && audio.nativeSpeechBusy()) discard(s,'cancelled','native-busy');
        if (active !== s || !checkDeadline(s)) return false;
        return active === s;
    }
    function notify(s, name, value) {
        const fn = s.callbacks[name];
        if (typeof fn === 'function') {
            try { fn(value); } catch (ignore) { /* Consumer errors must not strand the microphone. */ }
        }
    }
    function state() {
        return active ? {state:active.state, sessionId:active.id, mode:active.mode}
            : {state:'IDLE', sessionId:null, mode:null};
    }
    function transition(s, next) {
        if (active !== s || s.state === next) return;
        s.state = next;
        audio.update(s.lease,next);
        notify(s,'onState',state());
    }
    // Each final result is a separate segment. Never combine or re-rank its alternatives.
    function diagnosticCandidates(result,first){
        const rows=[];
        for(let i=0;i<3;i++){
            let text=first,confidence=null;
            if(i){
                try{
                    if(!(i<result.length))break;
                    const value=result[i]?.transcript;
                    text=typeof value==='string'?value.trim():'';
                }catch(ignore){continue;}
                if(!text)continue;
            }
            try{
                const value=result[i].confidence;
                if(Number.isFinite(value)&&value>=0&&value<=1)confidence=value;
            }catch(ignore){/* Optional metadata must not interrupt recognition. */}
            rows.push({rank:i+1,text,confidence});
        }
        return rows;
    }
    function report(s,outcome,code,transcript) {
        if (s.reported) return;
        s.reported=true;
        const segments=s.segments;
        s.segments=null;
        if(segments&&outcome==='success'&&!s.hasInterim&&!s.awaitingResult){
            notify(s,'onSkynetAlternatives',{transcript,segments:segments.filter(Boolean)});
        }
        notify(s,'onComplete',{sessionId:s.id, mode:s.mode, outcome, code:code || null,
            message:code ? (errors[code] || '音声認識を開始または継続できませんでした。') : '',
            transcript,autoEligible:outcome==='success'&&s.silenceMs>0&&!s.hasInterim&&!s.awaitingResult});
    }
    function complete(s, outcome, code) {
        if (active !== s) return;
        const transcript = outcome === 'success' ? s.final.filter(Boolean).join(' ').trim() : '';
        if (outcome === 'success' && !transcript) { outcome = 'error'; code = 'no-speech'; }
        clearWatch(s);clearSilence(s);
        active = null;
        audio.release(s.lease);
        s.final = [];
        // Terminal notification belongs to this session, even if a consumer starts another.
        notify(s,'onState',state());
        report(s,outcome,code,transcript);
    }
    function discard(s, outcome, code) {
        if (active !== s || s.discarded) return false;
        s.discarded = true;
        s.outcome = outcome;
        s.code = code;
        s.final = [];
        s.segments=null;
        stopWatch(s);
        transition(s,'STOPPING');
        if (active !== s) return true;
        if (!s.invoked) { complete(s,outcome,code); return true; }
        // Never unlock on abort() return/throw: only the browser end event confirms release.
        try { s.rec.abort(); } catch (ignore) {}
        return true;
    }
    function start(options) {
        const opts = options || {};
        if (active) return {ok:false, code:active.state === 'BLOCKED' ? 'stop-timeout' : 'busy'};
        const signal=opts.mode==='command'?opts.standbySignal:undefined;
        if (hidden(signal)) return {ok:false, code:'page-hidden'};
        const supported = capability();
        if (!supported.available) return {ok:false, code:supported.code};
        const mode = opts.mode === undefined ? 'command' : opts.mode;
        if (mode !== 'command' && mode !== 'dictation') return {ok:false, code:'invalid-mode'};
        const silenceMs=opts.silenceMs??0;
        if(!Number.isInteger(silenceMs)||silenceMs<0||silenceMs>3000||(silenceMs!==0&&(silenceMs<500||silenceMs%500!==0||mode!=='command')))return {ok:false,code:'invalid-silence'};
        const recognitionMode=opts.recognitionMode===undefined?'standard':opts.recognitionMode;
        if(!['standard','local'].includes(recognitionMode))return {ok:false,code:'invalid-recognition-mode'};
        if(recognitionMode==='local'){
            const local=localCapability();if(!local.available)return {ok:false,code:local.code};
            if(packOperation)return {ok:false,code:'busy'};
        }
        if (!audio) return {ok:false, code:'audio-unavailable'};
        const claim=audio.acquire('recognition',signal);
        if (!claim.ok) return claim;
        const diagnose=opts.mode==='command'&&typeof opts.onAudioStart==='function'&&typeof opts.onSkynetAlternatives==='function';
        let rec;
        try {
            const Recognition = constructor();
            rec = new Recognition();
            if(recognitionMode==='local'){
                if(!('processLocally' in rec)){audio.release(claim.lease);return {ok:false,code:'local-unsupported'};}
                rec.processLocally=true;
                if(rec.processLocally!==true){audio.release(claim.lease);return {ok:false,code:'local-unsupported'};}
            }
            rec.lang = 'ja-JP';
            rec.continuous = mode === 'dictation' && opts.continuous !== false;
            rec.interimResults = true;
            rec.maxAlternatives = 1;
            if(diagnose){
                try{rec.maxAlternatives=3;}catch(ignore){/* Keep the single-result default. */}
            }
        } catch (ignore) { audio.release(claim.lease); return {ok:false, code:'start-failed'}; }
        const s = {id:++sequence, mode, rec, signal, lease:claim.lease, state:'STARTING', invoked:false,
            discarded:false, reported:false, outcome:null, code:null, final:[], timer:null, deadline:null,
            silenceMs,silenceTimer:null,hasInterim:false,awaitingResult:false,heardSpeech:false,speechBaseline:'',
            callbacks:{onState:opts.onState,onInterim:opts.onInterim,onComplete:opts.onComplete}};
        if(diagnose){
            s.segments=[];
            s.callbacks.onSkynetAlternatives=opts.onSkynetAlternatives;
        }
        // Only requested by a wake question. Capture and service start can
        // arrive in either order. Never signal readiness on a timer alone.
        let captured=false;
        function reportCapture(){
            if(!captured||active!==s||s.discarded||s.state!=='LISTENING'||s.heardSpeech||s.hasInterim)return;
            notify(s,'onAudioStart',{sessionId:s.id});
            s.callbacks.onAudioStart=null;
        }
        if(mode==='command'&&typeof opts.onAudioStart==='function'){
            s.callbacks.onAudioStart=opts.onAudioStart;
            const capture=()=>{
                if(captured||!s.invoked||!eventAllowed(s)||s.discarded)return;
                captured=true;
                reportCapture();
            };
            // A missing optional event must not strand the recognition lease.
            try{rec.onaudiostart=capture;}catch(ignore){}
        }
        rec.onstart = function () {
            if (!eventAllowed(s) || s.discarded || s.state !== 'STARTING') return;
            watch(s,limits[s.mode],function () { discard(s,'error','recognition-timeout'); });
            transition(s,'LISTENING');
            reportCapture();
        };
        // Speech boundary events, not PCM sampling or a second microphone.
        // Native onend may arrive before the configurable grace timer.
        if(silenceMs){
            rec.onspeechstart=()=>{
                if(!eventAllowed(s)||s.discarded||s.state!=='LISTENING')return;
                clearSilence(s);s.heardSpeech=true;s.awaitingResult=true;s.speechBaseline=JSON.stringify(s.final);
            };
            rec.onspeechend=()=>{
                if(!eventAllowed(s)||s.discarded||s.state!=='LISTENING'||!s.heardSpeech)return;
                clearSilence(s);
                s.silenceTimer=window.setTimeout(()=>{
                    s.silenceTimer=null;
                    if(eventAllowed(s)&&!s.discarded&&s.state==='LISTENING')stop(s.id);
                },silenceMs);
            };
        }
        rec.onresult = function (event) {
            if (!eventAllowed(s) || s.discarded || !['LISTENING','STOPPING'].includes(s.state)) return;
            const partial = [];
            // The API supplies the complete result list; final results remain immutable.
            for (let i=0; i<event.results.length; i++) {
                const r=event.results[i];
                const t=String(r[0]?.transcript || '').trim();
                if (r.isFinal) {
                    s.final[i]=t;
                    if(s.segments)s.segments[i]=t?diagnosticCandidates(r,t):null;
                } else if (t) partial.push(t);
            }
            s.hasInterim=partial.length>0;
            if(s.final.some(Boolean)||partial.length)s.heardSpeech=true;
            if(s.final.some(Boolean)&&!s.hasInterim&&(!s.awaitingResult||JSON.stringify(s.final)!==s.speechBaseline))s.awaitingResult=false;
            notify(s,'onInterim',{sessionId:s.id, final:s.final.filter(Boolean).join(' '),
                interim:partial.join(' ')});
        };
        rec.onerror = function (event) {
            if (!eventAllowed(s) || s.discarded) return;
            // Error may precede end; retain ownership until end.
            discard(s,'error',String(event.error || 'unknown'));
        };
        rec.onend = function () {
            if (active !== s) return;
            // Even when the timer was throttled, expired/hidden results cannot commit.
            eventAllowed(s);
            if (active === s) complete(s,s.discarded ? s.outcome : 'success',s.code);
        };
        active=s;
        watch(s,limits.start,function () { discard(s,'error','start-timeout'); });
        notify(s,'onState',state());
        const invoke=()=>{
            // A consumer may cancel synchronously while STARTING is reported.
            if (active !== s || s.discarded || !eventAllowed(s)) return;
            if(recognitionMode==='local'){
                try{if(rec.processLocally!==true)throw Error('local unavailable');}
                catch(ignore){complete(s,'error','local-unsupported');return;}
            }
            s.invoked=true;
            try { rec.start(); }
            catch (ignore) {
                // A synchronous start failure has no accepted recognition session.
                if (active === s && s.state === 'STARTING' && !s.discarded) complete(s,'error','start-failed');
                else if (active === s && !s.discarded) discard(s,'error','start-failed');
            }
        };
        if(audio.whenReady)audio.whenReady(claim.lease,invoke,()=>complete(s,'error','start-failed'));
        else invoke();
        return {ok:true, sessionId:s.id};
    }
    function stop(sessionId) {
        const s=active;
        if (!s || (sessionId !== undefined && sessionId !== s.id) || !eventAllowed(s) || s.state !== 'LISTENING' || s.discarded) return false;
        stopWatch(s);
        transition(s,'STOPPING');
        if (active !== s || s.discarded) return true;
        try { s.rec.stop(); }
        catch (ignore) { discard(s,'error','stop-failed'); }
        return true;
    }
    function abort(sessionId) {
        return active && (sessionId === undefined || active.id === sessionId)
            ? discard(active,'cancelled','aborted') : false;
    }
    function suspend() {
        if (active && !active.discarded) discard(active,'cancelled','page-hidden');
    }
    document.addEventListener('visibilitychange',function () { if (hidden(active?.signal)) suspend(); });
    window.addEventListener('pagehide',function () { pageSuspended=true; suspend(); });
    window.addEventListener('pageshow',function () { pageSuspended=false; });
    window.IGuguruVoiceEngine = Object.freeze({standbyReady:!!audio?.whenReady,capability,localCapability,checkLocal:signal=>packStatus(false,signal),installLocal:()=>packStatus(true),state,start,stop,abort});
})(window, document);
