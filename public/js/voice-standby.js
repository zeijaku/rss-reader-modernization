(function installVoiceStandby(window,document){
    'use strict';
    if(window.IGuguruVoiceStandby||!window.isSecureContext||!window.BroadcastChannel)return;
    let channel;
    try{channel=new BroadcastChannel('iguguru.skynet.control');}catch(ignore){return;}
    // Logout can originate on a non-dashboard page. No audio or identity on the channel.
    let invalid=false,current=null;
    function invalidate(){
        invalid=true;
        if(current)stop('認証状態が変わりました。ページを再読み込みしてください。');
    }
    function logout(){invalidate();channel.postMessage('logout');}
    document.addEventListener('submit',event=>{
        if(event.target?.matches('form.drawer-logout-form'))logout();
    },true);
    window.jQuery?.(document).on('ajaxError.skynetStandby',(event,xhr,settings)=>{
        if([401,403].includes(xhr?.status)&&settings?.url?.includes('api_v1.php'))logout();
    });
    const modal=document.getElementById('voiceAssistantModal');
    const panel=modal?.querySelector('[data-standby-seconds]');
    if(!panel||!navigator.locks?.request||!navigator.mediaDevices?.getUserMedia)return;
    const get=name=>document.querySelector('[data-voice-standby-'+name+']');
    const start=get('start'),cancel=get('stop'),quick=get('quick'),status=get('status');
    const audioLock='iguguru.skynet.audio';
    const lifetime=Number(panel.dataset.standbySeconds)*1000;
    const expiryNotice='待機期限に達しました。ページを再読み込みしてください。';
    const remaining=()=>lifetime-Math.max(performance.now(),Date.now()-performance.timeOrigin);
    function show(message,paused=false){
        start.hidden=!!current;
        cancel.hidden=quick.hidden=!current;
        quick.textContent=paused?'一時停止中・マイク待機を終了':'マイク待機を停止';
        status.textContent=message;
    }
    function releaseCapture(s){
        clearTimeout(s.resume);
        const capture=s.capture;
        s.capture=null;
        if(!capture)return;
        capture.stream?.getTracks().forEach(track=>track.stop());
        capture.release?.();
    }
    function stop(message='マイク待機は停止中です。'){
        const s=current;
        current=null;
        if(s){
            clearTimeout(s.expiry);
            releaseCapture(s);
            s.release?.();
        }
        show(message);
    }
    function live(s){
        if(current!==s)return false;
        if(invalid||!(remaining()>0)||!panel.isConnected){stop(expiryNotice);return false;}
        return true;
    }
    function pause(){
        if(!current)return;
        releaseCapture(current);
        show('音声処理のためマイク待機を一時停止しています。',true);
    }
    function resume(){
        const s=current;
        if(!s||s.capture)return;
        clearTimeout(s.resume);
        // Leave a quiet interval after the native service is actually idle.
        s.resume=setTimeout(()=>capture(s),800);
    }
    channel.onmessage=({data})=>{
        if(data==='logout')invalidate();
        if(data==='yield')pause();
        if(data==='idle')resume();
    };
    // Foreground users share this lock. Only passive capture requires exclusivity.
    // BroadcastChannel requests release, the lock proves it happened before start.
    async function foreground(invoke){
        const controller=new AbortController();
        const timeout=setTimeout(()=>controller.abort(),1500);
        try{
            pause();
            const granted=navigator.locks.request(audioLock,{mode:'shared',signal:controller.signal},()=>{
                clearTimeout(timeout);
                return invoke();
            });
            channel.postMessage('yield');
            return await granted;
        }finally{
            clearTimeout(timeout);
            channel.postMessage('idle');
            resume();
        }
    }
    async function capture(s){
        if(!live(s)||s.capture)return;
        const c={};
        s.capture=c;
        try{
            await navigator.locks.request(audioLock,{ifAvailable:true},lock=>{
                if(!live(s)||s.capture!==c)return;
                if(!lock){pause();return;}
                const held=new Promise(resolve=>{c.release=resolve;});
                show('マイクの利用を確認しています。');
                // Permission prompts cannot be cancelled. Dispose of a late grant
                // even if a different standby session has already started.
                navigator.mediaDevices.getUserMedia({audio:true,video:false}).then(stream=>{
                    if(!live(s)||s.capture!==c){stream.getTracks().forEach(track=>track.stop());return;}
                    c.stream=stream;
                    const track=stream.getAudioTracks()[0];
                    const lost=()=>{if(s.capture===c)stop('マイクを利用できないため待機を停止しました。');};
                    if(!track||track.readyState!=='live'||track.muted){lost();return;}
                    track.addEventListener('ended',lost,{once:true});
                    track.addEventListener('mute',lost,{once:true});
                    show('マイク待機中です。呼びかけ判定は行っていません。');
                }).catch(()=>{
                    if(s.capture===c)stop('マイクを利用できません。権限と接続を確認してください。');
                });
                return held;
            });
        }catch(ignore){if(s.capture===c)stop('マイク待機を開始できませんでした。');}
    }
    async function begin(){
        if(invalid||!(remaining()>0)){stop(expiryNotice);return;}
        const s={};
        current=s;
        show('マイク待機の開始を確認しています。');
        s.expiry=setTimeout(()=>{if(current===s)stop(expiryNotice);},remaining());
        try{
            // Retain ownership while suspended so a second tab cannot take over.
            await navigator.locks.request('iguguru.skynet.standby',{ifAvailable:true},lock=>{
                if(!live(s))return;
                if(!lock){stop('別のタブでマイク待機を使用中です。');return;}
                const held=new Promise(resolve=>{s.release=resolve;});
                void capture(s);
                return held;
            });
        }catch(ignore){if(current===s)stop('この環境ではマイク待機を開始できません。');}
    }
    function bind(prefs){
        // A preview may be installed over older cached voice scripts.
        if(!window.IGuguruVoiceEngine?.standbyReady||!window.IGuguruVoiceSynthesis?.standbyReady){
            show('音声機能を更新するため、ページを再読み込みしてください。');return;
        }
        start.disabled=false;
        show('マイク待機は停止中です。');
        start.addEventListener('click',event=>{
            if(!event.isTrusted||current||document.hidden||!modal.classList.contains('show'))return;
            const settings=prefs();
            if(!settings.enabled||settings.recognitionMode==='off'){
                show('音声機能と音声入力を有効にして設定を保存してください。');return;
            }
            void begin();
        });
        for(const button of [cancel,quick])button.addEventListener('click',()=>stop());
    }
    window.addEventListener('storage',event=>{
        if(current&&(!event.key||event.key==='iguguru.voice.settings.v1.'+modal.dataset.voiceOwner))
            stop('別のタブで音声設定が変更されたため待機を停止しました。');
    });
    window.addEventListener('pagehide',()=>stop());
    document.addEventListener('freeze',()=>stop());
    document.addEventListener('visibilitychange',()=>{if(current)live(current);});
    window.IGuguruVoiceStandby=Object.freeze({bind,foreground,stop});
})(window,document);
