(function installVoiceRecognition(window, document) {
    'use strict';
    if (window.IGuguruVoiceEngine) return;
    // D1-A: page-local recognition only. No UI, API calls, persistence or parsing.
    // Lifecycle timeouts and integration with other audio owners follow in D1-B/C.
    const errors = Object.freeze({
        'audio-capture': 'マイクが見つかりません。接続を確認してください。',
        'not-allowed': 'ブラウザーのサイト設定でマイクを許可してください。',
        'service-not-allowed': '音声認識サービスを利用できません。',
        'no-speech': '音声を認識できませんでした。',
        'language-not-supported': 'このブラウザーは日本語の音声入力に対応していません。',
        network: '音声認識サービスに接続できませんでした。',
        aborted: '音声認識を中断しました。',
        'start-failed': '音声認識を開始できませんでした。',
        'stop-failed': '音声認識を確定できませんでした。'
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
        notify(s,'onState',state());
    }
    function complete(s, outcome, code) {
        if (active !== s) return;
        const transcript = outcome === 'success' ? s.final.filter(Boolean).join(' ').trim() : '';
        if (outcome === 'success' && !transcript) { outcome = 'error'; code = 'no-speech'; }
        const result = {sessionId:s.id, mode:s.mode, outcome, code:code || null,
            message:code ? (errors[code] || '音声認識を開始または継続できませんでした。') : '',
            transcript};
        active = null;
        s.final = [];
        // Terminal notification belongs to this session, even if a consumer starts another.
        notify(s,'onState',state());
        notify(s,'onComplete',result);
    }
    function discard(s, outcome, code) {
        if (active !== s || s.discarded) return false;
        s.discarded = true;
        s.outcome = outcome;
        s.code = code;
        s.final = [];
        transition(s,'STOPPING');
        if (active !== s) return true;
        if (!s.invoked) { complete(s,outcome,code); return true; }
        // Never unlock on abort() return/throw: only the browser end event confirms release.
        try { s.rec.abort(); } catch (ignore) {}
        return true;
    }
    function start(options) {
        const opts = options || {};
        if (active) return {ok:false, code:'busy'};
        const supported = capability();
        if (!supported.available) return {ok:false, code:supported.code};
        const mode = opts.mode === undefined ? 'command' : opts.mode;
        if (mode !== 'command' && mode !== 'dictation') return {ok:false, code:'invalid-mode'};
        let rec;
        try {
            const Recognition = constructor();
            rec = new Recognition();
            rec.lang = 'ja-JP';
            rec.continuous = mode === 'dictation';
            rec.interimResults = true;
            rec.maxAlternatives = 1;
        } catch (ignore) { return {ok:false, code:'start-failed'}; }
        const s = {id:++sequence, mode, rec, state:'STARTING', invoked:false,
            discarded:false, outcome:null, code:null, final:[],
            callbacks:{onState:opts.onState,onInterim:opts.onInterim,onComplete:opts.onComplete}};
        rec.onstart = function () {
            if (active === s && !s.discarded && s.state === 'STARTING') transition(s,'LISTENING');
        };
        rec.onresult = function (event) {
            if (active !== s || s.discarded || !['LISTENING','STOPPING'].includes(s.state)) return;
            const partial = [];
            // The API supplies the complete result list; final results remain immutable.
            for (let i=0; i<event.results.length; i++) {
                const r=event.results[i];
                const t=String(r[0]?.transcript || '').trim();
                if (r.isFinal) s.final[i]=t;
                else if (t) partial.push(t);
            }
            notify(s,'onInterim',{sessionId:s.id, final:s.final.filter(Boolean).join(' '),
                interim:partial.join(' ')});
        };
        rec.onerror = function (event) {
            if (active !== s || s.discarded) return;
            // Error may precede end; retain ownership until end.
            discard(s,'error',String(event.error || 'unknown'));
        };
        rec.onend = function () {
            if (active !== s) return;
            complete(s,s.discarded ? s.outcome : 'success',s.code);
        };
        active=s;
        notify(s,'onState',state());
        // A consumer may cancel synchronously while STARTING is reported.
        if (active !== s || s.discarded) return {ok:true, sessionId:s.id};
        s.invoked=true;
        try { rec.start(); }
        catch (ignore) {
            // A synchronous start failure has no accepted recognition session.
            if (active === s && s.state === 'STARTING' && !s.discarded) complete(s,'error','start-failed');
            else if (active === s && !s.discarded) discard(s,'error','start-failed');
        }
        return {ok:true, sessionId:s.id};
    }
    function stop() {
        const s=active;
        if (!s || s.state !== 'LISTENING' || s.discarded) return false;
        transition(s,'STOPPING');
        if (active !== s || s.discarded) return true;
        try { s.rec.stop(); }
        catch (ignore) { discard(s,'error','stop-failed'); }
        return true;
    }
    function abort() {
        return active ? discard(active,'cancelled','aborted') : false;
    }
    window.IGuguruVoiceEngine = Object.freeze({capability,state,start,stop,abort});
})(window, document);
