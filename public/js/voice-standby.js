(function installVoiceStandby(window,document){
    'use strict';
    if(window.IGuguruVoiceStandby||!window.isSecureContext||!window.BroadcastChannel)return;
    let channel;
    try{channel=new BroadcastChannel('iguguru.skynet.control');}catch(ignore){return;}
    // Logout can originate on a non-dashboard page. No audio or identity on the channel.
    let invalid=false,current=null,profiles=null,restoreOptions=null,onLogout=null;
    function invalidate(){
        if(invalid)return;
        invalid=true;
        profiles?.clear();
        if(current)stop('認証状態が変わりました。ページを再読み込みしてください。');
        else restoreOptions?.();
        // A button-initiated wake trial can run without an armed detector.
        onLogout?.();
    }
    function logout(){
        try{channel.postMessage('logout');}catch(ignore){}
        invalidate();
    }
    document.addEventListener('submit',event=>{
        if(event.target?.matches('form.drawer-logout-form'))logout();
    },true);
    function profileScope(script,owner){
        return /^[1-9]\d{0,19}$/.test(owner)?JSON.stringify([new URL('../',script.src).pathname,owner]):null;
    }
    // Secondary pages never install the dashboard assistant. Only Settings
    // has a registration panel, sharing logout, scope and the same Blob store.
    if(document.currentScript?.hasAttribute('data-logout-only')){
        const pane=document.getElementById('voice');
        const owner=document.getElementById('main-content')?.dataset.dashboardUserId;
        const key=profileScope(document.currentScript,owner);
        if(pane?.hasAttribute('data-registration-seconds')&&key&&window.IGuguruVoiceRegistration){
            const registration=window.IGuguruVoiceRegistration(pane,owner,key,
                (operation,file,signal)=>profileRecord(key,operation,file,signal));
            if(registration){
                onLogout=registration.clear;
                channel.onmessage=({data})=>{
                    if(data==='logout')invalidate();
                    if(data==='yield')registration.stop();
                };
                window.jQuery?.(document).on('ajaxError.skynetRegistration',(event,xhr,settings)=>{
                    if([401,403].includes(xhr?.status)&&settings?.url?.includes('api_v1.php'))logout();
                });
            }
        }
        return;
    }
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
    const validSize=file=>file?.size>0&&file.size<=262144;
    const owner=modal.dataset.voiceOwner;
    const scope=profileScope(script,owner);
    const active=()=>!!scope&&!invalid&&remaining()>0&&panel.isConnected&&modal.dataset.voiceOwner===owner&&
        document.getElementById('main-content')?.dataset.dashboardUserId===owner;
    function updateArm(){
        arm.disabled=!!current||invalid||!!profiles?.writing()||!(profile.files.length||profiles?.saved());
    }
    function show(message,paused=false){
        const listening=!!current?.detector;
        if(setup&&!profile.disabled){
            configuration.hidden=!!current;
            updateArm();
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
        restoreOptions?.();
        profiles?.selection();
        show(message);
    }
    function live(s){
        if(current!==s)return false;
        if(invalid||!(remaining()>0)||!panel.isConnected){stop(expiryNotice);return false;}
        if(s.fromStore&&!profiles?.saved()){stop('保存済みの本人用JSONを確認できないため待機を停止しました。');return false;}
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
        const s={detector,serial:0,hits:0,visibilitySince:0,ready:!file,fromStore:!!file&&file===profiles?.saved(),background:!!file&&background.checked,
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
    // Only store checkbox choices. A trusted Start click still grants each session.
    function bindOptions(){
        const note=get('options'),hint=note?.textContent,label=get('background-label');
        const choices=[
            {input:background,key:'iguguru.skynet.background.v1.'+scope,flag:'background'},
            {input:speed,key:'iguguru.skynet.speed.v1.'+scope,flag:'speedCorrection'}
        ].filter(choice=>choice.input);
        function paint(failed){
            if(label)label.hidden=!background.checked;
            if(note){
                note.hidden=!active();
                note.textContent=failed?'設定の保存先を利用できません。次回はチェック状態を確認してください。':hint;
            }
        }
        function restore(){
            if(current)return;
            let failed=false;
            for(const {input,key} of choices){
                input.checked=false;
                try{if(active())input.checked=window.localStorage.getItem(key)==='on';}
                catch(ignore){failed=true;}
            }
            paint(failed);
        }
        for(const {input,key} of choices)input.addEventListener('click',event=>{
            if(!event.isTrusted||current||!active()||document.hidden||!setup.open||!modal.classList.contains('show')){
                event.preventDefault();return;
            }
            try{
                if(input.checked)window.localStorage.setItem(key,'on');
                else window.localStorage.removeItem(key);
                paint(false);
            }catch(ignore){paint(true);}
        });
        window.addEventListener('storage',event=>{
            const choice=choices.find(item=>item.key===event.key);
            if(!choice&&event.key!==null)return;
            // Never expand an active grant from another tab. Honour revocation immediately.
            if(choice&&current?.[choice.flag]&&event.newValue!=='on'){
                stop('別のタブでスカイネットの設定がオフになったため待機を停止しました。');
            }else restore();
        });
        window.addEventListener('pageshow',event=>{if(event.persisted)restore();});
        document.addEventListener('resume',restore);
        restore();
        return restore;
    }
    // IndexedDB holds the exact file bytes, without filenames, choices or grants.
    function profileRecord(key,operation,file,signal){
        return new Promise((resolve,reject)=>{
            const open=window.indexedDB.open('iguguru.skynet.profiles',1);
            let tx,closed=false;
            const cancel=()=>{
                closed=true;
                try{tx?.abort();}catch(ignore){}
                reject();
            };
            signal.addEventListener('abort',cancel,{once:true});
            open.onblocked=open.onerror=cancel;
            open.onupgradeneeded=()=>{
                if(closed){open.transaction.abort();return;}
                open.result.createObjectStore('profiles');
            };
            open.onsuccess=()=>{
                const db=open.result;
                try{
                    if(closed)return;
                    tx=db.transaction('profiles',operation==='load'?'readonly':'readwrite');
                    const store=tx.objectStore('profiles');
                    const request=operation==='load'?store.get(key):operation==='save'?store.put(file,key):store.delete(key);
                    tx.onabort=()=>reject();
                    tx.oncomplete=()=>resolve(request.result);
                }catch(ignore){cancel();}
                finally{db.close();}
            };
        });
    }
    function inspectProfile(file,signal){
        return new Promise((resolve,reject)=>{
            if(!(file instanceof Blob)||!validSize(file)){reject('invalid');return;}
            const worker=new Worker(asset('voice-wake-worker.js'));
            const finish=data=>{
                worker.terminate();
                if(data?.kind==='profile'&&Number.isInteger(data.calls)&&Number.isInteger(data.others)){
                    resolve('呼びかけ'+data.calls+'件・別の言葉'+data.others+'件');
                }else reject(data?.kind);
            };
            signal.addEventListener('abort',()=>finish(),{once:true});
            worker.onerror=worker.onmessageerror=()=>finish();
            worker.onmessage=event=>finish(event.data);
            try{worker.postMessage({kind:'inspect',file});}catch(ignore){finish();}
        });
    }
    function bindProfiles(){
        const box=get('storage'),save=get('save'),forget=get('forget'),state=get('stored');
        const choose=get('change'),picker=get('file'),privacy=get('privacy');
        const key=scope;
        if(!box||!save||!forget||!state||!choose||!picker||!privacy||!key)return null;
        let saved=null,exists=false,pending=null,notice='',changes;
        const writing=()=>!!pending&&pending.operation!=='load';
        function paint(){
            const selected=!!profile.files.length,usingSaved=!!saved&&!selected;
            profile.disabled=writing();
            picker.hidden=privacy.hidden=save.hidden=usingSaved;
            save.disabled=!!pending||!active()||!selected;
            save.textContent=exists?'保存分を置き換える':'このブラウザーに保存';
            choose.hidden=!saved;
            choose.textContent=selected?'保存分に戻す':'別のJSONを選択';
            forget.hidden=!exists||!!(selected&&saved);
            forget.disabled=choose.disabled=!!pending||!active();
            state.textContent=notice;
            if(saved&&!pending){
                const detail=document.createElement('span');
                detail.className='d-block fw-normal';
                detail.textContent=selected?'開始時は選択したファイルを優先します。':saved.counts;
                state.append(detail);
            }
            updateArm();
        }
        function clear(){
            pending?.abort();
            pending=null;saved=null;exists=false;notice='';
            profile.value='';
            paint();
        }
        async function change(operation){
            if(!active()||writing())return;
            pending?.abort();
            const task=new AbortController(),signal=task.signal;
            task.operation=operation;
            pending=task;
            const valid=()=>pending===task&&!signal.aborted&&active();
            const timeout=setTimeout(()=>task.abort(),15000);
            if(operation==='load')saved=null;
            notice=operation==='delete'?'削除中です。':'本人用JSONを確認しています。';
            paint();
            try{
                if(operation==='delete'){
                    await profileRecord(key,operation,null,signal);
                    if(!valid())return;
                    saved=null;exists=false;profile.value='';
                    notice='このブラウザーの保存分を削除しました。';
                }else{
                    let file;
                    if(operation==='load'){
                        file=await profileRecord(key,operation,null,signal);
                        if(!valid())return;
                        exists=file!==undefined;
                        if(!exists){notice='保存済みの本人用JSONはありません。';return;}
                    }else{
                        const selected=profile.files[0];
                        if(!validSize(selected)){notice='256KB以内の本人用JSONを選んでください。';return;}
                        file=new Blob([await selected.arrayBuffer()],{type:'application/json'});
                        if(!valid())return;
                    }
                    const counts=await inspectProfile(file,signal);
                    if(!valid())return;
                    if(operation==='save'){
                        await profileRecord(key,operation,file,signal);
                        if(!valid())return;
                        profile.value='';
                    }
                    saved={file,counts};exists=true;
                    notice=operation==='save'?'本人用JSONを保存しました。':'本人用JSONを自動で読み込みました。';
                }
                if(operation!=='load')changes.postMessage('changed');
            }catch(reason){
                if(pending!==task)return;
                if(reason==='invalid')notice=operation==='save'?'本人用JSONの内容が不正です。保存していません。':'保存分を読み込めません。本人用JSONを選び直してください。';
                else notice=operation==='delete'?'削除を確認できませんでした。':'端末内の保存機能を利用できません。ファイルを選択して開始できます。';
            }finally{
                clearTimeout(timeout);
                if(pending===task){pending=null;paint();}
            }
        }
        // Other accounts and other installations on this origin have separate records.
        // Notify only matching tabs and never transfer the profile over the channel.
        try{changes=new BroadcastChannel('iguguru.skynet.profiles.'+key);}catch(ignore){return null;}
        changes.onmessage=({data})=>{
            if(data!=='changed'||!active())return;
            if(current?.fromStore)stop('別のタブで保存分が変更されたため待機を停止しました。');
            // A late inspection from this tab must not resurrect a deleted record.
            pending?.abort();
            pending=null;saved=null;exists=false;notice='';
            if(setup.open)void change('load');
            else paint();
        };
        const restore=()=>{if(setup.open&&!current)void change('load');};
        setup.addEventListener('toggle',restore);
        window.addEventListener('pageshow',event=>{if(event.persisted)restore();});
        document.addEventListener('resume',restore);
        function selection(){
            if(saved&&!pending)notice='本人用JSON（保存済み）';
            paint();
        }
        for(const button of [save,forget,choose])button.addEventListener('click',event=>{
            if(!event.isTrusted||current||pending||!active()||document.hidden||!setup.open||!modal.classList.contains('show'))return;
            if(button===choose){
                if(profile.files.length){profile.value='';selection();}
                else profile.click();
                return;
            }
            if(button===forget&&(!exists||!window.confirm('このブラウザーに保存した本人用JSONを削除しますか？ 元のファイルは残ります。')))return;
            void change(button===save?'save':'delete');
        });
        box.hidden=false;
        restore();
        return {saved:()=>active()?saved?.file:null,writing,clear,selection};
    }
    function bind(prefs,detector){
        onLogout=()=>{
            profile.value='';
            profile.disabled=arm.disabled=start.disabled=true;
            detector.onLogout?.();
        };
        if(invalid){onLogout();return;}
        // A preview may be installed over older cached voice scripts.
        if(!window.IGuguruVoiceEngine?.standbyReady||!window.IGuguruVoiceSynthesis?.standbyReady){
            show('音声機能を更新するため、ページを再読み込みしてください。');return;
        }
        if(!setup||!profile||!arm||!background||!detector?.sessionConsent||!detector.background||!window.IGuguruVoiceAudio?.allowed){
            show('音声機能を更新するため、ページを再読み込みしてください。');return;
        }
        if(speed)speed.disabled=false;
        restoreOptions=bindOptions();
        profile.disabled=start.disabled=false;
        setup.hidden=false;
        profiles=bindProfiles();
        profile.addEventListener('change',()=>{profiles?.selection();show('');});
        show('');
        for(const button of [start,arm])button.addEventListener('click',event=>{
            if(!event.isTrusted||current||profiles?.writing()||document.hidden||!modal.classList.contains('show'))return;
            const settings=prefs();
            if(!settings.enabled||settings.recognitionMode==='off'){
                show('「通常の音声設定」で共通音声操作と音声認識を有効にして保存してください。');return;
            }
            const file=button===arm?(profile.files[0]||profiles?.saved()):null;
            if(button===arm&&!file)return;
            if(file){
                if(!window.AudioContext||!window.AudioWorkletNode||!window.Worker){
                    show('呼びかけ判定を利用できません。更新後に再読み込みしてください。');return;
                }
                if(!validSize(file)){show('256KB以内の本人用JSONを選んでください。');return;}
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
    function suspend(){profiles?.clear();stop();}
    window.addEventListener('pagehide',suspend);
    document.addEventListener('freeze',suspend);
    document.addEventListener('visibilitychange',()=>{
        if(current&&live(current))current.visibilitySince=performance.timeOrigin+performance.now();
    });
    function stopDetector(){
        if(current?.detector)stop('音声設定を変更したため待機を停止しました。');
    }
    window.IGuguruVoiceStandby=Object.freeze({bind,foreground,stop,stopDetector,allows,hold,get loggedOut(){return invalid;}});
})(window,document);
