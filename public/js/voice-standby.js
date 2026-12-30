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
        if([401,403].includes(xhr?.status)&&
           (settings?.url?.includes('api_v1.php')||settings?.url?.includes('calendar_recurrence_api.php')))logout();
    });
    const modal=document.getElementById('voiceAssistantModal');
    const panel=modal?.querySelector('[data-standby-seconds]');
    if(!panel||!navigator.locks?.request||!navigator.mediaDevices?.getUserMedia)return;
    const get=name=>document.querySelector('[data-voice-standby-'+name+']');
    const start=get('start'),cancel=get('stop'),quick=get('quick'),status=get('status');
    const profile=get('profile'),arm=get('arm'),script=document.currentScript;
    const background=get('background'),speed=get('speed');
    const setup=panel.querySelector('[data-voice-skynet]');
    const configuration=get('configuration')||setup;
    const asset=name=>new URL(name+new URL(script.src).search,script.src).href;
    const audioLock='iguguru.skynet.audio';
    const lifetime=Number(panel.dataset.standbySeconds)*1000;
    const expiryNotice='待機期限に達しました。ページを再読み込みしてください。';
    const remaining=()=>lifetime-Math.max(performance.now(),Date.now()-performance.timeOrigin);
    function show(message,paused=false){
        const listening=!!current?.detector;
        if(setup&&!profile.disabled){
            configuration.hidden=!!current;
            arm.disabled=!!current||!profile.files.length;
        }
        start.hidden=!!current;
        cancel.hidden=quick.hidden=!current;
        cancel.textContent=listening?'スカイネットを停止':'マイク待機を停止';
        quick.textContent=paused?'一時停止中・待機を終了':listening?'スカイネット待機中・停止':'マイク待機を停止';
        status.textContent=message;
    }
    function releaseCapture(s){
        clearTimeout(s.resume);
        const capture=s.capture;
        s.capture=null;
        if(!capture)return;
        if(capture.node){
            capture.source.disconnect();
            capture.node.disconnect();
            capture.node.port.postMessage('close');
            s.worker.postMessage({kind:'detach'});
        }
        capture.stream?.getTracks().forEach(track=>track.stop());
        capture.release?.();
    }
    function stop(message='マイク待機は停止中です。'){
        const s=current;
        current=null;
        if(profile)profile.value='';
        if(background)background.checked=false;
        if(speed)speed.checked=false;
        if(s){
            s.turn?.controller.abort();
            clearTimeout(s.expiry);
            releaseCapture(s);
            if(s.detector){
                clearTimeout(s.timeout);
                s.worker?.terminate();
                s.ctx?.close().catch(()=>{});
                s.detector.cancel();
            }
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
        current.turn?.controller.abort();
        releaseCapture(current);
        show('音声処理中です。終了後に待機を再開します。',true);
    }
    function resume(){
        const s=current;
        if(!s?.ready||s.capture||s.turn)return;
        clearTimeout(s.resume);
        // Leave a quiet interval after the native service is actually idle.
        s.resume=setTimeout(()=>capture(s),800);
    }
    channel.onmessage=({data})=>{
        if(data==='logout')invalidate();
        if(data==='yield')pause();
        if(data==='idle')resume();
    };
    // Foreground users share this lock. Standby and its hidden turn remain exclusive.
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
        if(!live(s)||s.capture||s.turn)return;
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
                    if(s.detector)connect(s,c);
                    else show('マイク待機中です。呼びかけ判定は行っていません。');
                }).catch(()=>{
                    if(s.capture===c)stop('マイクを利用できません。権限と接続を確認してください。');
                });
                return held;
            });
        }catch(ignore){if(s.capture===c)stop('マイク待機を開始できませんでした。');}
    }
    function waiting(s){
        show('「スカイネット」を待機中です。検出 '+s.hits+' 回。'+
            (s.speedCorrection?'速度補正オン。':'')+
            (s.background?'別タブでも応答します。':'')+(s.note||''));
        s.note='';
    }
    // A single hidden hit transfers the already exclusive capture lock.
    // The signal is private to that turn. Other tabs can only request yield.
    function allows(signal){
        return !!signal&&current?.turn?.controller.signal===signal&&!signal.aborted&&
            !invalid&&panel.isConnected&&remaining()>0;
    }
    function hold(signal,untilIdle){
        if(!allows(signal))return false;
        current.turn.native=untilIdle;
        return true;
    }
    async function respond(s,at){
        const turn={controller:new AbortController(),release:s.capture.release};
        s.turn=turn;
        s.capture.release=null;
        releaseCapture(s);
        show('別タブでの質問に対応中です。終了後に待機を再開します。',true);
        const signal=turn.controller.signal;
        try{
            await navigator.locks.request('iguguru.skynet.turn',{ifAvailable:true},async lock=>{
                if(!lock||!allows(signal)||!document.hidden||performance.timeOrigin+performance.now()-at>1500)return;
                // A capability probe may outlive a foreground interruption.
                const cancelled=new Promise(resolve=>signal.addEventListener('abort',()=>resolve(''),{once:true}));
                s.note=await Promise.race([s.detector.background(signal,s.ctx),cancelled])||'';
            });
        }catch(ignore){s.note='別タブでの音声処理を開始できませんでした。';}
        finally{
            turn.controller.abort();
            // Abort may return before the native microphone has been released.
            await turn.native;
            turn.release();
            s.turn=null;
            if(live(s))resume();
        }
    }
    function connect(s,c){
        c.id=++s.serial;
        c.source=s.ctx.createMediaStreamSource(c.stream);
        c.node=new AudioWorkletNode(s.ctx,'skynet-input',{
            channelCount:1,channelCountMode:'explicit',outputChannelCount:[1]
        });
        c.node.onprocessorerror=()=>{if(s.capture===c)stop('呼びかけ判定を停止しました。');};
        const {port1,port2}=new MessageChannel();
        s.worker.postMessage({kind:'attach',id:c.id,link:port1},[port1]);
        c.node.port.postMessage(port2,[port2]);
        c.source.connect(c.node).connect(s.ctx.destination);
        waiting(s);
    }
    function prepare(s,file){
        const fail=()=>{if(current===s)stop('呼びかけ判定を開始できません。ブラウザーと更新ファイルを確認してください。');};
        s.timeout=setTimeout(fail,15000);
        show('本人用JSONを確認しています。');
        try{
            s.worker=new Worker(asset('voice-wake-worker.js'));
            s.worker.onerror=fail;
            s.worker.onmessageerror=fail;
            let loaded=false,calibrated=false;
            const activate=()=>{
                if(!loaded||!calibrated||!live(s)||s.ready)return;
                clearTimeout(s.timeout);
                s.ready=true;
                void capture(s);
            };
            s.worker.onmessage=({data})=>{
                if(!live(s))return;
                if(data.kind==='invalid'){stop('基本12件を登録した本人用JSONを選んでください。追加登録分も使えます。結果JSONは使用できません。');return;}
                if(data.kind==='ready'){
                    // Do not start capture with a cached worker that ignored the option.
                    if((data.speedCorrection===true)!==s.speedCorrection){fail();return;}
                    calibrated=true;activate();return;
                }
                if(data.kind!=='hit'||!s.capture?.node||data.id!==s.capture.id)return;
                s.hits++;
                waiting(s);
                const now=performance.timeOrigin+performance.now();
                if(s.opening||data.at<s.visibilitySince||now-data.at>1500)return;
                if(document.hidden){
                    if(s.background)void respond(s,data.at);
                    return;
                }
                s.opening=true;
                const fresh=()=>live(s)&&!document.hidden&&data.at>=s.visibilitySince&&
                    data.id===s.capture?.id&&performance.timeOrigin+performance.now()-data.at<1500;
                s.detector.detected(()=>live(s),fresh,s.ctx).then(reason=>{
                    if(reason&&live(s)&&s.capture?.id===data.id)show('検出 '+s.hits+' 回。'+reason);
                }).catch(fail).finally(()=>{s.opening=false;});
            };
            s.worker.postMessage({kind:'init',file,rate:s.ctx.sampleRate,speedCorrection:s.speedCorrection});
            Promise.all([s.running,s.ctx.audioWorklet.addModule(asset('voice-wake-worklet.js'))])
                .then(()=>{loaded=true;activate();}).catch(fail);
        }catch(ignore){fail();}
    }
    async function begin(file,detector){
        if(invalid||!(remaining()>0)){stop(expiryNotice);return;}
        const s={detector,serial:0,hits:0,visibilitySince:0,ready:!file,background:!!file&&background.checked,
            speedCorrection:!!file&&speed?.checked===true};
        current=s;
        show('マイク待機の開始を確認しています。');
        s.expiry=setTimeout(()=>{if(current===s)stop(expiryNotice);},remaining());
        try{
            if(file){
                s.ctx=new AudioContext({latencyHint:'playback'});
                s.running=s.ctx.resume();
                s.running.catch(()=>{if(current===s)stop('音声処理を開始できません。');});
            }
            // Retain ownership while suspended so a second tab cannot take over.
            await navigator.locks.request('iguguru.skynet.standby',{ifAvailable:true},lock=>{
                if(!live(s))return;
                if(!lock){stop('別のタブでマイク待機を使用中です。');return;}
                const held=new Promise(resolve=>{s.release=resolve;});
                if(file)prepare(s,file);
                else void capture(s);
                return held;
            });
        }catch(ignore){if(current===s)stop('この環境ではマイク待機を開始できません。');}
    }
    function bind(prefs,detector){
        // A preview may be installed over older cached voice scripts.
        if(!window.IGuguruVoiceEngine?.standbyReady||!window.IGuguruVoiceSynthesis?.standbyReady){
            show('音声機能を更新するため、ページを再読み込みしてください。');return;
        }
        if(!setup||!profile||!arm||!background||!detector?.sessionConsent||!detector.background||!window.IGuguruVoiceAudio?.allowed){
            show('音声機能を更新するため、ページを再読み込みしてください。');return;
        }
        background.checked=false;
        if(speed){speed.checked=false;speed.disabled=false;}
        profile.disabled=start.disabled=false;
        setup.hidden=false;
        profile.addEventListener('change',()=>show(''));
        show('');
        for(const button of [start,arm])button.addEventListener('click',event=>{
            if(!event.isTrusted||current||document.hidden||!modal.classList.contains('show'))return;
            const settings=prefs();
            if(!settings.enabled||settings.recognitionMode==='off'){
                show('「通常の音声設定」で共通音声操作と音声認識を有効にして保存してください。');return;
            }
            const file=button===arm?profile.files[0]:null;
            if(button===arm&&!file)return;
            if(file){
                if(!window.AudioContext||!window.AudioWorkletNode||!window.Worker){
                    show('呼びかけ判定を利用できません。更新後に再読み込みしてください。');return;
                }
                if(!file.size||file.size>262144){show('256KB以内の本人用JSONを選んでください。');return;}
                const reason=detector.unavailable();
                if(reason){show(reason);return;}
            }
            void begin(file,file?detector:null);
        });
        for(const button of [cancel,quick])button.addEventListener('click',()=>stop());
    }
    window.addEventListener('storage',event=>{
        if(current&&(!event.key||event.key==='iguguru.voice.settings.v1.'+modal.dataset.voiceOwner))
            stop('別のタブで音声設定が変更されたため待機を停止しました。');
    });
    window.addEventListener('pagehide',()=>stop());
    document.addEventListener('freeze',()=>stop());
    document.addEventListener('visibilitychange',()=>{
        if(current&&live(current))current.visibilitySince=performance.timeOrigin+performance.now();
    });
    function stopDetector(){
        if(current?.detector)stop('音声設定を変更したため待機を停止しました。');
    }
    window.IGuguruVoiceStandby=Object.freeze({bind,foreground,stop,stopDetector,allows,hold});
})(window,document);
