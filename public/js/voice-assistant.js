(function installVoiceAssistant(window,document) {
    'use strict';
    const modal=document.getElementById('voiceAssistantModal');
    if(!modal||modal.dataset.voiceBound)return;
    modal.dataset.voiceBound='1';
    const audio=window.IGuguruVoiceAudio, rec=window.IGuguruVoiceEngine, synth=window.IGuguruVoiceSynthesis;
    const get=n=>modal.querySelector('[data-voice-'+n+']');
    const status=get('state'),consent=get('consent'),result=get('result'),interim=get('interim');
    const start=get('start'),stop=get('stop'),cancel=get('cancel'),test=get('test'),clear=get('clear');
    let visible=false,own=null,timer=null,notice='';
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
        'japanese-voice-unavailable':'日本語の読み上げ音声がありません。'
    };
    function supported(engine){return !!(audio&&engine&&engine.capability().available);}
    function refresh(){
        const shared=audio?audio.state():{state:'IDLE',owner:null};
        const idle=shared.state==='IDLE',local=!!own,allowed=visible&&consent.checked&&!document.hidden;
        const canRec=supported(rec),canSynth=supported(synth);
        start.disabled=!allowed||!idle||local||!canRec;
        test.disabled=!allowed||!idle||local||!canSynth;
        stop.disabled=!visible||!local||own.kind!=='recognition'||shared.state!=='LISTENING';
        cancel.disabled=!visible||!local||!['STARTING','LISTENING','SPEAKING','STOPPING'].includes(shared.state);
        clear.disabled=!visible||local||!result.value;
        consent.disabled=local;
        let label=labels[shared.state]||'音声機能の状態を確認できません。';
        if(!idle&&!local&&shared.state!=='BLOCKED')label='別の音声機能が使用中です。';
        if(idle&&!local){
            if(notice)label=notice;
            else if(!canRec&&!canSynth)label='このブラウザーでは音声機能を利用できません。';
            else if(!canRec)label=errors[rec?.capability().code]||'音声入力を利用できません。';
        }
        if(status.textContent!==label)status.textContent=label;
    }
    function begin(kind){
        if(!visible||!consent.checked||own||document.hidden)return;
        const button=kind==='recognition'?start:test;
        refresh();if(button.disabled)return;
        notice='';
        if(kind==='recognition'){result.value='';interim.textContent='';}
        const operation={kind,id:null};own=operation;
        const callbacks={
            onState(next){
                if(own!==operation||!visible)return;
                if(next.sessionId!==null)operation.id=next.sessionId;
                refresh();
            },
            onComplete(done){
                if(own!==operation||operation.id!==done.sessionId||!visible)return;
                own=null;interim.textContent='';
                if(done.outcome==='success'){
                    if(kind==='recognition'){result.value=done.transcript;notice='認識完了（命令は未実行）';}
                    else notice='読み上げ完了';
                }else notice=done.message||'音声操作を中断しました。';
                refresh();
            }
        };
        const accepted=kind==='recognition'
            ?rec.start({...callbacks,mode:'command',onInterim(partial){
                if(visible&&own===operation&&operation.id===partial.sessionId)
                    interim.textContent=[partial.final,partial.interim].filter(Boolean).join(' ');
            }})
            :synth.speak('音声読み上げのテストです。',callbacks);
        if(!accepted.ok&&own===operation){
            own=null;notice=errors[accepted.code]||'音声機能を開始できませんでした。';
        }
        refresh();
    }
    function cancelOwn(){
        const op=own;
        if(!op||op.id===null)return;
        if(op.kind==='recognition')rec.abort(op.id);
        else synth.stop(op.id);
    }
    function close(){
        visible=false;
        if(timer!==null){window.clearInterval(timer);timer=null;}
        // Invalidate callbacks before cancellation; no old text after reopening.
        const op=own;own=null;
        if(op&&op.id!==null){
            if(op.kind==='recognition')rec.abort(op.id);
            else synth.stop(op.id);
        }
        result.value='';interim.textContent='';consent.checked=false;notice='';
        refresh();
    }
    modal.addEventListener('shown.bs.modal',()=>{
        visible=true;notice='';refresh();
        if(timer===null)timer=window.setInterval(refresh,250);
    });
    modal.addEventListener('hide.bs.modal',close);
    window.addEventListener('pagehide',close);
    consent.addEventListener('change',refresh);
    start.addEventListener('click',()=>begin('recognition'));
    test.addEventListener('click',()=>begin('synthesis'));
    stop.addEventListener('click',()=>{
        if(own?.kind==='recognition'&&own.id!==null)rec.stop(own.id);
        refresh();
    });
    cancel.addEventListener('click',()=>{cancelOwn();refresh();});
    clear.addEventListener('click',()=>{if(!own){result.value='';interim.textContent='';notice='';refresh();}});
    refresh();
})(window,document);
