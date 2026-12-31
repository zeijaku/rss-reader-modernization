(function installVoiceAssistant(window,document) {
    'use strict';
    const modal=document.getElementById('voiceAssistantModal');
    if(!modal||modal.dataset.voiceBound)return;
    modal.dataset.voiceBound='1';
    const audio=window.IGuguruVoiceAudio, rec=window.IGuguruVoiceEngine, synth=window.IGuguruVoiceSynthesis;
    const get=n=>modal.querySelector('[data-voice-'+n+']');
    const status=get('state'),consent=get('consent'),result=get('result'),interim=get('interim');
    const start=get('start'),stop=get('stop'),cancel=get('cancel'),test=get('test'),clear=get('clear');
    const input=window.IGuguruVoiceInput,parser=window.IGuguruVoiceParser;
    const confirm=get('confirm'),preview=get('preview'),analysis=get('analysis'),route=get('route');
    let composing=false;
    function paint(node,label,icon){
        const text=node.querySelector('[data-voice-label]'),glyph=node.querySelector('[data-voice-icon]');
        if(text.textContent!==label)text.textContent=label;
        const css='fas fa-fw '+icon;
        if(glyph.className!==css)glyph.className=css;
    }
    const execute=get('execute'),answerPanel=get('answer-panel'),answer=get('answer'),speak=get('speak');
    const weather=window.IGuguruVoiceWeather,traffic=window.IGuguruVoiceTraffic,disaster=window.IGuguruVoiceDisaster,widgets=window.IGuguruVoiceWidgets;
    const adapters={...(weather?{'weather.query:weather':weather.query}:{}),...(traffic?{'traffic.query:traffic':traffic.query}:{}),...(disaster?{'disaster.query:disaster':disaster.query}:{})};
    if(widgets)for(const target of ['weather','traffic','disaster']){
        adapters['widget.refresh:'+target]=widgets.refresh;adapters['widget.show:'+target]=widgets.show;
    }
    if(widgets){
        for(const target of ['calendar','task','mail','feed','stock'])adapters[target+'.query:'+target]=widgets.query;
        adapters['widget.show:memo']=widgets.show;
    }
    const dashboard=window.IGuguruVoiceDashboard;
    if(dashboard)adapters['dashboard.switchTab:dashboard']=dashboard.switchTab;
    const router=window.IGuguruVoiceRouter?.create({owner:modal.dataset.voiceOwner,document,adapters});
    const explainFailure=window.IGuguruVoiceRouter?.explainFailure;
    let skynetQuery=false;
    let command=null,confirmedTarget=null,execution=null,spoken=null,pendingVoice=false,completion=null;
    const previewTitle=get('preview-title');
    const dialogue=parser?.createContext();
    const contextLabel=get('context'),contextReset=get('context-reset');
    let contextGuard=null;
    const store=window.IGuguruVoiceSettings?.open(modal.dataset.voiceOwner);
    const fields=get('settings-fields'),enabled=get('enabled'),local=get('local'),selected=get('selected');
    const volume=get('volume'),rate=get('rate'),pitch=get('pitch'),remember=get('remember'),settingsStatus=get('settings-status');
    const recognitionMode=get('recognition-mode'),packInstall=get('pack-install'),packCheck=get('pack-check'),packState=get('pack-state');
    let visible=false,own=null,timer=null,notice='',unwatch=null;
    let packPending=null,packResult=null;
    const autoSubmit=get('auto-submit'),autoSpeak=get('auto-speak'),silence=get('silence'),autoDelay=get('auto-delay');
    const countdownBox=get('countdown'),countdownBar=get('countdown-bar'),countdownText=get('countdown-text'),countdownStop=get('countdown-stop');
    let countdown=null;
    // One explicitly requested foreground turn. The detector remains independent.
    const wakeTest=get('wake-test'),wakeStatus=get('wake-status');
    const wakeQuietMs=100;
    const wakeCue=get('wake-cue'),wakeTiming=get('wake-timing');
    const diagnostics=get('wake-diagnostics'),candidates=get('wake-candidates');
    const recovery=get('wake-recovery'),choiceNote=get('wake-choice');
    let diagnosticTurn=0,recoveryTurn=0;
    function clearDisplay(){
        diagnosticTurn++;
        if(!candidates)return;
        candidates.hidden=true;
        candidates.open=false;
        candidates.querySelector('div').replaceChildren();
        candidates.querySelector('summary').textContent='';
    }
    function clearCandidates(){
        clearDisplay();
        recoveryTurn++;
        if(choiceNote){choiceNote.hidden=true;choiceNote.textContent='';}
    }
    function resetDiagnostics(){
        if(diagnostics)diagnostics.checked=false;
        if(recovery)recovery.checked=false;
        clearCandidates();
    }
    resetDiagnostics();
    diagnostics?.addEventListener('change',clearDisplay);
    if(recovery&&choiceNote&&parser?.selectSkynetAlternative){
        recovery.disabled=false;
        recovery.addEventListener('change',()=>{
            if(countdown?.recoveredTurn!=null)pauseCountdown();
            clearCandidates();
        });
    }
    const recoveryActive=turn=>turn===recoveryTurn&&recovery?.checked===true;
    function recoverQuestion(first,offer,background){
        if(!offer||!recoveryActive(offer.turn)||first?.code!=='unsupported')return null;
        const choice=parser?.selectSkynetAlternative?.(first,offer.rows);
        if(!choice||!readOnly(choice.parsed))return null;
        // Never substitute a date inherited from the previous foreground answer.
        if(!background){
            const resolved=dialogue?.resolve(choice.parsed.raw,true);
            if(!resolved?.parsed.ok||resolved.expanded)return null;
        }
        choiceNote.textContent=(background?'別タブ':'このタブ')+'・第'+choice.rank+'候補を照会に採用しました。';
        choiceNote.hidden=false;
        return choice.parsed;
    }
    function showCandidates(where,segments){
        if(!segments.length)return;
        const list=candidates.querySelector('div');
        const count=segments.length===1?segments[0].length+'件':segments.length+'区間';
        candidates.querySelector('summary').textContent='直近の認識候補（'+where+'・'+count+'）';
        segments.forEach((rows,index)=>{
            for(const {rank,text,confidence} of rows){
                const row=document.createElement('p'),label=document.createElement('span');
                row.className='mb-2';
                label.className='d-block text-body-secondary';
                label.textContent=(segments.length>1?'区間'+(index+1)+'・':'')+'第'+rank+'候補　信頼度 '+
                    (confidence===null?'未提供':Math.round(confidence*1000)/10+'%');
                row.append(label,text);
                list.append(row);
            }
        });
        candidates.hidden=false;
    }
    // Keep this preference independent of stored speech consent and automation.
    if(wakeCue&&/^[1-9]\d{0,19}$/.test(modal.dataset.voiceOwner)){
        const key='iguguru.skynet.cue.v1.'+modal.dataset.voiceOwner;
        try{wakeCue.checked=window.localStorage.getItem(key)!=='off';}catch(ignore){}
        wakeCue.addEventListener('change',()=>{
            try{window.localStorage.setItem(key,wakeCue.checked?'on':'off');}catch(ignore){}
        });
    }
    function playCue(ctx){
        // Never queue an audible signal for later if playback is suspended.
        if(!ctx||ctx.state!=='running')return;
        let tone,gain;
        const disconnect=()=>{
            try{tone?.disconnect();gain?.disconnect();}catch(ignore){}
            tone=gain=null;
        };
        try{
            tone=ctx.createOscillator();
            gain=ctx.createGain();
            const at=ctx.currentTime;
            tone.frequency.value=880;
            gain.gain.setValueAtTime(0,at);
            gain.gain.linearRampToValueAtTime(0.06*prefs().volume,at+0.008);
            gain.gain.linearRampToValueAtTime(0,at+0.065);
            tone.connect(gain).connect(ctx.destination);
            tone.onended=disconnect;
            tone.start(at);
            tone.stop(at+0.07);
            return disconnect;
        }catch(ignore){disconnect();}
    }
    function questionCallbacks(ctx,ended,callbacks,live){
        const requested=performance.now();
        const where=callbacks.standbySignal?'別タブ':'このタブ';
        let disconnect;
        if(wakeTiming)wakeTiming.hidden=true;
        function timing(at,event,note){
            if(!wakeTiming)return;
            const total=Math.round(at-ended),wait=Math.round(requested-ended);
            wakeTiming.textContent=where+'・返事終了から'+event+'まで '+total+' ms（待機 '+wait+' ms、起動 '+(total-wait)+' ms）'+note;
            wakeTiming.hidden=false;
        }
        // Only an armed detector may request alternatives. Keep the engine's first result intact.
        const options={},turn=recoveryTurn,displayTurn=diagnosticTurn;
        const display=diagnostics?.checked&&candidates;
        const recover=recoveryActive(turn)&&!recovery.disabled;
        let offer=null;
        if((callbacks.standbySignal||skynetTurn())&&(display||recover)){
            options.onSkynetAlternatives=({transcript,segments})=>{
                if(!live()||cancelPhrase(transcript))return;
                if(display&&displayTurn===diagnosticTurn&&diagnostics.checked)showCandidates(where,segments);
                if(recover&&recoveryActive(turn)&&segments.length===1&&segments[0].length>1)
                    offer={turn,rows:segments[0]};
            };
        }
        return {...callbacks,...options,
            onState(next){
                if(next.state==='LISTENING'&&live())timing(performance.now(),'認識開始','・音声取得の通知なし');
                callbacks.onState?.(next);
            },
            onAudioStart(){
                if(!live())return;
                const at=performance.now();
                if(wakeCue?.checked)disconnect=playCue(ctx);
                timing(at,'受付開始',!wakeCue?.checked?'・受付音オフ':disconnect?'':'・受付音を再生できません');
            },
            onComplete(done){
                disconnect?.();
                const available=offer;
                offer=null;
                callbacks.onComplete(done,done.autoEligible&&available&&live()?available:null);
            }
        };
    }
    const standby=window.IGuguruVoiceStandby;
    standby?.bind(prefs,{
        sessionConsent:true,
        unavailable:()=>wakeUnavailable(true,true),
        detected:openForWake,
        background:backgroundQuestion,
        onLogout:()=>{interruptWake();refreshWake();},
        cancel:()=>{resetDiagnostics();if(wake?.valid)interruptWake();}
    });
    // An unchanged wake transcript is replaceable even when parsing or lookup
    // fails. Keep edits, pending commands and non-query actions protected.
    let wake=null,retryableWakeText=null;
    function replaceInput(text){
        retryableWakeText=null;
        result.value=text;
    }
    // Only turns started by the current explicitly armed detector have this
    // grant. Never write it to the normal consent checkbox or stored settings.
    const cancelPhrase=text=>/^(キャンセル|何でもない|なんでもない)[。！!？?]*$/.test(text.trim());
    const skynetTurn=()=>!!wake?.valid;
    function questionFailure(code){
        if(['unsupported-period','context-unsupported','unsupported-time'].includes(code))return 'その情報は指定の日時で確認できません。';
        if(code==='negated'||code==='ambiguous')return '質問を一つずつ、対象を指定して話してください。操作は行っていません。';
        return '質問を理解できませんでした。対象と知りたいことを指定してください。';
    }
    const autoQuery=()=>skynetTurn()||prefs().autoSubmit===true;
    function wakeUnavailable(detected=false,preparing=false){
        if(standby?.loggedOut)return '認証状態が変わりました。ページを再読み込みしてください。';
        if(!visible||document.hidden||!modal.isConnected||!wakeTest||(!detected&&!get('settings').open))return '画面を表示してください。';
        if(!window.navigator?.locks?.request)return 'この環境ではタブ間の重複起動を防げないため、試せません。';
        const p=prefs();
        if(!p.enabled||p.recognitionMode==='off'||!supported(rec)||!supported(synth)||!p.volume)return '音声入力・読み上げと音量を確認してください。';
        if(!detected){
            if(!consent.checked)return '応答テストには上の音声サービスの利用確認が必要です。';
            if(!p.autoSubmit||!p.autoSpeak)return '応答テストには自動実行と自動読み上げをオンにして保存してください。';
        }
        if(!preparing&&p.recognitionMode!=='standard'&&packCurrent()!=='available')return '端末内認識の利用可否を確認してください。外部認識には切り替えません。';
        const draft=completion!=='success'&&result.value!==retryableWakeText&&result.value.trim();
        if(composing||pendingVoice||countdown||draft)return '入力中の内容を確認するか、消去してください。';
        if(own||execution||packPending||audio.state().state!=='IDLE'||audio.nativeSpeechBusy()||router?.state().state!=='IDLE')return '音声処理の終了を待っています。';
        return '';
    }
    function dashboardBusy(){
        const focused=document.activeElement;
        return document.querySelector('.modal.show,.offcanvas.show,dialog[open]')||
            focused?.matches('input,textarea,select,[role="textbox"]')||focused?.isContentEditable||
            audio.state().state!=='IDLE'||audio.nativeSpeechBusy();
    }
    async function openForWake(valid,fresh,ctx){
        if(!fresh()||wake)return;
        clearCandidates();
        if(!visible){
            if(dashboardBusy()||!window.bootstrap?.Modal)return '入力や画面操作が終わってから、もう一度呼びかけてください。';
            // Wait for the normal Bootstrap handler to restore panel state.
            // Never queue a hit across a tab switch, a close or a new capture.
            await new Promise(resolve=>{
                const finish=()=>{
                    clearTimeout(timer);
                    modal.removeEventListener('shown.bs.modal',finish);
                    resolve();
                };
                const timer=setTimeout(finish,1200);
                modal.addEventListener('shown.bs.modal',finish);
                window.bootstrap.Modal.getOrCreateInstance(modal).show();
            });
        }
        if(!fresh()||!visible||wake)return;
        const reason=wakeUnavailable(true,true);
        if(reason)return reason;
        if(recognitionPreference()!=='standard'&&packCurrent()!=='available')await prepareLocal();
        if(!fresh()||!visible||wake)return;
        const blocked=wakeUnavailable(true);
        if(blocked)return blocked;
        void tryWake(valid,ctx);
    }
    // Hidden turns use the same native engines, parser and read adapters.
    // No Bootstrap panel, draft, persisted consent or dialogue mutation.
    async function backgroundQuestion(signal,ctx){
        const p=prefs(),owner=modal.dataset.voiceOwner;
        clearCandidates();
        const live=()=>standby.allows(signal)&&modal.isConnected&&modal.dataset.voiceOwner===owner;
        if(!live()||!p.enabled||!p.volume||p.recognitionMode==='off'||wake||own||execution||pendingVoice||
           composing||countdown||packPending||audio.state().state!=='IDLE'||audio.nativeSpeechBusy()||
           router?.state().state!=='IDLE'||(result.value.trim()&&completion!=='success'&&result.value!==retryableWakeText))return;
        const route=window.IGuguruVoiceRouter.create({owner,document,adapters,standbySignal:signal});
        const local=p.recognitionMode!=='standard';
        if(local){
            const at=performance.now();
            if(await rec.checkLocal(signal)!=='available'||performance.now()-at>1500)return '端末内認識を確認してください。';
        }
        let ended;
        function perform(text){
            return new Promise(resolve=>{
                if(!live()){resolve(null);return;}
                const listen=text===undefined;
                let id;
                const abort=()=>{if(id!=null){if(listen)rec.abort(id);else synth.stop(id);}};
                const onComplete=(done,offer)=>{
                    signal.removeEventListener('abort',abort);
                    resolve(offer?{...done,offer}:done);
                };
                signal.addEventListener('abort',abort,{once:true});
                const options={standbySignal:signal,onComplete};
                const accepted=listen?rec.start({...questionCallbacks(ctx,ended,options,live),mode:'command',recognitionMode:local?'local':'standard',silenceMs:p.silenceMs}):
                    synth.speak(text,{...options,localOnly:p.localOnly,voiceURI:p.voiceURI,rate:p.rate,pitch:p.pitch,volume:p.volume});
                if(!accepted.ok){onComplete(null);return;}
                id=accepted.sessionId;
                if(signal.aborted)abort();
            });
        }
        async function say(text){return (await perform(text))?.outcome==='success'?'':'別タブで読み上げできませんでした。';}
        function wait(ms){
            const wall=Date.now(),mono=performance.now();
            return new Promise(resolve=>{
                const finish=()=>{
                    clearTimeout(timer);
                    signal.removeEventListener('abort',finish);
                    const dt=performance.now()-mono;
                    resolve(live()&&dt>=ms-5&&dt<=ms+1500&&Math.abs(Date.now()-wall-dt)<1000);
                };
                const timer=setTimeout(finish,ms);
                signal.addEventListener('abort',finish,{once:true});
                if(!live())finish();
            });
        }
        const greeting=await say('はい、何でしょうか？');
        ended=performance.now();
        if(greeting||!await wait(wakeQuietMs))return greeting;
        const heard=await perform();
        if(!live())return;
        if(heard?.outcome!=='success'){
            if(heard?.code==='no-speech')return say('質問を聞き取れませんでした。');
            const message=heard?.message||'別タブで音声入力を開始できませんでした。';
            await say('音声入力を利用できませんでした。');
            return message;
        }
        const text=heard.transcript.trim();
        if(cancelPhrase(text))return;
        const first=parser?.parseSkynet(text);
        const recovered=recoverQuestion(first,heard.offer,true);
        const parsed=recovered||first;
        if(!heard.autoEligible||!parsed?.ok)return say(questionFailure(parsed?.code));
        if(!readOnly(parsed))return say('別タブでは情報の照会だけできます。');
        const target=route.inspect(parsed,{skynet:true});
        if(!target.ok)return say(explainFailure(parsed,target.code));
        if(!await wait(p.autoDelayMs)||!target.isCurrent()||(recovered&&!recoveryActive(heard.offer.turn)))return;
        const cancel=()=>route.cancel();
        signal.addEventListener('abort',cancel,{once:true});
        let reply;
        try{reply=await route.execute(parsed,{confirmed:true,automatic:true,skynet:true});}
        finally{signal.removeEventListener('abort',cancel);}
        if(!live()||!target.isCurrent())return;
        if(!reply.ok)return say(explainFailure(parsed,reply.reason||reply.code));
        if(!reply.speechText||!reply.speechCheck?.())return say(explainFailure(parsed,'stale'));
        return say(reply.speechText);
    }
    function endWake(turn){
        if(!turn||wake!==turn)return;
        wake=null;
        window.clearTimeout(turn.delay);
        if(!turn.valid&&turn.ctx){
            try{turn.ctx.close().catch(()=>{});}catch(ignore){}
        }
        document.removeEventListener('submit',logoutWake,true);
        window.jQuery?.(document).off('ajaxError.skynet',authWake);
        turn.release?.();
    }
    function interruptWake(){
        if(!wake)return;
        clearCandidates();
        const op=own;
        endWake(wake);
        if(pendingVoice||execution||completion)replaceInput('');
        cancelCountdown();pendingVoice=false;stopExecution();clearConfirmed();dialogue?.clear();
        if(op){own=null;if(op.kind==='recognition')rec.abort(op.id);else synth.stop(op.id);}
        interim.textContent='';notice='スカイネットの試行を終了しました。';refresh();
    }
    function logoutWake(event){
        if(event.target?.matches('form.drawer-logout-form'))interruptWake();
    }
    function authWake(event,xhr,settings){
        if([401,403].includes(xhr?.status)&&settings?.url?.includes('api_v1.php'))interruptWake();
    }
    function refreshWake(){
        if(!wakeTest||!wakeStatus||!visible||(!wake&&!get('settings').open))return;
        const turn=wake;
        const reason=turn?'':wakeUnavailable();
        wakeTest.disabled=!!turn||!!reason;
        const message=turn?'試行中です。中断するには「中断・破棄」を押してください。':reason||'準備完了。保存済みの音声設定で試します。';
        if(wakeStatus.textContent!==message)wakeStatus.textContent=message;
        // Recognition, countdown, execution and speech hand off synchronously.
        // Inspect after that handoff so the cross-tab lock covers the whole turn.
        if(turn?.release&&!own&&!execution&&!countdown&&turn.delay===null){
            queueMicrotask(()=>{
                if(wake===turn&&!own&&!execution&&!countdown&&turn.delay===null){endWake(turn);refreshWake();}
            });
        }
    }
    async function tryWake(valid=null,ctx=null){
        if(wake||wakeUnavailable(!!valid)||(valid&&!valid()))return;
        const turn={valid,ctx,delay:null,mode:recognitionPreference(),owner:modal.dataset.voiceOwner,at:window.performance.now()};
        // Standby reuses its unlocked context. Only a trusted button trial
        // needs a temporary output context of its own.
        if(!valid&&wakeCue?.checked&&window.AudioContext){
            try{
                turn.ctx=new window.AudioContext();
                turn.ctx.resume().catch(()=>{});
            }catch(ignore){}
        }
        wake=turn;refreshWake();
        document.addEventListener('submit',logoutWake,true);
        window.jQuery?.(document).on('ajaxError.skynet',authWake);
        try{
            await window.navigator.locks.request('iguguru.skynet.turn',{ifAvailable:true},lock=>{
                if(wake!==turn)return;
                if(!lock){notice='別のタブでスカイネットを使用中です。';return;}
                // Keep standby paused across the greeting, silence and countdown.
                const run=()=>{
                    if(wake!==turn||window.performance.now()-turn.at>1500||wakeUnavailable(!!valid)||(valid&&!valid())||
                       turn.mode!==recognitionPreference()||turn.owner!==modal.dataset.voiceOwner)return;
                    const finished=new Promise(resolve=>{turn.release=resolve;});
                    begin('greeting');
                    refreshWake();
                    return finished;
                };
                return standby?standby.foreground(run):run();
            });
        }catch(ignore){if(wake===turn)notice='スカイネットの試行を開始できませんでした。';}
        finally{if(wake===turn)endWake(turn);refresh();}
    }
    get('settings').addEventListener('toggle',refreshWake);
    wakeTest?.addEventListener('click',event=>{if(event.isTrusted&&!wakeTest.disabled)void tryWake();});
    function listenAfterGreeting(turn){
        if(!turn||wake!==turn)return;
        // Leave a short quiet interval after native synthesis has actually stopped.
        const ended=window.performance.now();
        turn.ended=ended;
        turn.delay=window.setTimeout(()=>{
            if(wake!==turn)return;
            turn.delay=null;
            if(window.performance.now()-ended>1500||turn.mode!==recognitionPreference()||
               turn.owner!==modal.dataset.voiceOwner||wakeUnavailable(!!turn.valid)||(turn.valid&&!turn.valid())){
                notice='状態が変わったため質問の受付を中止しました。';endWake(turn);
            }else begin('recognition',turn.mode==='standard'?'standard':'local');
            refresh();
        },wakeQuietMs);
        refresh();
    }
    function cancelCountdown(message){
        const c=countdown;countdown=null;
        if(c&&c.timer!==null)window.clearTimeout(c.timer);
        countdownBox.hidden=true;countdownBar.style.width='0%';countdownText.textContent='';
        if(c&&message)notice=message;
    }
    function countdownValid(c){
        try {
            return countdown===c&&visible&&!document.hidden&&!composing&&!own&&!execution&&!packPending&&pendingVoice&&
                prefs().enabled&&autoQuery()&&recognitionPreference()===c.mode&&c.mode!=='off'&&
                (c.recognition==='local'||skynetTurn()||consent.checked)&&command===c.command&&confirmedTarget===c.target&&
                (c.recoveredTurn==null||recoveryActive(c.recoveredTurn))&&
                result.value===c.raw&&readOnly(command)&&confirmedTarget?.ok&&confirmedTarget.isCurrent()&&
                (!contextGuard||contextGuard())&&audio?.state().state==='IDLE'&&router?.state().state==='IDLE';
        }catch(ignore){return false;}
    }
    function tickCountdown(c){
        if(countdown!==c)return;
        c.timer=null;
        const elapsed=window.performance.now()-c.mono,wall=Date.now()-c.wall;
        if(!countdownValid(c)||!Number.isFinite(elapsed)||!Number.isFinite(wall)||elapsed<0||wall<0||
            Math.abs(elapsed-wall)>1000||elapsed>c.delay+1000){
            cancelCountdown('自動実行を停止しました。内容を確認してください。');refresh();return;
        }
        const left=Math.max(0,c.delay-elapsed);
        if(left===0){
            cancelCountdown();
            void executeCommand('auto');return;
        }
        countdownBox.hidden=false;
        countdownBar.style.width=(left/c.delay*100)+'%';
        const seconds=(Math.ceil(left/100)/10).toFixed(1)+'秒後に自動実行';
        if(countdownText.textContent!==seconds)countdownText.textContent=seconds;
        c.timer=window.setTimeout(()=>tickCountdown(c),Math.min(50,left));
    }
    function armCountdown(recognition,recoveredTurn){
        cancelCountdown();
        const delay=prefs().autoDelayMs;
        if(![1000,2000,3000,5000,10000].includes(delay))return;
        if(document.activeElement===result){notice='入力確認中・手動実行待ち';return;}
        const c={timer:null,delay,mono:window.performance.now(),wall:Date.now(),mode:recognitionPreference(),recognition,
            command,target:confirmedTarget,raw:result.value,recoveredTurn};
        countdown=c;tickCountdown(c);refresh();
    }
    function pauseCountdown(){
        if(countdown){cancelCountdown('自動実行を停止しました。手動で実行できます。');refresh();}
    }
    const readOnly=c=>!!c?.ok&&(['weather.query','traffic.query','disaster.query','calendar.query','task.query','mail.query','feed.query','stock.query'].includes(c.intent)||c.intent==='multi.query'&&c.params.queries.every(q=>readOnly({...q,ok:true})));
    function resetPack(){packPending=null;packResult=null;}
    function recognitionPreference(){return prefs().recognitionMode||'standard';}
    function packCurrent(){return packResult&&packResult.mode===recognitionPreference()&&Date.now()>=packResult.at&&Date.now()-packResult.at<60000?packResult.state:null;}
    const packMessages={available:'日本語の端末内認識を利用できます。',downloadable:'日本語言語パックのインストールが必要です。',downloading:'言語パックを取得中です。','unavailable':'日本語の端末内認識は利用できません。','local-unsupported':'端末内認識に対応していません。','local-policy-blocked':'端末内認識がブラウザーのポリシーで制限されています。','local-check-timeout':'確認がタイムアウトしました。','local-install-failed':'言語パックをインストールできませんでした。','local-install-unsupported':'言語パックのインストールに対応していません。','busy':'言語パックの処理中です。'};
    async function prepareLocal(install=false){
        if(!visible||document.hidden||own||execution||packPending||!['prefer','local'].includes(recognitionPreference()))return;
        const token={mode:recognitionPreference()};packPending=token;packResult=null;refresh();
        let state;
        try{state=await (install?rec.installLocal():rec.checkLocal());}catch(ignore){state='local-check-failed';}
        if(packPending!==token||!visible||document.hidden||token.mode!==recognitionPreference())return;
        packPending=null;packResult={mode:token.mode,state,at:Date.now()};
        notice=packMessages[state]||'端末内認識の利用状況を確認できませんでした。';refresh();
    }
    function prefs(){return store?.get()||{enabled:false,rememberConsent:false};}
    function voiceOptions(uri){
        const list=(synth?.voices()||[]).filter(v=>v.voiceURI && (local.value!=='local'||v.localService));
        const add=(value,text)=>{
            const option=document.createElement('option');
            option.value=value;option.textContent=text;selected.appendChild(option);
        };
        selected.replaceChildren();
        add('','自動選択');
        for(const v of list)add(v.voiceURI,v.name+'（'+(v.localService?'端末内':'外部・不明')+'）');
        if(uri&&!list.some(v=>v.voiceURI===uri))add(uri,'以前選択した音声（現在利用不可）');
        selected.value=uri||'';
    }
    function paintSettings(){
        const p=prefs();
        enabled.value=p.enabled?'on':'off';local.value=p.localOnly?'local':'any';recognitionMode.value=p.recognitionMode||'standard';
        volume.value=String((p.volume??1)*100);rate.value=String(p.rate??1);pitch.value=String(p.pitch??1);
        remember.value=p.rememberConsent?'yes':'no';voiceOptions(p.voiceURI||'');
        autoSubmit.checked=p.autoSubmit===true;autoSpeak.checked=p.autoSpeak===true;silence.value=String(p.silenceMs??1500);autoDelay.value=String(p.autoDelayMs??3000);
    }
    function saveSettings(){
        pauseCountdown();
        if(!visible||own||execution||packPending||!store)return;
        if(remember.value==='yes'&&!consent.checked){
            settingsStatus.textContent='先に音声サービス利用確認を行ってください。';return;
        }
        if(![volume,rate,pitch].every(n=>n.value.trim()!==''&&n.checkValidity())){
            settingsStatus.textContent='音量・速度・音程の入力範囲を確認してください。';return;
        }
        const saved=store.save({version:1,autoSubmit:autoSubmit.checked,autoSpeak:autoSpeak.checked,silenceMs:Number(silence.value),autoDelayMs:Number(autoDelay.value),recognitionMode:recognitionMode.value,enabled:enabled.value==='on',localOnly:local.value==='local',voiceURI:selected.value,
            rate:Number(rate.value),pitch:Number(pitch.value),volume:Number(volume.value)/100,
            rememberConsent:remember.value==='yes'&&consent.checked});
        if(!saved.ok){settingsStatus.textContent='設定値を確認してください。';return;}
        if(!prefs().enabled||recognitionPreference()==='off')standby?.stop();
        else standby?.stopDetector?.();
        settingsStatus.textContent=saved.persistent?'設定を保存しました。':'保存できません。このページ内だけに反映します。';
        resetPack();pendingVoice=false;paintSettings();notice='';refresh();
    }
    const labels={
        IDLE:'待機中',STARTING:'開始待ち…',LISTENING:'聞き取り中…',SPEAKING:'読み上げ中…',
        STOPPING:'終了処理中…',BLOCKED:'終了を確認できません。ページを再読み込みしてください。'
    };
    const errors={
        unsupported:'このブラウザーは音声機能に対応していません。',
        'insecure-context':'音声入力にはHTTPS接続が必要です。',
        'policy-blocked':'マイク利用が制限されています。',
        'native-busy':'別の読み上げが動作中です。',
        'audio-blocked':labels.BLOCKED,'stop-timeout':labels.BLOCKED,
        'recognition-busy':'別の音声入力が動作中です。',
        'synthesis-busy':'読み上げ中です。',
        'page-hidden':'画面が非表示です。',
        'japanese-voice-unavailable':'日本語の読み上げ音声がありません。',
        'local-voice-unavailable':'指定した端末内音声を利用できません。音声設定を確認してください。',
        'voice-unavailable':'選択した音声を利用できません。音声設定を確認してください。',
        'local-unsupported':'端末内認識を利用できません。外部認識には切り替えていません。',
        'local-policy-blocked':'端末内認識が制限されています。'
    };
    function supported(engine){return !!(audio&&engine&&engine.capability().available);}
    function clearAnswer(){cancelCountdown();completion=null;spoken=null;answer.textContent='';answerPanel.hidden=true;}
    function clearConfirmed(){command=null;skynetQuery=false;confirmedTarget=null;contextGuard=null;analysis.textContent='';route.textContent='';preview.hidden=true;clearAnswer();}
    function stopExecution(){
        if(execution){execution=null;router?.cancel();}
    }
    function freshSpeech(){
        return spoken&&Date.now()>=spoken.wall&&Date.now()-spoken.wall<spoken.ttl&&
            window.performance.now()>=spoken.mono&&window.performance.now()-spoken.mono<spoken.ttl&&command&&confirmedTarget?.isCurrent()&&
            (!spoken.check||spoken.check());
    }
    async function executeCommand(source='manual'){
        const automatic=source==='auto',voice=automatic||source==='voice';
        if(automatic&&(!autoQuery()||!prefs().enabled||recognitionPreference()==='off'||!readOnly(command)))return;
        if(!visible||document.hidden||own||execution||!command||!router)return;
        refresh();if(execute.disabled)return;
        cancelCountdown();pendingVoice=false;const pending={source};execution=pending;contextGuard=null;clearAnswer();notice='命令処理中…';refresh();
        let reply;
        try{reply=await router.execute(command,{confirmed:true,automatic,skynet:skynetQuery});}
        catch(ignore){reply={ok:false,text:'命令処理に失敗しました。'};}
        if(execution!==pending||!visible||document.hidden)return;
        execution=null;
        if(reply.ok&&reply.code==='success'&&confirmedTarget?.isCurrent())dialogue?.remember(command,confirmedTarget.contextCheck,skynetQuery);
        else dialogue?.clear();
        if(reply.ok&&reply.revealTarget){
            if(widgets?.reveal(reply.revealTarget,modal))return;
            reply={ok:false,text:'Widgetを表示できませんでした。'};
        }
        if(reply.ok&&reply.resolveTab){
            try{reply=dashboard?.navigate(reply.resolveTab,modal)||{ok:false,text:'タブ切替機能を利用できません。'};}
            catch(ignore){reply={ok:false,text:'タブ移動を開始できませんでした。'};}
        }
        completion=reply.ok?(reply.code==='partial'?'partial':'success'):'failed';
        answer.textContent=reply.text;answerPanel.hidden=false;
        if(reply.ok&&reply.speechText)spoken={text:reply.speechText,wall:Date.now(),mono:window.performance.now(),ttl:reply.speechValidForMs??60000,check:reply.speechCheck};
        notice=reply.ok?(reply.code==='partial'?'一部の情報を取得しました。':command?.intent==='widget.refresh'?'更新処理が完了しました。':command?.intent==='dashboard.switchTab'?'タブ操作を受け付けました。':'回答を取得しました。'):'命令処理を完了できませんでした。';refresh();
        // Only speech-originated read replies, with existing consent and freshness.
        if(voice&&skynetQuery&&skynetTurn()&&confirmedTarget?.isCurrent()&&(!reply.ok||!freshSpeech())){
            begin('feedback','standard',explainFailure(command,reply.ok?'stale':reply.reason||reply.code));
        }else if(voice&&reply.ok&&readOnly(command)&&(skynetTurn()||(prefs().autoSpeak===true&&!speak.disabled)))begin('answer');
    }
    function confirmInput(submit=false,recognition='standard',offer=null){
        cancelCountdown();pendingVoice=false;
        if(!visible||own||execution||document.hidden||!input||composing)return;
        if(audio&&audio.state().state!=='IDLE')return;
        const prepared=input.prepare(result.value);
        if(!prepared.ok){notice='空欄または入力範囲を確認してください。';refresh();return;}
        clearAnswer();
        const detected=skynetTurn()&&submit!==false;
        const resolution=dialogue?.resolve(result.value,detected);
        const first=resolution?.parsed||(detected?parser?.parseSkynet(result.value):parser?.parse(result.value));
        const recovered=detected&&submit==='auto'&&recoverQuestion(first,offer,false);
        const parsed=recovered||first;
        if(recovered){
            replaceInput(parsed.raw);
            retryableWakeText=result.value;
        }
        contextGuard=resolution?.expanded?resolution.isCurrent:null;
        command=parsed?.ok?parsed:null;
        skynetQuery=detected&&readOnly(parsed);
        analysis.textContent=parsed?parser.describe(parsed)+(resolution?.expanded?'（会話条件を補完：'+resolution.expanded+'）':''):'命令解析を利用できません。';
        confirmedTarget=parsed?.ok?router?.inspect(parsed,{skynet:skynetQuery}):null;
        if(command&&!readOnly(command))retryableWakeText=null;
        route.textContent=parsed?.ok?(confirmedTarget?.text||'処理先を確認できません。'):'';
        preview.hidden=false;
        notice=parsed?.ok?(confirmedTarget?.ok?'実行待ち':'対象を確認してください'):'';refresh();
        if(detected&&(!parsed?.ok||!confirmedTarget?.ok&&readOnly(parsed))){
            dialogue?.clear();
            begin('feedback','standard',parsed?.ok?explainFailure(parsed,confirmedTarget?.code):questionFailure(parsed?.code));
            return;
        }
        if((detected||submit==='auto')&&parsed?.ok&&!readOnly(parsed)){notice='自動実行の対象外です。内容を確認して実行してください。';refresh();return;}
        if(parsed?.ok&&confirmedTarget?.ok){
            if(submit===true){void executeCommand('voice');return;}
            if(submit==='auto'){
                pendingVoice=true;notice='聞き取り完了・実行待ち';
                armCountdown(recognition,recovered?offer.turn:null);refresh();
            }
        }
    }
    function refresh(){
        if(countdown&&!countdownValid(countdown))cancelCountdown('自動実行を停止しました。内容を確認してください。');
        const shared=audio?audio.state():{state:'IDLE',owner:null};
        const idle=shared.state==='IDLE',local=!!own,processing=!!execution,allowed=visible&&prefs().enabled&&consent.checked&&!document.hidden;
        const contextText=dialogue?.describe(skynetTurn())||'';
        if(contextLabel.textContent!==contextText)contextLabel.textContent=contextText;
        contextLabel.hidden=!contextText;contextReset.hidden=!contextText;contextReset.disabled=local||processing;
        const routable=!!(command&&confirmedTarget?.ok&&confirmedTarget.isCurrent()&&(!contextGuard||contextGuard())),routerIdle=router?.state().state==='IDLE';
        const completed=completion==='success',parseRejected=!preview.hidden&&!command;
        if(!completed&&command&&confirmedTarget?.ok&&!routable){
            const message=contextGuard&&!contextGuard()?'会話条件の有効期限切れ、または処理対象が変更されました。日時を指定して入力内容を確認してください。':'処理対象が変更されました。内容を再確認してください。';
            if(route.textContent!==message)route.textContent=message;
        }
        const canRec=supported(rec),canSynth=supported(synth);
        const listening=visible&&local&&own.kind==='recognition'&&shared.state==='LISTENING';
        const ready=visible&&!document.hidden&&!processing&&idle&&!local&&!packPending;
        const mode=recognitionPreference(),pack=packCurrent(),localMode=['prefer','local'].includes(mode);
        start.disabled=!(listening||(ready&&!composing&&(pendingVoice?input?.prepare(result.value).ok&&(!routable||routerIdle):prefs().enabled&&canRec&&mode!=='off')));
        const mainLabel=listening?'聞き取り終了・実行':processing?'実行中…':local&&own.kind==='recognition'?'音声処理中…':local&&own.kind!=='recognition'?'読み上げ中…':pendingVoice?(routable?'この内容で実行':'内容を再確認'):packPending?'端末内認識を確認中…':mode==='off'?'音声入力無効':localMode?(pack==='available'?(completed?'端末内で続けて質問':'端末内音声入力を開始'):mode==='prefer'&&pack&&pack!=='busy'?'外部認識に同意して開始':'端末内認識を確認'):!consent.checked?'同意して音声入力を開始':completed?'続けて質問':'音声入力を開始';
        const mainIcon=listening?'fa-stop-circle':processing||local||packPending?'fa-spinner fa-spin':pendingVoice?(routable?'fa-check':'fa-exclamation-triangle'):mode==='off'?'fa-microphone-slash':'fa-microphone';
        const needsReview=!completed&&!pendingVoice&&!composing&&!!input?.prepare(result.value).ok&&(preview.hidden||!!(command&&confirmedTarget?.ok&&!routable));
        const packText=packPending?'日本語言語パックを確認・準備中…':pack?(packMessages[pack]||'利用状況を確認できません。'):'端末内認識は未確認です。';
        if(packState.textContent!==packText)packState.textContent=packText;
        packInstall.disabled=!ready||!prefs().enabled||!localMode||!['downloadable','downloading'].includes(pack)||!rec?.localCapability().available;
        packCheck.disabled=!ready||!prefs().enabled||!localMode||!canRec;
        packState.hidden=!localMode;packInstall.hidden=!localMode;packCheck.hidden=!localMode;
        paint(start,mainLabel,mainIcon);
        const textAction=!completed&&!pendingVoice&&!processing&&!local&&(routable||needsReview);
        // Keep one fixed microphone action. Color only a ready follow-up green;
        // consent, language-pack checks, disabled and busy states keep their own labels.
        const nextQuestion=completed&&ready&&!start.disabled&&(mainLabel==='続けて質問'||mainLabel==='端末内で続けて質問');
        start.classList.toggle('btn-primary',!textAction&&!nextQuestion);
        start.classList.toggle('btn-outline-primary',textAction);
        start.classList.toggle('btn-success',nextQuestion);
        start.classList.toggle('voice-next-action',nextQuestion);
        test.disabled=!allowed||!idle||local||processing||!!packPending||!canSynth;
        stop.disabled=!visible||!local||own.kind!=='recognition'||shared.state!=='LISTENING';
        cancel.disabled=!visible||(!pendingVoice&&!processing&&(!local||!['STARTING','LISTENING','SPEAKING','STOPPING'].includes(shared.state)));
        cancel.hidden=cancel.disabled;
        result.readOnly=!visible||local||processing;
        confirm.hidden=!needsReview;confirm.disabled=!ready||!needsReview;
        execute.hidden=completed||!routable||pendingVoice||composing||processing&&execution?.source!=='manual';
        execute.disabled=completed||!visible||local||processing||!idle||!routerIdle||document.hidden||!routable||composing;
        paint(execute,processing?'実行中…':completion?'再試行':'この内容で実行',processing?'fa-spinner fa-spin':completion?'fa-redo':'fa-check');
        // Completed answers retain the original snapshot. The microphone
        // control group stays above the input in every state, without reparenting.
        const completedMarker=completed?'yes':'no',rejectedMarker=parseRejected?'yes':'no';
        if(preview.dataset.voiceCompleted!==completedMarker)preview.dataset.voiceCompleted=completedMarker;
        if(preview.dataset.voiceParseRejected!==rejectedMarker)preview.dataset.voiceParseRejected=rejectedMarker;
        const title=parseRejected?'解析結果（実行不可）':'実行内容';
        if(previewTitle.textContent!==title)previewTitle.textContent=title;
        previewTitle.hidden=completed;
        route.hidden=completed;
        speak.disabled=!allowed||!idle||local||processing||!!packPending||!canSynth||!freshSpeech();
        clear.disabled=!visible||local||processing||!result.value;clear.hidden=!result.value;
        consent.disabled=local||processing;
        fields.disabled=local||processing||!!packPending||!store;
        let label=labels[shared.state]||'音声機能の状態を確認できません。';
        if(!idle&&!local&&shared.state!=='BLOCKED')label='別の音声機能が使用中です。';
        if(idle&&!local){
            if(processing)label='命令処理中…';
            else if(packPending)label='端末内認識を確認中…';
            else if(composing)label='文字入力中';
            else if(countdown)label='聞き取り完了・自動実行待ち';
            else if(parseRejected)label='解析できませんでした。実行待ちではありません。';
            else if(!completed&&command&&confirmedTarget?.ok&&!routable)label='内容の再確認が必要です';
            else if(notice)label=notice;
            else if(!prefs().enabled)label='共通音声操作は無効です。文字入力は利用できます。';
            else if(!canRec&&!canSynth)label='音声機能を利用できません。文字入力は利用できます。';
            else if(!canRec)label=(errors[rec?.capability().code]||'音声入力を利用できません。')+' 文字入力は利用できます。';
        }
        const warning=shared.state==='BLOCKED'||(idle&&!local&&!processing&&(completion==='failed'||completion==='partial'||!completed&&!preview.hidden&&(!command||!routable)||/失敗|できません|中断|制限|確認してください/.test(label)));
        const icon=warning?'fa-exclamation-triangle':countdown?'fa-clock':processing||packPending||['STARTING','STOPPING'].includes(shared.state)?'fa-spinner fa-spin':shared.state==='LISTENING'?'fa-microphone':shared.state==='SPEAKING'?'fa-volume-up':pendingVoice||!preview.hidden?'fa-check-circle':'fa-microphone';
        const parseWarning=idle&&!local&&!processing&&!packPending&&!composing&&parseRejected;
        const tone=parseWarning?'parse-error':warning?'warning':processing||packPending||!idle?'busy':pendingVoice||!preview.hidden?'ready':'idle';
        if(status.dataset.voiceTone!==tone)status.dataset.voiceTone=tone;
        if(wake?.delay!=null){
            label='質問の受付を準備中…';
            start.disabled=test.disabled=fields.disabled=result.readOnly=clear.disabled=consent.disabled=true;
            speak.disabled=confirm.disabled=execute.disabled=true;
            cancel.disabled=cancel.hidden=false;
        }
        paint(status,label,icon);
        refreshWake();
    }
    function begin(kind,recognition='standard',feedback=''){
        const handsFree=skynetTurn()&&['greeting','recognition','answer','feedback'].includes(kind);
        if(kind==='feedback'&&(!handsFree||!feedback))return;
        if(!visible||(!handsFree&&!consent.checked&&!(kind==='recognition'&&recognition==='local'))||own||document.hidden||packPending)return;
        const button=kind==='recognition'?start:kind==='answer'?speak:test;
        refresh();
        if(handsFree&&kind!=='recognition'){
            if(!wake.valid()||wake.owner!==modal.dataset.voiceOwner||!prefs().enabled||!supported(synth)||audio.state().state!=='IDLE'||execution||
               (kind==='answer'&&!freshSpeech()))return;
        }else if(button.disabled)return;
        cancelCountdown();notice='';
        // Keep the typed draft on failed/cancelled recognition; only a successful
        // recognition replaces it. An older confirmed preview must not survive.
        if(kind==='recognition'){pendingVoice=false;clearConfirmed();interim.textContent='';if(recognition==='standard')packResult=null;}
        const operation={kind,id:null,auto:kind==='recognition'&&autoQuery()};own=operation;
        const callbacks={
            onState(next){
                if(own!==operation||!visible)return;
                if(next.sessionId!==null)operation.id=next.sessionId;
                refresh();
            },
            onComplete(done,offer){
                if(own!==operation||operation.id!==done.sessionId||!visible)return;
                own=null;interim.textContent='';
                if(done.outcome==='success'){
                    if(kind==='greeting'){listenAfterGreeting(wake);return;}
                    if(wake&&kind==='recognition'&&cancelPhrase(done.transcript)){
                        interruptWake();return;
                    }
                    if(kind==='recognition'){
                        replaceInput(done.transcript);
                        if(wake)retryableWakeText=result.value;
                        if(operation.submit===true&&!document.hidden){confirmInput(true);return;}
                        if(operation.auto&&done.autoEligible===true&&autoQuery()&&!document.hidden){confirmInput('auto',recognition,offer);return;}
                        confirmInput();
                        pendingVoice=!!(command&&confirmedTarget?.ok);
                        if(pendingVoice)notice='聞き取り完了・実行待ち';
                    }
                    else notice='読み上げ完了';
                }else {if(kind==='recognition'&&recognition==='local')packResult=null;notice=done.message||'音声操作を中断しました。';}
                refresh();
            }
        };
        const turn=wake;
        const listener=kind==='recognition'&&turn
            ?questionCallbacks(turn.ctx,turn.ended,callbacks,()=>wake===turn&&own===operation&&visible&&!document.hidden&&
                turn.owner===modal.dataset.voiceOwner&&(!turn.valid||turn.valid()))
            :callbacks;
        const accepted=kind==='recognition'
            ?rec.start({...listener,mode:'command',recognitionMode:recognition,silenceMs:operation.auto?prefs().silenceMs:0,onInterim(partial){
                if(visible&&own===operation&&operation.id===partial.sessionId)
                    interim.textContent=[partial.final,partial.interim].filter(Boolean).join(' ');
            }})
            :synth.speak(kind==='answer'?spoken.text:kind==='feedback'?feedback:kind==='greeting'?'はい、何でしょうか？':'音声読み上げのテストです。',{...callbacks,localOnly:prefs().localOnly,voiceURI:prefs().voiceURI,
                rate:prefs().rate,pitch:prefs().pitch,volume:prefs().volume});
        if(!accepted.ok&&own===operation){
            own=null;if(kind==='recognition'&&recognition==='local')packResult=null;notice=errors[accepted.code]||'音声機能を開始できませんでした。';
        }
        refresh();
    }
    function cancelOwn(){
        const op=own;
        if(!op||op.id===null)return;
        if(op.kind==='recognition')rec.abort(op.id);
        else synth.stop(op.id);
    }
    function stopPolling(){
        if(timer!==null){window.clearInterval(timer);timer=null;}
    }
    function startPolling(){
        if(visible&&!document.hidden&&timer===null)timer=window.setInterval(refresh,250);
    }
    function close(){
        clearCandidates();
        endWake(wake);
        cancelCountdown();visible=false;resetPack();dialogue?.clear();stopExecution();stopPolling();
        // Invalidate callbacks before cancellation; no old text after reopening.
        const op=own;own=null;
        if(op&&op.id!==null){
            if(op.kind==='recognition')rec.abort(op.id);
            else synth.stop(op.id);
        }
        if(unwatch){unwatch();unwatch=null;}
        pendingVoice=false;composing=false;replaceInput('');interim.textContent='';clearConfirmed();consent.checked=false;notice='';
        settingsStatus.textContent='';get('settings').open=false;get('help').open=false;
        if(get('skynet'))get('skynet').open=false;
        refresh();
    }
    modal.addEventListener('shown.bs.modal',()=>{
        visible=true;notice='';consent.checked=prefs().rememberConsent;
        paintSettings();refresh();
        if(!unwatch&&synth)unwatch=synth.onVoicesChanged(()=>{if(visible)voiceOptions(selected.value);});
        startPolling();
    });
    modal.addEventListener('hide.bs.modal',close);
    window.addEventListener('pagehide',()=>{resetDiagnostics();close();});
    document.addEventListener('visibilitychange',()=>{
        if(document.hidden){interruptWake();resetPack();dialogue?.clear();pendingVoice=false;stopPolling();stopExecution();clearConfirmed();notice='';refresh();}
        else if(visible){refresh();startPolling();}
    });
    // A bfcache restore can retain an open Bootstrap modal even though
    // pagehide already cleared the Assistant's private state.
    window.addEventListener('pageshow',event=>{
        if(event.persisted&&modal.classList.contains('show')){
            window.bootstrap?.Modal?.getInstance(modal)?.hide();
        }
    });
    consent.addEventListener('change',()=>{
        pauseCountdown();
        if(!consent.checked){
            resetPack();dialogue?.clear();pendingVoice=false;
            standby?.stop();
            const saved=store?.revokeConsent();remember.value='no';
            if(saved&&!saved.persistent)settingsStatus.textContent='利用確認を保存先から削除できませんでした。サイトデータを確認してください。';
        }
        refresh();
    });
    local.addEventListener('change',()=>voiceOptions(selected.value));
    get('save').addEventListener('click',saveSettings);
    get('reset').addEventListener('click',()=>{
        pauseCountdown();
        if(!visible||own||execution||packPending||!store)return;
        resetPack();pendingVoice=false;consent.checked=false;dialogue?.clear();
        standby?.stop();
        const saved=store.reset();
        settingsStatus.textContent=saved.persistent?'初期設定に戻しました。':'初期設定を保存できません。このページ内だけに反映します。';
        paintSettings();notice='';refresh();
    });
    start.addEventListener('click',()=>{
        if(start.disabled||!visible||document.hidden)return;
        if(own?.kind==='recognition'&&own.id!==null){
            if(audio?.state().state==='LISTENING'){own.submit=true;if(!rec.stop(own.id))own.submit=false;}
            refresh();return;
        }
        if(pendingVoice){
            refresh();
            if(execute.disabled){
                if(start.querySelector('[data-voice-label]').textContent==='内容を再確認')confirmInput();
                return;
            }
            void executeCommand('voice');return;
        }
        if(!prefs().enabled||!supported(rec)||audio?.state().state!=='IDLE')return;
        const mode=recognitionPreference(),pack=packCurrent();
        if(mode==='off'||packPending)return;
        if(mode==='local'||mode==='prefer'){
            if(pack==='available'){begin('recognition','local');return;}
            if(mode==='local'||!pack||pack==='busy'){void prepareLocal();return;}
            // The separately labelled click is required every time; remembered
            // consent never silently switches a local request to external STT.
            if(start.querySelector('[data-voice-label]').textContent!=='外部認識に同意して開始')return;
        }
        // Explicit labelled gesture is the consent; opening never starts recording.
        if(!consent.checked)consent.checked=true;
        begin('recognition','standard');
    });
    packCheck.addEventListener('click',()=>{if(!packCheck.disabled)void prepareLocal();});
    packInstall.addEventListener('click',()=>{if(!packInstall.disabled)void prepareLocal(true);});
    test.addEventListener('click',()=>begin('synthesis'));
    stop.addEventListener('click',()=>{
        if(own?.kind==='recognition'&&own.id!==null)rec.stop(own.id);
        refresh();
    });
    cancel.addEventListener('click',()=>{if(wake){interruptWake();return;}dialogue?.clear();if(execution){stopExecution();clearAnswer();notice='命令処理を中断しました。';}else if(pendingVoice){pendingVoice=false;replaceInput('');clearConfirmed();notice='認識結果を破棄しました。';}else cancelOwn();refresh();});
    execute.addEventListener('click',()=>{if(!execute.hidden&&!execute.disabled)void executeCommand();});
    speak.addEventListener('click',()=>begin('answer'));
    function reviewEdit(){
        retryableWakeText=null;
        pendingVoice=false;stopExecution();clearConfirmed();notice='';
        if(!composing&&input?.prepare(result.value).ok&&(!audio||audio.state().state==='IDLE'))confirmInput();else refresh();
    }
    countdownStop.addEventListener('click',pauseCountdown);
    result.addEventListener('pointerdown',pauseCountdown);
    result.addEventListener('focus',pauseCountdown);
    get('settings').addEventListener('click',pauseCountdown);
    fields.addEventListener('change',pauseCountdown);
    result.addEventListener('compositionstart',()=>{composing=true;reviewEdit();});
    result.addEventListener('compositionend',()=>{composing=false;reviewEdit();});
    result.addEventListener('input',event=>{if(event.isComposing)composing=true;reviewEdit();});
    confirm.addEventListener('click',()=>{if(!confirm.hidden&&!confirm.disabled)confirmInput();});
    clear.addEventListener('click',()=>{if(!own&&!execution){clearCandidates();dialogue?.clear();pendingVoice=false;replaceInput('');interim.textContent='';clearConfirmed();notice='';refresh();}});
    contextReset.addEventListener('click',()=>{if(!own&&!execution){dialogue?.clear();pendingVoice=false;clearConfirmed();notice='会話条件を消去しました。';refresh();}});
    document.addEventListener('keydown',event=>{
        if(visible||!input?.shortcut(event,document))return;
        const trigger=Array.from(document.querySelectorAll('[data-voice-open]')).find(n=>!n.disabled&&n.getClientRects().length&&window.getComputedStyle(n).visibility==='visible');
        if(!trigger||!window.bootstrap?.Modal)return;
        event.preventDefault();
        trigger.click();
    });
    refresh();
})(window,document);
